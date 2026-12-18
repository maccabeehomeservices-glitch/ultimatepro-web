// David 2026-12-18: on a roster tech's report, the office (1) gets the tech's own report link to
// send him (in addition to Export / Send Report), and (2) sees his "I paid with Zelle" claims.
// A claim stays Pending until someone who can approve payouts matches it to the bank and taps
// Confirm (that period's jobs are then marked paid) or Reject (they stay unpaid).
// Same on Android (PayrollScreens.kt RosterPayCard). Backend: routes/roster-pay.js.
import { useState } from 'react'
import api, { formatMoney } from '../lib/api'
import { Card, Button, Modal } from './ui'
import { useSnackbar } from './ui/Snackbar'

const niceDay = (d) => { try { return new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return d } }
const when = (t) => { try { return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) } catch { return '' } }

export function RosterLinkButton({ rosterId, name }) {
  const { showSnack } = useSnackbar()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  const [askNew, setAskNew] = useState(false)

  async function show() {
    setOpen(true); setBusy(true)
    try { setUrl((await api.get(`/roster-pay/link/${rosterId}`)).data.url) }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not get the link', 'error'); setOpen(false) }
    finally { setBusy(false) }
  }
  async function renew() {
    setBusy(true)
    try { setUrl((await api.post(`/roster-pay/link/${rosterId}/new`)).data.url); setAskNew(false); showSnack('New link made. The old link no longer works.', 'success') }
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
