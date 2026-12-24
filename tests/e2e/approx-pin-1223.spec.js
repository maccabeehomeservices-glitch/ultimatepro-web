// David 2026-12-23: a street-level (approximate) pin says so when tapped, on Home and the Live Map,
// and its Open Job link goes to the right job. STAGING only.
// APPROX_JOB = "JOB-x|title|job id" of an active job with pin_approx = true.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';

const [NUM, TITLE, ID] = (process.env.APPROX_JOB || '').split('|');
test.use({ storageState: ownerState });
test.skip(!NUM, 'APPROX_JOB not set');

for (const route of ['/dashboard', '/live-map']) {
  test(`approximate pin on ${route}: popup says so and opens the job`, async ({ page }) => {
    await gotoApp(page, route);
    const marker = page.locator(`[title="${TITLE}"]`).first();
    await expect(marker).toBeAttached({ timeout: 30_000 });
    await marker.scrollIntoViewIfNeeded();
    await marker.click({ force: true });
    const approx = page.getByTestId('pin-approx');
    await expect(approx).toHaveText('Approximate: on the street, not the house', { timeout: 15_000 });
    await expect(page.getByText(NUM, { exact: true })).toBeVisible();
    await page.screenshot({ path: `test-results/approx-pin${route.replace('/', '-')}.png` });
    await page.getByText(/(Open|View) Job →/).click();   // Home says Open Job, Live Map says View Job
    await expect(page).toHaveURL(new RegExp(`/jobs/${ID}`));
    await expect(page.getByText(NUM).first()).toBeVisible({ timeout: 20_000 });
  });
}
