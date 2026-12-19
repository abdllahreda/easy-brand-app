// «طلب تطوير»: a floating button for the OWNER and for users with the developer permission (perm.dev), on every screen.
// Owner requests are implemented by Claude; developer requests are turned by Claude into GitHub issues labelled
// "jules" so Google's Jules (Gemini) implements them. A developer sees only his own requests (firestore.rules).
// It opens a small window to write what should change on this screen; the request is saved in Firestore
// (dev_req, owner-only in firestore.rules) and Claude reads and implements the open requests later.
// The window also opens the Claude conversation in a new tab. Demo mode keeps requests in this browser.
import { getSession } from "./auth.js";
import { auth, db, fs } from "./common.js";

export const CLAUDE_URL = "https://claude.ai/code/session_01VY88E4nQjrGDzEft5QzWS4";
const NAMES = { "index.html": "الرئيسية", "sales.html": "داشبورد المبيعات", "inventory.html": "المخزون والنواقص", "purchasing.html": "المشتريات والمستحقات",
  "attendance.html": "تسجيل الدوام", "admin.html": "إعدادات الدوام", "users.html": "المستخدمون والصلاحيات", "dev.html": "طلبات التطوير" };
const file = location.pathname.split("/").pop() || "index.html";
export async function whoAmI() { if (!ME) { try { ME = await getSession(); } catch (e) {} } return ME; }
const S_PARAM = new URLSearchParams(location.search).get("s");
export const SCREEN = S_PARAM === "trans" ? "تحويلات الفروع" : S_PARAM === "stock" ? "أرصدة وأسعار الأصناف" : (NAMES[file] || document.title);
const PATH = file + (new URLSearchParams(location.search).get("s") ? "?s=" + new URLSearchParams(location.search).get("s") : "");

// ---------- storage: Firestore, or this browser in demo mode ----------
const DK = "eb_demo_dev";
const dLoad = () => { try { return JSON.parse(localStorage.getItem(DK)) || []; } catch (e) { return []; } };
const dSave = a => { try { localStorage.setItem(DK, JSON.stringify(a)); } catch (e) {} };
const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : null);
let ME = null;   // the session that opened the box: owner or developer
export const isDevOnly = () => !!(ME && !ME.owner);   // not the owner: his own requests go to Jules (role "dev")
// what this session may do on dev.html (the owner can open each part for anyone in users.html)
export const may = {
  send: () => !!(ME && (ME.owner || ME.can("dev"))),                      // write development requests
  seeAll: () => !!(ME && (ME.owner || ME.can("dev_all"))),                // every request, the owner's and the developers'
  editAll: () => !!(ME && (ME.owner || ME.can("dev_all", "e"))),          // cancel / reopen any request
  sug: () => !!(ME && (ME.owner || ME.can("sug_admin"))),                 // read every user's suggestions
  sugEdit: () => !!(ME && (ME.owner || ME.can("sug_admin", "e"))),        // reply and set their status
};
const myId = () => window.EB_DEMO ? String(ME && ME.uid || "demo") : String(auth.currentUser ? auth.currentUser.uid : "");
export const DEV = {
  async add(text, screen = SCREEN, path = PATH) {
    const d = { text: String(text).slice(0, 2000), screen: String(screen).slice(0, 80), path: String(path).slice(0, 120), status: "new",
      role: isDevOnly() ? "dev" : "owner", by: myId(), byName: String(ME && ME.name || "").slice(0, 80) };
    if (window.EB_DEMO) { const a = dLoad(); a.push({ ...d, id: "d" + Date.now(), at: Date.now() }); dSave(a); return; }
    await fs.addDoc(fs.collection(db, "dev_req"), { ...d, at: fs.serverTimestamp() });
  },
  async list() {
    if (window.EB_DEMO) return may.seeAll() ? dLoad() : dLoad().filter(r => r.by === myId());
    const c = fs.collection(db, "dev_req"), s = await fs.getDocs(may.seeAll() ? c : fs.query(c, fs.where("by", "==", myId())));
    return s.docs.map(x => ({ ...x.data(), id: x.id, at: toMs(x.data().at), doneAt: toMs(x.data().doneAt) }));
  },
  async set(id, patch) {
    if (window.EB_DEMO) { const a = dLoad(), r = a.find(x => x.id === id); if (r) Object.assign(r, patch); dSave(a); return; }
    await fs.updateDoc(fs.doc(db, "dev_req", id), patch);
  },
};

// ---------- «اقتراح تطوير»: every user (permission «suggest», on unless the owner turns it off) sends ideas to the owner ----------
// Saved in Firestore «suggest» (firestore.rules): a user writes and reads his own; the owner reads all, replies, sets the status.
export const SUG_ST = { new: "جديد", seen: "قيد الدراسة", planned: "سيُنفَّذ", done: "نُفِّذ", rejected: "لن يُنفَّذ" };
const SK = "eb_demo_sug";
const sLoad = () => { try { return JSON.parse(localStorage.getItem(SK)) || []; } catch (e) { return []; } };
const sSave = a => { try { localStorage.setItem(SK, JSON.stringify(a)); } catch (e) {} };
export const SUG = {
  async add(text, screen = SCREEN, path = PATH) {
    const d = { text: String(text).slice(0, 2000), screen: String(screen).slice(0, 80), path: String(path).slice(0, 120), status: "new", by: myId(), byName: String(ME && ME.name || "").slice(0, 80) };
    if (window.EB_DEMO) { const a = sLoad(); a.push({ ...d, id: "s" + Date.now(), at: Date.now() }); sSave(a); return; }
    await fs.addDoc(fs.collection(db, "suggest"), { ...d, at: fs.serverTimestamp() });
  },
  async list(all) {   // all: the owner's view (or «sug_admin»); otherwise the user's own
    if (window.EB_DEMO) return (all ? sLoad() : sLoad().filter(r => r.by === myId())).sort((a, b) => (b.at || 0) - (a.at || 0));
    const c = fs.collection(db, "suggest"), s = await fs.getDocs(all ? c : fs.query(c, fs.where("by", "==", myId())));
    return s.docs.map(x => ({ ...x.data(), id: x.id, at: toMs(x.data().at), upd: toMs(x.data().upd) })).sort((a, b) => (b.at || 0) - (a.at || 0));
  },
  async set(id, patch) {
    if (window.EB_DEMO) { const a = sLoad(), r = a.find(x => x.id === id); if (r) Object.assign(r, patch, { upd: Date.now() }); sSave(a); return; }
    await fs.updateDoc(fs.doc(db, "suggest", id), { ...patch, upd: fs.serverTimestamp() });
  },
};

// ---------- voice: speak the request in Arabic (the browser's own speech recognition) ----------
// Chrome / Edge / Safari turn speech into text with their own speech service; Firefox has none, so the
// microphone button is hidden there. Only the owner sees it. Text is added where the cursor is.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const MIC_OK = !!SR;
const MIC_IC = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
export function micButton(id) { return MIC_OK ? `<button type="button" class="ebmic" id="${id}" aria-pressed="false">${MIC_IC}<span>تحدّث</span></button>` : ""; }
export function wireMic(btn, ta, say) {
  if (!SR || !btn || !ta) return;
  let rec = null, base = "";
  const stop = () => { if (rec) { try { rec.stop(); } catch (e) {} } };
  const ui = on => { btn.setAttribute("aria-pressed", on); btn.querySelector("span").textContent = on ? "إيقاف" : "تحدّث"; btn.classList.toggle("on", on); };
  btn.onclick = () => {
    if (rec) return stop();
    rec = new SR(); rec.lang = "ar-SA"; rec.continuous = true; rec.interimResults = true;
    base = ta.value && !/\s$/.test(ta.value) ? ta.value + " " : ta.value;
    rec.onresult = e => { let fin = "", tmp = ""; for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript)); ta.value = (base + fin + tmp).slice(0, 2000); };
    rec.onerror = e => { if (say) say(e.error === "not-allowed" || e.error === "service-not-allowed" ? "اسمح للمتصفح باستخدام الميكروفون ثم حاول مرة أخرى." : e.error === "no-speech" ? "لم أسمع كلامًا. اضغط «تحدّث» وتكلّم." : "تعذّر التعرف على الكلام. تأكد من الاتصال بالإنترنت."); };
    rec.onend = () => { rec = null; ui(false); ta.dispatchEvent(new Event("input")); };
    try { rec.start(); ui(true); if (say) say("تكلّم الآن… اضغط «إيقاف» عند الانتهاء."); } catch (e) { rec = null; ui(false); }
  };
}
export const MIC_CSS = `.ebmic{display:inline-flex;align-items:center;gap:6px;font:inherit;font-weight:700;border-radius:12px;min-height:44px;padding:0 14px;cursor:pointer;border:1.5px solid #dfe8e5;background:#fff;color:#1d3c8f}
.ebmic svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round}
.ebmic.on{background:#b3402c;border-color:#b3402c;color:#fff;animation:ebmicp 1.4s ease-in-out infinite}
@keyframes ebmicp{50%{box-shadow:0 0 0 6px #b3402c33}}
@media (prefers-reduced-motion:reduce){.ebmic.on{animation:none}}`;

// ---------- the floating button and its window ----------
const CSS = MIC_CSS + `
#ebdev-b{position:fixed;left:14px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:60;display:inline-flex;align-items:center;justify-content:center;gap:0;border:1px solid #ffffff26;border-radius:999px;background:#10231ee6;color:#fff;font:700 13px/1 "IBM Plex Sans Arabic",Tahoma,sans-serif;padding:0;min-width:38px;height:38px;box-shadow:0 6px 18px #0004;cursor:pointer;opacity:.86;overflow:hidden;white-space:nowrap;transition:height .2s ease,padding .24s cubic-bezier(.2,.8,.2,1),opacity .18s ease,transform .18s ease;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
#ebdev-b .ebdev-ic{font-style:normal;font-size:17px;line-height:1;flex:none}
#ebdev-b .ebdev-lbl{max-width:0;opacity:0;overflow:hidden;white-space:nowrap;transition:max-width .24s cubic-bezier(.2,.8,.2,1),opacity .18s ease,margin .24s ease}
#ebdev-b:hover,#ebdev-b:focus-visible{height:42px;padding:0 14px;opacity:1;transform:translateY(-1px)}
#ebdev-b:hover .ebdev-lbl,#ebdev-b:focus-visible .ebdev-lbl{max-width:140px;opacity:1;margin-inline-start:6px}
@media (prefers-reduced-motion:reduce){#ebdev-b,#ebdev-b .ebdev-lbl{transition:none}}
#ebdev-w{position:fixed;inset:0;z-index:61;background:#0006;display:none;align-items:flex-end;justify-content:center;padding:12px}
#ebdev-w.on{display:flex}
#ebdev-w .p{background:#fff;color:#10231e;border-radius:18px;width:min(520px,100%);padding:18px;font:15px/1.55 "IBM Plex Sans Arabic",Tahoma,sans-serif;direction:rtl;box-shadow:0 20px 60px #0005;max-height:90vh;overflow:auto}
#ebdev-w h2{margin:0 0 4px;font-size:19px}#ebdev-w .m{color:#5b6f69;font-size:13px}
#ebdev-w textarea{display:block;width:100%;box-sizing:border-box;margin:10px 0;font:inherit;padding:10px 12px;border:1.5px solid #dfe8e5;border-radius:12px;min-height:130px;resize:vertical}
#ebdev-w .r{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#ebdev-w button,#ebdev-w a.k{font:inherit;font-weight:700;border-radius:12px;min-height:44px;padding:0 16px;cursor:pointer;display:inline-flex;align-items:center;text-decoration:none}
#ebdev-w .s{border:0;background:#1d3c8f;color:#fff}#ebdev-w .g{border:1.5px solid #dfe8e5;background:#fff;color:#1d3c8f}
#ebdev-w .x{margin-inline-start:auto;border:0;background:none;color:#5b6f69}
#ebdev-w .ok{color:#13865f;font-size:14px;min-height:20px;margin-top:8px}
@media print{#ebdev-b,#ebdev-w{display:none!important}}`;
const IC = '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg>';
const listUrl = "dev.html" + (window.EB_DEMO ? "?demo=1" : "");

function mount() {
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  document.body.insertAdjacentHTML("beforeend", `<button id="ebdev-b" type="button" aria-haspopup="dialog" aria-label="طلب تطوير" title="طلب تطوير"><span class="ebdev-ic" aria-hidden="true">🛠️</span><span class="ebdev-lbl">طلب تطوير</span></button>
   <div id="ebdev-w" role="dialog" aria-modal="true" aria-labelledby="ebdev-t"><div class="p">
    <div class="r"><h2 id="ebdev-t">طلب تطوير</h2><button type="button" class="x" id="ebdev-x" aria-label="إغلاق">إغلاق</button></div>
    <div class="m">الشاشة: <b id="ebdev-sc"></b> · ${isDevOnly() ? "يُحوَّل طلبك إلى مهمة لـ Jules في GitHub." : "يظهر هذا الزر لك وحدك."}</div>
    <textarea id="ebdev-q" maxlength="2000" placeholder="اكتب أو اضغط «تحدّث» وقل ما تريد تغييره في هذه الشاشة، مثلًا: أضف عمودًا للتاريخ في جدول التحويلات"></textarea>
    <div class="r">${micButton("ebdev-m")}<button type="button" class="s" id="ebdev-s">إرسال الطلب</button>
     ${isDevOnly() ? "" : `<a class="k g" href="${CLAUDE_URL}" target="_blank" rel="noopener">محادثة Claude</a>`}
     <a class="k g" href="${listUrl}">كل الطلبات</a></div>
    <div class="ok" id="ebdev-ok" role="status" aria-live="polite"></div>
   </div></div>`);
  const $ = id => document.getElementById(id), w = $("ebdev-w");
  const open = () => { $("ebdev-sc").textContent = SCREEN; $("ebdev-ok").textContent = ""; w.classList.add("on"); setTimeout(() => $("ebdev-q").focus(), 50); };
  const close = () => { w.classList.remove("on"); $("ebdev-b").focus(); };
  $("ebdev-b").onclick = open; $("ebdev-x").onclick = () => { if ($("ebdev-m") && $("ebdev-m").classList.contains("on")) $("ebdev-m").click(); close(); };
  wireMic($("ebdev-m"), $("ebdev-q"), t => { $("ebdev-ok").textContent = t; });
  w.addEventListener("click", e => { if (e.target === w) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && w.classList.contains("on")) close(); });
  $("ebdev-s").onclick = async () => {
    const t = $("ebdev-q").value.trim(); if (!t) { $("ebdev-ok").textContent = "اكتب الطلب أولًا."; return; }
    const b = $("ebdev-s"); b.disabled = true; b.textContent = "جارٍ الإرسال…";
    try { await DEV.add(t); $("ebdev-q").value = ""; $("ebdev-ok").textContent = (isDevOnly() ? "✓ حُفظ الطلب. خلال ساعة يصير مهمة لـ Jules في GitHub، وتجد رابطها في «كل الطلبات»." : "✓ حُفظ الطلب. سينفّذه Claude تلقائيًا خلال ساعة، وتجد ردّه في «كل الطلبات»."); }
    catch (e) { $("ebdev-ok").textContent = "تعذّر الحفظ. تأكد من الاتصال بالإنترنت."; }
    b.disabled = false; b.textContent = "إرسال الطلب";
  };
}

// «اقتراح تطوير» for every other user who has the permission
const IC_SUG = '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>';
function mountSuggest() {
  const st = document.createElement("style"); st.textContent = CSS + "#ebdev-w .ls{margin-top:12px;border-top:1px solid #dfe8e5;padding-top:8px;font-size:13px}#ebdev-w .ls div{padding:6px 0;border-bottom:1px dashed #dfe8e5}#ebdev-w .ls b{color:#1d3c8f}#ebdev-w .ls .rp{color:#0c5a3f}"; document.head.appendChild(st);
  document.body.insertAdjacentHTML("beforeend", `<button id="ebdev-b" type="button" aria-haspopup="dialog" aria-label="اقتراح تطوير" title="اقتراح تطوير"><span class="ebdev-ic" aria-hidden="true">💡</span><span class="ebdev-lbl">اقتراح تطوير</span></button>
   <div id="ebdev-w" role="dialog" aria-modal="true" aria-labelledby="ebdev-t"><div class="p">
    <div class="r"><h2 id="ebdev-t">اقتراح تطوير</h2><button type="button" class="x" id="ebdev-x" aria-label="إغلاق">إغلاق</button></div>
    <div class="m">الشاشة: <b id="ebdev-sc"></b> · يصل اقتراحك لمالك البرنامج، ويظهر لك رده هنا.</div>
    <textarea id="ebdev-q" maxlength="2000" placeholder="اكتب أو اضغط «تحدّث» وقل فكرتك، مثلًا: أريد أن أرى تاريخ آخر بيع بجانب كل صنف"></textarea>
    <div class="r">${micButton("ebdev-m")}<button type="button" class="s" id="ebdev-s">إرسال الاقتراح</button></div>
    <div class="ok" id="ebdev-ok" role="status" aria-live="polite"></div>
    <div class="ls" id="ebdev-ls"></div>
   </div></div>`);
  const $ = id => document.getElementById(id), w = $("ebdev-w");
  const dt = ms => ms ? new Date(ms).toLocaleDateString("en-GB") : "";
  const mine = async () => { try { const a = (await SUG.list(false)).slice(0, 8); $("ebdev-ls").innerHTML = a.length ? "<b>اقتراحاتك</b>" + a.map(r => `<div><b>${SUG_ST[r.status] || r.status}</b> · ${dt(r.at)} · ${esc(r.text.slice(0, 120))}${r.reply ? `<br><span class="rp">رد المالك: ${esc(r.reply)}</span>` : ""}</div>`).join("") : ""; } catch (e) { $("ebdev-ls").innerHTML = ""; } };
  const open = () => { $("ebdev-sc").textContent = SCREEN; $("ebdev-ok").textContent = ""; w.classList.add("on"); mine(); setTimeout(() => $("ebdev-q").focus(), 50); };
  const close = () => { w.classList.remove("on"); $("ebdev-b").focus(); };
  $("ebdev-b").onclick = open; $("ebdev-x").onclick = () => { if ($("ebdev-m") && $("ebdev-m").classList.contains("on")) $("ebdev-m").click(); close(); };
  wireMic($("ebdev-m"), $("ebdev-q"), t => { $("ebdev-ok").textContent = t; });
  w.addEventListener("click", e => { if (e.target === w) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && w.classList.contains("on")) close(); });
  $("ebdev-s").onclick = async () => {
    const t = $("ebdev-q").value.trim(); if (!t) { $("ebdev-ok").textContent = "اكتب الاقتراح أولًا."; return; }
    const b = $("ebdev-s"); b.disabled = true; b.textContent = "جارٍ الإرسال…";
    try { await SUG.add(t); $("ebdev-q").value = ""; $("ebdev-ok").textContent = "✓ وصل اقتراحك للمالك. شكرًا لك."; mine(); }
    catch (e) { $("ebdev-ok").textContent = "تعذّر الإرسال. تأكد من الاتصال بالإنترنت، أو أن الاقتراحات مفعّلة لحسابك."; }
    b.disabled = false; b.textContent = "إرسال الاقتراح";
  };
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// «طلب تطوير» for the owner (also the demo management login) and developers; «اقتراح تطوير» for everyone else allowed
async function check() {
  let s = null;
  // pages that load session.js already have the session; elsewhere ask auth.js directly
  try { s = document.querySelector('script[src="session.js"]') && window.EB_SESS ? await window.EB_SESS() : null; if (!s) s = await getSession(); } catch (e) {}
  if (!s || s.kind === "blocked" || document.getElementById("ebdev-b")) return;
  const m = s.owner || s.can("dev") ? mount : s.can("suggest") ? mountSuggest : null;
  if (!m) return;
  ME = s;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", m); else m();
}
check();
addEventListener("eb-session", check);   // index.html signals a sign-in without reloading
