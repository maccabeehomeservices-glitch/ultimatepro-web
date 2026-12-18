import { useState, useEffect } from 'react'
import { companyApi, formatMoney } from '../../lib/api'
import { Button, Toggle } from '../../components/ui'
import { useAuth } from '../../hooks/useAuth'

// "Turn on texting" (David 2026-12-18, full plan in MISSION_CONTROL). Mirrors Android TextingRegistrationSection.kt.
// One pre-filled screen: review the details, tick what you text about, look over your own texting pages,
// see the cost, Submit. UltimatePro files it with the carriers automatically. Hidden unless the server
// switch is on (reg.available).

const STANDARD_FIELDS = [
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
const SOLE_FIELDS = [
  { key: 'legal_name', label: 'Business name' },
  { key: 'rep_first', label: 'Your first name' },
  { key: 'rep_last', label: 'Your last name' },
  { key: 'street', label: 'Street address' },
  { key: 'street2', label: 'Suite / unit (optional)' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State (2 letters)' },
  { key: 'zip', label: 'ZIP', inputMode: 'numeric' },
  { key: 'rep_email', label: 'Your email', type: 'email' },
  { key: 'owner_mobile', label: 'Your own mobile number (gets a one-time YES text)', type: 'tel' },
]
const PAGES = [['privacy', 'Privacy policy'], ['terms', 'Terms'], ['opt_in', 'How customers agree to texts']]

// "PROFESSIONAL_SERVICES" -> "Professional services"; other values unchanged.
export function regOptionLabel(v) {
  if (v && v === v.toUpperCase() && /[A-Z]/.test(v)) {
    const t = v.toLowerCase().replace(/_/g, ' ')
    return t.charAt(0).toUpperCase() + t.slice(1)
  }
  return v
}
const money = (cents) => formatMoney((cents || 0) / 100)
const STEP_COLOR = { approved: 'text-green-700', failed: 'text-red-600', action: 'text-blue', review: 'text-muted', waiting: 'text-muted' }

const INPUT = 'w-full rounded-xl border border-hairline px-4 py-3 text-base text-ink bg-card placeholder-muted focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]'

function Tick({ id, checked, onChange, disabled, children }) {
  return (
    <label htmlFor={id} className="flex items-start gap-3 min-h-[44px] py-1 cursor-pointer">
      <input id={id} type="checkbox" className="w-5 h-5 mt-0.5 flex-none accent-blue" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span className="text-sm text-ink">{children}</span>
    </label>
  )
}

export default function TextingRegistration() {
  const { can } = useAuth()
  const canEdit = can('team_settings', 'full')
  const [reg, setReg] = useState(null)
  const [fields, setFields] = useState({})
  const [path, setPath] = useState('standard')
  const [useCases, setUseCases] = useState([])
  const [pagesOk, setPagesOk] = useState(false)
  const [costOk, setCostOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null) // { msg, error }

  async function load(nextNote = null) {
    try {
      const r = await companyApi.getTextingRegistration()
      const d = r.data || {}
      setReg(d)
      setFields(Object.fromEntries(Object.entries(d.details || {}).map(([k, v]) => [k, v ?? ''])))
      setPath(d.path || 'standard')
      setUseCases(d.use_cases || [])
      setPagesOk(!!d.pages_approved)
      setCostOk(!!d.cost_accepted)
      setNote(nextNote)
    } catch (e) {
      setNote({ msg: e?.response?.data?.error || 'Could not load texting', error: true })
    }
  }
  useEffect(() => { load() }, [])

  const list = path === 'sole_prop' ? SOLE_FIELDS : STANDARD_FIELDS
  // Save; when send, also Submit (pages approved + cost accepted). Always reloads from the server after.
  async function save(send) {
    setBusy(true); setNote(null)
    const details = Object.fromEntries(list.map(f => [f.key, (fields[f.key] || '').trim()]))   // blanks sent too, so a field can be cleared
    try {
      await companyApi.saveTextingRegistration({ path, details, use_cases: useCases })
      if (!send) { await load({ msg: 'Saved' }); return }
      const r = await companyApi.submitTextingRegistration({ approve_pages: pagesOk, accept_cost: costOk })
      await load({ msg: r.data?.message || 'Sent' })
    } catch (e) {
      await load({ msg: e?.response?.data?.error || 'Something went wrong', error: true })
    } finally {
      setBusy(false)
    }
  }
  async function resendOtp() {
    setBusy(true)
    try { const r = await companyApi.resendTextingOtp(); await load({ msg: r.data?.message || 'Sent again' }) }
    catch (e) { await load({ msg: e?.response?.data?.error || 'Something went wrong', error: true }) }
    finally { setBusy(false) }
  }

  if (!reg || !reg.available) return null   // switched off on the server until UltimatePro's platform account is approved
  const status = reg.status || 'draft'
  const editable = reg.editable !== false
  const opts = reg.options || {}
  const cost = reg.cost_by_path?.[path] || reg.cost || {}
  const chip = status === 'active' ? 'text-green-700' : status === 'needs_attention' ? 'text-red-600' : 'text-muted'
  const noteEl = note && <p className={`text-xs ${note.error ? 'text-red-600' : 'text-green-700'}`}>{note.msg}</p>
  const toggleCase = (k, on) => setUseCases(p => on ? [...new Set([...p, k])] : p.filter(x => x !== k))

  return (
    <div className="border border-hairline rounded-xl p-4 bg-card space-y-3" data-testid="texting-registration">
      <label className="block text-xs font-semibold text-blue uppercase tracking-wider">TURN ON TEXTING</label>
      <p className={`text-sm font-semibold ${chip}`} data-testid="texting-status">Texting: {reg.status_text || status}</p>
      {status === 'draft' && (
        <p className="text-xs text-muted">
          Carriers require every business to register before its number can send texts. Calls work now.
          Check your details, then press Submit. UltimatePro files it for you; texting turns on by itself once approved.
        </p>
      )}

      {status !== 'draft' && (
        <div className="space-y-1" data-testid="texting-steps">
          {(reg.steps || []).map(s => (
            <div key={s.key} className="text-sm">
              <span className="font-semibold text-ink">{s.label}: </span>
              <span className={STEP_COLOR[s.status] || 'text-muted'}>{s.text}</span>
              {s.error && <p className="text-xs text-red-600">{s.error}</p>}
            </div>
          ))}
        </div>
      )}
      {reg.last_error && <p className="text-xs text-red-600">{reg.last_error}</p>}
      {canEdit && reg.can_resend_otp && (
        <Button variant="ghost" onClick={resendOtp} disabled={busy}>Send the YES text again</Button>
      )}

      {canEdit && editable ? (
        <>
          {(reg.prefilled || []).length > 0 && <p className="text-xs text-muted">Filled in from your company profile. Check each one.</p>}
          <Toggle checked={path === 'sole_prop'} disabled={busy} onChange={e => setPath(e.target.checked ? 'sole_prop' : 'standard')}
            label="No EIN, I'm a sole owner" />
          {path === 'sole_prop' && (
            <p className="text-xs text-muted">No Social Security number is needed. Once the brand is approved, your mobile gets a text from +1 915-278-2000: reply YES. One number can text.</p>
          )}
          {list.map(f => (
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

          <p className="text-xs font-semibold text-ink pt-1">What do you text customers about?</p>
          {(reg.use_case_options || []).map(u => (
            <Tick key={u.key} id={`uc-${u.key}`} checked={useCases.includes(u.key)} disabled={busy} onChange={on => toggleCase(u.key, on)}>{u.label}</Tick>
          ))}

          <p className="text-xs font-semibold text-ink pt-1">Your texting pages</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {PAGES.map(([k, label]) => reg.pages?.[k] && (
              <a key={k} href={reg.pages[k].replace(/^https?:\/\/[^/]+/, '')} target="_blank" rel="noopener noreferrer"
                className="text-sm text-blue underline min-h-[44px] inline-flex items-center">{label}</a>
            ))}
          </div>
          <Tick id="reg-pages-ok" checked={pagesOk} disabled={busy} onChange={setPagesOk}>I looked at my pages and they are correct</Tick>

          <p className="text-xs font-semibold text-ink pt-1">Cost (added to your UltimatePro bill)</p>
          <div className="text-sm text-ink space-y-0.5" data-testid="texting-cost">
            {(cost.lines || []).map(l => (
              <div key={l.label} className="flex justify-between gap-2"><span>{l.label}</span><span>{money(l.cents)}</span></div>
            ))}
            <div className="flex justify-between gap-2 font-semibold"><span>One time</span><span>{money(cost.one_time_cents)}</span></div>
            <div className="flex justify-between gap-2 font-semibold"><span>Monthly</span><span>{money(cost.monthly_cents)}</span></div>
          </div>
          {cost.note && <p className="text-xs text-muted">{cost.note}</p>}
          <Tick id="reg-cost-ok" checked={costOk} disabled={busy} onChange={setCostOk}>I agree to these charges</Tick>

          {noteEl}
          <div className="flex gap-2 pt-1">
            <Button variant="ghost" onClick={() => save(false)} disabled={busy} className="flex-1">Save</Button>
            <Button onClick={() => save(true)} loading={busy} disabled={busy || !pagesOk || !costOk || !useCases.length} className="flex-1">
              {status === 'needs_attention' ? 'Fix and resend' : 'Submit'}
            </Button>
          </div>
        </>
      ) : noteEl}

      {(reg.charges || []).length > 0 && (
        <div className="pt-1">
          <p className="text-xs font-semibold text-ink">On your bill</p>
          {(reg.charges || []).map((c, i) => (
            <div key={i} className="flex justify-between gap-2 text-xs text-muted"><span>{c.description}</span><span>{money(c.amount_cents)}</span></div>
          ))}
        </div>
      )}
    </div>
  )
}
