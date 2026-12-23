// «تقرير المشتريات»: turns the READ-ONLY ICP exports into the data the screen shows (shape described in public/purreport-calc.js).
// Shared by the management PC (purreport_app.mjs keeps a copy of this file next to it) and the demo (make_demo_purreport.mjs). No files, no network here.
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100;
export const CATS = ['أدوية', 'تجميل', 'مستلزمات', 'حليب', 'حفايض'];   // always shown, in this order; ICP's own name for the first one is «دواء»
const NAME = { 'دواء': 'أدوية' };
// ICP enters opening stock as an "invoice" from the company itself at 100% discount: not a purchase
const OWN = /^\s*easy\s*brand/i;
// ---------- what the supplier gives after the invoice (owner, 2026-12-23: only what is entered in ICP) ----------
// ICP has no field for it: a debit notice on «الخصم المكتسب» (2025), or a cash voucher whose text IS the discount (2026). A payment «بعد خصم 5%»
// or a «تسوية الحساب» is not one. kind: 0 payment discount | 1 incentive | 2 compensation
const DED = /^\s*(تكملة\s+)?(خصم|تحفيز|حافز|تعويض)/;
export const isDeduction = r => r.k === 'n' || DED.test(r.txt || '');
const kindOf = t => /تحفيز|حافز/.test(t) ? 1 : /تعويض|عرض|عروض/.test(t) ? 2 : 0;
// zero-value goods invoices that compensate for what was sold; swaps of expired or returned goods are not compensation
const COMP = /تعويض|عروض|المباع|تحفيز/, SWAP = /تبديل|[اإ]كسب|مرتجع/;
const BACK = 180, before = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);

export function buildReport(T, dataTime) {
  const agent = new Map(T.agents.map(r => { const n = r.AgentName.trim(); return [r.AgentId, NAME[n] || n]; }));
  const cats = [...CATS], cat = id => { const n = agent.get(id) || 'بدون تصنيف'; let i = cats.indexOf(n); if (i < 0) i = cats.push(n) - 1; return i; };
  const place = n => (n.includes('(') && !/م\.س/.test(n) ? n.slice(n.lastIndexOf('(') + 1) : n.replace(/\(.*$/, '')).replace(/[\s)]+$/, '').trim();
  const branches = Object.fromEntries(T.branches.map(r => [r.BranchId, place(r.BranchName)]));
  const names = new Map(T.suppliers.map(r => [r.SupplierId, r.SupplierName.trim()])), sup = {};
  let opening = 0;
  const docs = (heads, lines) => {
    const by = new Map();
    for (const l of lines) { const a = by.get(l.id); if (a) a.push(l); else by.set(l.id, [l]); }
    const out = [];
    for (const h of heads) {
      const name = names.get(h.sup) || '';
      const ls = by.get(h.id) || [], net = ls.reduce((s, l) => s + f(l.gross) - f(l.disc), 0);
      if (OWN.test(name) && net < 0.01 && f(h.net) < 0.01) { opening++; continue; }
      sup[h.sup] = name || 'مورد ' + h.sup;
      const k = net > 0 ? Math.min(1, f(h.addd) / net) : 0;               // the discount on the whole invoice, shared over its lines by value
      const m = new Map();
      for (const l of ls) {
        const c = cat(l.agent), o = m.get(c) || [c, 0, 0, 0, 0, 0], g = f(l.gross), d = f(l.disc), b = f(l.bonus);   // b: free units on the same line, not in its value
        o[1] += f(l.n); o[2] += g + b; o[3] += d + (g - d) * k + b; o[4] += f(l.vat); o[5] += f(l.free) + b; m.set(c, o);
      }
      // a few old invoices (until 2025) have lines that do not add up to the invoice: the difference is kept apart, so the totals are always ICP's own
      const all = [...m.values()], dn = f(h.net) - all.reduce((t, o) => t + o[2] - o[3], 0), dv = f(h.total) - f(h.net) - all.reduce((t, o) => t + o[4], 0);
      if (Math.abs(dn) > 1 || Math.abs(dv) > 1) { const c = cat(''), o = m.get(c) || [c, 0, 0, 0, 0, 0]; o[2] += dn; o[4] += dv; m.set(c, o); }
      out.push([h.d, String(h.cd || '').slice(0, 10), h.sup, h.code, String(h.supinv || '').trim(), h.br, r2(f(h.net)), r2(f(h.total)), [...m.values()].map(o => o.map(r2))]);
    }
    return out.sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));
  };
  const inv = docs(T.invoices, T.invoiceCats), ret = docs(T.returns, T.returnCats);
  // net sales (after customers' returns) of all pharmacies per day and category
  const s = new Map();
  for (const [rows, sign] of [[T.sales, 1], [T.salesReturns, -1]]) for (const r of rows) { const c = cat(r.agent), k = r.d + '|' + c, o = s.get(k) || [r.d, c, 0, 0, 0, 0]; o[2] += sign * f(r.net); o[3] += sign * f(r.vat); o[4] += sign * f(r.cost); o[5] += sign * f(r.unc); s.set(k, o); }
  const sales = [...s.values()].map(o => [o[0], o[1], r2(o[2]), r2(o[3]), r2(o[4]), r2(o[5])]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  // deductions, shared over the categories by what was bought from that supplier in the 180 days before
  const ded = (T.ded || []).filter(r => f(r.amt) > 0 && isDeduction(r)).map(r => {
    const mine = inv.filter(x => x[2] === r.sup && x[0] <= r.d), near = mine.filter(x => x[0] > before(r.d, BACK)), w = new Map();
    for (const x of near.length ? near : mine) for (const c of x[8]) w.set(c[0], (w.get(c[0]) || 0) + Math.max(0, c[2] - c[3]));
    const t = [...w.values()].reduce((a, b) => a + b, 0), a = f(r.amt);
    sup[r.sup] ||= names.get(r.sup) || 'مورد ' + r.sup;
    return [r.d, r.sup, kindOf(r.txt || ''), r2(a), String(r.txt || '').trim(), r.k + r.code, t > 0 ? [...w].filter(x => x[1] > 0).map(([c, v]) => [c, a * v / t]) : [[cat(''), a]]];
  }).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  // sales of each supplier: the batch sold -> the purchase invoices it came in on; a batch bought from several suppliers
  // is split by the pieces bought up to the day of the sale (`est`)
  const from = new Map();
  for (const r of T.batchBuy || []) { const q = f(r.q); if (q <= 0 || OWN.test(names.get(r.sup) || '')) continue; const a = from.get(r.b); if (a) a.push([r.d || '', r.sup, q]); else from.set(r.b, [[r.d || '', r.sup, q]]); }
  const split = (b, d) => { const a = from.get(b); if (!a) return null; const old = a.filter(x => x[0] <= d), w = new Map(); for (const [, s, q] of old.length ? old : a) w.set(s, (w.get(s) || 0) + q); return w; };
  const ss = new Map();
  for (const [rows, sign] of [[T.batchSales || [], 1], [T.batchReturns || [], -1]]) for (const r of rows) {
    const w = split(r.b, r.d), t = w ? [...w.values()].reduce((a, b) => a + b, 0) : 0, c = cat(r.agent);
    for (const [s, q] of w ? w : [['', 1]]) {
      const x = sign * (w ? q / t : 1), k = r.d + '|' + s + '|' + c, o = ss.get(k) || [r.d, s, c, 0, 0, 0, 0, 0];
      if (s) sup[s] ||= names.get(s) || 'مورد ' + s;
      o[3] += x * f(r.net); o[4] += x * f(r.vat); o[5] += x * f(r.cost); o[6] += x * f(r.unc); if (w && w.size > 1) o[7] += x * f(r.net); ss.set(k, o);
    }
  }
  const ssale = [...ss.values()].map(o => o.map((v, i) => i > 2 ? r2(v) : v));
  return { data_time: dataTime, cats, branches, sup, inv, ret, sales, opening, ded, comp: [], back: [], ssale, sfrom: T.batchSales && T.batchSales.length ? T.batchSales.reduce((m, r) => r.d < m ? r.d : m, '9') : null, prof: T.sales.length > 0 && 'cost' in T.sales[0] };   // prof: the sales carry ICP's cost
}

// ---------- who makes the item ----------
// ICP's «manufacturer» is filled for part of the items only, usually with the brand. Known names are read from the item's name first
// (Arabic and English), so one company is never split; then ICP's manufacturer; then the main supplier (marked, `src` 2).
// [name pattern, company, brand]
const BRANDS = [
  [/بيبي\s*جوي|baby\s*joy|\bbj\b/i, 'يونيتشارم', 'بيبي جوي'], [/سوفي|\bsofy\b/i, 'يونيتشارم', 'سوفي'], [/لايفري|\blifree\b/i, 'يونيتشارم', 'لايفري'], [/تيمو|\bteemo\b/i, 'يونيتشارم', 'تيمو'], [/اونو/, 'يونيتشارم', 'اونو'],
  [/بامبرز|\bpampers\b/i, 'بروكتر اند جامبل', 'بامبرز'], [/[او]لويز|اولويز|الويز|\balways\b/i, 'بروكتر اند جامبل', 'الويز'], [/جيليت|\bgill?ett?e\b/i, 'بروكتر اند جامبل', 'جيليت'], [/\bvicks\b|فيكس بخاخ/i, 'بروكتر اند جامبل', 'فيكس'], [/\boral[\s-]*b\b/i, 'بروكتر اند جامبل', 'اورال بي'],
  [/هجيز|\bhuggies\b/i, 'كيمبرلي كلارك', 'هجيز'], [/كوتكس|\bkotex\b/i, 'كيمبرلي كلارك', 'كوتكس'],
  [/فاين\s*بيبي|\bfine\s*baby\b/i, 'فاين', 'فاين بيبي'], [/فاين\s*كير|\bfine\s*care\b/i, 'فاين', 'فاين كير'],
  [/(^|\s)فام(\s|$)|\bfam\b/i, 'نابكو', 'فام'], [/برايفت|\bprivate\b/i, 'نابكو', 'برايفت'], [/سانيتا|\bsanita\b/i, 'نابكو', 'سانيتا'], [/فريش\s*دايز|\bfresh\s*days\b/i, 'نابكو', 'فريش دايز'], [/بامبي|\bbambi\b/i, 'نابكو', 'بامبي'],
  [/كوايت|\bquiet\b/i, 'لطفين', 'كوايت بيبي'], [/كومفورت كلوت|\bdr\.?\s*comfort\b/i, 'دكتور كومفورت', ''], [/كيرفري|\bcarefree\b/i, 'جونسون', 'كيرفري'], [/جونسون|\bjohnson/i, 'جونسون', 'جونسون'],
  [/ماكوكو|\bmakuku\b/i, 'ماكوكو', ''], [/هيبوبي|\bhibobi\b/i, 'هيبوبي', ''], [/جنيني|\bjnini\b/i, 'جنيني', ''],
  [/\bsimilac\b|سيميلاك|سيملاك/i, 'سيميلاك', ''], [/\baptamil\b|ابتاميل/i, 'ابتاميل', ''], [/\bdanalac\b|دانالاك/i, 'دانالاك', ''], [/\bbiomil\b|بيوميل/i, 'بيوميل', ''], [/\bblemil\b|بليميل/i, 'بليميل', ''], [/\bnuralac\b|نورالاك/i, 'نورالاك', ''], [/\bprimalac\b|بريمالاك/i, 'بريمالاك', ''],
  [/\bnan\b.*(optipro|gm|\d)|(^|\s)نان\s/i, 'نستله', 'نان'], [/\bnido\b|نيدو/i, 'نستله', 'نيدو'], [/\bcerelac\b|سيريلاك/i, 'نستله', 'سيريلاك'], [/\bs-?26\b/i, 'نستله', 'S-26'],
  [/la\s*(roche|loche)|لاروش/i, 'لوريال', 'لاروش بوزيه'], [/cera\s*ve|سيرافي/i, 'لوريال', 'سيرافي'], [/\bvichy\b|\bdercos\b|فيشي/i, 'لوريال', 'فيشي'], [/\bgarnier\b|جارنيه|غارنييه/i, 'لوريال', 'جارنيه'], [/لوريال|\bl'?oreal\b/i, 'لوريال', 'لوريال'],
  [/\bcetaphil\b|\bceta\s*pro\b|سيتافيل/i, 'سيتافيل', ''], [/\bqv\b/i, 'QV', ''], [/\bbees?line\b|بيزلين/i, 'بيزلين', ''], [/\beucerin\b|يوسيرين/i, 'بايرسدورف', 'يوسيرين'], [/نيفيا|\bnivea\b/i, 'بايرسدورف', 'نيفيا'], [/فازلين|\bvaseline\b/i, 'يونيليفر', 'فازلين'], [/(^|\s)دوف\s|\bdove\b/i, 'يونيليفر', 'دوف'],
  [/\bbioderma?\b|\bsebium\b|بيوديرما/i, 'بيوديرما', ''], [/\buriage\b/i, 'يورياج', ''], [/\bmeraki\b/i, 'ميراكي', ''], [/\bremedi\b/i, 'ريميدي', ''], [/mothernest/i, 'مذرنست', ''], [/curaprox/i, 'كيورابروكس', ''], [/sensodyne?|سنسوداين/i, 'هاليون', 'سنسوداين'], [/بارودونتكس|بارودنتكس|parodontax/i, 'هاليون', 'بارودونتكس'],
  [/\bdurex\b|ديوركس/i, 'ريكيت', 'ديوركس'], [/\bveet\b/i, 'ريكيت', 'فيت'], [/\bbaby\s*soft\b/i, 'بيبي سوفت', ''], [/\bbaby\s*zone\b/i, 'بيبي زون', ''], [/pigeon/i, 'بيجون', ''], [/\bavent\b|افنت/i, 'افنت', ''], [/louis\s*widmer/i, 'لويس ويدمر', ''], [/\bq\s*derm\b/i, 'كيو ديرم', ''], [/\bbeauty\s*derm\b/i, 'بيوتي ديرم', ''],
  [/accu[\s-]*chek/i, 'اكيو تشيك', ''], [/\bcontour\b/i, 'كونتور', ''], [/\bbraun\b/i, 'براون', ''], [/\bomron\b/i, 'اومرون', ''], [/\bluxor\b/i, 'لوكسور', ''], [/عسل\s*ابو\s*نايف/, 'ابو نايف', ''],
  [/نابكو|\bnapco\b/i, 'نابكو', ''], [/\bfine company\b/i, 'فاين', ''], [/\bnan milk\b/i, 'نستله', 'نان'],
];
const CASH = /نقدي|كاش|easy\s*brand/i;                                    // cash purchases and opening stock never name a company

// T2 = { items (inv_items), units?, manuf, invoices, returns, lines, retLines, itemSales, itemReturns, suppliers, agents, history }, base = buildReport's result
// -> { data_time, from, co: [name], it: [[code, name, category, company, brand, src (0 name | 1 ICP | 2 supplier), cost per piece before VAT, VAT %]],
//      inv, ret: [[invoice date, entry date, supplier id, ICP no., [[item, pieces with bonus, public value, discount, VAT, bonus value]]]],
//      sales: [flat: days since `from`, pieces, net in halalas, VAT in halalas] per item,
//      costs: [flat, same order as sales: ICP's cost of the sold pieces, net of the lines ICP has not costed yet, both in halalas] per item }
export function buildDetail(T, base, from) {
  const agent = new Map(T.agents.map(r => { const n = r.AgentName.trim(); return [r.AgentId, NAME[n] || n]; })), names = new Map(T.suppliers.map(r => [r.SupplierId, r.SupplierName.trim()]));
  const IT = new Map(T.items.map(r => [r.ItemId, r])), MF = new Map(T.manuf.map(r => [r.id, String(r.name || r.en || '').trim()]));
  const main = new Map();
  for (const h of T.history) { const n = names.get(h.SupplierId) || '', v = f(h.total_price); if (CASH.test(n)) continue; const o = main.get(h.ItemId); if (!o || v > o[1]) main.set(h.ItemId, [n, v]); }
  const co = [], ix = new Map(), it = [], sales = [], costs = [], cost = [], day0 = Date.parse(from + 'T00:00:00Z');
  const company = n => { let i = co.indexOf(n); if (i < 0) i = co.push(n) - 1; return i; };
  const item = id => {
    if (ix.has(id)) return ix.get(id);
    const r = IT.get(id) || {}, n = String(r.ItemNameEn || r.ItemName || 'صنف ' + id).trim(), all = n + ' ' + (r.ItemName || ''), known = t => BRANDS.find(x => x[0].test(t)), b = known(all), mf = MF.get(r.ManufactureCompanyId), s = main.get(id);
    const m = b ? null : known(mf || (s ? s[0] : ''));                    // the same company under its ICP or supplier name
    const [c, br, src] = b ? [b[1], b[2], 0] : m ? [m[1], '', 1] : mf ? [mf, '', 1] : s ? [s[0].replace(/\s*\(.*$/, '') || s[0], '', 2] : ['غير محددة', '', 2];
    const a = agent.get(r.AgentId) || 'بدون تصنيف', k = base.cats.indexOf(a), i = it.push([r.ItemCode || '', n, k < 0 ? base.cats.indexOf('بدون تصنيف') : k, company(c), br, src, f(r.small_cost), 0]) - 1;
    sales.push([]); costs.push([]); cost.push([0, 0, 0]); ix.set(id, i); return i;
  };
  const docs = (heads, lines, sign) => {
    const by = new Map(); for (const l of lines) { const a = by.get(l.id); if (a) a.push(l); else by.set(l.id, [l]); }
    const out = [];
    for (const h of heads) {
      const ls = by.get(h.id); if (!ls) continue;
      const net = ls.reduce((s, l) => s + f(l.gross) - f(l.disc), 0); if (OWN.test(names.get(h.sup) || '') && net < 0.01) continue;
      const k = net > 0 ? Math.min(1, f(h.addd) / net) : 0;
      out.push([h.d, String(h.cd || '').slice(0, 10), h.sup, h.code, ls.map(l => {
        const i = item(l.item), g = f(l.gross), d = f(l.disc), b = f(l.bonus), dd = d + (g - d) * k, q = f(l.q) + f(l.bq);
        if (sign > 0) { cost[i][0] += g - dd; cost[i][1] += q; cost[i][2] += f(l.vat); }
        return [i, r2(q), r2(g + b), r2(dd + b), r2(f(l.vat)), r2((g - d > 0.005 ? 0 : g) + b)];
      })]);
    }
    return out;
  };
  const inv = docs(T.invoices, T.lines, 1), ret = docs(T.returns, T.retLines, -1), m = new Map();
  for (const [rows, sign] of [[T.itemSales, 1], [T.itemReturns, -1]]) for (const r of rows) {
    if (r.d < from) continue;
    const i = item(r.item), dd = Math.round((Date.parse(r.d + 'T00:00:00Z') - day0) / 864e5), key = i + '|' + dd, o = m.get(key) || [i, dd, 0, 0, 0, 0, 0];
    o[2] += sign * f(r.q); o[3] += sign * f(r.net); o[4] += sign * f(r.vat); o[5] += sign * f(r.cost); o[6] += sign * f(r.unc); m.set(key, o);
  }
  for (const o of m.values()) { sales[o[0]].push(o[1], r2(o[2]), Math.round(o[3] * 100), Math.round(o[4] * 100)); costs[o[0]].push(Math.round(o[5] * 100), Math.round(o[6] * 100)); }
  // cost of one piece: what the purchases of the period really cost (bonus included); ICP's own item cost when it was not bought in it
  cost.forEach((c, i) => { if (c[1] > 0 && c[0] > 0) { it[i][6] = c[0] / c[1]; it[i][7] = r2(c[2] / c[0] * 100); } else { const s = sales[i]; let n = 0, v = 0; for (let j = 0; j < s.length; j += 4) { n += s[j + 2]; v += s[j + 3]; } it[i][7] = n > 0 ? r2(v / n * 100) : 0; } it[i][6] = Math.round(it[i][6] * 1e4) / 1e4; });
  // ---------- supplier support per item: adj = flat [days since `from`, halalas] added to the profit ----------
  const adj = it.map(() => new Map()), put = (i, d, v) => { const k = Math.round((Date.parse(d + 'T00:00:00Z') - day0) / 864e5); if (k >= 0) adj[i].set(k, (adj[i].get(k) || 0) + v); };
  for (const [d, s, , , , , shares] of base.ded) for (const [c, a] of shares) {
    const pickRows = lo => { const w = new Map(); for (const x of inv) if (x[2] === s && x[0] <= d && x[0] > lo) for (const l of x[4]) if (it[l[0]][2] === c) w.set(l[0], (w.get(l[0]) || 0) + Math.max(0, l[2] - l[3])); return w; };
    let w = pickRows(before(d, BACK)); if (!w.size) w = pickRows('');
    const t = [...w.values()].reduce((x, y) => x + y, 0); if (t > 0) for (const [i, v] of w) put(i, d, a * v / t);
  }
  // compensation goods count on their date at what the item normally costs. ICP then costs the later sales of the item lower (the free pieces came
  // in at zero), so that part is taken back (`back`) until the value is used up: nothing is counted twice.
  const paid = it.map(() => [0, 0]), offer = new Map();
  for (const x of inv) for (const l of x[4]) { const v = l[2] - l[3]; if (v > 0.005) { const free = l[2] > 0 ? l[5] / l[2] * l[1] : 0; paid[l[0]][0] += v; paid[l[0]][1] += l[1] - free; const o = offer.get(x[2]) || [0, 0]; o[0] += v; o[1] += l[2] - l[5]; offer.set(x[2], o); } }
  const rem = new Map(T.invoices.map(h => [h.d + '|' + h.sup + '|' + h.code, h.rem || ''])), left = new Map(), comp = new Map(), back = new Map();
  for (const x of inv) {
    const note = rem.get(x[0] + '|' + x[2] + '|' + x[3]) || '';
    if (x[4].some(l => l[2] - l[3] > 0.005) || !COMP.test(note) || SWAP.test(note)) continue;
    for (const l of x[4]) {
      const p = paid[l[0]], o = offer.get(x[2]), unit = p[1] > 0 ? p[0] / p[1] : l[1] > 0 && o && o[1] > 0 ? l[2] / l[1] * o[0] / o[1] : 0, v = unit * l[1]; if (!(v > 0)) continue;
      const k = x[0] + '|' + x[2] + '|' + it[l[0]][2] + '|' + x[3]; comp.set(k, (comp.get(k) || 0) + v); put(l[0], x[0], v);
      const a = left.get(l[0]) || []; a.push([Math.round((Date.parse(x[0] + 'T00:00:00Z') - day0) / 864e5), v, unit, x[2]]); left.set(l[0], a);
    }
  }
  const dayOf = k => new Date(day0 + k * 864e5).toISOString().slice(0, 10);
  for (const [i, a] of left) {
    const s = sales[i], days = []; for (let j = 0; j < s.length; j += 4) days.push([s[j], s[j + 1], costs[i][j / 2] / 100, costs[i][j / 2 + 1]]);
    for (const [k, q, c, unc] of days.sort((x, y) => x[0] - y[0])) {
      if (q <= 0 || unc) continue;
      let gain = Math.max(0, q * a[0][2] - c);
      for (const o of a) if (o[0] <= k && o[1] > 0 && gain > 0) { const v = Math.min(gain, o[1]); o[1] -= v; gain -= v; put(i, dayOf(k), -v); const b = k + '|' + it[i][2] + '|' + o[3]; back.set(b, (back.get(b) || 0) + v); }
    }
  }
  base.comp = [...comp].map(([k, v]) => { const [d, s, c, code] = k.split('|'); return [d, s, +c, r2(v), code]; });
  base.back = [...back].map(([k, v]) => { const [d, c, s] = k.split('|'); return [dayOf(+d), +c, r2(v), s]; });
  return { data_time: base.data_time, from, co, it, inv, ret, sales, costs, adj: adj.map(m => [...m].flatMap(([k, v]) => [k, Math.round(v * 100)])) };
}
// full history file + the last days read again: the last days replace the same days of the full file
export const joinRecent = (full, recent, since) => [...full.filter(r => r.d < since), ...recent];
