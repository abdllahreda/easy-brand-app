// «حصر الرواكد والأوفر ستوك»: the rules of the report, with no page and no network (used by stagnant.html and by the checks).
// Data (built on the management PC by stagnant_app.mjs), quantities per box, money before VAT:
//   { data_time, branches: [5 names] (place 5 = the warehouses, 6 = on the road), cats, sup: { id: [name, status] },   status: days | "ت" consignment | "م" problem | "س" has a term | ""
//     items: [{ c code, n name, k category, v VAT %, bc barcodes, lp / fp last / first purchase date,
//       bt: [[batch no, expiry, src (0 its own invoices, 1 guessed from the item's other purchases, 2 no purchase invoice), cost per box, 1 = estimated cost, [[supplier, share]],
//             [[supplier or "" = opening stock, date, invoice no, supplier's invoice no, boxes, free boxes, cost per box]], [[supplier, boxes returned]]]],
//       u smallest units in a box, fm first stock movement,
//       pu: [[date, supplier, boxes, value, company stock that morning with what was on the road (null = unknown), 1 = free goods only, the part of it on the road]] every purchase, newest first
//       p: [[place, net sales of each of the last 12 months, last sale, first arrival ("" = before the records), last arrival, [[batch index, boxes, public price, arrived]],
//            daily net sales: [days since the previous one (the first: since base), smallest units, ...]]] }] }
//       tr: [[batch index, boxes, from place, to place, sent, voucher]] transfers sent and not received yet; their boxes are the lots of place 6 (on the road), part of the company only (-1 = the damaged store)
//   base = the first day of the sales records. Items with no stock today are there too (for their purchases): they have no lots.
export const ALL = -1;
export const monthsBack = (d, n) => { const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 - n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); };
export const daysTo = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
// groups of suppliers (owner, 2026-12-27): consignment and problem first, then the supplier's type: direct company, a type the owner added (its id is the key), warehouse with a payment term.
// The page fills GROUPS with the owner's own types (setGroups): read it when drawing, never copy it
export const GROUPS = { dir: "شركات مباشر", cons: "تحت التصريف", term: "مستودعات (فترة سداد)", prob: "شركات مشاكل", other: "غير مصنّف" };
export function setGroups(types) {      // types = typesOf() of supplier-def.js
  const g = { ...(types.d ? { dir: types.d.n === "شركة مباشر" ? "شركات مباشر" : types.d.n } : {}), cons: GROUPS.cons, term: `${types.w.n === "مستودع" ? "مستودعات" : types.w.n} (فترة سداد)` };
  for (const [id, x] of Object.entries(types)) if (id !== "d" && id !== "w") g[id] = x.n;
  Object.assign(g, { prob: GROUPS.prob, other: GROUPS.other }); for (const k of Object.keys(GROUPS)) delete GROUPS[k]; Object.assign(GROUPS, g);
}
export const groupOf = (st, type) => st === "ت" ? "cons" : st === "م" ? "prob" : type === "d" ? "dir" : type && type !== "w" ? type : st === "س" || /^\d+$/.test(String(st ?? "")) ? "term" : "other";
const grp = (o, s) => groupOf(o.statusOf(s), o.typeOf ? o.typeOf(s) : "");
const MON = 365.25 / 12, MIN_DAYS = 30;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const max = (a, b) => (a > b ? a : b);

// the daily sales as running totals, once after the data arrives
const day = d => Math.round(Date.parse(d + "T00:00:00Z") / 864e5), iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(day(d) + n);
export function prepare(D) {
  const b = day(D.base);
  for (const it of D.items) for (const p of it.p) { const a = p[6] || [], d = [], c = []; let x = b, t = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; t += a[i + 1] / it.u; d.push(x); c.push(t); } p.d = d; p.t = c; }
  return D;
}
const upTo = (p, n) => { let lo = 0, hi = p.d.length; while (lo < hi) { const m = (lo + hi) >> 1; if (p.d[m] <= n) lo = m + 1; else hi = m; } return lo ? p.t[lo - 1] : 0; };
const sold = (p, a, b) => upTo(p, b) - upTo(p, a - 1);                     // net boxes from day a to day b, both included
// a real sale inside the days a..b: one that came back in full does not count
function moved(p, a, b) { const end = upTo(p, b); for (let i = p.d.length - 1; i >= 0 && p.d[i] >= a; i--) if (p.d[i] <= b && end - (i ? p.t[i - 1] : 0) > 1e-6) return true; return false; }
// net boxes sold in a calendar month (yyyy-mm), all the pharmacies or one
export const soldMonth = (it, place, m) => { const [y, k] = m.split("-").map(Number), a = day(m + "-01"), b = Math.round(Date.UTC(y, k, 1) / 864e5) - 1; return sum(it.p.filter(p => place === ALL || p[0] === place), p => sold(p, a, b)); };

// one item at one place (or the whole company): what is there and how it sells between o.from and o.to
function facts(it, place, o) {
  const ps = it.p.filter(p => place === ALL || p[0] === place), lots = [];
  for (const p of ps) for (const l of p[5]) { const b = it.bt[l[0]]; lots.push({ i: l[0], b, j: p[0], q: l[1], p: l[2], inn: l[3], exp: b[1] }); }
  const q = sum(lots, l => l.q); if (!(q > 1e-6)) return null;
  const held = ps.filter(p => p[5].length), a = day(o.from), b = day(o.to);
  const last = ps.reduce((m, p) => max(m, p[2]), "");
  // company: the dates come from the purchase invoices. Branch: from the day the goods reached it. "" = older than the records
  const first = place === ALL ? it.fp : held[0][3], arr = place === ALL ? it.lp : held[0][4];
  const x = { it, place, lots, q, last, first, arr, sold: sum(ps, p => sold(p, a, b)), moved: ps.some(p => moved(p, a, b)), after: o.to < o.today ? Math.max(0, sum(ps, p => sold(p, b + 1, day(o.today)))) : 0 };
  x.rate = rate(x.sold, first, o);
  return x;
}
// monthly sales in the period; an item that arrived inside it is measured from its arrival (30 days at least)
function rate(q, first, o) { const start = first && first >= o.from ? Math.max(MIN_DAYS, daysTo(first, o.to)) : daysTo(o.from, o.to) + 1; return Math.max(0, q) / (start / MON); }

// state of the item at that place:
//   stag  nothing sold in the period, it was there before it, and nothing was bought since the period started
//   re    nothing sold in the period although it was there before it, and more of it kept coming
//   new   nothing sold in it, but the item arrived after the period started
//   over  it sells, but the stock covers more than the chosen number of months
//   ok
function stateOf(x, o) {
  if (!x.moved) {
    if (!x.arr || x.arr < o.from) return "stag";
    if (x.first && x.first >= o.from) return "new";
    return x.it.lp >= o.from ? "re" : "stag";      // only moved between branches, not bought again: still stagnant
  }
  return x.q - x.rate * o.over >= 1 ? "over" : "ok";
}
// the boxes the row is about, by lot: all of the stock, or for overstock the lots that expire last (the first to expire is sold first)
function take(x, qty) {
  if (qty >= x.q - 1e-6) return x.lots.map(l => ({ ...l }));
  let n = qty; const out = [];
  for (const l of x.lots.slice().sort((a, b) => (a.exp || "9999") < (b.exp || "9999") ? 1 : -1)) { if (n <= 1e-6) break; const q = Math.min(n, l.q); out.push({ ...l, q }); n -= q; }
  return out;
}

export function money(lots, v, vat) {
  const m = vat ? 1 + v / 100 : 1;
  return { q: sum(lots, l => l.q), c: sum(lots, l => l.q * l.b[3]) * m, p: sum(lots, l => l.q * l.p) * m };
}
// the same money split by supplier: [{ sup, g, q, c, p }], biggest first. "" = no purchase invoice found
export function bySupplier(lots, v, vat, o) {
  const t = new Map();
  for (const l of lots) for (const [s, w] of l.b[5].length ? l.b[5] : [["", 1]]) {
    const m = money([{ ...l, q: l.q * w }], v, vat), a = t.get(s) || { sup: s, g: s ? grp(o, s) : "other", ret: s && o.retOf ? o.retOf(s) : "talk", q: 0, c: 0, p: 0 }; a.q += m.q; a.c += m.c; a.p += m.p; t.set(s, a);
  }
  return [...t.values()].sort((a, b) => b.c - a.c);
}

// what to do with it, most urgent first
export const ACTS = { exp: "منتهي: اسحبه من الرف", move: "حوّله لفرع بيبيعه", ret: "رجّعه للمورد (تحت التصريف)", dret: "رجّعه للمورد (مرتجعه سهل)", swap: "تفاوض مع المورد على مرتجع أو استبدال", offer: "اعمله عرض تصريف", stop: "وقّف شراءه لحد ما الزيادة تخلص" };
function action(r, o) {
  const live = r.lots.filter(l => !l.exp || l.exp >= o.today);
  if (!live.length) return "exp";
  if (r.place !== ALL && r.to.length) return "move";
  const m = r.sup[0];
  if (r.state === "over") return m && m.g === "cons" ? "ret" : "stop";
  return !m || !m.sup ? "offer" : m.g === "cons" ? "ret" : m.ret === "easy" && m.g !== "prob" ? "dret" : m.ret !== "no" && live.some(l => l.exp && daysTo(o.today, l.exp) >= 180) ? "swap" : "offer";
}

// o = { today, from, to (the period, both days included), over (months), place, vat, statusOf, typeOf / retOf (optional: the supplier's type, and how his goods go back: easy | talk | no) }
export function analyze(D, o) {
  const rows = [];
  for (const it of D.items) {
    const x = facts(it, o.place, o); if (!x) continue;
    const state = stateOf(x, o); if (state === "ok") continue;
    rows.push(finish(D, it, x, state, o));
  }
  return rows;
}
function finish(D, it, x, state, o) {
  const qty = state === "over" ? x.q - x.rate * o.over : x.q, lots = take(x, qty);
  const m = money(lots, it.v, o.vat), since = x.last || x.first || "";
  // pharmacies that sell it and still have room for more
  const to = [];
  if (o.place !== ALL && o.place < D.branches.length) for (let j = 0; j < D.branches.length; j++) if (j !== o.place) {
    const p = it.p.find(p => p[0] === j); if (!p) continue; const q = sum(p[5], l => l[1]) + sum((it.tr || []).filter(t => t[3] === j), t => t[1]), rt = rate(sold(p, day(o.from), day(o.to)), p[3], o), room = Math.floor(rt * o.over - q);
    if (room >= 1) to.push({ j, rate: rt, room });
  }
  to.sort((a, b) => b.room - a.room);
  const r = { it, place: o.place, state, lots, full: x.lots, all: x.q, ...m, last: x.last, arr: x.arr, first: x.first, rate: x.rate, cover: x.rate > 0 ? x.q / x.rate : null, idle: since ? daysTo(since, o.today) : null,
    never: !x.last, after: x.after, to, sup: bySupplier(lots, it.v, o.vat, o), where: [0, 1, 2, 3, 4, 5, 6].map(j => sum(it.p.filter(p => p[0] === j), p => sum(p[5], l => l[1]))),
    exp: lots.map(l => l.exp).filter(Boolean).sort()[0] || "", expired: sum(lots.filter(l => l.exp && l.exp < o.today), l => l.q), est: lots.some(l => l.b[4]) };
  r.act = action(r, o);
  return r;
}

// stagnant in one or more pharmacies while the company kept buying the item in the period: one row per item
// (place = ALL: every pharmacy; otherwise that pharmacy only)
export function rebuy(D, o) {
  const out = [], a = day(o.from), b = day(o.to);
  for (const it of D.items) {
    const pu = it.pu.filter(p => p[0] >= o.from && p[0] <= o.to); if (!pu.length) continue;
    const stuck = [];
    const dead = o.place === ALL && !it.p.some(p => moved(p, a, b));        // nobody sells it: what lies in the warehouse counts too
    for (let j = 0; j <= D.branches.length; j++) {
      if (o.place !== ALL && o.place !== j || j === D.branches.length && o.place === ALL && !dead) continue;
      const x = facts(it, j, o); if (!x) continue; const s = stateOf(x, o); if (s === "stag" || s === "re") stuck.push(finish(D, it, x, s, { ...o, place: j }));
    }
    if (!stuck.length) continue;
    const lots = stuck.flatMap(r => r.lots), m = money(lots, it.v, o.vat), v = o.vat ? 1 + it.v / 100 : 1, bought = sum(pu, p => p[2]), spent = sum(pu, p => p[3]) * v;
    const save = Math.min(m.q, bought);
    const sells = D.branches.map((_, j) => { const p = it.p.find(p => p[0] === j); return p && !stuck.some(r => r.place === j) ? { j, rate: rate(sold(p, a, b), p[3], o) } : null; }).filter(s => s && s.rate > 0).sort((a, b) => b.rate - a.rate);
    out.push({ it, place: o.place, state: "rebuy", stuck, lots, ...m, all: m.q, pu, bought, spent, save, saveC: bought ? spent / bought * save : 0, lastBuy: pu.reduce((a, p) => max(a, p[0]), ""), sells, sup: bySupplier(lots, it.v, o.vat, o),
      exp: lots.map(l => l.exp).filter(Boolean).sort()[0] || "", expired: 0, est: lots.some(l => l.b[4]), idle: Math.max(...stuck.map(r => r.idle ?? 0)), last: "", where: stuck.reduce((w, r) => (w[r.place] = r.q, w), [0, 0, 0, 0, 0, 0, 0]) });
  }
  return out;
}

// was the purchase needed? The whole company's stock on the morning of the purchase against its sales in the 6 months before it (owner, 2026-12-27).
// { cover } = months that stock was enough for (Infinity = it was not selling); { total } = the same with the purchase added; { why } = no verdict: "free" goods, "early" (the records had just started),
// "new" item, or "none" (the stock of that day is not known)
const LOOK = 182, EARLY = 60;
export function verdict(D, it, pu, need, over) {
  const d = day(pu[0]), road = pu[6] || 0, had = pu[4], r = { had, road, rate: 0, cover: null, total: null, why: "", extra: false, big: false };
  if (had == null) return { ...r, why: "none" };
  if (pu[5]) return { ...r, why: "free" };
  if (had < 1) return { ...r, cover: 0 };
  if (d - day(D.base) < EARLY) return { ...r, why: "early" };
  const born = it.fm ? day(it.fm) : day(D.base); if (d - born < MIN_DAYS) return { ...r, why: "new" };
  const a = Math.max(d - LOOK, day(D.base), born); r.rate = Math.max(0, sum(it.p, p => sold(p, a, d - 1))) / ((d - a) / MON);
  r.cover = r.rate > 0 ? had / r.rate : Infinity; r.extra = r.cover > need;
  // needed, but the quantity took the stock past the overstock limit. Not judged when there was none left: the sales before it were cut short
  if (r.rate > 0) { r.total = (had + pu[2]) / r.rate; r.big = !r.extra && r.total > over; }
  return r;
}
// every purchase of the period with its verdict, one row per item, day and supplier: { it, d, sup, g, q, c, had, rate, cover, why, extra, now }
export function purchases(D, o) {
  const out = [];
  for (const it of D.items) { const now = sum(it.p, p => sum(p[5], l => l[1])), v = o.vat ? 1 + it.v / 100 : 1; for (const pu of it.pu) if (pu[0] >= o.from && pu[0] <= o.to) out.push({ it, d: pu[0], sup: pu[1], g: grp(o, pu[1]), q: pu[2], c: pu[3] * v, now, ...verdict(D, it, pu, o.need, o.over) }); }
  return out;
}
