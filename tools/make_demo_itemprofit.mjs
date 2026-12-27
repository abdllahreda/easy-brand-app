// Demo data of «المبيعات والربح» in «جرد الأصناف» (?demo=1): invented selling prices, offers, costs and invoices for the invented items of the demo count (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_itemprofit.mjs  -> public/demo/cnp_*.json (password "demo" only: cost data)
// The real page reads dash/brd_* and dash/pud_* + pur_*; their demo items are other items, so the demo has one document of the same shapes (`buys` = pud + supplier names).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000, h = v => Math.round(v * 100);
let seed = 20261227;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const rd = id => JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'))).fields, b64 = s => Buffer.from(s, 'base64');
const e = JSON.parse(rd('cnt_index').vault.stringValue).entries[0], t = b64(e.parts.map(p => rd(p).part.stringValue).join('')), d = crypto.createDecipheriv('aes-256-gcm', crypto.pbkdf2Sync('demo', b64(e.s), ITER, 32, 'sha256'), b64(e.i));
d.setAuthTag(t.subarray(-16));
const C = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(t.subarray(0, -16)), d.final()]))), day = n => new Date(Date.parse(C.from) + n * 864e5).toISOString().slice(0, 10);
const P = { data_time: C.data_time, from: C.from, pub: 1, it: [], sales: C.branches.map(() => ({})), buys: { from: C.from, it: [], inv: [], sup: Object.fromEntries(C.sups.map((n, i) => [i, n])) } };
C.items.forEach((x, i) => {
  // two thirds sell at the public price, some with an offer from a certain day on, a few below their cost
  const box = i % 7 === 3 ? 2 : 1, price = x[4], cost = x[5], vat = (x[10] || 0) / 100, kind = rnd(), offer = kind < .65 ? 0 : kind < .95 ? .08 + rnd() * .2 : 1 - cost / price + .06, start = Math.floor(rnd() * 330);
  P.it.push([x[0], x[1], 0, 0, '', 0]); P.buys.it.push([x[0], x[1]]);
  for (let k = 0; k < C.mv[i].length; k += 5) {
    const [n, j, so, re] = C.mv[i].slice(k, k + 5), q = so - re; if (!q) continue;
    const pub = q * price, net = pub * (1 - (n >= start ? offer : 0)), late = n > (Date.parse(C.to) - Date.parse(C.from)) / 864e5 - 1;   // the last day has no cost in ICP yet
    (P.sales[j][i] ||= []).push(n, q * box, h(net), h(net * vat), late ? 0 : h(q * cost), late ? h(net) : 0, h(q * cost), h(q * cost * vat), h(pub), h(pub * vat));
  }
  for (let n = 0; n < 4; n++) { const q = 10 + Math.floor(rnd() * 60), free = n === 1 ? Math.ceil(q / 6) : 0, pub = (q + free) * price, unit = cost * (.97 + rnd() * .06); P.buys.inv.push([day(Math.min(364, 60 + n * 90 + Math.floor(rnd() * 30))), '', String(x[6] >= 0 ? x[6] : 0), String(4000 + i * 4 + n), [[i, (q + free) * box, pub, pub - q * unit, q * unit * vat, free * price]]]); }
});
const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync('demo', s, ITER, 32, 'sha256');
const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(P)), { level: 9 }));
write('cnp_p0_0', { part: c });
write('cnp_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s.toString('base64'), ci, cc, i, parts: ['cnp_p0_0'] }] }), stamp: C.data_time, data_time: C.data_time });
console.log('item profit demo:', P.it.length, 'items,', Math.round(c.length / 1024), 'KB');
