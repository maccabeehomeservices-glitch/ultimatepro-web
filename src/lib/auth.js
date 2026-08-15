export function getToken() {
  return localStorage.getItem('up_token');
}

export function setToken(t) {
  localStorage.setItem('up_token', t);
}

export function clearToken() {
  localStorage.removeItem('up_token');
}

export function getCurrentUser() {
  try {
    const token = getToken();
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = parts[1];
    const padded = payload + '=='.slice(0, (4 - (payload.length % 4)) % 4);
    const decoded = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

export function getStoredUser() {
  return JSON.parse(localStorage.getItem('up_user') || 'null');
}

export function setStoredUser(u) {
  localStorage.setItem('up_user', JSON.stringify(u));
}

export function getStoredCompany() {
  return JSON.parse(localStorage.getItem('up_company') || 'null');
}

// ─── Login failure messages ──────────────────────────────────────────────────
// P0 (2026-08-14). Login.jsx used to read `err.response.data.message`, but the
// backend has always sent `{ error }`: the field never resolved, so EVERY failure
// fell through to a hardcoded "Invalid email or password". David saw exactly that
// while he was actually being rate-limited (prod log: two 429s on /api/auth/login
// at 02:43:23 and 02:43:33) having typed the correct password.
//
// Branch on STATUS first: that is what the server controls reliably. The backend
// `reason` code refines it; prose is the last resort, never the signal.
export function loginErrorMessage(err) {
  const status = err?.response?.status;
  const data   = err?.response?.data;

  // No response at all: DNS, offline, CORS, server down.
  if (!err?.response) {
    return 'Cannot reach the server. Check your connection and try again.';
  }
  if (status === 429 || data?.reason === 'rate_limited') {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (status >= 500) {
    return 'Something went wrong on our end. Please try again in a moment.';
  }
  if (status === 403 && data?.reason === 'account_deactivated') {
    return data.error;
  }
  if (status === 401) {
    return 'Invalid email or password. Please try again.';
  }
  // 400s from express-validator carry a genuinely useful per-field message.
  return data?.error || 'Could not sign you in. Please try again.';
}

export function setStoredCompany(c) {
  localStorage.setItem('up_company', JSON.stringify(c));
}
