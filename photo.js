/* Turns a phone photo into a clean picture of one item: cuts it out, then evens out the lighting. All on the phone. */
const Photo = (() => {
  'use strict';
  const PALETTE = { black: '#17171a', white: '#f7f7f5', cream: '#efe4c8', grey: '#8f9196', beige: '#cdb48f', brown: '#5b3a29', navy: '#1c2747', denim: '#4a6285', blue: '#2a6fc4', lightblue: '#a9c9e6', green: '#3f7a4d', maroon: '#6b1f2e', red: '#cf2e2e', pink: '#dfa0a8', purple: '#7b5aa6', orange: '#dd7a35', yellow: '#efc53a', butter: '#f3e3a0' };
  const MAX = 1000, GRID = 512;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const ctx = c => c.getContext('2d', { willReadFrequently: true });
  const pixels = c => ctx(c).getImageData(0, 0, c.width, c.height);
  function resize(c, w, h) { const o = canvas(w, h), x = ctx(o); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; }
  const shrink = (c, m) => { const k = Math.min(1, m / Math.max(c.width, c.height)); return k === 1 ? c : resize(c, c.width * k, c.height * k); };
  async function read(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((y, n) => { const i = new Image(); i.onload = () => y(i); i.onerror = () => n(new Error('That picture could not be opened.')); i.src = url; });
      const k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight)), c = canvas(im.naturalWidth * k, im.naturalHeight * k), x = ctx(c);
      x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
    } finally { URL.revokeObjectURL(url); }
  }
  const hasHoles = c => { const d = pixels(c).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) n++; return n > d.length / 4 * 0.03; };
  function rotate(c) { const o = canvas(c.height, c.width), x = ctx(o); x.translate(o.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); return o; }

  /* ---------- colour ---------- */
  const LIN = Float32Array.from({ length: 256 }, (_, v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const ENC = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); });
  const f3 = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  function lab(r, g, b) { r = LIN[r]; g = LIN[g]; b = LIN[b]; const x = f3((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f3(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f3((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  const LABS = Object.entries(PALETTE).map(([n, c]) => [n, lab(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)))]);
  function mainColour(c) {
    const s = shrink(c, 80), d = pixels(s).data, votes = {};
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const l = lab(d[i], d[i + 1], d[i + 2]); let b = '', m = 1e9; for (const [n, q] of LABS) { const e = (l[0] - q[0]) ** 2 * 0.6 + (l[1] - q[1]) ** 2 + (l[2] - q[2]) ** 2; if (e < m) { m = e; b = n; } } votes[b] = (votes[b] || 0) + 1; }
    return Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || 'grey';
  }

  /* ---------- small image helpers on number grids ---------- */
  function blur(src, w, h, sigma) { // three box blurs, close to a Gaussian
    let a = src, r = Math.max(1, Math.round(Math.sqrt(4 * sigma * sigma + 1) / 2 - 0.5));
    for (let p = 0; p < 3; p++) for (const across of [true, false]) {
      const o = new Float32Array(w * h), n = across ? w : h, m = across ? h : w, step = across ? 1 : w, line = across ? w : 1;
      for (let j = 0; j < m; j++) { let s = 0; const at = i => i < 0 || i >= n ? 0 : a[j * line + i * step]; for (let i = -r; i <= r; i++) s += at(i); for (let i = 0; i < n; i++) { o[j * line + i * step] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); } }
      a = o;
    }
    return a;
  }
  function biggest(on, w, h) {
    const lab = new Int32Array(w * h), st = []; let best = 0, most = 0, n = 0;
    for (let s = 0; s < w * h; s++) if (on[s] && !lab[s]) { n++; let k = 0; lab[s] = n; st.push(s); while (st.length) { const i = st.pop(), q = i % w; k++; for (const j of [q ? i - 1 : -1, q < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && on[j] && !lab[j]) { lab[j] = n; st.push(j); } } if (k > most) { most = k; best = n; } }
    // A second piece nearly as big is the other shoe, so keep it too.
    const size = new Map(); for (const v of lab) if (v) size.set(v, (size.get(v) || 0) + 1);
    const twin = [...size].filter(([v, k]) => v !== best && k > most * 0.6).sort((a, b) => b[1] - a[1])[0], two = twin ? twin[0] : -1;
    return { part: lab.map(v => (v === best && best) || v === two ? 1 : 0), size: most };
  }

  /* ---------- cutting out ---------- */
  let session = null;
  async function loadModel() {
    if (session) return session;
    const base = new URL('vendor/', document.baseURI).href, ort = await import(base + 'ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = base; ort.env.wasm.numThreads = 1;
    session = { ort, run: await ort.InferenceSession.create(base + 'u2netp.onnx', { executionProviders: ['wasm'] }) }; return session;
  }
  async function guess(src, w, h) { // what the small model thinks is the item, 0 to 1
    const { ort, run } = await loadModel(), N = 320, d = pixels(resize(src, N, N)).data, x = new Float32Array(3 * N * N), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225];
    let top = 1; for (let i = 0; i < d.length; i++) if (i % 4 !== 3 && d[i] > top) top = d[i];
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (d[i * 4 + c] / top - M[c]) / D[c];
    const out = await run.run({ [run.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), p = out[run.outputNames[0]].data;
    let lo = 1e9, hi = -1e9; for (let i = 0; i < N * N; i++) { if (p[i] < lo) lo = p[i]; if (p[i] > hi) hi = p[i]; }
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const u = Math.min(N - 1.001, Math.max(0, (q + 0.5) * N / w - 0.5)), v = Math.min(N - 1.001, Math.max(0, (y + 0.5) * N / h - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, P = (k, l) => p[l * N + k]; g[y * w + q] = ((P(i, j) * (1 - a) + P(i + 1, j) * a) * (1 - b) + (P(i, j + 1) * (1 - a) + P(i + 1, j + 1) * a) * b - lo) / (hi - lo + 1e-9); }
    return g;
  }
  function bins(d, n) { const b = new Int32Array(n); for (let i = 0; i < n; i++) { const l = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); b[i] = Math.min(23, l[0] * 2.55 / 11 | 0) * 1024 + Math.min(31, (l[1] + 128) / 8 | 0) * 32 + Math.min(31, (l[2] + 128) / 8 | 0); } return b; }
  // Learn the item's colours and the background's from the sure parts, then settle the unsure ones. This is what recovers sleeves.
  function refine(d, g, w, h) {
    const n = w * h, b = bins(d, n); let p = Float32Array.from(g);
    const hist = pick => { let a = new Float32Array(24576), t = 0; for (let i = 0; i < n; i++) if (pick(p[i])) { a[b[i]]++; t++; } if (t < 50) return null; for (const s of [1024, 32, 1]) { const o = a.slice(); for (let i = 0; i < a.length; i++) if (a[i]) { if (i + s < a.length) o[i + s] += 0.6 * a[i]; if (i - s >= 0) o[i - s] += 0.6 * a[i]; } a = o; } let z = 0; for (const v of a) z += v; return a.map(v => v / z + 2e-6); };
    for (let r = 0; r < 2; r++) {
      const F = hist(v => v > 0.8), B = hist(v => v < (r ? 0.15 : 0.03)); if (!F || !B) break;
      const z = new Float32Array(n); for (let i = 0; i < n; i++) { const c = Math.max(-5, Math.min(5, Math.log(F[b[i]] / B[b[i]]))), q = p[i] * 0.98 + 0.01, o = Math.max(-4.5, Math.min(4.5, Math.log(q / (1 - q)))); z[i] = c * 0.9 + o * 0.75; }
      const o = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const i = y * w + q; let s = 0, t = 0; for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, q - 2); u <= Math.min(w - 1, q + 2); u++) { const e = z[v * w + u] - z[i], k = Math.exp(-e * e / 18); s += k * z[v * w + u]; t += k; } o[i] = 1 / (1 + Math.exp(-s / t)); }
      p = o;
    }
    const part = biggest(p.map(v => v > 0.5 ? 1 : 0), w, h); return part.size > n * 0.01 ? part.part : g.map(v => v > 0.5 ? 1 : 0);
  }
  // Without the model (offline on first use, or a very old phone): spread in from the edges through the background colours.
  function flood(d, w, h) {
    const back = new Map(), add = (i, s) => { const k = (d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | d[i * 4 + 2] >> 4, b = back.get(k) || [0, 0, 0, 0, 0, 0, 0, 0]; b[0]++; b[4 + s]++; for (let c = 0; c < 3; c++) b[c + 1] += d[i * 4 + c]; back.set(k, b); };
    for (let q = 0; q < w; q++) { add(w + q, 0); add((h - 2) * w + q, 1); } for (let y = 0; y < h; y++) { add(y * w + 1, 2); add(y * w + w - 2, 3); }
    const T = 2 * (w + h), cs = [...back.values()].filter(b => b[0] > T * 0.006 && b.slice(4).filter(v => v > T * 0.002).length >= 2).sort((a, b) => b[0] - a[0]).slice(0, 24).map(b => [b[1] / b[0], b[2] / b[0], b[3] / b[0]]);
    const bg = new Uint8Array(w * h), st = [], push = i => { if (bg[i]) return; for (const c of cs) { const r = d[i * 4] - c[0], g = d[i * 4 + 1] - c[1], b = d[i * 4 + 2] - c[2]; if (r * r + g * g + b * b < 2000) { bg[i] = 1; st.push(i); return; } } };
    for (let q = 0; q < w; q++) { push(q); push((h - 1) * w + q); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (st.length) { const i = st.pop(), q = i % w; if (q) push(i - 1); if (q < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
    return biggest(bg.map(v => v ? 0 : 1), w, h).part;
  }
  async function findItem(src) {
    const s = shrink(src, GRID), w = s.width, h = s.height, d = pixels(s).data; let on, smart = true;
    try { on = refine(d, await guess(src, w, h), w, h); } catch (e) { console.warn('model unavailable', e); smart = false; on = flood(d, w, h); }
    let k = 0; for (const v of on) k += v; return { on: Uint8Array.from(on), w, h, kept: k / (w * h), smart };
  }
  // A tap on a missing part adds it; a tap on an extra part takes it away.
  function tap(src, mask, fx, fy) {
    const { w, h } = mask, d = pixels(resize(src, w, h)).data, s = Math.min(h - 1, fy * h | 0) * w + Math.min(w - 1, fx * w | 0), from = mask.on[s], on = mask.on.slice();
    const L = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) { const l = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); L[i * 3] = l[0]; L[i * 3 + 1] = l[1]; L[i * 3 + 2] = l[2]; }
    const seed = [0, 0, 0]; let n = 0; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const q = s % w + x, r = (s / w | 0) + y; if (q >= 0 && q < w && r >= 0 && r < h) { for (let c = 0; c < 3; c++) seed[c] += L[(r * w + q) * 3 + c]; n++; } } for (let c = 0; c < 3; c++) seed[c] /= n;
    const st = [s], hit = new Uint8Array(w * h); hit[s] = 1; let count = 0;
    while (st.length) { const i = st.pop(), q = i % w; on[i] = from ? 0 : 1; count++; for (const j of [q ? i - 1 : -1, q < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !hit[j] && mask.on[j] === from) { const a = (L[j * 3] - seed[0]) * 0.6, b = L[j * 3 + 1] - seed[1], c = L[j * 3 + 2] - seed[2], e = L[j * 3] - L[i * 3], f = L[j * 3 + 1] - L[i * 3 + 1], g = L[j * 3 + 2] - L[i * 3 + 2]; if (a * a + b * b + c * c < 330 && e * e + f * f + g * g < 170) { hit[j] = 1; st.push(j); } } }
    let k = 0; for (const v of on) k += v; return { on, w, h, kept: k / (w * h), smart: mask.smart, changed: count };
  }
  function alphaOf(mask, W, H) { // smooth the edge, then scale up
    const { w, h, on } = mask, c = canvas(w, h), im = ctx(c).createImageData(w, h);
    // pad by repeating the border so items running off the photo keep a crisp edge
    const P = 4, pw = w + 2 * P, ph = h + 2 * P, a = new Float32Array(pw * ph); for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) a[y * pw + x] = on[Math.min(h - 1, Math.max(0, y - P)) * w + Math.min(w - 1, Math.max(0, x - P))];
    const s = blur(a, pw, ph, 1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) im.data[(y * w + x) * 4 + 3] = Math.max(0, Math.min(1, (s[(y + P) * pw + x + P] - 0.42) * 3)) * 255;
    ctx(c).putImageData(im, 0, 0); const d = pixels(resize(c, W, H)).data, o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3]; return o;
  }

  /* ---------- lighting ---------- */
  // Two steps. A white sheet shows what colour the light is at each spot, so divide it out.
  // Then, on the item itself, slow drifts in colour are light rather than fabric, so level them.
  function light(im, alpha, W, H, patterned, cutAlready) {
    const k = Math.max(1, Math.round(Math.max(W, H) / 250)), w = Math.floor(W / k), h = Math.floor(H / k), n = w * h, d = im.data;
    const S = [0, 1, 2].map(() => new Float32Array(n)), item = new Float32Array(n), far = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; const t = [0, 0, 0]; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const i = (y * k + v) * W + x * k + u; a += alpha[i]; for (let c = 0; c < 3; c++) t[c] += LIN[d[i * 4 + c]]; } const i = y * w + x; for (let c = 0; c < 3; c++) S[c][i] = t[c] / (k * k); a /= 255 * k * k; item[i] = a > 0.8 ? 1 : 0; far[i] = a > 0.02 ? 1 : 0; }
    const grid = [0, 1, 2].map(() => new Float32Array(n)); // log gain at each spot
    if (!cutAlready) {
      const near = blur(far, w, h, 2), sheet = new Float32Array(n); let out = 0, good = 0, glow = 0;
      for (let i = 0; i < n; i++) if (near[i] < 0.02) { out++; const a = Math.max(S[0][i], S[1][i], S[2][i]), b = Math.min(S[0][i], S[1][i], S[2][i]), hi = ENC[Math.min(4096, a * 4096 | 0)] / 255, lo = ENC[Math.min(4096, b * 4096 | 0)] / 255; if (hi > 0.38 && (hi - lo) / hi < 0.5) { sheet[i] = 1; good++; glow += hi; } }
      if (out > n * 0.05 && good > out * 0.6 && glow > good * 0.6) { // a grey carpet is not a white sheet
        const wt = [[10, 1], [30, 0.15], [80, 0.01]], den = new Float32Array(n), num = grid.map(() => new Float32Array(n));
        for (const [sg, q] of wt) { const s = sg * 250 / 250, a = blur(sheet, w, h, s); for (let i = 0; i < n; i++) den[i] += q * a[i]; for (let c = 0; c < 3; c++) { const b = blur(S[c].map((v, i) => v * sheet[i]), w, h, s); for (let i = 0; i < n; i++) num[c][i] += q * b[i]; } }
        for (let i = 0; i < n; i++) { const g = [0, 1, 2].map(c => 0.8 / Math.max(0.06, num[c][i] / (den[i] + 1e-6))), m = (g[0] + g[1] + g[2]) / 3, l = Math.min(2.6, Math.max(0.8, m)) ** 0.85; for (let c = 0; c < 3; c++) grid[c][i] = Math.log(g[c] / m * l); }
      }
    }
    const E = S.map((s, c) => s.map((v, i) => Math.log(v * Math.exp(grid[c][i]) + 0.004))), force = patterned ? 0.4 : 0.9;
    // Two-tone items (contrast sleeves) are levelled one colour at a time.
    const lum = new Float32Array(n); let count = 0; for (let i = 0; i < n; i++) { lum[i] = (E[0][i] + E[1][i] + E[2][i]) / 3; count += item[i]; }
    if (count > 60) {
      const H1 = new Float64Array(64); for (let i = 0; i < n; i++) if (item[i]) H1[Math.min(63, Math.max(0, (lum[i] + 5.6) * 11 | 0))]++;
      let tot = 0, sq = 0; H1.forEach((v, i) => { tot += v * i; sq += v * i * i; }); const all = sq / count - (tot / count) ** 2; let c0 = 0, s0 = 0, best = 0, cut = 0, gap = 0;
      H1.forEach((v, i) => { c0 += v; s0 += v * i; const c1 = count - c0; if (!c0 || !c1) return; const g = (tot - s0) / c1 - s0 / c0, b = c0 * c1 * g * g / count / count; if (b > best) { best = b; cut = i; gap = g; } });
      const two = !patterned && best / (all + 1e-9) > 0.85 && gap / 11 > 1.2, lim = (cut + 1) / 11 - 5.6, sets = two ? [i => lum[i] >= lim, i => lum[i] < lim] : [() => true], sg = Math.max(w, h) / 16;
      for (const inSet of sets) {
        const m = item.map((v, i) => v && inSet(i) ? 1 : 0), a = blur(m, w, h, sg), a2 = blur(m, w, h, sg * 4);
        for (let c = 0; c < 3; c++) { const t = E[c].map((v, i) => v * m[i]), b = blur(t, w, h, sg), b2 = blur(t, w, h, sg * 4), lo = b.map((v, i) => (v + 0.02 * b2[i]) / (a[i] + 0.02 * a2[i] + 1e-6)), vals = []; for (let i = 0; i < n; i++) if (m[i]) vals.push(lo[i]); if (!vals.length) continue; vals.sort((x, y) => x - y); const ref = vals[vals.length * 0.6 | 0]; for (let i = 0; i < n; i++) if (inSet(i)) grid[c][i] += Math.max(-1.1, Math.min(1.1, (ref - lo[i]) * force)); }
      }
      if (two) for (let c = 0; c < 3; c++) { /* keep the seam between the two colours sharp enough not to glow */ const s = blur(grid[c], w, h, 1); grid[c].set(s); }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (!alpha[o]) continue; const u = Math.min(w - 1.001, Math.max(0, (x + 0.5) / k - 0.5)), v = Math.min(h - 1.001, Math.max(0, (y + 0.5) / k - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j; for (let c = 0; c < 3; c++) { const G = grid[c], g = (G[j * w + i] * (1 - a) + G[j * w + i + 1] * a) * (1 - b) + (G[(j + 1) * w + i] * (1 - a) + G[(j + 1) * w + i + 1] * a) * b; d[o * 4 + c] = ENC[Math.min(4096, LIN[d[o * 4 + c]] * Math.exp(g) * 4096 | 0)]; } }
  }

  /* ---------- a first guess at what it is, from the outline ---------- */
  const spin = m => { const on = new Uint8Array(m.on.length); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) on[x * m.h + (m.h - 1 - y)] = m.on[y * m.w + x]; return { on, w: m.h, h: m.w }; };
  function outline(m) { // row by row: how many separate stretches of cloth, and how wide
    const { on, w, h } = m; let a = w, b = -1, t = h, u = -1; for (let i = 0; i < on.length; i++) if (on[i]) { const x = i % w, y = i / w | 0; if (x < a) a = x; if (x > b) b = x; if (y < t) t = y; if (y > u) u = y; }
    const W = b - a + 1, H = u - t + 1, rows = []; let area = 0, gap = 0;
    // Gaps that open downwards: under the arms, or between the legs.
    const below = new Int32Array(w).fill(-1), above = new Int32Array(w).fill(h); for (let y = t; y <= u; y++) for (let x = a; x <= b; x++) if (on[y * w + x]) { if (above[x] === h) above[x] = y; below[x] = y; }
    for (let y = t; y <= u; y++) { const runs = []; let s = -1; for (let x = a; x <= b + 1; x++) { const v = x <= b && on[y * w + x]; if (v && s < 0) s = x; if (!v && s >= 0) { if (x - s > W * 0.025) runs.push([s, x]); s = -1; } } for (const r of runs) area += r[1] - r[0]; if (runs.length > 1) for (let x = runs[0][1]; x < runs[runs.length - 1][0]; x++) if (!on[y * w + x] && above[x] < y && below[x] < y) gap++; rows.push(runs); }
    return { W, H, rows, area, gap: gap / Math.max(1, area) };
  }
  function shape(mask) {
    const turns = [mask]; for (let i = 0; i < 3; i++) turns.push(spin(turns[i])); const L = turns.map(outline);
    // Two separate, similar blobs: a pair of shoes.
    const { w, h, on } = mask, first = biggest(on, w, h).part, f = biggest(on.map((v, i) => v), w, h); let all = 0; for (const v of on) all += v; if (f.size < all * 0.72) return { type: 'shoes', turn: 0, sure: true };
    let k = 0; for (let i = 1; i < 4; i++) if (L[i].gap > L[k].gap) k = i;
    const o = L[k], n = o.rows.length, share = c => o.rows.filter(r => r.length === c).length / n;
    if (o.gap > 0.035 && o.area / (o.W * o.H) < 0.74) { // a nearly solid rectangle with gaps is just fringe or creases
      const three = o.rows.filter(r => r.length >= 3).length / n, two = share(2);
      if (three > 0.12 || (three > 0.04 && o.W > o.H * 1.05)) { // two sleeves with a body between them
        const mid = o.rows.slice(n * 0.35 | 0, n * 0.9 | 0).map(r => Math.max(0, ...r.map(q => q[1] - q[0]))).sort((x, y) => x - y), body = mid[mid.length >> 1] || 1;
        return { type: o.H > body * 2.9 ? 'dress' : 'top', turn: k, sure: o.H <= body * 1.9, sleeve: three > 0.22 ? 'long' : 'short' };
      }
      if (two > 0.3) return { type: 'bottom', cut: 'trousers', turn: k, sure: true };
      return { type: 'top', turn: k, sure: false };
    }
    // Wide legs can touch, leaving only a slim split between two halves of about the same width.
    for (let i = 0; i < 4; i++) { const r = L[i].rows, low = r.slice(r.length * 0.45 | 0), split = low.filter(q => q.length === 2 && Math.min(q[0][1] - q[0][0], q[1][1] - q[1][0]) > 0.55 * Math.max(q[0][1] - q[0][0], q[1][1] - q[1][0])).length / low.length; if (split > 0.5 && r.slice(0, r.length * 0.25 | 0).filter(q => q.length > 1 && q[1][0] - q[0][1] > L[i].W * 0.02).length < r.length * 0.05) return { type: 'bottom', cut: 'trousers', turn: i, sure: true }; }
    // No gaps: a skirt flares, a folded tudung does not.
    const end = l => { const wide = r => r.length ? r[r.length - 1][1] - r[0][0] : 0, q = (a, b) => { const v = l.rows.slice(a * l.rows.length | 0, b * l.rows.length | 0).map(wide).sort((x, y) => x - y); return v[v.length >> 1] || 1; }; return q(0.82, 0.95) / q(0.05, 0.18); };
    let g = 0, best = 0; L.forEach((l, i) => { const e = end(l) * (l.H >= l.W * 0.6 ? 1 : 0.7); if (e > best) { best = e; g = i; } });
    if (best > 1.45) return { type: L[g].H > L[g].W * 2.2 ? 'dress' : 'bottom', cut: 'skirt', turn: g, sure: best > 1.7 };
    return { type: 'tudung', turn: L[0].H >= L[0].W ? 0 : 1, sure: best < 1.3 };
  }
  // Name a colour the way a person would: by hue first, so a dusty pink is not called grey.
  function called([l, a, b]) {
    const c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, blue = h > 225 && h < 312;
    if (l < 9) return 'black';
    if (l < 16) return blue && c > 8 ? 'navy' : c > 3.5 && h > 10 && h < 100 ? 'brown' : 'black';
    if (l < 30) return blue ? c > 5 ? 'navy' : 'black' : c < 4 ? 'black' : h < 25 || h > 330 ? 'maroon' : h < 100 ? 'brown' : h < 225 ? 'green' : 'purple';
    if (c < (l > 84 ? 4.5 : 5.5)) return l > 86 ? 'white' : 'grey';
    if (blue) return l > 62 ? 'lightblue' : c > 32 ? 'blue' : 'denim';
    if (h >= 312 && h < 345) return l > 62 && c < 40 ? 'pink' : 'purple';
    if (h >= 345 || h < 42) return l > 52 && c < 46 ? 'pink' : c > 46 ? h > 38 ? 'orange' : 'red' : h > 32 ? 'brown' : 'maroon';
    if (h < 112) return l > 84 ? c > 15 && h > 80 ? 'butter' : c < 7 ? 'white' : 'cream' : c > 44 ? h < 68 ? 'orange' : 'yellow' : l > 68 && c > 21 && h > 82 ? 'butter' : l > 76 && c < 17 ? 'cream' : l > 56 ? 'beige' : 'brown';
    return 'green';
  }
  // The colours that cover most of it, and whether they are mixed finely enough to be a pattern.
  function cloth(c) {
    const s = shrink(c, 150), w = s.width, h = s.height, d = pixels(s).data, L = new Array(w * h), votes = {}; let n = 0;
    for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 230) L[i] = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    let rough = 0, k = 0; for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) { const i = y * w + x, a = L[i], b = L[i + 3], e = L[i + 3 * w]; if (!a) continue; const v = called(a); votes[v] = (votes[v] || 0) + 1; n++; if (b && e) { k++; rough += Math.abs(a[0] - b[0]) + Math.abs(a[0] - e[0]); } }
    const share = Object.keys(votes).sort((a, b) => votes[b] - votes[a]).map(x => [x, votes[x] / (n || 1)]); return { share, rough: rough / (2 * k || 1) };
  }
  const NOUN = { tudung: 'tudung', top: 'top', dress: 'dress', outer: 'jacket', shoes: 'shoes' };
  /* Everything the form needs, guessed from the photo. She checks it; `unsure` says where to look twice. */
  function describe(src, mask, already) {
    let m = mask; if (already) { const s = shrink(src, GRID), d = pixels(s).data, on = new Uint8Array(s.width * s.height); for (let i = 0; i < on.length; i++) on[i] = d[i * 4 + 3] > 128 ? 1 : 0; m = { on, w: s.width, h: s.height }; }
    const f = shape(m), look = p => cloth(finish(src, { mask, already, light: true, patterned: p }).canvas), first = look(true), patterned = first.rough > (f.type === 'tudung' ? 3.5 : 4.8), c = patterned ? first : look(false);
    const colors = c.share.filter(([, v], i) => !i || v > (patterned ? 0.13 : 0.24)).slice(0, patterned ? 4 : 2).map(x => x[0]), unsure = [];
    if (f.type === 'top' || f.type === 'dress' || !f.sure) unsure.push('type'); if (patterned || !c.share.length || c.share[0][1] < 0.6) unsure.push('colour');
    return { type: f.type, cutName: f.cut || '', sleeve: f.sleeve || '', turn: f.turn, patterned, colors: colors.length ? colors : ['grey'], unsure, rough: c.rough };
  }
  /* A shade picked off the photo: the middle value of a small patch, so one stray thread doesn't decide it. */
  function sample(c, u, v) {
    const r = Math.max(2, Math.round(Math.max(c.width, c.height) * 0.012)), x = Math.round(u * c.width), y = Math.round(v * c.height), a = Math.max(0, x - r), b = Math.max(0, y - r), w = Math.min(c.width, x + r + 1) - a, h = Math.min(c.height, y + r + 1) - b;
    return w > 0 && h > 0 ? middle(ctx(c).getImageData(a, b, w, h).data) : null;
  }
  function middle(d) { const p = [[], [], []]; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) for (let k = 0; k < 3; k++) p[k].push(d[i + k]); return p[0].length < 4 ? null : '#' + p.map(l => l.sort((a, b) => a - b)[l.length >> 1].toString(16).padStart(2, '0')).join(''); }
  const overall = c => middle(pixels(shrink(c, 120)).data);
  const nearest = hex => called(lab(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))));

  /* ---------- what it is, from a small picture model in its own worker ---------- */
  const WORDS = [['tudung', 4], ['top', 7], ['outer', 6], ['bottom', 4], ['dress', 2], ['shoes', 4]], CUT = ['jeans', 'trousers', 'skirt', 'skirt'], FLAG = 'padan-kind';
  // If the phone ever closes the app while the model is working, it is not tried a third time.
  const strikes = { get: () => { try { return +localStorage.getItem(FLAG) || 0; } catch (e) { return 0; } }, set: n => { try { n ? localStorage.setItem(FLAG, n) : localStorage.removeItem(FLAG); } catch (e) { /* private mode */ } } };
  let worker = null, waiting = new Map(), asked = 0, rest, before = null;
  function stop() { if (worker) worker.terminate(); worker = null; for (const w of waiting.values()) w.no(new Error('stopped')); waiting.clear(); }
  const calm = () => { if (before !== null) { strikes.set(before); before = null; } };
  const risky = () => { if (before === null) { before = strikes.get(); strikes.set(before + 1); } };
  addEventListener('pagehide', calm); // closing the app herself is not a crash
  function small(src) { // the whole photo, squared up on white
    const N = 224, s = Math.round(Math.max(src.width, src.height) * 1.08), c = canvas(N, N), x = ctx(c), k = N / s, M = [0.48145466, 0.4578275, 0.40821073], D = [0.26862954, 0.26130258, 0.27577711], out = new Float32Array(3 * N * N);
    x.fillStyle = '#fff'; x.fillRect(0, 0, N, N); x.imageSmoothingQuality = 'high'; x.drawImage(src, (N - src.width * k) / 2, (N - src.height * k) / 2, src.width * k, src.height * k);
    const d = pixels(c).data; for (let i = 0; i < N * N; i++) for (let q = 0; q < 3; q++) out[q * N * N + i] = (d[i * 4 + q] / 255 - M[q]) / D[q]; return out;
  }
  async function kind(src) {
    if (typeof Worker === 'undefined' || strikes.get() >= 2) throw new Error('not on this phone');
    if (!worker) {
      worker = new Worker('kind.js?v=8', { type: 'module' }); worker.onerror = () => { calm(); stop(); };
      worker.onmessage = e => { const m = e.data; if (m.fetched) return risky(); const w = waiting.get(m.id); waiting.delete(m.id); if (!waiting.size) calm(); if (m.error) { stop(); if (w) w.no(new Error(m.error)); } else if (w) { strikes.set(0); w.yes(m.scores); } };
    }
    clearTimeout(rest); const id = ++asked, x = small(src), s = await new Promise((yes, no) => { waiting.set(id, { yes, no }); worker.postMessage({ id, x }, [x.buffer]); });
    rest = setTimeout(() => { if (!waiting.size) stop(); }, 90000); // give the memory back
    let at = 0; const best = WORDS.map(([type, n]) => { const l = s.slice(at, at + n), v = Math.max(...l); at += n; return { type, v, cutName: type === 'bottom' ? CUT[l.indexOf(v)] : '' }; }).sort((a, b) => b.v - a.v);
    return { type: best[0].type, cutName: best[0].cutName, sure: best[0].v - best[1].v > 0.02, gap: best[0].v - best[1].v };
  }
  const title = (d, word) => { const t = `${word(d.colors[0])}${d.patterned ? ' patterned' : ''} ${d.type === 'bottom' ? d.cutName || 'bottoms' : NOUN[d.type]}`; return t[0].toUpperCase() + t.slice(1); };

  /* The finished picture. o: {mask (or null), light, patterned, already} */
  function finish(src, o) {
    const W = src.width, H = src.height, c = canvas(W, H), im = pixels(src); let alpha;
    if (o.already) { alpha = new Uint8Array(W * H); for (let i = 0; i < alpha.length; i++) alpha[i] = im.data[i * 4 + 3]; } else alpha = o.mask ? alphaOf(o.mask, W, H) : new Uint8Array(W * H).fill(255);
    const cut = o.already || !!o.mask;
    if (o.light && cut) light(im, alpha, W, H, o.patterned, o.already);
    if (cut) for (let i = 0; i < alpha.length; i++) im.data[i * 4 + 3] = alpha[i];
    ctx(c).putImageData(im, 0, 0); return { canvas: c, cut };
  }
  function trim(c) {
    const w = c.width, h = c.height, d = pixels(c).data; let a = w, b = h, e = -1, f = -1;
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) if (d[(y * w + q) * 4 + 3] > 20) { if (q < a) a = q; if (q > e) e = q; if (y < b) b = y; if (y > f) f = y; }
    if (e < 0) return c; const o = canvas(e - a + 1, f - b + 1); ctx(o).drawImage(c, -a, -b); return o;
  }
  function toData(c, cut) { c = shrink(cut ? trim(c) : c, 760); if (!cut) return c.toDataURL('image/jpeg', 0.85); const u = c.toDataURL('image/webp', 0.86); return u.startsWith('data:image/webp') ? u : c.toDataURL('image/png'); }
  return { PALETTE, read, hasHoles, rotate, findItem, tap, finish, toData, mainColour, loadModel, describe, title, spin, sample, overall, nearest, kind };
})();
