// Demo data of «الترسية» (?demo=1): invented purchase invoices of several suppliers for the invented items of the demo count (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_award.mjs -> public/demo/awp_*.json (password "demo" only: cost data)
// The real page reads dash/pud_* + the supplier names of pur_*; their demo items are other items, so the demo has one document of the same shape.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000, r2 = v => Math.round(v * 100) / 100;
let seed = 20261228;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const rd = id => JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'))).fields, b64 = s => Buffer.from(s, 'base64');
const e = JSON.parse(rd('cnt_index').vault.stringValue).entries[0], t = b64(e.parts.map(p => rd(p).part.stringValue).join('')), d = crypto.createDecipheriv('aes-256-gcm', crypto.pbkdf2Sync('demo', b64(e.s), ITER, 32, 'sha256'), b64(e.i));
d.setAuthTag(t.subarray(-16));
const C = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(t.subarray(0, -16)), d.final()]))), last = Math.round((Date.parse(C.to) - Date.parse(C.from)) / 864e5), day = n => new Date(Date.parse(C.from) + n * 864e5).toISOString().slice(0, 10);
const NAMES = ['شركة المثال للأدوية', 'مستودع التدريب الطبي', 'مؤسسة العينة', 'شركة النموذج التجارية', 'شركة التجربة', 'مستودع العرض', 'مؤسسة الاختبار'];
const P = { data_time: C.data_time, from: C.from, it: [], inv: [], sales: [], sup: Object.fromEntries(NAMES.map((n, i) => [i + 1, n])) };
C.items.forEach((x, i) => {
  const box = i % 7 === 3 ? 2 : 1, price = x[4], cost = x[5], vat = (x[10] || 0) / 100, s = new Map();
  P.it.push([x[0], x[1]]);
  for (let k = 0; k < C.mv[i].length; k += 5) { const [n, , so, re] = C.mv[i].slice(k, k + 5); if (so - re) s.set(n, (s.get(n) || 0) + (so - re) * box); }
  P.sales.push([...s].flatMap(([n, q]) => [n, q, 0, 0]));
  if (i % 17 === 5) return;                                  // never bought: the manager has to find a supplier
  const buy = (sup, n, q, free, unit) => P.inv.push([day(Math.min(last, n)), '', String(sup), String(5000 + P.inv.length), [[i, (q + free) * box, r2((q + free) * price), r2((q + free) * price - q * unit), r2(q * unit * vat), r2(free * price)]]]);
  const many = 1 + Math.floor(rnd() * 4), first = Math.floor(rnd() * NAMES.length);
  for (let k = 0; k < many; k++) { const sup = (first + k * 2) % NAMES.length + 1, unit = cost * (.94 + rnd() * .16); for (let m = 1 + Math.floor(rnd() * 3); m; m--) { const q = 12 + Math.floor(rnd() * 60); buy(sup, last - Math.floor(rnd() * (rnd() < .8 ? 170 : 330)), q, rnd() < .25 ? Math.ceil(q / 6) : 0, unit * (.98 + rnd() * .05)); } }
  if (i % 23 === 7) buy((first + 1) % NAMES.length + 1, last - 40, 2, 0, cost * .4);   // a remnant bought once at an odd price: shows the warning
});
const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(P)), { level: 9 }));
write('awp_p0_0', { part: c });
write('awp_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: ['awp_p0_0'] }] }), stamp: C.data_time, data_time: C.data_time });
console.log('award demo:', P.it.length, 'items,', P.inv.length, 'invoices,', Math.round(c.length / 1024), 'KB');
