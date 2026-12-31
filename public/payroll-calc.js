// Payroll rules of «حساب الرواتب» (payroll.html): the owner's Excel sheet «شيت الرواتب», formula by formula.
// Pure functions only (no page, no network), so the numbers can be checked with Node.
// No names, salaries or targets are written here: they live encrypted in Firestore «payroll» (owner only).

export const norm = s => String(s ?? "").trim().replace(/ة/g, "ه").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, " ").toLowerCase();
const n0 = v => { const n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : 0; };
export const r2 = v => Math.round((v + Number.EPSILON * Math.sign(v)) * 100) / 100;

// neutral starting values: this file is public on the web, so the owner's real steps and rates come from his sheet or the settings tab
export const DEFAULTS = {
  // [from this achievement, share paid]
  tiers: { sales: [[0, 0], [0.7, 0], [0.8, 0], [0.9, 0], [1, 1]], list: [[0, 0], [0.6, 0], [0.7, 0], [0.8, 0], [0.9, 0], [1, 1]] },
  k: { comm: 0, hours: 8, friday: 0, days: 26, roundS: false, roundL: false, dec: 0, listPct: 0, step: 15 },
};

// XLOOKUP(value, from, share, 0, -1): the highest step that is not above the value
export function tier(steps, v) {
  let best = null;
  for (const [from, share] of steps) if (from <= v + 1e-12 && (!best || from > best[0])) best = [from, share];
  return best ? best[1] : 0;
}
const approve = (v, on, dec) => { if (!on) return v; const p = 10 ** (2 + n0(dec)); return Math.round(v * p) / p; };
const has = v => v !== null && v !== undefined && v !== "" && isFinite(v);

/* set   = { emps:[{id,name,code,user,br,basic,housing,h4,adm,contract,off}], tiers, k }
   month = { targets:{branch:{t,lp}}, rows:[{user,br,net_vat,tax,points,milk,diap,list,inc}], vars:{empId:{c,d,fri,ot,adm,extra,ded,...}},
             ovr:{"empId|branch":{l,s,lp,sp}}, brOvr:{branch:{l,s}}, admins:[{name,total,ded,contract}] } */
export function compute(set, month) {
  const k = { ...DEFAULTS.k, ...(set.k || {}) }, T = set.tiers || DEFAULTS.tiers;
  const rows = month.rows || [], names = [];
  for (const b of [...Object.keys(month.targets || {}), ...rows.map(r => r.br), ...set.emps.map(e => e.br)]) if (b && !names.some(x => norm(x) === norm(b))) names.push(b);
  const pick = (o, b) => { for (const x in (o || {})) if (norm(x) === norm(b)) return o[x]; return null; };

  const branches = names.map(name => {
    const rs = rows.filter(r => norm(r.br) === norm(name)), sum = f => rs.reduce((a, r) => a + n0(r[f]), 0), tg = pick(month.targets, name) || {}, o = pick(month.brOvr, name) || {};
    const total = sum("net_vat"), points = sum("points"), net = total - points, target = n0(tg.t), list = sum("list"), ltarget = target * (has(tg.lp) ? tg.lp : k.listPct);
    const ach = target ? net / target : 0, lach = ltarget ? list / ltarget : 0;
    const sOk = has(o.s) ? o.s : approve(ach, k.roundS, k.dec), lOk = has(o.l) ? o.l : approve(lach, k.roundL, k.dec);
    return { name, total, points, net, target, ach, sOk, sShare: tier(T.sales, sOk), list, ltarget, lach, lOk, lShare: tier(T.list, lOk), sEx: has(o.s), lEx: has(o.l) };
  });
  const B = b => branches.find(x => norm(x.name) === norm(b));

  const known = new Set();
  const emps = set.emps.filter(e => !e.off || rows.some(r => norm(r.user) === norm(e.user))).map(e => {
    const v = (month.vars || {})[e.id] || {}, days = k.days || 26;
    const mine = rows.filter(r => norm(r.user) === norm(e.user) && e.user);
    if (e.user) known.add(norm(e.user));
    // his home branch first, then every other branch he sold in
    const brs = [e.br, ...mine.map(r => r.br)].filter((b, i, a) => b && a.findIndex(x => norm(x) === norm(b)) === i);
    const parts = brs.map(br => {
      const rs = mine.filter(r => norm(r.br) === norm(br)), sum = f => rs.reduce((a, r) => a + n0(r[f]), 0), b = B(br), o = pick2(month.ovr, e.id, br);
      const list = sum("list"), inc = sum("inc"), gross = sum("net_vat"), tax = sum("tax"), points = sum("points"), md = sum("milk") + sum("diap");
      const net = gross - tax - points, base = net - md - list;
      const lOk = has(o.l) ? o.l : b.lOk, sOk = has(o.s) ? o.s : b.sOk, lAuto = tier(T.list, lOk), sAuto = tier(T.sales, sOk);
      const lShare = has(o.lp) ? o.lp : lAuto, sShare = has(o.sp) ? o.sp : sAuto;   // the owner may also type the paid share itself; it wins over the step
      const listPay = inc * lShare, comm = base * k.comm * sShare, list0 = inc * b.lShare, comm0 = base * k.comm * b.sShare;
      return { br: b.name, b, list, inc, gross, tax, points, net, md, base, lOk, sOk, lAuto, sAuto, lShare, sShare, lpEx: Math.abs(lShare - lAuto) > 1e-9, spEx: Math.abs(sShare - sAuto) > 1e-9, listPay, comm, list0, comm0, lEx: Math.abs(lOk - b.lOk) > 1e-9, sEx: Math.abs(sOk - b.sOk) > 1e-9 };
    });
    const s = f => parts.reduce((a, p) => a + p[f], 0);
    const c = Math.min(n0(v.c), days), d = Math.min(n0(v.d), days);
    const basic = n0(e.basic) / days * c, housing = n0(e.housing) / days * c, h4 = n0(e.h4) / days * d, friday = n0(v.fri) * k.friday;
    const hourRate = n0(e.basic) / days / k.hours, ot = n0(v.ot) * hourRate, adm = has(v.adm) ? v.adm : n0(e.adm), extra = n0(v.extra), ded = n0(v.ded);
    const listPay = s("listPay"), comm = s("comm"), total = basic + housing + h4 + friday + listPay + comm + ot + adm + extra;
    return { e, v, parts, basic, housing, h4, friday, hourRate, ot, adm, extra, ded, listPay, comm, total, net: total - ded, exc: s("listPay") - s("list0") + s("comm") - s("comm0"),
      ...madad(total, ded, e.contract) };
  });
  const admins = (month.admins || []).filter(a => a.name || a.total).map(a => ({ a, total: n0(a.total), ded: n0(a.ded), net: n0(a.total) - n0(a.ded), ...madad(n0(a.total), n0(a.ded), a.contract) }));
  const S = (list, f) => list.reduce((x, y) => x + y[f], 0);
  const tot = list => Object.fromEntries(["total", "ded", "net", "transfer", "just", "rest"].map(f => [f, S(list, f)]));
  const orphans = {};
  for (const r of rows) if (!known.has(norm(r.user))) (orphans[r.user] ||= { user: r.user, brs: [], total: 0 }, orphans[r.user].brs.push(r.br), orphans[r.user].total += n0(r.net_vat));
  const te = tot(emps), ta = tot(admins);
  return { k, branches, emps, admins, orphans: Object.values(orphans), sumE: te, sumA: ta, sum: Object.fromEntries(Object.keys(te).map(f => [f, te[f] + ta[f]])) };
}
function pick2(ovr, id, br) { for (const x in (ovr || {})) { const i = x.indexOf("|"); if (x.slice(0, i) === id && norm(x.slice(i + 1)) === norm(br)) return ovr[x] || {}; } return {}; }

// «شيت مدد»: transfer = the smaller of the salary and the contract salary; the shortfall is the justification (negative)
function madad(total, ded, contract) {
  const c = n0(contract), transfer = c ? Math.min(total, c) : 0;
  return { contract: c, transfer, just: c && total < c ? total - c : 0, rest: total - ded - transfer };
}

/* ---------- attendance: the owner's approved rules (الدليل الإرشادي in the attendance sheet) ----------
   shifts = [{ emp, br, day:"yyyy-mm-dd", h }]; home = { emp: branch }.
   base  : Saturday–Thursday, a day of 8 hours or more = 1, less = hours / 8
   d12   : days above 8 hours; what is short of 12 is covered from the days above 12, the rest is deducted (hours / 4)
   friday: 12 hours each; per branch 12 × the number of Fridays: up to 24 hours for each of its own pharmacists, then up to 24 for a
           visitor, then what is left for its own pharmacists; hours above that go to overtime
   ot    : Friday hours above the share + weekday hours above 12 left after covering the short days */
export function attendance(shifts, home, month) {
  const [y, m] = month.split("-").map(Number), dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), dow = d => new Date(d + "T00:00:00Z").getUTCDay();
  let fridays = 0; for (let i = 1; i <= dim; i++) if (new Date(Date.UTC(y, m - 1, i)).getUTCDay() === 5) fridays++;
  const E = {};
  for (const s of shifts) {
    if (!s.day.startsWith(month) || !(s.h > 0)) continue;
    const e = E[s.emp] ||= { days: {}, fri: {}, brs: [] };
    if (s.br && !e.brs.includes(s.br)) e.brs.push(s.br);
    if (dow(s.day) === 5) e.fri[s.br || ""] = (e.fri[s.br || ""] || 0) + s.h; else e.days[s.day] = (e.days[s.day] || 0) + s.h;
  }
  const friOk = {}, cap = fridays * 12;
  for (const br of new Set(Object.values(E).flatMap(e => Object.keys(e.fri)))) {
    let left = cap;
    const who = Object.keys(E).filter(id => E[id].fri[br]).map(id => ({ id, h: E[id].fri[br], own: norm(home[id]) === norm(br), got: 0 }));
    const give = (list, max) => { for (const w of list) { const g = Math.max(0, Math.min(w.h - w.got, max - w.got, left)); w.got += g; left -= g; } };
    give(who.filter(w => w.own), 24); give(who.filter(w => !w.own), 24); give(who.filter(w => w.own), Infinity);
    for (const w of who) friOk[w.id] = (friOk[w.id] || 0) + w.got;
  }
  const out = {};
  for (const id in E) {
    const e = E[id], hs = Object.entries(e.days).sort(); let base = 0, n = 0, short = 0, over = 0;
    for (const [, h] of hs) { base += h >= 8 ? 1 : h / 8; if (h > 8) { n++; if (h < 12) short += 12 - h; else over += h - 12; } }
    const cover = Math.min(short, over), fh = Object.values(e.fri).reduce((a, v) => a + v, 0), fri = r2((friOk[id] || 0) / 12);
    const low = hs.filter(([, h]) => h < 12).map(([d, h]) => `${+d.slice(8)}: ${r2(h)}س`);
    const friOt = Math.max(0, fh - fri * 12);
    out[id] = { c: r2(base), d: r2(Math.max(0, n - (short - cover) / 4)), fri, ot: r2((friOt < 0.1 ? 0 : friOt) + over - cover), place: e.brs.join(" + "),
      note: [fh ? `جمعات ${r2(fh)}س` : "", low.length ? `دوام ناقص [${low.join("، ")}]` : ""].filter(Boolean).join(" | ") };
  }
  return out;
}

// clock-in / clock-out records -> shifts (same pairing as the hours report in admin.html); a shift belongs to the day it started
export function pairPunches(punches, stepMin = 15) {
  const by = {}, shifts = [], issues = [], round = h => stepMin ? Math.round(h * 60 / stepMin) * stepMin / 60 : h;
  for (const p of [...punches].sort((a, b) => a.at - b.at)) (by[p.staffId] ||= []).push(p);
  const day = t => new Date(t.getTime() + 3 * 3600e3).toISOString().slice(0, 10);   // Riyadh day
  for (const id in by) {
    let open = null;
    for (const p of by[id]) {
      if (p.type === "in") { if (open) issues.push({ emp: id, name: p.name, day: day(open.at), t: "دخول بدون خروج" }); open = p; }
      else if (open && p.at - open.at <= 18 * 3600e3) { shifts.push({ emp: id, br: open.branchName, day: day(open.at), h: round((p.at - open.at) / 3600e3) }); open = null; }
      else { if (open) issues.push({ emp: id, name: p.name, day: day(open.at), t: "دخول بدون خروج" }); issues.push({ emp: id, name: p.name, day: day(p.at), t: "خروج بدون دخول" }); open = null; }
    }
    if (open) issues.push({ emp: id, name: open.name, day: day(open.at), t: "دخول بدون خروج" });
  }
  return { shifts, issues };
}

/* ---------- the month's sales, from the dashboard data the management PC already sends from ICP ---------- */
export function salesRows(dash) {
  const cat = (p, name) => (p.categories || []).filter(c => norm(c.name) === norm(name)).reduce((a, c) => a + n0(c.net), 0), out = [];
  for (const b of dash.branches || []) for (const p of b.pharmacists || [])
    out.push({ user: p.name, br: b.name, net_vat: r2(n0(p.net_vat)), tax: r2(n0(p.net_vat) - n0(p.net)), points: r2(n0(p.points)), milk: r2(cat(p, "حليب")), diap: r2(cat(p, "حفايض")), list: r2(n0(p.list_net)), inc: r2(n0(p.incentive)) });
  return out;
}

/* ---------- reading the owner's own files (in the browser; nothing is sent anywhere) ---------- */
const str = v => String(v ?? "").trim();
const grid = (X, ws) => X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });

// «الحضور»: one row per pharmacist: code, name, base days, 12-hour days, Fridays, overtime hours, notes
export function readAttendance(X, wb) {
  for (const sn of wb.SheetNames) {
    const g = grid(X, wb.Sheets[sn]), h = g.findIndex(r => r && str(r[0]).toUpperCase() === "ID");
    if (h < 0) continue;
    const out = [];
    for (const r of g.slice(h + 1)) { if (!r || !/^\d+$/.test(str(r[0]))) { if (out.length) break; continue; } out.push({ code: str(r[0]), name: str(r[1]), c: n0(r[2]), d: n0(r[3]), fri: n0(r[4]), ot: n0(r[5]), note: str(r[6]) }); }
    if (out.length) return { title: str((g[0] || []).find(Boolean)), rows: out };
  }
  return null;
}

// «شيت الرواتب»: settings + the month's attendance, additions, deductions and approved percentages.
// Returns { month:"yyyy-mm", set, m, ref } (ref = the sheet's own totals, to compare with the app)
export function readPayrollSheet(X, wb) {
  const names = wb.SheetNames.filter(n => n.trim().startsWith("إعدادات")); if (!names.length) return null;
  const sn = names[names.length - 1], tag = sn.replace("إعدادات", "").trim(), mm = tag.match(/(\d{1,2})\s*-\s*(\d{4})/); if (!mm) return null;
  const sheet = p => { const n = wb.SheetNames.find(x => x.trim() === `${p} ${tag}`); return n ? grid(X, wb.Sheets[n]) : []; };
  const S = sheet("إعدادات"), V = sheet("متغيرات"), C = sheet("حسابات"), P = sheet("قسائم");
  const at = (g, t, c = 0) => g.findIndex(r => r && str(r[c]) === t);
  const h = at(S, "الرقم"), emps = [];
  for (const r of S.slice(h + 1)) { if (!r || !(n0(r[0]) > 0) || !str(r[1])) break; emps.push({ id: "e" + str(r[2] || r[0]), name: str(r[1]), code: str(r[2]), user: str(r[3]), br: str(r[4]), basic: n0(r[5]), housing: n0(r[6]), h4: n0(r[7]), adm: n0(r[8]), contract: 0 }); }
  const bh = at(S, "الفرع"), targets = {}, tiers = { sales: [], list: [] };
  let more = true;
  for (const r of S.slice(bh + 1, bh + 12)) {
    if (!r || !str(r[0])) more = false;   // the branch table ends at its first empty row (the constants come below it)
    if (!r) continue;
    if (more && typeof r[1] === "number") targets[str(r[0])] = { t: n0(r[1]), lp: n0(r[2]) };
    if (typeof r[5] === "number") tiers.sales.push([r[5], n0(r[6])]);
    if (typeof r[8] === "number") tiers.list.push([r[8], n0(r[9])]);
  }
  const kv = t => { const r = S.find(x => x && str(x[0]).startsWith(t)); return r ? r[1] : null; }, num = (v, d) => typeof v === "number" ? v : d, D = DEFAULTS.k;
  const k = { ...D, comm: num(kv("نسبة العمولة"), D.comm), hours: num(kv("ساعات اليوم"), D.hours), friday: num(kv("قيمة بدل الجمعة"), D.friday), days: num(kv("أيام العمل الأساسية"), D.days),
    roundS: str(kv("تقريب نسبة تحقيق المبيعات")) === "نعم", roundL: str(kv("تقريب نسبة تحقيق الليستة")) === "نعم", dec: num(kv("عدد الخانات"), 0) };

  // month variables (same order as the settings), then what the slips really used (values typed over in a slip win)
  const vars = {}, ref = { emps: {}, admins: {} }, vh = at(V, "الرقم"), ch = at(C, "الرقم");
  const slips = {}; let cur = null;
  for (const r of P) { if (!r) continue; if (str(r[0]) === "اسم الصيدلي") cur = slips[str(r[1])] = {}; else if (cur && str(r[0]) === "أخرى") cur.next = true; else if (cur && cur.next) { cur.extraNote = str(r[1]); cur.next = false; } else if (cur && str(r[0]) === "سلف وخصومات") cur.dedNote = str(r[1]); }
  emps.forEach((e, i) => {
    const r = V[vh + 1 + i] || [], c = C[ch + 1 + i] || [], sl = slips[e.name] || {}, adm = n0(c[22]);
    vars[e.id] = { c: n0(r[2]), d: n0(r[3]), fri: n0(r[4]), ot: n0(r[5]), extra: n0(c[23]), ded: n0(c[25]), extraNote: sl.extraNote && sl.extraNote !== "إضافات أخرى" ? sl.extraNote : "", dedNote: sl.dedNote || "", note: str(r[9]), place: str(r[10]) };
    if (Math.abs(adm - e.adm) > 0.004) vars[e.id].adm = adm;
    ref.emps[e.id] = { total: n0(c[24]), net: n0(c[26]) };
  });
  // approved percentages: an exception only where it differs from the branch's own percentage
  const ovr = {}, dh = at(C, "#");
  for (const r of dh < 0 ? [] : C.slice(dh + 1)) { if (!r || typeof r[0] !== "number") break; const e = emps[r[0] - 1]; if (!e) continue; const o = {};
    if (Math.abs(n0(r[7]) - n0(r[26])) > 1e-9) o.l = n0(r[7]); if (Math.abs(n0(r[17]) - n0(r[27])) > 1e-9) o.s = n0(r[17]); if ("l" in o || "s" in o) ovr[e.id + "|" + str(r[3])] = o; }
  const brOvr = {}, b4 = at(C, "الفرع");
  for (const r of C.slice(b4 + 1, b4 + 12)) { if (!r || !str(r[0]) || str(r[0]) === "الإجمالي") break; const o = {}; if (Math.abs(n0(r[11]) - approve(n0(r[5]), k.roundS, k.dec)) > 1e-9) o.s = n0(r[11]); if (Math.abs(n0(r[12]) - approve(n0(r[9]), k.roundL, k.dec)) > 1e-9) o.l = n0(r[12]); if ("l" in o || "s" in o) brOvr[str(r[0])] = o; }

  // administration staff and «مدد» contracts
  const one = p => { const n = wb.SheetNames.find(x => x.trim() === p); return n ? grid(X, wb.Sheets[n]) : []; }, G = one("مرسل للإدارة"), M = one("شيت مدد"), contracts = {}, admins = [];
  for (const r of M) if (r && typeof r[0] === "number" && str(r[1])) contracts[norm(r[1])] = n0(r[4]);
  for (const e of emps) e.contract = contracts[norm(e.name)] || 0;
  const ah = G.findIndex(r => r && str(r[0]).startsWith("الإداريون"));
  if (ah >= 0) for (const r of G.slice(ah + 2)) { if (!r) continue; if (str(r[1]).startsWith("إجمالي")) break; if (str(r[1])) admins.push({ name: str(r[1]), total: n0(r[2]), ded: n0(r[3]), contract: contracts[norm(r[1])] || 0 }); }
  const gt = G.find(r => r && str(r[1]).startsWith("الإجمالي العام")); if (gt) ref.sum = { total: n0(gt[2]), ded: n0(gt[3]), transfer: n0(gt[4]), just: n0(gt[5]), rest: n0(gt[6]) };
  const rows = [], I = sheet("مدخلات"), ih = I.findIndex(r => r && str(r[0]) === "اسم المستخدم");
  if (ih >= 0) {
    const get = (u, b) => rows.find(x => norm(x.user) === norm(u) && norm(x.br) === norm(b)) || (rows.push({ user: str(u), br: str(b), net_vat: 0, tax: 0, points: 0, milk: 0, diap: 0, list: 0, inc: 0 }), rows[rows.length - 1]);
    for (const r of I.slice(ih + 1)) { if (!r || str(r[0]) === "الإجمالي") break;
      if (str(r[0]) && str(r[4])) Object.assign(get(r[0], r[4]), { net_vat: n0(r[1]), tax: n0(r[2]), points: n0(r[3]) });
      if (str(r[5]) && str(r[8])) Object.assign(get(r[5], r[8]), { milk: n0(r[6]), diap: n0(r[7]) });
      if (str(r[9]) && str(r[12])) Object.assign(get(r[9], r[12]), { list: n0(r[10]), inc: n0(r[11]) }); }
  }
  return { month: `${mm[2]}-${mm[1].padStart(2, "0")}`, set: { emps, tiers, k }, m: { targets, vars, ovr, brOvr, admins }, ref, rows };
}
