// Users, sessions and permissions for the whole app.
// - The owner signs in with Google (ADMIN_EMAIL) and can do everything.
// - Branches and managers sign in with a username + password the owner creates in users.html.
//   username -> logins/{username} -> Firebase Auth email; profile + permissions in users/{uid};
//   the data passwords this user may use (to decrypt sales/inventory) in keys/{uid}.
// Firestore rules enforce all of this on the server; hiding tiles is only the visible part.
import { auth, db, fs, ADMIN_EMAIL, adminLogin, adminRedirectResult } from "./common.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence, browserSessionPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// screens and the actions each one has (v = see, e = edit, a = approve)
// «تحويلات الفروع» and «أصناف الليستة» are open to every active user (OPEN), so they have no permission checkbox.
export const OPEN = ["transfers", "list"];
export const MODS = [
  { id: "sales", name: "المبيعات والتارجت", acts: ["v"], page: "sales.html" },
  { id: "inventory", name: "المخزون والنواقص والرواكد", acts: ["v"], page: "inventory.html" },
  { id: "po_rfq", name: "المشتريات: الطلبية وطلب العروض", acts: ["v", "e", "a"], page: "purchasing.html" },
  { id: "po_match", name: "المشتريات: مطابقة الأسماء", acts: ["v", "e"], page: "purchasing.html" },
  { id: "po_award", name: "المشتريات: المقارنة والترسية وأوامر الشراء", acts: ["v", "e", "a"], page: "purchasing.html" },
  { id: "payables", name: "المستحقات والسداد", acts: ["v", "e"], page: "purchasing.html" },
  { id: "attendance", name: "الدوام", acts: ["v"], page: "attendance.html" },
  { id: "dev", name: "مطوّر: طلبات التطوير (تُنفَّذ عبر Jules في GitHub)", acts: ["v"], page: "dev.html" },
  { id: "reports", name: "التقارير (تقارير إضافية من ICP)", acts: ["v"], page: "reports.html", mgr: true },
  { id: "cust", name: "العملاء: البحث بالرقم أو الاسم — ماذا اشترى العميل ومن أي فرع (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "customers.html", all: true },
  { id: "cust_dir", name: "العملاء: البحث بالاسم أو بجزء من الرقم وقائمة كل العملاء (للمديرين، يحتاج بيانات الإدارة)", acts: ["v"], page: "customers.html" },
  { id: "cust_pv", name: "العملاء: نقاط العميل وقيمتها بالريال في نتيجة البحث (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "customers.html", all: true },
  { id: "ireq", name: "طلب صنف / تسجيل صنف جديد: الصيدلي يطلب صنفًا مسجّلًا أو جديدًا بالكمية والسبب ويتابع طلبات فرعه (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "itemreq.html", all: true },
  { id: "ord", name: "اعمل طلبية الفرع: الصيدلي يحسب احتياج فرعه ويعدّل الكمية بسبب ويضيف أصنافًا ويبعتها للإدارة (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "order.html", all: true },
  { id: "unw", name: "أصناف غير مرغوب فيها: الصيدلي يسجّل صنفًا باعه ولا يريده أن يعود للفرع (الكمية + ملاحظة) فيُخصم من الطلبية المقترحة (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "unwanted.html", all: true },
  { id: "ph", name: "صوّر الأصناف: الصيدلي يصوّر علبة الصنف اللي مالوش صورة ويبعتها للمراجعة (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "itemphoto.html", all: true },
  { id: "lic", name: "أوراق وتراخيص: الفرع يصوّر تراخيص الصيدلية وأوراق صيادلته ويكتب تواريخ الانتهاء (مفتوح للجميع حتى تقفله)", acts: ["v"], page: "licences.html", all: true },
  { id: "suggest", name: "اقتراح تطوير (زر في كل الشاشات يرسل اقتراحًا للمالك)", acts: ["v"], all: true },
  // features that were the owner's only, now items he can open for anyone
  { id: "list_disc", name: "خصم الشراء والربحية الفعلية في مبيعات الليستة (يحتاج «كل الفروع» + «يرى التكلفة والأرباح»)", acts: ["v"], page: "sales.html" },
  { id: "att_admin", name: "إعدادات الدوام: تقرير الساعات (تعديل = الموظفون وأرقامهم السرية ومواقع الفروع)", acts: ["v", "e"], page: "admin.html" },
  { id: "sug_admin", name: "اقتراحات المستخدمين: قراءة كل الاقتراحات (تعديل = الرد وتغيير الحالة)", acts: ["v", "e"], page: "dev.html" },
  { id: "dev_all", name: "طلبات التطوير: رؤية كل الطلبات (تعديل = إلغاء أو إعادة فتح أي طلب)", acts: ["v", "e"], page: "dev.html" },
  // off for everyone until the owner turns them on for a user (owner's decision 2026-12-19)
  { id: "count", name: "جرد الأصناف - جرد الموردين (يحتاج بيانات الإدارة لكل الفروع)", acts: ["v"], page: "count.html" },
  { id: "focus", name: "تتبع أصناف التركيز: عرض القائمة (مفتوح أيضًا لمن له «جرد الأصناف - جرد الموردين»)؛ تعديل = إضافة وحذف الأصناف والأهداف (يحتاج بيانات الإدارة)", acts: ["v", "e"], page: "focus.html" },
  { id: "list_cat", name: "تعديل التصنيف الصيدلاني لأصناف الليستة", acts: ["v"], page: "inventory.html" },
  { id: "cust_an", name: "تحليلات العملاء: الملخص الشهري والشرائح والمنقطعون والمزمن المتأخر وسلة المشتريات ونسبة التسجيل (يحتاج بيانات الإدارة)", acts: ["v"], page: "customers.html" },
  { id: "cust_pts", name: "تحليلات النقاط: كل صيدلي صرف كم نقطة ولمين، والنقاط حسب الفرع والتصنيف (يحتاج بيانات الإدارة)", acts: ["v"], page: "customers.html" },
  { id: "ireq_rep", name: "تقرير الأصناف المطلوبة من كل الفروع وتصديره Excel (تعديل = تغيير الحالة: تم الطلب / وصل / غير متوفر والرد على الفرع)", acts: ["v", "e"], page: "itemreq.html" },
  { id: "ph_rev", name: "مراجعة صور الأصناف (تعديل = الموافقة على الصورة أو طلب تصويرها تاني)", acts: ["e"], page: "itemphoto.html" },
  { id: "ord_rep", name: "طلبيات الفروع: طلبيات كل الفروع مجمعة وأسباب الزيادة والتحويلات وتصديرها Excel (تعديل = التحكم في المعدلات + «تم التعامل مع الطلبية»)", acts: ["v", "e"], page: "brorders.html" },
  { id: "ord_mgr", name: "عمل طلبيات مجمّعة: الإدارة تعمل طلبية لأكتر من فرع مرة واحدة وتشوف احتياج كل فرع والتدوير بين الفروع (للمديرين فقط، يحتاج «كل الفروع»)", acts: ["v"], page: "bulkorder.html", only: true },
  { id: "ord_awd", name: "الترسية: أرخص موردين لكل صنف في الطلبية المجمّعة واختيار المورد وأوامر الشراء (للمديرين فقط، يحتاج «كل الفروع» + «يرى التكلفة والأرباح»)", acts: ["v"], page: "award.html", only: true },
  { id: "lic_mgr", name: "أوراق وتراخيص للإدارة: كل الفروع والصيادلة بالصور والبيانات الشخصية وإنذار الانتهاء (للمديرين فقط)؛ تعديل = التجديد وإضافة صيدلي ونقله وإيقافه", acts: ["v", "e"], page: "licences.html", only: true },
  { id: "unw_rep", name: "شيت الأصناف غير المرغوب فيها من كل الفروع وتصديره Excel (تعديل = «يُسمح بطلبه» لإيقاف خصم صنف من الطلبية)", acts: ["v", "e"], page: "unwanted.html" },
  { id: "rush", name: "ساعات الذروة: مبيعات وعدد فواتير كل ساعة ووزنها في كل فرع وأي فترة، بدون تكلفة (للمديرين، يحتاج «كل الفروع»)", acts: ["v"], page: "rush.html" },
  { id: "pricing", name: "مراجعة التسعير: تكلفة وسعر وربحية أصناف التجميل (يحتاج «كل الفروع» + «يرى التكلفة والأرباح»)؛ تعديل = تسجيل قرار المراجعة والربحية المقبولة", acts: ["v", "e"], page: "pricing.html" },
  { id: "stagnant", name: "حصر الرواكد والأوفر ستوك: كمية وتكلفة وسعر جمهور كل صنف راكد أو زائد وموردينه وفواتيره (يحتاج «كل الفروع» + «يرى التكلفة والأرباح»)", acts: ["v"], page: "stagnant.html" },
  { id: "pur_rep", name: "تقرير المشتريات: مشتريات ومرتجعات كل مورد وفئة ومتوسط الخصم في أي فترة (يحتاج «كل الفروع» + «يرى التكلفة والأرباح»)", acts: ["v"], page: "purreport.html" },
  { id: "tr_rep", name: "تقارير التحويلات: التحويلات المعلقة، والصادر والوارد لكل فرع كإجمالي وفئات في أي فترة (يحتاج «كل الفروع» + «يرى التكلفة والأرباح»)", acts: ["v"], page: "trreport.html" },
  { id: "tr_cfg", name: "تحويلات الفروع: الإعلام وحدود التنبيهات للجميع", acts: ["v"], page: "inventory.html" },
];
// screens shown to managers until the owner turns them off for that user (never to branches unless he turns them on)
export const MGR_DEFAULT = MODS.filter(m => m.mgr).map(m => m.id);
// shown to every user until the owner turns them off for that user
export const ALL_DEFAULT = MODS.filter(m => m.all).map(m => m.id);
// managers only (owner, 2026-12-28): turning it on for a branch account opens nothing
export const MGR_ONLY = MODS.filter(m => m.only).map(m => m.id);
export const allowed = (perm, kind, m, a = "v") => { if (kind === "branch" && MGR_ONLY.includes(m)) return false; const x = (perm || {})[m]; if (x && a in x) return !!x[a]; return a === "v" && (ALL_DEFAULT.includes(m) || (kind !== "branch" && MGR_DEFAULT.includes(m))); };
export const ACT_NAME = { v: "عرض", e: "تعديل", a: "اعتماد" };
export const KEY_ALL = "الإدارة (كل الفروع)", KEY_NOCOST = "الإدارة بدون تكلفة", KEY_PO = "المشتريات";
export const PO_MODS = ["po_rfq", "po_match", "po_award", "payables"];
export const TEMPLATES = {
  branch: { name: "فرع (نقطة بيع)", perm: { sales: { v: true }, cust: { v: true }, inventory: { v: true }, transfers: { v: true }, attendance: { v: true }, reports: { v: false } } },
  po: { name: "مدير مشتريات", perm: { inventory: { v: true }, transfers: { v: true }, po_rfq: { v: true, e: true }, po_match: { v: true, e: true }, po_award: { v: true, e: true }, reports: { v: true } } },
  dev: { name: "مطوّر", perm: { dev: { v: true }, reports: { v: false } } },
  acc: { name: "محاسب", perm: { sales: { v: true }, payables: { v: true, e: true }, reports: { v: true } } },
};

const waitUser = () => new Promise(r => { const off = onAuthStateChanged(auth, u => { off(); r(u); }); });
export const isOwnerUser = u => !!u && u.email === ADMIN_EMAIL && u.emailVerified;

// demo mode (?demo=1): invented users, no Firebase. demo = management, demo1..demo5 = branches
const DEMO_BR = { demo1: "الزاهر", demo2: "جعرانة", demo3: "الشرايع", demo4: "العمرة", demo5: "بطحاء" };
function demoSession() {
  let n = null; try { n = sessionStorage.getItem("eb_demo_user"); } catch (e) {}
  if (!n) return null;
  if (n === "demo") return { kind: "owner", owner: true, name: "الإدارة (تجريبي)", scope: "all", uid: "demo", keys: ["demo"], can: () => true };
  return { kind: "branch", name: "فرع " + DEMO_BR[n] + " (تجريبي)", scope: DEMO_BR[n], uid: n, keys: [n], can: (m, a = "v") => OPEN.includes(m) || allowed(TEMPLATES.branch.perm, "branch", m, a) };
}

let _sessP = null;

// synchronous non-secret session preview from sessionStorage (verified live by getSession())
export function getFastSession() {
  if (window.EB_DEMO) return demoSession();
  return window.EB_FAST ? window.EB_FAST.peekSession() : null;
}

async function fetchLiveSession(opts = {}) {
  if (window.EB_DEMO) {
    const ds = demoSession();
    if (ds) idleLock(ds);
    if (window.EB_FAST) {
      if (ds) window.EB_FAST.setCostSession(!!ds.owner);
      if (ds) window.EB_FAST.saveSession(ds, { perm: ds.kind === "branch" ? TEMPLATES.branch.perm : {}, open: OPEN, allDef: ALL_DEFAULT, mgrDef: MGR_DEFAULT });
      else await window.EB_FAST.clearAll();
    }
    return ds;
  }
  if (opts.checkRedirect) { try { await adminRedirectResult(); } catch (e) {} }
  const u = await waitUser();
  if (!u || u.isAnonymous) {
    if (window.EB_FAST) await window.EB_FAST.clearAll();
    return null;
  }
  window.EB_TOKEN = () => u.getIdToken();
  if (isOwnerUser(u)) {
    let keys = [];
    try { const s = await fs.getDoc(fs.doc(db, "secure", "scopes")); if (s.exists()) keys = [JSON.parse(s.data().v)[KEY_ALL]].filter(Boolean); } catch (e) {}
    const out = { kind: "owner", owner: true, name: "المدير العام", scope: "all", uid: u.uid, user: u, keys, can: () => true };
    if (window.EB_FAST) window.EB_FAST.setCostSession(true);
    if (window.EB_FAST) window.EB_FAST.saveSession(out, { open: OPEN, allDef: ALL_DEFAULT, mgrDef: MGR_DEFAULT });
    return out;
  }
  const [uSnap, kSnap] = await Promise.all([
    fs.getDoc(fs.doc(db, "users", u.uid)).catch(() => null),
    fs.getDoc(fs.doc(db, "keys", u.uid)).catch(() => null),
  ]);
  const p = uSnap && uSnap.exists() ? uSnap.data() : null;
  if (!p || !p.active) {
    if (window.EB_FAST) await window.EB_FAST.clearAll();
    return { kind: "blocked", name: p ? p.name : "", user: u, keys: [], can: () => false };
  }
  const keys = kSnap && kSnap.exists() ? (kSnap.data().k || []) : [];
  const out = { kind: p.kind, name: p.name, scope: p.scope || "", uid: u.uid, user: u, profile: p, keys, can: (m, a = "v") => OPEN.includes(m) || allowed(p.perm, p.kind, m, a) };
  if (window.EB_FAST) window.EB_FAST.setCostSession(!!p.cost || PO_MODS.some(m => allowed(p.perm, p.kind, m)));
  idleLock(out);
  if (window.EB_FAST) window.EB_FAST.saveSession(out, { perm: p.perm, open: OPEN, allDef: ALL_DEFAULT, mgrDef: MGR_DEFAULT });
  return out;
}

// the signed-in user, or null. kind: owner | branch | manager | blocked
export function getSession(opts = {}) {
  if (opts.fresh || !_sessP) _sessP = fetchLiveSession(opts).then(s => { if (window.EB_FAST) window.EB_FAST.setLive(s).catch(() => {}); return s; }).catch(e => { _sessP = null; throw e; });
  return _sessP;
}

// branch screens lock after 15 minutes without use and ask for the password again (owner's decision 2026-12-19).
// The last-use time is shared by the tabs of this browser (localStorage) so a busy tab keeps the others open.
const IDLE_MS = 15 * 60 * 1000, IDLE_KEY = "eb_last_use";
let _idleOn = false;
function idleLock(s) {
  if (_idleOn || !s || s.kind !== "branch") return;
  _idleOn = true;
  const now = () => Date.now();
  const last = () => { try { return +localStorage.getItem(IDLE_KEY) || 0; } catch (e) { return 0; } };
  const lock = async () => {
    _idleOn = false;
    try { localStorage.removeItem(IDLE_KEY); } catch (e) {}
    try { await logoutAll(); } catch (e) {}
    location.replace(window.EB_FAST ? window.EB_FAST.loginUrl() : "./");
  };
  if (last() && now() - last() > IDLE_MS) { lock(); return; }
  let t = 0;
  const touch = () => { const n = now(); if (n - t > 15000) { t = n; try { localStorage.setItem(IDLE_KEY, String(n)); } catch (e) {} } };
  touch();
  ["pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(ev => addEventListener(ev, touch, { passive: true, capture: true }));
  const iv = setInterval(() => { if (now() - last() > IDLE_MS) { clearInterval(iv); lock(); } }, 30000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && now() - last() > IDLE_MS) { clearInterval(iv); lock(); } });
}

// the sign-in always ends when the browser is closed: the password is asked once each time the app is opened
// (owner's decision 2026-12-19). `remember` now only keeps the username on this device.
export async function userLogin(username, pw, remember = true) {
  _sessP = null;
  const name = String(username || "").trim().toLowerCase();
  if (!name || !pw) throw new Error("اكتب اسم المستخدم وكلمة المرور.");
  if (window.EB_DEMO) {
    if (pw !== "demo" || !(name === "demo" || DEMO_BR[name])) throw new Error("في النسخة التجريبية: اسم المستخدم demo أو demo1 إلى demo5، وكلمة المرور demo.");
    try { sessionStorage.setItem("eb_demo_user", name); localStorage.setItem(IDLE_KEY, String(Date.now())); } catch (e) {}
    if (window.EB_FAST) await window.EB_FAST.ensureUid(name);
    return;
  }
  let l = null;
  try { const d = await fs.getDoc(fs.doc(db, "logins", name)); l = d.exists() ? d.data() : null; } catch (e) { throw new Error("تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى."); }
  if (!l || !l.email) throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة.");
  await setPersistence(auth, browserSessionPersistence);
  try { await signInWithEmailAndPassword(auth, l.email, pw); }
  catch (e) {
    if (e.code === "auth/too-many-requests") throw new Error("محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.");
    if (e.code === "auth/network-request-failed") throw new Error("مشكلة في الإنترنت، حاول مرة أخرى.");
    throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة.");
  }
  try { localStorage.setItem(IDLE_KEY, String(Date.now())); } catch (e) {}
  logAct("دخول");
}
export const ownerLogin = () => adminLogin();

export async function logoutAll() {
  _sessP = null;
  if (window.EB_FAST) { try { await window.EB_FAST.clearAll(); } catch (e) {} }
  try { sessionStorage.removeItem("eb_demo_user"); localStorage.removeItem("eb_dash"); localStorage.removeItem("eb_demo"); } catch (e) {}
  if (!window.EB_DEMO) await signOut(auth);
}

// activity log (the owner reads it in users.html)
export async function logAct(what) {
  const u = auth.currentUser; if (window.EB_DEMO || !u || u.isAnonymous || isOwnerUser(u)) return;
  try { await fs.addDoc(fs.collection(db, "activity"), { uid: u.uid, what: String(what).slice(0, 120), at: fs.serverTimestamp(), ua: navigator.userAgent.slice(0, 120) }); } catch (e) {}
}
