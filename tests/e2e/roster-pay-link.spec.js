import { test, expect } from '@playwright/test';
import fs from 'fs';
import { ownerState, gotoApp } from './helpers.js';

// David 2026-12-18: roster tech report link + "I paid with Zelle", pending until the office
// confirms or rejects. Staging + Demo Door Co only. Needs the fixture first (and clean after):
//   cd backend && node scripts/qa/roster-pay-fixture.js seed <state.json>
//   RR_STATE=<state.json> npx playwright test tests/e2e/roster-pay-link.spec.js --project=mobile --trace off
//   cd backend && node scripts/qa/roster-pay-fixture.js clean <state.json>
const STATE = process.env.RR_STATE && fs.existsSync(process.env.RR_STATE) ? JSON.parse(fs.readFileSync(process.env.RR_STATE, 'utf8')) : null;
test.skip(!STATE, 'RR_STATE fixture not seeded (backend/scripts/qa/roster-pay-fixture.js)');
test.describe.configure({ mode: 'serial' });

const techPage = (page) => page.goto(`/rr/${STATE.token}`);

test('tech page: this billing week, unpaid jobs, Zelle details; other periods; I paid -> Pending', async ({ browser }) => {
  const ctx = await browser.newContext();   // logged out, like the tech on his phone
  const page = await ctx.newPage();
  await techPage(page);
  await expect(page.getByRole('heading', { name: STATE.name })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'This Week' })).toHaveClass(/bg-blue/);
  await expect(page.getByTestId('rr-period')).toHaveText(/^\w{3} \d+, \d{4} to \w{3} \d+, \d{4}$/);
  await expect(page.getByTestId('rr-job-status')).toHaveText(['Unpaid', 'Unpaid']);
  await expect(page.getByTestId('rr-balance')).toContainText('You owe');
  await expect(page.getByTestId('rr-pdf')).toHaveAttribute('href', new RegExp('/public/roster-pay/' + STATE.token + '/pdf[?]from=[0-9]{4}-[0-9]{2}-[0-9]{2}&to='));
  await expect(page.getByTestId('rr-balance')).toContainText('$90.00');
  await expect(page.getByTestId('rr-zelle')).toContainText('pay@demo.local');
  // David 2026-12-19: every filled Zelle line shows (email, phone, tag).
  await expect(page.getByTestId('rr-zelle')).toContainText('Zelle phone');
  await expect(page.getByTestId('rr-zelle')).toContainText('7575550100');
  await expect(page.getByTestId('rr-zelle')).toContainText('Zelle tag');
  await expect(page.getByTestId('rr-zelle')).toContainText('demodoor');

  await page.getByRole('button', { name: 'Last Week' }).click();
  await expect(page.getByText('No jobs in this period.')).toBeVisible();
  await page.getByRole('button', { name: 'YTD' }).click();
  await expect(page.getByTestId('rr-period')).toContainText('Jan 1,');
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByTestId('rr-job-status')).toHaveCount(2);
  await page.getByRole('button', { name: 'Custom' }).click();
  await expect(page.getByText('Custom dates')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'This Week' }).click();

  await page.getByRole('button', { name: 'I paid with Zelle' }).click();
  await expect(page.getByText(/Did you send \$90\.00 by Zelle to pay@demo\.local/)).toBeVisible();
  await page.getByRole('button', { name: 'Yes, I sent it' }).click();
  await expect(page.getByTestId('rr-pending')).toContainText('$90.00');
  await expect(page.getByTestId('rr-job-status')).toHaveText(['Pending', 'Pending']);
  await expect(page.getByTestId('rr-zelle')).toHaveCount(0);
  await ctx.close();
});

test.describe('office', () => {
  test.use({ storageState: ownerState });

  test('roster report: link to send, Pending card, reject puts it back to unpaid', async ({ page, browser }) => {
    await gotoApp(page, `/reports/roster/${STATE.roster_id}`);
    await expect(page.getByTestId('zelle-pending')).toContainText('Zelle payment pending: $90.00', { timeout: 20_000 });
    await expect(page.getByTestId('tbs-pending')).toHaveCount(2);

    await page.getByTestId('roster-link-btn').click();
    await expect(page.getByTestId('roster-link-url')).toContainText(`/rr/${STATE.token}`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Reject' }).first().click();
    await page.getByPlaceholder('For example: not in our bank').fill('TEST not in the bank');
    await page.getByRole('button', { name: 'Reject' }).last().click();
    await expect(page.getByTestId('zelle-pending')).toHaveCount(0);
    await expect(page.getByTestId('tbs-pending')).toHaveCount(0);

    const ctx = await browser.newContext();
    const tp = await ctx.newPage();
    await techPage(tp);
    await expect(tp.getByTestId('rr-job-status')).toHaveText(['Unpaid', 'Unpaid'], { timeout: 20_000 });
    await expect(tp.getByText('TEST not in the bank')).toBeVisible();
    await expect(tp.getByText('Rejected')).toBeVisible();
    // He sends it again for the confirm check.
    await tp.getByRole('button', { name: 'I paid with Zelle' }).click();
    await tp.getByRole('button', { name: 'Yes, I sent it' }).click();
    await expect(tp.getByTestId('rr-pending')).toBeVisible();
    await ctx.close();
  });

  test('confirm marks the jobs paid on both sides', async ({ page, browser }) => {
    await gotoApp(page, `/reports/roster/${STATE.roster_id}`);
    await page.getByTestId('zelle-confirm').click();
    await expect(page.getByTestId('zelle-pending')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByRole('button', { name: '✓ Paid' })).toHaveCount(2);

    const ctx = await browser.newContext();
    const tp = await ctx.newPage();
    await techPage(tp);
    await expect(tp.getByTestId('rr-job-status')).toHaveText(['Paid', 'Paid'], { timeout: 20_000 });
    await expect(tp.getByTestId('rr-balance')).toContainText('All settled');
    await expect(tp.getByText('Confirmed')).toBeVisible();
    await ctx.close();
  });

  test('Payment Methods shows the Zelle details', async ({ page }) => {
    await gotoApp(page, '/settings/payment-methods');
    await expect(page.getByText('Zelle (roster tech report link)')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByPlaceholder('pay@yourcompany.com')).toHaveValue('pay@demo.local');
    await expect(page.getByPlaceholder('(757) 555-0100')).toHaveValue('7575550100');
    await expect(page.getByPlaceholder('yourcompany', { exact: true })).toHaveValue('demodoor');
  });
});
