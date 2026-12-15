// David's 110: each company writes its own billing agreement. This is the default text a new
// agreement starts from; every agreement can still be changed until it is sent. Same on Android.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { Card, Button, LoadingSpinner, Modal } from '../../components/ui'
import { useAuth } from '../../hooks/useAuth'
import { UpBack } from '../../components/ui/icons'
import { useSnackbar } from '../../components/ui/Snackbar'

export default function BillingAgreementTemplate() {
  const navigate = useNavigate()
  const { showSnack } = useSnackbar()
  const [meta, setMeta] = useState(null)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const { can } = useAuth()
  const canEdit = can('team_settings', 'full')

  useEffect(() => {
    api.get('/billing-agreements/meta').then(r => { setMeta(r.data); setText(r.data?.template || '') }).catch(() => setMeta({}))
  }, [])

  async function save(value) {
    setSaving(true)
    try {
      const r = await api.put('/billing-agreements/template', { text: value })
      setText(r.data?.template || '')
      showSnack(value ? 'Agreement text saved' : 'Back to the plain default', 'success')
    } catch (e) { showSnack(e?.response?.data?.error || 'Could not save', 'error') }
    finally { setSaving(false) }
  }

  if (!meta) return <LoadingSpinner />

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate('/settings')} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink" aria-label="Back">
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink flex-1">Billing Agreement</h1>
        {canEdit && <Button loading={saving} onClick={() => save(text)}>Save</Button>}
      </div>
      <Card className="mb-4">
        <p className="text-sm text-muted mb-3">
          The text every new billing agreement starts with. Change any of it or paste your own agreement.
          Each customer's agreement can still be edited before you send it.
        </p>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={20} readOnly={!canEdit}
          className="w-full rounded-xl border border-hairline bg-card px-3 py-2 text-[16px] text-ink focus:outline-none focus:ring-2 focus:ring-blue" />
        <p className="text-xs text-muted mt-2">These fill in automatically: {(meta.placeholders || []).join(' ')}</p>
        {canEdit && <div className="mt-3">
          <Button variant="outlined" disabled={saving} onClick={() => setConfirmReset(true)}>Reset to Default</Button>
        </div>}
      </Card>
      <Modal isOpen={confirmReset} onClose={() => setConfirmReset(false)} title="Reset the text?" size="sm"
        footer={<div className="flex gap-2 justify-end">
          <Button variant="outlined" onClick={() => setConfirmReset(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => { setConfirmReset(false); save('') }}>Reset</Button>
        </div>}>
        <p className="text-sm text-ink">Your text is replaced with the plain default.</p>
      </Modal>
    </div>
  )
}
