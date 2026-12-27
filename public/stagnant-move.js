// «تحويل بين الفروع» in the stagnant report (owner, 2026-12-27): what is stagnant or overstocked in one pharmacy and can be sold in another.
// Rules only, no page and no network. The data is the one of stagnant-calc.js, after prepare().
import { analyze, bySupplier, money, monthsBack, addDays, daysTo, ALL } from "./stagnant-calc.js";

const EPS = 1e-6, MON = 365.25 / 12, SOON = 183;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const day = d => Math.round(Date.parse(d + "T00:00:00Z") / 864e5);
const upTo = (p, n) => { let lo = 0, hi = p.d.length; while (lo < hi) { const m = (lo + hi) >> 1; if (p.d[m] <= n) lo = m + 1; else hi = m; } return lo ? p.t[lo - 1] : 0; };
// net boxes sold between a and b months before today
const soldBack = (p, today, a, b) => upTo(p, day(monthsBack(today, b))) - upTo(p, day(monthsBack(today, a)));

export const LEVELS = { need: "محتاجه", good: "تحويل مناسب", check: "راجع قبل ما تنقل" };

// how a pharmacy sells the item: { stock, inc (on its way there), rate (boxes a month), hist (boxes in the last 3 months, the 3 before them, ...), last }
// the rate comes from the last 6 months; with fewer than 3 boxes in them they say too little, so from the last 12
export function seller(it, j, o) {
  const p = it.p.find(p => p[0] === j); if (!p) return null;
  const old = p[3] ? Math.max(1, daysTo(p[3], o.today) / MON) : 99, per = n => Math.max(0, soldBack(p, o.today, n, 0)), six = per(6);      // it arrived inside those months: measured from its arrival
  return { j, stock: sum(p[5], l => l[1]), inc: sum((it.tr || []).filter(t => t[3] === j), t => t[1]), rate: six >= 3 ? six / Math.min(6, old) : per(12) / Math.min(12, old), last: p[2], hist: [3, 6, 9, 12].map(m => soldBack(p, o.today, m, m - 3)) };
}

// o = the options of analyze() + { every: a pharmacy may receive when it sells at least one box every `every` months, fill: months of its own sales to fill it up to, keep: boxes that stay with the sender (0 = it may be emptied) }
// one row per item, sender and receiver, whole boxes only: { it, place: sender, dest, state: "move", kind: "stag" | "over", q, c, p, lots, sup, src, to: seller, before / end (its stock with what is on its way, without and with the move), level, notes, stay (what the sender has left after all its moves) }
export function moves(D, o) {
  const from = new Map(), out = [];
  for (let j = 0; j < D.branches.length; j++) for (const r of analyze(D, { ...o, place: j })) if (r.state !== "new") { const a = from.get(r.it) || []; a.push(r); from.set(r.it, a); }
  for (const [it, src] of from) {
    const busy = new Set(src.map(r => r.place)), to = [];
    for (let j = 0; j < D.branches.length; j++) if (!busy.has(j)) {
      const s = seller(it, j, o); if (!s || s.rate < 1 / o.every - EPS) continue;
      // filled up to `fill` months of its sales; a slow seller with nothing on the shelf still gets one box
      s.room = Math.floor(Math.max(1, s.rate * o.fill) - s.stock - s.inc + EPS); s.got = 0; if (s.room >= 1) to.push(s);
    }
    if (!to.length) continue;
    // whoever runs out first is filled first; stagnant goods leave before the overstock
    to.sort((a, b) => (a.stock + a.inc) / a.rate - (b.stock + b.inc) / b.rate || b.rate - a.rate); src.sort((a, b) => (a.state === "over") - (b.state === "over") || b.q - a.q);
    const wh = sum(it.p.filter(p => p[0] === D.branches.length), p => sum(p[5], l => l[1]));
    for (const r of src) {
      // what may leave: the stagnant stock or the excess, without the boxes kept for the sender (expired boxes do not count as kept)
      let free = sum((r.full || r.lots).filter(l => !l.exp || l.exp > o.today), l => l.q) - (o.keep || 0); const mark = out.length;
      const lots = r.lots.map(l => ({ ...l })).sort((a, b) => ((a.exp || "9999") < (b.exp || "9999") ? -1 : 1));
      for (const s of to) {
        // a lot goes only as far as the receiver can sell it before it expires, after what it already has
        const plan = room => { const got = []; let n = 0; for (const l of lots) { if (!(l.q > EPS) || n >= room - EPS) continue; const until = l.exp ? s.rate * Math.max(0, daysTo(o.today, l.exp)) / MON - s.stock - s.inc - s.got - n : Infinity, q = Math.min(l.q, room - n, until); if (q > EPS) { got.push([l, q]); n += q; } } return [got, n]; };
        const box = Math.floor(plan(Math.min(s.room - s.got, free))[1] + EPS); if (box < 1) continue;
        const take = plan(box)[0], mine = take.map(([l, q]) => { l.q -= q; return { ...l, q }; }); s.got += box; free -= box;
        const m = money(mine, it.v, o.vat), row = { it, place: r.place, dest: s.j, state: "move", kind: r.state === "over" ? "over" : "stag", ...m, q: box, lots: mine, full: r.full, all: r.all, left: r.q, sup: bySupplier(mine, it.v, o.vat, o), src: { ...seller(it, r.place, o), idle: r.idle, last: r.last }, to: { ...s }, before: s.stock + s.inc + s.got - box, wh,
          exp: mine.map(l => l.exp).filter(Boolean).sort()[0] || "", est: mine.some(l => l.b[4]), idle: r.idle, expired: 0, key: `${r.place}>${s.j}` };
        out.push(judge(row, o));
      }
      const gone = sum(out.slice(mark), x => x.q); for (const x of out.slice(mark)) x.stay = Math.max(0, r.all - gone);
    }
  }
  return out;
}

// what to look at before deciding, most important first: [kind, value...] (the page writes the words)
function judge(r, o) {
  const h = r.to.hist, half = [h[0] + h[1], h[2] + h[3]], n = [];
  r.end = r.before + r.q; r.cover = r.before / r.to.rate; r.then = r.end / r.to.rate;
  const quiet = h[0] < EPS, down = !quiet && half[1] >= 2 && half[0] <= half[1] / 2, left = r.exp ? daysTo(o.today, r.exp) : 9999, soon = left < SOON;
  if (quiet) n.push(["quiet", r.to.last]); if (down) n.push(["down", half[0], half[1]]);
  if (soon || r.then > left / MON / 2) n.push(["soon", r.exp]);
  if (r.before < EPS) n.push(["empty"]);
  if (half[0] >= 2 && half[0] >= half[1] * 2 && half[1] >= 0 && !quiet) n.push(["up", half[0], half[1]]);
  if (r.to.inc > EPS) n.push(["inc", r.to.inc]);
  if (r.wh >= 1) n.push(["wh", r.wh]);
  if (r.kind === "stag" && sum(r.src.hist, x => x) >= 1) n.push(["sold", sum(r.src.hist, x => x)]);
  r.level = quiet || down || left < 92 || r.then > left / MON / 2 ? "check" : r.cover < 1 ? "need" : "good"; r.notes = n;
  return r;
}
