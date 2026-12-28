// Data of «اعمل طلبية الفرع» (order.html): one set per pharmacy, no cost and no price in it.
// Its own net sales day by day for the last 365 full days (so any from / to period can be measured), and for every pharmacy only the total
// of its last days, for a list of periods (`spans`): that is all the transfer alert needs, so a branch never gets the daily sales of another branch.
// Shared by the management PC (orders_app.mjs, from the count export) and the demo (make_demo_orders.mjs).
import crypto from 'node:crypto';
import zlib from 'node:zlib';

// periods (days) whose totals are always in the data; the first four stay first and in this order. The periods the owner typed in «التحكم في المعدلات» are added to them.
export const SPANS = [30, 91, 182, 365, 7, 14, 15, 45, 60, 75, 90, 100, 120, 150, 180, 210, 240, 270, 300, 330];
const DAY = 864e5, NEAR = 60;              // boxes that expire within 60 days are not offered to another pharmacy
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; }, r2 = v => Math.round(v * 1e4) / 1e4;   // 4 decimals: single tablets are 1/8 of a box
const dn = s => Math.round(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY), ds = n => new Date(n * DAY).toISOString().slice(0, 10);

// src: { pharm: [branch ids], branches: [names, same order], items: Map(id -> { code, name, cat, ratio }), open, moves, sales, returns, batches (rows of the
// count export and of the live stock, smallest unit) }; day = the day of the export: not finished yet, so the data ends the day before
export function buildOrders(src, day, more = []) {
  const N = 365, spans = [...new Set([...SPANS, ...more.filter(k => Number.isInteger(k) && k >= 1 && k <= N)])], last = dn(day) - 1, from = last - N + 1, J = new Map(src.pharm.map((b, j) => [String(b), j])), n = src.pharm.length;
  const M = new Map();   // item -> per pharmacy { s: Map(day -> net sold), v: Map(day -> stock movement), o: opening balance, bad }
  const cell = (b, i) => { const j = J.get(String(b)); if (j == null || !src.items.has(i)) return null; let a = M.get(i); if (!a) M.set(i, a = Array.from({ length: n }, () => ({ s: new Map(), v: new Map(), o: 0, bad: 0 }))); return a[j]; };
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const [rows, sign] of [[src.sales, 1], [src.returns, -1]]) for (const r of rows) { const c = cell(r.BranchId, r.ItemId), d = dn(r.d) - from; if (c && d >= 0 && d < N) add(c.s, d, sign * f(r.q)); }
  for (const r of src.open) { const c = cell(r.BranchId, r.ItemId); if (c) c.o += f(r.bal); }
  for (const r of src.moves) { const c = cell(r.BranchId, r.ItemId); if (!c) continue; const d = dn(r.d) - from; if (d < 0) c.o += f(r.net); else if (d < N) add(c.v, d, f(r.net)); }
  for (const r of src.batches) { const q = f(r.Balance); if (!(q > 0) || !r.ExpiryDate) continue; const e = dn(r.ExpiryDate); if (e - last - 1 > NEAR) continue; const c = cell(r.BranchId, r.ItemId); if (c) c.bad += q; }
  const sets = src.branches.map(() => []);
  for (const [id, a] of M) {
    const it = src.items.get(id), q = it.ratio || 1;
    const m = a.map(c => spans.map(k => { let t = 0; for (const [d, v] of c.s) if (d >= N - k) t += v; return r2(t / q); }));
    if (!m.some(x => x.some(v => v > 0)) && !a.some(c => c.bad > 0)) continue;
    const bad = a.map(c => r2(c.bad / q));
    a.forEach((c, j) => {
      const days = [...c.s].filter(x => Math.abs(x[1]) > 1e-9).sort((x, y) => x[0] - y[0]), s = []; let p = 0;
      for (const [d, v] of days) { s.push(d - p, r2(v / q)); p = d; }
      const out = []; let bal = c.o, had = bal > 1e-6;   // [first day, how many] with nothing on the shelf, after the item was in the pharmacy once
      if (days.length) for (let d = 0; d < N; d++) { bal += c.v.get(d) || 0; if (bal > 1e-6) { had = true; continue; } if (!had) continue; if (out.length && out.at(-2) + out.at(-1) === d) out[out.length - 1]++; else out.push(d, 1); }
      sets[j].push([it.code, it.name, it.cat, s, m, bad, out]);
    });
  }
  return src.branches.map((branch, j) => ({ from: ds(from), to: ds(last), branch, branches: src.branches, spans, items: sets[j] }));
}

// Encryption: every pharmacy's set has its own random key; each password opens only the keys it is given (its own branch, or all of them for the management)
const ITER = 250000, PART = 700000;
const enc = (key, buf) => { const i = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, i); return { i: i.toString('base64'), c: Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64') }; };
// scopes: [[password, [indexes of the sets it opens]]] -> { vault, docs: { id: part } }
export function sealOrders(sets, scopes, tag = '') {
  const docs = {}, keys = sets.map(() => crypto.randomBytes(32));
  const out = sets.map((d, j) => { const e = enc(keys[j], zlib.gzipSync(Buffer.from(JSON.stringify(d), 'utf8'), { level: 9 })), parts = []; for (let k = 0; k * PART < e.c.length; k++) { const id = `ord_p${j}_${k}${tag}`; docs[id] = e.c.slice(k * PART, (k + 1) * PART); parts.push(id); } return { i: e.i, parts }; });
  const entries = scopes.map(([pw, js]) => { const s = crypto.randomBytes(16); return { s: s.toString('base64'), ...enc(crypto.pbkdf2Sync(Buffer.from(pw, 'utf8'), s, ITER, 32, 'sha256'), Buffer.from(JSON.stringify(Object.fromEntries(js.map(j => [j, keys[j].toString('base64')]))))) }; });
  return { vault: JSON.stringify({ iter: ITER, sets: out, entries }), docs };
}
