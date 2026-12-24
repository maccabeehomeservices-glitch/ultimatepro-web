// David 2026-12-23: Take back from a partner, both cases, and the partner side of the pay rules.
// STAGING only. Data from the backend scratch setup (CTEST partner + jobs); TB_STATE = path to its JSON:
//   { pcid, conn, tech, jobs: [{ id, number, tag }], partner: { email, password } }
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, BASE_URL } from './config.js';

const S = process.env.TB_STATE ? JSON.parse(fs.readFileSync(process.env.TB_STATE, 'utf8')) : null;
const job = (tag) => S.jobs.find(j => j.tag === tag);
const shot = (page, name) => page.screenshot({ path: `test-results/take-back-${name}.png`, fullPage: true });

test.describe.configure({ mode: 'serial' });
test.skip(!S, 'TB_STATE not set');

test.describe('sending company (demo owner)', () => {
  test.use({ storageState: ownerState });

  test('before both sides approve: Take back works at once', async ({ page }) => {
    await gotoApp(page, `/jobs/${job('web now').id}`);
    await expect(page.getByText('Partner closing')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('take-back').click();
    await expect(page.getByTestId('take-back-confirm')).toContainText('The job comes back to you now');
    await shot(page, 'now-ask');
    await page.getByTestId('take-back-confirm').getByRole('button', { name: 'Take back' }).click();
    await expect(page.getByText('Job taken back')).toBeVisible({ timeout: 20_000 });
    await page.reload(); await page.waitForLoadState('networkidle');
    await expect(page.getByText(/^Sent to:/)).toHaveCount(0);
    await shot(page, 'now-done');
  });

  test('after both sides approved: Take back asks the partner', async ({ page }) => {
    await gotoApp(page, `/jobs/${job('web approved').id}`);
    await expect(page.getByText('Closing approved by both sides.')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('take-back').click();
    await expect(page.getByTestId('take-back-confirm')).toContainText('your partner has to agree');
    await page.getByTestId('take-back-confirm').getByRole('button', { name: 'Ask partner' }).click();
    await expect(page.getByText('Sent to your partner to approve')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Waiting for your partner to approve taking the job back.')).toBeVisible();
    await expect(page.getByTestId('take-back')).toHaveCount(0);
    await shot(page, 'approved-waiting');
  });
});

test.describe('partner company', () => {
  test('the partner sees the request and approves it', async ({ browser }) => {
    const r = await fetch(`${API_BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S.partner) });
    const d = await r.json();
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: BASE_URL, localStorage: [
      { name: 'up_token', value: d.token },
      { name: 'up_user', value: JSON.stringify({ ...d.user, permissions_resolved: d.permissions_resolved }) },
      { name: 'up_company', value: JSON.stringify(d.company) },
      ...(d.refresh_token ? [{ name: 'up_refresh_token', value: d.refresh_token }] : []),
    ] }] } });
    const page = await ctx.newPage();
    await gotoApp(page, `/jobs/${job('web approved').id}`);
    await expect(page.getByText('Your partner wants to take this job back. Approve or reject it.')).toBeVisible({ timeout: 20_000 });
    await shot(page, 'partner-asked');
    await page.getByRole('button', { name: 'Approve take back' }).click();
    await expect(page.getByText('Job given back')).toBeVisible({ timeout: 20_000 });
    await ctx.close();
  });
});

test.describe('reports after the moves (demo owner)', () => {
  test.use({ storageState: ownerState });

  test('partner report lists the jobs taken back and what is owed', async ({ page }) => {
    await gotoApp(page, '/reports');
    await page.getByRole('button', { name: 'Partners' }).first().click();
    const card = page.locator('div', { has: page.getByText('CTEST-Partner TB UI', { exact: true }) }).filter({ has: page.getByRole('button', { name: 'View Report' }) }).last();
    await card.getByRole('button', { name: 'View Report' }).click();
    const box = page.getByTestId('partner-taken-back');
    await expect(box).toBeVisible({ timeout: 20_000 });
    await expect(box).toContainText(`${job('web now').number}`);
    await expect(box).toContainText('they owe you $1,000.00');
    await expect(box).toContainText(`${job('web approved').number}`);
    await shot(page, 'partner-report');
  });

  test('Payroll: the paid tech gets the "Job moved to ... (partner)" line', async ({ page }) => {
    await gotoApp(page, '/payroll');
    const line = page.getByTestId('moved-line').filter({ hasText: job('paid moved').number });
    await expect(line).toBeVisible({ timeout: 20_000 });
    await expect(line).toContainText('(partner)');
    await shot(page, 'payroll-moved');
  });
});
