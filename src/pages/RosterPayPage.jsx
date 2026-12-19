// David 2026-12-18: a roster tech's own report link (/rr/<token>), sent by the company.
// No login: the token shows only this tech's jobs. He picks the period (default this Monday to
// Sunday billing week, also a day, last week, a month or custom days), sees what is paid and
// unpaid, and pays the company with Zelle (QR code + Zelle email or phone). "I paid with Zelle"
// stays Pending here and on the company's roster report until the office confirms it against the
// bank; only then are the jobs marked paid. Rejected = back to unpaid.
// David 2026-12-18 (2): the same page for 1099 team members (tech.kind 'team'); the balance says
// which way the money goes; jobs that changed after they were paid (a refund) show in Changes
// after paid and are added to this pay; Download PDF for the picked dates; YTD chip.
// Backend: routes/roster-pay.js (public router) + utils/roster-pay.js.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { format } from 'date-fns'
import { Card, Button, LoadingSpinner, Modal } from '../components/ui'
import DateField from '../components/ui/DateField'
import { buildPeriods } from '../lib/reportPeriods'
import { formatMoney } from '../lib/api'

// The shared chip list (lib/reportPeriods.js) plus Yesterday, which this page keeps.
const CHIPS = [
  { id: 'today',      label: 'Today' },
  { id: 'yesterday',  label: 'Yesterday' },
  { id: 'this_week',  label: 'This Week' },
  { id: 'last_week',  label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'ytd',        label: 'YTD' },
  { id: 'custom',     label: 'Custom' },
]
// This Week here is the whole billing week, Monday to Sunday (same as the server default).
const boundsFor = (id) => buildPeriods(new Date(), { fullWeek: true })[id]
const niceDay = (d) => { try { return format(new Date(`${d}T12:00:00`), 'MMM d, yyyy') } catch { return d } }
const STATUS = {
  paid:    ['Paid', 'bg-green-100 text-green-800'],
  unpaid:  ['Unpaid', 'bg-orange-100 text-orange-800'],
  pending: ['Pending', 'bg-yellow-100 text-yellow-800'],
}
const CLAIM = { pending: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected' }

export default function RosterPayPage() {
  const { token } = useParams()
  const http = useMemo(() => axios.create({ baseURL: (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api' }), [])
  const [chip, setChip] = useState('this_week')
  const [period, setPeriod] = useState(null)          // null = server default (this billing week)
  const [data, setData] = useState(null)
  const [bad, setBad] = useState(null)
  const [loading, setLoading] = useState(true)
  const [custom, setCustom] = useState(null)          // { from, to } while the Custom dialog is open
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const load = useCallback(async (p) => {
    setLoading(true); setErr(null)
    try { const r = await http.get(`/public/roster-pay/${token}`, { params: p || {} }); setData(r.data); setBad(null) }
    catch (e) {
      const s = e?.response?.status
      if (s === 404 || s === 410) setBad(e?.response?.data?.error || 'This link is not valid.')
      else setErr(e?.response?.data?.error || 'Could not load the report. Try again.')
    } finally { setLoading(false) }
  }, [http, token])
  useEffect(() => { load(period) }, [load, period])

  function pick(id) {
    if (id === 'custom') { setCustom({ from: data?.period?.from || '', to: data?.period?.to || '' }); return }
    setChip(id); setPeriod(boundsFor(id))
  }
  function applyCustom() {
    if (!custom?.from || !custom?.to) return
    setChip('custom'); setPeriod({ from: custom.from, to: custom.to }); setCustom(null)
  }

  async function sendClaim() {
    setBusy(true); setErr(null)
    try {
      await http.post(`/public/roster-pay/${token}/zelle`, { ...data.period, note })
      setConfirming(false); setNote('')
      await load(data.period)
    } catch (e) { setErr(e?.response?.data?.error || 'Could not send it. Try again.') }
    finally { setBusy(false) }
  }

  if (bad) return <Shell><Card><h1 className="text-lg font-semibold text-ink mb-2">Report not found</h1><p className="text-sm text-muted">{bad}</p></Card></Shell>
  if (!data) return <Shell>{err ? <Card><p className="text-sm text-red-700">{err}</p></Card> : <LoadingSpinner />}</Shell>

  const { company, tech, summary, jobs = [], zelle, claims = [], carried = [] } = data
  const owed = Number(summary?.unpaid_balance || 0)
  const pendingAmt = Number(summary?.pending_amount || 0)
  const periodUnpaid = Number(summary?.period_unpaid || 0)
  const carriedAmt = Number(summary?.carried || 0)
  const dir = summary?.direction || (owed > 0.004 ? 'tech_owes' : owed < -0.004 ? 'company_owes' : 'even')
  const coName = company?.name || 'the company'
  const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api'
  const pdfUrl = `${apiBase}/public/roster-pay/${token}/pdf?from=${encodeURIComponent(data.period.from)}&to=${encodeURIComponent(data.period.to)}`
  const signed = (v) => { const n = Number(v) || 0; return (n > 0 ? '+' : n < 0 ? '-' : '') + formatMoney(Math.abs(n)) }

  return (
    <Shell company={company}>
      <div>
        <h1 className="text-xl font-bold text-ink">{tech?.name}</h1>
        <p className="text-sm text-muted">Your report from {coName}</p>
      </div>

      <Card>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" data-testid="rr-chips">
          {CHIPS.map(({ id, label }) => (
            <button key={id} onClick={() => pick(id)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap min-h-[44px] flex-shrink-0 ${chip === id ? 'bg-blue text-white' : 'bg-card text-ink border border-hairline'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 mt-2">
          <p className="text-xs text-muted" data-testid="rr-period">{niceDay(data.period.from)} to {niceDay(data.period.to)}</p>
          <a href={pdfUrl} download target="_blank" rel="noopener noreferrer" data-testid="rr-pdf"
            className="inline-flex items-center justify-center px-3 min-h-[44px] rounded-xl border border-hairline text-sm font-medium text-ink bg-card whitespace-nowrap">
            Download PDF
          </a>
        </div>
      </Card>

      {loading ? <LoadingSpinner /> : (
        <>
          <Card>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Jobs" value={summary.jobs_count} />
              <Stat label="Sales" value={formatMoney(summary.total_sale)} />
              <Stat label="Your pay" value={formatMoney(summary.tech_profit)} />
            </div>
            <div className="border-t border-hairline mt-3 pt-3 flex items-center justify-between" data-testid="rr-balance">
              <span className="text-sm font-semibold text-ink">
                {dir === 'tech_owes' ? 'You owe' : dir === 'company_owes' ? 'The company owes you' : pendingAmt > 0 ? 'Waiting for confirmation' : 'All settled'}
              </span>
              <span className="text-2xl font-bold" style={{ color: dir === 'tech_owes' ? '#EA580C' : '#059669' }}>{formatMoney(Math.abs(owed))}</span>
            </div>
            {/* Amount to pay = unpaid jobs of these dates + changes on jobs already paid. */}
            <div className="text-xs text-muted mt-1 space-y-0.5">
              <div className="flex justify-between"><span>Unpaid jobs in these dates</span><span>{signed(periodUnpaid)}</span></div>
              {Math.abs(carriedAmt) >= 0.005 && <div className="flex justify-between"><span>Changes after paid</span><span>{signed(carriedAmt)}</span></div>}
            </div>
          </Card>

          {(carried || []).length > 0 && (
            <div data-testid="rr-carried"><Card className="border-l-4 border-orange-400">
              <h2 className="font-semibold text-ink">Changes after paid</h2>
              <p className="text-xs text-muted mb-2">These jobs changed after they were paid (for example a refund). The change is added to this pay.</p>
              <ul className="divide-y divide-hairline">
                {(carried || []).map((c, i) => (
                  <li key={`${c.ticket}-${i}`} className="py-2 flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="text-ink font-medium">{c.ticket}{c.customer_name ? `, ${c.customer_name}` : ''}</p>
                      <p className="text-xs text-muted">{c.reason}{c.paid_on ? `, paid ${niceDay(c.paid_on)}` : ''}{c.status === 'pending' ? ' (Zelle pending)' : ''}</p>
                    </div>
                    <span className="font-semibold whitespace-nowrap" style={{ color: Number(c.change) > 0 ? '#EA580C' : '#059669' }}>{signed(c.change)}</span>
                  </li>
                ))}
              </ul>
            </Card></div>
          )}

          {pendingAmt > 0 && (
            <div data-testid="rr-pending"><Card className="border-l-4 border-yellow-400">
              <p className="font-semibold text-ink">Zelle payment pending: {formatMoney(pendingAmt)}</p>
              <p className="text-sm text-muted">Waiting for {coName} to match it to their bank and confirm. The jobs are marked paid once they do.</p>
            </Card></div>
          )}

          {owed > 0 && (zelle ? (
            <div data-testid="rr-zelle"><Card>
              <h2 className="font-semibold text-ink mb-2">Pay with Zelle</h2>
              {zelle.qr_url && <img src={zelle.qr_url} alt="Zelle QR code" className="w-48 h-48 object-contain mx-auto rounded-xl border border-hairline bg-white" />}
              <dl className="mt-3 space-y-1 text-sm">
                {zelle.name && <div className="flex justify-between gap-3"><dt className="text-muted">Send to</dt><dd className="text-ink font-medium text-right">{zelle.name}</dd></div>}
                {[['Zelle email', zelle.email], ['Zelle phone', zelle.phone], ['Zelle tag', zelle.tag]].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-ink font-medium text-right break-all">{v}</dd></div>
                ))}
                <div className="flex justify-between gap-3"><dt className="text-muted">Amount</dt><dd className="text-ink font-bold">{formatMoney(owed)}</dd></div>
              </dl>
              <p className="text-xs text-muted mt-2">Open your bank app, scan the code or send to the Zelle above, and type the amount. Then tap the button below.</p>
              <Button className="w-full mt-3 h-12" onClick={() => setConfirming(true)}>I paid with Zelle</Button>
            </Card></div>
          ) : (
            <Card><p className="text-sm text-muted">{coName} has not added its Zelle details yet. Call the office to pay.</p></Card>
          ))}

          {err && <Card><p className="text-sm text-red-700">{err}</p></Card>}

          <h2 className="font-semibold text-ink pt-1">Jobs</h2>
          {jobs.length === 0 ? <Card><p className="text-sm text-muted">No jobs in this period.</p></Card> : (
            <div className="space-y-2" data-testid="rr-jobs">
              {jobs.map((j, i) => {
                const [lbl, cls] = STATUS[j.status] || STATUS.unpaid
                const bal = Number(j.balance || 0)
                return (
                  <Card key={`${j.ticket}-${i}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">{j.ticket}</p>
                        <p className="text-sm text-muted truncate">{j.customer_name}{j.date ? ` · ${niceDay(j.date)}` : ''}</p>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full whitespace-nowrap ${cls}`} data-testid="rr-job-status">{lbl}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-2 text-sm">
                      <Stat small label="Total" value={formatMoney(j.total_sale)} />
                      <Stat small label="Your pay" value={formatMoney(j.tech_profit)} />
                      <Stat small label={bal > 0 ? 'You owe' : bal < 0 ? 'Owed to you' : 'Balance'} value={formatMoney(Math.abs(bal))} />
                    </div>
                  </Card>
                )
              })}
            </div>
          )}

          {claims.length > 0 && (
            <>
              <h2 className="font-semibold text-ink pt-1">Zelle payments you sent</h2>
              <Card>
                <ul className="divide-y divide-hairline">
                  {claims.map(c => (
                    <li key={c.id} className="py-2 flex items-start justify-between gap-2 text-sm">
                      <div>
                        <p className="text-ink">{formatMoney(c.amount)} for {niceDay(c.period_from)} to {niceDay(c.period_to)}</p>
                        {c.status === 'rejected' && c.reject_reason && <p className="text-xs text-muted">{c.reject_reason}</p>}
                      </div>
                      <span className="text-xs font-semibold text-muted whitespace-nowrap">{CLAIM[c.status] || c.status}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </>
      )}

      <Modal isOpen={!!custom} onClose={() => setCustom(null)} title="Custom dates"
        footer={<div className="flex gap-2 justify-end"><Button variant="outlined" onClick={() => setCustom(null)}>Cancel</Button><Button onClick={applyCustom} disabled={!custom?.from || !custom?.to}>Show</Button></div>}>
        <div className="space-y-3">
          <label className="block text-sm text-ink">From<DateField value={custom?.from || ''} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} className="mt-1 w-full" /></label>
          <label className="block text-sm text-ink">To<DateField value={custom?.to || ''} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} className="mt-1 w-full" /></label>
        </div>
      </Modal>

      <Modal isOpen={confirming} onClose={() => !busy && setConfirming(false)} title="I paid with Zelle"
        footer={<div className="flex gap-2 justify-end"><Button variant="outlined" onClick={() => setConfirming(false)} disabled={busy}>Back</Button><Button onClick={sendClaim} loading={busy}>Yes, I sent it</Button></div>}>
        <p className="text-base text-ink">Did you send {formatMoney(owed)} by Zelle{zelle?.handle ? ` to ${zelle.handle}` : ''} for {niceDay(data.period.from)} to {niceDay(data.period.to)}?</p>
        <p className="text-sm text-muted mt-2">It shows as Pending until {coName} confirms it.</p>
        <label className="block text-sm text-ink mt-3">Note (optional)
          <input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="For example the Zelle confirmation number"
            className="mt-1 w-full rounded-xl border border-hairline bg-card px-3 py-2.5 text-base min-h-[44px]" />
        </label>
      </Modal>
    </Shell>
  )
}

function Stat({ label, value, small = false }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`${small ? 'text-sm' : 'text-base'} font-semibold text-ink`}>{value}</p>
    </div>
  )
}

function Shell({ company, children }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-xl mx-auto p-4 space-y-3 pb-16">
        <div className="py-2 flex items-center gap-3">
          {company?.logo_url && <img src={company.logo_url} alt="" className="h-10 w-10 rounded-lg object-contain bg-white" />}
          <p className="font-semibold text-ink">{company?.name || 'Pay report'}</p>
        </div>
        {children}
      </div>
    </div>
  )
}
