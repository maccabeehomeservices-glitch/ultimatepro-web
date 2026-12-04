import { useEffect, useState } from 'react';
import Modal from './ui/Modal';
import { Button } from './ui';
import { payrollApi } from '../lib/api';
import { useSnackbar } from './ui/Snackbar';

// QA#45: web had no way to set a tech's pay. Mirrors Android TechPaySettingsScreen's pay tabs
// (opened from the same place: the tech's card on Payroll) and saves to the same route,
// GET/PUT /payroll/tech-settings/:userId (accounting_earnings view/full).
const WORKER_TYPES = [
  { v: 'employee', l: 'Employee (W-2)' },
  { v: 'subcontractor', l: 'Subcontractor (1099)' },
];
const MATERIAL_POLICIES = [
  { v: 'company_supplied', l: 'Company supplies all parts' },
  { v: 'tech_reimbursed', l: 'Tech buys parts, you reimburse' },
  { v: 'tech_keeps_markup', l: 'Tech supplies parts, keeps markup' },
];
const num = (v) => (v === '' || v == null ? null : Number(v));
const str = (v) => (v == null ? '' : String(Number(v)));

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
        setForm({
          worker_type: t.worker_type || 'employee',
          material_policy: t.material_policy || 'company_supplied',
          hourly_rate: str(t.hourly_rate),
          commission_pct: str(t.commission_pct),
          sub_pct: str(t.sub_pct),
          reimbursement_note: t.reimbursement_note || '',
        });
      })
      .catch(() => { showSnack('Failed to load pay settings', 'error'); onClose(); });
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setSaving(true);
    try {
      await payrollApi.updateTechSettings(userId, {
        worker_type: form.worker_type,
        material_policy: form.material_policy,
        hourly_rate: num(form.hourly_rate),
        commission_pct: num(form.commission_pct),
        sub_pct: num(form.sub_pct),
        reimbursement_note: form.reimbursement_note.trim() || null,
      });
      showSnack('Pay settings saved', 'success');
      onClose(true);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save pay settings', 'error');
    } finally {
      setSaving(false);
    }
  }

  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const input = 'w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue';

  return (
    <Modal isOpen={!!userId} onClose={() => onClose()} title={`Pay settings${name ? `: ${name}` : ''}`}>
      {!form ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <div className="space-y-4">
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
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-ink">Hourly ($)
                <input type="number" inputMode="decimal" step="0.01" min="0" className={input} value={form.hourly_rate} onChange={set('hourly_rate')} />
              </label>
              <label className="block text-xs font-semibold text-ink">Commission (%)
                <input type="number" inputMode="decimal" step="0.01" min="0" max="100" className={input} value={form.commission_pct} onChange={set('commission_pct')} />
              </label>
              <p className="col-span-2 text-xs text-muted">Set one, leave the other as 0.</p>
            </div>
          ) : (
            <label className="block text-xs font-semibold text-ink">% of gross job total
              <input type="number" inputMode="decimal" step="0.01" min="0" max="100" className={input} value={form.sub_pct} onChange={set('sub_pct')} />
            </label>
          )}
          {form.worker_type === 'employee' && (
            <div>
              <p className="text-xs font-semibold text-ink mb-1">Parts &amp; materials policy</p>
              <div className="space-y-2">
                {MATERIAL_POLICIES.map((o) => (
                  <label key={o.v} className="flex items-center gap-3 min-h-[44px] cursor-pointer">
                    <input type="radio" name="material_policy" checked={form.material_policy === o.v}
                      onChange={() => setForm((p) => ({ ...p, material_policy: o.v }))} />
                    <span className="text-sm text-ink">{o.l}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <label className="block text-xs font-semibold text-ink">Pay arrangement notes
            <textarea rows={2} className={input} value={form.reimbursement_note} onChange={set('reimbursement_note')}
              placeholder="e.g. Reimbursed via Zelle same day as job" />
          </label>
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
