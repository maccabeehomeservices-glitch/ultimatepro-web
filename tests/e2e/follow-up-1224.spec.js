// Job follow-ups (David 2026-12-24) on staging, on throwaway companies: the date under Scheduled, and the
// Follow-up status in the status list, the filter and the badge.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { API_BASE } from './config.js';
import { labeledInput } from './helpers.js';

const FILE = path.join(os.tmpdir(), `up-follow-up-${process.pid}.json`);
const helper = (...a) => execFileSync('node', ['../backend/tests/helpers/two-company-fixture.js', a[0], FILE, ...a.slice(1)], { encoding: 'utf8' }).trim();
const SHOTS = process.env.SHOTS;
let f, A;
test.describe.configure({ mode: 'serial' });
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeAll(() => { helper('up'); f = JSON.parse(fs.readFileSync(FILE, 'utf8')); [A] = f.companies; });
test.afterAll(() => helper('down'));

const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const modal = (page) => page.locator('div.fixed.inset-0').last();
async function open(page) {
  await page.goto('/login');
  await labeledInput(page, 'Email').fill(f.people.owner0);
  await labeledInput(page, 'Password').fill(f.password);
  await btn(page, 'Sign In').click();
  await page.waitForURL('**/dashboard');
  await page.goto(`/jobs/${A.job}`);
  await expect(page.getByText('Job details').first()).toBeVisible();
}
const api = async (page, method, url, data) => {
  const token = await page.evaluate(() => localStorage.getItem('up_token'));
  const r = await page.request.fetch(`${API_BASE}${url}`, { method, data, headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status(), body: await r.json().catch(() => null) };
};
const job = async (page) => { const { body } = await api(page, 'GET', `/jobs/${A.job}`); return body.job || body; };
const setTime = (page, label) => page.getByTestId('followup-time').selectOption({ label });
async function pickNextMonth15(page) {
  await modal(page).getByRole('button', { name: /select date|\d{4}/i }).first().click();
  await btn(page, 'Next month').click();
  await page.getByRole('button', { name: / 15, \d{4}$/ }).click();
}

test('no Tags line; add, change and remove a follow-up; the status does not move', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await expect(page.getByText('Tags', { exact: true })).toHaveCount(0);
  await page.getByTestId('followup-add').scrollIntoViewIfNeeded();
  await shot(page, 'fu-button');
  await page.getByTestId('followup-add').click();
  await expect(page.getByText('We remind the technician, not the customer.')).toBeVisible();
  await page.getByTestId('followup-save').click();
  await expect(page.getByRole('alert')).toHaveText('Pick a date and a time.');
  await pickNextMonth15(page);
  await setTime(page, '10:15 AM');
  await shot(page, 'fu-card');
  await page.getByTestId('followup-save').click();
  await expect(page.getByTestId('followup-show')).toHaveText(/ 15, 10:15 AM$/);
  await shot(page, 'fu-saved');
  expect((await job(page)).status).toBe('scheduled');
  await page.getByTestId('followup-change').click();
  await setTime(page, '2:30 PM');
  await page.getByTestId('followup-save').click();
  await expect(page.getByTestId('followup-show')).toHaveText(/ 15, 2:30 PM$/);
  await page.reload();
  await expect(page.getByTestId('followup-show')).toHaveText(/ 15, 2:30 PM$/);
  await page.getByTestId('followup-remove').click();
  await expect(page.getByTestId('followup-add')).toBeVisible();
  expect((await job(page)).follow_up_at).toBeNull();
});

test('a time that has passed is refused, in words', async ({ page }) => {
  await open(page);
  await page.getByTestId('followup-add').click();
  await modal(page).getByRole('button', { name: /select date/i }).first().click();
  await btn(page, 'Previous month').click();
  await page.getByRole('button', { name: / 15, \d{4}$/ }).click();
  await setTime(page, '9:00 AM');
  await page.getByTestId('followup-save').click();
  await expect(page.getByRole('alert')).toContainText(/passed|past/i);
  expect((await job(page)).follow_up_at).toBeNull();
});

test('status Follow-up: the list, the badge, the filter; a closed job cannot move to it', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('button').filter({ hasText: /^Scheduled$/i }).first().click();
  const list = modal(page);
  await expect(list).toContainText('Follow-up');
  await shot(page, 'fu-status-list');
  await list.getByText('Follow-up', { exact: true }).click();
  await expect.poll(async () => (await job(page)).status).toBe('follow_up');
  await shot(page, 'fu-badge');
  await page.goto('/jobs');
  await page.getByLabel('Filters').click();
  await page.locator('label').filter({ hasText: /^Follow-up$/ }).click();
  await shot(page, 'fu-filter');
  await page.getByRole('button', { name: /^(Apply|Done|Show)/ }).first().click();
  await expect(page.getByText(/JOB-00001/).first()).toBeVisible();
  await shot(page, 'fu-jobs');
  await api(page, 'PUT', `/jobs/${A.job}`, { address: '2100 Parks Ave', city: 'Virginia Beach', state: 'VA', zip: '23451' });   // the server sets the pin
  await expect.poll(async () => (await job(page)).lat, { timeout: 20_000 }).toBeTruthy();
  await page.goto('/live-map'); await expect(page.getByText(/Jobs\s*\(1\)/).first()).toBeVisible(); await page.waitForTimeout(2500); await shot(page, 'fu-map');
  await page.goto('/dashboard'); await page.waitForTimeout(1500); await shot(page, 'fu-dash');

  expect((await api(page, 'POST', `/jobs/${A.job}/status`, { status: 'completed' })).status).toBe(200);
  await page.goto(`/jobs/${A.job}`);
  await page.locator('button').filter({ hasText: /^(Completed|Done)$/i }).first().click();
  await modal(page).getByText('Follow-up', { exact: true }).click();
  await expect(page.getByText(/cannot move to Follow-up/i).first()).toBeVisible();
  await shot(page, 'fu-closed');
  expect((await job(page)).status).toBe('completed');
});
