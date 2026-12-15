import { useState } from 'react';
import { Button, Modal } from './ui';

// Shared by the estimate builder and the invoice screen (David 2026-12-13).
// David 2026-12-13: exactly like Android's DiscountDialog. Fixed $ or Percentage %; a percentage
// is turned into dollars against the current subtotal (labor + materials) when it is added, and
// saved as one "discount" line (quantity 1, unit_price = dollars), labeled "Name (10%)".
// `initial` (voice to estimate): { name, percent } prefills a spoken discount that still needs an amount.
export default function DiscountModal({ base, onClose, onAdd, initial }) {
  const [name, setName] = useState(initial?.name || '');
  const [amount, setAmount] = useState(initial?.percent != null ? String(initial.percent) : '');
  const [isPercent, setIsPercent] = useState(initial?.percent != null);
  const n = parseFloat(amount);
  const dollars = Number.isFinite(n) ? (isPercent ? base * n / 100 : n) : null;
  const ok = dollars != null && dollars > 0;
  const chip = (active) => `flex-1 min-h-[44px] rounded-lg border text-sm font-medium ${active ? 'border-blue bg-blue/10 text-blue' : 'border-hairline text-ink'}`;
  function add() {
    if (!ok) return;
    const pctText = String(parseFloat(amount.trim()));   // 10 -> "10", 12.50 -> "12.5" (QA#4)
    const label = isPercent ? `${name.trim() || 'Discount'} (${pctText}%)` : (name.trim() || 'Discount');
    onAdd({ name: label, description: '', unit: 'ea', taxable: false, tax_rate: 0, quantity: 1, unit_price: +dollars.toFixed(2), total: +dollars.toFixed(2), item_type: 'discount', discount_percent: isPercent ? n : null });
  }
  return (
    <Modal isOpen onClose={onClose} title="Add Discount"
      footer={<>
        <Button variant="outlined" onClick={onClose}>Cancel</Button>
        <Button onClick={add} disabled={!ok}>Add</Button>
      </>}>
      <div className="space-y-3">
        <div className="flex gap-2">
          <button type="button" className={chip(!isPercent)} onClick={() => { setIsPercent(false); setAmount(''); }}>Fixed $</button>
          <button type="button" className={chip(isPercent)} onClick={() => { setIsPercent(true); setAmount(''); }}>Percentage %</button>
        </div>
        <label className="block">
          <span className="block text-[12px] font-medium text-muted mb-1">Description</span>
          <input value={name} onChange={e => setName(e.target.value)} aria-label="Description"
            className="w-full rounded-[11px] border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] text-ink bg-card focus:outline-none focus:ring-2 focus:ring-blue" />
        </label>
        <div>
          <label className="block text-sm font-medium text-ink mb-1">{isPercent ? 'Percentage' : 'Amount'}</label>
          <div className="flex items-center rounded-xl border border-hairline px-3 min-h-[44px] focus-within:ring-2 focus-within:ring-blue">
            {!isPercent && <span className="text-muted mr-1">$</span>}
            <input type="number" inputMode="decimal" step="any" min="0" value={amount} onChange={e => setAmount(e.target.value)}
              className="flex-1 py-2 text-[16px] bg-transparent focus:outline-none" aria-label={isPercent ? 'Percentage' : 'Amount'} />
            {isPercent && <span className="text-muted ml-1">%</span>}
          </div>
        </div>
        {isPercent && ok && <p className="text-xs text-red-500">= -${dollars.toFixed(2)} discount</p>}
      </div>
    </Modal>
  );
}

