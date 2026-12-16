import { useState, useEffect } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { customersApi } from '../lib/api';
import { Modal } from './ui';
import QuickCreateCustomerModal from './QuickCreateCustomerModal';

// QA#149 (David 2026-12-16): New Invoice works like Android. Same as Android's CustomerPickerSheet:
// "Select Customer", search, "+ New Customer", then the customer list. Picking one calls onPick.
const nameOf = (c) => c.name || c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Customer';
const initialsOf = (c) => nameOf(c).split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

export default function CustomerPickerModal({ isOpen, onClose, onPick, busy = false }) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showNew, setShowNew] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await customersApi.list({ search: query.trim() || undefined, limit: 50 });
        setList(res.data?.customers || res.data || []);
      } catch { setList([]); }
      setLoading(false);
    }, query ? 250 : 0);
    return () => clearTimeout(t);
  }, [isOpen, query]);

  useEffect(() => { if (!isOpen) { setQuery(''); setShowNew(false); } }, [isOpen]);

  return (
    <>
      <Modal isOpen={isOpen && !showNew} onClose={onClose} title="Select Customer" size="lg">
        <div className="space-y-2">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search..." aria-label="Search customers"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-hairline focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px] text-[16px]" />
          </div>
          <button type="button" onClick={() => setShowNew(true)} disabled={busy}
            className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-xl text-blue font-semibold hover:bg-blue/10">
            <UserPlus size={18} /> + New Customer
          </button>
          <div className="border-t border-hairline" />
          {loading && list.length === 0 && <p className="text-center text-muted text-sm py-4">Loading...</p>}
          {!loading && list.length === 0 && <p className="text-center text-muted text-sm py-4">No customers found</p>}
          <div className="divide-y divide-hairline">
            {(list || []).map(c => (
              <button key={c.id} type="button" disabled={busy} onClick={() => onPick(c)}
                className="w-full flex items-center gap-3 px-3 py-2 min-h-[56px] text-left hover:bg-background disabled:opacity-60">
                <span className="w-9 h-9 rounded-full bg-blue/10 text-blue text-xs font-bold flex items-center justify-center shrink-0">{initialsOf(c)}</span>
                <span className="min-w-0">
                  <span className="block font-semibold text-ink truncate">{nameOf(c)}</span>
                  {c.phone && <span className="block text-xs text-muted">{c.phone}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      </Modal>
      <QuickCreateCustomerModal isOpen={isOpen && showNew} onClose={() => setShowNew(false)}
        onCreated={(c) => { setShowNew(false); if (c) onPick(c); }} />
    </>
  );
}
