import { test, expect } from '@playwright/test';
import { ownerState, labeledInput } from './helpers.js';
import { API_BASE, OWNER } from './config.js';

/**
 * session-recovery.spec.js: the P0 journey, end to end.
 *
 * The 2026-08-14 prod incident: an expired-or-rejected access token ended the
 * session outright, because the axios interceptor hard-logged-out on ANY 401 and
 * nothing ever called /auth/refresh (despite the refresh token being stored at
 * login since forever). These tests drive the real browser through the exact
 * sequence and assert the user STAYS logged in.
 *
 * "Forced 401" here means putting a genuinely expired/invalid access token into
 * localStorage: the same state the browser reaches on its own after the access
 * token's 7d lifetime, just without waiting a week.
 */

test.use({ storageState: ownerState });

// A structurally valid JWT that this backend will reject: real header/payload
// shape, signed with nonsense. Produces a 401 from the auth middleware, which is
// precisely the trigger the interceptor must recover from rather than log out on.
const REJECTED_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' +
  '.eyJpZCI6IjAwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwMCIsImlhdCI6MTAwMDAwMDAwMCwiZXhwIjoxMDAwMDAwMDAxfQ' +
  '.bm90LWEtcmVhbC1zaWduYXR1cmUtYXQtYWxs';

test('forced 401 then silent refresh: user stays logged in (the P0 journey)', async ({ page }) => {
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/dashboard/);

  const before = await page.evaluate(() => localStorage.getItem('up_token'));
  expect(before).toBeTruthy();

  // Break ONLY the access token. The refresh token stays valid, which is exactly
  // the "access token expired, session still legitimate" state.
  await page.evaluate((bad) => localStorage.setItem('up_token', bad), REJECTED_JWT);

  // Watch what the app actually does on the wire.
  const refreshCalls = [];
  const meCalls = [];
  page.on('response', (res) => {
    const u = res.url();
    if (u.includes('/api/auth/refresh')) refreshCalls.push(res.status());
    if (u.includes('/api/auth/me')) meCalls.push(res.status());
  });

  // Navigate so the app fires authenticated requests with the broken token.
  await page.goto('/customers');
  await page.waitForLoadState('networkidle');

  // 1. It did NOT bounce to /login.
  await expect(page).toHaveURL(/\/customers/);

  // 2. It actually called the refresh endpoint, and that call succeeded.
  expect(refreshCalls.length).toBeGreaterThan(0);
  expect(refreshCalls).toContain(200);

  // 3. The stored access token was replaced with a working one.
  const after = await page.evaluate(() => localStorage.getItem('up_token'));
  expect(after).toBeTruthy();
  expect(after).not.toBe(REJECTED_JWT);

  // 4. The retried request succeeded, so real content renders.
  expect(meCalls).toContain(200);
  await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();

  // 5. Still authenticated on a fresh navigation, with no login redirect.
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText(/Hello,/i)).toBeVisible();
});

test('a 429 does NOT end the session (the exact prod failure)', async ({ page }) => {
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');

  const tokenBefore = await page.evaluate(() => localStorage.getItem('up_token'));

  // Force every /auth/me to come back rate-limited, the way prod did at 02:43:02.
  // Before the fix, useAuth's bare catch wiped the token right here.
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'Too many attempts. Please wait a few minutes and try again.',
        reason: 'rate_limited',
      }),
    })
  );

  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');

  // Session survives a 429: still on the dashboard, token intact.
  await expect(page).toHaveURL(/\/dashboard/);
  const tokenAfter = await page.evaluate(() => localStorage.getItem('up_token'));
  expect(tokenAfter).toBe(tokenBefore);
});

test('a 5xx does NOT end the session', async ({ page }) => {
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  const tokenBefore = await page.evaluate(() => localStorage.getItem('up_token'));

  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'Something went wrong. Please try again.',
        reason: 'server_error',
      }),
    })
  );

  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');

  await expect(page).toHaveURL(/\/dashboard/);
  expect(await page.evaluate(() => localStorage.getItem('up_token'))).toBe(tokenBefore);
});

test('when refresh itself fails, the app DOES log out (no infinite retry loop)', async ({ page }) => {
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');

  // Break BOTH tokens: the access token is rejected AND the refresh cannot save it.
  // This is a genuinely dead session and must land on /login.
  await page.evaluate((bad) => {
    localStorage.setItem('up_token', bad);
    localStorage.setItem('up_refresh_token', 'not.a.valid.refresh.token');
  }, REJECTED_JWT);

  const refreshCalls = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/auth/refresh')) refreshCalls.push(res.status());
  });

  await page.goto('/customers');
  await page.waitForURL(/\/login/, { timeout: 20_000 });
  await expect(page).toHaveURL(/\/login/);

  // One refresh attempt per failed request, never a runaway loop.
  expect(refreshCalls.length).toBeGreaterThan(0);
  expect(refreshCalls.length).toBeLessThan(10);
  expect(refreshCalls.every((s) => s === 401)).toBe(true);

  // Session storage is fully cleared.
  const left = await page.evaluate(() => ({
    token: localStorage.getItem('up_token'),
    refresh: localStorage.getItem('up_refresh_token'),
    user: localStorage.getItem('up_user'),
  }));
  expect(left.token).toBeNull();
  expect(left.refresh).toBeNull();
  expect(left.user).toBeNull();
});

// Login error messages (P0 item 5).
// These run WITHOUT the owner storageState so the login form is reachable.
test.describe('login errors say what actually went wrong', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('wrong password shows a credentials message', async ({ page }) => {
    await page.goto('/login');
    await labeledInput(page, 'Email').fill(OWNER.email);
    await labeledInput(page, 'Password').fill('definitely-not-the-password');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByText(/invalid email or password/i)).toBeVisible();
  });

  test('rate-limited says "wait a few minutes", NOT "invalid email or password"', async ({ page }) => {
    // The prod bug in one assertion: David typed the RIGHT password, was rate
    // limited, and was told his credentials were wrong.
    await page.route('**/api/auth/login', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Too many attempts. Please wait a few minutes and try again.',
          reason: 'rate_limited',
        }),
      })
    );

    await page.goto('/login');
    await labeledInput(page, 'Email').fill(OWNER.email);
    await labeledInput(page, 'Password').fill(OWNER.password);
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByText(/too many attempts/i)).toBeVisible();
    await expect(page.getByText(/invalid email or password/i)).toHaveCount(0);
  });

  test('server error says "something went wrong", NOT a credentials message', async ({ page }) => {
    await page.route('**/api/auth/login', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Something went wrong. Please try again.',
          reason: 'server_error',
        }),
      })
    );

    await page.goto('/login');
    await labeledInput(page, 'Email').fill(OWNER.email);
    await labeledInput(page, 'Password').fill(OWNER.password);
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByText(/something went wrong/i)).toBeVisible();
    await expect(page.getByText(/invalid email or password/i)).toHaveCount(0);
  });

  test('unreachable server says so, NOT a credentials message', async ({ page }) => {
    await page.route('**/api/auth/login', (route) => route.abort('failed'));

    await page.goto('/login');
    await labeledInput(page, 'Email').fill(OWNER.email);
    await labeledInput(page, 'Password').fill(OWNER.password);
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByText(/cannot reach the server/i)).toBeVisible();
    await expect(page.getByText(/invalid email or password/i)).toHaveCount(0);
  });
});

// Guard against the config import being dropped by a future refactor: these
// specs are only safe because they point at staging (config.js asserts it).
test('sanity: suite is pointed at staging, never prod', () => {
  expect(API_BASE).toMatch(/staging/i);
  expect(API_BASE).not.toMatch(/ultimatepro\.pro/i);
});
