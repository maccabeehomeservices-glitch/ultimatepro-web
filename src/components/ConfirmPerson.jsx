// "Confirm it is you" after a password reset (David 2026-12-24): a code texted to the person's own
// phone, or without that phone: a company confirms it is them, which opens only that company.
// It never says which companies wait, or how many. Same as Android ui/company/ConfirmPerson.kt.
import { useCallback, useEffect, useRef, useState } from 'react'
import { confirmCall } from '../lib/session'
import { Button, Input } from './ui'

const message = (e) => e?.response?.data?.error || 'Something went wrong. Please try again.'

export default function ConfirmPerson({ pending = null, onOpened, skipLabel, onSkip }) {
  const [phones, setPhones] = useState(null)
  const [step, setStep] = useState('phone')         // phone | code | number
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
  // Somebody types the number in the office: this screen opens by itself.
  useEffect(() => {
    if (step !== 'number' || !number) return undefined
    const t = setInterval(() => call('/session').then(r => { if (!r.waiting) { clearInterval(t); opened.current(r) } }).catch(() => {}), 4000)
    return () => clearInterval(t)
  }, [step, number, call])

  const send = (id) => run(async () => {
    setPhoneId(id)
    setSent(await call('/code', { phone_id: id })); setCode(''); setStep('code'); setWait(60)
  })
  const check = (e) => { e.preventDefault(); run(async () => opened.current(await call('', { code }))) }
  const ask = () => run(async () => { setNumber((await call('/ask')).number); go('number') })

  return (
    <div data-testid="confirm-person" data-no-unsaved className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {step === 'phone' && (
        <>
          <p className="text-sm text-muted">{phones ? 'Your password was reset. Confirm it is you.' : 'Loading...'}</p>
          {phones?.map(p => <Button key={p.id} className="w-full" disabled={busy} onClick={() => send(p.id)}>Text a code to {p.hint}</Button>)}
          {phones && <Button variant="outlined" className="w-full" disabled={busy} onClick={ask}>{phones.length ? 'I lost this phone' : 'Ask my company'}</Button>}
        </>
      )}
      {step === 'code' && (
        <form onSubmit={check} className="space-y-3">
          <p className="text-sm text-muted">Enter the code we texted to {sent?.hint}.</p>
          {sent?.test_code && <p className="text-sm text-ink">Test site: no text is sent. The code is {sent.test_code}.</p>}
          <Input label="Code" value={code} onChange={e => setCode(e.target.value)} autoComplete="one-time-code" inputMode="numeric" autoFocus required />
          <Button type="submit" className="w-full" loading={busy} disabled={busy || !code.trim()}>Confirm</Button>
          <Button type="button" variant="outlined" className="w-full" disabled={busy || wait > 0} onClick={() => send(phoneId)}>{wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}</Button>
        </form>
      )}
      {step === 'number' && (
        <div className="space-y-3 text-sm text-ink">
          <p>Call your company and read them this number. Only their company opens.</p>
          <p className="text-center text-3xl font-bold tracking-widest" data-testid="ask-number">{number}</p>
          <p className="text-muted">Only owner of your company? Contact UltimatePro support: <a className="text-blue break-all" href="mailto:support@ultimatepro.pro">support@ultimatepro.pro</a></p>
        </div>
      )}
      {step !== 'phone' && <Button variant="outlined" className="w-full" onClick={() => go('phone')}>Back</Button>}
      {step === 'phone' && phones && onSkip && <Button variant="outlined" className="w-full" onClick={onSkip}>{skipLabel}</Button>}
    </div>
  )
}
