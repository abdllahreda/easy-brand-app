// «الموردين والديلات» (owner, 2026-12-24): the deals agreed with each supplier (discount, incentive ...) and what they take off his money.
// Used by suppliers.html (edit) and count.html (the net he is paid). The deals are one document, po_pay/cfg_deals, encrypted in the browser with a key
// derived from the management password with cost; the rules of `po_pay` already limit it to the owner and the payables permission.
// DL = { s: { supplier id: { who, tel, note, deals: [deal], offers: [offer], by, at } } }
// deal = { n name, how: "pct" % | "month" riyals every month | "once" riyals one time (on `from`), v value, on: "sold" (sold at his invoice cost) | "buy" (net purchases),
//          after: 1 = the % is taken from what is left after the deals above it, inv: 1 = already in the price of his invoices (shown, never deducted), from, to (yyyy-mm-dd | "") }
// offer = { c item code, n item name, b, f, from }: the customer buys b and gets f free, and the supplier sends the free boxes on a free invoice.
//         Of every b + f boxes that leave, given in the offer or sold one by one, he is paid for the first b only (owner, 2026-12-24).
const DAY = 864e5, ms = s => Date.parse(s + "T00:00:00Z"), iso = t => new Date(t).toISOString().slice(0, 10), next = s => iso(ms(s) + DAY), prev = s => iso(ms(s) - DAY);
export const HOW = { pct: "نسبة %", month: "مبلغ ثابت كل شهر", once: "مبلغ مرة واحدة" }, ON = { sold: "المباع بسعر تكلفة فاتورته", buy: "صافي المشترى منه" };
const nf = v => (Math.round(v * 100) / 100).toLocaleString("en-US");
const active = (x, d) => (!x.from || x.from <= d) && (!x.to || x.to >= d);

// what is wrong with a deal before it is saved ("" = fine)
export function problem(x) {
  if (!String(x.n || "").trim()) return "اكتب اسم الديل.";
  if (!(x.v > 0)) return `اكتب قيمة «${x.n}».`;
  if (x.how === "pct" && x.v > 100) return `نسبة «${x.n}» أكبر من 100%.`;
  if (x.how === "once" && !x.from) return `اختر تاريخ «${x.n}».`;
  if (x.how !== "once" && x.from && x.to && x.from > x.to) return `تاريخ نهاية «${x.n}» قبل بدايته.`;
  return "";
}
export function label(x) {
  const t = x.how === "pct" ? `${nf(x.v)}% من ${ON[x.on] || ON.sold}${x.after ? " بعد اللي قبله" : ""}` : x.how === "month" ? `${nf(x.v)} ريال كل شهر` : `${nf(x.v)} ريال مرة واحدة`;
  return x.inv ? t + " (موجود في الفاتورة)" : t;
}
// part of the months of d0..d1 the deal covers: a whole month = 1, part of a month = its days
function months(x, d0, d1) {
  const a = x.from > d0 ? x.from : d0, b = x.to && x.to < d1 ? x.to : d1; let n = 0;
  for (let d = a; d <= b;) { const y = +d.slice(0, 4), m = +d.slice(5, 7), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), last = `${d.slice(0, 8)}${days}`, end = last < b ? last : b; n += ((ms(end) - ms(d)) / DAY + 1) / days; d = next(end); }
  return n;
}

// deals of one supplier in d0..d1. base(on, a, b) = the riyals of «sold» / «buy» from a to b, both included.
// whole = false when one branch is chosen: only a % of what was sold can be worked out for a branch, the rest belongs to the whole company (`skip`).
// The period is cut where a deal starts or ends, so every % is taken from its own days only.
// -> { sold, lines: [{ x, amt, skip: "" | "inv" | "date" | "branch" }], total, net }
export function settle(deals, d0, d1, base, whole = true) {
  const lines = deals.map(x => ({ x, amt: 0, skip: x.inv ? "inv" : (x.how === "once" ? x.from < d0 || x.from > d1 : x.from > d1 || (x.to && x.to < d0)) ? "date" : !whole && (x.how !== "pct" || x.on === "buy") ? "branch" : "" }));
  const on = lines.filter(l => !l.skip), pct = on.filter(l => l.x.how === "pct"), cuts = new Set([d0]);
  for (const { x } of pct) { if (x.from > d0) cuts.add(x.from); if (x.to && x.to < d1) cuts.add(next(x.to)); }
  const starts = [...cuts].sort(); let sold = 0;
  starts.forEach((a, k) => {
    const b = k + 1 < starts.length ? prev(starts[k + 1]) : d1, full = { sold: base("sold", a, b) }, left = { sold: full.sold };
    sold += full.sold;
    for (const l of pct) {
      if (!active(l.x, a)) continue;
      const o = l.x.on === "buy" ? "buy" : "sold"; if (!(o in full)) left[o] = full[o] = base(o, a, b);
      const v = (l.x.after ? left[o] : full[o]) * l.x.v / 100; l.amt += v; left[o] -= v;
    }
  });
  for (const l of on) if (l.x.how === "month") l.amt = l.x.v * months(l.x, d0, d1); else if (l.x.how === "once") l.amt = l.x.v;
  const total = lines.reduce((s, l) => s + l.amt, 0);
  return { sold, lines, total, net: sold - total };
}

// ---------- items with a customer offer ----------
export const offerProblem = o => !o.c ? "اختر الصنف اللي عليه العرض من القائمة." : !(o.b >= 1 && o.f >= 1 && Number.isInteger(o.b) && Number.isInteger(o.f)) ? `اكتب عدد العلب في عرض «${o.n}» أرقام صحيحة.` : "";
// boxes he is paid for out of n that left: 2+1 -> 1, 2, 2, 3, 4, 4 ...
export function counted(n, b, f) { n = Math.max(0, n); const g = Math.floor((n + 1e-6) / (b + f)); return g * b + Math.min(b, Math.max(0, n - g * (b + f))); }
// what one box he is paid for costs, VAT included: his invoices over their boxes, the bonus of a paid invoice included, the boxes of an all-free invoice not.
// rows = [[item value with VAT, boxes, the whole invoice's value]]
export function boxPrice(rows) { let v = 0, q = 0; for (const [x, n, all] of rows) if (all > 0.005) { v += x; q += n; } return q > 0 && v > 0 ? v / q : null; }
// the offers in d0..d1. left(code, a, b) = { boxes, cost }: what left from a to b and its value at the average invoice cost; price(code) = boxPrice | null; first = first day of the data.
// Boxes are counted from the start of the offer (or of the data), so the third box is free whichever period is shown, and two periods add up to one.
// adj = what changes in «sold at invoice cost»: due - was. A box whose price is unknown changes nothing (`price` null).
export function offers(list, d0, d1, left, price, first) {
  return (list || []).map(o => {
    const start = o.from > first ? o.from : first, a = start > d0 ? start : d0, r = { o, out: 0, paid: 0, price: price(o.c), was: 0, due: 0, adj: 0 };
    if (a > d1) return r;
    const now = left(o.c, a, d1), before = a > start ? left(o.c, start, prev(a)).boxes : 0;
    r.out = now.boxes; r.was = now.cost; r.paid = counted(before + now.boxes, o.b, o.f) - counted(before, o.b, o.f);
    if (r.price === null) r.due = r.was; else { r.due = r.paid * r.price; r.adj = r.due - r.was; }
    return r;
  });
}

// ---------- the encrypted document ----------
const ITER = 250000, LS = "eb_demo_deals", b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const u8b64 = u => { let s = ""; const a = new Uint8Array(u); for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const keyOf = async (pw, salt) => crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(salt), iterations: ITER, hash: "SHA-256" }, await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
const demo = () => { try { return JSON.parse(localStorage.getItem(LS)) || { s: {} }; } catch (e) { return { s: {} }; } };
const open = async (d, pw) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(d.iv) }, await keyOf(pw, d.salt), b64(d.ct))));
// throws when the document can't be read or opened: the caller must not show that as "no deals"
export async function loadDeals(fs, db, pw) {
  if (window.EB_DEMO) return demo();
  const s = await fs.getDoc(fs.doc(db, "po_pay", "cfg_deals"));
  return s.exists() ? open(s.data(), pw) : { s: {} };
}
// one supplier's entry is replaced (null = removed) in a transaction, so two people editing two suppliers never undo each other
export async function saveSupplier(fs, db, runTransaction, pw, id, entry, by) {
  const put = o => { if (entry) o.s[id] = entry; else delete o.s[id]; return o; };
  if (window.EB_DEMO) { const o = put(demo()); localStorage.setItem(LS, JSON.stringify(o)); return o; }
  const ref = fs.doc(db, "po_pay", "cfg_deals");
  return runTransaction(db, async t => {
    const s = await t.get(ref), o = put(s.exists() ? await open(s.data(), pw) : { s: {} }), salt = s.exists() ? s.data().salt : u8b64(crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = u8b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(pw, salt), new TextEncoder().encode(JSON.stringify(o))));
    t.set(ref, { v: 1, salt, iv: u8b64(iv), ct, at: fs.serverTimestamp(), by: String(by || "").slice(0, 60) });
    return o;
  });
}
