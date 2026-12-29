// node tools/check_licences.mjs : the rules of «أوراق وتراخيص» on invented data
import assert from "node:assert/strict";
import { today, valid, left, state, label, alerts, counts, withBranches, mobile, iban, personal, merge, hijri, toH, fromH, BRANCHES } from "../public/licences-calc.js";
const T = "2026-12-29";
assert.equal(today(Date.UTC(2026, 11, 29, 21, 30)), "2026-12-30");   // after midnight in Riyadh
assert.ok(valid("2028-02-29")); assert.ok(!valid("2027-02-29")); assert.ok(!valid("2027-04-31")); assert.ok(!valid(""));
assert.equal(left("2027-01-28", T), 30);
assert.deepEqual(["2026-12-28", T, "2027-01-28", "2027-01-29", ""].map(d => state(d, T)), ["out", "soon", "soon", "ok", "none"]);
assert.deepEqual(["2026-12-28", T, "2026-12-31", "2027-01-05", "2027-01-20"].map(d => label(d, T)), ["منتهي من يوم", "ينتهي النهارده", "باقي يومين", "باقي 7 أيام", "باقي 22 يوم"]);
assert.match(hijri("2027-01-20"), /1448/);
assert.equal(fromH(1445, 9, 1), "2024-03-11"); assert.equal(fromH(1446, 1, 1), "2024-07-07"); assert.equal(fromH(1447, 9, 1), "2026-02-18");   // known Umm al-Qura days
{ let n = 0; for (let t = Date.UTC(1940, 0, 1); t < Date.UTC(2045, 0, 1); t += 864e5, n++) { const s = new Date(t).toISOString().slice(0, 10); assert.equal(fromH(...toH(s)), s); } assert.ok(n > 38000); }
{ let no = 0; for (let m = 1; m <= 12; m++) if (!fromH(1448, m, 30)) no++; assert.ok(no >= 5 && no <= 7); }   // months of 29 days refuse the 30th
const rows = [{ id: "أ", k: "br", br: "أ", name: "أ", d: { health: "2027-01-10", ext: "2026-12-01" } }, { id: "1", k: "ph", br: "أ", name: "س", d: { iqama: "2027-01-05", lic: "2028-01-01" } }, { id: "2", k: "ph", br: "أ", name: "ص", off: true, d: { iqama: "2026-01-01" } }];
assert.deepEqual(alerts(rows, T).map(a => a.key), ["ext", "iqama", "health"]);   // the oldest first, a stopped file never
assert.deepEqual(counts(rows, T), { out: 1, soon: 2, ok: 1, none: 3 });
assert.equal(withBranches([]).length, BRANCHES.length);
assert.deepEqual(["0500000001", "+966 50 000 0001", "٠٥٠٠٠٠٠٠٠١", "00966500000001", "050000001", "0400000001"].map(mobile), ["0500000001", "0500000001", "0500000001", "0500000001", "", ""]);
assert.equal(iban("SA03 8000 0000 6080 1016 7519"), "SA0380000000608010167519");   // the published example number
assert.equal(iban("SA03 8000 0000 6080 1016 7518"), ""); assert.equal(iban("SA03"), "");
assert.deepEqual(personal({ mob: "0500000001", mail: " a@b.co " }), { data: { mob: "0500000001", mail: "a@b.co" } });
assert.ok(personal({ mail: "x" }).error); assert.ok(personal({ dob: "2099-01-01" }).error);
const m = merge([{ at: 3, iban: "B", who: "ب" }, { at: 1, mob: "1", iban: "A", who: "أ" }, { at: 4, iban: "B", who: "ج" }]);
assert.deepEqual(m.iban.map(x => [x.v, x.who]), [["B", "ب"], ["A", "أ"]]); assert.equal(m.mob[0].v, "1");
console.log("licences: all checks passed");
