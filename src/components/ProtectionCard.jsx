// My Account: the person's own confirmed cell. Only for people in more than one company (the server
// says so); one-company people never see this card.
import { useCallback, useEffect, useState } from 'react'
import { authApi } from '../lib/api'
import { clearTyped } from '../lib/unsaved'
import { Button, Card, Input, Modal } from './ui'

const EMPTY = { current: '', phone: '', code: '' }

export default function ProtectionCard() {
  const [p, setP] = useState(null)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState(EMPTY)
  const [sent, setSent] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const load = useCallback(() => authApi.protection().then(r => setP(r.data)).catch(() => {}), [])
  useEffect(() => { load() }, [load])
  if (!p?.show) return null

  const show = () => { setOpen(true); setF(EMPTY); setSent(null); setError(''); setDone('') }
  const close = () => { clearTyped(); setOpen(false) }
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (!sent) { setSent((await authApi.phoneCode(f.phone, f.current)).data); return }
      setDone((await authApi.savePhone(f.code)).data.message); close(); load()
    } catch (err) { setError(err?.response?.data?.error || 'Could not save. Please try again.') }
    finally { setBusy(false) }
  }

  return (
    <Card className="mb-4">
      <div data-testid="protection">
        <p className="text-xs text-muted uppercase font-medium mb-3">Your own cell</p>
        <p className="text-sm text-ink">{p.phones.length ? p.phones.join(', ') : 'Not confirmed yet'}</p>
        <p className="text-xs text-muted mt-1 mb-3">We text your codes here. No company can see it.{p.full ? '' : ' A new number counts only for the companies open here.'}</p>
        {done && <p role="status" className="text-sm text-green-700 dark:text-green-400 mb-3">{done}</p>}
        <Button variant="outlined" className="w-full" onClick={show}>Change cell phone</Button>
      </div>
      <Modal isOpen={open} onClose={close} title="Your own cell">
        <form onSubmit={submit} className="space-y-3">
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {!sent && <Input label="New cell phone" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" required />}
          {!sent && <Input label="Current password" type="password" value={f.current} onChange={set('current')} autoComplete="current-password" required />}
          {sent && <p className="text-sm text-muted">Enter the code we texted to {sent.hint}.</p>}
          {sent?.test_code && <p className="text-sm text-ink">Test site: no text is sent. The code is {sent.test_code}.</p>}
          {sent && <Input label="Code" inputMode="numeric" autoComplete="one-time-code" value={f.code} onChange={set('code')} required />}
          <div className="flex gap-2 justify-end pt-1">
            <Button type="button" variant="outlined" onClick={close}>Cancel</Button>
            <Button type="submit" loading={busy} disabled={busy}>{sent ? 'Confirm' : 'Text me a code'}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  )
}
