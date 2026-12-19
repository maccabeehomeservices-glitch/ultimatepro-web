// David's 91 (+ 85 card fees), 2026-12-13: ONE payment method list. The owner switches on the
// methods the company takes, adds custom ones (Venmo, Cash App, Apple Pay, Google Pay, ...),
// and sets a card fee % per method; the fee comes off a job before the tech split.
// Only enabled methods show when a tech takes payment. Same screen on Android.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { Card, Button, Input, Toggle, LoadingSpinner } from '../../components/ui'
import { UpBack } from '../../components/ui/icons'
import { useSnackbar } from '../../components/ui/Snackbar'
import { useAuth } from '../../hooks/useAuth'

export default function PaymentMethods() {
  const navigate = useNavigate()
  const { showSnack } = useSnackbar()
  const { canDo, can } = useAuth()
  const canEdit = canDo('company_payments')
  // David's 102 item 22: Who supplies parts? (limits the Add Part "supplied by" choices)
  const canEditParts = can('team_settings', 'full')
  const [partsSupplier, setPartsSupplier] = useState(null)
  useEffect(() => { api.get('/company/parts-settings').then(r => setPartsSupplier(r.data?.parts_supplier || 'both')).catch(() => setPartsSupplier('both')) }, [])
  async function savePartsSupplier(v) {
    const prev = partsSupplier
    setPartsSupplier(v)
    try { await api.put('/company/parts-settings', { parts_supplier: v }); showSnack('Saved', 'success') }
    catch (e) { setPartsSupplier(prev); showSnack(e?.response?.data?.error || 'Could not save', 'error') }
  }
  const [methods, setMethods] = useState(null)
  const [saving, setSaving] = useState(false)
  const [newName, setNewName] = useState('')

  useEffect(() => { api.get('/company/payment-methods').then(r => setMethods(r.data?.methods || [])).catch(() => setMethods([])) }, [])
  // Card payments: this company's own ScanPay team (own tax ID, own payout). Never another company's.
  const [acct, setAcct] = useState(null)
  const [acctForm, setAcctForm] = useState({ api_key: '', member_id: '', team_id: '', label: '' })
  const [acctBusy, setAcctBusy] = useState(false)
  useEffect(() => { api.get('/company/payment-account').then(r => setAcct(r.data)).catch(() => setAcct(null)) }, [])
  async function saveAccount() {
    setAcctBusy(true)
    try { const r = await api.put('/company/payment-account', acctForm); setAcct(r.data); setAcctForm({ api_key: '', member_id: '', team_id: '', label: '' }); showSnack('Card account checked with ScanPay and saved', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not save', 'error') }
    finally { setAcctBusy(false) }
  }
  async function removeAccount() {
    setAcctBusy(true)
    try { const r = await api.delete('/company/payment-account'); setAcct(r.data); showSnack('Card account removed. Card payments are off.', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not remove', 'error') }
    finally { setAcctBusy(false) }
  }

  const set = (key, patch) => setMethods(ms => ms.map(m => m.key === key ? { ...m, ...patch } : m))

  async function save() {
    setSaving(true)
    try {
      const r = await api.put('/company/payment-methods', { methods: methods.map(m => ({ key: m.key, label: m.label, enabled: m.enabled, fee_pct: Number(m.fee_pct) || 0 })) })
      setMethods(r.data?.methods || methods)
      showSnack('Payment methods saved', 'success')
    } catch (e) { showSnack(e?.response?.data?.error || 'Could not save', 'error') }
    finally { setSaving(false) }
  }

  function addCustom() {
    const label = newName.trim()
    if (!label) return
    const key = 'custom_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
    if (methods.some(m => m.key === key)) { showSnack('That method is already on the list', 'error'); return }
    setMethods(ms => [...ms, { key, label, enabled: true, fee_pct: 0, builtin: false }])
    setNewName('')
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate('/settings')} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink" aria-label="Back">
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink flex-1">Payment Methods</h1>
        {canEdit && <Button loading={saving} onClick={save}>Save</Button>}
      </div>
      <Card className="mb-4">
        <p className="font-bold text-ink">Who supplies parts?</p>
        <p className="text-sm text-muted mt-1">The choices on Add Part. Parts a tech buys are paid back to him before the split. Anyone whose own "See job source" switch is on can also mark a part as bought by the job source, on jobs with a source.</p>
        <div className="flex gap-2 mt-3">
          {[['company', 'Company only'], ['tech', 'Tech only'], ['both', 'Both (pick per part)']].map(([v, l]) => (
            <button key={v} type="button" disabled={!canEditParts || partsSupplier == null}
              onClick={() => savePartsSupplier(v)}
              className={`flex-1 py-2 px-2 rounded-xl text-sm font-medium border min-h-[44px] ${partsSupplier === v ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'} disabled:opacity-60`}>{l}</button>
          ))}
        </div>
      </Card>
      <Card className="mb-4">
        <p className="font-bold text-ink">Card payments (ScanPay)</p>
        <p className="text-sm text-muted mt-1">Card money goes to your company's own ScanPay team, with your tax ID and your payout bank. Set those up in ScanPay, then paste that team's API key here.</p>
        {acct?.card_ready ? (
          <div className="mt-3 text-sm text-ink space-y-1">
            <p>✓ Card payments are on. Key ending {acct.key_last4}{acct.member_id ? ' · member ' + acct.member_id : ''}{acct.team_id ? ' · team ' + acct.team_id : ''}{acct.source === 'server' ? ' · set up by UltimatePro' : ''}</p>
            {acct.verified_at && <p className="text-xs text-muted">Checked with ScanPay {new Date(acct.verified_at).toLocaleString()}</p>}
            {canEdit && acct.source === 'company' && <Button variant="outlined" loading={acctBusy} onClick={removeAccount}>Remove card account</Button>}
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink">Card payments are off until your account is added. Card buttons stay hidden.</p>
        )}
        {canEdit && (
          <div className="mt-3 space-y-2">
            <Input label="ScanPay API key" type="password" value={acctForm.api_key} onChange={e => setAcctForm(f => ({ ...f, api_key: e.target.value }))} />
            <div className="grid grid-cols-2 gap-2">
              <Input label="Member ID" value={acctForm.member_id} onChange={e => setAcctForm(f => ({ ...f, member_id: e.target.value }))} />
              <Input label="Team ID" value={acctForm.team_id} onChange={e => setAcctForm(f => ({ ...f, team_id: e.target.value }))} />
            </div>
            <Button className="w-full" loading={acctBusy} disabled={!acctForm.api_key.trim() || !acctForm.member_id.trim()} onClick={saveAccount}>{acct?.card_ready ? 'Replace card account' : 'Check and save'}</Button>
          </div>
        )}
      </Card>
      <ZelleSetupCard canEdit={canEdit && can('team_settings', 'full')} />
      <p className="text-sm text-muted mb-3">Only the methods switched on show when someone takes a payment. A card fee comes off the job before the tech split.</p>
      {!methods ? <LoadingSpinner /> : (
        <Card>
          <div className="divide-y divide-hairline">
            {methods.map(m => (
              <div key={m.key} className="py-2 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{m.label}</p>
                  {!m.builtin && <p className="text-xs text-muted">Custom</p>}
                </div>
                {m.fee_allowed !== false && (<>
                  <div className="w-24">
                    <Input type="number" value={String(m.fee_pct ?? 0)} disabled={!canEdit} onChange={e => set(m.key, { fee_pct: e.target.value })} placeholder="0" />
                  </div>
                  <span className="text-xs text-muted">% fee</span>
                </>)}
                <Toggle checked={!!m.enabled} disabled={!canEdit} onChange={() => set(m.key, { enabled: !m.enabled })} />
                {!m.builtin && canEdit && (
                  <Button variant="outlined" onClick={() => setMethods(ms => ms.filter(x => x.key !== m.key))}>Remove</Button>
                )}
              </div>
            ))}
          </div>
          {canEdit && (
            <div className="flex gap-2 mt-3">
              <div className="flex-1"><Input label="Add a method" value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Cash App Business" /></div>
              <Button className="self-end" onClick={addCustom}>Add</Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

// David 2026-12-18: the company's own Zelle, shown on each roster tech's report link so the
// tech can pay the company. The QR is the one from the company's bank app (upload a photo or
// screenshot of it). Same card on Android (PaymentMethodsScreen ZelleSetupCard).
function ZelleSetupCard({ canEdit }) {
  const { showSnack } = useSnackbar()
  const [z, setZ] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', phone: '', tag: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get('/company/zelle').then(r => { setZ(r.data); setForm({ name: r.data?.name || '', email: r.data?.email || '', phone: r.data?.phone || '', tag: r.data?.tag || '' }) }).catch(() => setZ({})) }, [])
  async function save() {
    setBusy(true)
    try { const r = await api.put('/company/zelle', form); setZ(r.data); showSnack('Zelle details saved', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not save', 'error') }
    finally { setBusy(false) }
  }
  async function upload(file) {
    if (!file) return
    setBusy(true)
    try { const fd = new FormData(); fd.append('qr', file); const r = await api.post('/company/zelle/qr', fd, { headers: { 'Content-Type': 'multipart/form-data' } }); setZ(r.data); showSnack('QR code saved', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not upload', 'error') }
    finally { setBusy(false) }
  }
  async function removeQr() {
    setBusy(true)
    try { const r = await api.delete('/company/zelle/qr'); setZ(r.data) } catch (e) { showSnack(e?.response?.data?.error || 'Could not remove', 'error') }
    finally { setBusy(false) }
  }
  return (
    <Card className="mb-4">
      <p className="font-bold text-ink">Zelle (roster tech report link)</p>
      <p className="text-sm text-muted mt-1">Roster techs see these on their report link and pay you with Zelle. Their payment stays Pending until you confirm it on their report.</p>
      {!z ? <LoadingSpinner /> : (
        <div className="mt-3 space-y-2">
          <Input label="Name on Zelle" value={form.name} disabled={!canEdit} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Your business name" />
          {/* David 2026-12-19: fill any or all; the link page shows each one that is filled. */}
          <Input label="Zelle email" type="email" value={form.email} disabled={!canEdit} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="pay@yourcompany.com" />
          <Input label="Zelle phone" type="tel" value={form.phone} disabled={!canEdit} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="(757) 555-0100" />
          <Input label="Zelle tag" value={form.tag} disabled={!canEdit} onChange={e => setForm(f => ({ ...f, tag: e.target.value }))} placeholder="yourcompany" />
          {canEdit && <Button className="w-full" loading={busy} onClick={save}>Save Zelle details</Button>}
          <div className="pt-2">
            <p className="text-sm font-medium text-ink">Zelle QR code</p>
            {z.qr_url ? (
              <div className="flex items-center gap-3 mt-2">
                <img src={z.qr_url} alt="Zelle QR code" className="w-24 h-24 object-contain rounded-xl border border-hairline bg-white" data-testid="zelle-qr-img" />
                {canEdit && <Button variant="outlined" onClick={removeQr} disabled={busy}>Remove</Button>}
              </div>
            ) : <p className="text-xs text-muted mt-1">No QR code yet. In your bank app open Zelle, show your QR code, take a screenshot and add it here.</p>}
            {canEdit && (
              <label className="inline-flex items-center mt-2 min-h-[44px] px-4 rounded-xl border border-hairline text-sm font-medium text-ink cursor-pointer">
                {z.qr_url ? 'Replace QR code' : 'Add QR code'}
                <input type="file" accept="image/*" className="hidden" onChange={e => upload(e.target.files?.[0])} />
              </label>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}
