// «الموردين وتعريفهم» (owner, 2026-12-27): how each supplier is dealt with. ONE document, po_pay/cfg_terms = { map: { ICP supplier id: status }, by, at }.
// status = "60" (payment term in days) | "0" cash (a term of zero days: his whole balance is due at once) | "ت" consignment | "م" problem | "" not defined. It wins over the owner's old sheet (P.terms) in every screen that reads it:
// the payables, the supplier count, the stagnant report. Edited in suppliers.html and in the payables; both save through saveTerms.
export const DAYS = ["15", "30", "45", "60", "90", "120"], MAXDAYS = 120;     // ICP's ageing stops at «more than 120 days»: a longer term would never become due
export const isTerm = st => /^\d+$/.test(String(st ?? ""));
// the terms to choose from: the usual ones and every other term already given to a supplier (owner, 2026-12-27)
export const termList = used => [...new Set([...DAYS, ...[...used].map(String).filter(v => isTerm(v) && +v > 0)])].sort((a, b) => a - b);
export const kindOf = st => String(st) === "0" ? "cash" : isTerm(st) ? "term" : st === "ت" ? "cons" : st === "م" ? "prob" : "none";
export const defName = st => String(st) === "0" ? "كاش" : isTerm(st) ? `سداد ${st} يوم` : st === "ت" ? "تحت التصريف" : st === "م" ? "مشاكل" : "محتاج تعريف";
const LS = "eb_po_demo_po_pay", demo = () => { try { return JSON.parse(localStorage.getItem(LS) || "{}"); } catch (e) { return {}; } };
export async function loadTerms(fs, db) {
  if (window.EB_DEMO) return (demo().cfg_terms || {}).map || {};
  const s = await fs.getDoc(fs.doc(db, "po_pay", "cfg_terms")); return s.exists() ? s.data().map || {} : {};
}
// only the suppliers in `patch` are written, so two people defining two suppliers never undo each other
export async function saveTerms(fs, db, patch, by, extra = {}) {
  const d = { ...extra, by: String(by || ""), at: new Date().toISOString() };
  if (window.EB_DEMO) { const o = demo(), c = o.cfg_terms || {}; o.cfg_terms = { ...c, ...d, map: { ...(c.map || {}), ...patch } }; localStorage.setItem(LS, JSON.stringify(o)); return; }
  await fs.setDoc(fs.doc(db, "po_pay", "cfg_terms"), { ...d, map: patch }, { merge: true });
}
