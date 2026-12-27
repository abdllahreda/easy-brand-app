// Demo data of «ساعات الذروة» (?demo=1): every number is invented by a random generator (fixed seed).
// Called at the end of make_demo.mjs, or alone: node tools/make_demo_rush.mjs -> public/demo/rsh_*.json (password "demo": all pharmacies; "demo1".."demo5": its own only)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildRush, SHOPS } from './rush_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo'), ITER = 250000;
let seed = 20261227;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const TODAY = '2026-12-10', NOW = TODAY + ' 18:00', add = n => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10);
const NAMES = ['الزاهر', 'جعرانة', 'الشرايع', 'العمرة', 'بطحاء'], branches = SHOPS.map((BranchId, i) => ({ BranchId, BranchName: `صيدلية (${NAMES[i]})` }));
// invented day shape of each pharmacy: [size, bumps [hour, height, width], opens, closes]
const SHAPE = [[4.6, [[20, 1, 2.2], [13, .45, 1.8], [0, .5, 1.6]], 9, 27], [4, [[21, 1, 2.6], [11, .55, 2]], 0, 24], [2.2, [[22, 1, 2], [18, .5, 1.4]], 15, 28], [2.4, [[19, 1, 1.8], [23, .6, 1.5]], 14, 27], [4.9, [[21, 1, 2.4], [17, .7, 1.8], [12, .4, 1.4]], 11, 27]];
const sales = [], returns = [];
for (let b = 420; b >= 0; b--) SHOPS.forEach((br, i) => { const [size, bumps, o, c] = SHAPE[i], d = add(b), wd = new Date(d).getUTCDay();
  for (let h = 0; h < 24; h++) {
    if (b === 0 && h >= 18) continue;
    if (c > 24 ? h < o && h >= c - 24 : h < o || h >= c) continue;
    let w = .06; for (const [p, y, s] of bumps) { const x = Math.min(Math.abs(h - p), 24 - Math.abs(h - p)); w += y * Math.exp(-x * x / (2 * s * s)); }
    if (wd === 4 && h >= 18) w *= 1.35; if (wd === 5) w *= h < 13 ? .3 : 1.2;
    const n = Math.round(size * w * (.5 + rnd()) * (1 + (420 - b) / 2600)); if (!n) continue;
    sales.push({ d, h, br, n, net: n * (32 + rnd() * 46) }); if (rnd() < .02) returns.push({ d, h, br, n: 1, net: 20 + rnd() * 50 });
  } });
const PW = [['demo', SHOPS], ...SHOPS.map((s, i) => ['demo' + (i + 1), [s]])];
const write = (id, o) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }])) }));
const entries = PW.map(([pw, only], n) => {
  const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync(pw, s, ITER, 32, 'sha256');
  const enc = b => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return [i.toString('base64'), Buffer.concat([c.update(b), c.final(), c.getAuthTag()]).toString('base64')]; };
  const [ci, cc] = enc(Buffer.from('ok')), [i, c] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(buildRush({ branches, sales, returns }, NOW, only))), { level: 9 }));
  write(`rsh_p${n}_0`, { part: c }); console.log('rush demo', pw, Math.round(c.length / 1024) + ' KB');
  return { s: s.toString('base64'), ci, cc, i, parts: [`rsh_p${n}_0`] };
});
write('rsh_index', { vault: JSON.stringify({ iter: ITER, entries }), stamp: NOW, data_time: NOW });
