// «سجل الطلبيات» (orderlog.html, owner's request 2026-12-29), a door of «المشتريات وتقاريرها»: every order that was made, the combined ones of the management and the ones the
// pharmacies sent, with who made it, when, and its state, the cancelled ones too. No permission of its own: open to who has any of `ord_rep`, `ord_mgr`, `ord_awd`.
// A pharmacy sees the log of its own orders in order.html. No cost here.
import { getSession, logAct } from "./auth.js";
import { db, fs } from "./common.js";
import { documentId } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { esc, fm, when, nrm, dq, BRS, allOrders, transfersOf, goneText, phWrap, phInit } from "./orders-core.js";
import { groupOrders, BULK } from "./award-calc.js";
import { cancelDlg, mayCancel } from "./bulk-cancel.js";

const $ = id => document.getElementById(id), sum = (a, f) => a.reduce((s, x) => s + f(x), 0), PAGE = 30, ROWS = 60;
let S, O = [], G = [], AWD = new Map(), busy = false;
const UI = { days: 60, t: "", st: "", br: "", q: "", max: PAGE, open: "", rows: ROWS }, TR = {};   // TR: the transfer requests of an opened order
const chip = (a, k, on, t) => `<button type="button" class="chip" data-a="${a}" data-k="${esc(k)}" aria-pressed="${on}">${t}</button>`;
const msg = (t, d = "") => { $("body").innerHTML = `<div class="card empty"><b>${t}</b>${d ? `<div class="mute">${d}</div>` : ""}</div>`; };
const TYPE = { "": "الكل", bulk: "المجمّعة", br: "طلبيات الفروع" }, STATE = { "": "كل الحالات", open: "مفتوحة", done: "اتعاملت معاها", gone: "ملغية" };

// one entry per order: a combined one stands for the orders of all its pharmacies
function entries() {
  const at = new Map(O.map(o => [o.id, o])), single = O.filter(o => !String(o.byName || "").startsWith(BULK));
  const all = [...groupOrders(O, true).map(g => ({ ...g, bulk: true, orders: g.ids.map(i => at.get(i)) })),
    ...single.map(o => ({ id: o.id, at: o.at, name: o.byName, cov: o.cov, cats: o.cats || [], brs: [o.br], gone: o.status === "cancelled", orders: [o], items: o.lines.filter(l => l.q > 0).map(l => ({ c: l.c, n: l.n + (l.x ? " " + l.x : ""), k: l.k, q: l.q, b: { [o.br]: l.q }, y: l.y, w: l.w })) }))];
  for (const g of all) { g.dn = g.orders.filter(o => o.status === "done").length; g.st = g.gone ? "gone" : g.dn === g.orders.length ? "done" : "open"; g.q = sum(g.items, x => x.q); g.key = nrm([g.name, ...g.items.map(x => x.n + " " + x.c)].join(" ")); }
  return all.sort((a, b) => b.at - a.at);
}
const shown = () => { const w = nrm(UI.q).split(" ").filter(Boolean); return G.filter(g => (!UI.t || (UI.t === "bulk") === !!g.bulk) && (!UI.st || g.st === UI.st) && (!UI.br || g.brs.includes(UI.br)) && w.every(x => g.key.includes(x))); };
const stTag = g => g.gone ? '<span class="tag t-bad">ملغية</span>' : g.st === "done" ? '<span class="tag t-ok">اتعاملت معاها</span>' : `<span class="tag t-inf">مفتوحة${g.dn ? `، خلص ${g.dn} من ${g.orders.length} فروع` : ""}</span>`;
const awdTag = g => { if (!g.bulk || g.gone) return ""; const s = g.ids.map(i => AWD.get(i)).find(Boolean); return s ? ` <span class="tag ${s === "done" ? "t-ok" : "t-warn"}">${s === "done" ? "الترسية معتمدة" : "ترسية محفوظة لسه ما اعتمدتش"}</span>` : ""; };
function trH(g) {
  const T = TR[g.id]; if (T === undefined) return '<p class="small mute">جارٍ تحميل طلبات التحويل…</p>'; if (!T) return '<p class="small mute">تعذّر تحميل طلبات التحويل.</p>'; if (!T.length) return '<p class="small mute">مفيش طلبات تحويل اتبعتت معاها.</p>';
  const N = [["pending", "مستنية رد"], ["approved", "الفرع وافق عليها"], ["received", "اتأكد استلامها"], ["rejected", "مرفوضة"], ["dismissed", "مرفوضة ومتشالة"], ["cancelled", "ملغية"]].map(([k, t]) => [T.filter(x => x.status === k).length, t]).filter(x => x[0]);
  return `<p class="small"><b>طلبات التحويل (${fm(T.length)}):</b> ${N.map(([n, t]) => `${fm(n)} ${t}`).join("، ")}.${g.gone && mayCancel(S) && T.some(x => x.status === "pending" || x.status === "approved") ? ` <button type="button" class="btn s" style="color:var(--bad);margin-inline-start:8px" data-a="cancel" data-k="${esc(g.id)}">الغي التحويلات الباقية</button>` : ""}</p>`;
}
function detH(g) {
  const w = nrm(UI.q).split(" ").filter(Boolean), hit = x => w.length && w.every(y => nrm(x.n + " " + x.c).includes(y)), L = [...g.items].sort((a, b) => hit(b) - hit(a) || b.q - a.q), many = g.brs.length > 1;
  return `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:8px">${trH(g)}${L.length ? `<table class="L"><thead><tr><th>الصنف</th>${many ? g.brs.map(b => `<th>${esc(b)}</th>`).join("") : ""}<th>الكمية</th>${g.bulk ? "" : '<th style="width:34%">السبب</th>'}</tr></thead><tbody>${L.slice(0, UI.rows).map(x => `<tr><td class="w w0">${phWrap(x.c, x.n, `<span class="nm">${esc(x.n)}</span><div class="small mute">${x.c ? esc(x.c) + " · " : ""}${esc(x.k)}${x.w ? ' <span class="tag t-warn">صنف جديد</span>' : ""}</div>`)}</td>${many ? g.brs.map(b => `<td class="n" data-l="${esc(b)}">${x.b[b] ? fm(x.b[b]) : "-"}</td>`).join("") : ""}<td class="n" data-l="الكمية"><b class="big">${fm(x.q)}</b></td>${g.bulk ? "" : `<td class="small" data-l="السبب">${esc(x.y || "-")}</td>`}</tr>`).join("")}</tbody></table>${L.length > UI.rows ? `<div class="row" style="justify-content:center;margin-top:10px"><button type="button" class="btn s" data-a="rows">اعرض كمان (باقي ${fm(L.length - UI.rows)})</button></div>` : ""}` : '<p class="mute">مفيش أصناف للشراء، طلبات تحويل بس.</p>'}</div>`;
}
function rowH(g) {
  const op = UI.open === g.id, o = g.orders[0], d = g.st === "done" && o.revByName ? `. تعامل معاها ${o.revByName} ${when(o.revAt)}` : "";
  return `<div class="card" data-g="${esc(g.id)}"><div class="bar" style="margin:0"><div><h3>${g.bulk ? "طلبية مجمّعة" : "طلبية فرع " + esc(g.brs[0])} <span class="mute" style="font-weight:400">${when(g.at)}</span> ${stTag(g)}${awdTag(g)}</h3>
<div class="small mute">عملها ${esc(g.name || "-")}. ${g.bulk ? esc(g.brs.join("، ")) + ". " : ""}${fm(g.items.length)} صنف، ${fm(g.q)} علبة، تغطية ${fm(g.cov)} يوم، ${esc(g.cats.join("، "))}${esc(d)}</div>${g.gone ? `<div class="small" style="color:var(--bad)">${esc(goneText(o))}</div>` : ""}</div>
<div class="row"><button type="button" class="btn s" data-a="see" data-k="${esc(g.id)}" aria-expanded="${op}">${op ? "اقفل" : "شوف الأصناف"}</button>${g.bulk && !g.gone && S.can("ord_awd") ? `<a class="btn s" style="text-decoration:none" href="${dq("award.html")}">الترسية</a>` : ""}${g.bulk && !g.gone && mayCancel(S) ? `<button type="button" class="btn s" style="color:var(--bad)" data-a="cancel" data-k="${esc(g.id)}">الغي الطلبية</button>` : ""}</div></div>${op ? detH(g) : ""}</div>`;
}
const listH = () => { const L = shown(); return L.length ? `<p class="small mute" style="margin:0 0 10px">${fm(L.length)} طلبية، الأحدث الأول.</p>${L.slice(0, UI.max).map(rowH).join("")}${L.length > UI.max ? `<div class="row" style="justify-content:center"><button type="button" class="btn s" data-a="more">اعرض كمان (باقي ${fm(L.length - UI.max)})</button></div>` : ""}` : `<div class="card empty"><b>مفيش طلبيات بالاختيار ده.</b></div>`; };
function render() {
  $("body").innerHTML = `<div class="card"><div class="row" style="margin-bottom:10px">${Object.entries(TYPE).map(([k, t]) => chip("t", k, UI.t === k, t)).join("")}</div><div class="row" style="margin-bottom:10px">${Object.entries(STATE).map(([k, t]) => chip("st", k, UI.st === k, `${t}${k ? ` (${fm(G.filter(g => g.st === k).length)})` : ""}`)).join("")}</div>
<div class="row"><select id="br" aria-label="الفرع"><option value="">كل الفروع</option>${BRS.map(b => `<option ${b === UI.br ? "selected" : ""}>${b}</option>`).join("")}</select><select id="days" aria-label="الفترة">${[[60, "آخر شهرين"], [180, "آخر 6 شهور"], [365, "آخر سنة"]].map(([n, t]) => `<option value="${n}" ${n === UI.days ? "selected" : ""}>${t}</option>`).join("")}</select><input id="sq" type="search" value="${esc(UI.q)}" placeholder="ابحث بصنف أو كود أو اسم اللي عملها" aria-label="ابحث في السجل" style="flex:1 1 240px"></div></div><div id="ls">${listH()}</div>`;
}
const list = () => { $("ls").innerHTML = listH(); };
// whether a combined order was awarded: the shared copy needs the payables permission (as in award.js), else what this device kept
async function loadAwards() {
  let L = []; try { L = !window.EB_DEMO && (S.owner || S.can("payables")) ? (await fs.getDocs(fs.query(fs.collection(db, "po_pay"), fs.where(documentId(), ">=", "awd_"), fs.where(documentId(), "<", "awe")))).docs.map(d => d.data()) : Object.values(JSON.parse(localStorage.getItem("eb_awd")) || {}); } catch (e) {}
  AWD = new Map(); for (const a of L.sort((a, b) => (a.at < b.at ? -1 : 1))) for (const i of a.ids || []) AWD.set(i, a.status);
}
async function load() {
  busy = true; try { const cut = Date.now() - UI.days * 864e5; [O] = await Promise.all([allOrders(UI.days), loadAwards()]); O = O.filter(o => o.at >= cut); G = entries(); render(); }
  catch (e) { msg("تعذّر تحميل السجل.", "اتأكد من الإنترنت وافتح الشاشة من جديد. لو استمرت، راجع الإدارة في صلاحياتك."); } busy = false;
}
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-a]"); if (!el || busy) return; const { a, k } = el.dataset;
  if (a === "t" || a === "st") { UI[a] = k; UI.max = PAGE; render(); } else if (a === "more") { UI.max += PAGE; list(); } else if (a === "rows") { UI.rows += ROWS * 3; list(); }
  else if (a === "see") { UI.open = UI.open === k ? "" : k; UI.rows = ROWS; list(); if (UI.open && !TR[k]) { try { TR[k] = await transfersOf(G.find(g => g.id === k).orders); } catch (x) { TR[k] = null; } if (UI.open === k) list(); } }
  else if (a === "cancel") { const g = G.find(g => g.id === k); cancelDlg(S, g, g.orders, () => { delete TR[k]; UI.open = ""; load(); }); }
});
document.addEventListener("change", e => { if (e.target.id === "br") { UI.br = e.target.value; UI.max = PAGE; list(); } else if (e.target.id === "days") { UI.days = +e.target.value; load(); } });
document.addEventListener("input", e => { if (e.target.id === "sq") { UI.q = e.target.value; UI.max = PAGE; list(); } });
(async () => {
  $("home").href = dq("./"); S = await getSession();
  if (!S) return window.EB_FAST ? EB_FAST.redirectToLogin() : location.replace(dq("./"));
  if (S.kind === "blocked" || S.kind === "branch" || S.scope !== "all" || !["ord_rep", "ord_mgr", "ord_awd"].some(p => S.can(p))) return msg("ليس لديك صلاحية على هذه الشاشة.", "سجل طلبيات الفرع موجود في «اعمل طلبية الفرع».");
  msg("جارٍ تحميل السجل…"); phInit(S, () => { if (UI.open) list(); }); await load(); logAct("فتح سجل الطلبيات");
})();
