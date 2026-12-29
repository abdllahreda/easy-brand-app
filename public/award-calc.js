// Rules of «الترسية» (award.html, owner's request 2026-12-28): who supplied every item of an approved combined order cheapest in a period he chooses.
// No page and no network here. Check: node tools/check_award.mjs
// Cost = what a box really cost on the purchase invoices: before VAT, after every discount, with the bonus and free boxes counted.
const DAY = 864e5, dn = s => Math.round(Date.parse(s + "T00:00:00Z") / DAY);
export const BULK = "طلبية مجمّعة · ", GAP = 30 * 60e3, FREE = 45;   // the name bulkorder.js signs its orders with; the pharmacies of one order are sent together

// the combined orders among the branch orders (`br_ord` keeps one per pharmacy): same sender, coverage and categories, sent together, each pharmacy once
// -> newest first [{ id, ids, at, name, cov, cats, brs: [pharmacy], items: [{ c, n, k, q, b: { pharmacy: boxes } }] }]
// all = the log («سجل الطلبيات»): the cancelled ones too, each group with its state in `gone`
export function groupOrders(O, all) {
  const out = [];
  for (const o of O.filter(o => String(o.byName || "").startsWith(BULK) && (all || o.status !== "cancelled")).sort((a, b) => a.at - b.at)) {
    const gone = o.status === "cancelled", key = [o.by, o.cov, ...(o.cats || []), gone].join("|"), g = out.findLast(g => g.key === key && o.at - g.end <= GAP && !g.brs.includes(o.br)) || (out.push({ key, id: o.id, ids: [], at: o.at, name: o.byName.slice(BULK.length), cov: o.cov, cats: o.cats || [], brs: [], gone, m: new Map() }), out.at(-1));
    g.end = o.at; g.ids.push(o.id); g.brs.push(o.br);
    for (const l of o.lines) if (l.c && l.q > 0) { const x = g.m.get(l.c) || { c: String(l.c), n: l.n, k: l.k, q: 0, b: {} }; x.q += l.q; x.b[o.br] = (x.b[o.br] || 0) + l.q; g.m.set(l.c, x); }
  }
  return out.map(({ m, key, end, ...g }) => ({ ...g, items: [...m.values()] })).filter(g => all || g.items.length).reverse();
}

// purchase invoices of the items, in pieces. X = dash/pud_* (shape in purreport-calc.js). Free goods on an invoice of their own join the nearest paid one
// of the same supplier within 45 days, as in «أرصدة وأسعار الأصناف». -> Map(code -> [{ d, no, sup, q, free, v before VAT, p public value, vat }] newest first)
export function buysOf(X, codes) {
  const at = new Map(), out = new Map([...codes].map(c => [c, []]));
  X.it.forEach((t, i) => { if (out.has(String(t[0]))) at.set(i, String(t[0])); });
  for (const h of X.inv) {
    const m = new Map();
    for (const l of h[4]) { const c = at.get(l[0]); if (c === undefined) continue; const o = m.get(c) || { d: h[0], no: h[3], sup: String(h[2]), q: 0, free: 0, v: 0, p: 0, vat: 0 }; o.q += l[1]; o.p += l[2]; o.v += l[2] - l[3]; o.vat += l[4]; o.free += l[2] > 0 ? l[1] * l[5] / l[2] : 0; m.set(c, o); }
    for (const [c, o] of m) if (o.q > 0) out.get(c).push(o);
  }
  const gap = (a, b) => Math.abs(dn(a.d) - dn(b.d));
  for (const [c, all] of out) {
    const paid = all.filter(o => o.v > .005);
    for (const o of all.filter(o => o.v <= .005)) { const p = paid.filter(x => x.sup === o.sup && gap(x, o) <= FREE).sort((x, y) => gap(x, o) - gap(y, o))[0]; if (p) (p.more ||= []).push(o); }
    for (const p of paid) { for (const o of p.more || []) { p.q += o.q; p.free += o.q; p.p += o.p; } delete p.more; }
    out.set(c, paid.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)));
  }
  return out;
}

// pieces per box: the invoices are in pieces and the order in boxes. The same sales are in the purchases detail in pieces and in the order data in boxes.
// D = the prepared order data of every pharmacy (orders-core.js). -> Map(code -> pieces, or 0 when it cannot be known)
export function ratios(X, D, codes) {
  const out = new Map(), a = dn(D[0].from), b = dn(D[0].to), z = dn(X.from), lo = Math.max(a, z);
  X.it.forEach((t, i) => {
    const c = String(t[0]); if (!codes.has(c)) return;
    let pcs = 0, box = 0; const s = X.sales[i] || [];
    for (let k = 0; k < s.length; k += 4) if (s[k] + z >= lo && s[k] + z <= b) pcs += s[k + 1];
    for (const d of D) { const x = d.by.get(c); if (x) x.day.forEach((n, k) => { if (n + a >= lo) box += x.cum[k + 1] - x.cum[k]; }); }
    const r = box > .01 ? pcs / box : 0, n = Math.round(r); out.set(c, n >= 1 && Math.abs(r - n) <= Math.max(.15, n * .03) ? n : 0);
  });
  return out;
}

// the suppliers of one item. u = pieces per box. -> { now: [bought from in the period], old: [only outside it] }, each { sup, n invoices, q boxes, free, avg, vat (share of the cost), disc %, pub, last: { d, no, unit } }
export function offers(buys, u, from, to) {
  const make = list => {
    const m = new Map();
    for (const o of list) { const g = m.get(o.sup) || { sup: o.sup, n: 0, q: 0, free: 0, v: 0, p: 0, vat: 0, last: { d: o.d, no: o.no, unit: o.v / o.q * u } }; g.n++; for (const k of ["q", "free", "v", "p", "vat"]) g[k] += o[k]; m.set(o.sup, g); }
    return [...m.values()].map(g => ({ sup: g.sup, n: g.n, q: g.q / u, free: g.free / u, avg: g.v / g.q * u, vat: g.vat / g.v, disc: g.p > 0 ? (1 - g.v / g.p) * 100 : null, pub: g.p / g.q * u, last: g.last }));
  };
  const now = make(buys.filter(o => o.d >= from && o.d <= to)), had = new Set(now.map(x => x.sup));
  return { now, old: make(buys.filter(o => (o.d < from || o.d > to) && !had.has(o.sup))) };
}
export const costOf = (o, basis) => basis === "last" ? o.last.unit : o.avg;

// why a cheapest price should be looked at before relying on it: "low" clearly under the next one (a remnant, an exchange, a typing mistake), "few" bought once and far less than the order
const doubt = (now, basis, q) => !now[0] ? "" : now[1] && costOf(now[0], basis) < costOf(now[1], basis) * .7 ? "low" : now[0].n === 1 && now[0].q < q / 2 ? "few" : "";

// the whole award. o = { from, to, basis: "avg" | "last", pick: { code: supplier id chosen by hand } }
// -> [{ ...item, u, list (cheapest first, then the ones outside the period), sel, auto (the cheapest), last (the supplier of the newest invoice), man, val }]
export function award(items, buys, U, o) {
  return items.map(it => {
    const b = buys.get(it.c) || [], u = U.get(it.c) || 0, { now, old } = offers(b, u || 1, o.from, o.to), by = (x, y) => costOf(x, o.basis) - costOf(y, o.basis) || (x.last.d < y.last.d ? 1 : -1);
    now.sort(by); old.sort((x, y) => (x.last.d < y.last.d ? 1 : -1)); for (const x of old) x.old = 1;
    const list = [...now, ...old], auto = u ? now[0] || null : null, hand = list.find(x => x.sup === o.pick[it.c]) || null, sel = hand || auto, recent = now.reduce((a, x) => !a || x.last.d > a.last.d ? x : a, null);
    return { ...it, u, list, sel, auto, recent, man: !!hand && hand !== auto, doubt: hand ? "" : doubt(now, o.basis, it.q), val: sel ? it.q * costOf(sel, o.basis) : 0 };
  });
}
export function totals(rows, basis) {
  const t = { val: 0, vat: 0, save: 0, n: rows.length, set: 0, sups: new Map() };
  for (const r of rows) {
    if (!r.sel) continue;
    const v = r.val, g = t.sups.get(r.sel.sup) || { sup: r.sel.sup, rows: [], val: 0, vat: 0, q: 0 };
    t.set++; t.val += v; t.vat += v * r.sel.vat; if (r.recent && !r.sel.old) t.save += r.q * costOf(r.recent, basis) - v;
    g.rows.push(r); g.val += v; g.vat += v * r.sel.vat; g.q += r.q; t.sups.set(g.sup, g);
  }
  t.sups = [...t.sups.values()].sort((a, b) => b.val - a.val); return t;
}
