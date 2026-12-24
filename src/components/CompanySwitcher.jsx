// Company logo + name for the top of every screen. With two or more accepted companies a tap opens
// the picker; with one company it is only the name (nothing says there could be others).
import { useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { hasUnsaved } from '../lib/unsaved'
import { openApp, saveSession, switchCompany } from '../lib/session'
import CompanyLogo from './CompanyLogo'
import ConfirmPerson from './ConfirmPerson'
import { Button, Modal } from './ui'

export function CompanyList({ companies, currentId, busyId, onPick }) {
  return (
    <div className="space-y-2" data-testid="company-list">
      {companies.map(c => (
        <button key={c.id} type="button" disabled={!!busyId} onClick={() => onPick(c)}
          className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[56px] rounded-xl border border-hairline bg-card text-left hover:border-blue disabled:opacity-60">
          <CompanyLogo company={c} size={36} />
          <span className="flex-1 min-w-0 font-medium text-ink break-words">{c.name}</span>
          {busyId === c.id ? <span className="text-xs text-muted">Opening...</span>
            : c.id === currentId && <Check size={18} className="text-blue flex-shrink-0" aria-label="Open now" />}
        </button>
      ))}
    </div>
  )
}

/** "You have unsaved changes" before going to another company or job. */
export function UnsavedAsk({ text, action, onStay, onGo }) {
  return (
    <Modal isOpen onClose={onStay} title="Unsaved changes">
      <p className="text-sm text-ink mb-4">{text}</p>
      <div className="flex gap-2 justify-end">
        <Button variant="outlined" onClick={onStay}>Stay here</Button>
        <Button onClick={onGo}>{action}</Button>
      </div>
    </Modal>
  )
}

export default function CompanySwitcher({ size = 28, className = '', nameClass = 'font-semibold text-ink', iconOnly = false }) {
  const { company, companies, moreLocked } = useAuth()
  const [confirm, setConfirm] = useState(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(null)
  const [ask, setAsk] = useState(null)
  const [error, setError] = useState('')
  if (!company) return null
  const several = companies.length > 1 || moreLocked

  async function go(c) {
    setAsk(null); setBusy(c.id); setError('')
    try { await switchCompany(c.id) }
    catch (e) { setBusy(null); setOpen(true); setError(e?.response?.data?.error || 'Could not open that company. Please try again.') }
  }
  function pick(c) {
    if (c.id === company.id) { setOpen(false); return }
    if (hasUnsaved()) { setOpen(false); setAsk(c) } else go(c)
  }

  const inside = (
    <>
      <CompanyLogo company={company} size={size} />
      {!iconOnly && <span className={`truncate min-w-0 ${nameClass}`}>{company.name}</span>}
      {several && !iconOnly && <ChevronsUpDown size={16} className="flex-shrink-0 opacity-60" />}
    </>
  )
  const box = `flex items-center gap-2 min-w-0 max-w-full ${className}`
  return (
    <>
      {several
        ? <button type="button" data-testid="company-switcher" onClick={() => { setError(''); setOpen(true) }} className={`${box} min-h-[44px]`}
            aria-label={`${company.name}. Switch company`} title={iconOnly ? company.name : 'Switch company'}>{inside}</button>
        : <div data-testid="company-name" className={box} title={iconOnly ? company.name : undefined}>{inside}</div>}
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Your companies">
        {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
        <CompanyList companies={companies} currentId={company.id} busyId={busy} onPick={pick} />
        {moreLocked && <Button variant="outlined" className="w-full mt-3" onClick={() => { setOpen(false); setConfirm(true) }}>Open another company</Button>}
      </Modal>
      <Modal isOpen={confirm} onClose={() => setConfirm(false)} title="Confirm it is you">
        {confirm && <ConfirmPerson onOpened={(s) => { saveSession(s); openApp(s.company, window.location.pathname) }} />}
      </Modal>
      {ask && <UnsavedAsk text={`What you typed here is not saved. Switch to ${ask.name} and lose it?`} action="Switch" onStay={() => setAsk(null)} onGo={() => go(ask)} />}
    </>
  )
}
