// طلبات التحويل بين الفروع (Firestore collection tr_req), used by inventory.html?s=trans.
// A branch asks another branch for an item; the other branch approves (maybe a smaller quantity) or rejects,
// and both sides can write a note the other side sees. firestore.rules enforce who may do what.
// Demo mode (?demo=1) keeps the requests in this browser only (localStorage), no Firebase.
import { auth, db, fs } from "./common.js";
import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : null);
const fix = (id, d) => ({ ...d, id, at: toMs(d.at), okAt: toMs(d.okAt), recAt: toMs(d.recAt), upd: toMs(d.upd) });

// ---------- demo: this browser only ----------
const DK = "eb_demo_tr", DBK = "eb_demo_tr_banner";
const dLoad = () => { try { return JSON.parse(localStorage.getItem(DK)) || []; } catch (e) { return []; } };
const dSave = a => { try { localStorage.setItem(DK, JSON.stringify(a)); } catch (e) {} dispatchEvent(new Event("eb_tr")); };
const demoUid = () => { try { return sessionStorage.getItem("eb_demo_user") || "demo"; } catch (e) { return "demo"; } };
const DEMO = {
  watch(scope, cb) {
    const go = () => cb(dLoad().filter(r => scope === "all" || r.from === scope || r.to === scope || r.status === "pending" || r.status === "rejected" || r.status === "dismissed"));
    addEventListener("eb_tr", go); addEventListener("storage", go); setTimeout(go);
    return () => { removeEventListener("eb_tr", go); removeEventListener("storage", go); };
  },
  async create(d) { const a = dLoad(), now = Date.now(), id = "d" + now + "_" + Math.random().toString(36).slice(2, 6); a.push({ ...d, id, by: demoUid(), at: now, upd: now, status: "pending" }); dSave(a); return id; },
  async update(id, patch) {
    const a = dLoad(), r = a.find(x => x.id === id); if (!r) throw new Error("not found");
    for (const [k, v] of Object.entries(patch)) r[k] = v === "@now" ? Date.now() : v === "@uid" ? demoUid() : v;
    r.upd = Date.now(); dSave(a);
  },
  watchBanner(cb) {
    const go = () => { let v = null; try { v = JSON.parse(localStorage.getItem(DBK)); } catch (e) {} cb(v); };
    addEventListener("eb_tr_b", go); addEventListener("storage", go); setTimeout(go);
    return () => { removeEventListener("eb_tr_b", go); removeEventListener("storage", go); };
  },
  async saveBanner(text, byName, opts) {
    const o = opts || {};
    const d = { text: String(text || "").trim(), byName: byName || "", at: Date.now() };
    if (o.urgLimit > 0) d.urgLimit = Math.min(500, Math.floor(+o.urgLimit));
    if (o.clnLimit > 0) d.clnLimit = Math.min(1000, Math.floor(+o.clnLimit));
    try { localStorage.setItem(DBK, JSON.stringify(d)); } catch (e) {}
    dispatchEvent(new Event("eb_tr_b"));
  },
};

// ---------- live: Firestore ----------
const col = () => fs.collection(db, "tr_req");
const bDoc = () => fs.doc(db, "tr_cfg", "banner");
const LIVE = {
  // all-branches users see every request; a branch sees its own incoming/outgoing requests plus pending/rejected requests across branches (for overlap & rejection-reason alerts)
  watch(scope, cb, onErr) {
    const parts = {}, send = () => { const m = new Map(); for (const p of Object.values(parts)) for (const r of p) m.set(r.id, r); cb([...m.values()]); };
    const qs = scope === "all" ? { all: col() } : {
      from: fs.query(col(), fs.where("from", "==", scope)),
      to: fs.query(col(), fs.where("to", "==", scope)),
      shared: fs.query(col(), fs.where("status", "in", ["pending", "rejected", "dismissed"])),
    };
    const offs = Object.entries(qs).map(([k, q]) => onSnapshot(q, s => { parts[k] = s.docs.map(d => fix(d.id, d.data())); send(); }, e => { if (k !== "shared" && onErr) onErr(e); }));
    return () => offs.forEach(f => f());
  },
  async create(d) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    const ref = await fs.addDoc(col(), { ...d, by: u.uid, at: fs.serverTimestamp(), upd: fs.serverTimestamp(), status: "pending" });
    return ref.id;
  },
  async update(id, patch) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    const p = { upd: fs.serverTimestamp() };
    for (const [k, v] of Object.entries(patch)) p[k] = v === "@now" ? fs.serverTimestamp() : v === "@uid" ? u.uid : v;
    await fs.updateDoc(fs.doc(db, "tr_req", id), p);
  },
  watchBanner(cb) {
    return onSnapshot(bDoc(), s => { cb(s.exists() ? { ...s.data(), at: toMs(s.data().at) } : null); }, () => {});
  },
  async saveBanner(text, byName, opts) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    const o = opts || {};
    const d = { text: String(text || "").trim().slice(0, 600), by: u.uid, byName: String(byName || "").slice(0, 80), at: fs.serverTimestamp() };
    if (o.urgLimit > 0) d.urgLimit = Math.min(500, Math.floor(+o.urgLimit));
    if (o.clnLimit > 0) d.clnLimit = Math.min(1000, Math.floor(+o.clnLimit));
    await fs.setDoc(bDoc(), d);
  },
};

window.EB_TR = window.EB_DEMO ? DEMO : LIVE;
