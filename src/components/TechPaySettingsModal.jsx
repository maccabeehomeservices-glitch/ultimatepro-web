import { useEffect, useState } from 'react';
import Modal from './ui/Modal';
import { Button, Toggle } from './ui';
import { payrollApi } from '../lib/api';
import { useSnackbar } from './ui/Snackbar';

// QA#45: web had no way to set a tech's pay. Mirrors Android TechPaySettingsScreen's pay tabs
// (opened from the same place: the tech's card on Payroll) and saves to the same route,
// GET/PUT /payroll/tech-settings/:userId (accounting_earnings view/full).
const WORKER_TYPES = [
  { v: 'employee', l: 'Employee (W-2)' },
  { v: 'subcontractor', l: 'Subcontractor (1099)' },
];
// David's 93 (2026-12-13): team member pay setup. Roster techs and partners stay percentage only.
const PAY_TYPES = [
  { v: 'commission', l: 'Commission only' },
  { v: 'hourly', l: 'Hourly' },
  { v: 'hourly_commission', l: 'Hourly plus commission' },
  { v: 'salary', l: 'Salary' },
  { v: 'salary_commission', l: 'Salary plus commission' },
];
const PERIODS = [{ v: 'weekly', l: 'Weekly' }, { v: 'biweekly', l: 'Every 2 weeks' }, { v: 'monthly', l: 'Monthly' }];
const num = (v) => (v === '' || v == null ? null : Number(v));
const str = (v) => (v == null ? '' : String(Number(v)));

// Shared with the team member profile (David's one profile per person): the same form and the
// same route, so pay is set in one place whichever screen opens it.
export function payFormFrom(t = {}) {
  return {
    worker_type: t.worker_type || 'employee',
    pay_type: t.pay_type || ({ combination: 'hourly_commission', hourly: 'hourly' }[t.pay_model]) || (Number(t.hourly_rate) > 0 && !Number(t.commission_pct) ? 'hourly' : 'commission'),
    base_salary: str(t.base_salary),
    pay_period: t.pay_period || 'monthly',
    deduct_parts: t.deduct_parts !== false,
    deduct_fees: t.deduct_fees !== false,
    split_tax: t.split_tax || 'company',
    fixed_add_commission: t.fixed_add_commission !== false,
    fixed_add_hourly: t.fixed_add_hourly !== false,
    hourly_rate: str(t.hourly_rate),
    commission_pct: str(t.commission_pct),
    sub_pct: str(t.sub_pct),
    reimbursement_note: t.reimbursement_note || '',
    // David 2026-12-16: card fee per person. Blank = use the company fee for that method.
    fee_overrides: Object.fromEntries(Object.entries(t.fee_overrides || {}).map(([k, v]) => [k, str(v)])),
  };
}
export function payPayload(form) {
  return {
    worker_type: form.worker_type,
    pay_type: form.pay_type,
    base_salary: num(form.base_salary),
    pay_period: form.pay_period,
    deduct_parts: form.deduct_parts,
    deduct_fees: form.deduct_fees,
    split_tax: form.split_tax || 'company',
    fixed_add_commission: form.fixed_add_commission !== false,
    fixed_add_hourly: form.fixed_add_hourly !== false,
    hourly_rate: num(form.hourly_rate),
    commission_pct: num(form.commission_pct),
    sub_pct: num(form.sub_pct),
    reimbursement_note: form.reimbursement_note.trim() || null,
    // The whole map is sent every time; the server replaces it. Blank entries are left out.
    fee_overrides: Object.fromEntries(Object.entries(form.fee_overrides || {})
      .filter(([, v]) => String(v ?? '').trim() !== '').map(([k, v]) => [k, Number(v)])),
  };
}

export default function TechPaySettingsModal({ userId, name, onClose }) {
  const { showSnack } = useSnackbar();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    setForm(null);
    payrollApi.getTechSettings(userId)
      .then((r) => {
        const t = r.data || {};
        setForm(payFormFrom(r.data || {}));
      })
      .catch(() => { showSnack('Failed to load pay settings', 'error'); onClose(); });
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setSaving(true);
    try {
      await payrollApi.updateTechSettings(userId, payPayload(form));
      showSnack('Pay settings saved', 'success');
      onClose(true);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save pay settings', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen={!!userId} onClose={() => onClose()} title={`Pay settings${name ? `: ${name}` : ''}`}>
      {!form ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <div className="space-y-4">
          <PayFields form={form} setForm={setForm} />
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => onClose()}
              className="flex-1 py-3 border border-hairline rounded-xl font-semibold text-ink min-h-[44px]">Cancel</button>
            <Button onClick={save} disabled={saving} className="flex-1">{saving ? 'Saving…' : 'Save'}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function PayFields({ form, setForm }) {
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const input = 'w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue';
  return (
    <>
          <div>
            <p className="text-xs font-semibold text-ink mb-1">Worker type</p>
            <div className="flex gap-2">
              {WORKER_TYPES.map((o) => (
                <button key={o.v} type="button" onClick={() => setForm((p) => ({ ...p, worker_type: o.v }))}
                  className={`flex-1 text-sm px-2 py-2 rounded-lg border min-h-[44px] ${form.worker_type === o.v ? 'bg-blue text-white border-blue font-semibold' : 'bg-card text-ink border-hairline'}`}>
                  {o.l}
                </button>
              ))}
            </div>
          </div>
          {form.worker_type === 'employee' ? (
            <>
              <div>
                <p className="text-xs font-semibold text-ink mb-1">Pay type</p>
                <div className="grid grid-cols-1 gap-2">
                  {PAY_TYPES.map((o) => (
                    <button key={o.v} type="button" onClick={() => setForm((p) => ({ ...p, pay_type: o.v }))}
                      className={`text-sm px-3 py-2 rounded-lg border min-h-[44px] text-left ${form.pay_type === o.v ? 'bg-blue text-white border-blue font-semibold' : 'bg-card text-ink border-hairline'}`}>
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {['hourly', 'hourly_commission'].includes(form.pay_type) && (
                  <label className="block text-xs font-semibold text-ink">Hourly ($)
                    <input type="number" inputMode="decimal" step="0.01" min="0" className={input} value={form.hourly_rate} onChange={set('hourly_rate')} />
                  </label>
                )}
                {['commission', 'hourly_commission', 'salary_commission'].includes(form.pay_type) && (
                  <label className="block text-xs font-semibold text-ink">Commission (%)
                    <input type="number" inputMode="decimal" step="0.01" min="0" max="100" className={input} value={form.commission_pct} onChange={set('commission_pct')} />
                  </label>
                )}
                {['salary', 'salary_commission'].includes(form.pay_type) && (
                  <>
                    <label className="block text-xs font-semibold text-ink">Salary ($ per period)
                      <input type="number" inputMode="decimal" step="0.01" min="0" className={input} value={form.base_salary} onChange={set('base_salary')} />
                    </label>
                    <label className="block text-xs font-semibold text-ink">Pay period
                      <select className={input} value={form.pay_period} onChange={set('pay_period')}>
                        {PERIODS.map(p => <option key={p.v} value={p.v}>{p.l}</option>)}
                      </select>
                    </label>
                  </>
                )}
              </div>
              {['commission', 'hourly_commission', 'salary_commission'].includes(form.pay_type) && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink">Before the commission is worked out, take off</p>
                  <div className="flex items-center justify-between min-h-[44px]"><span className="text-sm text-ink">Parts</span>
                    <Toggle checked={form.deduct_parts} onChange={() => setForm(p => ({ ...p, deduct_parts: !p.deduct_parts }))} /></div>
                  <div className="flex items-center justify-between min-h-[44px]"><span className="text-sm text-ink">Card fees</span>
                    <Toggle checked={form.deduct_fees} onChange={() => setForm(p => ({ ...p, deduct_fees: !p.deduct_fees }))} /></div>
                  {/* David's item 97: follow the company's tax-in-split setting or override it for this person. */}
                  <div>
            <p className="text-xs font-semibold text-ink mb-1">Tax in the split</p>
            <div className="grid grid-cols-3 gap-2">
              {[['company', 'Company setting'], ['off', 'Take tax off'], ['in', 'Keep tax in']].map(([v, l]) => (
                <Button key={v} variant={(form.split_tax || 'company') === v ? 'primary' : 'outlined'} onClick={() => setForm(f => ({ ...f, split_tax: v }))}>{(form.split_tax || 'company') === v ? '✓ ' : ''}{l}</Button>
              ))}
            </div>
          </div>
                </div>
              )}
              {/* David's answer 3 (2026-12-16): a fixed tech $ on a job adds these on top unless turned off here. */}
              {(['commission', 'hourly_commission', 'salary_commission', 'hourly'].includes(form.pay_type)) && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink">When a job has a fixed tech $, also pay</p>
                  {['commission', 'hourly_commission', 'salary_commission'].includes(form.pay_type) && (
                    <div className="flex items-center justify-between min-h-[44px]"><span className="text-sm text-ink">Commission on top</span>
                      <Toggle checked={form.fixed_add_commission !== false} onChange={() => setForm(p => ({ ...p, fixed_add_commission: !(p.fixed_add_commission !== false) }))} /></div>
                  )}
                  {['hourly', 'hourly_commission'].includes(form.pay_type) && (
                    <div className="flex items-center justify-between min-h-[44px]"><span className="text-sm text-ink">Hourly pay on top</span>
                      <Toggle checked={form.fixed_add_hourly !== false} onChange={() => setForm(p => ({ ...p, fixed_add_hourly: !(p.fixed_add_hourly !== false) }))} /></div>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
            <label className="block text-xs font-semibold text-ink">% of the job after parts and fees
              <input type="number" inputMode="decimal" step="0.01" min="0" max="100" className={input} value={form.sub_pct} onChange={set('sub_pct')} />
            </label>
            <div className="flex items-center justify-between min-h-[44px]"><span className="text-sm text-ink">With a fixed $ on a job, add his % on top</span>
              <Toggle checked={form.fixed_add_commission !== false} onChange={() => setForm(p => ({ ...p, fixed_add_commission: !(p.fixed_add_commission !== false) }))} /></div>
            </>
          )}
          <label className="block text-xs font-semibold text-ink">Pay arrangement notes
            <textarea rows={2} className={input} value={form.reimbursement_note} onChange={set('reimbursement_note')}
              placeholder="e.g. Reimbursed via Zelle same day as job" />
          </label>
    </>
  );
}
