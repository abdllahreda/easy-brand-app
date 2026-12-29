// «أوراق وتراخيص» (licences.html, owner's request 2026-12-29). Rules in licences-calc.js, storage in licences-core.js.
// A branch records its pharmacy's papers and its pharmacists' papers with their expiry dates. The branch account is shared, so after saving
// it sees only the names and dates of pharmacists; photos and personal data open for the management only (owner's decision, 2026-12-29).
import { getSession, logoutAll, logAct } from "./auth.js";
import { STORE, roles } from "./licences-core.js";
import { DOCS, FIELDS, MONTHS, BRANCHES, docName, valid, today, greg, hijri, HMONTHS, toH, fromH, state, label, alerts, counts, alertHtml, withBranches, personal, merge } from "./licences-calc.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let tt; const toast = m => { const el = $("toast"); el.textContent = m; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("on"), 4500); };
const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  page: svg('<path d="M5 8h14M5 13h14M5 18h9"/>'), lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  cam: svg('<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/>'),
  shop: svg('<path d="M4 21V9l8-5 8 5v12zM12 10v6M9 13h6"/>'), man: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.400 3.600-7 8-7s8 2.600 8 7"/>'),
};
const CLS = { out: "x", soon: "r", ok: "o", none: "z" }, red = s => ["out", "soon"].includes(state(s));
const tag = s => `<span class="tag ${CLS[state(s)]}">${label(s)}</span>`;
const MSG = e => e && e.code === "permission-denied" ? "الحساب ده مش مسموح له بالخطوة دي. حدّث الصفحة وجرّب تاني." : "ما اتحفظش. اتأكد من الإنترنت وجرّب تاني.";

let S = null, R = null, ROWS = [], BLOB = null, BUSY = false;
const go = (...a) => { location.hash = a.map(encodeURIComponent).join("/"); };
const route = () => location.hash.slice(1).split("/").map(x => { try { return decodeURIComponent(x); } catch (e) { return ""; } });
const rec = id => ROWS.find(r => r.id === id);
const put = r => { const i = ROWS.findIndex(x => x.id === r.id); i < 0 ? ROWS.push(r) : ROWS[i] = { ...ROWS[i], ...r, isNew: false }; };
// where «رجوع» goes from each view
const up = ([v, id]) => v === "ph" || v === "br" ? [""] : v === "file" ? (R.mgr ? [""] : ["ph"]) : v === "add" ? (R.mgr ? [""] : ["ph"]) : v === "data" ? ["file", id] : v === "paper" ? (rec(id) && rec(id).k === "ph" ? ["file", id] : ["br", id]) : null;

function render() {
  const r = route(), [v, id, key] = r, x = rec(id); BLOB = null; closeView();
  const head = (t, s) => { $("ttl").textContent = t; $("sub").textContent = s || "ايزي براند"; };
  if (v === "br" && x && x.k === "br") { head("أوراق وتراخيص الصيدلية", "فرع " + x.br); return papersView(x); }
  if (v === "ph" && R.br) { head("أوراق وتراخيص الصيدلي", "فرع " + R.br); return listView(); }
  if (v === "file" && x && x.k === "ph") { head(x.name, "فرع " + x.br); return papersView(x); }
  if (v === "add" && R.edit) { head("صيدلي جديد", R.br ? "فرع " + R.br : ""); return formView(null); }
  if (v === "data" && x && x.k === "ph" && R.edit) { head("البيانات الشخصية", x.name); return formView(x); }
  if (v === "paper" && x && R.edit && docName(x.k, key)) { head(docName(x.k, key), x.k === "br" ? "فرع " + x.br : x.name); return paperView(x, key); }
  head("أوراق وتراخيص", R.br ? "فرع " + R.br : "الإدارة"); R.mgr ? mgrView() : homeView();
}
const on = (sel, f) => $("body").querySelectorAll(sel).forEach(b => b.onclick = () => f(b.dataset));
const alertBox = () => { const l = alerts(ROWS); return l.length ? `<div class="al">${alertHtml(l, esc, 12)}</div>` : ""; };

// ---------- the branch ----------
function homeView() {
  const door = (to, ic, t, s, k) => { const n = alerts(ROWS.filter(r => r.k === k)).length; return `<button class="card door" type="button" data-to="${to}"><i>${ic}</i><span class="m">${t}<small>${s}</small></span>${n ? `<span class="tag x">${n} للتجديد</span>` : ""}</button>`; };
  $("body").innerHTML = alertBox() + door("br", I.shop, "أوراق وتراخيص الصيدلية", "الصحة، البلدية، الدفاع المدني، الطفايات", "br") + door("ph", I.man, "أوراق وتراخيص الصيدلي", "ملف لكل صيدلي في الفرع", "ph");
  on("[data-to]", d => d.to === "br" ? go("br", R.br) : go("ph"));
}
function listView() {
  const l = ROWS.filter(r => r.k === "ph" && !r.off).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  $("body").innerHTML = `<button class="btn pri wide" type="button" data-add="1">+ إضافة صيدلي</button>` + (l.map(r => {
    const a = alerts([r]), no = DOCS.ph.filter(([k]) => !r.d[k]).length;
    return `<button class="card door" type="button" data-id="${esc(r.id)}"><i>${I.man}</i><span class="m">${esc(r.name)}<small>${a.length ? esc(a[0].name) + ": " + label(a[0].date) : no ? "ناقص " + (no === 1 ? "ورقة" : no === 2 ? "ورقتين" : no + " أوراق") : "كل أوراقه سارية"}</small></span>${a.length ? `<span class="tag x">${a.length} للتجديد</span>` : no ? "" : '<span class="tag o">✓</span>'}</button>`;
  }).join("") || '<div class="card empty">لسه مفيش صيادلة متسجلين في الفرع.</div>');
  on("[data-add]", () => go("add")); on("[data-id]", d => go("file", d.id));
}

// ---------- the papers of a pharmacy or a pharmacist ----------
function papersView(x) {
  const open = R.mgr || x.k === "br";   // a branch never opens a pharmacist's photo again
  $("body").innerHTML = DOCS[x.k].map(([k, n, ph]) => {
    const d = x.d[k], p = x.p[k];
    const pic = !ph ? "" : p && open ? `<button class="pp" type="button" data-see="${k}" aria-label="افتح صورة ${n}">${I.page}</button>` : `<div class="pp ${p ? "" : "e"}">${p ? I.lock : I.cam}</div>`;
    return `<div class="card ${red(d) ? "red" : ""}"><div class="it">${pic}<div class="m"><div class="n">${n}</div>${d ? `<div class="small">ينتهي ${greg(d)}</div><div class="small">${hijri(d)}</div>` : ""}${tag(d)}${d && ph && !p ? ' <span class="tag z">من غير صورة</span>' : ""}</div>
      <div style="display:grid;gap:6px">${R.edit ? `<button class="btn ${!d || red(d) ? "pri" : "sec"}" type="button" data-new="${k}">${d ? "تجديد" : "إضافة"}</button>` : ""}${R.mgr && d ? `<button class="btn sec" type="button" data-old="${k}">السجل</button>` : ""}</div></div></div>`;
  }).join("") + (x.k === "ph" ? `<div class="card" id="pd"><div class="n">البيانات الشخصية</div>${R.mgr ? '<div class="small">جارٍ التحميل…</div>' : `<div class="small" style="margin-bottom:8px">الجوال، جوال أبشر، تاريخ الميلاد، الإيميل، الآيبان. بعد الحفظ تفتحها الإدارة بس، هي وصور الأوراق.</div><button class="btn sec" type="button" data-pd="1">إضافة أو تصحيح بيان</button>`}</div>` : '<div class="small">الضغط على الصورة يفتحها كبيرة.</div>')
    + (x.k === "ph" && R.mgr && R.edit ? `<div class="card"><div class="n" style="margin-bottom:8px">إدارة الملف</div><label class="f">الاسم<input id="m_n" maxlength="80" value="${esc(x.name)}"></label><label class="f">الفرع<select id="m_b">${[...new Set([...BRANCHES, x.br])].map(b => `<option ${b === x.br ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></label>
      <div class="two"><button class="btn pri" type="button" data-mv="1">حفظ الاسم والفرع</button><button class="btn ${x.off ? "ok" : "bad"}" type="button" data-off="1">${x.off ? "رجّع الملف للعمل" : "أوقف الملف (ترك العمل)"}</button></div><div class="small" style="margin-top:8px">الملف الموقوف بيختفي من الفرع ومن الإنذارات، وبيفضل محفوظ هنا.</div></div>` : "");
  on("[data-new]", d => go("paper", x.id, d.new)); on("[data-pd]", () => go("data", x.id));
  on("[data-see]", d => see(x, d.see)); on("[data-old]", d => see(x, d.old, true));
  on("[data-mv]", async () => { const name = $("m_n").value.trim().replace(/\s+/g, " "); if (name.length < 3) return toast("اكتب اسم الصيدلي."); await change(x, { name, br: $("m_b").value }, "اتحفظ."); });
  on("[data-off]", () => change(x, { off: !x.off }, x.off ? "الملف رجع للعمل." : "الملف اتوقف."));
  if (x.k === "ph" && R.mgr) personalView(x);
}
async function change(x, ch, ok) {
  if (BUSY) return; BUSY = true;
  try { await STORE.change(x, ch); Object.assign(x, ch); toast(ok); render(); } catch (e) { toast(MSG(e)); } finally { BUSY = false; }
}
async function personalView(x) {
  let m; try { m = merge(await STORE.data(x)); } catch (e) { if ($("pd")) $("pd").innerHTML = '<div class="n">البيانات الشخصية</div><div class="small">تعذّر تحميلها. حدّث الصفحة.</div>'; return; }
  if (!$("pd") || route()[1] !== x.id) return;   // moved to another view meanwhile
  const show = (k, v) => k === "dob" ? esc(`${greg(v)} م · ${hijri(v)}`) : `<span class="num">${esc(k === "iban" ? v.replace(/(.{4})/g, "$1 ").trim() : v)}</span>`;
  const when = a => a > 1 ? new Date(a).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" }) : "";
  $("pd").innerHTML = `<div class="n" style="margin-bottom:8px">البيانات الشخصية</div><div class="kv">${FIELDS.map(([k, n]) => `<span>${n}</span><span>${m[k] ? show(k, m[k][0].v) + (m[k].length > 1 ? m[k].slice(1).map((o, i) => `<div class="small">اتغيّر ${when(m[k][i].at)} من ${esc(m[k][i].who)}، وكان ${show(k, o.v)}</div>`).join("") : "") : '<span class="tag z">لسه ما اتسجلش</span>'}</span>`).join("")}</div>${R.edit ? '<button class="btn sec" type="button" id="pd_e" style="margin-top:10px">إضافة أو تصحيح بيان</button>' : ""}`;
  if ($("pd_e")) $("pd_e").onclick = () => go("data", x.id);
  logAct("فتح ملف صيدلي: " + x.name);
}

// ---------- looking at a photo (or, for the management, every saved copy of the paper) ----------
let URLS = [];
function closeView() { URLS.forEach(u => u.startsWith("blob:") && URL.revokeObjectURL(u)); URLS = []; $("view").hidden = true; $("view").innerHTML = ""; }
async function see(x, k, all) {
  closeView(); const here = location.hash;
  $("view").innerHTML = `<div class="top2"><b>${esc(docName(x.k, k))} · ${esc(x.k === "br" ? "فرع " + x.br : x.name)}</b><button class="btn sec" type="button" id="v_x">إغلاق</button></div><div class="im">جارٍ التحميل…</div>`;
  $("view").hidden = false; $("v_x").onclick = closeView; $("v_x").focus();
  const box = $("view").querySelector(".im");
  try {
    const l = all ? await STORE.history(x, k) : [{ date: x.d[k], url: await STORE.photo(x.p[k]) }]; l.forEach(o => o.url && URLS.push(o.url));
    if (!box.isConnected || here !== location.hash) { l.forEach(o => o.url && o.url.startsWith("blob:") && URL.revokeObjectURL(o.url)); return; }
    box.innerHTML = l.map(o => `<div style="text-align:center"><div style="margin-bottom:6px">ينتهي ${greg(o.date)}${o.at ? ` · اتسجل ${new Date(o.at).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" })} من ${esc(o.who)}` : ""}</div>${o.url ? `<img alt="صورة ${esc(docName(x.k, k))}" src="${o.url}">` : '<span class="tag z">من غير صورة</span>'}</div>`).join("") || "مفيش نسخ محفوظة.";
  } catch (e) { box.textContent = "تعذّر فتح الصورة. اتأكد من الإنترنت وجرّب تاني."; }
}

// ---------- date: day, month, year in the calendar written on the paper (Gregorian or Hijri); dateVal() is always Gregorian ----------
const Y = +today().slice(0, 4);
let CAL = "g", RANGE = [Y, Y];   // the calendar stays as he chose it for the next date
const dateHtml = (from, to) => { RANGE = [from, to]; return `<div class="cal" role="group" aria-label="نوع التاريخ"><button type="button" data-cal="g">ميلادي</button><button type="button" data-cal="h">هجري</button></div><div class="dt"><select id="d_d" aria-label="اليوم"></select><select id="d_m" aria-label="الشهر"></select><select id="d_y" aria-label="السنة"></select></div><div class="hj" id="d_h" aria-live="polite"></div>`; };
const p2 = n => String(n).padStart(2, "0"), parts = () => ["d_y", "d_m", "d_d"].map(i => +$(i).value);
const dateVal = () => { const [y, m, d] = parts(); if (!y || !m || !d) return ""; const s = CAL === "h" ? fromH(y, m, d) : `${y}-${p2(m)}-${p2(d)}`; return valid(s) ? s : ""; };
function fillDate([y, m, d]) {
  const op = (n, t, s) => `<option value="${n}" ${n === s ? "selected" : ""}>${t}</option>`, h = CAL === "h", [a, b] = h ? RANGE.map((g, i) => toH(`${g}-${(RANGE[0] < RANGE[1]) === !i ? "01-01" : "12-31"}`)[0]) : RANGE, ys = [];
  for (let i = a; a < b ? i <= b : i >= b; a < b ? i++ : i--) ys.push(i);
  $("d_d").innerHTML = '<option value="">اليوم</option>' + Array.from({ length: h ? 30 : 31 }, (_, i) => op(i + 1, i + 1, d)).join("");
  $("d_m").innerHTML = '<option value="">الشهر</option>' + (h ? HMONTHS : MONTHS).map((n, i) => op(i + 1, h ? `${i + 1} - ${n}` : n, m)).join("");
  $("d_y").innerHTML = '<option value="">السنة</option>' + ys.map(n => op(n, n + (h ? " هـ" : ""), y)).join("");
  $("body").querySelectorAll("[data-cal]").forEach(x => x.setAttribute("aria-pressed", x.dataset.cal === CAL));
  const full = parts().every(Boolean), v = dateVal(); $("d_h").textContent = !full ? "" : v ? "يوافق " + (h ? greg(v) + " م" : hijri(v)) : h ? "الشهر ده 29 يوم بس، راجع اليوم." : "التاريخ ده مش موجود، راجع اليوم والشهر.";
}
const wireDate = () => {
  ["d_d", "d_m", "d_y"].forEach(i => $(i).onchange = () => fillDate(parts()));
  on("[data-cal]", ({ cal }) => { if (cal === CAL) return; const v = dateVal(); CAL = cal; fillDate(!v ? [0, 0, 0] : cal === "h" ? toH(v) : v.split("-").map(Number)); });
  fillDate([0, 0, 0]);
};

// ---------- adding or renewing a paper ----------
// drawn again on a canvas, so no location or phone data goes with it; small enough for one document and still readable
async function shrink(file) {
  const im = await createImageBitmap(file, { imageOrientation: "from-image" });
  for (const side of [1800, 1500, 1200]) {
    const k = Math.min(1, side / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    for (const q of [.85, .7, .55]) { const b = await new Promise(r => c.toBlob(r, "image/jpeg", q)); if (b && b.size <= 600000) return b; }
  }
  throw new Error("size");
}
function paperView(x, key) {
  const ph = DOCS[x.k].find(d => d[0] === key)[2], had = !!x.p[key], phone = matchMedia("(pointer:coarse)").matches;
  $("body").innerHTML = `<div style="max-width:520px;margin:auto">${ph ? `<div class="card prev" id="pv"><div>صورة الورقة كاملة وواضحة، في إضاءة كويسة${phone ? "" : "<br>للتصوير بالكاميرا افتح البرنامج من الجوال"}</div></div>
    <div class="two" style="margin-bottom:12px">${phone ? '<button class="btn pri" type="button" id="b_c">صوّر بالكاميرا</button>' : ""}<button class="btn ${phone ? "sec" : "pri"}" type="button" id="b_f">اختار صورة من الجهاز</button></div>
    <input type="file" id="f_c" accept="image/*" capture="environment" hidden><input type="file" id="f_f" accept="image/*" hidden>` : ""}
    <div class="dt-l">تاريخ الانتهاء، زي ما هو مكتوب على الورقة</div>${dateHtml(Y - 1, Y + 12)}
    <button class="btn pri wide" type="button" id="sv">حفظ</button></div>`;
  wireDate();
  if (ph) {
    for (const [b, f] of [["b_c", "f_c"], ["b_f", "f_f"]]) { if ($(b)) $(b).onclick = () => $(f).click(); $(f).onchange = async e => {
      const file = e.target.files[0]; e.target.value = ""; if (!file) return; const box = $("pv");
      try { const o = await shrink(file); if (!box.isConnected) return; BLOB = o; const u = URL.createObjectURL(BLOB), im = new Image(); im.alt = "الصورة المختارة"; im.onload = () => URL.revokeObjectURL(u); im.src = u; box.replaceChildren(im); }
      catch (err) { toast("تعذّر فتح الصورة. اختار صورة (مش ملف PDF) وجرّب تاني."); }
    }; }
  }
  $("sv").onclick = async () => {
    const date = dateVal(); if (BUSY) return;
    if (ph && !BLOB && !had) return toast("صوّر الورقة الأول.");
    if (!valid(date)) return toast("اختار تاريخ الانتهاء: اليوم والشهر والسنة.");
    // the photo proves the date: without a new one this only corrects the date of the saved photo
    if (ph && !BLOB && !confirmTwice("sv", "من غير صورة جديدة: صحّح التاريخ بس")) return;
    BUSY = true; $("sv").disabled = true; $("sv").textContent = "جارٍ الحفظ…";
    try { put(await STORE.savePaper(x, key, date, BLOB, who())); toast(red(date) ? "اتحفظ، والتاريخ ده لسه محتاج تجديد." : "اتحفظ."); location.replace("#" + up(route()).map(encodeURIComponent).join("/")); }
    catch (e) { toast(MSG(e)); if ($("sv")) { $("sv").disabled = false; $("sv").textContent = "حفظ"; } }
    finally { BUSY = false; }
  };
}
const confirmTwice = (id, t) => { const b = $(id); if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = t; return false; };
const who = () => String(S.name || "").slice(0, 80);

// ---------- a new pharmacist, or more personal data for one ----------
function formView(x) {
  const inp = (k, n, a = "") => `<label class="f">${n}<input id="i_${k}" autocomplete="off" ${a}></label>`;
  $("body").innerHTML = `<div style="max-width:520px;margin:auto"><div class="card">${x ? '<div class="small" style="margin-bottom:10px">اكتب البيان اللي عايز تضيفه أو تصححه بس، وسيب الباقي فاضي.</div>' : inp("name", "الاسم", 'maxlength="80"') + (R.mgr ? `<label class="f">الفرع<select id="i_br">${BRANCHES.map(b => `<option>${b}</option>`).join("")}</select></label>` : "")}
    ${inp("mob", "رقم الجوال", 'class="ltr" inputmode="tel" maxlength="20" placeholder="05XXXXXXXX"')}${inp("abs", "رقم جوال أبشر", 'class="ltr" inputmode="tel" maxlength="20" placeholder="05XXXXXXXX"')}
    <div class="dt-l">تاريخ الميلاد</div>${dateHtml(Y - 18, Y - 80)}
    ${inp("mail", "الإيميل الشخصي", 'class="ltr" type="email" maxlength="120" placeholder="name@example.com"')}${inp("iban", "رقم الآيبان", 'class="ltr" maxlength="40" placeholder="SA…"')}</div>
    <button class="btn pri wide" type="button" id="sv">${x ? "حفظ" : "حفظ وافتح ملفه"}</button><div class="small">بعد الحفظ البيانات دي تفتحها الإدارة بس.</div></div>`;
  wireDate();
  $("sv").onclick = async () => {
    if (BUSY) return;
    const name = x ? x.name : $("i_name").value.trim().replace(/\s+/g, " "); if (name.length < 3) return toast("اكتب اسم الصيدلي.");
    if (!dateVal() && parts().some(Boolean)) return toast("راجع تاريخ الميلاد: اليوم والشهر والسنة.");
    const f = { dob: dateVal() }; for (const k of ["mob", "abs", "mail", "iban"]) f[k] = $("i_" + k).value;
    const { data, error } = personal(f); if (error) return toast(error);
    if (x ? !Object.keys(data).length : !data.mob) return toast(x ? "اكتب بيان واحد على الأقل." : "اكتب رقم الجوال.");
    const br = x ? x.br : R.br || $("i_br").value;
    if (!x && ROWS.some(r => r.k === "ph" && !r.off && r.br === br && r.name === name)) return toast("الاسم ده متسجل في الفرع بالفعل.");
    BUSY = true; $("sv").disabled = true;
    try {
      if (x) await STORE.addData(x, data, who()); else { const n = await STORE.addPh(name, br, data, who()); put(n); x = n; }
      toast("اتحفظ."); location.replace("#file/" + encodeURIComponent(x.id));
    } catch (e) { toast(MSG(e)); if ($("sv")) $("sv").disabled = false; } finally { BUSY = false; }
  };
}

// ---------- the management ----------
function mgrView() {
  const all = withBranches(ROWS), c = counts(all), br = all.filter(r => r.k === "br").sort((a, b) => (BRANCHES.indexOf(a.br) + 99) % 99 - (BRANCHES.indexOf(b.br) + 99) % 99);
  const ph = ROWS.filter(r => r.k === "ph").sort((a, b) => a.br.localeCompare(b.br, "ar") || a.name.localeCompare(b.name, "ar")), live = ph.filter(r => !r.off), off = ph.filter(r => r.off);
  const cell = s => `<td>${tag(s)}${s ? `<span class="small">${greg(s)}</span>` : ""}</td>`;
  const row = (r, v, first) => `<tr>${first}${DOCS[r.k].map(([k]) => cell(r.d[k])).join("")}<td><button class="btn sec" type="button" data-v="${v}" data-id="${esc(r.id)}">افتح</button></td></tr>`;
  $("body").innerHTML = alertBox() + `<div class="kp">${[["منتهي", c.out, "#b3261e"], ["باقي له شهر أو أقل", c.soon, "#b3261e"], ["ساري", c.ok, "var(--ok)"], ["لسه ما اتسجلش", c.none, "var(--mute)"]].map(([n, v, col]) => `<div class="k"><b style="color:${col}">${v}</b><span class="small">${n}</span></div>`).join("")}</div>
    <h2>تراخيص الصيدليات <button class="btn sec" type="button" data-xl="1">Excel</button></h2><div class="card tw"><table><thead><tr><th>الفرع</th>${DOCS.br.map(d => `<th>${d[1]}</th>`).join("")}<th></th></tr></thead><tbody>${br.map(r => row(r, "br", `<td><b>${esc(r.br)}</b></td>`)).join("")}</tbody></table></div>
    <h2>تراخيص الصيادلة ${R.edit ? '<button class="btn sec" type="button" data-add="1">+ إضافة صيدلي</button>' : ""}</h2>${live.length ? `<div class="card tw"><table><thead><tr><th>الصيدلي</th><th>الفرع</th>${DOCS.ph.map(d => `<th>${d[1]}</th>`).join("")}<th></th></tr></thead><tbody>${live.map(r => row(r, "file", `<td><b>${esc(r.name)}</b></td><td>${esc(r.br)}</td>`)).join("")}</tbody></table></div>` : '<div class="card empty">لسه مفيش صيادلة متسجلين.</div>'}
    ${off.length ? `<h2>ملفات موقوفة</h2>${off.map(r => `<button class="card door" type="button" data-v="file" data-id="${esc(r.id)}"><i>${I.man}</i><span class="m">${esc(r.name)}<small>${esc(r.br)}</small></span></button>`).join("")}` : ""}`;
  on("[data-id]", d => go(d.v, d.id)); on("[data-add]", () => go("add")); on("[data-xl]", excel);
}
let XP; const xlsx = () => XP ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => { XP = null; no(new Error("load")); }; document.head.append(s); });
async function excel() {   // names and dates only, never the personal data
  let X; try { X = await xlsx(); } catch (e) { return toast("تعذّر تحميل أداة Excel. اتأكد من الإنترنت."); }
  const all = withBranches(ROWS).filter(r => !r.off), wb = X.utils.book_new();
  for (const [k, n, first] of [["br", "الصيدليات", ["الفرع"]], ["ph", "الصيادلة", ["الصيدلي", "الفرع"]]]) {
    const ws = X.utils.aoa_to_sheet([[...first, ...DOCS[k].flatMap(d => [d[1], "الحالة"])], ...all.filter(r => r.k === k).map(r => [...(k === "br" ? [r.br] : [r.name, r.br]), ...DOCS[k].flatMap(([key]) => [r.d[key] || "", label(r.d[key])])])]);
    ws["!cols"] = Array(10).fill({ wch: 20 }); X.utils.book_append_sheet(wb, ws, n);
  }
  wb.Workbook = { Views: [{ RTL: true }] }; X.writeFile(wb, `أوراق-وتراخيص-${today()}.xlsx`);
}

// ---------- start ----------
$("out").onclick = async () => { await logoutAll(); location.href = $("home").href; };
$("bk").onclick = () => { if (!$("view").hidden) return closeView(); const u = R && up(route()); u ? go(...u) : window.EB_BACK(); };
addEventListener("keydown", e => { if (e.key === "Escape") closeView(); });
(async () => {
  try {
    S = await getSession();
    if (!S) { location.href = window.EB_FAST ? EB_FAST.loginUrl() : "./"; return; }
    R = roles(S); if (!R.any) { $("body").innerHTML = '<div class="card empty">الشاشة دي مش مفتوحة لحسابك. راجع الإدارة.</div>'; return; }
    dispatchEvent(new Event("eb-session"));
    ROWS = (await STORE.list(R)).map(r => ({ ...r, d: r.d || {}, p: r.p || {} }));
    // the pharmacy's own record is there from the start: nothing to create
    const known = withBranches(ROWS); if (R.mgr) ROWS = known; else if (!ROWS.some(r => r.k === "br")) ROWS.push({ id: R.br, k: "br", br: R.br, name: R.br, d: {}, p: {}, isNew: true });
    addEventListener("hashchange", () => { render(); scrollTo(0, 0); }); render();
  } catch (e) { console.warn("licences", e && e.code || e); $("body").innerHTML = '<div class="card empty">تعذّر تحميل البيانات. اتأكد من الإنترنت وحدّث الصفحة.</div>'; }
})();
