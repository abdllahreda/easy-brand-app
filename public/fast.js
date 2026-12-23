// Fast single-login navigation & safe client-side cache (no raw passwords ever stored).
// Owner's security rules (2026-12-19):
//  1) the decryption keys live only for this browser session: a random session secret in sessionStorage
//     (gone when the browser closes) wraps every key kept in IndexedDB, so leftovers are useless afterwards;
//  2) data kept on the device is encrypted (AES-GCM with that session secret) and decrypted in memory only;
//  3) branch users are locked after 15 minutes without use (auth.js);
//  4) customer data and anything with cost is never stored on the device (NO_CACHE + noCost()).
// - sessionStorage ('eb_sess_v1'): non-secret session summary for instant UI chrome while Firebase Auth re-verifies live.
// - IndexedDB ('eb_fast_v1'): 'keys' (wrapped raw keys), 'data' (encrypted snapshots), 'meta' (active uid).
// - clearAll() is called on logoutAll() and whenever a session is revoked or the signed-in uid changes.
(() => {
  const DB_NAME = "eb_fast_v1", DB_VER = 1;
  const SESS_KEY = "eb_sess_v1", UID_KEY = "eb_fast_uid";
  const SESS_MAX_MS = 24 * 60 * 60 * 1000;
  const DATA_MAX_MS = 12 * 60 * 60 * 1000;
  const SK_KEY = "eb_fast_sk";
  // never kept on the device: customers, purchasing (cost), extra reports (may hold cost), stock count (management data), pricing (cost), purchases report (cost), stagnant / overstock (cost)
  const NO_CACHE = ["cust_idx", "po", "rep", "cnt", "prc", "pur", "pud", "stg", "brf", "brd"];
  // sessions that can see cost (owner or the management-with-cost key) keep nothing on the device
  let costSess = false;
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const scopeUid = uid => (window.EB_DEMO ? "d:" : "r:") + String(uid || "");
  const pwHashCache = new Map();
  let dbP = null;

  function openDb() {
    if (dbP) return dbP;
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    dbP = new Promise(res => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains("keys")) d.createObjectStore("keys", { keyPath: "id" });
          if (!d.objectStoreNames.contains("data")) d.createObjectStore("data", { keyPath: "id" });
          if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "id" });
        };
        req.onsuccess = () => res(req.result);
        req.onerror = () => res(null);
        req.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    return dbP;
  }

  async function idbGet(store, id) {
    const d = await openDb(); if (!d) return null;
    return new Promise(res => {
      try {
        const r = d.transaction(store, "readonly").objectStore(store).get(id);
        r.onsuccess = () => res(r.result || null);
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }

  async function idbPut(store, val) {
    const d = await openDb(); if (!d) return false;
    return new Promise(res => {
      try {
        const tx = d.transaction(store, "readwrite");
        tx.objectStore(store).put(val);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
        tx.onabort = () => res(false);
      } catch (e) { res(false); }
    });
  }

  async function clearStores() {
    const d = await openDb(); if (!d) return;
    return new Promise(res => {
      try {
        const tx = d.transaction(["keys", "data", "meta"], "readwrite");
        tx.objectStore("keys").clear();
        tx.objectStore("data").clear();
        tx.objectStore("meta").clear();
        tx.oncomplete = () => res();
        tx.onerror = () => res();
        tx.onabort = () => res();
      } catch (e) { res(); }
    });
  }

  let skP = null;
  function sessionSecret() {
    if (skP) return skP;
    skP = (async () => {
      let raw = null;
      try { raw = sessionStorage.getItem(SK_KEY); } catch (e) {}
      let bytes;
      if (raw) bytes = b64(raw);
      else {
        bytes = crypto.getRandomValues(new Uint8Array(32));
        try { sessionStorage.setItem(SK_KEY, btoa(String.fromCharCode(...bytes))); } catch (e) { return null; }
        // a new browser session: whatever an earlier session left behind can no longer be read, drop it
        await clearStores();
      }
      return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
    })().catch(() => null);
    return skP;
  }
  async function seal(obj) {
    const k = await sessionSecret(); if (!k) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(obj)));
    return { iv, ct };
  }
  async function open_(rec) {
    try {
      const k = await sessionSecret(); if (!k || !rec || !rec.iv || !rec.ct) return null;
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: rec.iv }, k, rec.ct);
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { return null; }
  }
  async function sealRaw(bytes) {
    const k = await sessionSecret(); if (!k) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, ct: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, bytes) };
  }
  async function openRaw(rec) {
    try { const k = await sessionSecret(); if (!k || !rec || !rec.iv || !rec.ct) return null; return await crypto.subtle.decrypt({ name: "AES-GCM", iv: rec.iv }, k, rec.ct); }
    catch (e) { return null; }
  }
  // the live, server-verified fingerprint of this user's access (uid + kind + scope + permissions + data keys).
  // Cached data is shown only after the live check and only if it was saved under the same fingerprint, so a user
  // whose branch, permissions or keys were changed never sees data from before the change.
  let liveR; const liveP = new Promise(r => { liveR = r; });
  const FP_KEY = "eb_fast_fp";
  async function setLive(s) {
    if (!s || !s.uid || s.kind === "blocked") { liveR(null); return; }
    const src = JSON.stringify([String(s.uid), s.kind || "", s.scope || "", (s.profile && s.profile.perm) || {}, !!(s.profile && s.profile.cost), [...(s.keys || [])].map(String).sort()]);
    const fp = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(src)))].map(x => x.toString(16).padStart(2, "0")).join("");
    let prev = null; try { prev = sessionStorage.getItem(FP_KEY); } catch (e) {}
    if (prev && prev !== fp) await clearStores();
    try { sessionStorage.setItem(FP_KEY, fp); } catch (e) {}
    liveR(fp);
  }
  const liveFp = () => Promise.race([liveP, new Promise(r => setTimeout(() => r(null), 20000))]);
  const noCost = () => !costSess;
  function setCostSession(v) { costSess = !!v; if (costSess) clearData().catch(() => {}); }
  async function clearData() {
    const d = await openDb(); if (!d) return;
    return new Promise(res => { try { const tx = d.transaction("data", "readwrite"); tx.objectStore("data").clear(); tx.oncomplete = tx.onerror = tx.onabort = () => res(); } catch (e) { res(); } });
  }

  async function pwId(pw) {
    const s = String(pw || "");
    if (pwHashCache.has(s)) return pwHashCache.get(s);
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    const hex = [...new Uint8Array(buf).slice(0, 8)].map(x => x.toString(16).padStart(2, "0")).join("");
    pwHashCache.set(s, hex);
    return hex;
  }

  function makeCan(rec) {
    if (rec.owner) return () => true;
    if (rec.kind === "blocked") return () => false;
    const perm = rec.perm || {};
    const open = rec.open || [];
    const allDef = rec.allDef || [];
    const mgrDef = rec.mgrDef || [];
    return (m, a = "v") => {
      if (open.includes(m)) return true;
      const x = perm[m];
      if (x && a in x) return !!x[a];
      return a === "v" && (allDef.includes(m) || (rec.kind !== "branch" && mgrDef.includes(m)));
    };
  }

  function saveSession(s, meta) {
    if (!s || !s.uid || s.kind === "blocked") { clearSession(); return; }
    const rec = {
      uid: String(s.uid),
      kind: s.kind || "",
      owner: !!s.owner,
      name: s.name || "",
      scope: s.scope || "",
      perm: (s.profile && s.profile.perm) || (meta && meta.perm) || {},
      open: (meta && meta.open) || [],
      allDef: (meta && meta.allDef) || [],
      mgrDef: (meta && meta.mgrDef) || [],
      demo: !!window.EB_DEMO,
      ts: Date.now()
    };
    try { sessionStorage.setItem(SESS_KEY, JSON.stringify(rec)); } catch (e) {}
    ensureUid(s.uid).catch(() => {});
  }

  function peekSession() {
    try {
      const raw = sessionStorage.getItem(SESS_KEY);
      if (!raw) return null;
      const rec = JSON.parse(raw);
      if (!rec || !rec.uid || rec.kind === "blocked") return null;
      if (!!rec.demo !== !!window.EB_DEMO) return null;
      if (!rec.ts || Date.now() - rec.ts > SESS_MAX_MS) { sessionStorage.removeItem(SESS_KEY); return null; }
      return {
        uid: rec.uid,
        kind: rec.kind,
        owner: !!rec.owner,
        name: rec.name || "",
        scope: rec.scope || "",
        fast: true,
        keys: [],
        can: makeCan(rec)
      };
    } catch (e) { return null; }
  }

  function clearSession() {
    try { sessionStorage.removeItem(SESS_KEY); } catch (e) {}
  }

  async function ensureUid(uid) {
    if (!uid) return;
    const want = scopeUid(uid);
    try {
      const curS = sessionStorage.getItem(UID_KEY);
      if (curS === want) return;
    } catch (e) {}
    const prev = await idbGet("meta", "uid");
    if (prev && prev.v && prev.v !== want) await clearStores();
    await idbPut("meta", { id: "uid", v: want, ts: Date.now() });
    try { sessionStorage.setItem(UID_KEY, want); } catch (e) {}
  }

  async function clearAll() {
    pwHashCache.clear();
    try { sessionStorage.removeItem(SESS_KEY); sessionStorage.removeItem(UID_KEY); sessionStorage.removeItem(SK_KEY); sessionStorage.removeItem(FP_KEY); } catch (e) {}
    skP = null;
    await clearStores();
  }

  async function deriveKey(uid, pw, saltB64, iter, baseKey) {
    const su = scopeUid(uid || "anon");
    const pid = await pwId(pw);
    const id = `${su}|${pid}|${saltB64}|${iter}`;
    const use = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    if (uid) {
      const hit = await idbGet("keys", id);
      const raw = hit ? await openRaw(hit) : null;
      if (raw) return use(raw);
    }
    const base = baseKey || await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey", "deriveBits"]);
    let raw = null;
    try { raw = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: b64(saltB64), iterations: iter, hash: "SHA-256" }, base, 256); } catch (e) {}
    if (!raw) // a base key made without deriveBits: same key, just not kept
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(saltB64), iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    if (uid) sealRaw(raw).then(w => w && idbPut("keys", { id, uid: su, ts: Date.now(), ...w })).catch(() => {});
    return use(raw);
  }

  async function getData(uid, name) {
    if (!uid || !name || NO_CACHE.includes(name) || !noCost()) return null;
    const su = scopeUid(uid);
    const fp = await liveFp();
    if (!fp || !noCost()) return null;
    const rec = await idbGet("data", `${su}|${name}`);
    if (!rec || !rec.ts || Date.now() - rec.ts > DATA_MAX_MS) return null;
    const payload = await open_(rec);
    if (!payload || payload.__fp !== fp) return null;
    delete payload.__fp;
    return { ...payload, ts: rec.ts };
  }

  async function setData(uid, name, payload) {
    if (!uid || !name || !payload || NO_CACHE.includes(name) || !noCost()) return false;
    const su = scopeUid(uid);
    const fp = await liveFp();
    if (!fp || !noCost()) return false;
    const w = await seal({ ...payload, __fp: fp });
    if (!w) return false;
    return idbPut("data", { id: `${su}|${name}`, uid: su, ts: Date.now(), ...w });
  }

  function safeNext(raw) {
    const s = String(raw || "").trim();
    if (!s || /^index\.html(\?|$)/i.test(s)) return "";
    if (!/^[a-z0-9_-]+\.html(\?[a-zA-Z0-9_=&%-]*)?$/i.test(s)) return "";
    return s;
  }

  function loginUrl() {
    const file = (location.pathname.split("/").pop() || "").trim();
    const qs = new URLSearchParams(location.search);
    qs.delete("demo");
    const q = qs.toString();
    const next = safeNext(file + (q ? "?" + q : ""));
    const p = new URLSearchParams();
    if (window.EB_DEMO) p.set("demo", "1");
    if (next) p.set("next", next);
    const s = p.toString();
    return "./" + (s ? "?" + s : "");
  }

  function redirectToLogin() {
    location.replace(loginUrl());
  }

  window.EB_FAST = {
    saveSession,
    peekSession,
    clearSession,
    ensureUid,
    clearAll,
    deriveKey,
    getData,
    setData,
    setCostSession,
    setLive,
    safeNext,
    loginUrl,
    redirectToLogin
  };
})();
