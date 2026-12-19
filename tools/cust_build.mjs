// «مبيعات العملاء والنقاط»: builds what the app shows from customer data read from ICP.
// Shared by tools/make_demo.mjs (invented data) and the management PC (_نظام/customers.mjs, real data).
// Input (all plain objects, already read from ICP; ICP stays the only source of points):
//   customers: [{ cid, name, phone, created: 'YYYY-MM-DD', by }]                         (by = the user who registered the card in ICP)
//   invoices:  [{ id, cid, dt: 'YYYY-MM-DD HH:mm', br, user, net, earned, spent, ret }]   (only invoices with a customer; ret = return invoice)
//   lines:     [{ inv, code, name, cat, qty, net }]
//   balances:  [{ cid, bal, earned, spent }]                                                (ICP's own point balance per customer)
//   counts:    [{ month: 'YYYY-MM', br, user, inv, net, cinv, cnet }]                       (all invoices vs invoices with a customer number)
//   rules:     { point_value, point_count, point_money, cats: [{ cat, rate, note }] }       (ICP's point settings, shown read-only;
//              rate = Stocks.ItemCategory.PointPercentage %, point_value = money per point from Sales.PointCategory)
//   today:     'YYYY-MM-DD'
// Output: { docs: Map(phoneKey -> customer card), dir: [[name, phone, last, count]] for search by name or number, an: analytics for management, rules }
export const normPhone = p => { let d = String(p ?? '').replace(/\D/g, ''); d = d.replace(/^00/, '').replace(/^966/, '').replace(/^0+/, ''); return d.length >= 7 ? d.slice(-9) : ''; };

const DAY = 864e5, dd = (a, b) => Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / DAY);
const r2 = v => Math.round(v * 100) / 100;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const monthsBack = (today, n) => { const [y, m] = today.split('-').map(Number), out = []; for (let k = n - 1; k >= 0; k--) { const t = new Date(Date.UTC(y, m - 1 - k, 1)); out.push(t.toISOString().slice(0, 7)); } return out; };

// thresholds shown to the user on the analytics screen
export const RULES = { HISTORY_DAYS: 730, NEW_DAYS: 30, ACTIVE_DAYS: 60, LOST_DAYS: 120, RISK_FACTOR: 2, RISK_MIN_DAYS: 45, CHRONIC_MIN: 3, CHRONIC_MIN_GAP: 20, CHRONIC_MAX_GAP: 100, CHRONIC_CV: 0.5, BASKET_DAYS: 180 };

export function buildCustomers({ customers, invoices, lines, balances, counts, rules, today }) {
  const R = RULES, from = addDays(today, -R.HISTORY_DAYS), y1 = addDays(today, -365);
  const linesBy = new Map(); for (const l of lines) { let a = linesBy.get(l.inv); if (!a) linesBy.set(l.inv, a = []); a.push(l); }
  const invBy = new Map(); for (const v of invoices) { if (v.dt.slice(0, 10) < from) continue; let a = invBy.get(v.cid); if (!a) invBy.set(v.cid, a = []); a.push(v); }
  const balBy = new Map(balances.map(b => [b.cid, b]));
  const docs = new Map(), people = [];
  for (const c of customers) {
    const key = normPhone(c.phone); if (!key) continue;
    const inv = (invBy.get(c.cid) || []).sort((a, b) => b.dt.localeCompare(a.dt));
    const b = balBy.get(c.cid) || { bal: 0, earned: 0, spent: 0 };
    const sales = inv.filter(v => !v.ret);
    // items bought: how often, and whether it looks like a monthly (chronic) medicine
    const it = new Map();
    for (const v of sales) for (const l of linesBy.get(v.id) || []) {
      let x = it.get(l.code); if (!x) it.set(l.code, x = { code: l.code, name: l.name, cat: l.cat, n: 0, qty: 0, net: 0, days: new Set() });
      x.n++; x.qty += l.qty; x.net += l.net; x.days.add(v.dt.slice(0, 10));
    }
    const top = [...it.values()].sort((a, b) => b.n - a.n || b.net - a.net).slice(0, 30)
      .map(x => [x.code, x.name, x.n, r2(x.qty), [...x.days].sort().pop()]);
    const chronic = [];
    for (const x of it.values()) {
      const days = [...x.days].filter(d => d >= y1).sort(); if (days.length < R.CHRONIC_MIN) continue;
      const gaps = days.slice(1).map((d, k) => dd(d, days[k])), m = median(gaps);
      const mean = gaps.reduce((a, g) => a + g, 0) / gaps.length, cv = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) / (mean || 1);
      if (m < R.CHRONIC_MIN_GAP || m > R.CHRONIC_MAX_GAP || cv > R.CHRONIC_CV) continue;
      const next = addDays(days[days.length - 1], Math.round(m));
      chronic.push([x.code, x.name, Math.round(m), days[days.length - 1], next, dd(today, next)]);
    }
    chronic.sort((a, b) => b[5] - a[5]);
    const brN = {}; for (const v of sales) brN[v.br] = (brN[v.br] || 0) + 1;
    const total = sales.reduce((a, v) => a + v.net, 0) - inv.filter(v => v.ret).reduce((a, v) => a + v.net, 0);
    const card = {
      n: c.name || '', ph: String(c.phone ?? ''), bal: r2(b.bal), earned: r2(b.earned), spent: r2(b.spent),
      first: sales.length ? sales[sales.length - 1].dt.slice(0, 10) : '', last: sales.length ? sales[0].dt.slice(0, 10) : '',
      total: r2(total), count: sales.length, fav: Object.entries(brN).sort((a, b) => b[1] - a[1]).map(e => e[0])[0] || '',
      inv: inv.map(v => [v.id, v.dt, v.br, v.user, r2(v.net), r2(v.earned || 0), r2(v.spent || 0), v.ret ? 1 : 0, (linesBy.get(v.id) || []).map(l => [l.code, l.name, r2(l.qty), r2(l.net)])]),
      top, chronic: chronic.map(c => c.slice(0, 5))   // days late is worked out by the page, so a card changes only when the customer buys
    };
    docs.set(key, card);
    people.push({ key, c, card, sales, chronic });
  }
  // the search list: name, phone, last visit, number of invoices (sealed with the customers key like the cards)
  const dir = people.map(p => [p.card.n, p.card.ph, p.card.last, p.card.count]).sort((a, b) => b[2].localeCompare(a[2]));
  return { docs, dir, an: analytics(people, invoices, lines, linesBy, balances, counts, rules, today), rules: { point_value: rules.point_value, point_count: rules.point_count, point_money: rules.point_money, cats: rules.cats } };
}

function analytics(people, invoices, lines, linesBy, balances, counts, rules, today) {
  const R = RULES, months = monthsBack(today, 12), y1 = addDays(today, -365), pv = rules.point_value || 0;
  // customers active per month, new, returning, retention (bought last month and again this month)
  const actBy = new Map(months.map(m => [m, new Set()])), firstOf = new Map();
  for (const v of invoices) { if (v.ret) continue; const m = v.dt.slice(0, 7); if (actBy.has(m)) actBy.get(m).add(v.cid); const f = firstOf.get(v.cid); if (!f || v.dt < f) firstOf.set(v.cid, v.dt); }
  const monthly = months.map((m, k) => {
    const a = actBy.get(m), p = k ? actBy.get(months[k - 1]) : null;
    let nw = 0; for (const c of a) if ((firstOf.get(c) || '').slice(0, 7) === m) nw++;
    let kept = 0; if (p) for (const c of p) if (a.has(c)) kept++;
    const pts = invoices.filter(v => v.dt.slice(0, 7) === m), cnt = counts.filter(x => x.month === m);
    const inv = cnt.reduce((s, x) => s + x.inv, 0), cinv = cnt.reduce((s, x) => s + x.cinv, 0), net = cnt.reduce((s, x) => s + x.net, 0), cnet = cnt.reduce((s, x) => s + x.cnet, 0);
    return { m, active: a.size, new: nw, back: a.size - nw, ret: p && p.size ? r2(kept / p.size * 100) : null,
      earned: r2(pts.reduce((s, v) => s + (v.earned || 0), 0)), spent: r2(pts.reduce((s, v) => s + (v.spent || 0), 0)),
      reg: inv ? r2(cinv / inv * 100) : null, tc: cinv ? r2(cnet / cinv) : null, tn: inv - cinv ? r2((net - cnet) / (inv - cinv)) : null };
  });
  // registration rate per branch and pharmacist, this month and last month
  const reg = m => { const g = new Map(); for (const x of counts.filter(x => x.month === m)) { const k = x.br + '|' + x.user; const o = g.get(k) || { br: x.br, user: x.user, inv: 0, cinv: 0 }; o.inv += x.inv; o.cinv += x.cinv; g.set(k, o); }
    return [...g.values()].map(o => [o.br, o.user, o.inv, o.cinv, o.inv ? r2(o.cinv / o.inv * 100) : 0]).sort((a, b) => a[0].localeCompare(b[0]) || b[4] - a[4]); };
  // points per branch (12 months) and per category (estimated from line value x ICP's category rate)
  const brPts = {}; for (const v of invoices) { if (v.dt.slice(0, 10) < y1) continue; const o = brPts[v.br] ||= { earned: 0, spent: 0, net: 0 }; o.earned += v.earned || 0; o.spent += v.spent || 0; o.net += v.ret ? -v.net : v.net; }
  const rate = Object.fromEntries((rules.cats || []).map(c => [c.cat, c.rate]));
  const inv12 = new Set(invoices.filter(v => !v.ret && v.dt.slice(0, 10) >= y1).map(v => v.id)), catPts = {};
  for (const l of lines) { if (!inv12.has(l.inv)) continue; const o = catPts[l.cat || 'أخرى'] ||= { net: 0, pts: 0 }; o.net += l.net; o.pts += l.net * (rate[l.cat] || 0) / 100; }
  const outstanding = balances.reduce((s, b) => s + (b.bal || 0), 0);
  // segments (RFM): recency, frequency and value over 12 months
  const P = people.map(p => {
    const s12 = p.sales.filter(v => v.dt.slice(0, 10) >= y1), f = s12.length, mny = s12.reduce((a, v) => a + v.net, 0);
    const rec = p.card.last ? dd(today, p.card.last) : 9999, days = [...new Set(p.sales.map(v => v.dt.slice(0, 10)))].sort();
    const gap = days.length > 1 ? median(days.slice(1).map((d, k) => dd(d, days[k]))) : null;
    const usedPts = p.sales.some(v => v.spent > 0);
    return { p, f, mny, rec, gap, usedPts };
  });
  const vipMin = (() => { const a = P.filter(x => x.f).map(x => x.mny).sort((a, b) => b - a); return a.length ? a[Math.max(0, Math.floor(a.length * 0.1) - 1)] : Infinity; })();
  const seg = x => {
    if (!x.p.card.last) return 'none';
    if (x.rec > R.LOST_DAYS) return x.p.card.count >= 2 ? 'lost' : 'once';
    if (x.f >= 3 && x.rec >= R.RISK_MIN_DAYS && x.gap && x.rec > R.RISK_FACTOR * x.gap) return 'risk';
    if (dd(today, x.p.card.first) <= R.NEW_DAYS) return 'new';
    if (x.mny >= vipMin && x.rec <= R.ACTIVE_DAYS) return 'vip';
    if (x.f >= 4 && x.rec <= R.ACTIVE_DAYS) return 'loyal';
    return 'casual';
  };
  const segs = {}, row = x => [x.p.card.n, x.p.card.ph, x.p.card.fav, x.p.card.last, x.rec, x.f, r2(x.mny), x.gap == null ? null : Math.round(x.gap), r2(x.p.card.bal)];
  const lists = { vip: [], risk: [], lost: [] };
  for (const x of P) { const s = seg(x); x.s = s; segs[s] = segs[s] || { n: 0, mny: 0 }; segs[s].n++; segs[s].mny += x.mny; if (lists[s]) lists[s].push(x); }
  lists.vip.sort((a, b) => b.mny - a.mny); lists.risk.sort((a, b) => b.mny - a.mny); lists.lost.sort((a, b) => b.p.card.total - a.p.card.total);
  // chronic medicines whose refill date has passed (up to 90 days late)
  const overdue = []; for (const x of P) for (const c of x.p.chronic) if (c[5] > 0 && c[5] <= 90) overdue.push([x.p.card.n, x.p.card.ph, x.p.card.fav, c[1], c[2], c[3], c[4], c[5]]);
  overdue.sort((a, b) => a[7] - b[7]);
  // do customers who use their points come back more?
  const grp = used => { const g = P.filter(x => x.f && x.usedPts === used); const n = g.length || 1; return { n: g.length, f: r2(g.reduce((a, x) => a + x.f, 0) / n), t: r2(g.reduce((a, x) => a + x.mny, 0) / Math.max(1, g.reduce((a, x) => a + x.f, 0))), y: r2(g.reduce((a, x) => a + x.mny, 0) / n) }; };
  // items bought together (customer invoices of the last 6 months)
  const bFrom = addDays(today, -R.BASKET_DAYS), single = new Map(), pair = new Map(), nm = new Map(); let nb = 0;
  for (const v of invoices) {
    if (v.ret || v.dt.slice(0, 10) < bFrom) continue; const codes = [...new Set((linesBy.get(v.id) || []).map(l => (nm.set(l.code, l.name), l.code)))].sort(); nb++;
    for (const c of codes) single.set(c, (single.get(c) || 0) + 1);
    if (codes.length > 25) continue;
    for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) { const k = codes[i] + '\u0001' + codes[j]; pair.set(k, (pair.get(k) || 0) + 1); }
  }
  const pairs = [...pair].filter(([, n]) => n >= 3).map(([k, n]) => { const [a, b] = k.split('\u0001'); const lift = n * nb / (single.get(a) * single.get(b)); return [nm.get(a), nm.get(b), n, r2(n / single.get(a) * 100), r2(n / single.get(b) * 100), r2(lift)]; })
    .filter(x => x[5] >= 1.5).sort((a, b) => b[2] - a[2] || b[5] - a[5]).slice(0, 100);
  const custTotal = P.length, act12 = P.filter(x => x.f).length;
  // per pharmacist (owner's request): customer invoices, customers served, cards registered, points given and redeemed, per month;
  // and every redemption of the last 90 days (who redeemed, for which customer)
  const who = new Map(people.map(x => [x.c.cid, x])), sk = (m, br, u) => m + '|' + br + '|' + u, st = new Map();
  const S = (m, br, u) => { let o = st.get(sk(m, br, u)); if (!o) st.set(sk(m, br, u), o = { m, br, u, ci: 0, cust: new Set(), cards: 0, earned: 0, spent: 0, net: 0, red: 0 }); return o; };
  const ubr = new Map(); for (const v of invoices) if (!ubr.has(v.user)) ubr.set(v.user, v.br);
  for (const v of invoices) { if (v.ret || !months.includes(v.dt.slice(0, 7))) continue; const o = S(v.dt.slice(0, 7), v.br, v.user); o.ci++; o.cust.add(v.cid); o.earned += v.earned || 0; o.spent += v.spent || 0; o.net += v.net; if (v.spent > 0) o.red++; }
  for (const x of people) { const c = x.c; if (!c.created || !months.includes(c.created.slice(0, 7)) || !c.by) continue; S(c.created.slice(0, 7), ubr.get(c.by) || '', c.by).cards++; }
  const totInv = new Map(); for (const x of counts) totInv.set(sk(x.month, x.br, x.user), (totInv.get(sk(x.month, x.br, x.user)) || 0) + x.inv);
  const staff = [...st.values()].map(o => [o.m, o.br, o.u, totInv.get(sk(o.m, o.br, o.u)) || null, o.ci, o.cust.size, o.cards, r2(o.earned), o.red, r2(o.spent), r2(o.spent * pv)])
    .sort((a, b) => b[0].localeCompare(a[0]) || a[1].localeCompare(b[1]) || b[4] - a[4]);
  const d90 = addDays(today, -90);
  const redeem = invoices.filter(v => !v.ret && v.spent > 0 && v.dt.slice(0, 10) >= d90).sort((a, b) => b.dt.localeCompare(a.dt)).slice(0, 3000)
    .map(v => { const x = who.get(v.cid); return [v.dt, v.br, v.user, x ? x.card.n : '', x ? x.card.ph : '', r2(v.spent), r2(v.spent * pv), r2(v.net)]; });
  return {
    today, staff, redeem, months: monthly, reg_this: reg(months[11]), reg_prev: reg(months[10]), month_this: months[11], month_prev: months[10],
    br_pts: Object.entries(brPts).map(([br, o]) => [br, r2(o.earned), r2(o.spent), r2(o.net)]).sort((a, b) => b[3] - a[3]),
    cat_pts: Object.entries(catPts).map(([c, o]) => [c, r2(o.net), r2(o.pts), rate[c] ?? null]).sort((a, b) => b[1] - a[1]),
    outstanding: r2(outstanding), outstanding_value: r2(outstanding * pv), point_value: pv,
    customers: custTotal, active12: act12, clv: act12 ? r2(P.reduce((a, x) => a + x.mny, 0) / act12) : 0,
    segs: Object.fromEntries(Object.entries(segs).map(([k, o]) => [k, [o.n, r2(o.mny)]])),
    vip: lists.vip.slice(0, 200).map(row), risk: lists.risk.slice(0, 300).map(row), lost: lists.lost.slice(0, 300).map(row),
    overdue: overdue.slice(0, 500), pts_effect: { used: grp(true), not: grp(false) }, pairs, rules: RULES
  };
}
