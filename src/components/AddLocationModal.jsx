import { useState, useEffect } from 'react';
import { customersApi } from '../lib/api';
import { Button, Input, Modal } from './ui';
import { useSnackbar } from './ui/Snackbar';

// David's 112: add or edit one of a company's service locations (nickname + address + note).
export default function AddLocationModal({ isOpen, onClose, customerId, location = null, onSaved }) {
  const { showSnack } = useSnackbar();
  const blank = { nickname: '', address: '', city: '', state: '', zip: '', note: '' };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (isOpen) { setForm(location ? { ...blank, ...Object.fromEntries(Object.entries(location).map(([k, v]) => [k, v ?? ''])) } : blank); setErr(''); }
  }, [isOpen, location]);

  const set = (k) => (e) => setForm(p => ({ ...p, [k]: e.target.value }));

  async function save() {
    if (!form.nickname.trim()) { setErr('Give the location a name'); return; }
    if (!form.address.trim()) { setErr('Address is required'); return; }
    setSaving(true);
    try {
      const body = { nickname: form.nickname.trim(), address: form.address.trim(), city: form.city.trim(),
                     state: form.state.trim(), zip: form.zip.trim(), note: form.note.trim() };
      const r = location?.id
        ? await customersApi.updateLocation(customerId, location.id, body)
        : await customersApi.addLocation(customerId, body);
      showSnack(location?.id ? 'Location saved' : 'Location added', 'success');
      onSaved?.(r.data);
    } catch (e) {
      setErr(e?.response?.data?.error || 'Could not save the location');
    } finally { setSaving(false); }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={location?.id ? 'Edit Location' : 'Add Location'}
      footer={<div className="flex gap-3">
        <Button type="button" variant="outlined" onClick={onClose} className="flex-1">Cancel</Button>
        <Button type="button" loading={saving} onClick={save} className="flex-1">Save</Button>
      </div>}>
      <div className="space-y-3">
        <Input label="Location name" value={form.nickname} onChange={set('nickname')} placeholder="Warehouse, Store 12..." />
        <Input label="Address" value={form.address} onChange={set('address')} placeholder="123 Main St" />
        <div className="grid grid-cols-3 gap-2">
          <Input label="City" value={form.city} onChange={set('city')} />
          <Input label="State" value={form.state} onChange={set('state')} />
          <Input label="Zip" value={form.zip} onChange={set('zip')} />
        </div>
        <Input label="Note" value={form.note} onChange={set('note')} placeholder="Gate code, contact on site..." />
        {err && <p className="text-red-500 text-sm">{err}</p>}
      </div>
    </Modal>
  );
}
