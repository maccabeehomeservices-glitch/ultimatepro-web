// Phone code protection (David 2026-12-24) on staging: the locked sign-in and every way back in.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { API_BASE } from './config.js';
import { labeledInput } from './helpers.js';

const FILE = path.join(os.tmpdir(), `up-person-lock-${process.pid}.json`);
const helper = (...a) => execFileSync('node', ['../backend/tests/helpers/two-company-fixture.js', a[0], FILE, ...a.slice(1)], { encoding: 'utf8' }).trim();
const SHOTS = process.env.SHOTS;
const CODE = '123456';
const SITE = API_BASE.replace(/\/api$/, '');
let f, A, B, n = 0;
test.describe.configure({ mode: 'serial' });
test.beforeAll(() => { helper('up'); f = JSON.parse(fs.readFileSync(FILE, 'utf8')); [A, B] = f.companies; });
test.afterAll(() => helper('down'));

const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const btn = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
async function signIn(page, who, password) {
  await page.goto('/login');
  await labeledInput(page, 'Email').fill(f.people[who]);
  await labeledInput(page, 'Password').fill(password);
  await btn(page, 'Sign In').click();
}
// The emailed link, opened as the person (or whoever reads that mailbox) would.
async function resetBy(page, from) {
  helper('relax', 'two');
  const pw = `TestApp#New${++n}`;
  await page.goto(`${SITE}/reset/${helper('reset', 'two', String(from))}`);
  await page.locator('#p1').fill(pw); await page.locator('#p2').fill(pw);
  await page.locator('#b').click();
  await expect(page.getByText('Password saved')).toBeVisible();
  return pw;
}
const text = (page) => page.evaluate(() => document.body.innerText);
const card = (page) => page.getByTestId('confirm-person');
const switcher = (page) => page.getByTestId('company-switcher').filter({ visible: true }).first();
const askNumber = async (page) => {
  await btn(page, 'Ask another device or my company').click();
  await expect(page.getByTestId('ask-number')).toHaveText(/^\d{6}$/);
  return page.getByTestId('ask-number').innerText();
};
const seesBoth = async (page) => {
  await expect(page.getByTestId('company-list')).toContainText(A.name);
  await expect(page.getByTestId('company-list')).toContainText(B.name);
};

test('company reset: only that company, no name of the other; then the code opens it', async ({ page }) => {
  test.setTimeout(120_000);
  const pw = await resetBy(page, 0);
  await signIn(page, 'two', pw);
  await expect(card(page)).toContainText('Text a code to');
  expect(await text(page)).not.toContain(B.name);
  await shot(page, 'lock-start');
  await btn(page, `Open only ${A.name}`).click();
  await page.waitForURL('**/dashboard');
  // a link into the other company stays shut
  await page.goto(`/jobs/${B.job}?co=${B.id}`);
  await expect(page.getByText('You are not signed in to the company of that link')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(B.name);
  await switcher(page).click();
  await btn(page, 'Open another company').click();
  await card(page).getByRole('button', { name: /^Text a code to/ }).click();
  await labeledInput(page, 'Code').fill('999999');
  await btn(page, 'Confirm').click();
  await expect(page.getByText('That code is not right')).toBeVisible();
  await expect(btn(page, /Send a new code in/)).toBeDisabled();
  await shot(page, 'lock-code');
  await labeledInput(page, 'Code').fill(CODE);
  await btn(page, 'Confirm').click();
  await expect(page.getByTestId('switched-to')).toBeVisible();
  await switcher(page).click();
  await seesBoth(page);
});

test('asked on the sign-in page: nothing opens; code, wrong backup code', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/login');
  await btn(page, 'Forgot password?').click();
  await expect(labeledInput(page, 'Password')).toHaveCount(0);
  await labeledInput(page, 'Email').fill('nobody-here@demo.local');
  await btn(page, 'Send').click();
  await expect(page.getByText('If this email has an UltimatePro sign-in')).toBeVisible();
  await shot(page, 'forgot');
  const pw = await resetBy(page, 'self');
  await signIn(page, 'two', pw);
  await expect(card(page)).toContainText('Text a code to');
  expect(await text(page)).not.toMatch(new RegExp(`${A.name}|${B.name}`));
  expect(await page.evaluate(() => localStorage.getItem('up_token'))).toBeNull();
  await btn(page, 'Use a backup code').click();
  await labeledInput(page, 'Backup code').fill('ABCDE-FGHJK');
  await btn(page, 'Confirm').click();
  await expect(page.getByText('That backup code is not right')).toBeVisible();
  await btn(page, 'Back').click();
  await card(page).getByRole('button', { name: /^Text a code to/ }).click();
  await labeledInput(page, 'Code').fill(CODE);
  await btn(page, 'Confirm').click();
  await expect(page.getByText('Choose a company')).toBeVisible();
  await seesBoth(page);
});

test('lost phone: backup codes and a new number in My Account, a signed-in device, then a company', async ({ browser }) => {
  test.setTimeout(240_000);
  const mine = await browser.newPage(), lost = await browser.newPage(), office = await browser.newPage();
  let pw = await resetBy(mine, 'self');
  await signIn(mine, 'two', pw);
  await card(mine).getByRole('button', { name: /^Text a code to/ }).click();
  await labeledInput(mine, 'Code').fill(CODE);
  await btn(mine, 'Confirm').click();
  await mine.getByTestId('company-list').getByRole('button', { name: A.name }).click();
  await mine.waitForURL('**/dashboard');
  await mine.goto('/account');
  await expect(mine.getByTestId('protection')).toBeVisible();
  await btn(mine, 'New backup codes').click();
  await labeledInput(mine, 'Current password').fill(pw);
  await btn(mine, 'Show new codes').click();
  const codes = (await mine.getByTestId('backup-codes').innerText()).split('\n');
  expect(codes).toHaveLength(8);
  await shot(mine, 'backup-codes');
  await btn(mine, 'I saved them').click();
  await btn(mine, 'Change cell phone').click();
  await labeledInput(mine, 'New cell phone').fill('(757) 555-4471');
  await labeledInput(mine, 'Current password').fill(pw);
  await btn(mine, 'Text me a code').click();
  await labeledInput(mine, 'Code').fill(CODE);
  await btn(mine, 'Confirm').click();
  await expect(mine.getByText('Your cell phone is confirmed.')).toBeVisible();
  await expect(mine.getByTestId('protection')).toContainText('**71');
  await shot(mine, 'protection');

  // backup code
  await signIn(lost, 'two', pw);
  await btn(lost, 'Use a backup code').click();
  await labeledInput(lost, 'Backup code').fill(codes[0]);
  await btn(lost, 'Confirm').click();
  await expect(lost.getByText('Choose a company')).toBeVisible();

  // approved on the device that is signed in
  await lost.evaluate(() => localStorage.clear());
  await signIn(lost, 'two', pw);
  let number = await askNumber(lost);
  await shot(lost, 'ask-number');
  await btn(mine, 'Approve another device').click();
  await labeledInput(mine, 'Number on the other device').fill(number);
  await btn(mine, 'Approve').click();
  await expect(mine.getByText('Approved.')).toBeVisible();
  await expect(lost.getByText('Choose a company')).toBeVisible({ timeout: 15_000 });

  // confirmed by company B: only B opens
  await lost.evaluate(() => localStorage.clear());
  await signIn(lost, 'two', pw);
  number = await askNumber(lost);
  await signIn(office, 'owner1', f.password);
  await office.waitForURL('**/dashboard');
  await office.goto('/settings/team');
  await office.locator('div').filter({ hasText: f.people.two }).filter({ has: office.getByRole('button', { name: '✏️' }) }).last().getByRole('button', { name: '✏️' }).first().click();
  await btn(office, 'Confirm it is them').click();
  await labeledInput(office, 'Number on their screen').fill(number);
  await shot(office, 'confirm-them');
  await btn(office, 'Yes, it is them').click();
  await expect(office.getByText('Confirmed.')).toBeVisible();
  await lost.waitForURL('**/dashboard', { timeout: 20_000 });
  await expect(lost.locator('body')).toContainText(B.name);
  await lost.waitForTimeout(3000);
  expect(lost.url()).toContain('/dashboard');
  expect(await lost.evaluate(() => JSON.stringify(localStorage))).not.toContain(A.name);
  await Promise.all([mine, lost, office].map(p => p.close()));
});

test('one company: My Account as before; joining a second one asks for the own cell', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signIn(page, 'one', f.password);
  await page.waitForURL('**/dashboard');
  await page.goto('/account');
  await expect(btn(page, 'Change password')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('protection')).toHaveCount(0);
  const own = await (await request.post(`${API_BASE}/auth/login`, { data: { email: f.people.owner1, password: f.password } })).json();
  const add = await request.post(`${API_BASE}/users`, { headers: { Authorization: `Bearer ${own.token}` }, data: { first_name: 'One', last_name: 'Testapp', email: f.people.one, role: 'technician', password: 'ignored#2026' } });
  expect(add.status()).toBe(201);
  await page.goto(`${SITE}/invite/${helper('invite', 'one', '1')}`);
  await expect(page.getByText(`Join ${B.name}`)).toBeVisible();
  await page.locator('#p0').fill(f.password);
  await page.locator('#p1').fill('TestApp#Joined'); await page.locator('#p2').fill('TestApp#Joined');
  await page.locator('#phone').fill('757 555 4482');
  await shot(page, 'join');
  await page.locator('#b').click();
  await page.locator('#code').fill(CODE);
  await shot(page, 'join-code');
  await page.locator('#b').click();
  await expect(page.getByText('Save your backup codes')).toBeVisible();
  await shot(page, 'join-done');
  await signIn(page, 'one', 'TestApp#Joined');
  await expect(page.getByText('Choose a company')).toBeVisible();

  // change email in several companies: a code is asked, then the link goes out
  await page.getByTestId('company-list').getByRole('button', { name: A.name }).click();
  await page.waitForURL('**/dashboard');
  await page.goto('/account');
  await btn(page, 'Change email').click();
  await labeledInput(page, 'New email').fill(`moved-${f.people.one}`);
  await labeledInput(page, 'Current password').fill('TestApp#Joined');
  await btn(page, 'Send link').click();
  await expect(page.getByText('we texted a code to')).toBeVisible();
  await shot(page, 'email-code');
});
