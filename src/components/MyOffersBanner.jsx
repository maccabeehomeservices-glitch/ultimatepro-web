// David's 84: job offers made to you (team member) or to your company (partner office) by
// auto dispatch. Accept or Reject right here; same list on Android. Hidden when there are none.
import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import api from '../lib/api'
import { Card, Button } from './ui'
import { useSnackbar } from './ui/Snackbar'

export default function MyOffersBanner() {
  const { showSnack } = useSnackbar()
  const [offers, setOffers] = useState([])
  const [busy, setBusy] = useState(null)
  const load = () => api.get('/jobs/offers/mine').then(r => setOffers(r.data || [])).catch(() => {})
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [])
  if (!offers.length) return null
  async function answer(o, action) {
    setBusy(o.id)
    try { await api.post(`/jobs/offers/${o.id}/respond`, { action }); showSnack(action === 'accept' ? 'Job accepted' : 'Job rejected', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not answer', 'error') }
    finally { setBusy(null); load() }
  }
  return (
    <Card className="mb-4">
      <p className="font-bold text-ink mb-2">Job offers for you</p>
      <div className="space-y-3">
        {offers.map(o => {
          const left = o.expires_at ? Math.max(0, Math.ceil((new Date(o.expires_at) - Date.now()) / 60000)) : null
          return (
            <div key={o.id} className="border border-hairline rounded-xl p-3">
              <p className="text-sm text-ink font-medium">{o.company_name}: {o.title || 'Job'} {o.zip ? `· ${o.zip}` : ''}</p>
              <p className="text-xs text-muted">{o.job_number}{o.scheduled_start ? ` · ${format(new Date(o.scheduled_start), 'EEE MMM d, h:mm a')}` : ''}{left != null ? ` · ${left} min to answer` : ''}</p>
              <div className="flex gap-2 mt-2">
                <Button className="flex-1" disabled={busy === o.id} onClick={() => answer(o, 'accept')}>Accept</Button>
                <Button variant="outlined" className="flex-1" disabled={busy === o.id} onClick={() => answer(o, 'reject')}>Reject</Button>
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
