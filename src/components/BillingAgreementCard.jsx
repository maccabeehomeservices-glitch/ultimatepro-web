// David's 110: business billing agreement on the customer screen.
// The text is the company's default, editable per agreement until it is sent (then frozen).
import { useEffect, useState, useCallback } from 'react';
import api, { formatMoney, formatDate } from '../lib/api';
import { Card, Button, Modal, Input, Select } from './ui';
import { useSnackbar } from './ui/Snackbar';
import { useAuth } from '../hooks/useAuth';

const TERMS = [0, 15, 30, 45, 60, 90];
const termsLabel = (d) => (Number(d) === 0 ? 'Due on receipt' : `Net ${d}`);

export default function BillingAgreementCard({ customerId, customerEmail }) {
  const { showSnack } = useSnackbar();
  const { can } = useAuth();
  const canEdit = can('customers', 'full');
  const [confirmVoid, setConfirmVoid] = useState(null);
  const [data, setData] = useState(null);
  const [meta, setMeta] = useState(null);
  const [edit, setEdit] = useState(null);     // draft being edited
  const [view, setView] = useState(null);     // sent/signed agreement shown read-only
  const [sendFor, setSendFor] = useState(null);
  const [sendEmail, setSendEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get(`/billing-agreements/customer/${customerId}`).then(r => setData(r.data)).catch(() => setData(null));
  }, [customerId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/billing-agreements/meta').then(r => setMeta(r.data)).catch(() => {}); }, []);

  const err = (e, fallback) => showSnack(e?.response?.data?.error || fallback, 'error');

  async function createDraft() {
    setBusy(true);
    try {
      const r = await api.post('/billing-agreements', { customer_id: customerId, terms_days: 30, payment_methods: ['card', 'check'] });
      openEdit(r.data);
      load();
    } catch (e) { err(e, 'Could not start the agreement'); } finally { setBusy(false); }
  }

  function openEdit(ag) {
    const custom = !TERMS.includes(Number(ag.terms_days));
    setEdit({ id: ag.id, body: ag.body || '', terms: custom ? 'custom' : String(ag.terms_days), customDays: custom ? String(ag.terms_days) : '',
              methods: ag.payment_methods || [], late_fee: ag.late_fee || '' });
  }

  async function saveDraft(thenSend) {
    if (!edit) return;
    const days = edit.terms === 'custom' ? parseInt(edit.customDays, 10) : parseInt(edit.terms, 10);
    if (!Number.isFinite(days) || days < 0 || days > 365) { showSnack('Terms must be 0 to 365 days', 'error'); return; }
    if (!edit.body.trim()) { showSnack('The agreement needs some text', 'error'); return; }
    setBusy(true);
    try {
      const r = await api.put(`/billing-agreements/${edit.id}`, { body: edit.body, terms_days: days, payment_methods: edit.methods, late_fee: edit.late_fee });
      setEdit(null);
      load();
      if (thenSend) { setSendFor(r.data); setSendEmail(customerEmail || ''); }
      else showSnack('Agreement saved', 'success');
    } catch (e) { err(e, 'Could not save the agreement'); } finally { setBusy(false); }
  }

  async function deleteDraft() {
    if (!edit) return;
    setBusy(true);
    try { await api.delete(`/billing-agreements/${edit.id}`); setEdit(null); load(); showSnack('Draft deleted', 'success'); }
    catch (e) { err(e, 'Could not delete the draft'); } finally { setBusy(false); }
  }

  async function send(byEmail) {
    if (!sendFor) return;
    if (byEmail && !sendEmail.trim()) { showSnack('Enter an email address', 'error'); return; }
    setBusy(true);
    try {
      const r = await api.post(`/billing-agreements/${sendFor.id}/send`, byEmail ? { email: sendEmail.trim() } : { send_email: false });
      if (!byEmail && r.data?.sign_url) {
        await navigator.clipboard?.writeText(r.data.sign_url).catch(() => {});
        showSnack('Signing link copied', 'success');
      } else showSnack(`Sent to ${r.data?.emailed_to || sendEmail}`, 'success');
      setSendFor(null);
      load();
    } catch (e) { err(e, 'Could not send the agreement'); } finally { setBusy(false); }
  }

  async function voidAg(ag) {
    setBusy(true);
    try { await api.post(`/billing-agreements/${ag.id}/void`); setConfirmVoid(null); setView(null); load(); showSnack('Agreement voided', 'success'); }
    catch (e) { err(e, 'Could not void the agreement'); } finally { setBusy(false); }
  }

  async function copyLink(url) {
    try { await navigator.clipboard.writeText(url); showSnack('Link copied', 'success'); } catch { showSnack(url, 'info'); }
  }

  if (!data) return null;
  const list = (data.agreements || []).filter(a => !a.voided_at);
  const draft = list.find(a => a.status === 'draft');
  const sent = list.find(a => a.status === 'sent');
  const active = data.active;
  const bal = data.balance || {};
  const methods = meta?.payment_methods || [];

  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-muted font-medium uppercase">Billing Agreement</p>
        {canEdit && !draft && !sent && (
          <Button variant="ghost" onClick={createDraft} disabled={busy}>{active ? 'New Agreement' : 'Set Up'}</Button>
        )}
      </div>

      {active ? (
        <div className="text-sm text-ink space-y-1">
          <p><span className="font-semibold text-green-700">Signed</span> by {active.signer_name} on {formatDate(active.signed_at)}</p>
          <p className="text-muted">{active.terms_label}{(active.payment_method_labels || []).length ? ` · ${active.payment_method_labels.join(', ')}` : ''}</p>
          <div className="flex gap-2 flex-wrap pt-1">
            <Button variant="outlined" onClick={() => setView(active)}>View</Button>
          </div>
        </div>
      ) : (!draft && !sent) ? (
        <p className="text-sm text-muted">No agreement. Set one up to bill this customer on terms (for example Net 30).</p>
      ) : null}

      {sent && (
        <div className="text-sm text-ink mt-2 space-y-1">
          <p><span className="font-semibold text-amber-600">Waiting for signature</span>{sent.sent_to ? ` · sent to ${sent.sent_to}` : ''}</p>
          <p className="text-muted">{sent.terms_label}</p>
          <div className="flex gap-2 flex-wrap pt-1">
            <Button variant="outlined" onClick={() => setView(sent)}>View</Button>
            {canEdit && <Button variant="ghost" onClick={() => { setSendFor(sent); setSendEmail(sent.sent_to || customerEmail || ''); }}>Resend</Button>}
            {sent.sign_url && <Button variant="ghost" onClick={() => copyLink(sent.sign_url)}>Copy Link</Button>}
          </div>
        </div>
      )}

      {draft && canEdit && (
        <div className="text-sm text-ink mt-2 space-y-1">
          <p><span className="font-semibold text-muted">Draft</span> · {draft.terms_label}</p>
          <div className="flex gap-2 flex-wrap pt-1">
            <Button variant="outlined" onClick={() => openEdit(draft)}>Edit</Button>
            <Button onClick={() => { setSendFor(draft); setSendEmail(customerEmail || ''); }}>Send</Button>
          </div>
        </div>
      )}

      {(Number(bal.open_balance) > 0) && (
        <div className="mt-3 pt-3 border-t border-hairline flex gap-6 text-sm">
          <div><p className="text-xs text-muted">Balance</p><p className="font-semibold text-ink">{formatMoney(bal.open_balance)}</p></div>
          <div><p className="text-xs text-muted">Past due</p><p className={`font-semibold ${Number(bal.late_balance) > 0 ? 'text-red-600' : 'text-ink'}`}>{formatMoney(bal.late_balance || 0)}</p></div>
        </div>
      )}

      {/* Edit draft */}
      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title="Billing Agreement" size="lg"
        footer={<div className="flex gap-2 flex-wrap justify-end">
          <Button variant="ghost-danger" onClick={deleteDraft} disabled={busy}>Delete</Button>
          <Button variant="outlined" onClick={() => saveDraft(false)} disabled={busy}>Save</Button>
          <Button onClick={() => saveDraft(true)} disabled={busy}>Save & Send</Button>
        </div>}>
        {edit && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Select label="Payment terms" value={edit.terms} onChange={e => setEdit({ ...edit, terms: e.target.value })}
                options={[...TERMS.map(d => ({ value: String(d), label: termsLabel(d) })), { value: 'custom', label: 'Custom days' }]} />
              {edit.terms === 'custom'
                ? <Input label="Days" type="number" value={edit.customDays} onChange={e => setEdit({ ...edit, customDays: e.target.value })} />
                : <div />}
            </div>
            <div>
              <p className="block text-[12px] font-medium text-muted mb-1">Payment methods</p>
              <div className="flex flex-wrap gap-2">
                {methods.map(m => {
                  const on = edit.methods.includes(m.key);
                  return (
                    <button key={m.key} type="button"
                      onClick={() => setEdit({ ...edit, methods: on ? edit.methods.filter(k => k !== m.key) : [...edit.methods, m.key] })}
                      className={`min-h-[40px] px-3 rounded-full border text-sm ${on ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'}`}>
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <Input label="Late fee (optional, e.g. 1.5% per month)" value={edit.late_fee} onChange={e => setEdit({ ...edit, late_fee: e.target.value })} />
            <div>
              <p className="block text-[12px] font-medium text-muted mb-1">Agreement text (change anything, or paste your own)</p>
              <textarea value={edit.body} onChange={e => setEdit({ ...edit, body: e.target.value })} rows={14}
                className="w-full rounded-xl border border-hairline bg-card px-3 py-2 text-[16px] text-ink focus:outline-none focus:ring-2 focus:ring-blue" />
              <p className="text-xs text-muted mt-1">These fill in when sent: {(meta?.placeholders || []).join(' ')}</p>
            </div>
          </div>
        )}
      </Modal>

      {/* Send */}
      <Modal isOpen={!!sendFor} onClose={() => setSendFor(null)} title="Send for Signature"
        footer={<div className="flex gap-2 flex-wrap justify-end">
          <Button variant="outlined" onClick={() => send(false)} disabled={busy}>Copy Link Only</Button>
          <Button onClick={() => send(true)} disabled={busy}>Send Email</Button>
        </div>}>
        <p className="text-sm text-muted mb-3">Once sent, the text can't be changed. To change it later, void it and make a new one.</p>
        <Input label="Email" type="email" value={sendEmail} onChange={e => setSendEmail(e.target.value)} />
      </Modal>

      {/* View sent/signed */}
      <Modal isOpen={!!view} onClose={() => setView(null)} title="Billing Agreement" size="lg"
        footer={<div className="flex gap-2 flex-wrap justify-end">
          {canEdit && <Button variant="ghost-danger" onClick={() => setConfirmVoid(view)} disabled={busy}>Void</Button>}
          {view?.sign_url && <a href={view.sign_url} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center justify-center min-h-[44px] px-3 rounded-[11px] border border-hairline text-[15px] font-medium text-pearl-ink">Open Page</a>}
        </div>}>
        {view && (
          <div className="space-y-2">
            <p className="text-sm text-muted">{view.terms_label}{(view.payment_method_labels || []).length ? ` · ${view.payment_method_labels.join(', ')}` : ''}{view.late_fee ? ` · Late fee: ${view.late_fee}` : ''}</p>
            {(view.customer_tax_id || view.company_tax_id) && (
              <p className="text-sm text-muted">{[view.customer_tax_id && `Customer tax ID: ${view.customer_tax_id}`, view.company_tax_id && `Our tax ID: ${view.company_tax_id}`].filter(Boolean).join(' · ')}</p>
            )}
            {view.status === 'signed' && <p className="text-sm text-ink">Signed by {view.signer_name} on {formatDate(view.signed_at)}</p>}
            <pre className="whitespace-pre-wrap font-sans text-sm text-ink bg-background rounded-xl p-3 max-h-[50vh] overflow-auto">{view.preview || view.body}</pre>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!confirmVoid} onClose={() => setConfirmVoid(null)} title="Void this agreement?" size="sm"
        footer={<div className="flex gap-2 justify-end">
          <Button variant="outlined" onClick={() => setConfirmVoid(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => voidAg(confirmVoid)} disabled={busy}>Void</Button>
        </div>}>
        <p className="text-sm text-ink">Its terms and reminders stop. To bill on terms again, make a new agreement.</p>
      </Modal>
    </Card>
  );
}
