// David 2026-12-13: web estimate discounts work exactly like Android (Add Discount dialog with
// Fixed $ / Percentage %, simple discount rows, Subtotal / Potential Savings / Tax / Grand Total).
// Staging data only: a fresh TEST estimate with $200 labor + $100 materials, 10% discount.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';
import fs from 'fs';
const SHOTS = process.env.SHOT_DIR || 'test-results/discount-shots';
test.use({ storageState: ownerState });

test('Add Discount: 10% of $300 = -$30, Grand Total $270, saved like Android', async ({ page, request }) => {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const H = { Authorization: `Bearer ${tok}` };
  const cust = ((await (await request.get(`${API_BASE}/customers?limit=3`, { headers: H })).json()).customers || [])[0];
  const e = await (await request.post(`${API_BASE}/estimates`, { headers: H, data: {
    customer_id: cust.id, title: 'TEST discount parity',
    line_items: [
      { name: 'TEST labor', quantity: 1, unit_price: 200, total: 200, item_type: 'labor' },
      { name: 'TEST part', quantity: 1, unit_price: 100, total: 100, item_type: 'material' },
    ] } })).json();
  const id = (e.estimate || e).id;
  fs.writeFileSync('test-results/discount-estimate.json', JSON.stringify({ id, number: (e.estimate || e).estimate_number }));

  await gotoApp(page, `/estimates/${id}/edit`);
  await expect(page.getByRole('button', { name: 'Add Discount' })).toBeVisible();
  // the old price-book style controls are gone from the Discounts section
  await page.getByRole('button', { name: 'Add Discount' }).click();
  await expect(page.getByText('Add Discount', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Percentage %' }).click();
  await page.locator('input[aria-label="Description"]').fill('Winter');
  await page.locator('input[aria-label="Percentage"]').fill('10');
  await expect(page.getByText('= -$30.00 discount')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/dialog.png` });
  await page.locator('button').filter({ hasText: /^Add$/ }).click();

  await expect(page.getByText('Winter (10%)')).toBeVisible();
  await expect(page.getByText('Potential Savings')).toBeVisible();
  await expect(page.getByText('-$30.00').first()).toBeVisible();
  await expect(page.getByText('Grand Total')).toBeVisible();
  await expect(page.getByText('$270.00').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/builder.png`, fullPage: true });

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => {
    const d = await (await request.get(`${API_BASE}/estimates/${id}`, { headers: H })).json();
    const est = d.estimate || d;
    const disc = (est.line_items || []).filter(i => i.item_type === 'discount');
    return JSON.stringify({ total: Number(est.total), subtotal: Number(est.subtotal), disc: disc.map(i => [i.name, Number(i.quantity), Number(i.unit_price)]) });
  }, { timeout: 15000 }).toBe(JSON.stringify({ total: 270, subtotal: 270, disc: [['Winter (10%)', 1, 30]] }));
});
