import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { UpBack, UpPlus } from '../../components/ui/icons';
import { companyApi } from '../../lib/api';
import { Card, LoadingSpinner, Button, Input, Modal, Toggle } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import AutoDispatchCard from '../../components/AutoDispatchCard';
import VoiceUsageCard from '../../components/VoiceUsageCard';
import { useAuth } from '../../hooks/useAuth';

// QA#22: rule editor. Same triggers, timing, recipients and fields as Android AilotScreen.kt.
// These are the events the server actually fires rules on.
const TRIGGERS = [
  ['job_assigned',      'Job assigned to a tech'],
  ['job_en_route',      'Tech on the way'],
  ['job_started',       'Job started'],
  ['job_completed',     'Job completed'],
  ['job_cancelled',     'Job cancelled'],
  ['estimate_approved', 'Estimate approved'],
  ['invoice_sent',      'Invoice sent'],
  ['invoice_paid',      'Invoice paid'],
];
const LEGACY_TRIGGERS = {
  job_created: 'Job Created', job_scheduled: 'Job Scheduled', estimate_sent: 'Estimate Sent',
  payment_received: 'Payment Received', estimate_signed: 'Estimate Signed', invoice_overdue: 'Invoice Overdue',
  booking_received: 'Booking Received', job_status_changed: 'Job Status Changed',
};
const triggerLabel = (t) => (TRIGGERS.find(([k]) => k === t) || [])[1] || LEGACY_TRIGGERS[t] || t || '-';
const PLACEHOLDERS = '{{customer_name}} {{customer_first_name}} {{job_number}} {{job_title}} {{job_address}} {{job_date}} {{job_time}} {{tech_name}} {{tech_phone}} {{company_name}} {{company_phone}} {{invoice_number}} {{payment_link}} {{review_link}} {{review_site}}';

function delayText(min) {
  if (!min || min <= 0) return 'Immediately';
  if (min % 1440 === 0) return `${min / 1440} day${min / 1440 === 1 ? '' : 's'} after`;
  if (min % 60 === 0) return `${min / 60} hour${min / 60 === 1 ? '' : 's'} after`;
  return `${min} min after`;
}

function emptyForm() {
  return {
    name: '', trigger_event: TRIGGERS[0][0], delayed: false, amount: 1, unit: 'minutes',
    notify_customer: true, notify_tech: false, notify_owner: false,
    sms_template: '', email_subject: '', email_template: '', active: true,
  };
}

function formFromRule(r) {
  const min = Math.max(0, Number(r.delay_minutes) || 0);
  const unit = min > 0 && min % 1440 === 0 ? 'days' : min > 0 && min % 60 === 0 ? 'hours' : 'minutes';
  const amount = Math.max(1, unit === 'days' ? min / 1440 : unit === 'hours' ? min / 60 : min);
  return {
    name: r.name || '', trigger_event: r.trigger_event || TRIGGERS[0][0], delayed: min > 0, amount, unit,
    notify_customer: r.notify_customer ?? true, notify_tech: !!r.notify_tech, notify_owner: !!r.notify_owner,
    sms_template: r.sms_template || '', email_subject: r.email_subject || '', email_template: r.email_template || '',
    active: r.active !== false,
  };
}

function RuleCard({ rule, onToggle, onOpen }) {
  const who = [rule.notify_customer && 'customer', rule.notify_tech && 'tech', rule.notify_owner && 'owner'].filter(Boolean).join(', ') || 'nobody';
  return (
    <div className="bg-card rounded-2xl shadow mb-3 px-4 py-4 flex items-start gap-3">
      <button onClick={() => onOpen(rule)} className="flex-1 min-w-0 text-left min-h-[44px]">
        <p className="font-semibold text-ink flex items-center gap-2">
          <Zap size={16} className={rule.active ? 'text-blue' : 'text-muted'} />
          {rule.name || triggerLabel(rule.trigger_event)}
        </p>
        <p className="text-sm text-muted mt-0.5">When: {triggerLabel(rule.trigger_event)} · {delayText(rule.delay_minutes)}</p>
        <p className="text-sm text-muted">Sends to: {who}</p>
      </button>
      <Toggle checked={!!rule.active} onChange={() => onToggle(rule)} />
    </div>
  );
}

export default function AutomationRules() {
  const { company } = useAuth();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);   // null = closed, {} = new, rule = edit
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await companyApi.getJobyRules();
      setRules(res.data || []);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to load Ailot rules', 'error');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  async function handleToggle(rule) {
    try {
      await companyApi.updateJobyRule(rule.id, { active: !rule.active });
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to update rule', 'error');
    }
    load();
  }

  function openNew() { setForm(emptyForm()); setEditing({}); }
  function openEdit(rule) { setForm(formFromRule(rule)); setEditing(rule); }
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const canSave = form.name.trim() && (form.sms_template.trim() || form.email_template.trim())
    && (form.notify_customer || form.notify_tech || form.notify_owner) && !saving;

  async function handleSave() {
    const minutes = !form.delayed ? 0 : Number(form.amount) * (form.unit === 'days' ? 1440 : form.unit === 'hours' ? 60 : 1);
    const body = {
      name: form.name.trim(), trigger_event: form.trigger_event, delay_minutes: minutes,
      notify_customer: form.notify_customer, notify_tech: form.notify_tech, notify_owner: form.notify_owner,
      sms_template: form.sms_template.trim() || null, email_subject: form.email_subject.trim() || null,
      email_template: form.email_template.trim() || null, active: form.active,
    };
    setSaving(true);
    try {
      if (editing?.id) {
        await companyApi.updateJobyRule(editing.id, body);
        showSnack('Rule saved', 'success');
      } else {
        await companyApi.createJobyRule({ ...body, type: 'alert' });   // joby_rules_type_check: auto_dispatch | alert | reminder | cancel_flow
        showSnack('Rule created', 'success');
      }
      setEditing(null);
      load();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save rule', 'error');
    } finally { setSaving(false); }
  }

  async function handleDelete() {
    setConfirmDelete(false);
    try {
      await companyApi.deleteJobyRule(editing.id);
      showSnack('Rule deleted', 'success');
      setEditing(null);
      load();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to delete rule', 'error');
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/settings')}
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-ink">⚡ Ailot</h1>
          <p className="text-xs text-muted">Smart Automation Rules</p>
        </div>
        <Button onClick={openNew}><UpPlus size={16} /> New Rule</Button>
      </div>

      {/* David's 84: Ailot is the home for automations; Auto dispatch sits next to the alert rules. */}
      <AutoDispatchCard companyName={company?.name || ''} />
      <VoiceUsageCard />

      {loading ? (
        <LoadingSpinner />
      ) : rules.length === 0 ? (
        <Card>
          <p className="text-center text-muted py-6">No automation rules yet. Tap New Rule to create one.</p>
        </Card>
      ) : (
        <div>{(rules || []).map(rule => <RuleCard key={rule.id} rule={rule} onToggle={handleToggle} onOpen={openEdit} />)}</div>
      )}

      <Modal isOpen={!!editing} onClose={() => { if (!saving) setEditing(null); }} title={editing?.id ? 'Edit Rule' : 'New Rule'}>
        <div className="space-y-3">
          <Input label="Rule name" value={form.name} onChange={e => set('name', e.target.value)} />
          <div>
            <label className="block text-sm font-medium text-ink mb-1">When</label>
            <select value={form.trigger_event} onChange={e => set('trigger_event', e.target.value)}
              className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] bg-card">
              {TRIGGERS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              {!TRIGGERS.some(([k]) => k === form.trigger_event) && <option value={form.trigger_event}>{triggerLabel(form.trigger_event)}</option>}
            </select>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-ink">Send after a delay</span>
            <Toggle checked={form.delayed} onChange={() => set('delayed', !form.delayed)} />
          </div>
          {form.delayed ? (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Button variant="outlined" onClick={() => set('amount', Math.max(1, Number(form.amount) - 1))}>-</Button>
                <span className="min-w-[2.5rem] text-center font-semibold">{form.amount}</span>
                <Button variant="outlined" onClick={() => set('amount', Number(form.amount) + 1)}>+</Button>
              </div>
              {['minutes', 'hours', 'days'].map(u => (
                <button key={u} type="button" onClick={() => set('unit', u)}
                  className={`px-3 py-2 rounded-full text-sm border min-h-[44px] ${form.unit === u ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'}`}>{u}</button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">Sends right away when this happens.</p>
          )}
          <p className="text-sm font-semibold text-ink pt-1">Send to</p>
          {[['notify_customer', 'Customer'], ['notify_tech', 'Assigned tech'], ['notify_owner', 'Owner']].map(([k, label]) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-sm text-ink">{label}</span>
              <Toggle checked={!!form[k]} onChange={() => set(k, !form[k])} />
            </div>
          ))}
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Text message</label>
            <textarea rows={3} value={form.sms_template} onChange={e => set('sms_template', e.target.value)}
              className="w-full rounded-xl border border-hairline px-3 py-2 text-[16px] bg-card" />
          </div>
          <Input label="Email subject (optional)" value={form.email_subject} onChange={e => set('email_subject', e.target.value)} />
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Email message (optional)</label>
            <textarea rows={3} value={form.email_template} onChange={e => set('email_template', e.target.value)}
              className="w-full rounded-xl border border-hairline px-3 py-2 text-[16px] bg-card" />
          </div>
          <p className="text-xs text-muted break-words">You can use: {PLACEHOLDERS}</p>
          <p className="text-xs text-muted">{'{{review_link}}'} is a button in emails and a plain link in texts. It comes from Settings, Review Platforms. With no link there, that line is left out.</p>
          <div className="flex items-center justify-between">
            <span className="text-sm text-ink">Active</span>
            <Toggle checked={form.active} onChange={() => set('active', !form.active)} />
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="outlined" className="flex-1" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button className="flex-1" onClick={handleSave} disabled={!canSave} loading={saving}>Save</Button>
          </div>
          {editing?.id && (
            <Button variant="danger" className="w-full" onClick={() => setConfirmDelete(true)}>Delete rule</Button>
          )}
        </div>
      </Modal>

      <Modal isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this rule?">
        <p className="text-sm text-muted mb-4">This cannot be undone.</p>
        <div className="flex gap-3">
          <Button variant="outlined" className="flex-1" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button variant="danger" className="flex-1" onClick={handleDelete}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
