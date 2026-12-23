// David's 87 (2026-12-13): partner closings need both sides. Shown to the sending company and to
// the partner on a shared job. Either side may change the numbers (parts, card fee, who pays the
// fee, who collected, this job's split) before or at closing; the other side approves or rejects.
// Both read GET /jobs/:id/closing, so both always see the same numbers. Same card on Android.
import { useEffect, useState } from 'react'
import api, { formatMoney } from '../lib/api'
import { Button, Input, Select } from './ui'
import { useSnackbar } from './ui/Snackbar'

const COLLECTED = [{ value: '', label: 'Not set' }, { value: 'sender', label: 'Sending company' }, { value: 'receiver', label: 'Partner' }]

export default function PartnerClosingCard({ jobId, canAct, onChanged }) {
  const { showSnack } = useSnackbar()
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [askTakeBack, setAskTakeBack] = useState(false)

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

  // David 2026-12-23: the sending company can take the job back. Before both sides approve the
  // closing it is at once; after, the partner approves it like any other closing change.
  const takeBack = !!p?.take_back
  const waitingText = st.waiting_for
    ? (st.you_must_act ? (takeBack ? 'Your partner wants to take this job back. Approve or reject it.' : p ? 'Your partner proposed a change. Approve or reject it.' : 'Your partner closed this job. Approve the closing or change it.')
      : (takeBack ? 'Waiting for your partner to approve taking the job back.' : p ? 'Waiting for your partner to approve your change.' : 'Waiting for the sending company to approve the closing.'))
    : (d.status === 'confirmed' ? 'Closing approved by both sides.' : null)
  const approved = d.status === 'confirmed'

  async function doTakeBack() {
    setBusy(true)
    try {
      const r = (await api.post(`/jobs/${jobId}/take-back`)).data
      showSnack(r?.waiting_partner ? 'Sent to your partner to approve' : 'Job taken back', 'success')
      setAskTakeBack(false); await load(); onChanged?.()
    } catch (e) { showSnack(e?.response?.data?.error || 'Could not take the job back', 'error') }
    finally { setBusy(false) }
  }

  return (
    <div className="mt-3 pt-3 border-t border-blue-200 space-y-2">
      <p className="text-xs font-semibold text-ink">Partner closing</p>
      {waitingText && <p className="text-xs text-ink">{waitingText}</p>}
      <div className="grid grid-cols-2 gap-1 text-xs text-ink">
        <span>Split</span><span className="text-right">{st.split_pct?.sender}% / {st.split_pct?.receiver}%</span>
        {d.parts_amount != null && <><span>Parts{d.parts_sender != null || d.parts_receiver != null ? ` (sending co. ${formatMoney(d.parts_sender || 0)}, partner ${formatMoney(d.parts_receiver || 0)}, paid back)` : ''}</span><span className="text-right">{formatMoney(d.parts_amount)}</span></>}
        {Number(d.cc_fee_amount) > 0 && <><span>Card fee{Number(d.fee_sender) > 0 ? ' (sending co., paid back)' : Number(d.fee_receiver) > 0 ? ' (partner, paid back)' : ''}</span><span className="text-right">{formatMoney(d.cc_fee_amount)}</span></>}
        {d.sender_earns != null && <><span>Sending company gets</span><span className="text-right">{formatMoney(d.sender_earns)}</span></>}
        {d.receiver_earns != null && <><span>Partner gets</span><span className="text-right">{formatMoney(d.receiver_earns)}</span></>}
      </div>
      {p && !takeBack && (
        <div className="rounded-lg border border-hairline p-2 text-xs text-ink">
          <p className="font-semibold mb-1">Proposed change ({st.proposed_by === st.side ? 'yours' : 'partner'})</p>
          {Object.entries(p).map(([k, v]) => <p key={k}>{k.replace(/_/g, ' ')}: {String(v)}</p>)}
        </div>
      )}
      {canAct && (
        <div className="flex flex-wrap gap-2">
          {st.you_must_act && <Button disabled={busy} onClick={() => act('approve', null, takeBack ? 'Job given back' : p ? 'Change approved' : 'Closing approved')}>{takeBack ? 'Approve take back' : p ? 'Approve change' : 'Approve closing'}</Button>}
          {st.you_must_act && <Button variant="outlined" disabled={busy} onClick={() => act('reject', {}, 'Rejected')}>Reject</Button>}
          {!editing && !takeBack && <Button variant="outlined" disabled={busy} onClick={openEdit}>Change numbers</Button>}
          {st.side === 'sender' && !takeBack && <Button variant="outlined" disabled={busy} onClick={() => setAskTakeBack(true)} data-testid="take-back">Take back</Button>}
        </div>
      )}
      {askTakeBack && (
        <div className="rounded-lg border border-hairline p-2 space-y-2 text-xs text-ink" data-testid="take-back-confirm">
          <p className="font-semibold">Take this job back from your partner?</p>
          <p>{approved
            ? 'Both sides already approved the closing, so your partner has to agree. When they do, the partner split comes off both accounts and you can give the job to your own tech.'
            : 'The job comes back to you now and your partner is told. The partner split comes off both accounts.'}
            {' '}Money your partner already collected shows as owed between you.</p>
          <div className="flex gap-2">
            <Button variant="outlined" className="flex-1" onClick={() => setAskTakeBack(false)}>Cancel</Button>
            <Button className="flex-1" disabled={busy} onClick={doTakeBack}>{approved ? 'Ask partner' : 'Take back'}</Button>
          </div>
        </div>
      )}
      {editing && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Input label="Parts $" type="number" value={form.parts_amount} onChange={e => setForm(f => ({ ...f, parts_amount: e.target.value }))} />
            <Input label="Card fee $" type="number" value={form.cc_fee_amount} onChange={e => setForm(f => ({ ...f, cc_fee_amount: e.target.value }))} />
          </div>
          <Select label="Who collected the money" value={form.payment_collected_by} onChange={e => setForm(f => ({ ...f, payment_collected_by: e.target.value }))} options={COLLECTED} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Sending company %" type="number" value={form.sender_keeps_pct}
              onChange={e => setForm(f => ({ ...f, sender_keeps_pct: e.target.value, receiver_keeps_pct: e.target.value === '' ? f.receiver_keeps_pct : String(100 - Number(e.target.value)) }))} />
            <Input label="Partner %" type="number" value={form.receiver_keeps_pct}
              onChange={e => setForm(f => ({ ...f, receiver_keeps_pct: e.target.value, sender_keeps_pct: e.target.value === '' ? f.sender_keeps_pct : String(100 - Number(e.target.value)) }))} />
          </div>
          <p className="text-xs text-muted">The card fee comes off first and goes back to the side that collected the money. The other company has to approve the change. The split change is for this job only.</p>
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
