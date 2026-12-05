/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/palm.mjs at commit 0e566e3 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// palm.mjs - grow a coconut palm: one curved, ringed stem and a terminal crown of pinnate fronds
// (Corner's model: a single axis that never branches). Same skeleton shape as lib/tree.mjs, so
// lib/mesh.mjs draws it: the stem is order 0, each frond's rachis an order-1 branch, each leaflet
// a leaf card, the nuts berries.
//
// From the knowledge base (templates/design/trees/species/coconut-palm.md): frond count, frond
// length, leaflets per side, leaflet length and width, trunk lean and diameters; young fronds
// stand at 30 degrees from vertical, mature ones at 70, the oldest hang at 140, and leaflets hang
// from the rachis in a shallow V.

import { TREES } from './flora-species.js';
import { streams } from './flora-rng.js';
import { DEG, add, cross, dirFromAngles, madd, norm, perp, rotate, scale } from './flora-vec.js';
import { measure } from './flora-tree.js';

export function growPalm(opts = {}) {
  const S = TREES.palm, P = S.palmKb, H = opts.height ?? S.habit.height, seed = opts.seed ?? 1;
  const R = streams(seed)('palm'), RL = streams(seed)('leaflets');
  const k = H / 15;                                   // the table's sizes are for a ~15 m palm
  const branches = [], leaves = [], berries = [];
  // the stem: leans at the base, then curves back toward vertical near the crown
  const lean = (P.leanDeg + R.bell() * 4) * DEG, az = R.range(0, 2 * Math.PI);
  const nseg = S.habit.segs[0], rTop = (P.trunkCm[0] / 200) * 0.85, rBh = P.trunkCm[0] / 200, rBase = P.trunkCm[1] / 200;
  const nodes = [];
  let p = [0, 0, 0];
  const stemLen = H * 0.97;
  for (let i = 0; i <= nseg; i++) {
    const t = i / nseg;
    const r = t < 0.08 ? rBase + (rBh - rBase) * (t / 0.08) : rBh + (rTop - rBh) * ((t - 0.08) / 0.92);
    nodes.push({ p: p.slice(), r, flex: 0 });
    const ang = lean * (1.1 - 0.9 * t * t);
    p = madd(p, dirFromAngles(ang, az), stemLen / nseg);
  }
  branches.push({ id: 0, parent: -1, order: 0, limb: -1, phase: 0, attachT: 0, length: stemLen, nodes });
  const top = nodes[nseg].p, up = norm(scale(add(nodes[nseg].p, scale(nodes[nseg - 1].p, -1)), 1));
  // fronds, a golden angle apart, oldest at the bottom of the crown
  const nF = P.frondCount, crownR = P.frondLength * k;
  for (let f = 0; f < nF; f++) {
    const age = f / (nF - 1);                          // 0 youngest .. 1 oldest
    const fromV = (age < 0.5 ? 30 + (70 - 30) * (age / 0.5) : 70 + (140 - 70) * ((age - 0.5) / 0.5)) * DEG;
    const fa = az + f * 137.508 * DEG;
    let d = dirFromAngles(fromV * 0.85, fa);
    const L = P.frondLength * k * R.range(0.88, 1.08) * (age < 0.1 ? 0.7 + age * 3 : 1);
    const base = madd(top, [0, -1, 0], age * 0.45 * k);
    const fn = [{ p: base, r: 0.035 * k, flex: 0 }];
    let q = base;
    const n = 10, phase = R.range(0, 2 * Math.PI);
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      // the rachis bends down more along its length, and more on old fronds
      const side = cross(d, [0, 1, 0]);
      if (Math.hypot(...side) > 1e-4) d = norm(rotate(d, norm(side), -(0.05 + 0.22 * age + 0.1) * (0.4 + t)));
      q = madd(q, d, L / n);
      fn.push({ p: q, r: 0.035 * k * (1 - 0.8 * t), flex: (L * t) / crownR });
    }
    const fid = branches.length;
    branches.push({ id: fid, parent: 0, order: 1, limb: fid, phase, attachT: 1, length: L, nodes: fn });
    // leaflets along the rachis past the bare petiole (30%)
    const nPer = Math.round(P.leafletsPerSide * (opts.leafletScale ?? 0.6));
    for (let i = 0; i < nPer; i++) {
      const t = 0.3 + 0.68 * ((i + 0.5) / nPer);
      const x = t * n, j = Math.min(n - 1, Math.floor(x)), u = x - j;
      const a = fn[j], b = fn[j + 1];
      const at = madd(a.p, add(b.p, scale(a.p, -1)), u), dd = norm(add(b.p, scale(a.p, -1)));
      const sideV = norm(cross(dd, [0, 1, 0]));
      const ll = (S.kb.leafCm / 100) * k * 1.25 * Math.pow(Math.sin(Math.PI * (0.08 + 0.92 * ((t - 0.3) / 0.68))), 0.55) * RL.range(0.85, 1.1);
      for (const sgn of [-1, 1]) {
        // out to the side, forward toward the tip, folded down into a V, drooping with age
        let ax = norm(add(add(scale(sideV, sgn), scale(dd, 0.75)), [0, -0.35 - 0.3 * age - RL.range(0, 0.25), 0]));
        ax = norm(rotate(ax, dd, sgn * RL.range(0.25, 0.5)));
        let nn = norm(cross(ax, dd)); if (nn[1] < 0) nn = scale(nn, -1);
        const side = norm(cross(ax, nn));
        leaves.push({
          branch: fid, t, p: at, axis: ax, side, normal: nn, len: ll, width: (P.leafletWidthCm / 100) * k * 1.6,
          petiole: 0, flex: a.flex + (b.flex - a.flex) * u, phase: RL.range(0, 2 * Math.PI), tint: RL.next(), kind: 'leaflet',
        });
      }
    }
  }
  // a cluster of nuts under the crown
  if (opts.nuts !== false) {
    for (let i = 0; i < 9; i++) {
      const a = az + i * 2.4, r = 0.22 * k + R.range(0, 0.1);
      berries.push({ p: [top[0] + Math.cos(a) * r, top[1] - 0.35 * k - R.range(0, 0.25) * k, top[2] + Math.sin(a) * r], r: 0.11 * k, branch: 0, strig: 0, flex: 0, phase: 0 });
    }
  }
  const m = measure(branches, leaves);
  return { species: 'palm', seed, height: H, branches, leaves, berries, info: { height: m.height, width: m.width, branchCount: branches.length, leafCount: leaves.length } };
}
