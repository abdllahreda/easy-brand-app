// «أرصدة وأسعار الأصناف»: what one box cost in the last purchase invoices of each item (owner, 2026-12-24: the last invoice first, the ones before it beside it).
// Shared by the management PC (inv_app.mjs keeps a copy of this file next to it) and the demo (make_demo.mjs). No files, no network here.
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100, day = d => Math.round(Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') / 864e5);
const OWN = /^\s*easy\s*brand/i;      // opening stock entered as an "invoice" from the company itself: not a purchase
const BONUS_DAYS = 45;                // free goods on their own invoice belong to the nearest paid one of the same supplier (same rule as tools/pricing_build.mjs)

// buy = branchflow's bf_buy (one row per invoice, item and batch; quantities in pieces), suppliers = [{ SupplierId, SupplierName }], ratio(item id) = pieces per box
// -> Map(item id -> [[invoice date, supplier, ICP invoice no., paid boxes, free boxes, cost per box before VAT after discounts and free goods], ...]), newest first, `keep` at most
export function lastCosts(buy, suppliers, ratio, keep = 3) {
  const names = new Map(suppliers.map(r => [r.SupplierId, String(r.SupplierName || '').trim()])), items = new Map();
  for (const r of buy) {
    if (OWN.test(names.get(r.sup) || '')) continue;
    let m = items.get(r.item); if (!m) items.set(r.item, m = new Map());
    let o = m.get(r.inv); if (!o) m.set(r.inv, o = { d: String(r.d).slice(0, 10), sup: r.sup, code: String(r.code || ''), n: f(r.inv), q: 0, free: 0, net: 0 });
    const net = f(r.net) * (f(r.hnet) > 0 ? 1 - Math.min(1, f(r.addd) / f(r.hnet)) : 1);   // with its share of the discount on the whole invoice
    if (net > 0.005) { o.q += f(r.q); o.net += net; } else o.free += f(r.q);
    o.free += f(r.bonus);
  }
  const out = new Map();
  for (const [id, m] of items) {
    const all = [...m.values()], paid = all.filter(o => o.net > 0.005 && o.q > 0), u = ratio(id) || 1;
    for (const b of all) {
      if (paid.includes(b) || !(b.free > 0)) continue;
      const gap = p => Math.abs(day(p.d) - day(b.d)), near = paid.filter(p => p.sup === b.sup && gap(p) <= BONUS_DAYS).sort((x, y) => gap(x) - gap(y))[0];
      if (near) near.more = (near.more || 0) + b.free;
    }
    paid.sort((x, y) => (x.d < y.d ? 1 : x.d > y.d ? -1 : y.n - x.n));
    if (paid.length) out.set(id, paid.slice(0, keep).map(o => { const free = o.free + (o.more || 0); return [o.d, names.get(o.sup) || 'مورد ' + o.sup, o.code, r2(o.q / u), r2(free / u), r2(o.net / (o.q + free) * u)]; }));
  }
  return out;
}

// The full invoice history (bf_buy) is read every 3 hours, after the inventory; invoices entered since then come from the purchasing export read just before it.
// poLines = po_lines (unit ratio `ur`, last 400 days), heads = pu_inv (discount on the whole invoice, hourly), codes = po_invoices
export function withNew(buy, poLines, heads = [], codes = []) {
  const known = new Set(buy.map(r => r.inv)), H = new Map(heads.map(h => [h.id, h])), C = new Map(codes.map(c => [c.inv, c.code])), out = [...buy];
  for (const l of poLines) {
    if (known.has(l.inv)) continue;
    const h = H.get(l.inv) || {}, u = f(l.ur) || 1;
    out.push({ inv: l.inv, code: C.get(l.inv) || h.code || '', d: l.d, sup: l.sup, item: l.item, q: f(l.qty) * u, bonus: f(l.bonus) * u, net: f(l.gross) - f(l.disc1) - f(l.disc2), hnet: f(h.gross) - f(h.disc), addd: f(h.addd) });
  }
  return out;
}
