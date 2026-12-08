/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/banana.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// banana.mjs - grow a banana plant: a giant herb, not a tree. A pseudostem of rolled leaf sheaths
// (order 0), a spiral of huge paddle leaves out of its top, each a petiole and midrib (an order-1
// branch) with its blade torn along its parallel veins into strips (a leaf card each, the 'strip'
// leaf shape), and one bunch hanging from the top on its stalk (an order-1 branch), hands of
// fingers in two rows round it (berries, each an ellipsoid along its finger: berry.axis, berry.len).
// Same skeleton shape as lib/tree.mjs, so lib/mesh.mjs draws it and makeShrub hosts it
// (SHRUBS.banana.form === 'banana').
//
// From the knowledge base (templates/design/flora/herbs/banana.md): height, pseudostem height and
// diameter, leaf count, blade length and width, petiole length, hands, fingers a hand, finger length
// and diameter. The youngest leaf stands rolled in the centre, the oldest hang; the blade halves
// droop into a shallow V, more with age (assumed, from photographs). The male bud is not modelled.

import { SHRUBS } from './flora-species.js';
import { streams } from './flora-rng.js';
import { DEG, add, cross, dirFromAngles, madd, norm, rotate, scale } from './flora-vec.js';
import { alongBranch, measure } from './flora-tree.js';

export function growBanana(opts = {}) {
  const S = SHRUBS.banana, K = S.kb, seed = opts.seed ?? 1, H = opts.height ?? K.height;
  const R = streams(seed)('banana'), RL = streams(seed)('strips');
  const k = H / K.height, branches = [], leaves = [], berries = [];
  // the pseudostem: a slight lean, tapering a little
  const az = R.range(0, 2 * Math.PI), lean = R.range(2, 6) * DEG, nseg = S.habit.segs[0], SH = K.stemHeight * k;
  const r0 = (K.stemCm / 200) * k, nodes = [];
  for (let i = 0; i <= nseg; i++) {
    const t = i / nseg;
    nodes.push({ p: [Math.sin(lean) * Math.cos(az) * SH * t, SH * t, Math.sin(lean) * Math.sin(az) * SH * t], r: r0 * (1 - 0.3 * t), flex: 0.15 * t });
  }
  branches.push({ id: 0, parent: -1, order: 0, limb: -1, phase: 0, attachT: 0, length: SH, nodes });
  const top = nodes[nseg].p, crownR = (K.petiole + K.bladeLength) * k;
  // the leaves, a golden angle apart, youngest (0) rolled upright, oldest (1) hanging
  const n = K.leafCount;
  for (let f = 0; f < n; f++) {
    const age = f / (n - 1), fa = az + f * 137.508 * DEG;
    const fromV = (age < 0.15 ? 8 + age * 120 : 26 + (age - 0.15) / 0.85 * 104) * DEG;
    const P = K.petiole * k, L = K.bladeLength * k * (age < 0.1 ? 0.55 : R.range(0.9, 1.05)), len = P + L;
    let d = dirFromAngles(fromV, fa);
    const base = madd(top, [0, -1, 0], (0.05 + age * 0.25) * k);
    const fn = [{ p: base, r: 0.03 * k, flex: 0 }];
    const m = 10, phase = R.range(0, 2 * Math.PI);
    let q = base;
    for (let s = 1; s <= m; s++) {
      const t = s / m, side = cross(d, [0, 1, 0]);
      // the midrib arches over, more along its length and on old leaves
      if (Math.hypot(...side) > 1e-4) d = norm(rotate(d, norm(side), -(0.03 + 0.12 * age) * (0.3 + t)));
      q = madd(q, d, len / m);
      fn.push({ p: q, r: 0.03 * k * (1 - 0.75 * t), flex: (len * t) / crownR });
    }
    const id = branches.length;
    branches.push({ id, parent: 0, order: 1, limb: id, phase, attachT: 1, length: len, nodes: fn });
    // the blade: strips a side from the petiole's end to the tip, oblong (rounded at both ends)
    const ns = S.habit.strips, t0 = P / len, rolled = age < 0.1;
    for (let i = 0; i < ns; i++) {
      const u = (i + 0.5) / ns, t = t0 + (1 - t0) * u, a = alongBranch(branches[id], t), dd = a.d;
      const half = (K.bladeWidth / 2) * k * Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * u)), 0.35) * (rolled ? 0.3 : 1);
      const sideV = norm(cross(dd, [0, 1, 0]));
      for (const sgn of [-1, 1]) {
        // out to the side, the halves drooping into a V (more with age), a torn strip twisted a little
        let ax = norm(add(scale(sideV, sgn), [0, -0.12 - 0.45 * age - RL.range(0, 0.1), 0]));
        if (rolled) ax = norm(add(scale(sideV, sgn * 0.3), scale(dd, 0.2)));
        ax = norm(rotate(ax, dd, sgn * RL.range(-0.12, 0.12) * (0.3 + age)));
        let nn = norm(cross(ax, dd)); if (nn[1] < 0) nn = scale(nn, -1);
        const side = norm(cross(ax, nn));
        leaves.push({
          branch: id, t, p: madd(a.p, ax, a.r * 0.5), axis: ax, side, normal: nn, len: half, width: (L / ns) * 1.1,
          petiole: 0, flex: a.flex, phase: RL.range(0, 2 * Math.PI), tint: RL.next(), kind: 'leaf',
        });
      }
    }
  }
  // the bunch: a stalk out of the top, arching over and hanging, the hands along its lower part
  if (opts.bunch !== false) {
    const ba = az + Math.PI * R.range(0.7, 1.3);
    let d = dirFromAngles(55 * DEG, ba), q = madd(top, [0, -1, 0], 0.1 * k);
    const pn = [{ p: q, r: 0.035 * k, flex: 0.1 }], m = 10, PL = 1.1 * k;
    for (let s = 1; s <= m; s++) {
      const t = s / m, side = cross(d, [0, 1, 0]);
      if (Math.hypot(...side) > 1e-4) d = norm(rotate(d, norm(side), -0.28));
      q = madd(q, d, PL / m);
      pn.push({ p: q, r: 0.035 * k * (1 - 0.3 * t), flex: 0.1 + 0.3 * t });
    }
    const pid = branches.length;
    branches.push({ id: pid, parent: 0, order: 1, limb: pid, phase: R.range(0, 6.28), attachT: 1, length: PL, nodes: pn });
    const r = (K.fingerMm / 2000) * k, kk = K.fingerCm / (K.fingerMm / 10), nh = K.hands, nf = K.fingersPerHand;
    for (let h = 0; h < nh; h++) {
      const a = alongBranch(branches[pid], 0.3 + 0.62 * (h / Math.max(1, nh - 1))), up = norm(add(scale(a.d, -0.4), [0, 1, 0]));   // fingers turn up to the light, whichever way the stalk runs
      const sv = norm(cross(a.d, [1, 0, 0.3])), sv2 = norm(cross(a.d, sv));
      const sz = 1 - 0.3 * (h / nh);                       // the lower hands smaller
      for (let j = 0; j < nf; j++) {
        // two rows round two-thirds of the stalk
        const row = j % 2, phi = h * 1.1 + ((Math.floor(j / 2) + row * 0.5) / Math.ceil(nf / 2) - 0.5) * 4.2;
        const radial = norm(add(scale(sv, Math.cos(phi)), scale(sv2, Math.sin(phi))));
        const ax = norm(add(scale(radial, 0.55 + row * 0.2), scale(up, 0.85)));
        const rr = r * R.range(0.9, 1.05) * sz, root = madd(madd(a.p, radial, a.r + rr), up, row * rr * 1.5);
        berries.push({ p: madd(root, ax, rr * kk * 0.95), r: rr, axis: ax, len: kk, branch: pid, strig: h, index: nh - 1 - h, flex: a.flex, phase: R.range(0, 6.28) });
      }
    }
    // the hand nearest the bottom goes first (makeShrub's fruit keeps the first share)
    berries.sort((p, q2) => q2.index - p.index);
  }
  const mm = measure(branches, leaves);
  return { species: 'banana', seed, height: H, branches, leaves, berries, info: { height: mm.height, width: mm.width, branchCount: branches.length, leafCount: leaves.length, berryCount: berries.length } };
}
