// David's batch 1 (money, auto dispatch) + batch 3 (save-after-edit, mic), 2026-12-13. Staging only.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';

const SHOTS = process.env.SHOT_DIR || 'test-results/b1b3-shots';

test.describe('batch 1 + batch 3', () => {
  test.use({ storageState: ownerState });

  test('Payment Methods settings: methods, fee %, add custom', async ({ page }) => {
    await gotoApp(page, '/settings/payment-methods');
    await expect(page.getByText('Payment Methods').first()).toBeVisible();
    await expect(page.getByText('Card in app (ScanPay)')).toBeVisible();
    await expect(page.getByText('Add a method')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/payment-methods.png`, fullPage: true });
  });

  test('Ailot shows the Auto dispatch card with its summary line', async ({ page }) => {
    await gotoApp(page, '/settings/automation');
    await expect(page.getByText('Auto dispatch', { exact: true })).toBeVisible();
    await expect(page.getByText(/Auto dispatch is off|go to|Add the people/)).toBeVisible();
    await expect(page.getByRole('button', { name: /In order/ })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/ailot-auto-dispatch.png`, fullPage: true });
  });

  test('Simulator has the new inputs', async ({ page }) => {
    await gotoApp(page, '/payroll/simulator');
    await expect(page.getByText('Company parts ($)')).toBeVisible();
    await expect(page.getByText('Tech parts ($)')).toBeVisible();
    await expect(page.getByText('Override tech %')).toBeVisible();
  });

  test('Job screen: notes save in place with a top toast; history shows the edit', async ({ page, request }) => {
    const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
    const jobs = (await (await request.get(`${API_BASE}/jobs?limit=50&search=TEST offer flow`, { headers: { Authorization: `Bearer ${tok}` } })).json()).jobs || [];
    test.skip(!jobs.length, 'needs the TEST offer-flow job');
    await gotoApp(page, `/jobs/${jobs[0].id}`);
    await expect(page.getByText('Job details')).toBeVisible();
    await expect(page.getByText(/This job is completed/)).toBeVisible();
    const notes = page.getByPlaceholder('Add job notes...');
    const stamp = `TEST in-place note ${Date.now() % 100000}`;
    await notes.fill(stamp);
    await page.getByText('Job details').click();           // leave the field
    await expect(page.getByRole('status').filter({ hasText: 'Notes saved' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/job-inplace-toast.png` });
    await page.getByRole('button', { name: 'History' }).click();
    await page.getByRole('button', { name: /Edits/ }).click();
    await expect(page.getByText(/notes:/).first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/job-history-edits.png`, fullPage: true });
  });
});
