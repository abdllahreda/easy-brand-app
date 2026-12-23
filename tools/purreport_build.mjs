// «تقرير المشتريات»: turns the READ-ONLY ICP exports into the data the screen shows (shape described in public/purreport-calc.js).
// Shared by the management PC (purreport_app.mjs keeps a copy of this file next to it) and the demo (make_demo_purreport.mjs). No files, no network here.
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100;
export const CATS = ['أدوية', 'تجميل', 'مستلزمات', 'حليب', 'حفايض'];   // always shown, in this order; ICP's own name for the first one is «دواء»
const NAME = { 'دواء': 'أدوية' };
// ICP enters opening stock as an "invoice" from the company itself at 100% discount: not a purchase
const OWN = /^\s*easy\s*brand/i;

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
  for (const [rows, sign] of [[T.sales, 1], [T.salesReturns, -1]]) for (const r of rows) { const c = cat(r.agent), k = r.d + '|' + c, o = s.get(k) || [r.d, c, 0, 0]; o[2] += sign * f(r.net); o[3] += sign * f(r.vat); s.set(k, o); }
  const sales = [...s.values()].map(o => [o[0], o[1], r2(o[2]), r2(o[3])]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  return { data_time: dataTime, cats, branches, sup, inv, ret, sales, opening };
}
