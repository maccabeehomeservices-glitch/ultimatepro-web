import { test, expect } from '@playwright/test';
import { ownerState, gotoApp, hideBottomNav, expectSnackbar } from './helpers.js';

// Tech appointment reminders (David 2026-12-18). Staging + Demo Door Co only.
// The setting is put back to Off at the end so the cron sends nothing afterwards.
test.use({ storageState: ownerState });

test('tech reminder: pick 30 min, save, reload keeps it, then back to Off', async ({ page }) => {
  await gotoApp(page, '/settings/online-booking');
  const box = page.getByTestId('tech-reminder');
  await box.scrollIntoViewIfNeeded();
  const sel = box.locator('select');
  await expect(sel).toHaveValue('0');
  await expect(sel.locator('option')).toHaveText(['Off', '15 min before', '30 min before', '1 hour before', '2 hours before']);
  await sel.selectOption('30');
  await hideBottomNav(page);
  await page.getByRole('button', { name: 'Save Settings' }).click();
  await expectSnackbar(page, 'Settings saved');
  await gotoApp(page, '/settings/online-booking');
  await expect(page.getByTestId('tech-reminder').locator('select')).toHaveValue('30');
  await page.getByTestId('tech-reminder').locator('select').selectOption('0');
  await hideBottomNav(page);
  await page.getByRole('button', { name: 'Save Settings' }).click();
  await expectSnackbar(page, 'Settings saved');
  await gotoApp(page, '/settings/online-booking');
  await expect(page.getByTestId('tech-reminder').locator('select')).toHaveValue('0');
});

test('team member edit shows their job reminder channels, read-only', async ({ page }) => {
  await gotoApp(page, '/settings/team');
  await page.getByRole('button', { name: '✏️' }).first().click();
  const line = page.getByTestId('reminder-channels');
  await expect(line).toBeVisible();
  await expect(line).toContainText(/Job reminders: (Push|Email|Text|Off)/);
  await expect(line.locator('input, select, button')).toHaveCount(0);
});
