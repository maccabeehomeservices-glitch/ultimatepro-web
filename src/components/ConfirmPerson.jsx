// "Confirm it is you" after a password reset (David 2026-12-24): a code texted to the person's own
// phone, or without that phone: a backup code, a device that is still signed in, or a company.
// It never says which companies wait, or how many. Same as Android ui/company/ConfirmPerson.kt.
import { useCallback, useEffect, useRef, useState } from 'react'
import { confirmCall } from '../lib/session'
import { Button, Input } from './ui'

const message = (e) => e?.response?.data?.error || 'Something went wrong. Please try again.'

export default function ConfirmPerson({ pending = null, onOpened, skipLabel, onSkip }) {
  const [phones, setPhones] = useState(null)
  const [step, setStep] = useState('phone')         // phone | code | backup | number
  const [sent, setSent] = useState(null)
  const [phoneId, setPhoneId] = useState(null)
  const [code, setCode] = useState('')
  const [number, setNumber] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const opened = useRef(onOpened)
  opened.current = onOpened

  const call = useCallback((path, body) => confirmCall(path, body, pending), [pending])
  const run = async (fn) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) {
      const d = e?.response?.data
      if (d?.retry_in) setWait(d.retry_in)
      setError(message(e))
    } finally { setBusy(false) }
  }
  const go = (s) => { setStep(s); setCode(''); setError('') }

  useEffect(() => { call('/state').then(r => setPhones(r.phones || [])).catch(e => { setPhones([]); setError(message(e)) }) }, [call])
  useEffect(() => {
    if (!wait) return undefined
    const t = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])
  // Somebody types the number on another device or in the office: this screen opens by itself.
  useEffect(() => {
    if (step !== 'number' || !number) return undefined
    const t = setInterval(() => call('/session').then(r => { if (!r.waiting) { clearInterval(t); opened.current(r) } }).catch(() => {}), 4000)
    return () => clearInterval(t)
  }, [step, number, call])

  const send = (id) => run(async () => {
    setPhoneId(id)
    setSent(await call('/code', { phone_id: id })); setCode(''); setStep('code'); setWait(60)
  })
  const check = (e) => { e.preventDefault(); run(async () => opened.current(await call('', step === 'backup' ? { backup_code: code } : { code }))) }
  const ask = () => run(async () => { setNumber((await call('/ask')).number); go('number') })

  return (
    <div data-testid="confirm-person" data-no-unsaved className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {step === 'phone' && (
        <>
          <p className="text-sm text-muted">{phones?.length ? 'Your password was reset. To protect you, enter a code we text to your own phone.' : phones ? 'Your password was reset. Confirm it is you to go on.' : 'Loading...'}</p>
          {phones?.map(p => <Button key={p.id} className="w-full" disabled={busy} onClick={() => send(p.id)}>Text a code to {p.hint}</Button>)}
        </>
      )}
      {(step === 'code' || step === 'backup') && (
        <form onSubmit={check} className="space-y-3">
          {step === 'code' && <p className="text-sm text-muted">We texted a code to {sent?.hint}. It works for {sent?.minutes} minutes.</p>}
          {step === 'code' && sent?.test_code && <p className="text-sm text-ink">Test site: no text is sent. The code is {sent.test_code}.</p>}
          <Input label={step === 'code' ? 'Code' : 'Backup code'} value={code} onChange={e => setCode(e.target.value)} autoComplete="one-time-code"
            inputMode={step === 'code' ? 'numeric' : 'text'} autoFocus required />
          <Button type="submit" className="w-full" loading={busy} disabled={busy || !code.trim()}>Confirm</Button>
          {step === 'code' && <Button type="button" variant="outlined" className="w-full" disabled={busy || wait > 0} onClick={() => send(phoneId)}>{wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}</Button>}
        </form>
      )}
      {step === 'number' && (
        <div className="space-y-3 text-sm text-ink">
          <p className="text-center text-3xl font-bold tracking-widest" data-testid="ask-number">{number}</p>
          <p><b>A device where you are still signed in:</b> open My Account there, choose Approve another device, and type this number.</p>
          <p><b>Or call someone who manages the team in your company.</b> They open your name on the Team page, choose Confirm it is them, and type this number. That opens their company only.</p>
          <p className="text-muted">Give this number only to someone you called yourself. It works for 15 minutes, and this page opens by itself.</p>
          <Button variant="outlined" className="w-full" disabled={busy} onClick={ask}>Show a new number</Button>
        </div>
      )}
      {phones && (
        <div className="border-t border-hairline pt-3 space-y-2">
          {step !== 'phone' && <Button variant="outlined" className="w-full" onClick={() => go('phone')}>Back</Button>}
          {step === 'phone' && <p className="text-xs text-muted">No access to that phone?</p>}
          {step === 'phone' && <Button variant="outlined" className="w-full" onClick={() => go('backup')}>Use a backup code</Button>}
          {step === 'phone' && <Button variant="outlined" className="w-full" disabled={busy} onClick={ask}>Ask another device or my company</Button>}
          {onSkip && <Button variant="outlined" className="w-full" onClick={onSkip}>{skipLabel}</Button>}
        </div>
      )}
    </div>
  )
}
