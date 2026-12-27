// «ساعات الذروة» (rush.html): sales of every pharmacy per day and hour of the day. No cost, no customer, no item: only net sales incl. VAT and invoices.
// Used by the management PC (rush_app.mjs keeps a copy of this file) and by tools/make_demo_rush.mjs.
// sales / returns rows: { d: yyyy-mm-dd, h: 0-23, br: BranchId, n: invoices, net: value incl. VAT }; a return is taken off the hour it was made in.
export const SHOPS = ['47', '48', '21', '22', '23'];
const day = s => Date.parse(s + 'T00:00:00Z') / 864e5, r2 = v => Math.round(v * 100) / 100;
const short = n => (n.includes('(') ? n.slice(n.lastIndexOf('(') + 1) : n).replace(/[\s)]+$/, '').trim();

export function buildRush({ branches, sales, returns }, dataTime, only = SHOPS) {
  const from = sales.reduce((m, r) => r.d < m ? r.d : m, '9999-12-31'), base = day(from), m = new Map();
  const add = (r, sg) => {
    const b = only.indexOf(String(r.br)); if (b < 0 || r.d < from) return;
    const k = (day(r.d) - base) * 1000 + b * 24 + +r.h, x = m.get(k) || [day(r.d) - base, b, +r.h, 0, 0];
    x[3] += sg * (+r.net || 0); if (sg > 0) x[4] += +r.n || 0; m.set(k, x);
  };
  sales.forEach(r => add(r, 1)); returns.forEach(r => add(r, -1));
  const names = Object.fromEntries(branches.map(b => [String(b.BranchId), short(b.BranchName)]));
  return { data_time: dataTime, from, shops: only.map(id => ({ id, name: names[id] || id })), rows: [...m.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(x => [x[0], x[1], x[2], r2(x[3]), x[4]]) };
}
