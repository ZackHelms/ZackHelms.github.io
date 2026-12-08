/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/tooluse.mjs at commit db7140f (the zmh-anim kit, skill zmh-anim:procedural-animation).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// tooluse.mjs - work with hand tools: a figure chopping, mining, hammering, spear-fishing,
// foraging, setting a snare, cooking, picking up stones and sharpening, and (v2) drilling with a
// brace, working soil with a twist tiller, raking and tamping, with the tool held in
// the hands the way the trade holds it, and a bare-handed version of each act a tool is optional
// for.
//
// How a frame is made (toolUse):
//  1. The act's keyframes are read at its phase: where the tool is (a grip point, the handle's
//     direction D and the way it works X), where a free hand goes, and the body (pelvis, lean,
//     twist, head). Keys are joined by cubic Hermite curves, so a swing passes through its keys on
//     a curve rather than a straight line, and a key marked hit is arrived at full speed and left
//     at none (a blade stopping in wood).
//  2. Each hand on the tool closes round its grip: the hand's thumb side points along the handle
//     (toward the head unless the act says otherwise), the fingers wrap the handle's radius, and
//     the wrist is put where that hand must be (solveHands, a few passes of buildPose, since the
//     wrist depends on the forearm and the forearm on the wrist).
//  3. A grip can slide: an axe's top hand runs down the handle to meet the bottom one during the
//     downswing, as the swing is taught.
// The tool comes back as a frame (its butt, and axes x the working direction, y along the handle,
// z) in the same convention as zmh-3d's hand-tool kit (handtools.mjs), so a host draws the kit's
// mesh with placeTool(mesh, frame). This module does not import the kit: TOOL_GRIPS carries the
// few numbers it needs, and a test keeps them equal to the kit's toolInfo().
//
// Figure frame: the figure stands at the origin facing +x, its right +z, metres at scale s = 1
// (everything scales with s). ACTS[act].target is the point the work happens at (a trunk's face,
// a rock, a nail, the water): a host stands the figure so that point lands on the thing.
//
// MIT License, Copyright (c) 2026 Zack Helms.

import { buildPose, vec } from './anim-rig.js';

const { V, add, sub, mul, madd, dot, cross, norm, lerp, lerpV } = vec;
const UP = V(0, 1, 0);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const ortho = (a, d) => norm(madd(a, d, -dot(a, d)));
const frac = (x) => x - Math.floor(x);

// The module's version: bump it when a change alters a pose, and say what changed in the plan.
// 2: drill, till, rake and tamp (zmh-3d handtools v2's brace, tiller, rake and tamper); the v1 acts
// are unchanged. 3: drive (a sledgehammer on a post), rip (a rip saw down a board on trestles) and
// plane (a jack plane along a board on a bench), with handtools v3, and fish-deck (the gig from a
// pier's deck); the earlier acts are unchanged.
export const TOOLUSE_VERSION = 3;

// From zmh-3d handtools v2 (toolInfo): per tool, its grips { y, r } (r the handle's mean
// half-size there; at [x, z] and axis as the kit gives them for a grip off the main axis or
// across it) and the strike point in the tool's frame.
export const TOOL_GRIPS = Object.freeze({
  axe: { grips: { butt: { y: 0.07, r: 0.0147 }, slide: { y: 0.55, r: 0.01385 } }, strike: [0.134, 0.87, 0] },
  pick: { grips: { butt: { y: 0.07, r: 0.0156 }, slide: { y: 0.5, r: 0.0162 } }, strike: [0.273, 0.83, 0] },
  hammer: { grips: { butt: { y: 0.055, r: 0.0142 }, choke: { y: 0.16, r: 0.01165 } }, strike: [0.046, 0.302, 0] },
  knife: { grips: { grip: { y: 0.058, r: 0.0118 } }, strike: [-0.0043, 0.216, 0] },
  spear: { grips: { rear: { y: 0.6, r: 0.0137 }, front: { y: 1.12, r: 0.0131 } }, strike: [0, 1.859, 0] },
  puck: { grips: { palm: { y: 0.0125, r: 0.038 } }, strike: [0, 0.025, 0] },
  brace: { grips: { head: { y: 0.02, r: 0.033 }, crank: { y: 0.185, r: 0.015, at: [0.127, 0] } }, strike: [0, 0.598, 0] },
  tiller: { grips: { left: { y: 0.012, r: 0.016, at: [-0.13, 0], axis: [1, 0, 0] }, right: { y: 0.012, r: 0.016, at: [0.13, 0], axis: [1, 0, 0] } }, strike: [0.0528, 1.0248, -0.0707] },
  rake: { grips: { rear: { y: 0.12, r: 0.0145 }, front: { y: 0.6, r: 0.0145 } }, strike: [0.079, 1.5485, 0.0123] },
  tamper: { grips: { top: { y: 0.08, r: 0.0165 }, low: { y: 0.32, r: 0.0165 } }, strike: [0, 1.112, 0] },
  sledge: { grips: { butt: { y: 0.07, r: 0.0147 }, slide: { y: 0.55, r: 0.01415 } }, strike: [0.0825, 0.86, 0] },
  saw: { grips: { grip: { y: 0.043, r: 0.0135, at: [-0.077, 0], axis: [-0.94, -0.34, 0] } }, strike: [0, 0.47, 0] },
  plane: { grips: { tote: { y: 0.03575, r: 0.0135, at: [-0.09675, 0], axis: [-0.94, -0.34, 0] }, knob: { y: 0.3, r: 0.025, at: [-0.08, 0], axis: [-1, 0, 0] } }, strike: [0, 0.17, 0] },
});

/* ============================== KEYFRAMES ============================== */

const toArr = (v) => (typeof v === 'number' ? [v] : [v.x, v.y, v.z]);
const fromArr = (a, like) => (typeof like === 'number' ? a[0] : V(a[0], a[1], a[2]));

// A cyclic track over phase [0, 1): keys [{ t, hit?, hold?, ...channels }] (sorted by t, first at
// t 0), every key carrying the same channels (numbers or vectors). Returns ph -> { channels }.
// Between keys: cubic Hermite with tangents from the neighbours (time-scaled), so motion is
// smooth through a key; a hold key has zero tangents, a hit key is entered at the speed of the
// last segment and left at rest.
export function track(keys) {
  const names = Object.keys(keys[0]).filter((k) => k !== 't' && k !== 'hit' && k !== 'hold');
  const n = keys.length;
  const T = (i) => keys[((i % n) + n) % n].t + Math.floor(i / n);
  const val = (i, name) => toArr(keys[((i % n) + n) % n][name]);
  const tangent = (i, name, side) => {
    const k = keys[((i % n) + n) % n];
    if (k.hold) return val(i, name).map(() => 0);
    if (k.hit && side === 'out') return val(i, name).map(() => 0);
    if (k.hit) { const a = val(i - 1, name), b = val(i, name), dt = T(i) - T(i - 1); return b.map((x, j) => (1.6 * (x - a[j])) / dt); }
    const a = val(i - 1, name), b = val(i + 1, name), dt = T(i + 1) - T(i - 1);
    return a.map((x, j) => (b[j] - x) / dt);
  };
  return (ph) => {
    ph = frac(ph);
    let i = n - 1;
    while (i > 0 && keys[i].t > ph) i--;
    const t0 = T(i), t1 = T(i + 1), h = t1 - t0, u = (ph - t0) / h;
    const h00 = 2 * u ** 3 - 3 * u * u + 1, h10 = u ** 3 - 2 * u * u + u, h01 = -2 * u ** 3 + 3 * u * u, h11 = u ** 3 - u * u;
    const out = {};
    for (const name of names) {
      const a = val(i, name), b = val(i + 1, name), ma = tangent(i, name, 'out'), mb = tangent(i + 1, name, 'in');
      out[name] = fromArr(a.map((x, j) => h00 * x + h10 * h * ma[j] + h01 * b[j] + h11 * h * mb[j]), keys[0][name]);
    }
    return out;
  };
}

/* ============================== HANDS ============================== */

// Wrist position for a hand of side sg closing round point C on an axis A (the thumb's way)
// with radius R, fingers pointing dir: the inverse of body-shapes.mjs handPoints (knuckles 1.04
// hand lengths from the wrist, the handle centre one finger radius plus R in front of them).
function wristFor(C, A, R, dir, sg, s) {
  const med = mul(cross(A, mul(dir, -1)), -sg);
  return madd(madd(C, med, -(R + 0.0108 * s)), dir, -0.0832 * s);
}

// Pose P with hands closed round grips: holds = [{ side: 'L' | 'R', C, A, R, curl }]. Each hand's
// finger direction follows its forearm (the forearm's own direction with the part along A
// removed), found over a few passes. When a grip is out of the arms' reach the body leans in:
// the pelvis moves toward the missed grips by most of the miss, up to ASSIST (scale 1) in all,
// as a worker shifts their weight toward the work. Returns buildPose's joints, with
// J.gripError (metres: the furthest any hand still closes from its grip).
export const ASSIST = 0.1;
export function solveHands(s, P, holds, passes = 3) {
  const Q = { ...P }, dirs = {};
  const sh0 = madd(P.pelvis, UP, 0.45 * s);
  for (const h of holds) dirs[h.side] = ortho(norm(sub(h.C, madd(sh0, V(0, 0, 1), (h.side === 'L' ? -0.18 : 0.18) * s))), h.A);
  let J, err = 0, shift = V(0, 0, 0);
  for (let round = 0; round < 3; round++) {
    Q.pelvis = add(P.pelvis, shift);
    for (let k = 0; k <= passes; k++) {
      for (const h of holds) {
        const sg = h.side === 'L' ? -1 : 1, A = ortho(h.A, dirs[h.side]);
        Q[`grip${h.side}`] = wristFor(h.C, A, h.R, dirs[h.side], sg, s); Q[`w${h.side}`] = 1;
        Q[`hand${h.side}`] = { thumb: A, dir: k === passes ? dirs[h.side] : undefined, curl: h.curl == null ? 1 : h.curl, grip: h.R };
      }
      J = buildPose(s, Q);
      if (k < passes) for (const h of holds) dirs[h.side] = J.hands[h.side].dir;
    }
    // where each hand closed against its grip
    let miss = V(0, 0, 0);
    err = 0;
    for (const h of holds) {
      const sg = h.side === 'L' ? -1 : 1, H = J.hands[h.side], wr = J[sg < 0 ? 7 : 11];
      const med = mul(cross(H.thumb, mul(H.dir, -1)), -sg);
      const d = sub(h.C, madd(madd(wr, med, h.R + 0.0108 * s), H.dir, 0.0832 * s));
      miss = madd(miss, d, 1 / holds.length);
      err = Math.max(err, Math.hypot(d.x, d.y, d.z));
    }
    if (round === 2) break;
    shift = madd(shift, miss, 0.9);
    const L = Math.hypot(shift.x, shift.y, shift.z), cap = ASSIST * s;
    if (L > cap) shift = mul(shift, cap / L);
  }
  J.gripError = err;
  return J;
}

/* ============================== TOOL FRAMES ============================== */

// A tool frame { o, x, y, z } (arrays, as zmh-3d's placeTool takes) with grip `y0` at point G,
// the handle along D, working the way X (made perpendicular to D).
function frameAt(G, y0, D, X) {
  const y = norm(D), x = ortho(X, y), z = cross(x, y), o = madd(G, y, -y0);
  return { o: [o.x, o.y, o.z], x: [x.x, x.y, x.z], y: [y.x, y.y, y.z], z: [z.x, z.y, z.z] };
}
const fp = (F, p) => V(F.o[0] + F.x[0] * p[0] + F.y[0] * p[1] + F.z[0] * p[2], F.o[1] + F.x[1] * p[0] + F.y[1] * p[1] + F.z[1] * p[2], F.o[2] + F.x[2] * p[0] + F.y[2] * p[1] + F.z[2] * p[2]);
const fy = (F) => V(F.y[0], F.y[1], F.y[2]);
const fd = (F, d) => V(F.x[0] * d[0] + F.y[0] * d[1] + F.z[0] * d[2], F.x[1] * d[0] + F.y[1] * d[1] + F.z[1] * d[2], F.x[2] * d[0] + F.y[2] * d[1] + F.z[2] * d[2]);
// A tool frame from its origin and two unit axes (x the working way, y along the handle).
const frameOf = (o, x, y) => { const z = cross(x, y); return { o: [o.x, o.y, o.z], x: [x.x, x.y, x.z], y: [y.x, y.y, y.z], z: [z.x, z.y, z.z] }; };
// The point on a tool's handle axis at grip height y.
export const handlePoint = (F, y) => fp(F, [0, y, 0]);
// The tool's strike point in the world.
export const strikePoint = (tool, F) => fp(F, TOOL_GRIPS[tool].strike);

/* ============================== THE BODY ============================== */

// Base parameters for a stance: feet { L, R } ankle points and toe turn-out (radians).
// Breathing is a whole number of breaths per cycle (about one every four seconds), so the cycle loops.
function base(s, stance, b, t, period) {
  const sc = (p) => V(p.x * s, p.y * s, p.z * s);
  const P = { f: V(1, 0, 0), u: UP, softIK: true, sagPoles: true };
  P.ankL = sc(stance.L); P.ankR = sc(stance.R);
  const toe = (a, turn, down = 0.45) => madd(a, norm(V(Math.cos(turn) * 0.9, -down, Math.sin(turn) * 0.9)), 0.15 * s);
  P.toeL = stance.toeL ? sc(stance.toeL) : toe(P.ankL, -(stance.out || 0.15));
  P.toeR = stance.toeR ? sc(stance.toeR) : toe(P.ankR, stance.out || 0.15);
  const n = Math.max(1, Math.round((period * 1.6) / (2 * Math.PI))), br = Math.sin((2 * Math.PI * n * t) / period) * 0.004 * s;
  P.breath = br;
  P.pelvis = V(b.pelvis.x * s, b.pelvis.y * s + br, b.pelvis.z * s);
  for (const k of ['lean', 'twist', 'sideLean', 'headPitch', 'headYaw', 'roll', 'chestLean']) if (b[k] != null) P[k] = b[k];
  if (b.poleL) P.poleL = b.poleL;
  if (b.poleR) P.poleR = b.poleR;
  return P;
}

/* ============================== THE ACTS ============================== */

// Chop: a felling cut into a standing trunk at waist height, right-handed. The left hand stays
// at the knob, the right starts by the head and slides down to meet it on the downswing; the
// axe goes up over the right shoulder, the shoulders turn back, and the head comes round and
// down at about 45 degrees into the trunk with the arms, shoulders and knees together; it bites,
// is worked free and lifted again.
const CHOP_S = V(1.16, 0.84, -0.1);                 // where the bit meets the trunk
const CHOP_D = norm(V(0.93, -0.12, -0.12)), CHOP_X = V(0.15, -0.68, -0.72);
const CHOP_H = (() => {   // the knob hand at impact: strike = knob grip + 0.8 D + 0.134 X
  const X = ortho(CHOP_X, CHOP_D);
  return madd(madd(CHOP_S, CHOP_D, -(0.87 - 0.07)), X, -0.134);
})();
const chopKeys = track([
  { t: 0, hit: true, L: CHOP_H, D: CHOP_D, X: CHOP_X, slide: 0.16, pelvis: V(0.03, 0.93, 0.0), lean: 0.36, twist: 0.22, headPitch: 0.25, headYaw: -0.05 },
  { t: 0.08, hold: true, L: CHOP_H, D: CHOP_D, X: CHOP_X, slide: 0.16, pelvis: V(0.03, 0.93, 0.0), lean: 0.36, twist: 0.22, headPitch: 0.25, headYaw: -0.05 },
  { t: 0.22, L: madd(CHOP_H, V(-0.08, 0.1, 0.05), 1), D: norm(V(0.85, 0.1, 0.0)), X: V(0.0, -0.4, -1), slide: 0.28, pelvis: V(0.0, 0.95, 0.01), lean: 0.24, twist: 0.05, headPitch: 0.2, headYaw: 0 },
  { t: 0.5, L: V(0.06, 1.55, 0.16), D: norm(V(-0.68, 0.56, 0.3)), X: V(0.55, 0.8, -0.2), slide: 0.55, pelvis: V(-0.03, 0.97, 0.03), lean: 0.02, twist: -0.4, headPitch: 0.18, headYaw: 0.3 },
  { t: 0.7, hold: true, L: V(0.04, 1.57, 0.17), D: norm(V(-0.76, 0.48, 0.33)), X: V(0.5, 0.85, -0.2), slide: 0.55, pelvis: V(-0.04, 0.975, 0.03), lean: 0.0, twist: -0.45, headPitch: 0.18, headYaw: 0.32 },
  { t: 0.86, L: V(0.3, 1.36, 0.12), D: norm(V(-0.12, 0.9, 0.42)), X: V(0.9, 0.12, -0.4), slide: 0.3, pelvis: V(0.0, 0.95, 0.01), lean: 0.18, twist: -0.05, headPitch: 0.22, headYaw: 0.1 },
]);
function chop(t, s, o) {
  const K = chopKeys(t / ACTS.chop.period);
  const P = base(s, ACTS.chop.stance, K, t, ACTS.chop.period);
  const F = frameAt(mul(K.L, s), 0.07 * s, K.D, K.X);
  const g = TOOL_GRIPS.axe.grips, A = fy(F);
  const J = solveHands(s, P, [
    { side: 'L', C: handlePoint(F, g.butt.y * s), A, R: g.butt.r * s },
    { side: 'R', C: handlePoint(F, K.slide * s), A, R: g.slide.r * s },
  ]);
  return { J, tool: 'axe', frame: F };
}

// A hand on a tool's grip: closing round the handle at grip g (a name or a height) with the thumb
// toward the head (thumb +1) or the butt (-1).
function onGrip(F, tool, g, side, s, thumb = 1, curl = 1) {
  const G = typeof g === 'string' ? TOOL_GRIPS[tool].grips[g] : { y: g, r: TOOL_GRIPS[tool].grips[Object.keys(TOOL_GRIPS[tool].grips)[0]].r };
  // a grip off the main axis (a brace's crank) or across it (a tiller's T handle): its own point and axis
  const at = G.at || [0, 0], A = G.axis ? fd(F, G.axis) : fy(F);
  return { side, C: fp(F, [at[0] * s, G.y * s, at[1] * s]), A: mul(A, thumb), R: G.r * s, curl };
}
// A hand closing round point C (scale-1 figure frame) on axis A with radius R.
const freeHand = (side, C, A, R, curl, s) => ({ side, C: mul(C, s), A: norm(A), R: R * s, curl });

// Mine: a pickaxe swung down onto a rock in front, right hand by the head sliding to the left at
// the knob. The pick is raised only to about head height and dropped, the knees and back bending
// into the strike; the handle comes through level so the curved point bites straight down.
const MINE_S = V(0.92, 0.26, 0.04);
const MINE_D = norm(V(0.97, -0.2, 0)), MINE_X = V(-0.2, -0.97, 0);
const MINE_H = madd(madd(MINE_S, MINE_D, -(0.83 - 0.07)), ortho(MINE_X, MINE_D), -0.273);
const mineKeys = track([
  { t: 0, hit: true, L: MINE_H, D: MINE_D, X: MINE_X, slide: 0.17, pelvis: V(0.02, 0.83, 0.02), lean: 0.62, twist: 0.08, headPitch: 0.3 },
  { t: 0.08, hold: true, L: MINE_H, D: MINE_D, X: MINE_X, slide: 0.17, pelvis: V(0.02, 0.83, 0.02), lean: 0.62, twist: 0.08, headPitch: 0.3 },
  { t: 0.24, L: madd(MINE_H, V(-0.06, 0.16, 0), 1), D: norm(V(0.85, 0.5, 0)), X: V(0.5, -0.85, 0), slide: 0.3, pelvis: V(0.0, 0.88, 0.02), lean: 0.45, twist: 0.0, headPitch: 0.3 },
  { t: 0.52, L: V(0.14, 1.32, 0.1), D: norm(V(-0.3, 0.95, 0.02)), X: V(0.95, 0.3, 0), slide: 0.5, pelvis: V(-0.03, 0.96, 0.02), lean: 0.1, twist: -0.15, headPitch: 0.35 },
  { t: 0.66, hold: true, L: V(0.12, 1.36, 0.1), D: norm(V(-0.42, 0.9, 0.02)), X: V(0.9, 0.42, 0), slide: 0.5, pelvis: V(-0.04, 0.965, 0.02), lean: 0.08, twist: -0.18, headPitch: 0.35 },
  { t: 0.84, L: V(0.32, 1.12, 0.07), D: norm(V(0.35, 0.94, 0)), X: V(0.94, -0.35, 0), slide: 0.3, pelvis: V(0.0, 0.92, 0.02), lean: 0.32, twist: -0.02, headPitch: 0.3 },
]);
function mine(t, s) {
  const K = mineKeys(t / ACTS.mine.period), P = base(s, ACTS.mine.stance, K, t, ACTS.mine.period);
  const F = frameAt(mul(K.L, s), 0.07 * s, K.D, K.X);
  const J = solveHands(s, P, [onGrip(F, 'pick', 'butt', 'L', s), onGrip(F, 'pick', K.slide, 'R', s)]);
  return { J, tool: 'pick', frame: F };
}

// Pick (bare hands): squat, take a stone off the ground in both hands, stand with it at the belly,
// and set it down again.
const STONE_R = 0.075;
const pickKeys = track([
  { t: 0, hold: true, c: V(0.36, STONE_R, 0.02), pelvis: V(-0.15, 0.46, 0), lean: 0.88, headPitch: 0.2, curl: 0.55 },
  { t: 0.15, hold: true, c: V(0.36, STONE_R, 0.02), pelvis: V(-0.15, 0.46, 0), lean: 0.88, headPitch: 0.2, curl: 0.8 },
  { t: 0.45, c: V(0.32, 0.6, 0.02), pelvis: V(-0.05, 0.84, 0), lean: 0.3, headPitch: 0.25, curl: 0.8 },
  { t: 0.6, hold: true, c: V(0.3, 0.98, 0.02), pelvis: V(0.0, 0.96, 0), lean: 0.06, headPitch: 0.2, curl: 0.8 },
  { t: 0.72, hold: true, c: V(0.3, 0.98, 0.02), pelvis: V(0.0, 0.96, 0), lean: 0.06, headPitch: 0.2, curl: 0.8 },
]);
function pickStones(t, s) {
  const K = pickKeys(t / ACTS.pick.period), P = base(s, ACTS.pick.stance, K, t, ACTS.pick.period);
  P.kneePole = norm(V(1, 0.3, 0));
  const c = K.c, side = STONE_R * 0.92;
  const J = solveHands(s, P, [
    freeHand('L', madd(c, V(0, 0, -1), side - 0.03), V(1, 0, 0), 0.03, K.curl * 0.5, s),
    freeHand('R', madd(c, V(0, 0, 1), side - 0.03), V(1, 0, 0), 0.03, K.curl * 0.5, s),
  ]);
  return { J, tool: null, frame: null, items: [{ kind: 'stone', c: mul(c, s), r: STONE_R * s }] };
}

// Build: hammering a nail into a board at waist height. Two taps with the left hand pinching the
// nail upright, then the left hand moves to steady the board and two full strokes drive it home.
// The right hand grips near the end of the handle; taps come from the wrist and elbow, full strokes
// from the elbow and shoulder; at every blow the handle is level and the face square to the nail.
const NAIL = V(0.44, 0.8, -0.04), NAIL_H = [0.055, 0.047, 0.039, 0.02, 0.002];
const BUILD_D = norm(V(0.85, 0.0, -0.5));
const strokeKeys = (lift, ang) => {
  const imp = { L: V(0, 0, 0), D: BUILD_D, X: V(0, -1, 0) };
  const up = norm(madd(mul(BUILD_D, Math.cos(ang)), UP, Math.sin(ang)));
  const Xu = norm(madd(mul(UP, -Math.cos(ang)), BUILD_D, Math.sin(ang)));
  return track([
    { t: 0, hit: true, ...imp },
    { t: 0.14, hold: true, ...imp },
    { t: 0.55, L: V(-0.05 * lift, 0.16 * lift, 0.02 * lift), D: up, X: Xu },
    { t: 0.68, hold: true, L: V(-0.055 * lift, 0.17 * lift, 0.02 * lift), D: norm(madd(up, BUILD_D, -0.08)), X: Xu },
  ]);
};
const TAP = strokeKeys(0.3, 0.6), FULL = strokeKeys(1, 1.35);
const buildBody = track([
  { t: 0, pelvis: V(0.0, 0.94, 0.02), lean: 0.38, twist: 0.0, headPitch: 0.42, lh: V(0.44, 0.825, -0.065), lA: V(0, 1, 0), lR: 0.004, lc: 0.9 },
  { t: 0.45, hold: true, pelvis: V(0.0, 0.94, 0.02), lean: 0.38, twist: 0.0, headPitch: 0.42, lh: V(0.44, 0.825, -0.065), lA: V(0, 1, 0), lR: 0.004, lc: 0.9 },
  { t: 0.52, pelvis: V(0.0, 0.94, 0.02), lean: 0.32, twist: 0.1, headPitch: 0.4, lh: V(0.41, 0.86, -0.17), lA: V(0.3, 0.2, 1), lR: 0.03, lc: 0.2 },
  { t: 0.58, hold: true, pelvis: V(0.0, 0.94, 0.02), lean: 0.34, twist: 0.1, headPitch: 0.4, lh: V(0.4, 0.835, -0.22), lA: V(0.3, 0, 1), lR: 0.03, lc: 0.15 },
  { t: 0.96, hold: true, pelvis: V(0.0, 0.94, 0.02), lean: 0.34, twist: 0.1, headPitch: 0.4, lh: V(0.4, 0.835, -0.22), lA: V(0.3, 0, 1), lR: 0.03, lc: 0.15 },
]);
function build(t, s, o) {
  const T = ACTS.build.period, ph = frac(t / T), k = Math.min(3, Math.floor(ph * 4)), sp = ph * 4 - k;
  const B = buildBody(ph), P = base(s, ACTS.build.stance, B, t, ACTS.build.period);
  // the nail sinks at each blow; after the fourth the left hand sets a new one (phase 0.9 on)
  const sunk = NAIL_H[k] + (NAIL_H[k + 1] - NAIL_H[k]) * smooth(sp / 0.02);
  const h = k === 3 && ph > 0.9 ? NAIL_H[0] : sunk;
  // where the face will meet the nail: this blow's nail, then (on the way up) the next blow's
  const next = k < 3 ? NAIL_H[k + 1] : NAIL_H[0];
  const head = madd(NAIL, UP, sp < 0.14 ? sunk : NAIL_H[k + 1] + (next - NAIL_H[k + 1]) * smooth((sp - 0.14) / 0.4));
  if (o.bare) {
    // no hammer: press the piece home with the heels of both hands, rocking it
    const press = 0.5 + 0.5 * Math.cos(2 * Math.PI * frac(4 * ph));   // four rocks a cycle
    const J = solveHands(s, P, [
      freeHand('L', V(0.42, 0.86 + 0.03 * press, -0.14), V(0.3, 0, 1), 0.035, 0.15, s),
      freeHand('R', V(0.42, 0.86 + 0.03 * (1 - press), 0.06), V(0.3, 0, -1), 0.035, 0.15, s),
    ]);
    return { J, tool: null, frame: null, items: [{ kind: 'nail', p: mul(madd(NAIL, UP, 0.0), s), h: 0 }] };
  }
  const K = (k < 2 ? TAP : FULL)(sp);
  // the hand at the blow: the face centre on the nail head
  const Hb = madd(madd(head, BUILD_D, -(0.302 - 0.055)), UP, 0.046);
  const F = frameAt(mul(add(Hb, K.L), s), 0.055 * s, K.D, K.X);
  const J = solveHands(s, P, [onGrip(F, 'hammer', 'butt', 'R', s), freeHand('L', B.lh, B.lA, B.lR, B.lc, s)]);
  return { J, tool: 'hammer', frame: F, items: [{ kind: 'nail', p: mul(NAIL, s), h: h * s }] };
}

// Fish: standing on a bank over water, a gig held overhand in both hands, thumbs toward the tines,
// pointed down at the water. Long stillness while the tip tracks a fish, a short draw back, a fast
// two-handed thrust down along the shaft that puts the tines a hand's depth under the surface,
// a moment's hold, and the spear drawn back up.
const WATER_Y = -0.12;
const FISH_D = norm(V(0.62, -0.78, 0.0));
const FISH_R = V(0.18, 1.22, 0.07);        // the rear (right) hand, ready
const fishKeys = track([
  { t: 0, R: FISH_R, D: FISH_D, front: 0.98, pelvis: V(0, 0.95, 0), lean: 0.3, headPitch: 0.55, twist: 0.0 },
  { t: 0.28, R: madd(FISH_R, V(0.01, -0.02, -0.05), 1), D: norm(V(0.62, -0.78, -0.06)), front: 0.98, pelvis: V(0, 0.945, -0.01), lean: 0.32, headPitch: 0.6, twist: -0.04 },
  { t: 0.55, R: madd(FISH_R, V(0.02, -0.01, 0.04), 1), D: norm(V(0.6, -0.79, 0.05)), front: 0.98, pelvis: V(0, 0.945, 0.01), lean: 0.33, headPitch: 0.6, twist: 0.03 },
  { t: 0.7, hold: true, R: madd(FISH_R, V(-0.07, 0.08, 0.0), 1), D: norm(V(0.58, -0.81, 0.0)), front: 1.0, pelvis: V(-0.02, 0.96, 0), lean: 0.26, headPitch: 0.62, twist: 0.02 },
  { t: 0.76, hit: true, R: madd(FISH_R, FISH_D, 0.55), D: norm(V(0.6, -0.8, 0.0)), front: 0.72, pelvis: V(0.05, 0.88, 0), lean: 0.58, headPitch: 0.5, twist: -0.3 },
  { t: 0.84, hold: true, R: madd(FISH_R, FISH_D, 0.53), D: norm(V(0.6, -0.8, 0.0)), front: 0.73, pelvis: V(0.05, 0.885, 0), lean: 0.57, headPitch: 0.5, twist: -0.3 },
]);
function fish(t, s) {
  const K = fishKeys(t / ACTS.fish.period), P = base(s, ACTS.fish.stance, K, t, ACTS.fish.period);
  const F = frameAt(mul(K.R, s), 0.6 * s, K.D, V(0, 0, 1));
  const J = solveHands(s, P, [onGrip(F, 'spear', 'rear', 'R', s), onGrip(F, 'spear', K.front, 'L', s)]);
  return { J, tool: 'spear', frame: F, items: [{ kind: 'water', y: WATER_Y * s }] };
}

// Fish from a deck: the same spear-fishing from the edge of a pier, the water DECK_WATER (0.45 m)
// below the boards. The gig is held nearer its butt (the right hand 15 cm up the shaft, the left
// sliding at about half its length), pointed down more steeply, and thrust 20 cm so the tines go a
// hand's depth under.
const DECK_WATER = -0.45;
const DECK_D = norm(V(0.4, -0.92, 0.0)), DECK_R = V(0.16, 1.22, 0.07), DECK_GRIP = 0.15;
const deckKeys = track([
  { t: 0, R: DECK_R, D: DECK_D, front: 0.55, pelvis: V(0, 0.93, 0), lean: 0.34, headPitch: 0.65, twist: 0.0 },
  { t: 0.3, R: madd(DECK_R, V(0.01, -0.02, -0.05), 1), D: norm(V(0.4, -0.91, -0.06)), front: 0.55, pelvis: V(0, 0.925, -0.01), lean: 0.36, headPitch: 0.68, twist: -0.04 },
  { t: 0.56, R: madd(DECK_R, V(0.02, -0.01, 0.04), 1), D: norm(V(0.38, -0.92, 0.05)), front: 0.55, pelvis: V(0, 0.925, 0.01), lean: 0.37, headPitch: 0.68, twist: 0.03 },
  { t: 0.7, hold: true, R: madd(DECK_R, V(-0.04, 0.08, 0.0), 1), D: norm(V(0.38, -0.93, 0.0)), front: 0.58, pelvis: V(-0.02, 0.94, 0), lean: 0.3, headPitch: 0.68, twist: 0.02 },
  { t: 0.76, hit: true, R: madd(DECK_R, DECK_D, 0.2), D: DECK_D, front: 0.5, pelvis: V(0.04, 0.86, 0), lean: 0.52, headPitch: 0.6, twist: -0.2 },
  { t: 0.84, hold: true, R: madd(DECK_R, DECK_D, 0.19), D: DECK_D, front: 0.5, pelvis: V(0.04, 0.865, 0), lean: 0.51, headPitch: 0.6, twist: -0.2 },
]);
function fishDeck(t, s) {
  const A = ACTS['fish-deck'], K = deckKeys(t / A.period), P = base(s, A.stance, K, t, A.period);
  const F = frameAt(mul(K.R, s), DECK_GRIP * s, K.D, V(0, 0, 1));
  const J = solveHands(s, P, [onGrip(F, 'spear', DECK_GRIP, 'R', s), onGrip(F, 'spear', K.front, 'L', s)]);
  return { J, tool: 'spear', frame: F, items: [{ kind: 'water', y: DECK_WATER * s }] };
}

// The knife in the right hand: a hammer grip, thumb toward the blade, the blade along D with its
// edge toward X; G the grip point.
function knifeIn(G, D, X, s, curl = 1) {
  const F = frameAt(mul(G, s), 0.058 * s, D, X);
  return { F, hold: onGrip(F, 'knife', 'grip', 'R', s, 1, curl) };
}

// Forage: berries off a bush in front. With the knife: the left hand gathers a cluster, the knife
// cuts its stem with a short stroke away from the body, the cluster goes to a pouch at the left
// hip. Bare-handed: the right hand picks berry by berry and drops them into the cupped left hand,
// which empties into the pouch now and then.
const forageKeys = track([
  { t: 0, l: V(0.44, 0.84, -0.08), lc: 0.85, g: V(0.3, 0.86, 0.16), D: norm(V(0.85, -0.3, -0.2)), X: V(0, -1, 0), lean: 0.4, headPitch: 0.4, pelvis: V(0.01, 0.95, 0) },
  { t: 0.22, l: V(0.44, 0.84, -0.08), lc: 0.95, g: V(0.34, 0.86, 0.05), D: norm(V(0.5, 0.05, -0.85)), X: V(0.3, 1, 0), lean: 0.44, headPitch: 0.45, pelvis: V(0.01, 0.945, 0) },
  { t: 0.36, hit: true, l: V(0.44, 0.85, -0.08), lc: 0.95, g: V(0.38, 0.81, 0.05), D: norm(V(0.5, 0.05, -0.85)), X: V(0.3, 1, 0), lean: 0.44, headPitch: 0.45, pelvis: V(0.01, 0.945, 0) },
  { t: 0.62, l: V(0.08, 0.92, -0.3), lc: 0.6, g: V(0.28, 0.88, 0.18), D: norm(V(0.85, -0.3, -0.2)), X: V(0, -1, 0), lean: 0.12, headPitch: 0.3, pelvis: V(0, 0.96, 0) },
  { t: 0.8, l: V(0.36, 0.8, -0.04), lc: 0.4, g: V(0.3, 0.86, 0.17), D: norm(V(0.85, -0.3, -0.2)), X: V(0, -1, 0), lean: 0.42, headPitch: 0.42, pelvis: V(0.01, 0.95, 0) },
]);
const forageBare = track([
  { t: 0, r: V(0.44, 0.82, 0.06), rc: 0.3, l: V(0.32, 0.82, -0.02), lean: 0.4, headPitch: 0.45, pelvis: V(0.01, 0.95, 0) },
  { t: 0.18, r: V(0.47, 0.78, 0.04), rc: 0.9, l: V(0.32, 0.82, -0.02), lean: 0.42, headPitch: 0.45, pelvis: V(0.01, 0.95, 0) },
  { t: 0.36, r: V(0.34, 0.86, -0.0), rc: 0.9, l: V(0.32, 0.82, -0.02), lean: 0.3, headPitch: 0.42, pelvis: V(0.01, 0.95, 0) },
  { t: 0.46, r: V(0.34, 0.87, -0.0), rc: 0.3, l: V(0.32, 0.82, -0.02), lean: 0.3, headPitch: 0.42, pelvis: V(0.01, 0.95, 0) },
  { t: 0.64, r: V(0.45, 0.77, -0.02), rc: 0.3, l: V(0.32, 0.82, -0.02), lean: 0.44, headPitch: 0.45, pelvis: V(0.01, 0.95, 0) },
  { t: 0.78, r: V(0.46, 0.76, -0.04), rc: 0.9, l: V(0.32, 0.82, -0.02), lean: 0.44, headPitch: 0.45, pelvis: V(0.01, 0.95, 0) },
  { t: 0.92, r: V(0.36, 0.86, 0.0), rc: 0.9, l: V(0.32, 0.82, -0.02), lean: 0.3, headPitch: 0.42, pelvis: V(0.01, 0.95, 0) },
]);
function forage(t, s, o) {
  const ph = t / ACTS.forage.period;
  if (o.bare) {
    const K = forageBare(ph), P = base(s, ACTS.forage.stance, K, t, ACTS.forage.period);
    const J = solveHands(s, P, [freeHand('R', K.r, V(0, 0.4, -1), 0.006, K.rc, s), freeHand('L', K.l, V(1, 0, 0.2), 0.035, 0.45, s)]);
    return { J, tool: null, frame: null };
  }
  const K = forageKeys(ph), P = base(s, ACTS.forage.stance, K, t, ACTS.forage.period);
  const { F, hold } = knifeIn(K.g, K.D, K.X, s);
  const J = solveHands(s, P, [hold, freeHand('L', K.l, V(0.2, 1, 0.3), 0.008, K.lc, s)]);
  return { J, tool: 'knife', frame: F };
}

// Trap: setting a snare on a trail, down on the right knee. With the knife: whittling the
// trigger stick held in the left hand, three strokes along it away from the body. Bare-handed:
// tying the snare's loop, hands working round each other low over the ground, then a pull tight.
const KNEEL = { L: V(0.34, 0.08, -0.13), R: V(-0.4, 0.07, 0.13), toeR: V(-0.52, 0.0, 0.13), out: 0.1 };
const STICK_A = V(0.34, 0.42, -0.06), STICK_D = norm(V(0.7, 0.62, 0.25));
const trapKeys = track([
  { t: 0, k: 0, pelvis: V(-0.05, 0.53, 0.02), lean: 0.42, headPitch: 0.5 },
  { t: 0.24, hit: true, k: 1, pelvis: V(-0.05, 0.53, 0.02), lean: 0.44, headPitch: 0.5 },
  { t: 0.33, k: 0, pelvis: V(-0.05, 0.53, 0.02), lean: 0.42, headPitch: 0.5 },
  { t: 0.57, hit: true, k: 1, pelvis: V(-0.05, 0.53, 0.02), lean: 0.44, headPitch: 0.5 },
  { t: 0.66, k: 0, pelvis: V(-0.05, 0.53, 0.02), lean: 0.42, headPitch: 0.5 },
  { t: 0.9, hit: true, k: 1, pelvis: V(-0.05, 0.53, 0.02), lean: 0.44, headPitch: 0.5 },
]);
function trap(t, s, o) {
  const ph = t / ACTS.trap.period;
  const K = trapKeys(ph), P = base(s, KNEEL, K, t, ACTS.trap.period);
  P.kneePole = norm(V(1, 0.2, 0));
  const stick = { kind: 'stick', a: mul(STICK_A, s), b: mul(madd(STICK_A, STICK_D, 0.26), s), r: 0.009 * s };
  if (o.bare) {
    const w = 2 * Math.PI * frac(ph * 2), pull = smooth((frac(ph) - 0.8) / 0.12) * (1 - smooth((frac(ph) - 0.94) / 0.06));
    const c = V(0.34, 0.34, 0.0);
    const J = solveHands(s, P, [
      freeHand('L', add(c, V(0.03 * Math.cos(w), 0.03 * Math.sin(w), -0.05 - 0.09 * pull)), V(1, 0.3, 0.3), 0.004, 0.85, s),
      freeHand('R', add(c, V(-0.03 * Math.cos(w), -0.03 * Math.sin(w), 0.05 + 0.09 * pull)), V(1, 0.3, -0.3), 0.004, 0.85, s),
    ]);
    return { J, tool: null, frame: null, items: [{ kind: 'snare', c: mul(c, s) }] };
  }
  // the knife edge rides up the stick from near the hand to near the tip, the blade across it
  const along = 0.07 + 0.1 * K.k;
  const E = madd(STICK_A, STICK_D, along);                       // where the edge meets the stick
  const Dk = ortho(V(0.1, 0.3, -1), STICK_D);                    // the blade across the stick, pointing left
  const Xk = STICK_D;                                            // the edge facing up the stick, away from the body
  const G = madd(madd(E, Dk, -(0.16 - 0.058)), Xk, -0.0125 + 0.006);
  const { F, hold } = knifeIn(G, Dk, Xk, s);
  const J = solveHands(s, P, [hold, freeHand('L', madd(STICK_A, STICK_D, 0.02), STICK_D, 0.009, 1, s)]);
  return { J, tool: 'knife', frame: F, items: [stick] };
}

// Cook: seated by the fire, a board across the knees. With the knife: the left hand holds the food
// in a claw grip and the knife rocks down through it, slice after slice, the hand stepping back.
// Bare-handed: tearing the food apart and laying it out.
const SEAT = { L: V(0.44, 0.08, -0.13), R: V(0.44, 0.08, 0.13), toeL: V(0.6, 0.0, -0.14), toeR: V(0.6, 0.0, 0.14) };
const BOARD = V(0.36, 0.6, 0.0);
const cookKeys = track([
  { t: 0, d: 0, lean: 0.22, headPitch: 0.55, pelvis: V(0, 0.47, 0) },
  { t: 0.5, d: 1, lean: 0.22, headPitch: 0.55, pelvis: V(0, 0.47, 0) },
]);
function cook(t, s, o) {
  const ph = frac(t / ACTS.cook.period), K = cookKeys(ph), P = base(s, SEAT, K, t, ACTS.cook.period);
  P.kneePole = norm(V(1, 1, 0));
  if (o.bare) {
    const pull = smooth(frac(ph * 2) < 0.5 ? frac(ph * 2) * 2 : 2 - frac(ph * 2) * 2);
    const J = solveHands(s, P, [
      freeHand('L', V(0.33, 0.68, -0.03 - 0.05 * pull), V(0.2, 1, 0), 0.012, 0.9, s),
      freeHand('R', V(0.33, 0.68, 0.03 + 0.05 * pull), V(0.2, 1, 0), 0.012, 0.9, s),
    ]);
    return { J, tool: null, frame: null, items: [{ kind: 'board', c: mul(BOARD, s) }] };
  }
  // four slices a cycle: the knife tip stays near the board and the heel rocks down through the
  // food; the left hand steps back a slice each time and returns over the last
  const n = Math.floor(ph * 4), sp = ph * 4 - n, mv = smooth((sp - 0.4) / 0.5);
  const step = n < 3 ? -0.012 * (n + mv) : -0.036 * (1 - mv);
  const down = sp < 0.35 ? smooth(sp / 0.35) : 1 - smooth((sp - 0.45) / 0.55);
  const tipP = V(BOARD.x + 0.09, BOARD.y + 0.012, BOARD.z + 0.035 + step);
  const ang = 0.45 - 0.42 * down;                                     // the blade's tilt, heel up
  const D = norm(V(Math.cos(ang), -Math.sin(ang), -0.15));            // forward and down to the tip
  const X = V(0, -1, 0);
  const G = madd(tipP, D, -(0.214 - 0.058));
  const { F, hold } = knifeIn(G, D, X, s);
  const J = solveHands(s, P, [hold, freeHand('L', V(BOARD.x + 0.02, BOARD.y + 0.035, BOARD.z - 0.02 + step), V(1, 0.4, 0.4), 0.02, 0.75, s)]);
  return { J, tool: 'knife', frame: F, items: [{ kind: 'board', c: mul(BOARD, s) }] };
}

// Maintain: sharpening an axe at the tool bench. The axe lies flat with its bit toward the worker;
// the left hand pins the handle by the head, the right works a two-grit puck in small circles over
// the bevel, now and then lifting it to look along the edge.
const BENCH_Y = 0.82;
const BENCH_AXE = frameAt(V(0.56, BENCH_Y + 0.0168, 0.12 - 0.88 + 0.07), 0.07, V(0, 0, 1), V(-1, 0, 0));
function maintain(t, s) {
  const ph = frac(t / ACTS.maintain.period);
  const B = { pelvis: V(-0.02, 0.95, 0), lean: 0.42, headPitch: 0.55, twist: 0.12 };
  const P = base(s, ACTS.maintain.stance, B, t, ACTS.maintain.period);
  const item = { ...BENCH_AXE, o: BENCH_AXE.o.map((v) => v * s) };
  const bit = fp(item, [0.11 * s, 0.87 * s, 0]);
  const look = smooth((ph - 0.78) / 0.06) * (1 - smooth((ph - 0.92) / 0.06));
  const w = 2 * Math.PI * frac(ph * 6);
  const c = V(bit.x / s + 0.012 * Math.cos(w), BENCH_Y + 0.034 + 0.03 + 0.12 * look, bit.z / s + 0.018 * Math.sin(w));
  const puck = frameAt(mul(c, s), 0.0125 * s, V(0, 1, 0), V(1, 0, 0));
  const J = solveHands(s, P, [
    freeHand('R', madd(c, UP, 0.03), V(0.2, 0, -1), 0.028, 0.45, s),
    { side: 'L', C: handlePoint(item, 0.7 * s), A: fy(item), R: 0.0145 * s, curl: 0.8 },
  ]);
  return { J, tool: 'puck', frame: puck, items: [{ kind: 'bench', y: BENCH_Y * s }, { kind: 'tool', tool: 'axe', frame: item }] };
}

// Drill: a brace and bit boring down into a log in front, a turn of the crank a cycle. The left
// palm presses the head, the right hand turns the crank's sleeve round the drill's axis; the body
// stoops over the work and gives a little with each turn. The bit stays in its hole (its tip a
// fixed 6 cm down: the hole's depth is the host's to show).
const DRILL_S = V(0.42, 0.46, 0.1), DRILL_DEPTH = 0.06;
function drill(t, s) {
  const ph = frac(t / ACTS.drill.period), th = -2 * Math.PI * ph;
  const B = { pelvis: V(-0.12, 0.86 + 0.006 * Math.cos(th), 0.04 + 0.012 * Math.sin(th)), lean: 0.62, headPitch: 0.55, twist: 0.06 * Math.sin(th), chestLean: 0.08 };
  const P = base(s, ACTS.drill.stance, B, t, ACTS.drill.period);
  const tip = madd(DRILL_S, UP, -DRILL_DEPTH), o = madd(tip, UP, TOOL_GRIPS.brace.strike[1]);
  const F = frameOf(mul(o, s), V(Math.cos(th), 0, Math.sin(th)), V(0, -1, 0));
  const J = solveHands(s, P, [
    freeHand('L', madd(o, UP, 0.03), V(0.2, 0, 1), 0.028, 0.45, s),
    onGrip(F, 'brace', 'crank', 'R', s, -1, 1),
  ]);
  return { J, tool: 'brace', frame: F, items: [] };
}

// Till: a twist tiller worked into the soil in front: pushed down as it is twisted through 60
// degrees (from a quarter turn one way of square to the body to a third the other: further, and the
// T handle points at the body), held, pulled up and turned back, both hands on the T handle's grips, thumbs in.
const TILL_S = V(0.42, 0, 0.02);
const tillKeys = track([
  { t: 0, hold: true, d: 0.0, th: -0.45, pelvis: V(-0.04, 0.94, 0), lean: 0.22, headPitch: 0.5 },
  { t: 0.18, d: 0.05, th: -0.3, pelvis: V(-0.02, 0.9, 0), lean: 0.3, headPitch: 0.5 },
  { t: 0.45, d: 0.1, th: 0.55, pelvis: V(0.0, 0.88, 0), lean: 0.34, headPitch: 0.5 },
  { t: 0.58, hold: true, d: 0.1, th: 0.6, pelvis: V(0.0, 0.88, 0), lean: 0.34, headPitch: 0.5 },
  { t: 0.8, d: -0.05, th: 0.0, pelvis: V(-0.05, 0.95, 0), lean: 0.2, headPitch: 0.45 },
]);
function till(t, s) {
  const K = tillKeys(t / ACTS.till.period), P = base(s, ACTS.till.stance, K, t, ACTS.till.period);
  const len = TOOL_GRIPS.tiller.strike[1], o = V(TILL_S.x, len - K.d, TILL_S.z), a = Math.PI / 2 + K.th;
  const F = frameOf(mul(o, s), V(-Math.cos(a), 0, Math.sin(a)), V(0, -1, 0));
  const J = solveHands(s, P, [onGrip(F, 'tiller', 'left', 'L', s, 1, 1), onGrip(F, 'tiller', 'right', 'R', s, -1, 1)]);
  return { J, tool: 'tiller', frame: F, items: [] };
}

// Rake: a bow rake drawn back over the ground, the tines in the soil from 1.2 m out to 0.86 m,
// then lifted and pushed out again; the right hand at the end, the left forward on the handle,
// the handle steepening as the head comes in.
const RAKE_TIP = TOOL_GRIPS.rake.strike;
const rakeKeys = track([
  { t: 0, hold: true, hx: 1.2, hy: -0.01, a: 0.78, pelvis: V(0.02, 0.86, 0), lean: 0.64, headPitch: 0.4 },
  { t: 0.5, hx: 0.86, hy: -0.01, a: 0.92, pelvis: V(-0.05, 0.9, 0), lean: 0.4, headPitch: 0.5 },
  { t: 0.62, hold: true, hx: 0.88, hy: 0.09, a: 0.9, pelvis: V(-0.05, 0.93, 0), lean: 0.32, headPitch: 0.5 },
  { t: 0.88, hx: 1.17, hy: 0.06, a: 0.8, pelvis: V(0.0, 0.87, 0), lean: 0.58, headPitch: 0.42 },
]);
const RAKE_Z = -0.04;
function rake(t, s) {
  const K = rakeKeys(t / ACTS.rake.period), P = base(s, ACTS.rake.stance, K, t, ACTS.rake.period);
  const D = V(Math.cos(K.a), -Math.sin(K.a), 0), X = V(-Math.sin(K.a), -Math.cos(K.a), 0), Z = cross(X, D);
  const tip = V(K.hx, K.hy, RAKE_Z), o = madd(madd(madd(tip, X, -RAKE_TIP[0]), D, -RAKE_TIP[1]), Z, -RAKE_TIP[2]);
  const F = frameOf(mul(o, s), X, D);
  const J = solveHands(s, P, [onGrip(F, 'rake', 'rear', 'R', s, 1, 1), onGrip(F, 'rake', 'front', 'L', s, 1, 1)]);
  return { J, tool: 'rake', frame: F, items: [] };
}

// Tamp: a hand tamper lifted a third of a metre and dropped on the ground in front, over and over,
// the right hand at the top of the handle and the left lower down, thumbs up; the plate lands flat.
const TAMP_S = V(0.42, 0, 0.03);
const tampKeys = track([
  { t: 0, hit: true, h: 0.0, pelvis: V(-0.02, 0.87, 0), lean: 0.4, headPitch: 0.55 },
  { t: 0.1, hold: true, h: 0.0, pelvis: V(-0.02, 0.87, 0), lean: 0.4, headPitch: 0.55 },
  { t: 0.5, h: 0.3, pelvis: V(-0.06, 0.96, 0), lean: 0.14, headPitch: 0.45 },
  { t: 0.76, hold: true, h: 0.32, pelvis: V(-0.06, 0.965, 0), lean: 0.12, headPitch: 0.45 },
]);
function tamp(t, s) {
  const K = tampKeys(t / ACTS.tamp.period), P = base(s, ACTS.tamp.stance, K, t, ACTS.tamp.period);
  const o = V(TAMP_S.x, TOOL_GRIPS.tamper.strike[1] + K.h, TAMP_S.z);
  const F = frameOf(mul(o, s), V(1, 0, 0), V(0, -1, 0));
  const J = solveHands(s, P, [onGrip(F, 'tamper', 'top', 'R', s, -1, 1), onGrip(F, 'tamper', 'low', 'L', s, -1, 1)]);
  return { J, tool: 'tamper', frame: F, items: [] };
}

// Drive: a sledgehammer brought down on the top of a post in front, two-handed like the pickaxe:
// the left hand at the knob, the right sliding from near the head to meet it; raised to about head
// height and dropped, the face landing square on the post's top.
const DRIVE_S = V(1.0, 0.55, 0.02);
const DRIVE_D = norm(V(0.9, -0.35, 0)), DRIVE_X = V(-0.35, -0.9, 0);
const DRIVE_H = madd(madd(DRIVE_S, DRIVE_D, -(0.86 - 0.07)), ortho(DRIVE_X, DRIVE_D), -0.0825);
const driveKeys = track([
  { t: 0, hit: true, L: DRIVE_H, D: DRIVE_D, X: DRIVE_X, slide: 0.3, pelvis: V(0.02, 0.84, 0.02), lean: 0.55, twist: 0.06, headPitch: 0.35 },
  { t: 0.1, hold: true, L: DRIVE_H, D: DRIVE_D, X: DRIVE_X, slide: 0.3, pelvis: V(0.02, 0.84, 0.02), lean: 0.55, twist: 0.06, headPitch: 0.35 },
  { t: 0.28, L: madd(DRIVE_H, V(-0.08, 0.2, 0), 1), D: norm(V(0.75, 0.66, 0)), X: V(0.66, -0.75, 0), slide: 0.42, pelvis: V(0.0, 0.9, 0.02), lean: 0.38, twist: 0.0, headPitch: 0.3 },
  { t: 0.55, L: V(0.14, 1.34, 0.1), D: norm(V(-0.25, 0.97, 0.02)), X: V(0.97, 0.25, 0), slide: 0.55, pelvis: V(-0.03, 0.96, 0.02), lean: 0.1, twist: -0.12, headPitch: 0.35 },
  { t: 0.68, hold: true, L: V(0.12, 1.37, 0.1), D: norm(V(-0.36, 0.93, 0.02)), X: V(0.93, 0.36, 0), slide: 0.55, pelvis: V(-0.04, 0.965, 0.02), lean: 0.08, twist: -0.15, headPitch: 0.35 },
  { t: 0.85, L: V(0.36, 1.12, 0.07), D: norm(V(0.4, 0.92, 0)), X: V(0.92, -0.4, 0), slide: 0.4, pelvis: V(0.0, 0.92, 0.02), lean: 0.32, twist: -0.02, headPitch: 0.3 },
]);
function drive(t, s) {
  const K = driveKeys(t / ACTS.drive.period), P = base(s, ACTS.drive.stance, K, t, ACTS.drive.period);
  const F = frameAt(mul(K.L, s), 0.07 * s, K.D, K.X);
  const J = solveHands(s, P, [onGrip(F, 'sledge', 'butt', 'L', s), onGrip(F, 'sledge', K.slide, 'R', s)]);
  return { J, tool: 'sledge', frame: F, items: [] };
}

// Rip: a board on sawhorses (its top RIP_Y, 0.62 m, up) sawn along its length with the rip saw held at 60
// degrees, toe down and away, the forearm in line with the blade; the teeth face back and down,
// so the kerf grows toward the sawyer. The teeth stay on the kerf's end through the stroke (its
// point at the board's top is RIP_K), pushed down to cut and drawn back; the left hand holds the
// board beside the cut and the body bends over it.
const RIP_Y = 0.62, RIP_K = V(0.7, RIP_Y, 0.17);
const RIP_D = V(0.5, -Math.sqrt(3) / 2, 0), RIP_X = V(-Math.sqrt(3) / 2, -0.5, 0);
const ripKeys = track([
  { t: 0, hold: true, k: 0.6, pelvis: V(-0.02, 0.88, 0.02), lean: 0.52, twist: -0.12, headPitch: 0.45 },
  { t: 0.5, k: 0.34, pelvis: V(0.03, 0.86, 0.02), lean: 0.6, twist: -0.06, headPitch: 0.45 },
  { t: 0.56, hold: true, k: 0.33, pelvis: V(0.03, 0.86, 0.02), lean: 0.6, twist: -0.06, headPitch: 0.45 },
]);
function rip(t, s) {
  const K = ripKeys(t / ACTS.rip.period), P = base(s, ACTS.rip.stance, K, t, ACTS.rip.period);
  const F = frameOf(mul(madd(RIP_K, RIP_D, -K.k), s), RIP_X, RIP_D);
  const J = solveHands(s, P, [onGrip(F, 'saw', 'grip', 'R', s, 1, 1), freeHand('L', V(0.44, RIP_Y + 0.03, -0.02), V(1, 0, 0.2), 0.03, 0.4, s)]);
  return { J, tool: 'saw', frame: F, items: [] };
}

// Plane: a board on a bench beside the figure, to its right (the bench's front edge 0.16 m out, its
// top PLANE_TOP up), a jack plane pushed along it, the right hand
// on the tote and the left on the knob; down on the cut, lifted a little to come back.
const PLANE_TOP = BENCH_Y + 0.04, PLANE_Z = 0.25;
const planeKeys = track([
  { t: 0, hold: true, x: 0.1, lift: 0, pelvis: V(-0.06, 0.93, 0.04), lean: 0.38, twist: -0.08, sideLean: 0.03, headPitch: 0.5 },
  { t: 0.5, x: 0.44, lift: 0, pelvis: V(0.12, 0.89, 0.05), lean: 0.58, twist: 0.0, sideLean: 0.06, headPitch: 0.5 },
  { t: 0.58, hold: true, x: 0.45, lift: 0.015, pelvis: V(0.12, 0.89, 0.05), lean: 0.58, twist: 0.0, sideLean: 0.06, headPitch: 0.5 },
  { t: 0.92, x: 0.11, lift: 0.015, pelvis: V(-0.05, 0.93, 0.04), lean: 0.4, twist: -0.08, sideLean: 0.03, headPitch: 0.5 },
]);
function planeAct(t, s) {
  const K = planeKeys(t / ACTS.plane.period), P = base(s, ACTS.plane.stance, K, t, ACTS.plane.period);
  const F = frameOf(mul(V(K.x, PLANE_TOP + Math.max(0, K.lift), PLANE_Z), s), V(0, -1, 0), V(1, 0, 0));   // the sole never sinks into the board
  const J = solveHands(s, P, [onGrip(F, 'plane', 'tote', 'R', s, 1, 1), onGrip(F, 'plane', 'knob', 'L', s, 1, 0.5)]);
  return { J, tool: 'plane', frame: F, items: [{ kind: 'bench', y: BENCH_Y * s }] };
}

/* ============================== REGISTRY ============================== */

// Each act: its tool (null: bare hands), whether the tool is optional, its cycle (s), stance
// and the target point in the figure frame (metres, scale 1).
export const ACTS = {
  chop: { tool: 'axe', period: 1.5, fn: chop, target: CHOP_S,
    stance: { L: V(0.05, 0.08, -0.17), R: V(-0.1, 0.08, 0.17), out: 0.25 } },
  mine: { tool: 'pick', period: 1.6, fn: mine, target: MINE_S,
    stance: { L: V(0.12, 0.08, -0.18), R: V(-0.1, 0.08, 0.19), out: 0.25 } },
  pick: { tool: null, period: 2.6, fn: pickStones, target: V(0.36, 0, 0.02),
    stance: { L: V(0.02, 0.08, -0.2), R: V(-0.04, 0.08, 0.2), out: 0.35 } },
  build: { tool: 'hammer', optional: true, period: 3.0, fn: build, target: NAIL,
    stance: { L: V(0.06, 0.08, -0.16), R: V(-0.08, 0.08, 0.15), out: 0.2 } },
  fish: { tool: 'spear', period: 4.0, fn: fish, target: V(1.3, WATER_Y, 0.07),
    stance: { L: V(0.14, 0.08, -0.14), R: V(-0.12, 0.08, 0.17), out: 0.25 } },
  forage: { tool: 'knife', optional: true, period: 2.6, fn: forage, target: V(0.44, 0.84, -0.04),
    stance: { L: V(0.04, 0.08, -0.15), R: V(-0.04, 0.08, 0.15), out: 0.2 } },
  trap: { tool: 'knife', optional: true, period: 2.4, fn: trap, target: V(0.42, 0, 0) },
  cook: { tool: 'knife', optional: true, period: 1.6, fn: cook, target: BOARD },
  maintain: { tool: 'puck', period: 4.0, fn: maintain, target: V(0.45, BENCH_Y, 0.11),
    stance: { L: V(0.02, 0.08, -0.16), R: V(-0.06, 0.08, 0.16), out: 0.2 } },
  drill: { tool: 'brace', period: 1.4, fn: drill, target: DRILL_S,
    stance: { L: V(0.04, 0.08, -0.18), R: V(-0.12, 0.08, 0.2), out: 0.25 } },
  till: { tool: 'tiller', period: 2.8, fn: till, target: TILL_S,
    stance: { L: V(0.02, 0.08, -0.2), R: V(-0.06, 0.08, 0.2), out: 0.25 } },
  rake: { tool: 'rake', period: 2.6, fn: rake, target: V(1.0, 0, RAKE_Z),
    stance: { L: V(0.1, 0.08, -0.17), R: V(-0.14, 0.08, 0.17), out: 0.25 } },
  tamp: { tool: 'tamper', period: 1.6, fn: tamp, target: TAMP_S,
    stance: { L: V(0.02, 0.08, -0.19), R: V(-0.06, 0.08, 0.19), out: 0.25 } },
  'fish-deck': { tool: 'spear', period: 4.0, fn: fishDeck, target: V(0.85, DECK_WATER, 0.07),
    stance: { L: V(0.12, 0.08, -0.15), R: V(-0.12, 0.08, 0.17), out: 0.25 } },
  drive: { tool: 'sledge', period: 1.8, fn: drive, target: DRIVE_S,
    stance: { L: V(0.12, 0.08, -0.18), R: V(-0.1, 0.08, 0.19), out: 0.25 } },
  rip: { tool: 'saw', period: 1.3, fn: rip, target: RIP_K,
    stance: { L: V(0.1, 0.08, -0.2), R: V(-0.16, 0.08, 0.14), out: 0.25 } },
  plane: { tool: 'plane', period: 1.8, fn: planeAct, target: V(0.3, PLANE_TOP, PLANE_Z),
    stance: { L: V(0.08, 0.08, -0.22), R: V(-0.14, 0.08, 0.06), out: 0.2 } },
};

// The pose of act at time t (seconds) for a figure of scale s:
// { J (buildPose joints, with J.hands), tool (name or null), frame (the tool's frame, or null) }.
// opts.bare: do the act without its tool (only for acts whose tool is optional).
export function toolUse(act, t, s = 1, opts = {}) {
  const A = ACTS[act];
  if (!A) throw new Error(`toolUse: unknown act "${act}" (known: ${Object.keys(ACTS).join(', ')})`);
  if (opts.bare && A.tool && !A.optional) throw new Error(`toolUse: ${act} cannot be done bare-handed`);
  return A.fn(t, s, opts);
}
