import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { UpBack, UpPlus } from '../components/ui/icons';
import { customersApi } from '../lib/api';
import { useGet } from '../hooks/useApi';
import { Button, Input, Card, LoadingSpinner } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';

// David's 112: shown as Private / Company; stored as type residential / commercial.
const CUSTOMER_TYPES = [['Residential', 'Private'], ['Commercial', 'Company']];

export default function CustomerForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const isEdit = Boolean(id);
  const [params] = useSearchParams();

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    customer_type: params.get('type') === 'commercial' ? 'Commercial' : 'Residential',
    contact_name: '',
    tax_id: '',
    notes: '',
  });
  const isCo = form.customer_type === 'Commercial';
  const [extraPhones, setExtraPhones] = useState([]);
  const [extraEmails, setExtraEmails] = useState([]);
  const savedExtras = useRef({ phones: [], emails: [] }); // QA#34: extras already on file (edit)
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const streetInputRef = useRef(null);

  const { data, loading } = useGet(isEdit ? `/customers/${id}` : null, [id]);

  useEffect(() => {
    if (isEdit && data) {
      const c = data.customer || data;
      setForm({
        first_name: c.first_name || '',
        last_name: c.last_name || '',
        phone: c.phone || '',
        email: c.email || '',
        address: c.address || '',
        city: c.city || '',
        state: c.state || '',
        zip: c.zip || '',
        // QA#34: the server's column is `type` ('residential' | 'commercial').
        customer_type: c.type === 'commercial' ? 'Commercial' : 'Residential',
        contact_name: c.contact_name || '',
        tax_id: c.tax_id || '',
        notes: c.notes || '',
      });
      // QA#34: GET /customers/:id returns merged `phones` / `emails` (primary + phone2 +
      // customer_contacts). The extras are everything except the primary fields.
      const extraP = (c.phones || []).filter(p => p && p !== c.phone && p !== c.phone2);
      const extraE = (c.emails || []).filter(e => e && e !== c.email);
      setExtraPhones(extraP);
      setExtraEmails(extraE);
      savedExtras.current = { phones: extraP, emails: extraE };
    }
  }, [isEdit, data]);

  // Google Places autocomplete for street address
  useEffect(() => {
    if (!streetInputRef.current || !window.google?.maps?.places) return;
    const ac = new window.google.maps.places.Autocomplete(
      streetInputRef.current,
      { types: ['address'], componentRestrictions: { country: 'us' } }
    );
    ac.addListener('place_changed', () => {
      const place = ac.getPlace();
      if (!place.address_components) return;
      let street = '', city = '', state = '', zip = '';
      for (const c of place.address_components) {
        const t = c.types;
        if (t.includes('street_number')) street = c.long_name + ' ';
        if (t.includes('route')) street += c.long_name;
        if (t.includes('locality')) city = c.long_name;
        if (t.includes('administrative_area_level_1')) state = c.short_name;
        if (t.includes('postal_code')) zip = c.long_name;
      }
      setForm(prev => ({
        ...prev,
        address: street.trim() || place.formatted_address,
        city, state, zip,
      }));
    });
    return () => window.google?.maps?.event?.clearInstanceListeners(ac);
  }, [!!window.google?.maps?.places]); // eslint-disable-line

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const newErrors = {};
    if (!form.first_name.trim()) newErrors.first_name = isCo ? 'Company name is required' : 'First name is required';
    // QA#117: only a first name is required, same as Android and the server.
    if (Object.keys(newErrors).length) { setErrors(newErrors); return; }

    setSaving(true);
    try {
      const payload = {
        first_name: form.first_name.trim(),
        last_name: isCo ? null : (form.last_name.trim() || null),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        zip: form.zip.trim() || null,
        // QA#34: send `type` (lowercase), the field the server stores. Extra phones/emails
        // are customer_contacts rows, added after save (same flow as Android saveWithContacts).
        type: (form.customer_type || 'Residential').toLowerCase(),
        notes: form.notes.trim() || null,
        ...(isCo || isEdit ? { contact_name: isCo ? (form.contact_name.trim() || null) : null, tax_id: isCo ? (form.tax_id.trim() || null) : null } : {}),
      };
      const addNewExtras = async (customerId) => {
        const known = savedExtras.current;
        const phones = extraPhones.map(v => v.trim()).filter(v => v && !known.phones.includes(v));
        const emails = extraEmails.map(v => v.trim()).filter(v => v && !known.emails.includes(v));
        // A failed extra must not fail the save (the customer already exists; a retry
        // would create a duplicate). Same as Android saveWithContacts: keep going, then warn.
        let failed = 0;
        for (const v of phones) { try { await customersApi.addContact(customerId, 'phone', v, 'mobile'); } catch { failed++; } }
        for (const v of emails) { try { await customersApi.addContact(customerId, 'email', v, 'personal'); } catch { failed++; } }
        if (failed) showSnack(`Saved, but ${failed} extra phone/email could not be added`, 'error');
      };
      if (isEdit) {
        await customersApi.update(id, payload);
        await addNewExtras(id);
        showSnack('Customer updated', 'success');
        navigate(`/customers/${id}`);
      } else {
        const res = await customersApi.create(payload);
        const newId = res.data?.customer?.id || res.data?.id;
        if (newId) await addNewExtras(newId);
        showSnack('Customer created', 'success');
        navigate(`/customers/${res.data?.customer?.id || res.data?.id}`);
      }
    } catch (err) {
      showSnack(err?.response?.data?.error || err?.response?.data?.message || 'Failed to save customer', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && loading) return <LoadingSpinner fullPage />;

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink">{isEdit ? (isCo ? 'Edit Company' : 'Edit Customer') : (isCo ? 'New Company' : 'New Customer')}</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Customer Type chips */}
        <Card>
          <p className="text-xs text-muted font-medium uppercase mb-2">Customer Type</p>
          <div className="flex gap-2 flex-wrap">
            {CUSTOMER_TYPES.map(([type, label]) => (
              <button
                key={type}
                type="button"
                onClick={() => setForm(p => ({ ...p, customer_type: type }))}
                className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors min-h-[44px] ${
                  form.customer_type === type
                    ? 'bg-blue text-white border-blue'
                    : 'bg-card text-ink border-hairline hover:border-blue'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Card>

        {/* Name + Contact */}
        <Card>
          <div className="space-y-4">
            {isCo ? (<>
              <Input label="Company Name" name="first_name" value={form.first_name} onChange={handleChange} placeholder="Acme Facilities LLC" error={errors.first_name} />
              <Input label="Contact Person" name="contact_name" value={form.contact_name} onChange={handleChange} placeholder="Pat Manager" />
            </>) : (
            <div className="grid grid-cols-2 gap-3">
              <Input label="First Name" name="first_name" value={form.first_name} onChange={handleChange} placeholder="John" error={errors.first_name} />
              <Input label="Last Name" name="last_name" value={form.last_name} onChange={handleChange} placeholder="Doe" />
            </div>
            )}

            {/* Primary phone */}
            <Input label="Phone" type="tel" name="phone" value={form.phone} onChange={handleChange} placeholder="+1 (555) 000-0000" error={errors.phone} />

            {/* Extra phones */}
            {extraPhones.map((ph, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    label={`Phone ${i + 2}`}
                    type="tel"
                    value={ph}
                    onChange={e => setExtraPhones(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                    placeholder="+1 (555) 000-0000"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setExtraPhones(prev => prev.filter((_, j) => j !== i))}
                  className="mt-5 p-2 text-muted hover:text-red-500 min-h-[44px]"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
            <Button variant="outlined" type="button" onClick={() => setExtraPhones(p => [...p, ''])}>
              <UpPlus size={14} /> Add Phone
            </Button>

            {/* Primary email */}
            <Input label="Email" type="email" name="email" value={form.email} onChange={handleChange} placeholder="john@example.com" />

            {/* Extra emails */}
            {extraEmails.map((em, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    label={`Email ${i + 2}`}
                    type="email"
                    value={em}
                    onChange={e => setExtraEmails(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                    placeholder="other@example.com"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setExtraEmails(prev => prev.filter((_, j) => j !== i))}
                  className="mt-5 p-2 text-muted hover:text-red-500 min-h-[44px]"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
            <Button variant="outlined" type="button" onClick={() => setExtraEmails(p => [...p, ''])}>
              <UpPlus size={14} /> Add Email
            </Button>
          </div>
        </Card>

        {/* Address */}
        <Card>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">{isCo ? 'HQ / Billing Address' : 'Address'}</label>
              <input
                ref={streetInputRef}
                className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-base focus:outline-none focus:ring-2 focus:ring-blue"
                placeholder="Start typing address..."
                value={form.address}
                onChange={e => setForm(prev => ({ ...prev, address: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Input label="City" name="city" value={form.city} onChange={handleChange} placeholder="Tampa" className="col-span-1" />
              <Input label="State" name="state" value={form.state} onChange={handleChange} placeholder="FL" />
              <Input label="Zip" name="zip" value={form.zip} onChange={handleChange} placeholder="33601" />
            </div>
            {isCo && <Input label="Tax ID" name="tax_id" value={form.tax_id} onChange={handleChange} placeholder="EIN or state tax number" />}
          </div>
        </Card>

        {/* Notes */}
        <Card>
          <p className="text-xs text-muted font-medium uppercase mb-2">Notes</p>
          <textarea
            name="notes"
            value={form.notes}
            onChange={handleChange}
            rows={4}
            placeholder="Customer notes..."
            className="w-full text-sm text-ink resize-none focus:outline-none bg-transparent placeholder-muted"
          />
        </Card>

        <div className="flex gap-3 pb-4">
          <Button type="button" variant="outlined" onClick={() => navigate(-1)} className="flex-1">Cancel</Button>
          <Button type="submit" loading={saving} disabled={saving} className="flex-1">
            {isEdit ? 'Save Changes' : 'Create Customer'}
          </Button>
        </div>
      </form>
    </div>
  );
}
