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
  const { canDo } = useAuth()
  const canEdit = canDo('company_payments')
  const [methods, setMethods] = useState(null)
  const [saving, setSaving] = useState(false)
  const [newName, setNewName] = useState('')

  useEffect(() => { api.get('/company/payment-methods').then(r => setMethods(r.data?.methods || [])).catch(() => setMethods([])) }, [])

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
                <div className="w-24">
                  <Input type="number" value={String(m.fee_pct ?? 0)} disabled={!canEdit} onChange={e => set(m.key, { fee_pct: e.target.value })} placeholder="0" />
                </div>
                <span className="text-xs text-muted">% fee</span>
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
