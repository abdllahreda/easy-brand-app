// طلبات التحويل بين الفروع (Firestore collection tr_req), used by inventory.html?s=trans.
// A branch asks another branch for an item; the other branch approves (maybe a smaller quantity) or rejects,
// and both sides can write a note the other side sees. firestore.rules enforce who may do what.
// Demo mode (?demo=1) keeps the requests in this browser only (localStorage), no Firebase.
import { auth, db, fs } from "./common.js";
import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : null);
const fix = (id, d) => ({ ...d, id, at: toMs(d.at), okAt: toMs(d.okAt), recAt: toMs(d.recAt), upd: toMs(d.upd) });

// a request sent with an order says whose order it was (owner, 2026-12-29): the combined orders of the management are signed «طلبية مجمّعة · », and the older ones carried the pharmacy's wording
const whose = r => r.note === "من طلبية الفرع" && String(r.byName || "").startsWith("طلبية مجمّعة · ") ? { ...r, note: "من طلبية مجمّعة (الإدارة)" } : r;

// ---------- demo: this browser only ----------
const DK = "eb_demo_tr", DBK = "eb_demo_tr_banner";
const dLoad = () => { try { return JSON.parse(localStorage.getItem(DK)) || []; } catch (e) { return []; } };
const dSave = a => { try { localStorage.setItem(DK, JSON.stringify(a)); } catch (e) {} dispatchEvent(new Event("eb_tr")); };
const demoUid = () => { try { return sessionStorage.getItem("eb_demo_user") || "demo"; } catch (e) { return "demo"; } };
const DEMO = {
  watch(scope, cb) {
    const go = () => cb(dLoad().filter(r => scope === "all" || r.from === scope || r.to === scope).map(whose));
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
  // all-branches users see every request; a branch sees only its own incoming/outgoing requests (owner's decision).
  // Firestore counts every document a listener loads (50,000 free reads a day), so a page that opens again in the same
  // browser session starts from the encrypted device copy (EB_FAST: never for a session that can see cost, gone when the
  // browser closes) and listens only to what changed since: every create / update sets `upd` to the server time.
  // Without a copy, or if that query is refused (index missing), it listens to the whole list as before.
  watch(scope, cb, onErr) {
    const all = scope === "all", uid = auth.currentUser && auth.currentUser.uid, F = window.EB_FAST;
    let offs = [], stop = false, timer = 0, base = new Map();
    const sides = all ? { all: [] } : { from: [fs.where("from", "==", scope)], to: [fs.where("to", "==", scope)] };
    const listen = since => {
      const parts = {}, ready = {}; let failed = false;
      const send = () => {
        const m = new Map(base); for (const p of Object.values(parts)) for (const r of p) m.set(r.id, r);
        const list = [...m.values()].map(whose); cb(list.slice());
        if (F && uid && Object.keys(sides).every(k => ready[k])) { clearTimeout(timer); timer = setTimeout(() => keep(list), 1500); }
      };
      offs = Object.entries(sides).map(([k, w]) => onSnapshot(fs.query(col(), ...w, ...(since ? [fs.where("upd", ">=", since)] : [])), s => {
        if (stop || failed) return;
        parts[k] = s.docs.map(d => fix(d.id, d.data())); ready[k] = !s.metadata.hasPendingWrites && !s.metadata.fromCache; send();
      }, e => {
        if (stop || failed) return;
        if (!since) { if (onErr) onErr(e); return; }
        failed = true; offs.forEach(f => f()); base = new Map(); listen(null);
      }));
    };
    const keep = list => {
      const top = list.reduce((a, r) => Math.max(a, r.upd || 0), 0);
      if (!stop && top) F.setData(uid, "tr_req", { scope, top, list }).catch(() => {});
    };
    (async () => {
      let c = null; if (F && uid) try { c = await F.getData(uid, "tr_req"); } catch (e) {}
      if (stop) return;
      const ok = c && c.scope === scope && c.top > 0 && Array.isArray(c.list);
      if (ok) base = new Map(c.list.map(r => [r.id, r]));
      listen(ok ? fs.Timestamp.fromMillis(c.top - 120000) : null);   // two minutes back: writes that finished out of order
    })();
    return () => { stop = true; clearTimeout(timer); offs.forEach(f => f()); };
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
