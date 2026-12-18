import { test, expect } from '@playwright/test';
import { ownerState, gotoApp, hideBottomNav } from './helpers.js';

// Company Profile > Turn on texting (David 2026-12-18 full plan). Staging + Demo Door Co only.
// Only Save is pressed: Submit is never tapped here (it files nothing while filing is closed,
// but it would change the demo company's request state).
test.use({ storageState: ownerState });

test('turn on texting: pre-filled form, ticks, pages, cost; Save stores and reloads', async ({ page }) => {
  await gotoApp(page, '/settings/company');
  const box = page.getByTestId('texting-registration');
  // Hidden until the server switch TEXTING_REGISTRATION=on (David 2026-12-18: build on hold).
  if (!(await box.count())) {
    await page.waitForTimeout(1500);
    test.skip(!(await box.count()), 'texting registration is switched off on this server');
  }
  await box.scrollIntoViewIfNeeded();
  await expect(box.getByText('TURN ON TEXTING')).toBeVisible();
  await expect(box.getByText(/^Texting: /)).toBeVisible();
  await expect(box.getByText(/No EIN, I'm a sole owner/)).toBeVisible();
  await expect(box.getByLabel('Appointment confirmations and reminders')).toBeVisible();
  await expect(box.getByRole('link', { name: 'Privacy policy' })).toBeVisible();
  await expect(box.getByTestId('texting-cost')).toContainText('$19.50');
  await expect(box.getByText(/up to \$15 more/)).toBeVisible();
  // Submit stays disabled until the pages and the cost are both ticked.
  const submit = box.getByRole('button', { name: /^(Submit|Fix and resend)$/ });
  if (await box.locator('#reg-pages-ok').isChecked()) await box.locator('#reg-pages-ok').uncheck();
  await expect(submit).toBeDisabled();
  // Pickers come from the server's options; industries are shown in plain words.
  await expect(box.locator('#reg-industry option', { hasText: 'Professional services' })).toHaveCount(1);
  await expect(box.locator('#reg-business_type option', { hasText: 'Limited Liability Corporation' })).toHaveCount(1);

  const stamp = `E2E${Date.now().toString().slice(-5)}`;
  await box.locator('#reg-rep_last').fill(stamp);
  await hideBottomNav(page);
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box.getByText('Saved')).toBeVisible({ timeout: 15_000 });
  // reloaded from the server: the value survives a full page load
  await gotoApp(page, '/settings/company');
  await expect(page.locator('#reg-rep_last')).toHaveValue(stamp);
  await expect(page.getByRole('button', { name: /^(Submit|Fix and resend)$/ })).toBeVisible();
});
