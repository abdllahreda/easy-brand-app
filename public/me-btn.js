// «ملفي»: the small button on the app's screens that opens the pharmacist's own page (me.html), where he signs in with his
// own password. It carries no data and does not touch the branch's sign-in. Same tab on purpose: the branch session is per tab.
(function () {
  function mount() {
    if (document.getElementById("ebme-b")) return;
    const st = document.createElement("style");
    st.textContent = `#ebme-b{position:fixed;left:60px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:57;display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 13px 0 14px;border-radius:999px;border:1px solid #ffffff33;background:#1d3c8fe6;color:#fff;font:700 13px/1 "IBM Plex Sans Arabic",Tahoma,sans-serif;text-decoration:none;box-shadow:0 6px 18px #0004;opacity:.92;transition:opacity .18s,transform .18s}
#ebme-b:hover,#ebme-b:focus-visible{opacity:1;transform:translateY(-1px)}#ebme-b svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media print{#ebme-b{display:none!important}}@media (prefers-reduced-motion:reduce){#ebme-b{transition:none}}`;
    document.head.appendChild(st);
    const a = document.createElement("a"); a.id = "ebme-b"; a.href = "me.html" + (window.EB_DEMO ? "?demo=1" : ""); a.title = "ملفي: قسيمة راتبك بحسابك الخاص";
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg><span>ملفي</span>';
    document.body.appendChild(a);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
