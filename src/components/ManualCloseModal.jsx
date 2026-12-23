// David 2026-12-18 (2): Close job by hand. The office closes a job whose closing came in outside
// the app (a roster tech texted it): the amount charged, who collected it, how it was paid,
// parts and fees, then the normal Completed. No invoice is sent. Same dialog on Android
// (JobScreens.kt). Backend: POST /api/jobs/:id/manual-close (routes/jobs.js).
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import api, { jobsApi } from '../lib/api';
import { Button, Modal } from './ui';
import usePaymentMethods from '../hooks/usePaymentMethods';
import { useAuth } from '../hooks/useAuth';
import CloseDateField, { todayLocal } from './CloseDateField';

const PROVIDER_LABEL = { company: 'Company', tech: 'Tech', source: 'Job source' };
const inputCls = 'w-full rounded-[11px] border border-hairline bg-card px-3 py-2.5 min-h-[44px] text-base text-ink';

function Chip({ selected, onClick, children, testId }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId}
      className={`px-3 min-h-[44px] rounded-full text-sm font-medium border whitespace-nowrap ${selected ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'}`}>
      {children}
    </button>
  );
}

const blank = () => ({ amount: '', collected_by: 'tech', method: '', parts: [], fees: '', fees_by: 'company', notes: '', tax_on: false, tax_rate: '' });

export default function ManualCloseModal({ isOpen, onClose, jobId, closedOn, onDone }) {
  const { options: methods } = usePaymentMethods();
  const [form, setForm] = useState(blank);
  const [providers, setProviders] = useState(['company', 'tech']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // David 2026-12-23: close date. First close opens on today; a re-close opens on the original date.
  const [closeDate, setCloseDate] = useState(todayLocal());
  // David 2026-12-19: the amount includes tax. Starts with the company's tax for a company-money job
  // (Add tax automatically); for a tech who charges on his own the office sets it. Server applies it.
  const { canChangeTax } = useAuth();
  const canTax = canChangeTax();
  const [taxInfo, setTaxInfo] = useState(null);   // { decision, area }

  useEffect(() => {
    if (!isOpen || !jobId) return;
    setForm(blank()); setError(null); setTaxInfo(null); setCloseDate(closedOn || todayLocal());
    jobsApi.partOptions(jobId).then(r => { if (r.data?.providers?.length) setProviders(r.data.providers); }).catch(() => {});
    api.get('/company/tax-default', { params: { job_id: jobId } }).then(r => {
      setTaxInfo(r.data || null);
      // David 2026-12-19: a team member's money is the company's; a roster tech (or 1099 on his own) holds his.
      setForm(f => ({ ...f, tax_on: !!r.data?.decision?.tax_enabled, collected_by: r.data?.charges_through_company === false ? 'tech' : 'company' }));
    }).catch(() => {});
  }, [isOpen, jobId]);
  const taxRateNow = form.tax_on ? Number(taxInfo?.decision?.tax_rate ?? taxInfo?.area?.rate ?? form.tax_rate) || 0 : 0;
  const taxName = taxInfo?.decision?.tax_area_name || taxInfo?.area?.name || null;
  const taxPart = taxRateNow > 0 && Number(form.amount) > 0 ? Number(form.amount) - Number(form.amount) / (1 + taxRateNow / 100) : 0;

  const method = form.method || methods[0]?.value || 'cash';
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setPart = (i, k, v) => setForm(f => ({ ...f, parts: f.parts.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));

  async function save() {
    setError(null);
    if (form.amount === '' || !(Number(form.amount) >= 0)) { setError('Type the amount charged'); return; }
    setSaving(true);
    try {
      const parts = (form.parts || []).filter(p => String(p.name || '').trim())
        .map(p => ({ name: p.name.trim(), cost: Number(p.cost) || 0, provider: p.provider || providers[0] }));
      const res = await api.post(`/jobs/${jobId}/manual-close`, {
        amount: Number(form.amount),
        collected_by: form.collected_by,
        method,
        parts,
        fees: form.fees === '' ? null : Number(form.fees),
        fees_by: form.fees_by,
        notes: form.notes.trim() || undefined,
        close_date: closeDate || undefined,
        ...(canTax ? { tax_enabled: !!form.tax_on, ...(form.tax_on && !taxInfo?.decision && !taxInfo?.area ? { tax_rate: Number(form.tax_rate) } : {}) } : {}),
      });
      onDone?.(res.data?.message || 'Job closed');
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not close the job');
    } finally { setSaving(false); }
  }

  return (
    <Modal isOpen={isOpen} onClose={() => !saving && onClose()} title="Manual closing"
      footer={<>
        <Button variant="outlined" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="success" onClick={save} loading={saving} data-testid="manual-close-save">Save and complete</Button>
      </>}>
      <div className="space-y-4">
        <p className="text-sm text-muted">No invoice is sent. The amounts go to the tech's report like a normal close.</p>

        <label className="block">
          <span className="block text-[12px] font-medium text-muted mb-1">Amount charged ($)</span>
          <input type="number" inputMode="decimal" min="0" step="0.01" value={form.amount} placeholder="0.00"
            onChange={e => set('amount', e.target.value)} className={inputCls} data-testid="manual-close-amount" />
        </label>

        {canTax && (
          <div data-testid="manual-close-tax">
            <div className="flex gap-2 flex-wrap items-center">
              <span className="text-[12px] font-medium text-muted">Tax included</span>
              <Chip selected={!form.tax_on} onClick={() => set('tax_on', false)} testId="manual-close-tax-off">No tax</Chip>
              <Chip selected={form.tax_on} onClick={() => set('tax_on', true)} testId="manual-close-tax-on">{taxName ? `${taxName} ${Number(taxInfo?.decision?.tax_rate ?? taxInfo?.area?.rate)}%` : 'Add tax'}</Chip>
            </div>
            {form.tax_on && !taxName && (
              <input type="number" inputMode="decimal" min="0" step="0.001" value={form.tax_rate} placeholder="Tax rate % (city in no tax area)"
                onChange={e => set('tax_rate', e.target.value)} className={`${inputCls} mt-2`} data-testid="manual-close-tax-rate" />
            )}
            <p className="text-xs text-muted mt-1">{form.tax_on
              ? `Of the amount, ${'$'}${taxPart.toFixed(2)} is tax. Used when the job has no invoice yet.`
              : 'No tax on this job. Used when the job has no invoice yet.'}</p>
          </div>
        )}

        <div>
          <p className="text-[12px] font-medium text-muted mb-1">Who collected it</p>
          <div className="flex gap-2">
            <Chip selected={form.collected_by === 'tech'} onClick={() => set('collected_by', 'tech')} testId="manual-close-by-tech">Tech</Chip>
            <Chip selected={form.collected_by === 'company'} onClick={() => set('collected_by', 'company')} testId="manual-close-by-company">Company</Chip>
          </div>
        </div>

        <div>
          <p className="text-[12px] font-medium text-muted mb-1">How it was paid</p>
          <div className="flex gap-2 flex-wrap">
            {(methods || []).map(m => (
              <Chip key={m.value} selected={method === m.value} onClick={() => set('method', m.value)}>{m.label}</Chip>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[12px] font-medium text-muted mb-1">Parts</p>
          <div className="space-y-3">
            {(form.parts || []).map((p, i) => (
              <div key={i} className="rounded-xl border border-hairline p-2 space-y-2" data-testid="manual-close-part">
                <div className="flex gap-2">
                  <input value={p.name} placeholder="Part name" onChange={e => setPart(i, 'name', e.target.value)} className={inputCls} />
                  <input type="number" inputMode="decimal" min="0" step="0.01" value={p.cost} placeholder="Cost"
                    onChange={e => setPart(i, 'cost', e.target.value)} className={`${inputCls} !w-28`} />
                  <button type="button" aria-label="Remove part" onClick={() => setForm(f => ({ ...f, parts: f.parts.filter((_, j) => j !== i) }))}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-muted"><X size={16} /></button>
                </div>
                <div className="flex gap-2 flex-wrap items-center">
                  <span className="text-xs text-muted">Who supplied it</span>
                  {(providers || []).map(v => (
                    <Chip key={v} selected={(p.provider || providers[0]) === v} onClick={() => setPart(i, 'provider', v)}>{PROVIDER_LABEL[v] || v}</Chip>
                  ))}
                </div>
              </div>
            ))}
            <Button variant="outlined" onClick={() => setForm(f => ({ ...f, parts: [...f.parts, { name: '', cost: '', provider: providers[0] }] }))}>
              Add a part
            </Button>
          </div>
        </div>

        <label className="block">
          <span className="block text-[12px] font-medium text-muted mb-1">Fees ($, optional)</span>
          <input type="number" inputMode="decimal" min="0" step="0.01" value={form.fees} placeholder="Card or processing fee"
            onChange={e => set('fees', e.target.value)} className={inputCls} data-testid="manual-close-fees" />
        </label>
        {/* David 2026-12-19: who paid the fee, like parts. Tech: paid back to the tech on the report. Company: the company's cost. */}
        <div className="flex gap-2 flex-wrap items-center -mt-2">
          <span className="text-xs text-muted">Who paid it</span>
          <Chip selected={form.fees_by === 'company'} onClick={() => set('fees_by', 'company')} testId="manual-close-fee-company">Company</Chip>
          <Chip selected={form.fees_by === 'tech'} onClick={() => set('fees_by', 'tech')} testId="manual-close-fee-tech">Tech</Chip>
        </div>

        <CloseDateField value={closeDate} onChange={setCloseDate} />

        <label className="block">
          <span className="block text-[12px] font-medium text-muted mb-1">Notes</span>
          <textarea value={form.notes} rows={2} onChange={e => set('notes', e.target.value)} className={inputCls} />
        </label>

        {error && <p className="text-sm text-red-700" data-testid="manual-close-error">{error}</p>}
      </div>
    </Modal>
  );
}
