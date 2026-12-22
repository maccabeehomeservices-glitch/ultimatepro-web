// David 2026-12-22 (INV-00175): a deposit recorded after the invoice exists comes off that invoice.
// DEP_CASES = "estimateId:invoiceId:deposit:balance,..." for signed + converted STAGING estimates with no deposit yet.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';

const cases = (process.env.DEP_CASES || '').split(',').filter(Boolean).map(s => s.split(':'));
test.use({ storageState: ownerState });

for (const [est, inv, dep, bal] of cases) {
  test(`deposit ${dep} taken after the invoice: invoice shows it and ${bal} due`, async ({ page }) => {
    await gotoApp(page, `/estimates/${est}`);
    await page.getByRole('button', { name: 'Collect Deposit' }).click();
    await page.getByRole('button', { name: 'Record Manually' }).click();
    await expect(page.getByText('Deposit collected')).toBeVisible();
    await gotoApp(page, `/invoices/${inv}`);
    await expect(page.getByText(/Deposit paid/).first()).toBeVisible();
    const body = await page.locator('body').innerText();
    expect(body).toContain(Number(dep).toLocaleString('en-US', { minimumFractionDigits: 2 }));
    expect(body).toMatch(new RegExp(`Balance[\\s\\S]{0,60}${Number(bal).toLocaleString('en-US', { minimumFractionDigits: 2 }).replace('.', '\\.')}`, 'i'));
    await page.screenshot({ path: `test-results/deposit-after-${inv}.png`, fullPage: true });
  });
}
