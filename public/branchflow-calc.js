// «حركة بضاعة الفروع»: the calculation (no page code), used by branchflow.html and by the tests.
// D = { data_time, from, cats: [name], places: { id: name }, shops, wh, dmg: [place id], sup: { id: name },
//       docs: [[id (t transfer | c receipt without a transfer voucher | p supplier invoice | r supplier return), ICP no., sent, received ('' = still on the way),
//               from place, to place, supplier id, [[category, lines, cost before VAT, VAT, cost that is an estimate, public value before VAT, its VAT]]]],
//       sales: per shop [[days since `from`, category, net, VAT, ICP cost, net of lines ICP has not costed yet, cost of the sold pieces at purchase price, its VAT, the sold pieces at public price, its VAT]],
//       pub: 1 when the public-price columns are there (data built before 2026-12-23 has none) }
// P (detail, loaded when needed) = { it: [[code, name, category, company, brand, src]], co: [name], bl: [[batch no., expiry]],
//       lines: { doc id: [[item, batch, pieces, cost, VAT (halalas), estimated, public value, its VAT (halalas)]] }, sales: per shop { item: [flat: day, pieces, net, VAT, ICP cost, not costed, sold, sold VAT, sold at public price, its VAT (halalas)] }, pub }
const amt = () => ({ n: 0, cost: 0, vat: 0, est: 0, pub: 0, pubVat: 0 });
const SALE = ["sale", "saleVat", "cost", "unc", "sold", "soldVat", "pub", "pubVat"];
export const KINDS = ["inWh", "inBr", "inSup", "inDmg", "outWh", "outBr", "outSup", "outDmg"], IN = KINDS.slice(0, 4), OUT = KINDS.slice(4);
export const blank = () => ({ ...Object.fromEntries([...KINDS, "wayIn", "wayOut"].map(k => [k, amt()])), sale: 0, saleVat: 0, cost: 0, unc: 0, sold: 0, soldVat: 0, pub: 0, pubVat: 0 });
const plus = (o, c, v, e, p = 0, pv = 0) => { o.cost += c; o.vat += v; o.est += e; o.pub += p; o.pubVat += pv; };
const join = (o, x) => { o.n += x.n; plus(o, x.cost, x.vat, x.est, x.pub, x.pubVat); };
// pub = 1: the same pieces at the public price instead of the purchase cost
export const value = (o, vat, pub) => pub ? o.pub + (vat ? o.pubVat : 0) : o.cost + (vat ? o.vat : 0);
const sum = (x, ks, vat, pub) => ks.reduce((s, k) => s + value(x[k], vat, pub), 0);
export const goodsIn = (x, vat, pub) => sum(x, IN, vat, pub), goodsOut = (x, vat, pub) => sum(x, OUT, vat, pub), goodsNet = (x, vat, pub) => goodsIn(x, vat, pub) - goodsOut(x, vat, pub);
export const soldCost = (x, vat, pub) => pub ? x.pub + (vat ? x.pubVat : 0) : x.sold + (vat ? x.soldVat : 0), sales = (x, vat) => x.sale + (vat ? x.saleVat : 0);
export const gap = (x, vat, pub) => goodsNet(x, vat, pub) - soldCost(x, vat, pub);
export const profit = x => x.sale - x.unc - x.cost;                                              // before VAT, as in the purchases report
export const margin = x => x.sale - x.unc > 0.005 ? profit(x) / (x.sale - x.unc) * 100 : null;   // % of sales
export const markup = x => x.cost > 0.005 ? profit(x) / x.cost * 100 : null;                     // % of cost
export function verdict(net, sold) { return Math.abs(net - sold) < 100 || (sold > 0 && Math.abs(net / sold - 1) <= .15) ? "even" : net > sold ? "over" : "under"; }

// what a voucher is for one pharmacy: goods in or out, and where from / to
export function side(D, d, s) {
  if (d[4] !== s && d[5] !== s || d[4] === d[5]) return null;
  const inn = d[5] === s, o = inn ? d[4] : d[5];
  if (!d[3]) return inn ? "wayIn" : "wayOut";
  return (inn ? "in" : "out") + (d[6] ? "Sup" : D.shops.includes(o) ? "Br" : D.dmg.includes(o) ? "Dmg" : "Wh");
}
// U = { from, to (yyyy-mm-dd, both included), shop: '' all pharmacies | place id, cat: -1 all | category }.  Vouchers count on the day of receipt, for both sides
const inside = (d, U) => !d[3] || (d[3] >= U.from && d[3] <= U.to);
const days = (D, U) => [Date.parse(U.from) / 864e5 - Date.parse(D.from) / 864e5, Date.parse(U.to) / 864e5 - Date.parse(D.from) / 864e5].map(Math.round);
export function report(D, U) {
  const [a, b] = days(D, U), shops = D.shops.map(id => ({ id, name: D.places[id], ...blank(), cats: D.cats.map((name, i) => ({ i, name, ...blank() })), partners: new Map() }));
  for (const d of D.docs) {
    if (!inside(d, U)) continue;
    for (const s of shops) {
      const k = side(D, d, s.id); if (!k) continue;
      s[k].n++;
      const key = k + "|" + (d[6] || (d[5] === s.id ? d[4] : d[5])); let p = s.partners.get(key); if (!p) s.partners.set(key, p = { k, id: key.split("|")[1], ...amt(), docs: [] });
      p.n++; p.docs.push(d);
      for (const [c, , ...v] of d[7]) { plus(s[k], ...v); plus(s.cats[c][k], ...v); s.cats[c][k].n++; plus(p, ...v); }
    }
  }
  D.sales.forEach((rows, j) => { for (const r of rows) if (r[0] >= a && r[0] <= b) SALE.forEach((f, t) => { const v = r[t + 2] || 0; shops[j][f] += v; shops[j].cats[r[1]][f] += v; }); });
  const total = { ...blank(), cats: D.cats.map((name, i) => ({ i, name, ...blank() })) };
  const into = (o, x) => { for (const k of [...KINDS, "wayIn", "wayOut"]) join(o[k], x[k]); for (const f of SALE) o[f] += x[f]; };
  for (const s of shops) { into(total, s); s.cats.forEach((c, i) => into(total.cats[i], c)); }
  return { shops, total, sel: U.shop ? shops.find(s => s.id === U.shop) : total };
}
// category -> company -> item of the chosen pharmacy (or all). q: pieces in, out, sold
export function detail(D, P, U) {
  const [a, b] = days(D, U), items = new Map(), get = i => { let o = items.get(i); if (!o) items.set(i, o = { i, ...blank(), qin: 0, qout: 0, qs: 0, docs: [] }); return o; };
  const cat = i => U.cat < 0 || P.it[i][2] === U.cat, shops = U.shop ? [U.shop] : D.shops;
  for (const d of D.docs) {
    if (!inside(d, U)) continue;
    for (const s of shops) {
      const k = side(D, d, s); if (!k) continue;
      for (const l of P.lines[d[0]] || []) if (cat(l[0])) { const o = get(l[0]); plus(o[k], l[3] / 100, l[4] / 100, l[5] ? l[3] / 100 : 0, (l[6] || 0) / 100, (l[7] || 0) / 100); o[k].n++; if (d[3]) o[k.startsWith("in") ? "qin" : "qout"] += l[2]; o.docs.push({ k, d, l, s }); }
    }
  }
  const W = P.pub ? 10 : 8;
  for (const s of shops) for (const [i, v] of Object.entries(P.sales[D.shops.indexOf(s)])) {
    if (!cat(+i)) continue;
    let o = null; for (let j = 0; j < v.length; j += W) if (v[j] >= a && v[j] <= b) { o ||= get(+i); o.qs += v[j + 1]; SALE.forEach((f, t) => { if (t + 2 < W) o[f] += v[j + 2 + t] / 100; }); }
  }
  const companies = new Map();
  for (const o of items.values()) {
    const c = P.it[o.i][3]; let g = companies.get(c); if (!g) companies.set(c, g = { c, name: P.co[c], items: [], ...blank() });
    for (const k of [...KINDS, "wayIn", "wayOut"]) join(g[k], o[k]); for (const f of SALE) g[f] += o[f];
    g.items.push(o);
  }
  return [...companies.values()];
}
// ---------- «تقارير التحويلات» (trreport.html): transfer vouchers only (no supplier invoices), for every place, the warehouses included ----------
const CATS = D => D.cats.map((name, i) => ({ i, name, in: amt(), out: amt() }));
export const isTransfer = d => d[0][0] === "t" || d[0][0] === "c";
export function transfers(D, U) {
  const order = [...D.shops, ...D.wh, ...D.dmg], places = new Map(), total = { in: amt(), out: amt(), wayIn: amt(), wayOut: amt(), cats: CATS(D) };
  const get = id => { let p = places.get(id); if (!p) places.set(id, p = { id, name: D.places[id] || id, in: amt(), out: amt(), wayIn: amt(), wayOut: amt(), cats: CATS(D), partners: new Map() }); return p; };
  for (const id of D.shops) get(id);
  for (const d of D.docs) {
    if (!isTransfer(d) || d[4] === d[5] || !inside(d, U)) continue;
    for (const [id, k, other] of [[d[5], "in", d[4]], [d[4], "out", d[5]]]) {
      const p = get(id), f = d[3] ? k : k === "in" ? "wayIn" : "wayOut"; p[f].n++;
      for (const c of d[7]) plus(p[f], c[2], c[3], c[4]);
      if (!d[3]) continue;
      for (const c of d[7]) { const o = p.cats[c[0]][k]; o.n++; plus(o, c[2], c[3], c[4]); }
      const key = k + "|" + other; let q = p.partners.get(key); if (!q) p.partners.set(key, q = { k, id: other, ...amt(), docs: [] }); q.n++; q.docs.push(d); for (const c of d[7]) plus(q, c[2], c[3], c[4]);
    }
  }
  const list = [...places.values()].filter(p => D.shops.includes(p.id) || p.in.n || p.out.n || p.wayIn.n || p.wayOut.n).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  // the pharmacies together
  for (const p of list) if (D.shops.includes(p.id)) { for (const k of ["in", "out", "wayIn", "wayOut"]) { total[k].n += p[k].n; plus(total[k], p[k].cost, p[k].vat, p[k].est); } p.cats.forEach((c, i) => { for (const k of ["in", "out"]) { total.cats[i][k].n += c[k].n; plus(total.cats[i][k], c[k].cost, c[k].vat, c[k].est); } }); }
  return { places: list, total };
}
