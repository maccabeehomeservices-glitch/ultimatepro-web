// David's 102 (2026-12-16): messages to the job's outside source. Each source picks per event
// Automatic / Manual / Off (Settings > Job Sources). This card is the Manual side: after a closing
// "Send closing to source", after a cancel "Send cancel to source" (with the reason), and so on.
// The text comes ready from GET /jobs/:id/source-notice and can be edited before it goes, by text,
// email, or copied. Shown only to people who see source rates (the closing shows their share).
// Same card on Android (JobScreens.kt SourceNoticeCard).
import { useEffect, useState } from 'react'
import api from '../lib/api'
import { Card, Button, Modal } from './ui'
import { useSnackbar } from './ui/Snackbar'

export const SOURCE_EVENT_LABEL = { scheduled: 'schedule', en_route: 'on the way', arrived: 'arrived', completed: 'closing', cancelled: 'cancel' }
const MODE_LABEL = { auto: 'Automatic', manual: 'Manual', off: 'Off' }

// Which message fits the job right now.
export function sourceEventFor(status) {
  if (status === 'completed' || status === 'holding') return 'completed'
  if (status === 'cancelled') return 'cancelled'
  if (status === 'en_route') return 'en_route'
  if (status === 'in_progress') return 'arrived'
  if (status === 'scheduled') return 'scheduled'
  return null
}

const fmtWhen = (t) => { try { return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) } catch { return '' } }

export default function SourceNoticeCard({ jobId, status }) {
  const { showSnack } = useSnackbar()
  const [st, setSt] = useState(null)
  const [open, setOpen] = useState(false)
  const [ev, setEv] = useState(null)
  const [text, setText] = useState('')
  const [via, setVia] = useState({ sms: true, email: false })
  const [busy, setBusy] = useState(false)
  const event = sourceEventFor(status)

  async function load() {
    try { setSt((await api.get(`/jobs/${jobId}/source-notice`)).data) } catch { setSt(null) }
  }
  useEffect(() => { load() }, [jobId, status]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!st || !event) return null
  const mode = st.modes?.[event] || 'manual'
  const lastSent = (st.sent || []).find(n => n.event === event)

  async function openSend(e) {
    setEv(e); setOpen(true); setText('')
    setVia({ sms: !!st.phone, email: !st.phone && !!st.email })
    try { setText((await api.get(`/jobs/${jobId}/source-notice`, { params: { event: e } })).data.text || '') }
    catch (err) { showSnack(err?.response?.data?.error || 'Could not load the message', 'error') }
  }

  async function send() {
    const ways = Object.entries(via).filter(([, on]) => on).map(([k]) => k)
    if (!ways.length) { showSnack('Pick text or email', 'error'); return }
    setBusy(true)
    try {
      await api.post(`/jobs/${jobId}/source-notice`, { event: ev, text, via: ways })
      showSnack(`Sent to ${st.source_name}`, 'success'); setOpen(false); await load()
    } catch (err) { showSnack(err?.response?.data?.error || 'Not sent', 'error') }
    finally { setBusy(false) }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(text); showSnack('Copied', 'success') } catch { showSnack('Could not copy', 'error') }
  }

  const label = SOURCE_EVENT_LABEL[event]
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink truncate">Source: {st.source_name}</p>
          <p className="text-xs text-muted">
            {label.charAt(0).toUpperCase() + label.slice(1)} message: {MODE_LABEL[mode]}
            {lastSent ? ` · sent ${fmtWhen(lastSent.sent_at)}${lastSent.via ? ` by ${lastSent.via.replace('sms', 'text').replace(',', ' and ')}` : ''}` : ' · not sent'}
          </p>
        </div>
      </div>
      {mode !== 'off' && (
        <Button variant="outlined" className="w-full mt-2 min-h-[44px]" onClick={() => openSend(event)}>
          {lastSent ? `Send ${label} to source again` : `Send ${label} to source`}
        </Button>
      )}

      <Modal isOpen={open} onClose={() => setOpen(false)} title={`Send ${SOURCE_EVENT_LABEL[ev] || ''} to ${st.source_name}`}>
        <div className="space-y-3">
          <textarea className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
            rows={9} value={text} onChange={e => setText(e.target.value)} aria-label="Message" />
          {ev === 'cancelled' && !st.cancel_reason && <p className="text-xs text-muted">No cancel reason was saved on the job. Add one above if you want.</p>}
          <div className="flex flex-wrap gap-4">
            <label className={`flex items-center gap-2 text-sm min-h-[44px] ${st.phone ? 'text-ink' : 'text-muted'}`}>
              <input type="checkbox" disabled={!st.phone} checked={via.sms} onChange={e => setVia(v => ({ ...v, sms: e.target.checked }))} />
              Text {st.phone || '(no phone)'}
            </label>
            <label className={`flex items-center gap-2 text-sm min-h-[44px] ${st.email ? 'text-ink' : 'text-muted'}`}>
              <input type="checkbox" disabled={!st.email} checked={via.email} onChange={e => setVia(v => ({ ...v, email: e.target.checked }))} />
              Email {st.email || '(no email)'}
            </label>
          </div>
          <div className="flex gap-2">
            <Button variant="outlined" className="flex-1 min-h-[44px]" onClick={copy}>Copy</Button>
            <Button className="flex-1 min-h-[44px]" onClick={send} disabled={busy || !text.trim()}>{busy ? 'Sending...' : 'Send'}</Button>
          </div>
        </div>
      </Modal>
    </Card>
  )
}
