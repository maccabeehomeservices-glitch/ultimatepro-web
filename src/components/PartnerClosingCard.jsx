// David's 87 (2026-12-13): partner closings need both sides. Shown to the sending company and to
// the partner on a shared job. Either side may change the numbers (parts, card fee, who pays the
// fee, who collected, this job's split) before or at closing; the other side approves or rejects.
// Both read GET /jobs/:id/closing, so both always see the same numbers. Same card on Android.
import { useEffect, useState } from 'react'
import api, { formatMoney } from '../lib/api'
import { Button, Input, Select } from './ui'
import { useSnackbar } from './ui/Snackbar'

const PAID_BY = [{ value: '', label: 'Shared by the split' }, { value: 'sender', label: 'Sending company' }, { value: 'receiver', label: 'Partner' }, { value: 'split', label: 'Half each' }]
const COLLECTED = [{ value: '', label: 'Not set' }, { value: 'sender', label: 'Sending company' }, { value: 'receiver', label: 'Partner' }]

export default function PartnerClosingCard({ jobId, canAct, onChanged }) {
  const { showSnack } = useSnackbar()
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})

  async function load() {
    try { setSt((await api.get(`/jobs/${jobId}/closing`)).data) } catch { setSt(null) }
  }
  useEffect(() => { load() }, [jobId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!st) return null
  const d = st.details || {}
  const p = st.proposal

  async function act(path, body, ok) {
    setBusy(true)
    try { await api.post(`/jobs/${jobId}/closing/${path}`, body || {}); showSnack(ok, 'success'); setEditing(false); await load(); onChanged?.() }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not do that', 'error') }
    finally { setBusy(false) }
  }

  function openEdit() {
    setForm({
      parts_amount: String(d.parts_amount ?? ''), cc_fee_amount: String(d.cc_fee_amount ?? ''),
      cc_fee_paid_by: d.cc_fee_paid_by || '', payment_collected_by: d.payment_collected_by || '',
      sender_keeps_pct: String(st.split_pct?.sender ?? ''), receiver_keeps_pct: String(st.split_pct?.receiver ?? ''),
    })
    setEditing(true)
  }
  function proposal() {
    const out = {}
    if (form.parts_amount !== '' && Number(form.parts_amount) !== Number(d.parts_amount || 0)) out.parts_amount = Number(form.parts_amount)
    if (form.cc_fee_amount !== '' && Number(form.cc_fee_amount) !== Number(d.cc_fee_amount || 0)) out.cc_fee_amount = Number(form.cc_fee_amount)
    if ((form.cc_fee_paid_by || null) !== (d.cc_fee_paid_by || null) && form.cc_fee_paid_by) out.cc_fee_paid_by = form.cc_fee_paid_by
    if ((form.payment_collected_by || null) !== (d.payment_collected_by || null) && form.payment_collected_by) out.payment_collected_by = form.payment_collected_by
    if (Number(form.sender_keeps_pct) !== Number(st.split_pct?.sender) || Number(form.receiver_keeps_pct) !== Number(st.split_pct?.receiver)) {
      out.sender_keeps_pct = Number(form.sender_keeps_pct); out.receiver_keeps_pct = Number(form.receiver_keeps_pct)
    }
    return out
  }

  const waitingText = st.waiting_for
    ? (st.you_must_act ? (p ? 'Your partner proposed a change. Approve or reject it.' : 'Your partner closed this job. Approve the closing or change it.')
      : (p ? 'Waiting for your partner to approve your change.' : 'Waiting for the sending company to approve the closing.'))
    : (d.status === 'confirmed' ? 'Closing approved by both sides.' : null)

  return (
    <div className="mt-3 pt-3 border-t border-blue-200 space-y-2">
      <p className="text-xs font-semibold text-ink">Partner closing</p>
      {waitingText && <p className="text-xs text-ink">{waitingText}</p>}
      <div className="grid grid-cols-2 gap-1 text-xs text-ink">
        <span>Split</span><span className="text-right">{st.split_pct?.sender}% / {st.split_pct?.receiver}%</span>
        {d.parts_amount != null && <><span>Parts{d.parts_sender != null || d.parts_receiver != null ? ` (sending co. ${formatMoney(d.parts_sender || 0)}, partner ${formatMoney(d.parts_receiver || 0)}, paid back)` : ''}</span><span className="text-right">{formatMoney(d.parts_amount)}</span></>}
        {Number(d.cc_fee_amount) > 0 && <><span>Card fee</span><span className="text-right">{formatMoney(d.cc_fee_amount)}</span></>}
        {d.sender_earns != null && <><span>Sending company gets</span><span className="text-right">{formatMoney(d.sender_earns)}</span></>}
        {d.receiver_earns != null && <><span>Partner gets</span><span className="text-right">{formatMoney(d.receiver_earns)}</span></>}
      </div>
      {p && (
        <div className="rounded-lg border border-hairline p-2 text-xs text-ink">
          <p className="font-semibold mb-1">Proposed change ({st.proposed_by === st.side ? 'yours' : 'partner'})</p>
          {Object.entries(p).map(([k, v]) => <p key={k}>{k.replace(/_/g, ' ')}: {String(v)}</p>)}
        </div>
      )}
      {canAct && (
        <div className="flex flex-wrap gap-2">
          {st.you_must_act && <Button disabled={busy} onClick={() => act('approve', null, p ? 'Change approved' : 'Closing approved')}>{p ? 'Approve change' : 'Approve closing'}</Button>}
          {st.you_must_act && <Button variant="outlined" disabled={busy} onClick={() => act('reject', {}, 'Rejected')}>Reject</Button>}
          {!editing && <Button variant="outlined" disabled={busy} onClick={openEdit}>Change numbers</Button>}
        </div>
      )}
      {editing && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Input label="Parts $" type="number" value={form.parts_amount} onChange={e => setForm(f => ({ ...f, parts_amount: e.target.value }))} />
            <Input label="Card fee $" type="number" value={form.cc_fee_amount} onChange={e => setForm(f => ({ ...f, cc_fee_amount: e.target.value }))} />
          </div>
          <Select label="Card fee paid by" value={form.cc_fee_paid_by} onChange={e => setForm(f => ({ ...f, cc_fee_paid_by: e.target.value }))} options={PAID_BY} />
          <Select label="Who collected the money" value={form.payment_collected_by} onChange={e => setForm(f => ({ ...f, payment_collected_by: e.target.value }))} options={COLLECTED} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Sending company %" type="number" value={form.sender_keeps_pct}
              onChange={e => setForm(f => ({ ...f, sender_keeps_pct: e.target.value, receiver_keeps_pct: e.target.value === '' ? f.receiver_keeps_pct : String(100 - Number(e.target.value)) }))} />
            <Input label="Partner %" type="number" value={form.receiver_keeps_pct}
              onChange={e => setForm(f => ({ ...f, receiver_keeps_pct: e.target.value, sender_keeps_pct: e.target.value === '' ? f.sender_keeps_pct : String(100 - Number(e.target.value)) }))} />
          </div>
          <p className="text-xs text-muted">The other company has to approve the change. The split change is for this job only.</p>
          <div className="flex gap-2">
            <Button variant="outlined" className="flex-1" onClick={() => setEditing(false)}>Cancel</Button>
            <Button className="flex-1" disabled={busy} onClick={() => {
              const pr = proposal()
              if (!Object.keys(pr).length) { showSnack('Nothing changed', 'error'); return }
              act('propose', pr, 'Change sent to your partner')
            }}>Send change</Button>
          </div>
        </div>
      )}
    </div>
  )
}
