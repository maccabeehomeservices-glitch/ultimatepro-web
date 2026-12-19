import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';

// David 2026-12-19: Job Details order (move only). Send to Tech sits between the source/type/assigned
// card and the customer; Profit Allocation sits after the photos, above Add Parts / Charge Payment;
// no empty "Parts / No parts added" block. Read only: opens an existing open job, changes nothing.
test.use({ storageState: ownerState });

test('job details: Send to Tech above Customer; Profit Allocation between photos and Add Parts; no empty parts text', async ({ page, request }) => {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const r = await (await request.get(`${API_BASE}/jobs?limit=50&status=scheduled`, { headers: { Authorization: `Bearer ${tok}` } })).json();
  const job = (r.jobs || []).find(j => j.customer_id);
  test.skip(!job, 'needs an open job with a customer');
  await gotoApp(page, `/jobs/${job.id}`);
  const y = async (loc) => { await expect(loc).toBeVisible(); return (await loc.boundingBox()).y; };
  const send = await y(page.getByRole('button', { name: /Send to Tech/ }));
  const cust = await y(page.getByRole('heading', { name: 'Customer' }).first());
  const before = await y(page.getByLabel('Take before photo with the camera'));
  const profit = await y(page.getByText('Profit Allocation', { exact: true }).first());
  const addParts = await y(page.getByRole('button', { name: /Add Parts/ }));
  expect(send).toBeLessThan(cust);
  expect(before).toBeLessThan(profit);
  expect(profit).toBeLessThan(addParts);
  await expect(page.getByText('No parts added')).toHaveCount(0);
});

// David 2026-12-19: no Duration field in Job details; Scheduled takes the full row. Read only.
test('job details: no Duration field, Scheduled is full width', async ({ page, request }) => {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const r = await (await request.get(`${API_BASE}/jobs?limit=50&status=scheduled`, { headers: { Authorization: `Bearer ${tok}` } })).json();
  const job = (r.jobs || [])[0];
  test.skip(!job, 'needs an open job');
  await gotoApp(page, `/jobs/${job.id}`);
  await expect(page.getByText('Job details', { exact: true })).toBeVisible();
  await expect(page.getByText(/Duration/)).toHaveCount(0);
  const sched = page.getByText('Scheduled', { exact: true }).locator('xpath=ancestor::div[contains(@class,"col-span-2")][1]');
  await expect(sched).toHaveCount(1);
});
