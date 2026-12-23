// Demo data of «حركة بضاعة الفروع» (?demo=1): every supplier, item, voucher and value is invented by a random generator (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_branchflow.mjs  -> public/demo/brf_*.json + brd_*.json (password "demo" only: cost data)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildFlow, SHOPS } from './branchflow_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261224;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)], s2 = v => String(Math.round(v * 100) / 100);
const TODAY = '2026-12-10', add = n => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10), FROM = add(395);
const CO = { 1: ['شركة ألف الدوائية', 'شركة باء الدوائية'], 2: ['ماركة ورد', 'ماركة لؤلؤ', 'ماركة نسيم'], 3: ['ماركة سلامة'], 4: ['ماركة نمو', 'ماركة حنان'], 5: ['ماركة طفلي', 'ماركة راحة'] }, VAT = { 1: 0, 2: 15, 3: 15, 4: 0, 5: 15 };
const T = { agents: [['1', 'دواء'], ['2', 'تجميل'], ['3', 'مستلزمات'], ['4', 'حليب'], ['5', 'حفايض']].map(([AgentId, AgentName]) => ({ AgentId, AgentName })),
  branches: [['47', 'صيدلية (فرع 1)'], ['48', 'صيدلية (فرع 2)'], ['21', 'صيدلية (فرع 3)'], ['22', 'صيدلية (فرع 4)'], ['23', 'صيدلية (فرع 5)'], ['49', 'مستودع تجريبي'], ['46', 'مستودع تجريبي 2'], ['44', 'إكسباير تجريبي']].map(([BranchId, BranchName]) => ({ BranchId, BranchName })),
  suppliers: [{ SupplierId: '1', SupplierName: 'مستودع التدريب الطبي' }, { SupplierId: '2', SupplierName: 'شركة النموذج التجارية' }], items: [], manuf: [], history: [], batches: [], buy: [], pret: [], dlv: [], rec: [], dline: [], rline: [], sales: [], salesRet: [] };
const items = [];
for (const a in CO) CO[a].forEach((name, c) => { T.manuf.push({ id: a + c, name }); for (let n = 0; n < 5; n++) { const id = `${a}${c}${n}`, price = ri(12, 140); items.push({ id, price, a, w: .3 + rnd() }); T.items.push({ ItemId: id, ItemCode: '80' + id, ItemNameEn: `${name.replace(/^\S+ /, '')} DEMO ITEM ${n + 1}`, AgentId: a, ManufactureCompanyId: a + c, VATRatio: String(VAT[a]), big_ratio: '1', big_price: s2(price), small_cost: s2(price * .65) }); } });
// a batch per item and quarter, bought by the warehouse
for (const x of items) for (let q = 0; q < 6; q++) { const b = `b${x.id}${q}`, net = x.price * (.55 + rnd() * .15) * 500; T.batches.push({ id: b, no: 'LOT' + ri(1000, 9999), exp: add(-300 + q * 80), price: s2(x.price), ratio: '1' }); T.buy.push({ inv: 'i' + x.id + q, code: String(5000 + T.buy.length), d: add(q * 90 + 5), sup: pick(['1', '2']), br: '49', item: x.id, batch: b, q: '500', bonus: '0', net: s2(net), hnet: s2(net), addd: '0', vat: s2(net * VAT[x.a] / 100) }); }
const batch = (x, back) => `b${x.id}${Math.min(5, Math.floor(back / 90))}`;
const move = (from, to, back, n, lag) => { const id = String(T.dlv.length + 1), done = back - lag >= 0, L = []; T.dlv.push({ id, code: String(70000 + +id), d: add(back), cd: add(back) + ' 11:00', br: from, tobr: to, rcv: done ? 'True' : 'False' });
  for (let i = 0; i < n; i++) { const x = pick(items); L.push({ item: x.id, batch: rnd() < .04 ? '' : batch(x, back), q: String(ri(2, 14)) }); } T.dline.push(...L.map(l => ({ id, ...l }))); if (done) { T.rec.push({ id: 'R' + id, dlv: id, code: id, d: add(back), cd: add(back - lag) + ' 18:00', br: to, frombr: from }); T.rline.push(...L.map(l => ({ id: 'R' + id, ...l }))); } };
SHOPS.forEach((s, j) => { for (let b = 0; b < 390; b++) { if ((b + j) % 3 === 0) move('49', s, b, ri(6, 14), pick([0, 0, 1, 2])); if (rnd() < .14) move(s, pick(SHOPS.filter(x => x !== s)), b, ri(1, 5), pick([0, 1, 1])); if (rnd() < .04) move(s, '49', b, ri(1, 4), 1); if (rnd() < .015) move(s, '44', b, ri(1, 3), 0);
  if (rnd() < .02) { const x = pick(items), net = x.price * .62 * 10; T.buy.push({ inv: 'd' + s + b, code: String(9000 + b), d: add(b), sup: '1', br: s, item: x.id, batch: batch(x, b), q: '10', bonus: '0', net: s2(net), hnet: s2(net), addd: '0', vat: s2(net * VAT[x.a] / 100) }); }
  for (const x of items) if (rnd() < .3 * x.w) { const q = ri(1, 7 - j), net = q * x.price * .92; T.sales.push({ d: add(b), br: s, item: x.id, batch: batch(x, b), q: String(q), net: s2(net), vat: s2(net * VAT[x.a] / 100), cost: s2(q * x.price * .63), unc: '0' }); } } });
// sent and never received: the pending list of «تقارير التحويلات»
for (const [a, b, back] of [['49', '47', 1], ['49', '23', 2], ['47', '48', 2], ['23', '47', 5], ['22', '21', 9], ['48', '49', 12], ['49', '46', 16], ['21', '22', 48], ['47', '44', 95]]) move(a, b, back, ri(2, 8), 999);
const { data, detail } = buildFlow(T, TODAY + ' 18:00', FROM), s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
for (const [pre, obj] of [['brf', data], ['brd', detail]]) {
  const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9 }));
  write(pre + '_p0_0', { part: c });
  write(pre + '_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: [pre + '_p0_0'] }] }), stamp: data.data_time, data_time: data.data_time });
}
console.log('branch goods demo:', data.docs.length, 'vouchers,', detail.it.length, 'items');
