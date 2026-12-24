// «جرد الموردين»: the count of one supplier, from the batches of HIS purchase invoices only (owner, 2026-12-24).
// D = { data_time, from, to, branches: [names], sups: [name], sid: [ICP supplier id], st: [his status: «60» payment term | «ت» consignment | ...], cost: bool,
//       items: [[code, name, category, pieces per box, VAT % | null]],
//       bt: [[item, batch no., expiry, price per box before VAT, buy [day, supplier, pieces, ...], [pieces now per branch], mv [day, branch, sold, returned, net movement, ...], sent back to him [day, supplier, pieces, ...], {supplier: cost per box}]],
//       pret: [[item, supplier, day, pieces]] }      day = days after `from` (purchases may be before it: negative); quantities in pieces
// A batch number bought from more than one supplier cannot be told apart on the shelf: it is split by the pieces bought from each
// up to that day, as in the purchases report (`shared`, shown as «تقديري»).
// When one of them is on consignment («تحت التصريف») and another is not (owner, 2026-12-24): what was sold is taken first from the companies with a
// payment term / main companies, until all they supplied is sold, and only then from the consignment supplier (`mixed`); the split by pieces stays
// beside it (`p` fields, shown between brackets).
const DAY = 864e5, dn = s => Math.round(Date.parse(s + "T00:00:00Z") / DAY);
const NONE = -1;   // no supplier invoice carries this batch (opening stock, old entries)

// share of supplier s in the batch on day d
export function share(buy, s, d) {
  if (!buy.length) return s === NONE ? 1 : 0;
  let mine = 0, all = 0, mineAll = 0, allAll = 0;
  for (let k = 0; k < buy.length; k += 3) { const q = buy[k + 2], me = buy[k + 1] === s; allAll += q; if (me) mineAll += q; if (buy[k] <= d) { all += q; if (me) mine += q; } }
  return all > 0 ? mine / all : mineAll / allAll;
}
export const suppliersOf = buy => { const r = new Set(); for (let k = 1; k < buy.length; k += 3) r.add(buy[k]); return [...r]; };

// the batch day by day, consignment last: the part of each supplier in the sales, the customers' returns and the stock of every day
const mixedOf = (buy, cons) => { const S = suppliersOf(buy); return S.some(cons) && S.some(s => !cons(s)); };
function timeline(b, cons) {
  const buy = b[4], mv = b[6], back = b[7] || [], S = suppliersOf(buy), left = new Map(S.map(s => [s, 0])), order = [S.filter(s => !cons(s)), S.filter(cons)];
  const sum = L => L.reduce((t, s) => t + left.get(s), 0), prop = d => new Map(S.map(s => [s, share(buy, s, d)]));
  // takes q pieces: the first group by what each still has, then the second; more than everything bought = by the pieces bought
  const take = (q, d) => { const got = new Map(S.map(s => [s, 0])); for (const L of order) { const t = sum(L), x = Math.min(q, t); if (x <= 0) continue; for (const s of L) { const y = x * left.get(s) / t; got.set(s, y); left.set(s, left.get(s) - y); } q -= x; } if (q > 1e-9) for (const [s, w] of prop(d)) got.set(s, got.get(s) + q * w); return got; };
  const part = (m, d) => { const t = [...m.values()].reduce((x, y) => x + y, 0); return t > 1e-9 ? new Map([...m].map(([s, v]) => [s, v / t])) : prop(d); };
  const ev = new Map(), at = d => { let e = ev.get(d); if (!e) ev.set(d, e = { buy: [], back: [], so: 0, re: 0 }); return e; };
  let open = b[5].reduce((x, y) => x + y, 0);
  for (let k = 0; k < mv.length; k += 5) { open -= mv[k + 4]; const e = at(mv[k]); e.so += mv[k + 2]; e.re += mv[k + 3]; }
  const goods = (sign, d, s, q) => left.set(s, Math.max(0, left.get(s) + sign * q));
  for (let k = 0; k < buy.length; k += 3) if (buy[k] < 0) goods(1, 0, buy[k + 1], buy[k + 2]); else at(buy[k]).buy.push([buy[k + 1], buy[k + 2]]);
  for (let k = 0; k < back.length; k += 3) if (back[k] < 0) goods(-1, 0, back[k + 1], back[k + 2]); else at(back[k]).back.push([back[k + 1], back[k + 2]]);
  const gone = sum(S) - Math.max(0, open); if (gone > 0) take(gone, -1);          // sold before the period of the data
  const days = [-1], stock = [part(left, -1)], sale = new Map(), ret = new Map(); let lastSale = null;
  for (const [d, e] of [...ev].sort((x, y) => x[0] - y[0])) {
    for (const [s, q] of e.buy) goods(1, d, s, q); for (const [s, q] of e.back) goods(-1, d, s, q);
    if (e.so > 0) sale.set(d, lastSale = part(take(e.so, d), d));
    if (e.re > 0) { const w = lastSale || part(left, d); ret.set(d, w); for (const [s, v] of w) left.set(s, left.get(s) + e.re * v); }
    days.push(d); stock.push(part(left, d));
  }
  return { sale: (s, d) => sale.get(d)?.get(s) || 0, ret: (s, d) => ret.get(d)?.get(s) || 0, stock: (s, d) => { let k = days.length - 1; while (k > 0 && days[k] > d) k--; return stock[k].get(s) || 0; } };
}

// one supplier's part of one batch, in boxes; bs = branches counted, a..e = first and last day of the period
function part(D, b, s, bs, a, e, tl) {
  const ratio = D.items[b[0]][3] || 1, buy = b[4], mv = b[6], one = suppliersOf(buy).length < 2, w = d => one ? 1 : share(buy, s, d);
  let now = 0, after = 0, inPer = 0, sold = 0, ret = 0, pSold = 0, bought = 0, year = 0, last = null;
  for (const j of bs) now += b[5][j] || 0;
  for (let k = 0; k < mv.length; k += 5) {
    const d = mv[k]; if (!bs.includes(mv[k + 1])) continue;
    if (d > e) after += mv[k + 4]; else if (d >= a) { inPer += mv[k + 4]; const x = w(d); pSold += (mv[k + 2] - mv[k + 3]) * x; sold += mv[k + 2] * (tl ? tl.sale(s, d) : x); ret += mv[k + 3] * (tl ? tl.ret(s, d) : x); }
  }
  for (let k = 0; k < buy.length; k += 3) if (buy[k + 1] === s) { if (buy[k] >= a && buy[k] <= e) bought += buy[k + 2]; if (buy[k] >= 0) year += buy[k + 2]; if (last === null || buy[k] > last) last = buy[k]; }
  const v = tl ? d => tl.stock(s, d) : w, close = (now - after) * v(e), open = (now - after - inPer) * v(a - 1);
  return { pSold: pSold / ratio, pClose: (now - after) * w(e) / ratio, pNow: now * w(1e9) / ratio, mixed: !!tl, open: open / ratio, close: close / ratio, now: now * v(1e9) / ratio, gross: sold / ratio, ret: ret / ratio, sold: (sold - ret) / ratio, bought: bought / ratio, year: year / ratio, last, shared: !one };
}
const SUM = ["open", "close", "now", "gross", "ret", "sold", "bought", "year", "pSold", "pClose", "pNow"], some = p => SUM.some(k => Math.abs(p[k]) > 0.004);

// -> [{ i, code, name, cat, price (with VAT), net, vat, cost, open, sold, gross, ret, other, close, now, value, bought, back (returned to him), est,
//       mixed, pSold / pClose / pNow / pValue: the split by pieces beside the main figures,
//       batches: [{ no, exp, price, open, sold, close, now, bought, shared, with: [names] }],
//       others: [{ name, bought, year, sold, now, last (date) }], none: { sold, now } | null }]
// cons(s) = supplier s is on consignment
export function supCount(D, s, d0, d1, br = -1, cons = q => (D.st || [])[q] === "ت") {
  const z = dn(D.from), a = dn(d0) - z, e = dn(d1) - z, bs = br < 0 ? D.branches.map((_, j) => j) : [br];
  const by = new Map(); for (const b of D.bt) { const x = by.get(b[0]); if (x) x.push(b); else by.set(b[0], [b]); }
  const back = new Map(); for (const [i, p, d, q] of D.pret) if (p === s && d >= a && d <= e) back.set(i, (back.get(i) || 0) + q);
  const out = [];
  for (const [i, all] of by) {
    if (!all.some(b => suppliersOf(b[4]).includes(s))) continue;
    const it = D.items[i], vat = it[4] > 0 ? it[4] : 0, r = { i, code: it[0], name: it[1], cat: it[2], vat, vknown: it[4] != null, value: 0, pValue: 0, cBuy: 0, cSold: 0, cpSold: 0, cNow: 0, cpNow: 0, cBack: 0, noCost: 0, est: false, mixed: false, back: (back.get(i) || 0) / (it[3] || 1), batches: [], others: [], none: null };
    for (const k of SUM) r[k] = 0;
    const oth = new Map(); let pick = null;
    for (const b of all) {
      const S = suppliersOf(b[4]), tl = mixedOf(b[4], cons) ? timeline(b, cons) : null;
      for (const p of S.length ? S : [NONE]) {
        const x = part(D, b, p, bs, a, e, tl);
        if (p !== s) { const o = oth.get(p) || { bought: 0, year: 0, sold: 0, now: 0, pSold: 0, pNow: 0, last: null }; for (const k of ["bought", "year", "sold", "now", "pSold", "pNow"]) o[k] += x[k]; if (x.last !== null && (o.last === null || x.last > o.last)) o.last = x.last; oth.set(p, o); continue; }
        // the price and cost shown for the item: his batch in stock that expires first, else his newest one
        const rank = [x.now > 0.004 ? 1 : 0, x.now > 0.004 ? -(Date.parse(b[2]) || 9e15) : x.last]; if (!pick || rank[0] > pick[0][0] || (rank[0] === pick[0][0] && rank[1] > pick[0][1])) pick = [rank, b[3], b[8] ? b[8][s] ?? null : null];
        if (!["open", "close", "now", "gross", "ret", "bought", "pSold", "pClose", "pNow"].some(k => Math.abs(x[k]) > 0.004)) continue;
        for (const k of SUM) r[k] += x[k];
        const price = Math.round(b[3] * (1 + vat / 100) * 100) / 100; r.value += x.sold * price; r.pValue += x.pSold * price; if (x.mixed) r.mixed = true;
        const c = b[8] ? b[8][s] ?? null : null, cv = (c || 0) * (1 + vat / 100);   // the same pieces at what his invoices cost, VAT included (`c` fields)
        if (c === null) r.noCost += x.bought; r.cBuy += x.bought * cv; r.cSold += x.sold * cv; r.cpSold += x.pSold * cv; r.cNow += x.now * cv; r.cpNow += x.pNow * cv; if (x.shared) r.est = true;
        r.batches.push({ ...x, no: b[1], exp: b[2], price, cost: b[8] ? b[8][s] ?? null : null, with: S.filter(q => q !== s).map(q => D.sups[q]) });
      }
    }
    if (!r.batches.length && !r.back) continue;
    r.net = pick[1]; r.price = Math.round(pick[1] * (1 + vat / 100) * 100) / 100; r.cost = pick[2]; r.cBack = r.back * (r.cost || 0) * (1 + vat / 100); r.other = r.close - r.open + r.sold;
    r.batches.sort((p, q) => (q.now > 0.004) - (p.now > 0.004) || (p.exp < q.exp ? -1 : 1));
    for (const [p, o] of oth) if (some({ ...o, open: 0, close: 0, gross: 0, ret: 0, pClose: 0 })) { const x = { ...o, last: o.last === null ? null : new Date((o.last + z) * DAY).toISOString().slice(0, 10) }; if (p === NONE) r.none = x; else r.others.push({ name: D.sups[p], cons: cons(p), ...x }); }
    r.others.sort((p, q) => q.year - p.year || q.sold - p.sold);
    out.push(r);
  }
  return out.sort((p, q) => q.sold - p.sold || q.now - p.now || (p.name < q.name ? -1 : 1));
}
// the supplier's money summary for a period (owner, 2026-12-24), VAT included: his invoices and returns, and what was sold of his goods at the cost of his invoices.
// rows = supCount of the period; P = the purchases report's data (dash/pur_*): the invoices' own totals; without it (or without him in it) they are worked out
// from the batches (`est`). -> { n (invoices) | null, buy, back, net, sold, pSold, sales, pct (sold of net) | null, est }
export function summary(rows, P, sid, d0, d1) {
  const t = k => rows.reduce((a, x) => a + (x[k] || 0), 0), o = { n: null, buy: t("cBuy"), back: t("cBack"), sold: t("cSold"), pSold: t("cpSold"), sales: t("value"), est: true };
  if (P && P.sup && P.sup[sid]) { const pick = L => L.filter(r => String(r[2]) === String(sid) && r[0] >= d0 && r[0] <= d1), I = pick(P.inv), sum = L => L.reduce((a, r) => a + r[7], 0); o.n = I.length; o.buy = sum(I); o.back = sum(pick(P.ret)); o.est = false; }
  o.net = o.buy - o.back; o.pct = o.net > 0.5 ? o.sold / o.net * 100 : null;
  return o;
}
// suppliers of the drop-down list: [index, name, number of his items], by name
export function supplierList(D) {
  const m = new Map(); for (const b of D.bt) for (const s of suppliersOf(b[4])) { const x = m.get(s) || new Set(); x.add(b[0]); m.set(s, x); }
  return [...m].map(([s, x]) => [s, D.sups[s], x.size]).sort((p, q) => p[1].localeCompare(q[1], "ar"));
}
