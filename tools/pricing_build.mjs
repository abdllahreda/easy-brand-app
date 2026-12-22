// «مراجعة التسعير»: turns the READ-ONLY ICP exports into the data the screen shows (shape described in public/pricing-calc.js).
// Shared by the management PC (pricing_app.mjs keeps a copy of this file next to it) and the demo (make_demo_pricing.mjs). No files, no network here.
const f = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;
const day = d => Math.round(Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') / 864e5);
export const CATS = ['تجميل'], SOON = ['حليب', 'مستلزمات', 'حفايض'];      // a category moves to CATS once the owner has reviewed the previous one
export const RANGES = { 'تجميل': [30, 33] };                               // accepted profitability (owner, 2026-12-22)
const SHOPS = ['47', '48', '21', '22', '23'], WH = ['49', '46', '42'];     // pharmacies in the order of the other screens; warehouses (not damaged / expired stores)
const BONUS_DAYS = 45;

// ICP keeps the supplier's free goods as a separate invoice (or line) at 100% discount. They belong to the paid purchase from the
// same supplier nearest in time, so its cost per box is spread over paid + free. Other zero-value invoices are
// not purchases (ICP also uses them, under the company's own name, to enter opening stock): kept only when the item was never bought.
export function mergeBonus(rows) {
  const paid = [], free = [];
  for (const r of rows) (r.net > 0.005 && r.q > 0 ? paid : free).push({ ...r });
  const left = [];
  for (const b of free) {
    const near = paid.filter(p => p.sup === b.sup && Math.abs(day(p.d) - day(b.d)) <= BONUS_DAYS).sort((x, y) => Math.abs(day(x.d) - day(b.d)) - Math.abs(day(y.d) - day(b.d)))[0];
    if (near) near.f += b.q + b.f; else if (b.q + b.f > 0) left.push({ ...b, net: 0, f: b.q + b.f, q: 0 });
  }
  return (paid.length ? paid : left).sort((x, y) => (y.d < x.d ? -1 : y.d > x.d ? 1 : 0));
}

// T = the export tables as arrays of row objects
export function buildPricing(T, dataTime) {
  const today = dataTime.slice(0, 10), T0 = day(today);
  const agent = Object.fromEntries(T.agents.map(r => [r.AgentId, r.AgentName.trim()]));
  const branches = SHOPS.map(id => { const n = (T.branches.find(r => r.BranchId === id) || {}).BranchName || id; return (n.includes('(') ? n.slice(n.lastIndexOf('(') + 1) : n).replace(/[\s)]+$/, '').trim(); });
  const sup = Object.fromEntries(T.suppliers.map(r => [r.SupplierId, r.SupplierName.trim()]));
  const IT = new Map(T.items.filter(r => CATS.includes(agent[r.AgentId])).map(r => [r.ItemId, r]));
  const ratio = i => Math.max(1, Math.trunc(f(IT.get(i).big_ratio)) || 1);
  const unit = new Map(T.units.map(r => [r.ItemUnitId, f(r.UnitRatio) || 1]));
  const group = (rows, key) => { const m = new Map(); for (const r of rows) if (IT.has(r[key])) { const a = m.get(r[key]); if (a) a.push(r); else m.set(r[key], [r]); } return m; };
  const BAT = group(T.batches, 'ItemId'), PUR = group(T.purchases, 'item'), SAL = group(T.sales, 'item'), POL = group(T.policy, 'ItemId'), PRO = group(T.promos, 'ItemId'), BCX = group(T.barcodes, 'item');
  const pb = new Map(); for (const r of T.promoBranches) { const a = pb.get(r.promo) || []; a.push(r.BranchId); pb.set(r.promo, a); }
  const items = [];
  for (const [i, it] of IT) {
    const q = ratio(i), b = [];
    for (const r of BAT.get(i) || []) {
      const s = SHOPS.indexOf(r.BranchId), j = s >= 0 ? s : WH.includes(r.BranchId) ? SHOPS.length : -1;
      if (j < 0 || !(f(r.Balance) > 0)) continue;
      const p = f(r.batch_price);
      b.push([j, r.BatchNo || '', String(r.ExpiryDate || '').slice(0, 10), r2(f(r.Balance) / q), p > 0 ? r2(p * q / (unit.get(r.batch_unit) || 1)) : null]);
    }
    if (!b.length) continue;                                                // the review is about what is on the shelf
    const card = f(it.big_price) || f(it.small_price) * q;
    if (!b.some(x => x[4] > 0) && card > 0) for (const x of b) x[4] = r2(card);   // no batch price at all: the item card's
    const rows = (PUR.get(i) || []).map(r => ({ d: r.d, sup: r.sup, inv: r.code, q: f(r.paid) / q, f: f(r.free) / q, net: f(r.gross) - f(r.disc), gross: f(r.gross), v: r.vr === '' ? null : f(r.vr), p: f(r.pub) > 0 ? r2(f(r.pub) * q) : null }));
    const pu = mergeBonus(rows).slice(0, 3).map(r => ({ d: r.d, s: sup[r.sup] || '', inv: r.inv, q: r2(r.q), f: r2(r.f), u: r.net > 0.005 ? r4(r.net / (r.q + r.f)) : 0, g: r.q > 0 ? r2(r.gross / r.q) : null, v: r.v, p: r.p }));
    const pr = (PRO.get(i) || []).filter(r => day(r.start_d) <= T0 && day(r.end_d) >= T0).map(r => {
      const on = pb.get(r.promo) || [], js = on.map(x => SHOPS.indexOf(x)).filter(x => x >= 0);
      return on.length && !js.length ? null : [String(r.slogan || r.notes || 'عرض').trim().slice(0, 80), f(r.tqty) || 1, f(r.disc), f(r.price), r.end_d, js.length === SHOPS.length ? [] : js];
    }).filter(p => p && (p[2] > 0 || p[3] > 0));
    const po = []; for (const r of POL.get(i) || []) { const v = [String(r.pol_name || '').trim(), r2(f(r.SalesPrice)), r2(f(r.disc))]; if (!po.some(x => x.join() === v.join())) po.push(v); }
    const sl = SHOPS.map(id => { const a = (SAL.get(i) || []).filter(r => r.br === id), t = k => a.reduce((s, r) => s + f(r[k]), 0); return [r2(t('q') / q), r2(t('q30') / q), r2(t('gross') - t('disc')), r2(t('gross'))]; });
    items.push({ c: it.ItemCode, n: (it.ItemNameEn || it.ItemName || '').trim(), k: agent[it.AgentId], bc: [...new Set((BCX.get(i) || []).map(r => String(r.bc).trim()))].slice(0, 6).join('|'), v: it.VATRatio === '' || it.VATRatio == null ? null : f(it.VATRatio), pu, b, pr, po, sl });
  }
  return { data_time: dataTime, branches, cats: CATS, soon: SOON, ranges: RANGES, items };
}
