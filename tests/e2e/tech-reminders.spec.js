import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';

// Tech appointment reminders (David 2026-12-18). Staging + Demo Door Co only.
// David 2026-12-18 (3): the setting lives on Settings > Notifications (moved out of Online Booking)
// and shows on each tech's profile. Put back to Off at the end so the cron sends nothing afterwards.
test.use({ storageState: ownerState });

test('tech reminder: on Notifications, pick 30 min, reload keeps it, profile shows it, then back to Off', async ({ page }) => {
  await gotoApp(page, '/settings/online-booking');
  await expect(page.getByRole('button', { name: 'Save Settings' })).toBeVisible();
  await expect(page.getByText('Remind the tech')).toHaveCount(0);

  await gotoApp(page, '/settings/notifications');
  const card = page.getByTestId('tech-reminder-card');
  await expect(card).toContainText('Remind the tech before each job');
  await expect(card.getByRole('button')).toHaveText(['Off', '15 min', '30 min', '1 hour', '2 hours']);
  await card.getByRole('button', { name: '30 min' }).click();
  await expect(card.getByRole('button', { name: '30 min' })).toHaveAttribute('aria-pressed', 'true');
  await gotoApp(page, '/settings/notifications');
  await expect(page.getByTestId('tech-reminder-card').getByRole('button', { name: '30 min' })).toHaveAttribute('aria-pressed', 'true');

  await gotoApp(page, '/settings/team');
  await page.getByRole('button', { name: '✏️' }).first().click();
  const line = page.getByTestId('reminder-channels');
  await expect(line).toContainText(/Reminder before each job: 30 min before, by /);
  await expect(line.locator('input, select, button')).toHaveCount(0);

  await gotoApp(page, '/settings/notifications');
  await page.getByTestId('tech-reminder-card').getByRole('button', { name: 'Off' }).click();
  await expect(page.getByTestId('tech-reminder-card').getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await gotoApp(page, '/settings/notifications');
  await expect(page.getByTestId('tech-reminder-card').getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
});
