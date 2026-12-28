// Builds the DEMO data used by the pages when opened with ?demo=1.
// Every name, number, batch and supplier here is invented by a random generator (fixed seed).
// No real company data is read or written. Run: node tools/make_demo.mjs  -> public/demo/*.json
// Demo passwords: admin "demo", branches "demo1".."demo5" (see README).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildCustomers, normPhone } from './cust_build.mjs';
import * as CS from './cust_seal.mjs';
import { lastCosts } from './lastcost_build.mjs';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'demo');
const ITER = 250000;
let seed = 20261210;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = a => a[Math.floor(rnd() * a.length)];
const r1 = v => Math.round(v * 10) / 10;
const BR = ['الزاهر', 'جعرانة', 'الشرايع', 'العمرة', 'بطحاء'];
const PW = { admin: 'demo', 'الزاهر': 'demo1', 'جعرانة': 'demo2', 'الشرايع': 'demo3', 'العمرة': 'demo4', 'بطحاء': 'demo5' };
const TODAY = '2026-12-10', NOW = '2026-12-10 18:00';
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const daysTo = d => Math.round((Date.parse(d) - Date.parse(TODAY)) / 864e5);

// ---------- encryption (same format the pages decrypt) ----------
const sealRaw = (buf, pw) => {
  const s = crypto.randomBytes(16), i = crypto.randomBytes(12), key = crypto.pbkdf2Sync(Buffer.from(pw, 'utf8'), s, ITER, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, i), ct = Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]);
  return { s: s.toString('base64'), i: i.toString('base64'), c: ct.toString('base64'), key };
};
const doc = fields => ({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { stringValue: String(v) }])) });
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.json')) fs.writeFileSync(path.join(OUT, f), '{}');   // stale parts become empty
const write = (id, fields) => fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify(doc(fields)));

// =====================================================================
// Inventory
// =====================================================================
const CATS = ['دواء', 'دواء', 'دواء', 'تجميل', 'مستلزمات', 'حليب', 'حفايض', 'شركات'];
const SYL = ['ZA', 'MO', 'RI', 'LEX', 'NO', 'VA', 'TRA', 'DE', 'FIN', 'SO', 'KA', 'LU', 'MIR', 'PEN', 'TO', 'XA', 'BRO', 'CI'];
const FORM = ['TAB', 'CAP', 'SYRUP', 'CREAM', 'DROPS', 'SACHETS', 'GEL', 'SPRAY'];
const SUP = [['شركة تجريبية للأدوية', 'شركة رئيسية'], ['شركة النموذج الطبية', 'شركة رئيسية'], ['مؤسسة المثال للتجميل', 'تحت التصريف'],
  ['شركة العينة للمستلزمات', 'تحت التصريف'], ['مستودع الاختبار الأول', 'مستودع'], ['مستودع الاختبار الثاني', 'مستودع'], ['مستودع التدريب', 'مستودع']];
const items = [], N = 320;
const demoBc = i => '628' + String(1000000000 + i * 37);   // [code, name, category, barcodes "a|b"] like inv_app.mjs
for (let i = 0; i < N; i++) {
  const nm = 'DEMO ' + pick(SYL) + pick(SYL).toLowerCase() + ' ' + pick(['', '5 MG ', '50 MG ', '100 MG ', '250 MG ', '500 MG ', '1 G ']) + ri(1, 6) * 10 + ' ' + pick(FORM);
  items.push([String(9000000 + i * 7), nm.replace(/\s+/g, ' ').trim(), pick(CATS)]);
  items[i].push(demoBc(i));   // invented barcode (same one the purchasing demo uses)
}
items.push(['9999999', 'DEMO PANADOL-LIKE EXTRA 24 TAB', 'دواء', '6280000099999']);   // a fixed item (and barcode) to search for in tests
const price = items.map(() => ri(8, 180)), cost = price.map(p => Math.round(p * (0.6 + rnd() * 0.2) * 100) / 100);
const COVER_MIN = { 'سريع': 30, 'متوسط': 22.5, 'بطيء': 15 }, COVER_MAX = { 'سريع': 60, 'متوسط': 45, 'بطيء': 30 };
const clsOf = (mo, idle) => mo * 3 >= 30 ? 'سريع' : mo * 3 >= 9 ? 'متوسط' : mo > 0 ? 'بطيء' : idle == null ? '' : idle <= 30 ? 'جديد' : idle < 180 ? 'مهدد بالركود' : 'راكد';

// stock / sales per item per branch
const S = items.map((_, i) => BR.map(() => {
  const r = rnd(), mo = i === N ? ri(20, 45) : r < 0.35 ? 0 : r < 0.75 ? r1(rnd() * 3) : r < 0.93 ? r1(3 + rnd() * 7) : r1(10 + rnd() * 30);
  const idle = mo ? null : ri(5, 400), st = rnd() < 0.15 ? 0 : mo ? Math.max(0, Math.round(mo * (rnd() * 2.5))) : ri(1, 12);
  return { mo, st, idle, cls: (st || mo) ? clsOf(mo, idle ?? 0) : '' };
}));
const b = Object.fromEntries(BR.map(n => [n, { short: [], tout: [], tin: [], alerts: [], stag: [] }]));
const order = [], orderBy = {};
let batchNo = 1000;
const mkBatch = () => pick(['DM', 'TS', 'EX', 'QA', '']) + (batchNo++);

BR.forEach((bn, j) => {
  items.forEach((it, i) => {
    const x = S[i][j]; if (!x.mo) return;
    const mn = Math.max(1, Math.round(x.mo * COVER_MIN[x.cls] / 30)), mx = Math.max(mn, Math.round(x.mo * COVER_MAX[x.cls] / 30));
    if (x.st >= mn) return;
    let need = mx - x.st, left = need; const tin = [];
    BR.forEach((dn, k) => { if (k === j || left <= 0) return; const d = S[i][k]; const extra = d.mo ? d.st - Math.round(d.mo * 2) : d.st;
      if (extra > 0 && rnd() < 0.6) { const q = Math.min(extra, left); left -= q; d.st -= q; tin.push([dn, q]);
        const src = d.mo ? 'فائض عن الحركة' : d.cls === 'راكد' ? 'تصريف راكد' : 'تصريف مهدد بالركود';
        b[bn].tin.push([dn, i, q, src, 'تغطية نقص']); b[dn].tout.push([bn, i, q, src, 'تغطية نقص']); } });
    const inc = rnd() < 0.08 ? ri(1, 3) : 0;
    b[bn].short.push([i, x.cls, x.st, inc, mn, mx, need, x.mo, tin, left]);
    if (left > 0) { (orderBy[i] ||= BR.map(() => 0))[j] += left; }
  });
});
for (const [i, qs] of Object.entries(orderBy)) { const t = qs.reduce((a, q) => a + q, 0); order.push([items[i][2], pick(SUP)[0], +i, qs, t, Math.round(t * cost[i])]); }

// batches, alerts, stagnant
const stock = items.map((_, i) => [i, S[i].map(x => x.st), S[i].map(x => x.mo), S[i].map(x => x.cls), S[i].map(x => x.mo ? Math.max(1, Math.ceil(x.mo / 30 * ({ 'سريع': 30, 'متوسط': 22.5, 'بطيء': 15 }[x.cls] || 0))) : 0)]).filter(r => r[1].some(v => v) || r[2].some(v => v));   // [item, stock, monthly sales, class, minimum] per pharmacy
const company = {};
BR.forEach((bn, j) => {
  items.forEach((it, i) => {
    const x = S[i][j]; if (!x.st) return;
    const nb = x.st > 3 && rnd() < 0.5 ? 2 : 1, bl = [];
    let rest = x.st;
    for (let k = 0; k < nb; k++) {
      const q = k === nb - 1 ? rest : Math.ceil(rest / 2); rest -= q;
      const exp = addDays(TODAY, ri(-20, 900)), dx = daysTo(exp), [sn, ty] = pick(SUP);
      const li = addDays(TODAY, -ri(10, 420)), ls = x.mo ? addDays(TODAY, -ri(0, 20)) : (rnd() < 0.5 ? addDays(li, ri(1, 60)) : '');
      const idle = Math.round((Date.parse(TODAY) - Date.parse(ls || li)) / 864e5);
      const st = x.mo ? (k > 0 && idle > 90 ? 'تشغيلة متروكة' : q > x.mo * 2 ? 'فائض عن الحركة' : 'نشط') : idle >= 180 ? 'راكد' : idle > 30 ? 'مهدد بالركود' : 'جديد';
      const rk = x.mo ? Math.max(0, r1(q - x.mo * Math.max(dx, 0) / 30)) : (dx < 400 ? q : 0);
      bl.push([mkBatch(), exp, dx, st, q, ls, li, idle, sn, ty, rk]);
      if (['راكد', 'مهدد بالركود', 'فائض عن الحركة', 'تشغيلة متروكة'].includes(st)) {
        const src = rnd() < 0.7 ? 'تشغيلة - مورد واحد' : pick(['تشغيلة مشتركة', 'المورد الرئيسي للصنف', 'غير معروف']);
        const dead = S[i].every(y => !y.mo) ? 1 : 0;
        b[bn].stag.push([st, i, bl.at(-1)[0], exp, dx, sn, ty, src, q, Math.round(q * cost[i]), Math.round(q * price[i]), dead, li, ls, idle]);
        const ck = st + '|' + ty; const c = company[ck] ||= [st, ty, 0, 0, 0, 0]; c[2]++; c[3] += Math.round(q * cost[i]); c[4] += Math.round(q * price[i]);
        if (ty !== 'مستودع' && dx >= 180) c[5] += Math.round(q * cost[i]);
      }
    }
    // smart notes
    const notes = [], kinds = [];
    const exp0 = bl.find(r => r[2] < 0), risk = bl.reduce((a, r) => a + (r[10] || 0), 0), ab = bl.find(r => r[3] === 'تشغيلة متروكة');
    if (exp0) { notes.push(`${exp0[4]} علبة منتهية الصلاحية على الرصيد (تشغيلة ${exp0[0] || 'بدون رقم'} انتهت ${exp0[1]})، اسحبها من الرف`); kinds.push('exp'); }
    if (risk > 0 && !exp0) { const o = BR.find((n, k) => k !== j && S[i][k].mo > 2);
      notes.push(`${r1(risk)} علبة لن تُباع قبل انتهائها بمعدل البيع الحالي` + (o ? `، الأفضل تحويلها إلى ${o} (يبيع ${S[i][BR.indexOf(o)].mo.toFixed(1)} علبة/شهر)` : '')); kinds.push('risk'); if (o) kinds.push('elsewhere'); }
    if (ab) { notes.push(`تنبيه: التشغيلة ${ab[0] || 'بدون رقم'} (${ab[4]} علبة) لم يُبع منها منذ ${ab[7]} يومًا والصنف يُباع من تشغيلة أحدث، بِع الأقدم انتهاءً أولًا`); kinds.push('aband'); }
    const ret = bl.find(r => r[9] === 'شركة رئيسية' && ['راكد', 'مهدد بالركود'].includes(r[3]));
    if (ret) { if (ret[2] < 180 && ret[2] >= 0) { notes.push(`أرجعه بسرعة إلى ${ret[8]} (شركة رئيسية): ${ret[4]} علبة، تشغيلة ${ret[0]}، باقي ${ret[2]} يوم فقط على الانتهاء`); kinds.push('returgent'); }
      else if (ret[2] >= 180) { notes.push(`قابل للإرجاع إلى ${ret[8]} (شركة رئيسية): ${ret[4]} علبة، تشغيلة ${ret[0]}`); kinds.push('ret'); } }
    if (!x.mo && bl.some(r => r[3] === 'راكد') && rnd() < 0.15) { notes.push('وصلت كمية جديدة من هذا الصنف رغم وجود تشغيلة راكدة، أوقف الطلب حتى تُصرف القديمة'); kinds.push('rebuy'); }
    if (!notes.length) return;
    const last = bl.map(r => r[5]).filter(Boolean).sort().at(-1) || '', idle = x.mo ? null : Math.min(...bl.map(r => r[7]));
    const vc = Math.round(x.st * cost[i]), vp = Math.round(x.st * price[i]);
    b[bn].alerts.push([i, x.cls || clsOf(0, idle), x.st, vc, vp, x.mo, last, idle, r1(risk), Math.round(r1(risk) * price[i] + (exp0 ? vp : 0) + (ab ? 50 : 0)), notes, kinds, bl]);
  });
});
const sumOf = (bn, admin) => {
  const B = b[bn], cs = l => ({ n: 0, c: 0, p: 0, l }), sx = { stag: cs('راكد'), risk: cs('مهدد بالركود'), excess: cs('فائض عن الحركة'), aband: cs('تشغيلة متروكة') };
  for (const r of B.stag) for (const v of Object.values(sx)) if (v.l === r[0]) { v.n++; v.c += r[9]; v.p += r[10]; }
  const j = BR.indexOf(bn), cls = {}, al = { exp: 0, risk: 0, aband: 0, rebuy: 0, elsewhere: 0, ret: 0, returgent: 0 };
  let items_ = 0, sc = 0, sp = 0;
  S.forEach((row, i) => { const x = row[j]; if (!x.st) return; items_++; sc += x.st * cost[i]; sp += x.st * price[i]; if (x.cls) cls[x.cls] = (cls[x.cls] || 0) + 1; });
  for (const a of B.alerts) for (const k of a[11]) al[k]++;
  const ordQ = B.short.reduce((a, r) => a + r[9], 0), oc = B.short.reduce((a, r) => a + r[9] * cost[r[0]], 0), op = B.short.reduce((a, r) => a + r[9] * price[r[0]], 0);
  const tv = side => B[side].reduce((a, r) => a + r[2] * price[r[1]], 0);
  const fin = v => ({ n: v.n, c: admin ? v.c : null, p: v.p });
  return { items: items_, stock_c: admin ? Math.round(sc) : null, stock_p: Math.round(sp), cls, below: B.short.length, ord_c: admin ? Math.round(oc) : null, ord_p: Math.round(op),
    ord_n: B.short.filter(r => r[9] > 0).length, tin_n: B.tin.length, tin_p: Math.round(tv('tin')), tout_n: B.tout.length, tout_p: Math.round(tv('tout')),
    stag: fin(sx.stag), risk: fin(sx.risk), excess: fin(sx.excess), aband: fin(sx.aband), alerts: al, _q: ordQ };
};
const hideCost = B => ({ ...B, alerts: B.alerts.map(r => { const x = r.slice(); x[3] = null; return x; }), stag: B.stag.map(r => { const x = r.slice(); x[9] = null; return x; }) });
// prices for «أرصدة الأصناف» (same shape as inv_app.mjs): [item, card price, cost|null, batches [[branch, batch no, expiry, qty, price]],
//   (batch: + cost per box, management only) policy [[name, price, discount %]] (not used in the price), promotions [[code, title, type, qty needed, discount %, max qty, price, end, branches]],
//   vat %, preferred-list incentive % (0 or null if not on the preferred list), last purchase invoices (management only, see lastcost_build.mjs)]
let seed2 = 7310; const rnd2 = () => { seed2 = (seed2 * 1103515245 + 12345) % 2147483648; return seed2 / 2147483648; };
const INC_P = [2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10];
const PXI = stock.map(([i]) => {
  const bat = [];
  BR.forEach((bn, j) => { const x = S[i][j]; if (!x.st) return; bat.push([bn, 'B' + (1000 + Math.floor(rnd2() * 9000)), addDays(TODAY, 30 + Math.floor(rnd2() * 800)), x.st, rnd2() < 0.15 ? Math.round(price[i] * 1.08 * 100) / 100 : price[i], Math.round(cost[i] * (0.85 + rnd2() * 0.2) * 100) / 100]); });
  const pol = rnd2() < 0.2 ? [['First', Math.round(price[i] * (rnd2() < 0.5 ? 1 : 0.95) * 100) / 100, Math.round(rnd2() * 300) / 10]] : [];
  const pro = rnd2() < 0.18 ? [[String(100 + i), rnd2() < 0.5 ? 'عرض تجريبي خصم مباشر' : 'عرض تجريبي 1+1', rnd2() < 0.5 ? 1 : 3, rnd2() < 0.6 ? 1 : 2, [10, 15, 20, 25, 30, 50][Math.floor(rnd2() * 6)], 1000, 0, '2026-12-30', BR.filter(() => rnd2() < 0.7)]] : [];
  const inc = i === N ? 7 : (rnd2() < 0.26 ? INC_P[Math.floor(rnd2() * INC_P.length)] : 0);
  return [i, bat, pol, pro, inc];
});
// the last purchase invoices of every item, in the shape of branchflow's bf_buy; every 6th has its free goods on an invoice of their own
const BUY = []; let bn = 5000;
items.forEach((_, i) => {
  if (i % 17 === 3) return;   // never bought: only the item's cost is shown
  for (let k = 0, n = 1 + i % 4; k < n; k++) {
    const d = addDays(TODAY, -(4 + i % 20 + k * 47)), sup = String((i + (k === 1 ? 1 : 0)) % SUP.length), q = 10 + (i * 7 + k * 5) % 50, c = cost[i] * (1 - k * (i % 3 - 1) * 0.03), row = (inv, x) => BUY.push({ inv: String(inv), code: String(inv), d, sup, item: String(i), batch: 'x', q: String(q), bonus: '0', net: '0', hnet: '0', addd: '0', ...x });
    row(bn++, { net: String(q * c), hnet: String(q * c) }); if (i % 6 === 0 && !k) row(bn++, { q: String(Math.ceil(q / 5)) });
  }
});
const LAST = lastCosts(BUY, SUP.map((s, k) => ({ SupplierId: String(k), SupplierName: s[0] })), () => 1);
const pxFor = (admin, only) => PXI.map(([i, bat, pol, pro, inc]) => [i, price[i], admin ? cost[i] : null, (only ? bat.filter(b => b[0] === only) : bat).map(b => admin ? b : [...b.slice(0, 5), null]), pol, pro.filter(p => !only || !p[8].length || p[8].includes(only)), items[i][2] === 'دواء' ? 0 : 15, inc, ...(admin && LAST.has(String(i)) ? [LAST.get(String(i))] : [])]);   // VAT % + preferred-list incentive %
const invBase = { generated: NOW, data_time: '2026-12-10 17:45', branches: BR, rules: { COVER_MIN, COVER_MAX, FAST_90: 30, MED_90: 9 }, stock, items };
const invAll = { ...invBase, px: pxFor(true, null), scope: 'all', b: Object.fromEntries(BR.map(n => [n, { ...b[n], sum: sumOf(n, true) }])), order, company: Object.values(company) };
const entries = [], partsDocs = {};
const scopes = [['admin', invAll], ...BR.map(n => [n, { ...invBase, px: pxFor(false, n), scope: 'branch', b: { [n]: { ...hideCost(b[n]), sum: sumOf(n, false) } } }])];
scopes.forEach(([who, data], si) => {
  const pw = PW[who], gz = zlib.gzipSync(Buffer.from(JSON.stringify(data)));
  const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync(Buffer.from(pw, 'utf8'), s, ITER, 32, 'sha256');
  const enc = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return [iv.toString('base64'), Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64')]; };
  const [ci, cc] = enc(Buffer.from('ok')), [iv, ct] = enc(gz), parts = [];
  for (let k = 0; k * 700000 < ct.length; k++) { const id = `inv_p${si}_${k}`; partsDocs[id] = ct.slice(k * 700000, (k + 1) * 700000); parts.push(id); }
  entries.push({ s: s.toString('base64'), ci, cc, i: iv, parts });
});
for (const [id, part] of Object.entries(partsDocs)) write(id, { part });
write('inv_index', { vault: JSON.stringify({ iter: ITER, entries: entries.sort(() => rnd() - 0.5) }), stamp: NOW, data_time: invBase.data_time });

// =====================================================================
// Purchasing (same shape as po_app.mjs on the management PC)
// =====================================================================
{
  const PS = SUP.map(([n, t], k) => [String(9100 + k), n, t, [30, 60, 90][k % 3], 1]);
  const poItems = items.map((x, i) => [x[0], x[1], x[2], x[3], '']);
  const sIx = () => ri(0, PS.length - 1);
  const poOrder = order.map(([cat, sn, i, qs, t, v]) => [i, t, qs, cost[i], price[i], sIx(), S[i].reduce((a, x) => a + x.st, 0), r1(S[i].reduce((a, x) => a + x.mo, 0))]);
  const hist = [];
  items.forEach((_, i) => {
    if (rnd() < 0.35) return;
    const n = ri(1, 4), a = [];
    for (let k = 0; k < n; k++) a.push([sIx(), addDays(TODAY, -ri(5 + k * 40, 40 + k * 60)), Math.round(cost[i] * (0.88 + rnd() * 0.24) * 100) / 100, ri(2, 60), ri(5, 40), rnd() < 0.1 ? ri(1, 4) : 0]);
    hist.push([i, a.sort((x, y) => y[1].localeCompare(x[1]))]);
  });
  const supstat = PS.map((_, k) => [k, ri(20000, 400000), ri(30, 900), ri(10, 200), ri(2, 14), addDays(TODAY, -ri(1, 40)), ri(8, 35)]);
  const open = [], bal = [];
  PS.forEach((s, k) => {
    let b = 0, over = 0, d7 = 0, d30 = 0;
    for (let n = 0; n < ri(1, 6); n++) {
      const d = addDays(TODAY, -ri(10, 120)), due = addDays(d, s[3]), net = ri(2000, 60000), rest = rnd() < 0.3 ? Math.round(net * rnd()) : net, dd = daysTo(due);
      open.push([k, 'PI-' + ri(1000, 9999), 'S' + ri(100, 999), d, due, net, rest]); b += rest;
      if (dd < 0) over += rest; else if (dd <= 7) d7 += rest; else if (dd <= 30) d30 += rest;
    }
    bal.push([k, b, over, d7, d30, rnd() < 0.4 ? ri(500, 8000) : 0, 0]);
  });
  // ICP debt ageing as of today / this month's 30th / next month's 30th, and the owner's supplier status (term days, ت, م)
  const ME = d => { const x = new Date(d + 'T12:00:00Z'), last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); return d.slice(0, 8) + String(Math.min(30, last)).padStart(2, '0'); };
  const nextMonth = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + 1); return x.toISOString().slice(0, 10); };
  const agDates = [TODAY, ME(TODAY), ME(nextMonth(TODAY))], agRows = {};
  for (const ad of agDates) {
    const m = new Map();
    for (const o of open) { const age = Math.round((Date.parse(ad) - Date.parse(o[3])) / 864e5), k = age < 30 ? 0 : age < 60 ? 1 : age < 90 ? 2 : age < 120 ? 3 : 4; const a = m.get(o[0]) || [0, 0, 0, 0, 0, 0]; a[0] += o[6]; a[k + 1] += o[6]; m.set(o[0], a); }
    agRows[ad] = [...m].map(([k, a]) => [k, ...a]);
  }
  // ICP supplier ledger (what the app ages for any date): invoice credit on its date (unpaid part as q), payments as debits
  const trsM = new Map();
  for (const o of open) { const a = trsM.get(o[0]) || []; a.push([o[3], o[5], o[6]]); if (o[5] > o[6]) a.push([addDays(o[3], 20) > TODAY ? TODAY : addDays(o[3], 20), -(o[5] - o[6]), 0]); trsM.set(o[0], a); }
  const trs = [...trsM].map(([k, a]) => [k, a.sort((x, y) => x[0].localeCompare(y[0]))]);
  const terms = PS.map((_, k) => [k, ['60', '30', '90', 'ت', 'م', '45', 'ت', '60'][k % 8]]).filter(([k]) => k % 9 !== 4);
  const PO = { generated: NOW, data_time: '2026-12-10 17:45', inv_time: '2026-12-10 17:45', branches: BR, items: poItems, sups: PS, order: poOrder, hist, supstat, bal, open, ag: { dates: agDates, rows: agRows }, trs, terms };
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(PO))), s0 = crypto.randomBytes(16), key = crypto.pbkdf2Sync(Buffer.from(PW.admin, 'utf8'), s0, ITER, 32, 'sha256');
  const enc = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return [iv.toString('base64'), Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64')]; };
  const [ci, cc] = enc(Buffer.from('ok')), [iv, ct] = enc(gz);
  write('po_p0_0', { part: ct });
  write('po_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s0.toString('base64'), ci, cc, i: iv, parts: ['po_p0_0'] }] }), stamp: NOW, data_time: PO.data_time });
}

// =====================================================================
// Sales (same shape as the real sales builder)
// =====================================================================
const SCATS = ['دواء', 'تجميل', 'مستلزمات', 'حليب', 'حفايض', 'شركات'];
function salesMonth(month, dim, elapsed, complete) {
  const remaining = Math.max(dim - elapsed, 0), toDate = complete ? `${month}-${dim}` : TODAY;
  const kpis = (net, target, list_net, list_target, list_base) => {
    const due = target * elapsed / dim, ldue = list_target * elapsed / dim, dt = target / dim, need = remaining ? Math.max(target - net, 0) / remaining : 0;
    return { net, target, due, ach_due: due ? net / due : null, ach_month: target ? net / target : null, daily_target: dt, avg_daily: net / elapsed,
      need_daily: need, need_pct: dt ? need / dt : null, gap: due - net, list_net, list_target, list_ach_due: ldue ? list_net / ldue : null,
      list_ach_month: list_target ? list_net / list_target : null, list_share: list_base ? list_net / list_base : null,
      list_need_daily: remaining ? Math.max(list_target - list_net, 0) / remaining : 0 };
  };
  const days = Array.from({ length: Math.ceil(elapsed) }, (_, d) => `${month}-${String(d + 1).padStart(2, '0')}`);
  const branches = BR.map((bn, j) => {
    const target = ri(18, 45) * 10000, list_target = Math.round(target * 0.08), np = ri(2, 4), phs = [];
    for (let k = 0; k < np; k++) {
      const name = `صيدلي تجريبي ${j + 1}-${k + 1}`, perDay = target / dim / np * (0.75 + rnd() * 0.5);
      const daily = Object.fromEntries(days.map(d => [d, Math.round(perDay * (0.6 + rnd() * 0.8))])), list_daily = Object.fromEntries(days.map(d => [d, Math.round(perDay * 0.08 * rnd() * 2)]));
      const achieved = Object.values(daily).reduce((a, v) => a + v, 0), points = Math.round(achieved * 0.01), returns_vat = Math.round(achieved * 0.02);
      const net_vat = achieved + points, gross_vat = net_vat + returns_vat, list_net = Object.values(list_daily).reduce((a, v) => a + v, 0);
      const categories = SCATS.map(c => { const net = Math.round(achieved / 1.15 * (c === 'دواء' ? 0.5 : 0.1) * (0.6 + rnd() * 0.8)), cst = Math.round(net * (0.65 + rnd() * 0.15)); return { name: c, net, cost: cst, profit: net - cst }; }).sort((x, y) => y.net - x.net);
      const cat_total = categories.reduce((a, c) => a + c.net, 0), cst = categories.reduce((a, c) => a + c.cost, 0);
      const today = complete ? 0 : daily[TODAY] || 0;
      phs.push({ name, net: Math.round(achieved / 1.15), net_vat, points, invoices: ri(300, 1200), returns_vat, gross_vat, list_net, incentive: Math.round(list_net * 0.05),
        list_items: Array.from({ length: 5 }, (_, q) => { const net = ri(200, 2000), rate = [2, 3, 5, 7, 10][q]; return { item: items[(j * 13 + k * 5 + q) % N][1], code: items[(j * 13 + k * 5 + q) % N][0], net, qty: ri(5, 80), incentive: Math.round(net * rate) / 100, rate, pub: Math.round(net * 1.05 * 100) / 100, cost: Math.round(net * 1.05 * [0.62, 0.7, 0.75, 0.8, 0.88][(j + k + q) % 5] * 100) / 100, uncosted: 0, net_costed: Math.round(net * [1, 0.97, 1, 0.9, 1][(j + q) % 5] * 100) / 100 }; }).sort((x, y) => y.net - x.net),
        today_vat: today, today_points: 0, today_returns: 0, today_invoices: complete ? 0 : ri(10, 60),
        pay: { 'كاش': Math.round(net_vat * 0.45), 'فيزا': Math.round(net_vat * 0.4), stc: Math.round(net_vat * 0.1), 'آجل': 0, 'نقاط': points },
        daily, list_daily, uncosted_net: 0, achieved, today, list_today: complete ? 0 : list_daily[TODAY] || 0, categories, cat_total, cost: cst, profit: cat_total - cst,
        margin: cat_total ? (cat_total - cst) / cat_total : null });
    }
    const tot = phs.reduce((a, p) => a + p.achieved, 0), ct = phs.reduce((a, p) => a + p.cat_total, 0), sum = f => phs.reduce((a, p) => a + (p[f] || 0), 0);
    phs.forEach(p => { p.kpi = kpis(p.achieved, target / np, p.list_net, list_target / np, p.cat_total); p.share = tot ? p.achieved / tot : null; });
    const categories = SCATS.map(c => { const net = phs.reduce((a, p) => a + p.categories.find(x => x.name === c).net, 0), cst = phs.reduce((a, p) => a + p.categories.find(x => x.name === c).cost, 0); return { name: c, net, cost: cst, profit: net - cst }; }).sort((x, y) => y.net - x.net);
    const bcost = categories.reduce((a, c) => a + c.cost, 0);
    return { key: bn, name: bn, pharmacy: 'صيدلية تجريبية - ' + bn, has_data: true, kpi: kpis(tot, target, sum('list_net'), list_target, ct),
      incentive: sum('incentive'), net_vat: sum('net_vat'), points: sum('points'), today: sum('today'), list_today: sum('list_today'), cat_total: ct, categories,
      cost: bcost, profit: ct - bcost, margin: ct ? (ct - bcost) / ct : null, uncosted_net: 0,
      daily: days.map(d => ({ day: d, net: phs.reduce((a, p) => a + p.daily[d], 0), list: phs.reduce((a, p) => a + p.list_daily[d], 0),
        by: Object.fromEntries(phs.map(p => [p.name, p.daily[d]])), lby: Object.fromEntries(phs.map(p => [p.name, p.list_daily[d]])) })),
      pharmacists: phs.sort((x, y) => y.achieved - x.achieved) };
  }).sort((a, c) => (c.kpi.ach_due || 0) - (a.kpi.ach_due || 0));
  return { month, complete, has_target: true, date: toDate, data_time: complete ? `${month}-${dim} 23:59` : '2026-12-10 17:45', days_in_month: dim,
    elapsed, remaining: Math.round(remaining * 100) / 100, source: 'demo', generated: NOW, list_items_all: true, branches };
}
const PRIVATE = new Set(['cost', 'profit', 'margin', 'uncosted_net', 'pub', 'uncosted', 'net_costed']);   // owner's management data only
const strip = o => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !PRIVATE.has(k)).map(([k, v]) => [k, strip(v)])) : o;
const seal = (obj, pw) => { const { s, i, c } = sealRaw(Buffer.from(JSON.stringify(obj)), pw); return { s, i, c }; };
const cur = salesMonth('2026-12', 31, 9.74, false), prev = salesMonth('2026-11', 30, 30, true);
const blobs = [seal({ ...cur, scope: 'all', archive_months: [prev.month] }, PW.admin), ...cur.branches.map(br => seal(strip({ ...cur, scope: 'branch', branches: [br] }), PW[br.name]))];
write('current', { vault: JSON.stringify({ iter: ITER, blobs: blobs.sort(() => rnd() - 0.5) }), stamp: NOW, data_time: cur.data_time, month: cur.month });
write('arch_' + prev.month, { vault: JSON.stringify({ iter: ITER, blobs: [seal({ ...prev, scope: 'all' }, PW.admin)] }), stamp: NOW, month: prev.month });

// =====================================================================
// Item count «جرد الأصناف» (same shape as count_app.mjs on the management PC; management password only)
// =====================================================================
{
  const from = addDays(TODAY, -365), sups = SUP.map(s => s[0]);
  const citems = items.map((x, i) => [x[0], x[1], x[2], x[3], price[i], cost[i], i % 9 === 8 ? -1 : ri(0, sups.length - 1), rnd() < 0.5 ? 1 : 0, 'b', BR.map((_, b) => S[i][b].st ? Math.round(price[i] * (0.95 + rnd() * 0.1) * 100) / 100 : null), x[2] === 'دواء' ? 0 : 15]);
  const cur = items.map((_, i) => BR.map((_, b) => S[i][b].st));
  const mv = items.map((_, i) => {
    const a = [];
    BR.forEach((_, b) => {
      const mo = S[i][b].mo; if (!mo) return;
      for (let d = 0; d <= 365; d++) {
        if (rnd() > Math.min(0.8, mo / 30)) continue;
        const so = ri(1, 2), re = rnd() < 0.05 ? 1 : 0; let net = re - so;
        if (rnd() < 0.04) net += ri(5, 20);
        a.push(d, b, so, re, net);
      }
    });
    return a;
  });
  const CNT = { data_time: NOW, from, to: TODAY, branches: BR, sups, cost: true, items: citems, cur, mv };
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(CNT))), s0 = crypto.randomBytes(16), key = crypto.pbkdf2Sync(Buffer.from(PW.admin, 'utf8'), s0, ITER, 32, 'sha256');
  const enc = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return [iv.toString('base64'), Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64')]; };
  const [ci, cc] = enc(Buffer.from('ok')), [iv, ct] = enc(gz);
  write('cnt_p0_0', { part: ct });
  write('cnt_index', { vault: JSON.stringify({ iter: ITER, entries: [{ s: s0.toString('base64'), ci, cc, i: iv, parts: ['cnt_p0_0'] }] }), stamp: NOW, data_time: NOW });
}

// =====================================================================
// Reports «التقارير» (same shape as reports.mjs on the management PC): one invented report, all branches for "demo",
// each branch its own rows for "demo1".."demo5"
// =====================================================================
{
  const cols = [['BranchId', 'الفرع'], ['hour_of_day', 'الساعة'], ['invoices', 'عدد الفواتير'], ['net_with_vat', 'صافي المبيعات'], ['avg_invoice', 'متوسط الفاتورة']];
  const rows = [];
  for (const b of BR) for (let h = 8; h <= 23; h++) { const n = ri(5, 60), v = Math.round(n * (40 + rnd() * 60) * 100) / 100; rows.push([b, h, n, v, Math.round(v / n * 100) / 100]); }
  const rep = r => ({ id: 'sales_by_hour', title: 'المبيعات حسب ساعات اليوم', description: 'بيانات تجريبية مخترعة.', audience: 'branch', screen: false, data_time: NOW, columns: cols, totals: ['invoices', 'net_with_vat'], rows: r });
  const scopes = [[PW.admin, rows], ...BR.map(b => [PW[b], rows.filter(r => r[0] === b)])];
  const entries = [];
  scopes.forEach(([pw, r], n) => {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ data_time: NOW, reports: [rep(r)] }))), s0 = crypto.randomBytes(16), key = crypto.pbkdf2Sync(Buffer.from(pw, 'utf8'), s0, ITER, 32, 'sha256');
    const enc = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return [iv.toString('base64'), Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64')]; };
    const [ci, cc] = enc(Buffer.from('ok')), [iv, ct] = enc(gz);
    write(`rep_p${n}_0`, { part: ct }); entries.push({ s: s0.toString('base64'), ci, cc, i: iv, parts: [`rep_p${n}_0`] });
  });
  write('rep_index', { vault: JSON.stringify({ iter: ITER, entries }), stamp: NOW, data_time: NOW });
}

// =====================================================================
// Live stock «تحويلات عاجلة» (same shape as inv_live.mjs): no stock changes, only the last 7 days of sales, invented
// from the monthly sales; for "demo" all pharmacies, for "demo1".."demo5" their own sales
// =====================================================================
{
  const rs = [];
  stock.forEach(([i, st, mo]) => { const a = []; BR.forEach((_, j) => { for (let d = 0; d < 7; d++) if (mo[j] && rnd() < Math.min(0.9, mo[j] / 30)) a.push([d, j, ri(1, 2)]); }); if (a.length) rs.push([i, a]); });
  const live = bs => ({ base: NOW, data_time: NOW, day: TODAY, s: [], b: [], rs: rs.map(([i, a]) => [i, a.filter(v => bs.includes(v[1]))]).filter(r => r[1].length) });
  const entries = [[PW.admin, live(BR.map((_, j) => j))], ...BR.map((b, j) => [PW[b], live([j])])].map(([pw, obj]) => {
    const s0 = crypto.randomBytes(16), key = crypto.pbkdf2Sync(Buffer.from(pw, 'utf8'), s0, ITER, 32, 'sha256');
    const enc = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return [iv.toString('base64'), Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64')]; };
    const [ci, cc] = enc(Buffer.from('ok')), [iv, ct] = enc(zlib.gzipSync(Buffer.from(JSON.stringify(obj))));
    return { s: s0.toString('base64'), ci, cc, i: iv, c: ct };
  });
  write('inv_live', { vault: JSON.stringify({ iter: ITER, entries }), stamp: NOW + ' demo', base: NOW, data_time: NOW });
}

// =====================================================================
// «مبيعات العملاء والنقاط»: invented customers with phone numbers 0500000001.. (cust/*, see tools/cust_seal.mjs)
// Test number: 0500000001 (a monthly chronic medicine whose refill is late)
// =====================================================================
{
  const CDIR = path.join(OUT, 'cust'); fs.mkdirSync(CDIR, { recursive: true });
  for (const f of fs.readdirSync(CDIR)) fs.unlinkSync(path.join(CDIR, f));
  const FN = ['أحمد', 'محمد', 'خالد', 'سارة', 'نورة', 'فهد', 'ريم', 'عبدالله', 'منى', 'ياسر', 'هند', 'سلطان', 'لمى', 'تركي', 'دانة'];
  const LN = ['التجريبي', 'المثالي', 'النموذجي', 'الافتراضي', 'الوهمي'];
  const USERS = Object.fromEntries(BR.map((b, j) => [b, [1, 2, 3].map(k => `صيدلي ${j + 1}-${k} (تجريبي)`)]));
  const RATE = { 'دواء': 10, 'تجميل': 30, 'حليب': 20, 'حفايض': 20, 'مستلزمات': 20, 'شركات': 10 };   // PointPercentage %
  const customers = [], invoices = [], lines = [], counts = [];
  const NC = 400; let invNo = 1;
  const sale = (cid, dt, br, its) => {
    const id = 'S' + (invNo++), ln = its.map(i => { const q = ri(1, 2); return { inv: id, code: items[i][0], name: items[i][1], cat: items[i][2], qty: q, net: r1(price[i] * q) }; });
    const net = r1(ln.reduce((a, l) => a + l.net, 0)), earned = r1(ln.reduce((a, l) => a + l.net * (RATE[l.cat] || 1) / 100, 0)), spent = rnd() < 0.12 ? ri(5, 40) : 0;
    invoices.push({ id, cid, dt, br, user: pick(USERS[br]), net, earned, spent, ret: false }); lines.push(...ln);
    if (rnd() < 0.03) invoices.push({ id: id + 'R', cid, dt: addDays(dt.slice(0, 10), ri(0, 3)) + ' 12:00', br, user: pick(USERS[br]), net: ln[0].net, earned: 0, spent: 0, ret: true });
  };
  const hm = () => ` ${String(ri(9, 23)).padStart(2, '0')}:${String(ri(0, 59)).padStart(2, '0')}`;
  for (let c = 0; c < NC; c++) {
    const cid = 'C' + (c + 1), phone = '05' + String(c + 1).padStart(8, '0'), home = pick(BR);
    customers.push({ cid, name: `${pick(FN)} ${pick(LN)}`, phone, created: addDays(TODAY, -ri(5, 700)), by: pick(USERS[home]) });
    const kind = c === 0 ? 'chronic' : rnd() < 0.25 ? 'chronic' : rnd() < 0.5 ? 'regular' : 'casual';
    const start = ri(5, 700), lost = c === 0 ? 0 : rnd() < 0.18 ? ri(130, 400) : rnd() < 0.2 ? ri(50, 110) : kind === 'chronic' && rnd() < 0.4 ? ri(35, 80) : 0, med = ri(0, items.length - 1);
    const gap = kind === 'chronic' ? ri(25, 35) : kind === 'regular' ? ri(20, 60) : ri(60, 200);
    for (let d = start; d >= Math.max(lost, c === 0 ? 40 : 0); d -= Math.max(5, gap + ri(-3, 3))) {
      const br = rnd() < 0.8 ? home : pick(BR), its = new Set(kind === 'chronic' ? [med] : []);
      while (its.size < ri(1, 4)) its.add(ri(0, items.length - 1));
      sale(cid, addDays(TODAY, -d) + hm(), br, [...its]);
    }
  }
  // all invoices per month / branch / pharmacist (customer invoices are about 35% of them)
  const mk = new Map();
  for (const v of invoices) { if (v.ret) continue; const k = v.dt.slice(0, 7) + '|' + v.br + '|' + v.user, o = mk.get(k) || { month: v.dt.slice(0, 7), br: v.br, user: v.user, inv: 0, net: 0, cinv: 0, cnet: 0 }; o.cinv++; o.cnet += v.net; mk.set(k, o); }
  for (const o of mk.values()) { const f = 1.8 + rnd() * 2.2; o.inv = Math.round(o.cinv * f); o.net = r1(o.cnet * f * (0.75 + rnd() * 0.15)); o.cnet = r1(o.cnet); counts.push(o); }
  const bal = new Map(); for (const v of invoices) { const b = bal.get(v.cid) || { cid: v.cid, bal: 0, earned: 0, spent: 0 }; b.earned += v.earned; b.spent += v.spent; bal.set(v.cid, b); }
  const balances = [...bal.values()].map(b => ({ ...b, earned: r1(b.earned), spent: r1(b.spent), bal: r1(Math.max(0, b.earned - b.spent)) }));
  const rules = { point_value: 0.1, point_count: 100, point_money: 10, cats: Object.entries(RATE).map(([cat, r]) => ({ cat, rate: r, note: 'تجريبي' })) };
  const out = buildCustomers({ customers, invoices, lines, balances, counts, rules, today: TODAY });
  out.rules.warn = [['بطحاء', '2026-11-20']];   // the screen's warning for a branch whose customer numbers stopped reaching ICP (as the PC adds it)
  const ck = crypto.createHash('sha256').update('demo customers key').digest(), ak = crypto.createHash('sha256').update('demo analytics key').digest(), cw = (id, fields) => fs.writeFileSync(path.join(CDIR, id + '.json'), JSON.stringify(doc(fields)));
  for (const [k, card] of out.docs) cw(CS.docId(ck, k), { v: CS.seal(ck, card) });
  const an = CS.split(CS.seal(ak, { ...out.an, data_time: NOW }), 'an_').map(([id, part]) => (cw(id, { part }), id));
  const dir = CS.split(CS.seal(ak, out.dir), 'dir_').map(([id, part]) => (cw(id, { part }), id));
  cw('index', { vault: JSON.stringify(CS.vault([[PW.admin, true], ...BR.map(b => [PW[b], false])], ck, ak)), an: JSON.stringify(an), dir: JSON.stringify(dir), rules: CS.seal(ck, out.rules), data_time: NOW });
  console.log('customers demo:', out.docs.size, 'cards,', normPhone('0500000001'));
}
console.log('demo written to', OUT, fs.readdirSync(OUT).join(' '));

// «مراجعة التسعير» (its own generator, so it can also be rebuilt alone)
await import('./make_demo_pricing.mjs');
// «حصر الرواكد والأوفر ستوك»
await import('./make_demo_stagnant.mjs');

// «تقرير المشتريات» (its own generator too)
await import('./make_demo_purreport.mjs');

// «حركة بضاعة الفروع» (its own generator too)
await import('./make_demo_branchflow.mjs');

// «جرد الموردين» (its own generator too, from the demo count above)
await import('./make_demo_supcount.mjs');

// «ساعات الذروة» (its own generator too)
await import('./make_demo_rush.mjs');

// «المبيعات والربح» in the item count (its own generator too, from the demo count above)
await import('./make_demo_itemprofit.mjs');

// «اعمل طلبية الفرع» (its own generator too, from the demo count above)
await import('./make_demo_orders.mjs');

// «الترسية» (its own generator too, from the demo count above)
await import('./make_demo_award.mjs');
