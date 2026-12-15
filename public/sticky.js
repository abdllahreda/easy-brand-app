// Two-layer Sticky Flexible Headers helper shared across pages:
// 1) Measures demo banner (--dh), top sticky bar (--sh), optional sticky filter bar (--ch),
//    and the resulting sticky table/section header offset (--th).
// 2) Smoothly tucks controlling navigation & filter bars on scroll-down (body.hdr-hide)
//    and glides them back immediately on slight scroll-up.
(function () {
  if (window.EB_STICKY) return;
  let sy = 0, sa = 0;
  function sync() {
    const dm = window.EB_DEMO ? document.querySelector('body>div[style*="sticky"]') : null;
    const dh = dm ? dm.getBoundingClientRect().height : 0;
    const topEl = document.querySelector('.sbar, body>header, body>.top');
    const sh = topEl && getComputedStyle(topEl).display !== 'none' ? topEl.getBoundingClientRect().height : 0;
    const flt = document.querySelector('.flt-stick');
    const fh = flt && getComputedStyle(flt).display !== 'none' ? flt.getBoundingClientRect().height : 0;
    const rt = document.documentElement.style;
    rt.setProperty('--dh', dh.toFixed(1) + 'px');
    rt.setProperty('--sh', (dh + sh).toFixed(1) + 'px');
    rt.setProperty('--ch', (dh + sh).toFixed(1) + 'px');
    rt.setProperty('--th', (dh + sh + fh).toFixed(1) + 'px');
  }
  function onScroll() {
    const y = window.scrollY || 0, dy = y - sy; sy = y;
    if (y < 90) { sa = 0; document.body.classList.remove('hdr-hide'); return; }
    if (Math.abs(dy) < 2) return;
    sa = (dy > 0) === (sa > 0) ? sa + dy : dy;
    if (sa >= 28 && y > 140) { document.body.classList.add('hdr-hide'); sa = 0; }
    else if (sa <= -14) { document.body.classList.remove('hdr-hide'); sa = 0; }
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', sync);
  addEventListener('DOMContentLoaded', sync);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync);
  window.EB_STICKY = { sync, show: () => { sa = 0; document.body.classList.remove('hdr-hide'); } };
})();
