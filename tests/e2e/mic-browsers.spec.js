import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';

// David 2026-12-19: the notes mic must stop on Stop in every browser. Headless browsers have no
// real speech, so a fake SpeechRecognition copies each browser's behaviour:
//  edge:    stop() never sends "end" (the reported bug: the mic stayed on)
//  chrome:  stop() sends the last words, then "end"
//  safari:  the same finished sentence arrives twice
//  pause:   the browser ends the session by itself after a pause (must keep listening)
//  ios:     iPhone Safari (the reported phone): words never final, stop() ends 4 s late
//  none:    no speech recognition at all (Firefox)
// Uses the New Job form notes (nothing is saved).
test.use({ storageState: ownerState });

function fake(mode) {
  window.__inst = [];
  if (mode === 'none') { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; return; }
  class FakeSR {
    constructor() { this.results = []; window.__inst.push(this); }
    start() { this.live = true; }
    emit(t, final) {
      if (mode === 'ios') final = false;                             // iPhone Safari: never final
      const r = [{ transcript: t }]; r.isFinal = final;
      const idx = mode !== 'ios' && this.results.length && !this.results[this.results.length - 1].isFinal ? this.results.length - 1 : this.results.length;
      this.results[idx] = r;
      this.onresult?.({ resultIndex: idx, results: this.results });
      if (final && mode === 'safari') this.onresult?.({ resultIndex: 0, results: this.results });
    }
    stop() {
      if (mode === 'edge') return;                                   // never ends
      if (mode === 'ios') { setTimeout(() => { this.live = false; this.onend?.(); }, 4000); return; }   // ends late, nothing final
      setTimeout(() => {                                            // the half-heard words become final, then end
        const last = this.results[this.results.length - 1];
        if (last && !last.isFinal) this.emit(last[0].transcript, true);
        this.live = false; this.onend?.();
      }, 100);
    }
    abort() { this.live = false; this.onend?.(); }
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  window.__say = (t, final = true) => window.__inst[window.__inst.length - 1].emit(t, final);
  window.__pause = () => { const r = window.__inst[window.__inst.length - 1]; r.live = false; r.onend?.(); };
}

async function open(page, mode) {
  await page.addInitScript(fake, mode);
  await gotoApp(page, '/jobs/new');
  const notes = page.locator('textarea[name="notes"]');
  await expect(notes).toBeVisible();
  const mic = notes.locator('xpath=..').getByRole('button');
  return { notes, mic };
}

for (const mode of ['edge', 'chrome', 'safari', 'ios']) {
  test(`notes mic (${mode}): Stop stops at once and keeps the words, newest on top @xb`, async ({ page }) => {
    const { notes, mic } = await open(page, mode);
    await notes.fill('old note');
    await mic.click();
    await expect(mic).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => { window.__say('first part'); window.__say('second part', false); });
    await mic.click();                                               // Stop
    await expect(mic).toHaveAttribute('aria-pressed', 'false');      // off at once, every browser
    await expect(page.getByTestId('mic-listening')).toHaveCount(0);
    await expect(notes).toHaveValue('first part second part\nold note', { timeout: 4000 });
    if (mode === 'safari') expect(await notes.inputValue()).not.toMatch(/first part first part/);
  });
}

test('notes mic keeps listening through a pause until Stop @xb', async ({ page }) => {
  const { notes, mic } = await open(page, 'chrome');
  await mic.click();
  await page.evaluate(() => { window.__say('before pause'); window.__pause(); });
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__inst.length)).toBe(2);   // started again by itself
  await page.evaluate(() => window.__say('after pause'));
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(notes).toHaveValue('before pause after pause', { timeout: 4000 });
});

test('a second tap after Stop starts a fresh session (Edge left the old one hanging) @xb', async ({ page }) => {
  const { notes, mic } = await open(page, 'edge');
  await mic.click(); await page.evaluate(() => window.__say('one'));
  await mic.click(); await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await mic.click(); await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.__say('two'));
  await mic.click(); await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(notes).toHaveValue('two\none', { timeout: 4000 });
});

test('Firefox (no speech): the mic shows a clear message instead of nothing @xb', async ({ page }) => {
  const { mic } = await open(page, 'none');
  await expect(mic).toBeVisible();
  await mic.click();
  await expect(page.getByTestId('mic-message')).toContainText('Voice typing does not work in this browser');
});

test('blocked microphone says so @xb', async ({ page }) => {
  const { mic } = await open(page, 'chrome');
  await mic.click();
  await page.evaluate(() => { const r = window.__inst[0]; r.onerror?.({ error: 'not-allowed' }); r.onend?.(); });
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('mic-message')).toContainText('microphone is blocked');
});

for (const mode of ['edge', 'safari', 'ios']) {
  test(`Speak the Job (${mode}): each sentence shows once, Stop stops at once @xb`, async ({ page }) => {
    await page.addInitScript(fake, mode);
    await gotoApp(page, '/jobs/new');
    await page.getByRole('button', { name: 'Speak a job' }).click();
    const mic = page.getByRole('button', { name: 'Stop listening' });
    await expect(mic).toHaveAttribute('aria-pressed', 'true');       // started by itself
    await page.evaluate(() => { window.__say('John Smith'); window.__say('needs a spring', false); });
    await mic.click();
    await expect(page.getByRole('button', { name: 'Speak the job' })).toHaveAttribute('aria-pressed', 'false');
    const box = page.getByPlaceholder(/Your words show here/);
    await expect(box).toHaveValue('John Smith needs a spring', { timeout: 4000 });
  });
}

test('iPhone Safari: a pause ends the session with nothing final; the words are kept and it keeps listening @xb', async ({ page }) => {
  const { notes, mic } = await open(page, 'ios');
  await mic.click();
  await page.evaluate(() => { window.__say('before pause'); window.__pause(); });
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.__say('after pause'));
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(notes).toHaveValue('before pause after pause', { timeout: 4000 });
});

test('real Firefox, nothing faked: the mic says voice typing does not work here @xb', async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'Firefox only');
  await gotoApp(page, '/jobs/new');
  const mic = page.locator('textarea[name="notes"]').locator('xpath=..').getByRole('button');
  await mic.click();
  await expect(page.getByTestId('mic-message')).toContainText('Voice typing does not work in this browser');
});
