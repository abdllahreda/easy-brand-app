// «طلبيات الفروع» (brorders.html, owner's request 2026-12-27), opened from «المشتريات وتقاريرها»: ?v=rates «التحكم في المعدلات» (what each branch keeps for itself,
// per branch and category, before it may give to another) and ?v=all the orders the branches sent, each branch alone or all together. Permission `ord_rep` (v = see, e = rates and «تم التعامل»).
import { getSession, logAct } from "./auth.js";
import { CATS, READY, rateOf, transfer, FLAGS, combine } from "./orders-calc.js";
import { esc, fm, when, nrm, dq, toast, BRS, openOrders, doneOrders, setStatus, loadRates, saveRates, phWrap, phInit } from "./orders-core.js";

const $ = id => document.getElementById(id), sum = (a, f) => a.reduce((s, x) => s + f(x), 0), V = new URLSearchParams(location.search).get("v") || "", PAGE = 80;
let S, EDIT = false, CFG = null, dirty = false, busy = false, O = [], C = { by: {}, items: [] };
const UI = { st: "open", br: "", f: "", cat: "", q: "", max: PAGE };
const chip = (a, k, on, t) => `<button type="button" class="chip" data-a="${a}" data-k="${esc(k)}" aria-pressed="${on}">${t}</button>`;
const msg = (t, d = "") => { $("body").innerHTML = `<div class="card empty"><b>${t}</b>${d ? `<div class="mute">${d}</div>` : ""}</div>`; };

// ---------- the two doors ----------
const ICON = { set: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h12L22 7H6.2"/>' };
const door = (v, ic, t, d) => `<a class="door" href="${dq("brorders.html?v=" + v)}"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[ic]}</svg></span><b>${t}</b><span>${d}</span><i>افتح ←</i></a>`;
const hubH = () => `<div class="doors">${door("rates", "set", "التحكم في المعدلات", "لكل فرع ولكل فئة: يتحسب على بيع آخر كام يوم، ويسيب لنفسه تغطية كام يوم قبل ما يحوّل لفرع تاني.")}${door("all", "cart", "طلبيات الفروع", "كل فرع لوحده أو الفروع مجمعة، ومين زوّد عن المعدل وليه، ومين كان يقدر يطلب تحويل.")}<a class="door" href="${dq("orderlog.html")}"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v5l3 2"/><path d="M3.5 9a9 9 0 1 1-.5 3M3 4v5h5"/></svg></span><b>سجل الطلبيات</b><span>كل الطلبيات اللي اتعملت، المفتوحة واللي خلصت والملغية.</span><i>افتح ←</i></a></div>`;

// ---------- «التحكم في المعدلات» ----------
function ratesH() {
  const same = (f, bs, cs) => { const v = new Set(bs.flatMap(b => cs.map(c => rateOf(CFG, b, c)[f]))); return v.size === 1 ? [...v][0] : ""; }, off = EDIT ? "" : "disabled";
  const inp = (a, b, f, v, l) => `<input type="number" inputmode="numeric" min="${f === "d" ? 1 : 0}" max="365" value="${v}" placeholder="مختلف" data-b="${a}" data-c="${b}" data-f="${f}" ${off} aria-label="${l}">`;
  const cell = (a, b, bs, cs, l) => `<td data-l="${b === "*" ? "كل الفئات" : b}"><div class="rc"><span class="dy"><i>بيع آخر</i>${inp(a, b, "d", same("d", bs, cs), l + ": بيع آخر كام يوم")} يوم</span><span class="dy"><i>يسيب</i>${inp(a, b, "c", same("c", bs, cs), l + ": أيام التغطية")} يوم</span></div></td>`;
  return `<div class="card"><p style="margin:0 0 12px">الأرقام دي بتحدد كل فرع يقدر يدّي لباقي الفروع قد إيه. في كل خانة: <b>بيع آخر كام يوم</b> نحسب عليه معدل الفرع، و<b>يسيب</b> لنفسه تغطية كام يوم. اكتب أي عدد أيام لحد 365. الزيادة عنها هي اللي بتظهر للصيدلي «اطلب تحويل من فرع كذا».</p>
<table class="L RT"><thead><tr><th>الفرع اللي هيتاخد منه</th><th>كل الفئات</th>${CATS.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody><tr class="allr"><td class="w w0"><b>كل الفروع مرة واحدة</b></td>${cell("*", "*", BRS, CATS, "كل الفروع، كل الفئات")}${CATS.map(c => cell("*", c, BRS, [c], "كل الفروع، " + c)).join("")}</tr>${BRS.map(b => `<tr><td class="w w0"><b class="big">${b}</b></td>${cell(b, "*", [b], CATS, b + "، كل الفئات")}${CATS.map(c => cell(b, c, [b], [c], b + "، " + c)).join("")}</tr>`).join("")}</tbody></table>
<label class="row" style="margin-top:16px;cursor:pointer;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" id="hi" ${CFG.hi ? "checked" : ""} ${off} style="min-height:22px;width:22px;flex:none"><span><b>لو بيع الصنف زاد في آخر شهر، احسب على آخر شهر</b><br><span class="small mute">مقفولة: نمشي على أرقامك، والتنبيه «بيعه زاد في آخر شهر» يظهر بس. مفتوحة: الفرع يسيب لنفسه أكتر من الصنف ده.</span></span></label>
${EDIT ? `<div class="row" style="margin-top:16px"><button type="button" class="btn" data-a="save" ${dirty && !busy ? "" : "disabled"}>${busy ? "جارٍ الحفظ…" : dirty ? "احفظ المعدلات" : "محفوظة"}</button></div>` : ""}</div>`;
}
function setRate(b, c, f, v) { for (const x of b === "*" ? BRS : [b]) for (const y of c === "*" ? CATS : [c]) { const o = rateOf(CFG, x, y); o[f] = v; (CFG.st[x] ||= {})[y] = o; } dirty = true; }

// ---------- «طلبيات الفروع» ----------
const FT = { "": "كل الأصناف", up: "زيادة عن المعدل", tr: "راجع التحويل", nw: "أصناف جديدة", low: "أقل من المعدل", fast: "بيع الفرع التاني زاد" };
const hit = l => (!UI.f || FLAGS[UI.f](l)) && (!UI.cat || l.k === UI.cat);
const named = l => nrm(UI.q).split(" ").filter(Boolean).every(w => nrm(l.n + " " + (l.c || "")).includes(w));
const trText = l => { const t = transfer(l); if (!t) return null; const f = esc(t.from.join(" و")); return t.k === "no" ? ["t-bad", `يقدر يجيب ${fm(t.can)} من ${f} وما طلبش`] : t.k === "cut" ? ["t-ok", `طلب تحويل ${fm(t.got)} من ${f} وقلّل الكمية`] : ["t-warn", `طلب تحويل ${fm(t.got)} من ${f} وما قلّلش (المفروض ${fm(t.left)})`]; };
const trTag = l => { const t = trText(l), w = Object.entries(l.of || {}).filter(([, v]) => v[2]).map(([b]) => b); return (t ? `<span class="tag ${t[0]}">${t[1]}</span>` : "") + (w.length ? ` <span class="tag t-warn">انتبه: بيع ${esc(w.join(" و"))} زاد في آخر شهر</span>` : ""); };
const nameTd = l => `<td class="w w0">${phWrap(l.c, l.n, `<span class="nm">${esc(l.n)}</span>${l.x ? ` <span class="small">${esc(l.x)}</span>` : ""}<div class="small mute">${l.c ? esc(l.c) + " · " : ""}${esc(l.k)}${l.w ? ' <span class="tag t-warn">صنف جديد</span>' : ""}</div>`)}</td>`;
const more = n => n > UI.max ? `<div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="btn s" data-a="more">اعرض كمان (باقي ${fm(n - UI.max)})</button></div>` : "";
const none = '<p class="empty mute">مفيش أصناف بالاختيار ده.</p>';
function noteOf(b, l) {
  const a = []; if (l.w) a.push("السبب: " + esc(l.y)); else if (FLAGS.up(l)) a.push(`<span class="up">زوّد ${fm(l.q - l.e)}</span> (المعدل ${fm(l.e)}، طلب ${fm(l.q)}). السبب: ${esc(l.y)}`); else if (FLAGS.low(l)) a.push(`<span class="tag t-inf">أقل من المعدل (${fm(l.e)})</span>`);
  const t = trTag(l); if (t) a.push(t); return a.length ? `<div class="rs"><b>${esc(b)}:</b> ${a.join(" ")}</div>` : "";
}
function tableH() {
  if (!UI.br) {
    const L = C.items.filter(g => named(g) && Object.values(g.b).some(hit));
    return L.length ? `<table class="L A"><thead><tr><th style="width:21%">الصنف</th>${BRS.map(b => `<th>${b}</th>`).join("")}<th>المجموع</th><th style="width:36%">ملاحظات الفروع</th></tr></thead><tbody>${L.slice(0, UI.max).map(g => `<tr>${nameTd(g)}${BRS.map(b => { const l = g.b[b], u = l && FLAGS.up(l); return `<td data-l="${b}" class="n ${u ? "up" : ""}">${l ? fm(l.q) + (u ? " ▲" : "") : "-"}</td>`; }).join("")}<td class="w" data-l="المجموع"><b class="big n">${fm(g.q)}</b></td><td class="w" data-l="ملاحظات الفروع">${Object.entries(g.b).map(([b, l]) => noteOf(b, l)).join("") + g.clash.map(x => `<div class="wn">فرع ${esc(x.br)} يقدر يدّي ${fm(x.free)} بس، و${x.n === 2 ? "فرعين" : x.n + " فروع"} طالبين منه ${fm(x.q)}</div>`).join("") || '<span class="mute small">على المعدل</span>'}</td></tr>`).join("")}</tbody></table>${more(L.length)}` : none;
  }
  const L = (C.by[UI.br] || []).filter(l => named(l) && hit(l));
  return L.length ? `<table class="L"><thead><tr><th style="width:24%">الصنف</th><th>رصيده</th><th>المعدل</th><th>طلب</th><th>الفرق</th><th style="width:24%">السبب</th><th style="width:27%">التحويل</th></tr></thead><tbody>${L.slice(0, UI.max).map(l => { const d = l.q - l.e; return `<tr>${nameTd(l)}<td data-l="رصيده" class="n">${l.w ? "-" : fm(l.s)}${l.r ? `<div class="small mute">+${fm(l.r)} في الطريق</div>` : ""}</td><td data-l="المعدل" class="n">${l.w ? "-" : fm(l.e)}</td><td data-l="طلب"><b class="big n">${fm(l.q)}</b></td><td data-l="الفرق" class="n ${!l.w && d > 0 ? "up" : ""}">${l.w || !d ? "-" : (d > 0 ? "+" : "−") + fm(Math.abs(d))}</td><td class="w" data-l="السبب">${esc(l.y) || '<span class="mute">-</span>'}</td><td class="w" data-l="التحويل">${trTag(l) || '<span class="mute">-</span>'}</td></tr>`; }).join("")}</tbody></table>${more(L.length)}` : none;
}
function allH() {
  const by = b => O.filter(o => o.br === b), sent = BRS.filter(b => by(b).length), open = UI.st === "open", own = UI.br ? by(UI.br).sort((a, b) => b.at - a.at) : [];
  return `<div class="row" style="margin-bottom:12px">${chip("st", "open", open, "المفتوحة")}${chip("st", "done", !open, "اللي اتعاملت معاها (آخر 60 يوم)")}</div>
<div class="bs"><button type="button" data-a="br" data-k="" aria-pressed="${!UI.br}"><b>الكل</b>${open ? `${sent.length} فروع بعتت من ${BRS.length}` : `${O.length} طلبية`}</button>${BRS.map(b => { const L = C.by[b]; return L ? `<button type="button" data-a="br" data-k="${b}" aria-pressed="${UI.br === b}"><b>${b}</b>${fm(L.filter(l => l.q > 0).length)} صنف · ${fm(sum(L, l => l.q))} علبة${by(b).length > 1 ? `<br>${by(b).length} طلبيات` : `<br>تغطية ${fm(by(b)[0].cov)} يوم`}</button>` : `<button type="button" disabled><b>${b}</b>${open ? "لسه ما بعتش" : "مفيش"}</button>`; }).join("")}</div>
${own.map(o => `<div class="card bar"><div><b>${esc(o.byName)}</b> <span class="mute">${when(o.at)}</span><div class="small mute">المعدل من ${esc(o.from)} إلى ${esc(o.to)}، تغطية ${fm(o.cov)} يوم، ${esc((o.cats || []).join("، "))}${o.revByName ? `. تعامل معاها ${esc(o.revByName)} ${when(o.revAt)}` : ""}</div></div>${EDIT ? `<button type="button" class="btn s" data-a="${open ? "done" : "reopen"}" data-k="${esc(o.id)}">${open ? "تم التعامل مع الطلبية" : "رجّعها مفتوحة"}</button>` : ""}</div>`).join("")}
${own.length > 1 ? '<p class="small mute">لو الصنف مطلوب في أكتر من طلبية للفرع، محسوب من آخر واحدة بس.</p>' : ""}
${O.length ? `<div class="card"><div class="bar"><div class="row">${Object.entries(FT).map(([k, t]) => chip("flt", k, UI.f === k, t)).join("")}</div></div><div class="bar"><input id="sq" type="search" value="${esc(UI.q)}" placeholder="ابحث بالاسم أو الكود" aria-label="ابحث في الأصناف"><div class="row"><label for="oc">الفئة</label><select id="oc"><option value="">الكل</option>${CATS.map(c => `<option ${c === UI.cat ? "selected" : ""}>${c}</option>`).join("")}</select><button type="button" class="btn s" data-a="xls">نزّل Excel</button></div></div><div id="tb">${tableH()}</div></div>` : `<div class="card empty"><b>${open ? "مفيش طلبيات مفتوحة." : "مفيش طلبيات في آخر 60 يوم."}</b></div>`}`;
}
async function load() { msg("جارٍ تحميل الطلبيات…"); try { O = await (UI.st === "open" ? openOrders() : doneOrders()); } catch (e) { return msg("تعذّر تحميل الطلبيات.", "اتأكد من الإنترنت وافتح الشاشة من جديد."); } C = combine(O); if (UI.br && !C.by[UI.br]) UI.br = ""; render(); }
let XP; const xlsx = () => XP ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => { XP = null; no(new Error("load")); }; document.head.appendChild(s); });
async function excel() {
  let X; try { X = await xlsx(); } catch (e) { return toast("تعذّر تحميل أداة Excel. اتأكد من الإنترنت."); }
  const wb = X.utils.book_new(), add = (n, a) => { const ws = X.utils.aoa_to_sheet(a); ws["!cols"] = a[0].map((_, i) => ({ wch: i === 1 ? 42 : 14 })); X.utils.book_append_sheet(wb, ws, n); };
  const strip = l => { const t = trText(l); return t ? t[1].replace(/&amp;/g, "&") : ""; };
  wb.Workbook = { Views: [{ RTL: true }] };
  if (!UI.br) add("الكل", [["الكود", "الصنف", "الفئة", ...BRS, "المجموع"], ...C.items.filter(g => named(g) && Object.values(g.b).some(hit)).map(g => [g.c || "جديد", g.n + (g.x ? " " + g.x : ""), g.k, ...BRS.map(b => g.b[b] ? g.b[b].q : ""), g.q])]);
  for (const b of UI.br ? [UI.br] : BRS) if (C.by[b]) add(b, [["الكود", "الصنف", "الفئة", "رصيده", "في الطريق", "المعدل", "طلب", "الفرق", "السبب", "التحويل"], ...C.by[b].filter(l => named(l) && hit(l)).map(l => [l.c || "جديد", l.n + (l.x ? " " + l.x : ""), l.k, l.w ? "" : l.s, l.r || "", l.w ? "" : l.e, l.q, l.w ? "" : l.q - l.e, l.y || "", strip(l)])]);
  X.writeFile(wb, `طلبيات-الفروع-${when(Date.now()).slice(0, 10)}.xlsx`);
}

const render = () => { $("body").innerHTML = V === "rates" ? ratesH() : V === "all" ? allH() : hubH(); };
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-a]"); if (!b || busy) return; const { a, k } = b.dataset;
  if (a === "br") { UI.br = k; UI.max = PAGE; render(); } else if (a === "flt") { UI.f = k; UI.max = PAGE; render(); } else if (a === "st") { UI.st = k; UI.br = ""; load(); }
  else if (a === "more") { UI.max += PAGE * 2; $("tb").innerHTML = tableH(); } else if (a === "xls") excel();
  else if (a === "save") { busy = true; render(); try { await saveRates(CFG, String(S.name || "").slice(0, 80)); dirty = false; const odd = BRS.some(x => CATS.some(y => !READY.includes(rateOf(CFG, x, y).d))); toast("المعدلات اتحفظت، وهتتطبق على أي طلبية تتفتح من دلوقتي." + (odd ? " فترة البيع اللي كتبتها حسبتها تقريبية لحد أول تحديث من جهاز الإدارة، حوالي نص ساعة، وبعدها مضبوطة." : "")); } catch (x) { toast("ما اتحفظتش. اتأكد من الإنترنت وحاول تاني."); } busy = false; render(); }
  else if (a === "done" || a === "reopen") { busy = true; try { await setStatus([k], a === "done" ? "done" : "open", String(S.name || "").slice(0, 80)); toast(a === "done" ? "اتنقلت للي اتعاملت معاها." : "رجعت مفتوحة."); } catch (x) { toast("ما اتحفظتش. افتح الشاشة من جديد وحاول تاني."); } busy = false; load(); }
});
document.addEventListener("change", e => {
  const t = e.target, d = t.dataset;
  if (t.id === "hi") { CFG.hi = t.checked; dirty = true; render(); } else if (t.id === "oc") { UI.cat = t.value; UI.max = PAGE; render(); }
  else if (d.f && !busy) { if (t.value !== "") setRate(d.b, d.c, d.f, Math.min(365, Math.max(d.f === "d" ? 1 : 0, Math.round(+t.value || 0)))); render(); }
});
document.addEventListener("input", e => { if (e.target.id === "sq") { UI.q = e.target.value; UI.max = PAGE; $("tb").innerHTML = tableH(); } });
addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });
(async () => {
  $("home").href = dq("./"); if (V === "rates") { document.title = "التحكم في المعدلات"; $("ttl").textContent = "التحكم في المعدلات"; $("hsub").textContent = "طلبيات الفروع"; }
  S = await getSession();
  if (!S) return window.EB_FAST ? EB_FAST.redirectToLogin() : location.replace(dq("./"));
  if (S.kind === "blocked" || !S.can("ord_rep")) return msg("ليس لديك صلاحية على هذه الشاشة.", "راجع الإدارة.");
  EDIT = !!(S.owner || S.can("ord_rep", "e"));
  if (V === "all") { logAct("فتح طلبيات الفروع"); phInit(S, () => { if (O.length) render(); }); return load(); }
  if (V === "rates") { try { CFG = await loadRates(); } catch (e) { return msg("تعذّر تحميل المعدلات.", "اتأكد من الإنترنت وافتح الشاشة من جديد."); } }
  render();
})();
