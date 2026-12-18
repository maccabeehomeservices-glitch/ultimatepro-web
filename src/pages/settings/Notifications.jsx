import { useState, useEffect } from 'react';
import api from '../../lib/api';
import { useNavigate } from 'react-router-dom';
import { UpBack } from '../../components/ui/icons';
import { Card } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import PushOnThisDevice from '../../components/PushOnThisDevice';
import { useAuth } from '../../hooks/useAuth';
import { TECH_REMINDER_OPTIONS } from '../../lib/techReminder';

const CACHE_KEY = 'up_notification_channels';
const CHANNELS = [
  { key: 'push', label: 'Push' },
  { key: 'email', label: 'Email' },
  { key: 'text', label: 'Text' },
];
const GROUP_ORDER = ['Messages', 'Jobs', 'Partners', 'Money'];

function loadCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || null; } catch { return null; }
}

// QA#147: each person picks, per kind of alert, how it reaches them: push, email, text.
// Stored on the server per user (shared with Android) via GET/PUT /settings/notifications.
export default function Notifications() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [data, setData] = useState(loadCache);
  const [saving, setSaving] = useState('');
  const { can } = useAuth();
  const canCompany = can('team_settings', 'full');
  const [techMin, setTechMin] = useState(null);       // null = not loaded (or no access)
  const [techSaving, setTechSaving] = useState(false);

  function keep(d) {
    setData(d);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch { /* cache only */ }
  }

  useEffect(() => {
    api.get('/settings/notifications').then(r => { if (r.data?.channels) keep(r.data); }).catch(() => {});
    if (canCompany) {
      api.get('/settings/tech-reminder').then(r => setTechMin(Number(r.data?.tech_reminder_minutes || 0))).catch(() => {});
    }
  }, [canCompany]);

  async function setTechReminder(m) {
    setTechSaving(true);
    try {
      const r = await api.put('/settings/tech-reminder', { tech_reminder_minutes: m });
      setTechMin(Number(r.data?.tech_reminder_minutes || 0));
      showSnack('Saved', 'success');
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save', 'error');
    } finally {
      setTechSaving(false);
    }
  }

  async function setChannel(type, channel, value) {
    if (!data) return;
    const before = data;
    const next = { ...data, channels: { ...data.channels, [type]: { ...data.channels[type], [channel]: value } } };
    setData(next);
    setSaving(`${type}.${channel}`);
    try {
      const r = await api.put('/settings/notifications', { channels: { [type]: { [channel]: value } } });
      if (r.data?.channels) keep(r.data);
      showSnack('Saved', 'success');
    } catch (err) {
      setData(before);
      showSnack(err?.response?.data?.error || 'Failed to save', 'error');
    } finally {
      setSaving('');
    }
  }

  const types = data?.types || [];
  const groups = GROUP_ORDER.map(g => ({ group: g, rows: types.filter(t => t.group === g) })).filter(g => g.rows.length);

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate('/settings')}
          aria-label="Back to settings"
          className="p-2 text-muted hover:text-ink min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink">Notifications</h1>
      </div>

      <PushOnThisDevice />

      {canCompany && techMin !== null && (
        <div data-testid="tech-reminder-card"><Card className="mb-4">
          <p className="font-semibold text-ink">Remind the tech before each job</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {TECH_REMINDER_OPTIONS.map(o => (
              <button key={o.value} type="button" disabled={techSaving}
                aria-pressed={techMin === o.value}
                onClick={() => techMin !== o.value && setTechReminder(o.value)}
                className={`min-h-[44px] px-4 rounded-full border text-sm font-medium ${techMin === o.value ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'}`}>
                {o.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted mt-2">One time for the whole company. Techs with the app get it the way they get new jobs (Push, Email, Text below). Roster techs get it by their Send jobs by setting.</p>
        </Card></div>
      )}

      {!data ? (
        <p className="text-sm text-muted">Loading...</p>
      ) : (
        <>
          <p className="text-sm text-muted mb-3">Choose how each alert reaches you. These are your own choices; other people set theirs.</p>
          {!data.has_phone && (
            <p className="text-sm text-muted mb-3">Text alerts need a mobile number on your profile.</p>
          )}
          {groups.map(({ group, rows }) => (
            <Card key={group} className="mb-4">
              <div className="flex items-center justify-between pb-2 border-b border-hairline">
                <p className="font-semibold text-ink">{group}</p>
                <div className="flex gap-1">
                  {CHANNELS.map(c => (
                    <span key={c.key} className="w-14 text-center text-xs font-medium text-muted">{c.label}</span>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-hairline">
                {rows.map(t => (
                  <div key={t.key} className="flex items-center justify-between py-3 last:pb-0">
                    <p className="flex-1 min-w-0 pr-3 text-sm text-ink">{t.label}</p>
                    <div className="flex gap-1">
                      {CHANNELS.map(c => {
                        const on = !!data.channels?.[t.key]?.[c.key];
                        const blocked = c.key === 'text' && !data.has_phone && !on;
                        return (
                          <label key={c.key} className="w-14 min-h-[44px] flex items-center justify-center cursor-pointer">
                            <input
                              type="checkbox"
                              className="w-5 h-5 accent-[var(--color-primary,#2563eb)]"
                              aria-label={`${t.label}: ${c.label}`}
                              checked={on}
                              disabled={blocked || saving === `${t.key}.${c.key}`}
                              onChange={e => setChannel(t.key, c.key, e.target.checked)}
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
          <p className="text-xs text-muted mt-3 text-center">Saved to your account. Applies on web and the app.</p>
        </>
      )}
    </div>
  );
}
