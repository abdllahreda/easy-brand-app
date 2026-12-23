// «حركة بضاعة الفروع»: turns the READ-ONLY ICP exports into the data the screen shows (shape described in public/branchflow-calc.js).
// Shared by the management PC (branchflow_app.mjs keeps a copy of this file next to it) and the demo (make_demo_branchflow.mjs). No files, no network here.
import { buildDetail, CATS } from './purreport_build.mjs';
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100, h = v => Math.round(v * 100), ds = v => String(v || '').slice(0, 10);
export const SHOPS = ['47', '48', '21', '22', '23'], WH = ['49', '46', '42'], DMG = ['43', '44'];   // pharmacies (order of the other screens), warehouses, damaged / expired stores
const OWN = /^\s*easy\s*brand/i;                    // ICP enters opening stock as an "invoice" from the company itself: not a purchase
const BONUS_DAYS = 45, OTHER = 'بدون تصنيف', NAME = { 'دواء': 'أدوية' };
const day = d => Math.round(Date.parse(ds(d) + 'T00:00:00Z') / 864e5);
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const a = m.get(r[key]); if (a) a.push(r); else m.set(r[key], [r]); } return m; };

// cost of ONE smallest unit of a batch, before VAT, from the purchase invoices it came in on: after the line and invoice discounts, and the free
// goods share the cost of the nearest paid invoice of the same supplier. A batch with no invoice takes the item's latest paid cost (est = 1).
export function batchCosts(T) {
  const own = new Set(T.suppliers.filter(r => OWN.test(r.SupplierName)).map(r => r.SupplierId)), IT = new Map(T.items.map(r => [r.ItemId, r])), batch = new Map(), last = new Map();
  for (const [i, rows] of group(T.buy.filter(r => !own.has(r.sup)), 'item')) {
    const it = IT.get(i) || {}, u = Math.max(1, Math.trunc(f(it.big_ratio)) || 1), pub = f(it.big_price);
    const slip = c => u > 1 && pub > 0 && c > pub * 1.8 && c / u <= pub * 1.2;      // boxes typed in ICP as single tablets: one tablet "costs" a whole box
    const all = rows.map(r => ({ b: r.batch, d: day(r.d), sup: r.sup, q: f(r.q) + f(r.bonus), net: f(r.net) * (f(r.hnet) > 0 ? 1 - Math.min(1, f(r.addd) / f(r.hnet)) : 1) })).filter(r => r.q > 0);
    for (const r of all) if (slip(r.net / r.q * u)) r.q *= u;
    const paid = all.filter(r => r.net > 0.005).sort((a, b) => b.d - a.d); if (!paid.length) continue;
    for (const p of paid) p.xq = p.q;
    const free = all.filter(r => r.net <= 0.005);
    for (const r of free) { r.p = paid.filter(p => p.sup === r.sup && Math.abs(p.d - r.d) <= BONUS_DAYS).sort((x, y) => Math.abs(x.d - r.d) - Math.abs(y.d - r.d))[0]; if (r.p) r.p.xq += r.q; }
    for (const p of paid) p.c = p.net / p.xq;
    last.set(i, paid[0].c);
    const m = new Map();
    for (const r of [...paid, ...free]) { if (!r.b) continue; const o = m.get(r.b) || [0, 0, 1], c = r.c ?? (r.p ? r.p.c : paid[0].c); o[0] += c * r.q; o[1] += r.q; if (r.c != null || r.p) o[2] = 0; m.set(r.b, o); }
    for (const [b, o] of m) batch.set(i + '|' + b, [o[0] / o[1], o[2]]);
  }
  return (item, b) => {
    const x = b && batch.get(item + '|' + b); if (x) return x;
    if (last.has(item)) return [last.get(item), 1];
    const it = IT.get(item) || {}; return [f(it.small_cost), 1];
  };
}

// public price of ONE smallest unit, before VAT and before offers: the batch's own price in ICP, else the price on its purchase invoice, else the item card
export function publicPrices(T) {
  const IT = new Map(T.items.map(r => [r.ItemId, r])), U = i => Math.max(1, Math.trunc(f((IT.get(i) || {}).big_ratio)) || 1), card = i => f((IT.get(i) || {}).big_price) / U(i) || f((IT.get(i) || {}).small_price);
  const fix = (i, p) => { const c = card(i), u = U(i); return u > 1 && c > 0 && p > c * u * .55 ? p / u : p; };            // a box price typed on a single tablet
  const own = new Map(T.batches.filter(r => f(r.price) > 0).map(r => [r.id, f(r.price) / (f(r.ratio) || 1)])), inv = new Map();
  for (const r of T.buy) if (r.batch && f(r.q) > 0 && f(r.gross) > 0) { const k = r.item + '|' + r.batch, o = inv.get(k); if (!o || o[0] < r.d) inv.set(k, [r.d, f(r.gross) / f(r.q)]); }
  return (item, b) => { const p = own.get(b) || (inv.get(item + '|' + b) || [])[1]; return p ? fix(item, p) : card(item); };
}

// T = the export tables as arrays of row objects -> { data, detail }
export function buildFlow(T, dataTime, from) {
  const agent = new Map(T.agents.map(r => { const n = r.AgentName.trim(); return [r.AgentId, NAME[n] || n]; })), IT = new Map(T.items.map(r => [r.ItemId, r]));
  const cats = [...CATS], cat = item => { const n = agent.get((IT.get(item) || {}).AgentId) || OTHER; let i = cats.indexOf(n); if (i < 0) i = cats.push(n) - 1; return i; };
  const place = n => (n.includes('(') && !/م\.\s*س/.test(n) ? n.slice(n.lastIndexOf('(') + 1) : n.replace(/\(.*$/, '')).replace(/[\s)]+$/, '').trim();
  const places = Object.fromEntries(T.branches.map(r => [r.BranchId, place(r.BranchName)])), names = new Map(T.suppliers.map(r => [r.SupplierId, r.SupplierName.trim()])), sup = {};
  const cost = batchCosts(T), price = publicPrices(T), rate = item => f((IT.get(item) || {}).VATRatio) / 100, shop = new Set(SHOPS);
  const B = new Map(T.batches.map(r => [r.id, r])), bl = [], bi = new Map(), ids = [], ix = new Map();
  const item = i => { if (!ix.has(i)) ix.set(i, ids.push(i) - 1); return ix.get(i); };
  const bat = b => { if (!b) return -1; if (!bi.has(b)) { const r = B.get(b) || {}; bi.set(b, bl.push([String(r.no || '').trim(), ds(r.exp)]) - 1); } return bi.get(b); };
  const docs = [], lines = {};
  const push = (id, code, sent, rec, a, b, s, ls) => {     // ls: [[item, batch, pieces, cost, vat, est]]; the public value is added here for all of them
    const m = new Map();
    ls = ls.map(l => { const p = price(l[0], l[1]) * l[2]; return [...l, p, p * rate(l[0])]; });
    for (const [i, , , c, v, e, p, pv] of ls) { const k = cat(i), o = m.get(k) || [k, 0, 0, 0, 0, 0, 0]; o[1]++; o[2] += c; o[3] += v; if (e) o[4] += c; o[5] += p; o[6] += pv; m.set(k, o); }
    if (!m.size) return;
    docs.push([id, String(code), sent, rec, a, b, s, [...m.values()].map(o => o.map(r2))]);
    lines[id] = ls.map(([i, b2, q, c, v, e, p, pv]) => [item(i), bat(b2), r2(q), h(c), h(v), e, h(p), h(pv)]);
  };
  const byCost = rows => rows.filter(r => f(r.q) > 0).map(r => { const [c, e] = cost(r.item, r.batch), v = c * f(r.q); return [r.item, r.batch, f(r.q), v, v * rate(r.item), e]; });

  // transfers: counted on the day the receiving place entered the receipt, on both sides; sent and not received yet = rec ''. Between the warehouses too («تقارير التحويلات»)
  const RL = group(T.rline, 'id'), DL = group(T.dline, 'id'), R = group(T.rec.filter(r => r.dlv), 'dlv'), D = new Map(T.dlv.map(r => [r.id, r]));
  for (const d of T.dlv) {
    const got = R.get(d.id) || [], done = got.length > 0 || /^(true|1)$/i.test(d.rcv), sent = ds(d.cd || d.d);
    if (!got.length) { const rec = done ? sent : ''; if (!rec || rec >= from) push('t' + d.id, d.code, sent, rec, d.br, d.tobr, '', byCost(DL.get(d.id) || [])); continue; }
    got.forEach((r, n) => { const rec = ds(r.cd || r.d); if (rec >= from) push('t' + d.id + (n ? '_' + n : ''), d.code, sent, rec, d.br, d.tobr, '', byCost(RL.get(r.id) || [])); });
  }
  for (const r of T.rec) if (!D.has(r.dlv)) { const rec = ds(r.cd || r.d); if (rec >= from) push('c' + r.id, r.code, rec, rec, r.frombr, r.br, '', byCost(RL.get(r.id) || [])); }
  // supplier invoices and returns entered in the name of a pharmacy, at the invoice's own value
  for (const [rows, k] of [[T.buy, 'p'], [T.pret, 'r']]) for (const [id, ls] of group(rows.filter(r => shop.has(r.br) && ds(r.d) >= from), 'inv')) {
    const x = ls[0], n = names.get(x.sup) || 'مورد ' + x.sup; if (OWN.test(n)) continue;
    sup[x.sup] = n; const k2 = f(x.hnet) > 0 ? 1 - Math.min(1, f(x.addd) / f(x.hnet)) : 1, d = ds(x.d);
    push(k + id, x.code, d, d, k === 'p' ? '' : x.br, k === 'p' ? x.br : '', x.sup, ls.map(l => [l.item, l.batch, f(l.q) + f(l.bonus), f(l.net) * k2, f(l.vat), 0]));
  }
  docs.sort((a, b) => { const x = a[3] || '9999', y = b[3] || '9999'; return x < y ? 1 : x > y ? -1 : a[2] < b[2] ? 1 : -1; });

  // sales after customers' returns. sold = the sold pieces at the purchase cost of their own batch: the figure goods in can be compared with
  const d0 = day(from), S = new Map(), I = new Map();
  for (const [rows, sign] of [[T.sales, 1], [T.salesRet, -1]]) for (const r of rows) {
    if (!shop.has(r.br) || r.d < from) continue;
    const j = SHOPS.indexOf(r.br), n = day(r.d) - d0, q = sign * f(r.q), sold = cost(r.item, r.batch)[0] * q, pub = price(r.item, r.batch) * q, v = [q, sign * f(r.net), sign * f(r.vat), sign * f(r.cost), sign * f(r.unc), sold, sold * rate(r.item), pub, pub * rate(r.item)];
    const a = j + '|' + n + '|' + cat(r.item), b = j + '|' + item(r.item) + '|' + n, x = S.get(a) || Array(9).fill(0), y = I.get(b) || Array(9).fill(0);
    for (let t = 0; t < 9; t++) { x[t] += v[t]; y[t] += v[t]; } S.set(a, x); I.set(b, y);
  }
  const sales = SHOPS.map(() => []), isales = SHOPS.map(() => ({}));
  for (const [k, v] of S) { const [j, n, c] = k.split('|').map(Number); sales[j].push([n, c, ...v.slice(1).map(r2)]); }
  for (const [k, v] of I) { const [j, i, n] = k.split('|').map(Number); (isales[j][i] ||= []).push(n, r2(v[0]), ...v.slice(1).map(h)); }

  // names, companies and brands: exactly the rules of the purchases report
  if (!cats.includes(OTHER)) cats.push(OTHER);
  const zero = ids.map(i => ({ d: from, item: i, q: '0', net: '0', vat: '0', cost: '0', unc: '0' }));
  const X = buildDetail({ ...T, invoices: [], returns: [], lines: [], retLines: [], itemSales: zero, itemReturns: [] }, { data_time: dataTime, cats, ded: [], comp: [], back: [] }, from);
  const base = { data_time: dataTime, from, pub: 1 };
  return { data: { ...base, cats, places, shops: SHOPS, wh: WH, dmg: DMG, sup, docs, sales }, detail: { ...base, it: X.it.map(t => t.slice(0, 6)), co: X.co, bl, lines, sales: isales } };
}
