import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Trash2, Search, UserCheck, X, Copy, PenLine } from 'lucide-react';
import { UpBack, UpPlus } from '../components/ui/icons';
import api, { estimatesApi, customersApi, companyApi } from '../lib/api';
import { useGet } from '../hooks/useApi';
import { Button, Input, Card, Toggle, StepperInput, Modal, LoadingSpinner } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import QuickCreateCustomerModal from '../components/QuickCreateCustomerModal';
import MicButton, { addOnTop } from '../components/MicButton';
import useUnsavedWarning from '../hooks/useUnsavedWarning';
import { discountDollars, discountBase as pctBase, discountPercentField } from '../lib/discounts';
import DiscountModal from '../components/DiscountModal';
import PricebookPicker from '../components/PricebookPicker';
import VoiceLinesDialog from '../components/VoiceLinesDialog';
import { speechSupported } from '../components/MicButton';
import { toRows, planVoice, unpricedCheckLine } from '../lib/voiceLines';
import { Mic } from 'lucide-react';
import { useSaveToast } from '../components/SaveToast';
import { useAuth } from '../hooks/useAuth';

const MAX_TIERS = 5;
const MIN_TIERS = 1;
const DEFAULT_NEW_TIER_COUNT = 2;

function emptyItem(type = 'service') {
  return { name: '', quantity: 1, unit_price: '', total: 0, item_type: type };
}

function emptySection() {
  return { services: [], materials: [], discounts: [] };
}

function emptyTier(n) {
  return { label: `Tier ${n}`, description: '', ...emptySection() };
}

function defaultTiers() {
  const arr = [];
  for (let i = 1; i <= DEFAULT_NEW_TIER_COUNT; i++) arr.push(emptyTier(i));
  return arr;
}

function sectionTotal(section) {
  const sum = (arr) => arr.reduce((s, i) => s + (Number(i.unit_price || 0) * Number(i.quantity || 1)), 0);
  // David's 103: a percentage discount is worked out from the current labor + materials.
  const base = pctBase([...(section.services || []), ...(section.materials || [])]);
  const disc = (section.discounts || []).reduce((s, d) => s + discountDollars(d, base), 0);
  return sum(section.services) + sum(section.materials) - disc;
}

// QA#31: tax is PER LINE ITEM (each item's tax_rate), exactly how the server totals and saves
// an estimate and how Android shows it. The old estimate-level "Apply Tax" toggle only changed
// this on-screen total; it was never saved, so the customer saw a different total.
function calcTotal(section) {
  const taxOf = (arr) => arr.reduce(
    (s, i) => s + Number(i.unit_price || 0) * Number(i.quantity || 1) * (Number(i.tax_rate || 0) / 100), 0);
  return sectionTotal(section) + taxOf(section.services) + taxOf(section.materials);
}

// QA#57 (David 2026-12-05): "Add tax" applies the company rules. Parts/materials are taxed,
// labor only when Settings > Tax Rates says labor is taxed, discounts never. Applied to every
// line however it was added, so totals and the saved estimate always follow the rules.
// Android EstimateScreens.kt applyTaxRules() does the same.
function withTax(section, rate, laborTaxable) {
  const r = Number(rate) > 0 ? Number(rate) : 0;
  // QA#149 (David 2026-12-16): a line's own Taxable choice (tax_override) wins over the rule.
  const set = (arr, on) => (arr || []).map(it => {
    const o = typeof it.tax_override === 'boolean' && it.item_type !== 'discount' ? it.tax_override : on;
    return { ...it, tax_rate: o ? r : 0, taxable: o && r > 0 };
  });
  return {
    ...section,
    services: set(section.services, laborTaxable),
    materials: set(section.materials, true),
    discounts: set(section.discounts, false),
  };
}
function maxTaxRate(items) {
  const m = Math.max(0, ...(items || []).map(it => Number(it.tax_rate) || 0));
  return m > 0 ? m : null;
}

// Split a flat line_items array (as stored in JSONB) into the
// services/materials/discounts buckets the UI uses.
function splitLineItemsByType(items) {
  const list = Array.isArray(items) ? items : [];
  return {
    services:  list.filter(it => !it.item_type || it.item_type === 'service' || it.item_type === 'labor'),
    materials: list.filter(it => it.item_type === 'material' || it.item_type === 'part'),
    discounts: list.filter(it => it.item_type === 'discount'),
  };
}

export default function EstimateBuilder() {
  // David's 81f: Save uses the small top toast; leaving with unsaved changes asks first.
  const saveToast = useSaveToast();
  const { markSaved } = useUnsavedWarning();
  // David 2026-12-19: "Can add or change tax" (per person). Off: the Tax card is read only, the
  // Taxable switches are hidden and a spoken "add tax" / "no tax" does nothing; the server keeps
  // the estimate's own tax either way.
  const { canChangeTax } = useAuth();
  const canTax = canChangeTax();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showSnack } = useSnackbar();
  const isEdit = Boolean(id);
  const prefilledJobId = searchParams.get('job_id') || null;
  const prefilledCustomerId = searchParams.get('customer_id') || null;

  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickCreatePrefill, setQuickCreatePrefill] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const customerDropdownRef = useRef(null);

  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRate, setTaxRate] = useState('8.5');
  // QA#57: applied tax rate (null = no tax) + company tax settings
  // David's 77 (tax by job address): taxArea = { name, rate, labor } when "Add tax" is on (the
  // MASTER switch; off = no tax at all). The job's city picks the area; a city in no area gets
  // "Set tax rate". appliedTax / laborTaxable below are derived from it.
  const [taxArea, setTaxArea] = useState(null);
  const appliedTax = taxArea ? Number(taxArea.rate) : null;
  const setAppliedTax = (r) => setTaxArea(r == null || !(Number(r) > 0) ? null : { name: null, rate: Number(r), labor: null });
  const [taxLookup, setTaxLookup] = useState(null);   // { city, state } when the city is in no area
  const [taxLookupRate, setTaxLookupRate] = useState('');
  const [taxBusy, setTaxBusy] = useState(false);
  const [taxSettings, setTaxSettings] = useState(null);
  const [showTaxPicker, setShowTaxPicker] = useState(false);
  useEffect(() => {
    companyApi.getTaxSettings().then(r => setTaxSettings(r.data)).catch(() => setTaxSettings({ labor_taxable: false, rates: [], default_rate_id: null }));
  }, []);
  // the area's labor rule; legacy estimates (taxed before areas) fall back to the company switch
  const laborTaxable = taxArea && typeof taxArea.labor === 'boolean' ? taxArea.labor : !!taxSettings?.labor_taxable;
  const taxed = (sec) => withTax(sec, appliedTax, laborTaxable);
  const [depositRequired, setDepositRequired] = useState(false);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositType, setDepositType] = useState('flat');
  const [saving, setSaving] = useState(false);
  // pricebookModal: { tierIdx?, type } — tierIdx omitted for standard mode
  const [pricebookModal, setPricebookModal] = useState(null);
  // David 2026-12-13: Add Discount dialog, same as Android DiscountDialog. { setter, base }
  const [discountFor, setDiscountFor] = useState(null);
  const [showVoice, setShowVoice] = useState(false);
  const [pendingAsks, setPendingAsks] = useState([]);   // spoken discounts waiting for every line to have a price (all kept)
  const searchTimeout = useRef(null);

  // GBB mode + tiers array (1-5 entries, default 2 for new estimates)
  const [gbbMode, setGbbMode] = useState(false);
  const [tiers, setTiers] = useState(defaultTiers());
  const [activeTierIdx, setActiveTierIdx] = useState(0);

  // Standard mode: single section
  const [stdSection, setStdSection] = useState(emptySection());

  const { data: existingData, loading: loadingExisting } = useGet(isEdit ? `/estimates/${id}` : null, [id]);
  // David 2026-12-19: a NEW estimate starts with the company's tax (the job city's area when "Add tax
  // automatically" is on and the money goes to the company). Same rule the server applies on save.
  const taxTouched = useRef(false);
  useEffect(() => {
    if (isEdit || taxTouched.current || (!prefilledJobId && !customerId)) return;
    let gone = false;
    api.get('/company/tax-default', { params: { ...(prefilledJobId ? { job_id: prefilledJobId } : {}), ...(customerId ? { customer_id: customerId } : {}) } })
      .then(r => {
        if (gone || taxTouched.current) return;
        const d = r.data?.decision;
        setTaxArea(d?.tax_enabled ? { name: d.tax_area_name || null, rate: Number(d.tax_rate) || 0, labor: d.tax_labor === true } : null);
      }).catch(() => {});
    return () => { gone = true; };
  }, [isEdit, prefilledJobId, customerId]);
  // Sync hydration from existing estimate row
  useEffect(() => {
    if (isEdit && existingData) {
      const e = existingData.estimate || existingData;
      setCustomerId(e.customer_id || '');
      setCustomerName(e.customer_name || e.customer?.name || '');
      setCustomerSearch(e.customer_name || e.customer?.name || '');
      setNotes(e.notes || '');
      setTerms(e.terms || '');
      setTaxEnabled(Boolean(e.tax_enabled));
      setTaxRate(e.tax_rate?.toString() || '8.5');
      setDepositRequired(Boolean(e.deposit_required));
      setDepositAmount(e.deposit_amount?.toString() || '');
      setDepositType(e.deposit_type === 'percentage' ? 'percent' : 'flat'); // backend fixed/percentage → UI flat/percent
      if (e.presentation_mode === 'gbb') {
        setGbbMode(true);
        // Tier rows fetched separately below
      } else {
        const items = e.line_items || e.items || [];
        setStdSection(splitLineItemsByType(items));
        if (e.tax_enabled === true) setTaxArea({ name: e.tax_area_name || null, rate: Number(e.tax_rate) || 0, labor: e.tax_labor === true });
        else if (e.tax_enabled === false) setTaxArea(null);
        else setAppliedTax(maxTaxRate(items));
      }
    }
  }, [isEdit, existingData]);

  // Async tier hydration — fetches /estimates/:id/tiers when editing a GBB
  // estimate. Backend returns rows ordered by sort_order with line_items as
  // a flat JSONB array; we split back into services/materials/discounts so
  // the per-section UI keeps working.
  useEffect(() => {
    if (!isEdit || !existingData) return;
    const e = existingData.estimate || existingData;
    if (e.presentation_mode !== 'gbb') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await estimatesApi.getTiers(id);
        if (cancelled) return;
        const apiTiers = res?.data || res || [];
        if (!Array.isArray(apiTiers) || apiTiers.length === 0) {
          setTiers(defaultTiers());
          setActiveTierIdx(0);
          return;
        }
        const loaded = [...apiTiers]
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map(t => ({
            id: t.id,
            label: t.tier_label || 'Tier',
            description: t.description || '',
            ...splitLineItemsByType(t.line_items),
          }));
        setTiers(loaded);
        { const ee = existingData?.estimate || existingData || {};   // David's 77: stored decision wins
          if (ee.tax_enabled === true) setTaxArea({ name: ee.tax_area_name || null, rate: Number(ee.tax_rate) || 0, labor: ee.tax_labor === true });
          else if (ee.tax_enabled === false) setTaxArea(null);
          else setAppliedTax(maxTaxRate(apiTiers.flatMap(t => t.line_items || []))); }
        setActiveTierIdx(0);
      } catch (err) {
        console.error('[EstimateBuilder] failed to load tiers:', err);
        setTiers(defaultTiers());
        setActiveTierIdx(0);
      }
    })();
    return () => { cancelled = true; };
  }, [isEdit, existingData, id]);

  // Prefill customer from query params (when navigating from JobDetail)
  useEffect(() => {
    if (isEdit || !prefilledCustomerId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await customersApi.get(prefilledCustomerId);
        if (cancelled) return;
        const c = res.data?.customer || res.data;
        if (c) selectCustomer(c);
      } catch { /* ignore — user can pick manually */ }
    })();
    return () => { cancelled = true; };
  }, [isEdit, prefilledCustomerId]);

  // Outside-click closes customer dropdown
  useEffect(() => {
    function handleMouseDown(e) {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target)) {
        setShowCustomerDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, []);

  function handleCustomerInput(e) {
    const val = e.target.value;
    setCustomerSearch(val);
    setCustomerId('');
    setSelectedCustomer(null);
    if (fieldErrors.customer_id) setFieldErrors(prev => ({ ...prev, customer_id: '' }));
    clearTimeout(searchTimeout.current);
    if (val.length > 1) {
      searchTimeout.current = setTimeout(async () => {
        try {
          const res = await customersApi.list({ search: val, limit: 6 });
          setCustomerResults(res.data?.customers || res.data || []);
          setShowCustomerDropdown(true);
        } catch { setCustomerResults([]); }
      }, 300);
    } else {
      setCustomerResults([]);
      setShowCustomerDropdown(false);
    }
  }

  function selectCustomer(c) {
    const name = `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name || '';
    setSelectedCustomer(c);
    setCustomerId(c.id || c._id);
    setCustomerName(name);
    setCustomerSearch(name);
    setShowCustomerDropdown(false);
    setFieldErrors(prev => ({ ...prev, customer_id: '' }));
  }

  function onCustomerCreated(customer) {
    setShowQuickCreate(false);
    selectCustomer(customer);
  }

  // ── Tier helpers ──────────────────────────────────────────────────────────
  function addTier() {
    setTiers(prev => {
      if (prev.length >= MAX_TIERS) return prev;
      const next = [...prev, emptyTier(prev.length + 1)];
      setActiveTierIdx(next.length - 1);
      return next;
    });
  }

  function removeTier(idx) {
    setTiers(prev => {
      if (prev.length <= MIN_TIERS) {
        showSnack('Need at least 1 option', 'error');
        return prev;
      }
      const next = prev.filter((_, i) => i !== idx);
      setActiveTierIdx(curIdx => Math.min(curIdx, next.length - 1));
      return next;
    });
  }

  function duplicateTier(idx) {
    setTiers(prev => {
      if (prev.length >= MAX_TIERS) {
        showSnack(`Max ${MAX_TIERS} options`, 'error');
        return prev;
      }
      const source = prev[idx];
      if (!source) return prev;
      // Deep-copy line items so edits to the new tier don't mutate the source.
      // Drop `id` (backend assigns fresh ids on next saveTiers — replace-all
      // semantics).
      const copy = {
        label: `${source.label || 'Option'} (Copy)`,
        description: source.description || '',
        services:  source.services.map(it => ({ ...it })),
        materials: source.materials.map(it => ({ ...it })),
        discounts: source.discounts.map(it => ({ ...it })),
      };
      const next = [...prev, copy];
      setActiveTierIdx(next.length - 1);
      return next;
    });
  }

  function updateTier(idx, updater) {
    setTiers(prev => prev.map((t, i) => (i === idx ? updater(t) : t)));
  }

  function updateTierLabel(idx, label) {
    updateTier(idx, t => ({ ...t, label }));
  }

  // Bridges the existing ItemSection setter API (which expects setter(prev =>
  // ({ ...prev, [sectionKey]: ... }))) to our tier-indexed state.
  function tierSectionSetter(idx) {
    return (updater) => {
      setTiers(prev => prev.map((t, i) => {
        if (i !== idx) return t;
        const sub = { services: t.services, materials: t.materials, discounts: t.discounts };
        const nextSub = typeof updater === 'function' ? updater(sub) : updater;
        return { ...t, ...nextSub };
      }));
    };
  }

  // QA#149: the price book picker hands back every pick at once (Android addFromPricebook): each
  // line keeps the item's own type (Labor / Material section), the picked quantity and price; an item
  // already on the estimate is replaced, not added twice.
  function addFromPricebook(entries) {
    const sectionKeyFor = (t) =>
      (t === 'material' || t === 'part') ? 'materials' : t === 'discount' ? 'discounts' : 'services';
    const lineOf = ({ item, qty, price, taxOverride }) => {
      const base = Number(item.unit_price ?? item.price ?? 0);
      const p = price ?? base;
      const t = (item.item_type === 'material' || item.item_type === 'part') ? 'material' : 'labor';
      return {
        name: item.name, description: item.description || null, sku: item.sku || null,
        image_url: item.image_url || null, pricebook_id: item.id || null,
        quantity: qty, unit_price: p, total: p * qty, item_type: t,
        taxable: !!item.taxable, tax_rate: Number(item.tax_rate || 0),
        price_overridden: price != null && price !== base,
        ...(typeof taxOverride === 'boolean' ? { tax_override: taxOverride } : {}),
      };
    };
    const merge = (sec) => {
      const next = { ...sec, services: [...sec.services], materials: [...sec.materials] };
      for (const e of entries) {
        const li = lineOf(e); const key = sectionKeyFor(li.item_type);
        const at = li.pricebook_id ? next[key].findIndex(x => x.pricebook_id === li.pricebook_id) : -1;
        if (at >= 0) next[key][at] = li; else next[key].push(li);
      }
      return next;
    };
    if (gbbMode && pricebookModal && pricebookModal.tierIdx !== undefined) updateTier(pricebookModal.tierIdx, merge);
    else setStdSection(merge);
    setPricebookModal(null);
  }

  // Active section + setter for the rendered editor
  const activeTier = tiers[activeTierIdx] || tiers[0];
  const activeSection = gbbMode
    ? { services: activeTier.services, materials: activeTier.materials, discounts: activeTier.discounts }
    : stdSection;
  const activeSetter = gbbMode ? tierSectionSetter(activeTierIdx) : setStdSection;

  // Compute totals
  const tierTotals = tiers.map(t => calcTotal(taxed(t)));
  const taxOfSection = (sec) => calcTotal(taxed(sec)) - sectionTotal(sec);
  // Name by rate only for estimates taxed before areas (no labor decision stored); a one-off rate has no area name.
  const appliedRateName = taxArea?.name || (taxArea && typeof taxArea.labor !== 'boolean'
    ? (taxSettings?.rates || []).find(r => Number(r.rate) === Number(appliedTax))?.name : undefined);

  // David's 77: Add tax → the job's city (or the customer's when there is no job) picks the area.
  async function jobCity() {
    const e = existingData?.estimate || existingData || {};
    if (e.job_city) return { city: e.job_city, state: e.job_state || '' };
    const jobId = e.job_id || prefilledJobId;
    if (jobId) { try { const j = (await api.get(`/jobs/${jobId}`)).data; const jj = j.job || j; if (jj?.city) return { city: jj.city, state: jj.state || '' }; } catch { /* fall through */ } }
    if (e.cust_city) return { city: e.cust_city, state: e.cust_state || '' };
    if (customerId) { try { const c = (await api.get(`/customers/${customerId}`)).data; const cc = c.customer || c; if (cc?.city) return { city: cc.city, state: cc.state || '' }; } catch { /* none */ } }
    return null;
  }
  async function addTax() {
    taxTouched.current = true;
    setTaxBusy(true);
    try {
      const loc = await jobCity();
      if (!loc) { setTaxLookup({ city: '', state: '' }); setTaxLookupRate(''); return; }
      const r = (await api.get('/company/tax-area', { params: loc })).data;
      if (r?.area) setTaxArea({ name: r.area.name, rate: Number(r.area.rate), labor: !!r.area.labor_taxable });
      else { setTaxLookup(loc); setTaxLookupRate(''); }
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not look up the tax area', 'error'); }
    finally { setTaxBusy(false); }
  }
  // Voice to estimate (David 2026-12-14): the spoken draft lands in the current section (or the
  // open option); nothing is saved until Save. "Check this" lines need a price before Save.
  function applyVoice(res) {
    setShowVoice(false);
    const rows = toRows(res.lines);
    const sec = activeSection;
    const { goods, discounts, ask } = planVoice([...(sec.services || []), ...(sec.materials || [])], rows);
    activeSetter(prev => ({
      ...prev,
      services: [...(prev.services || []), ...goods.filter(r => r.item_type !== 'material')],
      materials: [...(prev.materials || []), ...goods.filter(r => r.item_type === 'material')],
      discounts: [...(prev.discounts || []), ...discounts],
    }));
    if (res.notes) setNotes(n => addOnTop(n, res.notes));
    if (canTax && res.tax === 'on' && appliedTax == null) addTax();
    if (canTax && res.tax === 'off' && appliedTax != null) setTaxArea(null);
    const toCheck = goods.filter(r => r._check).length;
    // A spoken discount that still needs an amount: the Add Discount dialog opens prefilled now if
    // every line has a price; otherwise the Discounts section shows it with "Add it" for later, so a
    // percent is worked out on the real subtotal.
    if (ask.length) {
      const goodsAll = [...(sec.services || []), ...(sec.materials || []), ...goods];
      if (unpricedCheckLine(goodsAll)) setPendingAsks(p => [...p, ...ask]);
      else {
        // The first opens the Add Discount dialog now; any others wait in Discounts with "Add it".
        setDiscountFor({ setter: activeSetter, base: goodsAll.reduce((t, i) => t + Number(i.unit_price || 0) * Number(i.quantity || 1), 0), initial: ask[0] });
        if (ask.length > 1) setPendingAsks(p => [...p, ...ask.slice(1)]);
      }
    }
    const added = goods.length + discounts.length;
    showSnack(toCheck ? `${added} lines added. ${toCheck} need a price (marked Check this).${ask.length ? ' Add the spoken discount after pricing them.' : ''}` : `${added} lines added`, toCheck ? 'info' : 'success');
  }

  async function setRateForCity() {
    setTaxBusy(true);
    try {
      const r = (await api.post('/company/tax-areas/quick', { city: taxLookup.city, state: taxLookup.state, rate: Number(taxLookupRate) })).data;
      setTaxArea({ name: r.area.name, rate: Number(r.area.rate), labor: !!r.area.labor_taxable });
      setTaxLookup(null);
      showSnack(`${r.area.name} added to your tax areas`, 'success');
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not set the tax rate', 'error'); }
    finally { setTaxBusy(false); }
  }

  async function handleSave(action) {
    const fe = {};
    if (!customerId) fe.customer_id = 'Please select or create a customer';
    const cleanLineItems = (arr) => (arr || []).filter(it => (it.name || '').trim().length > 0);
    const needsPrice = unpricedCheckLine(gbbMode
      ? tiers.flatMap(t => [...t.services, ...t.materials, ...t.discounts])
      : [...stdSection.services, ...stdSection.materials, ...stdSection.discounts]);
    if (needsPrice) { showSnack(`Add a price for "${needsPrice.name}" before saving`, 'error'); return; }
    const stdSec = taxed(stdSection);
    const tierSecs = tiers.map(t => taxed(t));
    const activeSec = tierSecs[activeTierIdx] || tierSecs[0];

    const cleanedItems = gbbMode ? [] : [
      ...cleanLineItems(stdSec.services).map(it => ({ ...it, item_type: 'labor' })),
      ...cleanLineItems(stdSec.materials).map(it => ({ ...it, item_type: 'material' })),
      ...cleanLineItems(stdSec.discounts).map(it => ({ ...it, item_type: 'discount' })),
    ];
    if (!gbbMode && cleanedItems.length === 0) {
      showSnack('Add at least one line item before saving', 'error');
      return;
    }
    if (gbbMode) {
      // Each tier needs at least one named item to be saveable
      const emptyTiers = tiers.filter(t =>
        cleanLineItems(t.services).length === 0 &&
        cleanLineItems(t.materials).length === 0 &&
        cleanLineItems(t.discounts).length === 0
      );
      if (emptyTiers.length > 0) {
        showSnack(`Add at least one item to "${emptyTiers[0].label}"`, 'error');
        return;
      }
    }
    if (Object.keys(fe).length) { setFieldErrors(fe); return; }
    setSaving(true);
    try {
      // Backend POST /estimates and PUT /estimates/:id require line_items
      // with min:1. For GBB we use the first tier's items as the legacy
      // line_items mirror; the real per-tier data lives in the subsequent
      // saveTiers call.
      const seedItems = gbbMode
        ? [
            ...cleanLineItems(activeSec.services).map(it => ({ ...it, item_type: 'labor' })),
            ...cleanLineItems(activeSec.materials).map(it => ({ ...it, item_type: 'material' })),
            ...cleanLineItems(activeSec.discounts).map(it => ({ ...it, item_type: 'discount' })),
          ]
        : cleanedItems;

      const basePayload = {
        customer_id: customerId,
        notes,
        terms,
        line_items: seedItems.map(item => ({
          name: item.name,
          description: item.description || null,
          sku: item.sku || null,
          image_url: item.image_url || null,
          pricebook_id: item.pricebook_id || null,
          quantity: Number(item.quantity || 1),
          unit_price: Number(item.unit_price || 0),
          total: Number(item.quantity || 1) * Number(item.unit_price || 0),
          item_type: item.item_type || 'service',
          taxable: item.taxable || false,
          ...(typeof item.tax_override === 'boolean' ? { tax_override: item.tax_override } : {}),
          tax_rate: Number(item.tax_rate || 0),
          discount_pct: Number(item.discount_pct || 0),
          ...discountPercentField(item),
        })),
      };
      if (!isEdit && prefilledJobId) basePayload.job_id = prefilledJobId;

      let estimateId = id;
      if (isEdit) {
        await estimatesApi.update(id, basePayload);
        saveToast(true, 'Estimate', 'updated'); markSaved();
      } else {
        const res = await estimatesApi.create(basePayload);
        estimateId = res.data?.estimate?.id || res.data?.id;
        saveToast(true, 'Estimate', 'created'); markSaved();
      }

      // David's 77: store the Add tax decision (area, rate, labor) on the estimate.
      if (estimateId && canTax) {
        try {
          await api.put(`/estimates/${estimateId}/tax`, taxArea
            ? { tax_enabled: true, tax_area_name: taxArea.name, tax_rate: Number(taxArea.rate), tax_labor: laborTaxable }
            : { tax_enabled: false });
        } catch { /* the lines already carry the rates */ }
      }

      // P2.38: persist deposit settings (they were previously dropped on save, so the
      // deposit path was dead on web). deposit-settings is draft/sent-only, so a signed
      // estimate rejecting it must NOT fail the save. UI 'flat'/'percent' → backend 'fixed'/'percentage'.
      if (estimateId) {
        try {
          await estimatesApi.updateDepositSettings(
            estimateId,
            depositRequired,
            Number(depositAmount || 0),
            depositType === 'percent' ? 'percentage' : 'fixed'
          );
        } catch { /* draft/sent-only — non-critical */ }
      }

      // Save GBB tiers separately. Backend POST /:id/tiers replaces all
      // tiers for the estimate and stamps presentation_mode='gbb'.
      if (gbbMode && estimateId) {
        const tiersPayload = tierSecs.map(tier => ({
          tier_label: (tier.label || '').trim() || 'Option',
          description: tier.description || '',
          line_items: [
            ...cleanLineItems(tier.services).map(it => ({ ...it, item_type: 'labor' })),
            ...cleanLineItems(tier.materials).map(it => ({ ...it, item_type: 'material' })),
            ...cleanLineItems(tier.discounts).map(it => ({ ...it, item_type: 'discount' })),
          ].map(it => ({
            name: it.name,
            description: it.description || null,
            sku: it.sku || null,
            image_url: it.image_url || null,
            pricebook_id: it.pricebook_id || null,
            quantity: Number(it.quantity || 1),
            unit_price: Number(it.unit_price || 0),
            total: Number(it.quantity || 1) * Number(it.unit_price || 0),
            item_type: it.item_type || 'service',
            taxable: it.taxable || false,
            ...(typeof it.tax_override === 'boolean' ? { tax_override: it.tax_override } : {}),
            tax_rate: Number(it.tax_rate || 0),
            discount_pct: Number(it.discount_pct || 0),
            ...discountPercentField(it),
          })),
        }));
        await estimatesApi.saveTiers(estimateId, tiersPayload);
      }

      // QA#149: Get Signature / Send for Sig open that step on the saved estimate (Android).
      navigate(`/estimates/${estimateId}`, action === 'sign' || action === 'send' ? { state: { open: action } } : undefined);
    } catch (err) {
      showSnack(err?.response?.data?.error || err?.response?.data?.message || 'Failed to save estimate', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && loadingExisting) return <LoadingSpinner fullPage />;

  // QA#148: called as a plain function, never as <ItemSection />. Declared inside this page, a JSX
  // component would be a new type on every render, so React rebuilt the rows on each keystroke and
  // the price / name field lost focus after one digit. It must not use hooks.
  function ItemSection({ section, setter, sectionKey, label, type, itemType }) {
    const items = section[sectionKey] || [];
    // P2.14 GAP 2: base for a %-discount = the section's services + materials subtotal
    // (mirrors Android DiscountDialog, which converts % → $ against the current subtotal).
    const discountBase = ['services', 'materials'].reduce(
      (s, k) => s + (section[k] || []).reduce((a, i) => a + Number(i.unit_price || 0) * Number(i.quantity || 1), 0), 0);
    // David 2026-12-13: discounts look and work exactly like Android: one "Add Discount" button
    // (dialog: Fixed $ / Percentage %) and simple rows "name, -$X" with a remove button.
    if (itemType === 'discount') {
      return (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-muted uppercase">{label}</p>
            <Button type="button" variant="outlined" onClick={() => setDiscountFor({ setter, base: discountBase })}>Add Discount</Button>
          </div>
          {pendingAsks.map((pa, k) => (
            <div key={k} className="flex items-center justify-between gap-2 rounded-xl bg-orange-50 px-3 py-2 mb-2">
              <span className="text-sm text-orange-700">Spoken: {pa.name}{pa.percent != null ? ` ${pa.percent}%` : ''}. Price every line, then add it.</span>
              <Button type="button" variant="outlined" onClick={() => { setDiscountFor({ setter, base: discountBase, initial: pa }); setPendingAsks(p => p.filter((_, j) => j !== k)); }}>Add it</Button>
            </div>
          ))}
          {items.length === 0 && <p className="text-xs text-muted py-2 text-center">No {label.toLowerCase()} added.</p>}
          <div className="space-y-1">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2 py-1">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{item.name || 'Discount'}</p>
                  <p className="text-sm text-orange-600">-${discountDollars(item, discountBase).toFixed(2)}</p>
                </div>
                <button type="button" aria-label="Remove discount"
                  onClick={() => setter(prev => ({ ...prev, [sectionKey]: prev[sectionKey].filter((_, i) => i !== idx) }))}
                  className="p-2 text-muted hover:text-ink rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center">
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-y-1 mb-2">
          <p className="text-xs font-semibold text-muted uppercase">{label}</p>
          <div className="flex flex-wrap justify-end gap-2 ml-auto">
            <Button
              type="button"
              variant="ghost"
              className="whitespace-nowrap"
              onClick={() => {
                const modal = gbbMode
                  ? { tierIdx: activeTierIdx, type: itemType }
                  : { type: itemType };
                setPricebookModal(modal);
              }}
            >
              <UpPlus size={12} /> Add from Price Book
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setter(prev => ({ ...prev, [sectionKey]: [...prev[sectionKey], emptyItem(itemType)] }))}
            >
              <UpPlus size={12} /> Add
            </Button>
          </div>
        </div>
        {items.length === 0 && (
          <p className="text-xs text-muted py-2 text-center">No {label.toLowerCase()} added.</p>
        )}
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={idx} className="border border-hairline rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-2">
                {item.image_url && (
                  <img src={item.image_url} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0 border border-hairline" />
                )}
                <input
                  value={item.name}
                  onChange={e => {
                    setter(prev => {
                      const next = { ...prev, [sectionKey]: [...prev[sectionKey]] };
                      next[sectionKey][idx] = { ...next[sectionKey][idx], name: e.target.value };
                      return next;
                    });
                  }}
                  placeholder="Item name"
                  className="flex-1 min-w-0 rounded-xl border border-hairline px-3 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
                />
                {item._check && <span className="shrink-0 text-xs font-semibold text-orange-700 bg-orange-100 rounded-full px-2 py-1">Check this</span>}
                <div className="flex flex-col gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => setter(prev => {
                      const arr = [...prev[sectionKey]];
                      [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                      return { ...prev, [sectionKey]: arr };
                    })}
                    className="p-1 text-muted hover:text-ink disabled:opacity-20 rounded"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => setter(prev => {
                      const arr = [...prev[sectionKey]];
                      [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
                      return { ...prev, [sectionKey]: arr };
                    })}
                    className="p-1 text-muted hover:text-ink disabled:opacity-20 rounded"
                  >
                    ▼
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setter(prev => ({ ...prev, [sectionKey]: prev[sectionKey].filter((_, i) => i !== idx) }))}
                  aria-label="Delete item"
                  className="shrink-0 p-2 text-red-400 hover:bg-red-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <Trash2 size={16} />
                </button>
              </div>
              {/* QA#149 (David 2026-12-16): each line shows its SKU and an editable description. */}
              {itemType !== 'discount' && (
                <>
                  {item.sku && <p className="text-xs text-muted px-1">SKU: {item.sku}</p>}
                  <textarea
                    value={item.description || ''}
                    onChange={e => {
                      const v = e.target.value;
                      setter(prev => {
                        const next = { ...prev, [sectionKey]: [...prev[sectionKey]] };
                        next[sectionKey][idx] = { ...next[sectionKey][idx], description: v };
                        return next;
                      });
                    }}
                    placeholder="Description"
                    aria-label="Description"
                    rows={2}
                    className="w-full rounded-xl border border-hairline px-3 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px] resize-y"
                  />
                </>
              )}
              {/* David 2026-12-19 (iPhone Safari): nothing pokes past the card. Inputs may shrink; the
                  Total moves under Qty and Price only when the screen is too narrow for one row. */}
              <div className="flex flex-wrap gap-2 min-w-0">
                <div className="shrink-0">
                  <label className="block text-xs text-muted">Qty</label>
                  <StepperInput
                    value={Number(item.quantity || 1)}
                    min={1}
                    onChange={v => {
                      setter(prev => {
                        const next = { ...prev, [sectionKey]: [...prev[sectionKey]] };
                        next[sectionKey][idx] = { ...next[sectionKey][idx], quantity: v, total: v * Number(next[sectionKey][idx].unit_price || 0) };
                        return next;
                      });
                    }}
                  />
                </div>
                {itemType === 'discount' ? (
                  <div className="flex-1 min-w-[120px]">
                    <label className="block text-xs text-muted">Amount {item._discountMode === 'percent' ? `($${(Number(item.unit_price) || 0).toFixed(2)})` : ''}</label>
                    <div className="flex gap-1">
                      <select
                        value={item._discountMode || 'amount'}
                        onChange={e => {
                          const mode = e.target.value;
                          setter(prev => {
                            const next = { ...prev, [sectionKey]: [...prev[sectionKey]] };
                            const row = { ...next[sectionKey][idx], _discountMode: mode };
                            if (mode === 'percent') {
                              // seed the % from the current $ against the base
                              const pct = discountBase > 0 ? +((Number(row.unit_price || 0) / discountBase) * 100).toFixed(2) : 0;
                              row._discountPctUi = pct || '';
                            }
                            next[sectionKey][idx] = row;
                            return next;
                          });
                        }}
                        className="rounded-xl border border-hairline px-2 text-sm min-h-[44px] bg-card"
                      >
                        <option value="amount">$</option>
                        <option value="percent">%</option>
                      </select>
                      <input
                        type="number"
                        value={item._discountMode === 'percent' ? (item._discountPctUi ?? '') : item.unit_price}
                        onChange={e => {
                          const val = e.target.value;
                          setter(prev => {
                            const next = { ...prev, [sectionKey]: [...prev[sectionKey]] };
                            const row = { ...next[sectionKey][idx] };
                            if ((row._discountMode || 'amount') === 'percent') {
                              row._discountPctUi = val;
                              row.unit_price = +((discountBase * Number(val || 0)) / 100).toFixed(2);  // % → $ (stored/sent as $)
                            } else {
                              row.unit_price = val;
                            }
                            row.total = Number(row.unit_price || 0) * Number(row.quantity || 1);
                            next[sectionKey][idx] = row;
                            return next;
                          });
                        }}
                        placeholder={item._discountMode === 'percent' ? '0' : '0.00'}
                        min="0"
                        step={item._discountMode === 'percent' ? '1' : '0.01'}
                        className="w-full min-w-0 rounded-xl border border-hairline px-3 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
                      />
                    </div>
                  </div>
                ) : (
                <div className="flex-1 min-w-[72px]">
                  <label className="block text-xs text-muted">Unit Price</label>
                  <input
                    type="number"
                    value={item.unit_price}
                    onChange={e => {
                      setter(prev => {
                        const next = { ...prev, [sectionKey]: [...prev[sectionKey]] };
                        next[sectionKey][idx] = { ...next[sectionKey][idx], unit_price: e.target.value, total: Number(e.target.value || 0) * Number(next[sectionKey][idx].quantity || 1), _check: e.target.value === '' ? next[sectionKey][idx]._check : false };
                        return next;
                      });
                    }}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    className="w-full min-w-0 rounded-xl border border-hairline px-2 py-2 text-base md:text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
                  />
                </div>
                )}
                <div className="flex-1">
                  <label className="block text-xs text-muted">Total</label>
                  <div className={`rounded-xl border border-hairline bg-background px-2 py-2 text-sm font-medium min-h-[44px] flex items-center whitespace-nowrap ${itemType === 'discount' ? 'text-red-500' : ''}`}>
                    {itemType === 'discount' ? '-' : ''}${(Number(item.unit_price || 0) * Number(item.quantity || 1)).toFixed(2)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        {/* QA#149: section Subtotal row, same as Android's LineItemSection. */}
        {items.length > 0 && (
          <div className="flex justify-between pt-2 text-sm font-semibold text-ink">
            <span>Subtotal</span>
            <span>{itemType === 'discount' ? '-' : ''}${items.reduce((s, it) => s + Number(it.unit_price || 0) * Number(it.quantity || 1), 0).toFixed(2)}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 max-w-3xl mx-auto pb-56 md:pb-40">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <h1 className="text-xl font-bold text-ink">{isEdit ? 'Edit Estimate' : 'New Estimate'}</h1>
      </div>

      <div className="space-y-4">
        {/* Customer */}
        <Card>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Customer</label>
              {selectedCustomer ? (
                <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue rounded-xl">
                  <UserCheck size={18} className="text-blue shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-ink truncate">
                      {`${selectedCustomer.first_name || ''} ${selectedCustomer.last_name || ''}`.trim() || selectedCustomer.name}
                    </p>
                    {selectedCustomer.phone && <p className="text-xs text-muted">{selectedCustomer.phone}</p>}
                  </div>
                  <button type="button" onClick={() => { setSelectedCustomer(null); setCustomerId(''); setCustomerName(''); setCustomerSearch(''); }}
                    className="p-1.5 text-muted hover:text-red-500 rounded-lg">
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <div className="relative" ref={customerDropdownRef}>
                  <input
                    value={customerSearch}
                    onChange={handleCustomerInput}
                    placeholder="Search customer by name, phone, or email..."
                    className={`w-full rounded-xl border px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue ${fieldErrors.customer_id ? 'border-red-400' : 'border-hairline'}`}
                  />
                  {showCustomerDropdown && (
                    <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-card border border-hairline rounded-xl shadow-lg overflow-hidden">
                      {customerResults.map((c) => (
                        <button key={c.id || c._id} type="button" onClick={() => selectCustomer(c)} className="w-full text-left px-4 py-3 hover:bg-background text-sm border-b last:border-0 flex items-center justify-between">
                          <span className="font-medium">{`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name}</span>
                          {c.phone && <span className="text-muted text-xs">{c.phone}</span>}
                        </button>
                      ))}
                      <Button type="button" variant="ghost" onClick={() => { setShowCustomerDropdown(false); setShowQuickCreate(true); setQuickCreatePrefill({ first_name: customerSearch }); }}
                        className="w-full justify-start text-left px-4 py-3">
                        <UpPlus size={14} /> Create new customer
                      </Button>
                    </div>
                  )}
                  {!showCustomerDropdown && customerSearch.length > 1 && !selectedCustomer && (
                    <Button type="button" variant="ghost" onClick={() => { setShowQuickCreate(true); setQuickCreatePrefill({ first_name: customerSearch }); }}
                      className="mt-1.5 justify-start">
                      <UpPlus size={14} /> Create new customer
                    </Button>
                  )}
                </div>
              )}
              {fieldErrors.customer_id && <p className="text-red-500 text-xs mt-1">{fieldErrors.customer_id}</p>}
            </div>
          </div>
        </Card>

        {/* Estimate Mode toggle */}
        {/* QA#149 (David 2026-12-16): two buttons like Android's PRESENTATION MODE chips. */}
        <Card>
          <p className="text-xs font-semibold text-muted uppercase mb-2">Presentation Mode</p>
          <div className="flex gap-2">
            {[{ on: false, label: 'Standard' }, { on: true, label: 'Good / Better / Best' }].map(m => (
              <button key={m.label} type="button" onClick={() => setGbbMode(m.on)} aria-pressed={gbbMode === m.on}
                className={`flex-1 min-h-[44px] px-3 rounded-xl border text-sm font-medium ${gbbMode === m.on ? 'border-blue bg-blue/10 text-blue' : 'border-hairline text-ink hover:bg-background'}`}>
                {m.label}
              </button>
            ))}
          </div>
          {gbbMode && <p className="text-xs text-muted mt-2">Build separate line items per tier. Customer selects one before signing.</p>}
        </Card>

        {/* GBB tier tabs (chip-style row, scrollable, with Add Option) */}
        {gbbMode && (
          <div className="flex gap-2 overflow-x-auto pb-2">
            {tiers.map((tier, idx) => {
              const isActive = idx === activeTierIdx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveTierIdx(idx)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium whitespace-nowrap min-h-[44px] transition-colors ${
                    isActive
                      ? 'bg-blue text-white border border-blue'
                      : 'bg-card text-ink border border-hairline hover:border-hairline'
                  }`}
                >
                  <span>{tier.label || `Tier ${idx + 1}`}</span>
                  <span className={`text-xs ${isActive ? 'text-blue-100' : 'text-muted'}`}>
                    ${tierTotals[idx].toFixed(0)}
                  </span>
                  {isActive && tiers.length < MAX_TIERS && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={(e) => { e.stopPropagation(); duplicateTier(idx); }}
                      className="ml-1 w-5 h-5 min-h-0 px-0 rounded-full hover:bg-white/20"
                      title="Duplicate this option"
                    >
                      <Copy size={12} />
                    </Button>
                  )}
                  {isActive && tiers.length > MIN_TIERS && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={(e) => { e.stopPropagation(); removeTier(idx); }}
                      className="ml-1 -mr-1 w-5 h-5 min-h-0 px-0 rounded-full hover:bg-white/20"
                      title="Remove this option"
                    >
                      <X size={12} />
                    </Button>
                  )}
                </button>
              );
            })}
            {tiers.length < MAX_TIERS && (
              <Button
                type="button"
                variant="ghost"
                onClick={addTier}
                className="whitespace-nowrap"
              >
                <UpPlus size={14} /> Add Option
              </Button>
            )}
          </div>
        )}

        {/* Active tier label + description editors */}
        {gbbMode && activeTier && (
          <Card>
            <label className="block text-xs font-semibold text-muted uppercase mb-2">Option Name</label>
            <input
              value={activeTier.label}
              onChange={(e) => updateTierLabel(activeTierIdx, e.target.value)}
              placeholder="e.g., Basic, Premium, Best Value"
              className="w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue mb-3"
            />
            <label className="block text-xs font-semibold text-muted uppercase mb-2">Description (optional)</label>
            <textarea
              value={activeTier.description}
              onChange={(e) => updateTier(activeTierIdx, t => ({ ...t, description: e.target.value }))}
              rows={2}
              placeholder="Short pitch shown to the customer for this option"
              className="w-full rounded-xl border border-hairline px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue resize-none"
            />
          </Card>
        )}

        {/* Line item sections */}
        <Card>
          {speechSupported && (
            <div className="flex justify-end mb-2">
              <Button type="button" variant="outlined" onClick={() => setShowVoice(true)} aria-label="Speak items"><Mic size={14} /> Speak items</Button>
            </div>
          )}
          {ItemSection({ section: activeSection, setter: activeSetter, sectionKey: 'services', label: 'Labor', itemType: 'labor' })}
          {ItemSection({ section: activeSection, setter: activeSetter, sectionKey: 'materials', label: 'Materials', itemType: 'material' })}
          {ItemSection({ section: activeSection, setter: activeSetter, sectionKey: 'discounts', label: 'Discounts', itemType: 'discount' })}

          {/* Totals, same rows as Android: Subtotal (labor + materials), Potential Savings
              (Discounts on an option), Tax, then Grand Total (or "<Option> Total"). */}
          {(() => {
            const gross = sectionTotal({ ...activeSection, discounts: [] });
            const disc = (activeSection.discounts || []).reduce((s, i) => s + discountDollars(i, gross), 0);   // David's 103: % follows the lines
            const tax = appliedTax != null ? taxOfSection(activeSection) : 0;
            return (<>
              <div className="border-t border-hairline pt-3 flex items-center justify-between">
                <span className="text-sm text-ink">Subtotal</span>
                <span className="text-sm text-ink">${gross.toFixed(2)}</span>
              </div>
              {disc > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-orange-600">{gbbMode ? 'Discounts' : 'Potential Savings'}</span>
                  <span className="text-sm text-orange-600">-${disc.toFixed(2)}</span>
                </div>
              )}
              {tax > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">{appliedRateName ? `Tax, ${appliedRateName} ${appliedTax}%` : `Tax (${appliedTax}%)`}</span>
                  <span className="text-sm text-ink">${tax.toFixed(2)}</span>
                </div>
              )}
              <div className="border-t border-hairline pt-2 flex items-center justify-between">
                <span className="text-sm font-bold text-ink">{gbbMode ? `${activeTier?.label || 'Option'} Total` : 'Grand Total'}</span>
                <span className="text-base font-bold text-blue">${(gross - disc + tax).toFixed(2)}</span>
              </div>
            </>);
          })()}
        </Card>

        {/* Notes */}
        <Card>
          <label className="block text-sm font-medium text-ink mb-1">Notes</label>
          <div className="flex gap-2 items-start">
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={3}
            placeholder="Internal notes or customer-facing notes..."
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-[16px] focus:outline-none focus:ring-2 focus:ring-blue resize-none"
          />
          <MicButton onText={t => setNotes(n => addOnTop(n, t))} />
          </div>
        </Card>

        {/* Terms */}
        <Card>
          <label className="block text-sm font-medium text-ink mb-1">Terms & Conditions</label>
          <textarea
            value={terms}
            onChange={e => setTerms(e.target.value)}
            rows={3}
            placeholder="Payment terms, warranty, cancellation policy..."
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue resize-none"
          />
        </Card>

        {/* QA#57: Add tax (company rules). Saved as each line's tax_rate, same as Android.
            David 2026-12-19: a tech who charges through the company sees no tax card at all;
            the company's tax applies (the totals still show it). */}
        {canTax && <Card>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-ink">Tax</p>
              <p className="text-sm text-muted">
                {appliedTax == null ? 'No tax on this estimate'
                  : `${appliedRateName ? appliedRateName + ' ' : ''}${appliedTax}% on materials${laborTaxable ? ' and labor' : ''}`}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              {appliedTax != null && <Button variant="outlined" onClick={() => { taxTouched.current = true; setTaxArea(null) }}>Remove</Button>}
              {appliedTax == null && <Button variant="outlined" loading={taxBusy} onClick={addTax}>Add tax</Button>}
              {appliedTax != null && <Button variant="outlined" onClick={() => { taxTouched.current = true; setShowTaxPicker(true) }}>Change</Button>}
            </div>
          </div>
        </Card>}
        {/* David's 77: the job's city is in no tax area */}
        <Modal isOpen={!!taxLookup} onClose={() => setTaxLookup(null)} title="Set tax rate">
          {taxLookup && (
            <div className="space-y-3">
              <p className="text-sm text-ink">
                {taxLookup.city ? <>{taxLookup.city}{taxLookup.state ? `, ${taxLookup.state}` : ''} is outside your tax areas.</> : 'This job has no city, so no tax area matches.'}
              </p>
              {taxLookup.city && (<>
                <Input label="Tax rate for this city (%)" type="number" value={taxLookupRate} onChange={e => setTaxLookupRate(e.target.value)} />
                <p className="text-xs text-muted">It applies to this job and is added to Settings, Tax Rules.</p>
              </>)}
              <div className="flex gap-2 justify-end">
                <Button variant="outlined" onClick={() => setTaxLookup(null)}>Cancel</Button>
                {taxLookup.city && (
                  <Button loading={taxBusy} disabled={taxLookupRate === '' || !(Number(taxLookupRate) >= 0 && Number(taxLookupRate) <= 100)} onClick={setRateForCity}>Set tax rate</Button>
                )}
              </div>
              {!taxLookup.city && (
                <div className="space-y-2">
                  {(taxSettings?.rates || []).map(r => (
                    <Button key={r.id} variant="outlined" className="w-full justify-between"
                      onClick={() => { setTaxArea({ name: r.name, rate: Number(r.rate), labor: !!r.labor_taxable }); setTaxLookup(null); }}>
                      <span>{r.name}</span><span>{r.rate}%</span>
                    </Button>
                  ))}
                  <Input label="Or a rate for this estimate only (%)" type="number" value={taxLookupRate} onChange={e => setTaxLookupRate(e.target.value)} />
                  <Button className="w-full" disabled={taxLookupRate === '' || !(Number(taxLookupRate) >= 0 && Number(taxLookupRate) <= 100)}
                    onClick={() => { setTaxArea({ name: null, rate: Number(taxLookupRate), labor: !!taxSettings?.labor_taxable }); setTaxLookup(null); }}>Use this rate</Button>
                </div>
              )}
            </div>
          )}
        </Modal>
        <Modal isOpen={showTaxPicker} onClose={() => setShowTaxPicker(false)} title="Change tax area">
          {(taxSettings?.rates || []).length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">No tax areas set up yet. Add them in Settings, Tax Rules.</p>
              <Button className="w-full" onClick={() => navigate('/settings/tax')}>Open Tax Rules</Button>
            </div>
          ) : (
            <div className="space-y-2">
              {(taxSettings?.rates || []).map(r => (
                <Button key={r.id} variant={Number(r.rate) === Number(appliedTax) ? 'primary' : 'outlined'} className="w-full justify-between"
                  onClick={() => { setTaxArea({ name: r.name, rate: Number(r.rate), labor: !!r.labor_taxable }); setShowTaxPicker(false); }}>
                  <span>{r.name}{r.id === taxSettings.default_rate_id ? ' (default)' : ''}</span><span>{r.rate}%</span>
                </Button>
              ))}
              <p className="text-xs text-muted pt-1">Materials are always taxed. Each area sets whether labor is taxed (Settings, Tax Rules).</p>
            </div>
          )}
        </Modal>

        {/* Deposit */}
        <Card>
          <div className="flex items-center justify-between mb-3">
            <span className="font-medium text-ink">Require Deposit</span>
            <Toggle checked={depositRequired} onChange={(e) => setDepositRequired(e.target.checked)} />
          </div>
          {depositRequired && (
            <div className="space-y-3">
              <Input label="Deposit Amount" type="number" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} placeholder="0.00" />
              {/* David's 103d: a % deposit stays a percent; its dollars follow the total, live. */}
              {depositType === 'percent' && (() => {
                const g = sectionTotal({ ...activeSection, discounts: [] });
                const d = (activeSection.discounts || []).reduce((s, i) => s + discountDollars(i, g), 0);
                const t = g - d + (appliedTax != null ? taxOfSection(activeSection) : 0);
                return <p className="text-xs text-muted">{Number(depositAmount) || 0}% of ${t.toFixed(2)} = ${(t * (Number(depositAmount) || 0) / 100).toFixed(2)}</p>;
              })()}
              <div className="flex gap-2">
                {['flat', 'percent'].map((t) => (
                  <button key={t} type="button" onClick={() => setDepositType(t)} className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-colors min-h-[44px] ${depositType === t ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'}`}>
                    {t === 'flat' ? 'Flat Amount' : 'Percentage'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Total */}
        {/* David 2026-12-13: the separate Total card is gone; Grand Total sits in the totals rows
            under the line items, same as Android's Summary. */}
      </div>

      {/* Sticky bottom action buttons. On phones they sit above the bottom menu bar (56px),
          which used to cover them. */}
      {/* QA#149: same buttons as Android: Get Signature / Send for Sig, then Save.
          (Web keeps Cancel next to Save.) */}
      <div className="fixed bottom-[56px] md:bottom-0 left-0 right-0 bg-card border-t border-hairline p-3 space-y-2 max-w-3xl mx-auto z-40">
        <div className="flex gap-2">
          <Button type="button" variant="outlined" onClick={() => handleSave('sign')} loading={saving} disabled={saving} className="flex-1 whitespace-nowrap">
            <PenLine size={16} /> Get Signature
          </Button>
          <Button type="button" variant="outlined" onClick={() => handleSave('send')} loading={saving} disabled={saving} className="flex-1 whitespace-nowrap">
            <PenLine size={16} /> Send for Sig
          </Button>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outlined" onClick={() => navigate(-1)} className="flex-1">
            Cancel
          </Button>
          <Button onClick={() => handleSave('save')} loading={saving} disabled={saving} className="flex-1">
            Save
          </Button>
        </div>
      </div>

      <VoiceLinesDialog isOpen={showVoice} onClose={() => setShowVoice(false)} docType="estimate" onLines={applyVoice} />

      {discountFor && (
        <DiscountModal base={discountFor.base} initial={discountFor.initial} onClose={() => setDiscountFor(null)}
          onAdd={item => { discountFor.setter(prev => ({ ...prev, discounts: [...(prev.discounts || []), item] })); setDiscountFor(null); }} />
      )}

      {/* QA#149: Android's price book picker (list, item screen, picked tray, New Item) */}
      <PricebookPicker isOpen={pricebookModal !== null} type={pricebookModal?.type}
        ruleTaxable={(it) => (it.item_type === 'material' || it.item_type === 'part') ? true : laborTaxable}
        onClose={() => setPricebookModal(null)} onDone={addFromPricebook} />

      {/* Quick Create Customer Modal */}
      <QuickCreateCustomerModal
        isOpen={showQuickCreate}
        onClose={() => setShowQuickCreate(false)}
        onCreated={onCustomerCreated}
        prefill={quickCreatePrefill}
      />
    </div>
  );
}
