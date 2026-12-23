// «حصر الرواكد والأوفر ستوك»: the rules of the report, with no page and no network (used by stagnant.html and by the checks).
// Data (built on the management PC by stagnant_app.mjs), quantities per box, money before VAT:
//   { data_time, branches: [5 names] (place 5 = the warehouses), cats, sup: { id: [name, status] },   status: days | "ت" consignment | "م" problem | "س" has a term | ""
//     items: [{ c code, n name, k category, v VAT %, bc barcodes, lp / fp last / first purchase date, pu: [[date, supplier, boxes, value]] purchases of the last 24 months,
//       bt: [[batch no, expiry, src (0 its own invoices, 1 guessed from the item's other purchases, 2 no purchase invoice), cost per box, 1 = estimated cost, [[supplier, share]],
//             [[supplier or "" = opening stock, date, invoice no, supplier's invoice no, boxes, free boxes, cost per box]], [[supplier, boxes returned]]]],
//       p: [[place, net sales of each of the last 12 months (newest first, null for the warehouse), last sale, first arrival ("" = before the records), last arrival, [[batch index, boxes, public price, arrived]]]] }] }
export const ALL = -1;
export const monthsBack = (d, n) => { const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 - n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); };
export const daysTo = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
export const GROUPS = { cons: "تحت التصريف", term: "فترة سداد", prob: "شركات مشاكل", other: "غير مصنّف" };
export const groupOf = st => st === "ت" ? "cons" : st === "م" ? "prob" : st === "س" || /^\d+$/.test(String(st ?? "")) ? "term" : "other";
const MON = 365.25 / 12, MIN_DAYS = 30;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const max = (a, b) => (a > b ? a : b);

// one item at one place (or the whole company): what is there and how it sells
function facts(it, place, o) {
  const ps = it.p.filter(p => place === ALL || p[0] === place), lots = [];
  for (const p of ps) for (const l of p[5]) { const b = it.bt[l[0]]; lots.push({ i: l[0], b, j: p[0], q: l[1], p: l[2], inn: l[3], exp: b[1] }); }
  const q = sum(lots, l => l.q); if (!(q > 1e-6)) return null;
  const held = ps.filter(p => p[5].length);
  const sold = n => sum(ps, p => p[1] ? sum(p[1].slice(0, n), v => v) : 0);
  const last = ps.reduce((m, p) => max(m, p[2]), "");
  // company: the dates come from the purchase invoices. Branch: from the day the goods reached it. "" = older than the records
  const first = place === ALL ? it.fp : held[0][3], arr = place === ALL ? it.lp : held[0][4];
  return { it, place, lots, q, last, first, arr, sold };
}
// monthly sales over the last n months; an item that arrived later is measured from its arrival (30 days at least)
function rate(x, n, today) { const from = monthsBack(today, n), days = x.first && x.first > from ? Math.max(MIN_DAYS, daysTo(x.first, today)) : daysTo(from, today); return Math.max(0, x.sold(n)) / (days / MON); }

// state of the item at that place:
//   stag  nothing sold since the chosen period, it was there before it, and its last purchase is older than the period too
//   re    nothing sold since the period although it was there before it, and more of it kept coming
//   new   nothing sold yet, but it has not completed the period since it arrived
//   over  it sells, but the stock covers more than the chosen overstock period
//   ok
function stateOf(x, o) {
  const cut = monthsBack(o.today, o.stag);
  if (!x.last || x.last <= cut) {
    if (!x.arr || x.arr <= cut) return "stag";
    if (x.first && x.first > cut) return "new";
    return x.it.lp > cut ? "re" : "stag";      // only moved between branches, not bought again: still stagnant
  }
  const extra = x.q - x.rate * o.over;
  return extra >= 1 ? "over" : "ok";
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
export function bySupplier(lots, v, vat, statusOf) {
  const t = new Map();
  for (const l of lots) for (const [s, w] of l.b[5].length ? l.b[5] : [["", 1]]) {
    const m = money([{ ...l, q: l.q * w }], v, vat), a = t.get(s) || { sup: s, g: s ? groupOf(statusOf(s)) : "other", q: 0, c: 0, p: 0 }; a.q += m.q; a.c += m.c; a.p += m.p; t.set(s, a);
  }
  return [...t.values()].sort((a, b) => b.c - a.c);
}

// what to do with it, most urgent first
export const ACTS = { exp: "منتهي: اسحبه من الرف", move: "حوّله لفرع بيبيعه", ret: "رجّعه للمورد (تحت التصريف)", swap: "اطلب مرتجع أو استبدال من المورد", offer: "اعمله عرض تصريف", stop: "وقّف شراءه لحد ما الزيادة تخلص" };
function action(r, o) {
  const live = r.lots.filter(l => !l.exp || l.exp >= o.today);
  if (!live.length) return "exp";
  if (r.place !== ALL && r.to.length) return "move";
  const m = r.sup[0];
  if (r.state === "over") return m && m.g === "cons" ? "ret" : "stop";
  return !m || !m.sup ? "offer" : m.g === "cons" ? "ret" : live.some(l => l.exp && daysTo(o.today, l.exp) >= 180) ? "swap" : "offer";
}

// o = { today, stag months, over months, place, vat, statusOf }
export function analyze(D, o) {
  const rows = [];
  for (const it of D.items) {
    const x = facts(it, o.place, o); if (!x) continue;
    x.rate = rate(x, o.over, o.today);
    const state = stateOf(x, o); if (state === "ok") continue;
    rows.push(finish(D, it, x, state, o));
  }
  return rows;
}
function finish(D, it, x, state, o) {
  const qty = state === "over" ? x.q - x.rate * o.over : x.q, lots = take(x, qty), cut = monthsBack(o.today, o.stag);
  const m = money(lots, it.v, o.vat), since = x.last || x.first || "";
  // pharmacies that sell it and still have room for more
  const to = [];
  if (o.place !== ALL && o.place < D.branches.length) for (let j = 0; j < D.branches.length; j++) if (j !== o.place) {
    const p = it.p.find(p => p[0] === j); if (!p) continue; const q = sum(p[5], l => l[1]), y = { first: p[3], sold: n => sum(p[1].slice(0, n), v => v) }, rt = rate(y, o.over, o.today), room = Math.floor(rt * o.over - q);
    if (room >= 1) to.push({ j, rate: rt, room });
  }
  to.sort((a, b) => b.room - a.room);
  const r = { it, place: o.place, state, lots, full: x.lots, all: x.q, ...m, last: x.last, arr: x.arr, first: x.first, rate: x.rate, cover: x.rate > 0 ? x.q / x.rate : null, idle: since ? daysTo(since, o.today) : null,
    never: !x.last, to, sup: bySupplier(lots, it.v, o.vat, o.statusOf), where: [0, 1, 2, 3, 4, 5].map(j => sum(it.p.filter(p => p[0] === j), p => sum(p[5], l => l[1]))),
    exp: lots.map(l => l.exp).filter(Boolean).sort()[0] || "", expired: sum(lots.filter(l => l.exp && l.exp < o.today), l => l.q), est: lots.some(l => l.b[4]), cut };
  r.act = action(r, o);
  return r;
}

// stagnant in one or more pharmacies while the company is still buying the item: one row per item
// (place = ALL: every pharmacy; otherwise that pharmacy only)
export function rebuy(D, o) {
  const out = [], cut = monthsBack(o.today, o.stag);
  for (const it of D.items) {
    const pu = it.pu.filter(p => p[0] > cut); if (!pu.length) continue;
    const stuck = [];
    const dead = o.place === ALL && it.p.every(p => !p[2] || p[2] <= cut);        // nobody sells it: what lies in the warehouse counts too
    for (let j = 0; j <= D.branches.length; j++) {
      if (o.place !== ALL && o.place !== j || j === D.branches.length && o.place === ALL && !dead) continue;
      const x = facts(it, j, o); if (!x) continue; x.rate = rate(x, o.over, o.today); const s = stateOf(x, o); if (s === "stag" || s === "re") stuck.push(finish(D, it, x, s, { ...o, place: j }));
    }
    if (!stuck.length) continue;
    const lots = stuck.flatMap(r => r.lots), m = money(lots, it.v, o.vat), v = o.vat ? 1 + it.v / 100 : 1, bought = sum(pu, p => p[2]), spent = sum(pu, p => p[3]) * v;
    const save = Math.min(m.q, bought);
    const sells = D.branches.map((_, j) => { const p = it.p.find(p => p[0] === j); return p && !stuck.some(r => r.place === j) ? { j, rate: rate({ first: p[3], sold: n => sum(p[1].slice(0, n), v => v) }, o.over, o.today) } : null; }).filter(s => s && s.rate > 0).sort((a, b) => b.rate - a.rate);
    out.push({ it, place: o.place, state: "rebuy", stuck, lots, ...m, all: m.q, pu, bought, spent, save, saveC: bought ? spent / bought * save : 0, lastBuy: pu.reduce((a, p) => max(a, p[0]), ""), sells, sup: bySupplier(lots, it.v, o.vat, o.statusOf),
      exp: lots.map(l => l.exp).filter(Boolean).sort()[0] || "", expired: 0, est: lots.some(l => l.b[4]), idle: Math.max(...stuck.map(r => r.idle ?? 0)), last: "", where: stuck.reduce((w, r) => (w[r.place] = r.q, w), [0, 0, 0, 0, 0, 0]) });
  }
  return out;
}
