// David 2026-12-22: an invoice is due the day its job is completed; before that it shows "On completion".
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
test.use({ storageState: ownerState });
test('open-job invoice shows Due: On completion', async ({ page }) => {
  test.skip(!process.env.DUE_INV_ID, 'set DUE_INV_ID');
  await gotoApp(page, `/invoices/${process.env.DUE_INV_ID}`);
  await expect(page.getByText('Due: On completion')).toBeVisible();
});
