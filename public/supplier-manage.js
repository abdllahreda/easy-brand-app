// «إدارة التعريفات» (owner, 2026-12-27): the owner adds, renames and deletes supplier types and payment terms, and puts many suppliers in one at once. Opened from suppliers.html.
// manager(dialog, C): C = { L suppliers (see suppliers.html), KIND() types now, terms() payment terms now, used() the suppliers in use, can may edit, save(parts, log text) }
// A definition that has suppliers is deleted only together with moving them, in one save, so no supplier is ever left on a deleted one.
import { MAXDAYS, RET, defName, isTerm, kindOf } from "./supplier-def.js";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nrm = t => String(t).toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const count = n => n === 1 ? "مورد واحد" : n === 2 ? "موردين" : n >= 3 && n <= 10 ? `${n} موردين` : `${n} مورد`;
const MAX = 60;      // suppliers drawn at once; the search finds the rest

export function manager(dlg, C) {
  const $ = q => dlg.querySelector(q);
  // the two kinds of definition with one shape: val = where a supplier keeps it, key = the part of the saved document
  const G = {
    type: { val: s => s.type, key: "type", all: () => Object.entries(C.KIND()).map(([id, x]) => ({ id, n: x.n, note: RET[x.ret], ret: x.ret, name: true, del: id !== "w" })) },
    pay: { val: s => String(s.st), key: "map", all: () => ["0", ...C.terms(), "ت", "م"].map(id => ({ id, n: defName(id), note: "", del: kindOf(id) === "term" })) },
  };
  const has = (g, id) => C.L.filter(s => G[g].val(s) === id);
  const targets = (g, not) => [...G[g].all().filter(x => x.id !== not), ...(g === "pay" ? [{ id: "", n: defName("") }] : [])];
  const select = (id, g, not, on) => `<select id="${id}">${targets(g, not).map(x => `<option value="${esc(x.id)}" ${x.id === on ? "selected" : ""}>${esc(x.n)}</option>`).join("")}</select>`;
  const fail = m => { $(".err").textContent = m; };
  async function run(b, parts, text) {
    b.disabled = true;
    try { await C.save(parts, text); list(); } catch (e) { b.disabled = false; fail("تعذّر الحفظ. تأكد من الإنترنت وحاول مرة أخرى."); }
  }

  function list() {
    const rows = g => G[g].all().map(x => `<div class="mg"><div><b>${esc(x.n)}</b> <span class="small mute">${count(has(g, x.id).length)}${x.note ? " · " + esc(x.note) : ""}</span></div><button type="button" class="btn sec" data-g="${g}" data-id="${esc(x.id)}" aria-label="${C.can ? "تعديل" : "عرض"} ${esc(x.n)}">${C.can ? "تعديل" : "عرض"}</button></div>`).join("");
    dlg.innerHTML = `<h2>إدارة التعريفات</h2>
     <h3>أنواع الموردين</h3>${rows("type")}${C.can ? '<button type="button" class="btn sec" data-new="type" style="margin-top:10px">+ نوع جديد</button>' : ""}
     <h3>طرق السداد</h3>${rows("pay")}${C.can ? '<button type="button" class="btn sec" data-new="pay" style="margin-top:10px">+ مدة سداد جديدة</button>' : ""}
     <div class="row" style="margin-top:16px"><button type="button" class="btn sec" id="mx">إغلاق</button></div>`;
    dlg.querySelectorAll("[data-id]").forEach(b => b.onclick = () => edit(b.dataset.g, b.dataset.id));
    dlg.querySelectorAll("[data-new]").forEach(b => b.onclick = () => edit(b.dataset.new, null));
    $("#mx").onclick = () => dlg.close(); dlg.scrollTop = 0;
  }

  function edit(g, id) {
    const x = id == null ? { n: "", ret: "talk", name: g === "type", del: false } : G[g].all().find(y => y.id === id), mine = new Set(id == null ? [] : has(g, id).map(s => s.id)), on = new Set(mine);
    const live = new Set(C.used().map(s => s.id)), pool = [...C.L].sort((a, b) => mine.has(b.id) - mine.has(a.id));      // his own first, then by the order of the screen
    dlg.innerHTML = `<h2>${id == null ? (g === "type" ? "نوع جديد" : "مدة سداد جديدة") : esc(x.n)}</h2><fieldset style="border:0;padding:0;margin:0" ${C.can ? "" : "disabled"}>
     ${x.name ? `<label class="fld">اسم النوع<input id="mn" maxlength="40" value="${esc(x.n)}" placeholder="مثال: وكيل حصري"></label>
      <label class="fld">المرتجع<select id="mr">${Object.entries(RET).map(([k, l]) => `<option value="${k}" ${k === x.ret ? "selected" : ""}>${l}</option>`).join("")}</select></label><div class="small mute" style="margin-top:4px">بيحدد المقترح في حصر الرواكد.</div>`
      : id == null ? `<label class="fld">المدة بالأيام<input id="md" type="number" inputmode="numeric" min="1" max="${MAXDAYS}"></label>` : ""}
     <h3>الموردين <span class="small mute" id="mc"></span></h3><label class="fld">ابحث وعلّم على الموردين<input type="search" id="mq" placeholder="اكتب جزءًا من اسم المورد"></label>
     <div class="pick" id="mp"></div><div id="mv"></div></fieldset>
     <div class="err" role="alert"></div>
     <div class="row" style="margin-top:14px">${C.can ? '<button type="button" class="btn pri" id="ms">حفظ</button>' : ""}<button type="button" class="btn sec" id="mb">رجوع</button>${C.can && x.del && id != null ? '<button type="button" class="del" id="mdel" style="margin-inline-start:auto">إلغاء التعريف</button>' : ""}</div>`;
    let to = g === "pay" ? "" : id === "w" ? targets(g, id)[0]?.id : "w";
    const marks = () => {
      $("#mc").textContent = `(${on.size})`; const off = [...mine].filter(i => !on.has(i)).length;
      $("#mv").innerHTML = off ? `<label class="fld">${count(off)} هيتشالوا من هنا وينقلوا على${select("mt", g, id, to)}</label>` : "";
      if (off) $("#mt").onchange = e => { to = e.target.value; };
    };
    const draw = () => {
      const w = nrm($("#mq").value).split(" ").filter(Boolean), a = pool.filter(s => w.length ? w.every(t => nrm(s.name).includes(t)) : mine.has(s.id) || on.has(s.id) || live.has(s.id));
      $("#mp").innerHTML = a.slice(0, Math.max(MAX, w.length ? 0 : mine.size)).map(s => `<label><input type="checkbox" value="${esc(s.id)}" ${on.has(s.id) ? "checked" : ""}><span>${esc(s.name)}${s.twin ? ` <small class="mute num">رقم ${esc(s.id)}</small>` : ""}</span><small class="mute">${esc(g === "type" ? C.KIND()[s.type].n : defName(s.st))}</small></label>`).join("") + (a.length > MAX ? '<div class="small mute" style="padding:8px 12px">فيه موردين تانيين. اكتب جزءًا من الاسم علشان توصل لهم.</div>' : "") || '<div class="empty">مفيش مورد مطابق.</div>';
      $("#mp").querySelectorAll("input").forEach(i => i.onchange = () => { i.checked ? on.add(i.value) : on.delete(i.value); marks(); });
    };
    draw(); marks(); $("#mq").oninput = draw; $("fieldset").oninput = () => fail(""); $("#mb").onclick = list; dlg.scrollTop = 0;
    if ($("#mdel")) $("#mdel").onclick = () => remove(g, x);
    if ($("#ms")) $("#ms").onclick = () => {
      const parts = { [G[g].key]: {} }; let key = id, name = x.n;
      if (x.name) {
        name = $("#mn").value.replace(/\s+/g, " ").trim(); const ret = $("#mr").value;
        if (!name) return fail("اكتب اسم النوع.");
        if ([...G.type.all(), ...G.pay.all()].some(y => !(id != null && y.id === id) && nrm(y.n) === nrm(name))) return fail("فيه تعريف بنفس الاسم ده.");
        if (id == null) key = "t" + Date.now().toString(36);
        if (id == null || name !== x.n || ret !== x.ret) parts.defs = { [key]: { n: name, ret } };
      } else if (id == null) {
        const d = $("#md").value.trim(); key = isTerm(d) ? String(+d) : "";
        if (!(+key >= 1 && +key <= MAXDAYS)) return fail(`اكتب المدة بالأيام، من 1 لحد ${MAXDAYS}.`);
        if (C.terms().includes(key)) return fail("المدة دي موجودة. ارجع واختار «تعديل» جنبها.");
        name = defName(key); parts.terms = { [key]: 1 };
      }
      for (const i of on) if (!mine.has(i)) parts[G[g].key][i] = key;
      for (const i of mine) if (!on.has(i)) parts[G[g].key][i] = to;
      const moved = Object.keys(parts[G[g].key]).length;
      if (!moved && !parts.defs && !parts.terms) return list();
      run($("#ms"), parts, `${id == null ? "أضاف تعريف موردين" : "عدّل تعريف الموردين"} «${name}»${moved ? ` ونقل ${count(moved)}` : ""}`);
    };
  }

  function remove(g, x) {
    const a = has(g, x.id);
    dlg.innerHTML = `<h2>إلغاء «${esc(x.n)}»</h2>${a.length ? `<p>فيه ${count(a.length)} على التعريف ده، ولازم ينقلوا على تعريف تاني قبل ما يتلغي.</p><label class="fld">انقلهم على${select("mt", g, x.id, g === "pay" ? "" : "w")}</label>` : "<p>مفيش موردين على التعريف ده. هيختفي من كل القوايم.</p>"}
     <div class="err" role="alert"></div><div class="row" style="margin-top:14px"><button type="button" class="btn pri" id="mk" style="background:var(--bad)">${a.length ? "انقلهم والغي التعريف" : "إلغاء التعريف"}</button><button type="button" class="btn sec" id="mb">رجوع</button></div>`;
    $("#mb").onclick = () => edit(g, x.id);
    $("#mk").onclick = () => {
      const to = a.length ? $("#mt").value : "", parts = { [G[g].key]: Object.fromEntries(a.map(s => [s.id, to])), ...(g === "type" ? { defs: { [x.id]: 0 } } : { terms: { [x.id]: 0 } }) };
      run($("#mk"), parts, `ألغى تعريف الموردين «${x.n}»${a.length ? ` ونقل ${count(a.length)} على «${targets(g, x.id).find(y => y.id === to).n}»` : ""}`);
    };
  }

  list(); dlg.showModal();
}
