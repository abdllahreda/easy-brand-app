// جرد قريب الصلاحية (Near Expiry Stock Taking — Firestore collection ne_stock/{branch}).
// One document per branch (`ne_stock/{branch}`) holds a map `items` keyed by `<safeCode>__<YYYY-MM>`:
//   - Only 1 Firestore read when a branch opens the screen (5 reads for management) — saves >99% reads.
//   - Natural duplicate prevention per (branch, item code, expiry month YYYY-MM).
//   - Concurrent edits to different items in the same branch merge safely via setDoc({merge:true}) / updateDoc(deleteField).
// Demo mode (?demo=1) keeps branch inventories in this browser only (localStorage eb_demo_ne_stock).
import { auth, db, fs } from "./common.js";
import { onSnapshot, deleteField } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const neKey = (code, exp) =>
  String(code || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_") + "__" + String(exp || "").trim();

const toMs = t => (t && t.toMillis ? t.toMillis() : typeof t === "number" ? t : null);

function unpackBranchDoc(branch, data) {
  const items = (data && data.items && typeof data.items === "object") ? data.items : {};
  const out = [];
  for (const [k, v] of Object.entries(items)) {
    if (!v || typeof v !== "object" || !v.code || !v.exp) continue;
    const qty = Number(v.qty);
    if (!(qty > 0)) continue;
    out.push({
      id: k,
      br: branch,
      code: String(v.code),
      name: String(v.name || v.code),
      bc: String(v.bc || ""),
      cat: String(v.cat || ""),
      exp: String(v.exp), // canonical YYYY-MM
      qty,
      note: String(v.note || ""),
      by: String(v.by || ""),
      byName: String(v.byName || ""),
      at: toMs(v.at),
      upd: toMs(v.upd),
    });
  }
  return out;
}

function cleanEntry(d, uid) {
  const exp = String(d.exp || "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(exp)) throw new Error("invalid exp");
  const qty = Math.round(Number(d.qty) * 100) / 100;
  if (!(isFinite(qty) && qty > 0 && qty <= 100000)) throw new Error("invalid qty");
  const now = Date.now();
  return {
    code: String(d.code || "").trim().slice(0, 40),
    name: String(d.name || d.code || "").trim().slice(0, 200),
    bc: String(d.bc || "").trim().slice(0, 40),
    cat: String(d.cat || "").trim().slice(0, 40),
    exp,
    qty,
    note: String(d.note || "").trim().slice(0, 300),
    by: String(d.by || uid || "").slice(0, 80),
    byName: String(d.byName || "").trim().slice(0, 80),
    at: typeof d.at === "number" && d.at > 0 ? d.at : now,
    upd: now,
  };
}

// ---------- demo: this browser only (seeded with realistic sample entries on first visit) ----------
const DK = "eb_demo_ne_stock";
const demoUid = () => { try { return sessionStorage.getItem("eb_demo_user") || "demo"; } catch (e) { return "demo"; } };
const ymOff = m => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + m);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

function dSeed() {
  const now = Date.now();
  const mk = (br, code, name, bc, cat, mOff, qty, note, byName) => {
    const exp = ymOff(mOff);
    return [br, neKey(code, exp), { code, name, bc, cat, exp, qty, note, by: "demo", byName, at: now - Math.abs(mOff) * 36e5, upd: now }];
  };
  const rows = [
    mk("الزاهر", "9999999", "DEMO PANADOL-LIKE EXTRA 24 TAB", "6280000099999", "دواء", 1, 2, "رف 3", "فرع الزاهر"),
    mk("الزاهر", "9999999", "DEMO PANADOL-LIKE EXTRA 24 TAB", "6280000099999", "دواء", 2, 4, "تاريخ تاني مختلف", "فرع الزاهر"),
    mk("الزاهر", "9000098", "DEMO BROno 5 MG 60 GEL", "6281000000518", "دواء", 3, 1, "", "فرع الزاهر"),
    mk("الزاهر", "9001099", "DEMO SOde 60 CAP", "6281000005809", "مستلزمات", 2, 3, "", "فرع الزاهر"),
    mk("الزاهر", "9000014", "DEMO CIri 10 CAP", "6281000000074", "حليب", 4, 2, "قريب صلاحية", "فرع الزاهر"),
    mk("جعرانة", "9000063", "DEMO TOso 500 MG 30 CAP", "6281000000333", "دواء", 1, 3, "", "فرع جعرانة"),
    mk("الشرايع", "9000049", "DEMO DEpen 250 MG 10 SYRUP", "6281000000259", "دواء", 2, 2, "", "فرع الشرايع"),
    mk("العمرة", "9000028", "DEMO DEtra 100 MG 30 DROPS", "6281000000148", "شركات", 3, 5, "", "فرع العمرة"),
    mk("بطحاء", "9000084", "DEMO MOmo 1 G 10 DROPS", "6281000000444", "شركات", 1, 2, "", "فرع بطحاء"),
  ];
  const map = {};
  for (const [br, k, v] of rows) {
    if (!map[br]) map[br] = { items: {}, upd: now };
    map[br].items[k] = v;
  }
  try { localStorage.setItem(DK, JSON.stringify(map)); } catch (e) {}
  return map;
}

function dLoad() {
  try {
    const raw = localStorage.getItem(DK);
    if (raw) return JSON.parse(raw) || {};
  } catch (e) {}
  return dSeed();
}
function dSave(m) {
  try { localStorage.setItem(DK, JSON.stringify(m)); } catch (e) {}
  dispatchEvent(new Event("eb_ne_stock"));
}

const DEMO = {
  neKey,
  watch(scope, cb) {
    const go = () => {
      const m = dLoad(), out = [];
      for (const [br, doc] of Object.entries(m)) {
        if (scope !== "all" && br !== scope) continue;
        out.push(...unpackBranchDoc(br, doc));
      }
      cb(out);
    };
    addEventListener("eb_ne_stock", go);
    addEventListener("storage", go);
    setTimeout(go);
    return () => { removeEventListener("eb_ne_stock", go); removeEventListener("storage", go); };
  },
  async getAllOnce() {
    const m = dLoad(), out = [];
    for (const [br, doc] of Object.entries(m)) out.push(...unpackBranchDoc(br, doc));
    return out;
  },
  async upsert(br, d) {
    const m = dLoad();
    const entry = cleanEntry(d, demoUid());
    const k = neKey(entry.code, entry.exp);
    if (!m[br]) m[br] = { items: {}, upd: Date.now() };
    m[br].items[k] = entry;
    m[br].upd = Date.now();
    dSave(m);
    return k;
  },
  async remove(br, key) {
    const m = dLoad();
    if (m[br] && m[br].items && key in m[br].items) {
      delete m[br].items[key];
      m[br].upd = Date.now();
      dSave(m);
    }
  },
};

// ---------- live: Firestore ne_stock/{branch} ----------
const LIVE = {
  neKey,
  watch(scope, cb, onErr) {
    if (scope === "all") {
      return onSnapshot(fs.collection(db, "ne_stock"), snap => {
        const out = [];
        snap.forEach(d => out.push(...unpackBranchDoc(d.id, d.data())));
        cb(out);
      }, e => onErr && onErr(e));
    }
    return onSnapshot(fs.doc(db, "ne_stock", scope), snap => {
      cb(snap.exists() ? unpackBranchDoc(snap.id, snap.data()) : []);
    }, e => onErr && onErr(e));
  },
  async getAllOnce() {
    try {
      const snap = await fs.getDocs(fs.collection(db, "ne_stock"));
      const out = [];
      snap.forEach(d => out.push(...unpackBranchDoc(d.id, d.data())));
      return out;
    } catch (e) {
      return [];
    }
  },
  async upsert(br, d) {
    const u = auth.currentUser;
    if (!u) throw new Error("no user");
    const entry = cleanEntry(d, u.uid);
    const k = neKey(entry.code, entry.exp);
    await fs.setDoc(fs.doc(db, "ne_stock", br), {
      items: { [k]: entry },
      upd: fs.serverTimestamp(),
    }, { merge: true });
    return k;
  },
  async remove(br, key) {
    const u = auth.currentUser;
    if (!u) throw new Error("no user");
    await fs.updateDoc(fs.doc(db, "ne_stock", br), {
      [`items.${key}`]: deleteField(),
      upd: fs.serverTimestamp(),
    });
  },
};

export const EB_NE = window.EB_DEMO ? DEMO : LIVE;
window.EB_NE = EB_NE;
