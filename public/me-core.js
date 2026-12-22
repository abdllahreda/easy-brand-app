// «ملفي»: what the pharmacist's own page (me.html) and the owner's payroll screen (payroll.html) share.
// Each pharmacist has a random file key. His documents are encrypted with it (AES-GCM) in the owner's browser, and the
// key itself is stored only wrapped by the pharmacist's password, so nobody else's sign-in can open them.
//   me_logins/{username} -> { email }                     (sign-in address, read one by one)
//   me_users/{uid}       -> { pid, active, must, seen }   (which file this account opens)
//   me_key/{uid}         -> { w: [wrapped file key] }
//   me_data/{pid}/d/{id} -> { iv, ct }                    (s_<yyyy-mm> = salary slip)
// These accounts deliberately have NO users/{uid} document, so firestore.rules give them none of the app's screens or data.
const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const to64 = u => { let s = ""; for (const x of new Uint8Array(u)) s += String.fromCharCode(x); return btoa(s); };
export const rnd = n => crypto.getRandomValues(new Uint8Array(n));
export const cleanUser = s => String(s || "").trim().toLowerCase();
export const userOk = s => /^[a-z0-9][a-z0-9_-]{1,29}$/.test(s);
export const pwOk = t => t.length >= 8 && /[A-Za-z]/.test(t) && /\d/.test(t) && !/\s/.test(t);
export const PW_RULE = "8 أحرف على الأقل، فيها حروف إنجليزية وأرقام، وبدون مسافات.";
export function genPw() {   // no look-alike letters; retried until it has both letters and digits
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789", v = [];
  while (v.length < 12) { const x = rnd(1)[0]; if (x < 256 - 256 % a.length) v.push(a[x % a.length]); }
  const p = v.join(""); return pwOk(p) ? p : genPw();
}
// The sign-in service accepts a second step (the code) only for a confirmed e-mail. The address is the owner's own mailbox with a tag
// for the account, so he confirms it himself, no pharmacist's e-mail is registered anywhere, and a reset always gets a new address.
export const memail = (u, box) => { const [a, b] = box.split("@"); return `${a}+eb-${u}-${[...rnd(3)].map(x => x.toString(16).padStart(2, "0")).join("")}@${b}`; };

// one slow derivation, two independent halves: the first signs in, the second opens the file key.
// The password itself never leaves the browser, and the sign-in service never learns the half that decrypts.
export async function derive(username, pw) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: enc.encode("eb-me|" + cleanUser(username)) }, base, 512));
  return { auth: to64(bits.slice(0, 32)), wrap: await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]) };
}
export async function wrapKey(wrap, pid, raw) { const iv = rnd(12); return { iv: to64(iv), ct: to64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode("key|" + pid) }, wrap, raw)) }; }
export async function unwrapKey(wrap, pid, list) {
  for (const w of list || []) try { return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(w.iv), additionalData: enc.encode("key|" + pid) }, wrap, b64(w.ct))); } catch (e) {}
  return null;
}
// a document is tied to its own file and name (additionalData), so one can't be passed off as another
const fileKey = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
export async function sealDoc(raw, pid, id, obj) { const iv = rnd(12); return { iv: to64(iv), ct: to64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(pid + "|" + id) }, await fileKey(raw), enc.encode(JSON.stringify(obj)))) }; }
export async function openDoc(raw, pid, id, d) { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(d.iv), additionalData: enc.encode(pid + "|" + id) }, await fileKey(raw), b64(d.ct)))); }

// demo mode: the same calls, kept in this browser with invented data only
export function demoBackend() {
  const LK = "eb_demo_me", ld = () => { try { return JSON.parse(localStorage.getItem(LK)) || { d: {}, a: {} }; } catch (e) { return { d: {}, a: {} }; } }, sv = x => localStorage.setItem(LK, JSON.stringify(x));
  let me = null;
  return {
    now: () => Date.now(),
    async get(p) { return ld().d[p] || null; },
    async list(c) { return Object.entries(ld().d).filter(([p]) => p.startsWith(c + "/")).map(([p, d]) => ({ id: p.slice(c.length + 1), ...d })); },
    async commit(ops) { const x = ld(); for (const [p, d, merge] of ops) d ? x.d[p] = merge ? { ...x.d[p], ...d } : d : delete x.d[p]; sv(x); },
    async createAuth(email, pw) { const x = ld(), uid = "m" + to64(rnd(6)).replace(/\W/g, ""); x.a[email] = { pw, uid }; sv(x); return uid; },
    async signIn(email, pw) { const a = ld().a[email]; if (!a || a.pw !== pw) throw Object.assign(new Error("x"), { code: "auth/invalid-credential" }); me = email; return { uid: a.uid, ok: true, code: true }; },
    async updatePw(pw) { const x = ld(); x.a[me].pw = pw; sv(x); },
    async signOut() { me = null; },
    async keep() {},
    async current() { return null; },
  };
}
