import { useState, useEffect } from 'react';
import api from '../../lib/api';
import { useNavigate } from 'react-router-dom';
import { UpBack } from '../../components/ui/icons';
import { Card } from '../../components/ui';
import { Toggle } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';

const NOTIF_KEY = 'up_notification_prefs';

const defaultPrefs = {
  new_jobs: true,
  job_status: true,
  partner_jobs: true,
  new_bookings: true,
  estimate_signed: true,
};

const PREF_KEYS = [
  { key: 'new_jobs', label: 'New Jobs', description: 'Notify when a new job is created' },
  { key: 'job_status', label: 'Job Status Updates', description: 'Notify when a job status changes' },
  { key: 'partner_jobs', label: 'Partner Jobs', description: 'Notify when a partner sends a job' },
  { key: 'new_bookings', label: 'New Bookings', description: 'Notify when an online booking is received' },
  { key: 'estimate_signed', label: 'Estimate Signed', description: 'Notify when a customer signs an estimate' },
];

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(NOTIF_KEY)) || defaultPrefs;
  } catch {
    return defaultPrefs;
  }
}

export default function Notifications() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [prefs, setPrefs] = useState(loadPrefs);

  // QA#118: preferences live on the server per user (shared with Android); localStorage is
  // only a cache so the page renders before the request returns.
  useEffect(() => {
    api.get('/settings/notifications')
      .then(async r => {
        if (!r.data) return;
        if (r.data.stored === false) {
          // first sync: keep this browser's switches and push them up instead of resetting them
          const local = loadPrefs();
          const saved = await api.put('/settings/notifications', local).catch(() => null);
          if (saved?.data) setPrefs(saved.data);
          return;
        }
        setPrefs(r.data); try { localStorage.setItem(NOTIF_KEY, JSON.stringify(r.data)); } catch { /* cache only */ }
      })
      .catch(() => {});
  }, []);

  async function handleToggle(key, value) {
    const updated = { ...prefs, [key]: value };
    setPrefs(updated);
    try {
      const r = await api.put('/settings/notifications', { [key]: value });
      if (r.data) setPrefs(r.data);
      try { localStorage.setItem(NOTIF_KEY, JSON.stringify(r.data || updated)); } catch { /* cache only */ }
      showSnack('Saved', 'success');
    } catch {
      setPrefs(prefs);
      showSnack('Failed to save', 'error');
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate('/settings')}
          className="p-2 text-muted hover:text-ink min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink">Notifications</h1>
      </div>

      <Card>
        <div className="divide-y divide-hairline">
          {PREF_KEYS.map(({ key, label, description }) => (
            <div key={key} className="flex items-center justify-between py-4 first:pt-0 last:pb-0">
              <div className="flex-1 min-w-0 pr-4">
                <p className="font-medium text-ink">{label}</p>
                <p className="text-sm text-muted">{description}</p>
              </div>
              <Toggle
                checked={Boolean(prefs[key])}
                onChange={e => handleToggle(key, e.target.checked)}
              />
            </div>
          ))}
        </div>
      </Card>
      <p className="text-xs text-muted mt-3 text-center">Preferences are saved on this device.</p>
    </div>
  );
}
