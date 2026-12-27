// The calculation of «ساعات الذروة» (rush.html), without any screen code. Data: tools/rush_build.mjs, rows = [day since D.from, shop index, hour, net incl. VAT, invoices].
// The day on screen starts at 6 in the morning, so the night is one piece: the hours 12 to 6 after midnight belong to the evening before for the NAME of the week day only;
// the date range always counts calendar days, so its total is the same as the sales dashboard's.
export const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];
export const PARTS = [["الصبح", [6, 7, 8, 9, 10, 11]], ["الظهر والعصر", [12, 13, 14, 15, 16]], ["المغرب والعشاء", [17, 18, 19, 20]], ["آخر الليل", [21, 22, 23, 0]], ["بعد نص الليل", [1, 2, 3, 4, 5]]];
export const WD = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
export const dayNo = s => Date.parse(s + "T00:00:00Z") / 864e5, iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const weekDay = (n, h) => (((h < 6 ? n - 1 : n) + 5) % 7 + 7) % 7;   // 0 = Saturday; n = days since 1970-01-01 (a Thursday)
const cell = () => ({ s: 0, n: 0, days: 0, on: 0 }), H24 = () => Array.from({ length: 24 }, cell);
export const avgInv = c => c.n ? c.s / c.n : null, perDay = c => c.days ? c.s / c.days : 0, perDayInv = c => c.days ? c.n / c.days : 0;
const clock = D => [dayNo(D.data_time.slice(0, 10)), +D.data_time.slice(11, 13)];

// the days each pharmacy worked (3 invoices or more): its averages never count days before it opened or while it was closed
// (الشرايع and العمرة were shut for about a month in Nov - Dec 2026). D.worked[i] = set of days, the last one = any pharmacy
const worked = D => D.worked ||= (() => { const m = D.shops.map(() => new Map()); for (const [d, i, , , c] of D.rows) m[i].set(d, (m[i].get(d) || 0) + c); const w = m.map(x => new Set([...x].filter(e => e[1] >= 3).map(e => e[0]))); return [...w, new Set(w.flatMap(x => [...x]))]; })();
// sums of [from, to] (day numbers). until: hours of the last day from this one on are not counted (a day that has not ended)
function sums(D, a, b, wd, until) {
  const base = dayNo(D.from), open = worked(D), out = { all: H24(), shops: D.shops.map(H24), week: WD.map(() => H24()), weekShops: D.shops.map(() => WD.map(() => H24())) };
  const skip = (n, h) => n < a || n > b || (n === b && h >= until) || (wd >= 0 && weekDay(n, h) !== wd);
  for (let n = a; n <= b; n++) for (let h = 0; h < 24; h++) if (!skip(n, h)) { const w = weekDay(n, h); if (open[D.shops.length].has(n - base)) { out.all[h].days++; out.week[w][h].days++; } for (const i in D.shops) if (open[i].has(n - base)) { out.shops[i][h].days++; out.weekShops[i][w][h].days++; } }
  for (const [d, i, h, s, c] of D.rows) { const n = base + d; if (skip(n, h)) continue; const w = weekDay(n, h); for (const x of [out.all[h], out.shops[i][h], out.week[w][h], out.weekShops[i][w][h]]) { x.s += s; x.n += c; if (c && x.last !== n) { x.on++; x.last = n; } } }
  return out;
}
export const total = hs => hs.reduce((t, c) => ({ s: t.s + c.s, n: t.n + c.n, days: Math.max(t.days, c.days) }), cell());
export const share = (c, t, k = "s") => t[k] > 0.005 ? c[k] / t[k] * 100 : null;   // k: "s" the value, "n" the invoices
// the strongest (sg = 1) or quietest (sg = -1) `len` hours in a row, across midnight too
// (quietest: only among hours that already came, so tonight is never «quiet» at noon)
export function windowOf(hs, len, sg = 1, key = "s") {
  let best = null;
  for (let h = 0; h < 24; h++) { let s = 0, n = 0, gone = true; for (let k = 0; k < len; k++) { const c = hs[(h + k) % 24]; s += c.s; n += c.n; gone &&= c.days > 0; } const w = { h, len, s, n }; if ((gone || sg > 0) && (!best || sg * w[key] > sg * best[key] + 1e-6)) best = w; }
  return best || { h: 0, len, s: 0, n: 0 };
}
export const inWindow = (w, h) => (h - w.h + 24) % 24 < w.len;
// the fewest hours that make half of the sales
export function halfHours(hs) { const t = total(hs).s; let s = 0, k = 0; for (const c of hs.slice().sort((a, b) => b.s - a.s)) { if (s >= t / 2 - 1e-6) break; s += c.s; k++; } return k; }
export function facts(hs) { const t = total(hs); return { t, peak: windowOf(hs, 1), top: windowOf(hs, 3), busy: windowOf(hs, 1, 1, "n"), topN: windowOf(hs, 3, 1, "n"), quiet: windowOf(hs, 3, -1, "n"), half: halfHours(hs) }; }

// U: { from, to, shop: index or -1, wd: week day or -1 }
export function report(D, U) {
  const a = Math.max(dayNo(U.from), dayNo(D.from)), b = dayNo(U.to), [td, th] = clock(D), now = sums(D, a, Math.min(b, td), U.wd, b >= td ? th + 1 : 24);
  // compared with the same week days just before, so a Friday always meets a Friday; a day that has not ended is compared up to its last full hour
  const len = b - a + 1, back = Math.ceil(len / 7) * 7, cut = b >= td ? th : 24;
  let cmp = null;
  if (a - back >= dayNo(D.from) && b <= td) cmp = { now: cut < 24 ? sums(D, a, b, U.wd, cut) : now, old: sums(D, a - back, b - back, U.wd, cut), from: iso(a - back), to: iso(b - back) };
  const pick = x => U.shop < 0 ? x.all : x.shops[U.shop];
  return { ...now, sel: pick(now), selWeek: U.shop < 0 ? now.week : now.weekShops[U.shop], cmp: cmp && { ...cmp, now: pick(cmp.now), old: pick(cmp.old), nowX: cmp.now, oldX: cmp.old }, days: Math.min(b, td) - a + 1 };
}
// ---------- the simple view: which hours are weak ----------
// an hour with an invoice on fewer than 1 day in 10 is «off»: the pharmacy is most likely closed then, so it is not a weak hour to think about
export const isOff = c => c.on < Math.max(1, c.days / 10);
// every hour against the average open hour, value and invoices with the same weight: under half = weak, 1.3 times or more = strong
export function levels(hs) {
  const open = hs.filter(c => !isOff(c)), s = open.reduce((t, c) => t + perDay(c), 0) / open.length, n = open.reduce((t, c) => t + perDayInv(c), 0) / open.length;
  return hs.map(c => { if (isOff(c)) return "off"; const v = (perDay(c) / s + perDayInv(c) / n) / 2; return v < .5 ? "weak" : v >= 1.3 ? "strong" : "mid"; });
}
// the hours from a until b (6, 10 = 6:00 to 10:00; across midnight too; a = b is the whole day)
export const hoursOf = (a, b) => Array.from({ length: (b - a + 24) % 24 || 24 }, (_, k) => (a + k) % 24);
// what these hours sold: totals, and the average of ONE day (each hour over its own days, so today's coming hours never lower it)
export function rangeOf(hs, a, b) {
  const L = hoursOf(a, b), t = total(hs), x = L.reduce((r, h) => ({ s: r.s + hs[h].s, n: r.n + hs[h].n, ds: r.ds + perDay(hs[h]), dn: r.dn + perDayInv(hs[h]), days: Math.max(r.days, hs[h].days) }), { s: 0, n: 0, ds: 0, dn: 0, days: 0 });
  return { ...x, a, b, len: L.length, ps: share(x, t), pn: share(x, t, "n") };
}
// the weakest `len` open hours in a row (value and invoices with the same weight), or null when it is never open that long
export function weakest(hs, len = 4) {
  const t = total(hs); let best = null;
  for (let a = 0; a < 24; a++) { const L = hoursOf(a, (a + len) % 24); if (L.some(h => isOff(hs[h]))) continue; const x = rangeOf(hs, a, (a + len) % 24), v = (x.s / (t.s || 1)) + (x.n / (t.n || 1)); if (!best || v < best.v - 1e-9) best = { ...x, v }; }
  return best;
}
export const change = (a, b, k = "s") => b[k] > 0.005 ? (a[k] - b[k]) / b[k] * 100 : null;
