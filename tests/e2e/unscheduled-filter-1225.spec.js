// David 2026-12-25: the Unscheduled filter shows every unscheduled job, whatever the date chip.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { API_BASE } from './config.js';
import { labeledInput } from './helpers.js';

const FILE = path.join(os.tmpdir(), `up-unsched-${process.pid}.json`);
const helper = (a) => execFileSync('node', ['../backend/tests/helpers/two-company-fixture.js', a, FILE], { encoding: 'utf8' });
const SHOTS = process.env.SHOTS;
let f;
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeAll(() => { helper('up'); f = JSON.parse(fs.readFileSync(FILE, 'utf8')); });
test.afterAll(() => helper('down'));

test('an unscheduled job from another day shows when Unscheduled is picked', async ({ page }) => {
  await page.goto('/login');
  await labeledInput(page, 'Email').fill(f.people.owner0);
  await labeledInput(page, 'Password').fill(f.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL('**/dashboard');
  const token = await page.evaluate(() => localStorage.getItem('up_token'));
  const r = await page.request.post(`${API_BASE}/jobs/${f.companies[0].job}/status`, { data: { status: 'unscheduled' }, headers: { Authorization: `Bearer ${token}` } });
  expect(r.status()).toBe(200);
  const job = page.getByText(/JOB-00001/).filter({ hasNotText: 'status' });
  const pick = async (name) => {
    await page.getByLabel('Filters').click();
    await page.locator('label').filter({ hasText: new RegExp(`^${name}$`) }).click();
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
  };
  await page.goto('/jobs');
  await page.getByRole('button', { name: 'Yesterday', exact: true }).click();   // the job was made today
  await expect(page.getByText(/different filter or date range/i)).toBeVisible();
  await expect(job).toHaveCount(0);
  await pick('Unscheduled');
  await expect(job.first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/un.png` });
  await pick('Unscheduled'); await pick('Scheduled');
  await expect(job).toHaveCount(0);
});
