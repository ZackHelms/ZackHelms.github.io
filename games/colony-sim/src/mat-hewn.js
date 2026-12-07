/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/hewn.mjs at commit 1a66820 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// hewn.mjs - rough-hewn stone: a box whose corners are knocked out of true, every face flat-shaded,
// drawn in basalt (or any stone material). Made for Colony Sim's building stone (CD, 2026-12-05): the
// large block "rough hewn cube shape", the medium slab its half ("look like they could fit back
// together"), the small cube a quarter of the slab (HEWN). In the kit's mesh format (mesh.mjs: pos,
// nrm, tan, uv, ao, col, idx, groups), its foot at y = 0, centred on x and z. Each corner is moved by
// up to `rough` of the smallest side, by a hash of the seed and the corner's place in the stone, so a
// slab is half a block in size and look but not cut from a particular block's corners.
//
// Provenance: Colony Sim's src/stones.js (ZackHelms/ZackHelms.github.io, 2026-12-05), MIT, moved here
// with this header, the material option, HEWN, and one fix: its hash went negative (an xor of a
// shift is a signed int), so corners moved from -3x to +1x the stated jitter and every stone came out
// about 2.6 cm smaller a side than its size. Now each corner moves within +-rough of the smallest side,
// so a stone is its size give or take a corner, and stones laid side by side meet. DOM-free; imports nothing.

// The three pieces, metres [x, y, z]: a block, the slab that is half of it, the cube that is half the slab.
export const HEWN = Object.freeze({
  block: Object.freeze([0.22, 0.22, 0.22]),
  slab: Object.freeze([0.22, 0.11, 0.22]),
  cube: Object.freeze([0.11, 0.11, 0.11]),
});

const hash = (a, b, c, d) => {
  let h = 2166136261 >>> 0;
  for (const v of [a, b, c, d]) { h ^= Math.round(v * 1000) | 0; h = Math.imul(h, 16777619) >>> 0; h = (h ^ (h >>> 13)) >>> 0; }
  return (h % 100000) / 100000;
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// size [x, y, z] in metres; seed varies the stone; rough is the most a corner moves on each axis, as a
// share of the smallest side (0.12, as Colony Sim meant it); material names the stone's maps (any of textures.mjs's MATERIALS)
export function hewnMesh(size, seed = 1, rough = 0.12, material = 'basalt') {
  const [sx, sy, sz] = size, j = Math.min(sx, sy, sz) * rough;
  const corner = (i, k, l) => {
    const x = (i - 0.5) * sx, y = k * sy, z = (l - 0.5) * sz;
    const f = (n) => (hash(seed, x + n, y * 2 + n, z - n) - 0.5) * 2 * j;
    return [x + f(1), Math.max(0, y + (k ? f(2) : 0)), z + f(3)];
  };
  const C = [];
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) for (let l = 0; l < 2; l++) C[i * 4 + k * 2 + l] = corner(i, k, l);
  const c = (i, k, l) => C[i * 4 + k * 2 + l];
  const faces = [
    { P: [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)], out: [1, 0, 0] },
    { P: [c(0, 0, 1), c(0, 1, 1), c(0, 1, 0), c(0, 0, 0)], out: [-1, 0, 0] },
    { P: [c(0, 1, 0), c(0, 1, 1), c(1, 1, 1), c(1, 1, 0)], out: [0, 1, 0] },
    { P: [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)], out: [0, -1, 0] },
    { P: [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)], out: [0, 0, 1] },
    { P: [c(1, 0, 0), c(0, 0, 0), c(0, 1, 0), c(1, 1, 0)], out: [0, 0, -1] },
  ];
  const pos = [], nrm = [], tan = [], uv = [], ao = [], col = [], idx = [];
  const off = hash(seed, 7, 7, 7);
  faces.forEach((F, fi) => {
    let P = F.P, n = norm(cross(sub(P[1], P[0]), sub(P[3], P[0])));
    if (n[0] * F.out[0] + n[1] * F.out[1] + n[2] * F.out[2] < 0) { P = [P[0], P[3], P[2], P[1]]; n = n.map((q) => -q); }
    const t = norm(sub(P[1], P[0])), b = cross(n, t);
    const base = pos.length / 3, tone = 0.9 + 0.2 * hash(seed, fi, 3, 1);
    for (const p of P) {
      pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); tan.push(t[0], t[1], t[2]);
      // the stone's maps tile a metre: the face's own plane, offset per stone
      uv.push(p[0] * t[0] + p[1] * t[1] + p[2] * t[2] + off, p[0] * b[0] + p[1] * b[1] + p[2] * b[2] + fi * 0.37);
      ao.push(F.out[1] < 0 ? 0.5 : 0.75 + 0.25 * Math.min(1, p[1] / (sy || 1)));
      col.push(tone, tone, tone);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  return {
    pos: new Float32Array(pos), nrm: new Float32Array(nrm), tan: new Float32Array(tan), uv: new Float32Array(uv),
    ao: new Float32Array(ao), col: new Float32Array(col), idx: new Uint32Array(idx),
    groups: [{ material, start: 0, count: idx.length }], vertexCount: pos.length / 3, triangleCount: idx.length / 3,
    bounds: { min: lo, max: hi },
  };
}
