// Demo data of «مراجعة التسعير» (?demo=1): every item, supplier, price and quantity is invented by a random generator (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_pricing.mjs  -> public/demo/prc_*.json (password "demo" only: cost data)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildPricing } from './pricing_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261222;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)];
const TODAY = '2026-12-10', add = n => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10), r2 = v => Math.round(v * 100) / 100;
const SHOPS = ['47', '48', '21', '22', '23'], NAMES = ['الزاهر', 'جعرانة', 'الشرايع', 'العمرة', 'بطحاء'];
const T = { agents: [{ AgentId: '2', AgentName: 'تجميل' }], branches: SHOPS.map((id, j) => ({ BranchId: id, BranchName: `صيدلية تجريبية ( ${NAMES[j]} )` })),
  suppliers: [['1', 'مؤسسة المثال للتجميل'], ['2', 'شركة العينة التجارية'], ['3', 'مستودع التدريب']].map(([SupplierId, SupplierName]) => ({ SupplierId, SupplierName })),
  items: [], units: [], batches: [], purchases: [], sales: [], policy: [], promos: [], promoBranches: [], barcodes: [] };
const KIND = ['SHAMPOO 400 ML', 'FACE CREAM 50 ML', 'BODY LOTION 250 ML', 'SUN SCREEN SPF50', 'LIP BALM', 'HAIR OIL 100 ML', 'FACE WASH 200 ML', 'DEO SPRAY'], BRAND = ['DEMO LURA', 'DEMO NEVA', 'DEMO SOLE', 'DEMO MIRA', 'DEMO FLORA'];
for (let n = 0; n < 160; n++) {
  const id = String(500 + n), pub = ri(12, 160), vat = rnd() < .96 ? '15' : '0';
  T.items.push({ ItemId: id, ItemCode: String(7000000 + n * 11), ItemName: '', ItemNameEn: `${pick(BRAND)} ${pick(KIND)} ${n + 1}`, AgentId: '2', VATRatio: vat, big_ratio: '1', big_price: String(pub), small_price: String(pub) });
  T.units.push({ ItemUnitId: id, UnitRatio: '1' }); T.barcodes.push({ item: id, bc: '6289' + String(100000000 + n * 73) });
  const disc = rnd() < .07 ? ri(2, 12) / 100 : ri(22, 58) / 100, k = rnd() < .06 ? 0 : ri(1, 4), sup = String(ri(1, 3)); let d = -ri(5, 70);
  for (let j = 0; j < k; j++) {
    const q = ri(3, 24), u = pub * (1 - disc) * (1 - j * (rnd() < .3 ? .07 : .01)), base = { item: id, sup, d: add(d), vr: '15', pub: String(pub) };
    T.purchases.push({ ...base, code: String(900 + n * 5 + j), gross: String(r2(pub * q)), disc: String(r2((pub - u) * q)), paid: String(q), free: '0' });
    if (rnd() < .12) T.purchases.push({ ...base, code: String(4000 + n), gross: String(pub * 2), disc: String(pub * 2), paid: '0', free: '2' });
    d -= ri(25, 90);
  }
  const slow = rnd() < .25;
  const promo = rnd() < .28 ? pick([10, 15, 20, 30]) : 0, tq = rnd() < .15 ? 2 : 1;
  if (promo) { T.promos.push({ promo: 'p' + n, ItemId: id, start_d: '2026-12-01', end_d: '2026-12-31', slogan: `عرض تجريبي ${promo}%`, notes: '', tqty: String(tq), disc: String(promo), price: '0' }); for (const b of SHOPS) T.promoBranches.push({ promo: 'p' + n, BranchId: b }); }
  SHOPS.forEach((b, j) => {
    if (rnd() < .25 && j) return;
    T.batches.push({ BranchId: b, ItemId: id, BatchNo: 'D' + ri(1000, 9999), ExpiryDate: add(ri(90, 900)), Balance: String(ri(1, 9)), batch_price: String(rnd() < .02 ? pub + 5 : pub), batch_unit: id });
    if (!slow && rnd() < .8) { const q = ri(1, 25); T.sales.push({ br: b, item: id, q: String(q), q30: String(Math.round(q / 3)), gross: String(pub * q), disc: String(pub * q * promo / 100) }); }
  });
}
const data = buildPricing(T, TODAY + ' 18:00');
const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(data)), { level: 9 }));
write('prc_p0_0', { part: c });
write('prc_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: ['prc_p0_0'] }] }), stamp: data.data_time, data_time: data.data_time });
console.log('pricing demo:', data.items.length, 'items');
