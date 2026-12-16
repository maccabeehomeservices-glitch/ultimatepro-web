import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { sourcesApi } from '../../lib/api';
import { Button } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';

const TABS = ['Contacts', 'Ad Channels', 'Commission'];

const EMPTY_CONTACT = {
  name: '', company_name: '', phone: '', email: '',
  profit_allocation_pct: '', notes: '',
  contact_name: '', lead_phones: '', pay_method: '', pay_details: '', auto_dispatch: false,
  notify_scheduled: 'manual', notify_en_route: 'manual', notify_arrived: 'manual', notify_completed: 'manual', notify_cancelled: 'manual',
};
// David's 102: what we tell the source, per event. Same list and words as Android JobSourcesScreen.
const NOTIFY_EVENTS = [
  ['notify_scheduled', 'Scheduled'],
  ['notify_en_route', 'On the way'],
  ['notify_arrived', 'Arrived'],
  ['notify_completed', 'Job closing'],
  ['notify_cancelled', 'Cancelled'],
];
const NOTIFY_MODES = [['auto', 'Automatic'], ['manual', 'Manual'], ['off', 'Off']];
const PAY_LABELS = { check: 'Check', ach: 'Bank transfer (ACH)', zelle: 'Zelle', cash: 'Cash', card: 'Card', paypal: 'PayPal', venmo: 'Venmo', other: 'Other' };
function fmtPhone(d) { const x = String(d || '').replace(/\D/g, '').slice(-10); return x.length === 10 ? `(${x.slice(0,3)}) ${x.slice(3,6)}-${x.slice(6)}` : d; }
const EMPTY_RULE = {
  rule_type: '', job_source_id: '', ad_channel_id: '', tech_commission_pct: '', notes: '',
};

// QA#148: declared at module level so React keeps it between renders.
function Toggle({ on, onChange }) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${on ? 'bg-blue' : 'bg-gray-300'}`}
    >
      <div className={`absolute top-1 w-4 h-4 bg-card rounded-full shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-1'}`} />
    </button>
  );
}

export default function JobSources() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(0);

  // Data
  const [contacts, setContacts] = useState([]);
  const [channels, setChannels] = useState([]);
  const [rules, setRules] = useState([]);
  const { can } = useAuth();
  const canEdit = can('job_sources_commissions', 'full');
  const [meta, setMeta] = useState({ pay_methods: [], can_see_rates: false });
  const [loading, setLoading] = useState(true);

  // Contact state
  const [showContactForm, setShowContactForm] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [contactForm, setContactForm] = useState(EMPTY_CONTACT);
  const [deleteContactTarget, setDeleteContactTarget] = useState(null);

  // Channel state
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [editingChannel, setEditingChannel] = useState(null);
  const [channelName, setChannelName] = useState('');

  // Rule state
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [ruleForm, setRuleForm] = useState(EMPTY_RULE);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState(null);

  const [saving, setSaving] = useState(false);
  const [snack, setSnack] = useState(null);

  useEffect(() => { loadAll(); }, []);
  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(() => setSnack(null), 3000);
    return () => clearTimeout(t);
  }, [snack]);

  function showMsg(msg, error = false) { setSnack({ msg, error }); }

  async function loadAll() {
    setLoading(true);
    try {
      const [c, ch, r] = await Promise.all([
        sourcesApi.getContacts(),
        sourcesApi.getChannels(),
        sourcesApi.getCommissionRules(),
      ]);
      setContacts(c.data || []);
      setChannels(ch.data || []);
      setRules(r.data || []);
      sourcesApi.getMeta().then(m => setMeta(m.data || {})).catch(() => {});
    } catch {
      showMsg('Failed to load', true);
    } finally {
      setLoading(false);
    }
  }

  // ─── Source Contacts ────────────────────────────────────────────────────────

  function openAddContact() {
    setContactForm(EMPTY_CONTACT);
    setEditingContact(null);
    setShowContactForm(true);
  }

  function openEditContact(c) {
    setContactForm({
      name: c.name || '',
      company_name: c.company_name || '',
      phone: c.phone || '',
      email: c.email || '',
      profit_allocation_pct: c.profit_allocation_pct?.toString() || '0',
      notes: c.notes || '',
      ...Object.fromEntries(NOTIFY_EVENTS.map(([k]) => [k, c[k] || 'manual'])),
      contact_name: c.contact_name || '',
      lead_phones: (c.lead_phones || []).map(fmtPhone).join('\n'),
      pay_method: c.pay_method || '',
      pay_details: c.pay_details || '',
      auto_dispatch: !!c.auto_dispatch,
    });
    setEditingContact(c);
    setShowContactForm(true);
  }

  async function saveContact() {
    if (!contactForm.name.trim()) { showMsg('Name is required', true); return; }
    setSaving(true);
    try {
      const payload = {
        name: contactForm.name.trim(),
        company_name: contactForm.company_name.trim() || null,
        phone: contactForm.phone.trim() || null,
        email: contactForm.email.trim() || null,
        contact_name: contactForm.contact_name.trim() || null,
        lead_phones: contactForm.lead_phones.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean),
        auto_dispatch: contactForm.auto_dispatch,
        notes: contactForm.notes.trim() || null,
        ...Object.fromEntries(NOTIFY_EVENTS.map(([k]) => [k, contactForm[k]])),
      };
      if (meta.can_see_rates) {
        payload.profit_allocation_pct = parseFloat(contactForm.profit_allocation_pct) || 0;
        payload.pay_method = contactForm.pay_method || null;
        payload.pay_details = contactForm.pay_details.trim() || null;
      }
      if (editingContact) {
        await sourcesApi.updateContact(editingContact.id, payload);
        showMsg('Contact updated');
      } else {
        await sourcesApi.createContact(payload);
        showMsg('Contact added');
      }
      setShowContactForm(false);
      const res = await sourcesApi.getContacts();
      setContacts(res.data || []);
    } catch (e) {
      showMsg(e.response?.data?.error || 'Failed to save', true);
    } finally {
      setSaving(false);
    }
  }

  async function doDeleteContact() {
    try {
      await sourcesApi.deleteContact(deleteContactTarget.id);
      setDeleteContactTarget(null);
      showMsg('Contact removed');
      const res = await sourcesApi.getContacts();
      setContacts(res.data || []);
    } catch {
      showMsg('Failed to delete', true);
    }
  }

  // ─── Ad Channels ────────────────────────────────────────────────────────────

  async function toggleChannel(ch) {
    try {
      await sourcesApi.updateChannel(ch.id, { is_active: !ch.is_active });
      const res = await sourcesApi.getChannels();
      setChannels(res.data || []);
    } catch {
      showMsg('Failed to update', true);
    }
  }

  async function saveChannel() {
    if (!channelName.trim()) return;
    setSaving(true);
    try {
      if (editingChannel) {
        await sourcesApi.updateChannel(editingChannel.id, { name: channelName.trim() });
        showMsg('Channel updated');
      } else {
        await sourcesApi.createChannel(channelName.trim());
        showMsg('Channel added');
      }
      setShowChannelForm(false);
      setEditingChannel(null);
      setChannelName('');
      const res = await sourcesApi.getChannels();
      setChannels(res.data || []);
    } catch (e) {
      showMsg(e.response?.data?.error || 'Failed to save', true);
    } finally {
      setSaving(false);
    }
  }

  // ─── Commission Rules ────────────────────────────────────────────────────────

  function openAddRule() {
    setRuleForm(EMPTY_RULE);
    setEditingRule(null);
    setShowRuleForm(true);
  }

  function openEditRule(rule) {
    setRuleForm({
      rule_type: rule.rule_type || '',
      job_source_id: rule.job_source_id || '',
      ad_channel_id: rule.ad_channel_id || '',
      tech_commission_pct: rule.tech_commission_pct?.toString() || '0',
      notes: rule.notes || '',
    });
    setEditingRule(rule);
    setShowRuleForm(true);
  }

  function openSetDefault() {
    const defaultRule = rules.find(r => r.rule_type === 'default');
    if (defaultRule) {
      openEditRule(defaultRule);
    } else {
      setRuleForm({ ...EMPTY_RULE, rule_type: 'default' });
      setEditingRule(null);
      setShowRuleForm(true);
    }
  }

  async function saveRule() {
    if (!ruleForm.rule_type) { showMsg('Select a rule type', true); return; }
    if (ruleForm.rule_type === 'source_contact' && !ruleForm.job_source_id) {
      showMsg('Select a source contact', true); return;
    }
    if (ruleForm.rule_type === 'ad_channel' && !ruleForm.ad_channel_id) {
      showMsg('Select an ad channel', true); return;
    }
    const pct = parseFloat(ruleForm.tech_commission_pct);
    if (isNaN(pct) || pct < 0 || pct > 100) { showMsg('Rate must be 0–100', true); return; }
    setSaving(true);
    try {
      await sourcesApi.saveCommissionRule({
        rule_type: ruleForm.rule_type,
        job_source_id: ruleForm.job_source_id || null,
        ad_channel_id: ruleForm.ad_channel_id || null,
        tech_commission_pct: pct,
        notes: ruleForm.notes.trim() || null,
      });
      showMsg(editingRule ? 'Rule updated' : 'Rule added');
      setShowRuleForm(false);
      const res = await sourcesApi.getCommissionRules();
      setRules(res.data || []);
    } catch (e) {
      showMsg(e.response?.data?.error || 'Failed to save', true);
    } finally {
      setSaving(false);
    }
  }

  async function doDeleteRule() {
    try {
      await sourcesApi.deleteCommissionRule(deleteRuleTarget.id);
      setDeleteRuleTarget(null);
      showMsg('Rule removed');
      const res = await sourcesApi.getCommissionRules();
      setRules(res.data || []);
    } catch {
      showMsg('Failed to delete', true);
    }
  }

  // ─── Derived ─────────────────────────────────────────────────────────────────

  const defaultRule = rules.find(r => r.rule_type === 'default');
  const specificRules = rules.filter(r => r.rule_type !== 'default');

  const ruleTypeLabel = { source_contact: '👤 Contact', ad_channel: '📢 Channel', network: '🤝 Network' };

  return (
    <div className="max-w-2xl mx-auto p-4 pb-24">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate('/settings')}
          className="text-muted hover:text-ink text-2xl min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          ←
        </button>
        <h1 className="text-xl font-bold text-ink flex-1">Job Sources</h1>
        {activeTab === 0 && (
          can('job_sources_commissions','full') && (
          <Button onClick={openAddContact}>
            + Add
          </Button>
          )
        )}
        {activeTab === 2 && can('job_sources_commissions','full') && (
          <Button onClick={openAddRule}>
            + Add Rule
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-hairline mb-4">
        {TABS.map((tab, i) => (
          <button
            key={tab}
            onClick={() => setActiveTab(i)}
            className={`flex-1 py-3 text-sm font-semibold text-center border-b-2 transition-colors ${
              activeTab === i ? 'border-blue text-blue' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-blue border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* ── TAB 0: Source Contacts ─────────────────────────────────────── */}
          {activeTab === 0 && (
            <div className="space-y-3">
              {contacts.length === 0 ? (
                <div className="text-center py-12 text-muted">
                  <p className="font-medium">No source contacts</p>
                  <p className="text-sm mt-1">Add referral partners, home warranty companies, or anyone who sends you jobs</p>
                </div>
              ) : contacts.map(c => (
                <div key={c.id} className="bg-card rounded-2xl shadow-sm border border-hairline p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-ink">{c.name}</p>
                      {c.company_name && <p className="text-sm text-muted">{c.company_name}</p>}
                      {c.contact_name && <p className="text-sm text-muted">Contact: {c.contact_name}</p>}
                      {(c.lead_phones || []).length > 0 && (
                        <p className="text-sm text-muted">Leads from: {c.lead_phones.map(fmtPhone).join(', ')}</p>
                      )}
                      {(c.phone || c.email) && (
                        <p className="text-sm text-muted">{[c.phone, c.email].filter(Boolean).join(' · ')}</p>
                      )}
                      {c.profit_allocation_pct > 0 && (
                        <span className="inline-block mt-1 text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                          {c.profit_allocation_pct}% profit allocation
                        </span>
                      )}
                      {c.pay_method && (
                        <span className="inline-block mt-1 ml-1 text-xs bg-background text-muted border border-hairline px-2 py-0.5 rounded-full font-medium">
                          Paid by {PAY_LABELS[c.pay_method] || c.pay_method}
                        </span>
                      )}
                      {c.auto_dispatch && (
                        <span className="inline-block mt-1 ml-1 text-xs bg-blue-50 text-blue px-2 py-0.5 rounded-full font-medium">
                          Auto dispatch
                        </span>
                      )}
                    </div>
                    {canEdit && <div className="flex gap-1 shrink-0">
                      <button
                        onClick={() => openEditContact(c)}
                        className="p-2 text-muted hover:text-blue hover:bg-blue-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        ✏️
                      </button>
                      <button
                        onClick={() => setDeleteContactTarget(c)}
                        className="p-2 text-muted hover:text-red-500 hover:bg-red-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        🗑️
                      </button>
                    </div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── TAB 1: Ad Channels ─────────────────────────────────────────── */}
          {activeTab === 1 && (
            <div>
              <div className="space-y-1 mb-4">
                {channels.map(ch => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between bg-card rounded-xl border border-hairline px-4 py-3 min-h-[56px]"
                  >
                    <div>
                      <span className="font-medium text-ink">{ch.name}</span>
                      {ch.is_custom && (
                        <span className="ml-2 text-xs text-muted font-medium">Custom</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {ch.is_custom && (
                        <button
                          onClick={() => { setEditingChannel(ch); setChannelName(ch.name); setShowChannelForm(true); }}
                          className="p-1 text-muted hover:text-blue min-h-[36px] min-w-[36px] flex items-center justify-center"
                        >
                          ✏️
                        </button>
                      )}
                      <Toggle on={ch.is_active} onChange={() => toggleChannel(ch)} />
                    </div>
                  </div>
                ))}
              </div>
              {can('job_sources_commissions','full') && (
              <Button
                variant="ghost"
                onClick={() => { setEditingChannel(null); setChannelName(''); setShowChannelForm(true); }}
                className="w-full"
              >
                + Add Custom Channel
              </Button>
              )}
            </div>
          )}

          {/* ── TAB 2: Commission Rules ─────────────────────────────────────── */}
          {activeTab === 2 && (
            <div className="space-y-6">
              {/* Default rule */}
              <div>
                <p className="text-xs font-bold text-blue uppercase tracking-wider mb-2">DEFAULT COMMISSION</p>
                <div className="bg-card rounded-2xl border border-hairline p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      {defaultRule ? (
                        <>
                          <p className="font-semibold text-ink">Tech keeps {defaultRule.tech_commission_pct}%</p>
                          <p className="text-sm text-muted mt-0.5">Applied to all jobs with no specific source rule</p>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-ink">No default set</p>
                          <p className="text-sm text-muted mt-0.5">Uses each tech's individual pay settings</p>
                        </>
                      )}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {defaultRule ? (
                        <>
                          <button
                            onClick={() => openEditRule(defaultRule)}
                            className="p-2 text-muted hover:text-blue hover:bg-blue-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => setDeleteRuleTarget(defaultRule)}
                            className="p-2 text-muted hover:text-red-500 hover:bg-red-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                          >
                            🗑️
                          </button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          onClick={openSetDefault}
                        >
                          Set Default
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Source-specific rules */}
              <div>
                <p className="text-xs font-bold text-blue uppercase tracking-wider mb-2">SOURCE-SPECIFIC RULES</p>
                {specificRules.length === 0 ? (
                  <div className="text-center py-8 text-muted bg-card rounded-2xl border border-hairline">
                    <p className="text-sm">No source-specific rules yet. Use "+ Add Rule" to override commission for specific sources.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {specificRules.map(rule => {
                      const label = ruleTypeLabel[rule.rule_type] || rule.rule_type;
                      const sourceName = rule.job_source_name || rule.ad_channel_name
                        || (rule.rule_type === 'network' ? 'All Network Jobs' : '');
                      return (
                        <div
                          key={rule.id}
                          className="bg-card rounded-2xl border border-hairline p-4 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-medium text-muted">{label}</span>
                              {sourceName && (
                                <span className="font-semibold text-ink truncate">{sourceName}</span>
                              )}
                            </div>
                            <p className="text-sm text-blue font-medium mt-0.5">Tech keeps {rule.tech_commission_pct}%</p>
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <button
                              onClick={() => openEditRule(rule)}
                              className="p-2 text-muted hover:text-blue hover:bg-blue-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                            >
                              ✏️
                            </button>
                            <button
                              onClick={() => setDeleteRuleTarget(rule)}
                              className="p-2 text-muted hover:text-red-500 hover:bg-red-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Contact Form Modal ─────────────────────────────────────────────── */}
      {showContactForm && (
        <div
          className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50"
          onClick={() => setShowContactForm(false)}
        >
          <div
            className="bg-card rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-ink mb-4">
              {editingContact ? 'Edit Source Contact' : 'Add Source Contact'}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Name *</label>
                <input
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  placeholder="Contact name"
                  value={contactForm.name}
                  onChange={e => setContactForm(f => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Company</label>
                <input
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  placeholder="Company name (optional)"
                  value={contactForm.company_name}
                  onChange={e => setContactForm(f => ({ ...f, company_name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Contact person</label>
                <input
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  placeholder="Who you deal with there (optional)"
                  value={contactForm.contact_name}
                  onChange={e => setContactForm(f => ({ ...f, contact_name: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Phone</label>
                  <input
                    type="tel"
                    className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    placeholder="(555) 000-0000"
                    value={contactForm.phone}
                    onChange={e => setContactForm(f => ({ ...f, phone: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Email</label>
                  <input
                    type="email"
                    className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    placeholder="email@example.com"
                    value={contactForm.email}
                    onChange={e => setContactForm(f => ({ ...f, email: e.target.value }))}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Numbers they send leads from</label>
                <textarea
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  rows={2}
                  placeholder="One phone number per line"
                  value={contactForm.lead_phones}
                  onChange={e => setContactForm(f => ({ ...f, lead_phones: e.target.value }))}
                />
                <p className="text-xs text-muted mt-1">A text from one of these numbers to your business line becomes a new job with this source.</p>
              </div>
              <div className="flex items-center justify-between py-1">
                <div>
                  <label className="text-sm font-medium text-ink">Auto dispatch their leads</label>
                  <p className="text-xs text-muted">Offers the job to your auto dispatch list right away, when Auto dispatch is on in Settings.</p>
                </div>
                <Toggle
                  on={contactForm.auto_dispatch}
                  onChange={() => setContactForm(f => ({ ...f, auto_dispatch: !f.auto_dispatch }))}
                />
              </div>
              {meta.can_see_rates && (<>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Their rate (Profit Allocation %)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  placeholder="0"
                  value={contactForm.profit_allocation_pct}
                  onChange={e => setContactForm(f => ({ ...f, profit_allocation_pct: e.target.value }))}
                />
                <p className="text-xs text-muted mt-1">% of job net given to this contact</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">How we pay them</label>
                  <select
                    className="w-full border border-hairline rounded-xl px-4 py-3 text-base bg-card focus:outline-none focus:ring-2 focus:ring-blue"
                    value={contactForm.pay_method}
                    onChange={e => setContactForm(f => ({ ...f, pay_method: e.target.value }))}
                  >
                    <option value="">Not set</option>
                    {(meta.pay_methods || []).map(m => <option key={m} value={m}>{PAY_LABELS[m] || m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Pay details</label>
                  <input
                    className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    placeholder="e.g. Zelle email, check address"
                    value={contactForm.pay_details}
                    onChange={e => setContactForm(f => ({ ...f, pay_details: e.target.value }))}
                  />
                </div>
              </div>
              </>)}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Messages to this source</label>
                <p className="text-xs text-muted mb-2">Automatic sends by text and email when it happens. Manual puts a send button on the job, so you can edit it first. They never see the tech's name or pay.</p>
                <div className="space-y-2">
                  {NOTIFY_EVENTS.map(([k, label]) => (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <span className="text-sm text-ink">{label}</span>
                      <div className="flex rounded-xl border border-hairline overflow-hidden" role="group" aria-label={label}>
                        {NOTIFY_MODES.map(([m, mLabel]) => (
                          <button key={m} type="button"
                            onClick={() => setContactForm(f => ({ ...f, [k]: m }))}
                            className={`px-3 min-h-[44px] text-sm ${contactForm[k] === m ? 'bg-blue text-white font-semibold' : 'bg-card text-ink'}`}>
                            {mLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Notes</label>
                <textarea
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  rows={2}
                  placeholder="Optional notes..."
                  value={contactForm.notes}
                  onChange={e => setContactForm(f => ({ ...f, notes: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setShowContactForm(false)}
                className="flex-1 py-3 border border-hairline rounded-xl text-ink font-medium min-h-[44px]"
              >
                Cancel
              </button>
              <Button
                onClick={saveContact}
                disabled={saving}
                className="flex-1"
              >
                {saving ? 'Saving...' : editingContact ? 'Save Changes' : 'Add Contact'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Contact Delete Confirm ─────────────────────────────────────────── */}
      {deleteContactTarget && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setDeleteContactTarget(null)}
        >
          <div className="bg-card rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-ink mb-2">Remove Source Contact?</h3>
            <p className="text-ink mb-6">
              <strong>{deleteContactTarget.name}</strong> will be archived and won't appear in new job forms.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteContactTarget(null)}
                className="flex-1 py-3 border border-hairline rounded-xl font-medium text-ink min-h-[44px]"
              >
                Cancel
              </button>
              <Button
                onClick={doDeleteContact}
                variant="danger"
                className="flex-1"
              >
                Remove
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Channel Form Modal ─────────────────────────────────────────────── */}
      {showChannelForm && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => { setShowChannelForm(false); setEditingChannel(null); }}
        >
          <div className="bg-card rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-ink mb-4">
              {editingChannel ? 'Rename Channel' : 'Add Custom Channel'}
            </h3>
            <input
              autoFocus
              className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              placeholder="Channel name *"
              value={channelName}
              onChange={e => setChannelName(e.target.value)}
            />
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => { setShowChannelForm(false); setEditingChannel(null); }}
                className="flex-1 py-3 border border-hairline rounded-xl text-ink font-medium min-h-[44px]"
              >
                Cancel
              </button>
              <Button
                onClick={saveChannel}
                disabled={saving || !channelName.trim()}
                className="flex-1"
              >
                {saving ? 'Saving...' : editingChannel ? 'Save' : 'Add'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Commission Rule Modal ──────────────────────────────────────────── */}
      {showRuleForm && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowRuleForm(false)}
        >
          <div
            className="bg-card rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-ink mb-4">
              {editingRule ? 'Edit Commission Rule' : 'Add Commission Rule'}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Rule Type</label>
                <select
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  value={ruleForm.rule_type}
                  disabled={!!editingRule}
                  onChange={e => setRuleForm(f => ({ ...f, rule_type: e.target.value, job_source_id: '', ad_channel_id: '' }))}
                >
                  <option value="">Select type...</option>
                  <option value="default">Default (all jobs)</option>
                  <option value="source_contact">Source Contact</option>
                  <option value="ad_channel">Ad Channel</option>
                  <option value="network">Network Jobs</option>
                </select>
              </div>

              {ruleForm.rule_type === 'source_contact' && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Source Contact</label>
                  <select
                    className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={ruleForm.job_source_id}
                    onChange={e => setRuleForm(f => ({ ...f, job_source_id: e.target.value }))}
                  >
                    <option value="">Select contact...</option>
                    {contacts.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {ruleForm.rule_type === 'ad_channel' && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Ad Channel</label>
                  <select
                    className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={ruleForm.ad_channel_id}
                    onChange={e => setRuleForm(f => ({ ...f, ad_channel_id: e.target.value }))}
                  >
                    <option value="">Select channel...</option>
                    {channels.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Tech Commission % <span className="font-normal text-muted">(tech keeps this %)</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  placeholder="e.g. 60"
                  value={ruleForm.tech_commission_pct}
                  onChange={e => setRuleForm(f => ({ ...f, tech_commission_pct: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setShowRuleForm(false)}
                className="flex-1 py-3 border border-hairline rounded-xl text-ink font-medium min-h-[44px]"
              >
                Cancel
              </button>
              <Button
                onClick={saveRule}
                disabled={saving}
                className="flex-1"
              >
                {saving ? 'Saving...' : editingRule ? 'Save Changes' : 'Add Rule'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Rule Delete Confirm ────────────────────────────────────────────── */}
      {deleteRuleTarget && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setDeleteRuleTarget(null)}
        >
          <div className="bg-card rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-ink mb-2">Remove Rule?</h3>
            <p className="text-ink mb-6">This commission rule will be permanently deleted.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteRuleTarget(null)}
                className="flex-1 py-3 border border-hairline rounded-xl font-medium text-ink min-h-[44px]"
              >
                Cancel
              </button>
              <Button
                onClick={doDeleteRule}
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
