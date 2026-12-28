// Checks the rules of «الترسية» (public/award-calc.js). node tools/check_award.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
// the page's file is an ES module without a package.json: copied to a temporary folder as such
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'award-')), pub = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
fs.copyFileSync(path.join(pub, 'award-calc.js'), path.join(dir, 'award-calc.mjs'));
const A = await import(pathToFileURL(path.join(dir, 'award-calc.mjs'))), near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} != ${b}`);

// the pharmacies of one combined order are one order; another order (other categories, a repeated pharmacy, much later) and a pharmacist's own order are not
const T = 1.8e12, o = (id, br, at, x = {}) => ({ id, br, at: T + at, by: 'u', byName: A.BULK + 'المدير', cov: 30, cats: ['دواء'], status: 'open', lines: [{ c: '1', n: 'ONE', k: 'دواء', q: 3 }, { c: '2', n: 'TWO', k: 'دواء', q: 0 }], ...x });
let G = A.groupOrders([o('a', 'A', 0), o('b', 'B', 2000), o('c', 'A', 60000), o('d', 'B', 61000, { cats: ['حليب'] }), o('e', 'C', 4000, { byName: 'صيدلي' }), o('f', 'C', 3000, { status: 'cancelled' }), o('h', 'C', 9e6)]);
assert.deepEqual(G.map(g => g.ids.join('')), ['h', 'd', 'c', 'ab']); assert.equal(G[3].items.length, 1); assert.equal(G[3].items[0].q, 6); assert.deepEqual(G[3].items[0].b, { A: 3, B: 3 });

// item 1 = 2 pieces a box. line = [item, pieces, public value, discount, VAT, public value of the free ones]
const L = (q, unit, pubp, free = 0) => [0, q + free, (q + free) * pubp, (q + free) * pubp - q * unit, q * unit * .15, free * pubp];
const X = { from: '2026-01-01', it: [['1', 'ONE'], ['9', 'OTHER']], sales: [[10, 8, 0, 0, 20, 12, 0, 0, 363, 50, 0, 0], []], inv: [
  ['2026-06-01', '', '7', '1', [L(20, 5, 10)]], ['2026-06-20', '', '7', '2', [L(20, 6, 10)]], ['2026-06-10', '', '8', '3', [L(20, 6, 10, 4)]], ['2026-07-15', '', '8', '4', [[0, 6, 60, 60, 0, 60]]], ['2026-01-05', '', '9', '5', [L(20, 1, 10)]], ['2026-06-02', '', '7', '6', [[1, 5, 50, 0, 0, 0]]]] };
const D = [{ from: '2026-01-01', to: '2026-06-30', by: new Map([['1', { day: [10, 20], cum: [0, 4, 10] }]]) }], codes = new Set(['1', '3']);   // the sale of day 363 is after the order data ends
const U = A.ratios(X, D, codes), B = A.buysOf(X, codes); assert.equal(U.get('1'), 2); assert.equal(B.get('3').length, 0); assert.equal(B.get('1').length, 4);
const items = [{ c: '1', n: 'ONE', q: 10, b: {} }, { c: '3', n: 'NEW', q: 5, b: {} }], opt = { from: '2026-05-01', to: '2026-07-31', basis: 'avg', pick: {} };
let R = A.award(items, B, U, opt), r = R[0];
// 8: 20 paid at 6 + 4 free + 6 free on their own invoice = 120 / 30 pieces = 8 a box; 7: (100 + 120) / 40 = 11 a box, last 12
assert.deepEqual(r.list.map(x => x.sup), ['8', '7', '9']); near(r.list[0].avg, 8); near(r.list[1].avg, 11); near(r.list[1].last.unit, 12); assert.equal(r.list[2].old, 1); assert.equal(r.sel.sup, '8'); near(r.val, 80); near(r.list[0].free, 5);
assert.equal(r.recent.sup, '7'); assert.equal(R[1].sel, null); assert.equal(r.doubt, ''); near(r.list[1].disc, 45); near(r.list[1].vat, .15);
let t = A.totals(R, 'avg'); near(t.val, 80); near(t.vat, 12); near(t.save, 30); assert.equal(t.set, 1); assert.equal(t.sups.length, 1);
// chosen by hand, also a supplier outside the period (never part of the saving); a period without purchases chooses nobody by itself
r = A.award(items, B, U, { ...opt, pick: { 1: '7' } })[0]; assert.ok(r.man); near(r.val, 110); assert.equal(A.award(items, B, U, { ...opt, pick: { 1: '9' } })[0].sel.sup, '9');
assert.equal(A.award(items, B, U, { ...opt, from: '2026-03-01', to: '2026-03-02' })[0].sel, null);
// without the free goods in reach 8 is still 10 a box by its last invoice, and an odd price asks for a look
near(A.award(items, B, U, { ...opt, basis: 'last' })[0].val, 80); assert.equal(A.award(items, B, U, { ...opt, from: '2026-01-01' })[0].doubt, 'low');
assert.equal(A.award(items, B, new Map([['1', 0]]), opt)[0].sel, null, 'an unknown box size is never awarded by itself');
console.log('award rules ok');
