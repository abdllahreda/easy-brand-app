// Demo mode: open any page with ?demo=1 to use the invented data in /demo (no real company data).
// Demo passwords: management "demo", branches "demo1".."demo5".
window.EB_DEMO = /[?&]demo=1\b/.test(location.search);
window.EB_LS = window.EB_DEMO ? 'eb_demo' : 'eb_dash';
// session hand-off from session.js (module) to the pages' classic scripts
window.EB_SESS_P = new Promise(r => { window.EB_SESS_SET = r; });
// signed in on this tab (fast.js keeps the summary): wait for the live check however slow the connection is,
// so a slow network never sends a signed-in user back to the sign-in page in a loop
window.EB_SESS = () => (window.EB_FAST && window.EB_FAST.peekSession()) ? window.EB_SESS_P : Promise.race([window.EB_SESS_P, new Promise(r => setTimeout(() => r(null), 8000))]);
window.EB_HDR = async () => { try { const t = window.EB_TOKEN && await window.EB_TOKEN(); return t ? { Authorization: 'Bearer ' + t } : {}; } catch (e) { return {}; } };
window.EB_URL = (fs, id, key) => window.EB_DEMO ? 'demo/' + id + '.json' : fs + id + '?key=' + key;
if (window.EB_DEMO) document.addEventListener('DOMContentLoaded', () => {
  document.body.insertAdjacentHTML('afterbegin', '<div style="position:sticky;top:0;z-index:99;background:#b45309;color:#fff;text-align:center;font:600 14px/1.6 inherit;padding:6px 10px">نسخة تجريبية ببيانات وهمية: اسم المستخدم demo للإدارة أو demo1 إلى demo5 للفروع، وكلمة المرور demo</div>');
  for (const a of document.querySelectorAll('a[href$=".html"], a[href="./"]')) a.href = a.getAttribute('href') + '?demo=1';
});
