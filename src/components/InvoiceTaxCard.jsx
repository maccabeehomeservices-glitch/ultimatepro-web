// David's 77 (tax by job address), invoices: an invoice converted from an estimate inherits the
// estimate's Add tax decision; an invoice made with no estimate gets the same control here. The
// job's city (else the customer's) picks the tax area; a city in no area gets "Set tax rate".
// When tax is on, the server taxes every line by the area rule, including items added later.
import { useState, useEffect } from 'react';
import api, { companyApi } from '../lib/api';
import { Card, Button, Input, Modal } from './ui';
import { useSnackbar } from './ui/Snackbar';
import { useAuth } from '../hooks/useAuth';

// `request` (voice to invoice, 2026-12-14): { action: 'on'|'off', n } runs Add tax / Remove tax once.
export default function InvoiceTaxCard({ invoice, onChanged, request }) {
  const { showSnack } = useSnackbar();
  const { canChangeTax } = useAuth();
  const canTax = canChangeTax();   // David 2026-12-19: "Can add or change tax"; off = read only
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState(null);   // { city, state } when the city is in no area
  const [rate, setRate] = useState('');
  const [areas, setAreas] = useState([]);
  // David 2026-12-14: a rate for this invoice only follows the company labor setting, same as estimates.
  const [companyLabor, setCompanyLabor] = useState(false);
  useEffect(() => { if (lookup && !lookup.city) companyApi.getTaxSettings().then(r => { setAreas(r.data?.rates || []); setCompanyLabor(!!r.data?.labor_taxable); }).catch(() => {}); }, [lookup]);
  const locked = invoice ? ['paid', 'void', 'cancelled'].includes(invoice.status) : true;
  const on = invoice?.tax_enabled === true;
  useEffect(() => {
    if (!request || !invoice || locked || !canTax) return;
    if (request.action === 'on' && !on) addTax();
    if (request.action === 'off' && on) remove();
  }, [request?.n]); // eslint-disable-line
  if (!invoice) return null;

  async function apply(area) {
    await api.put(`/invoices/${invoice.id}/tax`, area
      ? { tax_enabled: true, tax_area_name: area.name, tax_rate: Number(area.rate), tax_labor: !!area.labor_taxable }
      : { tax_enabled: false });
    onChanged?.();
  }
  async function addTax() {
    setBusy(true);
    try {
      const city = invoice.job_city || invoice.cust_city;
      const state = invoice.job_city ? invoice.job_state : invoice.cust_state;
      if (!city) { setLookup({ city: '', state: '' }); return; }
      const r = (await api.get('/company/tax-area', { params: { city, state: state || '' } })).data;
      if (r?.area) { await apply(r.area); showSnack(`Tax added: ${r.area.name} ${r.area.rate}%`, 'success'); }
      else { setLookup({ city, state: state || '' }); setRate(''); }
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not add tax', 'error'); }
    finally { setBusy(false); }
  }
  async function setRateForCity() {
    setBusy(true);
    try {
      const r = (await api.post('/company/tax-areas/quick', { city: lookup.city, state: lookup.state, rate: Number(rate) })).data;
      await apply(r.area);
      setLookup(null);
      showSnack(`${r.area.name} added to your tax areas`, 'success');
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not set the tax rate', 'error'); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await apply(null); showSnack('Tax removed', 'success'); }
    catch (err) { showSnack(err?.response?.data?.error || 'Could not remove tax', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-xs text-muted uppercase font-medium">Tax</p>
          <p className="text-sm text-ink">
            {on ? `${invoice.tax_area_name ? invoice.tax_area_name + ' ' : ''}${Number(invoice.tax_rate)}% on materials${invoice.tax_labor ? ' and labor' : ''}`
              : invoice.tax_enabled === false ? 'No tax on this invoice' : (Number(invoice.tax_total) > 0 ? 'Taxed by line' : 'No tax on this invoice')}
          </p>
        </div>
        {!locked && !canTax && <p className="text-xs text-muted" data-testid="tax-office-only">Set by the office</p>}
        {!locked && canTax && (
          on
            ? <Button variant="outlined" loading={busy} onClick={remove}>Remove tax</Button>
            : <Button variant="outlined" loading={busy} onClick={addTax}>Add tax</Button>
        )}
      </div>
      <Modal isOpen={!!lookup} onClose={() => setLookup(null)} title="Set tax rate">
        {lookup && (
          <div className="space-y-3">
            <p className="text-sm text-ink">{lookup.city ? `${lookup.city}${lookup.state ? `, ${lookup.state}` : ''} is outside your tax areas.` : 'This invoice has no city, so no tax area matches.'}</p>
            {lookup.city && (<>
              <Input label="Tax rate for this city (%)" type="number" value={rate} onChange={e => setRate(e.target.value)} />
              <p className="text-xs text-muted">It applies to this job and is added to Settings, Tax Areas.</p>
            </>)}
            <div className="flex gap-2 justify-end">
              <Button variant="outlined" onClick={() => setLookup(null)}>Cancel</Button>
              {lookup.city && <Button loading={busy} disabled={rate === '' || !(Number(rate) >= 0 && Number(rate) <= 100)} onClick={setRateForCity}>Set tax rate</Button>}
            </div>
            {!lookup.city && (
              <div className="space-y-2">
                {areas.map(a => (
                  <Button key={a.id} variant="outlined" className="w-full justify-between" loading={busy}
                    onClick={async () => { setBusy(true); try { await apply(a); setLookup(null); } finally { setBusy(false); } }}>
                    <span>{a.name}</span><span>{a.rate}%</span>
                  </Button>
                ))}
                <Input label="Or a rate for this invoice only (%)" type="number" value={rate} onChange={e => setRate(e.target.value)} />
                <Button className="w-full" loading={busy} disabled={rate === '' || !(Number(rate) >= 0 && Number(rate) <= 100)}
                  onClick={async () => { setBusy(true); try { await apply({ name: null, rate: Number(rate), labor_taxable: companyLabor }); setLookup(null); } finally { setBusy(false); } }}>Use this rate</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </Card>
  );
}
