// David 2026-12-25: every status change moves where a job sits in the Jobs list; moving it to Unscheduled
// erases the scheduled date and the creation date shows instead.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { API_BASE } from './config.js';
import { labeledInput } from './helpers.js';

const FILE = path.join(os.tmpdir(), `up-sits-${process.pid}.json`);
const helper = (a) => execFileSync('node', ['../backend/tests/helpers/two-company-fixture.js', a, FILE], { encoding: 'utf8' });
const SHOTS = process.env.SHOTS;
let f;
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeAll(() => { helper('up'); f = JSON.parse(fs.readFileSync(FILE, 'utf8')); });
test.afterAll(() => helper('down'));

const ymd = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d); };
const md = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(d); };

test('each status puts the job under its own day', async ({ page }) => {
  test.setTimeout(240000);
  await page.goto('/login');
  await labeledInput(page, 'Email').fill(f.people.owner0);
  await labeledInput(page, 'Password').fill(f.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL('**/dashboard');
  const token = await page.evaluate(() => localStorage.getItem('up_token'));
  const id = f.companies[0].job;
  const call = async (m, p, data) => { const r = await page.request[m](`${API_BASE}/jobs/${id}${p}`, { data, headers: { Authorization: `Bearer ${token}` } }); expect([p, data, r.status()]).toEqual([p, data, 200]); };
  const move = (status) => call('post', '/status', { status });
  const job = page.getByText(/JOB-00001/);
  const under = async (chip, there) => {
    await page.goto('/jobs');
    const loaded = page.waitForResponse(r => r.url().includes('/api/jobs?') && r.url().includes('activity_from') && r.request().method() === 'GET');
    await page.getByRole('button', { name: chip === 'Today' ? 'Yesterday' : 'Today', exact: true }).click().catch(() => {});
    await loaded.catch(() => {});
    await page.getByRole('button', { name: chip, exact: true }).click();
    if (there) await expect(job.first()).toBeVisible(); else await expect(job).toHaveCount(0);
  };

  await call('put', '', { scheduled_local: `${ymd(-1)}T10:00`, scheduled_end_local: `${ymd(-1)}T12:00` });   // scheduled yesterday, made today
  await under('Yesterday', true); await under('Today', false);
  for (const s of ['en_route', 'in_progress', 'holding', 'follow_up', 'cancelled']) {
    await move(s); await under('Yesterday', false); await under('Today', true);
    await expect(page.getByText(md(0), { exact: true }).first()).toBeVisible();   // the card prints the day it sits on, not yesterday's appointment
    await move('scheduled'); await under('Yesterday', true);
  }

  // Completed today, then the completed date changed to yesterday.
  await move('completed'); await under('Today', true);
  await call('patch', '/close-date', { close_date: ymd(-1) });
  await under('Yesterday', true); await under('Today', false);
  await move('scheduled');

  // Moved to Unscheduled on the job page: the date is gone, the creation date shows.
  await page.goto(`/jobs/${id}`);
  await expect(page.getByText('Not scheduled').first()).toHaveCount(0);
  await move('unscheduled');
  await page.reload();
  await expect(page.getByTestId('job-created')).toHaveText(/^Created \w{3} \d+, \d{4}$/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sits-detail.png` });
  await under('Yesterday', false); await under('Today', true);
  await expect(page.getByText(/^Created \w{3} \d+$/).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sits-list.png` });
  await page.getByRole('button', { name: 'All', exact: true }).first().click();
  await expect(job.first()).toBeVisible();

  // A new date: Scheduled again, on that day.
  await call('put', '', { scheduled_local: `${ymd(-1)}T15:00` });
  await under('Yesterday', true); await under('Today', false);
});
