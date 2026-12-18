import { useState, useEffect, useRef } from 'react';
import ModeToggle from '../components/ModeToggle';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { X, UserCheck, Mic, Check } from 'lucide-react';
import { UpBack, UpPlus, UpPasteTicket } from '../components/ui/icons';
import api, { jobsApi, customersApi, sourcesApi, companyApi, rosterTechsApi, formatMoney } from '../lib/api';
import { formatInJobZone } from '../lib/timezone';
import { useGet } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { Button, Input, Card, Modal, LoadingSpinner, Badge } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import QuickCreateCustomerModal from '../components/QuickCreateCustomerModal';
import AddLocationModal from '../components/AddLocationModal';
import DateField from '../components/ui/DateField';
import MicButton, { addOnTop, speechSupported } from '../components/MicButton';
import useUnsavedWarning from '../hooks/useUnsavedWarning';

// P3.8: job-type chips come from GET /company/job-types (the company's editable set,
// tracked by `key` = the stored jobs.type value). This fallback is used only if that
// fetch fails (offline / first paint).
const FALLBACK_JOB_TYPES = [
  { key: 'service', label: 'Service' }, { key: 'installation', label: 'Installation' },
  { key: 'maintenance', label: 'Maintenance' }, { key: 'inspection', label: 'Inspection' },
  { key: 'repair', label: 'Repair' }, { key: 'emergency', label: 'Emergency' },
];

const STATE_ABBR = {
  'alabama':'AL','alaska':'AK','arizona':'AZ','arkansas':'AR',
  'california':'CA','colorado':'CO','connecticut':'CT',
  'delaware':'DE','florida':'FL','georgia':'GA','hawaii':'HI',
  'idaho':'ID','illinois':'IL','indiana':'IN','iowa':'IA',
  'kansas':'KS','kentucky':'KY','louisiana':'LA','maine':'ME',
  'maryland':'MD','massachusetts':'MA','michigan':'MI',
  'minnesota':'MN','mississippi':'MS','missouri':'MO',
  'montana':'MT','nebraska':'NE','nevada':'NV',
  'new hampshire':'NH','new jersey':'NJ','new mexico':'NM',
  'new york':'NY','north carolina':'NC','north dakota':'ND',
  'ohio':'OH','oklahoma':'OK','oregon':'OR','pennsylvania':'PA',
  'rhode island':'RI','south carolina':'SC','south dakota':'SD',
  'tennessee':'TN','texas':'TX','utah':'UT','vermont':'VT',
  'virginia':'VA','washington':'WA','west virginia':'WV',
  'wisconsin':'WI','wyoming':'WY','district of columbia':'DC',
};

function toStateAbbr(val) {
  if (!val) return val;
  const trimmed = val.trim();
  if (trimmed.length <= 2) return trimmed.toUpperCase();
  return STATE_ABBR[trimmed.toLowerCase()] || trimmed;
}

function formatDisplayDate(iso) {
  if (!iso) return '';
  try {
    const [y, m, d] = iso.split('-');
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${months[parseInt(m,10)-1]} ${parseInt(d,10)}, ${y}`;
  } catch { return iso; }
}

function formatDisplayTime(hhmm) {
  if (!hhmm) return '';
  try {
    const [h, mn] = hhmm.split(':').map(Number);
    const ap = h < 12 ? 'AM' : 'PM';
    const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${h12}:${String(mn).padStart(2,'0')} ${ap}`;
  } catch { return hhmm; }
}

// Format raw phone digits as a customer display name so the customer pill
// shows useful info (e.g. "(757) 555-1212") instead of a literal "Customer"
// placeholder when AI extracts a phone but no name. Backend customers POST
// requires non-empty first_name.
function formatPhoneAsName(phoneStr) {
  if (!phoneStr) return '';
  const digits = String(phoneStr).replace(/\D/g, '');
  if (digits.length === 10) return `(${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits[0] === '1') return `+1 (${digits.slice(1,4)}) ${digits.slice(4,7)}-${digits.slice(7)}`;
  return digits;
}

function fallbackCustomerName(phoneStr) {
  return formatPhoneAsName(phoneStr) || 'New customer';
}

function SectionLabel({ children }) {
  return <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2">{children}</p>;
}

// Assignment category tabs
const ASSIGN_CATS = [
  { id: 'self',    label: 'Self' },
  { id: 'team',    label: 'Team' },
  { id: 'roster',  label: 'Roster' },
  { id: 'partner', label: 'Partner' },
  // David's 84: offer the job by the Ailot Auto dispatch list; Save starts the offers.
  { id: 'auto',    label: 'Auto dispatch' },
];

export default function JobForm() {
  useUnsavedWarning();   // David's 81c: warn before leaving with unsaved changes
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showSnack } = useSnackbar();
  const { user, canDo } = useAuth();
  // David 2026-12-17: picking the tech is the "Can assign techs" switch (server enforced).
  const canAssign = canDo('assign_techs');
  const isEdit = Boolean(id);

  // ── form fields ────────────────────────────────────────────────────────────
  const [form, setForm] = useState({
    notes: '',
    customer_id: '', customer_name: '',
    address: '', city: '', state: '', zip: '',
    scheduled_date: '', scheduled_time: '', scheduled_end_time: '',
    // assignment
    assign_cat: 'self',        // 'self' | 'team' | 'roster' | 'partner'
    assigned_tech_id: '',      // team member (app user)
    assigned_roster_tech_id: '', // roster tech
    assigned_partner_company_id: '', // network partner
    // notifications
    notify_sms: true,
    notify_email: false,
    notify_push: true,
    // source (unified)
    source_option: 'company',  // 'company' | contact id | channel id
    // type
    job_type: 'service',
  });

  // ── customer search ────────────────────────────────────────────────────────
  const [customerSearch, setCustomerSearch]       = useState('');
  const [customerResults, setCustomerResults]     = useState([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedCustomer, setSelectedCustomer]   = useState(null);
  // QA#68: a NEW customer from a pasted ticket is only staged here and created at Save (same as
  // Android createJobWithCustomer), so an abandoned form never leaves an orphan customer.
  const [pendingCustomer, setPendingCustomer]     = useState(null);
  const [showQuickCreate, setShowQuickCreate]     = useState(false);
  const [quickCreatePrefill, setQuickCreatePrefill] = useState({});
  // David's 112: Private (person) or Company (business account with service locations)
  const [custMode, setCustMode]                   = useState('private');
  const [locations, setLocations]                 = useState([]);
  const [origLocId, setOrigLocId]                 = useState('');
  const [showAddLoc, setShowAddLoc]               = useState(false);
  const [extraPhones, setExtraPhones]             = useState([]);
  const [extraEmails, setExtraEmails]             = useState([]);
  const [jobTypes, setJobTypes]                   = useState(FALLBACK_JOB_TYPES); // P3.8: company's job-type set

  // ── modals / state ─────────────────────────────────────────────────────────
  const [saving, setSaving]                       = useState(false);
  const [sendAfterSave, setSendAfterSave]         = useState(false);
  const [fieldErrors, setFieldErrors]             = useState({});
  const [pasteModal, setPasteModal]               = useState(false);
  const [pasteText, setPasteText]                 = useState('');
  const [pasteLoading, setPasteLoading]           = useState(false);
  const [pasteError, setPasteError]               = useState(null);
  // Returning Customer Found (Android DuplicateCustomerSheet parity): the pending match stays
  // until the user picks an option; closing only hides it, and Save opens it again.
  const [duplicateModal, setDuplicateModal]       = useState(null);
  const [dupOpen, setDupOpen]                     = useState(false);
  const [dupStep, setDupStep]                     = useState(null);   // null | 'go_back' | 'follow_up'
  const [dupJobId, setDupJobId]                   = useState(null);
  const dupSendMode                               = useRef(false);
  // Voice to job: the same Paste Ticket box and route, filled by speaking (browser speech to text).
  const [pasteVoice, setPasteVoice]               = useState(false);
  const [listening, setListening]                 = useState(false);

  // ── source data ────────────────────────────────────────────────────────────
  const [companyName, setCompanyName]             = useState('My Company');
  const [sourceContacts, setSourceContacts]       = useState([]);
  const [adChannels, setAdChannels]               = useState([]);

  // ── refs ───────────────────────────────────────────────────────────────────
  const searchTO             = useRef(null);
  const streetInputRef       = useRef(null);
  const customerDropdownRef  = useRef(null);

  // ── remote data ────────────────────────────────────────────────────────────
  const { data: jobData, loading: jobLoading } = useGet(isEdit ? `/jobs/${id}` : null, [id]);
  // David's 110: a business account with a past-due balance gets a warning (it does not block the job).
  const [lateWarn, setLateWarn] = useState(null);
  useEffect(() => {
    setLateWarn(null);
    if (isEdit || !form.customer_id) return;
    let off = false;
    api.get(`/billing-agreements/customer/${form.customer_id}`).then(r => {
      const b = r.data?.balance || {};
      if (!off && r.data?.active && Number(b.late_balance) > 0) setLateWarn(b);
    }).catch(() => {});
    return () => { off = true; };
  }, [form.customer_id, isEdit]);
  const { data: techsData }   = useGet('/users/technicians');
  const { data: rosterData }  = useGet('/roster-techs');
  const { data: partnersData } = useGet('/network/connections');

  const teamMembers  = techsData?.technicians   || techsData || [];
  const rosterTechs  = rosterData?.technicians  || rosterData || [];
  const partners     = partnersData?.connections || partnersData?.partners || partnersData || [];

  // ── load company name + sources on mount ──────────────────────────────────
  useEffect(() => {
    companyApi.get().then(r => {
      const name = r.data?.company?.name || r.data?.name || 'My Company';
      setCompanyName(name);
    }).catch(() => {});
    // P3.8: job-type chips from the company's editable set.
    companyApi.getJobTypes().then(r => {
      const list = Array.isArray(r.data) ? r.data : [];
      if (list.length) setJobTypes(list);
    }).catch(() => {});
    sourcesApi.getContacts().then(r => setSourceContacts(r.data?.contacts || r.data || [])).catch(() => {});
    sourcesApi.getChannels().then(r => setAdChannels(r.data?.channels || r.data || [])).catch(() => {});
  }, []);

  // ── pre-fill from ?date= query param ──────────────────────────────────────
  useEffect(() => {
    if (isEdit) return;
    const p = new URLSearchParams(location.search);
    const presetDate = p.get('date');
    if (presetDate) setForm(prev => ({ ...prev, scheduled_date: presetDate }));
  }, []);

  // ── pre-fill from location state ──────────────────────────────────────────
  useEffect(() => {
    const parsed = location.state?.parsedData;
    if (parsed && !isEdit) {
      setForm(prev => ({
        ...prev,
        notes: [parsed.job_description, parsed.leftover_notes].filter(Boolean).join('\n\n') || prev.notes,
        address: parsed.address || parsed.service_address || prev.address,
        city: parsed.city || prev.city,
        state: toStateAbbr(parsed.state) || prev.state,
        zip: parsed.zip || prev.zip,
        job_type: parsed.type || parsed.job_type || prev.job_type,
        scheduled_date: parsed.scheduled_date ? parsed.scheduled_date.slice(0,10)
          : parsed.scheduled_start ? parsed.scheduled_start.slice(0,10) : prev.scheduled_date,
        scheduled_time: parsed.scheduled_time
          || (parsed.scheduled_start ? parsed.scheduled_start.slice(11,16) : '')
          || prev.scheduled_time,
        scheduled_end_time: parsed.scheduled_end_time || prev.scheduled_end_time,
      }));
      const phones = parsed.phone_numbers || (parsed.phone ? [parsed.phone] : []);
      if (phones.length > 0) setExtraPhones(phones.slice(0,3));
      const ec = parsed.existing_customer;
      const parsedPhone = (parsed.phone || parsed.phone_numbers?.[0] || '').replace(/\D/g, '');
      const parsedName = (parsed.customer_name||'').trim();
      // Android parity: ANY match (phone or name, pasted or spoken) opens Returning Customer Found.
      if (parsed.existing_customer_id && ec) {
        openDuplicate({ matched: ec, recentJobs: parsed.existing_jobs || [], parsedName, parsedPhone, parsed });
      } else if (parsedName || parsedPhone) {
        const parts = parsedName.split(' ');
        stageNewCustomer({
          first_name: parts[0] || fallbackCustomerName(parsedPhone),
          last_name: parts.slice(1).join(' ') || '',
          phone: parsedPhone || null,
          phone2: (parsed.phone_numbers?.[1] || '').replace(/\D/g,'') || null,  // P2.35: 2nd phone → phone2, not notes
          email: parsed.email || null,
          type: 'residential',
        });
      }
    }
    const preCustomer = location.state?.customer;
    if (preCustomer && !isEdit) {
      setForm(prev => ({ ...prev, customer_id: preCustomer.id||'', customer_name: preCustomer.name||'' }));
      setCustomerSearch(preCustomer.name||'');
      // 112: load the full customer so a business account opens in Company mode with its sites
      if (preCustomer.id) customersApi.get(preCustomer.id).then(r => { const c = r.data?.customer || r.data; if (c?.id) selectCustomer(c); }).catch(() => {});
    }
  }, []); // eslint-disable-line

  // ── Google Places autocomplete ────────────────────────────────────────────
  useEffect(() => {
    if (!streetInputRef.current || !window.google?.maps?.places) return;
    const ac = new window.google.maps.places.Autocomplete(
      streetInputRef.current,
      { types: ['address'], componentRestrictions: { country: 'us' }, fields: ['address_components', 'geometry', 'formatted_address'] }
    );
    ac.addListener('place_changed', () => {
      const place = ac.getPlace();
      if (!place.address_components) return;
      let street = '', city = '', state = '', zip = '';
      for (const c of place.address_components) {
        const t = c.types;
        if (t.includes('street_number')) street = c.long_name + ' ';
        if (t.includes('route'))         street += c.long_name;
        if (t.includes('locality'))      city = c.long_name;
        if (t.includes('administrative_area_level_1')) state = c.short_name;
        if (t.includes('postal_code'))   zip = c.long_name;
      }
      // Capture coords so the backend can resolve the job's timezone immediately (TZ 2/3).
      const loc = place.geometry?.location;
      setForm(prev => ({
        ...prev,
        address: street.trim() || place.formatted_address,
        city, state: toStateAbbr(state), zip,
        lat: loc ? loc.lat() : prev.lat,
        lng: loc ? loc.lng() : prev.lng,
      }));
    });
    return () => window.google?.maps?.event?.clearInstanceListeners(ac);
  }, [!!window.google?.maps?.places]); // eslint-disable-line

  // ── load existing job for edit ─────────────────────────────────────────────
  useEffect(() => {
    if (!isEdit || !jobData) return;
    const j = jobData.job || jobData;
    // Show the job-zone wall-clock so editing doesn't shift the time (TZ 2/3).
    const sDate = j.scheduled_date ? j.scheduled_date.slice(0,10)
      : j.scheduled_start ? formatInJobZone(j.scheduled_start, j, 'yyyy-MM-dd') : '';
    const sTime = j.scheduled_time || (j.scheduled_start ? formatInJobZone(j.scheduled_start, j, 'HH:mm') : '');
    // P2.19: prefill the arrival-window "to" time (job-zone) only if it differs from start.
    const sEndTime = (j.scheduled_end && j.scheduled_end !== j.scheduled_start)
      ? formatInJobZone(j.scheduled_end, j, 'HH:mm') : '';

    let assign_cat = 'self', assigned_tech_id = '', assigned_roster_tech_id = '', assigned_partner_company_id = '';
    if (j.assigned_roster_tech_id) { assign_cat = 'roster'; assigned_roster_tech_id = j.assigned_roster_tech_id; }
    else if (j.assigned_to) { assign_cat = 'team'; assigned_tech_id = j.assigned_to; }

    // determine source_option
    let source_option = 'company';
    if (j.job_source_id) source_option = j.job_source_id;
    else if (j.ad_channel_id) source_option = j.ad_channel_id;

    setForm({
      notes: j.notes || j.description || '',
      customer_id: j.customer_id || '',
      customer_name: j.customer_name || j.customer?.name || '',
      address: j.address || '',
      city: j.city || '', state: j.state || '', zip: j.zip || '',
      scheduled_date: sDate, scheduled_time: sTime, scheduled_end_time: sEndTime,
      assign_cat, assigned_tech_id, assigned_roster_tech_id, assigned_partner_company_id,
      notify_sms: true, notify_email: false, notify_push: true,
      source_option,
      job_type: j.type || 'service',  // P3.8: the stored key highlights the matching chip
    });
    setCustomerSearch(j.customer_name || j.customer?.name || '');
    if (j.cust_type === 'commercial' && j.customer_id) {
      setCustMode('company');
      setOrigLocId(j.service_location_id || '');
      loadLocations(j.customer_id, j.service_location_id || '');
    }
  }, [isEdit, jobData]);

  // ── outside-click closes customer dropdown ────────────────────────────────
  useEffect(() => {
    function onMouseDown(e) {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target))
        setShowCustomerDropdown(false);
    }
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Pre-fill paste textarea from clipboard when modal opens (desktop convenience).
  // Mobile / permission-denied silently no-ops, user pastes manually.
  useEffect(() => {
    if (pasteModal && !pasteVoice) {
      navigator.clipboard?.readText?.()
        .then(text => { if (text) setPasteText(text); })
        .catch(() => {});
    }
  }, [pasteModal]);

  // ── customer input ─────────────────────────────────────────────────────────
  function handleCustomerInput(e) {
    const val = e.target.value;
    setCustomerSearch(val);
    setSelectedCustomer(null);
    setForm(prev => ({ ...prev, customer_name: val, customer_id: '' }));
    if (fieldErrors.customer_id) setFieldErrors(prev => ({ ...prev, customer_id: '' }));
    clearTimeout(searchTO.current);
    if (val.length > 1) {
      searchTO.current = setTimeout(async () => {
        try {
          const res = await customersApi.list({ search: val, limit: 6, ...(custMode === 'company' ? { type: 'commercial' } : {}) });
          setCustomerResults(res.data?.customers || res.data || []);
          setShowCustomerDropdown(true);
        } catch { setCustomerResults([]); }
      }, 300);
    } else {
      setCustomerResults([]);
      setShowCustomerDropdown(false);
    }
  }

  function selectCustomer(customer) {
    const name = `${customer.first_name||''} ${customer.last_name||''}`.trim() || customer.name || '';
    setPendingCustomer(null);
    setSelectedCustomer(customer);
    setForm(prev => ({
      ...prev,
      customer_id: customer.id || customer._id,
      customer_name: name,
      address: prev.address || customer.address || '',
      city:    prev.city    || customer.city    || '',
      state:   prev.state   || customer.state   || '',
      zip:     prev.zip     || customer.zip     || '',
    }));
    setCustomerSearch(name);
    setShowCustomerDropdown(false);
    setFieldErrors(prev => ({ ...prev, customer_id: '' }));
    if (customer.type === 'commercial') {
      setCustMode('company');
      // HQ is preselected when the job address is empty or already the HQ address.
      const useHq = !form.address || form.address === (customer.address || '');
      loadLocations(customer.id || customer._id, useHq ? 'hq' : '');
    } else { setLocations([]); setForm(prev => ({ ...prev, service_location_id: '' })); }
  }

  async function loadLocations(custId, pick) {
    try {
      const r = await customersApi.locations(custId);
      const list = r.data?.locations || [];
      setLocations(list);
      if (pick !== undefined) setForm(prev => ({ ...prev, service_location_id: pick }));
      return list;
    } catch { setLocations([]); return []; }
  }

  function pickLocation(locId, list = locations) {
    if (locId === '__add') { setShowAddLoc(true); return; }
    const loc = (list || []).find(l => l.id === locId);
    setForm(prev => ({
      ...prev, service_location_id: locId,
      ...(loc ? { address: loc.address || '', city: loc.city || '', state: loc.state || '', zip: loc.zip || '', lat: null, lng: null } : {}),
    }));
  }

  function clearCustomer() {
    setSelectedCustomer(null); setPendingCustomer(null); setLocations([]);
    setForm(prev => ({ ...prev, customer_id: '', customer_name: '', service_location_id: '' }));
    setCustomerSearch('');
  }

  function switchMode(mode) {
    if (mode === custMode) return;
    setCustMode(mode);
    const isCo = selectedCustomer?.type === 'commercial';
    if (selectedCustomer && (mode === 'company') !== isCo) clearCustomer();
    setCustomerResults([]); setShowCustomerDropdown(false);
  }

  // QA#68: show a parsed new customer as selected without creating it yet.
  function stageNewCustomer(data) {
    const name = `${data.first_name||''} ${data.last_name||''}`.trim();
    setPendingCustomer(data);
    setSelectedCustomer({ ...data, _pending: true });
    setForm(prev => ({ ...prev, customer_id: '', customer_name: name }));
    setCustomerSearch(name);
    setShowCustomerDropdown(false);
    setFieldErrors(prev => ({ ...prev, customer_id: '' }));
  }

  function onCustomerCreated(customer) {
    setShowQuickCreate(false);
    selectCustomer(customer);
  }

  // ── resolve customer from parsed ticket ────────────────────────────────────
  async function resolveCustomer(p) {
    const parsedPhone = (p.phone || p.phone_numbers?.[0] || '').replace(/\D/g,'');
    // P2.35: carry the 2nd parsed phone into the new customer's phone2 so it lands
    // in the phone section (not notes) and shows on the job detail.
    const secondPhone = (p.phone_numbers?.[1] || '').replace(/\D/g,'') || null;
    const parsedName  = (p.customer_name || '').trim();
    const parts       = parsedName.split(' ');
    const firstName   = parts[0] || '';
    const lastName    = parts.slice(1).join(' ') || '';

    // P2.1l Part B: the backend's match_type gates auto-attach — never re-derive it here.
    //   'phone' → strong match → attach silently.
    //   'name'  → name-only (even name+address, no phone) → NEVER silently attach; surface
    //             the duplicate-choice modal (defaults to Create New).
    // Any candidate with a non-phone/unknown match_type is treated as 'name' (safer).
    // Android parity: any backend match (phone or name) → the Returning Customer Found choice.
    if (p.existing_customer_id && p.existing_customer) {
      const ec = p.existing_customer;
      const ecName = `${ec.first_name} ${ec.last_name||''}`.trim();
      return { customer: ec, action: 'matched', recentJobs: p.existing_jobs || [], message: `Returning customer: ${ecName}` };
    }

    if (parsedPhone || parsedName) {
      try {
        const res = await customersApi.list({ search: parsedPhone || parsedName, limit: 5 });
        const results = res.data?.customers || res.data || [];
        if (parsedPhone && results.length > 0) {
          const phoneMatch = results.find(c =>
            (c.phone||'').replace(/\D/g,'').endsWith(parsedPhone) ||
            parsedPhone.endsWith((c.phone||'').replace(/\D/g,''))
          );
          if (phoneMatch)
            return { customer: phoneMatch, action: 'matched', message: `Matched: ${`${phoneMatch.first_name} ${phoneMatch.last_name||''}`.trim()}` };
        }
      } catch {}
    }

    if (firstName || parsedPhone) {
      try {
        const fallbackName = fallbackCustomerName(parsedPhone);
        const staged = {
          first_name: firstName || fallbackName,
          last_name: lastName || '',
          phone: parsedPhone || null,
          phone2: secondPhone,
          email: p.email || null,
          type: 'residential',
        };
        const displayName = `${firstName} ${lastName}`.trim() || fallbackName;
        return { customer: staged, action: 'staged', message: `New customer: ${displayName} (saved with the job)` };
      } catch {}
    }

    if (parsedName || parsedPhone) {
      const staged = { first_name: parsedName || 'Walk-in', last_name: '',
        phone: parsedPhone || null, phone2: secondPhone, type: 'residential' };
      return { customer: staged, action: 'staged', message: parsedName ? `Customer: ${parsedName} (saved with the job)` : 'Walk-in customer (saved with the job)' };
    }

    return { customer: null, action: 'failed', message: parsedName ? `Could not save customer "${parsedName}" — added to notes` : null };
  }

  async function applyParsedData(p) {
    setForm(prev => ({
      ...prev,
      notes: [p.job_description, p.leftover_notes].filter(Boolean).join('\n\n') || prev.notes,
      address: p.address || p.service_address || prev.address,
      city:    p.city    || prev.city,
      state:   toStateAbbr(p.state) || prev.state,
      zip:     p.zip     || prev.zip,
      job_type: p.type || p.job_type || prev.job_type,
      scheduled_date: p.scheduled_date ? p.scheduled_date.slice(0,10)
        : p.scheduled_start ? p.scheduled_start.slice(0,10) : prev.scheduled_date,
      scheduled_time: p.scheduled_time || (p.scheduled_start ? p.scheduled_start.slice(11,16) : '') || prev.scheduled_time,
      scheduled_end_time: p.scheduled_end_time || prev.scheduled_end_time,
    }));
    const phones = p.phone_numbers || (p.phone ? [p.phone] : []);
    if (phones.length > 0) setExtraPhones(phones.slice(0,3));

    const result = await resolveCustomer(p);
    if (result.action === 'matched' && result.customer) {
      openDuplicate({
        matched: result.customer,
        recentJobs: result.recentJobs || [],
        parsedName: p.customer_name || '',
        parsedPhone: (p.phone || p.phone_numbers?.[0] || '').replace(/\D/g, ''),
        parsed: p,
      });
      return;
    }
    if (result.action === 'staged' && result.customer) {
      stageNewCustomer(result.customer);
    } else if (result.customer) {
      selectCustomer(result.customer);
    } else {
      const customerInfo = [p.customer_name, p.phone, p.email].filter(Boolean).join(' | ');
      if (customerInfo) {
        setForm(prev => ({
          ...prev,
          notes: prev.notes ? `CUSTOMER: ${customerInfo}\n\n${prev.notes}` : `CUSTOMER: ${customerInfo}`,
        }));
      }
    }
    if (result.message) showSnack(result.message, result.action === 'failed' ? 'error' : 'success');
    else showSnack('Ticket parsed!', 'success');
  }

  // ── Returning Customer Found (Android DuplicateCustomerSheet parity) ─────────
  // The PARSED name/phone (never the matched customer's) is the new customer for Create New.
  // QA#68: keep phone2 / email (address comes from the form at Save), same as Android.
  function parsedCustomerOf(dm) {
    const parts = (dm.parsedName || '').trim().split(' ');
    const pp = dm.parsed || {};
    return {
      first_name: parts[0] || fallbackCustomerName(dm.parsedPhone),
      last_name: parts.slice(1).join(' ') || '',
      phone: dm.parsedPhone || null,
      phone2: (pp.phone_numbers?.[1] || '').replace(/\D/g, '') || null,
      email: pp.email || null,
      type: 'residential',
    };
  }

  function openDuplicate(dm) {
    // The form shows the parsed name until a choice is made (Android keeps custName filled).
    stageNewCustomer(parsedCustomerOf(dm));
    setDuplicateModal(dm);
    setDupStep(null);
    setDupJobId(null);
    dupSendMode.current = false;
    setDupOpen(true);
  }

  // Returning / Go-Back / Follow-Up: attach the matched customer, prefix the notes, and SAVE now.
  function pickExisting(prefix, linkedJobId = null) {
    const dm = duplicateModal;
    if (!dm) return;
    const send = dupSendMode.current;
    setDupOpen(false);
    setDuplicateModal(null);
    selectCustomer(dm.matched);
    setForm(prev => ({ ...prev, notes: prev.notes?.trim() ? `${prefix}\n\n${prev.notes}` : prefix }));
    handleSubmit(null, send, {
      customer_id: dm.matched.id || dm.matched._id,
      notesPrefix: prefix,
      linked_job_id: linkedJobId,
    });
  }

  // Create New Customer: a brand-new customer from the parsed fields, saved with the job now.
  function pickCreateNew() {
    const dm = duplicateModal;
    if (!dm) return;
    const send = dupSendMode.current;
    const staged = parsedCustomerOf(dm);
    setDupOpen(false);
    setDuplicateModal(null);
    stageNewCustomer(staged);
    handleSubmit(null, send, { newCustomer: staged });
  }

  // Cancel — Clear All Fields: dismiss and start over (Android onCancel).
  function cancelAndClear() {
    dupSendMode.current = false;
    setDupOpen(false);
    setDuplicateModal(null);
    setPendingCustomer(null);
    setSelectedCustomer(null);
    setCustomerSearch('');
    setExtraPhones([]);
    setExtraEmails([]);
    setForm(prev => ({
      ...prev,
      notes: '', customer_id: '', customer_name: '',
      address: '', city: '', state: '', zip: '', lat: null, lng: null,
      scheduled_date: '', scheduled_time: '', scheduled_end_time: '',
      source_option: 'company',
    }));
  }

  async function handleParseTicket() {
    if (!pasteText.trim()) return;
    setPasteLoading(true);
    setPasteError(null);
    try {
      const res = await jobsApi.parseTicket(pasteText);
      const p = res.data?.job || res.data || {};
      const phoneList = Array.isArray(p.phone_numbers) ? p.phone_numbers : [];
      const hasAnyData =
        ['job_title', 'job_description', 'leftover_notes', 'customer_name', 'phone', 'email', 'address', 'city']
          .some(k => p[k] !== null && p[k] !== undefined && String(p[k]).trim() !== '')
        || phoneList.some(ph => ph && String(ph).trim() !== '');
      if (!hasAnyData) {
        setPasteError("Couldn't extract any job details from the text. Please paste a clearer ticket.");
        return;
      }
      setPasteModal(false);
      setPasteText('');
      await applyParsedData(p);
    } catch (err) {
      setPasteError(err?.response?.data?.error || 'Failed to parse ticket');
    } finally { setPasteLoading(false); }
  }

  function handlePasteFromClipboard() {
    setPasteText('');
    setPasteError(null);
    setPasteVoice(false);
    setPasteModal(true);
  }

  function handleVoiceJob() {
    setPasteText('');
    setPasteError(null);
    setPasteVoice(true);
    setPasteModal(true);
  }

  // ── build payload for job create/update ───────────────────────────────────
  function buildPayload(sendToTech = false) {
    // Path B (TZ 2/3): send the raw wall-clock + coords; the backend resolves the job's
    // zone and converts to a UTC instant. No client-side UTC conversion.
    const scheduled_local = form.scheduled_date
      ? `${form.scheduled_date}T${form.scheduled_time || '12:00'}`
      : null;
    // P2.19: arrival-window end — only when both a start time and a "to" time are set.
    const scheduled_end_local = (form.scheduled_date && form.scheduled_time && form.scheduled_end_time)
      ? `${form.scheduled_date}T${form.scheduled_end_time}`
      : null;

    // Resolve assignment
    let assigned_to = null;
    let assigned_roster_tech_id = null;
    if (form.assign_cat === 'self')   assigned_to = user?.id || null;
    if (form.assign_cat === 'team')   assigned_to = form.assigned_tech_id || null;
    if (form.assign_cat === 'roster') assigned_roster_tech_id = form.assigned_roster_tech_id || null;

    // Resolve source
    let source_type = null, job_source_id = null, ad_channel_id = null;
    if (form.source_option === 'company') {
      source_type = 'own_company';
    } else {
      const contact = sourceContacts.find(c => c.id === form.source_option || c._id === form.source_option);
      const channel = adChannels.find(c => c.id === form.source_option || c._id === form.source_option);
      if (contact)      { source_type = 'external_contact'; job_source_id = form.source_option; }
      else if (channel) { source_type = 'own_company';      ad_channel_id = form.source_option; }
    }

    const type = (form.job_type || '').trim().toLowerCase() || null;  // P3.8: form.job_type is the key

    return {
      customer_id: form.customer_id || null,
      // 112: send the site only when picked (new job) or changed (edit; null = unlinked because the address was typed by hand)
      ...(!isEdit
        ? (form.service_location_id ? { service_location_id: form.service_location_id } : {})
        : (form.service_location_id !== origLocId ? { service_location_id: form.service_location_id || null } : {})),
      type,
      notes: form.notes?.trim() || null,
      address: form.address?.trim() || null,
      city:    form.city?.trim()    || null,
      state:   toStateAbbr(form.state?.trim()) || null,
      zip:     form.zip?.trim()     || null,
      scheduled_local,
      scheduled_end_local,
      lat: form.lat ?? null,
      lng: form.lng ?? null,
      assigned_to,
      assigned_roster_tech_id,
      ...(form.assign_cat === 'auto' ? { auto_dispatch: true } : {}),
      // David's 84: a Paste Ticket job counts as a new job from a ticket for Auto dispatch.
      ...(!id && location.state?.parsedData ? { from_paste: true } : {}),
      source_type,
      job_source_id,
      ad_channel_id,
      ...(sendToTech ? {
        notify_sms:   form.notify_sms,
        notify_email: form.notify_email,
        notify_push:  form.notify_push,
      } : {}),
    };
  }

  // ── notify tech after save ────────────────────────────────────────────────
  // F3: Save & Send notifies the assigned TECH (mirror Android's notify-tech), not the
  // customer "on the way" dispatch. The customer en-route SMS stays at Job Detail's
  // dispatch/arrived actions, where it belongs — not at job creation.
  async function notifyTech(jobId) {
    if (form.assign_cat === 'self') return;
    // QA#100: backend notify-tech accepts 'sms' | 'email' | 'both' (P2.36); same as Android.
    const method = form.notify_sms && form.notify_email ? 'both'
      : form.notify_sms ? 'sms' : (form.notify_email ? 'email' : null);
    if (!method) return;
    const techId = form.assigned_roster_tech_id || form.assigned_tech_id || null;
    try { await rosterTechsApi.notifyTech(jobId, techId, method); } catch {}
  }

  // ── submit ─────────────────────────────────────────────────────────────────
  // `ov` comes only from the Returning Customer Found choices (the state updates they make
  // are not visible yet in this call): customer_id | newCustomer, notesPrefix, linked_job_id.
  async function handleSubmit(e, sendMode = false, ov = null) {
    if (e) e.preventDefault();
    // Android doSave: while a match is unresolved, Save opens the choice again (keeps Save & Send).
    if (!isEdit && !ov && duplicateModal) {
      dupSendMode.current = sendMode;
      setDupStep(null);
      setDupJobId(null);
      setDupOpen(true);
      return;
    }
    if (!ov && !form.customer_id && !pendingCustomer) { setFieldErrors({ customer_id: 'Customer is required' }); return; }

    setSaving(true);
    setSendAfterSave(sendMode);
    try {
      const payload = buildPayload(sendMode);
      if (ov?.customer_id) payload.customer_id = ov.customer_id;
      if (ov?.newCustomer) payload.customer_id = null;
      if (ov?.notesPrefix) payload.notes = payload.notes ? `${ov.notesPrefix}\n\n${payload.notes}` : ov.notesPrefix;
      if (ov?.linked_job_id) payload.linked_job_id = ov.linked_job_id;
      const staged = ov?.newCustomer || pendingCustomer;
      // QA#68: create the staged new customer now, with the job's address (Android parity).
      if (!payload.customer_id && staged && !isEdit) {
        const cRes = await customersApi.create({
          ...staged,
          address: form.address || null, city: form.city || null,
          state: form.state || null, zip: form.zip || null,
        });
        const created = cRes.data?.customer || cRes.data;
        payload.customer_id = created?.id;
        setPendingCustomer(null);
        if (created) selectCustomer(created);
        if (!payload.customer_id) throw new Error('Could not create the customer');
      }

      if (isEdit) {
        await jobsApi.update(id, payload);
        if (sendMode) await notifyTech(id);
        showSnack('Job updated', 'success');
        navigate(`/jobs/${id}`);
      } else {
        const res = await jobsApi.create(payload);
        const newId = res.data?.job?.id || res.data?.id;
        if (sendMode && newId) await notifyTech(newId);
        showSnack(sendMode ? 'Job created & tech notified' : 'Job created', 'success');
        navigate(`/jobs/${newId}`);
      }
    } catch (err) {
      const msg = err?.response?.data?.error
        || err?.response?.data?.errors?.[0]?.msg
        || err?.response?.data?.message
        || 'Failed to save job';
      showSnack(msg, 'error');
    } finally {
      setSaving(false);
      setSendAfterSave(false);
    }
  }

  const isNonSelf = form.assign_cat !== 'self';
  const schedulePreview = form.scheduled_date
    ? `${formatDisplayDate(form.scheduled_date)}${form.scheduled_time ? ' at ' + formatDisplayTime(form.scheduled_time) + (form.scheduled_end_time ? ' – ' + formatDisplayTime(form.scheduled_end_time) : '') : ''}`
    : '';

  if (isEdit && jobLoading) return <LoadingSpinner fullPage />;

  return (
    <div className="p-4 max-w-2xl mx-auto pb-32">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)}
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink flex-1">{isEdit ? 'Edit Job' : 'New Job'}</h1>
        {!isEdit && speechSupported && (
          <Button type="button" variant="ghost" onClick={handleVoiceJob} aria-label="Speak a job">
            <Mic size={16} />
            <span className="hidden sm:inline">Speak Job</span>
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={handlePasteFromClipboard} aria-label="Paste Ticket">
          <UpPasteTicket size={16} />
          <span className="hidden sm:inline">Paste Ticket</span>
        </Button>
      </div>

      <form onSubmit={e => handleSubmit(e, false)} className="space-y-4">

        {/* ── SOURCE (Option B: hidden for non-full job creators; admin sets it later) ── */}
        {(user?.permissions_resolved?.jobs ?? 'full') === 'full' && (
        <Card>
          <SectionLabel>Job Source</SectionLabel>
          <select
            value={form.source_option}
            onChange={e => setForm(prev => ({ ...prev, source_option: e.target.value }))}
            className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue bg-card"
          >
            <option value="company">{companyName} (My Company)</option>
            {sourceContacts.length > 0 && (
              <optgroup label="Source Contacts">
                {sourceContacts.map(c => (
                  <option key={c.id||c._id} value={c.id||c._id}>{c.name}</option>
                ))}
              </optgroup>
            )}
            {adChannels.length > 0 && (
              <optgroup label="Ad Channels">
                {adChannels.map(c => (
                  <option key={c.id||c._id} value={c.id||c._id}>{c.name}</option>
                ))}
              </optgroup>
            )}
          </select>
        </Card>
        )}

        {/* ── JOB TYPE ───────────────────────────────────────────────────── */}
        <Card>
          <SectionLabel>Job Type</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {jobTypes.map(t => (
              <button key={t.key} type="button"
                onClick={() => setForm(prev => ({ ...prev, job_type: t.key }))}
                className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors min-h-[36px] ${
                  form.job_type === t.key
                    ? 'bg-blue text-white border-blue'
                    : 'bg-card text-ink border-hairline hover:bg-background'
                }`}>{t.label}</button>
            ))}
          </div>
        </Card>

        {/* ── ASSIGNMENT ─────────────────────────────────────────────────── */}
        <Card>
          <SectionLabel>Assign Technician</SectionLabel>

          {!canAssign ? (
            <p className="text-sm text-muted py-1">{(form.assign_cat === 'self' || form.assigned_tech_id === user?.id) ? 'Job assigned to you.' : 'Only someone who can assign techs can change this.'}</p>
          ) : (<>
          {/* Category tabs */}
          <div className="flex gap-1 mb-3 bg-background rounded-xl p-1">
            {ASSIGN_CATS.map(cat => (
              <button key={cat.id} type="button"
                onClick={() => setForm(prev => ({ ...prev, assign_cat: cat.id, assigned_tech_id: '', assigned_roster_tech_id: '', assigned_partner_company_id: '' }))}
                className={`flex-1 py-1.5 rounded-lg text-sm font-medium transition-colors min-h-[36px] ${
                  form.assign_cat === cat.id
                    ? 'bg-card text-blue shadow-sm font-semibold'
                    : 'text-muted hover:text-ink'
                }`}>{cat.label}</button>
            ))}
          </div>

          {form.assign_cat === 'auto' && (
            <p className="text-sm text-muted">Save offers this job to the people on your Ailot Auto dispatch list, in its order. You can watch it on the job.</p>
          )}
          {form.assign_cat === 'self' && (
            <p className="text-sm text-muted py-1">Job assigned to you.</p>
          )}

          {form.assign_cat === 'team' && (
            <select value={form.assigned_tech_id}
              onChange={e => setForm(prev => ({ ...prev, assigned_tech_id: e.target.value }))}
              className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue bg-card">
              <option value="">— Select Team Member —</option>
              {teamMembers.map(t => (
                <option key={t.id||t._id} value={t.id||t._id}>
                  {`${t.first_name||''} ${t.last_name||''}`.trim()}
                </option>
              ))}
            </select>
          )}

          {form.assign_cat === 'roster' && (
            <select value={form.assigned_roster_tech_id}
              onChange={e => setForm(prev => ({ ...prev, assigned_roster_tech_id: e.target.value }))}
              className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue bg-card">
              <option value="">— Select Roster Tech —</option>
              {rosterTechs.map(t => (
                <option key={t.id||t._id} value={t.id||t._id}>{t.name||t.first_name}</option>
              ))}
            </select>
          )}

          {form.assign_cat === 'partner' && (
            <select value={form.assigned_partner_company_id}
              onChange={e => setForm(prev => ({ ...prev, assigned_partner_company_id: e.target.value }))}
              className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue bg-card">
              <option value="">— Select Partner —</option>
              {partners.map(p => (
                <option key={p.id||p._id||p.company_id} value={p.id||p._id||p.company_id}>
                  {p.name||p.company_name||p.partner_name}
                </option>
              ))}
            </select>
          )}
          </>)}

          {/* Notification toggles — only for non-self */}
          {isNonSelf && (
            <div className="mt-3 pt-3 border-t border-hairline">
              <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-3">SEND VIA</p>
              <div className="flex gap-6">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.notify_sms}
                    onChange={e => setForm(prev => ({ ...prev, notify_sms: e.target.checked }))}
                    className="w-4 h-4 rounded border-hairline text-blue cursor-pointer" />
                  <span className="text-sm font-medium">SMS</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.notify_email}
                    onChange={e => setForm(prev => ({ ...prev, notify_email: e.target.checked }))}
                    className="w-4 h-4 rounded border-hairline text-blue cursor-pointer" />
                  <span className="text-sm font-medium">Email</span>
                </label>
                {form.assign_cat === 'team' && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.notify_push}
                      onChange={e => setForm(prev => ({ ...prev, notify_push: e.target.checked }))}
                      className="w-4 h-4 rounded border-hairline text-blue cursor-pointer" />
                    <span className="text-sm font-medium">Push</span>
                  </label>
                )}
              </div>
            </div>
          )}
        </Card>

        {/* ── CUSTOMER ───────────────────────────────────────────────────── */}
        <Card>
          <SectionLabel>Customer</SectionLabel>
          {!isEdit && (
            <div className="mb-3">
              <ModeToggle ariaLabel="Customer kind" options={[['private', 'Personal'], ['company', 'Business']]} value={custMode} onChange={switchMode} />
            </div>
          )}

          {selectedCustomer ? (
            <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue rounded-xl mb-2">
              <UserCheck size={18} className="text-blue shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink truncate">
                  {`${selectedCustomer.first_name||''} ${selectedCustomer.last_name||''}`.trim() || selectedCustomer.name}
                </p>
                {selectedCustomer.phone && <p className="text-xs text-muted">{selectedCustomer.phone}</p>}
              </div>
              <button type="button"
                onClick={clearCustomer}
                className="p-1.5 text-muted hover:text-red-500 rounded-lg">
                <X size={16} />
              </button>
            </div>
          ) : (
            <div className="relative" ref={customerDropdownRef}>
              <input
                value={customerSearch}
                onChange={handleCustomerInput}
                placeholder={custMode === 'company' ? 'Search company by name, contact, phone, or location...' : 'Search customer by name, phone, or email...'}
                className={`w-full rounded-xl border px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue ${fieldErrors.customer_id ? 'border-red-400' : 'border-hairline'}`}
              />
              {showCustomerDropdown && (
                <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-card border border-hairline rounded-xl shadow-lg overflow-hidden">
                  {customerResults.map(c => (
                    <button key={c.id||c._id} type="button" onClick={() => selectCustomer(c)}
                      className="w-full text-left px-4 py-3 hover:bg-background text-sm border-b last:border-0 flex items-center justify-between">
                      <span className="font-medium">{`${c.first_name||''} ${c.last_name||''}`.trim() || c.name}</span>
                      {c.phone && <span className="text-muted text-xs">{c.phone}</span>}
                    </button>
                  ))}
                  <Button type="button" variant="ghost"
                    onClick={() => { setShowCustomerDropdown(false); setQuickCreatePrefill({ first_name: customerSearch, phone: '' }); setShowQuickCreate(true); }}
                    className="w-full justify-start text-left px-4 py-3">
                    <UpPlus size={14} /> {custMode === 'company' ? 'Create new company' : 'Create new customer'}
                  </Button>
                </div>
              )}
              {!showCustomerDropdown && customerSearch.length > 1 && !selectedCustomer && (
                <Button type="button" variant="ghost"
                  onClick={() => { setQuickCreatePrefill({ first_name: customerSearch, phone: '' }); setShowQuickCreate(true); }}
                  className="mt-1.5 justify-start">
                  <UpPlus size={14} /> {custMode === 'company' ? 'Create new company' : 'Create new customer'}
                </Button>
              )}
            </div>
          )}
          {fieldErrors.customer_id && <p className="text-red-500 text-xs mt-1">{fieldErrors.customer_id}</p>}
          {custMode === 'company' && form.customer_id && (
            <div className="mt-3">
              <label className="block text-sm font-medium text-ink mb-1">Service location</label>
              <select value={form.service_location_id || ''} onChange={e => pickLocation(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-card px-3 py-2.5 min-h-[44px] text-[16px] text-ink focus:outline-none focus:ring-2 focus:ring-blue">
                <option value="">Choose a location</option>
                {(locations || []).map(l => (
                  <option key={l.id} value={l.id}>{l.is_hq ? 'HQ' : l.nickname}{l.address ? ` · ${l.address}${l.city ? `, ${l.city}` : ''}` : ''}</option>
                ))}
                <option value="__add">+ Add location</option>
              </select>
              {(() => { const n = (locations || []).find(l => l.id === form.service_location_id)?.note; return n ? <p className="text-xs text-muted mt-1">Note: {n}</p> : null; })()}
              {selectedCustomer?.contact_name && <p className="text-xs text-muted mt-1">Contact: {selectedCustomer.contact_name}</p>}
            </div>
          )}
          {lateWarn && (
            <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Past due: {formatMoney(lateWarn.late_balance)} on {lateWarn.late_invoices || 1} invoice{Number(lateWarn.late_invoices) === 1 ? '' : 's'}. You can still book this job.
            </div>
          )}

          {/* Extra phones */}
          {extraPhones.map((ph, idx) => (
            <div key={idx} className="flex gap-2 mt-2">
              <input type="tel" value={ph}
                onChange={e => { const a = [...extraPhones]; a[idx] = e.target.value; setExtraPhones(a); }}
                placeholder={`Phone ${idx+2}`}
                className="flex-1 rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue" />
              <button type="button" onClick={() => setExtraPhones(prev => prev.filter((_,i) => i !== idx))}
                className="p-2 text-muted hover:text-red-500 min-w-[44px] flex items-center justify-center"><X size={16} /></button>
            </div>
          ))}
          <Button type="button" variant="ghost" onClick={() => setExtraPhones(prev => [...prev, ''])}
            className="mt-2 justify-start">
            <UpPlus size={14} /> Add phone
          </Button>

          {/* Extra emails */}
          {extraEmails.map((em, idx) => (
            <div key={idx} className="flex gap-2 mt-2">
              <input type="email" value={em}
                onChange={e => { const a = [...extraEmails]; a[idx] = e.target.value; setExtraEmails(a); }}
                placeholder={`Email ${idx+2}`}
                className="flex-1 rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue" />
              <button type="button" onClick={() => setExtraEmails(prev => prev.filter((_,i) => i !== idx))}
                className="p-2 text-muted hover:text-red-500 min-w-[44px] flex items-center justify-center"><X size={16} /></button>
            </div>
          ))}
          <Button type="button" variant="ghost" onClick={() => setExtraEmails(prev => [...prev, ''])}
            className="mt-2 justify-start">
            <UpPlus size={14} /> Add email
          </Button>
        </Card>

        {/* ── ADDRESS ────────────────────────────────────────────────────── */}
        <Card>
          <SectionLabel>Address</SectionLabel>
          {isEdit && (jobData?.job||jobData)?.address_verified === false && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 mb-3">
              <span className="text-amber-500 text-lg shrink-0">⚠️</span>
              <div>
                <div className="text-sm font-semibold text-amber-800">Address may be inaccurate</div>
                <div className="text-xs text-amber-600">Please verify and re-save to update coordinates.</div>
              </div>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Street Address</label>
            <input ref={streetInputRef}
              className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue"
              placeholder="Start typing address..."
              value={form.address}
              onChange={e => setForm(prev => ({ ...prev, address: e.target.value, service_location_id: '' }))} />
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            <div className="col-span-1">
              <Input label="City" name="city" value={form.city}
                onChange={e => setForm(prev => ({ ...prev, city: e.target.value, service_location_id: '' }))} placeholder="Tampa" />
            </div>
            <Input label="State" name="state" value={form.state}
              onChange={e => setForm(prev => ({ ...prev, state: e.target.value, service_location_id: '' }))} placeholder="FL" />
            <Input label="ZIP" name="zip" value={form.zip}
              onChange={e => setForm(prev => ({ ...prev, zip: e.target.value, service_location_id: '' }))} placeholder="33601" />
          </div>
        </Card>

        {/* ── NOTES ──────────────────────────────────────────────────────── */}
        <Card>
          <SectionLabel>Job Notes</SectionLabel>
          {/* David's 80: mic, spoken text goes on top of what is there */}
          <div className="flex gap-2 items-start">
          <textarea name="notes" value={form.notes}
            onChange={e => setForm(prev => ({ ...prev, notes: e.target.value }))}
            rows={3} placeholder="Job details, special instructions..."
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-ink text-[16px] placeholder-muted focus:outline-none focus:ring-2 focus:ring-blue resize-none" />
          <MicButton onText={t => setForm(prev => ({ ...prev, notes: addOnTop(prev.notes, t) }))} />
          </div>
        </Card>

        {/* ── SCHEDULE ───────────────────────────────────────────────────── */}
        <Card>
          <SectionLabel>Schedule</SectionLabel>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Date</label>
              <div className="relative">
                <DateField value={form.scheduled_date}
                  onChange={e => setForm(prev => ({ ...prev, scheduled_date: e.target.value }))}
                  className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue" />
                {form.scheduled_date && (
                  <button type="button" onClick={() => setForm(p => ({ ...p, scheduled_date: '' }))}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink w-6 h-6 flex items-center justify-center">
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Time</label>
              <div className="relative">
                <input type="time" value={form.scheduled_time}
                  onChange={e => setForm(prev => ({ ...prev, scheduled_time: e.target.value }))}
                  className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue" />
                {form.scheduled_time && (
                  <button type="button" onClick={() => setForm(p => ({ ...p, scheduled_time: '' }))}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink w-6 h-6 flex items-center justify-center">
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
            {/* P2.19: optional arrival-window "to" time */}
            <div className="col-span-2">
              <label className="block text-sm font-medium text-ink mb-1">Arrival window end <span className="text-muted font-normal">(optional)</span></label>
              <div className="relative max-w-[calc(50%-0.375rem)]">
                <input type="time" value={form.scheduled_end_time} disabled={!form.scheduled_time}
                  onChange={e => setForm(prev => ({ ...prev, scheduled_end_time: e.target.value }))}
                  className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue disabled:bg-background disabled:text-muted" />
                {form.scheduled_end_time && (
                  <button type="button" onClick={() => setForm(p => ({ ...p, scheduled_end_time: '' }))}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink w-6 h-6 flex items-center justify-center">
                    <X size={14} />
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted">Gives the customer an arrival window (e.g. 8:00 AM – 10:00 AM) instead of an exact time.</p>
            </div>
          </div>
          {schedulePreview && (
            <p className="mt-2 text-sm text-blue font-medium">{schedulePreview}</p>
          )}
        </Card>


        {/* ── ACTION BUTTONS ─────────────────────────────────────────────── */}
        <div className="flex gap-3 pb-4">
          <Button type="button" variant="outlined" onClick={() => navigate(-1)} className="flex-1">Cancel</Button>
          <Button type="submit" loading={saving && !sendAfterSave} disabled={saving} className="flex-1">
            {isEdit ? 'Save Changes' : 'Save Job'}
          </Button>
          {isNonSelf && !isEdit && (
            <Button type="button"
              loading={saving && sendAfterSave}
              disabled={saving}
              onClick={e => handleSubmit(null, true)}
              className="flex-1 bg-green-600 hover:bg-green-700 border-green-600">
              Save &amp; Send
            </Button>
          )}
        </div>
      </form>

      {/* Paste Ticket Modal */}
      <Modal isOpen={pasteModal} onClose={() => { if (!pasteLoading) { setPasteModal(false); setPasteText(''); setPasteError(null); } }}
        title={pasteVoice ? 'Speak the Job' : 'Paste Job Ticket'}
        footer={
          <>
            <Button variant="outlined" disabled={pasteLoading} onClick={() => { setPasteModal(false); setPasteText(''); setPasteError(null); }}>Cancel</Button>
            <Button loading={pasteLoading} disabled={!pasteText.trim()} onClick={handleParseTicket}>{pasteVoice ? 'Fill Job' : 'Parse with AI'}</Button>
          </>
        }>
        <div className="space-y-2">
          {pasteVoice ? (
            <div className="flex items-center gap-3">
              <MicButton continuous autoStart label="Speak the job" onListening={setListening}
                onText={t => setPasteText(prev => (prev.trim() ? `${prev.trim()} ${t}` : t))} />
              <p className="text-sm text-muted">{listening
                ? 'Listening. Say the customer, address, phone, the job, notes and the appointment. Tap the mic when done.'
                : 'Tap the mic to speak, or type below.'}</p>
            </div>
          ) : (
            <p className="text-sm text-muted">Paste any job ticket, email, or work order. AI will extract job details automatically.</p>
          )}
          <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={8}
            placeholder={pasteVoice ? 'Your words show here. You can fix them before Fill Job.' : 'Paste any job ticket text here, emails, screenshots OCR, etc.'}
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue resize-none"
            autoFocus />
          {pasteError && (
            <p className="text-sm text-red-600">{pasteError}</p>
          )}
        </div>
      </Modal>

      {/* Returning Customer Found: Android DuplicateCustomerSheet parity. Opens on ANY parse
          match (phone or name, pasted or spoken). Each option saves the job right away; closing
          keeps the fields and Save opens it again. */}
      <Modal isOpen={dupOpen && Boolean(duplicateModal)} onClose={() => setDupOpen(false)}
        title={dupStep ? 'Link to Previous Job?' : 'Returning Customer Found'}>
        {duplicateModal && !dupStep && (() => {
          const m = duplicateModal.matched;
          const jobs = duplicateModal.recentJobs || [];
          const last = jobs[0];
          const addr = [m.address, m.city, m.state].filter(Boolean).join(', ');
          const opt = (label, sub, onClick, testId) => (
            <div>
              <Button className="w-full" onClick={onClick} disabled={saving} data-testid={testId}>{label}</Button>
              <p className="text-xs text-muted mt-1 ml-1">{sub}</p>
            </div>
          );
          return (
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="font-semibold text-blue">{`${m.first_name||''} ${m.last_name||''}`.trim() || m.name}</p>
                {m.phone && <p className="text-sm text-muted">{m.phone}</p>}
                {addr && <p className="text-sm text-muted">{addr}</p>}
                {last && (
                  <div className="flex items-center gap-2 rounded-lg bg-chip px-3 py-2 mt-1">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-muted">Last job: {last.job_number}</p>
                      <p className="text-sm font-medium text-ink truncate">{last.title}</p>
                    </div>
                    <Badge status={last.status} label={(last.status||'').replace(/_/g,' ').replace(/^./, c => c.toUpperCase())} />
                  </div>
                )}
              </div>
              <hr className="border-hairline" />
              {opt('Returning Customer', 'Use existing record, book a new job',
                () => pickExisting('⭐ RETURNING CUSTOMER'), 'dup-returning')}
              {opt('Go-Back / Warranty', 'Issue with a previous job, link to original',
                () => jobs.length ? setDupStep('go_back') : pickExisting('🔄 GO-BACK (WARRANTY)'), 'dup-goback')}
              {opt('Follow-Up', 'Continuation of a previous visit, link to original',
                () => jobs.length ? setDupStep('follow_up') : pickExisting('📋 FOLLOW-UP'), 'dup-followup')}
              {opt('Create New Customer', 'Not the same person — create a separate customer from the entered name/phone',
                pickCreateNew, 'dup-new')}
              {opt('Cancel — Clear All Fields', 'Dismiss and start over', cancelAndClear, 'dup-cancel')}
            </div>
          );
        })()}
        {duplicateModal && dupStep && (
          <div className="space-y-2">
            <p className="text-sm text-muted">
              Select the job this {dupStep === 'go_back' ? 'go-back' : 'follow-up'} is for, or skip:
            </p>
            {(duplicateModal.recentJobs || []).map(j => {
              const sel = dupJobId === j.id;
              return (
                <button key={j.id} type="button" onClick={() => setDupJobId(sel ? null : j.id)}
                  className={`w-full text-left rounded-xl border p-3 min-h-[44px] flex items-center gap-2 ${sel ? 'border-2 border-blue bg-blue-50' : 'border-hairline'}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted">{j.job_number}</p>
                    <p className="font-semibold text-ink truncate">{j.title}</p>
                    <Badge status={j.status} label={(j.status||'').replace(/_/g,' ').replace(/^./, c => c.toUpperCase())} className="mt-1" />
                  </div>
                  {sel && <Check size={18} className="text-blue" />}
                </button>
              );
            })}
            <Button className="w-full" disabled={saving}
              onClick={() => pickExisting(dupStep === 'go_back' ? '🔄 GO-BACK (WARRANTY)' : '📋 FOLLOW-UP', dupJobId)}>
              {dupJobId ? 'Link & Save' : 'Skip — Save Without Link'}
            </Button>
            <Button className="w-full" onClick={() => { setDupStep(null); setDupJobId(null); }}>Back</Button>
          </div>
        )}
      </Modal>

      <QuickCreateCustomerModal
        isOpen={showQuickCreate}
        onClose={() => setShowQuickCreate(false)}
        onCreated={onCustomerCreated}
        prefill={quickCreatePrefill}
        company={custMode === 'company'}
        key={`qc-${showQuickCreate}-${custMode}`}
      />
      <AddLocationModal
        isOpen={showAddLoc}
        onClose={() => setShowAddLoc(false)}
        customerId={form.customer_id}
        onSaved={async (loc) => { setShowAddLoc(false); const list = await loadLocations(form.customer_id); if (loc?.id) pickLocation(loc.id, list); }}
      />
    </div>
  );
}
