import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { settingsApi } from '../../lib/api';
import { Button, Toggle } from '../../components/ui';
import TimeField from '../../components/ui/TimeField';
import { useAuth } from '../../hooks/useAuth';

const PLATFORM_TEMPLATES = [
  { name: 'Google',    icon: '🔍', url_prefix: 'https://g.page/r/' },
  { name: 'Yelp',     icon: '⭐', url_prefix: 'https://www.yelp.com/writeareview/biz/' },
  { name: 'Facebook', icon: '📘', url_prefix: 'https://www.facebook.com/' },
  { name: 'Thumbtack',icon: '📌', url_prefix: 'https://www.thumbtack.com/' },
  { name: 'Angi',     icon: '🏠', url_prefix: 'https://www.angi.com/' },
  { name: 'BBB',      icon: '🏛️', url_prefix: 'https://www.bbb.org/' },
];

const EMPTY_FORM = { name: '', url: '' };

function getPlatformName(p) { return p.platform_name || p.name || ''; }
function getPlatformIcon(p) {
  const name = getPlatformName(p);
  return PLATFORM_TEMPLATES.find(t => t.name === name)?.icon || '🌐';
}

export default function ReviewPlatforms() {
  const navigate = useNavigate();
  const [platforms, setPlatforms] = useState([]);
  const { can } = useAuth();
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingPlatform, setEditingPlatform] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [snack, setSnack] = useState(null);
  const [ask, setAsk] = useState(null);   // the review request rule and the company's own limits
  const [days, setDays] = useState('');
  const [askSaving, setAskSaving] = useState(false);

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(() => setSnack(null), 3000);
    return () => clearTimeout(t);
  }, [snack]);

  async function load() {
    try {
      const res = await settingsApi.getReviewPlatforms();
      setPlatforms(res.data || []);
      const a = (await settingsApi.getReviewRequest()).data;
      setAsk(a); setDays(a.max_age_days ? String(a.max_age_days) : '');
    } catch {
      setSnack({ msg: 'Failed to load platforms', error: true });
    } finally {
      setLoading(false);
    }
  }

  async function saveAsk(changes) {
    if (askSaving || !ask) return;
    setAskSaving(true);
    try {
      const res = await settingsApi.setReviewRequest(changes);
      setAsk(res.data); setDays(res.data.max_age_days ? String(res.data.max_age_days) : '');
    } catch (e) {
      setDays(ask.max_age_days ? String(ask.max_age_days) : '');
      setSnack({ msg: e.response?.data?.error || 'Failed to update', error: true });
    } finally {
      setAskSaving(false);
    }
  }

  const availableTemplates = PLATFORM_TEMPLATES.filter(
    t => !platforms.some(p => getPlatformName(p) === t.name)
  );

  function openAdd() {
    setForm(EMPTY_FORM);
    setEditingPlatform(null);
    setShowForm(true);
  }

  function openTemplate(t) {
    setForm({ name: t.name, url: t.url_prefix });
    setEditingPlatform(null);
    setShowForm(true);
  }

  function openEdit(platform) {
    setForm({ name: getPlatformName(platform), url: platform.url || '' });
    setEditingPlatform(platform);
    setShowForm(true);
  }

  async function toggleEnabled(platform) {
    try {
      await settingsApi.updateReviewPlatform(platform.id, { is_active: !platform.is_active });
      load();
    } catch {
      setSnack({ msg: 'Failed to update', error: true });
    }
  }

  async function setAsDefault(platform) {
    try {
      await settingsApi.updateReviewPlatform(platform.id, { is_default: true });
      load();
      setSnack({ msg: 'Default platform set', error: false });
    } catch {
      setSnack({ msg: 'Failed to update', error: true });
    }
  }

  async function handleSave() {
    if (!form.name.trim()) { setSnack({ msg: 'Platform name is required', error: true }); return; }
    if (!form.url.trim()) { setSnack({ msg: 'Review URL is required', error: true }); return; }
    setSaving(true);
    try {
      const payload = { name: form.name.trim(), url: form.url.trim() };
      if (editingPlatform) {
        await settingsApi.updateReviewPlatform(editingPlatform.id, payload);
        setSnack({ msg: 'Platform updated', error: false });
      } else {
        await settingsApi.createReviewPlatform(payload);
        setSnack({ msg: 'Platform added', error: false });
      }
      setShowForm(false);
      load();
    } catch (e) {
      setSnack({ msg: e.response?.data?.error || 'Failed to save', error: true });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    try {
      await settingsApi.deleteReviewPlatform(id);
      setShowDeleteConfirm(null);
      load();
      setSnack({ msg: 'Platform removed', error: false });
    } catch (e) {
      setSnack({ msg: e.response?.data?.error || 'Failed to delete', error: true });
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-4 pb-24">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => navigate('/settings')}
          className="text-muted hover:text-ink text-2xl min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          ←
        </button>
        <h1 className="text-xl font-bold text-ink flex-1">Review Platforms</h1>
        {can('team_settings','full') && (
        <Button onClick={openAdd}>
          + Add
        </Button>
        )}
      </div>

      {/* David 2026-12-24: the same rule as Settings, Ailot. One switch, one send. */}
      {ask && (
        <div className="bg-card rounded-2xl shadow-sm border border-hairline p-4 mb-6" data-testid="review-request">
          <div className="flex items-center justify-between gap-3">
            <span className="font-semibold text-ink">Ask for a review when a job is completed</span>
            <Toggle checked={!!ask.enabled} onChange={() => saveAsk({ enabled: !ask.enabled })} disabled={!can('team_settings','full')} />
          </div>
          <p className="text-sm text-muted mt-1" data-testid="review-request-note">
            {!ask.enabled ? 'Off. Customers get no review request.'
              : ask.has_link ? `Each customer is asked once per job, with your ${ask.review_site} link.`
              : 'No review link yet, so the message goes out without the review line. Add a platform below.'}
          </p>
          <button onClick={() => navigate('/settings/automation')} className="text-sm text-blue font-semibold mt-1 min-h-[44px]">
            Edit the message in Ailot
          </button>
          {/* David 2026-12-24: no fixed limits; each company sets its own. Both off to start. */}
          <div className="border-t border-hairline mt-2 pt-3" data-testid="review-night">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-ink text-sm">Hold messages at night</span>
              <Toggle checked={!!ask.night_hold} onChange={() => saveAsk({ night_hold: !ask.night_hold })} disabled={!can('team_settings','full')} />
            </div>
            {ask.night_hold ? (
              <>
                <div className="flex items-center gap-2 mt-2 text-sm text-ink">
                  <span>From</span>
                  <TimeField value={ask.night_from} aria-label="Night starts" testId="review-night-from" disabled={!can('team_settings','full')}
                    onChange={e => e.target.value && saveAsk({ night_from: e.target.value })}
                    className="flex-1 min-w-0 rounded-xl border border-hairline px-2 py-2 text-sm bg-card min-h-[44px]" />
                  <span>to</span>
                  <TimeField value={ask.night_until} aria-label="Night ends" testId="review-night-until" disabled={!can('team_settings','full')}
                    onChange={e => e.target.value && saveAsk({ night_until: e.target.value })}
                    className="flex-1 min-w-0 rounded-xl border border-hairline px-2 py-2 text-sm bg-card min-h-[44px]" />
                </div>
                <p className="text-sm text-muted mt-1">Messages from these hours go out when they end, in the job's local time.</p>
              </>
            ) : <p className="text-sm text-muted mt-1">Off. Messages go out at any hour.</p>}
          </div>
          <div className="border-t border-hairline mt-3 pt-3" data-testid="review-age">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-ink text-sm">Skip old visits</span>
              <Toggle checked={!!ask.max_age_days} onChange={() => saveAsk({ max_age_days: ask.max_age_days ? null : 7 })} disabled={!can('team_settings','full')} />
            </div>
            {ask.max_age_days ? (
              <>
                <div className="flex items-center gap-2 mt-2 text-sm text-ink">
                  <span>Older than</span>
                  <input type="number" inputMode="numeric" min="1" max="365" value={days} aria-label="Days" data-testid="review-age-days" disabled={!can('team_settings','full')}
                    onChange={e => setDays(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }}
                    onBlur={() => { if (days !== String(ask.max_age_days)) saveAsk({ max_age_days: Number(days) }); }}
                    className="w-20 rounded-xl border border-hairline px-2 py-2 text-sm bg-card min-h-[44px]" />
                  <span>days</span>
                </div>
                <p className="text-sm text-muted mt-1">No message when the visit was longer ago than this. A job never scheduled counts from the day it was made.</p>
              </>
            ) : <p className="text-sm text-muted mt-1">Off. Old jobs get the message too when they are completed.</p>}
          </div>
        </div>
      )}

      {/* Quick-add templates */}
      {availableTemplates.length > 0 && (
        <div className="mb-6">
          <p className="text-xs font-bold text-blue uppercase tracking-wider mb-2">QUICK ADD</p>
          <div className="flex flex-wrap gap-2">
            {availableTemplates.map(t => (
              <Button
                key={t.name}
                variant="ghost"
                onClick={() => openTemplate(t)}
              >
                <span>{t.icon}</span>
                <span>{t.name}</span>
                <span className="text-blue">+</span>
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Platform list */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-blue border-t-transparent rounded-full animate-spin" />
        </div>
      ) : platforms.length === 0 ? (
        <div className="text-center py-12 text-muted">
          <p className="text-lg font-medium">No platforms yet</p>
          <p className="text-sm mt-1">Add review platforms to include links in payment receipts</p>
        </div>
      ) : (
        <div className="space-y-3">
          {platforms.map(platform => (
            <div
              key={platform.id}
              className="bg-card rounded-2xl shadow-sm border border-hairline p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-2xl shrink-0">{getPlatformIcon(platform)}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-ink">{getPlatformName(platform)}</span>
                      {platform.is_default && (
                        <span className="text-xs bg-blue-100 text-blue px-2 py-0.5 rounded-full font-semibold shrink-0">
                          Default
                        </span>
                      )}
                    </div>
                    {platform.url && (
                      <div className="text-xs text-muted mt-0.5 truncate max-w-[200px]">
                        {platform.url}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Enabled toggle */}
                  <button
                    onClick={() => toggleEnabled(platform)}
                    className={`relative w-10 h-6 rounded-full transition-colors ${
                      platform.is_active !== false ? 'bg-blue' : 'bg-gray-300'
                    }`}
                  >
                    <div
                      className={`absolute top-1 w-4 h-4 bg-card rounded-full shadow transition-transform ${
                        platform.is_active !== false ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>

                  {/* Set default */}
                  {!platform.is_default && platform.is_active !== false && (
                    <Button
                      variant="ghost"
                      onClick={() => setAsDefault(platform)}
                    >
                      Default
                    </Button>
                  )}

                  {/* Edit */}
                  <button
                    onClick={() => openEdit(platform)}
                    className="p-2 text-muted hover:text-blue hover:bg-blue-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    ✏️
                  </button>

                  {/* Delete */}
                  <button
                    onClick={() => setShowDeleteConfirm(platform)}
                    className="p-2 text-muted hover:text-red-500 hover:bg-red-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {showForm && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowForm(false)}
        >
          <div
            className="bg-card rounded-2xl p-6 max-w-md w-full"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-ink mb-4">
              {editingPlatform ? 'Edit Platform' : 'Add Review Platform'}
            </h3>
            <div className="space-y-3">
              <input
                className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                placeholder="Platform Name *"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              />
              <input
                className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                placeholder="Review URL * (full link to your review page)"
                value={form.url}
                onChange={e => setForm(f => ({ ...f, url: e.target.value }))}
              />
            </div>
            <div className="flex gap-3 mt-6">
              <Button
                variant="ghost-muted"
                onClick={() => setShowForm(false)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving}
                className="flex-1"
              >
                {saving ? 'Saving...' : editingPlatform ? 'Save Changes' : 'Add Platform'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowDeleteConfirm(null)}
        >
          <div
            className="bg-card rounded-2xl p-6 max-w-sm w-full"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-ink mb-2">Remove Platform?</h3>
            <p className="text-ink mb-6">
              <strong>{getPlatformName(showDeleteConfirm)}</strong> will be removed.
              Receipts will no longer include a review link from this platform.
            </p>
            <div className="flex gap-3">
              <Button
                variant="ghost-muted"
                onClick={() => setShowDeleteConfirm(null)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={() => handleDelete(showDeleteConfirm.id)}
                variant="danger"
                className="flex-1"
              >
                Remove
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Snackbar */}
      {snack && (
        <div
          onClick={() => setSnack(null)}
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 px-6 py-3 rounded-xl shadow-lg text-white text-sm z-50 cursor-pointer whitespace-nowrap ${
            snack.error ? 'bg-red-600' : 'bg-green-600'
          }`}
        >
          {snack.msg}
        </div>
      )}
    </div>
  );
}
