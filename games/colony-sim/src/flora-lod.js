/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/lod.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// lod.mjs - a plant's level-of-detail ladder, from one grown skeleton.
//
//   LOD0  every branch a tube, every leaf a card (lib/mesh.mjs treeMesh)            near
//   LOD1  the twigs dropped, tubes thinner in sides, one leaf kept in `keep` and   mid
//         grown by sqrt(keep) so the crown keeps its leaf area and its outline
//   LOD2  trunk and limbs, and the leaves gathered into clusters, each a pair of  far
//         crossed cards wearing a clump sprite baked from real clusters of leaves
//   LOD3  an impostor: one camera-facing quad, its picture from an atlas of views   very far
//         (lib/bake.mjs bakeImpostor)
// The hand-off between levels is a dither crossfade in the host's shader (lib/shaders.mjs); the
// distances are the host's call (lodFor() gives defaults by the plant's height).

import { MeshBuilder, addLeafCard, addTube, crownOcclusion, treeMesh } from './flora-mesh.js';
import { bakeImpostor, bakeView, packAtlas } from './flora-bake.js';
import { hash32 } from './flora-rng.js';
import { add, cross, norm, scale, sub } from './flora-vec.js';

// LOD1: thin twigs and shoots gone, fewer sides, a share of the leaves kept and enlarged.
export function lod1Mesh(tree, opts = {}) {
  const keep = opts.keep ?? 6, g = Math.sqrt(keep);
  const leaves = [];
  tree.leaves.forEach((l, i) => {
    if (hash32(tree.seed ?? 1, i, 'lod1') % keep !== 0) return;
    leaves.push({ ...l, len: l.len * g, width: l.width * g, petiole: (l.petiole || 0) * g });
  });
  return treeMesh({ ...tree, leaves }, {
    barkMaterial: opts.barkMaterial, minRadius: opts.minRadius ?? 0.012, fold: 0.12,
    sides: (b) => (b.order === 0 ? 6 : b.order === 1 ? 4 : 3),
  });
}

// k-means on the leaves' stem points (deterministic seeding along the list).
export function clusterLeaves(leaves, k, iters = 8) {
  k = Math.max(1, Math.min(k, leaves.length));
  const C = [];
  for (let i = 0; i < k; i++) C.push(leaves[Math.floor(((i + 0.5) / k) * leaves.length)].p.slice());
  const of = new Int32Array(leaves.length);
  for (let it = 0; it < iters; it++) {
    const S = C.map(() => [0, 0, 0, 0]);
    leaves.forEach((l, i) => {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) { const d = (l.p[0] - C[c][0]) ** 2 + (l.p[1] - C[c][1]) ** 2 + (l.p[2] - C[c][2]) ** 2; if (d < bd) { bd = d; best = c; } }
      of[i] = best; S[best][0] += l.p[0]; S[best][1] += l.p[1]; S[best][2] += l.p[2]; S[best][3]++;
    });
    S.forEach((s, c) => { if (s[3]) C[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const groups = C.map((c) => ({ c, members: [] }));
  leaves.forEach((l, i) => groups[of[i]].members.push(l));
  return groupStats(groups);
}

// The leaves gathered by the branch they grow on: for a plant whose leaf is one blade cut into strips
// (the banana), a group is a whole blade.
export function leavesByBranch(leaves) {
  const by = new Map();
  for (const l of leaves) { if (!by.has(l.branch)) by.set(l.branch, []); by.get(l.branch).push(l); }
  return groupStats([...by.values()].map((members) => {
    let c = [0, 0, 0];
    for (const l of members) c = add(c, l.p);
    return { c: scale(c, 1 / members.length), members };
  }));
}

// Each group's spread (RMS distance of its leaves from its centre) and mean flex.
function groupStats(groups) {
  for (const g of groups) {
    let r2 = 0, fx = 0, fz = 0;
    for (const l of g.members) {
      r2 += (l.p[0] - g.c[0]) ** 2 + (l.p[1] - g.c[1]) ** 2 + (l.p[2] - g.c[2]) ** 2;
      fx += l.flex; fz += l.phase;
    }
    const n = Math.max(1, g.members.length);
    g.r = Math.sqrt(r2 / n); g.flex = fx / n;
  }
  return groups.filter((g) => g.members.length);
}

// A card frame for a cluster: its normal points out of the crown (and a little up).
function cardFrame(g, crownC) {
  const n = norm(add(sub(g.c, crownC), [0, 0.35 * Math.max(0.2, g.r), 0]));
  let t = cross([0, 1, 0], n);
  t = Math.hypot(...t) < 1e-3 ? [1, 0, 0] : norm(t);
  return { t, b: cross(n, t), n };
}

// A card frame for a whole blade (clusterBy 'branch'): in the blade's own plane, its normal the mean
// of its strips' normals, its t along the midrib, and a half-size that takes in every strip. Seen
// out of the crown, a blade that hangs is edge-on and bakes to a sliver. Null if the strips
// cancel out (a blade folded flat on itself), and the crown frame serves.
function bladeFrame(g) {
  let n = [0, 0, 0];
  for (const l of g.members) n = add(n, l.normal);
  if (Math.hypot(...n) < 1e-3 * g.members.length) return null;
  n = norm(n);
  const ps = g.members.map((l) => l.p).sort((a, b) => a[1] - b[1]);
  let d = sub(ps[ps.length - 1], ps[0]);
  d = sub(d, scale(n, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]));
  const t = Math.hypot(...d) < 1e-4 ? norm(cross([0, 1, 0], n)) : norm(d);
  let half = 0.05;
  for (const l of g.members) half = Math.max(half, Math.hypot(...sub(l.p, g.c)) + l.len);
  return { t, b: cross(n, t), n, half };
}

// LOD2 mesh and its clump atlas. opts: { clusters, variants, cell, barkMaterial, clusterBy }:
// clusterBy 'branch' gathers the leaves by the branch they grow on, one sprite a group.
export function lod2(tree, materials, opts = {}) {
  const leaves = tree.leaves, byBranch = opts.clusterBy === 'branch';
  const k = opts.clusters ?? Math.max(24, Math.min(320, Math.round(leaves.length / 120)));
  const groups = byBranch ? leavesByBranch(leaves) : clusterLeaves(leaves, k);
  let crownC = [0, 0, 0];
  for (const l of leaves) crownC = add(crownC, l.p);
  crownC = scale(crownC, 1 / Math.max(1, leaves.length));
  const frameOf = (g) => (byBranch && bladeFrame(g)) || { ...cardFrame(g, crownC), half: g.r * 1.6 + 0.05 };
  // the clump sprites: render a few typical clusters' own leaves, seen down their card normal
  const V = opts.variants ?? (byBranch ? groups.length : 4), sorted = [...groups].sort((a, b) => a.members.length - b.members.length);
  const picks = [];
  if (byBranch && V === groups.length) picks.push(...groups);   // each group its own sprite
  else for (let v = 0; v < V; v++) picks.push(sorted[Math.floor(((v + 0.5) / V) * 0.6 * sorted.length + 0.3 * sorted.length)]);
  const leafOnly = { leaf: materials.leaf };
  const cells = picks.map((g) => {
    const B = new MeshBuilder(), ao = crownOcclusion(leaves);
    for (const l of g.members) addLeafCard(B, l, 0, ao, 'leaf', 0.22);
    const mesh = B.build(), F = frameOf(g);
    const ext = F.half;
    return bakeView([{ mesh, materials: leafOnly }], { center: g.c, dir: scale(F.n, -1), up: F.b, extent: ext }, opts.cell ?? 96, F, 2);
  });
  const atlas = packAtlas(cells, V);
  // the mesh: trunk and limbs, then two crossed cards a cluster
  const B = new MeshBuilder(), ao = crownOcclusion(leaves);
  const phaseOf = (b) => (b.order === 0 ? 0 : tree.branches[b.limb]?.phase ?? b.phase);
  for (const b of tree.branches) {
    if (b.order > (opts.maxOrder ?? 2) || b.nodes[0].r < (opts.minRadius ?? 0.03)) continue;
    addTube(B, b.nodes, { phase: phaseOf(b), ao, flare: b.order === 0 && b.parent < 0, sides: b.order === 0 ? 6 : 4,
      material: opts.barkMaterial ? (i) => opts.barkMaterial(b, i) : () => 'bark' });
  }
  const G = B.group('card');
  groups.forEach((g, gi) => {
    const F = frameOf(g), half = F.half, v = gi % V;
    const u0 = v / V, u1 = (v + 1) / V;
    const ph = phaseOf(tree.branches[g.members[0].branch]);
    // card 1 faces out; card 2 stands across it, turned about the card's own up axis
    // (a blade is one card: a crossed second card is for a round clump, and on a blade it draws an X)
    const n2 = norm(cross(F.b, F.n)), frames = byBranch ? [[F.t, F.b, F.n]] : [[F.t, F.b, F.n], [scale(F.n, -1), F.b, n2]];
    for (const [T, Bv, N] of frames) {
      const ids = [];
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = add(g.c, add(scale(T, su * half), scale(Bv, sv * half)));
        // the sprite was baked looking down -n with up = b: texel x runs along t, y down along -b
        ids.push(B.vert(G, p, N, T, su > 0 ? u1 : u0, sv > 0 ? 0 : 1, ao(p), [g.flex, ph, 0.15, gi * 0.37]));
      }
      G.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
  });
  const mesh = B.build(['bark', 'bark2', 'card', 'berry']);
  return {
    mesh, clusters: groups.length,
    materials: { ...materials, card: { albedo: atlas.albedo, normal: atlas.normal, mat: atlas.mat, twoSided: true, alphaTest: 0.45, kind: 2, backTint: materials.leaf.backTint } },
    atlas,
  };
}

// Default switch distances (metres from the camera) by plant height: LOD0 below near, LOD1 below
// mid, LOD2 below far, LOD3 beyond. Desktop-first; a host's low preset scales them down.
export function lodFor(height, preset = 'high') {
  const k = preset === 'low' ? 0.45 : preset === 'medium' ? 0.7 : 1;
  return { near: height * 2.5 * k, mid: height * 6 * k, far: height * 14 * k, fade: height * 0.4 };
}

// The whole ladder for a grown plant (lib/flora.mjs makeTree / makeShrub output).
// A plant may carry its own LOD wishes (plant.lod, from its species' habit: { keep, clusterBy });
// opts win over them.
export function makeLods(plant, opts = {}) {
  opts = { ...opts, barkMaterial: opts.barkMaterial ?? plant.barkMaterial };
  const keep = opts.keep ?? plant.lod?.keep, clusterBy = opts.clusterBy ?? plant.lod?.clusterBy;
  const lod1 = lod1Mesh(plant, { barkMaterial: opts.barkMaterial, keep });
  const l2 = lod2(plant, plant.materials, { barkMaterial: opts.barkMaterial, clusters: opts.clusters, clusterBy });
  const imp = bakeImpostor(lod1, plant.materials, { cell: opts.impostorCell ?? 128 });
  return {
    lod0: plant.lod0, lod1, lod2: l2.mesh, lod2Materials: l2.materials, clumpAtlas: l2.atlas,
    impostor: imp, distances: lodFor(plant.info.height, opts.preset),
    triangles: [plant.lod0.triangleCount, lod1.triangleCount, l2.mesh.triangleCount, 2],
  };
}
