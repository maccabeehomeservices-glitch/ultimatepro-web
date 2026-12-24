import { createContext, useContext, useState, useEffect } from 'react';
import api from '../lib/api';
import { getToken, getStoredUser, setStoredUser, getStoredCompany, setStoredCompany } from '../lib/auth';
import { clearSession, getCompanies, getMoreLocked, saveSession, setMoreLocked as storeMoreLocked, setCompanies as storeCompanies, tokenIsForThisTab } from '../lib/session';

export const AuthContext = createContext(null);

// Mirror backend RANK (utils/permissions.js). Used by can() for UI gating.
const RANK = { none: 0, view: 1, edit_self: 2, full: 3 };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [company, setCompany] = useState(() => getStoredCompany());
  // Companies this person accepted (one login, several companies). One company = no picker anywhere.
  const [companies, setCompanies] = useState(() => getCompanies());
  // After a password reset: other companies wait for the phone code.
  const [moreLocked, setMoreLocked] = useState(() => getMoreLocked());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }

    // Re-fetch /auth/me → refresh the resolved per-section permission levels on the
    // user so the UI can gate controls (e.g. Option B: hide the source picker when
    // jobs != full). /auth/me is the source; login fills it immediately.
    //
    // P0 (2026-08-14): this function had BOTH halves of the prod logout bug:
    //  1. Its catch cleared the session on ANY failure. A 429, a 500, a dropped
    //     wifi connection all read as "you are logged out". Prod logs show the
    //     429 at 02:43:02 doing exactly that.
    //  2. It was wired to visibilitychange AND focus, which both fire on a single
    //     tab switch: the logs show /auth/me arriving in pairs on the same second.
    //     At two calls per tab-switch it burned the auth rate-limit budget in
    //     minutes, which is what produced the 429 in the first place.
    // Now: only a genuine auth failure ends the session, and the foreground
    // re-fetch is deduped and throttled. This is a permission-freshness refresh,
    // not a heartbeat; it does not need to run on every glance at the tab.
    const refreshMe = async () => {
      try {
        const res = await api.get('/auth/me');
        const { user: u, company: c, companies: list, more_locked, permissions_resolved, toggles_resolved } = res.data;
        if (!tokenIsForThisTab()) return;       // another tab switched company meanwhile
        const up = { ...u, permissions_resolved, toggles_resolved };
        setUser(up);
        setCompany(c);
        setStoredUser(up);
        setStoredCompany(c);
        setCompanies(list || []);
        storeCompanies(list || []);
        setMoreLocked(!!more_locked);
        storeMoreLocked(more_locked);
      } catch (err) {
        // A 401 here has ALREADY been through the interceptor's refresh-and-retry,
        // so reaching this branch with a 401 means the session is truly dead and
        // the interceptor is redirecting. Anything else (429, 5xx, offline) is a
        // transient server/network condition: keep the session and the cached user,
        // and let the next foreground attempt pick up fresh permissions.
        if (err?.response?.status === 401) {
          if (err.otherCompany) return;
          clearSession();
          setUser(null);
          setCompany(null);
          setCompanies([]);
        }
      }
    };

    refreshMe().finally(() => setLoading(false));

    // P3.7: refresh permissions when the tab/window regains focus, so an owner's
    // permission change reaches a logged-in user on next foreground — no re-login.
    // Throttled (P0): visibilitychange and focus both fire on one tab switch, so
    // without this the endpoint gets hit twice per glance.
    const FOREGROUND_MIN_INTERVAL_MS = 60_000;
    let lastForegroundFetch = 0;
    const onForeground = () => {
      if (document.visibilityState !== 'visible' || !getToken()) return;
      const now = Date.now();
      if (now - lastForegroundFetch < FOREGROUND_MIN_INTERVAL_MS) return;
      lastForegroundFetch = now;
      refreshMe();
    };
    document.addEventListener('visibilitychange', onForeground);
    window.addEventListener('focus', onForeground);
    return () => {
      document.removeEventListener('visibilitychange', onForeground);
      window.removeEventListener('focus', onForeground);
    };
  }, []);

  async function login(email, password) {
    return accept((await api.post('/auth/login', { email, password })).data);
  }
  // A sign-in answer: from the password, or from the "confirm it is you" step.
  function accept(data) {
    // Carry the resolved permission levels immediately at login (no reload needed).
    setUser(saveSession(data));
    setCompany(data.company);
    setCompanies(data.companies || []);
    setMoreLocked(!!data.more_locked);
    return data;
  }

  // can(section, level): true if the user's resolved level for `section` meets or
  // exceeds `level`. Null-safe (returns false if permissions_resolved is missing).
  // The server enforces the same model (backend utils/permissions.js); screens hide what it refuses.
  function can(section, level) {
    const lvl = user?.permissions_resolved?.[section];
    return (RANK[lvl] ?? 0) >= (RANK[level] ?? 0);
  }
  // canDo(switch): an on/off permission (refunds, reopen_jobs, see_job_source, partners_send ...).
  function canDo(key) {
    // The switches travel in their own field (released Android apps read permissions_resolved as a flat map).
    return (user?.toggles_resolved ?? user?.permissions_resolved?.toggles)?.[key] === true;
  }
  // David 2026-12-19 "Can add or change tax": a session from before the switch existed has no
  // value yet and counts as allowed (the server decides either way).
  function canChangeTax() {
    return (user?.toggles_resolved ?? user?.permissions_resolved?.toggles)?.change_tax !== false;
  }
  // All jobs (calendar, map, alerts): a full jobs level, or an own-only person with "See all jobs" on.
  function seesAllJobs() {
    const lvl = user?.permissions_resolved?.jobs;
    if (!lvl || lvl === 'none') return false;
    return lvl !== 'edit_self' || canDo('see_all_jobs');
  }
  // Partners section: any of its three switches opens the Network screen.
  function canPartners() {
    return ['partners_send', 'partners_manage', 'partners_settle'].some(canDo);
  }

  async function logout() {
    try {
      // Signed out = no more alerts here, from any company. Signing in again turns them back on.
      const pushToken = localStorage.getItem('up_web_push_token');
      if (pushToken) await api.delete('/notifications/fcm-token', { data: { token: pushToken } }).catch(() => {});
      await api.post('/auth/logout');
    } catch {
      // best effort
    }
    // The next person on this device must not find these alerts, with customer names, waiting.
    try {
      const regs = await navigator.serviceWorker?.getRegistrations() || [];
      for (const r of regs) (await r.getNotifications()).forEach(n => n.close());
    } catch { /* no alerts on this browser */ }
    clearSession();
    setUser(null);
    setCompany(null);
    setCompanies([]);
  }

  const isAuthenticated = !!user && !!getToken();

  return (
    <AuthContext.Provider value={{ user, company, companies, moreLocked, loading, login, accept, logout, isAuthenticated, can, canDo, canPartners, seesAllJobs, canChangeTax }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
