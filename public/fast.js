// Fast single-login navigation & safe client-side cache (no raw passwords ever stored).
// - sessionStorage ('eb_sess_v1'): non-secret session summary for instant UI chrome while Firebase Auth re-verifies live.
// - IndexedDB ('eb_fast_v1'):
//     * 'keys': non-extractable AES-GCM CryptoKey objects (extractable: false) keyed by uid + SHA-256(pw) prefix + salt + iter,
//       avoiding repeated 250k-iteration PBKDF2 work across screens.
//     * 'data': decrypted dataset snapshots keyed by uid + dataset name + stamp (stale-while-revalidate).
//     * 'meta': tracks the active uid so switching accounts wipes all cached keys and data immediately.
// - clearAll() is called on logoutAll() and whenever a session is revoked or the signed-in uid changes.
(() => {
  const DB_NAME = "eb_fast_v1", DB_VER = 1;
  const SESS_KEY = "eb_sess_v1", UID_KEY = "eb_fast_uid";
  const SESS_MAX_MS = 24 * 60 * 60 * 1000;
  const DATA_MAX_MS = 48 * 60 * 60 * 1000;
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
    try { sessionStorage.removeItem(SESS_KEY); sessionStorage.removeItem(UID_KEY); } catch (e) {}
    await clearStores();
  }

  async function deriveKey(uid, pw, saltB64, iter, baseKey) {
    const su = scopeUid(uid || "anon");
    const pid = await pwId(pw);
    const id = `${su}|${pid}|${saltB64}|${iter}`;
    if (uid) {
      const hit = await idbGet("keys", id);
      if (hit && hit.k) return hit.k;
    }
    const base = baseKey || await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: b64(saltB64), iterations: iter, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    if (uid) idbPut("keys", { id, k: key, uid: su, ts: Date.now() }).catch(() => {});
    return key;
  }

  async function getData(uid, name) {
    if (!uid || !name) return null;
    const su = scopeUid(uid);
    const rec = await idbGet("data", `${su}|${name}`);
    if (!rec || !rec.ts || Date.now() - rec.ts > DATA_MAX_MS) return null;
    return rec;
  }

  async function setData(uid, name, payload) {
    if (!uid || !name || !payload) return false;
    const su = scopeUid(uid);
    return idbPut("data", { ...payload, id: `${su}|${name}`, uid: su, ts: Date.now() });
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
    safeNext,
    loginUrl,
    redirectToLogin
  };
})();
