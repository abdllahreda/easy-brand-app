// The rules of «أوراق وتراخيص» without the screen (checked by tools/check_licences.mjs).
export const BRANCHES = ["الزاهر", "جعرانة", "الشرايع", "العمرة", "بطحاء"];   // the same list as users.html
// [key, name, has a photo]. The keys are also written in firestore.rules (licKeys).
export const DOCS = {
  br: [["health", "ترخيص الصحة", true], ["mun", "ترخيص البلدية", true], ["civil", "ترخيص الدفاع المدني", true], ["ext", "طفايات الحريق", false]],
  ph: [["lic", "ترخيص الصيدلي", true], ["prac", "ترخيص مزاولة المهنة", true], ["iqama", "الإقامة", true]],
};
export const docName = (k, key) => (DOCS[k].find(d => d[0] === key) || [])[1] || "";
export const FIELDS = [["mob", "رقم الجوال"], ["abs", "رقم جوال أبشر"], ["dob", "تاريخ الميلاد"], ["mail", "الإيميل الشخصي"], ["iban", "رقم الآيبان"]];
export const WARN = 30;   // days before the end when the red alert starts (owner, 2026-12-29: one month)

// dates are "yyyy-mm-dd", Gregorian; today is the day in Riyadh whatever the device's time zone is
const utc = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
export const today = (now = Date.now()) => new Date(now + 3 * 36e5).toISOString().slice(0, 10);
export const valid = s => /^\d{4}-\d\d-\d\d$/.test(s || "") && new Date(utc(s)).toISOString().slice(0, 10) === s;
export const left = (s, t = today()) => Math.round((utc(s) - utc(t)) / 864e5);
export const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const greg = s => { const [y, m, d] = s.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const hijri = s => new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(utc(s));
// Hijri entry (owner, 2026-12-29: each date can be typed in either calendar). Umm al-Qura, the official Saudi calendar; what is saved is always Gregorian.
export const HMONTHS = ["محرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة"];
const HF = new Intl.DateTimeFormat("en-u-nu-latn-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
export const toH = s => { const o = {}; for (const p of HF.formatToParts(utc(s))) o[p.type] = parseInt(p.value, 10); return [o.year, o.month, o.day]; };
// "yyyy-mm-dd" of a Hijri day, or "" when that month has no such day
export function fromH(y, m, d) {
  const near = Date.UTC(622, 6, 19) + Math.round((y - 1) * 354.367 + (m - 1) * 29.53 + d - 1) * 864e5;
  for (let i = -4; i <= 4; i++) { const s = new Date(near + i * 864e5).toISOString().slice(0, 10), h = toH(s); if (h[0] === y && h[1] === m && h[2] === d) return s; }
  return "";
}
export const days = n => n === 1 ? "يوم" : n === 2 ? "يومين" : n <= 10 ? n + " أيام" : n + " يوم";

// none = nothing recorded, out = ended, soon = ends today or within WARN days, ok
export const state = (s, t) => { if (!s) return "none"; const n = left(s, t); return n < 0 ? "out" : n <= WARN ? "soon" : "ok"; };
export const label = (s, t) => { if (!s) return "لسه ما اتسجلش"; const n = left(s, t); return n < 0 ? "منتهي من " + days(-n) : n === 0 ? "ينتهي النهارده" : n <= WARN ? "باقي " + days(n) : "ساري"; };

// every paper of the records in use: rows = [{ id, k, br, name, d, off }]
export const papers = rows => rows.filter(r => !r.off).flatMap(r => DOCS[r.k].map(([key, name]) => ({ id: r.id, k: r.k, key, name, br: r.br, who: r.k === "br" ? "فرع " + r.br : r.name, date: (r.d || {})[key] || "" })));
export const alerts = (rows, t) => papers(rows).filter(p => ["out", "soon"].includes(state(p.date, t))).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
export const counts = (rows, t) => papers(rows).reduce((a, p) => { a[state(p.date, t)]++; return a; }, { out: 0, soon: 0, ok: 0, none: 0 });
export const title = n => n === 1 ? "ورقة واحدة محتاجة تجديد" : n === 2 ? "ورقتين محتاجين تجديد" : n <= 10 ? `${n} أوراق محتاجة تجديد` : `${n} ورقة محتاجة تجديد`;
// the red box, on the home page and inside the screen
export const alertHtml = (list, esc, max = 6) => `<b>${title(list.length)}</b>` + list.slice(0, max).map(a => `<div>${esc(a.name)} · ${esc(a.who)}: ${label(a.date)}</div>`).join("") + (list.length > max ? `<div>و ${list.length - max} غيرهم، افتح «أوراق وتراخيص»</div>` : "");

// every pharmacy has its row even before anything is recorded for it
export const withBranches = rows => [...BRANCHES.filter(b => !rows.some(r => r.k === "br" && r.br === b)).map(b => ({ id: b, k: "br", br: b, name: b, d: {}, p: {}, isNew: true })), ...rows];

// ---------- personal data ----------
export const digits = s => String(s || "").replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6f0);
export const mobile = s => { const n = digits(s).replace(/[^\d]/g, "").replace(/^(00)?966/, "0").replace(/^00/, "0").replace(/^5/, "05"); return /^05\d{8}$/.test(n) ? n : ""; };
export const iban = s => {
  const v = digits(s).toUpperCase().replace(/[\s-]/g, ""); if (!/^SA\d{22}$/.test(v)) return "";
  let r = 0; for (const c of v.slice(4) + "2810" + v.slice(2, 4)) r = (r * 10 + +c) % 97;   // S = 28, A = 10
  return r === 1 ? v : "";
};
// checks what was typed; empty fields are left out. Returns { data } or { error }
export function personal(f) {
  const data = {}, t = k => String(f[k] || "").trim();
  if (t("mob")) { if (!(data.mob = mobile(t("mob")))) return { error: "رقم الجوال لازم يكون 10 أرقام ويبدأ بـ 05." }; }
  if (t("abs")) { if (!(data.abs = mobile(t("abs")))) return { error: "رقم جوال أبشر لازم يكون 10 أرقام ويبدأ بـ 05." }; }
  if (t("dob")) { if (!valid(t("dob")) || t("dob") >= today()) return { error: "تاريخ الميلاد مش صحيح." }; data.dob = t("dob"); }
  if (t("mail")) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t("mail")) || t("mail").length > 120) return { error: "الإيميل مش صحيح." }; data.mail = t("mail"); }
  if (t("iban")) { if (!(data.iban = iban(t("iban")))) return { error: "رقم الآيبان مش صحيح: SA وبعدها 22 رقم. راجعه رقم رقم." }; }
  return { data };
}
// each save adds an entry; the newest value of each field is the current one, the older ones stay visible to the management
export function merge(entries) {
  const out = {};
  for (const e of [...entries].sort((a, b) => a.at - b.at)) for (const [k] of FIELDS) if (e[k]) (out[k] ||= []).unshift({ v: e[k], at: e.at, who: e.who || "" });
  for (const k in out) out[k] = out[k].filter((x, i, a) => i === a.length - 1 || a[i + 1].v !== x.v);
  return out;
}
