import { test, expect } from '@playwright/test';
import { ownerState, gotoApp, e2eName } from './helpers.js';
import { API_BASE, OWNER } from './config.js';

// David 2026-12-22: every schedule picker has a start AND an arrival-window end, in 15-minute steps
// (00, 15, 30, 45): New Job, Edit, and the quick change on Job Details. Staging, E2E data only.
test.use({ storageState: ownerState });

const QUARTER = /^(12|[1-9]|1[01]):(00|15|30|45) (AM|PM)$/;

async function optionTexts(select) {
  return (await select.locator('option').allTextContents()).slice(1);   // first = placeholder
}

test('Job Details: Change schedule picks date, start and end in 15-minute steps; saves the window', async ({ page, request }) => {
  const tok = (await (await request.post(`${API_BASE}/auth/login`, { data: OWNER })).json()).token;
  const H = { Authorization: `Bearer ${tok}` };
  const c = await (await request.post(`${API_BASE}/customers`, { headers: H, data: { first_name: e2eName('Sched'), last_name: 'Window', phone: '7575550162', skip_duplicate_check: true } })).json();
  const job = await (await request.post(`${API_BASE}/jobs`, { headers: H, data: {
    customer_id: c.id || c.customer?.id, title: e2eName('SchedJob'), skip_duplicate_check: true,
    scheduled_local: '2027-01-12T09:00', scheduled_end_local: '2027-01-12T11:00' } })).json();
  const jobId = job.id || job.job?.id;
  try {
    await gotoApp(page, `/jobs/${jobId}`);
    await expect(page.getByTestId('sched-show').first()).toContainText('9:00 AM – 11:00 AM');
    await page.getByTestId('sched-change').first().click();
    const start = page.getByTestId('sched-start');
    const end = page.getByTestId('sched-end');
    await expect(start).toHaveValue('09:00');
    await expect(end).toHaveValue('11:00');
    const opts = await optionTexts(start);
    expect(opts).toHaveLength(96);
    expect(opts.every((o) => QUARTER.test(o))).toBe(true);
    expect((await optionTexts(end)).every((o) => QUARTER.test(o))).toBe(true);
    // End before start: refused, nothing saved.
    await start.selectOption('14:00');
    await end.selectOption('13:45');
    await page.getByTestId('sched-save').click();
    await expect(page.getByRole('alert')).toContainText('end must be after the start');
    // 2 to 4 PM.
    await end.selectOption('16:00');
    await page.getByTestId('sched-save').click();
    await expect(page.getByTestId('sched-show').first()).toContainText('2:00 PM – 4:00 PM');
    const after = await (await request.get(`${API_BASE}/jobs/${jobId}`, { headers: H })).json();
    const j = after.job || after;
    expect(new Date(j.scheduled_end) - new Date(j.scheduled_start)).toBe(2 * 60 * 60 * 1000);
    // No end time clears the window.
    await page.getByTestId('sched-change').first().click();
    await page.getByTestId('sched-end').selectOption('');
    await page.getByTestId('sched-save').click();
    await expect(page.getByTestId('sched-show').first()).not.toContainText('–');
    const cleared = await (await request.get(`${API_BASE}/jobs/${jobId}`, { headers: H })).json();
    expect((cleared.job || cleared).scheduled_end).toBeNull();
  } finally {
    await request.delete(`${API_BASE}/jobs/${jobId}`, { headers: H });
  }
});

test('New Job: Time and Arrival window end offer only 15-minute steps', async ({ page }) => {
  await gotoApp(page, '/jobs/new');
  const t = page.getByTestId('job-time');
  await expect(t).toBeVisible();
  const opts = await optionTexts(t);
  expect(opts).toHaveLength(96);
  expect(opts.every((o) => QUARTER.test(o))).toBe(true);
  await expect(page.getByTestId('job-end-time')).toBeDisabled();
  await t.selectOption('14:00');
  const e = page.getByTestId('job-end-time');
  await expect(e).toBeEnabled();
  expect((await optionTexts(e)).every((o) => QUARTER.test(o))).toBe(true);
});
