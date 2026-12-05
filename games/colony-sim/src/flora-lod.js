/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/lod.mjs at commit 0e566e3 (the zmh-flora foliage kit, skill zmh-flora:foliage).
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

// LOD2 mesh and its clump atlas. opts: { clusters, variants, cell, barkMaterial }.
export function lod2(tree, materials, opts = {}) {
  const leaves = tree.leaves;
  const k = opts.clusters ?? Math.max(24, Math.min(320, Math.round(leaves.length / 120)));
  const groups = clusterLeaves(leaves, k);
  let crownC = [0, 0, 0];
  for (const l of leaves) crownC = add(crownC, l.p);
  crownC = scale(crownC, 1 / Math.max(1, leaves.length));
  // the clump sprites: render a few typical clusters' own leaves, seen down their card normal
  const V = opts.variants ?? 4, sorted = [...groups].sort((a, b) => a.members.length - b.members.length);
  const picks = [];
  for (let v = 0; v < V; v++) picks.push(sorted[Math.floor(((v + 0.5) / V) * 0.6 * sorted.length + 0.3 * sorted.length)]);
  const leafOnly = { leaf: materials.leaf };
  const cells = picks.map((g) => {
    const B = new MeshBuilder(), ao = crownOcclusion(leaves);
    for (const l of g.members) addLeafCard(B, l, 0, ao, 'leaf', 0.22);
    const mesh = B.build(), F = cardFrame(g, crownC);
    const ext = g.r * 1.6 + 0.05;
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
    const F = cardFrame(g, crownC), half = g.r * 1.6 + 0.05, v = gi % V;
    const u0 = v / V, u1 = (v + 1) / V;
    const ph = phaseOf(tree.branches[g.members[0].branch]);
    // card 1 faces out; card 2 stands across it, turned about the card's own up axis
    const n2 = norm(cross(F.b, F.n)), frames = [[F.t, F.b, F.n], [scale(F.n, -1), F.b, n2]];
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
export function makeLods(plant, opts = {}) {
  opts = { ...opts, barkMaterial: opts.barkMaterial ?? plant.barkMaterial };
  const lod1 = lod1Mesh(plant, { barkMaterial: opts.barkMaterial, keep: opts.keep });
  const l2 = lod2(plant, plant.materials, { barkMaterial: opts.barkMaterial, clusters: opts.clusters });
  const imp = bakeImpostor(lod1, plant.materials, { cell: opts.impostorCell ?? 128 });
  return {
    lod0: plant.lod0, lod1, lod2: l2.mesh, lod2Materials: l2.materials, clumpAtlas: l2.atlas,
    impostor: imp, distances: lodFor(plant.info.height, opts.preset),
    triangles: [plant.lod0.triangleCount, lod1.triangleCount, l2.mesh.triangleCount, 2],
  };
}
