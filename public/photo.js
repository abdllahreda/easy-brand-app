// Item photos (owner, 2026-12-29): a small photo beside the item, pressed to enlarge. Signed-in staff only.
// The photos are static files in /ph, each one encrypted (AES-GCM) under a name that says nothing (HMAC of the item code).
// The key and the list of items that have a photo come inside the encrypted inventory data (D.ph = {k, c: ["code" | "code.version" | "code.version.f"]}),
// so there is no extra Firestore read. The key is never stored in the repository. Made by tools/photos_seal.py on the management PC.
(() => {
  const esc = t => String(t).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), enc = new TextEncoder();
  const PILL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9.2 9.2 5.6 5.6"/></svg>';
  // shared base styles (inserted first in <head> so page-level overrides still win)
  if (!document.getElementById('ebph-css')) {
    const st = document.createElement('style');
    st.id = 'ebph-css';
    st.textContent = `.phw{display:flex;gap:8px;align-items:center}.phw>div{flex:1;min-width:0}
.phw-e{display:flex;gap:8px;align-items:center;justify-content:space-between}.phw-e>div{flex:1;min-width:0}
.ph{flex:none;width:52px;height:52px;padding:3px;border:1px solid var(--line,#e3ebe8);border-radius:10px;background:#fff;display:grid;place-items:center;overflow:hidden;cursor:zoom-in}
.ph.ph-sm{width:36px;height:36px;padding:2px;border-radius:8px}
.ph.ph-md{width:42px;height:42px;padding:2px;border-radius:9px}
.ph img{width:100%;height:100%;object-fit:contain;display:block}.ph svg{width:22px}.ph.ph-sm svg{width:16px}
.ph0{background:var(--g2,#e6eefb);color:var(--mute,#5b6f69);cursor:default;opacity:.6}
.ph:focus-visible{outline:2px solid var(--gt,#1d3c8f);outline-offset:2px}
.phd{border:0;border-radius:18px;padding:16px;width:min(92vw,460px);background:#fff;color:#17302a;text-align:center;box-shadow:0 20px 60px #0006;position:fixed;margin:auto}.phd::backdrop{background:#0b1f1ab3}
.phi{aspect-ratio:1;display:grid;place-items:center}.phi img{width:100%;height:100%;object-fit:contain;display:block}.phn{font-weight:700;direction:ltr;margin-top:8px}.phc{color:#5d6f69;font-size:13px}
.phx{position:absolute;inset-inline-end:10px;top:10px;width:44px;height:44px;border-radius:50%;border:0;background:#eef4f1;color:#17302a;font-size:18px;cursor:pointer;z-index:1}
@media print{.ph{display:none!important}}`;
    document.head.prepend(st);
  }
  let src = null, keys = null, refs = null, fastPh = null, fastP = null;
  const FS = 'https://firestore.googleapis.com/v1/projects/easy-brand-pharmacy/databases/(default)/documents/dash/';
  const FS_KEY = 'AIzaSyD96bvj4fblhHn5kb546xepydnPZ5-Kd8s';
  const b64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
  // load D.ph for screens that do not fetch dash/inv_index themselves: checks EB_FAST cache first (0 network reads for branches),
  // then falls back to reading inv_index in RAM only (never cached on device for cost sessions). No-op in demo mode.
  function init(sess, onReady) {
    if (window.EB_DEMO || !sess) return Promise.resolve(null);
    if (window.EB_PHOTO_DATA && window.EB_PHOTO_DATA()) return Promise.resolve(window.EB_PHOTO_DATA());
    if (fastPh) return Promise.resolve(fastPh);
    if (!fastP) {
      fastP = (async () => {
        try {
          if (window.EB_FAST && sess.uid) {
            const hit = await EB_FAST.getData(sess.uid, 'inv');
            const ph = hit && hit.data && hit.data.ph;
            if (ph && ph.k && Array.isArray(ph.c)) { fastPh = ph; return ph; }
          }
          if (!sess.keys || !sess.keys.length) return null;
          const hdr = window.EB_HDR ? await EB_HDR() : (sess.user ? { Authorization: 'Bearer ' + await sess.user.getIdToken() } : {});
          const getD = async id => { const r = await fetch(FS + id + '?key=' + FS_KEY, { cache: 'no-store', headers: hdr }); if (!r.ok) throw 0; return (await r.json()).fields || {}; };
          const f = await getD('inv_index'), idx = JSON.parse(f.vault.stringValue);
          for (const pw of sess.keys) {
            const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey', 'deriveBits']);
            for (const e of idx.entries) {
              const key = window.EB_FAST
                ? await EB_FAST.deriveKey(sess.uid, pw, e.s, idx.iter, base)
                : await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(e.s), iterations: idx.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
              try { await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.ci) }, key, b64(e.cc)); } catch (x) { continue; }
              const parts = await Promise.all(e.parts.map(id => getD(id).then(d => d.part.stringValue)));
              const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.i) }, key, b64(parts.join('')));
              const d = JSON.parse(await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
              if (d && d.ph && d.ph.k && Array.isArray(d.ph.c)) { fastPh = d.ph; return d.ph; }
              return null;
            }
          }
        } catch (e) {}
        return null;
      })();
    }
    return fastP.then(ph => { if (ph && typeof onReady === 'function') onReady(ph); return ph; });
  }
  // «code.version.f» = a photo taken in a pharmacy («صوّر الأصناف»): sealed the same way, but in Firestore (dash/ph_*), so approving it needs
  // no new release of the app. One read per photo and device: the browser keeps it (cache eb-ph; still encrypted).
  async function stored(id) {
    const c = window.caches ? await caches.open('eb-ph').catch(() => null) : null, u = FS + id, hit = c && await c.match(u);
    const r = hit || await fetch(u); if (r.status === 404) return null; if (!r.ok) throw new Error('photo ' + r.status);
    if (c && !hit) c.put(u, r.clone()).catch(() => {});
    const f = (await r.json()).fields; return {b: Uint8Array.from(atob(f.d.bytesValue), x => x.charCodeAt(0)).buffer, f};
  }
  async function hashed(t) { const m = new Uint8Array(await crypto.subtle.sign('HMAC', (await keys)[1], enc.encode(t))); return [...m.slice(0, 12)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  async function unseal(b) { return URL.createObjectURL(new Blob([await crypto.subtle.decrypt({name: 'AES-GCM', iv: b.slice(0, 12)}, (await keys)[0], b.slice(12))], {type: 'image/webp'})); }
  // the picture without its background that waits for the review («صوّر الأصناف»): {u, ok: [sure of the cut, per shot], best: the shot it suggests} or null when the management PC has not made it yet
  async function cutOf(code, at) { if (!use()) return null; const d = await stored('phc_' + await hashed(`c${code}.${at}`)); return d && {u: await unseal(d.b), ok: [...d.f.ok.stringValue].map(x => x === '1'), best: +d.f.best.integerValue}; }
  const jobs = new Map(), done = new Map();   // ref -> promise of the picture's address / the address itself
  function use() {
    const p = (window.EB_PHOTO_DATA ? window.EB_PHOTO_DATA() : null) || fastPh; if (!p || !p.k || !Array.isArray(p.c)) return null;
    if (src !== p) {
      if (!src || src.k !== p.k) { const raw = Uint8Array.from(p.k.match(/../g), x => parseInt(x, 16));
        keys = Promise.all([crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']), crypto.subtle.importKey('raw', raw, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign'])]); }
      src = p; refs = new Map(p.c.map(r => [String(r).split('.')[0], String(r)]));
    }
    return refs;
  }
  function load(size, ref) {
    const id = size + ref; if (jobs.has(id)) return jobs.get(id);
    const j = (async () => {
      // the name is made from the code and its version («code» alone = version 1); f only says where the picture is
      const far = ref.endsWith('.f'), name = await hashed(size + (far ? ref.slice(0, -2) : ref)); let b;
      if (far) { const d = await stored('ph_' + name); if (!d) throw new Error('photo 404'); b = d.b; }
      else { const r = await fetch('ph/' + name + '.bin'); if (!r.ok) throw new Error('photo ' + r.status); b = await r.arrayBuffer(); }
      const u = await unseal(b);
      done.set(id, u); return u;
    })();
    jobs.set(id, j); j.catch(() => jobs.delete(id)); return j;
  }
  const img = u => `<img alt="" src="${u}">`;
  // only the photos near the screen are downloaded
  const near = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); load('s', e.target.dataset.ph).then(u => { e.target.innerHTML = img(u); }, () => { e.target.innerHTML = PILL; }); } }, {rootMargin: '150px'});
  const scan = () => document.querySelectorAll('button.ph:empty:not([data-w])').forEach(b => { b.dataset.w = 1; near.observe(b); });
  new MutationObserver(scan).observe(document.documentElement, {childList: true, subtree: true});
  // nothing at all while the data has no photos (older data, demo)
  function cell(code, name) {
    const m = use(); if (!m) return '';
    const ref = m.get(String(code)); if (!ref) return `<span class="ph ph0">${PILL}</span>`;
    const u = done.get('s' + ref);
    return `<button type="button" class="ph" data-ph="${esc(ref)}" data-nm="${esc(name)}" aria-label="تكبير صورة ${esc(name)}">${u ? img(u) : ''}</button>`;
  }
  // compact thumbnail for dense tables/cards: renders nothing when the item has no photo yet (appears automatically once a photo is added to D.ph)
  function thumb(code, name, cls = 'ph-sm') {
    const m = use(); if (!m) return '';
    const ref = m.get(String(code)); if (!ref) return '';
    const u = done.get('s' + ref);
    return `<button type="button" class="ph ${esc(cls)}" data-ph="${esc(ref)}" data-nm="${esc(name)}" aria-label="تكبير صورة ${esc(name)}">${u ? img(u) : ''}</button>`;
  }
  function has(code) { const m = use(); return !!(m && m.has(String(code))); }
  function wrap(code, name, html, cls = 'ph-sm') { const p = thumb(code, name, cls); return p ? `<div class="phw-e"><div>${html}</div>${p}</div>` : html; }
  const box = document.createElement('dialog'); box.className = 'phd'; box.setAttribute('aria-label', 'صورة الصنف');   // joins the page at the first press
  function open(b) {
    const ref = b.dataset.ph, u = done.get('l' + ref) || done.get('s' + ref);
    box.innerHTML = `<button type="button" class="phx" aria-label="إغلاق">✕</button><div class="phi">${u ? img(u) : ''}</div><div class="phn">${esc(b.dataset.nm)}</div><div class="phc">${esc(ref.split('.')[0])}</div>`;
    const at = box.querySelector('.phi'); if (!box.isConnected) document.body.append(box); box.showModal();
    load('l', ref).then(x => { at.innerHTML = img(x); }, () => { if (!u) at.textContent = 'تعذّر تحميل الصورة. تأكد من الإنترنت وحاول مرة أخرى.'; });
  }
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('.phx')) box.close(); });
  // capture: inside the suggestions a press on the photo enlarges it and does not choose the item
  const onPhoto = e => e.target.closest && e.target.closest('button.ph');
  document.addEventListener('mousedown', e => { if (onPhoto(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('click', e => { const b = onPhoto(e); if (b) { e.preventDefault(); e.stopPropagation(); open(b); } }, true);
  window.EB_PHOTO = {cell, thumb, wrap, has, init, cutOf};
})();
