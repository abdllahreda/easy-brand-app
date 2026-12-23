// «تقرير المشتريات»: the calculation (no page code), used by purreport.html and by the tests.
// D = { data_time, cats: [name], branches: { id: name }, sup: { id: name },
//       inv, ret: [[invoice date, entry date, supplier id, ICP invoice no., supplier's invoice no., branch id, net before VAT, total with VAT,
//                   [[category, lines, public value, discount (lines + whole invoice), VAT, public value of the 100%-discount goods (bonus)]]]],
//       sales: [[date, category, net before VAT, VAT]] (all pharmacies, after customers' returns), opening: opening-stock entries left out }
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
  const total = { buy: zero(), ret: zero() }, cats = D.cats.map((name, i) => ({ i, name, buy: zero(), ret: zero(), sale: 0, saleVat: 0 })), S = new Map();
  for (const [list, k] of [[D.inv, "buy"], [D.ret, "ret"]]) for (const r of list) {
    if (!inside(r)) continue;
    total[k].n++;
    for (const c of r[8]) { add(total[k], c); add(cats[c[0]][k], c); cats[c[0]][k].n++; }
    const mine = U.cat < 0 ? r[8] : r[8].filter(c => c[0] === U.cat);
    if (U.cat >= 0 && !mine.length) continue;
    let s = S.get(r[2]); if (!s) S.set(r[2], s = { id: r[2], name: D.sup[r[2]], buy: zero(), ret: zero(), docs: [] });
    const o = zero(); for (const c of mine) add(o, c);
    s[k].n++; for (const c of mine) add(s[k], c);
    s.docs.push({ k, r, o, cats: mine });
  }
  for (const x of D.sales) if (x[0] >= U.from && x[0] <= U.to) { cats[x[1]].sale += x[2]; cats[x[1]].saleVat += x[3]; }
  for (const s of S.values()) s.docs.sort((a, b) => (a.r[U.basis] < b.r[U.basis] ? 1 : a.r[U.basis] > b.r[U.basis] ? -1 : 0));
  return { total, cats, suppliers: [...S.values()] };
}
// share of a part in a total, null when the total is not positive
export const share = (v, t) => t > 0.005 ? v / t * 100 : null;
