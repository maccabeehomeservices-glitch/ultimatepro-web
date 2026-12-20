// David's additions, web side of the Android parity check (staging data, TEST records only):
// 63 option totals in the estimates list, 75 Keep & Add dialog, own card account (hidden card buttons).
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';
const SHOTS = process.env.SHOT_DIR || 'test-results/additions-shots';
test.use({ storageState: ownerState });

async function api(request) {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const H = { Authorization: `Bearer ${tok}` };
  return {
    get: async p => (await request.get(`${API_BASE}${p}`, { headers: H })).json(),
    post: async (p, data) => (await request.post(`${API_BASE}${p}`, { headers: H, data })).json(),
  };
}

test('63: estimates list shows each option total with number and customer', async ({ page, request }) => {
  const a = await api(request);
  const e = ((await a.get('/estimates?limit=100')).estimates || []).find(x => x.title === 'TEST GBB 63');
  test.skip(!e, 'needs the TEST GBB 63 estimate');
  await gotoApp(page, '/estimates');
  // The list shows the newest 50; search so an older TEST estimate is still found.
  await page.getByPlaceholder('Search estimates...').locator('visible=true').first().fill(e.estimate_number);
  const row = page.getByText(e.estimate_number, { exact: true }).locator('visible=true').first();
  await expect(row).toBeVisible();
  await expect(page.getByText(/Good \$200\.00.*Better \$350\.00.*Best \$500\.00/).locator('visible=true').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/estimates-gbb.png` });
});

test('75: Keep & Add dialog on an unpaid invoice', async ({ page, request }) => {
  const a = await api(request);
  const jobs = (await a.get('/jobs?limit=20&search=TEST android keep add')).jobs || [];
  test.skip(!jobs.length, 'needs the TEST job');
  const job = jobs[0];
  const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const e = await a.post('/estimates', { customer_id: job.customer_id, job_id: job.id, line_items: [{ name: 'TEST web C', quantity: 1, unit_price: 25, total: 25, item_type: 'labor' }] });
  const id = (e.estimate || e).id;
  await a.post(`/estimates/${id}/sign`, { signature: SIG, signer_name: 'TEST' });
  const opt = await a.get(`/estimates/${id}/convert-options`);
  test.skip(!opt.open_invoice, 'the TEST invoice is no longer unpaid');
  const before = await a.get(`/invoices/${opt.open_invoice.id}`);
  const beforeTotal = Number((before.invoice || before).total);
  await gotoApp(page, `/estimates/${id}`);
  await page.getByRole('button', { name: /Convert to Invoice/i }).first().click();
  await expect(page.getByText('This job already has an unpaid invoice')).toBeVisible();
  await expect(page.getByText(`${opt.open_invoice.invoice_number} has ${opt.open_invoice.items} items and is not paid yet.`)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/keep-add-dialog.png` });
  await page.getByRole('button', { name: 'Keep & Add' }).click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${opt.open_invoice.id}`));
  const after = await a.get(`/invoices/${opt.open_invoice.id}`);
  expect(Number((after.invoice || after).total)).toBe(beforeTotal + 25);
  await expect(page.getByText('$' + (beforeTotal + 25).toFixed(2)).first()).toBeVisible();
  await expect(page.getByText(/Card payments are not set up for your company/)).toBeVisible();
});

test('own card account section on Payment Methods', async ({ page }) => {
  await gotoApp(page, '/settings/payment-methods');
  await expect(page.getByText('Card payments (ScanPay)')).toBeVisible();
  await expect(page.getByText('Card payments are off until your account is added. Card buttons stay hidden.')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/payment-methods.png` });
});

test('no photo-add on the estimate screen; Job Details keeps Before/After Camera + Gallery', async ({ page, request }) => {
  const a = await api(request);
  const jobs = (await a.get('/jobs?limit=20&search=TEST android keep add')).jobs || [];
  test.skip(!jobs.length, 'needs the TEST job');
  const est = ((await a.get('/estimates?limit=100')).estimates || []).find(e => e.job_id === jobs[0].id);
  await gotoApp(page, `/estimates/${est.id}`);
  await expect(page.getByText(est.estimate_number).first()).toBeVisible();
  await expect(page.getByText('ATTACHMENTS')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Take Photo|From Gallery|Attach Photo/ })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/estimate-no-photo.png`, fullPage: true });
  await gotoApp(page, `/jobs/${jobs[0].id}`);
  for (const k of ['before', 'after']) {
    await expect(page.getByLabel(`Take ${k} photo with the camera`)).toBeVisible();
    await expect(page.getByLabel(`Choose ${k} photo from the gallery`)).toBeVisible();
  }
});
