// Demo mode: open any page with ?demo=1 to use the invented data in /demo (no real company data).
// Demo passwords: management "demo", branches "demo1".."demo5".
window.EB_DEMO = /[?&]demo=1\b/.test(location.search);
window.EB_LS = window.EB_DEMO ? 'eb_demo' : 'eb_dash';
// session hand-off from session.js (module) to the pages' classic scripts
window.EB_SESS_P = new Promise(r => { window.EB_SESS_SET = r; });
window.EB_SESS = () => Promise.race([window.EB_SESS_P, new Promise(r => setTimeout(() => r(null), 8000))]);
// distinguishes a real unauthenticated state (null) from a slow network timeout ({ timeout: true })
window.EB_SESS_EX = (ms = 12000) => Promise.race([window.EB_SESS_P, new Promise(r => setTimeout(() => r({ timeout: true }), ms))]);
window.EB_SAFE_NEXT = raw => {
  const s = String(raw || '').trim();
  if (!s || /^index\.html(\?|$)/i.test(s)) return '';
  return /^[a-z0-9_-]+\.html(\?[a-zA-Z0-9_=&%-]*)?$/i.test(s) ? s : '';
};
window.EB_LOGIN_URL = () => {
  const file = (location.pathname.split('/').pop() || '').trim();
  const qs = new URLSearchParams(location.search); qs.delete('demo');
  const q = qs.toString(), next = window.EB_SAFE_NEXT(file + (q ? '?' + q : ''));
  const p = new URLSearchParams();
  if (window.EB_DEMO) p.set('demo', '1');
  if (next) p.set('next', next);
  const str = p.toString();
  return './' + (str ? '?' + str : '');
};
window.EB_HDR = async () => { try { const t = window.EB_TOKEN && await window.EB_TOKEN(); return t ? { Authorization: 'Bearer ' + t } : {}; } catch (e) { return {}; } };
window.EB_URL = (fs, id, key) => window.EB_DEMO ? 'demo/' + id + '.json' : fs + id + '?key=' + key;
if (window.EB_DEMO) document.addEventListener('DOMContentLoaded', () => {
  document.body.insertAdjacentHTML('afterbegin', '<div style="position:sticky;top:0;z-index:99;background:#b45309;color:#fff;text-align:center;font:600 14px/1.6 inherit;padding:6px 10px">نسخة تجريبية ببيانات وهمية: اسم المستخدم demo للإدارة أو demo1 إلى demo5 للفروع، وكلمة المرور demo</div>');
  for (const a of document.querySelectorAll('a[href$=".html"], a[href="./"]')) a.href = a.getAttribute('href') + '?demo=1';
});
