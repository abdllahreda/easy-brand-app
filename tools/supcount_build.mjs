// «جرد الموردين»: turns the READ-ONLY ICP exports into the batch data of the supplier count (shape described in public/supcount-calc.js).
// Shared by the management PC (count_app.mjs keeps a copy of this file next to it) and the demo (make_demo_supcount.mjs). No files, no network here.
import { supplierStatus } from './stagnant_build.mjs';
import { isDeduction } from './purreport_build.mjs';
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const q4 = v => Math.round(v * 1e4) / 1e4, r2 = v => Math.round(v * 100) / 100;
const DAY = 864e5, dn = s => Math.round(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY);
// ICP enters opening stock as an "invoice" from the company itself: not a supplier (same rule as the purchases report)
// (kept in its batch as supplier -1, so what was sold of it is never counted for the supplier who brought the same batch number later)
const OWN = /^\s*easy\s*brand/i, OPENING = '';

// T = { items: [{ id, code, name, cat, ratio (pieces per box), price (box, item card), vat }], suppliers: [{ SupplierId, SupplierName }],
//       buy: branchflow's bf_buy (invoice lines per batch), late: purreport's pu_batchbuy (newer invoices, quantity only), pret: bf_pret, terms / types: the owner's supplier status (payment term, consignment), as in the stagnant report,
//       ledger / invoices / preturns / payments / notices / other: purchasing's po_trs, po_invoices, po_returns, po_payments, po_notices, po_gl_other; ded: purreport's pu_ded,
//       batches: bf_batch, liveBatches: live/inv_batches, open / moves / sales / returns: the count export WITH the batch column }
// meta = { data_time, from, to, branches: [names], pharm: [branch ids, same order] }
export function buildSup(T, meta) {
  const D0 = dn(meta.from), IT = new Map(T.items.map(x => [x.id, x])), names = new Map(T.suppliers.map(r => [r.SupplierId, r.SupplierName.trim()]));
  const sups = [], sIx = new Map(), sx = s => { if (s === OPENING) return -1; let i = sIx.get(s); if (i === undefined) { i = sups.push(names.get(s) || 'مورد ' + s) - 1; sIx.set(s, i); } return i; };
  const own = s => OWN.test(names.get(s) || '');
  const items = [], iIx = new Map(), ix = id => { let i = iIx.get(id); if (i === undefined) { const x = IT.get(id); i = items.push([x.code, x.name, x.cat, x.ratio, x.vat]) - 1; iIx.set(id, i); } return i; };
  const B = new Map(), get = (item, b) => { if (!IT.has(item)) return null; const k = item + '|' + (b || ''); let o = B.get(k); if (!o) B.set(k, o = { item, b: b || '', open: meta.pharm.map(() => 0), mv: new Map(), buy: new Map(), back: new Map(), paid: new Map() }); return o; };
  const cell = (r, i, v) => { const j = meta.pharm.indexOf(r.BranchId), d = dn(r.d) - D0; if (j < 0 || d < 0) return; const o = get(r.ItemId, r.b); if (!o) return; const k = d * 10 + j; let c = o.mv.get(k); if (!c) o.mv.set(k, c = [0, 0, 0]); c[i] += v; };
  for (const r of T.open) { const j = meta.pharm.indexOf(r.BranchId), o = j < 0 ? null : get(r.ItemId, r.b); if (o) o.open[j] += f(r.bal); }
  for (const r of T.sales) cell(r, 0, f(r.q));
  for (const r of T.returns) cell(r, 1, f(r.q));
  for (const r of T.moves) cell(r, 2, f(r.net));
  // purchases of each batch: one entry per supplier and invoice day (days before the period are negative)
  const seen = new Set(), itemOf = new Map(), lots = new Map();
  const addBuy = (o, sup, d, q) => { const k = sup + '|' + (dn(d) - D0); o.buy.set(k, (o.buy.get(k) || 0) + q); };
  for (const r of T.buy) {
    if (r.batch) itemOf.set(r.batch, r.item);
    const q = f(r.q) + f(r.bonus); if (!(q > 0)) continue;
    const o = get(r.item, r.batch); if (!o) continue;
    if (own(r.sup)) { addBuy(o, OPENING, r.d, q); if (r.batch) seen.add(r.batch + '|' + r.sup + '|' + r.d); continue; }
    // the same purchase as paid pieces (with their value) and free ones: the bonus of the line, and a line that cost nothing
    const paid = f(r.net) > 0.005, lk = r.item + '|' + r.sup, days = lots.get(lk) || new Map(), d = dn(r.d) - D0, x = days.get(d) || [0, 0, 0];
    if (paid) { x[0] += f(r.q); x[1] += f(r.net) * (1 - (f(r.hnet) > 0 ? Math.min(1, f(r.addd) / f(r.hnet)) : 0)); x[2] += f(r.bonus); } else x[2] += q;
    days.set(d, x); lots.set(lk, days);
    addBuy(o, r.sup, r.d, q); if (r.batch) seen.add(r.batch + '|' + r.sup + '|' + r.d);
    const p = o.paid.get(r.sup) || [0, 0]; p[0] += f(r.net) * (1 - (f(r.hnet) > 0 ? Math.min(1, f(r.addd) / f(r.hnet)) : 0)); p[1] += q; o.paid.set(r.sup, p);
  }
  const LIVE = new Map((T.liveBatches || []).map(r => [r.BatchId, r])), BT = new Map(T.batches.map(r => [r.id, r]));
  for (const r of T.late || []) {
    if (!r.b || !(f(r.q) > 0) || seen.has(r.b + '|' + r.sup + '|' + r.d)) continue;
    const item = itemOf.get(r.b) || LIVE.get(r.b)?.ItemId, o = item ? get(item, r.b) : null; if (o) addBuy(o, own(r.sup) ? OPENING : r.sup, r.d, f(r.q));
  }
  // goods sent back to a supplier: per batch when he is one of its suppliers (it leaves his part of a shared batch)
  for (const r of T.pret) { const o = B.get(r.item + '|' + (r.batch || '')); if (!o || own(r.sup)) continue; const k = r.sup + '|' + (dn(r.d) - D0); o.back.set(k, (o.back.get(k) || 0) + f(r.q)); }
  const units = T.units || new Map(), bt = [];
  for (const o of B.values()) {
    const now = o.open.slice(), mv = [];
    for (const [k, c] of [...o.mv].sort((a, b) => a[0] - b[0])) { now[k % 10] += c[2]; mv.push(Math.floor(k / 10), k % 10, q4(c[0]), q4(c[1]), q4(c[2])); }
    const buy = [...o.buy].map(([k, q]) => { const [s, d] = k.split('|'); return [+d, s, q4(q)]; }).sort((a, b) => a[0] - b[0]);
    const has = new Set(buy.map(x => x[1])), back = [...o.back].map(([k, q]) => { const [s, d] = k.split('|'); return [+d, has.has(s) ? s : OPENING, q4(q)]; }).filter(x => has.has(x[1])).sort((a, b) => a[0] - b[0]);
    const cur = now.map(q4);
    if (!mv.length && cur.every(v => v === 0) && !buy.some(x => x[0] >= 0)) continue;   // nothing left of it and nothing happened in the days of the data
    const x = IT.get(o.item), b = BT.get(o.b), l = LIVE.get(o.b), unit = b ? f(b.ratio) || 1 : units.get(l?.batch_unit) || 1, p = f(b ? b.price : l?.batch_price);
    const cost = {}; for (const [s, [v, q]] of o.paid) cost[sx(s)] = r2(v / q * x.ratio);
    bt.push([ix(o.item), String((b ? b.no : l?.BatchNo) || '').trim(), String((b ? b.exp : l?.ExpiryDate) || '').slice(0, 10), p > 0 ? r2(p * x.ratio / unit) : x.price, buy.flatMap(([d, s, q]) => [d, sx(s), q]), cur, mv, back.flatMap(([d, s, q]) => [d, sx(s), q]), cost]);
  }
  // ... and per item for the whole period (ICP lets a return carry a batch bought from someone else)
  const pr = new Map();
  for (const r of T.pret) { const d = dn(r.d) - D0; if (d < 0 || own(r.sup) || !iIx.has(r.item)) continue; const k = iIx.get(r.item) + '|' + sx(r.sup) + '|' + d; pr.set(k, (pr.get(k) || 0) + f(r.q)); }
  // only the items that a supplier ever sent free pieces of
  const free = []; for (const [k, days] of lots) { const [id, s] = k.split('|'); if (!iIx.has(id) || ![...days.values()].some(x => x[2] > 0)) continue; free.push([iIx.get(id), sx(s), [...days].sort((a, b) => a[0] - b[0]).flatMap(([d, x]) => [d, q4(x[0]), r2(x[1]), q4(x[2])])]); }
  // his account in ICP: what was paid to him, and what was owed to him when ICP started (its invoices are not in the data)
  const acc = {}, A = s => acc[s] ||= { pay: new Map(), ded: new Map(), bal: 0, flow: 0, old: 0 }, add = (m, d, v) => m.set(d, (m.get(d) || 0) + v);
  for (const r of T.ledger || []) A(r.sup).bal += f(r.cd);
  for (const r of T.invoices || []) A(r.sup).flow += f(r.net);
  for (const r of T.preturns || []) A(r.sup).flow -= f(r.net);
  for (const r of [...(T.payments || []), ...(T.other || [])]) { const v = f(r.dr) - f(r.cr); A(r.sup).flow -= v; add(A(r.sup).pay, r.d, v); }
  for (const r of T.notices || []) { const v = f(r.dr) - f(r.cr); A(r.sup).flow -= v; add(A(r.sup).ded, r.d, v); }
  // a payment voucher whose text says it is a discount or an incentive is not money paid (same rule as the purchases report)
  for (const r of T.ded || []) if (r.k === 'p' && f(r.amt) > 0 && isDeduction(r)) { add(A(r.sup).pay, r.d, -f(r.amt)); add(A(r.sup).ded, r.d, f(r.amt)); }
  // goods sent back that never came on one of his invoices: they came off the old balance
  for (const r of T.pret) if (acc[r.sup] && ![...(B.get(r.item + '|' + (r.batch || ''))?.buy.keys() || [])].some(k => k.startsWith(r.sup + '|'))) A(r.sup).old += f(r.net) * (1 - (f(r.hnet) > 0 ? Math.min(1, f(r.addd) / f(r.hnet)) : 0)) + f(r.vat);
  const flat = m => [...m].filter(x => Math.abs(x[1]) > 0.004).sort((a, b) => (a[0] < b[0] ? -1 : 1)).flatMap(([d, v]) => [d, r2(v)]);
  const pay = T.ledger && T.ledger.length ? Object.fromEntries(Object.entries(acc).filter(([s]) => sIx.has(s)).map(([s, a]) => [s, { open: r2(Math.max(0, a.bal - a.flow)), old: r2(a.old), bal: r2(a.bal), pay: flat(a.pay), ded: flat(a.ded) }])) : null;
  const status = supplierStatus(T.suppliers, T.terms, T.types), ids = [...sIx.keys()];
  return { data_time: meta.data_time, from: meta.from, to: meta.to, branches: meta.branches, sups, sid: ids, st: ids.map(s => status.get(s) || ''), cost: true, items, bt, pret: [...pr].map(([k, q]) => [...k.split('|').map(Number), q4(q)]), lots: free, pay };
}
// the same data for the management password without cost
export const noCost = d => ({ ...d, cost: false, lots: [], pay: null, bt: d.bt.map(b => b.slice(0, 8)) });
