import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';

// David 2026-12-19 (iPhone Safari screenshot): on the estimate builder the red trash can and the
// Total box poked out past the item card's right edge. Every control in a line item card must sit
// inside the card at every width. Read only: New Estimate, nothing is saved.
test.use({ storageState: ownerState });

for (const width of [320, 375, 390, 430, 768, 1280]) {
  test(`line item card fits at ${width}px @desktop-only @xb`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoApp(page, '/estimates/new');
    const add = page.getByRole('button', { name: 'Add', exact: true }).first();
    await add.click();
    const name = page.getByPlaceholder('Item name').first();
    await name.fill('Garage door spring replacement with a long name');
    await page.getByPlaceholder('0.00').first().fill('1250');      // a wide total ($1250.00)
    const card = name.locator('xpath=ancestor::div[contains(@class,"rounded-xl") and contains(@class,"p-3")][1]');
    const box = await card.boundingBox();
    const over = await card.evaluate(c => {
      const r = c.getBoundingClientRect(); const bad = [];
      c.querySelectorAll('input,button,textarea,select,div').forEach(el => {
        const b = el.getBoundingClientRect();
        if (b.width && (b.right > r.right - 1 || b.left < r.left + 1)) bad.push(`${el.tagName}.${(el.className || '').toString().slice(0, 40)} ${Math.round(b.left)}-${Math.round(b.right)}`);
      });
      return { card: `${Math.round(r.left)}-${Math.round(r.right)}`, bad, page: document.documentElement.scrollWidth };
    });
    expect(over.bad).toEqual([]);
    expect(over.page).toBeLessThanOrEqual(width);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}
