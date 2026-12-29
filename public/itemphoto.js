// «صوّر الأصناف» (itemphoto.html, owner's request 2026-12-29).
// A pharmacist photographs the box of an item that has no photo yet; the barcode proves it is that item; the owner (or a
// user with «ph_rev») approves it or asks for another one. The rules of the lists are in itemphoto-calc.js.
// Firestore: item_ph/{ItemCode} = who, when, status (no picture, so the lists are cheap to read);
//            item_ph_img/{ItemCode} = the picture itself (Bytes), read only by its reviewer, one by one;
//            item_ph_cfg/have = the codes that already have a photo from elsewhere (never in the repository, which is public).
// The management PC (tools/phshot.mjs) cuts the background out of each new photo: dash/phc_<HMAC>, encrypted with the key of the item photos
// (D.ph.k). It also suggests the best of the three
// shots. The reviewer approves ONE picture: `note` of an approved photo is "cut" or "orig", and ".1" / ".2" after it for the second / third shot. The PC then publishes it (see photo.js).
// The picture is drawn again on a canvas before sending, so no location or phone data goes with it.
import { getSession, logoutAll, logAct } from "./auth.js";
import { auth, db } from "./common.js";
import { onSnapshot, collection, query, where, doc, getDoc, writeBatch, setDoc, serverTimestamp, Timestamp, Bytes } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { rowsFor, summary, quality, cropOf, codesOf, haveOf, MED } from "./itemphoto-calc.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fm = v => Math.round(v || 0).toLocaleString("en-US");
const nrm = t => String(t ?? "").toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const day = ms => ms ? new Date(ms).toLocaleDateString("en-GB") : "";
let tt; const toast = m => { const el = $("toast"); el.textContent = m; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("on"), 4000); };
const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/></svg>';
const WHY = ["الصورة مهزوزة", "العلبة مش باينة كلها", "الصنف أو الحجم غلط", "الإضاءة ضعيفة"];
const SIZE = 600, MAX = 150000;

// ---------- storage ----------
const DEMO = !!window.EB_DEMO, DK = "eb_demo_ph";
const dLoad = () => { try { return JSON.parse(localStorage.getItem(DK)) || {}; } catch (e) { return {}; } };
const dSave = a => { localStorage.setItem(DK, JSON.stringify(a)); dispatchEvent(new Event("eb_ph")); };
const toUrl = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });
const ms = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : 0);
// only what changed since the last visit is read: every write sets `upd` to the server time and nothing is deleted.
// The copy on the device holds codes and statuses only (no name, no picture).
const CK = "eb_ph_seen";
const STORE = DEMO ? {
  watch(cb) { const go = () => cb(new Map(Object.entries(dLoad()).map(([k, v]) => [k, v]))); addEventListener("eb_ph", go); addEventListener("storage", go); go(); },
  async send(code, m, blob) { const a = dLoad(), c = a[code]; if (c && c.status !== "redo" && !(c.status === "new" && c.by === S.uid)) throw { code: "permission-denied" }; const now = Date.now(); a[code] = { ...m, by: S.uid, at: now, upd: now, status: "new", img: await toUrl(blob) }; dSave(a); },
  async image(code) { return (dLoad()[code] || {}).img || null; },
  async cut(code) { return (dLoad()[code] || {}).cut || null; },
  async review(code, status, note) { const a = dLoad(); Object.assign(a[code], { status, note, upd: Date.now() }); dSave(a); },
  async have() { try { return JSON.parse(localStorage.getItem(DK + "_have")); } catch (e) { return null; } },
  async setHave(codes) { localStorage.setItem(DK + "_have", JSON.stringify(codes)); },
} : {
  watch(cb, onErr) {
    let seen = {}; try { const c = JSON.parse(localStorage.getItem(CK)); if (c && c.v === 1) seen = c.m; } catch (e) {}
    const m = new Map(Object.entries(seen)), last = Math.max(0, ...Object.values(seen).map(x => x.upd || 0));
    const col = collection(db, "item_ph");
    // a minute back: two writes close to each other may arrive in the other order
    onSnapshot(last ? query(col, where("upd", ">", Timestamp.fromMillis(last - 60000))) : col, s => {
      for (const c of s.docChanges()) if (c.type !== "removed") { const d = c.doc.data({ serverTimestamps: "estimate" }); m.set(c.doc.id, { ...d, at: ms(d.at), upd: ms(d.upd) }); }
      if (!s.metadata.hasPendingWrites) try { localStorage.setItem(CK, JSON.stringify({ v: 1, m: Object.fromEntries([...m].map(([k, d]) => [k, { status: d.status, br: d.br, by: d.by, bc: d.bc, note: d.note || "", at: d.at, upd: d.upd }])) })); } catch (e) {}
      cb(m);
    }, onErr);
    if (m.size) cb(m);
  },
  // the two documents are written together or not at all (firestore.rules checks one against the other)
  async send(code, m, blob) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    const b = writeBatch(db), img = Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer()));
    b.set(doc(db, "item_ph", code), { ...m, by: u.uid, at: serverTimestamp(), upd: serverTimestamp(), status: "new" });
    b.set(doc(db, "item_ph_img", code), { img, type: blob.type, by: u.uid, at: serverTimestamp() });
    await b.commit();
  },
  async image(code) { const d = await getDoc(doc(db, "item_ph_img", code)); return d.exists() ? URL.createObjectURL(new Blob([d.data().img.toUint8Array()], { type: d.data().type })) : null; },
  cut: (code, at) => EB_PHOTO.cutOf(code, at),
  async review(code, status, note) { const u = auth.currentUser, b = writeBatch(db); b.update(doc(db, "item_ph", code), { status, note, revBy: u.uid, revAt: serverTimestamp(), upd: serverTimestamp() }); await b.commit(); },
  async have() { const d = await getDoc(doc(db, "item_ph_cfg", "have")); return d.exists() ? d.data().codes : null; },
  async setHave(codes) { await setDoc(doc(db, "item_ph_cfg", "have"), { codes, by: auth.currentUser.uid, at: serverTimestamp() }); },
};

// ---------- ICP item list (the same encrypted inventory data the stock screens read) ----------
const b64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const FS = "https://firestore.googleapis.com/v1/projects/easy-brand-pharmacy/databases/(default)/documents/dash/", KEY = "AIzaSyD96bvj4fblhHn5kb546xepydnPZ5-Kd8s";
async function part(id) { const r = await fetch(EB_URL(FS, id, KEY), { cache: "no-store", headers: await EB_HDR() }); if (!r.ok) throw new Error("HTTP " + r.status); return (await r.json()).fields || {}; }
async function loadItems(keys, uid) {
  if (window.EB_FAST && uid) { try { const c = await EB_FAST.getData(uid, "inv"); if (c && c.data && c.data.items) return c.data; } catch (e) {} }
  const idx = JSON.parse((await part("inv_index")).vault.stringValue);
  for (const pw of keys) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey", "deriveBits"]);
    for (const e of idx.entries) {
      const key = window.EB_FAST ? await EB_FAST.deriveKey(uid, pw, e.s, idx.iter, base)
        : await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(e.s), iterations: idx.iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      try { await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(e.ci) }, key, b64(e.cc)); } catch (x) { continue; }
      const parts = await Promise.all(e.parts.map(id => part(id).then(d => d.part.stringValue)));
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(e.i) }, key, b64(parts.join("")));
      return JSON.parse(await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
    }
  }
  return null;
}

// ---------- state ----------
let D = null; window.EB_PHOTO_DATA = () => D && D.ph;   // for photo.js
let S = null, META = new Map(), HAVE = null, LISTED = null, REV = false, SHOOT = false, ERR = "", IX = new Map();
const UI = { tab: "shoot", br: "", cat: MED, q: "", n: 40, rv: "new", rn: 12 };
const PICK = new Map();  // what he chose for a waiting photo: code|at -> { v: cut / orig, n: shot }
const PIC = new Map();   // pictures already read in this visit: code|upd -> url
const mine = () => S.scope && S.scope !== "all" ? S.scope : UI.br;
const catOk = c => !UI.cat || c === UI.cat;
const rows = br => rowsFor(D, { br, have: HAVE, meta: META, cat: catOk });

function render() {
  if (!D) { $("body").innerHTML = `<div class="card empty">${esc(ERR || "قائمة الأصناف غير متاحة الآن لحسابك.")}</div>`; return; }
  const pend = [...META.values()].filter(m => m.status === "new").length;
  $("tabs").innerHTML = REV && SHOOT ? [["shoot", "التصوير"], ["rev", `مراجعة الصور (${fm(pend)})`]].map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${UI.tab === k}">${l}</button>`).join("") : "";
  $("tabs").querySelectorAll("button").forEach(b => b.onclick = () => { UI.tab = b.dataset.tab; render(); });
  $("body").innerHTML = (ERR ? `<div class="warn">${esc(ERR)}</div>` : "") + (UI.tab === "rev" ? revHtml() : shootHtml());
  UI.tab === "rev" ? bindRev() : bindShoot();
}
// typing in the search keeps its place while statuses arrive
function refresh() {
  const a = document.activeElement, id = a && a.id, p = a && a.selectionStart; render();
  if (id === "f_q" && $(id)) { $(id).focus(); $(id).setSelectionRange(p, p); }
}
const cats = () => [...new Set(D.items.map(x => x[2]).filter(Boolean))];
const catSel = () => `<select id="f_cat" aria-label="الفئة"><option value="">كل الفئات</option>${cats().map(c => `<option ${c === UI.cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`;

// ---------- the pharmacist's list ----------
const listed = (all = rows(mine())) => { const t = nrm(UI.q).split(" ").filter(Boolean); return all.filter(r => r.status !== "ok" && (!t.length || t.every(w => (nrm(r.name) + " " + r.code).includes(w)))); };
function shootHtml() {
  const br = mine(), all = rows(br), s = summary(all), list = listed(all);
  return `<div class="card"><b>${s.all ? `اتصوّر <span class="num">${fm(s.done)}</span> من <span class="num">${fm(s.all)}</span> صنف ${br ? "موجود عندك" : "موجود في الفروع"}` : "كل الأصناف الموجودة ليها صورة"}</b>
    <div class="bar"><i style="width:${s.all ? s.done / s.all * 100 : 100}%"></i></div><div class="small">الأكثر مبيعًا في الأول</div></div>
   ${window.EB_SCAN && EB_SCAN.ok ? '<button class="btn sec wide" type="button" id="f_sc">امسح باركود أي علبة قدامك</button>' : ""}
   <div class="flt"><input id="f_q" value="${esc(UI.q)}" placeholder="ابحث بالاسم أو الكود" autocomplete="off">${catSel()}
    ${S.scope && S.scope !== "all" ? "" : `<select id="f_br" aria-label="الفرع"><option value="">كل الفروع</option>${(D.branches || []).map(b => `<option ${b === UI.br ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`}</div>
   ${list.slice(0, UI.n).map(r => `<div class="card it"><div class="th">${CAM}</div><div class="m"><div class="nm">${esc(r.name)}</div>
     <div class="small">${r.status === "redo" ? `<b style="color:var(--bad)">${esc(r.note || "مطلوب تصويره تاني")}</b>` : `الرصيد <span class="num">${fm(r.st)}</span>`}</div></div>
     ${r.status === "new" ? '<span class="tag w">في المراجعة</span>' : `<button class="btn ${r.status === "redo" ? "bad" : "pri"}" type="button" data-go="${r.i}">${r.status === "redo" ? "صوّر تاني" : "صوّر"}</button>`}</div>`).join("") || '<div class="card empty">مفيش أصناف محتاجة تصوير هنا.</div>'}
   ${list.length > UI.n ? `<button class="btn sec wide" type="button" id="f_more">عرض المزيد (${fm(list.length - UI.n)})</button>` : ""}`;
}
function bindShoot() {
  $("f_q").oninput = e => { UI.q = e.target.value; UI.n = 40; refresh(); };
  $("f_cat").onchange = e => { UI.cat = e.target.value; UI.n = 40; render(); };
  if ($("f_br")) $("f_br").onchange = e => { UI.br = e.target.value; UI.n = 40; render(); };
  if ($("f_more")) $("f_more").onclick = () => { UI.n += 60; render(); };
  document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { QUEUE = true; start(+b.dataset.go); });
  if ($("f_sc")) $("f_sc").onclick = () => EB_SCAN.open(c => {
    const i = byBarcode(c); if (i < 0) return toast("الباركود ده مش مسجّل على أي صنف في السيستم.");
    const x = D.items[i], m = META.get(String(x[0]));
    if (HAVE && HAVE.has(String(x[0])) || (m && m.status === "ok")) return toast("الصنف ده ليه صورة بالفعل: " + x[1]);
    if (m && m.status === "new" && m.by !== S.uid) return toast("الصنف ده اتصوّر ومستني المراجعة: " + x[1]);
    QUEUE = false; camera(i, true);
  });
}
const byBarcode = c => D.items.findIndex(x => EB_SCAN.has(x[3], c));

// ---------- barcode, camera, check, send ----------
let stream = null, QUEUE = false;   // QUEUE: opened from the list, so sending opens its next item (a box scanned by hand goes back to the list)
const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
function close() { stop(); CVS = []; $("shoot").hidden = true; $("shoot").innerHTML = ""; document.body.style.overflow = ""; render(); }
function frame(i, html) {
  const x = D.items[i]; stop();
  $("shoot").innerHTML = `<div class="sh"><div><small>كود <span class="num">${esc(x[0])}</span></small><div class="nm">${esc(x[1])}</div></div><button type="button" id="s_x">رجوع</button></div>${html}`;
  $("shoot").hidden = false; document.body.style.overflow = "hidden"; $("s_x").onclick = close;
}
function start(i, bad = "") {
  const hasBc = !!D.items[i][3], can = window.EB_SCAN && EB_SCAN.ok;
  if (!hasBc || !can) return camera(i, false);
  frame(i, `<div class="sb">${bad ? `<div class="warn">${bad}</div>` : ""}<div class="card"><b>الأول: امسح باركود العلبة</b><div class="small">عشان نتأكد إنها نفس الصنف والتركيز والحجم.</div></div>
    <button class="btn pri wide" type="button" id="s_sc">امسح الباركود</button><button class="btn sec wide" type="button" id="s_no">الباركود مش بيتقري، كمّل من غيره</button></div>`);
  $("s_no").onclick = () => camera(i, false);
  $("s_sc").onclick = () => EB_SCAN.open(c => {
    if (EB_SCAN.has(D.items[i][3], c)) return camera(i, true);
    const j = byBarcode(c);
    start(i, j >= 0 ? `دي علبة صنف تاني: <b class="num">${esc(D.items[j][1])}</b>` : "الباركود ده مش مسجّل على الصنف. اتأكد إنها نفس العلبة.");
  });
}
// three pictures of every box to choose the best one from (owner, 2026-12-29): the front, then turned a little to each side. They are sent as ONE picture, 600 px wide with the
// three under each other in this order, so the storage rules stay as they are; a picture as high as it is wide is an older single one.
const SHOTS = [
  ["من قدام", "العلبة قدامك بالظبط ووشها كامل جوه المربع", '<rect x="12" y="8" width="24" height="32" rx="1.5"/>'],
  ["زاوية يمين", "لِفّ العلبة شوية لحد ما جنبها اليمين يبان مع الوش", '<path d="M8 8l22 4v28L8 36zM30 12l10-4v28l-10 4"/>'],
  ["زاوية شمال", "لِفّ العلبة الناحية التانية لحد ما جنبها الشمال يبان مع الوش", '<path d="M40 8L18 12v28l22-4zM18 12L8 8v28l10 4"/>'],
];
const guide = n => `<svg viewBox="0 0 48 48" aria-hidden="true">${SHOTS[n][2]}</svg>`;
let CVS = [];   // the canvases taken for this item so far, by the order above
const missing = () => SHOTS.findIndex((_, n) => !CVS[n]);
function take(n, draw) {
  const cv = document.createElement("canvas"); cv.width = cv.height = SIZE;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, SIZE, SIZE); draw(g); CVS[n] = cv;
}
async function camera(i, bc, fresh = true) {
  if (fresh) CVS = [];
  const file = '<input type="file" id="s_f" accept="image/*" capture="environment" hidden>';
  const byFile = msg => {
    const n = missing(); if (n < 0) return check(i, bc);
    frame(i, `<div class="sb">${msg ? `<div class="warn">${msg}</div>` : ""}<div class="card step">${guide(n)}<div><b>صورة <span class="num">${n + 1}</span> من <span class="num">3</span>: ${SHOTS[n][0]}</b><div class="small">${SHOTS[n][1]}، في إضاءة كويسة، ومن غير روشتة أو اسم عميل في الصورة.</div></div></div><button class="btn pri wide" type="button" id="s_b">افتح الكاميرا أو اختار صورة</button>${file}</div>`);
    $("s_b").onclick = () => $("s_f").click();
    $("s_f").onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const im = await createImageBitmap(f, { imageOrientation: "from-image" }), k = SIZE / Math.max(im.width, im.height), w = im.width * k, h = im.height * k; take(n, g => g.drawImage(im, (SIZE - w) / 2, (SIZE - h) / 2, w, h)); byFile(""); }
      catch (x) { toast("تعذّر فتح الصورة. جرّب صورة تانية."); }
    };
  };
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return byFile("");
  frame(i, `<div class="cam"><video playsinline muted></video><div class="fr" id="s_fr"></div>
    <div class="hint" style="top:12px"><div class="step" id="s_st" aria-live="polite"></div></div>
    <div class="hint" style="bottom:calc(104px + env(safe-area-inset-bottom))">على خلفية سادة، ومن غير روشتة أو اسم عميل<br>${bc ? "✓ الباركود مطابق للصنف" : "من غير باركود، اتأكد من الحجم والتركيز"}</div>
    <div class="got" id="s_got"></div><button class="shut" type="button" id="s_go" aria-label="التقط الصورة" disabled></button></div>`);
  const v = $("shoot").querySelector("video");
  const step = () => { const n = missing(); $("s_st").innerHTML = `${guide(n)}<div><b>صورة <span class="num">${n + 1}</span> من <span class="num">3</span>: ${SHOTS[n][0]}</b><div>${SHOTS[n][1]}</div></div>`;
    $("s_got").replaceChildren(...SHOTS.map((_, k) => { const c = document.createElement("canvas"); c.width = c.height = 80; if (CVS[k]) c.getContext("2d").drawImage(CVS[k], 0, 0, 80, 80); c.className = k === n ? "on" : ""; return c; })); };
  step();
  try {
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    if (!v.isConnected) return st.getTracks().forEach(t => t.stop());   // closed while the phone was asking
    stream = st; v.srcObject = st; await v.play();
  } catch (e) { if (v.isConnected) byFile(e && e.name === "NotAllowedError" ? "الكاميرا مقفولة على البرنامج. اسمح بيها من المتصفح، أو اختار صورة من هنا." : "الكاميرا ما اشتغلتش. اختار صورة من هنا."); return; }
  $("s_go").disabled = false;
  $("s_go").onclick = () => {
    const c = cropOf(v.videoWidth, v.videoHeight, v.getBoundingClientRect(), $("s_fr").getBoundingClientRect()); take(missing(), g => g.drawImage(v, c.x, c.y, c.s, c.s, 0, 0, SIZE, SIZE));
    if (missing() < 0) return check(i, bc);
    step(); $("s_go").disabled = true; setTimeout(() => { if ($("s_go")) $("s_go").disabled = false; }, 600);   // a double press must not take the next one too
  };
}
const blobOf = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));
async function pack(list) {   // WebP where the browser can write it (Safari cannot: it gives PNG), JPEG elsewhere
  for (const size of [SIZE, 480, 360]) {
    const cv = document.createElement("canvas"); cv.width = size; cv.height = size * list.length; const g = cv.getContext("2d"); list.forEach((c, n) => g.drawImage(c, 0, n * size, size, size));
    for (const q of [.82, .7, .55, .4]) { let b = await blobOf(cv, "image/webp", q); if (!b || b.type !== "image/webp") b = await blobOf(cv, "image/jpeg", q); if (b && b.size <= MAX) return b; }
  }
  throw new Error("size");
}
function check(i, bc) {
  const q = CVS.map(cv => quality(cv.getContext("2d").getImageData(0, 0, SIZE, SIZE).data, SIZE, SIZE)), bad = k => q.map((x, n) => x[k] ? "" : SHOTS[n][0]).filter(Boolean).join("، ");
  const line = (ok, a, b) => `<div><span class="tag ${ok ? "o" : "w"}">${ok ? "✓" : "!"}</span> ${ok ? a : b}</div>`;
  frame(i, `<div class="sb"><div class="tri">${SHOTS.map(([l], n) => `<div><div class="pic" data-shot="${n}"></div><b>${l}</b><button class="btn sec" type="button" data-turn="${n}" aria-label="لِفّ صورة ${l}">↺ لِفّ</button><button class="btn sec" type="button" data-re="${n}" aria-label="صوّر ${l} تاني">صوّر تاني</button></div>`).join("")}</div>
    <div class="card"><div class="nm">${esc(D.items[i][1])}</div><div class="small">الاسم والتركيز والحجم على العلبة لازم يكونوا زي السطر ده. لو الكلام نايم، لِفّ الصورة.</div></div>
    <div class="card chk">${line(bc, "الباركود مطابق", "من غير باركود، الإدارة هتراجع الحجم والتركيز")}${line(!bad("sharp"), "الصور واضحة", `ممكن تكون مهزوزة: ${bad("sharp")}`)}${line(!bad("light"), "الإضاءة كويسة", `الإضاءة ضعيفة: ${bad("light")}`)}</div>
    <button class="btn pri wide" type="button" id="s_ok">${QUEUE ? "ابعت وافتح الصنف اللي بعده" : "ابعت التلات صور"}</button><div class="small" style="text-align:center">أحسن صورة فيهم بس هي اللي هتظهر في التطبيق، بعد موافقة الإدارة.</div></div>`);
  document.querySelectorAll("[data-shot]").forEach(el => el.append(CVS[el.dataset.shot]));
  document.querySelectorAll("[data-re]").forEach(b => b.onclick = () => { delete CVS[b.dataset.re]; camera(i, bc, false); });
  document.querySelectorAll("[data-turn]").forEach(b => b.onclick = () => { const n = b.dataset.turn, old = CVS[n]; take(n, t => { t.translate(0, SIZE); t.rotate(-Math.PI / 2); t.drawImage(old, 0, 0); }); old.replaceWith(CVS[n]); });
  const lock = on => $("shoot").querySelectorAll(".sb button").forEach(b => { b.disabled = on; });
  $("s_ok").onclick = async () => {
    lock(true); $("s_ok").textContent = "جارٍ الإرسال…";
    const x = D.items[i], list = listed(), at = list.findIndex(r => r.i === i), next = QUEUE ? list.slice(at + 1).find(r => r.status !== "new") : null;
    let blob; try { blob = await pack(CVS); } catch (e) { lock(false); $("s_ok").textContent = "ابعت تاني"; return toast("تعذّر تجهيز الصور. صوّر تاني."); }
    try {
      await STORE.send(String(x[0]), { name: String(x[1]).slice(0, 200), br: mine() || "الإدارة", byName: String(S.name || "").slice(0, 80), bc, note: "" }, blob);
      close(); toast(next ? "اتبعتت الصور ✓ ده الصنف اللي بعده" : "اتبعتت الصور ✓"); if (next) start(next.i);
    } catch (e) {
      if (e && e.code === "permission-denied") { close(); return toast("الصور ما اتبعتتش: الصنف ده اتصوّر من فرع تاني، أو الحساب مالوش صلاحية."); }
      lock(false); $("s_ok").textContent = "ابعت تاني"; toast("ما اتبعتتش. اتأكد من الإنترنت وحاول تاني.");
    }
  };
}

// ---------- review ----------
const nameOf = (code, m) => m.name || (IX.has(code) ? D.items[IX.get(code)][1] : code);
function revHtml() {
  const need = rows(""), all = [...META].map(([code, m]) => ({ code, ...m })), by = s => all.filter(r => r.status === s).sort((a, b) => s === "new" ? a.at - b.at : b.upd - a.upd);
  const k = { new: by("new"), ok: by("ok"), redo: by("redo") }, todo = need.filter(r => !r.status);
  const seg = [["new", `مستنية الموافقة (${fm(k.new.length)})`], ["ok", "اتوافق عليها"], ["redo", "مطلوب تصويرها تاني"], ["todo", "لسه ما اتصورتش"], ["br", "كل فرع صوّر كام"]];
  let h = "";
  if (k[UI.rv]) h = k[UI.rv].length ? `<div class="g3">${k[UI.rv].slice(0, UI.rn).map(r => `<div class="card">${r.status === "redo" ? `<div class="pic" data-pic="${esc(r.code)}">جارٍ التحميل…</div>` : `<div class="shots" data-shots hidden></div><div class="duo" data-duo="${esc(r.code)}">${[["cut", "من غير خلفية"], ["orig", "الأصلية"]].map(([v, l]) => `<label><input type="radio" name="u_${esc(r.code)}" value="${v}"${v === "orig" ? " checked" : ""}><div class="pic" ${v === "cut" ? "data-cut" : "data-pic"}="${esc(r.code)}">جارٍ التحميل…</div><span>${l}</span></label>`).join("")}</div><div class="small" data-doubt hidden><span class="tag w">!</span> القص مش أكيد، بُص على حدود العلبة</div>`}<div class="nm">${esc(nameOf(r.code, r))}</div>
      <div class="small"><span class="num">${esc(r.code)}</span> · ${esc(r.br)} · <span class="num">${day(r.at)}</span></div><div>${r.bc ? '<span class="tag o">✓ الباركود مطابق</span>' : '<span class="tag r">من غير باركود، راجع الحجم</span>'}</div>
      ${r.status === "redo" ? `<div class="small">السبب: ${esc(r.note || "—")}</div>` : ""}
      <div class="two">${r.status === "ok" ? "" : `<button class="btn ok" type="button" data-ok="${esc(r.code)}">موافق</button>`}${r.status === "redo" ? "" : `<button class="btn bad" type="button" data-redo="${esc(r.code)}">صوّر تاني</button>`}</div>
      <div class="two" data-why="${esc(r.code)}" hidden>${WHY.map(w => `<button class="btn sec" type="button" data-w="${esc(w)}">${esc(w)}</button>`).join("")}</div></div>`).join("")}</div>
      ${k[UI.rv].length > UI.rn ? '<button class="btn sec wide" style="margin-top:12px" type="button" id="r_more">عرض المزيد</button>' : ""}` : '<div class="card empty">مفيش صور هنا.</div>';
  else if (UI.rv === "todo") h = `<div class="flt">${catSel()}</div>` + (todo.slice(0, 150).map(r => `<div class="card it"><div class="m"><div class="nm">${esc(r.name)}</div><div class="small"><span class="num">${esc(r.code)}</span> · موجود في: ${r.at.map(esc).join("، ")}</div></div></div>`).join("") || '<div class="card empty">مفيش أصناف ناقصة.</div>') + (todo.length > 150 ? `<div class="small">أول 150 صنف من ${fm(todo.length)}، الأكثر مبيعًا في الأول.</div>` : "");
  else { const m = new Map(); for (const r of all) { const x = m.get(r.br) || { new: 0, ok: 0, redo: 0 }; x[r.status]++; m.set(r.br, x); }
    h = [...m].sort((a, b) => b[1].ok - a[1].ok).map(([b, x]) => `<div class="card it"><div class="m"><b>${esc(b)}</b></div><span class="tag o">موافقة ${fm(x.ok)}</span><span class="tag w">مستنية ${fm(x.new)}</span><span class="tag r">تاني ${fm(x.redo)}</span></div>`).join("") || '<div class="card empty">لسه مفيش صور.</div>'; }
  return `<div class="kp"><div class="k"><b class="num">${fm(todo.length)}</b><span class="small">صنف لسه محتاج صورة</span></div><div class="k"><b class="num" style="color:var(--warn)">${fm(k.new.length)}</b><span class="small">مستنية الموافقة</span></div><div class="k"><b class="num" style="color:var(--ok)">${fm(k.ok.length)}</b><span class="small">اتوافق عليها</span></div><div class="k"><b class="num" style="color:var(--bad)">${fm(k.redo.length)}</b><span class="small">مطلوب تصويرها تاني</span></div></div>
   ${LISTED ? "" : `<div class="card it"><div class="m"><b>${HAVE ? `<span class="num">${fm(HAVE.size)}</span> صنف ليهم صورة من قبل، ومش بيتطلبوا من الفروع` : "حمّل قائمة الأصناف اللي ليها صورة من قبل"}</b><div class="small">من ملف Excel «ربط الصور بالأكواد»، أول صفحة.</div></div><button class="btn sec" type="button" id="r_have">${HAVE ? "تحديث القائمة" : "اختار الملف"}</button><input type="file" id="r_file" accept=".xlsx" hidden></div>`}
   <div class="seg">${seg.map(([v, l]) => `<button type="button" data-rv="${v}" aria-pressed="${UI.rv === v}">${l}</button>`).join("")}</div>${h}`;
}
const xlsx = () => window.XLSX ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
async function setHave(f) {
  try {
    await xlsx(); const wb = XLSX.read(await f.arrayBuffer()), codes = codesOf(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false }), IX);
    if (!codes.length) return toast("مالقيتش عمود «كود الصنف» في أول صفحة من الملف.");
    await STORE.setHave(codes); HAVE = new Set(codes); render(); toast(`اتسجل ${fm(codes.length)} صنف ليهم صورة ✓`);
  } catch (e) { toast("القائمة ما اتحفظتش. اتأكد من الملف والإنترنت."); }
}
function bindRev() {
  document.querySelectorAll("[data-rv]").forEach(b => b.onclick = () => { UI.rv = b.dataset.rv; UI.rn = 12; render(); });
  if ($("f_cat")) $("f_cat").onchange = e => { UI.cat = e.target.value; render(); };
  if ($("r_more")) $("r_more").onclick = () => { UI.rn += 12; render(); };
  if ($("r_have")) $("r_have").onclick = () => $("r_file").click(); if ($("r_file")) $("r_file").onchange = e => e.target.files[0] && setHave(e.target.files[0]);
  // what is chosen on a card: { v: cut / orig, n: which shot }. An approved one says it in its note; a waiting one starts from the suggestion.
  const keyOf = c => c + "|" + META.get(c).at, noteOf = p => p.v + (p.n ? "." + p.n : "");
  const chosen = c => { const m = META.get(c); if (m.status === "ok") { const [v, n] = (m.note || "orig").split("."); return { v: v === "cut" ? v : "orig", n: +n || 0 }; } return PICK.get(keyOf(c)) || { v: "orig", n: 0 }; };
  const choose = async (card, c, p) => {
    PICK.set(keyOf(c), p); if (META.get(c).status !== "ok") return show(card, c);
    try { await STORE.review(c, "ok", noteOf(p)); toast("اتغيرت الصورة المعتمدة ✓"); } catch (e) { toast("ما اتحفظش. حاول تاني."); render(); }
  };
  function show(card, c) {
    const o = card.pics || {}, u = o.orig, p = chosen(c), box = card.querySelector("[data-shots]"); if (!box) return;
    const many = o.n || 1; card.style.setProperty("--f", (many > 1 ? p.n * 100 / (many - 1) : 0) + "%");
    card.querySelector(`[data-duo] [value=${p.v}]`).checked = true;
    card.querySelector("[data-doubt]").hidden = !(o.cut && o.cut.ok[p.n] === false);
    box.hidden = many < 2 || !u; if (box.hidden) return;
    box.innerHTML = SHOTS.slice(0, many).map(([l], k) => `<button type="button" aria-pressed="${k === p.n}"><img src="${o.cut ? o.cut.u : u}" alt="" style="object-position:0 ${k * 100 / (many - 1)}%"><span>${l}</span>${o.cut && o.cut.best === k ? '<i>★ الأنسب</i>' : ""}</button>`).join("");
    [...box.children].forEach((b, k) => b.onclick = () => { const q = chosen(c); if (q.n !== k) choose(card, c, { v: q.v, n: k }); });
  }
  const loaded = (el, u, f) => { const card = el.closest(".card"), im = new Image(); im.alt = ""; im.onload = () => { card.pics = { ...card.pics, n: Math.round(im.naturalHeight / im.naturalWidth), ...f }; el.replaceChildren(im); show(card, el.dataset.pic || el.dataset.cut); }; im.onerror = () => { el.textContent = "تعذّر تحميل الصورة"; }; im.src = u; };
  document.querySelectorAll("[data-pic]").forEach(async el => {
    const c = el.dataset.pic, k = keyOf(c);
    try { if (!PIC.has(k)) PIC.set(k, STORE.image(c)); const u = await PIC.get(k); if (u) loaded(el, u, { orig: u }); else el.textContent = "الصورة مش موجودة"; } catch (e) { PIC.delete(k); el.textContent = "تعذّر تحميل الصورة"; }
  });
  const cutPic = async el => {
    if (!el.isConnected) return;
    const c = el.dataset.cut, m = META.get(c), k = "cut|" + keyOf(c), inp = el.closest("[data-duo]").querySelector("[value=cut]"); inp.disabled = true;
    try {
      if (!PIC.has(k)) PIC.set(k, STORE.cut(c, m.at)); const u = await PIC.get(k);
      if (!u) { PIC.delete(k); el.textContent = "لسه بتتجهز على جهاز الإدارة"; if (!DEMO) setTimeout(() => cutPic(el), 60000); return; }   // it appears by itself when the PC has made it
      inp.disabled = false; if (m.status === "new" && !PICK.has(keyOf(c))) PICK.set(keyOf(c), { v: u.ok[u.best] ? "cut" : "orig", n: u.best });   // the suggestion, unless he chose already
      loaded(el, u.u, { cut: u });
    } catch (e) { PIC.delete(k); el.textContent = "تعذّر تحميل الصورة"; }
  };
  document.querySelectorAll("[data-cut]").forEach(cutPic);
  document.querySelectorAll("[data-duo] input").forEach(i => i.onchange = () => { const c = i.closest("[data-duo]").dataset.duo; choose(i.closest(".card"), c, { v: i.value, n: chosen(c).n }); });
  const act = async (b, code, st, note) => { b.disabled = true; try { await STORE.review(code, st, note); toast(st === "ok" ? "اتوافق على الصورة ✓" : "اتطلب تصويرها تاني"); } catch (e) { b.disabled = false; toast("ما اتحفظش. حاول تاني."); } };
  document.querySelectorAll("[data-ok]").forEach(b => b.onclick = () => { const c = b.dataset.ok; act(b, c, "ok", META.get(c).status === "redo" ? "orig" : noteOf(chosen(c))); });
  document.querySelectorAll("[data-redo]").forEach(b => b.onclick = () => { const w = b.closest(".card").querySelector("[data-why]"); w.hidden = !w.hidden; });
  document.querySelectorAll("[data-w]").forEach(b => b.onclick = () => act(b, b.parentElement.dataset.why, "redo", b.dataset.w));
}

// ---------- boot ----------
$("out").onclick = async () => { await logoutAll(); location.href = "./" + (DEMO ? "?demo=1" : ""); };
addEventListener("pagehide", stop);
(async () => {
  if (DEMO) { $("home").href = "./?demo=1"; document.documentElement.style.setProperty("--dh", document.body.firstElementChild.offsetHeight + "px"); }   // the demo strip stays above
  S = await getSession();
  if (!S) { location.replace(window.EB_FAST ? EB_FAST.loginUrl() : "./" + (DEMO ? "?demo=1" : "")); return; }
  window.EB_TOKEN = S.user ? () => S.user.getIdToken() : window.EB_TOKEN;
  REV = !!(S.owner || S.can("ph_rev", "e")); SHOOT = S.kind !== "blocked" && !!S.can("ph");
  if (S.kind === "blocked" || !(SHOOT || REV)) { $("body").innerHTML = '<div class="card empty"><b>ليس لديك صلاحية على تصوير الأصناف.</b><div class="small">راجع الإدارة.</div></div>'; return; }
  if (!SHOOT) UI.tab = "rev";
  const [d, h] = await Promise.all([loadItems(S.keys || [], S.uid).catch(() => null), STORE.have().catch(() => null)]);
  D = d && d.items ? d : null; LISTED = haveOf(D); HAVE = LISTED || (h ? new Set(h) : null);   // the photos shown in the app (D.ph, see photo.js); the Excel list is only for data without them
  if (!D) { ERR = "تعذّر تحميل قائمة الأصناف. اتأكد من الإنترنت وافتح الشاشة تاني."; return render(); }
  IX = new Map(D.items.map((x, i) => [String(x[0]), i]));
  if (!cats().includes(MED)) UI.cat = "";
  render();
  STORE.watch(m => { META = m; if ($("shoot").hidden) refresh(); }, () => { ERR = "تعذّر تحميل حالة الصور. اتأكد من الإنترنت وافتح الشاشة تاني."; if ($("shoot").hidden) render(); });
  logAct("فتح صوّر الأصناف");
})();
