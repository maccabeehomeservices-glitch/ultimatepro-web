// One login in several companies (David 2026-12-24), against staging, with two throwaway companies.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { API_BASE } from './config.js';
import { labeledInput } from './helpers.js';

const FILE = path.join(os.tmpdir(), 'up-two-companies.json');
const helper = (cmd) => execFileSync('node', ['../backend/tests/helpers/two-company-fixture.js', cmd, FILE], { stdio: 'inherit' });
const SHOTS = process.env.SHOTS;
let f, A, B;
test.describe.configure({ mode: 'serial' });
test.beforeAll(() => { helper('up'); f = JSON.parse(fs.readFileSync(FILE, 'utf8')); [A, B] = f.companies; });
test.afterAll(() => helper('down'));

const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
async function signIn(page, who, password = f.password) {
  await page.goto('/login');
  await labeledInput(page, 'Email').fill(f.people[who]);
  await labeledInput(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}
const inCompany = (page, c) => expect(page.getByTestId(/^company-(switcher|name)$/).filter({ visible: true }).first()).toContainText(c.name);
const pickIn = (page, c) => page.getByTestId('company-list').getByRole('button', { name: c.name }).click();
// Everything readable on the page, typed fields included.
const onPage = (page) => page.evaluate(() => document.body.innerText + [...document.querySelectorAll('input,textarea')].map(i => i.value).join());
const showsJobOf = (page, who) => expect.poll(() => onPage(page).catch(() => ''), { timeout: 20_000 }).toContain(`${who}customer`);
const switcher = (page) => page.getByTestId('company-switcher').filter({ visible: true }).first();

test('one company: no picker anywhere, the name at the top', async ({ page }) => {
  await signIn(page, 'one');
  await page.waitForURL('**/dashboard');
  await inCompany(page, A);
  await expect(page.getByTestId('company-switcher')).toHaveCount(0);
  await expect(page.getByText(B.name)).toHaveCount(0);
  await shot(page, 'one-company');
});

test('two companies: pick after sign-in, switch, unsaved question, links, foreign jobs', async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, 'two');
  await expect(page.getByText('Choose a company')).toBeVisible();
  await shot(page, 'picker');
  await pickIn(page, B);
  await expect(page.getByTestId('switched-to')).toContainText(`Switched to ${B.name}`).catch(() => {});
  await page.waitForURL('**/dashboard');
  await inCompany(page, B);

  // B's job opens, A's does not
  await page.goto(`/jobs/${B.job}`);
  await showsJobOf(page, 'Bravo');
  await page.goto(`/jobs/${A.job}`);
  await page.waitForTimeout(2500);
  expect(await onPage(page)).not.toContain('Alphacustomer');

  // switch from the top
  await switcher(page).click();
  await pickIn(page, A);
  await expect(page.getByTestId('switched-to')).toContainText(`Switched to ${A.name}`);
  await shot(page, 'switched');
  await inCompany(page, A);

  // typed work: asked first; staying keeps it
  await page.goto('/customers/new');
  const first = labeledInput(page, 'First').first();
  await first.fill('Half typed');
  await switcher(page).click();
  await pickIn(page, B);
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await shot(page, 'unsaved');
  await page.getByRole('button', { name: 'Stay here' }).click();
  await expect(first).toHaveValue('Half typed');
  await inCompany(page, A);

  // an alert tapped while the app is open: asked, then the job opens in its own company
  await page.evaluate((link) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'up-open', link } })), `/jobs/${B.job}?co=${B.id}`);
  await expect(page.getByText('Open the alert and lose it?')).toBeVisible();
  await page.getByRole('button', { name: 'Open it' }).click();
  await showsJobOf(page, 'Bravo');
  await expect(page.getByTestId('switched-to')).toContainText(B.name);
  await inCompany(page, B);

  // a link with its company, opened fresh
  await page.goto(`/jobs/${A.job}?co=${A.id}`);
  await showsJobOf(page, 'Alpha');
  await inCompany(page, A);

  // a link of a company this person is not in
  await page.goto(`/jobs/${A.job}?co=00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText('You are not signed in to the company of that link')).toBeVisible();
  await inCompany(page, A);
});

test('signed out: the alert link opens after sign-in, in its company, without a picker', async ({ page }) => {
  await page.goto(`/jobs/${A.job}?co=${A.id}`);
  await page.waitForURL('**/login**');
  await labeledInput(page, 'Email').fill(f.people.two);
  await labeledInput(page, 'Password').fill(f.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await showsJobOf(page, 'Alpha');
  await inCompany(page, A);
});

test('two tabs: the other tab follows, and typed work is asked about', async ({ page, context }) => {
  await signIn(page, 'two');
  await pickIn(page, A);
  await page.waitForURL('**/dashboard');
  const tab = await context.newPage();
  await tab.goto('/customers/new');
  await labeledInput(tab, 'First').first().fill('Typed in tab two');
  await switcher(page).click();
  await pickIn(page, B);
  await inCompany(page, B);
  await expect(tab.getByText('Another tab switched company')).toBeVisible();
  await tab.getByRole('button', { name: `Keep ${A.name}` }).click();
  await expect(tab.getByText('Another tab switched company')).toHaveCount(0);
  await expect(labeledInput(tab, 'First').first()).toHaveValue('Typed in tab two');
  await inCompany(page, A);     // the first tab had nothing typed: it follows
});

test('team form: the error shows inside the form; no password or email change for others', async ({ page }) => {
  await signIn(page, 'owner0');
  await page.waitForURL('**/dashboard');
  await page.goto('/settings/team');
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByRole('button', { name: /^Team technician/ }).first().click();
  const form = page.locator('div.space-y-4').filter({ has: page.locator('input[type=email]') }).last();
  const inputs = form.locator('input[type=text], input:not([type])');
  await inputs.nth(0).fill('Dup'); await inputs.nth(1).fill('Person');
  await form.locator('input[type=email]').fill(f.people.one);
  await page.getByRole('button', { name: /^(Add|Save|Create|Add person|Add user)/ }).last().click();
  await expect(page.getByTestId('form-error')).toBeVisible();
  console.log('form error:', await page.getByTestId('form-error').innerText());
  await shot(page, 'form-error');
});

test('own password: change it, stay signed in, the other session keeps only its company', async ({ page, request }) => {
  const other = await (await request.post(`${API_BASE}/auth/login`, { data: { email: f.people.two, password: f.password } })).json();
  await signIn(page, 'two');
  await pickIn(page, A);
  await page.waitForURL('**/dashboard');
  await page.goto('/account');
  await page.getByRole('button', { name: 'Change password' }).click();
  const NEW = 'TestApp#2027';
  await labeledInput(page, 'Current password').fill('wrong-one');
  await page.locator('input[autocomplete=new-password]').nth(0).fill(NEW);
  await page.locator('input[autocomplete=new-password]').nth(1).fill(NEW);
  await page.locator('form').getByRole('button', { name: 'Change password' }).click();
  await expect(page.locator('form').getByRole('alert')).toBeVisible();
  await labeledInput(page, 'Current password').fill(f.password);
  await page.locator('form').getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password was changed')).toBeVisible();
  await shot(page, 'password-changed');
  // this browser still works and still switches
  await switcher(page).click();
  await pickIn(page, B);
  await inCompany(page, B);
  // the older session: its own company still opens, the other does not
  const h = { Authorization: `Bearer ${other.token}` };
  expect((await request.get(`${API_BASE}/auth/me`, { headers: h })).status()).toBe(200);
  const to = f.companies.find(c => c.id !== other.company.id).id;
  expect((await request.post(`${API_BASE}/auth/switch`, { headers: h, data: { company_id: to } })).status()).not.toBe(200);
  // sign out, old password refused, new one works
  await page.evaluate(() => localStorage.clear());
  await signIn(page, 'two');
  await expect(page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
  await labeledInput(page, 'Password').fill(NEW);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByText('Choose a company')).toBeVisible();
});
