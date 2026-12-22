// «مراجعة التسعير»: the arithmetic of the screen, no DOM (also run by the checks in Node).
// Item (built on the management PC by pricing_app.mjs), quantities per box:
//  { c code, n name, k category, bc barcodes, v VAT % of the item (null = unknown),
//    pu: last 3 purchases, newest first [{ d date, s supplier, inv invoice no., q paid qty, f free qty, u cost per box after discounts and bonus (before VAT),
//         g list price per box on the invoice, v VAT % on the invoice, p public price of the batch that came with it }],
//    b: batches in stock [[place, batch no., expiry, qty, public price per box before VAT | null]]   (place = index in places; the last one is the warehouse)
//    pr: offers running today [[title, qty needed, discount %, fixed price | 0, end date, [branch indexes] ([] = all)]],
//    po: sales policies [[name, price, discount %]],
//    sl: per branch [sold 90 days, sold 30 days, value after discounts before VAT, value before discounts] }
// Profitability = (final price before VAT − cost before VAT) ÷ final price before VAT. VAT is not profit; the shown prices include it.
export const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
export const r1 = v => Math.round((v + Number.EPSILON) * 10) / 10;
export const margin = (net, cost) => net > 0 && cost != null ? (1 - cost / net) * 100 : null;
export const priceFor = (cost, pct) => cost > 0 && pct < 100 ? cost / (1 - pct / 100) : null;   // price before VAT that gives this profitability
export const withVat = (v, vat) => v == null ? null : v * (1 + (vat || 0) / 100);

// price of the item in one place: the batch in stock that expires first (it is sold first), then the best offer of that branch.
// An offer that needs 2 boxes or more is not the final price (checked on real sales 2026-12-22: 79 of 80 lines sold without it): it is returned apart as `multi`.
function chain(it, j, today) {
  const all = it.b.filter(b => b[0] === j && b[3] > 0), live = all.filter(b => !b[2] || b[2] >= today), use = (live.length ? live : all).filter(b => b[4] > 0);
  if (!use.length) return null;
  const first = use.slice().sort((a, b) => String(a[2] || "9999").localeCompare(String(b[2] || "9999")))[0], base = first[4];
  const offers = (it.pr || []).filter(p => !p[5].length || p[5].includes(j)).map(p => ({ t: p[0], tq: p[1], d: p[3] > 0 ? (1 - p[3] / base) * 100 : p[2], end: p[4], net: p[3] > 0 ? p[3] : base * (1 - p[2] / 100) })).sort((a, b) => a.net - b.net);
  const one = offers.filter(p => p.tq <= 1)[0] || null, multi = offers.filter(p => p.tq > 1 && (!one || p.net < one.net))[0] || null;
  return { j, base, offer: one, multi, net: one ? one.net : base, qty: all.reduce((a, b) => a + b[3], 0), prices: [...new Set(use.map(b => b[4]))].sort((a, b) => a - b) };
}

export const FLAGS = {
  loss: ["بيخسر", "السعر النهائي أقل من التكلفة"],
  weak: ["سعره ضعيف", "الربحية أقل من الحد الأدنى"],
  high: ["سعره عالي", "الربحية أعلى من الحد الأعلى"],
  late: ["سعره متأخر", "التكلفة زادت في آخر شراء وسعر الجمهور ما زادش، وربحيته مش أعلى من المطلوب"],
  two: ["سعرين لنفس الصنف", "تشغيلات أو فروع بأسعار مختلفة"],
  offer: ["العرض أكل الربح", "ربحيته كويسة قبل العرض وضعيفة بعده"],
  vat: ["ضريبته محتاجة مراجعة", "نسبة الضريبة في كارت الصنف غير اللي في فاتورة الشراء"],
};

// o = { branch: -1 all | index, from, to: accepted profitability range, basis: "last" | "avg", today, wh: index of the warehouse }
export function review(it, o) {
  const vat = it.v > 0 ? it.v : 0, paid = it.pu.filter(p => p.u > 0);
  const cost = !paid.length ? null : o.basis === "avg" ? paid.reduce((a, p) => a + p.u * (p.q + p.f), 0) / paid.reduce((a, p) => a + p.q + p.f, 0) : paid[0].u;
  const places = [...new Set(it.b.map(b => b[0]))].filter(j => o.branch < 0 || j === o.branch).sort((a, b) => a - b);
  const ch = places.map(j => chain(it, j, o.today)).filter(Boolean);
  const shops = ch.filter(c => c.j !== o.wh), pool = shops.length ? shops : ch;
  if (!pool.length) return null;
  // the headline price is the one most of the stock is sold at; the other branches are listed under it
  const by = new Map(); for (const c of pool) by.set(r2(c.net), (by.get(r2(c.net)) || 0) + c.qty);
  const top = [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0], main = pool.find(c => r2(c.net) === top);
  const net = main.net, m = margin(net, cost), m0 = margin(main.base, cost);
  const sl = (it.sl || []).filter((_, j) => o.branch < 0 || j === o.branch), q90 = sl.reduce((a, s) => a + s[0], 0), v90 = sl.reduce((a, s) => a + s[2], 0);
  const stock = ch.reduce((a, c) => a + c.qty, 0), mo = q90 / 3, real = q90 > 0 ? v90 / q90 : null;
  const mr = m == null ? null : r1(m), group = mr == null ? "none" : mr < o.from ? "low" : mr > o.to ? "high" : "ok";
  const lo = priceFor(cost, o.from), hi = priceFor(cost, o.to);
  const gap = group === "low" ? lo - net : group === "high" ? net - hi : 0;   // riyal per box, before VAT
  const f = [];
  if (m != null && m < 0) f.push("loss"); else if (group === "low") f.push("weak");
  if (group === "high") f.push("high");
  const [a, b] = paid;
  if (group !== "high" && a && b && a.u > b.u * 1.03 && a.p > 0 && b.p > 0 && a.p <= b.p * 1.001) f.push("late");
  if (new Set(ch.flatMap(c => c.prices)).size > 1) f.push("two");
  if (main.offer && m0 != null && r1(m0) >= o.from && group === "low") f.push("offer");
  if (a && a.v != null && it.v != null && a.v !== it.v) f.push("vat");
  return { it, vat, cost, costV: withVat(cost, a && a.v != null ? a.v : vat), base: main.base, offer: main.offer, multi: main.multi, multiM: main.multi ? margin(main.multi.net, cost) : null, net, final: withVat(net, vat), profit: cost == null ? null : net - cost, m, m0, group, flags: f,
    places: ch, stock, q90, mo, real, realM: margin(real, cost), idle: q90 === 0 && stock > 0, gap, impact: gap * mo, stuck: gap * stock };
}

// suggested final price (VAT included) for a profitability, to the nearest half riyal
export function suggest(x, pct) { const net = priceFor(x.cost, pct); return net == null ? null : Math.round(withVat(net, x.vat) * 2) / 2; }

// how to reach the final price the owner typed (VAT included), in the two ways ICP has:
//  "price" = a new public price on the batches in stock; an offer that is running keeps running on top of it
//  "offer" = the public price stays and one offer (whole %) replaces the running one, so the final price follows the rounded %
export function plan(x, how, final) {
  const net = final / (1 + x.vat / 100);
  if (how === "price") {
    const d = x.offer ? x.offer.d : 0; if (!(net > 0) || d >= 100) return null;
    const base = r2(net / (1 - d / 100)), n = base * (1 - d / 100);
    return { how, base, d, net: n, final: r2(withVat(n, x.vat)), m: margin(n, x.cost) };
  }
  const d = Math.round((1 - net / x.base) * 100); if (!(net > 0) || d < 1 || d > 99) return null;   // an offer can only lower the price
  const n = x.base * (1 - d / 100);
  return { how, base: x.base, d, net: n, final: r2(withVat(n, x.vat)), m: margin(n, x.cost) };
}

// state of a saved decision against today's price and cost:
//  wait = to be done in ICP, done = ICP already shows the new price, kept = reviewed without a change, old = price or cost changed since
export function markState(k, x) {
  const same = Math.abs(k.f - r2(x.final)) < .02, cost = Math.abs(k.c - r2(x.cost ?? 0)) < .02;
  if (k.s === "price" || k.s === "offer") return Math.abs(k.p - x.final) < .06 ? "done" : same && cost ? "wait" : "old";
  return same && cost ? "kept" : "old";
}
