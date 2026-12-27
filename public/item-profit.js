// «جرد الأصناف»: what every item really sold for and what it earned (owner, 2026-12-27). Cost data: management password with cost only.
// P = dash/brd_* (the detail of «حركة بضاعة الفروع», shape in branchflow-calc.js): per pharmacy, item and day the pieces, the value from the sales invoices
// after every discount, VAT, ICP's own batch cost and the public price. No query, script or document of its own.
// The owner asked for a second cost later («متوسط تكلفة الصنف»): only from the deals he enters in Easy Brand, never from what ICP records (2026-12-27).
// Every profit is before VAT. Direct cost = what ICP charged the batch sold; a line ICP has not costed yet
// (it does it at night) or costed at nothing takes the cost of its batch's purchase invoice. `none` = pieces' sales value with no cost anywhere.
const DAY = 864e5, dn = s => Math.round(Date.parse(s + "T00:00:00Z") / DAY), ds = n => new Date(n * DAY).toISOString().slice(0, 10);
const zero = () => ({ q: 0, net: 0, vat: 0, cost: 0, pub: 0, none: 0 }), KEYS = ["q", "net", "vat", "cost", "pub", "none"];
const plus = (o, x) => { for (const k of KEYS) o[k] += x[k]; return o; };

const part = (v, c) => v > .005 ? (v - c) / v * 100 : null;
// profit of a set of sales at a cost: of the public price (= the purchase discount), of the real selling price, and the points between them
export function margins(o) {
  const cost = o.cost, profit = o.net - cost, onPub = part(o.pub, cost), onSale = part(o.net, cost);
  return { cost, profit, onPub, onSale, gap: onPub === null || onSale === null ? null : onPub - onSale };
}
export const discount = o => o.pub > .005 ? (1 - o.net / o.pub) * 100 : null;   // what the customers were given off the public price

// the days of a period in at most about 30 columns: days, then weeks, then months
export function buckets(d0, d1) {
  const a = dn(d0), e = dn(d1), n = e - a + 1, out = [];
  if (n <= 14) { for (let d = a; d <= e; d++) out.push([d, d]); return { by: "يوم", out }; }
  if (n <= 190) { for (let d = a; d <= e; d += 7) out.push([d, Math.min(e, d + 6)]); return { by: "أسبوع", out }; }
  for (let d = a; d <= e;) { const s = ds(d), last = Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0) / DAY); out.push([d, Math.min(e, last)]); d = last + 1; }
  return { by: "شهر", out };
}

// sales of the items (codes) from d0 to d1; ratio(code) = pieces per box
// -> { by, days: [[first, last]], items: Map code -> { br: [per pharmacy], time: [per bucket], q (boxes), net, vat, cost, pub, none } }; `time` and the totals follow br
export function itemSales(P, codes, ratio, d0, d1, br = -1) {
  const z = dn(P.from), a = Math.max(0, dn(d0) - z), e = dn(d1) - z, B = buckets(d0, d1), ix = new Map(P.it.map((t, i) => [String(t[0]), i])), out = new Map();
  const slot = d => { let k = 0; while (k < B.out.length - 1 && B.out[k][1] < d + z) k++; return k; };
  for (const code of codes) {
    const i = ix.get(String(code)), r = ratio(code) || 1, o = { ...zero(), br: P.sales.map(zero), time: B.out.map(zero) };
    if (i !== undefined) P.sales.forEach((s, j) => {
      const L = s[i] || [];
      for (let k = 0; k < L.length; k += 10) {
        if (L[k] < a || L[k] > e) continue;
        const [q, net, vat, cost, unc, sold, , pub] = L.slice(k + 1, k + 9);
        const miss = !cost ? 1 : net ? Math.max(0, Math.min(1, unc / net)) : 0, c = cost + sold * miss, x = { q: q / r, net: net / 100, vat: vat / 100, cost: c / 100, pub: pub / 100, none: c ? 0 : net / 100 };
        plus(o.br[j], x); if (br < 0 || br === j) { plus(o, x); plus(o.time[slot(L[k])], x); }
      }
    });
    out.set(String(code), o);
  }
  return { by: B.by, days: B.out.map(([x, y]) => [ds(x), ds(y)]), items: out };
}

// pieces per box, which the detail does not carry: the same sale is there in pieces and in the count (C, shape in count.html) in boxes.
// The largest day decides, so the rounding of the boxes never matters; an item that was never sold = 1
export function piecesPerBox(P, C, i) {
  const code = String(C.items[i][0]), k = (P.ix ||= new Map(P.it.map((t, n) => [String(t[0]), n]))).get(code); if (k === undefined) return 1;
  const shift = dn(P.from) - dn(C.from), box = new Map(), mv = C.mv[i] || []; let best = 0, r = 1;
  for (let t = 0; t < mv.length; t += 5) box.set(mv[t] - shift + "|" + mv[t + 1], mv[t + 2] - mv[t + 3]);
  P.sales.forEach((s, j) => { const L = s[k] || []; for (let t = 0; t < L.length; t += 10) { const b = box.get(L[t] + "|" + j); if (b > best && L[t + 1] > 0) { best = b; r = Math.max(1, Math.round(L[t + 1] / b)); } } });
  return r;
}

// the last purchase invoices of an item, newest first. X = dash/pud_*, sup = the supplier names of dash/pur_* (the purchases report, shapes in purreport-calc.js).
// Free goods on an invoice of their own join the nearest paid one of the same supplier within 45 days, as in «أرصدة وأسعار الأصناف»
// -> [{ d, no, name, q (boxes, free ones included), free, unit (a box, before VAT, after discounts and free goods), disc (% off the public price) }]
export function lastBuys(X, sup, code, r = 1, n = 3) {
  const i = X.it.findIndex(t => String(t[0]) === String(code)), all = []; if (i < 0) return [];
  for (const h of X.inv) { const o = { d: h[0], sup: h[2], no: h[3], q: 0, free: 0, v: 0, p: 0 }; for (const l of h[4]) if (l[0] === i) { o.q += l[1]; o.v += l[2] - l[3]; o.p += l[2]; o.free += l[2] > 0 ? l[1] * l[5] / l[2] : 0; } if (o.q > 0) all.push(o); }
  const paid = all.filter(o => o.v > .005), gap = (a, b) => Math.abs(dn(a.d) - dn(b.d));
  for (const o of all) if (o.v <= .005) { const p = paid.filter(x => x.sup === o.sup && gap(x, o) <= 45).sort((x, y) => gap(x, o) - gap(y, o))[0]; if (p) { p.xq = (p.xq || 0) + o.q; p.xp = (p.xp || 0) + o.p; } }
  return paid.sort((x, y) => (x.d < y.d ? 1 : x.d > y.d ? -1 : 0)).slice(0, n).map(o => { const q = o.q + (o.xq || 0), p = o.p + (o.xp || 0); return { d: o.d, no: o.no, name: sup[o.sup] || "مورد " + o.sup, q: q / r, free: (o.free + (o.xq || 0)) / r, unit: o.v / q * r, disc: p > 0 ? (1 - o.v / p) * 100 : null }; });
}
