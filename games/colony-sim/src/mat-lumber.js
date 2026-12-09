/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/lumber.mjs at commit 8ba7736 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// lumber.mjs - logs, poles and boards at real size, with bark, end grain and hewn faces.
//
//   logMesh({ length, radius, taper, crook, ends, seed })   a log with its bark on: centred on the
//       origin, its axis along +x; `ends` 'sawn' (flat) or 'chopped' (the two kerf faces an axe
//       leaves); taper = the fraction of radius lost from the -x end to the +x end.
//   plankMesh({ length, width, thickness, seed })           a hewn board: centred, its length along
//       +x, its width along z, its thickness along y; faces hewn, ends end grain.
// `ends` may also be a pair, [-x end, +x end]. plankMesh's `material` puts another material on its
// faces (a 'matting' mat; its ends then take the same, unless `endMaterial` says otherwise).
//   stumpMesh({ radius, height, seed })                     a felled tree's stump, chopped top up,
//       its base at y = 0.
// Materials used: 'bark', 'endgrain', 'sawn' (lib/textures.mjs). Sizes are metres; the typical
// sizes a builder reaches for are in SIZES, with their sources.

import { MeshBuilder, bounds } from './mat-mesh.js';
import { MATERIALS } from './mat-textures.js';
import { fbm3 } from './mat-noise.js';
import { hash32, rng } from './mat-rng.js';

export const SIZES = Object.freeze({
  wallLog: { radius: 0.1, source: 'hand-built log walls use 15-30 cm logs; 20 cm is what one person can lift and an axe can notch (assumed from pioneer cabin practice)' },
  pole: { radius: 0.05, source: 'rafters, rails and rack poles: 8-12 cm (assumed)' },
  firewood: { radius: 0.045, length: 0.5, source: 'split firewood ~40-50 cm long (assumed)' },
  board: { width: 0.25, thickness: 0.04, source: 'a hand-split or adzed board: 20-30 cm wide, 3-5 cm thick (assumed)' },
});

const TAU = Math.PI * 2;
const BARK = MATERIALS.bark.size;

export function logMesh(o = {}) {
  const L = o.length ?? 2, R = o.radius ?? 0.1, taper = o.taper ?? 0.08, seed = o.seed ?? 1;
  const endOf = (side) => { const e = o.ends ?? 'sawn'; return Array.isArray(e) ? e[side < 0 ? 0 : 1] : e; };
  const ends = Array.isArray(o.ends) ? o.ends.join('/') : (o.ends ?? 'sawn');
  const crook = o.crook ?? R * 0.25;
  const B = new MeshBuilder(), R1 = rng(hash32(seed, 'log'));
  const sides = o.sides ?? Math.max(10, Math.min(24, Math.round(10 + R * 80)));
  const segs = Math.max(2, Math.ceil(L / 0.3));
  const around = Math.max(1, Math.round((TAU * R) / BARK[0]));              // whole bark tiles around, so u wraps
  const N3 = fbm3(hash32(seed, 'shape'), 3), ov = R1.range(0.02, 0.07), ovA = R1.range(0, Math.PI);
  const bend = R1.range(0, TAU), vShift = R1.next(), uShift = R1.next();
  const radiusAt = (x) => R * (1 - taper * ((x + L / 2) / L));
  const centreAt = (x) => { const s = Math.sin(Math.PI * (x + L / 2) / L) * crook; return [s * Math.cos(bend), s * Math.sin(bend)]; };
  const surf = (x, th) => {
    const r = radiusAt(x) * (1 + ov * Math.cos(2 * (th - ovA)) + 0.05 * N3(Math.cos(th) * 2, Math.sin(th) * 2, x * 1.5));
    const c = centreAt(x);
    return [x, c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)];
  };
  // where the end faces are: a flat cut, or an axe's two kerf faces (a shallow ridge across the end)
  const endX = (side, y, z) => {
    const x0 = side * L / 2;
    if (endOf(side) !== 'chopped') return x0;
    const a = hash32(seed, side) / 4294967296 * TAU, d = Math.abs(y * Math.cos(a) + z * Math.sin(a));
    return x0 - side * d * 0.55;
  };
  // the bark: rings of `sides` vertices from end to end, the end rings bent onto the end faces
  const G = B.group('bark');
  const grid = [];
  for (let i = 0; i <= segs; i++) {
    const xi = -L / 2 + (L * i) / segs, row = [];
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * TAU, p = surf(xi, th);
      if (i === 0 || i === segs) p[0] = endX(i === 0 ? -1 : 1, p[1], p[2]);
      // normal: the tube's around direction crossed with its length, from neighbours
      const dt = 1e-3, pa = surf(xi, th + dt), pb = surf(xi, th - dt), px = surf(xi + 0.01, th), pm = surf(xi - 0.01, th);
      const T = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]], X = [px[0] - pm[0], px[1] - pm[1], px[2] - pm[2]];
      let n = [T[1] * X[2] - T[2] * X[1], T[2] * X[0] - T[0] * X[2], T[0] * X[1] - T[1] * X[0]];
      const nl = Math.hypot(...n) || 1; n = n.map((q) => q / nl);
      const tl = Math.hypot(...T) || 1;
      row.push(B.vert(G, p, n, T.map((q) => q / tl), (j / sides) * around + uShift, (p[0] + L / 2) / BARK[1] + vShift, 1));
    }
    grid.push(row);
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) {
    const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
    G.idx.push(a, d, c, a, c, b);
  }
  // the end faces: a fan of end grain, mapped across the cut so the map's bark ring meets the bark
  const E = B.group('endgrain');
  for (const side of [-1, 1]) {
    const xi = side * L / 2, c = centreAt(xi), Re = radiusAt(xi) * (1 + ov), rot = hash32(seed, 'rot', side) / 4294967296 * TAU;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const uvOf = (y, z) => { const a = (y - c[0]) / (2 * Re), b = (z - c[1]) / (2 * Re); return [0.5 + a * cr - b * sr, 0.5 + side * (a * sr + b * cr)]; };
    const ctr = [endX(side, c[0], c[1]), c[0], c[1]];
    const ring = [];
    const rim = side < 0 ? grid[0] : grid[segs];
    for (let j = 0; j <= sides; j++) ring.push([...B.g.get('bark').pos.slice(rim[j] * 3, rim[j] * 3 + 3)]);
    const fan = [ctr, ...ring];
    const vi = fan.map((p) => {
      // a chopped face is two planes: the normal of the one this point is on
      let n = [side, 0, 0];
      if (endOf(side) === 'chopped') {
        const a = hash32(seed, side) / 4294967296 * TAU, d = (p[1]) * Math.cos(a) + (p[2]) * Math.sin(a), s = Math.sign(d) || 1;
        n = [side, s * 0.55 * Math.cos(a), s * 0.55 * Math.sin(a)]; const l = Math.hypot(...n); n = n.map((q) => q / l);
      }
      const t = [0, cr, -sr];
      const uv = uvOf(p[1], p[2]);
      return B.vert(E, p, n, t, uv[0], uv[1], 1);
    });
    for (let j = 1; j <= sides; j++) {
      if (side > 0) E.idx.push(vi[0], vi[j], vi[j + 1]); else E.idx.push(vi[0], vi[j + 1], vi[j]);
    }
  }
  const M = B.build(['bark', 'endgrain']);
  M.info = { kind: 'log', length: L, radius: R, ends };
  return M;
}

// A board: a slightly uneven box (hand-hewn), split along its length so it can wind a little.
export function plankMesh(o = {}) {
  const L = o.length ?? 2, W = o.width ?? 0.25, T = o.thickness ?? 0.04, seed = o.seed ?? 1, face = o.material ?? 'sawn', endMat = o.endMaterial ?? (o.material ? face : 'endgrain');
  const FS = MATERIALS[face].size;
  const B = new MeshBuilder(), N3 = fbm3(hash32(seed, 'plank'), 2), R1 = rng(hash32(seed, 'p'));
  const segs = Math.max(1, Math.ceil(L / 0.4)), vS = R1.next(), uS = R1.next();
  const wob = (x, k) => N3(x * 1.3, k * 3.1, seed % 97) * 0.004;            // a few millimetres
  const corner = (x, sy, sz) => [x, sy * (T / 2 + wob(x, sy * 2 + sz)), sz * (W / 2 + wob(x, sy + sz * 3))];
  for (let i = 0; i < segs; i++) {
    const x0 = -L / 2 + (L * i) / segs, x1 = -L / 2 + (L * (i + 1)) / segs;
    // top (+y), bottom (-y), the two edges (+z, -z): u across the face (tiles), v along the board
    for (const [sy, sz, out] of [[1, 0, [0, 1, 0]], [-1, 0, [0, -1, 0]], [0, 1, [0, 0, 1]], [0, -1, [0, 0, -1]]]) {
      const lat = sy ? [[sy, -1], [sy, 1]] : [[-1, sz], [1, sz]];
      const P = [corner(x0, ...lat[0]), corner(x0, ...lat[1]), corner(x1, ...lat[1]), corner(x1, ...lat[0])];
      const u0 = uS + (sy ? (sy > 0 ? 0 : 0.37) : (sz > 0 ? 0.61 : 0.83));
      const UV = P.map((p) => [u0 + (sy ? p[2] : p[1]) / FS[0], (p[0] + L / 2) / FS[1] + vS]);
      B.quad(face, P, UV, undefined, null, out);
    }
  }
  // the ends: end grain off-centre in a log of about 25 cm radius (where a board is split from)
  const Rl = 0.25, cu = 0.5 + R1.range(0.08, 0.18), cv = 0.5 + R1.range(-0.05, 0.05);
  for (const side of [-1, 1]) {
    const x = side * L / 2, P = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([sy, sz]) => corner(x, sy, sz));
    const UV = endMat === 'endgrain' ? P.map((p) => [cu + p[2] / (2 * Rl), cv + p[1] / (2 * Rl)]) : P.map((p) => [p[2] / FS[0], p[1] / FS[1]]);
    B.quad(endMat, P, UV, undefined, null, [side, 0, 0]);
  }
  const M = B.build([face, endMat]);
  M.info = { kind: 'plank', length: L, width: W, thickness: T };
  return M;
}

// A stump: a short upright log whose top is the axe's cut, its base at y = 0.
export function stumpMesh(o = {}) {
  const r = o.radius ?? 0.2, h = o.height ?? 0.45;
  const log = logMesh({ length: h, radius: r * 1.1, taper: 0.12, crook: 0, ends: ['sawn', 'chopped'], seed: o.seed ?? 1 });
  // stand it up: +x becomes +y (the narrower end is +x, so it is the top), base at 0
  const pos = log.pos, nrm = log.nrm, tan = log.tan;
  const P = new Float32Array(pos.length), N = new Float32Array(nrm.length), T = new Float32Array(tan.length);
  for (let i = 0; i < pos.length; i += 3) {
    P[i] = -pos[i + 1]; P[i + 1] = pos[i] + h / 2; P[i + 2] = pos[i + 2];
    N[i] = -nrm[i + 1]; N[i + 1] = nrm[i]; N[i + 2] = nrm[i + 2];
    T[i] = -tan[i + 1]; T[i + 1] = tan[i]; T[i + 2] = tan[i + 2];
  }
  return { ...log, pos: P, nrm: N, tan: T, bounds: bounds(P), info: { kind: 'stump', radius: r, height: h } };
}
