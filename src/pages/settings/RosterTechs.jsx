import { useState, useEffect } from 'react';
import { Trash2, Edit } from 'lucide-react';
import { UpBack, UpPlus } from '../../components/ui/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useGet, useMutation } from '../../hooks/useApi';
import { Card, LoadingSpinner, EmptyState, Button, Modal, Input, Toggle } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useSnackbar } from '../../components/ui/Snackbar';
import api from '../../lib/api';
import { reminderLine } from '../../lib/techReminder';

// Permissions build (David, 2026-12-13): a roster technician has no login. His screen sets how jobs
// reach him (text, email, both), whether jobs need Accept/Reject first or go straight out
// (auto-accept), and the extras his private job link may use. Same as Android RosterTechsScreen.kt.
const LINK_EXTRAS = [
  ['job_history', 'See job history'],
  ['customer_history', 'See customer history'],
  ['refunds', 'Refunds'],
];
const MAP_COLORS = ['#1565C0', '#2E7D32', '#C62828', '#6A1B9A', '#EF6C00', '#00838F', '#AD1457', '#5D4037'];
// What a blank field charges: the company fee, or on card methods with no company fee, this tech's
// old single CC Fee % (same order as the server's feesFor).
const CARD_METHODS = ['credit_card', 'payment_link', 'card', 'scanpay', 'apple_pay', 'google_pay'];
function fallbackLabel(m, ccFee) {
  const company = Number(m.fee_pct || 0);
  const cc = Number(ccFee || 0);
  if (!company && cc > 0 && CARD_METHODS.includes(m.key)) return `CC Fee ${cc}%`;
  return `company ${company}%`;
}
function emptyForm() {
  return { name: '', phone: '', email: '', commission_pct: '', cc_fee_pct: '', notify_method: 'sms', offer_mode: 'accept_first', link_perms: {}, map_color: '#2E7D32', split_tax: 'company', fixed_add_commission: true, fee_overrides: {} };
}

export default function RosterTechs() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { data, loading, refetch } = useGet('/roster-techs');
  const { mutate, loading: saving } = useMutation();
  const [techMin, setTechMin] = useState(0);
  useEffect(() => { api.get('/settings/tech-reminder').then(r => setTechMin(Number(r.data?.tech_reminder_minutes || 0))).catch(() => {}); }, []);
  const [modal, setModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [deleteModal, setDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // David 2026-12-16: card fee per person. Blank = the company fee for that method.
  const { data: pmData } = useGet('/company/payment-methods');
  const methods = (pmData?.methods || []).filter(m => m.enabled !== false);
  const techs = data?.techs || data?.technicians || data || [];
  const { canDo } = useAuth();
  const canEdit = canDo('invite_team');
  // Team screen → Add → Roster technician lands here with ?new=1.
  const [params, setParams] = useSearchParams();
  useEffect(() => { if (params.get('new') === '1' && canEdit) { openAdd(); setParams({}, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function openAdd() { setEditItem(null); setForm(emptyForm()); setModal(true); }
  function openEdit(t) {
    setEditItem(t);
    setForm({ name: t.name || '', phone: t.phone || '', email: t.email || '', commission_pct: t.commission_pct?.toString() || '', cc_fee_pct: t.cc_fee_pct?.toString() || '',
      notify_method: t.notify_method || 'sms', offer_mode: t.offer_mode || 'accept_first', link_perms: t.link_perms || {}, map_color: t.map_color || '#2E7D32', split_tax: t.split_tax || 'company', fixed_add_commission: t.fixed_add_commission !== false,
      fee_overrides: Object.fromEntries(Object.entries(t.fee_overrides || {}).map(([k, v]) => [k, String(Number(v))])) });
    setModal(true);
  }

  function handleChange(e) {
    setForm(p => ({ ...p, [e.target.name]: e.target.value }));
  }

  async function handleSave() {
    if (!form.name.trim()) { showSnack('Name is required', 'error'); return; }
    if (form.notify_method !== 'email' && !form.phone.trim()) { showSnack('A phone number is needed to send jobs by text', 'error'); return; }
    if (form.notify_method !== 'sms' && !form.email.trim()) { showSnack('An email is needed to send jobs by email', 'error'); return; }
    try {
      // Roster % bounds: same caps as Android (commission 0-100, CC fee 0-10).
      const clamp = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
      const payload = { ...form, commission_pct: clamp(form.commission_pct, 100), cc_fee_pct: clamp(form.cc_fee_pct, 10),
        fee_overrides: Object.fromEntries(Object.entries(form.fee_overrides || {}).filter(([, v]) => String(v ?? '').trim() !== '').map(([k, v]) => [k, Number(v)])) };
      if (editItem) {
        await mutate('put', `/roster-techs/${editItem.id || editItem._id}`, payload);
        showSnack('Technician updated', 'success');
      } else {
        await mutate('post', '/roster-techs', payload);
        showSnack('Technician added', 'success');
      }
      setModal(false);
      refetch();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save', 'error');
    }
  }

  async function handleDelete() {
    try {
      await mutate('delete', `/roster-techs/${deleteTarget.id || deleteTarget._id}`);
      showSnack('Technician deleted', 'success');
      setDeleteModal(false);
      refetch();
    } catch {
      showSnack('Failed to delete', 'error');
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate('/settings')} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink flex-1">Roster Technicians</h1>
        {canEdit && <Button onClick={openAdd}><UpPlus size={16} /> Add</Button>}
      </div>

      {loading ? <LoadingSpinner /> : techs.length === 0 ? (
        <EmptyState icon={UpPlus} title="No technicians" description="Add your first roster tech." action={<Button onClick={openAdd}>Add Tech</Button>} />
      ) : (
        <div className="space-y-2">
          {techs.map(t => (
            <Card key={t.id || t._id}>
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <p className="font-semibold text-ink">{t.name}</p>
                  <p className="text-sm text-muted">{[t.phone, t.email].filter(Boolean).join(' · ')}</p>
                  <p className="text-xs text-muted">Commission: {t.commission_pct || 0}% · CC Fee: {t.cc_fee_pct || 0}%</p>
                  <p className="text-xs text-muted">Jobs by {({ sms: 'text', email: 'email', both: 'text and email' })[t.notify_method || 'sms']} · {t.offer_mode === 'auto_accept' ? 'Auto-accept jobs' : 'Jobs need Accept/Reject first'}</p>
                </div>
                {canEdit && <>
                <button onClick={() => openEdit(t)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-muted">
                  <Edit size={16} />
                </button>
                <button onClick={() => { setDeleteTarget(t); setDeleteModal(true); }} className="p-2 rounded-xl hover:bg-red-50 min-h-[44px] min-w-[44px] flex items-center justify-center text-red-400">
                  <Trash2 size={16} />
                </button>
                </>}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal isOpen={modal} onClose={() => setModal(false)} title={editItem ? 'Edit Technician' : 'Add Technician'}
        footer={<><Button variant="outlined" onClick={() => setModal(false)}>Cancel</Button><Button loading={saving} onClick={handleSave}>Save</Button></>}
      >
        <div className="space-y-3">
          <Input label="Name *" name="name" value={form.name} onChange={handleChange} placeholder="John Smith" />
          <Input label="Phone" name="phone" value={form.phone} onChange={handleChange} placeholder="+1 (555) 000-0000" />
          <Input label="Email" name="email" value={form.email} onChange={handleChange} placeholder="john@example.com" />
          <Input label="Commission %" name="commission_pct" type="number" value={form.commission_pct} onChange={handleChange} placeholder="0" />
          <Input label="CC Fee %" name="cc_fee_pct" type="number" value={form.cc_fee_pct} onChange={handleChange} placeholder="0" />
          {methods.length > 0 && (
            <div>
              <p className="text-[12px] font-medium text-muted mb-1">Card fee for this tech (blank uses the company fee, or the CC Fee % on cards when the company fee is 0)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 items-end gap-2">
                {methods.filter(m => m.fee_allowed !== false).map(m => (
                  <Input key={m.key} label={`${m.label || m.key} % (${fallbackLabel(m, form.cc_fee_pct)})`} type="number"
                    placeholder="Company fee" value={form.fee_overrides?.[m.key] ?? ''}
                    onChange={e => { const v = e.target.value; setForm(f => ({ ...f, fee_overrides: { ...(f.fee_overrides || {}), [m.key]: v } })); }} />
                ))}
              </div>
            </div>
          )}
          {/* David's answer 3: a fixed tech $ on a job adds his commission on top unless turned off. */}
          <div className="flex items-center justify-between min-h-[44px]"><span className="text-sm text-ink">With a fixed $ on a job, add commission on top</span>
            <Toggle checked={form.fixed_add_commission !== false} onChange={() => setForm(p => ({ ...p, fixed_add_commission: !(p.fixed_add_commission !== false) }))} /></div>
          {/* David's item 97: follow the company's tax-in-split setting or override it for this tech. */}
          <div>
            <p className="text-[12px] font-medium text-muted mb-1">Tax in the split</p>
            <div className="grid grid-cols-3 gap-2">
              {[['company', 'Company setting'], ['off', 'Take tax off'], ['in', 'Keep tax in']].map(([v, l]) => (
                <Button key={v} variant={(form.split_tax || 'company') === v ? 'primary' : 'outlined'} onClick={() => setForm(f => ({ ...f, split_tax: v }))}>{(form.split_tax || 'company') === v ? '✓ ' : ''}{l}</Button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[12px] font-medium text-muted mb-1">Send jobs by</p>
            <div className="grid grid-cols-3 gap-2">
              {[['sms', 'Text'], ['email', 'Email'], ['both', 'Both']].map(([v, l]) => (
                <Button key={v} variant={form.notify_method === v ? 'primary' : 'outlined'} onClick={() => setForm(p => ({ ...p, notify_method: v }))}>{form.notify_method === v ? '✓ ' : ''}{l}</Button>
              ))}
            </div>
            <p className="text-xs text-muted mt-1" data-testid="roster-reminder-line">
              Reminder before each job: {reminderLine(techMin, ({ sms: 'Text', email: 'Email', both: 'Text and Email' })[form.notify_method || 'sms'])}. Change the time in Settings &gt; Notifications.
            </p>
          </div>
          <div>
            <p className="text-[12px] font-medium text-muted mb-1">New jobs</p>
            <div className="grid grid-cols-1 gap-2">
              <Button variant={form.offer_mode === 'accept_first' ? 'primary' : 'outlined'} onClick={() => setForm(p => ({ ...p, offer_mode: 'accept_first' }))}>{form.offer_mode === 'accept_first' ? '✓ ' : ''}Jobs need Accept/Reject first</Button>
              <Button variant={form.offer_mode === 'auto_accept' ? 'primary' : 'outlined'} onClick={() => setForm(p => ({ ...p, offer_mode: 'auto_accept' }))}>{form.offer_mode === 'auto_accept' ? '✓ ' : ''}Auto-accept jobs</Button>
            </div>
            <p className="text-xs text-muted mt-1">{form.offer_mode === 'auto_accept'
              ? 'Every job goes straight out as the full job text with their private job link.'
              : 'They first get a short preview (no customer details) and reply ACCEPT or REJECT. On accept, the full job text and their job link go out right away.'}</p>
          </div>
          {/* David 2026-12-19: who the customer pays. Stored as link_perms.change_tax (false = through the
              company). Default for a roster tech: on his own. Same on Android. */}
          <div>
            <div className="flex items-center justify-between gap-3 min-h-[44px]">
              <span className="text-sm text-ink font-medium">Charges through the company</span>
              <Toggle checked={form.link_perms?.change_tax === false}
                onChange={() => setForm(p => ({ ...p, link_perms: { ...p.link_perms, change_tax: p.link_perms?.change_tax === false } }))} />
            </div>
            <p className="text-xs text-muted" data-testid="roster-charges-hint">{form.link_perms?.change_tax === false
              ? "Card, ScanPay and checks go to the company. The company's tax rules apply."
              : 'Charges on his own system and pays the company its share on his report. He sets his own tax.'}</p>
          </div>
          <div>
            <p className="text-[12px] font-medium text-muted mb-1">Their job link can also</p>
            {LINK_EXTRAS.map(([k, l]) => (
              <div key={k} className="flex items-center justify-between min-h-[44px]">
                <span className="text-sm text-ink">{l}</span>
                <Toggle checked={form.link_perms?.[k] === true} onChange={() => setForm(p => ({ ...p, link_perms: { ...p.link_perms, [k]: !(p.link_perms?.[k] === true) } }))} />
              </div>
            ))}
            <p className="text-xs text-muted">Always on: on the way, arrived, photos, parts, notes, estimates and invoices from the price book, collect payment, send receipt, mark completed. Never shown: job source, other jobs, customer list, reports, team, settings.</p>
          </div>
          <div>
            <p className="text-[12px] font-medium text-muted mb-1">Map color</p>
            <div className="flex flex-wrap gap-2">
              {MAP_COLORS.map(c => (
                <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => setForm(p => ({ ...p, map_color: c }))}
                  className={`w-11 h-11 rounded-full border-2 ${form.map_color === c ? 'border-ink' : 'border-hairline'}`} style={{ background: c }} />
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <Modal isOpen={deleteModal} onClose={() => setDeleteModal(false)} title="Delete Technician"
        footer={<><Button variant="outlined" onClick={() => setDeleteModal(false)}>Cancel</Button><Button variant="danger" loading={saving} onClick={handleDelete}>Delete</Button></>}
      >
        <p className="text-ink">Delete <strong>{deleteTarget?.name}</strong>? This cannot be undone.</p>
      </Modal>
    </div>
  );
}
