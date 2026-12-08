/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/textures.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// textures.mjs - texture maps for leaves, needles, fronds, grass and bark, drawn in plain JS
// (no canvas), deterministic from a seed. Each recipe returns three maps of one size:
//   albedo  RGBA bytes, display-encoded colour, alpha = coverage (alpha-test at 0.5);
//   normal  RGBA bytes, tangent-space normal (x along +u, y along +v, z out), from a height field
//           by central differences, so the bumps light correctly;
//   mat     RGBA bytes: R roughness, G translucency (how much sun passes through), B occlusion.
// Texture { w, h, data, wrap }. Leaf conventions: v = 0 is the stem end (the anchor on the twig),
// v = 1 the tip; u = 0.5 the midrib. Bark: u around the branch, v along it; both wrap.

import { floraRng, hash32 } from './flora-rng.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const tex = (w, h, wrap) => ({ w, h, wrap, data: new Uint8Array(w * h * 4) });

// Periodic value noise: a lattice of `px` x `py` cells, so tiles wrap when px, py divide the size.
function lattice(seed, px, py) {
  const R = floraRng(seed), g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = R.next();
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const X0 = ((x0 % px) + px) % px, X1 = (X0 + 1) % px, Y0 = ((y0 % py) + py) % py, Y1 = (Y0 + 1) % py;
    const a = g[Y0 * px + X0], b = g[Y0 * px + X1], c = g[Y1 * px + X0], d = g[Y1 * px + X1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}
// fbm over u, v in [0, 1): octave k has (bx << k) x (by << k) cells, so it tiles.
export function makeFbm(seed, bx, by, octaves = 4) {
  const L = [];
  for (let k = 0; k < octaves; k++) L.push(lattice(hash32(seed, k), bx << k, by << k));
  return (u, v) => {
    let s = 0, a = 0.5, n = 0;
    for (let k = 0; k < octaves; k++) { s += L[k](u * (bx << k), v * (by << k)) * a; n += a; a *= 0.5; }
    return s / n;
  };
}

// Height field (Float32 w*h) to a tangent-space normal map.
export function heightToNormal(hf, w, h, strength, wrap) {
  const t = tex(w, h, wrap ? 'repeat' : 'clamp');
  const at = (x, y) => {
    if (wrap) { x = ((x % w) + w) % w; y = ((y % h) + h) % h; } else { x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1); }
    return hf[y * w + x];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const il = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    t.data[i] = Math.round((-dx * il * 0.5 + 0.5) * 255);
    t.data[i + 1] = Math.round((-dy * il * 0.5 + 0.5) * 255);
    t.data[i + 2] = Math.round((il * 0.5 + 0.5) * 255);
    t.data[i + 3] = 255;
  }
  return t;
}

// Half-width of a blade (fraction of the card's half-width) a fraction t (stem 0 .. tip 1) along it.
function bladeWidth(shape, t, k) {
  t = clamp(t, 0, 1);
  switch (shape) {
    case 'lobed-oval': {                       // oak: obovate, 4-5 deep rounded lobes a side, ear-like base
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.7) * (0.75 + 0.35 * t);
      const lobes = 0.5 + 0.5 * Math.cos(t * Math.PI * 9.0 + k * 0.4);
      return env * (0.58 + 0.42 * Math.pow(lobes, 0.6)) * (t < 0.08 ? 0.7 + t * 3 : 1);
    }
    case 'pointed-oval': {                     // birch: triangular-diamond, widest low, long tip, doubly toothed
      const env = t < 0.32 ? Math.sin((t / 0.32) * Math.PI / 2) : Math.pow(1 - (t - 0.32) / 0.68, 1.15);
      const teeth = 1 - 0.06 * Math.abs(Math.sin(t * 60)) - 0.04 * Math.abs(Math.sin(t * 22));
      return env * teeth;
    }
    case 'lanceolate': {                       // willow: long, narrow, finely toothed
      return Math.pow(Math.sin(Math.PI * t), 0.55) * (1 - 0.05 * Math.abs(Math.sin(t * 90)));
    }
    case 'ovate-serrate': {                    // raspberry leaflet: ovate, pointed, sharply double-toothed
      const env = t < 0.38 ? Math.pow(Math.sin((t / 0.38) * Math.PI / 2), 0.8) : Math.pow(1 - (t - 0.38) / 0.62, 1.05);
      return env * (1 - 0.09 * Math.abs(Math.sin(t * 48)) - 0.04 * Math.abs(Math.sin(t * 96 + 1)));
    }
    case 'elliptic':                            // blueberry: elliptic, smooth-edged, a short point
      return Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.015)), 0.75) * (t > 0.9 ? 1 - (t - 0.9) * 2.5 : 1);
    case 'strip': {                             // a strip of banana blade torn along its veins: full width
      const torn = 1 - 0.06 * Math.abs(Math.sin(t * 17 + 2)) * (t > 0.6 ? (t - 0.6) * 2.5 : 0);   // from the midrib out, frayed at the edge
      return (t < 0.04 ? 0.92 + t * 2 : 1) * torn * (t > 0.96 ? 1 - (t - 0.96) * 12 : 1);
    }
    case 'leaflet':                             // palm leaflet: linear, drawn to a point
      return Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.6 + 0.4)), 0.4) * (t > 0.85 ? 1 - (t - 0.85) / 0.15 * 0.9 : 1);
    case 'grass':
      return (1 - Math.pow(t, 2.2)) * (t < 0.03 ? 0.85 : 1);
    default:
      return Math.sin(Math.PI * t);
  }
}

// A palmate radius (fraction of card half-size) at angle th (0 = straight out from the stem).
function palmateR(th, lobes, depth, round) {
  const half = (lobes - 1) / 2, spread = round ? 1.45 : 1.3;
  const x = th / spread * half;                // lobe centres at integers
  const f = x - Math.round(x);
  if (Math.abs(x) > half + 0.5) return 0;
  const lobe = Math.cos(f * Math.PI);          // 1 at a lobe centre, 0 at a sinus
  const tip = round ? Math.pow(lobe, 0.5) : Math.pow(lobe, 1.8);
  const len = 1 - 0.18 * Math.abs(Math.round(x)) / Math.max(1, half);
  return (1 - depth + depth * tip) * len;
}

function finish(albedo, hf, mat, w, h, strength, wrap) {
  const normal = heightToNormal(hf, w, h, strength, wrap);
  if (!wrap) dilate(albedo, [albedo, normal, mat]);
  return { albedo, normal, mat };
}

// Give every uncovered texel (alpha < 50%) the colour of its nearest covered one, in each of the
// textures. A GPU's mipmaps average texels without looking at alpha, so black there turns a
// minified leaf's edge - and at a distance the whole leaf - dark.
export function dilate(cover, texs) {
  const w = cover.w, h = cover.h, n = w * h, near = new Int32Array(n).fill(-1), q = new Int32Array(n);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) if (cover.data[i * 4 + 3] >= 128) { near[i] = i; q[b++] = i; }
  if (!b) return;
  while (a < b) {
    const i = q[a++], x = i % w, y = (i / w) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j >= 0 && near[j] < 0) { near[j] = near[i]; q[b++] = j; }
    }
  }
  for (const t of texs) for (let i = 0; i < n; i++) {
    const f = near[i];
    if (f !== i) for (let k = 0; k < 3; k++) t.data[i * 4 + k] = t.data[f * 4 + k];
  }
}

// Leaf, needle tuft, scale spray, palm leaflet or grass blade maps.
// o = { color: [r,g,b], under?: [r,g,b], size?: px, seed?, petiole?: fraction of length that is stalk,
//       roughness?, translucency? }
export function leafMaps(shape, o) {
  const seed = o.seed ?? 1;
  if (shape === 'needle-tuft') return needleMaps(o);
  if (shape === 'scale-spray') return sprayMaps(o);
  const long = shape === 'leaflet' || shape === 'grass' || shape === 'lanceolate';
  const w = shape === 'grass' ? 32 : shape === 'leaflet' ? 32 : long ? 64 : (o.size ?? 128);
  const h = shape === 'grass' ? 256 : shape === 'leaflet' ? 256 : long ? 256 : (o.size ?? 128);
  const A = tex(w, h, 'clamp'), M = tex(w, h, 'clamp'), hf = new Float32Array(w * h);
  const N = makeFbm(seed, 4, 4, 4), N2 = makeFbm(seed + 7, 16, 16, 2);
  const pet = o.petiole ?? 0;                     // stalk fraction of the card length
  const col = o.color, rough = o.roughness ?? 0.55, trans = o.translucency ?? 0.55;
  const palm = shape === 'palmate-5' || shape === 'palmate-3';
  const lobes = shape === 'palmate-5' ? 7 : 5, depth = shape === 'palmate-5' ? 0.82 : 0.35;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
    const xs = u * 2 - 1;                        // -1..1 across
    let cover = 0, xn = 0, vein = 0, along = 0, rr = 0;
    if (v < pet) {                                 // the petiole: a thin stalk on the midrib
      const sw = 0.035 * (w >= 64 ? 1 : 2.2);
      cover = clamp((sw - Math.abs(xs)) * w * 0.5 + 0.5, 0, 1);
      xn = xs / sw; vein = 1; along = 0;
    } else if (palm) {
      // lobes radiate from the petiole's end
      const cy = pet, dx = xs, dy = (v - cy) / (1 - cy) * 2 - (shape === 'palmate-3' ? 0.1 : 0.0);
      const py2 = (v - cy) / (1 - cy);
      const r = Math.hypot(dx, py2 * 1.0), th = Math.atan2(dx, Math.max(1e-4, py2));
      const R0 = palmateR(th, lobes, depth, shape === 'palmate-3') * 0.98;
      const teeth = 1 - 0.035 * Math.abs(Math.sin(th * 46 + r * 30));
      const Rt = R0 * teeth;
      cover = clamp((Rt - r) * w * 0.5 + 0.5, 0, 1) * (Math.abs(th) < 1.62 ? 1 : 0);
      const half = (lobes - 1) / 2, spread = shape === 'palmate-3' ? 1.45 : 1.3, xl = th / spread * half;
      xn = (xl - Math.round(xl)) * 2;            // across the nearest lobe
      vein = Math.exp(-Math.pow(xn / 0.09, 2)) * (1 - r / Math.max(Rt, 1e-3) * 0.6);
      along = r; rr = r; void dy;
    } else {
      const t = (v - pet) / (1 - pet);
      const hw = bladeWidth(shape, t, 0) * 0.96;
      cover = clamp((hw - Math.abs(xs)) * w * 0.5 + 0.5, 0, 1);
      xn = hw > 0.01 ? xs / hw : 0; along = t;
      vein = Math.exp(-Math.pow(xn / (shape === 'grass' ? 0.12 : 0.06), 2));
      // lateral veins: slant from the midrib toward the tip
      if (shape === 'strip') {                // parallel veins running out from the midrib, no vein of its own
        const rib = Math.abs(Math.sin(xn * Math.PI * 6));
        vein = Math.pow(1 - rib, 12) * 0.35 + (t < 0.05 ? 0.6 * (1 - t / 0.05) : 0);
      } else if (shape !== 'grass' && shape !== 'leaflet') {
        const lat = Math.abs(Math.sin((t * (shape === 'lanceolate' ? 26 : 11) - Math.abs(xn) * 0.55) * Math.PI));
        vein = Math.max(vein, Math.pow(1 - lat, 14) * (1 - Math.abs(xn)) * 0.7);
      } else {
        const rib = Math.abs(Math.sin(xn * Math.PI * (shape === 'grass' ? 3 : 4)));
        vein = Math.max(vein, Math.pow(1 - rib, 10) * 0.45);
      }
    }
    const o4 = i * 4;
    if (cover <= 0) { A.data[o4 + 3] = 0; M.data[o4] = Math.round(rough * 255); M.data[o4 + 1] = 0; M.data[o4 + 2] = 255; hf[i] = 0; continue; }
    const n = N(u, v) - 0.5, n2 = N2(u, v) - 0.5;
    const edge = Math.abs(xn);
    // colour: midrib and veins paler, edges and tips a touch yellower, mottling
    let r = col[0], g = col[1], b = col[2];
    const vk = vein * 0.32, ek = sstep(0.7, 1.0, edge) * 0.08 + (shape === 'grass' ? along * 0.0 : 0);
    r = r * (1 + n * 0.22 + n2 * 0.08) + (255 - r) * vk * 0.35 + 40 * ek;
    g = g * (1 + n * 0.18 + n2 * 0.08) + (255 - g) * vk * 0.3 + 30 * ek;
    b = b * (1 + n * 0.2 + n2 * 0.06) + (255 - b) * vk * 0.12;
    if (shape === 'grass' && o.tip) {           // base-to-tip gradient
      const k = sstep(0.0, 1.0, along);
      r = r + (o.tip[0] - col[0]) * k; g = g + (o.tip[1] - col[1]) * k; b = b + (o.tip[2] - col[2]) * k;
    }
    A.data[o4] = clamp(Math.round(r), 0, 255); A.data[o4 + 1] = clamp(Math.round(g), 0, 255);
    A.data[o4 + 2] = clamp(Math.round(b), 0, 255); A.data[o4 + 3] = Math.round(cover * 255);
    // height: a dome across the blade, grooves on the veins, fine blister bumps
    let hh = Math.pow(Math.max(0, 1 - edge * edge), 0.8) * (palm ? 0.35 : 0.6);
    hh -= vein * (palm ? 0.3 : 0.4);
    hh += n2 * 0.12;
    if (palm) hh += (1 - rr) * 0.1;
    hf[i] = hh;
    M.data[o4] = Math.round(clamp(rough + n * 0.15 - vein * 0.1, 0.05, 1) * 255);
    M.data[o4 + 1] = Math.round(clamp(trans * (1 - vein * 0.5) * (0.85 + n * 0.3), 0, 1) * 255);
    M.data[o4 + 2] = Math.round(clamp(1 - (1 - along) * 0.12, 0, 1) * 255);
    M.data[o4 + 3] = 255;
  }
  return finish(A, hf, M, w, h, shape === 'grass' || shape === 'leaflet' ? 3 : 6, false);
}

// Coverage of a round-capped segment of half-width rw at pixel (x, y), anti-aliased over 1 px.
function segCover(x, y, ax, ay, bx, by, rw) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
  const ex = ax + dx * t - x, ey = ay + dy * t - y;
  const d = Math.sqrt(ex * ex + ey * ey);
  return { c: clamp(rw - d + 0.5, 0, 1), d, t };
}

// Strokes into maps: each stroke { ax, ay, bx, by, rw (px), col: [r,g,b], ridge }.
function strokesToMaps(w, h, strokes, o) {
  const A = tex(w, h, 'clamp'), M = tex(w, h, 'clamp'), hf = new Float32Array(w * h);
  const N = makeFbm((o.seed ?? 1) + 3, 8, 8, 3);
  for (const s of strokes) {
    const x0 = Math.max(0, Math.floor(Math.min(s.ax, s.bx) - s.rw - 1)), x1 = Math.min(w - 1, Math.ceil(Math.max(s.ax, s.bx) + s.rw + 1));
    const y0 = Math.max(0, Math.floor(Math.min(s.ay, s.by) - s.rw - 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(s.ay, s.by) + s.rw + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const q = segCover(x + 0.5, y + 0.5, s.ax, s.ay, s.bx, s.by, s.rw);
      if (q.c <= 0) continue;
      const i = y * w + x, o4 = i * 4;
      const ridge = Math.sqrt(Math.max(0, 1 - (q.d / Math.max(0.5, s.rw)) ** 2)) * (s.ridge ?? 0.5);
      if (ridge + 0.001 < hf[i] && A.data[o4 + 3] > 200) continue;   // keep the one on top
      const n = N((x + 0.5) / w, (y + 0.5) / h) - 0.5, shade = 1 + n * 0.2 - (1 - q.t) * 0.12;
      for (let k = 0; k < 3; k++) {
        const v = clamp(Math.round(s.col[k] * shade), 0, 255);
        A.data[o4 + k] = A.data[o4 + 3] ? Math.round(A.data[o4 + k] * (1 - q.c) + v * q.c) : v;
      }
      A.data[o4 + 3] = Math.max(A.data[o4 + 3], Math.round(q.c * 255));
      hf[i] = Math.max(hf[i], ridge);
      M.data[o4] = Math.round((o.roughness ?? 0.6) * 255); M.data[o4 + 1] = Math.round((o.translucency ?? 0.3) * 255);
      M.data[o4 + 2] = 255; M.data[o4 + 3] = 255;
    }
  }
  return finish(A, hf, M, w, h, 2.5, false);
}

// Scots pine tuft: a shoot down the card with paired needles leaving it forward and out.
function needleMaps(o) {
  const w = 96, h = 192, R = floraRng(o.seed ?? 1), strokes = [];
  const col = o.color, light = col.map((c) => Math.min(255, c * 1.18)), dark = col.map((c) => c * 0.8);
  const cx = w / 2;
  strokes.push({ ax: cx, ay: 0, bx: cx + R.range(-2, 2), by: h * 0.86, rw: 2.2, col: [120, 92, 60], ridge: 0.6 });
  for (let i = 0; i < 64; i++) {
    const t = 0.06 + 0.86 * (i / 64) + R.range(-0.01, 0.01), y = t * h * 0.86;
    const side = i % 2 ? 1 : -1, ang = R.range(22, 48) * Math.PI / 180;
    const L = h * R.range(0.3, 0.4) * (0.75 + 0.25 * Math.sin(Math.PI * t));
    for (let p = 0; p < 2; p++) {                // needles come in pairs
      const a = ang + p * R.range(0.05, 0.16);
      const bx = cx + side * Math.sin(a) * L * (w / h) * 2.1, by = y + Math.cos(a) * L;
      strokes.push({ ax: cx, ay: y, bx: clamp(bx, 2, w - 2), by: Math.min(h - 2, by), rw: 1.05, col: R.chance(0.35) ? light : R.chance(0.3) ? dark : col, ridge: 0.5 });
    }
  }
  // tip brush
  for (let k = 0; k < 14; k++) {
    const a = R.range(-0.5, 0.5);
    strokes.push({ ax: cx, ay: h * 0.84, bx: cx + Math.sin(a) * w * 0.42, by: Math.min(h - 2, h * 0.84 + Math.cos(a) * h * 0.15), rw: 1.05, col: light, ridge: 0.5 });
  }
  return strokesToMaps(w, h, strokes, { ...o, translucency: 0.25 });
}

// Italian cypress spray: a flattened, finely branched frond of beaded scale-leaves.
function sprayMaps(o) {
  const w = 128, h = 128, R = floraRng(o.seed ?? 1), strokes = [];
  const col = o.color, light = col.map((c) => Math.min(255, c * 1.25));
  const branchlet = (x0, y0, ang, L, rw, depth) => {
    const n = Math.max(3, Math.round(L / 4));
    let x = x0, y = y0;
    for (let k = 0; k < n; k++) {
      const t = k / n, nx = x + Math.sin(ang) * L / n, ny = y + Math.cos(ang) * L / n;
      strokes.push({ ax: x, ay: y, bx: nx, by: ny, rw: rw * (1 - t * 0.45), col: k % 2 ? col : light, ridge: 0.6 });
      if (depth > 0 && k % 2 === 1 && t < 0.8) branchlet(nx, ny, ang + (k % 4 === 1 ? 1 : -1) * R.range(0.5, 0.9), L * (0.45 - t * 0.3), rw * 0.75, depth - 1);
      x = nx; y = ny;
    }
  };
  branchlet(w / 2, 0, 0, h * 0.95, 4.2, 2);
  return strokesToMaps(w, h, strokes, { ...o, translucency: 0.2 });
}

// Bark: u around, v along; tiles both ways. style is the knowledge base's bark keyword.
export function barkMaps(style, o) {
  const w = o.w ?? 256, h = o.h ?? 512, seed = o.seed ?? 1;
  const A = tex(w, h, 'repeat'), M = tex(w, h, 'repeat'), hf = new Float32Array(w * h);
  const F = makeFbm(seed, 4, 8, 5), G = makeFbm(seed + 11, 8, 32, 3), P = makeFbm(seed + 23, 6, 10, 4), Q = makeFbm(seed + 31, 3, 24, 4);
  const dark = o.dark, light = o.light;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h, i = y * w + x;
    const f = F(u, v), g = G(u, v);
    let hgt = 0.5, mix = 0.5, rough = 0.85;
    switch (style) {
      case 'ridged': case 'coarse': case 'stringy': {
        const freq = style === 'ridged' ? 7 : style === 'coarse' ? 9 : 16;
        const warp = style === 'stringy' ? (Q(u, v) - 0.5) * 1.2 + v * 0.8 : (f - 0.5) * 3.2;
        let r = 0.5 + 0.5 * Math.sin((u * freq + warp) * 2 * Math.PI);
        r = Math.pow(r, style === 'ridged' ? 0.7 : 1.0);
        const cross = style === 'stringy' ? 0 : sstep(0.6, 0.8, P(u, v)) * 0.6;   // interlacing breaks
        hgt = r * (1 - cross) + (g - 0.5) * 0.25;
        mix = sstep(0.15, 0.85, hgt);
        break;
      }
      case 'papery-banded': {                    // birch: white sheets, black lenticel dashes, dark blotches
        const lent = sstep(0.62, 0.72, G(u * 0.5, v * 3)) * sstep(0.35, 0.6, F(u * 2, v));
        const blot = sstep(0.66, 0.8, P(u, v));
        const peel = sstep(0.55, 0.6, Q(u, v)) * 0.25;
        hgt = 0.55 - lent * 0.35 - blot * 0.2 + peel + (g - 0.5) * 0.08;
        mix = clamp(0.92 - lent * 0.95 - blot * 0.85 + (f - 0.5) * 0.15, 0, 1);
        rough = 0.6;
        break;
      }
      case 'plated-flaky': {                     // pine: plates parted by dark fissures
        const cell = P(u, v * 0.7);
        const plate = sstep(0.42, 0.5, cell) * sstep(0.35, 0.45, F(u * 1.3, v));
        hgt = 0.2 + plate * 0.6 + (g - 0.5) * 0.2;
        mix = plate * (0.55 + (f - 0.5) * 0.6);
        break;
      }
      case 'smooth': {
        hgt = 0.5 + (f - 0.5) * 0.2 + Math.sin((u * 24 + f * 2) * 2 * Math.PI) * 0.02;
        mix = 0.45 + (g - 0.5) * 0.6 + (f - 0.5) * 0.4;
        rough = 0.55;
        break;
      }
      case 'ringed': {                            // palm: leaf-scar rings across a fibrous stem
        const ring = Math.pow(0.5 + 0.5 * Math.cos((v * 40 + (f - 0.5) * 0.8) * 2 * Math.PI), 6);
        const fib = 0.5 + 0.5 * Math.sin((u * 60 + (g - 0.5) * 2) * 2 * Math.PI);
        hgt = 0.6 - ring * 0.45 + fib * 0.08 + (f - 0.5) * 0.15;
        mix = clamp(0.7 - ring * 0.7 + (f - 0.5) * 0.4, 0, 1);
        break;
      }
      default: { hgt = f; mix = f; }
    }
    const spk = (G(u * 2, v * 2) - 0.5) * 0.1;
    for (let k = 0; k < 3; k++) A.data[i * 4 + k] = clamp(Math.round((dark[k] + (light[k] - dark[k]) * mix) * (1 + spk)), 0, 255);
    A.data[i * 4 + 3] = 255;
    hf[i] = hgt;
    M.data[i * 4] = Math.round(clamp(rough + (0.5 - hgt) * 0.1, 0, 1) * 255);
    M.data[i * 4 + 1] = 0;
    M.data[i * 4 + 2] = Math.round(clamp(0.55 + hgt * 0.45, 0, 1) * 255);
    M.data[i * 4 + 3] = 255;
  }
  return finish(A, hf, M, w, h, style === 'smooth' ? 1.5 : style === 'papery-banded' ? 3 : 7, true);
}
