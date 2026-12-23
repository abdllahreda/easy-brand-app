// Demo data of «تقرير المشتريات» (?demo=1): every supplier, invoice and value is invented by a random generator (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_purreport.mjs  -> public/demo/pur_*.json (password "demo" only: cost data)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildReport } from './purreport_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261223;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)];
const TODAY = '2026-12-10', add = n => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10), s2 = v => String(Math.round(v * 100) / 100);
// supplier, its categories (ICP agent ids), usual discount %
const SUP = [['شركة المثال للأدوية', ['1', '1', '3'], 22], ['مستودع التدريب الطبي', ['1'], 18], ['مؤسسة العينة للتجميل', ['2'], 46], ['شركة النموذج التجارية', ['2', '3'], 52], ['شركة التجربة للحليب', ['4'], 12], ['مصنع العرض للحفايض', ['5'], 25], ['مؤسسة الاختبار للمستلزمات', ['3'], 40], ['شركة الافتراض للعناية', ['2', '5'], 38]];
const SHARE = { 1: 5200, 2: 3600, 3: 900, 4: 1500, 5: 1200 }, VAT = { 1: 0, 2: .15, 3: .15, 4: 0, 5: .15 };
const T = { agents: [['1', 'دواء'], ['2', 'تجميل'], ['3', 'مستلزمات'], ['4', 'حليب'], ['5', 'حفايض']].map(([AgentId, AgentName]) => ({ AgentId, AgentName })), branches: [{ BranchId: '49', BranchName: 'مستودع تجريبي' }],
  suppliers: [...SUP.map((s, i) => ({ SupplierId: String(i + 1), SupplierName: s[0] })), { SupplierId: '99', SupplierName: 'EASY BRAND' }], invoices: [], invoiceCats: [], returns: [], returnCats: [], sales: [], salesReturns: [] };
const doc = (heads, cats, id, k, back, free) => {
  const [, ag, disc] = SUP[k]; let gross = 0, dis = 0, vat = 0;
  for (const a of new Set(ag)) { const g = ri(300, heads === T.returns ? 1500 : 9000), d = free ? g : g * (disc + ri(-6, 6)) / 100, v = (g - d) * VAT[a]; gross += g; dis += d; vat += v; cats.push({ id, agent: a, n: String(ri(2, 30)), bonus: '0', gross: s2(g), disc: s2(d), vat: s2(v), free: s2(free ? g : 0) }); }
  heads.push({ id, code: id.replace(/\D/g, ''), supinv: String(ri(10000, 99999)), d: add(back), cd: add(Math.max(0, back - pick([0, 0, 1, 2]))) + ' 12:00', sup: String(k + 1), br: '49', gross: s2(gross), disc: s2(dis), addd: '0', net: s2(gross - dis), vat: s2(vat), total: s2(gross - dis + vat) });
};
for (let b = 0, n = 1000; b < 400; b++) {
  if (rnd() < .55) doc(T.invoices, T.invoiceCats, 'i' + n++, ri(0, SUP.length - 1), b, rnd() < .08);
  if (rnd() < .12) doc(T.returns, T.returnCats, 'r' + n++, ri(0, SUP.length - 1), b, false);
  for (const a in SHARE) { const v = SHARE[a] * (.7 + rnd() * .6); T.sales.push({ d: add(b), br: '47', agent: a, net: s2(v), vat: s2(v * VAT[a]) }); if (rnd() < .2) T.salesReturns.push({ d: add(b), br: '47', agent: a, net: s2(v * .05), vat: s2(v * .05 * VAT[a]) }); }
}
const data = buildReport(T, TODAY + ' 18:00');
const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(data)), { level: 9 }));
write('pur_p0_0', { part: c });
write('pur_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: ['pur_p0_0'] }] }), stamp: data.data_time, data_time: data.data_time });
console.log('purchases report demo:', data.inv.length, 'invoices,', data.ret.length, 'returns');
