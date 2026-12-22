// David 2026-12-22: a job photo must not be lost on bad signal or by leaving the page, and a retry
// must never add it twice. Runs against STAGING with the TEST job given in PHOTO_JOB_ID.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';

const JOB = process.env.PHOTO_JOB_ID;
const FILE = process.env.PHOTO_FILE;   // a big phone-size JPEG
test.use({ storageState: ownerState, serviceWorkers: 'block' });   // the push worker would hide uploads from page.route
test.describe.configure({ timeout: 180_000 });

let tok;
async function count(request, purpose) {
  if (!tok) tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const r = await (await request.get(`${API_BASE}/uploads?entity_type=job&entity_id=${JOB}&purpose=${purpose}`, { headers: { Authorization: `Bearer ${tok}` } })).json();
  const list = Array.isArray(r) ? r : (r.uploads || r.files || []);
  return list.length;
}
const pick = (page, kind) => page.locator(`label[aria-label="Choose ${kind} photo from the gallery"] input[type=file]`).setInputFiles(FILE);
const tiles = (page) => page.getByTestId('queued-photo');

test.beforeEach(() => { test.skip(!JOB || !FILE, 'set PHOTO_JOB_ID and PHOTO_FILE'); });

test('no signal: photo is kept, shown, and goes up once signal is back', async ({ page, context, request }) => {
  const before = await count(request, 'after_photo');
  await gotoApp(page, `/jobs/${JOB}`);
  await context.setOffline(true);
  await pick(page, 'after');
  await expect(tiles(page)).toHaveCount(1);
  await expect(page.getByText('Uploading').first()).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(tiles(page)).toHaveCount(1);                 // still there, nothing cleared
  await context.setOffline(false);
  await expect(tiles(page)).toHaveCount(0, { timeout: 60_000 });
  expect(await count(request, 'after_photo')).toBe(before + 1);
});

test('slow upload + leaving the page: it still lands, once, in the right spot', async ({ page, request }) => {
  const b0 = await count(request, 'before_photo'); const a0 = await count(request, 'after_photo');
  await page.route(/\/api\/uploads\?/, async (route) => {
    if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 8000));
    await route.continue();
  });
  await gotoApp(page, `/jobs/${JOB}`);
  await pick(page, 'before');
  await expect(tiles(page)).toHaveCount(1);
  await page.locator('a[href="/notifications"]').first().click();   // leave mid-upload (in the app)
  await expect(page).toHaveURL(/notifications/);
  await expect.poll(() => count(request, 'before_photo'), { timeout: 60_000 }).toBe(b0 + 1);
  expect(await count(request, 'after_photo')).toBe(a0);
});

test('reload with no signal keeps the photo; it goes up after', async ({ page, request }) => {
  const a0 = await count(request, 'after_photo');
  await page.route(/\/api\/uploads\?/, (route) => route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue());
  await gotoApp(page, `/jobs/${JOB}`);
  await pick(page, 'after');
  await expect(tiles(page)).toHaveCount(1);
  await page.reload(); await page.waitForLoadState('networkidle');
  await expect(tiles(page)).toHaveCount(1);                 // kept in the browser across a reload
  expect(await count(request, 'after_photo')).toBe(a0);
  await page.unroute(/\/api\/uploads\?/);
  await page.reload(); await page.waitForLoadState('networkidle');
  await expect(tiles(page)).toHaveCount(0, { timeout: 60_000 });
  expect(await count(request, 'after_photo')).toBe(a0 + 1);
});

test('reply lost after the server saved it: the retry does not add a second copy', async ({ page, request }) => {
  const a0 = await count(request, 'after_photo');
  let sent = 0, ids = [];
  await page.route(/\/api\/uploads\?/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sent += 1; ids.push(new URL(route.request().url()).searchParams.get('client_id'));
    if (sent === 1) { await route.fetch(); return route.abort('connectionreset'); }   // saved, but the phone never hears back
    return route.continue();
  });
  await gotoApp(page, `/jobs/${JOB}`);
  await pick(page, 'after');
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page)).toHaveCount(0, { timeout: 90_000 });
  expect(sent).toBeGreaterThanOrEqual(2);
  expect(new Set(ids).size).toBe(1);                       // same client_id both times
  expect(await count(request, 'after_photo')).toBe(a0 + 1);
});

test('a second photo picked while the first is still uploading also goes up', async ({ page, request }) => {
  const a0 = await count(request, 'after_photo');
  await page.route(/\/api\/uploads\?/, async (route) => {
    if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 8000));
    await route.continue();
  });
  await gotoApp(page, `/jobs/${JOB}`);
  await pick(page, 'after');
  await expect(tiles(page)).toHaveCount(1);
  await page.waitForTimeout(2000);                           // first one is on the wire now
  await pick(page, 'after');
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page)).toHaveCount(0, { timeout: 90_000 });
  expect(await count(request, 'after_photo')).toBe(a0 + 2);
});
