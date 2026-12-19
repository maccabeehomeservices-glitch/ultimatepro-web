import { test, expect } from '@playwright/test';
import { techState, gotoApp } from './helpers.js';
import { API_BASE, OWNER, TECH } from './config.js';

// David 2026-12-19: who charges. A tech who charges through the company (switch off) sees NO tax
// card (no "Set by the office" either). A 1099 who charges on his own (switch on) has Add tax.
// The tech's permissions and W2 / 1099 type are restored after. Nothing is saved.
test.use({ storageState: techState });

async function setTechTax(request, on) {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const h = { Authorization: `Bearer ${tok}` };
  const me = (await (await request.post(`${API_BASE}/auth/login`, { data: { email: TECH.email, password: TECH.password } })).json()).user;
  const users = await (await request.get(`${API_BASE}/users`, { headers: h })).json();
  const row = (users.users || users).find(u => u.id === me.id);
  const before = row?.permissions ?? null;
  const typeBefore = (await (await request.get(`${API_BASE}/payroll/tech-settings/${me.id}`, { headers: h })).json())?.worker_type || 'employee';
  const next = { ...(before || {}), toggles: { ...((before || {}).toggles || {}), change_tax: on } };
  const r = await request.put(`${API_BASE}/users/${me.id}`, { headers: h, data: { permissions: next } });
  expect(r.ok()).toBeTruthy();
  // a W2 always charges through the company, so "on his own" needs a 1099
  expect((await request.put(`${API_BASE}/payroll/tech-settings/${me.id}`, { headers: h, data: { worker_type: on ? 'subcontractor' : typeBefore } })).ok()).toBeTruthy();
  return async () => {
    await request.put(`${API_BASE}/users/${me.id}`, { headers: h, data: { permissions: before } });
    await request.put(`${API_BASE}/payroll/tech-settings/${me.id}`, { headers: h, data: { worker_type: typeBefore } });
  };
}

for (const on of [false, true]) {
  test(`tech ${on ? 'charging on his own: estimate has the Tax card with Add tax' : 'charging through the company: no Tax card'}`, async ({ page, request }) => {
    const restore = await setTechTax(request, on);
    try {
      await gotoApp(page, '/estimates/new');
      await expect(page.getByText('Terms', { exact: false }).first()).toBeVisible();
      if (on) {
        await expect(page.getByText('No tax on this estimate')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Add tax' })).toBeVisible();
      } else {
        await expect(page.getByText('No tax on this estimate')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Add tax' })).toHaveCount(0);
      }
      await expect(page.getByText('Set by the office')).toHaveCount(0);
    } finally { await restore(); }
  });
}
