// David 2026-12-18: on a roster tech's report, the office (1) gets the tech's own report link to
// send him (in addition to Export / Send Report), and (2) sees his "I paid with Zelle" claims.
// A claim stays Pending until someone who can approve payouts matches it to the bank and taps
// Confirm (that period's jobs are then marked paid) or Reject (they stay unpaid).
// Same on Android (PayrollScreens.kt RosterPayCard). Backend: routes/roster-pay.js.
// David 2026-12-18 (2): 1099 team members get the same link and Zelle cards on their pay
// statement (kind="team" uses the /roster-pay/team-link routes), and both statements show the
// changes on jobs already paid (CarriedCard) that carry to the next pay.
import { useState } from 'react'
import api, { formatMoney } from '../lib/api'
import { Card, Button, Modal } from './ui'
import { useSnackbar } from './ui/Snackbar'

const niceDay = (d) => { try { return new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return d } }
const when = (t) => { try { return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) } catch { return '' } }

// kind: 'roster' (roster tech, /roster-pay/link/:id) or 'team' (1099 team member, /roster-pay/team-link/:id).
export function RosterLinkButton({ rosterId, name, kind = 'roster' }) {
  const base = kind === 'team' ? '/roster-pay/team-link' : '/roster-pay/link'
  const { showSnack } = useSnackbar()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  const [askNew, setAskNew] = useState(false)

  async function show() {
    setOpen(true); setBusy(true)
    try { setUrl((await api.get(`${base}/${rosterId}`)).data.url) }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not get the link', 'error'); setOpen(false) }
    finally { setBusy(false) }
  }
  async function renew() {
    setBusy(true)
    try { setUrl((await api.post(`${base}/${rosterId}/new`)).data.url); setAskNew(false); showSnack('New link made. The old link no longer works.', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not make a new link', 'error') }
    finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); showSnack('Link copied', 'success') } catch { showSnack(url, 'info') }
  }
  async function share() {
    try { await navigator.share({ title: 'Your report', text: `${name ? name + ', here' : 'Here'} is your report. You can check it any time and pay with Zelle.`, url }) }
    catch { /* closed */ }
  }

  return (
    <>
      <Button variant="outlined" onClick={show} data-testid="roster-link-btn">Report link</Button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Report link"
        footer={<div className="flex gap-2 justify-end flex-wrap">
          {typeof navigator !== 'undefined' && navigator.share && <Button variant="outlined" onClick={share} disabled={!url}>Share</Button>}
          <Button onClick={copy} disabled={!url}>Copy link</Button>
        </div>}>
        <p className="text-sm text-muted">Send this to {name || 'the tech'}. It shows only their jobs, any period they pick, what is paid and unpaid, and your Zelle details so they can pay you.</p>
        <p className="mt-3 p-3 rounded-xl bg-background border border-hairline text-sm text-ink break-all" data-testid="roster-link-url">{busy && !url ? 'Loading...' : url}</p>
        {!askNew ? (
          <button type="button" className="mt-3 text-sm text-muted underline min-h-[44px]" onClick={() => setAskNew(true)} disabled={busy}>Make a new link</button>
        ) : (
          <div className="mt-3 p-3 rounded-xl border border-hairline">
            <p className="text-sm text-ink">Make a new link? The old link stops working.</p>
            <div className="flex gap-2 justify-end mt-2">
              <Button variant="outlined" onClick={() => setAskNew(false)} disabled={busy}>Cancel</Button>
              <Button variant="danger" onClick={renew} loading={busy}>Make new link</Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}

export function PendingZelleCard({ claims = [], canDecide, onChanged }) {
  const { showSnack } = useSnackbar()
  const [busy, setBusy] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const [reason, setReason] = useState('')
  const pending = (claims || []).filter(c => c.status === 'pending')
  if (!pending.length) return null

  async function decide(c, confirm) {
    setBusy(c.id)
    try {
      const r = await api.post(`/roster-pay/claims/${c.id}/${confirm ? 'confirm' : 'reject'}`, confirm ? {} : { reason })
      showSnack(confirm ? `Confirmed. ${r.data?.jobs_marked_paid ?? 0} jobs marked paid.` : 'Rejected. The jobs stay unpaid.', 'success')
      setRejecting(null); setReason('')
      onChanged?.()
    } catch (e) { showSnack(e?.response?.data?.error || 'Could not update', 'error'); onChanged?.() }
    finally { setBusy(null) }
  }

  return (
    <div className="space-y-2 mb-4" data-testid="zelle-pending">
      {pending.map(c => (
        <Card key={c.id} className="border-l-4 border-yellow-400">
          <p className="font-semibold text-ink">Zelle payment pending: {formatMoney(c.amount)}</p>
          <p className="text-sm text-muted">For {niceDay(c.period_from)} to {niceDay(c.period_to)}, {(c.job_numbers || []).length} jobs. Sent {when(c.created_at)}.</p>
          {c.note && <p className="text-sm text-ink mt-1">Note: {c.note}</p>}
          <p className="text-xs text-muted mt-1">Check your bank for this Zelle payment before you confirm. Confirm marks these jobs paid.</p>
          {canDecide ? (
            <div className="flex gap-2 mt-3 justify-end">
              <Button variant="outlined" onClick={() => { setRejecting(c); setReason('') }} disabled={!!busy}>Reject</Button>
              <Button variant="success" onClick={() => decide(c, true)} loading={busy === c.id} disabled={!!busy} data-testid="zelle-confirm">Confirm</Button>
            </div>
          ) : <p className="text-xs text-muted mt-2">Someone who can approve payouts confirms this.</p>}
        </Card>
      ))}
      <Modal isOpen={!!rejecting} onClose={() => !busy && setRejecting(null)} title="Reject this Zelle payment?"
        footer={<div className="flex gap-2 justify-end"><Button variant="outlined" onClick={() => setRejecting(null)} disabled={!!busy}>Back</Button><Button variant="danger" onClick={() => decide(rejecting, false)} loading={!!busy}>Reject</Button></div>}>
        <p className="text-sm text-ink">The jobs go back to unpaid. The tech sees it as Rejected.</p>
        <label className="block text-sm text-ink mt-3">Reason (the tech sees it)
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} placeholder="For example: not in our bank"
            className="mt-1 w-full rounded-xl border border-hairline bg-card px-3 py-2.5 text-base min-h-[44px]" />
        </label>
      </Modal>
    </div>
  )
}

// + = the tech owes the company, - = the company owes the tech (same sign as the report balance).
export function balanceDirection(v) {
  const n = Number(v) || 0
  if (n > 0.004) return { text: `Tech owes the company ${formatMoney(n)}`, color: '#EA580C' }
  if (n < -0.004) return { text: `Company owes the tech ${formatMoney(Math.abs(n))}`, color: '#059669' }
  return { text: 'All settled', color: '#64748B' }
}
const signedMoney = (v) => { const n = Number(v) || 0; return (n > 0 ? '+' : n < 0 ? '-' : '') + formatMoney(Math.abs(n)) }

// Jobs that changed after they were paid (a refund, an edit): the change carries to the next pay.
export function CarriedCard({ carried = [] }) {
  const rows = carried || []
  if (!rows.length) return null
  const total = rows.reduce((s, c) => s + (Number(c.change) || 0), 0)
  return (
    <div className="mb-4" data-testid="carried-card">
      <Card className="border-l-4 border-orange-400">
        <p className="font-semibold text-ink">Changes after paid</p>
        <p className="text-xs text-muted mb-2">These jobs changed after they were paid (for example a refund). The change is added to the next pay.</p>
        <ul className="divide-y divide-hairline">
          {rows.map((c, i) => (
            <li key={c.job_id || `${c.ticket}-${i}`} className="py-2 flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="text-ink font-medium">{c.ticket || 'Job'}{c.customer_name ? `, ${c.customer_name}` : ''}</p>
                <p className="text-xs text-muted">{c.reason}{c.pending_payment ? ' (in a Zelle payment waiting for you)' : ''}</p>
              </div>
              <span className="font-semibold whitespace-nowrap" style={{ color: Number(c.change) > 0 ? '#EA580C' : '#059669' }}>{signedMoney(c.change)}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-hairline mt-1 pt-2 flex items-center justify-between text-sm font-bold text-ink">
          <span>Carried to the next pay</span>
          <span data-testid="carried-total">{signedMoney(total)}</span>
        </div>
        <p className="text-xs text-muted mt-1">{balanceDirection(total).text}</p>
      </Card>
    </div>
  )
}
