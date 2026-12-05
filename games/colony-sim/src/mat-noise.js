/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/noise.mjs at commit 1bddc15 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// noise.mjs - the noises the textures and meshes are made of, all deterministic from a seed.
//   tiling (2D, period 1 in u and v, for texture maps that repeat):
//     fbm2(seed, bx, by, octaves)  smooth value noise, octave k on a (bx << k) x (by << k) lattice
//     cells2(seed, nx, ny)         Worley: (u, v) -> { f1, f2, id, cx, cy } distances in cell units
//   free (3D, for rock shapes and their colour):
//     fbm3(seed, octaves)          smooth value noise in 3D, about -1..1
import { hash32, rng } from './mat-rng.js';

const fade = (t) => t * t * (3 - 2 * t);

function lattice2(seed, px, py) {
  const R = rng(seed), g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = R.next();
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), ux = fade(x - x0), uy = fade(y - y0);
    const X0 = ((x0 % px) + px) % px, X1 = (X0 + 1) % px, Y0 = ((y0 % py) + py) % py, Y1 = (Y0 + 1) % py;
    const a = g[Y0 * px + X0], b = g[Y0 * px + X1], c = g[Y1 * px + X0], d = g[Y1 * px + X1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}

// 0..1 (mean 0.5), tiles with period 1 in u and v
export function fbm2(seed, bx, by, octaves = 4, gain = 0.5) {
  const L = [];
  for (let k = 0; k < octaves; k++) L.push(lattice2(hash32(seed, k), bx << k, by << k));
  return (u, v) => {
    let s = 0, a = 1, n = 0;
    for (let k = 0; k < octaves; k++) { s += L[k](u * (bx << k), v * (by << k)) * a; n += a; a *= gain; }
    return s / n;
  };
}

// Worley over an nx x ny grid of cells, one point a cell, tiling. Distances in cell widths.
export function cells2(seed, nx, ny) {
  const R = rng(seed), P = new Float32Array(nx * ny * 2);
  for (let i = 0; i < nx * ny; i++) { P[i * 2] = R.range(0.1, 0.9); P[i * 2 + 1] = R.range(0.1, 0.9); }
  const out = { f1: 0, f2: 0, id: 0, cx: 0, cy: 0 };
  return (u, v) => {
    const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y);
    let f1 = 1e9, f2 = 1e9, id = 0, cx = 0, cy = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = ix + i, gy = iy + j, X = ((gx % nx) + nx) % nx, Y = ((gy % ny) + ny) % ny, k = Y * nx + X;
      const px = gx + P[k * 2], py = gy + P[k * 2 + 1], d = Math.hypot(px - x, py - y);
      if (d < f1) { f2 = f1; f1 = d; id = k; cx = px; cy = py; } else if (d < f2) f2 = d;
    }
    out.f1 = f1; out.f2 = f2; out.id = id; out.cx = cx / nx; out.cy = cy / ny;
    return out;
  };
}

// A hash in 0..1 of integer coordinates (per-texel speckle that tiles when the coordinates wrap).
export function hash01(seed, x, y, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// 3D value noise, about -1..1 (smooth), and its fbm.
export function noise3(seed) {
  return (x, y, z) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
    const ux = fade(x - x0), uy = fade(y - y0), uz = fade(z - z0);
    const h = (i, j, k) => hash01(seed, x0 + i, y0 + j, z0 + k);
    const l = (a, b, t) => a + (b - a) * t;
    return 2 * l(l(l(h(0, 0, 0), h(1, 0, 0), ux), l(h(0, 1, 0), h(1, 1, 0), ux), uy),
      l(l(h(0, 0, 1), h(1, 0, 1), ux), l(h(0, 1, 1), h(1, 1, 1), ux), uy), uz) - 1;
  };
}
export function fbm3(seed, octaves = 4, gain = 0.5) {
  const N = [];
  for (let k = 0; k < octaves; k++) N.push(noise3(hash32(seed, 'o', k)));
  return (x, y, z) => {
    let s = 0, a = 1, f = 1, n = 0;
    for (let k = 0; k < octaves; k++) { s += N[k](x * f + k * 17.3, y * f, z * f) * a; n += a; a *= gain; f *= 2.03; }
    return s / n;
  };
}
