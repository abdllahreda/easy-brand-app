// Rules of «عمل طلبيات مجمّعة» (bulkorder.html, owner's request 2026-12-28): one order for several pharmacies made by the management. No page and no network here.
// The need of each pharmacy is measured as in «اعمل طلبية الفرع» (orders-calc.js) with the choices of THIS order. What a pharmacy can give is only what is over its own need for the
// coverage of THIS order (owner, 2026-12-28: «فائض أو راكد عن فترة التغطية اللي أنا أحددها»), not the saved rates of «التحكم في المعدلات», and here the same spare box is never offered twice, because all the pharmacies are planned together.
import { sold, outDays, dayNo, catOf, gives } from "./orders-calc.js";

const EPS = 1e-6, sum = (a, f) => a.reduce((s, x) => s + f(x), 0), vals = o => sum(Object.values(o || {}), v => v);
export const COVER_MAX = { "سريع": 60, "متوسط": 45, "بطيء": 30 };   // inv_app.mjs, when the data does not carry its rules

// lim = { mode: "none" | "min" | "both", by: "move" (the minimum and maximum of «المخزون والنواقص») | "days" (typed), mn, mx (days) }
export function limits(lim, it, j, rate, rules) {
  if (!lim || lim.mode === "none") return { mn: 0, mx: 0 };
  let mn, mx;
  if (lim.by === "days") { const need = d => rate > EPS && d > 0 ? Math.max(1, Math.ceil(rate * d - EPS)) : 0; mn = need(lim.mn); mx = need(lim.mx); }
  else { mn = Math.max(0, (it.mn || [])[j] || 0); const d = (rules && rules.COVER_MAX || COVER_MAX)[(it.cl || [])[j]]; mx = d ? Math.ceil(((it.mo || [])[j] || 0) / 30 * d - EPS) : 0; }
  return { mn, mx: lim.mode === "both" && mx > 0 ? Math.max(mn, mx) : 0 };   // no maximum for an item without movement: it may only have been out of stock
}

// one item for all the pharmacies. Ds = the sales data, one per pharmacy; o = { sel: [indexes that are ordered for], from, to, per (optional: [{ from, to } per pharmacy], its own sales period), cov, lim, giv ("one": a giver keeps at least a box, "zero": it may be emptied), rules }; roads[j] = Map(code -> on its way); unw = { j: boxes sold as unwanted in the period }
// -> { c, n, k, b: [per pharmacy { j, on, s, u, rate, st, road, mn, mx, need, by, of: { giver: boxes }, give: { receiver: boxes }, g: what it can give, out }] }
export function plan(Ds, it, o, roads, unw = {}) {
  const B = Ds[0].branches, on = new Set(o.sel);
  const b = B.map((br, j) => {
    const { from, to } = o.per && o.per[j] || o, days = Math.max(1, dayNo(to) - dayNo(from) + 1), x = Ds[j].by.get(it.c), st = it.st[j] || 0, road = roads[j].get(it.c) || 0, u = unw[j] || 0;
    const s = Math.max(0, sold(Ds[j], x, from, to) - u), rate = s / days, { mn, mx } = limits(o.lim, it, j, rate, o.rules);
    let want = rate * o.cov, by = "";
    if (mn && want < mn - EPS) { want = mn; by = "min"; }
    if (mx && want > mx + EPS) { want = mx; by = "max"; }
    const need = on.has(j) ? Math.max(0, Math.ceil(want - Math.max(0, st) - road - EPS)) : 0;
    const g = gives(x, j, st, null, br, it.k);
    // it gives only what is over its own need for the coverage of this order, by the same sales period, whether the order is for it or not
    // his choice (owner, 2026-12-28): at least one box stays with the giver, even of an item it never sells, or it may be emptied. When it may be emptied, its minimum does not hold it back (the minimum still counts for what is bought)
    const zero = o.giv === "zero", need1 = v => v > EPS ? Math.max(1, Math.ceil(v * o.cov - EPS)) : 0, own = need1(rate), last = need1(g.r1 / 30), low = zero ? 0 : Math.max(mn, 1);
    g.keep = Math.max(own, low); g.why = own >= low ? own ? "own" : "" : low > 1 ? "min" : "one"; g.fast = last > own && g.r1 >= 2 && g.r1 / 30 >= rate * 1.25;
    g.free = need ? 0 : Math.max(0, Math.floor(st - g.bad - g.keep + EPS));
    return { j, on: on.has(j), s, u, rate, st, road, mn, mx, need, by, of: {}, give: {}, g, out: outDays(Ds[j], x, from, to) };
  });
  // whoever runs out first is served first; from the pharmacy with the most to spare
  const left = b.map(c => c.g.free), cover = c => (Math.max(0, c.st) + c.road) / Math.max(c.rate, 1e-4);
  for (const c of b.filter(c => c.need).sort((x, y) => cover(x) - cover(y) || y.rate - x.rate || x.j - y.j)) {
    let n = c.need;
    while (n > 0) { let d = -1; left.forEach((v, j) => { if (v > 0 && j !== c.j && (d < 0 || v > left[d])) d = j; }); if (d < 0) break; const q = Math.min(n, left[d]); c.of[d] = q; b[d].give[c.j] = q; left[d] -= q; n -= q; }
  }
  return { c: it.c, n: it.n, k: catOf(it.k), b };
}

// what the manager decided: e = { q: typed quantity, t: { giver: 1 } accepted transfers }. A transfer lowers the purchase only after he accepts it; a typed quantity stays as typed.
export function settle(c, e = {}) {
  c.t = {}; for (const j of Object.keys(c.of)) if (e.t && e.t[j]) c.t[j] = c.of[j];
  c.got = vals(c.t); c.can = vals(c.of); c.net = Math.max(0, c.need - c.got); c.man = e.q != null && e.q !== c.net; c.q = e.q != null ? e.q : c.net;
  return c;
}
export function totals(rows) {
  const t = { items: 0, need: 0, can: 0, got: 0, q: 0, swap: 0 };
  for (const r of rows) { let any = 0, sw = 0; for (const c of r.b) { t.need += c.need; t.can += c.can; t.got += c.got; t.q += c.q; any += c.q; sw += c.can; } if (any) t.items++; if (sw) t.swap++; }
  return t;
}
// the lines of one pharmacy's order, in the shape pack() of orders-calc.js saves and «طلبيات الفروع» reads
export const linesOf = (rows, j, why) => rows.filter(r => r.b[j].on && (r.b[j].need > 0 || r.b[j].q > 0)).map(r => { const c = r.b[j]; return { c: r.c, n: r.n, k: r.k, s: c.s, st: c.st, road: c.road, need: c.need, q: c.q, why: c.q > c.need ? why : "", of: c.of, t: c.t, ts: {}, g: r.b.map(x => x.g) }; });

// ---------- money (owner, 2026-12-28) ----------
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
// r = a row of the inventory data's `px`. -> { pub: the public price of a box with VAT, before any offer (the batch sold first, else the item card: as in «أرصدة وأسعار الأصناف»),
// vat, exp: what a box is expected to cost with VAT = the last purchase invoice after its discounts and free goods, else the last known cost (0 = never bought), net: the same before VAT, d, sup: that invoice }
export function price(r, cost) {
  if (!r) return { pub: 0, vat: 0, exp: 0, net: 0, d: "", sup: "" };
  const [, card, c0, bat, , , vat0, , last] = r, vat = vat0 > 0 ? vat0 : 0, k = 1 + vat / 100;
  const b = (bat || []).filter(b => b[4] > 0).sort((x, y) => String(x[2] || "9999").localeCompare(String(y[2] || "9999")))[0], l = cost && Array.isArray(last) && last[0] || null, net = cost ? (l ? l[5] : c0) || 0 : 0;
  return { pub: r2((b ? b[4] : card || 0) * k), vat, exp: r2(net * k), net, d: l ? l[0] : "", sup: l ? l[1] : "" };
}
// the value of what is bought, for one pharmacy (j) or all. known = the public value of the items whose cost is known, so the expected discount compares like with like
export function worth(rows, j) {
  const t = { pub: 0, exp: 0, known: 0, noPub: 0, noExp: 0 };
  for (const r of rows) { const q = j == null ? sum(r.b, c => c.q) : r.b[j].q; if (!q) continue; const p = r.p; t.pub += q * p.pub; t.exp += q * p.exp; if (!p.pub) t.noPub++; if (!p.exp) t.noExp++; else if (p.pub) t.known += q * p.pub; }
  t.disc = t.known ? 1 - sum(rows, r => r.p.pub && r.p.exp ? r.p.exp * (j == null ? sum(r.b, c => c.q) : r.b[j].q) : 0) / t.known : null;
  return t;
}
