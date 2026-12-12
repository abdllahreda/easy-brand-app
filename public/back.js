// «رجوع» button: goes back to the previous screen of the app, or to the home page when the screen was opened directly.
// Any element with [data-back] becomes the back button (added in each page's header).
(function () {
  function back() {
    let sameApp = false;
    try { sameApp = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
    if (sameApp && history.length > 1) history.back();
    else location.href = './' + (window.EB_DEMO ? '?demo=1' : '');
  }
  const wire = () => document.querySelectorAll('[data-back]').forEach(b => { b.onclick = e => { e.preventDefault(); back(); }; });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  window.EB_BACK = back;
})();
