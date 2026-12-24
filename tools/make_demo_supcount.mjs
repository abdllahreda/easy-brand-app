// Demo data of «جرد الموردين» (?demo=1): the invented items of the demo count (cnt_*), split over invented batches and suppliers (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_supcount.mjs  -> public/demo/cns_*.json (password "demo" only)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildSup } from './supcount_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261225;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)];
const rd = id => JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'))).fields, b64 = s => Buffer.from(s, 'base64');
const open = (key, iv, c) => { const b = b64(c), d = crypto.createDecipheriv('aes-256-gcm', key, b64(iv)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(0, -16)), d.final()]); };
const e = JSON.parse(rd('cnt_index').vault.stringValue).entries[0];
const C = JSON.parse(zlib.gunzipSync(open(crypto.pbkdf2Sync('demo', b64(e.s), ITER, 32, 'sha256'), e.i, e.parts.map(p => rd(p).part.stringValue).join(''))));

const day = n => new Date(Date.parse(C.from) + n * 864e5).toISOString().slice(0, 10), pharm = C.branches.map((_, j) => String(j + 1));
const T = { items: [], suppliers: C.sups.map((n, i) => ({ SupplierId: 's' + i, SupplierName: n })), terms: { [C.sups[1]]: 'ت', [C.sups[4]]: 'ت' }, types: [], buy: [], pret: [], batches: [], open: [], moves: [], sales: [], returns: [] };
C.items.forEach((x, i) => {
  const id = 'i' + i, main = x[6] >= 0 ? x[6] : ri(0, C.sups.length - 1), second = rnd() < .45 ? (main + ri(1, C.sups.length - 1)) % C.sups.length : main;
  T.items.push({ id, code: x[0], name: x[1], cat: x[2], ratio: 1, price: x[4], vat: x[10] });
  // four batches, one per season; the second supplier brings some of them, or the same batch number as the first (split, «تقديري»)
  const sold = [0, 0, 0, 0]; for (let k = 0; k < C.mv[i].length; k += 5) sold[Math.min(3, Math.floor(C.mv[i][k] / 92))] += C.mv[i][k + 2];
  for (let n = 0; n < 4; n++) {
    const b = id + 'b' + n, d = day(n * 92 - ri(3, 20)), q = sold[n] + ri(5, 30), put = (s, q, d) => T.buy.push({ batch: b, item: id, sup: 's' + s, d, q: String(q), bonus: '0', net: String(q * x[5]), hnet: '0', addd: '0' });
    T.batches.push({ id: b, no: pick(['LT', 'B', 'X', '']) + ri(1000, 99999), exp: day(600 + n * 90 + ri(0, 60)), price: String(x[4]), ratio: '1' });
    put(n % 2 && second !== main ? second : main, q, d); if (n === 2 && second !== main && rnd() < .5) put(second, Math.ceil(q / 3), day(n * 92 + 5));
    if (n === 1 && i % 5 === 0) { T.buy[T.buy.length - 1].bonus = String(Math.ceil(q / 5)); T.buy.push({ batch: b + 'f', item: id, sup: 's' + main, d, q: String(Math.ceil(q / 6)), bonus: '0', net: '0', hnet: '0', addd: '0' }); }
    if (n === 3 && rnd() < .5) put(rnd() < .5 ? main : second, ri(6, 24), day(ri(345, 364)));
  }
  C.branches.forEach((_, j) => {
    const left = [0, 0, 0, 0];
    for (let k = 0; k < C.mv[i].length; k += 5) if (C.mv[i][k + 1] === j) {
      const [d, , so, re, mv] = C.mv[i].slice(k, k + 5), n = Math.min(3, Math.floor(d / 92)), r = { BranchId: pharm[j], ItemId: id, b: id + 'b' + n, d: day(d) };
      if (so) T.sales.push({ ...r, q: String(so) }); if (re) T.returns.push({ ...r, q: String(re) }); T.moves.push({ ...r, net: String(mv) }); left[n] += mv;
    }
    // every season starts with what it sells; the rest of today's stock is in the last batches
    const total = C.cur[i][j];
    left.forEach((v, n) => { const bal = (n < 3 ? 0 : total) - v; if (!bal) return; const r = { BranchId: pharm[j], ItemId: id, b: id + 'b' + n }; if (n) T.moves.push({ ...r, d: day(n * 92 - 1), net: String(bal) }); else T.open.push({ ...r, bal: String(bal) }); });
  });
  if (rnd() < .1) T.pret.push({ item: id, sup: 's' + main, d: day(ri(340, 364)), q: String(ri(1, 4)) });
});
const D = buildSup(T, { data_time: C.data_time, from: C.from, to: C.to, branches: C.branches, pharm }), s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(D)), { level: 9 }));
write('cns_p0_0', { part: c });
write('cns_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: ['cns_p0_0'] }] }), stamp: C.data_time, data_time: C.data_time });
console.log('supplier count demo:', D.bt.length, 'batches,', D.sups.length, 'suppliers');
