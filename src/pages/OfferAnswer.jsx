// Tap-to-answer job offer page (David 2026-12-14: "tap to answer is a better way").
// Opened from the offer text: /o/<token>. No login: the token answers only this one offer.
// Shows the preview only (company, job type, time, zip, job number; never the customer) and
// big Accept / Reject. Accept = replying Y (the full job text + job link go out) and opens the job page; Reject = N.
// Backend: routes/offer-answer.js.
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { Card, Button, LoadingSpinner } from '../components/ui'

const DONE = {
  accepted:  ['Job accepted', 'The full job details and your job link are on their way to you.'],
  rejected:  ['Job rejected', 'Thanks for letting us know.'],
  expired:   ['Offer expired', 'This job offer timed out. Call the office if you still want it.'],
  cancelled: ['Offer closed', 'The office took this offer back or gave the job to someone else.'],
  taken:     ['Job taken', 'Someone else took this job.'],
  failed:    ['Offer closed', 'This job offer is closed.'],
}

export default function OfferAnswer() {
  const { token } = useParams()
  const http = useMemo(() => axios.create({ baseURL: (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api' }), [])
  const [o, setO] = useState(null)
  const [bad, setBad] = useState(null)
  const [busy, setBusy] = useState(null)
  const [confirmReject, setConfirmReject] = useState(false)

  useEffect(() => {
    http.get(`/offer-answer/${token}`).then(r => setO(r.data))
      .catch(e => setBad(e?.response?.data?.error || 'This offer link is not valid.'))
  }, [http, token])

  async function answer(action) {
    setBusy(action)
    try {
      const r = (await http.post(`/offer-answer/${token}`, { action })).data
      // David 2026-12-14: tap Accept takes him straight into the job page (the full text + link still go out).
      if (action === 'accept' && r.state === 'accepted' && r.link_url) { window.location.href = r.link_url; return }
      setO(r)
    }
    catch (e) { setBad(e?.response?.data?.error || 'Something went wrong. Please try again.') }
    finally { setBusy(null); setConfirmReject(false) }
  }

  if (bad) return <Shell><Card><h1 className="text-lg font-semibold text-ink mb-2">Offer not found</h1><p className="text-sm text-muted">{bad}</p></Card></Shell>
  if (!o) return <Shell><LoadingSpinner /></Shell>

  const done = DONE[o.state]
  return (
    <Shell company={o.company}>
      <Card>
        <p className="text-xs uppercase tracking-wide text-muted mb-1">Job {o.number}</p>
        <h1 className="text-xl font-semibold text-ink capitalize">{o.what}</h1>
        <dl className="mt-3 space-y-1 text-base text-ink">
          <div className="flex gap-2"><dt className="text-muted w-14">When</dt><dd>{o.when}</dd></div>
          <div className="flex gap-2"><dt className="text-muted w-14">Zip</dt><dd>{o.zip}</dd></div>
        </dl>
      </Card>
      {done ? (
        <Card>
          <h2 className={`text-lg font-semibold mb-1 ${o.state === 'accepted' ? 'text-green-700' : 'text-ink'}`}>{done[0]}</h2>
          <p className="text-sm text-muted">{done[1]}</p>
          {o.link_url && <Button className="w-full mt-4" onClick={() => { window.location.href = o.link_url }}>Open the job</Button>}
        </Card>
      ) : confirmReject ? (
        <Card>
          <p className="text-base text-ink mb-3">Reject job {o.number}?</p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outlined" onClick={() => setConfirmReject(false)} disabled={!!busy}>Back</Button>
            <Button variant="danger" onClick={() => answer('reject')} loading={busy === 'reject'} disabled={!!busy}>Reject</Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="danger" className="h-14 text-lg" onClick={() => setConfirmReject(true)} disabled={!!busy}>Reject</Button>
          <Button variant="success" className="h-14 text-lg" onClick={() => answer('accept')} loading={busy === 'accept'} disabled={!!busy}>Accept</Button>
        </div>
      )}
    </Shell>
  )
}

function Shell({ company, children }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-xl mx-auto p-4 space-y-3 pb-16">
        <div className="py-2"><p className="font-semibold text-ink">{company ? `${company} wants to send you a job` : 'Job offer'}</p></div>
        {children}
      </div>
    </div>
  )
}
