// Cancelling a combined order after it was sent (owner's request 2026-12-29), from «عمل طلبيات مجمّعة» or from «الترسية»: the orders of all its pharmacies are cancelled,
// and the transfer requests it created are taken back. A transfer the giving pharmacy already approved is taken back only when he ticks it (the boxes may have moved),
// and a received one is never touched. Page part here, reading and writing in orders-core.js.
import { esc, fm, when, toast, transfersOf, cancelTransfers, cancelOrders } from "./orders-core.js";
import { logAct } from "./auth.js";

export const mayCancel = S => S.owner || S.can("ord_mgr") && S.can("ord");
// For an order already cancelled (g.gone) it only takes back the transfers that are still running.
// g = a combined order of groupOrders, orders = its branch orders. Calls done() after it was cancelled.
export async function cancelDlg(S, g, orders, done) {
  const d = document.getElementById("dlg"), $ = id => document.getElementById(id); let T, busy = false;
  d.innerHTML = '<p class="empty mute">جارٍ مراجعة طلبات التحويل بتاعتها…</p>'; d.oncancel = e => { if (busy) e.preventDefault(); }; d.showModal();
  try { T = await transfersOf(orders); } catch (e) { d.close(); return toast("تعذّر تحميل طلبات التحويل. اتأكد من الإنترنت وحاول تاني."); }
  const of = s => T.filter(t => t.status === s), wait = of("pending"), ok = of("approved"), got = of("received"), boxes = L => fm(L.reduce((a, t) => a + (t.okQty || t.qty), 0)), li = (b, t) => `<div class="li"><span><b>${b}</b><div class="small mute">${t}</div></span></div>`;
  d.innerHTML = `<h2>${g.gone ? "تلغي طلبات التحويل الباقية من الطلبية دي؟" : "تلغي الطلبية المجمّعة دي؟"}</h2><p class="small mute" style="margin:4px 0 10px">طلبية ${when(g.at)}، ${esc(g.brs.join("، "))}. ${fm(g.items.length)} صنف.</p>
${g.gone ? "" : li(g.brs.length === 1 ? "طلبية فرع واحد هتتلغي" : `طلبيات ${fm(g.brs.length)} فروع هتتلغي`, "هتختفي من الترسية ومن «طلبيات الفروع»، وتظهر للفرع إنها ملغية.")}
${wait.length ? li(`${fm(wait.length)} طلب تحويل هيتلغوا (${boxes(wait)} علبة)`, "لسه الفروع ما ردتش عليهم.") : ""}
${ok.length ? `<div class="wn" style="margin:10px 0"><b>${fm(ok.length)} طلب تحويل الفروع وافقت عليهم (${boxes(ok)} علبة) ولسه ما اتأكدش استلامهم.</b><label class="ckl"><input type="checkbox" id="cx_ok"><span>الغيهم كمان. سيبهم من غير علامة لو البضاعة اتحركت فعلًا.</span></label></div>` : ""}
${got.length ? li(`${fm(got.length)} طلب تحويل اتأكد استلامهم`, "مش هيتغيروا.") : ""}${T.length ? "" : li("مفيش طلبات تحويل مرتبطة بيها", "")}
${g.gone ? "" : '<p class="small mute">لو كنت بعت أمر شراء لمورد، بلّغه بنفسك. الطلبية الملغية مش بترجع، بس تقدر تعمل واحدة جديدة.</p>'}
<div class="row" style="margin-top:14px"><button type="button" class="btn" style="background:var(--bad)" id="cx_go">${g.gone ? "أيوه، الغي التحويلات" : "أيوه، الغي الطلبية"}</button><button type="button" class="btn s" id="cx_no">رجوع</button></div>`;
  $("cx_no").onclick = () => d.close();
  $("cx_go").onclick = async () => {
    const all = !!($("cx_ok") && $("cx_ok").checked); if (g.gone && !all && !wait.length) return toast("علّم على المربع الأول عشان التحويلات تتلغي."); busy = true; for (const b of d.querySelectorAll("button,input")) b.disabled = true; $("cx_go").textContent = "جارٍ الإلغاء…";
    // the transfers first: if the connection drops in the middle, the order is still in the list and pressing again finishes the rest
    try { await cancelTransfers(all ? [...wait, ...ok] : wait); if (!g.gone) await cancelOrders(orders, S); }
    catch (e) { busy = false; d.close(); return toast("الإلغاء ما كملش. ممكن فرع رد على تحويل دلوقتي، افتح الإلغاء تاني وكمّل."); }
    busy = false; logAct("إلغاء طلبية مجمّعة"); d.close(); done(); toast(g.gone ? "التحويلات اتلغت." : "الطلبية اتلغت.");
  };
}
