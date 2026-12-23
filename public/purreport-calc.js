// «تقرير المشتريات»: the calculation (no page code), used by purreport.html and by the tests.
// D = { data_time, cats: [name], branches: { id: name }, sup: { id: name },
//       inv, ret: [[invoice date, entry date, supplier id, ICP invoice no., supplier's invoice no., branch id, net before VAT, total with VAT,
//                   [[category, lines, public value, discount (lines + whole invoice), VAT, public value of the 100%-discount goods (bonus)]]]],
//       sales: [[date, category, net before VAT, VAT, cost, net of the lines without a cost]] (all pharmacies, after customers' returns), opening: opening-stock entries left out }
export const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
const zero = () => ({ n: 0, gross: 0, disc: 0, vat: 0, free: 0 });
const add = (o, c) => { o.gross += c[2]; o.disc += c[3]; o.vat += c[4]; o.free += c[5]; };
export const net = (o, vat) => o.gross - o.disc + (vat ? o.vat : 0);
// discount % on the public price: with the bonus goods, and on the paid goods alone
export const discount = o => o.gross > 0.005 ? o.disc / o.gross * 100 : null;
export const discountPaid = o => o.gross - o.free > 0.005 ? (o.disc - o.free) / (o.gross - o.free) * 100 : null;

// U = { from, to (yyyy-mm-dd, both included), basis: 0 invoice date | 1 entry date, cat: -1 all | category index }
export function report(D, U) {
  const inside = r => { const d = r[U.basis] || r[0]; return d >= U.from && d <= U.to; };
  const total = { buy: zero(), ret: zero() }, cats = D.cats.map((name, i) => ({ i, name, buy: zero(), ret: zero(), sale: 0, saleVat: 0, cost: 0, unc: 0, adj: 0 })), S = new Map(), sup3 = [0, 0, 0, 0, 0];
  const at = id => { let s = S.get(id); if (!s) S.set(id, s = { id, name: id ? D.sup[id] : "من غير فاتورة شراء (رصيد افتتاحي أو تسوية)", buy: zero(), ret: zero(), docs: [], ded: 0, comp: 0, sale: 0, saleVat: 0, cost: 0, unc: 0, adj: 0, est: 0 }); return s; };
  const inR = d => d >= U.from && d <= U.to, mineC = c => U.cat < 0 || c === U.cat;
  for (const [list, k] of [[D.inv, "buy"], [D.ret, "ret"]]) for (const r of list) {
    if (!inside(r)) continue;
    total[k].n++;
    for (const c of r[8]) { add(total[k], c); add(cats[c[0]][k], c); cats[c[0]][k].n++; }
    const mine = U.cat < 0 ? r[8] : r[8].filter(c => c[0] === U.cat);
    if (U.cat >= 0 && !mine.length) continue;
    const s = at(r[2]);
    const o = zero(); for (const c of mine) add(o, c);
    s[k].n++; for (const c of mine) add(s[k], c);
    s.docs.push({ k, r, o, cats: mine });
  }
  for (const x of D.sales) if (x[0] >= U.from && x[0] <= U.to) { const c = cats[x[1]]; c.sale += x[2]; c.saleVat += x[3]; c.cost += x[4] || 0; c.unc += x[5] || 0; }
  // what the supplier gave after the invoice: sup3 = [payment discount, incentive, compensation deducted, compensation goods, already in ICP's cost]
  for (const r of D.ded || []) if (inR(r[0])) {
    let a = 0; for (const [c, v] of r[6]) { cats[c].adj += v; if (mineC(c)) a += v; }
    sup3[r[2]] += r[3]; if (a > 0) { const s = at(r[1]); s.ded += a; s.adj += a; s.docs.push({ k: "ded", r: [r[0], r[0]], x: r, a }); }
  }
  for (const r of D.comp || []) if (inR(r[0])) { cats[r[2]].adj += r[3]; sup3[3] += r[3]; if (mineC(r[2])) { const s = at(r[1]); s.comp += r[3]; s.adj += r[3]; } }
  for (const r of D.back || []) if (inR(r[0])) { cats[r[1]].adj -= r[2]; sup3[4] += r[2]; if (mineC(r[1])) at(r[3]).adj -= r[2]; }
  for (const r of D.ssale || []) if (inR(r[0]) && mineC(r[2])) { const s = at(r[1]); s.sale += r[3]; s.saleVat += r[4]; s.cost += r[5]; s.unc += r[6]; s.est += r[7]; }
  for (const s of S.values()) s.docs.sort((a, b) => (a.r[U.basis] < b.r[U.basis] ? 1 : a.r[U.basis] > b.r[U.basis] ? -1 : 0));
  return { total, cats, suppliers: [...S.values()], support: sup3 };
}
// profit of the sales invoices, before VAT: what was collected after the customer's discount - ICP's cost of the sold pieces (Stocks.InvoiceCost);
// lines ICP has not costed yet (`unc`) are left out of both
// `adj` = what the supplier gave after the invoice (payment discount, incentive, compensation), which lowers the cost
export const profit = o => o.sale - o.unc - o.cost + (o.adj || 0);
export const margin = o => o.sale - o.unc > 0.005 ? profit(o) / (o.sale - o.unc) * 100 : null;
// the same profit as % of the cost of what was sold (owner, 2026-12-23: the main percentage)
export const markup = o => o.cost - (o.adj || 0) > 0.005 ? profit(o) / (o.cost - (o.adj || 0)) * 100 : null;
// share of a part in a total, null when the total is not positive
// purchase discount with what was deducted later from the supplier's account (compensation goods are already in it as 100%-discount goods)
export const discountReal = (o, ded) => o.gross > 0.005 ? (o.disc + ded) / o.gross * 100 : null;
export const share = (v, t) => t > 0.005 ? v / t * 100 : null;

// ---------- the detail: category -> company -> item (shape in tools/purreport_build.mjs, buildDetail) ----------
// For every company or item: purchases, returns, sales, and `sold` = what the sold pieces cost at purchase prices, the figure purchases
// can be compared with (sales are at selling price).
const row = () => ({ buy: zero(), ret: zero(), bq: 0, rq: 0, sale: 0, saleVat: 0, cost: 0, unc: 0, adj: 0, sq: 0, sold: 0, soldVat: 0, guess: 0, n: 0 });
export function detail(P, U) {
  const items = new Map(), get = i => { let o = items.get(i); if (!o) items.set(i, o = { i, ...row(), docs: [] }); return o; };
  const cat = i => U.cat < 0 || P.it[i][2] === U.cat;
  for (const [list, k, q] of [[P.inv, "buy", "bq"], [P.ret, "ret", "rq"]]) for (const r of list) {
    const d = r[U.basis] || r[0]; if (d < U.from || d > U.to) continue;
    for (const l of r[4]) if (cat(l[0])) { const o = get(l[0]); add(o[k], l); o[k].n++; o[q] += l[1]; o.docs.push({ k, r, l }); }
  }
  const d0 = Date.parse(P.from + "T00:00:00Z"), a = (Date.parse(U.from + "T00:00:00Z") - d0) / 864e5, b = (Date.parse(U.to + "T00:00:00Z") - d0) / 864e5;
  P.sales.forEach((s, i) => {
    if (!cat(i)) return;
    let o = null;
    for (let j = 0; j < s.length; j += 4) if (s[j] >= a && s[j] <= b) { o ||= get(i); o.sq += s[j + 1]; o.sale += s[j + 2] / 100; o.saleVat += s[j + 3] / 100; if (P.costs) { o.cost += P.costs[i][j / 2] / 100; o.unc += P.costs[i][j / 2 + 1] / 100; } }
    const j = P.adj ? P.adj[i] : []; for (let k = 0; k < j.length; k += 2) if (j[k] >= a && j[k] <= b) { o ||= get(i); o.adj += j[k + 1] / 100; }
    if (o) { o.sold = o.sq * P.it[i][6]; o.soldVat = o.sold * P.it[i][7] / 100; }
  });
  const companies = new Map();
  for (const o of items.values()) {
    const c = P.it[o.i][3]; let g = companies.get(c); if (!g) companies.set(c, g = { c, name: P.co[c], items: [], brands: new Set(), ...row() });
    for (const k of ["buy", "ret"]) for (const f of ["gross", "disc", "vat", "free", "n"]) g[k][f] += o[k][f];
    for (const f of ["bq", "rq", "sale", "saleVat", "cost", "unc", "adj", "sq", "sold", "soldVat"]) g[f] += o[f];
    g.items.push(o); if (P.it[o.i][5] === 2) g.guess++; if (P.it[o.i][4]) g.brands.add(P.it[o.i][4]);
  }
  return [...companies.values()];
}
// bought against what was sold, both at purchase price: "over" bought clearly more, "under" clearly less, "even" within 15% (or under 100 riyals apart)
export function verdict(bought, sold) {
  if (Math.abs(bought - sold) < 100 || (sold > 0 && Math.abs(bought / sold - 1) <= .15)) return "even";
  return bought > sold ? "over" : "under";
}
// the invoice of the report (D) and its item lines in the detail (P): same date, supplier and ICP number; when ICP repeats a number, the closest value
// -> { lines: Map(D row -> P row), head: Map(P row -> D row) }
export function pair(D, P) {
  const lines = new Map(), head = new Map();
  for (const k of ["inv", "ret"]) {
    const m = new Map(), key = r => r[0] + "|" + r[2] + "|" + r[3];
    for (const r of D[k]) { const a = m.get(key(r)); if (a) a.push(r); else m.set(key(r), [r]); }
    for (const p of P[k]) {
      const v = p[4].reduce((t, l) => t + l[2] - l[3], 0), r = (m.get(key(p)) || []).filter(x => !lines.has(x)).sort((a, b) => Math.abs(a[6] - v) - Math.abs(b[6] - v))[0];
      if (r) { lines.set(r, p); head.set(p, r); }
    }
  }
  return { lines, head };
}
