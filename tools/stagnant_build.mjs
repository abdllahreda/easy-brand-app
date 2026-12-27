// «حصر الرواكد والأوفر ستوك»: turns the READ-ONLY ICP exports into the data the screen shows (shape described in public/stagnant-calc.js).
// Shared by the management PC (stagnant_app.mjs keeps a copy of this file next to it) and the demo (make_demo_stagnant.mjs). No files, no network here.
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const day = d => Math.round(Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') / 864e5), DATE = /^\d{4}-\d{2}-\d{2}/;
const ds = d => DATE.test(String(d || '')) ? String(d).slice(0, 10) : '';
const max = (a, b) => (!a ? b : !b ? a : a > b ? a : b), min = (a, b) => (!a ? b : !b ? a : a < b ? a : b);
const ROAD = 6, OUT = ['43', '44'];
export const SHOPS = ['47', '48', '21', '22', '23'], WH = ['49', '46', '42'];     // pharmacies in the order of the other screens; warehouses = place 5 (the damaged / expired stores 43 and 44 are left out)
export const CATS = ['أدوية', 'تجميل', 'مستلزمات', 'حليب', 'حفايض'];              // shown first, in this order; ICP's own name for the first one is «دواء»
const NAME = { 'دواء': 'أدوية' };
const OWN = /^\s*easy\s*brand/i;                                                  // ICP enters opening stock as an "invoice" from the company itself: not a purchase
const BONUS_DAYS = 45, MONTHS = 12, KEEP = 6;
// the date n calendar months before d (yyyy-mm-dd), clamped to the end of the month
export const monthsBack = (d, n) => { const [y, m, dd] = d.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 - n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); };

// the owner's supplier status from his payables sheet («60» = payment term in days, «ت» = consignment, «م» = problem), matched by name to ICP suppliers.
// A supplier missing there takes his earlier list (types: code -> 1 consignment, 2 main company = has a payment term, days not stated: «س»).
const nn = s => String(s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[()\[\]{}\-_.,]/g, ' ').replace(/\s+/g, ' ').trim();
export function supplierStatus(suppliers, status, types) {
  const out = new Map(), S = suppliers.map(r => [r.SupplierId, nn(r.SupplierName)]);
  for (const [name, v] of Object.entries(status || {})) {
    const n = nn(name); let hit = S.filter(s => s[1] === n);
    if (!hit.length) hit = S.filter(s => s[1].length > 6 && (s[1].includes(n) || n.includes(s[1]))).slice(0, 1);
    for (const [id] of hit) if (!out.has(id)) out.set(id, String(v).trim());
  }
  const T = new Map((types || []).map(r => [String(r.SupplierCode).trim(), String(r.Type).trim()]));
  for (const r of suppliers) { const t = T.get(String(r.SupplierCode).trim()); if (!out.has(r.SupplierId) && (t === '1' || t === '2')) out.set(r.SupplierId, t === '1' ? 'ت' : 'س'); }
  return out;
}

// T = the export tables as arrays of row objects. hsales / hreturns = the days before the ones in sales / returns (back to the first day in ICP);
// road = the transfer voucher lines that were not received when the stock was read [{ code, sent, fr, tobr, ItemId, BatchId, BatchNo, ExpiryDate, q, batch_price, batch_unit }]:
// ICP takes the goods off the sender when they are sent, so until the receipt they are in no balance («محوّلة وفي الطريق», place 6, owner 2026-12-27);
// trips = the received ones that spent at least a night on the road, plus the open ones [{ d, rd, sent, rec, fr, tobr, item, q }]: d / rd = the days the movements count them out of
// the sender and into the receiver (invoice dates; ICP copies the first into the second), sent / rec = the days it really happened, rd = rec = '' when still open;
// moves = [table, ...] of stock movements per place, item and day over the whole history (pharmacies and warehouses), for the stock on the day of a purchase
export function buildStagnant(T, dataTime) {
  const today = dataTime.slice(0, 10), start = monthsBack(today, MONTHS), edge = Array.from({ length: MONTHS + 1 }, (_, k) => monthsBack(today, k));
  const agent = Object.fromEntries(T.agents.map(r => { const n = r.AgentName.trim(); return [r.AgentId, NAME[n] || n]; }));
  const branches = SHOPS.map(id => { const n = (T.branches.find(r => r.BranchId === id) || {}).BranchName || id; return (n.includes('(') ? n.slice(n.lastIndexOf('(') + 1) : n).replace(/[\s)]+$/, '').trim(); });
  const place = b => { const j = SHOPS.indexOf(b); return j >= 0 ? j : WH.includes(b) ? SHOPS.length : -1; };
  const supName = new Map(T.suppliers.map(r => [r.SupplierId, r.SupplierName.trim()])), status = supplierStatus(T.suppliers, T.terms, T.types);
  const own = new Set(T.suppliers.filter(r => OWN.test(r.SupplierName)).map(r => r.SupplierId));
  const IT = new Map(T.items.map(r => [r.ItemId, r])), unit = new Map(T.units.map(r => [r.ItemUnitId, f(r.UnitRatio) || 1]));
  const ratio = i => Math.max(1, Math.trunc(f(IT.get(i)?.big_ratio)) || 1);
  const group = (rows, key) => { const m = new Map(); for (const r of rows) { const a = m.get(r[key]); if (a) a.push(r); else m.set(r[key], [r]); } return m; };
  const BUY = group(T.buy, 'item'), RET = group(T.ret, 'item'), IN = group(T.in, 'item'), BCX = group(T.barcodes, 'item');
  const stock = new Map(), bought = new Set(T.buy.filter(r => !own.has(r.sup)).map(r => r.item)), want = i => stock.has(i) || bought.has(i) && IT.has(i);
  for (const r of T.batches) { const j = place(r.BranchId), q = f(r.Balance); if (j < 0 || q <= 0) continue; const a = stock.get(r.ItemId) || []; a.push({ j, b: r.BatchId, no: String(r.BatchNo || '').trim(), exp: ds(r.ExpiryDate), q, r }); stock.set(r.ItemId, a); }
  // transfers on the road (what goes to the damaged / expired stores is leaving the company's stock)
  for (const r of T.road || []) if (!OUT.includes(r.tobr) && f(r.q) > 0) { const a = stock.get(r.ItemId) || []; a.push({ j: ROAD, b: r.BatchId, no: String(r.BatchNo || '').trim(), exp: ds(r.ExpiryDate), q: f(r.q), r }); stock.set(r.ItemId, a); }

  // net sales per item, pharmacy and day (smallest unit, the whole history), and the last sale ever for what the history does not have
  const S = new Map(); let base = today;
  for (const [rows, sign] of [[T.hsales || [], 1], [T.sales, 1], [T.hreturns || [], -1], [T.returns, -1]]) for (const r of rows) {
    if (r.d && ds(r.d) < base) base = ds(r.d);
    if (!want(r.ItemId)) continue; const j = SHOPS.indexOf(r.BranchId); if (j < 0) continue;
    const k = r.ItemId + '|' + j, m = S.get(k) || new Map(), d = ds(r.d); m.set(d, (m.get(d) || 0) + sign * f(r.q)); S.set(k, m);
  }
  const EVER = new Map(T.lastSale.map(r => [r.ItemId + '|' + SHOPS.indexOf(r.BranchId), ds(r.last_sale_ever)]));
  const salesOf = (i, j) => {
    const m = S.get(i + '|' + j), s = new Array(MONTHS).fill(0); let last = '';
    if (m) {
      const D = [...m].sort((a, b) => (a[0] < b[0] ? 1 : -1)); let cum = 0;
      for (const [d, q] of D) { if (d <= edge[MONTHS]) continue; let k = 0; while (k < MONTHS - 1 && d <= edge[k + 1]) k++; s[k] += q; }
      for (const [d, q] of D) { cum += q; if (cum > 1e-6) { last = d; break; } }      // a sale that came back in full is not a sale
    }
    const e = EVER.get(i + '|' + j) || ''; if (!last && e && e < start) last = e;
    // every day with sales, oldest first: [days since the previous one (the first: since base), net quantity in the smallest unit, ...]
    const days = []; if (m) { let p = day(base); for (const [d, q] of [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (Math.abs(q) > 1e-6) { days.push(day(d) - p, r3(q)); p = day(d); } }
    return [s.map(q => r3(q / ratio(i))), last, days];
  };
  // company stock of an item (pharmacies + warehouses, boxes) at the start of a day, from ICP's own movements; null when the warehouses are missing
  const hasMoves = !!T.moves && T.moves.length > 0 && T.moves.every(t => t.length), NET = new Map();
  if (hasMoves) for (const t of T.moves) for (const r of t) {
    const i = r.ItemId ?? r.item; if (!want(i) || place(r.BranchId ?? r.br) < 0) continue;
    const m = NET.get(i) || new Map(), d = ds(r.d); m.set(d, (m.get(d) || 0) + f(r.net)); NET.set(i, m);
  }

  // transfers by item, for what was on the road on a given day
  const TRIP = new Map(); for (const r of T.trips || []) if (want(r.item) && !OUT.includes(r.tobr) && f(r.q) > 0) { const a = TRIP.get(r.item) || []; a.push([ds(r.d), ds(r.rd) || '9999', ds(r.sent), ds(r.rec) || '9999', f(r.q)]); TRIP.set(r.item, a); }

  const sup = {}, useSup = id => { if (id && !(id in sup)) sup[id] = [supName.get(id) || 'مورد ' + id, status.get(id) || '']; return id; };
  const items = [], cats = [...CATS];
  for (const i of new Set([...stock.keys(), ...[...bought].filter(want)])) {
    const st = stock.get(i) || [];
    const it = IT.get(i) || {}, u = ratio(i), k = agent[it.AgentId] || 'بدون تصنيف'; if (!cats.includes(k)) cats.push(k);
    // purchase rows of the item, newest first. c = cost per box before VAT; free goods share the cost of the nearest paid purchase from the same supplier
    const all = (BUY.get(i) || []).map(r => ({ b: r.batch, d: ds(r.d), sup: r.sup, code: r.code, si: String(r.supinv || '').trim(), j: place(r.br), q: (f(r.q) + f(r.bonus)) / u, fr: f(r.bonus) / u,
      net: f(r.net) * (f(r.hnet) > 0 ? 1 - Math.min(1, f(r.addd) / f(r.hnet)) : 1), own: own.has(r.sup) })).filter(r => r.q > 0).sort((x, y) => (x.d < y.d ? 1 : x.d > y.d ? -1 : 0));
    // typing slip in ICP: boxes entered as single tablets / ampoules, so one tablet "costs" a whole box. Only when the box then costs far more than its public price and dividing puts it right
    const pub = f(it.big_price), slip = c => u > 1 && pub > 0 && c > pub * 1.8 && c / u <= pub * 1.2;
    for (const r of all) if (slip(r.net / r.q)) { r.q *= u; r.fr *= u; }
    const real = all.filter(r => !r.own), paid = real.filter(r => r.net > 0.005), free = real.filter(r => r.net <= 0.005);
    for (const p of paid) p.xq = p.q;
    for (const r of free) { r.fr = r.q; const p = paid.filter(p => p.sup === r.sup && Math.abs(day(p.d) - day(r.d)) <= BONUS_DAYS).sort((x, y) => Math.abs(day(x.d) - day(r.d)) - Math.abs(day(y.d) - day(r.d)))[0]; if (p) { p.xq += r.q; r.p = p; } }
    for (const p of paid) p.c = p.net / p.xq;
    const card = f(it.big_cost) || f(it.small_cost) * u, lastC = paid.length ? paid[0].c : null;
    for (const r of free) { if (r.p) r.c = r.p.c; else { r.c = lastC ?? card; r.est = 1; } }

    // what is left of a batch came from its newest invoices (minus what went back to that supplier): supplier shares and cost
    const rets = RET.get(i) || [], bt = [], bi = new Map(), bTot = new Map();
    for (const x of st) bTot.set(x.b, (bTot.get(x.b) || 0) + x.q / u);
    const alloc = (rows, need, back) => {
      const left = new Map(back); let n = need; const got = [];
      for (const r of rows) { let q = r.q; const t = Math.min(q, left.get(r.sup) || 0); if (t > 0) { left.set(r.sup, left.get(r.sup) - t); q -= t; } q = Math.min(q, n); if (q <= 1e-9) continue; got.push([r, q]); n -= q; if (n <= 1e-9) break; }
      return got.length ? got : rows.length ? [[rows[0], need]] : [];
    };
    const batch = x => {
      if (bi.has(x.b)) return bi.get(x.b);
      const mine = real.filter(r => r.b === x.b), back = new Map(); for (const r of rets) if (r.batch === x.b) back.set(r.sup, (back.get(r.sup) || 0) + f(r.q) / u);
      // src: 0 = the batch's own invoices; 1 = no invoice for this batch, taken from the item's other purchases; 2 = never bought by an invoice
      const src = mine.length ? 0 : real.length ? 1 : 2, got = alloc(src === 0 ? mine : src === 1 ? real : [], bTot.get(x.b), src === 0 ? back : new Map()), tot = got.reduce((s, g) => s + g[1], 0);
      const sh = new Map(); let c = 0, est = src ? 1 : 0;
      for (const [r, q] of got) { sh.set(r.sup, (sh.get(r.sup) || 0) + q / tot); c += r.c * q / tot; if (r.est) est = 1; }
      if (!got.length) c = card;
      const show = src === 1 ? real.slice(0, 3) : all.filter(r => r.b === x.b);
      bt.push([x.no, x.exp, src, r2(c), est, [...sh].map(([s, q]) => [useSup(s), r3(q)]),
        show.slice(0, KEEP * 2).map(r => [r.own ? '' : useSup(r.sup), r.d, String(r.code || ''), r.si, r3(r.q), r3(r.fr), r.own ? null : r2(r.c)]), [...back].map(([s, q]) => [useSup(s), r3(q)])]);
      bi.set(x.b, bt.length - 1); return bt.length - 1;
    };

    const ins = IN.get(i) || [], ps = [];
    for (let j = 0; j <= SHOPS.length; j++) {
      const mine = st.filter(x => x.j === j), [s, last, days] = j < SHOPS.length ? salesOf(i, j) : [null, '', []];
      if (!mine.length && !days.length) continue;
      let a = '', z = '', bIn = new Map();
      for (const r of ins) if (place(r.br) === j) { a = min(a, ds(r.first_d)); z = max(z, ds(r.last_d)); bIn.set(r.batch, max(bIn.get(r.batch) || '', ds(r.last_d))); }
      for (const r of real) if (r.j === j) { a = min(a, r.d); z = max(z, r.d); bIn.set(r.b, max(bIn.get(r.b) || '', r.d)); }
      const opening = mine.some(x => !bIn.has(x.b));                      // stock here with no receipt: it was here before the records, so the first arrival is unknown
      const m = new Map();
      for (const x of mine) { const n = batch(x), raw = f(x.r.batch_price) > 0 ? f(x.r.batch_price) * u / (unit.get(x.r.batch_unit) || 1) : pub || f(it.small_price) * u, p = slip(raw) ? raw / u : raw, o = m.get(n); if (o) o[1] = r3(o[1] + x.q / u); else m.set(n, [n, r3(x.q / u), r2(p), bIn.get(x.b) || '']); }
      ps.push([j, s, last, opening ? '' : a, z, [...m.values()], days]);
    }
    const road = st.filter(x => x.j === ROAD), tr = [];
    if (road.length) {
      const m = new Map(), name = b => { const j = place(b); return j < 0 ? -1 : j; };
      for (const x of road) { const n = batch(x), raw = f(x.r.batch_price) > 0 ? f(x.r.batch_price) * u / (unit.get(x.r.batch_unit) || 1) : pub || f(it.small_price) * u, o = m.get(n); if (o) o[1] = r3(o[1] + x.q / u); else m.set(n, [n, r3(x.q / u), r2(slip(raw) ? raw / u : raw), '']); tr.push([n, r3(x.q / u), name(x.r.fr), name(x.r.tobr), ds(x.r.sent), String(x.r.code || '')]); }
      ps.push([ROAD, null, '', '', '', [...m.values()], []]);
    }
    // purchases per day and supplier, newest first, each with the company stock that morning (before the goods came in)
    const mv = [...(NET.get(i) || [])].sort((a, b) => (a[0] < b[0] ? -1 : 1)), tp = TRIP.get(i) || [];
    // [stock that morning with what was on the road, the part on the road]: a transfer never changes the company's stock, whatever dates its two movements carry
    const before = d => { let q = 0, w = 0; for (const [k, v] of mv) { if (k >= d) break; q += v; } for (const [o, n, s, e, x] of tp) { q += ((o < d) - (n < d)) * x; if (s < d && e >= d) w += x; } q = Math.max(0, q); return [r3(q / u), r3(Math.min(q, w) / u)]; };
    const pu = new Map(); for (const r of real) { const key = r.d + '|' + r.sup, [had, way] = hasMoves ? before(r.d) : [null, 0], o = pu.get(key) || [r.d, useSup(r.sup), 0, 0, had, 1, way]; o[2] += r.q; o[3] += r.c * r.q; if (r.net > 0.005) o[5] = 0; pu.set(key, o); }
    items.push({ c: it.ItemCode || i, n: String(it.ItemNameEn || it.ItemName || i).trim(), k, v: f(it.VATRatio), bc: (BCX.get(i) || []).slice(0, 3).map(r => r.bc).join('|'),
      lp: real.length ? real[0].d : '', fp: real.length ? real[real.length - 1].d : '', u, fm: mv.length ? mv[0][0] : '', pu: [...pu.values()].map(o => [o[0], o[1], r3(o[2]), r2(o[3]), o[4], o[5], o[6]]), bt, p: ps, ...(tr.length ? { tr } : {}) });
  }
  items.sort((x, y) => (x.n < y.n ? -1 : 1));
  return { data_time: dataTime, base, branches, cats: cats.filter(c => CATS.includes(c) || items.some(x => x.k === c)), sup, items };
}
