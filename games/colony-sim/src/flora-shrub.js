/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/shrub.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// shrub.mjs - grow a multi-stemmed shrub (red currant, raspberry, blueberry): a fan of stems from a crown at ground
// level, side shoots (spurs) along them, leaves, and hanging strigs of berries. Same skeleton shape
// as lib/tree.mjs; the stems are order 1 (on a short order-0 crown), spurs order 2, strig stalks
// order 3. Berries are returned as a list so a host can hide the eaten ones: strig by strig, the
// last berry of each first (shrub.berries is in that order: makeShrub's fruit option keeps the first share).
//
// From the knowledge base (templates/design/flora/shrubs/red-currant.md): height, spread, stem
// count and angle, droop, leaf shape and size, stem colours, fruit size, berries a strig, strig
// length, fruit colour.

import { SHRUBS } from './flora-species.js';
import { streams } from './flora-rng.js';
import { DEG, add, dirFromAngles, madd, norm, perp, rotate, scale, cross } from './flora-vec.js';
import { alongBranch, measure, placeLeaves } from './flora-tree.js';

export function growShrub(name = 'currant', opts = {}) {
  const S = SHRUBS[name];
  if (!S) throw new Error(`growShrub: unknown shrub '${name}'`);
  const kb = S.kb, hb = S.habit, seed = opts.seed ?? 1, H = opts.height ?? kb.height;
  const R = streams(seed)('shrub');
  const k = H / kb.height, crownR = (kb.spread * k) / 2;
  const branches = [{ id: 0, parent: -1, order: 0, limb: -1, phase: 0, attachT: 0, length: 0.02, nodes: [{ p: [0, -0.02, 0], r: 0.03, flex: 0 }, { p: [0, 0.0, 0], r: 0.03, flex: 0 }] }];
  const grow = (start, dir, L, r0, r1, order, parent, nseg, droop, wander, flex0, phase, limb) => {
    const nodes = [{ p: start, r: r0, flex: flex0 }];
    let p = start, d = norm(dir), dist = 0;
    for (let s = 1; s <= nseg; s++) {
      const t = s / nseg;
      d = norm(rotate(d, rotate(perp(d), d, R.range(0, 6.28)), R.bell() * wander));
      const side = cross(d, [0, 1, 0]);
      if (Math.hypot(...side) > 1e-4) d = norm(rotate(d, norm(side), droop * (Math.PI / 2) / nseg * (0.5 + t)));
      p = madd(p, d, L / nseg); dist += L / nseg;
      nodes.push({ p, r: r0 + (r1 - r0) * t, flex: flex0 + dist / crownR });
    }
    const id = branches.length;
    branches.push({ id, parent, order, limb: limb < 0 ? id : limb, phase, attachT: 0, length: L, nodes });
    return branches[id];
  };
  const stems = [];
  for (let i = 0; i < kb.stemCount; i++) {
    const az = i * 137.508 * DEG + R.range(-0.3, 0.3), off = R.range(0.02, 0.1) * k;
    const outer = (i % 3) / 2;                       // some stems upright, some splay
    const fromV = (kb.stemAngle * (0.5 + 0.9 * outer) + R.bell() * 6) * DEG;
    const L = (H / Math.cos(fromV * 0.7)) * R.range(0.75, 1.08);
    const st = grow([Math.cos(az) * off, 0, Math.sin(az) * off], dirFromAngles(fromV, az), L, 0.012 * k, 0.004, 1, 0, hb.segs[0], kb.droop * (0.6 + outer), 0.12, 0, R.range(0, 6.28), -1);
    stems.push(st);
    for (let j = 0; j < hb.sideShoots; j++) {
      const t = 0.3 + 0.62 * ((j + R.range(0.2, 0.8)) / hb.sideShoots);
      const a = alongBranch(st, t);
      const sd = rotate(perp(a.d), a.d, j * 2.6 + R.range(-0.4, 0.4));
      const d = norm(add(scale(a.d, 0.55), scale(sd, 0.85)));
      grow(madd(a.p, d, a.r * 0.4), d, L * R.range(0.18, 0.32), Math.max(0.0035, a.r * 0.5), 0.0025, 2, st.id, hb.segs[1], -0.2, 0.15, a.flex, st.phase + R.range(-0.3, 0.3), st.id);
    }
  }
  // strigs: short stalks hanging from spurs on the older wood under the leaves (a currant), or
  // nearer the shoot tips (habit.fruitAt, the span of the stem they hang from: a blueberry's
  // racemes, a raspberry's clusters)
  const berries = [];
  const nStrig = opts.strigs ?? hb.strigs, [t0, t1] = hb.fruitAt || [0.35, 0.7];
  for (let i = 0; i < nStrig; i++) {
    const st = stems[(i * 3 + 1) % stems.length], t = R.range(t0, t1), a = alongBranch(st, t);
    const out = norm([a.p[0] || 1e-6, 0, a.p[2]]);
    const n = kb.fruitsPerCluster;
    if (kb.fruit === 'aggregate') {
      // one fruit on each stalk, the stalks fanning out from a point and nodding, the fruit hanging
      // from its stalk's end along it (an ellipsoid habit.fruitLen times as long as it is wide)
      for (let b = 0; b < n; b++) {
        const sd = rotate(perp(a.d), a.d, b * 2.4 + R.range(-0.3, 0.3));
        const dir = norm(add(add(scale(out, 0.55), scale(sd, 0.6)), [0, -0.55 - 0.3 * (b / n), 0]));
        const L = (kb.clusterCm / 100) * R.range(0.25, 0.45);
        const sg = grow(madd(a.p, out, a.r), dir, L, 0.0016, 0.0012, 3, st.id, 2, -0.5, 0.05, a.flex, st.phase, st.limb);
        const tip = sg.nodes[sg.nodes.length - 1], prev = sg.nodes[sg.nodes.length - 2];
        const ax = norm(add(tip.p, scale(prev.p, -1))), r = (kb.fruitMm / 2000) * R.range(0.88, 1.1), k2 = hb.fruitLen ?? 1;
        berries.push({ p: madd(tip.p, ax, r * k2 * 0.9), r, axis: ax, len: k2, branch: sg.id, strig: i, index: b, flex: tip.flex, phase: R.range(0, 6.28) });
      }
      continue;
    }
    const dir = norm(add(scale(out, 0.5), [0, -1, 0]));
    const L = (kb.clusterCm / 100) * R.range(0.85, 1.15);
    const sg = grow(madd(a.p, out, a.r), dir, L, 0.0012, 0.0009, 3, st.id, 3, -0.3, 0.05, a.flex, st.phase, st.limb);
    for (let b = 0; b < n; b++) {
      const q = alongBranch(sg, 0.15 + 0.85 * (b / Math.max(1, n - 1)));
      const sd = rotate(perp(q.d), q.d, b * 2.4);
      const r = (kb.fruitMm / 2000) * R.range(0.85, 1.12) * (1 - 0.25 * (b / n));
      berries.push({ p: madd(madd(q.p, sd, r * 1.15), [0, -1, 0], r * 0.4), r, branch: sg.id, strig: i, index: b, flex: q.flex, phase: R.range(0, 6.28) });
    }
  }
  // leaves: the tree placer, given a shrub-shaped species record
  const SL = {
    name, kb: { counts: [1, kb.stemCount, hb.sideShoots, 1], leafShape: kb.leafShape, leafCm: kb.leafCm, twigDensity: 'medium' },
    habit: { leafOrder: 1, leafWidth: hb.leafWidth, petioleCm: hb.petioleCm, phyllotaxis: 'spiral', tipFan: 3, leafUp: 0.35, lai: 2.2 },
  };
  const leafy = branches.filter((b) => b.order < 3);
  const leaves = placeLeaves(SL, { branches: leafy, crownR }, seed, opts.maxLeaves ?? 4000);
  berries.sort((a, b) => a.index - b.index || a.strig - b.strig);   // hide the last of each strig first
  const m = measure(branches, leaves);
  return { species: name, seed, height: H, branches, leaves, berries, info: { height: m.height, width: m.width, branchCount: branches.length, leafCount: leaves.length, berryCount: berries.length } };
}
