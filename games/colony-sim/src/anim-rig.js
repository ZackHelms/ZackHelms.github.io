/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/rig.mjs at commit 59c5b96 (the zmh-anim kit, skill zmh-anim:procedural-animation).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// rig.mjs - dependency-free procedural humanoid rig kernels.
//
// Provenance: transcribed from Animation Rigs (ZackHelms/ZackHelms.github.io,
// games/animation-rigs/index.html) at commit 95d1f97. MIT License,
// Copyright (c) 2026 Zack Helms.
//
// Contents: vector helpers, two-bone IK with soft reach, the 22-point stick-figure pose
// builder, the Winter/Dempster segment table and whole-body centre of mass, a critically
// damped spring, the trunk and yaw inertia models, and the A005 turn-rate limiter.
//
// Deterministic: no randomness, no clock. Expression order is kept verbatim from the
// source so numbers match the game to the last bit (a re-associated sum moves decimals).

/* ============================== MATH ============================== */
const V = (x, y, z) => ({ x, y, z });
const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
const madd = (a, b, s) => V(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => { const l = len(a) || 1; return V(a.x / l, a.y / l, a.z / l); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerpV = (a, b, t) => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// Every export is a declaration (`export const` / `export function`), never an export list:
// single-file hosts bundle by stripping the `export` keyword from declarations, and a bare
// `export { ... };` line survives that and breaks their build (Colony Sim, 2026-11-28).
export const UP = Object.freeze(V(0, 1, 0));

export const vec = Object.freeze({ V, add, sub, mul, madd, dot, cross, len, norm, lerp, lerpV, clamp, wrapAngle });

/* ============================== IK ============================== */

// Two-bone IK: returns [middle joint, end joint]. The end is pulled back
// onto the reachable shell when the target is out of range.
// soft (A002): within `soft` of full extension the reach eases in exponentially, so a
// limb never snaps straight and the joint never whips across the singular point.
export function ik2(root, target, a, b, pole, soft) {
  const d = sub(target, root); let dist = len(d);
  const dir = dist > 1e-6 ? mul(d, 1 / dist) : V(0, -1, 0);
  if (soft) { const ds = a + b - soft; if (dist > ds) dist = ds + soft * (1 - Math.exp(-(dist - ds) / soft)); }
  dist = clamp(dist, Math.abs(a - b) + 1e-3, a + b - 1e-4);
  const ca = (a * a + dist * dist - b * b) / (2 * a * dist);
  const along = a * ca, h = Math.sqrt(Math.max(0, a * a - along * along));
  let pd = sub(pole, mul(dir, dot(pole, dir)));
  if (len(pd) < 1e-5) pd = Math.abs(dir.y) < 0.9 ? cross(dir, UP) : V(1, 0, 0);
  pd = norm(pd);
  return [add(madd(root, dir, along), mul(pd, h)), madd(root, dir, dist)];
}

// sagPoles (A002): bend in the limb's own sagittal plane, a quarter turn from the limb
// direction about the body's side axis `r`, so the pole can never line up with the limb.
// (`r` is the source's closed-over side axis, here the first parameter.)
export function sagittalPole(r, a, b, sign, out) {
  return madd(norm(cross(r, norm(sub(b, a)))), r, sign * out);
}

/* ============================== POSE ============================== */

// Output order of buildPose: 21 joints + a nose tip.
export const JOINTS = Object.freeze([
  'pelvis', 'spine', 'chest', 'neck', 'head',
  'shoulderL', 'elbowL', 'wristL', 'handL',
  'shoulderR', 'elbowR', 'wristR', 'handR',
  'hipL', 'kneeL', 'ankleL', 'toeL',
  'hipR', 'kneeR', 'ankleR', 'toeR',
  'nose',
]);

// Bone lengths at scale 1 (metres).
export const BONES = Object.freeze({ thigh: 0.45, shank: 0.44, upperArm: 0.29, forearm: 0.26, foot: 0.15, hand: 0.08 });

// Builds the 21 joints (+ a nose point) from a parameter block P. Every limb is IK.
export function buildPose(s, P) {
  const f = P.f, u = P.u, r = norm(cross(f, u));
  const lean = P.lean || 0, cl = lean * 1.25 + (P.chestLean || 0);
  let sd = norm(add(mul(u, Math.cos(lean)), mul(f, Math.sin(lean))));
  let cd = norm(add(mul(u, Math.cos(cl)), mul(f, Math.sin(cl))));
  if (P.sideLean) { sd = norm(madd(sd, r, Math.sin(P.sideLean))); cd = norm(madd(cd, r, Math.sin(P.sideLean * 1.4))); }
  const pel = P.pelvis;
  const spine = madd(pel, sd, 0.2 * s), chest = madd(spine, cd, 0.26 * s), neck = madd(chest, cd, 0.1 * s);
  const fp = norm(cross(cd, r));
  const hp = P.headPitch || 0;
  const hd = norm(add(mul(cd, Math.cos(hp)), mul(fp, Math.sin(hp))));
  const head = madd(neck, hd, 0.13 * s);
  const hy = P.headYaw || 0, nf = norm(cross(hd, r));
  const nose = madd(head, norm(add(mul(nf, Math.cos(hy)), mul(r, Math.sin(hy)))), 0.17 * s);
  const tw = P.twist || 0;
  const rs = add(mul(r, Math.cos(tw)), mul(fp, Math.sin(tw)));
  const shY = -0.035 * s + (P.breath || 0);
  const shL = madd(madd(chest, rs, -0.18 * s), cd, shY), shR = madd(madd(chest, rs, 0.18 * s), cd, shY);
  const fpp = norm(cross(sd, r)); let rp = add(mul(r, Math.cos(-tw * 0.5)), mul(fpp, Math.sin(-tw * 0.5)));
  if (P.roll) rp = norm(add(mul(rp, Math.cos(P.roll)), mul(u, -Math.sin(P.roll))));   // +roll drops the right hip
  const hipL = madd(madd(pel, rp, -0.1 * s), sd, -0.04 * s), hipR = madd(madd(pel, rp, 0.1 * s), sd, -0.04 * s);
  const kp = P.kneePole || f;
  const sk = P.softIK ? 0.025 * s : 0;
  // P.kneeL / P.kneeR (optional): a direction that knee should point, overriding both rules above
  const [knL, anL] = ik2(hipL, P.ankL, 0.45 * s, 0.44 * s, P.kneeL || (P.sagPoles ? sagittalPole(r, hipL, P.ankL, -1, 0.12) : madd(kp, r, -0.12)), sk);
  const [knR, anR] = ik2(hipR, P.ankR, 0.45 * s, 0.44 * s, P.kneeR || (P.sagPoles ? sagittalPole(r, hipR, P.ankR, 1, 0.12) : madd(kp, r, 0.12)), sk);
  const defToe = norm(add(mul(f, 0.9), mul(u, -0.45)));
  const toeL = madd(anL, P.toeL ? norm(sub(P.toeL, anL)) : defToe, 0.15 * s);
  const toeR = madd(anR, P.toeR ? norm(sub(P.toeR, anR)) : defToe, 0.15 * s);
  const ep = P.elbowPole || add(mul(f, -1), mul(u, -0.3));
  const arm = (sh, sg, A, grip, w) => {
    A = A || { sw: 0, reach: 0.52 * s, out: 0.06 * s };
    const rest = madd(add(sh, mul(add(mul(u, -Math.cos(A.sw)), mul(f, Math.sin(A.sw))), A.reach)), r, sg * A.out);
    const tgt = grip ? lerpV(rest, grip, w == null ? 1 : w) : rest;
    const own = sg < 0 ? P.poleL : P.poleR;   // a direction the elbow should point, when given
    const dflt = P.sagPoles ? madd(mul(norm(cross(r, norm(sub(tgt, sh)))), -1), r, sg * 0.5) : madd(ep, r, sg * 0.5);
    // ... taken on by a weight (poleWL / poleWR, 0-1; 1 when not given), so an elbow eases onto it
    const ow = sg < 0 ? P.poleWL : P.poleWR;
    const pole = own ? (ow == null || ow >= 1 ? own : lerpV(norm(dflt), own, Math.max(0, ow))) : dflt;
    const [el, wr] = ik2(sh, tgt, 0.29 * s, 0.26 * s, pole, P.softIK ? 0.035 * s : 0);
    return [el, wr, madd(wr, norm(sub(wr, el)), 0.08 * s)];
  };
  const [elL, wrL, haL0] = arm(shL, -1, P.armL, P.gripL, P.wL);
  const [elR, wrR, haR0] = arm(shR, 1, P.armR, P.gripR, P.wR);
  const hL = P.handL ? handFrame(P.handL, elL, wrL) : null, hR = P.handR ? handFrame(P.handR, elR, wrR) : null;
  const haL = hL ? madd(wrL, hL.dir, 0.08 * s) : haL0, haR = hR ? madd(wrR, hR.dir, 0.08 * s) : haR0;
  const J = [pel, spine, chest, neck, head, shL, elL, wrL, haL, shR, elR, wrR, haR, hipL, knL, anL, toeL, hipR, knR, anR, toeR, nose];
  if (hL || hR) J.hands = { L: hL, R: hR };
  return J;
}

// A hand set by P.handL / P.handR = { thumb, dir, curl, grip } (all optional but thumb):
//  thumb - the way the thumb side of the hand points (for a grip, along the handle toward
//          the end the thumb faces); made perpendicular to dir.
//  dir   - the way the fingers point from the wrist (unit). Omitted: the forearm's own
//          direction with its component along thumb removed, so the wrist bends no more
//          than the grip needs and the hand only rolls.
//  curl  - 0 open (the rest hand), 1 closed round a handle of radius grip (metres).
//  grip  - the radius the fingers close round (default 0.016 m, a tool handle).
// The palm faces the way handedness puts it: for the right hand -cross(thumb, -dir).
// Returns the resolved { dir, thumb, curl, grip }; buildPose puts it on J.hands.
function handFrame(H, el, wr) {
  let dir = H.dir ? norm(H.dir) : norm(sub(wr, el));
  const t0 = norm(H.thumb);
  if (!H.dir) { const d = sub(dir, mul(t0, dot(dir, t0))); dir = Math.hypot(d.x, d.y, d.z) > 1e-6 ? norm(d) : dir; }
  const th = sub(t0, mul(dir, dot(t0, dir)));
  return Object.freeze({ dir, thumb: norm(th), curl: H.curl == null ? 1 : H.curl, grip: H.grip == null ? 0.016 : H.grip });
}

/* ============================== MASS ============================== */

// Segment masses as fractions of body mass, and where each segment's own centre of
// mass sits along it from the proximal joint (Winter, "Biomechanics and Motor Control
// of Human Movement", after Dempster 1955). [proximal, distal, mass, com fraction].
// Indices refer to buildPose's output (JOINTS order).
export const SEGMENTS = Object.freeze([
  [3, 4, 0.081, 0.8], [0, 2, 0.497, 0.5],
  [5, 6, 0.028, 0.436], [6, 7, 0.016, 0.43], [7, 8, 0.006, 0.5], [9, 10, 0.028, 0.436], [10, 11, 0.016, 0.43], [11, 12, 0.006, 0.5],
  [13, 14, 0.1, 0.433], [14, 15, 0.0465, 0.433], [15, 16, 0.0145, 0.5], [17, 18, 0.1, 0.433], [18, 19, 0.0465, 0.433], [19, 20, 0.0145, 0.5],
].map((row) => Object.freeze(row)));

// Whole-body centre of mass of a pose J (the array buildPose returns).
export function centerOfMass(J) {
  let x = 0, y = 0, z = 0;
  for (const g of SEGMENTS) { const a = J[g[0]], b = J[g[1]], m = g[2], t = g[3]; x += m * (a.x + (b.x - a.x) * t); y += m * (a.y + (b.y - a.y) * t); z += m * (a.z + (b.z - a.z) * t); }
  return V(x, y, z);
}

/* ============================== SPRING ============================== */

// Critically damped spring toward a target: unlike a first-order lag, a step in the
// target produces no step in velocity, so a moving target never jolts what follows it.
// The position lives at o[k] and the velocity at o[k + 'V']. Semi-implicit Euler.
export function springStep(o, k, target, dt, w) {
  const v = o[k + 'V'] || 0, x = o[k], a = w * w * (target - x) - 2 * w * v, nv = v + a * dt;
  o[k + 'V'] = nv; o[k] = x + nv * dt;
}

/* ============================== PHYSICS CONSTANTS ============================== */

// Gravity and the foot-floor friction coefficient (the source's sub-step and hip fields
// belong to its physStep, which is not transcribed).
export const PHYSICS = Object.freeze({ g: 9.81, mu: 0.9 });

// Segment radii about their own long axis (m), parallel to SEGMENTS (assumed: a typical
// adult's limb and trunk girths, the trunk as a 0.13 m cylinder).
export const SEGMENT_RADII = Object.freeze([0.09, 0.13, 0.045, 0.035, 0.03, 0.045, 0.035, 0.03, 0.075, 0.05, 0.035, 0.075, 0.05, 0.035]);

// rFoot: effective foot contact radius for friction torque (assumed 3 cm).
// latWalk/latRun: lateral acceleration a walk/run can lean into (m/s^2, assumed).
// jWalk/jRun: lateral jerk limits (m/s^3, assumed): the sideways force builds over about a step.
export const TURN_LIMITS = Object.freeze({ rFoot: 0.03, latWalk: 1.8, latRun: 5, jWalk: 5, jRun: 15 });

/* ============================== INERTIA MODELS ============================== */

// The neutral pose both models are summed on (exactly the source's).
const neutralPose = () => buildPose(1, { pelvis: V(0, 0.985, 0), f: V(1, 0, 0), u: UP, ankL: V(0, 0.08, -0.1), ankR: V(0, 0.08, 0.1), softIK: true, sagPoles: true });

let HAT = null;
// The trunk as one rigid body: its share of the body mass, the height of its centre of mass above
// the pelvis joint and its moment of inertia about the hips, summed from the segment table on an
// upright neutral pose (per unit body mass at scale 1; a figure of scale s has r*s and I*s^2).
// Irel is the inertia the WHOLE body shows to a trunk rotation (two-body reduced inertia plus the
// trunk's own): the angular momentum the ground has to supply when the trunk pitches.
export function trunkModel() {
  if (HAT) return HAT;
  const J = neutralPose();
  let m = 0, my = 0, I = 0;
  for (const g of SEGMENTS) {
    if (g[0] >= 13) continue;                                          // the legs are the other body
    const a = J[g[0]], b = J[g[1]], c = lerpV(a, b, g[3]), L = len(sub(b, a)), dx = c.x - J[0].x, dy = c.y - J[0].y;
    m += g[2]; my += g[2] * dy; I += g[2] * (dx * dx + dy * dy + L * L / 12);
  }
  const r = my / m;
  HAT = Object.freeze({ m, r, I, Irel: m * (1 - m) * r * r + (I - m * r * r) });
  return HAT;
}

let YAWM = null;
// Moment of inertia about the vertical (per unit body mass, scale 1) and the twisting
// angular acceleration a foot's floor friction can hold (alpha, rad/s^2, scale 1).
export function yawModel() {
  if (YAWM) return YAWM;
  const J = neutralPose();
  const C = centerOfMass(J); let I = 0;
  SEGMENTS.forEach((g, i) => {
    const a = J[g[0]], b = J[g[1]], c = lerpV(a, b, g[3]), d = sub(b, a), L2 = dot(d, d) || 1e-9, sh = (d.x * d.x + d.z * d.z) / L2, r = SEGMENT_RADII[i];
    I += g[2] * ((c.x - C.x) ** 2 + (c.z - C.z) ** 2 + L2 / 12 * sh + 0.5 * r * r * (1 - sh));   // per unit body mass, scale 1
  });
  // a foot's friction torque about its pivot: mu m g x an effective contact radius (assumed 3 cm)
  YAWM = Object.freeze({ I, alpha: PHYSICS.mu * PHYSICS.g * TURN_LIMITS.rFoot / I });
  return YAWM;
}

/* ============================== TURNS (A005) ============================== */

// how much of a runner's turn this is: a runner slowed to a jog for a corner turns like a walker
export const turnGait = (speed, scale, runAmt) => Math.min(runAmt, clamp((speed / scale - 1.6) / 1.6, 0, 1));

// One frame of the turn-rate limiter. st = { yaw, yawRate } is mutated; err is the
// wrapped heading error (target - yaw); o = { speed, scale = 1, runAmt = 0 }.
// The turn rate is a state with inertia: it cannot jump, and it is capped so the turn can
// always still be stopped in the heading left (no overshoot).
// CALLER CONTRACT: the source reset yawRate to 0 when a figure returned from a ladder or a
// fall (no spin carried over), using a clock. This module has no clock, so the caller must
// set st.yawRate = 0 whenever a figure re-enters locomotion.
export function turnStep(st, dt, err, o) {
  const { speed, scale = 1, runAmt = 0 } = o;
  const ra = runAmt, v = Math.max(speed, 0.1), Y = yawModel(), gf = turnGait(speed, scale, runAmt);
  const aLat = lerp(TURN_LIMITS.latWalk, TURN_LIMITS.latRun, gf), jLat = lerp(TURN_LIMITS.jWalk, TURN_LIMITS.jRun, gf);
  const wCap = Math.min(lerp(4, 7, ra), Math.max(1.5, aLat / v));          // as A004 on the spot, the lean's cap moving
  const aMax = Math.min(Y.alpha / scale, jLat / v);                         // inertia on the spot, the feet's build-up moving
  // the turn rate that can still be stopped in the heading left to turn (no overshoot)
  const wDes = Math.sign(err) * Math.min(wCap, Math.sqrt(1.7 * aMax * Math.abs(err)), Math.abs(err) * 14);
  const w0 = st.yawRate || 0, w = w0 + clamp(wDes - w0, -aMax * dt, aMax * dt);
  st.yawRate = w; st.yaw = wrapAngle(st.yaw + w * dt);
}
