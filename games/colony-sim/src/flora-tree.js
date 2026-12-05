/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/tree.mjs at commit 0e566e3 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// tree.mjs - grow a broadleaf or conifer as a skeleton: branches (polylines with radii) and
// leaves anchored on them. Data first, meshes second (lib/mesh.mjs), as Tree Simulator does.
//
//   const t = growTree('oak', { height: 12, seed: 1 });
//   t.branches[i] = { id, parent, order, limb, phase, attachT, length, nodes: [{ p, r, flex }] }
//   t.leaves[i]   = { branch, p, axis, side, normal, len, width, flex, phase, tint, kind }
//
// The recipe (Weber and Penn 1995's shape ratios driven by the knowledge-base tables):
// - one trunk (a maple 1-3) runs to `leaderTo` of the height: near the top for excurrent trees
//   (birch, cypress, pine), about half way for decurrent ones (oak, maple, willow) whose crown
//   is a fan of scaffold limbs;
// - order-1 limbs leave the trunk between the bare bole (trunkFraction) and its end, at the
//   table's angle from vertical, a golden angle apart, their length set by the silhouette's
//   shape function of height in the crown;
// - each higher order leaves its parent at the table's angle from vertical, alternating sides,
//   shorter by the length ratio; droop by order bends them down (weeping) or up as they grow;
// - the crown's width is solved to the table's height-to-width ratio, then the skeleton is
//   scaled to the asked height; leaves are added last, at real size, on the final skeleton.
// Every leaf's stem point lies on its branch's surface; `flex` (0 at the trunk, rising with path
// length out along the limbs) is continuous across every joint, so wind keeps leaves attached.

import { TREES } from './flora-species.js';
import { streams } from './flora-rng.js';
import { DEG, add, clamp, cross, dirFromAngles, dot, len, madd, norm, perp, rotate, scale, sub } from './flora-vec.js';

// Position, radius, flex and unit direction a fraction t (0..1) along branch b.
export function alongBranch(b, t) {
  const n = b.nodes.length - 1, x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
  const a = b.nodes[i], c = b.nodes[i + 1];
  return {
    p: [a.p[0] + (c.p[0] - a.p[0]) * f, a.p[1] + (c.p[1] - a.p[1]) * f, a.p[2] + (c.p[2] - a.p[2]) * f],
    r: a.r + (c.r - a.r) * f, flex: a.flex + (c.flex - a.flex) * f, d: norm(sub(c.p, a.p)),
  };
}

export const SHAPES = Object.freeze({
  conical: (r) => 0.2 + 0.8 * r,
  spherical: (r) => 0.2 + 0.8 * Math.sin(Math.PI * r),
  hemispherical: (r) => 0.2 + 0.8 * Math.sin((Math.PI * r) / 2),
  cylindrical: () => 1,
  'tapered-cylindrical': (r) => 0.5 + 0.5 * r,
  flame: (r) => (r <= 0.7 ? r / 0.7 : (1 - r) / 0.3),
  'inverse-conical': (r) => 1 - 0.8 * r,
  'tend-flame': (r) => (r <= 0.7 ? 0.5 + (0.5 * r) / 0.7 : 0.5 + (0.5 * (1 - r)) / 0.3),
});

const DENSITY = { sparse: 0.95, medium: 0.62, dense: 0.42 };   // leaf spacing in leaf lengths
const MIN_TWIG_R = 0.004;

// The branch skeleton for size scalars wScale (limb length) at nominal height H.
function growSkeleton(S, H, wScale, seed) {
  const R = streams(seed)('skeleton');
  const kb = S.kb, hb = S.habit;
  const crownR = H / kb.heightToWidth / 2;
  const branches = [];
  const maxOrder = kb.counts.length - 1;

  function addBranch(start, dir, length, r0, rTip, order, parent, attachT, phase, limb, flex0) {
    const id = branches.length;
    const nseg = hb.segs[Math.min(order, hb.segs.length - 1)];
    const wander = hb.wander[Math.min(order, hb.wander.length - 1)];
    const droop = hb.droopByOrder[Math.min(order, hb.droopByOrder.length - 1)];
    const nodes = [{ p: start.slice(), r: r0, flex: flex0 }];
    let p = start.slice(), d = norm(dir), dist = 0;
    const segLen = length / nseg;
    for (let s = 1; s <= nseg; s++) {
      const t = s / nseg;
      // wander: a small random turn about an axis perpendicular to d
      const ax = rotate(perp(d), d, R.range(0, 2 * Math.PI));
      d = norm(rotate(d, ax, R.bell() * wander));
      // droop / lift: rotate toward -y or +y in the vertical plane through d
      if (droop !== 0 && order > 0) {
        const side = cross(d, [0, 1, 0]);
        if (len(side) > 1e-4) {
          const k = norm(side), ang = droop * (Math.PI / 2) * (1 / nseg) * (droop < 0 ? 0.6 + 1.2 * t : 1);
          const nd = norm(rotate(d, k, ang));
          // never past straight down / straight up
          d = nd[1] < -0.995 ? [nd[0], -0.995, nd[2]] : nd;
        } else if (droop < 0) d = norm([d[0] + R.range(-0.2, 0.2), d[1], d[2] + R.range(-0.2, 0.2)]);
      }
      p = madd(p, d, segLen); dist += segLen;
      const r = r0 + (rTip - r0) * t;
      nodes.push({ p: p.slice(), r, flex: flex0 + dist / crownR });
    }
    const b = { id, parent, order, limb: order === 1 ? id : limb, phase, attachT, length, nodes };
    branches.push(b);
    return b;
  }

  const along = alongBranch;

  function children(b) {
    const order = b.order + 1;
    if (order > maxOrder) return;
    const n = Math.round(kb.counts[order] * (hb.countScale?.[order] ?? 1));
    const elev = kb.angles[Math.min(order - 1, kb.angles.length - 1)];
    const isWeep = hb.weepLength && order === maxOrder;
    let heading = Math.atan2(b.nodes[b.nodes.length - 1].p[2] - b.nodes[0].p[2], b.nodes[b.nodes.length - 1].p[0] - b.nodes[0].p[0]);
    if (!Number.isFinite(heading)) heading = R.range(0, 2 * Math.PI);
    for (let k = 0; k < n; k++) {
      const t0 = hb.childStart?.[order] ?? 0.18, t = t0 + (0.98 - t0) * ((k + R.range(0.2, 0.8)) / n);
      const a = along(b, t);
      const side = k % 2 ? 1 : -1;
      const az = heading + side * R.range(35, 105) * DEG;
      const fromV = clamp(elev + R.bell() * hb.angleJitter, 3, 172) * DEG;
      const dir = dirFromAngles(fromV, az);
      let L = b.length * kb.lengthRatio * (1 - 0.45 * t) * R.range(0.8, 1.2);
      if (isWeep) L = R.range(hb.weepLength[0], hb.weepLength[1]) * (H / 12);
      const rr = clamp(a.r * Math.sqrt(L / b.length) * 0.85, MIN_TWIG_R, a.r * 0.72);
      const start = madd(a.p, dir, a.r * 0.5);   // root sits inside the parent's surface
      const c = addBranch(start, dir, L, rr, Math.max(MIN_TWIG_R * 0.75, rr * 0.3), order, b.id, t,
        b.phase + R.range(-0.4, 0.4), b.limb, a.flex);
      children(c);
    }
  }

  // trunks
  const nTrunk = S.trunks ? R.int(S.trunks[0], S.trunks[1]) : 1;
  const rBase = hb.radiusPerHeight * H / Math.sqrt(nTrunk);
  for (let tk = 0; tk < nTrunk; tk++) {
    const lean = (nTrunk > 1 ? R.range(10, 22) : R.range(1, 4)) * DEG, laz = R.range(0, 2 * Math.PI) + tk * 2.1;
    const tipR = rBase * (hb.leaderTo > 0.8 ? 0.12 : 0.55);
    const trunk = addBranch([0, 0, 0], dirFromAngles(lean, laz), H * hb.leaderTo, rBase, tipR, 0, -1, 0, 0, -1, 0);
    // order-1 limbs along the trunk, a golden angle apart
    const n1 = Math.round(kb.counts[1] * (hb.countScale?.[1] ?? 1) / nTrunk);
    const yBase = H * kb.trunkFraction, tb = clamp(kb.trunkFraction / hb.leaderTo, 0, 0.96);
    const fork = hb.leaderTo < 0.7 ? Math.min(3, Math.max(2, Math.round(n1 / 3))) : 0;   // decurrent: the trunk forks
    for (let i = 0; i < n1; i++) {
      const inFork = i >= n1 - fork;
      const u = inFork ? 1 - (n1 - 1 - i) * 0.04 : (i + R.range(0.15, 0.85)) / (n1 - fork);
      const t = inFork ? clamp(u, 0, 1) : tb + (0.9 - tb) * u;
      const a = along(trunk, t);
      const ratio = clamp((H - a.p[1]) / (H - yBase), 0, 1);
      let fromV = clamp(kb.angles[0] + R.bell() * hb.angleJitter * 0.6 + hb.lowLimbDrop * Math.max(0, ratio - 0.6) / 0.4, 3, 110) * DEG;
      if (inFork) fromV *= 0.6;
      const az = laz + i * 137.508 * DEG + R.range(-15, 15) * DEG;
      const L = wScale * crownR * SHAPES[hb.shape](ratio) * R.range(0.85, 1.15) / Math.max(0.35, Math.sin(fromV)) * (inFork ? 1.05 : 1);
      const rr = clamp(a.r * 0.62 * Math.sqrt(L / (H * 0.5)), MIN_TWIG_R, a.r * 0.8);
      const limb = addBranch(madd(a.p, dirFromAngles(fromV, az), a.r * 0.5), dirFromAngles(fromV, az), L, rr,
        Math.max(MIN_TWIG_R, rr * 0.25), 1, trunk.id, t, R.range(0, 2 * Math.PI), -1, a.flex);
      children(limb);
    }
  }
  return { branches, along, crownR };
}

// Leafy shoots: short, thin, real-size branches along the twigs, enough to carry the leaves the
// crown needs. They are what a real crown's last one or two years of growth are.
function addShoots(S, sk, seed, count) {
  const hb = S.habit, sh = hb.shoots, R = streams(seed)('shoots');
  const maxOrder = S.kb.counts.length - 1;
  const twigs = sk.branches.filter((b) => b.order >= Math.max(1, maxOrder - (sh.fromOrders ?? 1) + 1) && !b.shoot);
  const total = twigs.reduce((s, b) => s + b.length, 0);
  if (!sh || !twigs.length || count <= 0) return;
  for (const b of twigs) {
    const n = Math.round((count * b.length) / total + R.range(-0.5, 0.5));
    for (let k = 0; k < n; k++) {
      const t = 0.15 + 0.85 * ((k + R.range(0.1, 0.9)) / Math.max(1, n));
      const a = alongBranch(b, t);
      const radial = rotate(perp(a.d), a.d, k * 2.4 + R.range(-0.4, 0.4));
      const ang = R.range(sh.angle[0], sh.angle[1]) * DEG;
      let d = norm(add(scale(a.d, Math.cos(ang)), scale(radial, Math.sin(ang))));
      d = norm(add(d, [0, sh.up, 0]));
      const L = R.range(sh.len[0], sh.len[1]);
      const nodes = [{ p: a.p, r: Math.min(a.r * 0.8, 0.004), flex: a.flex }];
      let p = a.p, dist = 0;
      for (let s2 = 1; s2 <= 3; s2++) {
        if (sh.up < 0) d = norm(add(d, [0, sh.up * 0.6, 0]));
        p = madd(p, d, L / 3); dist += L / 3;
        nodes.push({ p, r: 0.0025, flex: a.flex + dist / Math.max(1, sk.crownR) });
      }
      sk.branches.push({ id: sk.branches.length, parent: b.id, order: maxOrder + 1, limb: b.limb, phase: b.phase, attachT: t, length: L, nodes, shoot: true });
    }
  }
}

// The crown's shell: an ellipsoid round the leafy branches; its area times a leaf-area index is
// the leaf area the crown should carry (assumed indices: sparse 1.0, medium 1.8, dense 2.6).
const LAI = { sparse: 1.0, medium: 1.8, dense: 2.6 };
function shellArea(branches, minOrder) {
  const P = [];
  for (const b of branches) if (b.order >= minOrder) for (const q of b.nodes) P.push(q.p);
  if (!P.length) return 0;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of P) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const a = (hi[0] - lo[0]) / 2, b = (hi[1] - lo[1]) / 2, c = (hi[2] - lo[2]) / 2, q = 1.6075;
  return 4 * Math.PI * Math.pow((Math.pow(a * b, q) + Math.pow(a * c, q) + Math.pow(b * c, q)) / 3, 1 / q);
}

// Leaves (or needle tufts / scale sprays) on the final skeleton, at real size.
export function placeLeaves(S, sk, seed, maxLeaves) {
  const kb = S.kb, hb = S.habit;
  const maxOrder = kb.counts.length - 1;
  const card = kb.leafShape === 'needle-tuft' ? 'tuft' : kb.leafShape === 'scale-spray' ? 'spray' : 'leaf';
  const L0 = card === 'tuft' ? hb.tuftCm / 100 : card === 'spray' ? hb.sprayCm / 100 : kb.leafCm / 100;
  const W0 = L0 * (hb.leafWidth || 0.5);
  const leafArea = L0 * W0 * (card === 'leaf' ? 0.62 : 0.45);
  const target = Math.min(maxLeaves, Math.round((shellArea(sk.branches, hb.leafOrder) * (hb.lai ?? LAI[kb.twigDensity])) / leafArea));
  const leafy = (b) => b.order > 0 && (b.order >= hb.leafOrder || (b.order === hb.leafOrder - 1 && b.order >= 1));
  // shoots enough that the leafy length plus the tip fans hold the target at no closer than minSpacing:
  // capacity = length / minSpacing + tips * tipFan, and each shoot adds its length and one tip
  const minSpacing = L0 * (card === 'leaf' ? 0.32 : 0.4);
  const leafyLen = () => sk.branches.reduce((s, b) => s + (leafy(b) ? b.length * (b.order >= hb.leafOrder ? 0.95 : 0.4) : 0), 0);
  const tips = () => sk.branches.filter((b) => b.shoot || b.order === maxOrder).length;
  if (hb.shoots) {
    const Lbar = (hb.shoots.len[0] + hb.shoots.len[1]) / 2;
    const x = (target - leafyLen() / minSpacing - tips() * hb.tipFan) / (Lbar / minSpacing + hb.tipFan);
    if (x > 0) addShoots(S, sk, seed, Math.round(x));
  }
  const fans = tips() * hb.tipFan;
  let spacing = Math.max(minSpacing, leafyLen() / Math.max(1, target - fans));
  // crown centre, for "outward"
  let cx = 0, cy = 0, cz = 0, n = 0;
  for (const b of sk.branches) if (leafy(b)) for (const q of b.nodes) { cx += q.p[0]; cy += q.p[1]; cz += q.p[2]; n++; }
  const centre = n ? [cx / n, cy / n, cz / n] : [0, 1, 0];
  for (let attempt = 0; attempt < 8; attempt++) {
    const R = streams(seed)('leaves');
    const leaves = [];
    let idx = 0;
    const put = (b, a, axis, outward) => {
      const lenL = L0 * R.range(0.8, 1.2);
      // blades face the light: their normal leans to up and outward, then is made perpendicular to the axis
      let nn = norm(add([0, 1.2, 0], scale(outward, 0.8)));
      nn = sub(nn, scale(axis, dot(nn, axis)));
      if (len(nn) < 1e-3) nn = perp(axis);
      nn = norm(rotate(norm(nn), axis, R.bell() * 0.5));
      const side = norm(cross(axis, nn));
      const anchor = madd(a.p, norm(sub(axis, scale(a.d, dot(axis, a.d)))), a.r * 0.9);
      leaves.push({
        branch: b.id, t: a.t, p: anchor, axis, side, normal: nn, len: lenL,
        width: lenL * (hb.leafWidth || 0.5) * R.range(0.85, 1.15), petiole: (hb.petioleCm || 0) / 100,
        flex: a.flex, phase: R.range(0, 2 * Math.PI), tint: R.next(), kind: card,
      });
    };
    for (const b of sk.branches) {
      if (!leafy(b)) continue;
      const from = b.order >= hb.leafOrder ? 0.05 : 0.6;
      const count = Math.max(1, Math.round((b.length * (1 - from)) / spacing));
      for (let i = 0; i < count; i++) {
        const t = from + (1 - from) * ((i + 0.5) / count);
        const a = alongBranch(b, t); a.t = t;
        const outward = norm(sub(a.p, centre));
        if (card !== 'leaf') {
          // a tuft or spray lies along the shoot, angled forward and out
          const axis = norm(add(add(a.d, scale(outward, 0.45)), [0, hb.leafUp, 0]));
          put(b, a, axis, outward);
          continue;
        }
        const pairs = hb.phyllotaxis === 'opposite' ? 2 : 1;
        for (let k = 0; k < pairs; k++) {
          const az = hb.phyllotaxis === 'opposite' ? (i * Math.PI) / 2 + k * Math.PI : idx * 137.508 * DEG;
          idx++;
          const radial = rotate(perp(a.d), a.d, az + R.range(-0.25, 0.25));
          const axis = norm(add(add(add(scale(radial, 1), scale(a.d, 0.55)), [0, hb.leafUp, 0]), scale(outward, 0.25)));
          put(b, a, axis, outward);
        }
      }
      // a fan at the tip of terminal shoots
      if (b.shoot || b.order === maxOrder) {
        const a = alongBranch(b, 1); a.t = 1;
        const outward = norm(sub(a.p, centre));
        for (let k = 0; k < hb.tipFan; k++) {
          const radial = rotate(perp(a.d), a.d, (k / hb.tipFan) * 2 * Math.PI + R.range(-0.3, 0.3));
          const axis = norm(add(add(scale(a.d, 1.0), scale(radial, 0.75)), [0, hb.leafUp + 0.15, 0]));
          put(b, a, axis, outward);
        }
      }
    }
    if (leaves.length <= target * 1.05 || attempt === 7) {
      if (leaves.length > maxLeaves * 1.25) throw new Error(`placeLeaves: ${leaves.length} leaves, over maxLeaves ${maxLeaves}`);
      return leaves;
    }
    spacing *= Math.max(1.01, (leaves.length - fans) / Math.max(1, target - fans));
  }
}

export function measure(branches, leaves = []) {
  let top = 0, w = 0;
  const pts = [];
  for (const b of branches) for (const q of b.nodes) pts.push(q.p);
  for (const l of leaves) pts.push(madd(l.p, l.axis, l.len));
  for (const p of pts) { top = Math.max(top, p[1]); w = Math.max(w, Math.hypot(p[0], p[2])); }
  // crown width: the mean of the x and z spans between the 1.5th and 98.5th percentiles (a
  // lopsided crown is as wide as it looks from the side, not twice its longest limb)
  const span = (k) => { const v = pts.map((p) => p[k]).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length * 0.985)] - v[Math.floor(v.length * 0.015)] : 0; };
  const w97 = (span(0) + span(2)) / 2;
  return { height: top, width: w97, maxRadius: w };
}

// Positions only: radii stay as grown (set from the asked height), flex is a ratio and keeps.
function scaleSkeleton(branches, s) {
  for (const b of branches) { b.length *= s; for (const q of b.nodes) q.p = scale(q.p, s); }
}

export function growTree(name, opts = {}) {
  const S = TREES[name];
  if (!S) throw new Error(`growTree: unknown species '${name}'`);
  if (name === 'palm') throw new Error("growTree: use growPalm (lib/palm.mjs) for 'palm'");
  const H = opts.height ?? S.habit.height, seed = opts.seed ?? 1;
  const maxLeaves = opts.maxLeaves ?? S.habit.maxLeaves ?? 40000;
  // solve the limb scale so the crown has the table's height-to-width ratio
  let wScale = 1, sk = null, m = null;
  for (let it = 0; it < 6; it++) {
    sk = growSkeleton(S, H, wScale, seed);
    m = measure(sk.branches);
    const want = m.height / S.kb.heightToWidth;
    if (Math.abs(m.width / want - 1) < 0.03) break;
    wScale *= Math.pow(want / Math.max(m.width, 1e-3), 0.85);
  }
  // then scale the whole skeleton (radii too) to the asked height
  scaleSkeleton(sk.branches, H / m.height);
  sk.crownR *= H / m.height;
  const leaves = placeLeaves(S, sk, seed, maxLeaves);
  const mm = measure(sk.branches, leaves);
  return {
    species: name, seed, height: H, branches: sk.branches, leaves, berries: [],
    info: { height: mm.height, width: mm.width, branchCount: sk.branches.length, leafCount: leaves.length, wScale },
  };
}
