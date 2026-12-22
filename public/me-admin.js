// The owner's side of «ملفي» (used by payroll.html only): pharmacists' accounts and sending the approved slips.
// The list of accounts (with each file key) is one encrypted document in the owner-only «payroll» collection.
import { rnd, to64, b64, derive, wrapKey, sealDoc, memail, genPw, cleanUser, userOk } from "./me-core.js";
import { slipModel } from "./payslip.js";
import { norm } from "./payroll-calc.js";

// be: get / commit / createAuth / now. loadReg(): the accounts list. box: the owner's mailbox (see memail). regOp(list): the write that saves it, for the same commit.
export function meAdmin({ be, box, loadReg, regOp }) {
  const reg = async () => (await loadReg()) || {};
  // the owner's actions run one after another, so two of them never save the accounts list over each other
  let q = Promise.resolve(); const turn = fn => { const r = q.then(fn); q = r.catch(() => {}); return r; };

  // a new account, or (reset) a new sign-in for the same file; the old sign-in stops in the same step
  async function open(emp, username) {
    const R = await reg(), old = R[emp.id], u = old ? old.user : cleanUser(username);
    if (!old) {
      if (!userOk(u)) throw new Error("اسم المستخدم: حروف إنجليزية صغيرة وأرقام فقط، من حرفين إلى 30.");
      if (u === "admin" || await be.get("me_logins/" + u) || await be.get("logins/" + u)) throw new Error("اسم المستخدم مستخدم من قبل.");
    }
    const pw = genPw(), email = memail(u, box), d = await derive(u, pw), raw = old ? b64(old.key) : rnd(32);
    const pid = old ? old.pid : [...rnd(12)].map(x => x.toString(16).padStart(2, "0")).join("");
    const uid = await be.createAuth(email, d.auth);
    R[emp.id] = { ...(old || { pid, user: u, key: to64(raw), names: [emp.name], sent: {} }), uid, active: true, at: new Date().toISOString() };
    const ops = old ? [["me_users/" + old.uid, null], ["me_key/" + old.uid, null]] : [];
    ops.push(["me_users/" + uid, { pid, active: true, must: true, at: be.now() }], ["me_key/" + uid, { w: [await wrapKey(d.wrap, pid, raw)], at: be.now() }], ["me_logins/" + u, { email }], await regOp(R));
    await be.commit(ops);
    return { user: u, pw };
  }
  async function setActive(id, on) {
    const R = await reg(), a = R[id]; if (!a) return;
    a.active = on; await be.commit([["me_users/" + a.uid, { active: on }, true], await regOp(R)]);
  }
  async function samePerson(emp) {
    const R = await reg(), a = R[emp.id]; if (!a) return;
    a.names = [...a.names, emp.name]; await be.commit([await regOp(R)]);
  }
  // months = [{ m, closed, k, emps }] (emps = compute(...).emps). Sends every approved slip that its owner has not received yet;
  // a month that was reopened is replaced by «under review» until it is approved again. Safe to run again at any time.
  async function sync(months) {
    const R = await reg(), ops = []; let n = 0;
    for (const id in R) {
      const a = R[id]; if (!a.active) continue;
      for (const { m, closed, k, emps } of months) {
        // the name must be the account's own too: a code given to another person never opens someone else's slip
        const x = closed && emps.find(e => e.e.id === id && a.names.some(z => norm(z) === norm(e.e.name)) && (Math.abs(e.total) > 0.004 || Math.abs(e.ded) > 0.004));
        const want = x ? closed : a.sent[m] ? "r" : null; if (!want || a.sent[m] === want) continue;
        const doc = "s_" + m, obj = x ? { m, at: closed, slip: slipModel(x, k, m) } : { m, review: true };
        ops.push([`me_data/${a.pid}/d/${doc}`, { ...await sealDoc(b64(a.key), a.pid, doc, obj), at: be.now() }]);
        a.sent[m] = want; if (x) n++;
      }
    }
    if (!ops.length) return { n, R };
    for (let i = 0; i < ops.length; i += 400) await be.commit(ops.slice(i, i + 400));
    await be.commit([await regOp(R)]);   // last: if anything above failed, the next run sends it again
    return { n, R };
  }
  return { reg, open: (e, u) => turn(() => open(e, u)), setActive: (i, on) => turn(() => setActive(i, on)), samePerson: e => turn(() => samePerson(e)), sync: m => turn(() => sync(m)) };
}
