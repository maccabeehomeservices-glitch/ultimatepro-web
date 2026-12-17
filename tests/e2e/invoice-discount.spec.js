// David 2026-12-13: invoices get the same Add Discount as the estimate builder (both apps).
// Staging TEST data only: invoice $200 labor + $100 part, add 10% and $20 -> $250. Then a
// (TEST cash) payment in full: the paid invoice offers no Add Discount and the server refuses one.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';
const SHOTS = process.env.SHOT_DIR || 'test-results/invoice-discount-shots';
test.use({ storageState: ownerState });

test('invoice Add Discount (10% + $20) like Android; paid invoice cannot be discounted', async ({ page, request }) => {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const H = { Authorization: `Bearer ${tok}` };
  const cust = ((await (await request.get(`${API_BASE}/customers?limit=3`, { headers: H })).json()).customers || [])[0];
  const inv = await (await request.post(`${API_BASE}/invoices`, { headers: H, data: {
    customer_id: cust.id, notes: 'TEST invoice discount',
    line_items: [
      { name: 'TEST labor', quantity: 1, unit_price: 200, total: 200, item_type: 'labor' },
      { name: 'TEST part', quantity: 1, unit_price: 100, total: 100, item_type: 'material' },
    ] } })).json();
  const id = (inv.invoice || inv).id;
  const get = async () => { const d = await (await request.get(`${API_BASE}/invoices/${id}`, { headers: H })).json(); return d.invoice || d; };

  await gotoApp(page, `/invoices/${id}`);
  const add = async (pct, desc, amount, preview) => {
    await page.getByRole('button', { name: 'Add Discount' }).click();
    if (pct) await page.getByRole('button', { name: 'Percentage %' }).click();
    await page.locator('input[aria-label="Description"]').fill(desc);
    await page.locator(`input[aria-label="${pct ? 'Percentage' : 'Amount'}"]`).fill(amount);
    if (preview) await expect(page.getByText(preview)).toBeVisible();
    await page.locator('button').filter({ hasText: /^Add$/ }).click();
  };
  await add(true, 'Winter', '10', '= -$30.00 discount');
  await expect(page.getByText('Winter (10%)')).toBeVisible();
  await add(false, 'Loyalty', '20');
  await expect(page.getByText('Loyalty')).toBeVisible();
  await expect(page.getByText('Potential Savings')).toBeVisible();
  await expect(page.getByText('Grand Total')).toBeVisible();
  await expect(page.getByText('$250.00').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/invoice-discounts.png`, fullPage: true });

  const saved = await get();
  expect(Number(saved.total)).toBe(250);
  expect(Number(saved.balance_due)).toBe(250);
  expect(saved.line_items.filter(l => l.item_type === 'discount').map(l => [l.name, Number(l.unit_price)]))
    .toEqual([['Winter (10%)', 30], ['Loyalty', 20]]);
  // customer page data uses the discounted total
  if (saved.public_token) {
    const pub = await (await request.get(`${API_BASE}/public/invoices/${saved.public_token}`)).json();
    expect(Number(pub.total)).toBe(250);
  }
  const pdf = await request.get(`${API_BASE}/invoices/${id}/pdf`, { headers: H });
  expect(pdf.status()).toBe(200);

  // pay in full (TEST cash), then no more discounts
  await request.post(`${API_BASE}/invoices/${id}/payment`, { headers: H, data: { method: 'cash', amount: 250 } });
  await page.reload();
  await expect(page.getByText('Winter (10%)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Discount' })).toHaveCount(0);
  const paid = await get();
  const refused = await request.put(`${API_BASE}/invoices/${id}`, { headers: H, data: { line_items: [...paid.line_items, { name: 'Late', quantity: 1, unit_price: 5, item_type: 'discount' }] } });
  expect(refused.status()).toBe(400);
  console.log('invoice', saved.invoice_number, 'paid status', paid.status);
});
