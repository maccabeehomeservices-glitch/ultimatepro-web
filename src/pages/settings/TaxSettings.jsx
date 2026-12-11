import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { UpBack, UpPlus } from '../../components/ui/icons';
import { companyApi } from '../../lib/api';
import { Card, LoadingSpinner, Button, Input, Modal, Toggle } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';

// David 2026-12-05 / 2026-12-11 (his 77): TAX AREAS. Each area = name + the cities it covers
// (Google city autocomplete) + rate + its own Tax labor switch (the old company-wide switch moved
// into each area). The job's city picks the area when tax is added to an estimate or invoice.
// Parts and materials are always taxed; a 0% area is allowed. Visible Edit and Delete per area.
// Same screen as Android TaxSettingsScreen.kt; stored by PUT /company/tax-settings.

function CityAutocomplete({ onPick }) {
  const ref = useRef(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!ref.current || !window.google?.maps?.places) return undefined;
    const ac = new window.google.maps.places.Autocomplete(ref.current, {
      types: ['(cities)'], componentRestrictions: { country: 'us' }, fields: ['address_components'],
    });
    ac.addListener('place_changed', () => {
      const comps = ac.getPlace()?.address_components || [];
      const get = (t, short) => { const c = comps.find(x => x.types.includes(t)); return c ? (short ? c.short_name : c.long_name) : ''; };
      const city = get('locality') || get('sublocality') || get('administrative_area_level_3');
      const state = get('administrative_area_level_1', true);
      if (city) { onPick({ city, state }); setText(''); }
    });
    return () => window.google?.maps?.event?.clearInstanceListeners(ac);
  }, []); // eslint-disable-line
  // Without the Google script, type "City, ST" and press Add.
  const addTyped = () => {
    const [city, state] = text.split(',').map(s => s.trim());
    if (city) { onPick({ city, state: (state || '').toUpperCase().slice(0, 2) }); setText(''); }
  };
  return (
    <div className="flex gap-2">
      <input ref={ref} value={text} onChange={e => setText(e.target.value)} placeholder="Add a city (e.g. Norfolk, VA)"
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }}
        className="flex-1 rounded-[11px] border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] bg-card text-ink focus:outline-none focus:ring-2 focus:ring-blue" />
      <Button variant="outlined" onClick={addTyped} disabled={!text.trim()}>Add</Button>
    </div>
  );
}

export default function TaxSettings() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [tax, setTax] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);   // null closed, {} new, area edit
  const [form, setForm] = useState({ name: '', rate: '', labor_taxable: false, cities: [] });
  const [toDelete, setToDelete] = useState(null);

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
      showSnack('Tax areas saved', 'success');
      return true;
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save', 'error');
      return false;
    } finally { setSaving(false); }
  }

  function openNew() { setForm({ name: '', rate: '', labor_taxable: false, cities: [] }); setEditing({}); }
  function openEdit(r) { setForm({ name: r.name, rate: String(r.rate), labor_taxable: !!r.labor_taxable, cities: r.cities || [] }); setEditing(r); }
  const rateNum = Number(form.rate);
  const canSave = form.name.trim() && form.rate !== '' && Number.isFinite(rateNum) && rateNum >= 0 && rateNum <= 100 && !saving;
  const cityKey = (c) => `${(c.city || '').toLowerCase()}|${c.state || ''}`;
  // A city belongs to one area: show where it already is.
  const ownerOf = (c) => (tax?.rates || []).find(r => r.id !== editing?.id && (r.cities || []).some(x => cityKey(x) === cityKey(c)));

  function addCity(c) {
    const other = ownerOf(c);
    if (other) { showSnack(`${c.city} is already in ${other.name}`, 'error'); return; }
    setForm(f => f.cities.some(x => cityKey(x) === cityKey(c)) ? f : { ...f, cities: [...f.cities, c] });
  }

  async function saveArea() {
    const area = { name: form.name.trim(), rate: rateNum, labor_taxable: form.labor_taxable, cities: form.cities };
    const rates = editing?.id
      ? tax.rates.map(r => r.id === editing.id ? { ...r, ...area } : r)
      : [...tax.rates, { id: `r${Date.now()}`, ...area }];
    if (await save({ ...tax, rates })) setEditing(null);
  }
  async function deleteArea() {
    const id = toDelete.id;
    setToDelete(null);
    await save({ ...tax, rates: tax.rates.filter(r => r.id !== id), default_rate_id: tax.default_rate_id === id ? null : tax.default_rate_id });
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/settings')} aria-label="Back"
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-ink">Tax Areas</h1>
          <p className="text-xs text-muted">The job's city picks the area when you add tax</p>
        </div>
        {tax && <Button onClick={openNew}><UpPlus size={16} /> Add Area</Button>}
      </div>

      {!tax ? <LoadingSpinner /> : (
        <>
          <Card className="mb-4">
            <p className="text-sm text-muted">Parts and materials are always taxed. Each area decides whether labor is taxed. A city in no area gets no tax rate until you set one on the job.</p>
          </Card>
          {tax.rates.length === 0 ? (
            <Card><p className="text-center text-muted py-6">No tax areas yet. Tap Add Area to create one.</p></Card>
          ) : tax.rates.map(r => (
            <div key={r.id} className="bg-card rounded-2xl shadow mb-3 px-4 py-3">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[150px]">
                  <p className="font-semibold text-ink">{r.name}</p>
                  <p className="text-sm text-muted">{r.rate}% · Labor {r.labor_taxable ? 'taxed' : 'not taxed'}</p>
                </div>
                <Button variant="outlined" disabled={saving} onClick={() => openEdit(r)}>Edit</Button>
                <Button variant="danger" disabled={saving} onClick={() => setToDelete(r)}>Delete</Button>
              </div>
              <p className="text-xs text-muted mt-2">
                {(r.cities || []).length ? r.cities.map(c => c.state ? `${c.city}, ${c.state}` : c.city).join(' · ') : 'No cities yet'}
              </p>
            </div>
          ))}
        </>
      )}

      <Modal isOpen={!!editing} onClose={() => { if (!saving) setEditing(null); }} title={editing?.id ? 'Edit Tax Area' : 'New Tax Area'}>
        <div className="space-y-3">
          <Input label="Area name (e.g. Hampton Roads)" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          <Input label="Rate (%)" type="number" value={form.rate} onChange={e => setForm(f => ({ ...f, rate: e.target.value }))} />
          <div className="flex items-center justify-between min-h-[44px]">
            <div>
              <p className="font-medium text-ink">Tax labor</p>
              <p className="text-xs text-muted">Parts and materials are always taxed.</p>
            </div>
            <Toggle checked={form.labor_taxable} onChange={() => setForm(f => ({ ...f, labor_taxable: !f.labor_taxable }))} />
          </div>
          <div>
            <p className="text-[12px] font-medium text-muted mb-1">Cities in this area</p>
            <div className="flex flex-wrap gap-2 mb-2">
              {form.cities.length === 0 && <span className="text-sm text-muted">No cities yet</span>}
              {form.cities.map(c => (
                <span key={cityKey(c)} className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full bg-background border border-hairline text-sm text-ink">
                  {c.state ? `${c.city}, ${c.state}` : c.city}
                  <button type="button" aria-label={`Remove ${c.city}`} onClick={() => setForm(f => ({ ...f, cities: f.cities.filter(x => cityKey(x) !== cityKey(c)) }))}
                    className="min-w-[28px] min-h-[28px] rounded-full text-muted hover:text-[#DC2626]">×</button>
                </span>
              ))}
            </div>
            <CityAutocomplete onPick={addCity} />
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="outlined" className="flex-1" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button className="flex-1" onClick={saveArea} disabled={!canSave} loading={saving}>Save</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!toDelete} onClose={() => setToDelete(null)} title="Delete this tax area?">
        <p className="text-sm text-muted mb-4">"{toDelete?.name}" will be removed. Estimates and invoices that already have tax keep their amounts.</p>
        <div className="flex gap-3">
          <Button variant="outlined" className="flex-1" onClick={() => setToDelete(null)}>Cancel</Button>
          <Button variant="danger" className="flex-1" onClick={deleteArea}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
