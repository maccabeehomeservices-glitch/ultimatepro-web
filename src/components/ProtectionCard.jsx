// My Account: the person's own confirmed cell, backup codes, and approving another device. Only for
// people in more than one company (the server says so); one-company people never see this card.
import { useCallback, useEffect, useState } from 'react'
import { authApi } from '../lib/api'
import { clearTyped } from '../lib/unsaved'
import { Button, Card, Input, Modal } from './ui'

const EMPTY = { current: '', phone: '', code: '', number: '' }

export default function ProtectionCard() {
  const [p, setP] = useState(null)
  const [open, setOpen] = useState(null)            // phone | codes | approve
  const [f, setF] = useState(EMPTY)
  const [sent, setSent] = useState(null)
  const [codes, setCodes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const load = useCallback(() => authApi.protection().then(r => setP(r.data)).catch(() => {}), [])
  useEffect(() => { load() }, [load])
  if (!p?.show) return null

  const show = (what) => { setOpen(what); setF(EMPTY); setSent(null); setCodes(null); setError(''); setDone('') }
  const close = () => { clearTyped(); setOpen(null); setCodes(null) }
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (open === 'phone' && !sent) { setSent((await authApi.phoneCode(f.phone, f.current)).data); return }
      if (open === 'phone') { setDone((await authApi.savePhone(f.code)).data.message); close() }
      if (open === 'codes') setCodes((await authApi.backupCodes(f.current)).data.codes)
      if (open === 'approve') { await authApi.approveDevice(f.number); setDone('Approved. The other device opens by itself.'); close() }
      load()
    } catch (err) { setError(err?.response?.data?.error || 'Could not save. Please try again.') }
    finally { setBusy(false) }
  }
  const title = { phone: 'Your own cell phone', codes: 'Backup codes', approve: 'Approve another device' }[open]

  return (
    <Card className="mb-4">
      <div data-testid="protection">
        <p className="text-xs text-muted uppercase font-medium mb-3">Sign-in protection</p>
        <p className="text-sm text-ink">Your own cell: {p.phones.length ? p.phones.join(', ') : 'not confirmed yet'}</p>
        {p.full && <p className="text-sm text-ink">Backup codes left: {p.backup_left}</p>}
        <p className="text-xs text-muted mt-1 mb-3">After a password reset we text a code to this phone. No company can see or change it. {p.full ? '' : 'A new number counts only for the companies open on this device.'}</p>
        {done && <p role="status" className="text-sm text-green-700 dark:text-green-400 mb-3">{done}</p>}
        <div className="flex gap-2 flex-wrap">
          <Button variant="outlined" className="flex-1" onClick={() => show('phone')}>Change cell phone</Button>
          {p.full && <Button variant="outlined" className="flex-1" onClick={() => show('codes')}>New backup codes</Button>}
          {p.can_approve && <Button variant="outlined" className="flex-1" onClick={() => show('approve')}>Approve another device</Button>}
        </div>
      </div>
      <Modal isOpen={!!open} onClose={close} title={title || ''}>
        {codes ? (
          <div className="space-y-3">
            <p className="text-sm text-ink">Print these or write them down. Each works once. Your old codes no longer work, and we show these only now.</p>
            <pre data-testid="backup-codes" className="text-center text-lg leading-8 tracking-wider bg-background border border-hairline rounded-xl p-3">{codes.join('\n')}</pre>
            <div className="flex justify-end"><Button onClick={close}>I saved them</Button></div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {open === 'phone' && !sent && <Input label="New cell phone" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" required />}
            {open === 'phone' && sent && <p className="text-sm text-muted">We texted a code to {sent.hint}.</p>}
            {open === 'phone' && sent?.test_code && <p className="text-sm text-ink">Test site: no text is sent. The code is {sent.test_code}.</p>}
            {open === 'phone' && sent && <Input label="Code" inputMode="numeric" autoComplete="one-time-code" value={f.code} onChange={set('code')} required />}
            {(open === 'codes' || (open === 'phone' && !sent)) && <Input label="Current password" type="password" value={f.current} onChange={set('current')} autoComplete="current-password" required />}
            {open === 'approve' && <p className="text-sm text-ink">Only if you are signing in on another device right now. Type the number that device shows. Never do this because someone asks you to.</p>}
            {open === 'approve' && <Input label="Number on the other device" inputMode="numeric" value={f.number} onChange={set('number')} required />}
            <div className="flex gap-2 justify-end pt-1">
              <Button type="button" variant="outlined" onClick={close}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={busy}>{open === 'phone' ? (sent ? 'Confirm' : 'Text me a code') : open === 'codes' ? 'Show new codes' : 'Approve'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  )
}
