// «الترسية» (award.html, owner's request 2026-12-28), a door of «المشتريات وتقاريرها»: he opens a combined order he approved and sees, for every item, the suppliers it was
// bought from in a period he chooses, the cheapest first; he may pick another one, then takes a purchase order per supplier. Permission `ord_awd` + the management password with cost.
// Rules in award-calc.js. Cost is only shown and never saved: what is saved is the chosen supplier of each item (po_pay/awd_*, or this device for a user without the payables permission).
import { getSession, logAct } from "./auth.js";
import { db, fs } from "./common.js";
import { documentId } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { dayNo, dayStr } from "./orders-calc.js";
import { esc, fm, when, nrm, dq, toast, loadAllSales, openOrders, doneOrders, openDash, phWrap, phInit } from "./orders-core.js";
import { groupOrders, buysOf, ratios, award, totals, costOf } from "./award-calc.js";
import { cancelDlg, mayCancel } from "./bulk-cancel.js";
import { loadDefs, defName, isTerm } from "./supplier-def.js";

const $ = id => document.getElementById(id), PAGE = 40, LS = "eb_awd", ls = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const m2 = v => (v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), m0 = v => Math.round(v || 0).toLocaleString("en-US");
let S, G = [], ORD = [], X = null, D = null, TERMS = {}, SAVED = [], g = null, A = null, BUY, U, ROWS = [], T = null, dirty = false, busy = false, SHARED = false;
const UI = { v: "items", f: "all", q: "", max: PAGE, open: "" };
const chip = (a, k, on, t, dis) => `<button type="button" class="chip" data-a="${a}" data-k="${esc(k)}" aria-pressed="${on}" ${dis ? "disabled" : ""}>${t}</button>`;
const msg = (t, d = "") => { $("body").innerHTML = `<div class="card empty"><b>${t}</b>${d ? `<div class="mute">${d}</div>` : ""}</div>`; };
const name = id => X.sup[id] || "مورد " + id, done = () => A.status === "done";
const term = id => { const t = TERMS[id]; return t == null || t === "" ? "" : `<span class="tag ${t === "م" ? "t-bad" : "t-inf"}">${esc(isTerm(t) || t === "ت" || t === "م" ? defName(t) : t)}</span>`; };

// ---------- what is saved: { ids of the orders, from, to, basis, pick: { code: supplier chosen by hand }, final: { code: supplier } once approved, status, at, byName } ----------
async function loadSaved() {
  if (!SHARED) return Object.values(ls());
  const q = fs.query(fs.collection(db, "po_pay"), fs.where(documentId(), ">=", "awd_"), fs.where(documentId(), "<", "awe"));
  return (await fs.getDocs(q)).docs.map(d => { const x = d.data(); return { ...x, id: d.id, pick: JSON.parse(x.pick), final: JSON.parse(x.final) }; });
}
const savedOf = x => SAVED.filter(a => a.ids.some(i => x.ids.includes(i))).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
async function save(status) {
  busy = true; render();
  const a = { ids: g.ids, from: A.from, to: A.to, basis: A.basis, pick: A.pick, final: status === "done" ? Object.fromEntries(ROWS.filter(r => r.sel).map(r => [r.c, r.sel.sup])) : {}, status, at: new Date().toISOString(), byName: String(S.name || "").slice(0, 80) }, id = A.id || "awd_" + g.id;
  try {
    if (SHARED) await fs.setDoc(fs.doc(db, "po_pay", id), { ...a, pick: JSON.stringify(a.pick), final: JSON.stringify(a.final) });   // as text: thousands of map fields would each be indexed
    else localStorage.setItem(LS, JSON.stringify({ ...ls(), [id]: { ...a, id } }));
    A = { ...a, id }; SAVED = [...SAVED.filter(x => x.id !== id), A]; dirty = false;
    toast(status === "done" ? "الترسية اتعتمدت. تقدر تنزّل أوامر الشراء." : "اتحفظت."); if (status === "done") { logAct("اعتماد ترسية"); UI.v = "sups"; }
  } catch (e) { toast("ما اتحفظتش. اتأكد من الإنترنت وحاول تاني."); }
  busy = false; calc();
}

// ---------- the list of approved orders ----------
function listH() {
  if (!G.length) return `<div class="card empty"><b>مفيش طلبيات مجمّعة معتمدة في آخر 60 يوم.</b><div class="mute">اعمل الطلبية من «عمل طلبيات مجمّعة» ودوس «اعتمد وابعت»، وهتلاقيها هنا على طول. لو كنت لغيت طلبية، هتلاقيها في <a href="${dq("orderlog.html")}">سجل الطلبيات</a>.</div>${S.can("ord_mgr") ? `<p><a class="btn" style="text-decoration:none;display:inline-block" href="${dq("bulkorder.html")}">افتح عمل طلبيات مجمّعة</a></p>` : ""}</div>`;
  return `<div class="card"><h2>اختار الطلبية اللي عايز ترسّيها</h2><div class="mute small">الطلبيات المجمّعة اللي اعتمدتها، الأحدث الأول. الملغية مش هنا، هتلاقيها في <a href="${dq("orderlog.html")}">سجل الطلبيات</a>.</div></div><div class="gs">${G.map((x, i) => { const s = savedOf(x), q = x.items.reduce((a, y) => a + y.q, 0); return `<div class="gw"><button type="button" class="gc" data-a="go" data-k="${i}"><b>طلبية ${when(x.at)}</b><span>${esc(x.brs.join("، "))}</span><span class="mute small">${fm(x.items.length)} صنف، ${fm(q)} علبة. تغطية ${fm(x.cov)} يوم، ${esc(x.cats.join("، "))}</span><span>${s ? s.status === "done" ? '<span class="tag t-ok">✓ الترسية معتمدة</span>' : '<span class="tag t-warn">ترسية محفوظة لسه ما اعتمدتش</span>' : '<span class="tag t-inf">لسه ما اترستش</span>'}</span><i>افتح ←</i></button>${mayCancel(S) ? `<button type="button" class="xb rd" data-a="cancel" data-k="${i}">الغي الطلبية</button>` : ""}</div>`; }).join("")}</div>`;
}

// ---------- one order ----------
function calc() { ROWS = award(g.items, BUY, U, { ...A, pick: done() ? A.final : A.pick }); if (done()) for (const r of ROWS) if (!A.final[r.c]) { r.sel = null; r.val = 0; } T = totals(ROWS, A.basis); ROWS.sort((a, b) => b.val - a.val || (a.n < b.n ? -1 : 1)); render(); }
const why = r => !r.list.length ? "الصنف ده ما اتشراش من أي مورد من " + X.from : !r.u ? "عدد الوحدات في العلبة مش معروف، راجع السعر واختار المورد بنفسك" : "ما اتشراش في الفترة دي. دي آخر مرات شرائه قبلها أو بعدها، اختار لو مناسب";
const F = { all: ["كل الأصناف", () => true], chk: ["محتاج مراجعتك", r => !r.sel || r.doubt], two: ["ليه أكتر من مورد", r => r.list.filter(x => !x.old).length > 1], man: ["اخترتها بنفسي", r => r.man] };
const shown = () => { const q = nrm(UI.q).split(" ").filter(Boolean); return ROWS.filter(r => F[q.length ? "all" : UI.f][1](r) && q.every(w => nrm(`${r.n} ${r.c} ${r.sel ? name(r.sel.sup) : ""}`).includes(w))); };
const offH = (r, o) => `<button type="button" class="${o.old ? "ol" : ""}" data-a="pick" data-k="${esc(r.c)}" data-s="${esc(o.sup)}" aria-pressed="${r.sel === o}" ${done() || busy ? "disabled" : ""}><b>${esc(name(o.sup))}</b><span class="pr">${m2(costOf(o, A.basis))}</span> للعلبة<br>${A.basis === "avg" ? `آخر سعر ${m2(o.last.unit)} يوم ${o.last.d}` : `يوم ${o.last.d}، ومتوسطه ${m2(o.avg)}`}<br>${fm(o.q)} علبة في ${o.n === 1 ? "فاتورة واحدة" : o.n === 2 ? "فاتورتين" : o.n + " فواتير"}${o.disc != null ? `، خصم ${fm(o.disc)}%` : ""}${o.free > .05 ? `، منهم ${fm(o.free)} بونص` : ""} ${term(o.sup)}${o.old ? '<span class="tag t-warn">برّه الفترة</span>' : ""}</button>`;
function rowH(r) {
  const op = UI.open === r.c, L = op ? r.list : r.list.slice(0, 3); if (!op && r.sel && !L.includes(r.sel)) L[L.length - 1] = r.sel;
  const warn = r.doubt === "low" ? "سعر أول مورد أقل من اللي بعده بكتير. اتأكد إنه سعر طبيعي مش تصفية أو تبديل" : r.doubt === "few" ? "اتشرى من المورد ده مرة واحدة وبكمية أقل بكتير من الطلبية" : "";
  return `<div class="aw"><div class="nmc">${phWrap(r.c, r.n, `<span class="nm">${esc(r.n)}</span><div class="small mute">${esc(r.c)} · ${esc(r.k)}${r.list[0] && r.u ? `<br>سعر الجمهور ${m2(r.list[0].pub)} قبل الضريبة${r.u > 1 ? ` (العلبة ${r.u} وحدات)` : ""}` : ""}</div>`)}</div>
<div class="qt"><b>${fm(r.q)}</b><span class="small mute">علبة</span></div>
<div class="ofs">${!r.auto ? `<div class="wn">${why(r)}.</div>` : warn && !done() ? `<div class="wn">${warn}.</div>` : ""}<div class="of">${L.map(o => offH(r, o)).join("")}</div>${r.list.length > 3 ? `<button type="button" class="xb" data-a="open" data-k="${esc(r.c)}">${op ? "اعرض أقل" : `كل الموردين (${r.list.length})`}</button>` : ""}</div>
<div class="tt">${r.sel ? `<b>${m0(r.val)}</b><span class="small mute">ريال</span>` : '<span class="tag t-bad">من غير مورد</span>'}</div></div>`;
}
const listItems = () => { const L = shown(); return L.length ? `<div class="aw h"><span>الصنف</span><span style="text-align:center">الكمية</span><span>الموردين، الأرخص الأول. دوس على المورد عشان تختاره</span><span style="text-align:end">الإجمالي المتوقع</span></div>${L.slice(0, UI.max).map(rowH).join("")}${L.length > UI.max ? `<div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="btn s" data-a="more">اعرض كمان (باقي ${fm(L.length - UI.max)})</button></div>` : ""}` : '<p class="empty mute">مفيش أصناف بالاختيار ده.</p>'; };
const itemsH = () => `<div class="card"><div class="bar"><div class="row">${Object.entries(F).map(([k, [t, f]]) => chip("flt", k, UI.f === k, `${t} (${fm(ROWS.filter(f).length)})`)).join("")}</div><input id="sq" type="search" value="${esc(UI.q)}" placeholder="ابحث بالصنف أو الكود أو المورد" aria-label="ابحث في الأصناف"></div><div id="tb">${listItems()}</div></div>`;
function supsH() {
  const no = ROWS.filter(r => !r.sel);
  return `<div class="card"><div class="bar"><h2>كل مورد هياخد إيه <span class="mute small">دوس على المورد تشوف أصنافه</span></h2><button type="button" class="btn s" data-a="xls">نزّل الترسية كلها Excel</button></div>${T.sups.map(s => `<details class="sp"><summary><span><b>${esc(name(s.sup))}</b> ${term(s.sup)}<span class="bar2" style="display:block"><i style="width:${T.val ? s.val / T.val * 100 : 0}%"></i></span></span><span class="n">${fm(s.rows.length)} صنف<br><span class="small mute">${fm(s.q)} علبة</span></span><span class="n"><b>${m0(s.val)}</b> ريال<br><span class="small mute">${m0(s.val + s.vat)} بالضريبة</span></span><button type="button" class="btn s" data-a="po" data-k="${esc(s.sup)}">أمر الشراء</button></summary>
<table><thead><tr><th>الصنف</th><th class="e">الكمية</th><th class="e">السعر المتوقع</th><th class="e">الإجمالي</th></tr></thead><tbody>${s.rows.map(r => `<tr><td>${phWrap(r.c, r.n, `<span class="nm">${esc(r.n)}</span> <span class="small mute">${esc(r.c)}</span>`)}</td><td class="e n">${fm(r.q)}</td><td class="e n">${m2(costOf(r.sel, A.basis))}</td><td class="e n">${m0(r.val)}</td></tr>`).join("")}</tbody></table></details>`).join("") || '<p class="empty mute">لسه مفيش مورد متحدد.</p>'}</div>
${no.length ? `<div class="card"><div class="wn">${fm(no.length)} صنف من غير مورد ومش داخلين في الإجمالي ولا في أوامر الشراء.</div><button type="button" class="xb" data-a="flt" data-k="chk">اعرضهم</button></div>` : ""}`;
}
function orderH() {
  const d = done(), n = dayNo(A.to) - dayNo(A.from) + 1, end = A.to === MAXD(), miss = T.n - T.set, dis = d ? "disabled" : "";
  return `<div class="card"><div class="sum"><div><h2>طلبية ${when(g.at)}</h2><div class="small mute">${esc(g.brs.join("، "))}. ${fm(g.items.length)} صنف، تغطية ${fm(g.cov)} يوم.</div></div><div class="row">${d ? `<span class="tag t-ok">✓ معتمدة ${when(Date.parse(A.at))}${A.byName ? " · " + esc(A.byName) : ""}</span><button type="button" class="btn s" data-a="edit">عدّل الترسية</button>` : ""}<button type="button" class="btn s" data-a="back">كل الطلبيات</button>${mayCancel(S) ? `<button type="button" class="btn s rd" data-a="cancel" data-k="${G.indexOf(g)}">الغي الطلبية</button>` : ""}</div></div></div>
<div class="card opt"><div class="row"><span class="lab">أفضل مورد خلال</span>${[[30, "شهر"], [90, "3 شهور"], [180, "6 شهور"], [365, "سنة"]].map(([k, t]) => chip("per", k, end && n === k, t, d)).join("")}<label for="f" class="mute">من</label><input type="date" id="f" value="${A.from}" min="${X.from}" max="${MAXD()}" ${dis}><label for="t" class="mute">إلى</label><input type="date" id="t" value="${A.to}" min="${X.from}" max="${MAXD()}" ${dis}></div>
<div class="row"><span class="lab">رتّب الموردين على</span>${chip("basis", "avg", A.basis === "avg", "متوسط سعره في الفترة", d)}${chip("basis", "last", A.basis === "last", "آخر سعر اشتريت بيه", d)}</div>
<div class="small mute">السعر من فواتير الشراء في ICP: تكلفة العلبة الفعلية قبل الضريبة، بعد كل الخصومات ومحسوب فيها البونص والمجاني. الخصومات اللي بتيجي بعد الفاتورة والديلات مش محسوبة.</div></div>
<div class="card hero"><div><b>${m0(T.val)}</b><span>ريال، الطلبية متوقعة بكام قبل الضريبة</span></div><div><b>${m0(T.val + T.vat)}</b><span>ريال بالضريبة</span></div><div><b style="color:#0f7a55">${m0(T.save)}</b><span>ريال أوفر من الشراء من آخر مورد لكل صنف</span></div><div><b>${fm(T.sups.length)}</b><span>مورد لـ ${fm(T.set)} صنف${miss ? `، و<span class="up">${fm(miss)} من غير مورد</span>` : ""}</span></div></div>
<div class="sum"><div class="sw">${[["items", "الأصناف"], ["sups", "الموردين وأوامر الشراء"]].map(([k, t]) => `<button type="button" data-a="v" data-k="${k}" aria-pressed="${UI.v === k}">${t}</button>`).join("")}</div>${d ? "" : `<div class="row" style="margin-bottom:14px"><button type="button" class="btn s" data-a="save" ${busy || !dirty && A.id ? "disabled" : ""}>${!dirty && A.id ? "محفوظة" : "احفظ وكمّل بعدين"}</button><button type="button" class="btn" data-a="ok" ${busy || !T.set ? "disabled" : ""}>${busy ? "جارٍ الحفظ…" : "اعتمد الترسية"}</button></div>`}</div>
${SHARED || window.EB_DEMO ? "" : '<div class="wn">اختياراتك بتتحفظ على الجهاز ده بس، لأن حسابك مالوش تعديل في «المستحقات والسداد».</div>'}${UI.v === "sups" ? supsH() : itemsH()}`;
}
const MAXD = () => String(X.data_time).slice(0, 10);   // the newest day in the invoices
const render = () => { $("body").innerHTML = g ? orderH() : listH(); };
function open(x) {
  const codes = new Set(x.items.map(i => i.c)), s = savedOf(x), to = MAXD(), from = dayStr(dayNo(to) - 179);
  g = x; A = s ? { ...s, pick: { ...s.pick }, final: { ...s.final } } : { from: from < X.from ? X.from : from, to, basis: "avg", pick: {}, final: {}, status: "draft" }; dirty = false; Object.assign(UI, { v: s && s.status === "done" ? "sups" : "items", f: "all", q: "", max: PAGE, open: "" });
  U = ratios(X, D, codes); BUY = buysOf(X, codes); calc(); scrollTo(0, 0);
}
const leave = () => !dirty || confirm("فيه تعديلات ما اتحفظتش. تخرج من غير حفظ؟");

// ---------- Excel ----------
let XP; const xlsx = () => XP ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => { XP = null; no(new Error("load")); }; document.head.appendChild(s); });
async function book(sheets, file) {
  let L; try { L = await xlsx(); } catch (e) { return toast("تعذّر تحميل أداة Excel. اتأكد من الإنترنت."); }
  const wb = L.utils.book_new(), used = new Set(); wb.Workbook = { Views: [{ RTL: true }] };
  for (const [n, a] of sheets) { let t = n.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "ورقة", k = 2; const b = t; while (used.has(t)) t = `${b} ${k++}`; used.add(t); const ws = L.utils.aoa_to_sheet(a); ws["!cols"] = a[0].map(h => ({ wch: /^(الصنف|المورد|أقرب بديل)$/.test(h) ? 40 : 15 })); L.utils.book_append_sheet(wb, ws, t); }
  L.writeFile(wb, file);
}
const d2 = v => Math.round(v * 100) / 100, stamp = () => when(g.at).slice(0, 10);
// the sheet that goes to the supplier: names and quantities only, no price and nothing about the others
const poSheet = s => [["الكود", "الصنف", "الكمية"], ...s.rows.map(r => [r.c, r.n, r.q])];
const allSheets = () => [["الترسية", [["الكود", "الصنف", "الفئة", "الكمية", ...g.brs, "المورد", "السعر المتوقع", "الإجمالي قبل الضريبة", "الإجمالي بالضريبة", "سعر الجمهور قبل الضريبة", "آخر شراء منه", "آخر سعر منه", "أقرب بديل", "سعر البديل"], ...ROWS.map(r => { const o = r.sel, b = r.list.find(x => x !== o && !x.old); return [r.c, r.n, r.k, r.q, ...g.brs.map(k => r.b[k] || 0), o ? name(o.sup) : "من غير مورد", ...(o ? [d2(costOf(o, A.basis)), d2(r.val), d2(r.val * (1 + o.vat)), d2(o.pub), o.last.d, d2(o.last.unit)] : ["", "", "", "", "", ""]), b ? name(b.sup) : "", b ? d2(costOf(b, A.basis)) : ""]; })]],
  ["الموردين", [["المورد", "عدد الأصناف", "العلب", "قبل الضريبة", "بالضريبة"], ...T.sups.map(s => [name(s.sup), s.rows.length, s.q, d2(s.val), d2(s.val + s.vat)]), ["الإجمالي", T.set, T.sups.reduce((a, s) => a + s.q, 0), d2(T.val), d2(T.val + T.vat)]]]];

// ---------- events ----------
const change = f => { f(); dirty = true; UI.max = Math.max(PAGE, UI.max); const y = scrollY; calc(); scrollTo(0, y); };
document.addEventListener("click", e => {
  const el = e.target.closest("[data-a]"); if (!el || busy) return; const { a, k, s } = el.dataset;
  if (a === "go") open(G[+k]); else if (a === "back") { if (leave()) { g = null; dirty = false; render(); scrollTo(0, 0); } }
  else if (a === "cancel") { const x = G[+k]; cancelDlg(S, x, ORD.filter(o => x.ids.includes(o.id)), () => { G = G.filter(y => y !== x); g = null; dirty = false; render(); scrollTo(0, 0); }); }
  else if (a === "per") change(() => { const to = MAXD(), f = dayStr(dayNo(to) - k + 1); A.to = to; A.from = f < X.from ? X.from : f; }); else if (a === "basis") change(() => { A.basis = k; });
  else if (a === "pick") change(() => { const r = ROWS.find(r => r.c === k); if (r.auto && r.auto.sup === s && !r.doubt) delete A.pick[k]; else A.pick[k] = s; });
  else if (a === "v") { UI.v = k; render(); } else if (a === "flt") { UI.v = "items"; UI.f = k; UI.max = PAGE; render(); }
  else if (a === "open") { UI.open = UI.open === k ? "" : k; $("tb").innerHTML = listItems(); } else if (a === "more") { UI.max += PAGE * 2; $("tb").innerHTML = listItems(); }
  else if (a === "save") save("draft"); else if (a === "ok") save("done"); else if (a === "edit") { A = { ...A, status: "draft", pick: { ...A.final } }; dirty = true; UI.v = "items"; calc(); }
  else if (a === "xls") book(allSheets(), `الترسية-${stamp()}.xlsx`); else if (a === "po") { e.preventDefault(); const x = T.sups.find(x => x.sup === k); book([["أمر شراء", poSheet(x)]], `أمر-شراء-${name(k).replace(/[\\/:*?"<>|]/g, " ")}-${stamp()}.xlsx`); }
});
document.addEventListener("change", e => {
  const t = e.target; if ((t.id !== "f" && t.id !== "t") || busy) return; if (!t.value) return render();
  change(() => { const v = t.value < X.from ? X.from : t.value > MAXD() ? MAXD() : t.value; if (t.id === "f") { A.from = v; if (A.to < v) A.to = v; } else { A.to = v; if (A.from > v) A.from = v; } });
});
document.addEventListener("input", e => { if (e.target.id === "sq") { UI.q = e.target.value; UI.max = PAGE; $("tb").innerHTML = listItems(); } });
addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

(async () => {
  $("home").href = dq("./"); S = await getSession();
  if (!S) return window.EB_FAST ? EB_FAST.redirectToLogin() : location.replace(dq("./"));
  if (S.kind === "blocked" || !S.can("ord_awd") || S.scope !== "all") return msg("ليس لديك صلاحية على هذه الشاشة.", "راجع الإدارة.");
  SHARED = !window.EB_DEMO && (S.owner || (S.can("payables") && S.can("payables", "e"))); msg("جارٍ تحميل الطلبيات وفواتير الموردين…");
  try {
    const demo = window.EB_DEMO, [a, b, sales, pud, pur, saved, defs] = await Promise.all([openOrders(), doneOrders(60), loadAllSales(S), openDash(S, demo ? "awp" : "pud"), demo ? null : openDash(S, "pur"), loadSaved(), S.owner || S.can("payables") ? loadDefs(fs, db).catch(() => null) : null]);
    if (!pud || !demo && !pur || !sales) return msg("أسعار الموردين مش متاحة لحسابك.", "الشاشة دي محتاجة «كل الفروع» و«يرى التكلفة والأرباح». راجع الإدارة.");
    D = sales; X = { ...pud.data, sup: demo ? pud.data.sup : pur.data.sup }; SAVED = saved; TERMS = defs ? defs.map : {};
    const cut = Date.now() - 60 * 864e5; ORD = [...a, ...b].filter(o => o.at >= cut); G = groupOrders(ORD);
  } catch (e) { return msg("تعذّر تحميل البيانات.", "اتأكد من الإنترنت وافتح الشاشة من جديد."); }
  logAct("فتح الترسية"); phInit(S, () => { if (g) render(); }); render();
})();
