// Demo data of «تقرير المشتريات» (?demo=1): every supplier, invoice and value is invented by a random generator (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_purreport.mjs  -> public/demo/pur_*.json (password "demo" only: cost data)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildReport, buildDetail } from './purreport_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261223;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)];
const TODAY = '2026-12-10', add = n => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10), s2 = v => String(Math.round(v * 100) / 100);
// supplier, its categories (ICP agent ids), usual discount %
const SUP = [['شركة المثال للأدوية', ['1', '1', '3'], 22], ['مستودع التدريب الطبي', ['1'], 18], ['مؤسسة العينة للتجميل', ['2'], 46], ['شركة النموذج التجارية', ['2', '3'], 52], ['شركة التجربة للحليب', ['4'], 12], ['مصنع العرض للحفايض', ['5'], 25], ['مؤسسة الاختبار للمستلزمات', ['3'], 40], ['شركة الافتراض للعناية', ['2', '5'], 38]];
const SHARE = { 1: 5200, 2: 3600, 3: 900, 4: 1500, 5: 1200 }, VAT = { 1: 0, 2: .15, 3: .15, 4: 0, 5: .15 };
const T = { agents: [['1', 'دواء'], ['2', 'تجميل'], ['3', 'مستلزمات'], ['4', 'حليب'], ['5', 'حفايض']].map(([AgentId, AgentName]) => ({ AgentId, AgentName })), branches: [{ BranchId: '49', BranchName: 'مستودع تجريبي' }],
  suppliers: [...SUP.map((s, i) => ({ SupplierId: String(i + 1), SupplierName: s[0] })), { SupplierId: '99', SupplierName: 'EASY BRAND' }], invoices: [], invoiceCats: [], returns: [], returnCats: [], sales: [], salesReturns: [], ded: [], batchBuy: [], batchSales: [], batchReturns: [] };
const doc = (heads, cats, id, k, back, free) => {
  const [, ag, disc] = SUP[k]; let gross = 0, dis = 0, vat = 0;
  for (const a of new Set(ag)) { const g = ri(300, heads === T.returns ? 1500 : 9000), d = free ? g : g * (disc + ri(-6, 6)) / 100, v = (g - d) * VAT[a]; gross += g; dis += d; vat += v; cats.push({ id, agent: a, n: String(ri(2, 30)), bonus: '0', gross: s2(g), disc: s2(d), vat: s2(v), free: s2(free ? g : 0) }); }
  heads.push({ id, code: id.replace(/\D/g, ''), supinv: String(ri(10000, 99999)), d: add(back), cd: add(Math.max(0, back - pick([0, 0, 1, 2]))) + ' 12:00', sup: String(k + 1), br: '49', gross: s2(gross), disc: s2(dis), addd: '0', net: s2(gross - dis), vat: s2(vat), total: s2(gross - dis + vat) });
};
const COST = { 1: .72, 2: .64, 3: .6, 4: .86, 5: .8 };   // invented
for (let b = 0, n = 1000; b < 400; b++) {
  if (rnd() < .55) doc(T.invoices, T.invoiceCats, 'i' + n++, ri(0, SUP.length - 1), b, rnd() < .08);
  if (rnd() < .12) doc(T.returns, T.returnCats, 'r' + n++, ri(0, SUP.length - 1), b, false);
  for (const a in SHARE) { const v = SHARE[a] / 3 * (.7 + rnd() * .6); T.sales.push({ d: add(b), br: '47', agent: a, net: s2(v), vat: s2(v * VAT[a]), cost: s2(v * COST[a]), unc: '0' }); if (rnd() < .2) T.salesReturns.push({ d: add(b), br: '47', agent: a, net: s2(v * .05), vat: s2(v * .05 * VAT[a]), cost: s2(v * .05 * COST[a]), unc: '0' }); }
}
// invented deductions, and sales by batch: a batch belongs to one supplier, to two (split by pieces) or to no purchase invoice
[['n', 40, 1, 420, 'خصم سداد 5%'], ['p', 20, 3, 650, 'خصم تحفيز'], ['p', 9, 5, 300, 'خصم سداد'], ['p', 6, 2, 5000, 'تسوية الحساب']].forEach(([k, back, sup, amt, txt], i) => T.ded.push({ k, code: String(70 + i), d: add(back), sup: String(sup), amt: s2(amt), txt }));
for (const a in SHARE) for (let n = 0; n < 6; n++) { const own = SUP.map((x, i) => x[1].includes(a) ? i + 1 : 0).filter(Boolean); if (n < 5) T.batchBuy.push({ b: a + n, sup: String(own[n % own.length]), q: '60' }); if (n === 2 && own.length > 1) T.batchBuy.push({ b: a + n, sup: String(own[(n + 1) % own.length]), q: '40' }); }
for (const r of T.sales) for (let n = 0; n < 6; n++) { const w = [.3, .25, .2, .1, .1, .05][n]; T.batchSales.push({ d: r.d, b: r.agent + n, agent: r.agent, net: s2(r.net * w), vat: s2(r.vat * w), cost: s2(r.cost * w), unc: '0' }); }
for (const r of T.salesReturns) T.batchReturns.push({ ...r, b: r.agent + '0' });
T.invoices.filter(h => +h.net < .01).slice(0, 3).forEach(h => { h.rem = 'تعويض عن العروض المباعة'; });
const data = buildReport(T, TODAY + ' 18:00');
// the detail: invented companies and items; an invoice's value in a category is split over its items
const CO = { 1: ['شركة ألف الدوائية', 'شركة باء الدوائية', 'شركة جيم الدوائية'], 2: ['ماركة ورد', 'ماركة لؤلؤ', 'ماركة نسيم'], 3: ['ماركة سلامة', 'ماركة عناية'], 4: ['ماركة نمو', 'ماركة حنان'], 5: ['ماركة طفلي', 'ماركة راحة', 'ماركة نونو'] };
const FROM = add(395), X = { ...T, items: [], manuf: [], history: [], lines: [], retLines: [], itemSales: [], itemReturns: [] }, byA = {};
for (const a in CO) CO[a].forEach((name, c) => { const m = a + c; X.manuf.push({ id: m, name }); for (let n = 0; n < 5; n++) { const ItemId = `${a}${c}${n}`, price = ri(12, 140); X.items.push({ ItemId, ItemCode: '80' + ItemId, ItemNameEn: `${name.replace(/^\S+ /, '')} DEMO ITEM ${n + 1}`, AgentId: a, ManufactureCompanyId: m, small_cost: s2(price * .65) }); (byA[a] ||= []).push({ ItemId, price, w: .3 + rnd() }); } });
for (const [cats, out] of [[T.invoiceCats, X.lines], [T.returnCats, X.retLines]]) for (const c of cats) { const its = [pick(byA[c.agent]), pick(byA[c.agent])].filter((x, i, l) => l.indexOf(x) === i); for (const i of its) out.push({ id: c.id, item: i.ItemId, q: String(Math.max(1, Math.round(+c.gross / its.length / i.price))), bq: '0', gross: s2(c.gross / its.length), disc: s2(c.disc / its.length), vat: s2(c.vat / its.length), bonus: '0' }); }
for (const s of T.sales) { const w = byA[s.agent].reduce((t, i) => t + i.w, 0); for (const i of byA[s.agent]) { const v = s.net * i.w / w; X.itemSales.push({ d: s.d, item: i.ItemId, q: s2(v / i.price), net: s2(v), vat: s2(v * VAT[s.agent]), cost: s2(v * COST[s.agent]), unc: '0' }); } }
const detail = buildDetail(X, data, FROM);
const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
for (const [pre, obj] of [['pur', data], ['pud', detail]]) {
  const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9 }));
  write(pre + '_p0_0', { part: c });
  write(pre + '_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: [pre + '_p0_0'] }] }), stamp: data.data_time, data_time: data.data_time });
}
console.log('purchases report demo:', data.inv.length, 'invoices,', data.ret.length, 'returns,', detail.it.length, 'items');
