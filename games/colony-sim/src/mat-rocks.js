/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/rocks.mjs at commit 504366b (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// rocks.mjs - rocks of every size, from a pebble to a bedrock outcrop, in basalt, granite or limestone.
//
//   rockMesh({ kind, size, stone, seed, detail, lichen, wet })
//     kind    'pebble' | 'cobble' | 'boulder' | 'outcrop' (ROCK_KINDS: the size classes and shapes)
//     size    its longest axis in metres (default: the kind's typical size)
//     stone   'basalt' | 'granite' | 'limestone' (a material in lib/textures.mjs)
//     detail  icosphere subdivisions (default: the kind's; each step is 4x the triangles)
//     lichen  0..1, how much lichen grows on its top (default: the kind's)
//     wet     0..1, darkens it (a rock in the swash)
// The rock's origin is on the ground line: it sits with its smallest axis upright and the part
// below y = 0 is buried (the kind's `embed`, a share of its height). Colour comes from the stone's
// maps (fine grain, vesicles, crystals) times a per-vertex colour (`col`: tone, lichen, damp at the
// foot); `ao` darkens hollows.
//
// Shape: an icosphere pushed onto a polytope of random fracture planes, its edges rounded by a
// smooth minimum (how round is the kind's: river pebbles rounder than a boulder fresh off a cliff),
// then roughened by 3D noise and stretched to a Zingg shape (long, intermediate and short axes).
// Texture coordinates are a box projection: each triangle takes the axis its face looks along.

import { MeshBuilder, smoothNormals, bounds } from './mat-mesh.js';
import { MATERIALS } from './mat-textures.js';
import { fbm3 } from './mat-noise.js';
import { hash32, rng } from './mat-rng.js';

// Size classes after Wentworth (1922): pebble 4-64 mm, cobble 64-256 mm, boulder > 256 mm.
export const ROCK_KINDS = Object.freeze({
  pebble: { size: 0.04, range: [0.004, 0.064], detail: 2, planes: [6, 9], round: 0.85, soft: 6, rough: 0.012, axes: [[0.6, 0.85], [0.35, 0.6]], embed: 0.15, lichen: 0, what: 'a water-worn pebble: smooth, rounded, flattish' },
  cobble: { size: 0.15, range: [0.064, 0.256], detail: 3, planes: [7, 11], round: 0.55, soft: 10, rough: 0.03, axes: [[0.6, 0.85], [0.45, 0.7]], embed: 0.12, lichen: 0, what: 'a cobble: a stone a hand can lift, sub-rounded' },
  boulder: { size: 1.0, range: [0.256, 4], detail: 3, planes: [8, 13], round: 0.15, soft: 20, rough: 0.05, axes: [[0.65, 0.9], [0.6, 0.85]], embed: 0.18, lichen: 0.6, what: 'a boulder: sub-angular, fracture faces with rounded edges, lichen on top' },
  outcrop: { size: 3.0, range: [1, 20], detail: 4, planes: [10, 16], round: 0.12, soft: 22, rough: 0.06, axes: [[0.6, 0.85], [0.55, 0.8]], embed: 0.3, lichen: 0.8, strata: true, what: 'a bedrock outcrop: blocky, jointed in ledges, half buried' },
});
export const ROCK_STONES = Object.freeze(['basalt', 'granite', 'limestone']);
const LICHEN = { basalt: [0.62, 0.64, 0.5], granite: [0.72, 0.7, 0.42], limestone: [0.42, 0.44, 0.38] };   // display colours

const lin = (c) => c.map((v) => Math.pow(v, 2.2));
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

function icosphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  V = V.map((v) => { const l = Math.hypot(...v); return v.map((q) => q / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const mid = new Map(), F2 = [];
    const m = (a, b) => {
      const k = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (!mid.has(k)) { const p = [V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]], q = Math.hypot(...p); V.push(p.map((x) => x / q)); mid.set(k, V.length - 1); }
      return mid.get(k);
    };
    for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); F2.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = F2;
  }
  return { V, F };
}

export function rockMesh(o = {}) {
  const kind = o.kind ?? 'boulder', K = ROCK_KINDS[kind];
  if (!K) throw new Error(`zmh-materials: no rock kind '${kind}'`);
  const stone = o.stone ?? 'basalt', seed = o.seed ?? 1, size = o.size ?? K.size;
  if (!MATERIALS[stone]) throw new Error(`zmh-materials: no stone '${stone}'`);
  const R = rng(hash32(seed, kind, 'rock')), N3 = fbm3(hash32(seed, 'n'), 4), T3 = fbm3(hash32(seed, 'tone'), 3), L3 = fbm3(hash32(seed, 'lichen'), 4);
  const { V, F } = icosphere(o.detail ?? K.detail);
  // fracture planes (unit normals, offsets); an outcrop's include flat joints (ledges)
  const planes = [];
  for (let i = 0, n = R.int(K.planes[0], K.planes[1]); i < n; i++) {
    let d;
    if (K.strata && i % 3 === 0) d = [R.range(-0.15, 0.15), R.chance(0.5) ? 1 : -1, R.range(-0.15, 0.15)];
    else { const z = R.range(-1, 1), a = R.range(0, Math.PI * 2), s = Math.sqrt(1 - z * z); d = [s * Math.cos(a), z, s * Math.sin(a)]; }
    const l = Math.hypot(...d);
    planes.push({ n: d.map((q) => q / l), o: R.range(0.72, 0.96) });
  }
  // Zingg: intermediate / long from axes[0], short / intermediate from axes[1]
  const inter = R.range(...K.axes[0]), short = inter * R.range(...K.axes[1]), half = size / 2;
  const scl = [half, half * short, half * inter];                         // x long, y short (up), z intermediate
  const pos = new Float32Array(V.length * 3);
  V.forEach((d, i) => {
    // distance to the polytope along d, by a smooth minimum over the planes facing d
    let s = 0;
    for (const p of planes) { const c = p.n[0] * d[0] + p.n[1] * d[1] + p.n[2] * d[2]; if (c > 1e-3) s += Math.exp(-K.soft * (p.o / c)); }
    const tp = s > 0 ? -Math.log(s) / K.soft : 1;
    let r = Math.min(1.25, tp) * (1 - K.round) + K.round;
    r *= 1 + K.rough * N3(d[0] * 2.2, d[1] * 2.2, d[2] * 2.2) * 2 + K.rough * 0.5 * N3(d[0] * 7, d[1] * 7, d[2] * 7);
    pos[i * 3] = d[0] * r * scl[0]; pos[i * 3 + 1] = d[1] * r * scl[1]; pos[i * 3 + 2] = d[2] * r * scl[2];
  });
  // sit it down: the underside flattened (it has settled), the foot buried by `embed` of its height
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  const H = hi - lo, floor = lo + H * 0.3;
  for (let i = 1; i < pos.length; i += 3) if (pos[i] < floor) pos[i] = floor - (floor - pos[i]) * 0.35;
  lo = Infinity; for (let i = 1; i < pos.length; i += 3) lo = Math.min(lo, pos[i]);
  const H2 = hi - lo, ground = lo + H2 * K.embed;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= ground;
  const idx = [];
  for (const f of F) idx.push(f[0], f[1], f[2]);
  const nrm = smoothNormals(pos, idx);
  // occlusion from concavity: how far a vertex sits below the mean of its neighbours, along its normal
  const nb = V.map(() => [0, 0, 0, 0]);
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3];
    for (const [p, q] of [[a, b], [b, a]]) { nb[p][0] += pos[q * 3]; nb[p][1] += pos[q * 3 + 1]; nb[p][2] += pos[q * 3 + 2]; nb[p][3]++; }
  }
  const ao = new Float32Array(V.length), col = new Float32Array(V.length * 3);
  const base = lin(MATERIALS[stone].base), lich = lin(LICHEN[stone]), lichAmt = o.lichen ?? K.lichen, wet = o.wet ?? 0;
  for (let i = 0; i < V.length; i++) {
    const m = nb[i], dx = m[0] / m[3] - pos[i * 3], dy = m[1] / m[3] - pos[i * 3 + 1], dz = m[2] / m[3] - pos[i * 3 + 2];
    const conc = (dx * nrm[i * 3] + dy * nrm[i * 3 + 1] + dz * nrm[i * 3 + 2]) / (size * 0.02);
    const y = pos[i * 3 + 1];
    ao[i] = clamp(1 - conc * 0.5, 0.45, 1) * (0.7 + 0.3 * clamp((y + 0.05 * size) / (0.25 * H2 + 1e-6)));   // hollows, and the foot in the ground's shade
    const P = [pos[i * 3] / size * 3, y / size * 3, pos[i * 3 + 2] / size * 3];
    const tone = 1 + 0.22 * T3(P[0], P[1], P[2]);
    const up = nrm[i * 3 + 1];
    const lc = lichAmt * clamp((L3(P[0] * 2, P[1] * 2, P[2] * 2) * 0.5 + 0.5 - 0.48) * 5) * clamp((up - 0.15) * 2.5);
    const damp = 1 - 0.3 * clamp(1 - (y + 0.02) / (0.12 * H2 + 1e-6));
    for (let k = 0; k < 3; k++) {
      let c = tone * damp * (1 - wet * 0.45);
      c = c * (1 - lc) + (lich[k] / base[k]) * lc;
      col[i * 3 + k] = c;
    }
  }
  // box projection: per triangle, the axis its face looks along; vertices shared within an axis
  // a small stone's grain is shown finer than life: at true scale a pebble is a few texels across
  const fine = Math.min(1, Math.max(0.2, size * 2)), size2 = MATERIALS[stone].size.map((q) => q * fine), Rr = rng(hash32(seed, 'uv')), off = [Rr.next(), Rr.next(), Rr.next()];
  const B = new MeshBuilder(), G = B.group(stone), dup = new Map();
  const proj = (ax2, sg, p) => {   // (u, v, tangent) for a face looking along +/- axis ax2, N x T = +v
    const [x, y, z] = p;
    if (ax2 === 0) return sg > 0 ? [-z, y, [0, 0, -1]] : [z, y, [0, 0, 1]];
    if (ax2 === 1) return sg > 0 ? [x, -z, [1, 0, 0]] : [x, z, [1, 0, 0]];
    return sg > 0 ? [x, y, [1, 0, 0]] : [-x, y, [-1, 0, 0]];
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const e1 = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]];
    const e2 = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]];
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const A = [Math.abs(fn[0]), Math.abs(fn[1]), Math.abs(fn[2])], axis = A[0] >= A[1] && A[0] >= A[2] ? 0 : A[1] >= A[2] ? 1 : 2, sg = Math.sign(fn[axis]) || 1;
    const out = [a, b, c].map((v) => {
      const key = v * 6 + axis * 2 + (sg > 0 ? 1 : 0);
      if (!dup.has(key)) {
        const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], [u, w, tg] = proj(axis, sg, p);
        dup.set(key, B.vert(G, p, [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]], tg, u / size2[0] + off[axis], w / size2[1] + off[(axis + 1) % 3], ao[v], [col[v * 3], col[v * 3 + 1], col[v * 3 + 2]]));
      }
      return dup.get(key);
    });
    G.idx.push(...out);
  }
  const M = B.build();
  M.info = { kind, stone, size, height: H2, buried: H2 * K.embed, axes: scl.map((s) => s * 2) };
  return M;
}
