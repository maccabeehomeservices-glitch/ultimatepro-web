import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { UpBack, UpPlus } from '../../components/ui/icons';
import { companyApi } from '../../lib/api';
import { Card, LoadingSpinner, Button, Input, Modal, Toggle } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';

// QA#57: tax rate per area + whether labor is taxed. Same screen as Android TaxSettingsScreen.kt.
// "Add tax" on an estimate taxes parts/materials always and labor only when the switch is on.
export default function TaxSettings() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [tax, setTax] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);   // null closed, {} new, rate edit
  const [form, setForm] = useState({ name: '', rate: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    companyApi.getTaxSettings()
      .then(r => setTax(r.data))
      .catch(err => showSnack(err?.response?.data?.error || 'Failed to load tax settings', 'error'));
  }, []); // eslint-disable-line

  async function save(next) {
    setSaving(true);
    try {
      const r = await companyApi.updateTaxSettings(next);
      setTax(r.data);
      showSnack('Tax settings saved', 'success');
      return true;
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save', 'error');
      return false;
    } finally { setSaving(false); }
  }

  function openNew() { setForm({ name: '', rate: '' }); setEditing({}); }
  function openEdit(r) { setForm({ name: r.name, rate: String(r.rate) }); setEditing(r); }
  const rateNum = Number(form.rate);
  const canSave = form.name.trim() && form.rate !== '' && Number.isFinite(rateNum) && rateNum >= 0 && rateNum <= 100 && !saving;

  async function saveRate() {
    const rates = editing?.id
      ? tax.rates.map(r => r.id === editing.id ? { ...r, name: form.name.trim(), rate: rateNum } : r)
      : [...tax.rates, { id: `r${Date.now()}`, name: form.name.trim(), rate: rateNum }];
    if (await save({ ...tax, rates })) setEditing(null);
  }
  async function deleteRate() {
    setConfirmDelete(false);
    const rates = tax.rates.filter(r => r.id !== editing.id);
    if (await save({ ...tax, rates, default_rate_id: tax.default_rate_id === editing.id ? null : tax.default_rate_id })) setEditing(null);
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/settings')}
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-ink">Tax Rates</h1>
          <p className="text-xs text-muted">Used when you add tax to an estimate</p>
        </div>
        {tax && <Button onClick={openNew}><UpPlus size={16} /> Add Rate</Button>}
      </div>

      {!tax ? <LoadingSpinner /> : (
        <>
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-ink">Tax labor</p>
                <p className="text-sm text-muted">Parts and materials are always taxed. Turn this on to tax labor too.</p>
              </div>
              <Toggle checked={!!tax.labor_taxable} onChange={() => save({ ...tax, labor_taxable: !tax.labor_taxable })} />
            </div>
          </Card>

          <p className="text-sm font-semibold text-ink mt-6 mb-2">Rates by area</p>
          {tax.rates.length === 0 ? (
            <Card><p className="text-center text-muted py-6">No tax rates yet. Tap Add Rate to create one.</p></Card>
          ) : tax.rates.map(r => (
            <div key={r.id} className="bg-card rounded-2xl shadow mb-3 px-4 py-3 flex items-center gap-3">
              <button onClick={() => openEdit(r)} className="flex-1 min-w-0 text-left min-h-[44px]">
                <p className="font-semibold text-ink">{r.name}</p>
                <p className="text-sm text-muted">{r.rate}%{r.id === tax.default_rate_id ? ' · Default' : ''}</p>
              </button>
              {r.id !== tax.default_rate_id && (
                <Button variant="outlined" disabled={saving} onClick={() => save({ ...tax, default_rate_id: r.id })}>Make default</Button>
              )}
            </div>
          ))}
        </>
      )}

      <Modal isOpen={!!editing} onClose={() => { if (!saving) setEditing(null); }} title={editing?.id ? 'Edit Tax Rate' : 'New Tax Rate'}>
        <div className="space-y-3">
          <Input label="Area name (e.g. Broward County)" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          <Input label="Rate (%)" type="number" inputMode="decimal" step="0.001" value={form.rate}
            onChange={e => setForm(f => ({ ...f, rate: e.target.value }))} />
          <div className="flex gap-3 pt-2">
            <Button variant="outlined" className="flex-1" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button className="flex-1" onClick={saveRate} disabled={!canSave} loading={saving}>Save</Button>
          </div>
          {editing?.id && <Button variant="danger" className="w-full" onClick={() => setConfirmDelete(true)}>Delete rate</Button>}
        </div>
      </Modal>

      <Modal isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this tax rate?">
        <p className="text-sm text-muted mb-4">Estimates that already have tax keep their amounts.</p>
        <div className="flex gap-3">
          <Button variant="outlined" className="flex-1" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button variant="danger" className="flex-1" onClick={deleteRate}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
