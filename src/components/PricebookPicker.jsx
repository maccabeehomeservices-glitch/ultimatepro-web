import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search, Minus, Plus, PlusCircle, Package, Wrench, ShoppingCart } from 'lucide-react';
import { Button, Modal, Toggle } from './ui';
import { useGet } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { uploadsApi } from '../lib/api';
import api from '../lib/api';

// The price book picker, exactly like Android (PricebookItemListScreen + PricebookItemDetailScreen +
// the "New Item" dialog). Shared by the estimate builder and the invoice screens (QA#149).
//   - a row: photo or type icon, name, SKU, price; (+) picks it, then a - n + stepper;
//   - tapping a row opens the item: name, SKU, category, description, quantity, unit price
//     (Override price), taxable, line total, "Add item" / "Update item";
//   - bottom bar "N items · $X" with Done; Done hands every pick back at once;
//   - "New Item" (needs price book edit): save to the price book, or use it on this document only.
// Declared at module level (QA#148): nothing here is rebuilt while typing.
// onDone(entries): entries = [{ item, qty, price }] where price is null unless overridden.
const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const priceOf = (it) => Number(it.unit_price ?? it.price ?? 0);
const isMaterial = (t) => t === 'material' || t === 'part';
// Item cost for the team (David 2026-12-18). The server leaves cost_price out for anyone whose
// "see item cost" switch is off, so it shows only when it came back. Never on customer pages, PDFs or emails.
const costOf = (it) => (it.cost_price === undefined || it.cost_price === null || it.cost_price === '' ? null : Number(it.cost_price));

function TypeIcon({ item, size = 20 }) {
  return isMaterial(item.item_type) ? <Package size={size} className="text-blue" /> : <Wrench size={size} className="text-blue" />;
}

function Thumb({ item, big = false }) {
  const box = big ? 'w-16 h-16 rounded-xl' : 'w-[42px] h-[42px] rounded-lg';
  return (
    <div className={`${box} bg-background flex items-center justify-center overflow-hidden shrink-0`}>
      {item.image_url
        ? <img src={item.image_url} alt="" className="w-full h-full object-cover" />
        : <TypeIcon item={item} size={big ? 32 : 20} />}
    </div>
  );
}

function ItemRow({ item, entry, onTap, onAdd, onQty }) {
  return (
    <div role="button" tabIndex={0} onClick={onTap} onKeyDown={e => { if (e.key === 'Enter') onTap(); }}
      className="w-full flex items-center gap-3 p-3 rounded-xl border border-hairline bg-card hover:bg-background cursor-pointer text-left">
      <Thumb item={item} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-ink truncate">{item.name}</p>
        {item.sku && <p className="text-xs text-muted truncate">SKU: {item.sku}</p>}
        <p className="text-sm">
          <span className="font-bold text-blue">{money(priceOf(item))}</span>
          {costOf(item) !== null && <span className="text-xs text-muted ml-2" data-testid="picker-item-cost">Cost {money(costOf(item))}</span>}
        </p>
      </div>
      {entry ? (
        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
          <button type="button" aria-label="Less" onClick={() => onQty(entry.qty - 1)}
            className="w-11 h-11 flex items-center justify-center rounded-lg text-ink hover:bg-background"><Minus size={16} /></button>
          <span className="w-8 h-8 rounded-full bg-blue text-white text-xs font-bold flex items-center justify-center">{entry.qty}</span>
          <button type="button" aria-label="More" onClick={() => onQty(entry.qty + 1)}
            className="w-11 h-11 flex items-center justify-center rounded-lg text-ink hover:bg-background"><Plus size={16} /></button>
        </div>
      ) : (
        <button type="button" aria-label={`Add ${item.name}`} onClick={e => { e.stopPropagation(); onAdd(); }}
          className="w-11 h-11 flex items-center justify-center rounded-full text-blue hover:bg-blue/10">
          <PlusCircle size={24} />
        </button>
      )}
    </div>
  );
}

function ItemDetail({ item, entry, ruleTaxable, onBack, onSave }) {
  const { canChangeTax } = useAuth();
  const canTax = canChangeTax();   // David 2026-12-19: no Taxable switch without "Can add or change tax"
  const [qty, setQty] = useState(entry?.qty || 1);
  const [priceText, setPriceText] = useState(((entry?.price ?? priceOf(item))).toFixed(2));
  const [overriding, setOverriding] = useState(entry?.price != null);
  // QA#149 (David): the switch starts at what the tax rule gives this line; leaving it different
  // overrides the rule for this one line (tax_override).
  const rule = ruleTaxable(item);
  const [taxable, setTaxable] = useState(typeof entry?.taxOverride === 'boolean' ? entry.taxOverride : rule);
  const linePrice = Number.isFinite(parseFloat(priceText)) ? parseFloat(priceText) : priceOf(item);
  function save() {
    const p = Number.isFinite(parseFloat(priceText)) ? parseFloat(priceText) : priceOf(item);
    onSave({ qty, price: overriding && p !== priceOf(item) ? p : null, taxOverride: taxable !== rule ? taxable : undefined });
  }
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm text-muted hover:text-ink min-h-[44px]"><ArrowLeft size={16} /> Back to items</button>
      <div className="rounded-2xl border border-hairline p-4">
        <div className="flex items-center gap-4">
          <Thumb item={item} big />
          <div className="min-w-0">
            <p className="font-bold text-ink">{item.name}</p>
            {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
            {item.category_name && <p className="text-xs text-muted">{item.category_name}</p>}
            {costOf(item) !== null && <p className="text-xs text-muted" data-testid="picker-detail-cost">Cost {money(costOf(item))} · Price {money(priceOf(item))}</p>}
          </div>
        </div>
        {item.description && <p className="text-sm text-muted mt-2 whitespace-pre-line">{item.description}</p>}
      </div>
      <div className="rounded-2xl border border-hairline p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink">Quantity</span>
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Less" onClick={() => setQty(q => Math.max(1, q - 1))}
              className="w-11 h-11 rounded-full border border-hairline flex items-center justify-center"><Minus size={16} /></button>
            <span className="text-xl font-bold w-8 text-center">{qty}</span>
            <button type="button" aria-label="More" onClick={() => setQty(q => q + 1)}
              className="w-11 h-11 rounded-full border border-hairline flex items-center justify-center"><Plus size={16} /></button>
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="font-semibold text-ink">Unit Price</span>
            <Button type="button" variant="outlined" onClick={() => setOverriding(o => !o)}>{overriding ? 'Use default' : 'Override price'}</Button>
          </div>
          <div className={`flex items-center rounded-xl border border-hairline px-3 min-h-[44px] ${overriding ? 'focus-within:ring-2 focus-within:ring-blue' : 'bg-background opacity-70'}`}>
            <span className="text-muted mr-1">$</span>
            <input type="number" inputMode="decimal" step="0.01" min="0" value={priceText} disabled={!overriding}
              onChange={e => { setPriceText(e.target.value); setOverriding(true); }} aria-label="Unit price"
              className="flex-1 py-2 text-[16px] bg-transparent focus:outline-none" />
          </div>
        </div>
        {canTax && <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold text-ink">Taxable</p>
            <p className="text-xs text-muted">Apply tax to this item</p>
          </div>
          <Toggle checked={taxable} onChange={() => setTaxable(t => !t)} />
        </div>}
        <div className="flex items-center justify-between">
          <span className="font-bold text-ink">Line Total</span>
          <span className="font-bold text-blue">{money(qty * linePrice)}</span>
        </div>
      </div>
      <Button type="button" className="w-full" onClick={save}><ShoppingCart size={16} /> {entry ? 'Update item' : 'Add item'}</Button>
    </div>
  );
}

const EMPTY_NEW = { name: '', sku: '', description: '', unit_price: '', cost_price: '', item_type: 'labor', taxable: false, category_id: '', image_url: '' };

function NewItemForm({ type, onCancel, onSaved }) {
  const [f, setF] = useState({ ...EMPTY_NEW, item_type: isMaterial(type) ? 'material' : 'labor' });
  const [addToPricebook, setAddToPricebook] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const { data: catData } = useGet('/pricebook/categories');
  const categories = catData?.categories || catData || [];
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));
  const field = 'w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] text-ink bg-card focus:outline-none focus:ring-2 focus:ring-blue';
  const chip = (on) => `flex-1 min-h-[44px] rounded-lg border text-sm font-medium ${on ? 'border-blue bg-blue/10 text-blue' : 'border-hairline text-ink'}`;
  async function upload(e) {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(true);
    try { const r = await uploadsApi.upload(file, 'pricebook_item', '', 'pricebook'); const url = r.data?.url || r.data?.secure_url; if (url) setF(p => ({ ...p, image_url: url })); }
    catch { setError('Image upload failed'); } finally { setUploading(false); }
  }
  async function save() {
    if (!f.name.trim()) return;
    const data = {
      name: f.name.trim(), sku: f.sku.trim() || null, description: f.description.trim() || null,
      unit_price: parseFloat(f.unit_price) || 0, cost_price: parseFloat(f.cost_price) || 0,
      item_type: f.item_type, taxable: f.taxable, category_id: f.category_id || null, image_url: f.image_url || null,
    };
    if (!addToPricebook) { onSaved({ ...data, id: null, _temp: true }); return; }   // this document only, nothing saved
    setBusy(true); setError(null);
    try { const r = await api.post('/pricebook/items', data); onSaved(r.data?.item || r.data); }
    catch (err) { setError(err?.response?.data?.error || 'Could not save the item'); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <button type="button" onClick={onCancel} className="flex items-center gap-1 text-sm text-muted hover:text-ink min-h-[44px]"><ArrowLeft size={16} /> Back to items</button>
      <p className="font-bold text-ink">New Item</p>
      <div className="flex items-center gap-3">
        <div className="w-16 h-16 rounded-xl bg-background overflow-hidden flex items-center justify-center">
          {f.image_url ? <img src={f.image_url} alt="" className="w-full h-full object-cover" /> : <Package size={24} className="text-muted" />}
        </div>
        <label className="text-sm text-blue font-medium cursor-pointer min-h-[44px] flex items-center">
          {uploading ? 'Uploading...' : f.image_url ? 'Change photo' : 'Add photo'}
          <input type="file" accept="image/*" className="hidden" onChange={upload} />
        </label>
      </div>
      <input className={field} placeholder="Name *" aria-label="Name" value={f.name} onChange={set('name')} />
      <input className={field} placeholder="SKU" aria-label="SKU" value={f.sku} onChange={set('sku')} />
      <textarea className={field} rows={2} placeholder="Description" aria-label="Description" value={f.description} onChange={set('description')} />
      <div className="flex gap-2">
        <input className={field} type="number" inputMode="decimal" step="0.01" min="0" placeholder="Price $" aria-label="Price" value={f.unit_price} onChange={set('unit_price')} />
        <input className={field} type="number" inputMode="decimal" step="0.01" min="0" placeholder="Cost $" aria-label="Cost" value={f.cost_price} onChange={set('cost_price')} />
      </div>
      <div className="flex gap-2">
        <button type="button" className={chip(f.item_type === 'labor')} onClick={() => setF(p => ({ ...p, item_type: 'labor' }))}>Labor</button>
        <button type="button" className={chip(f.item_type === 'material')} onClick={() => setF(p => ({ ...p, item_type: 'material' }))}>Material</button>
      </div>
      <div className="flex items-center justify-between min-h-[44px]">
        <span className="text-sm text-ink">Taxable</span>
        <Toggle checked={f.taxable} onChange={() => setF(p => ({ ...p, taxable: !p.taxable }))} />
      </div>
      <div className="flex items-center justify-between min-h-[44px]">
        <div><p className="text-sm text-ink">Add to Price Book</p><p className="text-xs text-muted">Save for future use</p></div>
        <Toggle checked={addToPricebook} onChange={() => setAddToPricebook(v => !v)} />
      </div>
      {categories.length > 0 && (
        <select className={field} aria-label="Category" value={f.category_id} onChange={set('category_id')}>
          <option value="">No category</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outlined" className="flex-1" onClick={onCancel}>Cancel</Button>
        <Button type="button" className="flex-1" onClick={save} disabled={!f.name.trim() || busy || uploading}>Save</Button>
      </div>
    </div>
  );
}

// ruleTaxable(item): what the document's tax rule gives this item (materials taxed; labor per settings).
export default function PricebookPicker({ isOpen, type, onClose, onDone, ruleTaxable = (it) => isMaterial(it.item_type) }) {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [picked, setPicked] = useState({});      // id -> { item, qty, price }
  const [view, setView] = useState({ name: 'list' });   // list | detail {item} | new
  useEffect(() => { if (isOpen) { setSearch(''); setQuery(''); setShowAll(false); setPicked({}); setView({ name: 'list' }); } }, [isOpen]);
  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 250); return () => clearTimeout(t); }, [search]);
  const typed = type === 'labor' || type === 'material';
  const url = useMemo(() => {
    if (!isOpen) return null;
    const p = new URLSearchParams();
    if (query) p.set('search', query);
    if (typed && !showAll) p.set('type', type);
    const qs = p.toString();
    return `/pricebook/items${qs ? `?${qs}` : ''}`;
  }, [isOpen, query, typed, showAll, type]);
  const { data, loading } = useGet(url, [url]);
  const items = (Array.isArray(data) ? data : data?.items || []).filter(Boolean);
  const entries = Object.values(picked);
  const count = entries.reduce((s, e) => s + e.qty, 0);
  const total = entries.reduce((s, e) => s + e.qty * (e.price ?? priceOf(e.item)), 0);
  const keyOf = (it) => it.id || it._tempKey;
  const pick = (item, qty = 1) => setPicked(p => { const k = keyOf(item); const ex = p[k]; return { ...p, [k]: ex ? { ...ex, qty: ex.qty + qty } : { item, qty, price: null } }; });
  const setQty = (item, qty) => setPicked(p => { const k = keyOf(item); const n = { ...p }; if (qty <= 0) delete n[k]; else n[k] = { ...n[k], qty }; return n; });
  const finish = (list) => { onDone(list); };
  const canNew = can('pricebook', 'edit_self');
  const title = type === 'material' ? 'Add Material' : type === 'labor' ? 'Add Labor' : 'Add from Price Book';
  const footer = view.name === 'list' && count > 0 ? (
    <div className="flex w-full items-center justify-between gap-3">
      <span className="font-semibold text-ink">{count} item{count !== 1 ? 's' : ''} · {money(total)}</span>
      <Button type="button" onClick={() => finish(Object.values(picked))}>Done →</Button>
    </div>
  ) : null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} footer={footer} size="lg">
      {view.name === 'detail' && (
        <ItemDetail item={view.item} entry={picked[keyOf(view.item)]} ruleTaxable={ruleTaxable} onBack={() => setView({ name: 'list' })}
          onSave={({ qty, price, taxOverride }) => {
            setPicked(p => ({ ...p, [keyOf(view.item)]: { item: view.item, qty, price, taxOverride } }));
            setView({ name: 'list' });
          }} />
      )}
      {view.name === 'new' && (
        <NewItemForm type={type} onCancel={() => setView({ name: 'list' })}
          onSaved={(item) => {
            // Like Android: the new item is picked and goes straight onto the document.
            const it = item.id ? item : { ...item, _tempKey: `tmp-${Date.now()}` };
            finish([...Object.values(picked), { item: it, qty: 1, price: null }]);
          }} />
      )}
      {view.name === 'list' && (
        <div className="space-y-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search items..." aria-label="Search items"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-hairline focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px] text-[16px]" />
          </div>
          <div className="flex items-center justify-between gap-2">
            {typed ? (
              <div className="flex gap-2 text-sm">
                <button type="button" onClick={() => setShowAll(false)}
                  className={`px-3 min-h-[36px] rounded-full font-medium border ${!showAll ? 'border-blue bg-blue/10 text-blue' : 'border-hairline text-ink'}`}>{type === 'material' ? 'Materials only' : 'Labor only'}</button>
                <button type="button" onClick={() => setShowAll(true)}
                  className={`px-3 min-h-[36px] rounded-full font-medium border ${showAll ? 'border-blue bg-blue/10 text-blue' : 'border-hairline text-ink'}`}>Show all</button>
              </div>
            ) : <span />}
            {canNew && <Button type="button" variant="outlined" onClick={() => setView({ name: 'new' })}><Plus size={14} /> New Item</Button>}
          </div>
          {loading && items.length === 0 && <p className="text-center text-muted text-sm py-4">Loading...</p>}
          {!loading && items.length === 0 && <p className="text-center text-muted text-sm py-4">{query ? `No items match "${query}"` : 'No items found'}</p>}
          <div className="space-y-2">
            {items.map(item => (
              <ItemRow key={item.id} item={item} entry={picked[item.id]}
                onTap={() => setView({ name: 'detail', item })}
                onAdd={() => pick(item)}
                onQty={(q) => setQty(item, q)} />
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
