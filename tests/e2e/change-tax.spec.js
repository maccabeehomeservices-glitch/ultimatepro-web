import { test, expect } from '@playwright/test';
import { techState, gotoApp } from './helpers.js';
import { API_BASE, OWNER, TECH } from './config.js';

// David 2026-12-19: "Can add or change tax" per person. Off: the tech sees the tax read only
// ("Set by the office"), no Add tax / Change / Remove. On: Add tax is there. The tech's
// permissions are restored after. Nothing is saved (New Estimate is left without saving).
test.use({ storageState: techState });

async function setTechTax(request, on) {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const h = { Authorization: `Bearer ${tok}` };
  const me = (await (await request.post(`${API_BASE}/auth/login`, { data: { email: TECH.email, password: TECH.password } })).json()).user;
  const users = await (await request.get(`${API_BASE}/users`, { headers: h })).json();
  const row = (users.users || users).find(u => u.id === me.id);
  const before = row?.permissions ?? null;
  const next = { ...(before || {}), toggles: { ...((before || {}).toggles || {}), change_tax: on } };
  const r = await request.put(`${API_BASE}/users/${me.id}`, { headers: h, data: { permissions: next } });
  expect(r.ok()).toBeTruthy();
  return async () => { await request.put(`${API_BASE}/users/${me.id}`, { headers: h, data: { permissions: before } }); };
}

for (const on of [false, true]) {
  test(`tech with tax switch ${on ? 'on' : 'off'}: estimate Tax card ${on ? 'has Add tax' : 'is read only'}`, async ({ page, request }) => {
    const restore = await setTechTax(request, on);
    try {
      await gotoApp(page, '/estimates/new');
      const card = page.getByText('No tax on this estimate');
      await expect(card).toBeVisible();
      if (on) {
        await expect(page.getByRole('button', { name: 'Add tax' })).toBeVisible();
        await expect(page.getByTestId('tax-office-only')).toHaveCount(0);
      } else {
        await expect(page.getByTestId('tax-office-only')).toHaveText('Set by the office');
        await expect(page.getByRole('button', { name: 'Add tax' })).toHaveCount(0);
      }
    } finally { await restore(); }
  });
}
