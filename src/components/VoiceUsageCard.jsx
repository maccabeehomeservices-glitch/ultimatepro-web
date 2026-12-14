// Voice to estimate / invoice (David 2026-12-14): the Ailot card that shows this month's use of the
// free voice allowance (per company, calendar month in the company time zone). Read only: the paid
// add-on is switched on by UltimatePro, not from the app. Same card on Android (AilotScreen).
import { useEffect, useState } from 'react'
import { Mic } from 'lucide-react'
import api from '../lib/api'
import { Card } from './ui'

export default function VoiceUsageCard() {
  const [u, setU] = useState(null)
  useEffect(() => { api.get('/ai/usage').then(r => setU(r.data?.voice_estimate || null)).catch(() => setU(null)) }, [])
  if (!u) return null
  const pct = u.free > 0 ? Math.min(100, Math.round((u.used / u.free) * 100)) : 100
  return (
    <Card className="mb-4">
      <div className="flex items-center gap-2 mb-1">
        <Mic size={16} className="text-blue" />
        <p className="font-semibold text-ink">Voice estimates</p>
      </div>
      <p className="text-sm text-muted mb-2">Speak the items on an estimate or invoice and Ailot fills the lines from your price book.</p>
      <p className="text-sm text-ink">{u.used} of {u.free} free used this month, {u.remaining} left</p>
      <div className="h-2 rounded-full bg-background mt-2 overflow-hidden" role="progressbar" aria-valuenow={u.used} aria-valuemin={0} aria-valuemax={u.free}>
        <div className="h-full bg-blue" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted mt-2">{u.addon ? 'Voice add-on is on: no monthly limit.' : 'When the free ones are used, voice items stop until next month unless the voice add-on is on.'}</p>
    </Card>
  )
}
