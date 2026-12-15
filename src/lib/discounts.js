// David's 103 (2026-12-14): a percentage discount follows the estimate / invoice. Its percent is
// kept on the discount line (discount_percent) and its dollars are worked out again from the
// labor + materials whenever a line or price changes, up or down. A fixed $ discount keeps its
// amount. Older lines (no discount_percent) count as a percentage when the name ends in "(N%)".
// Same rules as the server (backend utils/discounts.js) and Android (DiscountMath.kt).

export function discountPercentOf(li) {
  if (!li || String(li.item_type || '').toLowerCase() !== 'discount') return null;
  if (li._pct != null && li._pct !== '') return Number(li._pct) > 0 ? Number(li._pct) : null;
  if (li.discount_percent !== undefined) return Number(li.discount_percent) > 0 ? Number(li.discount_percent) : null;
  const m = String(li.name || '').match(/\((\d+(?:\.\d+)?)%\)\s*$/);
  return m ? Number(m[1]) : null;
}

export function discountBase(goods) {
  return (goods || []).reduce((s, i) => s + Number(i.unit_price ?? i.price ?? 0) * Number(i.quantity ?? i.qty ?? 1), 0);
}

// dollars of one discount line against a base
export function discountDollars(li, base) {
  const pct = discountPercentOf(li);
  if (pct == null) return Number(li.unit_price ?? li.price ?? 0) * Number(li.quantity ?? li.qty ?? 1);
  return +((base * pct) / 100).toFixed(2);
}

// Re-work every percentage discount in a flat list (goods + discounts).
export function applyPercentDiscounts(items) {
  const base = discountBase((items || []).filter(i => i.item_type !== 'discount'));
  return (items || []).map(li => {
    if (li.item_type !== 'discount') return li;
    const pct = discountPercentOf(li);
    if (pct == null) return li;
    const d = +((base * pct) / 100).toFixed(2);
    return { ...li, discount_percent: pct, quantity: 1, unit_price: d, total: d };
  });
}

// The field to send with a discount line: its percent, or null for a fixed $ discount.
export function discountPercentField(li) {
  return li.item_type === 'discount' ? { discount_percent: discountPercentOf(li) } : {};
}
