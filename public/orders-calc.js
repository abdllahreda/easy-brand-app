// Rules of «اعمل طلبية الفرع» and «طلبيات الفروع» (owner, 2026-12-27). No page and no network here.
// Two separate rates (owner): the pharmacist chooses the sales period and the coverage for HIS OWN branch's need; what another pharmacy can give is
// measured with the manager's settings only («التحكم في المعدلات»: per pharmacy and category, the days of sales and the days it keeps for itself).
export const CATS = ["دواء", "تجميل", "مستلزمات", "حليب", "حفايض", "أخرى"];
const OLD = [30, 91, 182, 365], EPS = 1e-6, DAY = 864e5;
export const DEF = { d: 180, c: 60 };   // the giving pharmacy: its sales of the last d days, and it keeps c days for itself
// periods always in the data (tools/orders_build.mjs SPANS); any other one is added by the management PC at its next run
export const READY = [7, 14, 15, 30, 45, 60, 75, 90, 91, 100, 120, 150, 180, 182, 210, 240, 270, 300, 330, 365];
const MON = { 1: 30, 3: 90, 6: 180, 12: 365 };   // rates saved before 2026-12-28 were in months
export const catOf = c => CATS.includes(c) ? c : "أخرى";
export const dayNo = s => Math.round(Date.parse(s + "T00:00:00Z") / DAY), dayStr = n => new Date(n * DAY).toISOString().slice(0, 10);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0), vals = o => sum(Object.values(o || {}), v => v);

export function prepare(d) {
  const by = new Map();
  for (const [c, n, k, s, m, bad, out] of d.items) { const day = [], cum = [0]; let p = 0; for (let i = 0; i < s.length; i += 2) { p += s[i]; day.push(p); cum.push(cum.at(-1) + s[i + 1]); } by.set(String(c), { c: String(c), n, k: catOf(k), day, cum, m, bad, out, sp: d.spans || OLD }); }
  return { ...d, by, d0: dayNo(d.from) };
}
const upTo = (x, n) => { let lo = 0, hi = x.day.length; while (lo < hi) { const m = (lo + hi) >> 1; if (x.day[m] <= n) lo = m + 1; else hi = m; } return x.cum[lo]; };
export const sold = (D, x, from, to) => x ? upTo(x, dayNo(to) - D.d0) - upTo(x, dayNo(from) - D.d0 - 1) : 0;
export function outDays(D, x, from, to) { if (!x) return 0; const a = dayNo(from) - D.d0, b = dayNo(to) - D.d0; let n = 0; for (let i = 0; i < x.out.length; i += 2) n += Math.max(0, Math.min(b, x.out[i] + x.out[i + 1] - 1) - Math.max(a, x.out[i]) + 1); return n; }

export const rateOf = (cfg, br, cat) => { const o = ((cfg && cfg.st || {})[br] || {})[catOf(cat)] || {}; return { d: o.d >= 1 && o.d <= 365 ? Math.round(o.d) : MON[o.m] || DEF.d, c: o.c >= 0 && o.c <= 365 ? o.c : DEF.c }; };
// boxes sold in the last d days; a period that is not in the data yet is estimated between the two nearest ones
export function total(m, sp, d) {
  const i = sp.indexOf(d); if (i >= 0) return m[i];
  let a = 0, A = 0, b = 0, Z = 0; sp.forEach((s, k) => { if (s < d && s > a) { a = s; A = m[k]; } if (s > d && (!b || s < b)) { b = s; Z = m[k]; } });
  return b ? A + (Z - A) * (d - a) / (b - a) : A;
}
// what pharmacy j can give of an item: { free, keep, fast, r, r1 (boxes a month: by the manager's setting, last month) }
// fast = it sold clearly more in the last month than the manager's rate says: an alert; with the option `hi` the higher rate is also the one it keeps by
export function gives(x, j, stock, cfg, br, cat) {
  const o = rateOf(cfg, br, cat), m = x ? x.m[j] : [0, 0, 0, 0], r = Math.max(0, total(m, x && x.sp || OLD, o.d)) / o.d, r1 = Math.max(0, m[0]) / 30;
  const need = v => o.c && v > EPS ? Math.max(1, Math.ceil(v * o.c - EPS)) : 0, low = need(r), high = need(r1), fast = high > low && m[0] >= 2 && r1 >= r * 1.25, keep = cfg && cfg.hi ? Math.max(low, high) : low, bad = Math.max(0, x ? x.bad[j] : 0);
  return { free: Math.max(0, Math.floor(stock - bad - keep + EPS)), keep, fast, r: r * 30, r1: r1 * 30, st: stock, bad, c: o.c, d: keep > low ? 30 : o.d, sold: r > EPS };
}
// one line of the order. o = { me, from, to, cov, cfg }, st = stock per pharmacy, road = on its way to me
export function line(D, x, it, st, road, o) {
  const days = Math.max(1, dayNo(o.to) - dayNo(o.from) + 1), s = Math.max(0, sold(D, x, o.from, o.to)), rate = s / days;
  const need = Math.max(0, Math.ceil(rate * o.cov - Math.max(0, st[o.me]) - road - EPS)), of = {}; let left = need;
  const g = D.branches.map((b, j) => j === o.me ? null : gives(x, j, st[j] || 0, o.cfg, b, it.k));
  if (need) g.map((v, j) => [v, j]).filter(a => a[0] && a[0].free > 0).sort((a, b) => b[0].free - a[0].free || a[1] - b[1]).forEach(([v, j]) => { const q = Math.min(v.free, left); if (q > 0) { of[j] = q; left -= q; } });
  return { c: it.c, n: it.n, k: catOf(it.k), s, rate, st: st[o.me] || 0, road, need, of, g, out: outDays(D, x, o.from, o.to), q: need, why: "", t: {}, ts: {} };
}
export const asked = r => vals(r.t) + vals(r.ts), target = r => Math.max(0, r.need - asked(r)), offered = r => vals(r.of);
export const needWhy = r => r.q > 0 && (!!r.w || r.q > r.need) && !String(r.why || "").trim();

// ---------- the saved order: { c code, n name, k category, w new item, x strength, s stock, r on the road, d sold in the period, e need, q ordered, y reason, of: { pharmacy: [offer, all it can give, sells faster] }, t: { pharmacy: boxes asked } }
export const pack = (r, B) => {
  const o = { c: r.c || "", n: r.n, k: r.k, q: r.q, e: r.need || 0 };
  if (r.w) { o.w = 1; if (r.x) o.x = r.x; } else { o.s = +r.st.toFixed(2); if (r.road) o.r = +r.road.toFixed(2); o.d = +r.s.toFixed(2); }
  if ((r.w || r.q > r.need) && r.why && r.why.trim()) o.y = r.why.trim().slice(0, 300);
  const of = Object.entries(r.of || {}), t = {}; for (const x of [r.t, r.ts]) for (const [j, q] of Object.entries(x || {})) t[B[j]] = (t[B[j]] || 0) + q;
  if (of.length) o.of = Object.fromEntries(of.map(([j, q]) => [B[j], [q, r.g[j].free, r.g[j].fast ? 1 : 0]]));
  if (Object.keys(t).length) o.t = t;
  return o;
};
// how the pharmacist dealt with a possible transfer: null (none possible) | { k: "no" | "cut" | "same", can, got, from, left }
export function transfer(l) {
  const got = vals(l.t), can = sum(Object.values(l.of || {}), v => v[0]); if (!got && !can) return null;
  const left = Math.max(0, l.e - got);
  return { k: !got ? "no" : l.q <= left ? "cut" : "same", can, got, from: Object.keys(got ? l.t : l.of), left };
}
export const FLAGS = {
  up: l => !l.w && l.q > l.e, tr: l => { const t = transfer(l); return !!t && t.k !== "cut"; }, nw: l => !!l.w,
  low: l => { const t = transfer(l); return !l.w && l.q < Math.max(0, l.e - (t ? t.got : 0)); }, fast: l => Object.values(l.of || {}).some(v => v[2]),
};
const key = l => l.c && !l.w ? l.c : "n:" + String(l.n + " " + (l.x || "")).toLowerCase().replace(/\s+/g, " ").trim();
// the open orders of every pharmacy put together. An item a branch ordered twice counts once, from its newest order.
export function combine(orders) {
  const by = {}, M = new Map();
  for (const o of [...orders].sort((a, b) => a.at - b.at)) { const m = by[o.br] ||= new Map(); for (const l of o.lines) { const k = key(l); m.set(k, { ...l, twice: m.has(k), at: o.at }); } }
  for (const [br, m] of Object.entries(by)) for (const [k, l] of m) { const g = M.get(k) || { key: k, c: l.c, n: l.n, x: l.x, k: l.k, w: l.w, b: {}, q: 0 }; g.b[br] = l; g.q += l.q; M.set(k, g); }
  for (const g of M.values()) g.clash = clash(g.b);
  return { by: Object.fromEntries(Object.entries(by).map(([b, m]) => [b, [...m.values()]])), items: [...M.values()].sort((a, b) => b.q - a.q || (a.n < b.n ? -1 : 1)) };
}
// the same spare boxes asked of one pharmacy by several: [{ br, free, n (who asked), q }]
function clash(b) {
  const D = {}; for (const l of Object.values(b)) for (const [d, q] of Object.entries(l.t || {})) { const x = D[d] ||= { br: d, free: 0, n: 0, q: 0 }; x.n++; x.q += q; x.free = Math.max(x.free, ((l.of || {})[d] || [0, 0])[1]); }
  return Object.values(D).filter(x => x.n > 1 && x.q > x.free);
}
