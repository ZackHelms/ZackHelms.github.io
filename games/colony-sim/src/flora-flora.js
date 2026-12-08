/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/flora.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// flora.mjs - the front door: species name in, skeleton + meshes + maps + materials out.
//
//   import { makeTree } from './flora-flora.js';
//   const t = makeTree('oak', { height: 10, seed: 3 });
//   t.lod0                 // full mesh (lib/mesh.mjs format)
//   t.materials            // { bark, bark2, leaf, berry? } -> { albedo, normal, mat, twoSided, ... }
//
// Maps are cached per species and seed, so a forest of one species shares them.

import { GRASSES, SHRUBS, TREES } from './flora-species.js';
import { grassMesh, grassPatch } from './flora-grass.js';
import { growTree } from './flora-tree.js';
import { growPalm } from './flora-palm.js';
import { growShrub } from './flora-shrub.js';
import { growBanana } from './flora-banana.js';
import { treeMesh } from './flora-mesh.js';
import { barkMaps, leafMaps } from './flora-textures.js';

const mapCache = new Map();
const lin = (c) => c.map((v) => Math.pow(v / 255, 2.2));

// Which wood material a stretch of branch gets.
export function barkMaterialFor(S, tree) {
  const H = tree.height;
  if (S.name === 'palm') return (b) => (b.order === 0 ? 'bark' : 'bark2');
  if (S.name === 'pine') return (b, i) => (b.order === 0 && b.nodes[i].p[1] < H * S.kb.trunkFraction * 0.9 ? 'bark' : 'bark2');
  if (S.name === 'birch') return (b, i) => (b.order === 0 && b.nodes[i].p[1] < H * 0.1 ? 'bark' : 'bark2');
  return (b, i) => (b.nodes[i].r > 0.045 ? 'bark' : 'bark2');
}

export function speciesMaps(name, seed = 1) {
  const key = `${name}:${seed}`;
  if (mapCache.has(key)) return mapCache.get(key);
  const S = TREES[name], kb = S.kb;
  const shape = kb.leafShape === 'pinnate-frond' ? 'leaflet' : kb.leafShape;
  const leaf = leafMaps(shape, {
    color: kb.leafRGB, seed, petiole: shape === 'leaflet' || shape === 'needle-tuft' || shape === 'scale-spray' ? 0 : Math.min(0.4, (S.habit.petioleCm || 0) / ((S.habit.petioleCm || 0) + kb.leafCm)),
    roughness: name === 'birch' ? 0.42 : name === 'palm' ? 0.4 : 0.58, translucency: shape === 'needle-tuft' || shape === 'scale-spray' ? 0.25 : 0.6,
  });
  let bark, bark2;
  if (name === 'pine') {
    bark = barkMaps('plated-flaky', { dark: kb.barkDark, light: [140, 104, 80], seed });
    bark2 = barkMaps('smooth', { dark: [150, 84, 46], light: kb.barkLight, seed: seed + 1 });
  } else if (name === 'palm') {
    bark = barkMaps('ringed', { dark: kb.barkDark, light: kb.barkLight, seed });
    bark2 = barkMaps('smooth', { dark: [112, 120, 58], light: [176, 170, 96], seed: seed + 1 });
  } else if (name === 'birch') {
    bark = barkMaps('ridged', { dark: kb.barkDark, light: [120, 116, 108], seed });
    bark2 = barkMaps('papery-banded', { dark: kb.barkDark, light: kb.barkLight, seed: seed + 1 });
  } else {
    bark = barkMaps(kb.barkStyle, { dark: kb.barkDark, light: kb.barkLight, seed });
    bark2 = barkMaps('smooth', { dark: kb.barkDark, light: kb.barkLight.map((c, k) => (c + kb.barkDark[k]) / 2 + 12), seed: seed + 1 });
  }
  const under = lin(S.underRGB || kb.leafRGB), top = lin(kb.leafRGB);
  const m = {
    bark: { ...bark, kind: 1 },
    bark2: { ...bark2, kind: 1 },
    leaf: { ...leaf, twoSided: true, alphaTest: 0.5, kind: 2, backTint: under.map((u, k) => Math.min(2, u / Math.max(1e-3, top[k]))) },
  };
  if (name === 'palm') m.berry = { color: lin([96, 92, 40]), roughness: 0.5, kind: 1 };
  mapCache.set(key, m);
  return m;
}

export function shrubMaps(name, seed = 1) {
  const key = `shrub:${name}:${seed}`;
  if (mapCache.has(key)) return mapCache.get(key);
  const S = SHRUBS[name], kb = S.kb;
  const leaf = leafMaps(kb.leafShape, { color: kb.leafRGB, seed, petiole: S.habit.petioleCm ? S.habit.petioleCm / (S.habit.petioleCm + kb.leafCm) : 0, roughness: 0.6, translucency: 0.55 });
  const under = lin(S.underRGB), top = lin(kb.leafRGB);
  const m = {
    bark: { ...barkMaps('smooth', { dark: kb.stemDark, light: kb.stemLight, seed, w: 128, h: 256 }), kind: 1 },
    leaf: { ...leaf, twoSided: true, alphaTest: 0.5, kind: 2, backTint: under.map((u, k) => Math.min(2, u / Math.max(1e-3, top[k]))) },
    berry: { color: lin(kb.fruitRGB), roughness: 0.18, translucency: 0.8, kind: 4 },
  };
  mapCache.set(key, m);
  return m;
}

export function grassMaps(name = 'meadow', seed = 1) {
  const key = `grass:${name}:${seed}`;
  if (mapCache.has(key)) return mapCache.get(key);
  const kb = GRASSES[name].kb;
  const blade = leafMaps('grass', { color: kb.baseRGB, tip: kb.tipRGB, seed, roughness: 0.55, translucency: 0.6 });
  const m = { grass: { ...blade, twoSided: true, alphaTest: 0.35, kind: 2, backTint: [1.05, 1.05, 0.9] } };
  mapCache.set(key, m);
  return m;
}

// A grass patch with its CPU mesh at wind state W (null = still).
export function makeGrass(name = 'meadow', opts = {}) {
  const patch = grassPatch(name, opts);
  return { patch, lod0: grassMesh(patch, opts.wind ?? null, GRASSES[name].habit.segs, opts.origin), materials: grassMaps(name, opts.mapSeed ?? 1) };
}

// opts.fruit: the share of the berries still on the bush, 0..1 (default 1). The last berry of each
// strig goes first, as picking takes them, so a host can show a bush being stripped.
export function makeShrub(name = 'currant', opts = {}) {
  const grown = SHRUBS[name]?.form === 'banana' ? growBanana(opts) : growShrub(name, opts);
  const keep = Math.round(grown.berries.length * Math.max(0, Math.min(1, opts.fruit ?? 1)));
  const sh = keep === grown.berries.length ? grown : { ...grown, berries: grown.berries.slice(0, keep), info: { ...grown.info, berryCount: keep } };
  const barkMaterial = () => 'bark';
  const sides = SHRUBS[name]?.form === 'banana' ? (b) => (b.order === 0 ? 10 : 4) : (b) => (b.order >= 2 ? 3 : 5);
  return { ...sh, lod0: treeMesh(sh, { flare: false, barkMaterial, sides, fold: SHRUBS[name]?.form === 'banana' ? 0.05 : undefined }), barkMaterial, materials: shrubMaps(name, opts.mapSeed ?? 1), lod: SHRUBS[name]?.habit?.lod };
}

export function makeTree(name, opts = {}) {
  const S = TREES[name];
  const tree = name === 'palm' ? growPalm(opts) : growTree(name, opts);
  const barkMaterial = barkMaterialFor(S, tree);
  const lod0 = treeMesh(tree, { barkMaterial });
  return { ...tree, lod0, barkMaterial, materials: speciesMaps(name, opts.mapSeed ?? 1) };
}

// Cutting limbs off a grown tree (a woodcutter in a game, a pruning saw): its order-1 limbs, lowest
// first, and the tree with some of them gone or with only them left. A limb is an order-1 branch with
// everything that grows from it (branch.limb), its leaves and its berries. Coordinates stay in the
// tree's own frame, so a host can draw the cut limbs falling from where they grew.
//
//   const limbs = limbsOf(tree);                                  // [{ id, base, r, low }, ...]
//   const bare = pruneTree(tree, { cut: [limbs[0].id] });         // the tree without its lowest limb
//   const fallen = pruneTree(tree, { only: [limbs[0].id] });      // that limb alone
//   bare.lod0 = treeMesh(bare, { barkMaterial: tree.barkMaterial });
//
// The result has its branches renumbered (id, parent, limb) and its leaves' and berries' branch
// indices with them, so every part of the kit (meshes, LOD, impostors) reads it as a grown tree.
export function limbsOf(tree) {
  return tree.branches.filter((b) => b.order === 1)
    .map((b) => ({ id: b.id, base: b.nodes[0].p.slice(), r: b.nodes[0].r, low: Math.min(...b.nodes.map((q) => q.p[1])) }))
    .sort((a, b) => a.base[1] - b.base[1] || a.id - b.id);
}
export function pruneTree(tree, { cut = null, only = null } = {}) {
  const gone = new Set(cut || []), keep = only ? new Set(only) : null;
  const inLimb = (b) => b.order >= 1 && b.limb >= 0;
  const kept = tree.branches.filter((b) => (keep ? inLimb(b) && keep.has(b.limb) : !(inLimb(b) && gone.has(b.limb))));
  const map = new Map(kept.map((b, i) => [b.id, i]));
  const re = (id) => (map.has(id) ? map.get(id) : -1);
  const branches = kept.map((b) => ({ ...b, id: map.get(b.id), parent: re(b.parent), limb: b.order >= 1 ? re(b.limb) : b.limb }));
  const leaves = (tree.leaves || []).filter((l) => map.has(l.branch)).map((l) => ({ ...l, branch: map.get(l.branch) }));
  const out = { ...tree, branches, leaves };
  if (tree.berries) out.berries = tree.berries.filter((q) => map.has(q.branch)).map((q) => ({ ...q, branch: map.get(q.branch) }));
  if (tree.info) out.info = { ...tree.info, branchCount: branches.length, leafCount: leaves.length, ...(tree.berries ? { berryCount: out.berries.length } : {}) };
  delete out.lod0;
  return out;
}
