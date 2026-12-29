// The rules of «صوّر الأصناف» without the screen (checked by tools/check_itemphoto.mjs).
export const MED = "دواء";

// Items that need a photo: in stock now (in one pharmacy, or in any when br is empty), with no photo from elsewhere (`have`).
// D.stock rows: [item index, [stock per branch], [monthly sales per branch]]. Order: to be taken again, then the best sellers.
export function rowsFor(D, { br = "", have = null, meta = new Map(), cat = () => true }) {
  const B = D.branches || [], j = B.indexOf(br), out = [];
  for (const [i, st, mo] of D.stock || []) {
    const x = D.items[i]; if (!x || !x[0] || !/^[\w-]{1,40}$/.test(x[0]) || !cat(x[2])) continue;
    const code = String(x[0]); const m = meta.get(code); if (have && have.has(code) && !(m && m.status === "redo")) continue;
    if (br && j < 0) continue;
    const at = B.filter((_, k) => (br ? k === j : true) && (st[k] || 0) > 0); if (!at.length) continue;
    out.push({ i, code, name: x[1], at, st: br ? st[j] : st.reduce((a, v) => a + Math.max(0, v || 0), 0), mo: br ? mo[j] || 0 : mo.reduce((a, v) => a + (v || 0), 0), status: m ? m.status : "", note: m ? m.note : "" });
  }
  return out.sort((a, b) => (b.status === "redo") - (a.status === "redo") || b.mo - a.mo || (a.name < b.name ? -1 : 1));
}
export const summary = r => ({ all: r.length, done: r.filter(x => x.status === "new" || x.status === "ok").length });

// The square of the video under the white frame. The video fills its box like CSS object-fit: cover.
export function cropOf(vw, vh, box, fr) {
  const k = Math.max(box.width / vw, box.height / vh);
  const s = Math.min(fr.width / k, vw, vh), x = (fr.left - box.left + (vw * k - box.width) / 2) / k, y = (fr.top - box.top + (vh * k - box.height) / 2) / k;
  return { x: Math.max(0, Math.min(vw - s, x)), y: Math.max(0, Math.min(vh - s, y)), s };
}

// A hint only, it never blocks: how sharp the strongest edges are (a blurred box has no sharp step anywhere), and the light.
export function quality(d, w, h) {
  const g = new Float32Array(w * h); let sum = 0;
  for (let i = 0; i < g.length; i++) sum += g[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
  const hist = new Uint32Array(256); let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; hist[Math.min(255, Math.max(Math.abs(g[i + 1] - g[i - 1]), Math.abs(g[i + w] - g[i - w])) | 0)]++; n++; }
  let c = 0, e = 255; for (; e > 0; e--) if ((c += hist[e]) >= n * .005) break;
  const mean = sum / g.length;
  return { sharp: e >= 45, light: mean >= 55, edge: e, mean };
}

// The item codes of the first sheet of «ربط الصور بالأكواد»: only codes that ICP knows
export function codesOf(rows, known) {
  const h = rows.findIndex(r => (r || []).some(c => String(c || "").trim() === "كود الصنف")); if (h < 0) return [];
  const k = rows[h].findIndex(c => String(c || "").trim() === "كود الصنف");
  return [...new Set(rows.slice(h + 1).map(r => String((r || [])[k] ?? "").trim()).filter(c => known.has(c)))];
}

// Items whose photo the app already shows: D.ph.c = ["code" | "code.version"] inside the inventory data; null when the data has none
export const haveOf = D => D && D.ph && Array.isArray(D.ph.c) && D.ph.c.length ? new Set(D.ph.c.map(r => String(r).split(".")[0])) : null;
