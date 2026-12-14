// Voice to estimate / invoice (David 2026-12-14): helpers shared by the estimate builder and the
// invoice item editor. See components/VoiceLinesDialog.jsx.

// Turn the server's draft lines into builder rows. A "check this" line keeps a client-only _check
// flag (the server drops unknown fields on save) and an empty price until someone types one.
export function toRows(lines) {
  return (lines || []).map(l => ({
    name: l.name, description: l.description || '', sku: l.sku || null, image_url: l.image_url || null,
    quantity: Number(l.quantity) || 1,
    unit_price: l.unit_price == null ? '' : Number(l.unit_price),
    total: l.unit_price == null ? 0 : Number(l.unit_price) * (Number(l.quantity) || 1),
    item_type: l.item_type, taxable: !!l.taxable, tax_rate: 0,
    pricebook_id: l.pricebook_id || null, price_overridden: !!l.price_overridden,
    ...(l.discount_percent != null ? { _pct: Number(l.discount_percent) } : {}),
    ...(l.check ? { _check: true } : {}),
  }));
}

// Split draft rows into the goods to add and the discounts. A percent discount is turned into
// dollars against ALL the labor + materials (what is already there plus the new lines), the same
// as the Add Discount dialog; if any of those still needs a price, or a discount has no amount,
// it is handed back as `ask` so the screen opens the Add Discount dialog prefilled.
export function planVoice(existingGoods, rows) {
  const goods = rows.filter(r => r.item_type !== 'discount');
  const all = [...(existingGoods || []), ...goods];
  const allPriced = all.every(r => r.unit_price !== '' && r.unit_price != null);
  const base = all.reduce((s, i) => s + Number(i.unit_price || 0) * Number(i.quantity || 1), 0);
  const discounts = [], ask = [];
  for (const d of rows.filter(r => r.item_type === 'discount')) {
    const { _pct, _check, ...plain } = d;
    const bare = String(d.name || 'Discount').replace(/\s*\(?\d+(\.\d+)?\s*%\)?\s*$/, '').trim() || 'Discount';
    if (_pct != null && allPriced && base > 0) {
      const dollars = +(base * _pct / 100).toFixed(2);
      discounts.push({ ...plain, name: `${bare} (${_pct}%)`, quantity: 1, unit_price: dollars, total: dollars, taxable: false, tax_rate: 0 });
    } else if (_pct == null && !_check) {
      discounts.push({ ...plain, quantity: 1, total: Number(plain.unit_price) || 0, taxable: false, tax_rate: 0 });
    } else {
      ask.push({ name: bare, percent: _pct ?? null });
    }
  }
  return { goods, discounts, ask, base };
}

// First line that still needs a price, or null. Used to block Save.
export function unpricedCheckLine(rows) {
  return (rows || []).find(r => r._check && (r.unit_price === '' || r.unit_price == null)) || null;
}
