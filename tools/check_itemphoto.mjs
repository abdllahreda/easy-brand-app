// node tools/check_itemphoto.mjs : the rules of «صوّر الأصناف» on invented data
import assert from "node:assert/strict";
import { rowsFor, summary, cropOf, quality, codesOf, haveOf } from "../public/itemphoto-calc.js";
const D = { branches: ["أ", "ب"], items: [["1", "A", "دواء"], ["2", "B", "دواء"], ["3", "C", "تجميل"], ["4", "D", "دواء"], ["5", "E", "دواء"], ["a/b", "F", "دواء"]],
  stock: [[0, [5, 0], [1, 9]], [1, [2, 2], [8, 0]], [2, [3, 3], [50, 1]], [3, [1, 0], [2, 0]], [4, [0, 4], [99, 1]], [5, [9, 9], [1, 1]]] };
const med = c => c === "دواء", codes = o => rowsFor(D, { cat: med, ...o }).map(r => r.code);
assert.deepEqual(codes({ br: "أ" }), ["2", "4", "1"]);                       // in stock here, best sellers first, bad code left out
assert.deepEqual(codes({ br: "ب" }), ["5", "2"]);
assert.deepEqual(codes({ br: "أ", have: new Set(["2"]) }), ["4", "1"]);      // has a photo already
assert.deepEqual(codes({ br: "أ", meta: new Map([["1", { status: "redo" }]]) }), ["1", "2", "4"]);
assert.deepEqual(codes({ br: "أ", have: new Set(["1", "2"]), meta: new Map([["1", { status: "redo" }]]) }), ["1", "4"]);   // asked again although it has one
assert.deepEqual(codes({ br: "غير موجود" }), []);
assert.equal(rowsFor(D, {}).length, 5);
assert.deepEqual(summary(rowsFor(D, { br: "أ", cat: med, meta: new Map([["1", { status: "ok" }], ["2", { status: "new" }], ["4", { status: "redo" }]]) })), { all: 3, done: 2 });
// video 1000x500 in a 400x400 box: scale 0.8, 200 px hidden on each side of the shown 800
assert.deepEqual(cropOf(1000, 500, { left: 0, top: 0, width: 400, height: 400 }, { left: 100, top: 100, width: 200, height: 200 }), { x: 375, y: 125, s: 250 });
{ const c = cropOf(480, 640, { left: 0, top: 60, width: 390, height: 700 }, { left: 20, top: 200, width: 350, height: 350 }); assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.s <= 480 && c.y + c.s <= 640); }
const img = f => { const w = 200, d = new Uint8ClampedArray(w * w * 4); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) d.fill(f(x), (y * w + x) * 4, (y * w + x) * 4 + 3); return quality(d, w, w); };
assert.equal(img(x => x % 40 < 20 ? 30 : 220).sharp, true);
assert.equal(img(x => 125 + 95 * Math.sin(x / 40 * 2 * Math.PI)).sharp, false);
assert.equal(img(() => 20).light, false);
assert.deepEqual(codesOf([["x"], ["كود الصنف", "اسم"], [1, "a"], ["2", "b"], ["2", "b"], ["99", "?"], []], new Map([["1", 0], ["2", 1]])), ["1", "2"]);
assert.deepEqual(codesOf([["code"], ["1"]], new Map([["1", 0]])), []);
assert.deepEqual([...haveOf({ ph: { c: ["1", "2.3"] } })], ["1", "2"]); assert.equal(haveOf({}), null);
console.log("itemphoto: all checks passed");
