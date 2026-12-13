// David's 76: job photos on a phone look and work like Android: Before / After columns, each
// with a Camera button (opens the camera: capture=environment) and a Gallery button.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';
const SHOTS = process.env.SHOT_DIR || 'test-results/photos-shots';
test.use({ storageState: ownerState });
test('job photos: camera + gallery per column, like Android', async ({ page, request }) => {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const jobs = (await (await request.get(`${API_BASE}/jobs?limit=50&search=TEST offer flow`, { headers: { Authorization: `Bearer ${tok}` } })).json()).jobs || [];
  test.skip(!jobs.length, 'needs the TEST job');
  await gotoApp(page, `/jobs/${jobs[0].id}`);
  for (const k of ['before', 'after']) {
    const cam = page.getByLabel(`Take ${k} photo with the camera`);
    await expect(cam).toBeVisible();
    await expect(cam.locator('input[type=file]')).toHaveAttribute('capture', 'environment');
    await expect(page.getByLabel(`Choose ${k} photo from the gallery`)).toBeVisible();
  }
  await page.getByText('Before', { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/job-photos-mobile.png` });
});
