/* Turns a phone photo into a small picture, removing a plain background where it can. */
const Photo = (() => {
  'use strict';
  const PALETTE = { black: '#17171a', white: '#f7f7f5', cream: '#efe4c8', grey: '#8f9196', beige: '#cdb48f', brown: '#5b3a29', navy: '#1c2747', denim: '#4a6285', blue: '#2a6fc4', lightblue: '#a9c9e6', green: '#3f7a4d', maroon: '#6b1f2e', red: '#cf2e2e', pink: '#dfa0a8', purple: '#7b5aa6', orange: '#dd7a35', yellow: '#efcf55' };
  const MAX = 900;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const ctx = c => c.getContext('2d', { willReadFrequently: true });
  async function read(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((y, n) => { const i = new Image(); i.onload = () => y(i); i.onerror = () => n(new Error('That picture could not be opened.')); i.src = url; });
      const k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight)), c = canvas(Math.max(1, Math.round(im.naturalWidth * k)), Math.max(1, Math.round(im.naturalHeight * k)));
      ctx(c).drawImage(im, 0, 0, c.width, c.height); return c;
    } finally { URL.revokeObjectURL(url); }
  }
  const hasHoles = c => { const d = ctx(c).getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) n++; return n > d.length / 4 * 0.03; };
  function rotate(c) { const o = canvas(c.height, c.width), x = ctx(o); x.translate(o.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); return o; }

  // Spread inwards from the edges through anything that looks like the background.
  function cutOut(src, strength) {
    const w = src.width, h = src.height, o = canvas(w, h), x = ctx(o); x.drawImage(src, 0, 0);
    const im = x.getImageData(0, 0, w, h), d = im.data, bins = new Map();
    const add = (i, side) => { const k = (d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | d[i * 4 + 2] >> 4; const b = bins.get(k) || [0, 0, 0, 0, 0, 0, 0, 0]; b[0]++; b[4 + side]++; b[1] += d[i * 4]; b[2] += d[i * 4 + 1]; b[3] += d[i * 4 + 2]; bins.set(k, b); };
    for (let i = 0; i < w; i++) for (const y of [1, 4, h - 5, h - 2]) if (y >= 0 && y < h) add(y * w + i, y < h / 2 ? 0 : 1);
    for (let j = 0; j < h; j++) for (const q of [1, 4, w - 5, w - 2]) if (q >= 0 && q < w) add(j * w + q, q < w / 2 ? 2 : 3);
    const total = [...bins.values()].reduce((a, b) => a + b[0], 0);
    // A colour on only one edge is probably the item running out of the picture, so leave it alone.
    const sides = b => b.slice(4).filter(n => n > total * 0.002).length;
    const back = [...bins.values()].filter(b => b[0] > total * 0.006 && sides(b) >= 2).sort((a, b) => b[0] - a[0]).slice(0, 24).map(b => [b[1] / b[0], b[2] / b[0], b[3] / b[0]]);
    const lim = strength * strength * 3, near = new Int8Array(w * h);
    const isBack = i => { if (near[i]) return near[i] > 0; const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; let hit = false; for (const c of back) { const p = r - c[0], q = g - c[1], s = b - c[2]; if (p * p + q * q + s * s < lim) { hit = true; break; } } near[i] = hit ? 1 : -1; return hit; };
    const bg = new Uint8Array(w * h), stack = [];
    const push = i => { if (!bg[i] && isBack(i)) { bg[i] = 1; stack.push(i); } };
    for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); } for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
    while (stack.length) { const i = stack.pop(), q = i % w; if (q) push(i - 1); if (q < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
    // Keep only the biggest piece, so bits of bed and floor go too.
    const lab = new Int32Array(w * h); let best = 0, bestN = 0, n = 0;
    for (let s = 0; s < w * h; s++) if (!bg[s] && !lab[s]) { n++; let k = 0; lab[s] = n; stack.push(s); while (stack.length) { const i = stack.pop(), q = i % w; k++; for (const j of [q ? i - 1 : -1, q < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !bg[j] && !lab[j]) { lab[j] = n; stack.push(j); } } if (k > bestN) { bestN = k; best = n; } }
    for (let i = 0; i < w * h; i++) if (lab[i] !== best) d[i * 4 + 3] = 0;
    x.putImageData(im, 0, 0);
    return { canvas: o, kept: bestN / (w * h) };
  }
  function trim(c) {
    const w = c.width, h = c.height, d = ctx(c).getImageData(0, 0, w, h).data; let a = w, b = h, e = -1, f = -1;
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) if (d[(y * w + q) * 4 + 3] > 20) { if (q < a) a = q; if (q > e) e = q; if (y < b) b = y; if (y > f) f = y; }
    if (e < 0) return c; const o = canvas(e - a + 1, f - b + 1); ctx(o).drawImage(c, -a, -b); return o;
  }
  function shrink(c, m) { const k = Math.min(1, m / Math.max(c.width, c.height)); if (k === 1) return c; const o = canvas(Math.max(1, Math.round(c.width * k)), Math.max(1, Math.round(c.height * k))); const x = ctx(o); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; }
  function toData(c, cut) { c = shrink(cut ? trim(c) : c, 700); if (!cut) return c.toDataURL('image/jpeg', 0.85); const u = c.toDataURL('image/webp', 0.85); return u.startsWith('data:image/webp') ? u : c.toDataURL('image/png'); }
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  function lab(r, g, b) { r = lin(r); g = lin(g); b = lin(b); const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  const LABS = Object.entries(PALETTE).map(([n, c]) => [n, lab(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)))]);
  function mainColour(c) {
    const s = shrink(c, 80), d = ctx(s).getImageData(0, 0, s.width, s.height).data, votes = {};
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const l = lab(d[i], d[i + 1], d[i + 2]); let b = '', m = 1e9; for (const [n, q] of LABS) { const e = (l[0] - q[0]) ** 2 * 0.6 + (l[1] - q[1]) ** 2 + (l[2] - q[2]) ** 2; if (e < m) { m = e; b = n; } } votes[b] = (votes[b] || 0) + 1; }
    return Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || 'grey';
  }
  return { PALETTE, read, hasHoles, rotate, cutOut, toData, mainColour };
})();
