// Storage and data of «اعمل طلبية الفرع» (order.html) and «طلبيات الفروع» (brorders.html).
// Orders: Firestore `br_ord` (rules: a branch creates and reads its own, `ord_rep` reads all). Manager's rates: `br_ord_cfg/rates`.
// The daily sales are encrypted (dash/ord_index + ord_p*, no cost); stock is the inventory data every branch already has. Demo: this browser only.
import { auth, db, fs } from "./common.js";
import { documentId } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import "./transfers.js";
import { prepare } from "./orders-calc.js";

const FS = "https://firestore.googleapis.com/v1/projects/easy-brand-pharmacy/databases/(default)/documents/dash/", KEY = "AIzaSyD96bvj4fblhHn5kb546xepydnPZ5-Kd8s";
const b64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fm = v => (Math.round(v * 10) / 10).toLocaleString("en-US");
const p2 = n => String(n).padStart(2, "0");
export const when = ms => { if (!ms) return "—"; const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const nrm = t => String(t ?? "").toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
export const dq = h => window.EB_DEMO ? h + (h.includes("?") ? "&" : "?") + "demo=1" : h;
let tt; export const toast = m => { const el = document.getElementById("toast"); el.textContent = m; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("on"), 3800); };

export const BRS = ["الزاهر", "جعرانة", "الشرايع", "العمرة", "بطحاء"];

// ---------- encrypted data ----------
async function getDoc(id) { const r = await fetch(EB_URL(FS, id, KEY), { cache: "no-store", headers: await EB_HDR() }); if (!r.ok) throw new Error("HTTP " + r.status); return (await r.json()).fields || {}; }
const val = (f, k) => f[k] ? f[k].stringValue : "";
const openAes = async (key, i, c) => crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(i) }, key, b64(c));
const unzip = async buf => JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
const partsOf = async ids => (await Promise.all(ids.map(id => getDoc(id).then(d => d.part.stringValue)))).join("");
async function* keysOf(v, keys, uid) {   // every (entry, key) a data password of this user may open
  for (const pw of keys) { const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey", "deriveBits"]); for (const e of v.entries) yield [e, await EB_FAST.deriveKey(uid, pw, e.s, v.iter, base)]; }
}
async function openStd(v, keys, uid) {   // the usual format of the dash documents: { entries: [{ s, ci, cc, i, parts | c }] }
  for await (const [e, key] of keysOf(v, keys, uid)) { try { await openAes(key, e.ci, e.cc); } catch (x) { continue; } return unzip(await openAes(key, e.i, e.c || await partsOf(e.parts))); }
  return null;
}
// any other document set of `dash` in the usual format (never kept on the device). -> { data, time } or null when none of this user's passwords opens it
export async function openDash(s, name) { const f = await getDoc(name + "_index"), data = await openStd(JSON.parse(val(f, "vault")), s.keys, s.uid); return data && { data, time: val(f, "data_time") }; }
export async function loadSales(s, j) {
  const f = await getDoc("ord_index"), stamp = val(f, "stamp") + "|" + j, hit = await EB_FAST.getData(s.uid, "ord");
  if (hit && hit.stamp === stamp) return prepare(hit.data);
  const v = JSON.parse(val(f, "vault"));
  for await (const [e, key] of keysOf(v, s.keys, s.uid)) {
    let ks; try { ks = JSON.parse(new TextDecoder().decode(await openAes(key, e.i, e.c))); } catch (x) { continue; }
    if (!ks[j]) continue;
    const data = await unzip(await openAes(await crypto.subtle.importKey("raw", b64(ks[j]), "AES-GCM", false, ["decrypt"]), v.sets[j].i, await partsOf(v.sets[j].parts)));
    EB_FAST.setData(s.uid, "ord", { stamp, data }).catch(() => {});
    return prepare(data);
  }
  return null;
}
// the daily sales of EVERY pharmacy («عمل طلبيات مجمّعة»): only a management data password opens them all. -> [prepared set per pharmacy] or null
export async function loadAllSales(s) {
  const f = await getDoc("ord_index"), stamp = val(f, "stamp") + "|all", hit = await EB_FAST.getData(s.uid, "ord_all");
  if (hit && hit.stamp === stamp) return hit.data.map(prepare);
  const v = JSON.parse(val(f, "vault"));
  for await (const [e, key] of keysOf(v, s.keys, s.uid)) {
    let ks; try { ks = JSON.parse(new TextDecoder().decode(await openAes(key, e.i, e.c))); } catch (x) { continue; }
    if (!v.sets.every((_, j) => ks[j])) continue;
    const data = await Promise.all(v.sets.map(async (t, j) => unzip(await openAes(await crypto.subtle.importKey("raw", b64(ks[j]), "AES-GCM", false, ["decrypt"]), t.i, await partsOf(t.parts)))));
    EB_FAST.setData(s.uid, "ord_all", { stamp, data }).catch(() => {});
    return data.map(prepare);
  }
  return null;
}
// items + today's stock of every pharmacy, with the 5-minute update on top. -> { branches, rules, cost (this user sees cost), px (prices as in «أرصدة وأسعار الأصناف», [item index, ...]), items: [{ c, n, k, bc, st, mo (sales a month), cl (movement), mn (minimum) }], time, inc: [open ICP transfers] }
export const phThumb = (code, name, cls) => (code && window.EB_PHOTO) ? EB_PHOTO.thumb(code, name, cls) : "";
export const phWrap = (code, name, html, cls) => (code && window.EB_PHOTO) ? EB_PHOTO.wrap(code, name, html, cls) : html;
export const phInit = (s, onReady) => window.EB_PHOTO && EB_PHOTO.init ? EB_PHOTO.init(s, onReady) : Promise.resolve(null);

export async function loadStock(s) {
  const f = await getDoc("inv_index"), stamp = val(f, "stamp"), hit = await EB_FAST.getData(s.uid, "inv");
  let D = hit && hit.stamp === stamp ? hit.data : null;
  if (!D) { D = await openStd(JSON.parse(val(f, "vault")), s.keys, s.uid); if (!D) return null; EB_FAST.setData(s.uid, "inv", { stamp, data: D }).catch(() => {}); }
  if (D.ph) window.EB_PHOTO_DATA = () => D.ph;
  const st = new Map(D.stock.map(r => [r[0], r[1]])), more = new Map(D.stock.map(r => [r[0], r])); let L = null;
  try { const g = await getDoc("inv_live"); if (val(g, "base") === stamp && g.vault) L = await openStd(JSON.parse(val(g, "vault")), s.keys, s.uid); } catch (e) {}
  if (L) for (const [i, a] of L.s) st.set(i, a);
  const zero = D.branches.map(() => 0);
  return { branches: D.branches, rules: D.rules, cost: D.scope === "all" && D.cost !== false, px: D.px || [], items: D.items.map((x, i) => { const m = more.get(i) || []; return { c: String(x[0]), n: x[1], k: x[2], bc: x[3], st: st.get(i) || zero, mo: m[2] || zero, cl: m[3] || [], mn: m[4] || zero }; }), time: (L || D).data_time, inc: ((L && L.inc) || D.inc || []).filter(v => v && v.st === "open") };
}
export function roadTo(K, j) {   // boxes sent to pharmacy j in ICP and not received yet, by item code
  const m = new Map(), is = v => typeof v === "number" ? v === j : v === K.branches[j];
  for (const v of K.inc) if (is(v.to)) for (const [x, q] of v.items || []) { const c = typeof x === "number" ? (K.items[x] || {}).c : String(x); if (c && q > 0) m.set(c, (m.get(c) || 0) + q); }
  return m;
}

// ---------- orders and rates ----------
// an order cancelled by the management is kept as handled and signed with this word: the rules let only the pharmacy side write «cancelled», and only while it is open
const GONE = "ملغية · ";
const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : null);
const fix = (id, d) => { let lines = []; try { lines = JSON.parse(d.rows) || []; } catch (e) {} const o = { ...d, id, at: toMs(d.at), upd: toMs(d.upd), revAt: toMs(d.revAt), lines }; delete o.rows; if (o.status === "done" && String(o.revByName || "").startsWith(GONE)) { o.status = "cancelled"; o.goneBy = o.revByName.slice(GONE.length); } return o; };
const stampId = ms => new Date(ms).toISOString().replace(/\D/g, "").slice(0, 14);   // document ids start with the time, so a range of days needs no extra index
const newId = () => stampId(Date.now()) + "_" + Math.random().toString(36).slice(2, 8);
const DK = "eb_demo_br_ord", DC = "eb_demo_ord_cfg", ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const me = () => window.EB_DEMO ? sessionStorage.getItem("eb_demo_user") || "demo" : auth.currentUser.uid;
const col = () => fs.collection(db, "br_ord"), cfgDoc = () => fs.doc(db, "br_ord_cfg", "rates");

// o = { br, cov, from, to, cats, lines (packed), byName }; tr = [{ to, code, name, qty }] transfer requests sent with it: all saved together or not at all
export async function sendOrder(o, tr) {
  const { lines, ...head } = o, d = { ...head, n: lines.filter(l => l.q > 0).length, boxes: lines.reduce((a, l) => a + l.q, 0), rows: JSON.stringify(lines), by: me(), status: "open" };
  const T = tr.map(t => ({ from: o.br, to: t.to, code: String(t.code).slice(0, 40), name: String(t.name).slice(0, 200), qty: t.qty, note: String(o.byName).startsWith("طلبية مجمّعة · ") ? "من طلبية مجمّعة (الإدارة)" : "من طلبية الفرع", byName: o.byName }));
  if (window.EB_DEMO) { const now = Date.now(); put(DK, [...ls(DK, []), { ...d, id: newId(), at: now, upd: now }]); for (const t of T) await EB_TR.create(t); return; }
  if (T.length > 480) throw new Error("too many transfers");
  const b = fs.writeBatch(db), now = fs.serverTimestamp();
  b.set(fs.doc(col(), newId()), { ...d, at: now, upd: now });
  for (const t of T) b.set(fs.doc(fs.collection(db, "tr_req")), { ...t, by: d.by, at: now, upd: now, status: "pending" });
  await b.commit();
}
const read = async (...w) => (await fs.getDocs(fs.query(col(), ...w))).docs.map(x => fix(x.id, x.data())), since = days => stampId(Date.now() - days * 864e5);
const demoAll = () => ls(DK, []).map(x => fix(x.id, x));
export const branchOrders = async (br, days = 60) => window.EB_DEMO ? demoAll().filter(o => o.br === br) : read(fs.where("br", "==", br), fs.where(documentId(), ">=", since(days)));
// every order whatever its state («سجل الطلبيات»)
export const allOrders = async days => window.EB_DEMO ? demoAll() : read(fs.where(documentId(), ">=", since(days)));
export const goneText = o => `ملغية${o.goneBy ? " · ألغاها " + o.goneBy : ""} · ${when(o.goneBy ? o.revAt : o.upd)}`;
export const openOrders = async () => window.EB_DEMO ? demoAll().filter(o => o.status === "open") : read(fs.where("status", "==", "open"));
export const doneOrders = async (days = 60) => (window.EB_DEMO ? demoAll() : await read(fs.where("status", "==", "done"), fs.where(documentId(), ">=", since(days)))).filter(o => o.status === "done");
export async function setStatus(ids, status, byName) {
  if (window.EB_DEMO) { put(DK, ls(DK, []).map(o => ids.includes(o.id) ? { ...o, status, upd: Date.now(), ...(byName ? { revByName: byName, revAt: Date.now() } : {}) } : o)); return; }
  const b = fs.writeBatch(db), now = fs.serverTimestamp();
  for (const id of ids) b.update(fs.doc(col(), id), { status, upd: now, ...(byName ? { revBy: me(), revByName: byName, revAt: now } : {}) });
  await b.commit();
}
// ---------- cancelling a combined order (bulk-cancel.js) ----------
// the transfer requests an order created: written in the same batch, so they carry exactly its time, sender and pharmacy
export async function transfersOf(orders) {
  if (window.EB_DEMO) return ls("eb_demo_tr", []).filter(t => orders.some(o => t.from === o.br && t.byName === o.byName && t.at >= o.at && t.at < o.at + 3000));
  const T = fs.collection(db, "tr_req"), ms = v => fs.Timestamp.fromMillis(v);
  return (await Promise.all(orders.map(async o => (await fs.getDocs(fs.query(T, fs.where("at", ">=", ms(o.at)), fs.where("at", "<", ms(o.at + 1))))).docs.map(x => ({ ...x.data(), id: x.id })).filter(t => t.from === o.br && t.by === o.by)))).flat();
}
async function inBatches(L, ref, patch) { for (let i = 0; i < L.length; i += 200) { const b = fs.writeBatch(db); for (const x of L.slice(i, i + 200)) b.update(ref(x), patch(x)); await b.commit(); } }
export async function cancelTransfers(L) {
  if (window.EB_DEMO) { for (const t of L) await EB_TR.update(t.id, { status: "cancelled" }); return; }
  const now = fs.serverTimestamp(), ref = t => fs.doc(db, "tr_req", t.id);
  // an approved one goes back to waiting first (the giving side's step), then it is cancelled (the asking side's step)
  await inBatches(L.filter(t => t.status === "approved"), ref, () => ({ status: "pending", okBy: me(), okAt: now, upd: now }));
  await inBatches(L, ref, () => ({ status: "cancelled", upd: now }));
}
export async function cancelOrders(orders, s) {
  const L = orders.filter(o => o.status !== "cancelled"), byName = (GONE + (s.name || "الإدارة")).slice(0, 80);
  if (window.EB_DEMO || s.owner || s.can("ord_rep", "e")) return setStatus(L.map(o => o.id), "done", byName);
  return setStatus(L.map(o => o.id), "cancelled");
}
export async function loadRates() { if (window.EB_DEMO) return ls(DC, { st: {}, hi: false }); const d = await fs.getDoc(cfgDoc()), x = d.exists() ? d.data() : {}; return { st: x.st || {}, hi: !!x.hi }; }
export async function saveRates(c, byName) { if (window.EB_DEMO) return put(DC, c); await fs.setDoc(cfgDoc(), { st: c.st, hi: !!c.hi, by: me(), byName, at: fs.serverTimestamp() }); }
// sales registered only to get rid of the item («أصناف غير مرغوب فيها») between two days: [{ c code, br, q, d day }], or null when they cannot be read
export async function loadUnwanted(from, to) {
  const a = Date.parse(from + "T00:00:00+03:00"), b = Date.parse(to + "T00:00:00+03:00") + 864e5; let rows;
  try { rows = window.EB_DEMO ? ls("eb_demo_unw", []).filter(r => r.at >= a && r.at < b) : (await fs.getDocs(fs.query(fs.collection(db, "unw"), fs.where("at", ">=", fs.Timestamp.fromMillis(a)), fs.where("at", "<", fs.Timestamp.fromMillis(b))))).docs.map(d => d.data()); } catch (e) { return null; }
  return rows.filter(r => r.status === "active" && r.code && r.qty > 0).map(r => ({ c: String(r.code), br: r.br, q: r.qty, d: new Date(toMs(r.at) + 108e5).toISOString().slice(0, 10) }));   // the day in Riyadh
}
