// Storage of «أوراق وتراخيص» (see AGENTS.md). Firestore:
//   lic/{id}     one record per pharmacy (id = the branch) or pharmacist: name, branch, expiry dates, the entry holding each photo. No personal data.
//   lic_log/{id} every save of a paper: date + photo (Bytes). Never changed or deleted, so a renewal keeps the old copy.
//   lic_pd/{id}  personal data of a pharmacist, one entry per save. Written by the branch, read by the management only.
// Nothing of it is kept on the device.
import { auth, db } from "./common.js";
import { collection, query, where, doc, getDoc, getDocs, writeBatch, serverTimestamp, Bytes } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { today } from "./licences-calc.js";

const ms = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : 0);
// who sees what: a branch account its own branch, a manager with «lic_mgr» everything
export const roles = s => {
  const mgr = !!s && (s.owner || (s.kind !== "branch" && s.can("lic_mgr"))), br = !!s && !s.owner && !mgr && !!s.scope && s.scope !== "all" && s.can("lic") ? s.scope : "";
  return { mgr, br, edit: !!br || (mgr && (s.owner || s.can("lic_mgr", "e"))), any: mgr || !!br };
};

// ---------- demo: invented data in this browser ----------
const DK = "eb_demo_lic";
const plus = n => new Date(Date.parse(today()) + n * 864e5).toISOString().slice(0, 10);
const seed = () => ({ lic: [
  { id: "الزاهر", k: "br", br: "الزاهر", name: "الزاهر", d: { health: plus(167), mun: plus(22), civil: plus(247), ext: plus(-14) }, p: {} },
  { id: "جعرانة", k: "br", br: "جعرانة", name: "جعرانة", d: { health: plus(309), mun: plus(222), civil: plus(133), ext: plus(202) }, p: {} },
  { id: "الشرايع", k: "br", br: "الشرايع", name: "الشرايع", d: { health: plus(8), mun: plus(117), ext: plus(91) }, p: {} },
  { id: "d1", k: "ph", br: "الزاهر", name: "صيدلي تجريبي أ", d: { lic: plus(285), prac: plus(403), iqama: plus(14) }, p: {} },
  { id: "d2", k: "ph", br: "الزاهر", name: "صيدلي تجريبي ب", d: { lic: plus(201), prac: plus(266), iqama: plus(156) }, p: {} },
  { id: "d3", k: "ph", br: "جعرانة", name: "صيدلي تجريبي ج", d: { lic: plus(101), iqama: plus(241) }, p: {} }],
  log: [], pd: [{ id: "x1", own: "d1", mob: "0500000001", abs: "0500000001", dob: "1990-01-01", mail: "name@example.com", at: 1, who: "فرع الزاهر (تجريبي)" }] });
const dl = () => { try { return JSON.parse(localStorage.getItem(DK)) || seed(); } catch (e) { return seed(); } };
const ds = a => localStorage.setItem(DK, JSON.stringify(a));
const rid = () => Math.random().toString(36).slice(2, 12);
const toUrl = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });

const DEMO = {
  async list(R) { return dl().lic.filter(r => R.mgr || r.br === R.br); },
  async savePaper(r, key, date, blob, who) {
    const a = dl(), id = rid(); a.log.push({ id, own: r.id, doc: key, date, who, at: Date.now(), url: blob ? await toUrl(blob) : "" });
    let x = a.lic.find(y => y.id === r.id); if (!x) a.lic.push(x = { id: r.id, k: r.k, br: r.br, name: r.name, d: {}, p: {} });
    x.d[key] = date; if (blob) x.p[key] = id; ds(a); return { ...x };
  },
  async addPh(name, br, data, who) { const a = dl(), x = { id: rid(), k: "ph", br, name, d: {}, p: {} }; a.lic.push(x); a.pd.push({ id: rid(), own: x.id, ...data, who, at: Date.now() }); ds(a); return x; },
  async addData(r, data, who) { const a = dl(); a.pd.push({ id: rid(), own: r.id, ...data, who, at: Date.now() }); ds(a); },
  async data(r) { return dl().pd.filter(x => x.own === r.id); },
  async photo(id) { return (dl().log.find(x => x.id === id) || {}).url || null; },
  async history(r, key) { return dl().log.filter(x => x.own === r.id && x.doc === key).sort((a, b) => b.at - a.at); },
  async change(r, ch) { const a = dl(); Object.assign(a.lic.find(x => x.id === r.id), ch); ds(a); },
};

// ---------- live ----------
const url = d => d.img ? URL.createObjectURL(new Blob([d.img.toUint8Array()], { type: d.type })) : "";
const LIVE = {
  async list(R) { const c = collection(db, "lic"), s = await getDocs(R.mgr ? c : query(c, where("br", "==", R.br))); return s.docs.map(d => ({ ...d.data(), id: d.id })); },
  // the entry and the record are written together or not at all (firestore.rules checks one against the other)
  async savePaper(r, key, date, blob, who) {
    const by = auth.currentUser.uid, at = serverTimestamp(), log = doc(collection(db, "lic_log")), b = writeBatch(db);
    b.set(log, { own: r.id, br: r.br, k: r.k, doc: key, date, by, who, at, ...(blob ? { img: Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())), type: blob.type } : {}) });
    const ref = doc(db, "lic", r.id);
    if (r.isNew) b.set(ref, { k: r.k, br: r.br, name: r.name, d: { [key]: date }, p: blob ? { [key]: log.id } : {}, l: log.id, by, upd: at });
    else b.update(ref, { ["d." + key]: date, ...(blob ? { ["p." + key]: log.id } : {}), l: log.id, by, upd: at });
    await b.commit();
    return { ...r, isNew: false, d: { ...r.d, [key]: date }, p: blob ? { ...r.p, [key]: log.id } : r.p };
  },
  async addPh(name, br, data, who) {
    const by = auth.currentUser.uid, at = serverTimestamp(), ref = doc(collection(db, "lic")), b = writeBatch(db);
    b.set(ref, { k: "ph", br, name, d: {}, p: {}, l: "", by, upd: at });
    b.set(doc(collection(db, "lic_pd")), { own: ref.id, br, ...data, by, who, at });
    await b.commit(); return { id: ref.id, k: "ph", br, name, d: {}, p: {} };
  },
  async addData(r, data, who) { const b = writeBatch(db); b.set(doc(collection(db, "lic_pd")), { own: r.id, br: r.br, ...data, by: auth.currentUser.uid, who, at: serverTimestamp() }); await b.commit(); },
  async data(r) { const s = await getDocs(query(collection(db, "lic_pd"), where("own", "==", r.id))); return s.docs.map(d => ({ ...d.data(), at: ms(d.data().at) })); },
  async photo(id) { const d = await getDoc(doc(db, "lic_log", id)); return d.exists() ? url(d.data()) : null; },
  async history(r, key) { const s = await getDocs(query(collection(db, "lic_log"), where("own", "==", r.id), where("doc", "==", key))); return s.docs.map(d => { const x = d.data(); return { id: d.id, date: x.date, who: x.who, at: ms(x.at), url: url(x) }; }).sort((a, b) => b.at - a.at); },
  async change(r, ch) { const b = writeBatch(db); b.update(doc(db, "lic", r.id), { ...ch, by: auth.currentUser.uid, upd: serverTimestamp() }); await b.commit(); },
};
export const STORE = window.EB_DEMO ? DEMO : LIVE;
