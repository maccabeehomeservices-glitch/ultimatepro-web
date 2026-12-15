// Permissions build (David, 2026-12-13): roster tech job offer status on the job screen and the
// job history log. Mirrors Android (JobScreens.kt OfferLine / JobEventsCard).
import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Check, X, Clock } from 'lucide-react'
import { Button, Card, LoadingSpinner, Toggle } from './ui'

const when = (d) => { try { return format(new Date(d), 'MMM d, h:mm a') } catch { return '' } }

// "Offer sent, waiting" / "✓ Accepted" / "Rejected" by the tech's name.
export function OfferLine({ offer, link, canManage, onResend, onRevoke, onRestore }) {
  if (!offer) return null
  return <OfferLineBody offer={offer} link={link} canManage={canManage} onResend={onResend} onRevoke={onRevoke} onRestore={onRestore} />
}

function OfferLineBody({ offer, link, canManage, onResend, onRevoke, onRestore }) {
  const name = offer.tech_name || 'Technician'
  const [copied, setCopied] = useState(false)
  const st = offer.status
  const view = {
    sent:      { icon: <Clock size={16} className="text-muted" />, text: `Offer sent to ${name}, waiting` },
    accepted:  { icon: <Check size={16} className="text-green-700" />, text: `Accepted by ${name}${offer.auto_accepted ? ' (auto-accept)' : ''}` },
    rejected:  { icon: <X size={16} className="text-red-600" />, text: `Rejected by ${name}` },
    expired:   { icon: <Clock size={16} className="text-red-600" />, text: `No answer from ${name}, offer expired` },
    cancelled: { icon: <X size={16} className="text-muted" />, text: `Offer to ${name} cancelled` },
    failed:    { icon: <X size={16} className="text-red-600" />, text: `Could not reach ${name}: check the tech's phone or email, then send again` },
  }[st] || { icon: null, text: st }
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(link.url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { window.prompt('Tech link', link.url) }
  }
  return (
    <div className="mt-3 pt-3 border-t border-hairline">
      <div className="flex items-center gap-2 text-sm text-ink">
        {view.icon}<span className="font-medium">{view.text}</span>
        <span className="text-xs text-muted ml-auto">{when(offer.responded_at || offer.sent_at)}</span>
      </div>
      {st === 'accepted' && link?.active && (
        <p className="text-xs text-muted mt-1">Job link active{link.last_used_at ? `, last opened ${when(link.last_used_at)}` : ', not opened yet'}</p>
      )}
      {st === 'accepted' && link && !link.active && (
        <p className="text-xs text-muted mt-1">Job link off: the tech's link does not open.</p>
      )}
      {/* David's 104: an on/off switch that stays on the screen (it used to be a button that disappeared). */}
      {canManage && st === 'accepted' && link && (
        <div className="mt-2 min-h-[44px] flex items-center">
          <Toggle checked={!!link.active} onChange={() => (link.active ? onRevoke() : onRestore?.())} label={link.active ? 'Job link on' : 'Job link off'} />
        </div>
      )}
      {canManage && (
        <div className="flex flex-wrap gap-2 mt-2">
          {['rejected', 'expired', 'cancelled'].includes(st) ? null : (
            <Button variant="outlined" onClick={onResend}>{st === 'sent' ? 'Send offer again' : 'Send job text again'}</Button>
          )}
          {st === 'accepted' && link?.active && link.url && <Button variant="outlined" onClick={copyLink}>{copied ? 'Copied' : 'Copy tech link'}</Button>}
        </div>
      )}
    </div>
  )
}

const KIND = {
  offer_sent: 'Offer sent', offer_accepted: 'Accepted', offer_rejected: 'Rejected', offer_expired: 'Offer expired', offer_failed: 'Offer not delivered',
  link_action: 'Through job link', link_revoked: 'Job link turned off', link_restored: 'Job link turned on', edit: 'Edited', status: 'Status',
  payment: 'Payment', parts: 'Parts', dispatch_started: 'Auto dispatch started', dispatch_nobody: 'Nobody accepted',
}
function describe(e) {
  if (e.kind === 'edit' && e.field) return `${e.field.replace(/_/g, ' ')}: ${e.old_value ?? 'empty'} → ${e.new_value ?? 'empty'}`
  if (e.kind === 'link_action') return `${e.detail?.method || ''} ${e.detail?.path || ''}`.trim()
  if (e.kind === 'offer_accepted' && e.detail?.auto) return 'Auto-accept'
  if (e.detail?.channel) return `by ${e.detail.channel}`
  if (e.detail?.via) return `by ${e.detail.via}`
  return ''
}

// David's 81d: edits made close together by the same person show as one entry; filter for Edits.
function grouped(events) {
  const out = []
  for (const e of events) {
    const last = out[out.length - 1]
    if (last && e.kind === 'edit' && last.kind === 'edit' && last.actor === e.actor &&
        Math.abs(new Date(last.created_at) - new Date(e.created_at)) < 120000) { last.more = [...(last.more || []), e]; continue }
    out.push({ ...e })
  }
  return out
}

export function JobEventsCard({ events, onLoad }) {
  const [only, setOnly] = useState('all')
  useEffect(() => { onLoad?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = grouped((events || []).filter(e => only === 'all' || e.kind === 'edit'))
  return (
    <Card>
      <div className="flex items-center justify-between mb-2">
        <p className="font-semibold text-ink text-sm">Job history</p>
        <div className="flex gap-1">
          {[['all', 'All'], ['edits', 'Edits']].map(([v, l]) => <Button key={v} variant={only === v ? 'primary' : 'outlined'} onClick={() => setOnly(v)}>{only === v ? '✓ ' : ''}{l}</Button>)}
        </div>
      </div>
      {events === null ? <LoadingSpinner /> :
        shown.length === 0 ? <p className="text-sm text-muted py-2 text-center">Nothing yet</p> :
          <div className="space-y-2">
            {shown.map(e => (
              <div key={e.id} className="text-sm border-b border-hairline last:border-0 pb-2">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-ink">{KIND[e.kind] || e.kind}</span>
                  <span className="text-xs text-muted">{when(e.created_at)}</span>
                </div>
                <p className="text-xs text-muted">{[e.actor, describe(e)].filter(Boolean).join(' · ')}</p>
                {(e.more || []).map(m => <p key={m.id} className="text-xs text-muted">{describe(m)}</p>)}
              </div>
            ))}
          </div>}
    </Card>
  )
}

// David's 84: auto dispatch progress on the job: "Offering to Mike (2 of 4), 3 min left",
// "Accepted by Mike", "Nobody accepted". Office can stop it or start it again.
export function DispatchLine({ dispatch, canManage, onStart, onStop }) {
  if (!dispatch) return null
  const mins = dispatch.seconds_left != null ? Math.max(1, Math.ceil(dispatch.seconds_left / 60)) : null
  let text
  if (dispatch.status === 'running') {
    const who = (dispatch.offering_to || []).join(', ')
    text = dispatch.mode === 'everyone'
      ? `Offering to everyone at once (${who})${mins ? `, ${mins} min left` : ''}`
      : `Offering to ${who} (${dispatch.position} of ${dispatch.total})${mins ? `, ${mins} min left` : ''}`
  } else if (dispatch.status === 'accepted') text = `Auto dispatch: accepted by ${dispatch.accepted_by || 'someone'}`
  else if (dispatch.status === 'nobody') text = 'Auto dispatch: nobody accepted. The job is unassigned.'
  else text = 'Auto dispatch stopped'
  return (
    <div className="mt-3 pt-3 border-t border-hairline">
      <div className="flex items-center gap-2 text-sm text-ink">
        {dispatch.status === 'accepted' ? <Check size={16} className="text-green-700" /> : dispatch.status === 'nobody' ? <X size={16} className="text-red-600" /> : <Clock size={16} className="text-muted" />}
        <span className="font-medium">{text}</span>
      </div>
      {canManage && (
        <div className="flex gap-2 mt-2">
          {dispatch.status === 'running'
            ? <Button variant="outlined" onClick={onStop}>Stop auto dispatch</Button>
            : dispatch.status !== 'accepted' && <Button variant="outlined" onClick={onStart}>Run auto dispatch again</Button>}
        </div>
      )}
    </div>
  )
}
