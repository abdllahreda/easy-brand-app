// Cuts the background out of a photo of a box, on this computer only (model file silueta.onnx, a small U2-Net from the rembg releases; no outside service).
// cutter(modelPath, {ort, sharp}) -> async (picture file) => ({ rgb, ok, look }): 600 px square on white with the box in the middle;
// ok = it looks sure; look = { sharp, glare, light } of the box itself, for bestOf()
export const SIZE = 600;
const N = 320, MEAN = [.485, .456, .406], STD = [.229, .224, .225];

// square window max (grow) or min (shrink) of a 0/1 mask, radius r
function morph(m, w, h, r, grow) {
  const pass = (a, W, H, at) => { const o = new Uint8Array(a.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = grow ? 0 : 1; for (let d = -r; d <= r; d++) { const k = Math.min(W - 1, Math.max(0, x + d)); if (a[at(k, y)] === (grow ? 1 : 0)) { v = grow ? 1 : 0; break; } } o[at(x, y)] = v; } return o; };
  return pass(pass(m, w, h, (x, y) => y * w + x), h, w, (x, y) => x * w + y);
}
// labels of the 4-connected areas where test(i) is true -> { lab, area[] }, label 0 = none
function areas(w, h, test) {
  const lab = new Int32Array(w * h), area = [0], st = [];
  for (let s = 0; s < lab.length; s++) { if (lab[s] || !test(s)) continue; const L = area.length; area.push(0); lab[s] = L; st.push(s);
    while (st.length) { const i = st.pop(), x = i % w; area[L]++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < lab.length && !lab[j] && test(j)) { lab[j] = L; st.push(j); } } }
  return { lab, area };
}
function hullArea(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = q => { const s = []; for (const c of q) { while (s.length > 1 && x(s.at(-2), s.at(-1), c) <= 0) s.pop(); s.push(c); } s.pop(); return s; };
  const g = [...half(p), ...half([...p].reverse())]; return Math.abs(g.reduce((t, a, i) => { const b = g[(i + 1) % g.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
}
// the model's 0..1 mask -> how much of each pixel is the box, its frame, and whether it looks like one whole box
export function shape(m, w, h) {
  const a = areas(w, h, i => m[i] > .5), big = Math.max(0, ...a.area.slice(1)); if (!big) return null;
  const keep = new Uint8Array(w * h); for (let i = 0; i < keep.length; i++) keep[i] = a.lab[i] && a.area[a.lab[i]] >= big * .08 ? 1 : 0;
  // holes inside the box belong to it (white parts of a white box): what is empty and does not reach the sides
  const e = areas(w, h, i => !keep[i]), out = new Set(); for (let x = 0; x < w; x++) out.add(e.lab[x]).add(e.lab[(h - 1) * w + x]); for (let y = 0; y < h; y++) out.add(e.lab[y * w]).add(e.lab[y * w + w - 1]); out.delete(0);
  const seen = keep.map((v, i) => v || !out.has(e.lab[i]) ? 1 : 0), solid = seen.slice();
  // a part of the box as pale as the table is lost by the model (the silver half of a Panadol box): what has the box on both sides of it,
  // in its row or its column, belongs to the box. The shoulders of a bottle have it on one side only and stay out.
  for (const [n1, n2, at] of [[h, w, (l, k) => l * w + k], [w, h, (l, k) => k * w + l]]) for (let l = 0; l < n1; l++) { let f = -1, z = -1; for (let k = 0; k < n2; k++) if (seen[at(l, k)]) { if (f < 0) f = k; z = k; } if (f >= 0) for (let k = f; k <= z; k++) solid[at(l, k)] = 1; }
  const near = morph(keep, w, h, 2, true), inner = morph(solid, w, h, 2, false), al = new Float32Array(w * h);
  let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0; const side = [];
  for (let y = 0; y < h; y++) { let l = -1, r = -1; for (let x = 0; x < w; x++) { const i = y * w + x; al[i] = Math.max(inner[i], near[i] * Math.min(1, Math.max(0, (m[i] - .35) / .4)));   // clean edge, no grey halo
      if (solid[i]) { n += seen[i]; if (l < 0) l = x; r = x; } } if (l >= 0) { side.push([l, y], [r + 1, y], [l, y + 1], [r + 1, y + 1]); x0 = Math.min(x0, l); x1 = Math.max(x1, r + 1); y0 = Math.min(y0, y); y1 = y + 1; } }
  const cutOff = (x0 <= 1) + (y0 <= 1) + (x1 >= w - 1) + (y1 >= h - 1);
  return { al, x0, y0, x1, y1, ok: cutOff <= 1 && n / (w * h) >= .08 && n / hullArea(side) >= .965 }; // sure only by what the model saw by itself
}
// the box alone: how sharp its print is, how much of it is burnt by a reflection, its light, and its brightest common level
function lookOf(a, al, w, h) {
  const g = new Float32Array(w * h), hist = new Uint32Array(256), edge = new Uint32Array(256); let n = 0, sum = 0, burnt = 0, m = 0;
  for (let i = 0; i < g.length; i++) { const v = g[i] = a[i * 3] * .299 + a[i * 3 + 1] * .587 + a[i * 3 + 2] * .114; if (al[i] < 1) continue; n++; sum += v; hist[v | 0]++; if (v > 205) burnt++; }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (al[i - 1] < 1 || al[i + 1] < 1 || al[i - w] < 1 || al[i + w] < 1) continue; m++; edge[Math.min(255, Math.max(Math.abs(g[i + 1] - g[i - 1]), Math.abs(g[i + w] - g[i - w]))) | 0]++; }
  const high = (t, k) => { let c = 0, v = 255; for (; v > 1; v--) if ((c += t[v]) >= k) break; return v; };
  return { sharp: high(edge, m * .03), glare: burnt / (n || 1), light: sum / (n || 1), top: high(hist, n * .02) };
}
// which of the shots of one box to suggest: compared with each other, so a white box is not taken for a reflection. The front wins when they are close.
export function bestOf(list) {
  const s = Math.max(1, ...list.map(x => x.look.sharp)), g = Math.min(...list.map(x => x.look.glare)), p = list.map((x, n) => x.look.sharp / s - 2 * (x.look.glare - g) - (x.look.light < 60 ? .4 : 0) + (x.ok ? .25 : 0) + (n ? 0 : .15));
  return p.indexOf(Math.max(...p));
}
export async function cutter(model, { ort, sharp }) {
  const net = await ort.InferenceSession.create(model, { enableCpuMemArena: false, intraOpNumThreads: 2 });
  return async file => {
    const { data: a, info: { width: w, height: h } } = await sharp(file).rotate().flatten({ background: '#fff' }).resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const s = await sharp(a, { raw: { width: w, height: h, channels: 3 } }).resize(N, N, { fit: 'fill' }).raw().toBuffer(), x = new Float32Array(3 * N * N); let top = 1; for (const v of s) if (v > top) top = v;
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (s[i * 3 + c] / top - MEAN[c]) / STD[c];
    const p = (await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[net.outputNames[0]].data; let lo = Infinity, hi = -Infinity; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
    const m = new Float32Array(w * h), g = (X, Y) => (p[Y * N + X] - lo) / (hi - lo + 1e-6);
    for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const u = Math.min(N - 1, Math.max(0, (X + .5) * N / w - .5)), v = Math.min(N - 1, Math.max(0, (y + .5) * N / h - .5)), a0 = u | 0, b0 = v | 0, a1 = Math.min(N - 1, a0 + 1), b1 = Math.min(N - 1, b0 + 1), f = u - a0, k = v - b0;
      m[y * w + X] = (g(a0, b0) * (1 - f) + g(a1, b0) * f) * (1 - k) + (g(a0, b1) * (1 - f) + g(a1, b1) * f) * k; }
    const q = shape(m, w, h), whole = async () => sharp(a, { raw: { width: w, height: h, channels: 3 } }).resize(SIZE, SIZE, { fit: 'contain', background: '#fff' }).raw().toBuffer();
    if (!q) return { rgb: await whole(), ok: false, look: { sharp: 0, glare: 1, light: 0 } };
    const look = lookOf(a, q.al, w, h), gain = Math.min(1.35, Math.max(1, 242 / look.top));   // a dark photo is lit a little, all colours alike
    const o = Buffer.alloc(a.length); for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = Math.round(Math.min(255, a[i * 3 + c] * gain) * q.al[i] + 255 * (1 - q.al[i]));
    const L = Math.max(0, q.x0 - 3), T = Math.max(0, q.y0 - 3), W = Math.min(w, q.x1 + 3) - L, H = Math.min(h, q.y1 + 3) - T, k = SIZE * .9 / Math.max(W, H), W2 = Math.round(W * k), H2 = Math.round(H * k), l = (SIZE - W2) >> 1, t = (SIZE - H2) >> 1;
    const rgb = await sharp(await sharp(o, { raw: { width: w, height: h, channels: 3 } }).extract({ left: L, top: T, width: W, height: H }).png().toBuffer()).resize(W2, H2, { fit: 'fill' }).extend({ left: l, right: SIZE - W2 - l, top: t, bottom: SIZE - H2 - t, background: '#fff' }).removeAlpha().raw().toBuffer();
    return { rgb, ok: q.ok, look };
  };
}
