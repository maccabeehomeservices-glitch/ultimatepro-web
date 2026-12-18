import { useState, useEffect } from 'react'
import { companyApi } from '../../lib/api'
import { Button } from '../../components/ui'
import { useAuth } from '../../hooks/useAuth'

// Texting registration (David 2026-12-18). Mirrors Android TextingRegistrationSection.kt.
// Carriers require each business to register its own brand + campaign before its number can text.
// The owner fills this in once; UltimatePro files it. Calls work right away.

const FIELDS = [
  { key: 'legal_name', label: 'Legal business name (as on your EIN letter)' },
  { key: 'business_type', label: 'Business type', pick: 'business_types' },
  { key: 'ein', label: 'EIN (9 digits)', inputMode: 'numeric' },
  { key: 'industry', label: 'Industry', pick: 'industries' },
  { key: 'website', label: 'Business website', type: 'url' },
  { key: 'street', label: 'Business street address' },
  { key: 'street2', label: 'Suite / unit (optional)' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State (2 letters)' },
  { key: 'zip', label: 'ZIP', inputMode: 'numeric' },
  { key: 'rep_first', label: 'Contact first name' },
  { key: 'rep_last', label: 'Contact last name' },
  { key: 'rep_title', label: 'Contact job title' },
  { key: 'rep_position', label: 'Contact position', pick: 'positions' },
  { key: 'rep_email', label: 'Contact email', type: 'email' },
  { key: 'rep_phone', label: 'Contact phone', type: 'tel' },
]

// "PROFESSIONAL_SERVICES" -> "Professional services"; other values unchanged.
export function regOptionLabel(v) {
  if (v && v === v.toUpperCase() && /[A-Z]/.test(v)) {
    const t = v.toLowerCase().replace(/_/g, ' ')
    return t.charAt(0).toUpperCase() + t.slice(1)
  }
  return v
}

const INPUT = 'w-full rounded-xl border border-hairline px-4 py-3 text-base text-ink bg-card placeholder-muted focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]'

export default function TextingRegistration() {
  const { can } = useAuth()
  const canEdit = can('team_settings', 'full')
  const [reg, setReg] = useState(null)
  const [fields, setFields] = useState({})
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null) // { msg, error }

  async function load(nextNote = null) {
    try {
      const r = await companyApi.getTextingRegistration()
      const d = r.data || {}
      setReg(d)
      setFields(Object.fromEntries(Object.entries(d.details || {}).map(([k, v]) => [k, v ?? ''])))
      setNote(nextNote)
    } catch (e) {
      setNote({ msg: e?.response?.data?.error || 'Could not load the texting registration', error: true })
    }
  }
  useEffect(() => { load() }, [])

  // Save; when send, also hand it to UltimatePro. Always reloads from the server after.
  async function save(send) {
    setBusy(true); setNote(null)
    const body = Object.fromEntries(FIELDS.map(f => [f.key, (fields[f.key] || '').trim()]))   // blanks sent too, so a field can be cleared
    try {
      await companyApi.saveTextingRegistration(body)
      if (!send) { await load({ msg: 'Saved' }); return }
      const r = await companyApi.submitTextingRegistration()
      await load({ msg: r.data?.message || 'Sent' })
    } catch (e) {
      await load({ msg: e?.response?.data?.error || 'Something went wrong', error: true })
    } finally {
      setBusy(false)
    }
  }

  if (!reg || !reg.available) return null   // on hold until UltimatePro's Twilio ISV approval (server switch)
  const status = reg.status || 'draft'
  const editable = reg.editable !== false
  const opts = reg.options || {}
  const chip = status === 'active' ? 'text-green-700' : status === 'needs_attention' ? 'text-red-600' : 'text-muted'
  const noteEl = note && <p className={`text-xs ${note.error ? 'text-red-600' : 'text-green-700'}`}>{note.msg}</p>

  return (
    <div className="border border-hairline rounded-xl p-4 bg-card space-y-2" data-testid="texting-registration">
      <label className="block text-xs font-semibold text-blue uppercase tracking-wider">TEXTING REGISTRATION</label>
      <p className={`text-sm font-semibold ${chip}`}>Texting: {reg.status_text || status}</p>
      {status !== 'active' && (
        <p className="text-xs text-muted">
          Carriers require every business to register before its number can send texts. Calls work now.
          Fill this in once and send it; texting turns on by itself once approved (usually a few business days).
        </p>
      )}
      {reg.last_error && <p className="text-xs text-red-600">{reg.last_error}</p>}

      {canEdit && editable ? (
        <>
          {FIELDS.map(f => (
            <div key={f.key}>
              <label className="block text-xs text-muted mb-1" htmlFor={`reg-${f.key}`}>{f.label}</label>
              {f.pick ? (
                <select id={`reg-${f.key}`} className={INPUT} value={fields[f.key] || ''} disabled={busy}
                  onChange={e => setFields(p => ({ ...p, [f.key]: e.target.value }))}>
                  <option value="">Choose…</option>
                  {(opts[f.pick] || []).map(o => <option key={o} value={o}>{regOptionLabel(o)}</option>)}
                </select>
              ) : (
                <input id={`reg-${f.key}`} className={INPUT} type={f.type || 'text'} inputMode={f.inputMode}
                  value={fields[f.key] || ''} disabled={busy}
                  onChange={e => setFields(p => ({ ...p, [f.key]: e.target.value }))} />
              )}
            </div>
          ))}
          {noteEl}
          <div className="flex gap-2 pt-1">
            <Button variant="ghost" onClick={() => save(false)} disabled={busy} className="flex-1">Save</Button>
            <Button onClick={() => save(true)} loading={busy} disabled={busy} className="flex-1">
              {status === 'draft' ? 'Send for approval' : 'Send again'}
            </Button>
          </div>
        </>
      ) : noteEl}
    </div>
  )
}
