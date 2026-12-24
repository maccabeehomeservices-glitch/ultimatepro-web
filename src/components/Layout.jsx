import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Link, Outlet } from 'react-router-dom';
import { UpBell } from './ui/icons';
import CompanySwitcher from './CompanySwitcher';
import Sidebar from './Sidebar';
import BottomNav from './BottomNav';
import api, { notificationsApi } from '../lib/api';
import { registerSender } from '../lib/photoQueue';
import useNewAlerts from '../hooks/useNewAlerts';

const STORAGE_KEY = 'up_sidebar_collapsed';

function readInitialCollapsed() {
  if (typeof window === 'undefined') return false;
  // Mirror index.html anti-flash script exactly so React state agrees with
  // the pre-mount data-sidebar attribute.
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return window.innerWidth < 1024; // Apple HIG default
  } catch {
    return false;
  }
}

export default function Layout() {
  // David 2026-12-22: job photos kept in this browser upload from any page of the signed-in app.
  useEffect(() => registerSender('app', ({ jobId, purpose, clientId, form, pass }) => {
    const opts = { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000,
      params: { entity_type: 'job', entity_id: jobId, purpose, client_id: clientId } };
    // pass = the photo was taken in another of this person's companies: it goes up there.
    return pass
      ? axios.post(`${api.defaults.baseURL}/uploads`, form, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${pass}` } })
      : api.post('/uploads', form, opts);
  }), []);
  const [unreadCount, setUnreadCount] = useState(0);
  const [collapsed, setCollapsed] = useState(readInitialCollapsed);
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1024));

  const fetchCount = useCallback(() => notificationsApi.getUnreadCount()
    .then(r => setUnreadCount(r.data?.unread_count || 0))
    .catch(() => {}), []);

  useEffect(() => {
    fetchCount();
    const interval = setInterval(fetchCount, 30000);
    const onFocus = () => fetchCount();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(interval); window.removeEventListener('focus', onFocus); };
  }, [fetchCount]);

  // QA#145/146: on-screen message, tab title count and app badge when a new alert lands.
  useNewAlerts(unreadCount, fetchCount);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Keep <html data-sidebar> in sync with React state (also covers any divergence
  // between the inline script and React on first render).
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (collapsed) document.documentElement.setAttribute('data-sidebar', 'collapsed');
    else document.documentElement.removeAttribute('data-sidebar');
  }, [collapsed]);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(STORAGE_KEY, String(next)); } catch {}
      return next;
    });
  }, []);

  const sidebarWidth = collapsed ? 64 : 240;
  const isDesktop = vw >= 768;

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar (auto-hidden below md via internal class) */}
      <Sidebar collapsed={collapsed} onToggle={toggle} />

      {/* Mobile top bar — P3.1d: brass shine hairline instead of a plain border */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-12 bg-card flex items-center px-4 z-20">
        <div className="flex-1 min-w-0 flex items-center justify-center">
          <CompanySwitcher size={28} nameClass="font-semibold text-ink text-base" />
        </div>
        <Link to="/notifications" className="relative p-2 text-muted hover:text-blue transition-colors">
          <UpBell size={20} />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 bg-red-500 text-white text-[9px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center leading-none">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Link>
      </div>
      {/* Shine hairline under the mobile top bar (flag b) */}
      <div className="md:hidden fixed top-12 left-0 right-0 h-0.5 z-20" style={{ background: 'var(--shine)' }} />

      {/* Main content — margin-left animates with sidebar width on desktop */}
      <div
        className="transition-[margin-left] duration-200 ease-in-out"
        style={{ marginLeft: isDesktop ? sidebarWidth : 0 }}
      >
        <main className="pt-12 md:pt-0 pb-[calc(56px+env(safe-area-inset-bottom,0px))] md:pb-0 min-h-dvh">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom nav — unchanged */}
      <BottomNav />
    </div>
  );
}
