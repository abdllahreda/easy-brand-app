// The salary slip (same layout as «قسائم» in the owner's sheet), shared by payroll.html (owner) and me.html (the pharmacist's own page).
// slipModel() keeps only what is printed on the slip: that is all a pharmacist ever receives. Never add contract, transfer or
// other people's figures to it.
const f2 = v => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const mName = m => { const [y, x] = m.split("-"); return `${+x}-${y}`; };
const m = v => Math.abs(v) < 0.005 ? "-" : v < 0 ? `(${f2(-v)})` : f2(v), p = v => (v * 100).toFixed(2) + "%";
export { m as money };

// x = one row of compute().emps, k = compute().k. rows: [label, value, due, isException]
export function slipModel(x, k, month) {
  const L = [], v = x.v, e = x.e, g = (label, color, bg, rows) => L.push({ label, color, bg, rows }), multi = x.parts.length > 1, t = (l, p) => multi ? l + "\n(" + p.br + ")" : l;
  g("الأساسي", "#9bc2e6", "#ddebf7", [["قيمة الأساسي الشهري", m(e.basic)], [`أيام العمل الأساسية (من ${k.days})`, String(v.c || 0), m(x.basic)]]);
  g("بدل سكن", "#a9d08e", "#e2efda", [["قيمة بدل السكن الشهري", m(e.housing)], [`أيام العمل الأساسية (من ${k.days})`, String(v.c || 0), m(x.housing)]]);
  g("بدل 4 ساعات", "#f4b084", "#fce4d6", [["قيمة بدل 4 ساعات الشهري", m(e.h4)], [`أيام عمل 12 ساعة (من ${k.days})`, String(v.d || 0), m(x.h4)]]);
  g("بدل الجمعة", "#b4a7d6", "#e4dfec", [["قيمة الجمعة الواحدة", m(k.friday)], ["عدد الجمع", String(v.fri || 0), m(x.friday)]]);
  for (const q of x.parts) g(t("لستة تحفيز", q), "#76c7c0", "#ddf1ef", [["جمهور الليستة", m(q.list)], ["قيمة التحفيز", m(q.inc)], ["تارجيت الليستة للفرع", m(q.b.ltarget)], ["جمهور الليستة للفرع", m(q.b.list)], ["نسبة التحقيق الدقيقة من التارجيت", p(q.b.lach)], ["نسبة التحقيق المعتمدة", p(q.lOk), null, q.lEx], ["النسبة المستحقة", p(q.lShare), m(q.listPay), q.lpEx]]);
  for (const q of x.parts) g(t(`عمولة ${+(k.comm * 100).toFixed(2)}%`, q), "#ffd966", "#fff2cc", [["صافي مبيعات الصيدلي بدون ضريبة ونقاط", m(q.net)], ["مبيعات الحليب والحفايض", m(q.md)], ["جمهور الليستة", m(q.list)], ["الإجمالي بدون الحليب والحفايض والليستة", m(q.base)], ["إجمالي مبيعات الفرع بدون نقاط", m(q.b.net)], ["تارجيت إجمالي المبيعات للفرع", m(q.b.target)], ["نسبة التحقيق الدقيقة من التارجيت", p(q.b.ach)], ["نسبة التحقيق المعتمدة", p(q.sOk), null, q.sEx], ["النسبة المستحقة", p(q.sShare), m(q.comm), q.spEx]]);
  g("أوفر تايم", "#f4a6b7", "#fbe5ea", [["عدد ساعات العمل الإضافية", String(v.ot || 0)], ["سعر الساعة", m(x.hourRate), m(x.ot)]]);
  g("أخرى", "#bfbfbf", "#ededed", [["بدل إداري", "", m(x.adm)], [v.extraNote || "إضافات أخرى", "", m(x.extra)]]);
  const notes = x.parts.flatMap(q => { const b = multi ? ` (${q.br})` : "", n = (l, ex, a, z, px, s0, s1, r0, r1) => (ex || px) && `• ${l}${b}: ${[ex && `نسبة التحقيق من ${p(a)} إلى ${p(z)}`, px && `النسبة المستحقة من ${p(s0)} إلى ${p(s1)}`].filter(Boolean).join("، ")} | قبل الاستثناء ${f2(r0)} وبعده ${f2(r1)} | مقدار الاستثناء ${f2(r1 - r0)}`;
    return [n("لستة التحفيز", q.lEx, q.b.lOk, q.lOk, q.lpEx, q.b.lShare, q.lShare, q.list0, q.listPay), n(`عمولة ${+(k.comm * 100).toFixed(2)}%`, q.sEx, q.b.sOk, q.sOk, q.spEx, q.b.sShare, q.sShare, q.comm0, q.comm)].filter(Boolean); });
  return { m: month, name: e.name, code: e.code, place: v.place || e.br, groups: L, notes, dedNote: v.dedNote || "", total: x.total, ded: x.ded, net: x.net };
}

// where the cells the owner may edit are on the drawn slip, as fractions of the picture: «النسبة المستحقة» (same order as x.parts: list, then commission) and the admin allowance
export function slipCells(M) {
  const W = 926, H = 34, all = 58 + 12 + 84 + M.groups.reduce((a, s) => a + s.rows.length, 0) * H + 3 * 40 + (M.notes.length ? 54 + M.notes.length * 27 : 0) + 8, out = []; let y = 58 + 12 + 84;
  for (const s of M.groups) for (const r of s.rows) { if (r[0] === "النسبة المستحقة" || (s.label === "أخرى" && r === s.rows[0])) out.push({ adm: s.label === "أخرى", left: s.label === "أخرى" ? 0 : 175 / W, top: y / all, width: 175 / W, height: H / all }); y += H; }
  return out;
}

export function drawSlip(M) {
  const W = 926, H = 34, rows = M.groups.reduce((a, s) => a + s.rows.length, 0), height = 58 + 12 + 84 + rows * H + 3 * 40 + (M.notes.length ? 54 + M.notes.length * 27 : 0) + 8, c = document.createElement("canvas"), sc = 2;
  c.width = W * sc; c.height = height * sc; const x2 = c.getContext("2d"); x2.scale(sc, sc); x2.direction = "rtl"; x2.textBaseline = "middle"; x2.fillStyle = "#fff"; x2.fillRect(0, 0, W, height);
  const font = (z, b) => { x2.font = `${b ? "700 " : ""}${z}px "Segoe UI",Tahoma,Arial,sans-serif`; };
  const box = (l, y, w, h, bg, s, o = {}) => { x2.fillStyle = bg; x2.fillRect(l, y, w, h); if (o.line !== false) { x2.strokeStyle = o.line || "#fff"; x2.lineWidth = 1; x2.strokeRect(l, y, w, h); } if (s === "" || s == null) return; x2.fillStyle = o.color || "#10231e"; x2.textAlign = o.al || "center"; let z = o.z || 16; font(z, o.b); const ls = String(s).split("\n"); while (z > 10 && Math.max(...ls.map(q => x2.measureText(q).width)) > w - 12) font(--z, o.b); x2.direction = /^[\d(.\-]/.test(ls[0]) ? "ltr" : "rtl"; ls.forEach((q, i) => x2.fillText(q, o.al === "right" ? l + w - 12 : o.al === "left" ? l + 12 : l + w / 2, y + h / 2 + (i - (ls.length - 1) / 2) * z * 1.5)); };
  const A = 174, C2 = 175, Dd = 175, Bb = W - A - C2 - Dd, xa = W - A, xb = xa - Bb, xc = xb - C2;   // columns from the right: item, detail, value, due
  let y = 0; const navy = "#1f3864";
  box(0, 0, W, 58, navy, ""); box(W / 2, 0, W / 2, 58, navy, "صيدليات إيزي براند", { line: false, color: "#fff", b: 1, z: 20, al: "right" }); box(0, 0, W / 2, 58, navy, `قسيمة راتب شهر ${mName(M.m)}`, { line: false, color: "#fff", b: 1, z: 20, al: "left" }); y = 70;
  box(xa, y, A, 48, "#d9e1f2", "اسم الصيدلي", { b: 1 }); box(xb, y, Bb, 48, "#fff", M.name, { b: 1, z: 20, color: "#c00000", line: "#c00000" }); box(xc, y, C2, 48, "#d9e1f2", "الكود", { b: 1 }); box(0, y, Dd, 48, "#d9e1f2", M.code, { b: 1 }); y += 48;
  box(xa, y, A, 36, "#d9e1f2", "مكان العمل", { b: 1 }); box(0, y, xa, 36, "#d9e1f2", M.place, { b: 1 }); y += 36;
  for (const s of M.groups) { box(xa, y, A, s.rows.length * H, s.color, s.label, { b: 1, z: 17 }); for (const [l, val, due, ex] of s.rows) { box(xb, y, Bb, H, s.bg, l); box(xc, y, C2, H, ex ? "#ffffcc" : s.bg, val, ex ? { b: 1, color: "#0000cc" } : {}); box(0, y, Dd, H, s.bg, due, { b: 1 }); y += H; } }
  const end = (l, n, val, bg, col) => { box(xa, y, A, 40, bg, l, { b: 1, color: col }); box(Dd, y, xa - Dd, 40, bg, n, { color: col }); box(0, y, Dd, 40, bg, val, { b: 1, z: 18, color: col }); y += 40; };
  end("الإجمالي المستحق", "", m(M.total), "#c6e0b4", "#1e4620"); end("سلف وخصومات", M.dedNote, m(M.ded), "#f8cbad", "#833c0b"); end("الصافي المستحق", "", m(M.net), navy, "#fff");
  if (M.notes.length) { const h = 46 + M.notes.length * 27; box(0, y + 4, W, h, "#fdf0ef", "", { line: "#c00000" }); x2.fillStyle = "#c00000"; x2.textAlign = "center"; x2.direction = "rtl"; font(15, 1); x2.fillText("ملاحظة: تم عمل استثناء", W / 2, y + 24); M.notes.forEach((n, i) => { let z = 14; font(z, 1); while (z > 9 && x2.measureText(n).width > W - 20) font(--z, 1); x2.fillText(n, W / 2, y + 52 + i * 27); }); }
  return c;
}
