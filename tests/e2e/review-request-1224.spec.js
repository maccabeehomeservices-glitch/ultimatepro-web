// Review Platforms: the switch "Ask for a review when a job is completed" drives the same Ailot rule,
// and the Ailot page shows the review placeholders. The demo company's rule is put back as it was found.
// Set REVIEW_USER="email|password" to run it against a throwaway company instead.
import { test, expect } from '@playwright/test';
import { API_BASE, BASE_URL, OWNER } from './config.js';
import { gotoApp } from './helpers.js';

test('review request switch and the Ailot rule stay the same thing', async ({ browser, request }) => {
  const [email, password] = (process.env.REVIEW_USER || `${OWNER.email}|${OWNER.password}`).split('|');
  const d = await (await request.post(`${API_BASE}/auth/login`, { data: { email, password } })).json();
  const headers = { Authorization: `Bearer ${d.token}` };
  const state = async () => (await request.get(`${API_BASE}/settings/review-request`, { headers })).json();
  const rules = async () => (await (await request.get(`${API_BASE}/company/joby-rules`, { headers })).json()).filter(r => r.is_review_request);
  const before = await state();
  test.skip(!before.rule_id, 'this company has no review rule; switching it on would create one');
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: BASE_URL, localStorage: [
    { name: 'up_token', value: d.token },
    { name: 'up_user', value: JSON.stringify({ ...d.user, permissions_resolved: d.permissions_resolved }) },
    { name: 'up_company', value: JSON.stringify(d.company) },
  ] }] } });
  const page = await ctx.newPage();
  const shot = n => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
  try {
    await request.put(`${API_BASE}/settings/review-request`, { headers, data: { enabled: true } });
    await gotoApp(page, '/settings/review-platforms');
    const card = page.getByTestId('review-request');
    const note = page.getByTestId('review-request-note');
    await expect(card.getByText('Ask for a review when a job is completed')).toBeVisible({ timeout: 20_000 });
    await expect(note).toContainText(/asked once per job|No review link yet/);
    await shot('web_on');
    const toggle = card.locator('label');
    await toggle.click();
    await expect(note).toHaveText('Off. Customers get no review request.');
    await expect.poll(async () => (await state()).enabled).toBe(false);
    expect((await rules()).map(r => r.active)).toEqual([false]);
    await shot('web_off');
    await page.reload();
    await expect(note).toHaveText('Off. Customers get no review request.', { timeout: 20_000 });
    await toggle.click();
    await expect(note).toContainText(/asked once per job|No review link yet/);
    await expect.poll(async () => (await state()).enabled).toBe(true);
    const on = await rules();
    expect(on.map(r => r.active)).toEqual([true]);
    expect(on[0].id).toBe(before.rule_id);
    await card.getByText('Edit the message in Ailot').click();
    await expect(page).toHaveURL(/settings\/automation/);
    await page.getByText(on[0].name).first().click();   // open the rule to see what it can use
    await expect(page.getByText('{{review_link}}').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('{{customer_first_name}}').first()).toBeVisible();
    await expect(page.getByText('{{review_site}}').first()).toBeVisible();
    await shot('web_ailot');
  } finally {
    await request.put(`${API_BASE}/settings/review-request`, { headers, data: { enabled: before.enabled } });
    await ctx.close();
  }
});
