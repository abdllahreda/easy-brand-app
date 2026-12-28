// Barcode / QR scanning with the device camera, for every item search in the app.
// Uses the browser's own BarcodeDetector (Chrome / Edge on Android, ChromeOS, macOS). Where the browser has none
// (iPhone / iPad: every browser there is Safari inside, and Firefox), it loads the same reader from this app's own files
// (vendor/barcode: barcode-detector + zxing-wasm, MIT) on the first scan only. Nothing comes from another site and
// nothing leaves the device. A USB / Bluetooth barcode scanner also works everywhere, because it types into the search box.
//   EB_SCAN.ok                 -> true when the camera scanner can be offered
//   EB_SCAN.button(id)         -> HTML of a «مسح» button (empty string when not supported)
//   EB_SCAN.open(cb)           -> opens the camera; cb(code, raw) gets the item barcode (GTIN) and the full raw scanned text
//   EB_SCAN.code(text)         -> the barcode inside a scanned text (GS1 / QR / Digital Link), else the text
//   EB_SCAN.has(barcodes, q)   -> true when q (digits) is one of the item's barcodes ("a|b|c")
(function () {
  const native = 'BarcodeDetector' in window;
  const ok = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && (native || typeof WebAssembly === 'object');
  const BASE = new URL('vendor/barcode/', (document.currentScript && document.currentScript.src) || location.href).href;
  let LIB = null;   // the app's own copy of the reader, loaded once when the browser has no BarcodeDetector
  const reader = () => native ? Promise.resolve(window.BarcodeDetector) : (LIB ||= new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = BASE + 'ponyfill.js';
    sc.onload = () => { try {
      const api = window.BarcodeDetectionAPI;
      api.prepareZXingModule({ overrides: { locateFile: (p, pre) => p.endsWith('.wasm') ? BASE + 'zxing_reader.wasm' : pre + p }, fireImmediately: true });
      res(api.BarcodeDetector);
    } catch (e) { rej(e); } };
    sc.onerror = () => { LIB = null; rej(new Error('load')); };
    document.head.appendChild(sc);
  }));
  const digits = s => String(s || '').replace(/\D/g, '');
  const strip0 = s => s.replace(/^0+/, '');
  // GS1 element strings (DataMatrix / QR on medicine packs): (01) GTIN-14, often after FNC1 (\x1d) or "]d2"/"]Q3"
  function code(text) {
    const t = String(text || '').trim();
    let m = t.match(/\/01\/(\d{14})/);                       // GS1 Digital Link URL
    if (!m) m = t.match(/\(01\)(\d{14})/);                  // human-readable GS1: (01)GTIN(17)…
    if (!m) m = t.match(/(?:^|\x1d|\]d2|\]Q3|\]C1|\(|\D)01(\d{14})/);  // GS1 element string, with or without brackets
    if (!m && /^\D{0,3}01\d{14}/.test(t)) m = t.match(/01(\d{14})/);
    if (m) return m[1][0] === '0' ? m[1].slice(1) : m[1];   // GTIN-14 with a leading 0 is the EAN-13 on the box
    if (/^\d{8,14}$/.test(t)) return t;                      // EAN-8 / EAN-13 / UPC-A / GTIN-14
    return t;
  }
  function has(barcodes, q) {
    const d = strip0(digits(code(q))); if (d.length < 6) return false;   // a handheld scanner types the QR / DataMatrix text: take the GTIN out of it
    return String(barcodes || '').split('|').some(b => { const x = strip0(digits(b)); return x && (x === d || (d.length >= 8 && x.endsWith(d))); });
  }
  const IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/><path d="M7 9v6M10 9v6M13 9v6M16 9v6"/></svg>';
  const button = id => ok ? `<button type="button" class="ebscan-b" id="${id}" title="مسح الباركود أو QR بالكاميرا">${IC}<span>مسح</span></button>` : '';
  const CSS = `.ebscan-b{display:inline-flex;align-items:center;gap:6px;flex:none;font:inherit;font-size:14px;font-weight:700;border:1.5px solid #dfe8e5;background:#fff;color:#1d3c8f;border-radius:10px;padding:0 12px;min-height:44px;cursor:pointer}
.ebscan-b svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
#ebscan{position:fixed;inset:0;z-index:80;background:#000d;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;direction:rtl;font:15px/1.5 "IBM Plex Sans Arabic",Tahoma,sans-serif;color:#fff}
#ebscan .v{position:relative;width:min(92vw,480px);aspect-ratio:3/4;max-height:70vh;border-radius:16px;overflow:hidden;background:#111}
#ebscan video{width:100%;height:100%;object-fit:cover}
#ebscan .f{position:absolute;inset:22% 10%;border:3px solid #ffffffcc;border-radius:14px;box-shadow:0 0 0 999px #0005}
#ebscan button{font:inherit;font-weight:700;border:0;border-radius:12px;min-height:46px;padding:0 22px;background:#fff;color:#10231e;cursor:pointer}
@media print{.ebscan-b,#ebscan{display:none!important}}`;
  if (ok) { const st = document.createElement('style'); st.textContent = CSS; (document.head || document.documentElement).appendChild(st); }

  let busy = false;
  async function open(cb) {
    if (!ok || busy) return; busy = true;
    let stream = null, done = false, det = null;
    document.body.insertAdjacentHTML('beforeend', `<div id="ebscan" role="dialog" aria-modal="true" aria-label="مسح الباركود"><div>وجّه الكاميرا إلى الباركود أو رمز QR</div><div class="v"><video playsinline muted></video><div class="f"></div></div><div id="ebscan-m" role="status"></div><button type="button" id="ebscan-x">إلغاء</button></div>`);
    const box = document.getElementById('ebscan'), video = box.querySelector('video'), msg = t => { const m = document.getElementById('ebscan-m'); if (m) m.textContent = t; };
    const close = () => { done = true; busy = false; if (stream) stream.getTracks().forEach(t => t.stop()); box.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    document.getElementById('ebscan-x').onclick = close;
    if (!native && !LIB) msg('جارٍ تجهيز قارئ الباركود (أول مرة فقط)…');
    // the camera starts right away (on the tap), while the reader gets ready
    const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix'];
    const detP = reader().then(async BD => { const have = BD.getSupportedFormats ? await BD.getSupportedFormats() : want; return new BD({ formats: want.filter(f => have.includes(f)) }); });
    detP.catch(() => {});
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      if (done) { stream.getTracks().forEach(t => t.stop()); return; }
      video.srcObject = stream; await video.play();
    } catch (e) {
      msg(e && e.name === 'NotAllowedError' ? 'اسمح للمتصفح باستخدام الكاميرا ثم حاول مرة أخرى.' : 'تعذّر تشغيل الكاميرا.');
      return;
    }
    try { det = await detP; } catch (e) { msg(native ? 'قارئ الباركود غير متاح في هذا المتصفح.' : 'تعذّر تحميل قارئ الباركود. تأكد من الإنترنت وحاول مرة أخرى.'); return; }
    msg('');
    const tick = async () => {
      if (done) return;
      try {
        const r = await det.detect(video);
        if (r && r.length) { const raw = r[0].rawValue, v = code(raw); if (navigator.vibrate) navigator.vibrate(60); close(); cb(v, raw); return; }
      } catch (e) {}
      setTimeout(tick, 180);
    };
    tick();
  }
  window.EB_SCAN = { ok, open, code, has, button };
})();
