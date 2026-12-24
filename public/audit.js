// تحقيق التحويلات المعلّقة (Firestore collections tr_audit + tr_audit_task), used by inventory.html?s=trans.
// Privacy-first split:
//   - tr_audit/{id}: management-only (isAdmin || tr_cfg) — holds vouchers, item decisions, voucher execution flags.
//   - tr_audit_task/{auditId}__{branch}: per-branch deduplicated count task — each branch reads/writes ONLY its own counts.
// Demo mode (?demo=1) keeps audits & tasks in this browser only (localStorage), no Firebase.
import { auth, db, fs } from "./common.js";
import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : null);
const fixA = (id, d) => ({ ...d, id, createdAt: toMs(d.createdAt), upd: toMs(d.upd) });
const fixT = (id, d) => ({ ...d, id, createdAt: toMs(d.createdAt), submittedAt: toMs(d.submittedAt), upd: toMs(d.upd) });

function buildTasksForAudit(auditId, { title, note, scopeMode, branches, vouchers, byName }) {
  const tasks = [];
  for (const branch of branches) {
    const byCode = new Map();
    for (const v of vouchers) {
      const isIn = v.to === branch, isOut = v.from === branch;
      if (scopeMode === "involved" && !isIn && !isOut) continue;
      for (const it of v.items) {
        const cd = String(it.code || "").trim();
        if (!cd) continue;
        let e = byCode.get(cd);
        if (!e) {
          e = { code: cd, name: String(it.name || cd).slice(0, 200), bc: String(it.bc || "").slice(0, 40), cat: String(it.cat || "").slice(0, 40), hasIn: false, hasOut: false };
          byCode.set(cd, e);
        }
        if (isIn) e.hasIn = true;
        if (isOut) e.hasOut = true;
      }
    }
    if (!byCode.size) continue;
    const items = [...byCode.values()].map(e => ({
      code: e.code, name: e.name, bc: e.bc, cat: e.cat,
      role: (e.hasIn && e.hasOut) ? "both" : e.hasIn ? "in" : e.hasOut ? "out" : "check"
    })).sort((a, b) => ((a.role === "check") - (b.role === "check")) || a.name.localeCompare(b.name, "en"));
    tasks.push({
      id: `${auditId}__${branch}`,
      data: {
        auditId, branch,
        title: String(title || "").slice(0, 140),
        note: String(note || "").slice(0, 400),
        status: "open",
        createdByName: String(byName || "").slice(0, 80),
        items,
        counts: {}
      }
    });
  }
  return tasks;
}

function cleanCounts(raw) {
  const out = {};
  for (const [cd, v] of Object.entries(raw || {})) {
    if (!v || (v.sys === "" && v.act === "" && !v.note)) continue;
    const sys = v.sys === "" || v.sys == null ? null : Math.round(Number(v.sys) * 100) / 100;
    const act = v.act === "" || v.act == null ? null : Math.round(Number(v.act) * 100) / 100;
    if ((sys != null && !isFinite(sys)) || (act != null && !isFinite(act))) continue;
    out[String(cd).slice(0, 40)] = {
      sys, act,
      note: String(v.note || "").trim().slice(0, 200),
      at: v.at || Date.now(),
      byName: String(v.byName || "").slice(0, 80)
    };
  }
  return out;
}

// ---------- demo: this browser only ----------
const DK_A = "eb_demo_tr_audit", DK_T = "eb_demo_tr_audit_tasks";
const dLoad = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (e) { return []; } };
const dSave = (k, a) => { try { localStorage.setItem(k, JSON.stringify(a)); } catch (e) {} dispatchEvent(new Event("eb_audit")); };
const demoUid = () => { try { return sessionStorage.getItem("eb_demo_user") || "demo"; } catch (e) { return "demo"; } };

const DEMO = {
  watchAudits(enabled, cb) {
    if (!enabled) { setTimeout(() => cb([])); return () => {}; }
    const go = () => cb(dLoad(DK_A).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
    addEventListener("eb_audit", go); addEventListener("storage", go); setTimeout(go);
    return () => { removeEventListener("eb_audit", go); removeEventListener("storage", go); };
  },
  watchTasks(scope, isMgr, cb) {
    const go = () => {
      const all = dLoad(DK_T);
      cb((isMgr || scope === "all") ? all : all.filter(t => t.branch === scope));
    };
    addEventListener("eb_audit", go); addEventListener("storage", go); setTimeout(go);
    return () => { removeEventListener("eb_audit", go); removeEventListener("storage", go); };
  },
  async createAudit(cfg) {
    const now = Date.now(), id = "aud_" + now + "_" + Math.random().toString(36).slice(2, 6);
    const tasks = buildTasksForAudit(id, cfg);
    const doc = {
      id,
      title: String(cfg.title || "").slice(0, 140),
      note: String(cfg.note || "").slice(0, 400),
      scopeMode: cfg.scopeMode || "all5",
      branches: tasks.map(t => t.data.branch),
      vouchers: cfg.vouchers,
      status: "open",
      decisions: {},
      vDone: {},
      createdBy: demoUid(),
      createdByName: String(cfg.byName || "").slice(0, 80),
      createdAt: now,
      upd: now
    };
    const as = dLoad(DK_A); as.push(doc); dSave(DK_A, as);
    const ts = dLoad(DK_T);
    for (const t of tasks) ts.push({ ...t.data, id: t.id, createdAt: now, upd: now });
    dSave(DK_T, ts);
    return id;
  },
  async saveBranchCount(taskId, counts, byName) {
    const ts = dLoad(DK_T), t = ts.find(x => x.id === taskId);
    if (!t) throw new Error("not found");
    if (t.status !== "open") throw new Error("closed");
    t.counts = cleanCounts(counts);
    t.submittedAt = Date.now();
    t.submittedBy = demoUid();
    t.submittedByName = String(byName || "").slice(0, 80);
    t.upd = Date.now();
    dSave(DK_T, ts);
  },
  async saveAuditPatch(auditId, patch) {
    const as = dLoad(DK_A), a = as.find(x => x.id === auditId);
    if (!a) throw new Error("not found");
    if (patch.decisions) a.decisions = patch.decisions;
    if (patch.vDone) a.vDone = patch.vDone;
    a.upd = Date.now();
    dSave(DK_A, as);
  },
  async setAuditStatus(auditId, status) {
    const now = Date.now();
    const as = dLoad(DK_A), a = as.find(x => x.id === auditId);
    if (a) { a.status = status; a.upd = now; dSave(DK_A, as); }
    const ts = dLoad(DK_T);
    for (const t of ts) if (t.auditId === auditId) { t.status = status; t.upd = now; }
    dSave(DK_T, ts);
  },
  async deleteAudit(auditId) {
    dSave(DK_A, dLoad(DK_A).filter(a => a.id !== auditId));
    dSave(DK_T, dLoad(DK_T).filter(t => t.auditId !== auditId));
  }
};

// ---------- live: Firestore ----------
const colA = () => fs.collection(db, "tr_audit");
const colT = () => fs.collection(db, "tr_audit_task");

const LIVE = {
  watchAudits(enabled, cb, onErr) {
    if (!enabled) { setTimeout(() => cb([])); return () => {}; }
    return onSnapshot(colA(), s => {
      cb(s.docs.map(d => fixA(d.id, d.data())).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
    }, e => { if (onErr) onErr(e); });
  },
  watchTasks(scope, isMgr, cb, onErr) {
    const q = (isMgr || scope === "all") ? colT() : fs.query(colT(), fs.where("branch", "==", scope));
    return onSnapshot(q, s => {
      cb(s.docs.map(d => fixT(d.id, d.data())));
    }, e => { if (onErr) onErr(e); });
  },
  async createAudit(cfg) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    const ref = fs.doc(colA());
    const id = ref.id;
    const tasks = buildTasksForAudit(id, cfg);
    await fs.setDoc(ref, {
      title: String(cfg.title || "").slice(0, 140),
      note: String(cfg.note || "").slice(0, 400),
      scopeMode: cfg.scopeMode || "all5",
      branches: tasks.map(t => t.data.branch),
      vouchers: cfg.vouchers,
      status: "open",
      decisions: {},
      vDone: {},
      createdBy: u.uid,
      createdByName: String(cfg.byName || "").slice(0, 80),
      createdAt: fs.serverTimestamp(),
      upd: fs.serverTimestamp()
    });
    await Promise.all(tasks.map(t => fs.setDoc(fs.doc(db, "tr_audit_task", t.id), {
      ...t.data,
      createdAt: fs.serverTimestamp(),
      upd: fs.serverTimestamp()
    })));
    return id;
  },
  async saveBranchCount(taskId, counts, byName) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    await fs.updateDoc(fs.doc(db, "tr_audit_task", taskId), {
      counts: cleanCounts(counts),
      submittedAt: fs.serverTimestamp(),
      submittedBy: u.uid,
      submittedByName: String(byName || "").slice(0, 80),
      upd: fs.serverTimestamp()
    });
  },
  async saveAuditPatch(auditId, patch) {
    const p = { upd: fs.serverTimestamp() };
    if (patch.decisions) p.decisions = patch.decisions;
    if (patch.vDone) p.vDone = patch.vDone;
    await fs.updateDoc(fs.doc(db, "tr_audit", auditId), p);
  },
  async setAuditStatus(auditId, status, taskIds) {
    await fs.updateDoc(fs.doc(db, "tr_audit", auditId), { status, upd: fs.serverTimestamp() });
    await Promise.all((taskIds || []).map(tid => fs.updateDoc(fs.doc(db, "tr_audit_task", tid), { status, upd: fs.serverTimestamp() }).catch(() => {})));
  },
  async deleteAudit(auditId, taskIds) {
    await Promise.all((taskIds || []).map(tid => fs.deleteDoc(fs.doc(db, "tr_audit_task", tid)).catch(() => {})));
    await fs.deleteDoc(fs.doc(db, "tr_audit", auditId));
  }
};

window.EB_AUDIT = window.EB_DEMO ? DEMO : LIVE;
