// Demo data of «حصر الرواكد والأوفر ستوك» (?demo=1): every item, supplier, invoice, price and quantity is invented by a random generator (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_stagnant.mjs  -> public/demo/stg_*.json (password "demo" only: cost data)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildStagnant } from './stagnant_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261223;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)];
const TODAY = '2026-12-10', add = n => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10), r2 = v => Math.round(v * 100) / 100;
const SHOPS = ['47', '48', '21', '22', '23'], NAMES = ['الزاهر', 'جعرانة', 'الشرايع', 'العمرة', 'بطحاء'];
const SUP = [['1', 'مؤسسة المثال (تحت التصريف)', 'ت'], ['2', 'شركة العينة التجارية', '60'], ['3', 'مستودع التدريب للأدوية', '90'], ['4', 'شركة النموذج للتجميل', 'ت'], ['5', 'مؤسسة التجربة الطبية', 'م'], ['6', 'مورد تجريبي جديد', '']];
const AG = [['1', 'دواء'], ['2', 'تجميل'], ['3', 'مستلزمات'], ['4', 'حليب'], ['5', 'حفايض']];
const T = { agents: AG.map(([AgentId, AgentName]) => ({ AgentId, AgentName })), branches: SHOPS.map((id, j) => ({ BranchId: id, BranchName: `صيدلية تجريبية ( ${NAMES[j]} )` })),
  suppliers: [...SUP.map(([SupplierId, SupplierName]) => ({ SupplierId, SupplierCode: SupplierId, SupplierName })), { SupplierId: '9', SupplierCode: '9', SupplierName: 'EASY BRAND' }],
  terms: Object.fromEntries(SUP.filter(s => s[2]).map(s => [s[1], s[2]])), types: [], items: [], units: [], batches: [], buy: [], ret: [], in: [], sales: [], returns: [], hsales: [], hreturns: [], moves: [[]], road: [], trips: [], lastSale: [], barcodes: [] };
const KIND = { 1: ['TAB 500 MG 20', 'SYRUP 100 ML', 'CAP 20 MG 30', 'OINTMENT 15 GM'], 2: ['SHAMPOO 400 ML', 'FACE CREAM 50 ML', 'SUN SCREEN SPF50', 'BODY LOTION 250 ML'], 3: ['BANDAGE 10 CM', 'SYRINGE 5 ML', 'GLOVES BOX', 'KNEE SUPPORT L'], 4: ['MILK STAGE 1 400 GM', 'MILK STAGE 2 800 GM'], 5: ['DIAPERS SIZE 3', 'DIAPERS SIZE 5'] };
const BRAND = ['DEMO LURA', 'DEMO NEVA', 'DEMO SOLE', 'DEMO MIRA', 'DEMO FLORA', 'DEMO ZENO'];
let inv = 1000, bid = 1;
for (let n = 0; n < 260; n++) {
  const id = String(500 + n), a = pick(['1', '1', '1', '2', '2', '2', '3', '3', '4', '5']), pub = ri(8, 160), vat = a === '1' ? '0' : '15', disc = ri(12, 50) / 100, mode = rnd();
  T.items.push({ ItemId: id, ItemCode: String(7100000 + n * 13), ItemName: '', ItemNameEn: `${pick(BRAND)} ${pick(KIND[a])} ${n + 1}`, AgentId: a, VATRatio: vat, big_ratio: '1', big_price: String(pub), small_price: String(pub), big_cost: String(r2(pub * .7)), small_cost: String(r2(pub * .7)) });
  T.units.push({ ItemUnitId: id, UnitRatio: '1' }); T.barcodes.push({ item: id, bc: '6289' + String(200000000 + n * 73) });
  // mode: < .30 dead everywhere, < .55 dead in some branches and still bought, < .85 sells with too much stock, else a new item
  const lots = mode < .30 ? [-ri(200, 420)] : mode < .55 ? [-ri(20, 120), -ri(220, 400)] : mode < .85 ? [-ri(40, 200), -ri(210, 380)] : [-ri(5, 150)];
  const dead = new Set(SHOPS.filter(() => rnd() < .45)); if (mode < .55 && !dead.size) dead.add('22');
  lots.forEach((d, k) => {
    const b = 'b' + bid++, own = rnd() < .04, first = String(ri(1, 6)), buys = own ? [['9', d]] : rnd() < .35 ? [[first, d], [String(ri(1, 6)), d - ri(5, 30)]] : [[first, d]];
    const total = ri(20, 60);
    for (const [sup, dd] of buys) { const q = Math.ceil(total / buys.length), gross = pub * q, net = own ? 0 : gross * (1 - disc); T.buy.push({ inv: String(inv), code: String(inv), supinv: String(ri(10000, 99999)), d: add(dd), sup, br: '49', item: id, batch: b, q: String(q), bonus: rnd() < .15 ? '2' : '0', gross: String(gross), net: String(r2(net)), hnet: '1', addd: '0' }); inv++; }
    if (rnd() < .1) T.ret.push({ sup: buys[0][0], item: id, batch: b, q: '1', d: add(-ri(1, 30)) });
    const exp = add(rnd() < .12 ? ri(-20, 150) : ri(200, 900)), no = String.fromCharCode(65 + ri(0, 25)) + ri(1000, 99999);
    for (const br of SHOPS) {
      if (rnd() < .25) continue; if (k === 0 && lots.length > 1 && dead.has(br)) continue;
      T.batches.push({ BranchId: br, ItemId: id, BatchId: b, BatchNo: no, ExpiryDate: exp, Balance: String(ri(1, mode < .85 && mode >= .55 ? 14 : 5)), batch_price: String(pub), batch_unit: id });
      T.in.push({ br, item: id, batch: b, first_d: add(d + 2), last_d: add(d + 2), q: '5' });
    }
    if (rnd() < .2) T.batches.push({ BranchId: '49', ItemId: id, BatchId: b, BatchNo: no, ExpiryDate: exp, Balance: String(ri(2, 12)), batch_price: String(pub), batch_unit: id });
  });
  for (const br of SHOPS) {
    if (mode < .30) { if (rnd() < .3) T.lastSale.push({ BranchId: br, ItemId: id, last_sale_ever: add(-ri(370, 500)) }); continue; }
    if (mode >= .85 && rnd() < .7) continue; if (mode < .55 && dead.has(br)) continue;
    for (let s = 0, m = ri(2, 16); s < m; s++) T.sales.push({ BranchId: br, ItemId: id, d: add(-ri(1, Math.min(170, -lots[lots.length - 1] - 3))), q: '1' });
  }
}
// older sales, and movements that end at today's stock: what came in by the invoices, what the pharmacies sold, and the opening stock that closes the gap
for (const it of T.items) {
  const id = it.ItemId, B = T.buy.filter(r => r.item === id);
  if (T.sales.some(r => r.ItemId === id)) for (let k = 0, m = ri(4, 30); k < m; k++) { const d = add(-ri(175, 540)); (d <= add(-365) ? T.hsales : T.sales).push({ BranchId: pick(SHOPS), ItemId: id, d, q: String(ri(1, 2)) }); }
  const S = [...T.sales, ...T.hsales].filter(r => r.ItemId === id), now = T.batches.filter(r => r.ItemId === id).reduce((t, r) => t + +r.Balance, 0);
  let sum = 0; for (const r of B) { const q = +r.q + +r.bonus; sum += q; T.moves[0].push({ br: '49', item: id, d: r.d, net: String(q) }); } for (const r of S) { sum -= +r.q; T.moves[0].push({ br: r.BranchId, item: id, d: r.d, net: String(-r.q) }); }
  T.moves[0].push({ br: '49', item: id, d: add(-560), net: String(now - sum) });
}
// some transfers on the road, a few of them old
T.batches.filter((_, k) => k % 23 === 0).forEach((b, k) => { const to = SHOPS.filter(x => x !== b.BranchId)[k % 4]; const sent = add(k % 9 === 0 ? -48 : -(1 + k % 6)), q = String(1 + k % 3); T.trips.push({ d: sent, rd: '', sent, rec: '', fr: b.BranchId, tobr: to, item: b.ItemId, q }); T.road.push({ code: String(9000 + (k >> 1)), sent, fr: b.BranchId, tobr: to, ItemId: b.ItemId, BatchId: b.BatchId, BatchNo: b.BatchNo, ExpiryDate: b.ExpiryDate, q, batch_price: b.batch_price, batch_unit: b.batch_unit }); });
const data = buildStagnant(T, TODAY + ' 18:00');
const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(data)), { level: 9 }));
write('stg_p0_0', { part: c });
write('stg_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: ['stg_p0_0'] }] }), stamp: data.data_time, data_time: data.data_time });
console.log('stagnant demo:', data.items.length, 'items');
