// Checks of «تحويل بين الفروع» on real or demo data (reads only, prints totals): node check_moves.mjs <dry.json from stagnant_app.mjs --dry> [folder of stagnant-calc.js and stagnant-move.js as .mjs or in a module package]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL as U } from 'node:url';
const [dry, dir = path.join(import.meta.dirname, '../public')] = process.argv.slice(2), C = await import(U(path.join(dir, 'stagnant-calc.js')).href), M = await import(U(path.join(dir, 'stagnant-move.js')).href);
const D = C.prepare(JSON.parse(fs.readFileSync(dry, 'utf8'))), today = D.data_time.slice(0, 10), base = { today, from: C.addDays(C.monthsBack(today, 6), 1), to: today, over: 6, need: 3, vat: true, statusOf: s => D.sup[s]?.[1] };
const src = new Map(); for (let j = 0; j < D.branches.length; j++) for (const r of C.analyze(D, { ...base, place: j })) if (r.state !== 'new') src.set(r.it.c + '|' + j, r);
for (const every of [1, 3, 6, 9, 12]) for (const [fill, keep] of [[3, 0], [3, 1], [6, 3]]) {
  const o = { ...base, every, fill, keep }, t0 = Date.now(), a = M.moves(D, o), out = new Map(), into = new Map(), bad = { source: 0, sender: 0, room: 0, slow: 0, whole: 0, expired: 0, cost: 0, kept: 0 }, lv = {}, kd = {};
  for (const r of a) {
    const k = r.it.c + '|' + r.place, d = r.it.c + '|' + r.dest; out.set(k, (out.get(k) || 0) + r.q); into.set(d, r);
    if (!src.has(k)) bad.source++; if (src.has(d)) bad.sender++; if (r.to.rate < 1 / every - 1e-6) bad.slow++; if (r.q !== Math.floor(r.q) || r.q < 1) bad.whole++;
    if (r.lots.some(l => l.exp && l.exp <= today)) bad.expired++; if (Math.abs(r.lots.reduce((s, l) => s + l.q, 0) - r.q) > 1e-4 || Math.abs(r.sup.reduce((s, x) => s + x.c, 0) - r.c) > 0.01 + r.c * 0.002) bad.cost++;
    (lv[r.level] ||= [0, 0])[0]++; lv[r.level][1] += r.c; (kd[r.kind] ||= [0, 0])[0]++; kd[r.kind][1] += r.c;
  }
  for (const [k, q] of out) if (src.get(k).full.filter(l => !l.exp || l.exp > today).reduce((s, l) => s + l.q, 0) - q < keep - 1e-6) bad.kept++;
  for (const [k, q] of out) if (q > src.get(k).q + 1e-6) bad.source++; for (const r of into.values()) if (Math.max(...a.filter(x => x.it === r.it && x.dest === r.dest).map(x => x.end)) > Math.max(1, r.to.rate * fill) + 1e-6) bad.room++;
  const F = m => Object.entries(m).map(([k, [n, c]]) => `${k} ${n}/${Math.round(c)}`).join(' '); console.log(`every ${every} fill ${fill} keep ${keep}: items ${new Set(a.map(r => r.it)).size} moves ${a.length} boxes ${a.reduce((s, r) => s + r.q, 0)} cost ${Math.round(a.reduce((s, r) => s + r.c, 0))} | ${F(kd)} | ${F(lv)} | broken ${JSON.stringify(bad)} ${Date.now() - t0} ms`);
}
for (const r of M.moves(D, { ...base, every: 6, fill: 3, keep: 1 }).sort((a, b) => b.c - a.c).slice(0, 15)) console.log(r.it.c, r.it.n.slice(0, 30), '|', D.branches[r.place], r.kind, 'has', r.src.stock, '->', D.branches[r.dest], 'has', r.to.stock, 'rate', r.to.rate.toFixed(2), 'hist', r.to.hist.join(','), 'move', r.q, 'cost', Math.round(r.c), r.level, JSON.stringify(r.notes));
