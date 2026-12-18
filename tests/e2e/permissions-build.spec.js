// Permissions build (David, 2026-12-13): role list, role setup screen, roster tech settings,
// job offer status and the roster tech private job link page. Staging only (local build).
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';
import { API_BASE, OWNER } from './config.js';

const SHOTS = process.env.SHOT_DIR || 'test-results/perm-shots';

async function ownerToken(request) {
  const r = await request.post(`${API_BASE}/auth/login`, { data: OWNER });
  return (await r.json()).token;
}

test.describe('permissions build', () => {
  test.use({ storageState: ownerState });

  test('Team: Add opens the role list, a role opens its setup with the package', async ({ page }) => {
    await gotoApp(page, '/settings/team');
    await page.getByRole('button', { name: '+ Add' }).click();
    for (const r of ['Admin', 'Office manager', 'Dispatcher', 'Billing', 'Team technician', 'Roster technician', 'New role']) {
      await expect(page.getByRole('button', { name: new RegExp(r) }).first()).toBeVisible();
    }
    await page.screenshot({ path: `${SHOTS}/team-role-list.png`, fullPage: true });
    await page.getByRole('button', { name: /^Dispatcher/ }).click();
    await expect(page.getByText('Permissions (tap a section to adjust)')).toBeVisible();
    await expect(page.getByText('Partners').first()).toBeVisible();
    await expect(page.getByText('Email a login invite')).toBeVisible();
    await page.getByRole('button', { name: /Payments and refunds/ }).click();
    await expect(page.getByText('Refunds', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/team-dispatcher-setup.png`, fullPage: true });
  });

  test('Roster technician setup has send method, offer mode and link extras', async ({ page }) => {
    await gotoApp(page, '/settings/technicians?new=1');
    await expect(page.getByRole('button', { name: /Jobs need Accept\/Reject first/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Auto-accept jobs/ })).toBeVisible();
    await expect(page.getByText('See customer history')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/roster-setup.png`, fullPage: true });
  });

  test('Job screen shows the offer status; the link page opens that one job', async ({ page, request, browser }) => {
    const tok = await ownerToken(request);
    const H = { Authorization: `Bearer ${tok}` };
    const jobs = (await (await request.get(`${API_BASE}/jobs?limit=50&search=TEST offer flow`, { headers: H })).json()).jobs || [];
    test.skip(!jobs.length, 'needs the TEST offer-flow job (scratch qa/offer.js)');
    const job = jobs[0];
    const detail = await (await request.get(`${API_BASE}/jobs/${job.id}`, { headers: H })).json();
    await gotoApp(page, `/jobs/${job.id}`);
    // Any real offer state for that tech (the newest offer on this staging job can change between runs).
    await expect(page.getByText(/(Accepted by|Offer sent to|Rejected by|Could not reach|No answer from|Offer to) TEST Roster Offer/)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/job-offer-line.png`, fullPage: true });
    const url = detail.job_link?.url;
    test.skip(!url, 'no active job link');
    const token = url.split('/j/')[1];
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });   // no login at all
    const p2 = await ctx.newPage();
    await p2.goto(`/j/${token}`);
    // The status buttons show only while the job is open; a done job still shows notes and photos.
    await expect(p2.getByText('Notes', { exact: true })).toBeVisible();
    if (detail.status !== 'completed') await expect(p2.getByRole('button', { name: 'On the way' })).toBeVisible();
    await expect(p2.getByText(detail.job_number)).toBeVisible();
    await expect(p2.getByText('Job source')).toHaveCount(0);
    await p2.screenshot({ path: `${SHOTS}/job-link-page.png`, fullPage: true });
    await p2.goto('/j/' + '0'.repeat(48));
    await expect(p2.getByText('Job link not active')).toBeVisible();
    await ctx.close();
  });
});
