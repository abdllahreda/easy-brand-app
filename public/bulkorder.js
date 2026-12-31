// «عمل طلبيات مجمّعة» (bulkorder.html, owner's request 2026-12-28), a door of «المشتريات وتقاريرها»: the management makes the order for several pharmacies at once.
// He picks the pharmacies, the sales period, the coverage, the categories and whether the minimum (and the maximum) is kept; per item he sees the need of every pharmacy
// and the part another pharmacy can give. A transfer lowers the purchase only after he accepts it. Sending saves one order per pharmacy («طلبيات الفروع») with its transfer
// requests. Permission `ord_mgr`. Rules in bulkorder-calc.js, data and saving in orders-core.js.
import { getSession, logAct } from "./auth.js";
import { CATS, catOf, dayNo, dayStr, pack } from "./orders-calc.js";
import { plan, settle, totals, linesOf, price, worth } from "./bulkorder-calc.js";
import { groupOrders } from "./award-calc.js";
import { cancelDlg, mayCancel } from "./bulk-cancel.js";
import { esc, fm, when, nrm, dq, toast, loadAllSales, loadStock, loadUnwanted, roadTo, sendOrder, openOrders, doneOrders, phWrap } from "./orders-core.js";

const $ = id => document.getElementById(id), sum = (a, f) => a.reduce((s, x) => s + f(x), 0), PAGE = 60, MAX_TR = 400, KEY = "eb_bulk_draft", WHY = "زيادة من الإدارة";
let S, K, D, B = [], IT = [], ROADS = [], OPEN = [], WAIT = new Map(), LAST = new Map(), UNWR = [], unwKey = "", ROWS = null, busy = false;
let OLD = null, OLDO = [];   // the combined orders sent in the last 60 days, read only when he opens the list, and their branch orders
let P = null, E = {}, SENT = [];   // E: his decisions, by item code and pharmacy { q typed, t: { giver: 1 } }; SENT: pharmacies already sent, when a later one failed
const UI = { v: "items", f: "need", br: "", q: "", max: PAGE, open: "", so: "" };
const chip = (a, k, on, t) => `<button type="button" class="chip" data-a="${a}" data-k="${esc(k)}" aria-pressed="${on}">${t}</button>`;
const msg = (t, d = "") => { $("foot").hidden = true; $("body").innerHTML = `<div class="card empty"><b>${t}</b>${d ? `<div class="mute">${d}</div>` : ""}</div>`; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ P, E, SENT, last: D[0].to, on: !!ROWS })); } catch (e) {} };
const sel = () => B.map((b, j) => P.br.includes(b) ? j : -1).filter(j => j >= 0), len = x => dayNo(x.to) - dayNo(x.from) + 1, days = () => len(P);
// the sales period of a pharmacy: its own (owner, 2026-12-28: «معدل الاستهلاك كل فرع غير التاني») or the one shared by all
const perOf = b => P.each && P.own[b] || { from: P.from, to: P.to };
const sar = v => Math.round(v).toLocaleString("en-US"), f2 = v => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pc = v => fm(v * 100) + "%";
const int = v => Math.min(99999, Math.max(0, Math.round(+v || 0)));

// ---------- the calculation ----------
const eOf = (r, c, make) => { const a = make ? (E[r.c] ||= {}) : E[r.c] || {}, b = B[c.j]; const x = make ? (a[b] ||= {}) : a[b] || {}; return { q: x.q, t: Object.fromEntries(Object.keys(x.t || {}).map(n => [B.indexOf(n), 1])), raw: x }; };
const redo = r => { for (const c of r.b) settle(c, eOf(r, c)); return r; };
async function build() {
  const per = B.map(perOf), a = per.map(x => x.from).sort()[0], z = per.map(x => x.to).sort().at(-1), k = a + z; if (unwKey !== k) { const m = await loadUnwanted(a, z); UNWR = m || []; unwKey = k; if (!m) toast("تعذّر تحميل «الأصناف غير المرغوب فيها»، فبيعها محسوب ضمن المعدل."); }
  const UNW = new Map(); for (const u of UNWR) { const j = B.indexOf(u.br); if (j < 0 || u.d < per[j].from || u.d > per[j].to) continue; const g = UNW.get(u.c) || {}; g[j] = (g[j] || 0) + u.q; UNW.set(u.c, g); }
  const cats = new Set(P.cats), o = { sel: sel(), from: P.from, to: P.to, per, cov: P.cov, lim: P.lim, giv: P.giv, rules: K.rules }, rows = [];
  for (const it of IT) {
    if (!cats.has(it.k)) continue;
    const r = plan(D, it, o, ROADS, UNW.get(it.c));
    if (r.b.some(c => c.on && (c.need || c.s > 0 || c.st)) || E[it.c]) { r.key = it.key; r.p = it.p; rows.push(redo(r)); }
  }
  const left = r => Math.min(...r.b.filter(c => c.on).map(c => c.need ? (Math.max(0, c.st) + c.road) / Math.max(c.rate, 1e-4) : 1e6)), tot = r => sum(r.b, c => c.need);
  for (const r of rows) { r.l = left(r); r.nd = tot(r); }
  ROWS = rows; resort(); UI.max = PAGE; save();
}
// the order of the table (owner, 2026-12-28): by name or by the quantity to buy. Worked out when he picks it, not while he types a quantity, so a row never jumps away from under his hand.
const SORTS = { "": "الأقرب إنها تخلص", az: "أبجدي من A إلى Z", za: "أبجدي من Z إلى A", qd: "الكمية: الأعلى للأقل", qa: "الكمية: الأقل للأعلى" };
const byName = (a, b) => a.n.localeCompare(b.n, "en", { numeric: true, sensitivity: "base" }) || (a.c < b.c ? -1 : 1), qOf = r => sum(cells(r), c => c.q);
function sorted(L, so) { const s = so === "qa" ? 1 : -1; return so === "az" ? [...L].sort(byName) : so === "za" ? [...L].sort((a, b) => byName(b, a)) : so ? L.map(r => [qOf(r), r]).sort((a, b) => s * (a[0] - b[0]) || byName(a[1], b[1])).map(x => x[1]) : [...L].sort((a, b) => a.l - b.l || b.nd - a.nd || byName(a, b)); }
const resort = () => { ROWS = sorted(ROWS, UI.so); };
const sortH = (now, no) => `<label class="row small" style="flex-wrap:nowrap">رتّب حسب <select id="so">${Object.entries(SORTS).filter(([k]) => k || !no).map(([k, t]) => `<option value="${k}" ${k === now ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
// a table head that sorts: first press = the first way, next press = the other
const thS = (t, a, b, now, x = "") => `<th ${x} aria-sort="${now === "az" && a === "az" || now === "qa" && b === "qa" ? "ascending" : now === a || now === b ? "descending" : "none"}"><button type="button" class="ths" data-a="so" data-k="${now === a ? b : a}">${t} <i>${now === a ? "▼" : now === b ? "▲" : "⇅"}</i></button></th>`;
const priceTd = (v, q, l, x = "") => `<td class="c n mo ${x}" data-l="${l}">${v ? `<b class="nd">${f2(v)}</b><span class="sb">الإجمالي ${f2(v * q)}</span>` : '<span class="mute small">مش معروف</span>'}</td>`;
const cells = r => UI.br === "" ? r.b.filter(c => c.on) : [r.b[UI.br]];
const F = {
  need: ["المحتاج طلب", r => cells(r).some(c => c.need || c.q)], tr: ["فيها تدوير", r => cells(r).some(c => c.can)], out: ["خلصان في فرع", r => cells(r).some(c => c.need && c.st <= 0 && !c.road)],
  lim: ["اتأثرت بالحدود", r => cells(r).some(c => c.by && (c.need || c.by === "max"))], man: ["عدّلتها بنفسي", r => cells(r).some(c => c.man)], all: ["كل أصناف الفئة", () => true],
};
const shown = () => { const q = nrm(UI.q).split(" ").filter(Boolean); return ROWS.filter(r => F[q.length ? "all" : UI.f][1](r) && q.every(w => r.key.includes(w))); };

// ---------- the choices ----------
const LIM = { none: ["من غير حدود", "الكمية = بيع الفرع اليومي × أيام التغطية، ناقص الرصيد واللي في الطريق. مفيش حد أدنى ولا أقصى."],
  min: ["الحد الأدنى بس", "الطلبية ما تسيبش فرع تحت حده الأدنى. مثال: التغطية محتاجة علبتين والحد الأدنى للفرع 5، فالطلبية تكمّله لحد 5."],
  both: ["الأدنى والأقصى", "زي الحد الأدنى، وكمان الطلبية ما تعدّيش الحد الأقصى. مثال: التغطية محتاجة 40 والحد الأقصى للفرع 25، فالطلبية تقف عند 25."] };
// what stays with a pharmacy that gives to another (owner, 2026-12-28)
const GIV = { one: ["يفضل عنده علبة على الأقل", "مفيش فرع هيتصفّر: آخر علبة بتفضل عنده حتى لو الصنف مالوش حركة عنده."], zero: ["مسموح يتصفّر", "لو الصنف راكد عند الفرع، يدّي كل اللي عنده حتى لو رصيده هيبقى صفر."] };
const givH = () => `<div class="row">${Object.entries(GIV).map(([k, [t]]) => chip("giv", k, P.giv === k, t)).join("")}</div><div class="exp">${GIV[P.giv][1]}${P.giv === "one" && P.lim.mode !== "none" ? " ولو حده الأدنى أكتر من علبة، بيسيب الحد الأدنى." : ""}<br>في الحالتين، الفرع بيدّي الراكد أو الفائض بس: اللي زيادة عن احتياجه هو لمدة <b>${P.cov} يوم</b> (التغطية اللي حددتها)، بمعدل بيعه في الفترة اللي اخترتها.</div>`;
// one line per chosen pharmacy: from, to, and the number of days between them (typing the days moves the start and keeps the end)
const eachH = () => `<div class="row" style="margin-bottom:10px"><span class="small mute">نفس عدد الأيام للكل، وكل فرع بتاريخ نهايته:</span>${[30, 60, 90, 180].map(n => chip("eper", n, P.br.every(b => len(perOf(b)) === n), n + " يوم")).join("")}</div><div class="ea">${P.br.map(b => { const x = perOf(b), i = B.indexOf(b), d = f => `<input type="date" data-e="${f}" data-j="${i}" value="${x[f]}" min="${D[0].from}" max="${D[0].to}" aria-label="${esc(b)} ${f === "from" ? "من" : "إلى"}">`; return `<div><b>${esc(b)}</b><label>من ${d("from")}</label><label>إلى ${d("to")}</label><label><input class="day" type="number" inputmode="numeric" min="1" max="365" data-e="n" data-j="${i}" value="${len(x)}" aria-label="${esc(b)}: عدد الأيام"> يوم</label></div>`; }).join("")}</div><div class="exp">كل فرع معدله بيتحسب من بيع فترته هو، وبعدين الطلبية كلها بتطلع مجمّعة بنفس أيام التغطية. البيع اليومي موجود من ${D[0].from} لحد ${D[0].to}.</div>`;
function formH() {
  const last = days(), end = P.to === D[0].to, L = P.lim;
  return `<div class="card">
<div class="bsec"><div class="stp"><i>1</i>هتعمل الطلبية لأنهي فروع؟</div><div class="pk"><button type="button" data-a="br" data-k="*" aria-pressed="${P.br.length === B.length}"><b>كل الفروع</b><small>${B.length} فروع</small></button>${B.map(b => { const o = OPEN.filter(o => o.br === b).sort((x, y) => y.at - x.at)[0]; return `<button type="button" data-a="br" data-k="${esc(b)}" aria-pressed="${P.br.includes(b)}"><b>${esc(b)}</b><small>${o ? `عنده طلبية مفتوحة من ${when(o.at).slice(5, 10)}` : "مفيش طلبية مفتوحة"}</small></button>`; }).join("")}</div></div>
<div class="bsec flds"><div${P.each ? ' class="wide"' : ""}><div class="stp"><i>2</i>معدل الاستهلاك من بيع أي فترة؟</div><div class="row" style="margin-bottom:10px">${chip("each", "", !P.each, "فترة واحدة لكل الفروع")}${chip("each", "1", P.each, "كل فرع بفترته")}</div>${P.each ? eachH() : `<div class="row"><label for="dn">آخر</label><input class="day" id="dn" type="number" inputmode="numeric" min="1" max="365" value="${last}"><span>يوم</span>${[30, 60, 90, 180].map(n => chip("per", n, end && last === n, n + " يوم")).join("")}</div><div class="row small" style="margin-top:8px"><label for="f">أو من</label><input type="date" id="f" value="${P.from}" min="${D[0].from}" max="${D[0].to}"><label for="t">إلى</label><input type="date" id="t" value="${P.to}" min="${D[0].from}" max="${D[0].to}"></div>`}</div>
<div><div class="stp"><i>3</i>الطلبية تغطي قد إيه؟</div><div class="row"><input class="day" id="cv" type="number" inputmode="numeric" min="1" max="365" value="${P.cov}" aria-label="أيام التغطية"><span>يوم</span>${[[15, "نص شهر"], [30, "شهر"], [45, "شهر ونص"], [60, "شهرين"]].map(([n, t]) => chip("cov", n, P.cov === n, t)).join("")}</div></div></div>
<div class="bsec flds"><div><div class="stp"><i>4</i>الفئات</div><div class="row">${chip("cat", "*", P.cats.length === CATS.length, "الكل")}${CATS.map(c => chip("cat", c, P.cats.includes(c), c)).join("")}</div></div>
<div><div class="stp"><i>5</i>حدود لكمية الشراء (الأدنى والأقصى)؟</div><div class="row">${Object.entries(LIM).map(([k, [t]]) => chip("lim", k, L.mode === k, t)).join("")}</div>
${L.mode !== "none" ? `<div class="row" style="margin-top:9px">${chip("by", "move", L.by === "move", "حسب حركة الصنف")}${chip("by", "days", L.by === "days", "أكتبه أنا بالأيام")}${L.by === "days" ? `<label for="mn">الأدنى</label><input class="day" id="mn" type="number" inputmode="numeric" min="1" max="365" value="${L.mn}"><span>يوم</span>${L.mode === "both" ? `<label for="mx">الأقصى</label><input class="day" id="mx" type="number" inputmode="numeric" min="1" max="365" value="${L.mx}"><span>يوم</span>` : ""}` : ""}</div>` : ""}
<div class="exp">${LIM[L.mode][1]}${L.mode !== "none" ? (L.by === "move" ? " الحدود هنا هي نفس حدود شاشة «المخزون والنواقص»." : " الحد بالأيام بيتحسب على معدل بيع كل فرع في الفترة اللي اخترتها.") : ""}</div></div></div>
<div class="bsec"><div class="stp"><i>6</i>في التدوير، الفرع اللي هيدّي يفضل عنده إيه؟</div>${givH()}</div>
<div class="go"><span class="small mute">البيع لحد ${D[0].to}، والرصيد وقت ${esc(K.time || "")}.</span><button type="button" class="btn" data-a="build" ${busy ? "disabled" : ""}>${busy ? "جارٍ الحساب…" : ROWS ? "احسب من جديد" : "احسب الطلبية"}</button></div></div>`;
}

// ---------- the result ----------
function heroH() {
  const t = totals(ROWS), done = t.can && t.got >= t.can;
  return `<div class="card"><div class="hero"><div><b>${fm(t.need)}</b><span>علبة احتياج ${P.br.length === B.length ? "كل الفروع" : P.br.length === 1 ? "الفرع" : P.br.length + " فروع"}</span></div><div><b class="tr">${fm(t.can)}</b><span>علبة تنفع تتدوّر بين الفروع (${fm(t.swap)} صنف)</span></div><div><b style="color:var(--g)">${fm(t.q)}</b><span>علبة هتشتريها</span></div><div><b>${fm(t.items)}</b><span>صنف في طلبية الشراء</span></div></div>
${t.can ? `<div class="sum" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)"><span>${t.got ? `اعتمدت تدوير <b class="tr">${fm(t.got)}</b> علبة من ${fm(t.can)}، واتخصمت من الشراء.` : "التدوير اقتراح بس: مش هيتخصم من الشراء إلا لما تعتمده."}</span><div class="row">${done ? "" : '<button type="button" class="btn" style="background:var(--tr)" data-a="allt" data-k="1">اعتمد كل التدوير</button>'}${t.got ? '<button type="button" class="btn s" data-a="xlt">نزّل التدويرات Excel</button><button type="button" class="btn s" data-a="allt" data-k="">الغي التدوير كله</button>' : ""}</div></div>` : ""}</div>`;
}
const stripH = () => `<div class="br5">${B.map((b, j) => {
  const c = ROWS.map(r => r.b[j]), on = P.br.includes(b), need = sum(c, x => x.need), got = sum(c, x => x.got), can = sum(c, x => x.can), q = sum(c, x => x.q), give = sum(c, x => sum(Object.values(x.give), v => v));
  if (!on) return `<button type="button" class="off" disabled><b>${esc(b)}</b><br>مش في الطلبية${give ? `<br><span class="tr">يقدر يدّي ${fm(give)} علبة</span>` : ""}</button>`;
  return `<button type="button" data-a="only" data-k="${j}" aria-pressed="${UI.br === j}"><b>${esc(b)}</b><span class="big n">${fm(need)}</span>علبة احتياج<span class="mt"><i class="m-b" style="width:${need ? (need - can) / need * 100 : 0}%"></i><i class="m-t" style="width:${need ? can / need * 100 : 0}%"></i></span><span class="tr">ياخد ${fm(can)}</span>${give ? ` · يدّي ${fm(give)}` : ""}<br>هتشتري له <b class="n" style="font-size:14px">${fm(q)}</b></button>`;
}).join("")}</div>`;
const cellH = c => { const y = c.need || c.q; return `<td class="c n" data-l="${esc(B[c.j])}">${c.on ? `<b class="nd ${y ? "" : "zz"}">${y ? fm(c.need) : "-"}</b>` : '<span class="sb">مش في الطلبية</span>'}<span class="sb">رصيد ${fm(c.st)}</span>${c.can ? `<br><span class="pill ${c.got ? "on" : ""}">${c.got ? "✓ " : ""}تدوير ${fm(c.can)}</span>` : Object.keys(c.give).length ? `<br><span class="pill" style="background:var(--vibg);color:var(--vi)">يدّي ${fm(sum(Object.values(c.give), v => v))}</span>` : ""}</td>`; };
const wait = r => { const w = WAIT.get(r.c); return w ? Object.entries(w).filter(([b]) => P.br.includes(b)) : []; };
function rowH(r) {
  const t = { need: sum(r.b, c => c.need), can: sum(r.b, c => c.can), q: sum(r.b, c => c.q) }, op = UI.open === r.c, w = wait(r), man = r.b.some(c => c.man);
  return `<tr class="it ${op ? "op" : ""}" data-a="open" data-k="${esc(r.c)}"><td class="w w0">${phWrap(r.c, r.n, `<span class="nm">${esc(r.n)}</span><div class="small mute">${esc(r.c)} · ${esc(r.k)}</div>${w.length ? `<span class="tag t-warn">مطلوب قبل كده: ${w.map(([b, q]) => `${esc(b)} ${fm(q)}`).join("، ")}</span> ` : ""}${man ? '<span class="tag t-inf">عدّلت الكمية</span>' : ""}`)}</td>${r.b.map(cellH).join("")}
<td class="c tot n" data-l="الاحتياج"><b class="nd">${fm(t.need)}</b></td><td class="c tot n" data-l="تدوير"><b class="nd ${t.can ? "tr" : "zz"}">${t.can ? fm(t.can) : "-"}</b></td><td class="c tot n" data-l="هتشتري"><span class="buy">${fm(t.q)}</span></td>${priceTd(r.p.pub, t.q, "سعر الجمهور", "tot")}<td class="c tot x w0"><button type="button" class="xb" data-a="open" data-k="${esc(r.c)}" aria-expanded="${op}">${op ? "اقفل" : "التفاصيل"}</button></td></tr>${op ? `<tr class="det"><td colspan="${B.length + 6}">${detH(r)}</td></tr>` : ""}`;
}
// why the giver can give it (same wording as the pharmacist's screen)
const giveWhy = (g, q) => `رصيده ${fm(g.st)}${g.bad ? ` (منهم ${fm(g.bad)} منتهي أو قريب الانتهاء)` : ""}، ${g.why === "min" ? `بيسيب لنفسه ${fm(g.keep)} (الحد الأدنى)` : g.why === "one" ? "بيسيب لنفسه علبة عشان ما يتصفّرش" : g.why === "own" ? `بيسيب لنفسه ${fm(g.keep)} (احتياجه لـ${P.cov} يوم)` : "راكد عنده، ما باعش منه في الفترة"}، ويتبقى عنده ${fm(g.st - q)}.`;
function detH(r) {
  const pd = c => P.each && c.on ? `<div class="small mute" style="margin-bottom:4px">بيع من ${perOf(B[c.j]).from} إلى ${perOf(B[c.j]).to}</div>` : "", ln = (t, v) => `<div class="l"><span>${t}</span><b>${v}</b></div>`, k = esc(r.c);
  return `<div class="dg">${r.b.map(c => {
    const give = Object.entries(c.give), cv = c.rate ? Math.floor((Math.max(0, c.st) + c.road) / c.rate) : null, gives = give.length ? `<div class="al" style="background:var(--vibg);color:#3f2585">يقدر يدّي ${give.map(([j, q]) => `<b>${fm(q)}</b> لـ${esc(B[j])}`).join("، ")}<div class="small">${giveWhy(c.g, sum(give, x => x[1]))}</div></div>` : "";
    const base = pd(c) + ln("باع في الفترة", fm(c.s)) + ln("معدله في الشهر", fm(c.rate * 30)) + ln("رصيده", fm(c.st)) + (c.road ? ln("في الطريق له", "+" + fm(c.road)) : "") + (c.mn ? ln(c.mx ? "الحد الأدنى / الأقصى" : "الحد الأدنى", fm(c.mn) + (c.mx ? " / " + fm(c.mx) : "")) : "");
    const tags = [cv != null ? `<span class="tag ${cv < 7 ? "t-bad" : cv < P.cov ? "t-warn" : "t-ok"}">يكفي ${fm(cv)} يوم</span>` : "", c.st < 0 ? '<span class="tag t-bad">رصيد سالب، راجعه</span>' : "", c.out ? `<span class="tag t-warn">كان خلصان ${c.out} يوم</span>` : "", c.u ? `<span class="tag t-inf">اتخصم ${fm(c.u)} بيع غير مرغوب</span>` : "", c.on && c.by === "min" ? '<span class="tag t-inf">اترفع للحد الأدنى</span>' : c.on && c.by === "max" ? '<span class="tag t-inf">وقف عند الحد الأقصى</span>' : ""].filter(Boolean).join(" ");
    if (!c.on) return `<div class="dc"><h3>${esc(B[c.j])} <span class="small mute">مش في الطلبية</span></h3>${base}${tags}${gives}</div>`;
    return `<div class="dc"><h3>${esc(B[c.j])} <span class="tag ${c.need ? "t-inf" : "t-ok"}">${c.need ? `محتاج ${fm(c.need)}` : "مكتفي"}</span></h3>${base}${tags}
${Object.entries(c.of).map(([j, q]) => { const g = r.b[j].g; return `<div class="al">ياخد <b>${fm(q)}</b> من <b>${esc(B[j])}</b><div class="small">${giveWhy(g, sum(Object.values(r.b[j].give), v => v))}</div>${g.fast ? '<div class="small" style="color:var(--warn)"><b>انتبه:</b> بيعه زاد في آخر شهر.</div>' : ""}<button type="button" data-a="t" data-k="${k}" data-b="${c.j}" data-j="${j}" aria-pressed="${!!c.t[j]}">${c.t[j] ? "✓ معتمد، دوس للإلغاء" : "اعتمد التدوير"}</button></div>`; }).join("")}${gives}
<div class="fin"><label for="q${c.j}">هتشتري له</label><input class="q" id="q${c.j}" type="number" inputmode="numeric" min="0" max="99999" value="${c.q}" data-q="${k}" data-b="${c.j}"></div>${c.man ? `<button type="button" class="xb" data-a="rst" data-k="${k}" data-b="${c.j}">رجّعها للمحسوب (${fm(c.net)})</button>` : ""}</div>`;
  }).join("")}</div>`;
}
function tableH() {
  const L = shown();
  return `${L.length ? `<table class="L B"><thead><tr>${thS("الصنف", "az", "za", UI.so, 'style="width:22%"')}${B.map(b => `<th class="c">${esc(b)}</th>`).join("")}<th class="c">الاحتياج</th><th class="c">ينفع يتدوّر</th>${thS("هتشتري", "qd", "qa", UI.so, 'class="c"')}<th class="c">سعر الجمهور</th><th></th></tr></thead><tbody>${L.slice(0, UI.max).map(rowH).join("")}</tbody></table>` : '<p class="empty mute">مفيش أصناف بالاختيار ده.</p>'}${L.length > UI.max ? `<div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="btn s" data-a="more">اعرض كمان (باقي ${fm(L.length - UI.max)})</button></div>` : ""}`;
}
const itemsH = () => `${stripH()}<div class="card"><div class="bar"><h2>الأصناف${UI.br !== "" ? ` في ${esc(B[UI.br])}` : ""} <span class="mute small">دوس على الصنف تشوف تفاصيل كل فرع.</span></h2><div class="row">${sortH(UI.so)}<input id="sq" type="search" value="${esc(UI.q)}" placeholder="ابحث بالاسم أو الكود" aria-label="ابحث في الأصناف"></div></div><div class="row" style="margin-bottom:10px">${Object.entries(F).filter(([k]) => k !== "lim" || P.lim.mode !== "none").map(([k, [t]]) => chip("flt", k, UI.f === k, t)).join("")}</div><div id="tb">${tableH()}</div></div>`;

// every possible transfer, grouped by its road from one pharmacy to another
function routes() {
  const M = new Map(); for (const r of ROWS) for (const c of r.b) for (const [j, q] of Object.entries(c.of)) { const k = j + ">" + c.j, g = M.get(k) || { k, from: +j, to: c.j, L: [] }; g.L.push({ r, c, q, on: !!c.t[j] }); M.set(k, g); }
  return [...M.values()].sort((a, b) => sum(b.L, x => x.q) - sum(a.L, x => x.q));
}
function routesH() {
  const R = routes(), top = `<div class="card"><div class="bar"><h2>الفرع اللي هيدّي يفضل عنده إيه؟</h2></div>${givH()}</div>`;
  if (!R.length) return top + `<div class="card empty"><b>مفيش حاجة تتدوّر بين الفروع في الطلبية دي.</b><div class="mute">مفيش فرع عنده فائض أو راكد من الأصناف المطلوبة، فوق احتياجه لـ${P.cov} يوم.</div></div>`;
  return `${top}<div class="rt">${R.map(g => { const on = g.L.filter(x => x.on).length, op = UI.open === g.k, L = op ? g.L : g.L.slice(0, 5); return `<div class="rc2"><h3>${esc(B[g.from])} <svg viewBox="0 0 24 24" aria-label="إلى"><path d="M20 12H4M10 6l-6 6 6 6"/></svg> ${esc(B[g.to])}</h3><div class="sum" style="margin:6px 0 8px"><span class="small mute">${fm(g.L.length)} صنف، ${fm(sum(g.L, x => x.q))} علبة${on ? `، <b class="tr">معتمد ${fm(on)}</b>` : ""}</span><button type="button" class="chip small" data-a="rall" data-k="${g.k}" data-on="${on === g.L.length ? "" : 1}">${on === g.L.length ? "الغي الكل" : "اعتمد الكل"}</button></div>${L.map(x => `<label class="li"><input type="checkbox" data-t="${esc(x.r.c)}" data-b="${g.to}" data-j="${g.from}" ${x.on ? "checked" : ""}><div style="flex:1;min-width:0">${phWrap(x.r.c, x.r.n, `<span class="nm">${esc(x.r.n)}</span><div class="small mute">محتاج ${fm(x.c.need)}، ورصيد ${esc(B[g.from])} ${fm(x.r.b[g.from].st)}</div>`)}</div><b class="n">${fm(x.q)}</b></label>`).join("")}${g.L.length > 5 ? `<button type="button" class="xb" data-a="ropen" data-k="${g.k}">${op ? "اعرض أقل" : `كل الأصناف (${fm(g.L.length)})`}</button>` : ""}</div>`; }).join("")}</div>`;
}

// ---------- review and sending ----------
// the short notes of an item, one entry per pharmacy that has something to say: [[pharmacy, [note, ...]]] (plain text: the page escapes it, Excel takes it as it is)
function notesOf(r) {
  return r.b.filter(c => c.on).map(c => {
    const a = [], w = LAST.get(r.c + "|" + B[c.j]), t = on => Object.entries(c.of).filter(([j]) => !!c.t[j] === on).map(([j, q]) => `${fm(q)} من ${B[j]}`).join(" و");
    if (c.st < 0) a.push(`رصيده سالب (${fm(c.st)})`); else if (c.need && c.st <= 0 && !c.road) a.push("خلصان عنده");
    if (t(true)) a.push("هياخد تحويل " + t(true)); if (t(false)) a.push("ممكن ياخد " + t(false));
    if (c.need && c.by === "min") a.push("اترفع للحد الأدنى"); if (c.by === "max") a.push("وقف عند الحد الأقصى");
    if (c.man) a.push(`عدّلتها من ${fm(c.net)} لـ ${fm(c.q)}`); if (c.u) a.push(`اتخصم ${fm(c.u)} بيع غير مرغوب`);
    if (w) a.push(`الصيدلي طالب ${fm(w.q)}${w.y ? "، وكتب: " + w.y : ""}`);
    return [B[c.j], a];
  }).filter(x => x[1].length);
}
const ordered = () => sorted(ROWS.filter(r => r.b.some(c => c.q || c.got)), UI.so || "qd").map(r => ({ r, q: sum(r.b, c => c.q) }));
// what the order is worth: public price, and (cost key only) what it is expected to cost by the last purchase invoice of each item
function moneyH() {
  const w = worth(ROWS), n = [w.noPub ? `${fm(w.noPub)} صنف سعر الجمهور بتاعه مش معروف` : "", K.cost && w.noExp ? `${fm(w.noExp)} صنف مالوش فاتورة شراء سابقة` : ""].filter(Boolean);
  return `<div class="card"><div class="hero${K.cost ? "" : " two2"}"><div><b>${sar(w.pub)}</b><span>ريال إجمالي الطلبية بسعر الجمهور</span></div>${K.cost ? `<div><b style="color:var(--g)">${sar(w.exp)}</b><span>ريال المتوقع تدفعه</span></div><div><b class="tr">${w.disc == null ? "-" : pc(w.disc)}</b><span>متوسط الخصم المتوقع</span></div>` : ""}<div><b>${fm(totals(ROWS).q)}</b><span>علبة هتشتريها</span></div></div>
<div class="small mute" style="margin-top:12px">الأسعار شاملة الضريبة.${K.cost ? " المتوقع محسوب من آخر فاتورة شراء لكل صنف بعد الخصم والبونص." : ""}${n.length ? ` <b style="color:var(--warn)">مش داخل في الإجمالي: ${n.join("، و")}.</b>` : ""}</div></div>`;
}
// one line per item (owner, 2026-12-28): the total, what is bought for each pharmacy, and the notes
function linesH() {
  const L = ordered(), js = sel(); if (!L.length) return "";
  const now = UI.so || "qd"; return `<div class="card"><div class="bar"><h2>ملخص الأصناف <span class="mute small">كل صنف على سطر: الإجمالي، وكمية كل فرع، والسعر، والملاحظات. الأسعار شاملة الضريبة.</span></h2>${sortH(now, true)}</div><table class="L SM" style="--nb:${js.length};margin-top:10px"><thead><tr>${thS("الصنف", "az", "za", now, 'style="width:21%"')}${thS("إجمالي الطلب", "qd", "qa", now, 'class="c"')}${js.map(j => `<th class="c">${esc(B[j])}</th>`).join("")}<th class="c">سعر الجمهور</th>${K.cost ? '<th class="c">السعر المتوقع</th>' : ""}<th style="width:26%">الملاحظات</th></tr></thead><tbody>${L.slice(0, UI.max).map(({ r, q }) => { const n = notesOf(r), p = r.p; return `<tr><td class="w w0">${phWrap(r.c, r.n, `<span class="nm">${esc(r.n)}</span> <span class="small mute">${esc(r.c)}</span>`)}</td><td class="c sum1" data-l="إجمالي الطلب"><span class="buy">${fm(q)}</span></td>${js.map(j => `<td class="c n" data-l="${esc(B[j])}"><b class="nd ${r.b[j].q ? "" : "zz"}">${r.b[j].q ? fm(r.b[j].q) : "-"}</b></td>`).join("")}${priceTd(p.pub, q, "سعر الجمهور")}${K.cost ? priceTd(p.exp, q, "السعر المتوقع") : ""}<td class="w w0 nt">${n.map(([b, a]) => `<span><b>${esc(b)}:</b> ${esc(a.join("، "))}</span>`).join(" ") || '<span class="mute">-</span>'}</td></tr>`; }).join("")}</tbody></table>${L.length > UI.max ? `<div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="btn s" data-a="more">اعرض كمان (باقي ${fm(L.length - UI.max)})</button></div>` : ""}</div>`;
}
const jobs = () => sel().map(j => { const L = linesOf(ROWS, j, WHY); return { j, b: B[j], L, n: L.filter(l => l.q > 0).length, q: sum(L, l => l.q), tr: L.flatMap(l => Object.entries(l.t).map(([g, q]) => ({ to: B[g], code: l.c, name: l.n, qty: q }))) }; }).filter(x => x.n || x.tr.length);
function reviewH() {
  const J = jobs(), todo = J.filter(x => !SENT.includes(x.b)), t = totals(ROWS), can = S.owner || S.can("ord");
  const acts = `<div class="row" style="margin-bottom:14px">${can ? `<button type="button" class="btn" data-a="send" ${busy || !todo.length ? "disabled" : ""}>${busy ? "جارٍ الإرسال…" : "اعتمد وابعت"}</button>` : '<span class="mute">الإرسال محتاج صلاحية «اعمل طلبية الفرع». تقدر تنزّلها Excel.</span>'}<button type="button" class="btn s" data-a="xls">نزّل Excel</button>${t.got ? '<button type="button" class="btn s" data-a="xlt">نزّل التدويرات Excel</button>' : ""}<button type="button" class="btn s" data-a="v" data-k="items">ارجع عدّل</button></div>`;
  return `${t.q ? moneyH() : ""}<div class="card"><h2>راجع الطلبية المجمّعة</h2><p style="margin:4px 0 12px">معدل الاستهلاك ${P.each ? "لكل فرع بفترته" : `من ${P.from} إلى ${P.to}`}، وتغطية ${P.cov} يوم، ${P.cats.length === CATS.length ? "كل الفئات" : esc(P.cats.join("، "))}. الحدود: ${LIM[P.lim.mode][0]}. التدوير: ${GIV[P.giv][0]}.</p>${J.map(x => { const o = OPEN.filter(o => o.br === x.b); return `<div class="li"><span><b>${esc(x.b)}</b> ${SENT.includes(x.b) ? '<span class="tag t-ok">✓ اتبعتت</span>' : ""}<div class="small mute">${fm(x.n)} صنف هتشتريهم${x.tr.length ? `، و${fm(x.tr.length)} طلب تحويل (${fm(sum(x.tr, y => y.qty))} علبة)` : ""}${P.each ? `. معدله من ${perOf(x.b).from} إلى ${perOf(x.b).to} (${fm(len(perOf(x.b)))} يوم)` : ""}</div>${o.length && !SENT.includes(x.b) ? `<div class="wn" style="margin-top:4px">الفرع عنده طلبية مفتوحة من ${when(o.sort((a, b) => b.at - a.at)[0].at).slice(0, 10)}. الصنف المتكرر هيتحسب في «طلبيات الفروع» من الأحدث بس.</div>` : ""}</span><span style="text-align:end;flex:none"><b class="n">${fm(x.q)} علبة</b><div class="small n mute">${sar(worth(ROWS, x.j).pub)} ريال بسعر الجمهور${K.cost ? `<br>${sar(worth(ROWS, x.j).exp)} ريال متوقع` : ""}</div></span></div>`; }).join("") || '<p class="mute">الطلبية فاضية.</p>'}
${t.can > t.got ? `<div class="wn" style="margin-top:10px">لسه فيه ${fm(t.can - t.got)} علبة تنفع تتدوّر وانت ما اعتمدتهاش، فهتتشترى.</div>` : ""}</div>
<div class="card"><b>لما تبعت:</b> كل فرع هتتسجل له طلبية باسمك في «طلبيات الفروع»، وطلبات التحويل المعتمدة هتوصل للفروع اللي هتدّي عشان توافق عليها.</div>
${acts}${linesH()}${ordered().length > 12 ? acts : ""}`;
}
async function send() {
  const J = jobs().filter(x => !SENT.includes(x.b)), big = J.find(x => x.tr.length > MAX_TR);
  if (big) return toast(`طلبات تحويل ${big.b} كتير (${big.tr.length}). أقصى عدد ${MAX_TR} للفرع في المرة، فقلّل الفئات أو الغي جزء.`);
  busy = true; render(); let bad = "";
  for (const x of J) {
    try { await sendOrder({ br: x.b, cov: P.cov, ...perOf(x.b), cats: CATS.filter(c => P.cats.includes(c)), lines: x.L.map(l => pack(l, B)), byName: ("طلبية مجمّعة · " + (S.name || "الإدارة")).slice(0, 80) }, x.tr); SENT.push(x.b); save(); }
    catch (e) { bad = x.b; break; }
  }
  busy = false; if (bad) { render(); return toast(`طلبية ${bad} ما اتبعتتش. اتأكد من الإنترنت ودوس تاني، واللي اتبعت مش هيتكرر.`); }
  logAct("إرسال طلبيات مجمّعة"); const n = SENT.length; E = {}; SENT = []; OLD = null; ROWS = null; UI.v = "items"; try { localStorage.removeItem(KEY); } catch (e) {}
  await loadOpen(); render(); scrollTo(0, 0);
  $("body").insertAdjacentHTML("afterbegin", `<div class="card okc"><div class="ck">✓</div><h2>${n === 1 ? "الطلبية اتبعتت" : `اتبعتت طلبيات ${n} فروع`}</h2><p class="mute">موجودة دلوقتي في «طلبيات الفروع»، وطلبات التحويل وصلت للفروع. لو غيّرت رأيك، تقدر تلغيها من «الطلبيات اللي بعتها» تحت.</p>${S.can("ord_rep") ? `<a class="btn" style="text-decoration:none;display:inline-block" href="${dq("brorders.html?v=all")}">افتح طلبيات الفروع</a>` : ""}</div>`);
}
let XP; const xlsx = () => XP ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => { XP = null; no(new Error("load")); }; document.head.appendChild(s); });
// the accepted transfers alone (owner, 2026-12-28): all of them, then a sheet per giving pharmacy to prepare from. No prices.
async function excelMoves() {
  const L = routes().flatMap(g => g.L.filter(x => x.on).map(x => ({ ...x, from: g.from, to: g.to }))); if (!L.length) return toast("اعتمد التدويرات الأول، وبعدين نزّلها.");
  let X; try { X = await xlsx(); } catch (e) { return toast("تعذّر تحميل أداة Excel. اتأكد من الإنترنت."); }
  const wb = X.utils.book_new(), r1 = v => Math.round(v * 10) / 10, H = ["الكود", "الصنف", "الفئة", "من فرع", "إلى فرع", "الكمية", "رصيد اللي هيدّي", "الباقي عنده بعد كل التدوير", "رصيد اللي هياخد", "رصيده بعد كل التدوير"];
  wb.Workbook = { Views: [{ RTL: true }] };
  const gone = (r, j) => sum(r.b, c => c.t[j] || 0), add = (n, a) => { const ws = X.utils.aoa_to_sheet([H, ...a.map(({ r, c, q, from, to }) => [r.c, r.n, r.k, B[from], B[to], q, r1(r.b[from].st), r1(r.b[from].st - gone(r, from)), r1(c.st), r1(c.st + c.got)]), H.map((h, i) => i === 1 ? "الإجمالي" : i === 5 ? { t: "n", v: sum(a, x => x.q), f: `SUM(F2:F${a.length + 1})` } : "")]); ws["!cols"] = H.map((h, i) => ({ wch: i === 1 ? 42 : i > 5 ? 24 : 14 })); X.utils.book_append_sheet(wb, ws, n); };
  L.sort((a, b) => a.from - b.from || a.to - b.to || byName(a.r, b.r)); add("كل التدويرات", L);
  for (const j of new Set(L.map(x => x.from))) add("من " + B[j], L.filter(x => x.from === j));
  X.writeFile(wb, `تدوير-بين-الفروع-${when(Date.now()).slice(0, 10)}.xlsx`);
}
async function excel() {
  let X; try { X = await xlsx(); } catch (e) { return toast("تعذّر تحميل أداة Excel. اتأكد من الإنترنت."); }
  const wb = X.utils.book_new(), add = (n, a) => { const ws = X.utils.aoa_to_sheet(a); ws["!cols"] = a[0].map((h, i) => ({ wch: h === "الملاحظات" ? 90 : i === 1 ? 42 : 14 })); X.utils.book_append_sheet(wb, ws, n); }, js = sel(), L = sorted(ROWS.filter(r => r.b.some(c => c.need || c.q)), UI.so || "qd"), r1 = v => Math.round(v * 10) / 10;
  wb.Workbook = { Views: [{ RTL: true }] };
  // the first sheet keeps its sums as formulas: a quantity he changes in Excel changes the totals
  const A = X.utils.encode_col, H = ["الكود", "الصنف", "الفئة", "إجمالي الطلب", ...js.map(j => B[j]), "سعر الجمهور للعلبة", "إجمالي الجمهور", ...(K.cost ? ["المتوقع للعلبة", "إجمالي المتوقع", "الخصم المتوقع %", "آخر مورد", "تاريخ آخر فاتورة"] : []), "الضريبة %", "الملاحظات", "إجمالي الاحتياج", "ينفع يتدوّر", "تدوير معتمد"];
  const at = n => A(H.indexOf(n)), nq = js.length, fx = (v, f) => ({ t: "n", v: Math.round(v * 100) / 100, f }), Q = at("إجمالي الطلب"), w = worth(ROWS), end = L.length + 1, foot = n => `SUM(${at(n)}2:${at(n)}${end})`;
  const body = L.map((r, i) => { const n = i + 2, q = sum(r.b, c => c.q), p = r.p; return [r.c, r.n, r.k, fx(q, `SUM(E${n}:${A(3 + nq)}${n})`), ...js.map(j => r.b[j].q), p.pub || "", p.pub ? fx(q * p.pub, `${Q}${n}*${at("سعر الجمهور للعلبة")}${n}`) : "", ...(K.cost ? [p.exp || "", p.exp ? fx(q * p.exp, `${Q}${n}*${at("المتوقع للعلبة")}${n}`) : "", p.exp && p.pub ? r1((1 - p.exp / p.pub) * 100) : "", p.sup, p.d] : []), p.vat || "", notesOf(r).map(([b, a]) => `${b}: ${a.join("، ")}`).join(" | "), sum(r.b, c => c.need), sum(r.b, c => c.can), sum(r.b, c => c.got)]; });
  const total = H.map(h => h === "الصنف" ? "الإجمالي (الأسعار شاملة الضريبة)" : h === "إجمالي الطلب" ? fx(totals(ROWS).q, foot(h)) : h === "إجمالي الجمهور" ? fx(w.pub, foot(h)) : h === "إجمالي المتوقع" ? fx(w.exp, foot(h)) : B.includes(h) ? fx(sum(L, r => r.b[B.indexOf(h)].q), foot(h)) : "");
  add("الشراء المجمّع", [H, ...body, ...(L.length ? [total] : [])]);
  add("تفاصيل كل فرع", [["الكود", "الصنف", "الفئة", "الفرع", "المعدل من", "المعدل إلى", "باع في الفترة", "معدل الشهر", "الرصيد", "في الطريق", "الحد الأدنى", "الحد الأقصى", "الاحتياج", "تدوير معتمد", "هتشتري"], ...L.flatMap(r => r.b.filter(c => c.on && (c.need || c.q)).map(c => [r.c, r.n, r.k, B[c.j], perOf(B[c.j]).from, perOf(B[c.j]).to, r1(c.s), r1(c.rate * 30), r1(c.st), r1(c.road) || "", c.mn || "", c.mx || "", c.need, c.got || "", c.q]))]);
  add("التدوير بين الفروع", [["الكود", "الصنف", "من فرع", "إلى فرع", "الكمية", "الحالة"], ...routes().flatMap(g => g.L.map(x => [x.r.c, x.r.n, B[g.from], B[g.to], x.q, x.on ? "معتمد" : "مقترح"]))]);
  X.writeFile(wb, `طلبية-مجمّعة-${when(Date.now()).slice(0, 10)}.xlsx`);
}

// ---------- the orders already sent (owner, 2026-12-29: he may cancel one) ----------
const oldH = () => `<div class="card" id="old"><div class="bar"><h2>الطلبيات اللي بعتها <span class="mute small">تراجعها أو تلغيها</span></h2><div class="row"><a class="btn s" style="text-decoration:none" href="${dq("orderlog.html")}">سجل الطلبيات كله</a><button type="button" class="btn s" data-a="old">${OLD ? "اقفل" : "اعرضها"}</button></div></div>${!OLD ? "" : OLD.length ? OLD.map((g, i) => `<div class="li"><span><b>طلبية ${when(g.at)}</b><div class="small mute">${esc(g.brs.join("، "))}. ${fm(g.items.length)} صنف، ${fm(sum(g.items, x => x.q))} علبة، تغطية ${fm(g.cov)} يوم. ${esc(g.name)}</div></span>${mayCancel(S) ? `<button type="button" class="btn s rd" style="flex:none" data-a="cancel" data-k="${i}">الغي الطلبية</button>` : ""}</div>`).join("") : '<p class="mute">مفيش طلبيات مجمّعة في آخر 60 يوم.</p>'}</div>`;
async function loadOld() { const cut = Date.now() - 60 * 864e5; try { OLDO = (await Promise.all([openOrders(), doneOrders(60)])).flat().filter(o => o.at >= cut); OLD = groupOrders(OLDO); } catch (e) { toast("تعذّر تحميل الطلبيات. اتأكد من الإنترنت."); } }

// ---------- the page ----------
function foot() {
  const on = !!ROWS && UI.v !== "review"; $("foot").hidden = !on; document.body.classList.toggle("has-foot", on); if (!on) return; const t = totals(ROWS);
  $("foot").innerHTML = `<div class="wrap"><span>هتشتري <b class="n">${fm(t.q)}</b> علبة من <b class="n">${fm(t.items)}</b> صنف، بسعر الجمهور <b class="n">${sar(worth(ROWS).pub)}</b> ريال${t.got ? `، وتدوير معتمد <b class="n tr">${fm(t.got)}</b> علبة` : ""}</span><div class="row"><button type="button" class="btn s" data-a="xls">نزّل Excel</button><button type="button" class="btn" data-a="v" data-k="review">راجع وابعت</button></div></div>`;
  document.documentElement.style.setProperty("--fh", $("foot").offsetHeight + "px");
}
function render() {
  const nr = ROWS ? sum(routes(), g => g.L.length) : 0;
  $("body").innerHTML = ROWS && UI.v === "review" ? reviewH() : oldH() + formH() + (ROWS ? `<div id="res">${heroH()}<div class="sw"><button type="button" data-a="v" data-k="items" aria-pressed="${UI.v === "items"}">الأصناف والفروع</button><button type="button" data-a="v" data-k="routes" aria-pressed="${UI.v === "routes"}">التدوير بين الفروع (${fm(nr)})</button></div>${UI.v === "routes" ? routesH() : itemsH()}</div>` : "");
  foot();
}
const setSort = k => { UI.so = k; UI.max = PAGE; resort(); if (UI.v === "review") render(); else { $("so").value = k; $("tb").innerHTML = tableH(); } };
const accept = (r, c, j, on) => { const x = eOf(r, c, true).raw; if (on) (x.t ||= {})[B[j]] = 1; else if (x.t) delete x.t[B[j]]; redo(r); };
const find = c => ROWS.find(r => r.c === c);
async function again() { if (!ROWS) return save(), render(); await calc(); }   // a new choice recalculates at once; what he typed or accepted stays
async function calc() { if (busy) return; busy = true; render(); try { await build(); } finally { busy = false; } render(); }
function clampP() { const { from, to } = D[0]; for (const k of ["from", "to"]) if (!P[k] || P[k] < from) P[k] = from; else if (P[k] > to) P[k] = to; if (P.from > P.to) P.from = P.to; }
function setOwn(b, x) { const { from, to } = D[0], in_ = d => d < from ? from : d > to ? to : d; x = { from: in_(x.from), to: in_(x.to) }; if (x.from > x.to) x.from = x.to; P.own[b] = x; }
const ownDays = (b, n) => { const { to } = perOf(b), from = dayStr(dayNo(to) - n + 1); setOwn(b, { from, to }); return from >= D[0].from; }, SHORT = () => toast(`البيع اليومي موجود من ${D[0].from}، فالفترة وقفت عندها.`);
const lastDays = n => { P.to = D[0].to; P.from = dayStr(dayNo(P.to) - Math.min(365, Math.max(1, n)) + 1); clampP(); };
const flip = (a, all, k) => k === "*" ? (a.length === all.length ? a : [...all]) : a.includes(k) ? (a.length > 1 ? a.filter(x => x !== k) : a) : all.filter(x => a.includes(x) || x === k);

document.addEventListener("click", async e => {
  const el = e.target.closest("[data-a]"); if (!el || busy) return; const { a, k, b, j } = el.dataset;
  if (SENT.length && ["br", "per", "each", "eper", "cov", "cat", "lim", "by", "giv", "t", "allt", "rall", "rst"].includes(a)) return toast("جزء من الطلبية اتبعت. كمّل الإرسال الأول من «راجع وابعت».");
  if (a === "old") { if (OLD) OLD = null; else await loadOld(); return render(); }
  if (a === "cancel") { const g = OLD[+k]; return cancelDlg(S, g, OLDO.filter(o => g.ids.includes(o.id)), async () => { if (g === OLD[0] && SENT.length) { SENT = SENT.filter(b => !g.brs.includes(b)); save(); } await Promise.all([loadOld(), loadOpen()]); render(); }); }
  if (a === "br") { if (k !== "*" && P.br.length === 1 && P.br[0] === k) return toast("لازم فرع واحد على الأقل."); P.br = flip(P.br, B, k); UI.br = ""; again(); }
  else if (a === "per") { lastDays(+k); again(); } else if (a === "each") { P.each = !!k; if (k) for (const b of B) if (!P.own[b]) setOwn(b, { from: P.from, to: P.to }); again(); }
  else if (a === "eper") { if (!P.br.map(b => ownDays(b, +k)).every(Boolean)) SHORT(); again(); } else if (a === "cov") { P.cov = +k; again(); } else if (a === "cat") { P.cats = flip(P.cats, CATS, k); again(); }
  else if (a === "lim") { P.lim.mode = k; if (k === "none" && UI.f === "lim") UI.f = "need"; again(); } else if (a === "by") { P.lim.by = k; again(); } else if (a === "giv") { P.giv = k; again(); }
  else if (a === "build") { await calc(); $("res").scrollIntoView({ behavior: "smooth" }); }
  else if (a === "v") { if (k === "review") UI.br = ""; UI.v = k; resort(); UI.open = ""; UI.max = PAGE; render(); if (k === "review") scrollTo(0, 0); }
  else if (a === "only") { UI.br = UI.br === +k ? "" : +k; UI.max = PAGE; resort(); render(); }
  else if (a === "so") setSort(k);
  else if (a === "flt") { UI.f = k; UI.max = PAGE; render(); }
  else if (a === "open") { UI.open = UI.open === k ? "" : k; $("tb").innerHTML = tableH(); } else if (a === "ropen") { UI.open = UI.open === k ? "" : k; render(); }
  else if (a === "more") { UI.max += PAGE * 2; if (UI.v === "review") render(); else $("tb").innerHTML = tableH(); }
  else if (a === "t") { const r = find(k), c = r.b[b]; accept(r, c, j, !c.t[j]); save(); render(); }
  else if (a === "rst") { const r = find(k); delete eOf(r, r.b[b], true).raw.q; redo(r); save(); render(); }
  else if (a === "allt") { for (const r of ROWS) for (const c of r.b) for (const g of Object.keys(c.of)) accept(r, c, g, !!k); save(); render(); }
  else if (a === "rall") { for (const x of routes().find(g => g.k === k).L) accept(x.r, x.c, k.split(">")[0], !!el.dataset.on); save(); render(); }
  else if (a === "xls") excel(); else if (a === "xlt") excelMoves(); else if (a === "send") send();
});
document.addEventListener("change", e => {
  const t = e.target, d = t.dataset; if (busy) return;
  if (t.id === "so") return setSort(t.value);
  if (d.q != null || d.t != null || d.e || ["dn", "cv", "mn", "mx", "f", "t"].includes(t.id)) if (SENT.length) { toast("جزء من الطلبية اتبعت. كمّل الإرسال الأول من «راجع وابعت»."); return render(); }
  if (d.e) { const b = B[d.j], x = perOf(b); if (d.e === "n") { if (!ownDays(b, Math.min(365, int(t.value) || 90))) SHORT(); } else if (t.value) setOwn(b, { ...x, [d.e]: t.value }); again(); }
  else if (d.t != null) { const r = find(d.t); accept(r, r.b[d.b], d.j, t.checked); save(); render(); }
  else if (d.q != null) { const r = find(d.q), c = r.b[d.b], x = eOf(r, c, true).raw, v = int(t.value); if (t.value === "" || v === c.net) delete x.q; else x.q = v; redo(r); save(); render(); }
  else if (t.id === "dn") { lastDays(int(t.value) || 90); again(); } else if (t.id === "cv") { P.cov = Math.min(365, int(t.value) || 30); again(); }
  else if (t.id === "mn" || t.id === "mx") { P.lim[t.id] = Math.min(365, int(t.value) || (t.id === "mn" ? 15 : 60)); if (P.lim.mx < P.lim.mn) P.lim[t.id === "mn" ? "mx" : "mn"] = P.lim[t.id]; again(); }
  else if (t.id === "f" || t.id === "t") { if (t.value) P[t.id === "f" ? "from" : "to"] = t.value; clampP(); again(); }
});
document.addEventListener("input", e => { if (e.target.id === "sq") { UI.q = e.target.value; UI.max = PAGE; $("tb").innerHTML = tableH(); } });

async function loadOpen() {
  try { OPEN = await openOrders(); } catch (e) { OPEN = []; toast("تعذّر تحميل الطلبيات المفتوحة. راجعها قبل ما تبعت."); }
  WAIT = new Map(); LAST = new Map(); for (const o of [...OPEN].sort((a, b) => a.at - b.at)) for (const l of o.lines) if (l.c && l.q > 0) { const m = WAIT.get(l.c) || {}; m[o.br] = l.q; WAIT.set(l.c, m); LAST.set(l.c + "|" + o.br, l); }
}
(async () => {
  $("home").href = dq("./"); S = await getSession();
  if (!S) return window.EB_FAST ? EB_FAST.redirectToLogin() : location.replace(dq("./"));
  if (S.kind === "blocked" || S.kind === "branch" || !S.can("ord_mgr") || S.scope !== "all") return msg("ليس لديك صلاحية على هذه الشاشة.", "راجع الإدارة.");
  msg("جارٍ تحميل بيع ورصيد كل الفروع…");
  try { [K, D] = await Promise.all([loadStock(S), loadAllSales(S), loadOpen()]); } catch (e) { return msg("تعذّر تحميل البيانات.", "اتأكد من الإنترنت وافتح الشاشة من جديد."); }
  if (!K || !D) return msg("بيانات كل الفروع مش متاحة لحسابك.", "راجع الإدارة.");
  B = D[0].branches; const at = B.map(b => K.branches.indexOf(b)), pick = (a, z) => at.map(i => a[i] ?? z);
  if (D.some((d, j) => d.branch !== B[j]) || at.includes(-1)) return msg("بيانات الفروع مش متطابقة دلوقتي.", "حاول كمان شوية، ولو استمرت بلّغ الإدارة.");
  const px = new Map(K.px.map(r => [r[0], r]));
  IT = K.items.map((x, i) => ({ p: price(px.get(i), K.cost), c: x.c, n: x.n, k: catOf(x.k), st: pick(x.st, 0), mo: pick(x.mo, 0), cl: pick(x.cl, ""), mn: pick(x.mn, 0), key: nrm([x.n, x.c, x.bc].join(" ")) })); ROADS = at.map(i => roadTo(K, i));
  P = { br: [...B], from: dayStr(dayNo(D[0].to) - 89), to: D[0].to, each: false, own: {}, cov: 30, cats: ["دواء"], lim: { mode: "min", by: "move", mn: 15, mx: 60 }, giv: "one" };
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (d && d.P) { P = { ...P, ...d.P, lim: { ...P.lim, ...d.P.lim } }; P.br = P.br.filter(b => B.includes(b)); if (!P.br.length) P.br = [...B]; E = d.E || {}; SENT = d.SENT || []; if (d.last && P.to === d.last && !SENT.length) lastDays(days()); if (d.last && !SENT.length) for (const [b, x] of Object.entries(P.own)) if (x.to === d.last) { const n = len(x); x.to = D[0].to; ownDays(b, n); } }   // «آخر 90 يوم» keeps following the newest day
  clampP(); logAct("فتح عمل طلبيات مجمّعة"); if (d && d.on) await calc(); else render();
})();
