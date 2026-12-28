// Checks the rules of «عمل طلبيات مجمّعة» (public/bulkorder-calc.js) on hand-made items and on random ones. node tools/check_bulkorder.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
// the page's files are ES modules without a package.json: copied to a temporary folder as such
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bulk-')), pub = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}'); for (const f of ['orders-calc.js', 'bulkorder-calc.js']) fs.copyFileSync(path.join(pub, f), path.join(dir, f));
const O = await import(pathToFileURL(path.join(dir, 'orders-calc.js'))), C = await import(pathToFileURL(path.join(dir, 'bulkorder-calc.js')));
const B = ['A', 'B', 'C', 'D', 'E'], from = '2026-01-01', to = '2026-12-31', spans = [30, 91, 182, 365, 180];
// perDay[j] = boxes a pharmacy sells every day
const world = (perDay, bad = [0, 0, 0, 0, 0]) => B.map((b, j) => O.prepare({ from, to, branch: b, branches: B, spans, items: [['1', 'X', 'دواء', Array.from({ length: 365 }, (_, d) => [d ? 1 : 0, perDay[j]]).flat(), perDay.map(p => spans.map(s => p * s)), bad, []]] }));
const item = (st, x = {}) => ({ c: '1', n: 'X', k: 'دواء', st, mo: [0, 0, 0, 0, 0], cl: [], mn: [0, 0, 0, 0, 0], ...x }), none = B.map(() => new Map());
const opt = x => ({ sel: [0, 1, 2, 3, 4], from: '2026-10-03', to, cov: 30, lim: { mode: 'none' }, giv: 'zero', ...x });
const go = (w, it, o, roads = none, unw) => C.plan(w, it, o, roads, unw).b.map(c => C.settle(c));
let r;
r = go(world([1, 0, 0, 0, 0]), item([10, 0, 0, 0, 0]), opt()); assert.equal(r[0].need, 20);
r = go(world([1, 0, 0, 0, 0]), item([10, 0, 0, 0, 0]), opt(), [new Map([['1', 5]]), ...none.slice(1)]); assert.equal(r[0].need, 15, 'what is on its way counts');
r = go(world([1, 0, 0, 0, 0]), item([-3, 0, 0, 0, 0]), opt()); assert.equal(r[0].need, 30, 'a negative stock counts as 0');
r = go(world([1, 0, 0, 0, 0]), item([0, 0, 0, 0, 0]), opt(), none, { 0: 45 }); assert.equal(r[0].need, 15, 'unwanted sales are not part of the rate');
// two pharmacies need, one has 12 to spare: offered once, first to the one that runs out first
r = go(world([1, 1, 0, 0, 0]), item([5, 20, 12, 0, 0]), opt()); assert.deepEqual([r[0].need, r[1].need, r[0].of, r[1].of], [25, 10, { 2: 12 }, {}]); assert.equal(r[0].q, 25, 'a transfer is only an offer');
assert.equal(C.settle(r[0], { t: { 2: 1 } }).q, 13); assert.equal(C.settle(r[0], { t: { 2: 1 }, q: 4 }).q, 4, 'a typed quantity stays');
// the giver keeps its own need for the coverage of this order, in the order or not
r = go(world([1, 1, 0, 0, 0]), item([0, 100, 0, 0, 0]), opt()); assert.equal(r[0].can, 30); assert.equal(r[1].g.free, 70);
r = go(world([1, 1, 0, 0, 0]), item([0, 100, 0, 0, 0]), opt({ cov: 90 })); assert.equal(r[1].g.free, 10); assert.equal(r[1].g.why, 'own');
r = go(world([1, 1, 0, 0, 0]), item([0, 100, 0, 0, 0]), opt({ cov: 90, sel: [0] })); assert.equal(r[1].g.free, 10); assert.equal(r[1].need, 0);
r = go(world([1, 0, 0, 0, 0], [0, 4, 0, 0, 0]), item([0, 10, 0, 0, 0]), opt()); assert.equal(r[0].can, 6, 'boxes about to expire are not offered');
// every pharmacy may have its own sales period: here X sold 1 a day only in the first half of the year
{ const w = world([1, 1, 0, 0, 0]); for (const d of w) { const x = d.by.get('1'); x.cum = x.cum.map((v, i) => Math.min(i, 182)); }
  const per = [{ from: '2026-01-01', to: '2026-06-29' }, { from: '2026-07-03', to: '2026-12-29' }, ...[2, 3, 4].map(() => ({ from: '2026-10-03', to }))];
  r = go(w, item([0, 0, 0, 0, 0]), opt({ per })); assert.deepEqual([r[0].s, r[0].need, r[1].s, r[1].need], [180, 30, 0, 0], 'own period per pharmacy'); }
// minimum and maximum
r = go(world([1, 0, 0, 0, 0]), item([0, 0, 0, 0, 0], { mn: [40, 0, 0, 0, 0] }), opt({ lim: { mode: 'min', by: 'move' } })); assert.deepEqual([r[0].need, r[0].by], [40, 'min']);
r = go(world([1, 0, 0, 0, 0]), item([0, 5, 0, 0, 0], { mn: [0, 2, 0, 0, 0] }), opt({ giv: 'one', lim: { mode: 'min', by: 'move' } })); assert.deepEqual([r[0].of, r[1].g.why], [{ 1: 3 }, 'min']);
r = go(world([1, 0, 0, 0, 0]), item([0, 0, 0, 0, 0], { mn: [10, 0, 0, 0, 0], mo: [30, 0, 0, 0, 0], cl: ['بطيء'] }), opt({ cov: 90, lim: { mode: 'both', by: 'move' } })); assert.deepEqual([r[0].need, r[0].by], [30, 'max']);
r = go(world([1, 0, 0, 0, 0]), item([0, 0, 0, 0, 0]), opt({ cov: 90, lim: { mode: 'both', by: 'days', mn: 15, mx: 45 } })); assert.deepEqual([r[0].need, r[0].mn, r[0].mx], [45, 15, 45]);
r = go(world([1, 0, 0, 0, 0]), item([0, 0, 0, 0, 0]), opt({ cov: 5, lim: { mode: 'min', by: 'days', mn: 15, mx: 45 } })); assert.equal(r[0].need, 15);
// what stays with the giver: a box at least (with or without limits, in the order or not), or nothing when it does not sell the item
for (const lim of [{ mode: 'none' }, { mode: 'min', by: 'move' }]) for (const sel of [[0], [0, 1, 2, 3, 4]]) {
  r = go(world([1, 0, 0, 0, 0]), item([0, 5, 1, 0, 0]), opt({ lim, sel, giv: 'one' })); assert.deepEqual([r[0].of, r[1].g.why, r[2].g.free], [{ 1: 4 }, 'one', 0], 'one box stays');
  r = go(world([1, 0, 0, 0, 0]), item([0, 5, 1, 0, 0], { mn: [0, 2, 0, 0, 0] }), opt({ lim, sel })); assert.deepEqual(r[0].of, { 1: 5, 2: 1 }, 'may be emptied, whatever its minimum');
}
r = go(world([1, 1, 0, 0, 0]), item([0, 100, 0, 0, 0]), opt()); assert.equal(r[1].g.free, 70, 'who sells it keeps its need even when emptying is allowed');
// random: nothing is given twice, nobody gives below what it keeps, nobody both needs and gives, the parts add up
let s = 7; const rnd = n => (s = s * 16807 % 2147483647) % n;
for (let i = 0; i < 3000; i++) {
  const w = world(B.map(() => rnd(5) ? rnd(20) / 10 : 0), B.map(() => rnd(6) ? 0 : 2)), it = item(B.map(() => rnd(90) - 3), { mn: B.map(() => rnd(20)), mo: B.map(() => rnd(60)), cl: B.map(() => ['سريع', 'متوسط', 'بطيء', 'راكد'][rnd(4)]) });
  const o = opt({ cov: 1 + rnd(120), sel: [0, 1, 2, 3, 4].filter(() => rnd(4)), giv: ['one', 'zero'][rnd(2)], lim: { mode: ['none', 'min', 'both'][rnd(3)], by: ['move', 'days'][rnd(2)], mn: 15, mx: 45 } }); r = go(w, it, o);
  for (const c of r) {
    const out = Object.values(c.give).reduce((a, v) => a + v, 0);
    assert.ok(Number.isInteger(c.need) && c.need >= 0 && c.can <= c.need && !(out && c.need) && (c.on || !c.need));
    if (out) assert.ok(c.st - out >= c.g.keep - 1e-6 && (o.giv === 'zero' || c.g.keep >= Math.max(1, c.mn)) && c.g.keep >= Math.ceil(c.rate * o.cov - 1e-6) && out <= c.g.free);
    if (c.mx && c.need) assert.ok(c.st + c.need < c.mx + 1 + 1e-6 || c.st < 0);
    if (c.on && c.mn) assert.ok(Math.max(0, c.st) + c.road + c.need >= c.mn - 1e-6);
    for (const [j, q] of Object.entries(c.of)) assert.equal(r[j].give[c.j], q);
  }
}
// money: with VAT, the last invoice first, unknown prices left out and counted, nothing of the cost without the cost key
const row = [0, 100, 60, [['A', 'b1', '2028-01-01', 1, 110, 1], ['B', 'b2', '2027-01-01', 1, 90, 1]], [], [], 15, 0, [['2026-12-01', 'S', '1', 10, 2, 50]]];
assert.deepEqual(C.price(row, true), { pub: 103.5, vat: 15, exp: 57.5, net: 50, d: '2026-12-01', sup: 'S' }); assert.deepEqual([C.price(row, false).exp, C.price(row, false).sup], [0, '']);
assert.deepEqual([C.price([0, 100, 60, [], [], [], null, 0], true).pub, C.price([0, 100, 60, [], [], [], null, 0], true).exp], [100, 60]); assert.equal(C.price(undefined, true).pub, 0);
{ const b = (...q) => q.map(q => ({ q })), t = C.worth([{ b: b(2, 3), p: { pub: 100, exp: 60 } }, { b: b(1, 0), p: { pub: 50, exp: 0 } }, { b: b(0, 0), p: { pub: 0, exp: 0 } }]); assert.deepEqual([t.pub, t.exp, t.known, t.noExp, t.noPub], [550, 300, 500, 1, 0]); assert.ok(Math.abs(t.disc - .4) < 1e-9); }
fs.rmSync(dir, { recursive: true }); console.log('bulk order rules: OK');
