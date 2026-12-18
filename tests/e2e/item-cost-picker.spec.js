import { test, expect } from '@playwright/test';
import fs from 'fs';
import { ownerState, techState, gotoApp } from './helpers.js';
import { API_BASE } from './config.js';

// Item cost in the price book picker (David 2026-12-18). Staging + Demo Door Co only. Pickers are
// opened and closed; nothing is saved. The technician's switch is put back as it was.
const tokenOf = (state) => JSON.parse(fs.readFileSync(state, 'utf8')).origins[0].localStorage.find((e) => e.name === 'up_token').value;
const call = async (state, method, path, body) => {
  const r = await fetch(API_BASE + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOf(state)}` }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
};
async function openEstimatePicker(page) {
  await gotoApp(page, '/estimates/new');
  await page.getByRole('button', { name: /Add from Price Book/ }).first().click();
  await expect(page.getByText('SKU: DEMO-SKU-01')).toBeVisible({ timeout: 20_000 });
}

test.describe('owner', () => {
  test.use({ storageState: ownerState });
  test('estimate picker and invoice picker show the cost; the item screen shows cost and price', async ({ page }) => {
    await openEstimatePicker(page);
    await expect(page.getByTestId('picker-item-cost').first()).toHaveText(/^Cost \$\d/);
    await page.getByText('Interior door slab').click();
    await expect(page.getByTestId('picker-detail-cost')).toHaveText(/^Cost \$[\d.]+ · Price \$[\d.]+$/);

    const list = await call(ownerState, 'GET', '/invoices?limit=50');
    const inv = (list.invoices || list.data || list).find((i) => !['paid', 'void'].includes(i.status));
    test.skip(!inv, 'no open demo invoice on staging');
    await gotoApp(page, `/invoices/${inv.id}`);
    await page.getByRole('button', { name: 'Add Item' }).click();
    await expect(page.getByTestId('picker-item-cost').first()).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('technician', () => {
  test.use({ storageState: techState });
  test('switch off: no cost on screen or in the API; switch on: cost shows', async ({ page }) => {
    const me = await call(techState, 'GET', '/auth/me');
    const techId = me.user?.id || me.id;
    const users = await call(ownerState, 'GET', '/users');
    const row = (users.users || users).find((u) => u.id === techId);
    // GET /users splits the stored value: sections in permissions, switches in permission_toggles.
    const original = row?.permissions || row?.permission_toggles
      ? { ...(row.permissions || {}), ...(row.permission_toggles ? { toggles: row.permission_toggles } : {}) } : null;
    try {
      await call(ownerState, 'PUT', `/users/${techId}`, { permissions: { ...(original || {}), toggles: { ...((original || {}).toggles || {}), see_item_cost: false } } });
      const items = await call(techState, 'GET', '/pricebook/items');
      expect((items.items || items).length).toBeGreaterThan(0);
      expect((items.items || items).some((i) => 'cost_price' in i)).toBe(false);
      await openEstimatePicker(page);
      await expect(page.getByTestId('picker-item-cost')).toHaveCount(0);
      await expect(page.getByText(/Cost \$/)).toHaveCount(0);

      await call(ownerState, 'PUT', `/users/${techId}`, { permissions: { ...(original || {}), toggles: { ...((original || {}).toggles || {}), see_item_cost: true } } });
      await openEstimatePicker(page);
      await expect(page.getByTestId('picker-item-cost').first()).toBeVisible();
    } finally {
      await call(ownerState, 'PUT', `/users/${techId}`, { permissions: original });
    }
  });
});
