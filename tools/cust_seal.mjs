// Encryption of «مبيعات العملاء والنقاط» (same format customers.html decrypts). Used by make_demo.mjs and the management PC.
// Firestore collection `cust` (read: signed-in users; write: the uploader only):
//   cust/index  vault = { iter, entries: [{ s, ci, cc, k, a? }] }   one entry per data password:
//               key = PBKDF2-SHA256(password, s, iter) ; ci/cc = "ok" check ; k = the customers key CK sealed with it ;
//               a = the analytics key AK sealed with it (management passwords only).
//               an = [part ids] of the analytics, dir = [part ids] of the search list (name, phone), rules = the point rules (sealed with CK).
//   cust/dir_<n>_<tag>  part = a slice of the search list sealed with CK (every user of the screen can search by name or number).
//   cust/c_<HMAC-SHA256(CK, phone)>  v = one customer's card sealed with CK. The document name can only be worked out
//               by someone who holds CK, so a phone number cannot be looked up without a data password.
//   cust/an_<n>_<tag>  part = a slice of the analytics sealed with AK.
// sealed value = base64(iv[12] + AES-256-GCM(gzip(JSON)) + tag)
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const ITER = 250000, PART = 700000;
export const newKey = () => crypto.randomBytes(32);
const gcm = (key, buf) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]); };
export const seal = (key, obj) => gcm(key, zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 9 })).toString('base64');
export const docId = (ck, phoneKey) => 'c_' + crypto.createHmac('sha256', ck).update('eb-cust|' + phoneKey).digest('hex').slice(0, 40);
// passwords: [[password, withAnalytics]]
export function vault(passwords, ck, ak) {
  const entries = passwords.map(([pw, an]) => {
    const s = crypto.randomBytes(16), key = crypto.pbkdf2Sync(Buffer.from(pw, 'utf8'), s, ITER, 32, 'sha256');
    const ok = gcm(key, Buffer.from('ok'));
    const e = { s: s.toString('base64'), ci: ok.subarray(0, 12).toString('base64'), cc: ok.subarray(12).toString('base64'), k: gcm(key, ck).toString('base64') };
    if (an) e.a = gcm(key, ak).toString('base64');
    return e;
  });
  return { iter: ITER, entries };
}
export const split = (b64, prefix) => { const out = []; for (let k = 0; k * PART < b64.length; k++) out.push([`${prefix}${k}`, b64.slice(k * PART, (k + 1) * PART)]); return out; };
