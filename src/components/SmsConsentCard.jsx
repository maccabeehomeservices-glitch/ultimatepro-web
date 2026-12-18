// Texting consent record on the customer screen (David 2026-12-18, texting plan).
// Who agreed, how, when, and by whom; STOP / START texts are recorded by themselves.
// Hidden unless the server switch is on (data.available). Mirrors Android SmsConsentRow.
import { useEffect, useState, useCallback } from 'react';
import { customersApi, formatDate, formatPhone } from '../lib/api';
import { Card, Button, Modal, Select, Input } from './ui';
import { useSnackbar } from './ui/Snackbar';

export default function SmsConsentCard({ customerId }) {
  const { showSnack } = useSnackbar();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);   // { status, method, note }
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    customersApi.getSmsConsent(customerId).then(r => setData(r.data)).catch(() => setData(null));
  }, [customerId]);
  useEffect(() => { load(); }, [load]);

  if (!data?.available) return null;

  async function save() {
    setBusy(true);
    try {
      await customersApi.recordSmsConsent(customerId, form);
      setForm(null);
      showSnack('Recorded');
    } catch (e) {
      showSnack(e?.response?.data?.error || 'Could not record it', 'error');
    } finally { setBusy(false); load(); }
  }

  const current = data.current || [];
  return (
    <Card className="mb-4">
      <p className="text-xs text-muted font-medium uppercase mb-2" data-testid="sms-consent">Texting consent</p>
      {current.length === 0 && <p className="text-sm text-muted">Not recorded yet</p>}
      {current.map(c => (
        <div key={c.id} className="text-sm mb-1">
          <span className={c.status === 'granted' ? 'text-green-700 font-semibold' : 'text-red-600 font-semibold'}>
            {c.status === 'granted' ? 'Agreed to texts' : 'Opted out'}
          </span>
          <span className="text-ink"> · {formatPhone(c.phone)}</span>
          <p className="text-xs text-muted">{c.method_text}{c.recorded_by ? ` · by ${c.recorded_by}` : ''} · {formatDate(c.created_at)}{c.note ? ` · ${c.note}` : ''}</p>
        </div>
      ))}
      <div className="flex gap-2 mt-2">
        <Button variant="ghost" className="flex-1" onClick={() => setForm({ status: 'granted', method: 'verbal', note: '' })}>Record consent</Button>
        <Button variant="ghost" className="flex-1" onClick={() => setForm({ status: 'revoked', method: 'verbal', note: '' })}>Record opt-out</Button>
      </div>

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?.status === 'revoked' ? 'Record opt-out' : 'Record texting consent'}>
        {form && (
          <div className="space-y-3">
            <Select label="How" value={form.method} onChange={e => setForm(f => ({ ...f, method: e.target.value }))}
              options={(data.methods || []).map(m => ({ value: m.value, label: m.label }))} />
            <Input label="Note (optional)" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
            <Button className="w-full" loading={busy} disabled={busy} onClick={save}>Save</Button>
          </div>
        )}
      </Modal>
    </Card>
  );
}
