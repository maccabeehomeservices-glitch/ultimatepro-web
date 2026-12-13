// Permissions build (David, 2026-12-13): roster tech job offer status on the job screen and the
// job history log. Mirrors Android (JobScreens.kt OfferLine / JobEventsCard).
import { useEffect } from 'react'
import { format } from 'date-fns'
import { Check, X, Clock } from 'lucide-react'
import { Button, Card, LoadingSpinner } from './ui'

const when = (d) => { try { return format(new Date(d), 'MMM d, h:mm a') } catch { return '' } }

// "Offer sent, waiting" / "✓ Accepted" / "Rejected" by the tech's name.
export function OfferLine({ offer, link, canManage, onResend, onRevoke }) {
  if (!offer) return null
  const name = offer.tech_name || 'Technician'
  const st = offer.status
  const view = {
    sent:      { icon: <Clock size={16} className="text-muted" />, text: `Offer sent to ${name}, waiting` },
    accepted:  { icon: <Check size={16} className="text-green-700" />, text: `Accepted by ${name}${offer.auto_accepted ? ' (auto-accept)' : ''}` },
    rejected:  { icon: <X size={16} className="text-red-600" />, text: `Rejected by ${name}` },
    expired:   { icon: <Clock size={16} className="text-red-600" />, text: `No answer from ${name}, offer expired` },
    cancelled: { icon: <X size={16} className="text-muted" />, text: `Offer to ${name} cancelled` },
    failed:    { icon: <X size={16} className="text-red-600" />, text: `Could not reach ${name}: check the tech's phone or email, then send again` },
  }[st] || { icon: null, text: st }
  return (
    <div className="mt-3 pt-3 border-t border-hairline">
      <div className="flex items-center gap-2 text-sm text-ink">
        {view.icon}<span className="font-medium">{view.text}</span>
        <span className="text-xs text-muted ml-auto">{when(offer.responded_at || offer.sent_at)}</span>
      </div>
      {st === 'accepted' && link?.active && (
        <p className="text-xs text-muted mt-1">Job link active{link.last_used_at ? `, last opened ${when(link.last_used_at)}` : ', not opened yet'}</p>
      )}
      {canManage && (
        <div className="flex gap-2 mt-2">
          {['rejected', 'expired', 'cancelled'].includes(st) ? null : (
            <Button variant="outlined" onClick={onResend}>{st === 'sent' ? 'Send offer again' : 'Send job text again'}</Button>
          )}
          {st === 'accepted' && link?.active && <Button variant="outlined" onClick={onRevoke}>Turn off job link</Button>}
        </div>
      )}
    </div>
  )
}

const KIND = {
  offer_sent: 'Offer sent', offer_accepted: 'Accepted', offer_rejected: 'Rejected', offer_expired: 'Offer expired', offer_failed: 'Offer not delivered',
  link_action: 'Through job link', link_revoked: 'Job link turned off', edit: 'Edited', status: 'Status',
}
function describe(e) {
  if (e.kind === 'edit' && e.field) return `${e.field.replace(/_/g, ' ')}: ${e.old_value ?? 'empty'} → ${e.new_value ?? 'empty'}`
  if (e.kind === 'link_action') return `${e.detail?.method || ''} ${e.detail?.path || ''}`.trim()
  if (e.kind === 'offer_accepted' && e.detail?.auto) return 'Auto-accept'
  if (e.detail?.channel) return `by ${e.detail.channel}`
  if (e.detail?.via) return `by ${e.detail.via}`
  return ''
}

export function JobEventsCard({ events, onLoad }) {
  useEffect(() => { onLoad?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card>
      <p className="font-semibold text-ink text-sm mb-2">Job history</p>
      {events === null ? <LoadingSpinner /> :
        events.length === 0 ? <p className="text-sm text-muted py-2 text-center">Nothing yet</p> :
          <div className="space-y-2">
            {events.map(e => (
              <div key={e.id} className="text-sm border-b border-hairline last:border-0 pb-2">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-ink">{KIND[e.kind] || e.kind}</span>
                  <span className="text-xs text-muted">{when(e.created_at)}</span>
                </div>
                <p className="text-xs text-muted">{[e.actor, describe(e)].filter(Boolean).join(' · ')}</p>
              </div>
            ))}
          </div>}
    </Card>
  )
}
