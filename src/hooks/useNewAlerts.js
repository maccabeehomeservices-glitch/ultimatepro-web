import { useEffect, useRef } from 'react';
import { notificationsApi } from '../lib/api';
import { useSnackbar } from '../components/ui/Snackbar';
import { startPush } from '../lib/webPush';
import { getStoredCompany } from '../lib/auth';

// QA#145 / QA#146: when a new alert lands (customer text, lead, job...), the open web app says so:
// a short message on screen, the count in the tab title, and the app icon badge where supported.
// Works from the same unread count the bell uses, so it needs no push setup.
export default function useNewAlerts(unreadCount, refresh) {
  const { showSnack } = useSnackbar();
  const last = useRef(null);
  const baseTitle = useRef(typeof document !== 'undefined' ? document.title.replace(/^\(\d+\+?\)\s*/, '') : '');

  useEffect(() => {
    const n = unreadCount || 0;
    if (typeof document !== 'undefined') document.title = n > 0 ? `(${n > 99 ? '99+' : n}) ${baseTitle.current}` : baseTitle.current;
    try {
      if (n > 0) navigator.setAppBadge?.(n)?.catch?.(() => {});
      else navigator.clearAppBadge?.()?.catch?.(() => {});
    } catch { /* badging is optional */ }
    if (last.current !== null && n > last.current) {
      notificationsApi.list(true)
        .then(r => {
          const top = (r.data?.notifications || [])[0];
          showSnack(top ? [top.title, top.body].filter(Boolean).join(': ') : 'New notification', 'info');
        })
        .catch(() => showSnack('New notification', 'info'));
    }
    last.current = n;
  }, [unreadCount, showSnack]);

  // Pushes that arrive while the tab is open: refresh the count right away (the toast follows).
  useEffect(() => {
    let stop = () => {};
    let alive = true;
    startPush((p) => {
      refresh?.();
      // From another of this person's companies: the count above does not show it, so say it here.
      const d = p?.data || {};
      if (d.company_id && d.company_id !== getStoredCompany()?.id) showSnack(`${d.title || 'New notification'}. ${d.body || ''}`.trim(), 'info');
    }).then(fn => { if (alive) stop = fn; else fn?.(); }).catch(() => {});
    return () => { alive = false; try { stop(); } catch { /* ignore */ } };
  }, [refresh, showSnack]);
}
