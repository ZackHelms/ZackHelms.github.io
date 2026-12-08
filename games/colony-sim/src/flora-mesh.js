/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/mesh.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// mesh.mjs - turn a skeleton (lib/tree.mjs, lib/palm.mjs, lib/shrub.mjs) into a mesh.
//
// Mesh = { pos, nrm, tan, uv (Float32Array), ao (Float32Array, 1 = open sky, lower inside the
// crown), wind (Float32Array, 4 a vertex: branch flex, branch phase, flutter, leaf phase),
// idx (Uint32Array), groups: [{ material, start, count }] } - one draw per group.
// Materials are named, not stored: 'bark' (main wood), 'bark2' (upper or young wood), 'leaf'
// (leaves, needle tufts, sprays, leaflets), 'berry'. lib/flora.mjs pairs them with maps.
//
// Wind attributes (lib/wind.mjs reads them): flex is 0 on the trunk and grows with path length out
// along the limbs (the same value at a joint on both branches); phase is the order-1 limb's; flutter
// is 0 at a leaf's stem and 1 at its tip, so stems never leave their twig.

import { cross, len, norm, perp, sub, dot, scale } from './flora-vec.js';

export class MeshBuilder {
  constructor() { this.g = new Map(); }
  group(material) {
    if (!this.g.has(material)) this.g.set(material, { pos: [], nrm: [], tan: [], uv: [], ao: [], wind: [], idx: [] });
    return this.g.get(material);
  }
  vert(G, p, n, t, u, v, ao, w) {
    G.pos.push(p[0], p[1], p[2]); G.nrm.push(n[0], n[1], n[2]); G.tan.push(t[0], t[1], t[2]);
    G.uv.push(u, v); G.ao.push(ao); G.wind.push(w[0], w[1], w[2], w[3]);
    return G.pos.length / 3 - 1;
  }
  build(order = ['bark', 'bark2', 'leaf', 'berry']) {
    const names = [...this.g.keys()].sort((a, b) => (order.indexOf(a) + 99 * (order.indexOf(a) < 0)) - (order.indexOf(b) + 99 * (order.indexOf(b) < 0)));
    let nv = 0, ni = 0;
    for (const k of names) { nv += this.g.get(k).pos.length / 3; ni += this.g.get(k).idx.length; }
    const M = {
      pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), tan: new Float32Array(nv * 3), uv: new Float32Array(nv * 2),
      ao: new Float32Array(nv), wind: new Float32Array(nv * 4), idx: new Uint32Array(ni), groups: [],
    };
    let ov = 0, oi = 0;
    for (const k of names) {
      const G = this.g.get(k), n = G.pos.length / 3;
      M.pos.set(G.pos, ov * 3); M.nrm.set(G.nrm, ov * 3); M.tan.set(G.tan, ov * 3); M.uv.set(G.uv, ov * 2);
      M.ao.set(G.ao, ov); M.wind.set(G.wind, ov * 4);
      for (let i = 0; i < G.idx.length; i++) M.idx[oi + i] = G.idx[i] + ov;
      M.groups.push({ material: k, start: oi, count: G.idx.length });
      ov += n; oi += G.idx.length;
    }
    M.vertexCount = nv; M.triangleCount = ni / 3;
    return M;
  }
}

// Crown occlusion: an ellipsoid fitted to the leaves; 1 outside it, darker toward its core.
export function crownOcclusion(leaves) {
  if (!leaves.length) return () => 1;
  let cx = 0, cy = 0, cz = 0;
  for (const l of leaves) { cx += l.p[0]; cy += l.p[1]; cz += l.p[2]; }
  cx /= leaves.length; cy /= leaves.length; cz /= leaves.length;
  let a = 0, c = 0;
  for (const l of leaves) { a = Math.max(a, Math.hypot(l.p[0] - cx, l.p[2] - cz)); c = Math.max(c, Math.abs(l.p[1] - cy)); }
  a = Math.max(a, 0.05); c = Math.max(c, 0.05);
  return (p) => {
    const e = Math.hypot((p[0] - cx) / a, (p[1] - cy) / c, (p[2] - cz) / a);
    const t = Math.min(1, Math.max(0, (e - 0.15) / 0.85));
    return 0.32 + 0.68 * t * t * (3 - 2 * t);
  };
}

// Sides around a tube of radius r.
export function sidesFor(r, minSides = 3) { return Math.max(minSides, Math.min(14, Math.round(4 + r * 40))); }

// A tube along nodes [{p, r, flex}], parallel-transported frames, bark u around (repeats by
// girth) and v along (metres / vScale). opts: { material(i) -> name, sides, phase, ao(p), uTile, vTile, flare }
export function addTube(B, nodes, opts) {
  const n = nodes.length;
  if (n < 2) return;
  const sides = opts.sides ?? sidesFor(nodes[0].r);
  const uTile = opts.uTile ?? 0.6, vTile = opts.vTile ?? 1.2;
  const uRep = Math.max(1, Math.round((2 * Math.PI * nodes[0].r) / uTile));
  // frames
  const D = [];
  for (let i = 0; i < n; i++) {
    const a = nodes[Math.max(0, i - 1)].p, b = nodes[Math.min(n - 1, i + 1)].p;
    D.push(norm(sub(b, a)));
  }
  let U = perp(D[0]);
  const frames = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) { U = sub(U, scale(D[i], dot(U, D[i]))); U = len(U) > 1e-5 ? norm(U) : perp(D[i]); }
    frames.push([U, cross(D[i], U)]);
  }
  let vAcc = 0;
  let prevRing = null, prevMat = null;
  for (let i = 0; i < n; i++) {
    if (i > 0) vAcc += len(sub(nodes[i].p, nodes[i - 1].p)) / vTile;
    const mat = opts.material ? opts.material(Math.max(0, i - 1)) : 'bark';
    const G = B.group(mat);
    const [Ui, Vi] = frames[i], q = nodes[i];
    const r = q.r * (opts.flare && i === 0 ? 1.35 : 1);
    const ao = opts.ao ? opts.ao(q.p) : 1;
    const ring = [];
    for (let s = 0; s <= sides; s++) {
      const ang = (s / sides) * 2 * Math.PI, c = Math.cos(ang), sn = Math.sin(ang);
      const nn = [Ui[0] * c + Vi[0] * sn, Ui[1] * c + Vi[1] * sn, Ui[2] * c + Vi[2] * sn];
      const tt = [-Ui[0] * sn + Vi[0] * c, -Ui[1] * sn + Vi[1] * c, -Ui[2] * sn + Vi[2] * c];
      const p = [q.p[0] + nn[0] * r, q.p[1] + nn[1] * r, q.p[2] + nn[2] * r];
      ring.push(B.vert(G, p, nn, tt, (s / sides) * uRep, vAcc, ao, [q.flex, opts.phase ?? 0, 0, 0]));
    }
    // a material change starts a fresh strip: duplicate the previous ring into this group
    if (prevRing && prevMat !== mat) {
      const P = B.group(prevMat), dup = [];
      for (let s = 0; s <= sides; s++) {
        const k = prevRing[s];
        dup.push(B.vert(G, [P.pos[k * 3], P.pos[k * 3 + 1], P.pos[k * 3 + 2]], [P.nrm[k * 3], P.nrm[k * 3 + 1], P.nrm[k * 3 + 2]],
          [P.tan[k * 3], P.tan[k * 3 + 1], P.tan[k * 3 + 2]], P.uv[k * 2], P.uv[k * 2 + 1], P.ao[k], [P.wind[k * 4], P.wind[k * 4 + 1], 0, 0]));
      }
      prevRing = dup;
    }
    if (prevRing) {
      for (let s = 0; s < sides; s++) {
        const a = prevRing[s], b = prevRing[s + 1], c = ring[s], d = ring[s + 1];
        G.idx.push(a, b, c, b, d, c);
      }
    }
    prevRing = ring; prevMat = mat;
  }
  // close the tip with a small cone point
  const last = nodes[n - 1], G = B.group(prevMat), dl = D[n - 1];
  const tip = [last.p[0] + dl[0] * last.r, last.p[1] + dl[1] * last.r, last.p[2] + dl[2] * last.r];
  const ti = B.vert(G, tip, dl, frames[n - 1][0], 0.5 * uRep, vAcc + last.r / vTile, opts.ao ? opts.ao(tip) : 1, [last.flex, opts.phase ?? 0, 0, 0]);
  for (let s = 0; s < sides; s++) G.idx.push(prevRing[s], prevRing[s + 1], ti);
}

// One folded blade card: 3 x 2 vertices (left edge, midrib, right edge at stem and tip), creased
// along the midrib and curled at the tip. leaf = { p (stem point), axis, side, normal, len, width,
// petiole, flex, phase }, phase0 = its limb's phase.
export function addLeafCard(B, leaf, phase0, ao, material = 'leaf', fold = 0.22) {
  const G = B.group(material);
  const L = leaf.len + (leaf.petiole || 0), hw = leaf.width / 2;
  const { axis: A, side: S, normal: N } = leaf;
  const curl = (leaf.tint - 0.5) * 0.25 * L;
  const ids = [];
  for (let row = 0; row < 2; row++) {
    const t = row;
    for (let col = -1; col <= 1; col++) {
      const lift = (1 - col * col) * fold * hw * (row === 1 ? 0.6 : 1) * (leaf.petiole ? (row ? 1 : 0) : 1) + curl * t * t;
      const p = [
        leaf.p[0] + A[0] * L * t + S[0] * hw * col + N[0] * lift,
        leaf.p[1] + A[1] * L * t + S[1] * hw * col + N[1] * lift,
        leaf.p[2] + A[2] * L * t + S[2] * hw * col + N[2] * lift,
      ];
      const nn = norm([N[0] - S[0] * col * fold * 1.4, N[1] - S[1] * col * fold * 1.4, N[2] - S[2] * col * fold * 1.4]);
      ids.push(B.vert(G, p, nn, S, col * 0.5 + 0.5, t, ao(p), [leaf.flex, phase0, t, leaf.phase]));
    }
  }
  // rows: 0..2 at the stem, 3..5 at the tip; counter-clockwise seen from +normal
  G.idx.push(ids[0], ids[1], ids[3], ids[1], ids[4], ids[3], ids[1], ids[2], ids[4], ids[2], ids[5], ids[4]);
}

// A low-poly sphere (an icosahedron split once: 42 vertices, 80 triangles).
// stretch: { axis: unit vector, k } draws an ellipsoid k times as long along axis (a raspberry, a
// banana finger); its normals are the ellipsoid's.
export function addSphere(B, c, r, material, ao, wind, stretch = null) {
  const G = B.group(material);
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mid = new Map();
  const m = (a, b) => { const k = a < b ? a * 100 + b : b * 100 + a; if (!mid.has(k)) { V.push(norm(scale([V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]], 0.5))); mid.set(k, V.length - 1); } return mid.get(k); };
  const F2 = [];
  for (const [a, b, c2] of F) { const ab = m(a, b), bc = m(b, c2), ca = m(c2, a); F2.push([a, ab, ca], [b, bc, ab], [c2, ca, bc], [ab, bc, ca]); }
  F = F2;
  const base = [];
  for (const v of V) {
    let q = v, n = v;
    if (stretch) {
      const A = stretch.axis, d = v[0] * A[0] + v[1] * A[1] + v[2] * A[2];
      q = [v[0] + A[0] * d * (stretch.k - 1), v[1] + A[1] * d * (stretch.k - 1), v[2] + A[2] * d * (stretch.k - 1)];
      n = norm([v[0] + A[0] * d * (1 / stretch.k - 1), v[1] + A[1] * d * (1 / stretch.k - 1), v[2] + A[2] * d * (1 / stretch.k - 1)]);
    }
    const p = [c[0] + q[0] * r, c[1] + q[1] * r, c[2] + q[2] * r];
    base.push(B.vert(G, p, n, perp(n), Math.atan2(v[2], v[0]) / (2 * Math.PI) + 0.5, v[1] * 0.5 + 0.5, ao(p), wind));
  }
  for (const [a, b, c2] of F) G.idx.push(base[a], base[b], base[c2]);
}

// The full-detail mesh (LOD0) of a grown tree: every branch a tube, every leaf a folded card.
// opts.barkMaterial(branch, segIndex) -> 'bark' | 'bark2'
export function treeMesh(tree, opts = {}) {
  const B = new MeshBuilder();
  const ao = crownOcclusion(tree.leaves);
  const phaseOf = (b) => (b.order === 0 ? 0 : tree.branches[b.limb]?.phase ?? b.phase);
  for (const b of tree.branches) {
    if (opts.minRadius && b.nodes[0].r < opts.minRadius) continue;
    if (opts.maxOrder != null && b.order > opts.maxOrder) continue;
    addTube(B, b.nodes, {
      phase: phaseOf(b), ao, flare: b.order === 0 && b.parent < 0 && opts.flare !== false,
      sides: opts.sides ? opts.sides(b) : sidesFor(b.nodes[0].r, b.order >= 3 ? 3 : 4),
      material: opts.barkMaterial ? (i) => opts.barkMaterial(b, i) : () => 'bark',
    });
  }
  if (opts.leaves !== false) for (const l of tree.leaves) addLeafCard(B, l, phaseOf(tree.branches[l.branch]), ao, 'leaf', opts.fold ?? 0.22);
  for (const berry of tree.berries || []) addSphere(B, berry.p, berry.r, 'berry', ao, [berry.flex, phaseOf(tree.branches[berry.branch]), 0.4, berry.phase], berry.axis && berry.len !== 1 ? { axis: berry.axis, k: berry.len } : null);
  return B.build();
}
