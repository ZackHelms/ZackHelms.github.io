// trees.js — a tree as wood (CD, 2026-12-05): "One single tree should produce a realistic number of
// logs based on its size ... chop that one tree down and then cut it into pieces over time". The
// pieces come from the very skeleton the page draws the tree from (zmh-flora's, vendored), grown once
// per kind and variant and scaled to the tree, so what a tree yields is what it looks like: its trunk
// and every limb thick enough to keep, cut from the butt into whole feet, 8 ft wherever the wood
// allows, each piece classed by its small end (materials.js). DOM-free and deterministic; nothing
// here is saved (the save keeps which tree fell which way and which pieces are gone).
import { deckAt } from './boat.js';
import { growTree } from './flora-tree.js';
import { growPalm } from './flora-palm.js';
import { limbsOf } from './flora-flora.js';
import { FLORA_JOBS } from './flora-host.js';
import { FT, MAX_FT, classOf, logKey, logR, LOGS } from './materials.js';
import { heightAt, ledgeAt } from './island-terrain.js';
import { deckTop } from './pier.js';

export const STUMP_H = 0.4;
// The shortest piece worth carrying home (assumed): a stick under 4 ft and a log under 2 ft are brush
const MIN_FT = { L: 2, M: 2, S: 2, K: 4 };            // the felling cut, above the ground (assumed)
const SINK = 0.12;                     // render.js plants a tree this far into the ground

// The variants the page grows (flora-host.js FLORA_JOBS): tree t is drawn as variant t.id % n.
const JOBS = {};
for (const j of FLORA_JOBS) if (j.kind === 'tree') (JOBS[j.key] ??= [])[j.variant] = j;
export const treeVariant = (t) => t.id % JOBS[t.kind].length;
// The yaw render.js gives tree t (the flora shader's R: x' = c x + s z, z' = -s x + c z)
export const treeYaw = (t) => ((t.id * 2654435761 % 1000) / 1000) * 6.2832;

// One skeleton per kind and variant: the branches thick enough at the base to yield a stick at the
// smallest scale a tree is drawn at (0.6 x), as polylines of { p, r }, and the grown height.
const SKEL = new Map();
function skeleton(kind, v) {
  const key = kind + v;
  if (SKEL.has(key)) return SKEL.get(key);
  const j = JOBS[kind][v];
  const plant = kind === 'palm' ? growPalm(j.opts) : growTree(j.species, j.opts);
  let h = 0; for (const b of plant.branches) for (const q of b.nodes) h = Math.max(h, q.p[1]);
  const keep = kind === 'palm' ? plant.branches.slice(0, 1) : plant.branches.filter((b) => !b.shoot && b.nodes[0].r * 2 * 0.6 >= LOGS.K.min * 0.5);
  // limbs: the order-1 limbs lowest first (flora's own order, the one the page prunes them in)
  const sk = { height: plant.info ? plant.info.height || h : h, branches: keep.map((b) => ({ order: b.order, id: b.id, limb: b.order >= 1 ? b.limb : -1, nodes: b.nodes.map((q) => ({ p: q.p.slice(), r: q.r })) })), limbs: kind === 'palm' ? [] : limbsOf(plant) };
  SKEL.set(key, sk);
  return sk;
}

// How long one cut takes with a sharp axe, in game minutes, by the diameter at the cut (assumed: a
// 30 cm cut about 10 minutes, rising with the area of the cut).
export const cutMins = (dia) => 0.3 + 10 * (dia / 0.3) ** 2;

// A standing tree's pieces, in the order they come off it once it is down: the crown's small limbs
// first, from their tips, the trunk last (limbing, then bucking). Each { key, a, b, dia, mins }: a the
// end toward the trunk (where it is cut), b the far end, both in the tree's standing frame (world
// x, z; y above the stump's foot), dia the diameter at the cut.
const CUTS = new Map();
export function treePieces(isl, t) {
  const ck = isl.seed + ':' + t.id;
  if (CUTS.has(ck)) return CUTS.get(ck);
  const sk = skeleton(t.kind, treeVariant(t)), k = t.h / sk.height, yaw = treeYaw(t), c = Math.cos(yaw), s = Math.sin(yaw);
  const toW = (p) => [t.x + (c * p[0] + s * p[2]) * k, p[1] * k - SINK, t.z + (-s * p[0] + c * p[2]) * k];
  const out = [];
  sk.branches.forEach((b, bi) => {
    const N = b.nodes, S = [0];
    for (let i = 1; i < N.length; i++) { const a = N[i - 1].p, q = N[i].p; S.push(S[i - 1] + Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) * k); }
    const at = (d) => {
      let i = 1; while (i < N.length - 1 && S[i] < d) i++;
      const f = Math.min(1, Math.max(0, (d - S[i - 1]) / Math.max(1e-9, S[i] - S[i - 1]))), a = N[i - 1], q = N[i];
      return { p: [a.p[0] + (q.p[0] - a.p[0]) * f, a.p[1] + (q.p[1] - a.p[1]) * f, a.p[2] + (q.p[2] - a.p[2]) * f], r: (a.r + (q.r - a.r) * f) * k };
    };
    const L = S[S.length - 1];
    let d = b.order === 0 ? (STUMP_H + SINK) : 0;
    const mine = [];
    while (L - d >= FT - 1e-6) {
      // the longest whole-foot piece (8 ft at most) whose small end still makes a class
      let ft = Math.min(MAX_FT, Math.floor((L - d) / FT + 1e-6)), cls = null;
      for (; ft >= 1; ft--) { cls = classOf(at(d + ft * FT).r * 2); if (cls) break; }
      if (!cls || ft < MIN_FT[cls]) break;   // what is left is brush, left where it lies
      const A = at(d), B = at(d + ft * FT);
      mine.push({ key: logKey(cls, ft), a: toW(A.p), b: toW(B.p), dia: A.r * 2, mins: cutMins(A.r * 2), order: b.order, bi, limb: b.limb, root: d === 0 });
      d += ft * FT;
    }
    out.push(...mine.reverse());   // from the tip toward the trunk
  });
  out.sort((x, y) => y.order - x.order || (x.order === 0 ? 0 : x.bi - y.bi));
  const res = { pieces: out, baseDia: out.length ? out[out.length - 1].dia : 0.2, fellMins: 2 * cutMins(sk.branches[0].nodes[0].r * 2 * k) };
  CUTS.set(ck, res);
  return res;
}
// What a tree would yield, as { key: count }
export function treeYield(isl, t) { const m = {}; for (const p of treePieces(isl, t).pieces) m[p.key] = (m[p.key] || 0) + 1; return m; }

// The pieces of a felled tree as they lie: the tree turned about its stump so its top lies `dir`
// (radians, world x toward z) from the stump. The trunk lies on the ground; limbs that pointed the way
// it fell are pressed flat, the ones on its far side stick up. World coords; y is height.
export function fallenPieces(isl, t, dir) {
  const P = treePieces(isl, t), dx = Math.cos(dir), dz = Math.sin(dir);
  const g0 = heightAt(isl, t.x, t.z);
  const fall = (p, r) => {
    const rx = p[0] - t.x, ry = p[1] - STUMP_H, rz = p[2] - t.z;
    const hd = rx * dx + rz * dz, px = rx - dx * hd, pz = rz - dz * hd;
    const x = t.x + px + dx * ry, z = t.z + pz + dz * ry;
    const up = Math.max(0, -hd) * 0.8;   // a limb from the far side, sticking up (a little sag)
    return [x, Math.max(g0, heightAt(isl, x, z)) + r + up, z];
  };
  return P.pieces.map((p, i) => { const r = logR(p.key); return { i, key: p.key, a: fall(p.a, r), b: fall(p.b, r), r, mins: p.mins }; });
}

// What a walker stands on (CD, 2026-12-05: "settlers should have to climb over or under branches"):
// the ground, or the top of a fallen log lying there. sim.js hands over the pieces still lying
// (setFallen, from updateObstacles) and the gait plants its feet and carries its hips on surfaceAt,
// so a settler steps up onto a trunk and down off it. A limb held up more than STEP_UP clear of the
// ground is walked under (no duck pose yet). Not saved: rebuilt from the save's fallen trees.
const SURF = new Map(), SC = 2, STEP_UP = 0.75;
const cellKey = (x, z) => Math.floor(x / SC) + ',' + Math.floor(z / SC);
export function setFallen(pieces) {
  SURF.clear();
  for (const p of pieces) {
    const L = Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]), n = Math.max(1, Math.ceil(L / SC) * 2);
    const seen = new Set();
    for (let i = 0; i <= n; i++) {
      const x = p.a[0] + (p.b[0] - p.a[0]) * i / n, z = p.a[2] + (p.b[2] - p.a[2]) * i / n;
      for (const dx of [-p.r, p.r]) for (const dz of [-p.r, p.r]) {
        const k = cellKey(x + dx, z + dz); if (seen.has(k)) continue; seen.add(k);
        (SURF.get(k) || SURF.set(k, []).get(k)).push(p);
      }
    }
  }
}
// The rowboat while it is in (sim.js setDeck, from its pose each tick; null when it has gone): inside
// its hull a walker stands on its floor, its thwarts and the top of its stem (boat.js deckAt).
let DECK = null;
export function setDeck(P) { DECK = P; }
// The piers' decks as far as their planks are laid (sim.js updatePiers, whenever that changes, and
// after a load or a new game: one set a page): [{ P (the site's plan), end }]
let PIERS = [];
export function setPiers(list) { PIERS = list; }
export function pierDeckAt(x, z) { for (const d of PIERS) { const y = deckTop(d.P, d.end, x, z); if (y != null) return y; } return null; }
// The ground a figure at work stands on: a pier's deck, or the island's ground (or the sea floor)
export const workGround = (isl, x, z) => pierDeckAt(x, z) ?? heightAt(isl, x, z);
// A rock ledge's flat top counts too (the island kit's version 2): a walker on one stands on it.
export function surfaceAt(isl, x, z) {
  if (DECK) { const d = deckAt(DECK, x, z); if (d != null) return d; }
  const pd = pierDeckAt(x, z); if (pd != null) return pd;
  const Lg = ledgeAt(isl, x, z), g = Lg ? Math.max(Lg.top, heightAt(isl, x, z)) : heightAt(isl, x, z), list = SURF.get(cellKey(x, z));
  if (!list) return g;
  let top = g;
  for (const p of list) {
    const ax = p.a[0], az = p.a[2], dx = p.b[0] - ax, dz = p.b[2] - az, L2 = dx * dx + dz * dz || 1e-9;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const ex = ax + dx * u - x, ez = az + dz * u - z, d2 = ex * ex + ez * ez;
    if (d2 >= p.r * p.r) continue;
    const y = p.a[1] + (p.b[1] - p.a[1]) * u + Math.sqrt(p.r * p.r - d2);   // the log's upper surface here
    if (y - g < STEP_UP && y > top) top = y;
  }
  return top;
}

// Limbs cut off a standing tree (CD, 2026-12-06: "cut branches off of a tree as long as they are in
// reach ... chop one low-hanging branch off the tree and then cut it into smaller pieces"). A limb
// is in reach if its cut, where it leaves the trunk, is at most REACH above the tree's foot (assumed:
// an axe swung from the ground). Only limbs that yield wood count. They come off lowest first, the
// order the page's pruned trees are grown in (flora-host.js), so how many are off says which.
// Oaks' scaffold limbs start under a metre; pines and palms carry nothing in reach and are felled.
export const REACH = 2.0;
const LIMBS = new Map();
export function treeLimbs(isl, t) {
  const ck = isl.seed + ':' + t.id;
  if (LIMBS.has(ck)) return LIMBS.get(ck);
  const sk = skeleton(t.kind, treeVariant(t)), k = t.h / sk.height, yaw = treeYaw(t), c = Math.cos(yaw), s = Math.sin(yaw);
  const toW = (p) => [t.x + (c * p[0] + s * p[2]) * k, p[1] * k - SINK, t.z + (-s * p[0] + c * p[2]) * k];
  const P = treePieces(isl, t).pieces, out = [];
  sk.limbs.forEach((L, n) => {
    const cut = toW(L.base);
    if (cut[1] > REACH) return;
    const pieces = []; P.forEach((p, i) => { if (p.order >= 1 && p.limb === L.id) pieces.push(i); });
    if (!pieces.length) return;
    out.push({ n, id: L.id, cut, dia: L.r * 2 * k, mins: cutMins(L.r * 2 * k), low: L.low * k - SINK, pieces });
  });
  // only a run from the lowest: a limb above one that yields nothing still waits its turn
  const res = out.filter((L, j) => L.n === j);
  LIMBS.set(ck, res);
  return res;
}
// The pieces of reachable limb j once it is down: it drops straight from where it grew, pushed out
// from the trunk, and lies on the ground, its higher wood heaped a little on its lower. Each
// { i, key, a, b, r, mins }: i the piece's index in treePieces; mins the cut that frees it on the
// ground (the cut that took the limb off the trunk already freed its butt end).
const LYING = new Map();
// The pieces the cut off the trunk frees by itself: a limb that is one piece. Any other is cut up on
// the ground piece by piece, a stick too (CD, 2026-12-06: "cut it into smaller pieces, leaving all
// pieces on the ground"), however short its cut.
export const freedByCut = (pieces) => (pieces.length === 1 ? [pieces[0].i] : []);
export function limbPieces(isl, t, j) {
  const ck = isl.seed + ':' + t.id + ':' + j;
  if (LYING.has(ck)) return LYING.get(ck);
  const L = treeLimbs(isl, t)[j], P = treePieces(isl, t).pieces;
  if (!L) return [];
  const ox = L.cut[0] - t.x, oz = L.cut[2] - t.z, ol = Math.hypot(ox, oz) || 1, push = 0.35;
  const fall = (p, r) => {
    const x = p[0] + ox / ol * push, z = p[2] + oz / ol * push;
    return [x, heightAt(isl, x, z) + r + Math.min(0.45, Math.max(0, p[1] - L.cut[1]) * 0.12), z];
  };
  const res = L.pieces.map((i) => { const p = P[i], r = logR(p.key); return { i, key: p.key, a: fall(p.a, r), b: fall(p.b, r), r, mins: p.root && p.order === 1 ? 0.5 : p.mins }; });
  LYING.set(ck, res);
  return res;
}
