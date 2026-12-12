/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/moves.mjs at commit dc03cd4 (the zmh-anim kit, skill zmh-anim:procedural-animation).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// moves.mjs - whole-body moves: sitting, lying, squatting, talking, looking round, washing, carrying,
// and getting past things in the way (ducking under a pole at head, chest or knee height, stepping or
// climbing over a low or a waist-high wall, stepping or climbing up onto a ledge, a flight of stairs).
// The stationary poses began as Colony Sim's own (games/colony-sim/src/rig.js workPose and pose at
// ZackHelms.github.io 3abfb7c); the moves past obstructions are new. Each is a unit that can be
// looked at and improved on its own in the library (library/anim/moves.md).
//
// move(name, t, s) -> { J, items, contacts }
//   J        buildPose's 22 joints (with J.hands: every move closes or opens both hands)
//   items    loose things in the scene this frame: { kind: 'log' | 'stone' | 'sack' | 'bundle', ... }
//   contacts which feet and hands bear on something this frame (tests check they do not slide)
// MOVES[name]: { period (s), loop: true for a cycle in place, false for a pass that travels,
//   travel V (where the figure ends up, from where it started, at scale 1), obstacle (what the move
//   gets past: { kind: 'pole', y, r } a horizontal pole along z at x = 0, or { kind: 'wall' |
//   'ledge' | 'stairs', ... } a box), and props for the library's set dressing }.
// A pass starts standing with the pelvis at x = START and ends standing at x = START + travel.x
// facing +x; a host plays it from the moment its settler is START metres short of the obstruction
// (the obstruction's near face for a wall or ledge, its axis for a pole) and moves the settler by
// travel when it ends. A cycle loops: its first and last frames are the same.
//
// Figure frame: as tooluse.mjs, the figure at the origin facing +x, its right +z, metres at scale s
// = 1 (everything scales with s), the ground at y = 0.
//
// How a move is made: the body is a set of keyed channels (the pelvis, a whole-body pitch for moves
// that go down on the ground, the spine's lean, the chest's lean, the head, the arms) joined by
// cubic curves; each foot and each hand that touches something has a plan of contacts, held still
// while it bears weight and carried between them on a curve through a chosen point (so a foot
// clears a wall it steps over), with the heel peeling before a foot lifts. buildPose does the rest.
//
// MIT License, Copyright (c) 2026 Zack Helms.

import { buildPose, vec } from './anim-rig.js';
import { track } from './anim-tooluse.js';

const { V, add, sub, mul, madd, dot, cross, norm, lerp, lerpV } = vec;
const UP = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const mjerk = (x) => { x = clamp01(x); return x * x * x * (10 - 15 * x + 6 * x * x); };   // minimum jerk
const frac = (x) => x - Math.floor(x);
const vlen = (a) => Math.hypot(a.x, a.y, a.z);

// The module's version: bump it when a change alters a move, and say what changed in the library notes.
export const MOVES_VERSION = 15;   // 15 (2026-12-11): shutter-open and shutter-shut, made for zmh-materials' ventcabin window (SHUTTER, windowOf); 14 (2026-12-09): bed-in, bed-out and sleep-bed, a turn about the vertical (yaw), sleep's and collapsed's legs uncrossed; 13 (2026-12-09): fill-tub, lever and shower; 12 (2026-12-08): carry-buckets and carry-bucket; 11 (2026-12-08): drink, drink-water, fill and pour; 10 (2026-12-08): swim, tread, swim-off and swim-stand; 9 (2026-12-08): bathe made for the water's depth; 8 (2026-12-07): ladder-up and ladder-down;2 (2026-12-06): bathe's scoop reaches the water; 3 (2026-12-06): set-down reaches the ground, the dragged log rides the hand; 4 (2026-12-07): step-up and climb-up made for the ledge's height, climb-down; 5 (2026-12-07): stairs made for a flight, stairs-down; 6 (2026-12-07): row and sit-boat; 7 (2026-12-07): make-rope and lash (tools/moves-gif.mjs CHANGES)

// Where a pass starts: the pelvis this far before the obstruction (m, scale 1).
export const START = -2.0;
// Ankle height above a sole on the ground, and a flat foot's pitch (the ankle 0.08 above a toe 0.15 away).
const ANK = 0.08, FLAT = Math.asin(0.067 / 0.15);

/* ============================== CURVES ============================== */

const toArr = (v) => (typeof v === 'number' ? [v] : [v.x, v.y, v.z]);
const fromArr = (a, like) => (typeof like === 'number' ? a[0] : V(a[0], a[1], a[2]));

// Keys on absolute time [{ t, hold?, ...channels }] (sorted, every key carrying the same channels),
// joined by cubic Hermite curves whose tangents come from the neighbours (zero at the ends and at a
// hold key, so a hold is reached and left at rest). Outside the keys the end values hold.
export function curve(keys) {
  const names = Object.keys(keys[0]).filter((k) => k !== 't' && k !== 'hold');
  const n = keys.length;
  for (const k of keys) for (const nm of names) if (k[nm] == null) throw new Error(`curve: key at t ${k.t} lacks "${nm}"`);
  const tan = (i, nm) => {
    if (i === 0 || i === n - 1 || keys[i].hold) return toArr(keys[i][nm]).map(() => 0);
    const a = toArr(keys[i - 1][nm]), b = toArr(keys[i + 1][nm]), dt = keys[i + 1].t - keys[i - 1].t;
    const c = toArr(keys[i][nm]);
    // monotone: no overshoot where the channel turns round
    return a.map((x, j) => ((b[j] - c[j]) * (c[j] - x) <= 0 ? 0 : (b[j] - x) / dt));
  };
  return (t) => {
    if (t <= keys[0].t) return pick(keys[0], names);
    if (t >= keys[n - 1].t) return pick(keys[n - 1], names);
    let i = 0;
    while (keys[i + 1].t <= t) i++;
    const h = keys[i + 1].t - keys[i].t, u = (t - keys[i].t) / h;
    const h00 = 2 * u ** 3 - 3 * u * u + 1, h10 = u ** 3 - 2 * u * u + u, h01 = -2 * u ** 3 + 3 * u * u, h11 = u ** 3 - u * u;
    const out = {};
    for (const nm of names) {
      const a = toArr(keys[i][nm]), b = toArr(keys[i + 1][nm]), ma = tan(i, nm), mb = tan(i + 1, nm);
      out[nm] = fromArr(a.map((x, j) => h00 * x + h10 * h * ma[j] + h01 * b[j] + h11 * h * mb[j]), keys[0][nm]);
    }
    return out;
  };
}
const pick = (k, names) => { const o = {}; for (const nm of names) o[nm] = k[nm]; return o; };

// Fill each key's missing channels from the key before it (the first key must carry them all), so a
// script names only what changes.
function carry(keys) {
  const out = [];
  let prev = null;
  for (const k of keys) { const o = prev ? { ...prev, ...k } : { ...k }; delete o.hold; if (k.hold) o.hold = true; out.push(o); prev = { ...o }; delete prev.hold; delete prev.t; }
  return out;
}

/* ============================== CONTACTS ============================== */

// A plan for one foot or hand: [{ at, t0?, t1?, via?, lift?, dir?, roll? }]. The first entry is where it
// starts; each later one is reached by a swing over [t0, t1] on a curve through `via` (or through each
// of an array of vias in turn; default: the
// midpoint raised by `lift`), with minimum-jerk timing. For a foot `at` is the ankle and `dir` the way
// the toes point from it (default flat, toes along +x); for a hand, `at` is the wrist and `dir` the
// fingers' way. roll (feet, default 0.15 s): the heel peels round the toe over this long before a lift.
// A Catmull-Rom path through the points P (ends doubled) at e in [0, 1], each span a share of e in
// proportion to its length (equal shares would race through a long span): a swing that must stay
// high over a long top passes through several vias, not one.
function catmull(P, e) {
  const n = P.length - 1, len = [];
  let tot = 0;
  for (let k = 0; k < n; k++) { const l = Math.hypot(P[k + 1].x - P[k].x, P[k + 1].y - P[k].y, P[k + 1].z - P[k].z) + 1e-6; len.push(l); tot += l; }
  let i = 0, acc = 0;
  const at = Math.min(1, Math.max(0, e)) * tot;
  while (i < n - 1 && acc + len[i] < at) acc += len[i++];
  const u = Math.min(1, (at - acc) / len[i]);
  const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n, i + 2)];
  const c = (a, b, c2, d) => 0.5 * (2 * b + (c2 - a) * u + (2 * a - 5 * b + 4 * c2 - d) * u * u + (3 * b - a - 3 * c2 + d) * u * u * u);
  return V(c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y), c(p0.z, p1.z, p2.z, p3.z));
}
function contactAt(plan, t, foot) {
  let k = 0;
  while (k + 1 < plan.length && t >= plan[k + 1].t0) k++;
  const cur = plan[k], nxt = plan[k + 1];
  if (k > 0 && t < cur.t1) {
    const prev = plan[k - 1], u = (t - cur.t0) / (cur.t1 - cur.t0), e = mjerk(u);
    const A = foot ? rolled(prev, plan[k].t0, plan[k].t0, foot) : prev.at, B = cur.at;
    // a hand that held no direction takes its new one on over the swing (dw), not at its start
    const dw = !foot && !prev.dir && cur.dir ? smooth(u) : 1;
    if (Array.isArray(cur.via)) return { p: catmull([A, ...cur.via, B], e), dir: swingDir(prev, cur, u, foot), dw, bear: false, moving: true };
    const via = cur.via || madd(lerpV(A, B, 0.5), UP, cur.lift == null ? 0.12 : cur.lift);
    const C = sub(mul(via, 2), lerpV(A, B, 0.5));                 // a quadratic through via at its middle
    const p = add(add(mul(A, (1 - e) * (1 - e)), mul(C, 2 * e * (1 - e))), mul(B, e * e));
    return { p, dir: swingDir(prev, cur, u, foot), dw, bear: false, moving: true };
  }
  // a `free` contact is held still but bears nothing (a foot hanging in the air)
  if (cur.free) return { p: cur.at, dir: cur.dir || null, bear: false, moving: false };
  if (foot && nxt) { const r = rolled(cur, t, nxt.t0, foot); return { p: r, dir: rollDir(cur, t, nxt.t0), bear: true, moving: false, heel: r.y - cur.at.y }; }
  return { p: cur.at, dir: cur.dir || null, bear: true, moving: false };
}
const ROLL = 0.15, ROLL_A = 0.55;
const footDir = (c) => c.dir || V(Math.cos(FLAT), -Math.sin(FLAT), 0);
// How far the heel has peeled round the toe at t, for a lift at tl.
const rollAmt = (c, t, tl) => { if (c.free) return 0; const r = c.roll == null ? ROLL : c.roll; return r > 0 ? smooth(1 - (tl - t) / r) * ROLL_A : 0; };
function rolled(c, t, tl, foot) {
  const a = rollAmt(c, t, tl); if (!a) return c.at;
  const d = footDir(c), toe = madd(c.at, d, 0.15), h = norm(V(d.x, 0, d.z)), p = Math.asin(Math.min(1, -d.y)) + a;
  return sub(toe, add(mul(h, 0.15 * Math.cos(p)), V(0, -0.15 * Math.sin(p), 0)));
}
function rollDir(c, t, tl) {
  const a = rollAmt(c, t, tl), d = footDir(c); if (!a) return d;
  const h = norm(V(d.x, 0, d.z)), p = Math.asin(Math.min(1, -d.y)) + a;
  return add(mul(h, Math.cos(p)), V(0, -Math.sin(p), 0));
}
// A swinging foot leaves toe-down, is level at mid-swing and comes in heel first; a hand turns from
// one contact's finger direction to the next.
function swingDir(prev, cur, u, foot) {
  if (!foot) return prev.dir && cur.dir ? norm(lerpV(prev.dir, cur.dir, smooth(u))) : cur.dir || prev.dir || null;
  const d0 = footDir(prev), d1 = footDir(cur), h0 = norm(V(d0.x, 0, d0.z));
  // the swing starts where the peel left the foot (a foot set down with roll: 0 lifts flat)
  const peeled = !prev.free && (prev.roll == null ? ROLL : prev.roll) > 0;
  if (dot(h0, V(d1.x, 0, d1.z)) < 0) {
    // the foot turns end for end (onto tucked toes behind, or back): pitch it through toes-down in
    // its own vertical plane rather than swing the heading through zero, which would flip it
    const a0 = Math.atan2(-d0.y, dot(d0, h0)) + (peeled ? ROLL_A : 0), a1 = Math.atan2(-d1.y, dot(d1, h0)), a = lerp(a0, a1, smooth(u));
    return norm(add(add(mul(h0, Math.cos(a)), V(0, -Math.sin(a), 0)), mul(V(0, 0, d1.z - d0.z), smooth(u))));
  }
  const h = norm(lerpV(h0, V(d1.x, 0, d1.z), smooth(u)));
  const p0 = Math.asin(Math.min(1, -d0.y)) + (peeled ? ROLL_A + 0.25 : 0), p1 = Math.asin(Math.min(1, -d1.y));
  const p = u < 0.5 ? lerp(p0, p1, smooth(u * 2)) : lerp(p1, p1 - 0.3, smooth((u - 0.5) * 2));
  return add(mul(h, Math.cos(p)), V(0, -Math.sin(p), 0));
}

/* ============================== THE BODY ============================== */

// Body channels every script carries (defaults below): pel (pelvis), pitch (the whole body tipped
// forward about the hips, 0 upright, pi/2 lying on the front), yaw (then turned about the vertical,
// toward +z as it grows), lean and chestLean (buildPose's),
// headPitch, headYaw, twist, sideLean, roll, kp (the knee pole, or 0 for the legs' own plane),
// aL / aR (a free arm: V(swing, reach, out)), wL / wR (how far a hand goes to its contact plan, 0-1),
// cL / cR (that hand's curl), and gL / gR (a target for a hand with no plan, used while wL / wR > 0).
const BODY = { pitch: 0, yaw: 0, lean: 0, chestLean: 0, headPitch: 0, headYaw: 0, twist: 0, sideLean: 0, roll: 0,
  kp: V(0, 0, 0), kL: V(0, 0, 0), kR: V(0, 0, 0), aL: V(0.05, 0.52, 0.07), aR: V(0.05, 0.52, 0.07), wL: 0, wR: 0, cL: 0.35, cR: 0.35, gL: V(0, 0, 0), gR: V(0, 0, 0), poleL: V(0, 0, 0), poleR: V(0, 0, 0) };
const withBody = (keys) => carry([{ ...BODY, ...keys[0] }, ...keys.slice(1)]);

// The pose at time t from body channels B, foot plans F { L, R } (or ankle/toe overrides on B), hand
// plans H { L, R } (optional).
function poseOf(s, t, B, F, H) {
  const sc = (p) => mul(p, s);
  const c = Math.cos(B.pitch), sn = Math.sin(B.pitch);
  let u = norm(add(mul(UP, c), mul(X, sn))), f = norm(sub(mul(X, c), mul(UP, sn)));
  // a turn about the vertical after the pitch (version 14: bed-in turns its back to the bed and lies
  // along it), toward +z as yaw grows, as a host's facing (cos yaw, 0, sin yaw); 0 is the old frame exactly
  if (B.yaw) { const cy = Math.cos(B.yaw), sy = Math.sin(B.yaw), ry = (v) => V(v.x * cy - v.z * sy, v.y, v.x * sy + v.z * cy); u = ry(u); f = ry(f); }
  const P = { f, u, softIK: true, sagPoles: true, pelvis: sc(B.pel), breath: B.breath || 0 };
  for (const k of ['lean', 'chestLean', 'headPitch', 'headYaw', 'twist', 'sideLean', 'roll']) P[k] = B[k];
  // knee directions: per knee (kL / kR), or one for both (kp); none, each bends in its own plane
  for (const side of ['L', 'R']) { const k = vlen(B['k' + side]) > 1e-6 ? B['k' + side] : B.kp; if (vlen(k) > 1e-6) P['knee' + side] = norm(add(norm(k), mul(Z, (side === 'L' ? -0.12 : 0.12) * (vlen(B['k' + side]) > 1e-6 ? 0 : 1)))); }
  const contacts = { L: null, R: null, hL: null, hR: null };
  for (const side of ['L', 'R']) {
    const fc = F[side] ? contactAt(F[side], t, true) : null;
    const a = fc ? fc.p : B['ank' + side], d = fc ? fc.dir : B['toe' + side];
    P['ank' + side] = sc(a); P['toe' + side] = madd(sc(a), norm(d || footDir({})), 0.15 * s);
    contacts[side] = fc;
  }
  // hands: a free arm, blended toward a contact (a plan) or a target by w; a contact hand's frame
  // turns from the relaxed hand to the contact's finger direction by the same weight
  const fr = {};
  for (const side of ['L', 'R']) {
    const sg = side === 'L' ? -1 : 1, a = B['a' + side], w = B['w' + side];
    P['arm' + side] = { sw: a.x, reach: a.y * s, out: a.z * s };
    const hc = H && H[side] ? contactAt(H[side], t, false) : null;
    contacts['h' + side] = hc && w > 0.99 ? hc : null;
    if (w > 0) { P['grip' + side] = sc(hc ? hc.p : B['g' + side]); P['w' + side] = w; }
    if (vlen(B['pole' + side]) > 1e-6) { P['pole' + side] = norm(B['pole' + side]); P['poleW' + side] = smooth(Math.min(1, w * 1.5)); }
    // a keyed finger direction (d, blended in by dw: bathe's scoop in deep water) where no contact gives one
    const kd = !hc && B['dw' + side] > 0;
    fr[side] = kd ? { w: w * Math.min(1, B['dw' + side]), dir: norm(B['d' + side]), curl: B['c' + side], thumb: null, sg }
      : { w: w * (hc && hc.dw != null ? hc.dw : 1), dir: hc && hc.dir, curl: B['c' + side], thumb: hc && hc.thumb, sg };
  }
  // pass 1 finds the forearms; pass 2 sets each hand's frame from them
  let J = buildPose(s, P);
  for (const side of ['L', 'R']) {
    const { w, dir, curl, sg } = fr[side], el = J[sg < 0 ? 6 : 10], wr = J[sg < 0 ? 7 : 11];
    const fa = norm(sub(wr, el));
    const relaxThumb = f;                                          // thumb forward on a hanging hand
    const d = dir && w > 0 ? norm(lerpV(fa, dir, w)) : fa;
    // a palm on a surface faces it: the thumb across the fingers, toward the body's midline
    const cThumb = dir ? norm(mul(cross(dir, UP), -sg)) : relaxThumb;
    const th = norm(lerpV(relaxThumb, cThumb, dir ? w : 0));
    P['hand' + side] = { thumb: th, dir: d, curl };
  }
  J = buildPose(s, P);
  return { J, contacts };
}

/* ============================== WALKING ============================== */

// Foot plans and body keys for walking straight along x: from both feet at x0 (and the pelvis over
// them) taking steps of the given lengths, the first with foot `first`, one every `T` seconds
// starting at t0 (default 0.3 s: a pass begins with a still beat); each step's swing lasts 0.78 T.
// Returns { L, R, keys, t, x } - the plans, body keys (pelvis, bob and arm swing) and the time and
// pelvis x at the end, both feet together again only if the last length is 0 (a closing step). Feet
// stand 0.1 m either side of the line.
function walk(o) {
  const { x0, steps, T = 0.55, t0 = 0.3, first = 'L', y = 0, hipY = 0.93, arms = 0.35, swing = 0.78 } = o;
  const L = o.L || [{ at: V(x0, y + ANK, -0.1) }], R = o.R || [{ at: V(x0, y + ANK, 0.1) }];
  const plans = { L, R }, keys = [];
  let side = first, t = t0, foot = { L: L[L.length - 1].at.x, R: R[R.length - 1].at.x };
  keys.push({ t, pel: V((foot.L + foot.R) / 2, y + hipY, 0), aL: V(0.05, 0.52, 0.07), aR: V(0.05, 0.52, 0.07) });
  for (let i = 0; i < steps.length; i++) {
    const other = side === 'L' ? 'R' : 'L', to = foot[other] + steps[i];
    const tl = t + T * swing;
    plans[side].push({ at: V(to, y + ANK, side === 'L' ? -0.1 : 0.1), t0: t, t1: tl, lift: o.lift == null ? 0.1 : o.lift });
    foot[side] = to;
    // the pelvis moves at an even speed, a step per T: over the stance foot at mid-swing and 0.3 of a
    // step short of the new foot at the end of the step (0.38: the rear leg reaches) (the last step ends between the feet)
    const mid = (foot[other] + to) / 2, sg = side === 'L' ? 1 : -1, last = i === steps.length - 1;
    keys.push({ t: t + T * swing * 0.5, pel: V(i === 0 ? lerp(foot[other], mid, 0.3) : foot[other], y + hipY + 0.012, 0.02 * -sg), aL: V(sg * arms * (last ? 0.3 : 1), 0.52, 0.07), aR: V(-sg * arms * (last ? 0.3 : 1), 0.52, 0.07) });
    keys.push({ t: t + T, pel: V(last ? mid : lerp(foot[other], to, 0.62), y + hipY - 0.015, 0.0), aL: V(sg * arms * 0.6 * (last ? 0 : 1), 0.52, 0.07), aR: V(-sg * arms * 0.6 * (last ? 0 : 1), 0.52, 0.07) });
    t += T; side = other;
  }
  return { L: plans.L, R: plans.R, keys, t, x: (foot.L + foot.R) / 2, next: side };
}

/* ============================== CYCLES IN PLACE ============================== */

// Breathing: a whole number of breaths per cycle, about one every four seconds, so the cycle loops.
const breathOf = (t, period, s, depth = 0.004) => {
  const n = Math.max(1, Math.round(period / 4));
  return Math.sin((2 * Math.PI * n * t) / period) * depth * s;
};
const STAND = { L: V(0.0, ANK, -0.11), R: V(-0.02, ANK, 0.11) };
const flatToe = (turn) => norm(V(Math.cos(FLAT) * Math.cos(turn), -Math.sin(FLAT), Math.cos(FLAT) * Math.sin(turn)));
const standFeet = (L = STAND.L, R = STAND.R, out = 0.15) => ({ ankL: L, ankR: R, toeL: flatToe(-out), toeR: flatToe(out) });

// A cycle from a track of body keys over phase [0, 1) plus fixed feet: { keys, feet, hands?(B, ph) }.
function cycle(name, t, s, def) {
  const A = MOVES[name], ph = frac(t / A.period), K = def.keys(ph);
  const B = { ...BODY, ...def.feet, ...K };
  B.breath = breathOf(t, A.period, s, def.breath || 0.004);
  if (def.hands) def.hands(B, ph);
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: def.items ? def.items(J, ph, s) : [], contacts };
}

// Standing at ease: weight shifting from foot to foot, a look round.
const idleKeys = track([
  { t: 0, pel: V(-0.01, 0.94, 0.0), sideLean: 0, headYaw: 0, headPitch: 0.05, aL: V(0.04, 0.52, 0.07), aR: V(0.04, 0.52, 0.07) },
  { t: 0.25, pel: V(-0.01, 0.935, 0.035), sideLean: -0.02, headYaw: 0.35, headPitch: 0.02, aL: V(0.06, 0.52, 0.07), aR: V(0.02, 0.52, 0.08) },
  { t: 0.5, pel: V(-0.01, 0.94, 0.0), sideLean: 0, headYaw: 0, headPitch: 0.08, aL: V(0.04, 0.52, 0.07), aR: V(0.04, 0.52, 0.07) },
  { t: 0.75, pel: V(-0.01, 0.935, -0.035), sideLean: 0.02, headYaw: -0.4, headPitch: 0.02, aL: V(0.02, 0.52, 0.08), aR: V(0.06, 0.52, 0.07) },
]);

// On the ground, legs out in front, knees up a little, leaning back on the hands (Colony Sim's ground
// seat); eating, the right hand comes up to the mouth and back to the knee.
const SIT_G = { ankL: V(0.74, 0.07, -0.14), ankR: V(0.74, 0.07, 0.14), toeL: norm(V(0.85, 0.5, -0.1)), toeR: norm(V(0.85, 0.5, 0.1)) };
const sitGroundKeys = track([
  { t: 0, pel: V(0, 0.13, 0), lean: -0.12, chestLean: 0.08, headPitch: 0.1, headYaw: 0 },
  { t: 0.3, pel: V(0, 0.13, 0), lean: -0.14, chestLean: 0.08, headPitch: -0.05, headYaw: 0.4 },
  { t: 0.6, pel: V(0, 0.13, 0), lean: -0.12, chestLean: 0.1, headPitch: 0.12, headYaw: -0.2 },
]);
function sitGroundHands(B, eat, ph) {
  B.kp = V(0.4, 1, 0);
  B.wL = 1; B.gL = V(-0.16, 0.05, -0.24); B.cL = 0.1;
  if (!eat) { B.wR = 1; B.gR = V(-0.16, 0.05, 0.24); B.cR = 0.1; return; }
  const k = biteOf(ph);
  B.wR = 1; B.gR = lerpV(V(0.4, 0.3, 0.1), V(0.13, 0.52, 0.06), k); B.cR = 0.7;
  B.headPitch = lerp(B.headPitch, 0.2, k); B.headYaw *= 1 - k;
}
// A bite: up to the mouth, a pause, down, a chew.
const biteOf = (ph) => { const q = frac(ph * 2); return smooth(q / 0.3) * (1 - smooth((q - 0.5) / 0.3)); };

// Cross-legged ("Indian style", tailor sitting): the shins crossed in front, each foot under the
// other knee, the knees dropped out to the sides, hands resting on the knees, the back upright.
const sitCrossKeys = track([
  { t: 0, pel: V(0, 0.14, 0), lean: 0.1, chestLean: 0.04, headPitch: 0.15, headYaw: 0 },
  { t: 0.35, pel: V(0, 0.14, 0), lean: 0.12, chestLean: 0.06, headPitch: 0.25, headYaw: 0.25 },
  { t: 0.7, pel: V(0, 0.14, 0), lean: 0.08, chestLean: 0.03, headPitch: 0.05, headYaw: -0.3 },
]);
const SIT_X = { ankL: V(0.33, 0.075, 0.06), ankR: V(0.28, 0.09, -0.07), toeL: norm(V(0.25, -0.35, 1)), toeR: norm(V(0.25, -0.35, -1)) };

// On a seat (a chair, a log): feet flat under the knees, hands on the knees; eating as on the ground.
const seatKeys = track([
  { t: 0, lean: 0.08, chestLean: 0.04, headPitch: 0.08, headYaw: 0 },
  { t: 0.4, lean: 0.1, chestLean: 0.05, headPitch: 0.15, headYaw: 0.3 },
  { t: 0.75, lean: 0.07, chestLean: 0.03, headPitch: 0.02, headYaw: -0.25 },
]);
export const CHAIR_H = 0.45, LOG_H = 0.4;
function seatFeet(h) {
  // the thigh level from the seat, the shin dropping to the floor in front of it
  const k = Math.max(0, h - ANK);
  const x = 0.42 + Math.max(0, 0.38 - k) * 0.4;
  return { ankL: V(x, ANK, -0.12), ankR: V(x, ANK, 0.12), toeL: flatToe(-0.12), toeR: flatToe(0.12) };
}
function seatHands(B, eat, ph, h) {
  B.kp = V(1, 1, 0);
  const knee = V(0.38, h + 0.1, 0);
  B.wL = 1; B.gL = add(knee, V(0, 0.02, -0.13)); B.cL = 0.25;
  if (!eat) { B.wR = 1; B.gR = add(knee, V(0, 0.02, 0.13)); B.cR = 0.25; return; }
  const k = biteOf(ph);
  B.wR = 1; B.gR = lerpV(add(knee, V(0.02, 0.06, 0.1)), V(0.15, h + 0.06 + 0.52 + 0.4, 0.06), k); B.cR = 0.7;
  B.headPitch = lerp(B.headPitch, 0.2, k); B.headYaw *= 1 - k;
}

// Making rope (sennit, zmh-materials' rope): seated on a log (or cross-legged on the ground,
// make-rope-ground), the right palm rolls two strands of
// husk fibre down the top of the right thigh and lifts back, which twists them, and the left hand
// holds the laid-up end above the left knee and draws it in a little each roll; the head bent to the
// work. A roll a second and a half (assumed).
export const ROPE_ROLL = Object.freeze({ hip: 0.13, knee: 0.33, thigh: 0.1, side: 0.11 });
const ropeKeys = track([
  { t: 0, lean: 0.32, chestLean: 0.12, headPitch: 0.45, headYaw: 0.12 },
  { t: 0.5, lean: 0.3, chestLean: 0.1, headPitch: 0.42, headYaw: 0.08 },
]);
// The roll's line on the right thigh (wrist targets, the palm on the thigh's top) and where the left
// hand holds the end: on a log (seat h), and cross-legged on the ground, where the thigh runs out to
// the knee at the side (measured off sit-cross: hip (0, 0.10, 0.10), knee (0.355, 0.216, 0.345); the
// roll runs 0.3 to 0.85 of the way along it, 10 cm over its axis).
const ropeLine = (h) => h == null
  ? { a: V(0.096, 0.236, 0.174), b: V(0.293, 0.298, 0.309), hold: V(0.3, 0.36, -0.2) }
  : { a: V(ROPE_ROLL.hip, h + ROPE_ROLL.thigh + 0.04, ROPE_ROLL.side), b: V(ROPE_ROLL.knee, h + ROPE_ROLL.thigh + 0.04, ROPE_ROLL.side), hold: V(0.3, h + 0.3, -0.08) };
function ropeHands(B, ph, h) {
  const L = ropeLine(h);
  // the knees: forward over a log seat; out to the sides cross-legged (sit-cross's knee poles)
  if (h == null) { B.kL = V(0.15, 0.3, -1); B.kR = V(0.15, 0.3, 1); } else B.kp = V(1, 1, 0);
  // the roll: down the thigh (hip to knee) over 60% of the cycle with the palm pressed, then lifted back
  const k = ph < 0.6 ? smooth(ph / 0.6) : 1 - smooth((ph - 0.6) / 0.4), lift = ph < 0.6 ? 0 : Math.sin(Math.PI * (ph - 0.6) / 0.4) * 0.05;
  B.wR = 1; B.gR = add(lerpV(L.a, L.b, k), V(0, lift, 0)); B.cR = 0.15;
  // the left holds the laid-up end over the left knee, drawing it in a little with each roll
  B.wL = 1; B.gL = add(L.hold, V(-0.03 * k, 0, 0)); B.cL = 0.75;
}

// Lashing (zmh-materials' lashMesh): standing at a joint `h` above the floor (move('lash', t, s, h);
// MOVES.lash.at = LASH.fit, 1.0-1.7 m: from a crossbar at the waist to a beam at the top of reach,
// where the right hand still closes its turn; at 1.75 m it fell 5 cm short), 0.36 m ahead; the left hand holds the rope's standing
// part at the joint and the right carries the working end round it, a turn a cycle. Below 1.25 m the
// figure stoops to it (knees and hips), above 1.6 m it reaches up with the head back.
export const LASH = Object.freeze({ h: 1.4, ahead: 0.36, turn: 0.12, fit: Object.freeze([1.0, 1.7]) });
function lashPose(t, s, h) {
  h = h ?? LASH.h;
  const low = Math.max(0, 1.25 - h), high = Math.max(0, h - 1.6);
  return cycle('lash', t, s, {
    keys: () => ({ pel: V(-0.04 - low * 0.3, 0.94 - low * 0.55, 0), lean: 0.06 + low * 1.1, chestLean: 0.04 + low * 0.3,
      headPitch: 0.25 + low * 0.4 - high * 2.2 - 0.25 * Math.max(0, h - 1.4), headYaw: 0, sideLean: 0 }),
    feet: standFeet(V(0.02, ANK, -0.13), V(-0.08, ANK, 0.13), 0.2),
    hands: (B, ph) => {
      const P = V(LASH.ahead, h, 0), a = Math.PI * 2 * ph;
      B.kp = V(0.3, 1, 0);
      B.wL = 1; B.gL = add(P, V(-0.05, -0.04, -0.12)); B.cL = 0.75;
      // over the top, away, under and back: a circle round the joint in the plane square to the arm
      B.wR = 1; B.gR = add(P, V(-0.06 + 0.06 * Math.cos(a), LASH.turn * Math.sin(a), 0.1 + LASH.turn * 0.6 * Math.cos(a))); B.cR = 0.7;
    },
  });
}

// Rowing (made for zmh-3d's rowboat, boats/lib/rowboat.mjs, whose ROWBOAT.rowing gives the same
// numbers in the boat's frame): seated on a thwart ROW.seat above the boards the feet are braced on,
// facing the stern (+x here: a rower faces backwards), a hand round each oar's handle. The oars pivot
// in locks at ROW.lock from the point of the seat's top under the pelvis (x ahead of the rower, y up,
// z either side), and a hand grips the handle ROW.r from its lock, so each hand rides on a sphere
// round its lock: rowHands(ph) gives both grips at phase ph. phi sweeps the oar from the catch
// (handles far forward, blades far back) to the finish (handles in at the ribs) through the drive, and
// back through the recovery; psi lifts the handles for the drive (the blades down in the water) and
// lowers them for the recovery (the blades clear). The trunk swings with the stroke, forward at the
// catch and back at the finish. A stroke every ROW.rate seconds, about 23 a minute: a steady pull.
// The wrist is placed ROW.palm short of the grip, the handle lying across the palm.
export const ROW = Object.freeze({ seat: 0.28, lock: Object.freeze({ x: 0.3, y: 0.23, z: 0.7 }), r: 0.58, catch: 0.7, finish: -0.32, drive: 0.36, recover: 0.08, rate: 2.6, palm: 0.06 });
const rowPhi = (ph) => ph < 0.42 ? lerp(ROW.catch, ROW.finish, mjerk(ph / 0.42)) : ph < 0.5 ? ROW.finish
  : ph < 0.92 ? lerp(ROW.finish, ROW.catch, mjerk((ph - 0.5) / 0.42)) : ROW.catch;
const rowPsi = (ph) => ph < 0.42 ? ROW.drive : ph < 0.5 ? lerp(ROW.drive, ROW.recover, smooth((ph - 0.42) / 0.08))
  : ph < 0.92 ? ROW.recover : lerp(ROW.recover, ROW.drive, smooth((ph - 0.92) / 0.08));
// The oar's angles at phase ph: { phi (its sweep, + toward the bow's side of square), psi (the
// handle's lift above the lock) }; and the two grips, in the figure's frame at scale s.
export function rowAngles(ph) { ph = frac(ph); return { phi: rowPhi(ph), psi: rowPsi(ph) }; }
export function rowHands(ph, s = 1) {
  const { phi, psi } = rowAngles(ph), out = {};
  for (const [side, sg] of [['L', -1], ['R', 1]]) {
    const lock = V(ROW.lock.x, ROW.seat + ROW.lock.y, sg * ROW.lock.z);
    out[side] = mul(add(lock, mul(V(Math.sin(phi) * Math.cos(psi), Math.sin(psi), -sg * Math.cos(phi) * Math.cos(psi)), ROW.r)), s);
  }
  return out;
}
const ROW_FEET = { ankL: V(0.6, ANK, -0.13), ankR: V(0.6, ANK, 0.13), toeL: norm(V(0.6, 0.5, -0.1)), toeR: norm(V(0.6, 0.5, 0.1)) };
function rowKeys(ph) {
  const k = (rowPhi(frac(ph)) - ROW.finish) / (ROW.catch - ROW.finish);   // 1 at the catch, 0 at the finish
  return { pel: V(-0.02, ROW.seat + 0.07, 0), lean: lerp(-0.18, 0.46, k), chestLean: lerp(-0.02, 0.1, k), headPitch: lerp(0.02, -0.12, k), headYaw: 0 };
}
// The IK puts the wrist on its target and the hand runs on along the forearm, and the handle lies
// across the palm ROW.palm beyond the wrist, so a wrist aims ROW.palm short of the grip back along the
// forearm. Where the forearm lies depends on where the wrist goes, so the pose is solved three times,
// each time aiming along the forearm the last solve found (from a guess of shoulder to grip).
function rowPose(t, s) {
  const ph = frac(t / ROW.rate), G = rowHands(ph);
  const B = { ...BODY, ...ROW_FEET, ...rowKeys(ph), kp: V(1, 1.3, 0), wL: 1, wR: 1, cL: 0.85, cR: 0.85 };
  B.breath = breathOf(t, ROW.rate, s);
  const sh = (sg) => V(0.1 + 0.25 * B.lean, ROW.seat + 0.55, sg * 0.18);
  let fa = { L: norm(sub(G.L, sh(-1))), R: norm(sub(G.R, sh(1))) }, out;
  for (let it = 0; it < 3; it++) {
    B.gL = madd(G.L, fa.L, -ROW.palm); B.gR = madd(G.R, fa.R, -ROW.palm);
    out = poseOf(s, t, B, {}, null);
    fa = { L: norm(sub(out.J[7], out.J[6])), R: norm(sub(out.J[11], out.J[10])) };
  }
  const items = ['L', 'R'].map((side, i) => ({ kind: 'oar', grip: mul(G[side], s), lock: mul(V(ROW.lock.x, ROW.seat + ROW.lock.y, (i ? 1 : -1) * ROW.lock.z), s) }));
  return { J: out.J, items, contacts: out.contacts };
}

// Lying on the back, head toward +x (Colony Sim's sleep: arms by the sides, toes up), breathing slowly;
// collapsed, the head lolls to one side and the breath is quick.
function lie(t, s, period, collapsed) {
  const br = breathOf(t, period, s, collapsed ? 0.006 : 0.007);
  const P = { f: UP, u: X, softIK: true, sagPoles: true, breath: br, lean: 0, pelvis: V(0, 0.13 * s, 0) };
  const roll = collapsed ? 0.25 : 0;
  // lying face up with the head toward +x the figure's left is +z (buildPose's side axis is f x u):
  // until version 14 each ankle lay on the other side and the shins crossed (found by the legs check)
  for (let i = 0; i < 2; i++) {
    const sg = i ? -1 : 1, a = V(-0.84 * s, 0.08 * s, sg * (collapsed ? 0.18 : 0.13) * s);
    P[i ? 'ankR' : 'ankL'] = a; P[i ? 'toeR' : 'toeL'] = madd(a, norm(V(0.1, 1, sg * (collapsed ? 0.6 : 0.25))), 0.15 * s);
  }
  P.armL = { sw: 0.05, reach: 0.52 * s, out: 0.1 * s }; P.armR = { sw: collapsed ? 0.9 : 0.05, reach: 0.52 * s, out: (collapsed ? 0.25 : 0.1) * s };
  P.headPitch = collapsed ? 0.5 : 0.1; P.headYaw = collapsed ? 0.6 : 0; P.sideLean = roll * 0.3;
  P.handL = { thumb: UP, curl: 0.35 }; P.handR = { thumb: UP, curl: collapsed ? 0.15 : 0.35 };
  return { J: buildPose(s, P), items: [], contacts: {} };
}

// Squatting low, heels down, arms forward over the knees for balance (Colony Sim's latrine squat).
const squatKeys = track([
  { t: 0, pel: V(-0.12, 0.4, 0), lean: 0.42, chestLean: 0.1, headPitch: 0.1, headYaw: 0 },
  { t: 0.5, pel: V(-0.13, 0.39, 0), lean: 0.45, chestLean: 0.12, headPitch: 0.2, headYaw: 0.3 },
]);

// Talking: weight on one leg, both hands working in front of the chest by turns, the head nodding.
const talkKeys = track([
  { t: 0, pel: V(-0.01, 0.94, 0.02), headYaw: 0.1, headPitch: 0.05, sideLean: -0.01, gR: V(0.3, 1.0, 0.2), gL: V(0.2, 0.85, -0.2), wR: 0.85, wL: 0.4, cR: 0.25, cL: 0.4 },
  { t: 0.2, pel: V(-0.01, 0.94, 0.02), headYaw: 0.2, headPitch: 0.12, sideLean: -0.01, gR: V(0.36, 1.12, 0.16), gL: V(0.2, 0.85, -0.2), wR: 0.95, wL: 0.4, cR: 0.1, cL: 0.4 },
  { t: 0.4, pel: V(-0.01, 0.94, 0.0), headYaw: 0.0, headPitch: 0.0, sideLean: 0, gR: V(0.28, 0.95, 0.2), gL: V(0.32, 1.05, -0.18), wR: 0.5, wL: 0.9, cR: 0.4, cL: 0.15 },
  { t: 0.6, pel: V(-0.01, 0.94, -0.02), headYaw: -0.15, headPitch: 0.1, sideLean: 0.01, gR: V(0.3, 1.02, 0.22), gL: V(0.36, 1.12, -0.12), wR: 0.85, wL: 0.95, cR: 0.2, cL: 0.1 },
  { t: 0.8, pel: V(-0.01, 0.94, 0.0), headYaw: -0.05, headPitch: 0.02, sideLean: 0, gR: V(0.34, 1.1, 0.14), gL: V(0.2, 0.85, -0.2), wR: 0.9, wL: 0.4, cR: 0.15, cL: 0.4 },
]);

// Looking out: the right hand shading the eyes, the head and chest turning slowly across the view.
const lookKeys = track([
  { t: 0, headYaw: -0.55, twist: -0.12, headPitch: -0.08 },
  { t: 0.45, hold: true, headYaw: 0.55, twist: 0.12, headPitch: -0.12 },
  { t: 0.55, headYaw: 0.5, twist: 0.12, headPitch: -0.1 },
  { t: 0.95, hold: true, headYaw: -0.55, twist: -0.12, headPitch: -0.08 },
]);

// Washing standing in water to the thighs: a scoop with both hands, water to the face, then rubbing
// each forearm in turn. The scoop's target is the wrist, 4 cm over the water, so the fingers go in;
// it stoops (knees bent, 0.7 rad of lean) to bring it within reach with the elbow still bent. Until
// 2026-12-06 it reached for a wrist 0.66 m from the shoulder with a 0.55 m arm, which locked the arm
// straight and stopped the hands 7 cm over the water (found hosting it in Colony Sim).
export const WATER_Y = 0.55;
// Version 9 (2026-12-08) makes it for the water's depth d over the floor (move('bathe', t, s, d);
// MOVES.bathe.at = BATHE_FIT, 0.55-1.4 m, from the thighs to the chest; null is WATER_Y, version 2's
// wash, unchanged). The deeper the water, the less it stoops for the scoop (down to 0.1 rad of lean
// at 1.4 m) and the closer in it reaches; wherever the hands rest or rub they stay at least 6 cm over
// the surface. In deep water the scooping wrists are level with the shoulders, so the fingers, which
// follow the forearm, would point along it and never go in: the scoop turns them down into the water
// (dL / dR, blended in by dwL / dwR, wholly in water 0.98 m deep or more). Found hosting it at the foot of
// Colony Sim's pier ladder, in 0.9-1.3 m of water, where version 2 scooped under the surface.
export const BATHE_FIT = Object.freeze([WATER_Y, 1.4]);
const BATHE_KEYS = [
  { t: 0, pel: V(-0.02, 0.88, 0), lean: 0.15, headPitch: 0.15, gL: V(0.32, 1.05, -0.12), gR: V(0.32, 1.05, 0.12), cL: 0.3, cR: 0.3 },
  { t: 0.15, pel: V(-0.06, 0.78, 0), lean: 0.7, headPitch: 0.35, gL: V(0.42, WATER_Y + 0.04, -0.07), gR: V(0.42, WATER_Y + 0.04, 0.07), cL: 0.55, cR: 0.55 },
  { t: 0.3, pel: V(-0.03, 0.86, 0), lean: 0.3, headPitch: 0.35, gL: V(0.27, 1.43, -0.07), gR: V(0.27, 1.43, 0.07), cL: 0.3, cR: 0.3 },
  { t: 0.42, pel: V(-0.03, 0.87, 0), lean: 0.25, headPitch: 0.3, gL: V(0.25, 1.4, -0.11), gR: V(0.25, 1.4, 0.11), cL: 0.2, cR: 0.2 },
  { t: 0.58, pel: V(-0.02, 0.88, 0), lean: 0.15, headPitch: 0.4, gL: V(0.32, 1.05, -0.02), gR: V(0.28, 1.08, 0.18), cL: 0.1, cR: 0.35 },
  { t: 0.7, pel: V(-0.02, 0.88, 0), lean: 0.15, headPitch: 0.4, gL: V(0.3, 1.12, 0.06), gR: V(0.32, 1.02, 0.2), cL: 0.1, cR: 0.35 },
  { t: 0.82, pel: V(-0.02, 0.88, 0), lean: 0.15, headPitch: 0.4, gL: V(0.28, 1.08, -0.2), gR: V(0.32, 1.05, 0.02), cL: 0.35, cR: 0.1 },
  { t: 0.92, pel: V(-0.02, 0.88, 0), lean: 0.15, headPitch: 0.4, gL: V(0.32, 1.02, -0.2), gR: V(0.3, 1.12, -0.06), cL: 0.35, cR: 0.1 },
];
const SCOOP = 1, SCOOP_DIR = norm(V(0.55, -0.8, 0));
// The keys for water d deep, cached per depth; at WATER_Y they are version 2's, unchanged.
const batheTracks = new Map();
function batheKeysAt(d) {
  if (batheTracks.has(d)) return batheTracks.get(d);
  if (batheTracks.size >= 64) batheTracks.clear();   // a host's bathers stand at a few depths; never let it grow
  const k = (d - WATER_Y) / (BATHE_FIT[1] - WATER_Y), over = (g) => V(g.x, Math.max(g.y, d + 0.06), g.z);
  const keys = BATHE_KEYS.map((K, i) => {
    if (i !== SCOOP) return k === 0 ? K : { ...K, gL: over(K.gL), gR: over(K.gR), dL: SCOOP_DIR, dR: SCOOP_DIR, dwL: 0, dwR: 0 };
    if (k === 0) return K;
    const x = lerp(0.42, 0.34, k);
    return { ...K, pel: V(lerp(-0.06, -0.02, k), lerp(0.78, 0.9, k), 0), lean: lerp(0.7, 0.1, k), headPitch: lerp(0.35, 0.25, k),
      gL: V(x, d + 0.04, lerp(-0.07, -0.1, k)), gR: V(x, d + 0.04, lerp(0.07, 0.1, k)), dL: SCOOP_DIR, dR: SCOOP_DIR, dwL: Math.min(1, 2 * k), dwR: Math.min(1, 2 * k) };
  });
  const T = track(keys);
  batheTracks.set(d, T);
  return T;
}
function bathePose(t, s, d) {
  const K = batheKeysAt(d ?? WATER_Y);
  return cycle('bathe', t, s, { keys: (ph) => ({ ...K(ph), wL: 1, wR: 1 }), feet: standFeet(V(0.02, ANK, -0.13), V(-0.04, ANK, 0.13), 0.2) });
}

/* ============================== SWIMMING ============================== */

// Swimming (version 10, 2026-12-08, made for Colony Sim's pond, which is too deep to stand in; the CD:
// a breaststroke with the head out, treading water, in by wading down to the chest and pushing off,
// out by swimming until the feet touch and standing). swim and tread are posed about the water's
// surface, which their frame puts SWIM.water over the floor (the library's pool, deeper than anyone
// stands in): a host puts a swimmer's floor SWIM.water x s under the surface, wherever the water is
// at least SWIM.deep x s deep (the lowest the feet go, and room under them). swim is a breaststroke in
// place: the host moves the figure along its way at SWIM.speed x s m/s and the stroke surges about
// that (the pelvis ahead after the kick, behind in the recovery). swim-off (push off from standing in
// water `d` deep, d in SWIM.from) ends on the stroke's glide, its phase 0, at `travel`; swim-stand
// starts on it and ends standing: a host plays swim-off, then swim from its phase 0 at the end of the
// push, and swim-stand from where the swim leaves off (passPlace / passPose, made for d like a ledge).
export const SWIM = Object.freeze({ water: 2.0, period: 2.0, speed: 0.65, tread: 1.6, deep: 1.45, from: Object.freeze([1.0, 1.4]), push: 0.9, stand: 0.45 });
const SW = SWIM.water;
// Breaststroke over phase [0, 1): glide (arms out in front under the surface, legs together trailing,
// toes pointed); pull (the hands sweep out, then in and down under the chest, the elbows high, the
// shoulders and head rising for the breath); recovery (the hands together under the chin and shot
// forward while the heels draw up behind, knees down and out, feet turned out); kick (the feet sweep
// out and round and together) and glide again. Body pitched 1.1-1.25 rad from upright (head-up
// breaststroke: 20-30 degrees off level), the head tipped back so the face looks ahead over the water.
const bsLeg = (pel, pitch, side, k) => {
  // legs trailing from the hips along the body (k 0), or drawn up with the heels behind the buttocks
  // and the feet turned out (k 1)
  const sg = side === 'L' ? -1 : 1, u = V(Math.sin(pitch), Math.cos(pitch), 0);
  const straight = madd(V(pel.x, pel.y, sg * 0.07), u, -0.84), drawn = V(pel.x - 0.4, pel.y - 0.06, sg * 0.2);
  return lerpV(straight, drawn, k);
};
const bsToe = (pitch, side, k) => { const sg = side === 'L' ? -1 : 1; return norm(lerpV(V(-Math.sin(pitch), -Math.cos(pitch), sg * 0.05), V(-0.15, -0.45, sg * 0.88), k)); };
function bsKey(t, o) {
  const { x, y, pitch, lean, head, gx, gy, gz, d, leg, kick = 0, c = 0.2 } = o, pel = V(x, SW + y, 0);
  const ank = (side) => { const sg = side === 'L' ? -1 : 1, a = bsLeg(pel, pitch, side, leg); return V(a.x, a.y, a.z + sg * kick); };
  return { t, pel, pitch, lean, chestLean: 0, headPitch: head,
    gL: V(x + gx, SW + gy, -gz), gR: V(x + gx, SW + gy, gz), dL: V(d.x, d.y, -d.z), dR: d, dwL: 1, dwR: 1, cL: c, cR: c,
    ankL: ank('L'), ankR: ank('R'), toeL: bsToe(pitch, 'L', Math.min(1, leg + kick * 1.5)), toeR: bsToe(pitch, 'R', Math.min(1, leg + kick * 1.5)),
    kL: V(0.35, -1, -0.15 - 0.4 * leg), kR: V(0.35, -1, 0.15 + 0.4 * leg), poleL: V(0, 0.35, -1), poleR: V(0, 0.35, 1) };
}
const FWD = norm(V(1, -0.08, 0.04)), OUT = norm(V(0.55, -0.1, 0.83)), IN = norm(V(0.5, -0.45, -0.75)), UPF = norm(V(1, 0.1, -0.1));
const BS_KEYS = [
  bsKey(0, { x: 0, y: -0.19, pitch: 1.2, lean: 0, head: -0.75, gx: 0.98, gy: -0.1, gz: 0.08, d: FWD, leg: 0 }),
  bsKey(0.15, { x: -0.03, y: -0.18, pitch: 1.18, lean: 0, head: -0.8, gx: 0.86, gy: -0.12, gz: 0.4, d: OUT, leg: 0 }),
  bsKey(0.32, { x: 0, y: -0.14, pitch: 1.05, lean: -0.08, head: -0.95, gx: 0.5, gy: -0.27, gz: 0.14, d: IN, leg: 0.15, c: 0.3 }),
  bsKey(0.45, { x: -0.11, y: -0.15, pitch: 1.08, lean: -0.05, head: -0.9, gx: 0.6, gy: -0.14, gz: 0.05, d: UPF, leg: 0.85 }),
  bsKey(0.55, { x: -0.13, y: -0.18, pitch: 1.18, lean: 0, head: -0.8, gx: 0.9, gy: -0.1, gz: 0.06, d: FWD, leg: 1, kick: 0.05 }),
  bsKey(0.66, { x: 0, y: -0.19, pitch: 1.22, lean: 0, head: -0.75, gx: 0.98, gy: -0.1, gz: 0.08, d: FWD, leg: 0.35, kick: 0.16 }),
  bsKey(0.8, { x: 0.06, y: -0.19, pitch: 1.21, lean: 0, head: -0.75, gx: 0.98, gy: -0.1, gz: 0.08, d: FWD, leg: 0 }),
];
const bsTrack = track(BS_KEYS);
// The breaststroke's body at phase ph, moved by (dx, dy) (a host's transitions place its glide).
function bsAt(ph, dx = 0, dy = 0) {
  const K = bsTrack(ph), sh = (p) => V(p.x + dx, p.y + dy, p.z);
  for (const k of ['pel', 'gL', 'gR', 'ankL', 'ankR']) K[k] = sh(K[k]);
  return { ...K, wL: 1, wR: 1 };
}
// Treading water: upright, the head and shoulders out, the hands sculling flat at the chest out and
// back in, the legs cycling under the hips by turns (one down while the other comes round), the body
// bobbing twice a cycle.
const TR_KEYS = Array.from({ length: 8 }, (_, i) => {
  const ph = i / 8, a = 2 * Math.PI * ph, pel = V(-0.02, SW - 0.5 + 0.02 * Math.cos(2 * a), 0);
  const leg = (sg, b) => V(0.2 + 0.15 * Math.cos(b), pel.y - 0.52 + 0.12 * Math.sin(b), sg * 0.14);
  const sc = 0.34 + 0.13 * Math.sin(a), tilt = Math.cos(a);
  return { t: ph, pel, pitch: 0.12, lean: 0.05, chestLean: 0, headPitch: 0.1, headYaw: 0.25 * Math.sin(a / 2) * Math.sin(a / 2) - 0.1,
    gL: V(0.26, SW - 0.17, -sc), gR: V(0.26, SW - 0.17, sc), dL: norm(V(0.8, -0.15, 0.6 * tilt)), dR: norm(V(0.8, -0.15, -0.6 * tilt)), dwL: 1, dwR: 1, cL: 0.15, cR: 0.15,
    ankL: leg(-1, a), ankR: leg(1, a + Math.PI), toeL: norm(V(0.25, -1, -0.15)), toeR: norm(V(0.25, -1, 0.15)),
    kL: V(1, 0.1, -0.2), kR: V(1, 0.1, 0.2), poleL: V(-0.2, 0.3, -1), poleR: V(-0.2, 0.3, 1), wL: 1, wR: 1 };
});
const trTrack = track(TR_KEYS);
function swimCycle(name, t, s, K) {
  const B = { ...BODY, ...K(frac(t / MOVES[name].period)) };
  B.breath = breathOf(t, MOVES[name].period, s);
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: [], contacts };
}
// Push off from standing in water d deep: the arms come forward onto the surface, the knees bend and
// the body leans into the water, then the feet push off the floor and it glides out into the stroke's
// phase 0, SWIM.push ahead (its legs coming up behind it as it goes).
function swimOffScript(d) {
  // the deeper the water the less it crouches and leans (k 1 at 1.0 m, 0 at 1.4 m), keeping the head out
  const G = bsAt(0, SWIM.push, d - SW), keys = [], k = clamp01((1.4 - d) / 0.4), low = lerp(0.88, 0.72, k);
  const K = (t, o) => keys.push({ t, ...o });
  const rest = { gL: V(0.05, 0.45, -0.22), gR: V(0.05, 0.45, 0.22), wL: 0, wR: 0, dL: FWD, dR: FWD, dwL: 0, dwR: 0, cL: 0.35, cR: 0.35 };
  K(0, { pel: V(-0.01, 0.93, 0), pitch: 0, lean: 0.03, chestLean: 0, headPitch: 0.05, ...rest, kL: V(0, 0, 0), kR: V(0, 0, 0), poleL: V(0, 0, 0), poleR: V(0, 0, 0) });
  K(0.25, { pel: V(-0.01, 0.93, 0), lean: 0.05, headPitch: 0, ...rest });
  K(0.65, { pel: V(-0.03, lerp(0.9, 0.85, k), 0), lean: lerp(0.15, 0.3, k), headPitch: 0.1, gL: V(0.42, d - 0.03, -0.15), gR: V(0.42, d - 0.03, 0.15), wL: 1, wR: 1, dwL: 1, dwR: 1, cL: 0.2, cR: 0.2, poleL: V(0, 0.35, -1), poleR: V(0, 0.35, 1) });
  K(1.05, { pel: V(-0.08, low, 0), pitch: 0.15, lean: lerp(0.2, 0.4, k), headPitch: -0.2, gL: V(0.62, d - 0.07, -0.1), gR: V(0.62, d - 0.07, 0.1), kL: V(1, 0, -0.1), kR: V(1, 0, 0.1) });
  K(1.45, { pel: V(SWIM.push * 0.45, lerp(low, G.pel.y, 0.8), 0), pitch: 0.85, lean: 0.12, headPitch: -0.55, gL: lerpV(V(0.62, d - 0.07, -0.1), G.gL, 0.6), gR: lerpV(V(0.62, d - 0.07, 0.1), G.gR, 0.6) });
  K(1.95, { pel: G.pel, pitch: G.pitch, lean: G.lean, chestLean: G.chestLean, headPitch: G.headPitch, gL: G.gL, gR: G.gR, dL: G.dL, dR: G.dR, cL: G.cL, cR: G.cR, kL: G.kL, kR: G.kR, poleL: G.poleL, poleR: G.poleR });
  const L = [{ at: V(0, ANK, -0.11) }, { at: G.ankL, dir: G.toeL, t0: 1.2, t1: 1.95, free: true }];
  const R = [{ at: V(-0.02, ANK, 0.11) }, { at: G.ankR, dir: G.toeR, t0: 1.25, t1: 1.95, free: true }];
  const c = curve(withBody(keys));
  return { feet: { L, R }, body: (tt) => c(tt), end: 1.95, x: SWIM.push, x0: 0, y: 0 };
}
// Stand up out of the stroke's glide in water d deep: the arms sweep down and back, the knees come
// forward under the body and the feet down onto the floor SWIM.stand ahead, and up to standing.
function swimStandScript(d) {
  const G = bsAt(0, 0, d - SW), X = SWIM.stand, keys = [];
  const K = (t, o) => keys.push({ t, ...o });
  K(0, { pel: G.pel, pitch: G.pitch, lean: G.lean, chestLean: G.chestLean, headPitch: G.headPitch, gL: G.gL, gR: G.gR, wL: 1, wR: 1, dL: G.dL, dR: G.dR, dwL: 1, dwR: 1, cL: G.cL, cR: G.cR, kL: G.kL, kR: G.kR, poleL: G.poleL, poleR: G.poleR });
  K(0.5, { pel: V(X * 0.35, Math.max(lerp(G.pel.y, 0.8, 0.4), d - 0.32), 0), pitch: 0.75, lean: 0.1, headPitch: -0.4, gL: V(0.35, d - 0.3, -0.34), gR: V(0.35, d - 0.3, 0.34), dL: OUT, dR: OUT, kL: V(1, -0.2, -0.1), kR: V(1, -0.2, 0.1) });
  K(1.0, { pel: V(X * 0.85, Math.max(0.84, d - 0.5), 0), pitch: 0.2, lean: 0.12, headPitch: -0.05, gL: V(X + 0.15, d - 0.12, -0.3), gR: V(X + 0.15, d - 0.12, 0.3), wL: 0.7, wR: 0.7, dwL: 0.5, dwR: 0.5, kL: V(0, 0, 0), kR: V(0, 0, 0) });
  K(1.5, { pel: V(X, 0.93, 0), pitch: 0, lean: 0.03, headPitch: 0.05, gL: V(X + 0.05, 0.45, -0.22), gR: V(X + 0.05, 0.45, 0.22), wL: 0, wR: 0, dwL: 0, dwR: 0, cL: 0.35, cR: 0.35, poleL: V(0, 0, 0), poleR: V(0, 0, 0) });
  K(1.7, { hold: true });
  const L = [{ at: G.ankL, dir: G.toeL, free: true }, { at: V(X + 0.01, ANK, -0.11), t0: 0.2, t1: 1.05, roll: 0 }];
  const R = [{ at: G.ankR, dir: G.toeR, free: true }, { at: V(X - 0.01, ANK, 0.11), t0: 0.25, t1: 1.1, roll: 0 }];
  const c = curve(withBody(keys));
  return { feet: { L, R }, body: (tt) => c(tt), end: 1.7, x: X, x0: 0, y: 0 };
}

/* ============================== CARRYING ============================== */

// Colony Sim's carry layout (rig.js carryLayout): a log of 4 ft or more rides on the right shoulder
// along the way walked, the right hand on it; shorter logs across the forearms in front of the chest;
// stone held in front at the forearms. Dragging: a log too heavy to lift drags behind on its butt, the
// right hand back on its end. Each walks across the scene, as a pass with nothing in the way.
export const SH_U = 0.427, SH_R = 0.18, ARM_U = 0.28, ARM_F = 0.3;
// Where the passes' one shoulder log lies: its centre f forward and r right of the right shoulder joint,
// its top this high above it (metres at scale 1).
export const SHOULDER_LOAD = Object.freeze({ f: 0.12, r: 0, top: 0.13 + 0.06 });
// Buckets carried by their bails, one in each hand ('buckets') or one in the right ('bucket'): the arms
// hang out from the sides, the wrists `drop` under the pelvis and `out` from its middle, so a
// bucket hanging from the hand clears the leg all through the walk (by 2 cm with a 7 cm leg: 0.30 out
// put it 3 cm into the thigh, tests/carry.test.mjs). The bucket they are made for is
// zmh-materials' (VESSELS.bucket, ~10 L; its test checks these agree): r its widest radius (the rim),
// bail the height of its bail's top over its base. The bail sits in the palm, `palm` on from the wrist
// along the hand (bucketHang). Metres at scale 1; assumed, not measured on people.
export const BUCKET_HANG = Object.freeze({ r: 0.152, bail: 0.515, out: 0.35, drop: 0.1, fw: 0.02, palm: 0.06 });
// Where a bucket hangs from a posed hand (J from buildPose; side 'L' or 'R'): grip, the bail's top in
// the palm, and base, the middle of its base straight under it (a full bucket hangs plumb). A host puts
// its bucket mesh's grip there.
export function bucketHang(J, side, s = 1) {
  const w = J[side === 'L' ? 7 : 11], h = J[side === 'L' ? 8 : 12], d = sub(h, w), l = vlen(d) || 1;
  const grip = madd(w, d, BUCKET_HANG.palm * s / l);
  return { grip, base: madd(grip, UP, -BUCKET_HANG.bail * s), up: UP };
}
// The hands of a carry, in any frame: pel the pelvis, fw forward and rt right (unit vectors), s the
// scale, and for 'shoulder' where the load lies (SHOULDER_LOAD's fields; a host passes its own pile).
// Returns per side the grip (gL / gR, or null for a free arm), how firmly it is held (wL / wR, 0 or 1),
// the finger curl (cL / cR) and the elbow's pole (poleL / poleR, a direction or null), and what the
// carry adds to the trunk's lean (lean) and sets the head's pitch to (headPitch, or null). The carry
// passes pose with it; carryArms puts it on a pose a gait builds.
export function carryGrips(kind, pel, fw, rt, s = 1, load = SHOULDER_LOAD) {
  const G = { gL: null, gR: null, wL: 0, wR: 0, cL: 0, cR: 0, poleL: null, poleR: null, lean: 0, headPitch: null };
  if (kind === 'shoulder') {
    // the right hand up on the log ahead of the shoulder, on its inner side; the left arm swings free
    const sh = madd(madd(pel, UP, SH_U * s), rt, SH_R * s);
    G.wR = 1; G.gR = madd(madd(madd(sh, UP, (load.top - 0.02) * s), fw, (load.f + 0.12) * s), rt, (load.r - 0.03) * s); G.cR = 0.8;
  } else if (kind === 'arms' || kind === 'stone') {
    // both hands under the load in front of the chest, the elbows down and out
    const h = madd(madd(pel, UP, ARM_U * s), fw, ARM_F * s);
    G.wL = 1; G.wR = 1; G.gL = madd(h, rt, -0.16 * s); G.gR = madd(h, rt, 0.16 * s); G.cL = 0.6; G.cR = 0.6;
    G.poleL = madd(mul(UP, -0.4), rt, -1); G.poleR = madd(mul(UP, -0.4), rt, 1); G.lean = -0.06;
  } else if (kind === 'drag') {
    // the right hand low behind the hip on the log's end, the arm straight; the body leans into it
    G.wR = 1; G.gR = madd(madd(madd(pel, fw, -0.32 * s), UP, -0.22 * s), rt, 0.24 * s); G.cR = 0.9; G.lean = 0.22; G.headPitch = 0.1;
  } else if (kind === 'buckets' || kind === 'bucket') {
    // a bucket hanging from each hand (or the right): the wrists down at the sides and out past the
    // thighs, the hands closed on the bails, the elbows out and a little back
    for (const [side, sg] of kind === 'buckets' ? [['L', -1], ['R', 1]] : [['R', 1]]) {
      G['w' + side] = 1; G['g' + side] = madd(madd(madd(pel, UP, -BUCKET_HANG.drop * s), fw, BUCKET_HANG.fw * s), rt, sg * BUCKET_HANG.out * s); G['c' + side] = 0.9;
      G['pole' + side] = madd(mul(fw, -0.3), rt, sg);
    }
  } else throw new TypeError('carryGrips: no carry called ' + kind);
  return G;
}
// A carry on a pose a gait builds (gait.mjs gaitPose, then buildPose(s, P)): the grips, weights and
// elbow poles of carryGrips set on P, its lean added to P.lean, from P.pelvis and the figure's own
// forward and right. The hands' curl is not set (P.handL / P.handR are the host's). Returns P.
export function carryArms(P, kind, { fw, rt, s = 1, load } = {}) {
  const G = carryGrips(kind, P.pelvis, fw, rt, s, load || SHOULDER_LOAD);
  for (const side of ['L', 'R']) {
    if (!G['w' + side]) continue;
    P['grip' + side] = G['g' + side]; P['w' + side] = G['w' + side];
    if (G['pole' + side]) { P['pole' + side] = norm(G['pole' + side]); P['poleW' + side] = 1; }
  }
  P.lean = (P.lean || 0) + G.lean;
  if (G.headPitch != null) P.headPitch = G.headPitch;
  return P;
}
function carryPass(name, t, s) {
  const A = MOVES[name], W = A.script();
  const B = { ...BODY, ...W.body(t) };
  const kind = A.carry, pel = B.pel;
  const fw = X, rt = Z;
  let items = [];
  const G = carryGrips(kind, pel, fw, rt);
  for (const side of ['L', 'R']) if (G['w' + side]) { B['w' + side] = G['w' + side]; B['g' + side] = G['g' + side]; B['c' + side] = G['c' + side]; if (G['pole' + side]) B['pole' + side] = G['pole' + side]; }
  if (G.lean) B.lean = (B.lean || 0) + G.lean;
  if (G.headPitch != null) B.headPitch = G.headPitch;
  if (kind === 'shoulder') {
    const sh = madd(madd(pel, UP, SH_U), rt, SH_R);
    const c = madd(madd(sh, UP, 0.07 + 0.06), fw, 0.12);
    items = [{ kind: 'log', a: madd(c, fw, -0.7), b: madd(c, fw, 0.6), r: 0.06 }];
  } else if (kind === 'arms' || kind === 'stone') {
    const h = madd(madd(pel, UP, ARM_U), fw, ARM_F);
    if (kind === 'arms') items = [0, 1, 2].map((i) => { const c = madd(madd(h, UP, 0.04 + 0.045 + (i === 2 ? 0.078 : 0)), fw, -0.1 + 0.045 + (i === 2 ? 0.045 : i * 0.09)); return { kind: 'log', a: madd(c, rt, -0.3), b: madd(c, rt, 0.3), r: 0.045 }; });
    else items = [{ kind: 'stone', c: madd(madd(h, UP, 0.04 + 0.11), fw, 0.02), size: V(0.26, 0.2, 0.3) }];
  }
  const { J, contacts } = poseOf(s, t, B, W.feet, null);
  if (s !== 1) items = items.map((it) => scaleItem(it, s));
  if (kind === 'drag') {
    // the log's end in the right hand where the pose put it (the grip is past the arm's reach on purpose,
    // so the arm hangs straight back), its butt on the ground behind
    const end = madd(J[12], fw, -0.03 * s), butt = V(end.x - 2.3 * s, 0.1 * s, end.z + 0.15 * s);
    items = [{ kind: 'log', a: butt, b: end, r: 0.1 * s }];
  }
  // each bucket hangs from the hand that holds it (bucketHang)
  if (kind === 'buckets' || kind === 'bucket') items = (kind === 'buckets' ? ['L', 'R'] : ['R']).map((side) => ({ kind: 'bucket', side, ...bucketHang(J, side, s) }));
  return { J, items, contacts };
}
function scaleItem(it, s) {
  const o = { ...it };
  for (const k of ['a', 'b', 'c', 'size']) if (it[k]) o[k] = mul(it[k], s);
  if (it.r != null) o.r = it.r * s;
  return o;
}
// The carrying walks: eight steps across, the arms not swinging under a load (the free left arm swings
// with a shoulder log, less than empty).
function carryScript(kind) {
  const T = kind === 'drag' ? 0.75 : 0.6, len = kind === 'drag' ? 0.5 : 0.62;
  const w = walk({ x0: START, steps: [len, len, len, len, len, len, len, 0], T, arms: kind === 'shoulder' ? 0.25 : kind === 'drag' ? 0.2 : 0 });
  const keys = withBody(w.keys.map((k) => ({ ...k, lean: kind === 'drag' ? 0.1 : 0.04 })));
  const c = curve(keys);
  return { feet: { L: w.L, R: w.R }, body: (t) => c(t), end: w.t, x: w.x };
}

/* ============================== PASSES ============================== */

// The obstructions, at scale 1.
export const POLE_R = 0.04;
export const HEAD_POLE = { kind: 'pole', y: 1.54, r: POLE_R };      // its underside at 1.50 m: chin height
export const CHEST_POLE = { kind: 'pole', y: 1.12, r: POLE_R };     // underside 1.08 m: mid chest
export const KNEE_POLE = { kind: 'pole', y: 0.5, r: POLE_R };       // underside 0.46 m: just above the knee
export const SHIN_WALL = { kind: 'wall', x0: 0, x1: 0.2, h: 0.3 };
export const WAIST_WALL = { kind: 'wall', x0: 0, x1: 0.24, h: 0.95 };
export const SHIN_LEDGE = { kind: 'ledge', x0: 0, x1: 3, h: 0.3 };
export const WAIST_LEDGE = { kind: 'ledge', x0: 0, x1: 3, h: 0.95 };
// A ladder against a face (a pier's end, a loft): its rungs a hand's width out from the face (x =
// -off), even from the ground to the top floor at h (rung: the spacing it aims for, 0.25-0.33 m), its
// rails width apart and running rail on up past the top as handholds. The top floor is the last step. LADDER_FIT: the heights the ladder passes are
// made for (measured clean, tests/moves.test.mjs).
export const LADDER = { kind: 'ladder', x0: 0, x1: 3, h: 1.6, off: 0.18, rung: 0.3, width: 0.5, r: 0.016, rail: 0.9 };
export const LADDER_FIT = [1.2, 2.6];
export const rungsOf = (S) => { const n = Math.max(2, Math.round(S.h / S.rung)); return Array.from({ length: n - 1 }, (_, i) => ((i + 1) * S.h) / n); };
export const STAIRS = { kind: 'stairs', x0: 0, rise: 0.18, tread: 0.28, n: 4, top: 2.2 };
// A flight of stairs a host builds: { rises, tread }, tread i (0 to n - 1) running from x0 + i tread to
// the next, rises[i] its step up from the one before (the first from the ground before x0), the last
// tread the top floor. A rise of 0 is a landing tread, walked level; any other is FLIGHT.rise[0]-[1] m,
// the rises the stairs and stairs-down passes were measured clean on (tests/moves.test.mjs); the
// first and last rises are steps (a flight starts and ends on a riser). FLIGHT.tread: the treads.
export const FLIGHT = Object.freeze({ rise: Object.freeze([0.1, 0.2]), tread: Object.freeze([0.25, 0.32]), most: 400 });
// A flight of even steps for a height: round(h / rise) steps (at least two), each h / n high.
export function stairFlight(h, { rise = 0.18, tread = 0.28 } = {}) {
  const n = Math.max(2, Math.round(h / rise));
  return { rises: Array.from({ length: n }, () => h / n), tread };
}
// A flight checked and as a prop (scale 1): { kind: 'stairs', x0: 0, tread, rises, top, n, height };
// a number is stairFlight's flight for that height. Throws for a flight no stairs pass is made for.
export function flightOf(F) {
  if (typeof F === 'number') F = stairFlight(F);
  const rises = F && Array.isArray(F.rises) ? F.rises : null, tread = F && F.tread;
  const bad = (why) => { throw new Error(`move: no stairs are made for that flight (${why})`); };
  if (!rises || !rises.length) bad('no rises');
  if (rises.length > FLIGHT.most) bad(`${rises.length} treads, at most ${FLIGHT.most}`);
  if (!(tread >= FLIGHT.tread[0] - 1e-9 && tread <= FLIGHT.tread[1] + 1e-9)) bad(`tread ${tread}, not ${FLIGHT.tread[0]}-${FLIGHT.tread[1]} m`);
  rises.forEach((r, i) => {
    const step = r >= FLIGHT.rise[0] - 1e-9 && r <= FLIGHT.rise[1] + 1e-9;
    if (!(step || (r === 0 && i > 0 && i < rises.length - 1))) bad(`rise ${i} is ${r}, not 0 (a landing, inside) or ${FLIGHT.rise[0]}-${FLIGHT.rise[1]} m`);
  });
  const height = rises.reduce((a, r) => a + r, 0);
  return { kind: 'stairs', x0: 0, tread, rises: rises.slice(), top: 2.2, n: rises.length, height };
}
// The heights of a flight's treads, from the first up (a prop with rise and n: even steps).
const treadsOf = (S) => { const r = S.rises || Array.from({ length: S.n }, () => S.rise); let y = 0; return r.map((v) => (y += v)); };
const flightKey = (S) => `${S.tread.toFixed(4)}:${(S.rises || []).map((r) => r.toFixed(4)).join(',')}`;

// Duck under a pole at head height: walking up, the knees soften and the pelvis drops a little, the
// trunk tips forward a little and the upper back and neck round so the head goes down and forward;
// two short steps under, the eyes on the ground ahead, then straightening once the shoulders are past.
function duckHeadScript() {
  const w1 = walk({ x0: START, steps: [0.66, 0.66, 0.6], T: 0.56 });
  // under the pole: shorter, slower steps with the knees bent
  const w2 = walk({ x0: w1.x, L: w1.L, R: w1.R, first: w1.next, t0: w1.t, steps: [0.5, 0.48, 0.48], T: 0.66, arms: 0.15, lift: 0.08 });
  const w3 = walk({ x0: w2.x, L: w2.L, R: w2.R, first: w2.next, t0: w2.t, steps: [0.6, 0.66, 0.0], T: 0.56 });
  const c = curve(withBody([...w1.keys, ...w2.keys.slice(1), ...w3.keys.slice(1)]));
  // how far ducked, from where the pelvis is at every instant (keyed only at the walk's keys it would
  // fold the trunk in one key interval and snap the head down)
  const body = (t) => {
    const b = c(t), x = b.pel.x, d = smooth((x + 1.05) / 0.6) * (1 - smooth((x - 0.3) / 0.5));
    return { ...b, pel: V(x, b.pel.y - 0.1 * d, b.pel.z), lean: 0.03 + 0.3 * d, chestLean: 0.48 * d, headPitch: 0.05 + 0.5 * d };
  };
  return { feet: { L: w3.L, R: w3.R }, body, end: w3.t, x: w3.x };
}

// Duck under a pole at chest height: down into a deep crouch walk (a three-point crouch), the left
// hand put to the ground beside and ahead of the feet at each step to steady the body, the right hand
// low behind the hip dragging a sack; the head and trunk low until the hips are past, then up.
function duckChestScript() {
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  const wa = walk({ x0: START, L, R, steps: [0.6, 0.55, 0.0], T: 0.62, arms: 0.2 });
  const keys = [...wa.keys];
  const t0 = wa.t, STEP = 0.3, N = 8, CY = 0.72;
  let xl = L[L.length - 1].at.x, xr = R[R.length - 1].at.x, t = t0 + 0.25;
  const hand = (x) => ({ at: V(x, 0.045, -0.25), dir: norm(V(1, -0.05, 0.25)) });
  const HL = [{ at: V(Math.max(xl, xr) + 0.1, 0.75, -0.22) }];   // hanging; it goes down with the drop
  // the drop into the crouch, the feet together under the hips
  keys.push({ t: t0 + 0.55, pel: V((xl + xr) / 2 + 0.02, 0.45, 0.0), lean: 0.9, chestLean: 0.45, headPitch: -0.45, sideLean: -0.18 });
  for (let i = 0; i < N; i++) {
    // the hand first, a little ahead of where the feet will be; then the right foot; then the left
    // closing up almost level with it, so neither foot trails far behind the hips
    const front = Math.max(xr, xl);
    // (the first goes down with the drop, under the shoulder where it is then)
    HL.push(i ? { ...hand(front + STEP + 0.3), t0: t, t1: t + 0.26, lift: 0.07 } : { ...hand(front + 0.42), t0: t0 + 0.15, t1: t0 + 0.6, lift: 0.02 });
    const tR = t + 0.2, tL = t + 0.44;
    const pl = xl;
    xr = front + STEP; R.push({ at: V(xr, ANK, 0.15), t0: tR, t1: tR + 0.26, lift: 0.06, roll: 0.1 });
    xl = xr - 0.04; L.push({ at: V(xl, ANK, -0.13), t0: tL, t1: tL + 0.26, lift: 0.06, roll: 0.1 });
    keys.push({ t: tR + 0.26, pel: V((xr + pl) / 2 - 0.02, 0.46, 0.02), lean: 0.92, chestLean: 0.46, headPitch: -0.47, sideLean: -0.18 });
    keys.push({ t: tL + 0.26, pel: V((xr + xl) / 2 - 0.04, 0.44, -0.01), lean: 0.9, chestLean: 0.45, headPitch: -0.45, sideLean: -0.16 });
    t += CY;
  }
  // up once the hips are past the pole
  keys.push({ t: t + 0.6, pel: V(xl + 0.05, 0.9, 0), lean: 0.12, chestLean: 0.0, headPitch: 0.1, sideLean: 0 });
  const tUp = t;
  const wb = walk({ x0: (xl + xr) / 2, L, R, first: 'R', t0: tUp + 0.7, steps: [0.55, 0.62, 0.62, 0.0], T: 0.62, arms: 0.2 });
  keys.push(...wb.keys.slice(1).map((k) => ({ ...k, lean: 0.06, chestLean: 0, headPitch: 0.1, sideLean: 0 })));
  const body = curve(withBody(keys.map((k, i) => (i < wa.keys.length ? { ...k, lean: 0.06, chestLean: 0, headPitch: 0.1, sideLean: 0 } : k))));
  return {
    feet: { L, R }, hands: { L: HL },
    body: (tt) => {
      const b = body(tt);
      b.wL = smooth((tt - t0) / 0.5) * (1 - smooth((tt - tUp) / 0.4)); b.cL = lerp(0.35, 0.05, b.wL);
      b.kp = V(1, 0.3, 0);
      // the sack: the right hand low behind the hip
      b.wR = 1; b.gR = V(b.pel.x - 0.08, Math.max(0.12, b.pel.y - 0.5), 0.3); b.cR = 0.9; b.poleR = V(0.3, 0, 1);
      return b;
    },
    end: wb.t, x: wb.x,
  };
}

// Belly crawl under a pole at knee height (the low crawl): down to the knees and hands, lowered onto
// the belly; then push-pull - both forearms reach forward and the right knee draws up beside the hip,
// then the arms pull and the right leg pushes, the body sliding along the ground; past the pole, the
// hands push the chest up, a knee comes under, and up to standing.
function crawlScript() {
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  const wa = walk({ x0: START, L, R, steps: [0.32, 0.22, 0.0], T: 0.6, arms: 0.2 });
  const t0 = wa.t;   // standing still, feet together at x = xs
  const xs = wa.x;
  const keys = [...wa.keys.map((k) => ({ ...k }))];
  const K = (t, o) => keys.push({ t, ...o });
  const toe = norm(V(-1, -0.25, 0));      // kneeling: the toes behind the ankle, tucked
  // Down and up both turn about the knees: a knee stays where it was put down, the hip swings on a
  // thigh's length around it (a = 0 upright, ~pi/2 lying), and the shin lies flat behind it. The
  // pelvis is 0.04 ahead of the hips along the trunk.
  const THIGH = 0.45, SHIN = 0.44, KY = 0.06;
  const hipOn = (kn, a, pitch = a) => V(kn + THIGH * Math.sin(a) + 0.04 * Math.sin(pitch), KY + THIGH * Math.cos(a) + 0.04 * Math.cos(pitch), 0);
  // a swing of the hips about the knees, keyed every ~0.12 rad so the pelvis follows the arc (a
  // chord between two keys would bring the hip closer to the ankle and bend the knee into the ground)
  const arc = (kn, tA, tB, aA, aB, pA, pB, hA, hB) => {
    const n = Math.max(1, Math.ceil(Math.abs(aB - aA) / 0.12));
    for (let i = 1; i <= n; i++) {
      const u = i / n, e = u * u * (3 - 2 * u), a = lerp(aA, aB, e), p = lerp(pA, pB, e);
      K(lerp(tA, tB, u), { pel: hipOn(kn, a, p), pitch: p, lean: 0, headPitch: lerp(hA, hB, e) });
    }
  };
  const kn = xs + 0.05;                    // where the knees go down
  // kneel: one foot then the other steps back onto its knee (shin flat, toes tucked)
  L.push({ at: V(kn - SHIN + 0.01, 0.11, -0.12), dir: toe, t0: t0 + 0.15, t1: t0 + 0.75, lift: 0.05, roll: 0.2 });
  R.push({ at: V(kn - SHIN + 0.01, 0.11, 0.12), dir: toe, t0: t0 + 0.35, t1: t0 + 0.95, lift: 0.05, roll: 0.2 });
  K(t0 + 0.5, { pel: V(kn + 0.02, 0.66, 0), pitch: 0.1, lean: 0.2, headPitch: 0.15, aL: V(0.4, 0.52, 0.1), aR: V(0.4, 0.52, 0.1) });
  K(t0 + 0.95, { pel: hipOn(kn, 0.02, 0.12), pitch: 0.12, lean: 0.1, headPitch: 0.1, aL: V(0.5, 0.52, 0.1), aR: V(0.5, 0.52, 0.1) });
  K(t0 + 1.6, { pel: hipOn(kn, 0.15, 1.52), pitch: 1.52, lean: 0.0, headPitch: -0.8 });    // on hands and knees
  arc(kn, t0 + 1.7, t0 + 2.4, 0.15, 1.47, 1.52, 1.5, -0.8, -0.85);                            // down onto the belly
  // lying, the leg is straight along the ground: the ankle a leg's length behind the hip
  const px0 = hipOn(kn, 1.47, 1.5).x, lieX = px0 - 0.04 - 0.9;
  L.push({ at: V(lieX, 0.07, -0.12), dir: norm(V(-1, -0.6, 0)), t0: t0 + 2.05, t1: t0 + 2.5, lift: 0.02, roll: 0, free: true });
  R.push({ at: V(lieX, 0.07, 0.12), dir: norm(V(-1, -0.6, 0)), t0: t0 + 2.1, t1: t0 + 2.55, lift: 0.02, roll: 0, free: true });
  // hands: down under the shoulders on all fours, then forward to forearms flat as the body lowers
  const HL = [{ at: V(xs + 0.4, 0.4, -0.18) }], HR = [{ at: V(xs + 0.4, 0.4, 0.18) }];
  const handAt = (x, z) => ({ at: V(x, 0.04, z), dir: norm(V(1, 0, -z * 1.5)) });
  HL.push({ ...handAt(kn + 0.6, -0.2), t0: t0 + 0.95, t1: t0 + 1.45, lift: 0.02 });
  HR.push({ ...handAt(kn + 0.62, 0.2), t0: t0 + 1.0, t1: t0 + 1.5, lift: 0.02 });
  HL.push({ ...handAt(px0 + 0.39, -0.24), t0: t0 + 1.75, t1: t0 + 2.35, lift: 0.04 });
  HR.push({ ...handAt(px0 + 0.4, 0.24), t0: t0 + 1.77, t1: t0 + 2.37, lift: 0.04 });
  // the crawl: each cycle reach (both forearms forward 0.42 m, right knee up), then pull and push
  let px = px0, t = t0 + 2.6, ax = lieX;
  const CY = 1.5, ADV = 0.4, N = 6;
  for (let i = 0; i < N; i++) {
    const hx = px + 0.37 + ADV;
    HL.push({ ...handAt(hx + 0.02, -0.24), t0: t, t1: t + 0.5, lift: 0.07 });
    HR.push({ ...handAt(hx, 0.24), t0: t + 0.08, t1: t + 0.58, lift: 0.07 });
    // the right knee draws up and out beside the hip; the left leg trails straight
    R.push({ at: V(ax + 0.34, 0.07, 0.36), dir: norm(V(-0.6, -0.4, 0.7)), t0: t + 0.1, t1: t + 0.6, lift: 0.05, roll: 0 });
    K(t + 0.6, { pel: V(px + 0.03, 0.14, -0.02), pitch: 1.5, lean: -0.03, headPitch: -0.95, sideLean: 0.06, roll: -0.12 });
    // pull with the arms, push with the right leg: the body slides ADV
    px += ADV; ax += ADV;
    // (the straightened legs drag on their toes: they bear nothing, and are not held in place)
    R.push({ at: V(ax, 0.07, 0.12), dir: norm(V(-1, -0.6, 0)), t0: t + 0.75, t1: t + 1.4, lift: 0.01, roll: 0, free: true });
    L.push({ at: V(ax, 0.07, -0.12), dir: norm(V(-1, -0.6, 0)), t0: t + 0.75, t1: t + 1.4, lift: 0.005, roll: 0, free: true });
    K(t + 1.4, { pel: V(px, 0.13, 0), pitch: 1.5, lean: 0, headPitch: -0.85, sideLean: 0, roll: 0 });
    // the arms stay where they pulled to: the next reach starts from there
    t += CY;
  }
  // up: hands under the shoulders, the feet tuck their toes, and the hips swing back up over knees
  // that stay where they lie (a leg's thigh-length ahead of the ankles' shin-length)
  const kn2 = px - 0.04 * Math.sin(1.5) - THIGH * Math.sin(1.47), hx = px + 0.33;
  HL.push({ ...handAt(hx - 0.02, -0.2), t0: t, t1: t + 0.4, lift: 0.04 });
  HR.push({ ...handAt(hx, 0.2), t0: t + 0.05, t1: t + 0.45, lift: 0.04 });
  L.push({ at: V(ax + 0.01, 0.11, -0.12), dir: toe, t0: t + 0.3, t1: t + 0.6, lift: 0.02, roll: 0 });
  R.push({ at: V(ax + 0.01, 0.11, 0.12), dir: toe, t0: t + 0.35, t1: t + 0.65, lift: 0.02, roll: 0 });
  K(t + 0.35, { pel: V(px, 0.13, 0), pitch: 1.5, lean: 0, headPitch: -0.85 });
  arc(kn2, t + 0.45, t + 1.2, 1.47, 0.15, 1.5, 1.52, -0.85, -0.75);                         // back on hands and knees
  K(t + 1.4, { hold: true, pel: hipOn(kn2, 0.13, 1.5), pitch: 1.5, lean: 0.0, headPitch: -0.7 });
  K(t + 1.95, { pel: hipOn(kn2, 0.02, 0.3), pitch: 0.3, lean: 0.12, headPitch: 0.0 });       // up onto the knees
  HL.push({ at: V(kn2 + 0.3, 0.5, -0.22), t0: t + 1.3, t1: t + 1.9, lift: 0.05 });
  HR.push({ at: V(kn2 + 0.3, 0.5, 0.22), t0: t + 1.32, t1: t + 1.92, lift: 0.05 });
  // the right foot forward flat (half kneeling, shin upright), then stand on it
  R.push({ at: V(kn2 + 0.5, ANK, 0.12), t0: t + 1.85, t1: t + 2.35, lift: 0.08, roll: 0 });
  K(t + 2.5, { pel: V(kn2 + 0.16, 0.6, 0), pitch: 0.1, lean: 0.35, headPitch: 0.1, aL: V(0.3, 0.52, 0.1), aR: V(0.3, 0.52, 0.1) });
  L.push({ at: V(kn2 + 0.5, ANK, -0.1), t0: t + 2.75, t1: t + 3.25, lift: 0.1, roll: 0.15 });
  K(t + 3.35, { pel: V(kn2 + 0.48, 0.93, 0), pitch: 0, lean: 0.03, headPitch: 0.05, aL: V(0.05, 0.52, 0.07), aR: V(0.05, 0.52, 0.07) });
  const wb = walk({ x0: kn2 + 0.5, L, R, first: 'R', t0: t + 3.55, steps: [0.6, 0.66, 0.0], T: 0.56 });
  keys.push(...wb.keys.slice(1));
  const tHands0 = t0 + 0.9, tHands1 = t + 1.4;
  const body = curve(withBody(keys.sort((a, b) => a.t - b.t)));
  return {
    feet: { L, R }, hands: { L: HL, R: HR },
    body: (tt) => {
      const b = body(tt), w = smooth((tt - tHands0) / 0.5) * (1 - smooth((tt - tHands1) / 0.4));
      b.wL = w; b.wR = w; b.cL = lerp(0.35, 0.1, w); b.cR = lerp(0.35, 0.1, w);
      b.poleL = w > 0 ? V(-0.3, 0.2, -1) : V(0, 0, 0); b.poleR = w > 0 ? V(-0.3, 0.2, 1) : V(0, 0, 0);
      // lying, the right knee draws up out to the side along the ground, not down into it
      const prone = smooth((tt - (t0 + 2.2)) / 0.3) * (1 - smooth((tt - (tHands1 - 0.6)) / 0.3));
      if (prone > 0) b.kR = V(0, -0.12, prone);
      return b;
    },
    end: wb.t, x: wb.x,
  };
}

// Step over a wall at shin height: a normal approach; the lead (right) leg lifts with the hip and knee
// well flexed so the toe clears the top by about 10 cm, lands beyond, and the trail leg follows, the
// hip lifting and turning out a little; the arms open for balance.
function stepOverScript(W) {
  const h = W.h, x0 = W.x0, x1 = W.x1;
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  // the approach puts the trail (left) foot about 0.4 m before the wall, the right a step behind it
  const wa = walk({ x0: START, L, R, steps: [0.55, 0.53, 0.52], first: 'L', T: 0.56 });
  const lx = L[L.length - 1].at.x, t0 = wa.t;
  const clear = h + 0.1;           // the toe's clearance over the top
  const land = x1 + 0.25;
  // the lead foot: up steeply before the near edge, along over the top, down past the far edge (the
  // shin, angled back from the ankle, crosses the far corner only once the foot is well beyond it)
  R.push({ at: V(land, ANK, 0.1), t0, t1: t0 + 0.75, via: [V(x0 - 0.18, clear + 0.1, 0.12), V(x1 + 0.02, clear + 0.14, 0.12), V(land + 0.04, ANK + 0.12, 0.11)], roll: 0.2 });
  // the trail foot: the hip lifts and turns out, the knee high, the foot tucked up behind
  L.push({ at: V(land + 0.55, ANK, -0.1), t0: t0 + 0.72, t1: t0 + 1.55, via: [V(lx + 0.06, clear + 0.02, -0.14), V(x0 - 0.05, clear + 0.2, -0.15), V(x1 + 0.12, clear + 0.18, -0.15), V(land + 0.42, ANK + 0.1, -0.1)], roll: 0.1 });
  const keys = [...wa.keys];
  keys.push({ t: t0 + 0.35, pel: V(lx + 0.08, 0.95, -0.03), aL: V(0.35, 0.5, 0.2), aR: V(-0.2, 0.52, 0.15), lean: 0.06, headPitch: 0.35 });
  keys.push({ t: t0 + 0.78, pel: V((lx + land) / 2, 0.895, 0.0), aL: V(0.2, 0.5, 0.22), aR: V(0.1, 0.52, 0.18), lean: 0.1, headPitch: 0.3 });
  keys.push({ t: t0 + 1.25, pel: V(land + 0.03, 0.95, 0.03), aL: V(-0.2, 0.52, 0.12), aR: V(0.3, 0.5, 0.18), lean: 0.04, headPitch: 0.15 });
  const wb = walk({ x0: land + 0.27, L, R, first: 'R', t0: t0 + 1.65, steps: [0.6, 0.62, 0.0], T: 0.56 });
  keys.push(...wb.keys.slice(1));
  const c = curve(withBody(keys.map((k) => ({ lean: 0.03, headPitch: 0.1, ...k }))));
  return { feet: { L, R }, body: c, end: wb.t, x: wb.x };
}

// Climb over a waist-high wall (a slow step vault, the safety vault): the left hand goes on the top,
// the right foot steps up onto it, the weight comes over the hand, the left leg swings through between
// hand and foot and steps down on the far side, the hand lets go and the right foot comes down after.
function climbOverScript(W) {
  const h = W.h, x0 = W.x0, x1 = W.x1, mid = (x0 + x1) / 2;
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  // the approach ends with the feet together about 0.35 m before the wall
  const wa = walk({ x0: START, L, R, steps: [0.6, 0.6, 0.45, 0.0], first: 'R', T: 0.6 });
  const fx = L[L.length - 1].at.x, t0 = wa.t;
  const top = h + ANK;
  const HL = [{ at: V(fx + 0.3, 0.85, -0.25) }];
  // the left hand on the top, fingers forward over the far edge
  HL.push({ at: V(mid - 0.02, h + 0.035, -0.15), dir: norm(V(1, -0.15, 0.1)), t0: t0, t1: t0 + 0.5, via: [V(x0 - 0.1, h + 0.22, -0.2), V(x0 + 0.06, h + 0.12, -0.17)] });
  // the right foot up onto the top: a high step, the knee up near the chest
  R.push({ at: V(mid - 0.02, top, 0.1), dir: flatToe(0.3), t0: t0 + 0.35, t1: t0 + 0.95, via: [V(fx + 0.02, 0.55, 0.16), V(x0 - 0.2, 0.85, 0.2), V(x0 - 0.06, top + 0.1, 0.16)], roll: 0.25 });
  // the left foot pushes off as the hips rise over the hand and the right foot, and swings through
  // between them (knee folded), over the top and down to the ground beyond
  L.push({ at: V(x1 + 0.5, ANK, -0.08), t0: t0 + 1.05, t1: t0 + 2.4, via: [V(fx - 0.05, 0.6, -0.18), V(mid + 0.04, top + 0.22, -0.2), V(x1 + 0.32, top + 0.02, -0.15)], roll: 0.35 });
  HL.push({ at: V(x1 + 0.62, 0.85, -0.3), t0: t0 + 1.8, t1: t0 + 2.3, via: [V(mid + 0.06, h + 0.2, -0.2), V(x1 + 0.4, h + 0.12, -0.28)] });
  // the right foot pushes off the top as the left lands (before the hips drop below it) and comes down
  R.push({ at: V(x1 + 0.55, ANK, 0.12), t0: t0 + 1.9, t1: t0 + 2.6, via: [V(x1 + 0.2, top + 0.02, 0.15), V(x1 + 0.45, 0.4, 0.14)], roll: 0 });
  const keys = [...wa.keys];
  const K = (t, o) => keys.push({ t, ...o });
  K(t0 + 0.4, { pel: V(fx - 0.08, 0.92, -0.02), lean: 0.3, chestLean: 0.1, headPitch: 0.35, aR: V(0.3, 0.52, 0.15) });
  K(t0 + 0.95, { pel: V(fx - 0.12, 0.97, -0.04), lean: 0.5, chestLean: 0.12, headPitch: 0.45, aR: V(-0.1, 0.45, 0.8) });
  // the spring: the left foot pushes off and the hips go up and over the hand and the right foot, the
  // trunk folded far forward so the straight arm stays under the shoulder; the left leg tucks through
  K(t0 + 1.2, { pel: V(fx - 0.02, 1.02, -0.03), lean: 0.8, chestLean: 0.15, headPitch: 0.4, aR: V(-0.4, 0.4, 1.1) });
  K(t0 + 1.5, { pel: V(mid - 0.42, top + 0.36, -0.02), lean: 1.05, chestLean: 0.15, headPitch: 0.2, aR: V(-0.4, 0.4, 1.2) });
  K(t0 + 1.8, { pel: V(mid - 0.08, top + 0.36, 0.0), lean: 0.8, chestLean: 0.1, headPitch: 0.3, aR: V(-0.3, 0.4, 1.1) });
  K(t0 + 2.1, { pel: V(x1 + 0.05, top + 0.3, 0.02), lean: 0.5, chestLean: 0.05, headPitch: 0.35, aR: V(0.2, 0.5, 0.6) });
  K(t0 + 2.45, { pel: V(x1 + 0.33, 0.95, 0.02), lean: 0.3, chestLean: 0.05, headPitch: 0.3, aR: V(0.4, 0.52, 0.25) });
  K(t0 + 2.75, { pel: V(x1 + 0.46, 0.9, 0.02), lean: 0.08, chestLean: 0, headPitch: 0.15, aR: V(0.05, 0.52, 0.07) });
  K(t0 + 3.05, { pel: V(x1 + 0.48, 0.93, 0.0), lean: 0.04, chestLean: 0, headPitch: 0.1 });
  const wb = walk({ x0: x1 + 0.49, L, R, first: 'L', t0: t0 + 3.15, steps: [0.6, 0.62, 0.0], T: 0.58 });
  keys.push(...wb.keys.slice(1));
  const c = curve(withBody(keys.sort((a, b) => a.t - b.t).map((k) => ({ lean: 0.03, chestLean: 0, headPitch: 0.1, ...k }))));
  const tw0 = t0 + 0.1, tw1 = t0 + 1.55;
  return {
    feet: { L, R }, hands: { L: HL },
    body: (t) => {
      const b = c(t); b.wL = smooth((t - tw0) / 0.35) * (1 - smooth((t - tw1) / 0.3)); b.cL = lerp(0.35, 0.15, b.wL);
      // a foot on the top, or swinging through over it, folds its knee up toward the chest, not into the wall
      const up = (a0, a1) => smooth((t - a0) / 0.2) * (1 - smooth((t - a1) / 0.2));
      const r = up(t0 + 0.35, t0 + 2.3), l = up(t0 + 1.0, t0 + 1.85), on = smooth((t - (t0 + 0.9)) / 0.4);
      // (once the foot is on the top the knee bends in the leg's own plane: a set pole would lie along
      // the leg as the hips come over the foot, and the knee would flip)
      b.kR = on > 0 ? V(0, 0, 0) : norm(V(1 - 0.65 * r, r, 0.12));
      b.kL = norm(V(1 - 0.55 * l, l, -0.12 - 0.08 * l));
      if (b.wL > 0) b.poleL = V(-0.2, 0.5, -1);   // the bearing arm's elbow out and up, off the edge
      return b;
    },
    end: wb.t, x: wb.x,
  };
}

// Step up onto a ledge at shin height, or climb a flight of stairs: the lead foot placed flat on the
// step, the body brought up over it by that leg (the trunk leaning a little forward), the trail foot
// passing up to the next step - step over step - and the last step closing beside the other.
function stepUpScript(S) {
  const steps = S.kind === 'stairs' ? treadsOf(S).map((y, i) => ({ x: S.x0 + i * S.tread + S.tread * 0.45, y })) : [{ x: S.x0 + 0.25, y: S.h }];
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  const wa = walk({ x0: START, L, R, steps: [0.6, 0.6, 0.5], first: 'R', T: 0.56 });
  const keys = [...wa.keys];
  const plans = { L, R };
  let t = wa.t, side = wa.next;
  const P = 0.62;   // a step every P seconds: the lead foot's swing 0.45 s, the body rising over it after
  const up = (sd, x, y, tt, dur) => {
    const pl = plans[sd], z = sd === 'L' ? -0.1 : 0.1, from = pl[pl.length - 1].at;
    pl.push({ at: V(x, y + ANK, z), t0: tt, t1: tt + dur, via: V((from.x + x) / 2 - 0.05, Math.max(from.y, y + ANK) + 0.13, z), roll: 0.18 });
  };
  let ground = 0;
  for (const st of steps) {
    up(side, st.x, st.y, t, 0.45);
    // as the lead foot lands the pelvis is still at the old level; it rises over that foot while the
    // trail foot swings up past it
    keys.push({ t: t + 0.45, pel: V(st.x - 0.3, ground + 0.9, 0.02 * (side === 'L' ? 1 : -1)), lean: 0.18, headPitch: 0.3, aL: V(side === 'L' ? -0.2 : 0.2, 0.52, 0.07), aR: V(side === 'L' ? 0.2 : -0.2, 0.52, 0.07) });
    keys.push({ t: t + 0.85, pel: V(st.x - 0.06, st.y + 0.9, 0), lean: 0.14, headPitch: 0.25, aL: V(0, 0.52, 0.07), aR: V(0, 0.52, 0.07) });
    ground = st.y; t += P; side = side === 'L' ? 'R' : 'L';
  }
  const last = steps[steps.length - 1];
  up(side, last.x + 0.02, last.y, t, 0.45);
  keys.push({ t: t + 0.7, pel: V(last.x, last.y + 0.94, 0), lean: 0.03, headPitch: 0.1, aL: V(0.05, 0.52, 0.07), aR: V(0.05, 0.52, 0.07) });
  const wb = walk({ x0: last.x + 0.01, L, R, first: side === 'L' ? 'R' : 'L', t0: t + 0.8, steps: [0.6, 0.62, 0.0], T: 0.56, y: last.y });
  keys.push(...wb.keys.slice(1));
  const c = curve(withBody(keys.sort((a, b) => a.t - b.t).map((k) => ({ lean: 0.03, headPitch: 0.1, ...k }))));
  return { feet: { L, R }, body: c, end: wb.t, x: wb.x, y: last.y };
}

// Walk down a flight of stairs, facing down it: written in its own frame (the figure walking along +x
// from the top floor at the flight's height down to the ground, the top riser at x = 0), turned end
// for end onto the flight by the pass (turnedPass). One foot to each tread, step over step: the swing
// foot passes over the nose of the tread the other stands on and reaches down to the next while the
// standing knee bends to lower the body (the hips come down during the swing, not after the foot
// lands); the weight goes over the new foot; the eyes on the steps. A landing tread is a level step.
function stepDownScript(S) {
  const ys = treadsOf(S), n = ys.length, top = ys[n - 1], T = S.tread;
  // the treads met going down: the top floor's next tread first, the ground last
  const steps = [];
  for (let j = 1; j <= n; j++) steps.push({ x: (j - 1) * T + T * 0.45, y: j < n ? ys[n - 1 - j] : 0, nose: (j - 1) * T });
  const L = [{ at: V(START, top + ANK, -0.1) }], R = [{ at: V(START, top + ANK, 0.1) }];
  const wa = walk({ x0: START, L, R, steps: [0.6, 0.6, 0.45], first: 'R', T: 0.56, y: top });
  const keys = [...wa.keys], plans = { L, R };
  let t = wa.t, side = wa.next, stand = { x: -0.35, y: top };
  const P = 0.56, SW = 0.42;   // a step every P seconds, the foot's swing SW of it
  for (const st of steps) {
    const pl = plans[side], z = side === 'L' ? -0.1 : 0.1, from = pl[pl.length - 1].at;
    pl.push({ at: V(st.x, st.y + ANK, z), t0: t, t1: t + SW, via: V(st.nose - 0.03, Math.max(from.y, stand.y + ANK) + 0.06, z), roll: 0.15 });
    const sg = side === 'L' ? 1 : -1;
    // landing: the hips part way to the new foot and already down near its level
    keys.push({ t: t + SW, pel: V(lerp(stand.x, st.x, 0.45), st.y + 0.86, 0.015 * sg), lean: 0.06, headPitch: 0.38, aL: V(-0.08 * sg, 0.52, 0.1), aR: V(0.08 * sg, 0.52, 0.1) });
    // then over it
    keys.push({ t: t + P, pel: V(st.x - 0.02, st.y + 0.88, 0), lean: 0.05, headPitch: 0.36, aL: V(0.02, 0.52, 0.1), aR: V(0.02, 0.52, 0.1) });
    stand = st; t += P; side = side === 'L' ? 'R' : 'L';
  }
  const last = steps[n - 1];
  const pl = plans[side], z = side === 'L' ? -0.1 : 0.1, from = pl[pl.length - 1].at;
  pl.push({ at: V(last.x + 0.02, ANK, z), t0: t, t1: t + 0.45, via: V((from.x + last.x) / 2, Math.max(from.y, ANK) + 0.08, z) });
  keys.push({ t: t + 0.7, pel: V(last.x, 0.94, 0), lean: 0.03, headPitch: 0.1, aL: V(0.05, 0.52, 0.07), aR: V(0.05, 0.52, 0.07) });
  const wb = walk({ x0: last.x + 0.01, L, R, first: side === 'L' ? 'R' : 'L', t0: t + 0.8, steps: [0.6, 0.62, 0.0], T: 0.56, y: 0 });
  keys.push(...wb.keys.slice(1));
  const c = curve(withBody(keys.sort((a, b) => a.t - b.t).map((k) => ({ lean: 0.03, headPitch: 0.1, ...k }))));
  // the frame it is written in, end for end onto the flight's: x -> C - x, z -> -z (C: the top riser)
  return { feet: { L, R }, body: c, end: wb.t, x: wb.x, y: 0, top, turn: (n - 1) * T };
}

// Climb up onto a waist-high ledge (a mantle): both hands on the top edge, a dip and a spring, the
// feet scrabbling onto the face while the arms pull and then press the hips up to the edge; the right
// foot up onto the top beside the hands (knee to the chest), the weight over it, the hands off, and up
// to standing on the top as the left foot comes up beside it.
function climbUpScript(S) {
  const h = S.h, ex = S.x0;
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  const wa = walk({ x0: START, L, R, steps: [0.6, 0.6, 0.36, 0.0], first: 'R', T: 0.6 });
  const t0 = wa.t, fx = Math.max(L[L.length - 1].at.x, R[R.length - 1].at.x);
  const top = h + ANK;
  const HL = [{ at: V(fx + 0.2, 0.85, -0.24) }], HR = [{ at: V(fx + 0.2, 0.85, 0.24) }];
  const handTop = (z) => ({ at: V(ex + 0.16, h + 0.035, z), dir: norm(V(1, -0.1, z * -0.6)), via: [V(ex - 0.12, h + 0.25, z * 1.1), V(ex + 0.06, h + 0.15, z)] });
  HL.push({ ...handTop(-0.2), t0, t1: t0 + 0.5 });
  HR.push({ ...handTop(0.2), t0: t0 + 0.05, t1: t0 + 0.55 });
  // the spring: both feet leave the ground and hang below the hips, legs nearly straight down the face
  // (a bent knee would point into the ledge), following the hips up as the arms pull and press
  const hang = (z, y) => ({ at: V(ex - 0.27, y, z), dir: norm(V(0.35, -1, 0)), free: true });
  L.push({ ...hang(-0.1, 0.1), t0: t0 + 0.92, t1: t0 + 1.3, lift: 0.04, roll: 0.3 });
  R.push({ ...hang(0.1, 0.1), t0: t0 + 0.95, t1: t0 + 1.33, lift: 0.04, roll: 0.3 });
  L.push({ ...hang(-0.1, 0.32), t0: t0 + 1.33, t1: t0 + 1.7, lift: 0.0 });
  R.push({ ...hang(0.1, 0.32), t0: t0 + 1.35, t1: t0 + 1.72, lift: 0.0 });
  // the right foot up onto the top beside the hands
  R.push({ at: V(ex + 0.2, top, 0.12), t0: t0 + 1.75, t1: t0 + 2.3, via: [V(ex - 0.36, 0.62, 0.16), V(ex - 0.1, top + 0.08, 0.15)], roll: 0 });
  // standing up on it, the left foot comes off the face and up beside it
  L.push({ at: V(ex + 0.3, top, -0.11), t0: t0 + 2.45, t1: t0 + 3.15, via: [V(ex - 0.34, 0.62, -0.15), V(ex - 0.12, top + 0.2, -0.14)], roll: 0 });
  HL.push({ at: V(ex + 0.45, h + 0.8, -0.3), t0: t0 + 2.4, t1: t0 + 2.9, lift: 0.08 });
  HR.push({ at: V(ex + 0.45, h + 0.8, 0.3), t0: t0 + 2.42, t1: t0 + 2.92, lift: 0.08 });
  const keys = [...wa.keys];
  const K = (t, o) => keys.push({ t, ...o });
  K(t0 + 0.5, { pel: V(fx - 0.05, 0.9, 0), lean: 0.3, chestLean: 0.05, headPitch: 0.35 });
  K(t0 + 0.85, { pel: V(fx - 0.08, 0.78, 0), lean: 0.35, chestLean: 0.1, headPitch: 0.4 });     // the dip
  K(t0 + 1.3, { pel: V(ex - 0.24, h + 0.05, 0), lean: 0.45, chestLean: 0.1, headPitch: 0.35 });  // pulled up
  K(t0 + 1.7, { pel: V(ex - 0.27, h + 0.32, 0), lean: 1.0, chestLean: 0.1, headPitch: 0.1 });    // pressed out
  K(t0 + 2.0, { pel: V(ex - 0.29, h + 0.41, 0), lean: 1.15, chestLean: 0.15, headPitch: 0.15 });  // hips up and back: room for the foot
  K(t0 + 2.3, { pel: V(ex - 0.2, h + 0.44, 0.02), lean: 1.0, chestLean: 0.15, headPitch: 0.15 });
  K(t0 + 2.9, { pel: V(ex + 0.12, h + 0.55, 0.02), lean: 0.45, chestLean: 0.1, headPitch: 0.2 });
  K(t0 + 3.45, { pel: V(ex + 0.25, h + 0.93, 0), lean: 0.04, chestLean: 0, headPitch: 0.1 });
  const wb = walk({ x0: ex + 0.25, L, R, first: 'R', t0: t0 + 3.6, steps: [0.6, 0.62, 0.0], T: 0.56, y: h });
  keys.push(...wb.keys.slice(1));
  const c = curve(withBody(keys.sort((a, b) => a.t - b.t).map((k) => ({ lean: 0.03, chestLean: 0, headPitch: 0.1, ...k }))));
  const tw0 = t0 - 0.2, tw1 = t0 + 2.35;
  return {
    feet: { L, R }, hands: { L: HL, R: HR },
    body: (t) => {
      const b = c(t), w = smooth((t - tw0) / 0.35) * (1 - smooth((t - tw1) / 0.3));
      b.wL = w; b.wR = w; b.cL = lerp(0.35, 0.3, w); b.cR = lerp(0.35, 0.3, w);
      // a foot coming up onto the top folds its knee up toward the chest, not into the ledge
      const up = (a0, a1) => smooth((t - a0) / 0.15) * (1 - smooth((t - a1) / 0.2));
      const r = up(t0 + 1.62, t0 + 2.9), l = up(t0 + 2.45, t0 + 3.3);
      b.kR = norm(V(1, 0.45 * r, 0.12)); // the left knee lifts up and out over the edge first (forward, it would strike the edge), and
      // turns forward again before the foot is up level with it (an upward pole would then lie along the leg)
      const hi = l * (1 - smooth((t - (t0 + 2.65)) / 0.25));
      b.kL = norm(V(1 - 0.5 * hi, 0.45 * l + 0.75 * hi, -0.12 - 0.3 * l));
      if (w > 0) { b.poleL = V(-0.2, 0.5, -1); b.poleR = V(-0.2, 0.5, 1); }   // elbows out and up, off the edge
      return b;
    },
    end: wb.t, x: wb.x, y: h,
    mount: [t0, t0 + 3.55],   // standing before the face, and standing on the top before walking on
  };
}

// Climb a ladder up a face onto its top: walk up to it, hands onto the rungs at chest height, then a
// rung at a time, the hand on one side up a rung and then the foot on the other (each hand and foot
// two rungs a move, hand over hand), the body upright a forearm out from the rungs; at the top the
// hands go onto the floor beside the ladder's head, the feet come up to the last rung, the right foot
// goes up onto the top (knee to the chest), the weight over it, and up to standing as the left
// comes up beside it. ladder-down is this backwards (its window `mount`), backing down facing the
// rungs, as a ladder is climbed down.
function ladderScript(S) {
  const h = S.h, ys = rungsOf(S), n = ys.length + 1, gap = h / n, rx = -S.off, rz = S.width / 2, railTop = h + S.rail;
  const L = [{ at: V(START, ANK, -0.1) }], R = [{ at: V(START, ANK, 0.1) }];
  // walk up to the ladder, the toes a hand short of its rungs
  const stand = rx - 0.38;
  const wa = walk({ x0: START, L, R, steps: [0.6, 0.6, stand - START - 1.2, 0.0], first: 'R', T: 0.6 });
  const fx = stand, t0 = wa.t;
  const keys = [...wa.keys];
  const K = (t, o) => keys.push({ t, ...o });
  const rungY = (i) => (i <= 0 ? 0 : i < n ? ys[i - 1] : h);
  // a foot on a rung: the ball of the foot on it, the ankle behind and above it
  const onRung = (i, z) => V(rx - 0.11, rungY(i) + ANK, z);
  const footDir = norm(V(1, -0.25, 0));
  // a hand at height index j: on a rung below the top, on a rail above it (the rails run on up past
  // the top as handholds)
  // (the wrist behind the rung, the fingers hooked over it)
  const handAt = (j, z) => (j < n ? { at: V(rx - 0.075, rungY(j) + 0.035, z * 0.19), dir: norm(V(1, -0.25, 0)) }
    : { at: V(rx - 0.075, Math.min(railTop - 0.05, j * gap), z * rz), dir: norm(V(1, 0.05, -z * 0.35)) });
  const reachIx = (py) => Math.min(Math.floor((railTop - 0.05) / gap), Math.floor((py + 0.6) / gap));
  K(t0 + 0.4, { pel: V(stand - 0.06, 0.93, 0), lean: 0.05, headPitch: -0.1 });
  const HL = [{ at: V(fx + 0.15, 0.85, -0.24) }], HR = [{ at: V(fx + 0.15, 0.85, 0.24) }];
  let hL = reachIx(0.93) - 1, hR = reachIx(0.93);
  HL.push({ ...handAt(hL, -1), t0: t0 + 0.3, t1: t0 + 0.8 });
  HR.push({ ...handAt(hR, 1), t0: t0 + 0.4, t1: t0 + 0.9 });
  let t = t0 + 1.0, fL = 0, fR = 0, side = 'R';
  // the hips half a metre back from the rungs: any nearer and the stepping knee drives its shin into
  // the rung above the foot (measured: 0.33 m put a shin 7 cm into it)
  const PX = 0.5;
  const P = 0.9;   // a rung every P seconds: the hand moves in the first 0.35 s, the foot in the next 0.45
  const SIT = 0.86;   // the pelvis over the lower foot's rung, its leg near straight, the other bent
  K(t, { pel: V(stand - 0.04, 0.92, 0), lean: 0.04, headPitch: -0.2 });
  // climb until both feet are on the last rung below the top
  while (fL < n - 1 || fR < n - 1) {
    const other = side === 'R' ? 'L' : 'R', next = Math.min(n - 1, Math.max(fL, fR) + 1);
    const lowAfter = Math.min(side === 'L' ? next : fL, side === 'R' ? next : fR), py = rungY(lowAfter) + SIT;
    // the hand on the other side up as far as the body will be able to reach
    const moveHand = (sd, want, a, b) => {
      const z = sd === 'L' ? -1 : 1, pl = sd === 'L' ? HL : HR, from = pl[pl.length - 1].at, to = handAt(want, z);
      pl.push({ ...to, t0: a, t1: b, via: V(Math.min(from.x, to.at.x) - 0.08, (from.y + to.at.y) / 2 + 0.04, (from.z + to.at.z) / 2) });
      if (sd === 'L') hL = want; else hR = want;
    };
    const cur = other === 'L' ? hL : hR, want = Math.max(cur, reachIx(rungY(Math.min(fL, fR)) + SIT));
    if (want > cur) moveHand(other, want, t, t + 0.35);
    // and the hand on this side too, before the foot, if the body rising would leave it out of reach
    const mine = side === 'L' ? hL : hR, low = Math.ceil((py + 0.45) / gap);
    let d = 0;
    if (mine < low) { moveHand(side, Math.max(mine, Math.min(reachIx(rungY(Math.min(fL, fR)) + SIT), low)), t + 0.35, t + 0.7); d = 0.35; }
    const lower = Math.min(fL, fR), lowY = rungY(lower);
    const pl = side === 'L' ? L : R, z = side === 'L' ? -0.1 : 0.1, from = pl[pl.length - 1].at, to = onRung(next, z);
    pl.push({ at: to, dir: footDir, t0: t + d + 0.35, t1: t + d + 0.8, via: V(Math.min(from.x, to.x) - 0.1, Math.max(from.y, to.y) + 0.06, z), roll: 0 });
    if (side === 'L') fL = next; else fR = next;
    // the body sinks onto the stepping leg's knee as the foot goes up, then rises over it
    K(t + d + 0.35, { pel: V(rx - PX - 0.03, rungY(lower) + SIT, 0.015 * (side === 'L' ? 1 : -1)), lean: 0.06, headPitch: -0.15 });
    K(t + d + P, { pel: V(rx - PX, py, 0), lean: 0.05, headPitch: -0.1 });
    t += d;
    t += P; side = other;
    void lowY;
  }
  // the hands both up the rails as high as they reach
  const pyTop = rungY(n - 1) + SIT;
  for (const [sd, z] of [['L', -1], ['R', 1]]) {
    const pl = sd === 'L' ? HL : HR, ix = sd === 'L' ? hL : hR, want = reachIx(pyTop + 0.1);
    if (want > ix) { const from = pl[pl.length - 1].at, to = handAt(want, z); pl.push({ ...to, t0: t + (sd === 'L' ? 0 : 0.2), t1: t + (sd === 'L' ? 0.35 : 0.55), via: V(from.x - 0.06, (from.y + to.at.y) / 2 + 0.03, to.at.z) }); }
  }
  t += 0.6;
  // up onto the top: the right foot up onto it between the rails, the weight over it, the left up
  // beside it, and standing, the hands letting go of the rails
  const top = h + ANK, tUp = t;
  K(t, { pel: V(rx - 0.33, pyTop, 0), lean: 0.08, headPitch: 0.1 });
  R.push({ at: V(0.18, top, 0.1), t0: t + 0.1, t1: t + 0.7, via: [V(rx - 0.16, h - gap + 0.3, 0.12), V(-0.02, top + 0.1, 0.11)], roll: 0 });
  K(t + 0.7, { pel: V(rx - 0.26, pyTop + 0.06, 0.02), lean: 0.25, headPitch: 0.25 });
  K(t + 1.25, { pel: V(-0.08, h + 0.56, 0.03), lean: 0.4, headPitch: 0.25 });
  L.push({ at: V(0.26, top, -0.11), t0: t + 1.2, t1: t + 1.8, via: [V(rx - 0.14, h - gap + 0.3, -0.13), V(0.0, top + 0.12, -0.12)], roll: 0 });
  K(t + 1.85, { pel: V(0.16, h + 0.86, 0), lean: 0.12, headPitch: 0.12 });
  HL.push({ at: V(0.3, h + 0.82, -0.28), t0: t + 1.15, t1: t + 1.6, lift: 0.06 });
  HR.push({ at: V(0.3, h + 0.82, 0.28), t0: t + 1.2, t1: t + 1.65, lift: 0.06 });
  K(t + 2.3, { pel: V(0.22, h + 0.93, 0), lean: 0.04, chestLean: 0, headPitch: 0.1 });
  const wb = walk({ x0: 0.22, L, R, first: 'R', t0: t + 2.45, steps: [0.6, 0.62, 0.0], T: 0.56, y: h });
  keys.push(...wb.keys.slice(1));
  const c = curve(withBody(keys.sort((a, b) => a.t - b.t).map((k) => ({ lean: 0.03, chestLean: 0, headPitch: 0.1, ...k }))));
  const tw0 = t0 + 0.1, tw1 = tUp + 1.25;
  return {
    feet: { L, R }, hands: { L: HL, R: HR },
    body: (tt) => {
      const b = c(tt), w = smooth((tt - tw0) / 0.35) * (1 - smooth((tt - tw1) / 0.3));
      b.wL = w; b.wR = w; b.cL = lerp(0.35, 0.9, w); b.cR = lerp(0.35, 0.9, w);
      if (w > 0) { b.poleL = V(-0.3, -0.7, -1); b.poleR = V(-0.3, -0.7, 1); }   // elbows down and out
      // knees forward and a little out round the rungs on the ladder; up toward the chest onto the top
      const on = smooth((tt - t0 - 0.9) / 0.3) * (1 - smooth((tt - tUp - 1.6) / 0.3));
      b.kR = norm(V(1, 0.25 * on, 0.12 + 0.2 * on));
      b.kL = norm(V(1, 0.25 * on, -0.12 - 0.2 * on));
      return b;
    },
    end: wb.t, x: wb.x, y: h,
    mount: [t0, tUp + 2.4],
  };
}

function walkScript() {
  const w = walk({ x0: START, steps: [0.66, 0.68, 0.68, 0.68, 0.68, 0.68, 0.0], T: 0.55 });
  return { feet: { L: w.L, R: w.R }, body: curve(withBody(w.keys)), end: w.t, x: w.x };
}

// A pass: its script made once (once a height, for a pass made for the height it meets), posed at t
// (held at the end once it is over).
const scripts = new Map();
function scriptOf(name, h) {
  const key = h == null ? name : typeof h === 'number' ? `${name}@${h.toFixed(4)}` : MOVES[name].tub ? `${name}@${tubKey(h)}` : MOVES[name].window ? `${name}@${windowKey(h)}` : `${name}@${flightKey(h)}`;
  if (!scripts.has(key)) scripts.set(key, MOVES[name].window ? shutterScript(h) : h == null ? MOVES[name].script() : MOVES[name].made(h));
  return scripts.get(key);
}
// The height a pass is made for: null for its own prop, else h if the pass is made for heights and h
// lies in its fit (the heights it was measured clean at, tests/moves.test.mjs), else an error.
function fitted(name, h) {
  if (h == null) return null;
  if (MOVES[name].flight) return flightOf(h);
  if (MOVES[name].tub) { tubOf(h); return h; }
  const F = MOVES[name].fit;
  if (!F) throw new Error(`move: "${name}" is not made for a height`);
  if (!(h >= F[0] - 1e-9 && h <= F[1] + 1e-9)) throw new Error(`move: no ${name} is made for ${h} m (it fits ${F[0]}-${F[1]} m)`);
  return h;
}
// A pass written facing the other way (stairs-down), turned end for end onto its flight's frame.
function turnedPass(name, t, s, h) {
  const W = scriptOf(name, h), r = pass(name, t, s, h), C = W.turn * s;
  const P = (p) => p && V(C - p.x, p.y, -p.z), D = (d) => d && V(-d.x, d.y, -d.z);
  const J = r.J.map(P);
  if (r.J.hands) { const hh = (x) => x && Object.freeze({ ...x, dir: D(x.dir), thumb: D(x.thumb) }); J.hands = { L: hh(r.J.hands.L), R: hh(r.J.hands.R) }; }
  const contacts = {};
  for (const k in r.contacts) { const c = r.contacts[k]; contacts[k] = c && { ...c, p: P(c.p), dir: D(c.dir) }; }
  return { J, items: r.items, contacts };
}
function pass(name, t, s, h = null) {
  const W = scriptOf(name, h), B = { ...BODY, ...W.body(t) };
  const { J, contacts } = poseOf(s, t, B, W.feet, W.hands);
  const items = MOVES[name].items ? MOVES[name].items(J, t, s) : [];
  return { J, items, contacts };
}

/* ============================== SET-DOWN ============================== */

// Setting a load down and lifting it again (Colony Sim's drop): a bundle of short logs held across the
// forearms; squat with the back straight, set it on the ground, stand empty, then back down to lift it.
const setDownKeys = track([
  { t: 0, pel: V(-0.02, 0.94, 0), lean: -0.04, headPitch: 0.15, load: 1, low: 0 },
  { t: 0.12, hold: true, pel: V(-0.02, 0.94, 0), lean: -0.04, headPitch: 0.15, load: 1, low: 0 },
  { t: 0.3, pel: V(-0.12, 0.38, 0), lean: 0.8, headPitch: 0.35, load: 1, low: 1 },
  { t: 0.38, hold: true, pel: V(-0.12, 0.38, 0), lean: 0.8, headPitch: 0.35, load: 1, low: 1 },
  { t: 0.42, pel: V(-0.12, 0.38, 0), lean: 0.8, headPitch: 0.35, load: 0, low: 1 },
  { t: 0.58, hold: true, pel: V(-0.02, 0.94, 0), lean: 0.02, headPitch: 0.3, load: 0, low: 0 },
  { t: 0.68, hold: true, pel: V(-0.02, 0.94, 0), lean: 0.02, headPitch: 0.3, load: 0, low: 0 },
  { t: 0.84, pel: V(-0.12, 0.38, 0), lean: 0.8, headPitch: 0.35, load: 0, low: 1 },
  { t: 0.9, hold: true, pel: V(-0.12, 0.38, 0), lean: 0.8, headPitch: 0.35, load: 1, low: 1 },
]);
const BUNDLE = V(0.34, 0.13, 0);
// Setting a load down, as a pose a gait can wear: the set-down move's body at its lowest (the pelvis
// down and back, the spine leaned, the head bowed) and its hands, which carry the load from the carry
// hold to a point on the ground in front (metres at scale 1).
export const SET_DOWN = Object.freeze({ drop: 0.56, back: 0.1, lean: 0.8, headPitch: 0.35, reach: 0.34, lift: 0.15, half: 0.17 });
// The hands' grips with the load held (low 0) or set on the ground (low 1): from the carry hold over
// the pelvis pel to the point reach forward of the foot point and lift above it; fw forward, rt right.
export function setDownGrips(pel, low, fw, rt, foot, s = 1) {
  const held = madd(madd(pel, UP, ARM_U * s), fw, ARM_F * s), ground = madd(madd(foot, fw, SET_DOWN.reach * s), UP, SET_DOWN.lift * s);
  const c = lerpV(held, ground, low);
  return { gL: madd(c, rt, -SET_DOWN.half * s), gR: madd(c, rt, SET_DOWN.half * s), c };
}
// On a pose a gait builds (gaitPose, then buildPose(s, P)): k 0 the load held in the arms, 1 set on the
// ground in front of foot (the point on the ground under the figure). Moves P.pelvis down and back,
// leans the spine, bows the head, bends the knees forward and puts both hands on the load. The host
// shapes k over time (the move eases each way in about a second) and leaves the gait standing. Returns P.
export function setDownArms(P, k, { fw, rt, s = 1, foot }) {
  k = clamp01(k);
  P.pelvis = madd(madd(P.pelvis, fw, -SET_DOWN.back * k * s), UP, -SET_DOWN.drop * k * s);
  P.lean = lerp(P.lean || 0, SET_DOWN.lean, k); P.headPitch = lerp(P.headPitch || 0, SET_DOWN.headPitch, k);
  const { gL, gR } = setDownGrips(P.pelvis, k, fw, rt, foot, s);
  P.gripL = gL; P.gripR = gR; P.wL = 1; P.wR = 1;
  P.poleL = norm(madd(mul(UP, -0.4), rt, -1)); P.poleR = norm(madd(mul(UP, -0.4), rt, 1)); P.poleWL = 1; P.poleWR = 1;
  if (k > 0) { P.kneeL = norm(madd(fw, rt, -0.12)); P.kneeR = norm(madd(fw, rt, 0.12)); }
  return P;
}
function setDownItems(J, ph, s, K) {
  // the bundle sits between the hands while held, on the ground while not
  const hands = lerpV(J[8], J[12], 0.5);
  const held = madd(hands, UP, 0.07 * s);
  const c = K.load > 0.5 ? held : mul(BUNDLE, s);
  return [0, 1, 2].map((i) => { const o = madd(madd(c, UP, (i === 2 ? 0.078 : 0) * s), X, (i === 2 ? 0 : (i - 0.5) * 0.09) * s); return { kind: 'log', a: madd(o, Z, -0.3 * s), b: madd(o, Z, 0.3 * s), r: 0.045 * s }; });
}

/* ============================== WATER: DRINKING, FILLING, POURING ============================== */

// Version 11 (2026-12-08), made for Colony Sim's thirst (the CD: water brought on the boat, then sea
// water boiled and its steam caught on a leaf, and later fetched from the pond in buckets): drinking
// from a cup, drinking from the hands at the water's edge, dipping a vessel to fill it, and pouring
// from one into another. The vessels are zmh-materials' (lib/vessels.mjs); a move gives where it is
// (items: { kind: 'cup' | 'vessel', at, up }: `at` the middle of its rim for a vessel, of its base for
// a cup; `up` its axis, from the base to the rim) and the host draws its own there.
// Where the mouth is: 9 cm ahead of the head's centre toward the nose tip, 6 cm down the neck's line.
export const mouthOf = (J) => madd(madd(J[4], norm(sub(J[21], J[4])), 0.09), norm(sub(J[4], J[3])), -0.06);
// The cup (zmh-materials' cupMesh: 10 cm tall, 4 cm round at the rim); a hand holds it round its
// middle from the right, the wrist `side` out from its axis.
export const CUP = Object.freeze({ h: 0.1, r: 0.04, side: 0.075 });
// A vessel is held by its rim, a hand either side `half` out from the middle (a pot's lugs, a
// bucket's rim): zmh-materials' pot is 21.6 cm across its rim and its bucket 30.4.
export const VESSEL = Object.freeze({ half: 0.14 });
// The water's level relative to the feet that the moves at its edge are made for (move(name, t, s, w);
// w > 0: the feet in it, wading; w < 0: a bank above it): from 10 cm of bank to 15 cm of wading.
export const EDGE_FIT = Object.freeze([-0.1, 0.15]);
export const EDGE_W = 0;
// Pouring into a mouth `h` above the floor, POUR.ahead in front: from a bucket on the ground (0.3) to a
// barrel on a stand (1.1).
export const POUR = Object.freeze({ ahead: 0.45, fit: Object.freeze([0.3, 1.1]), h: 0.56 });
const tipFwd = (a) => V(Math.sin(a), Math.cos(a), 0);
const SQUAT_FEET = () => standFeet(V(0.02, ANK, -0.17), V(0.02, ANK, 0.17), 0.45);

// Drinking from a cup, standing: the cup held at the chest, raised to the mouth, tipped up as the head
// goes back for a long sip, lowered and held. The left arm hangs. A sip every 6 seconds.
const drinkKeys = track([
  { t: 0, k: 0, th: 0, headPitch: 0.12, lean: 0.02 },
  { t: 0.15, k: 0, th: 0, headPitch: 0.12, lean: 0.02 },
  { t: 0.32, k: 1, th: 0.55, headPitch: 0.05, lean: 0.0 },
  { t: 0.42, k: 1, th: 0.9, headPitch: -0.12, lean: -0.02 },
  { t: 0.58, hold: true, k: 1, th: 1.35, headPitch: -0.3, lean: -0.04 },
  { t: 0.7, k: 1, th: 0.6, headPitch: 0.0, lean: 0.0 },
  { t: 0.86, k: 0, th: 0, headPitch: 0.12, lean: 0.02 },
]);
function drinkPose(t, s) {
  const A = MOVES.drink, ph = frac(t / A.period), K = drinkKeys(ph);
  const B = { ...BODY, ...standFeet(V(0.02, ANK, -0.12), V(-0.04, ANK, 0.12), 0.2), pel: V(-0.01, 0.94, 0), headPitch: K.headPitch, lean: K.lean, headYaw: 0 };
  B.breath = breathOf(t, A.period, s);
  const J0 = poseOf(1, t, B, {}, null).J, mouth = mouthOf(J0);
  // the cup: resting before the chest, upright; at the mouth its rim on the lips and tipped toward them
  const up = V(-Math.sin(K.th), Math.cos(K.th), 0), rest = V(0.27, 1.02, 0.1);
  const atMouth = sub(madd(mouth, X, 0.015), mul(up, CUP.h));
  const base = lerpV(rest, atMouth, smooth(K.k));
  B.wR = 1; B.gR = add(madd(base, up, CUP.h * 0.45), V(-0.01, -0.02, CUP.side)); B.cR = 0.8; B.poleR = V(0, -0.5, 1);
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: [{ kind: 'cup', at: mul(base, s), up }], contacts };
}

// At the water's edge, squatting (heels down, as the squat): drinking from the hands (drink-water) and
// filling a vessel (fill). w is the water's level relative to the feet (EDGE_FIT).
function edgeBody(K, w) {
  // the lower the water, the deeper the reach: the lean grows and the pelvis drops a little
  const low = Math.max(0, -w);
  return { ...BODY, ...SQUAT_FEET(), kp: V(1, 0, 0), pel: V(-0.12 + K.lean * 0.02, 0.4 - low * 0.3 - K.lean * 0.03, 0), lean: K.lean + low * 0.8 * K.dip, chestLean: K.chestLean ?? 0.1, headPitch: K.headPitch, headYaw: 0 };
}
// drink-water: both hands cupped, down into the water, up to the mouth, a sip, down again: a scoop
// every 4 seconds.
const drinkWaterKeys = track([
  { t: 0, lean: 0.45, dip: 0, m: 0, headPitch: 0.2 },
  { t: 0.12, lean: 0.45, dip: 0, m: 0, headPitch: 0.2 },
  { t: 0.3, hold: true, lean: 1.2, dip: 1, m: 0, headPitch: 0.5 },
  { t: 0.5, lean: 0.6, dip: 0, m: 1, headPitch: 0.05 },
  { t: 0.66, hold: true, lean: 0.55, dip: 0, m: 1, headPitch: -0.1 },
  { t: 0.85, lean: 0.45, dip: 0, m: 0, headPitch: 0.2 },
]);
function drinkWaterPose(t, s, w) {
  w = w ?? EDGE_W;
  const A = MOVES['drink-water'], ph = frac(t / A.period), K = drinkWaterKeys(ph);
  const B = edgeBody(K, w);
  B.breath = breathOf(t, A.period, s);
  const mouth = mouthOf(poseOf(1, t, B, {}, null).J);
  for (const [side, sg] of [['L', -1], ['R', 1]]) {
    const knee = V(0.33, 0.47, sg * 0.15), water = V(0.44, w + 0.04, sg * 0.05), lips = add(mouth, V(0.03, -0.07, sg * 0.035));
    const g = lerpV(lerpV(knee, water, smooth(K.dip)), lips, smooth(K.m));
    B['w' + side] = 1; B['g' + side] = g; B['c' + side] = 0.25 + 0.35 * Math.max(K.dip, K.m);
    B['d' + side] = SCOOP_DIR; B['dw' + side] = smooth(K.dip);
    B['pole' + side] = V(0, -0.3, sg);
  }
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: [], contacts };
}
// fill: a vessel held by its rim either side, lowered tipped forward so the water runs in over its
// front lip, held under to fill, lifted out upright and held at the knees. 5 seconds a dip.
const fillKeys = track([
  { t: 0, lean: 0.45, dip: 0, th: 0, lift: 0, headPitch: 0.25 },
  { t: 0.12, lean: 0.45, dip: 0, th: 0, lift: 0, headPitch: 0.25 },
  { t: 0.32, lean: 1.15, dip: 1, th: 0.7, lift: 0, headPitch: 0.5 },
  { t: 0.5, hold: true, lean: 1.15, dip: 1, th: 0.15, lift: 0, headPitch: 0.5 },
  { t: 0.68, lean: 0.6, dip: 0.4, th: 0, lift: 1, headPitch: 0.3 },
  { t: 0.88, lean: 0.45, dip: 0, th: 0, lift: 0, headPitch: 0.25 },
]);
function fillPose(t, s, w) {
  w = w ?? EDGE_W;
  const A = MOVES.fill, ph = frac(t / A.period), K = fillKeys(ph);
  const B = edgeBody(K, w);
  B.breath = breathOf(t, A.period, s);
  // the rim's middle: at the knees; down at the water, its front lip under; lifted clear of it
  const knees = V(0.4, 0.5, 0), under = V(0.46, w - 0.03, 0), out = V(0.45, Math.max(w + 0.3, 0.45), 0);
  const rim = lerpV(lerpV(knees, under, smooth(K.dip)), out, smooth(K.lift) * (1 - smooth(K.dip)));
  const up = tipFwd(K.th);
  for (const [side, sg] of [['L', -1], ['R', 1]]) {
    B['w' + side] = 1; B['g' + side] = add(rim, V(-0.02, 0.035, sg * VESSEL.half)); B['c' + side] = 0.75;
    B['pole' + side] = V(0, -0.4, sg);
  }
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: [{ kind: 'vessel', at: mul(rim, s), up }], contacts };
}
// pour: standing before a mouth h above the floor and POUR.ahead out (a cask's, a bucket's), a vessel
// held by its rim lifted over it and tipped forward until it pours, then righted and lowered to the
// waist. Below a mouth at the waist the figure stoops (knees and hips). 5 seconds a pour.
const pourKeys = track([
  { t: 0, up: 0, th: 0 },
  { t: 0.12, up: 0, th: 0 },
  { t: 0.32, up: 1, th: 0.2 },
  { t: 0.5, up: 1, th: 1.75 },
  { t: 0.62, hold: true, up: 1, th: 1.9 },
  { t: 0.74, up: 1, th: 0.3 },
  { t: 0.9, up: 0, th: 0 },
]);
function pourPose(t, s, h) {
  h = h ?? POUR.h;
  const A = MOVES.pour, ph = frac(t / A.period), K = pourKeys(ph), low = Math.max(0, 0.85 - h) * smooth(K.up);
  const B = { ...BODY, ...standFeet(V(0.02, ANK, -0.14), V(-0.06, ANK, 0.14), 0.2), kp: V(0.4, 1, 0),
    pel: V(-0.04 - low * 0.25, 0.94 - low * 0.45, 0), lean: 0.08 + low * 1.0, chestLean: 0.04 + low * 0.25, headPitch: 0.3 + low * 0.3, headYaw: 0 };
  B.breath = breathOf(t, A.period, s);
  const up = tipFwd(K.th);
  // over the mouth: tipped past level, the rim's lowest lip (its front) comes 4 cm back and 13 cm
  // down from the rim's middle, so the middle goes there and the lip pours in just over the mouth
  const over = V(POUR.ahead + 0.03, h + 0.2, 0), waist = V(0.3, 0.95 - low * 0.3, 0);
  const rim = lerpV(waist, over, smooth(K.up));
  for (const [side, sg] of [['L', -1], ['R', 1]]) {
    B['w' + side] = 1; B['g' + side] = add(rim, V(-0.02, 0.035, sg * VESSEL.half)); B['c' + side] = 0.75;
    B['pole' + side] = V(0, -0.4, sg);
  }
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: [{ kind: 'vessel', at: mul(rim, s), up }], contacts };
}

/* ============================== THE SHOWER ============================== */

// A shower stall (Colony Sim's, zmh-materials' `shower` structure, version 13): a tub on a deck over the
// stall, filled by bucket from a ladder up its back; a wooden lever under the deck that opens its valve;
// and a drilled rose under the tub that the bather stands beneath.
//
// The tub's ladder (TUB_LADDER): a ladder `off` out from the stall's back (the face, x >= 0) and `h`
// high (the deck's top; its rails `rail` higher), rungs at rungsOf; `fill` the height of the rung a
// filler stands on, `rim` the height of the tub's rim, `ahead` its middle in from the rungs and `tubR`
// its radius. zmh-materials' showerInfo() gives a host all of them (its test checks the two agree).
export const TUB_LADDER = Object.freeze({ kind: 'ladder', x0: 0, x1: 1.1, h: 2.25, off: 0.18, rung: 0.3, width: 0.5, r: 0.02, rail: 0.1, fill: 1.40625, rim: 2.57, ahead: 0.59, tubR: 0.2 });
// What fill-tub is made for: a ladder in LADDER_FIT standing at least `toes` off the stall, the fill one
// of its rungs, the rim `chest` over it (chest to shoulder height, to tip a bucket in over it), the tub's
// middle `ahead` in from the rungs and its rim `tall` over the deck. Measured clean across them
// (tests/moves.test.mjs); first assumed wider (a rim 1.1-1.45 m over the rung, a tub 0.45-0.65 m in), a rim
// 1.25 m or more over the rung put the tipped bucket's base in the face and a tub 0.62 m in or more took
// the hands off its rim. zmh-materials' stall is at 1.16 and 0.59.
export const TUB_FIT = Object.freeze({ chest: Object.freeze([1.1, 1.2]), ahead: Object.freeze([0.52, 0.6]), tall: Object.freeze([0.2, 0.45]), toes: 0.15 });
const tubKey = (F) => { const S = { ...TUB_LADDER, ...F }; return `tub:${S.h.toFixed(4)}:${S.fill.toFixed(4)}:${S.rim.toFixed(4)}:${S.ahead.toFixed(4)}:${S.off.toFixed(4)}`; };
// The whole tub ladder for { h, fill, rim, ahead } (TUB_LADDER's for any left out), or an error naming
// what does not fit.
export function tubOf(F) {
  const S = { ...TUB_LADDER, ...F }, ys = rungsOf(S);
  const no = (why) => { throw new Error(`move: no fill-tub is made for that tub (${why})`); };
  if (!(S.h >= LADDER_FIT[0] - 1e-9 && S.h <= LADDER_FIT[1] + 1e-9)) no(`a ladder ${S.h} m high; it fits ${LADDER_FIT[0]}-${LADDER_FIT[1]} m`);
  // a foot on a rung wants toe room behind it (the first stall's ladder stood 5 cm off its posts)
  if (!(S.off >= TUB_FIT.toes - 1e-9)) no(`a ladder ${S.off} m off the stall; a foot on a rung wants ${TUB_FIT.toes} m`);
  const k = ys.findIndex((y) => Math.abs(y - S.fill) < 1e-3);
  if (k < 0) no(`no rung at ${S.fill} m`);
  const u = S.rim - ys[k];
  if (!(u >= TUB_FIT.chest[0] - 1e-9 && u <= TUB_FIT.chest[1] + 1e-9)) no(`the rim ${u.toFixed(3)} m over the fill rung; it fits ${TUB_FIT.chest[0]}-${TUB_FIT.chest[1]} m`);
  if (!(S.ahead >= TUB_FIT.ahead[0] - 1e-9 && S.ahead <= TUB_FIT.ahead[1] + 1e-9)) no(`the tub ${S.ahead} m in from the rungs; it fits ${TUB_FIT.ahead[0]}-${TUB_FIT.ahead[1]} m`);
  if (!(S.rim - S.h >= TUB_FIT.tall[0] - 1e-9 && S.rim - S.h <= TUB_FIT.tall[1] + 1e-9)) no(`a rim ${(S.rim - S.h).toFixed(3)} m over the deck`);
  return Object.freeze({ ...S, fill: ys[k], k: k + 1 });
}
// The bucket in hand (zmh-materials' ~10 L bucket, BUCKET_HANG): hanging by its bail, its rim's middle
// HANG_RIM under the wrist (the bail's top in the palm, 6 cm on from the wrist, and the rim 0.29 m over
// the base, 0.515 under the bail's top). On the ladder it hangs BUCKET_OUT out from the pelvis, clear of
// the right rail (0.25 out, 4 cm round) and the legs.
const HANG_RIM = BUCKET_HANG.palm + BUCKET_HANG.bail - 0.29, BUCKET_OUT = 0.47;

// fill-tub: standing at the foot of the tub's ladder with a full bucket hanging from the right hand,
// climb one-handed (the left hand up the rungs, a rung at a time as ladder-up climbs, each foot two
// rungs a move) until both feet are on the fill rung; step in against the ladder, lift the bucket by
// its bail up outside the right rail and in over the deck's edge, take its rim in the left hand and then
// the right, lift it over the tub and tip it until it pours, right it, bring it back out and down on
// its bail, and climb down backwards with it empty (the climb played back: a ladder is climbed down
// facing it), to stand where it began. Played twice for a tub (two buckets). Made for the stall's tub
// ladder (tubOf: a host passes showerInfo's { h, fill, rim, ahead }; null for TUB_LADDER's).
// It starts at the ladder's foot (x0), not START: a host walks its filler there first.
function fillTubScript(F) {
  const S = tubOf(F), h = S.h, ys = rungsOf(S), n = ys.length + 1, gap = h / n, rx = -S.off, rz = S.width / 2, railTop = h + S.rail;
  const rungY = (i) => (i <= 0 ? 0 : i < n ? ys[i - 1] : h);
  const stand = rx - 0.38, kTop = S.k;
  const L = [{ at: V(stand, ANK, -0.1) }], R = [{ at: V(stand, ANK, 0.1) }];
  const keys = [{ t: 0, pel: V(stand - 0.01, 0.94, 0), lean: 0.03, headPitch: 0.1 }];
  const K = (t, o) => keys.push({ t, ...o });
  const onRung = (i, z) => V(rx - 0.11, rungY(i) + ANK, z);
  const footDir = norm(V(1, -0.25, 0));
  // the left hand on a rung (the wrist behind it, the fingers hooked over) or, above the last, the left
  // rail's top
  const handAt = (j) => (j < n ? { at: V(rx - 0.075, rungY(j) + 0.035, -0.19), dir: norm(V(1, -0.25, 0)) }
    : { at: V(rx - 0.075, railTop - 0.04, -rz), dir: norm(V(1, 0.05, 0.35)) });
  const reachIx = (py) => Math.min(Math.floor((railTop - 0.05) / gap), Math.floor((py + 0.6) / gap));
  const HL = [{ at: V(stand + 0.17, 0.85, -0.24) }];
  let hL = reachIx(0.93);
  K(0.3, { pel: V(stand - 0.04, 0.93, 0), lean: 0.05, headPitch: -0.1 });
  HL.push({ ...handAt(hL), t0: 0.3, t1: 0.85 });
  let t = 1.0, fL = 0, fR = 0, side = 'R';
  // (the hips further back from the rungs than ladder-up's 0.5: the knees kept in off the rails come
  // nearer the rung above)
  const PX = 0.56, P = 0.9, SIT = 0.86;
  K(t, { pel: V(stand - 0.04, 0.92, 0), lean: 0.04, headPitch: -0.2 });
  while (fL < kTop || fR < kTop) {
    const next = Math.min(kTop, Math.max(fL, fR) + 1), lower = Math.min(fL, fR);
    const lowAfter = Math.min(side === 'L' ? next : fL, side === 'R' ? next : fR), py = rungY(lowAfter) + SIT;
    // the one hand up first, as far as the body will reach, while both feet hold
    const want = Math.max(hL, reachIx(rungY(lower) + SIT));
    let d = 0;
    if (want > hL) {
      const from = HL[HL.length - 1].at, to = handAt(want);
      HL.push({ ...to, t0: t, t1: t + 0.35, via: V(Math.min(from.x, to.at.x) - 0.08, (from.y + to.at.y) / 2 + 0.04, (from.z + to.at.z) / 2) });
      hL = want; d = 0.35;
    }
    const pl = side === 'L' ? L : R, z = side === 'L' ? -0.1 : 0.1, from = pl[pl.length - 1].at, to = onRung(next, z);
    pl.push({ at: to, dir: footDir, t0: t + d + 0.35, t1: t + d + 0.8, via: V(Math.min(from.x, to.x) - 0.1, Math.max(from.y, to.y) + 0.06, z), roll: 0 });
    if (side === 'L') fL = next; else fR = next;
    K(t + d + 0.35, { pel: V(rx - PX - 0.03, rungY(lower) + SIT, 0.015 * (side === 'L' ? 1 : -1)), lean: 0.06, headPitch: -0.15 });
    // (the last step up, the hand on the rail's top: the hips come in to keep it in reach)
    K(t + d + P, { pel: V(rx - PX + (fL === kTop && fR === kTop ? 0.12 : 0), py, 0), lean: 0.05, headPitch: -0.1 });
    t += d + P; side = side === 'L' ? 'R' : 'L';
  }
  // stand up on the fill rung against the ladder (the legs near straight, the thighs clear of the rungs
  // above), and the hand to the highest hold it then reaches: the left rail's top
  const pyTop = rungY(kTop) + SIT, fy = rungY(kTop), stood = V(rx - 0.2, fy + 1.0, 0), standAt = t;
  K(t + 0.8, { pel: stood, lean: 0.1, headPitch: 0.15 });
  const top = reachIx(stood.y + 0.1);
  if (top > hL) { const from = HL[HL.length - 1].at, to = handAt(top); HL.push({ ...to, t0: t + 0.75, t1: t + 1.15, via: V(from.x - 0.06, (from.y + to.at.y) / 2 + 0.03, (from.z + to.at.z) / 2) }); hL = top; }
  t += 1.3;
  K(t, { pel: stood, lean: 0.1, headPitch: 0.15 });
  const c = curve(withBody(keys.sort((a, b) => a.t - b.t).map((q) => ({ lean: 0.03, chestLean: 0, headPitch: 0.1, ...q }))));
  const climb = t;
  // the pour, from the climb's end (u = 0) to the same pose (u = POUR_T): the body, the bucket's rim
  // and tip, and which hold each hand has
  // (over: the rim's middle as it pours, the lip in over the tub's near side and the bucket held off
  // to the right of the face, whose base swings back toward the pourer as it tips)
  const over = V(rx + S.ahead - 0.04, S.rim + 0.18, 0.12);
  // the bucket's rim: lifted on its bail up outside the right rail, in over the deck's edge (its base
  // just over the deck), slid in before the chest, then in both hands lifted over the tub
  const lift = V(rx - 0.22, h + 0.33, BUCKET_OUT), edge = V(rx + 0.2, h + 0.31, BUCKET_OUT), front = V(rx + 0.2, h + 0.31, 0.12);
  const bodyKeys = curve(withBody(carry([
    { t: 0, pel: stood, lean: 0.1, chestLean: 0, headPitch: 0.15, headYaw: 0 },
    { t: 0.6, lean: 0.12 },
    { t: 2.4, lean: 0.22, headPitch: 0.35 },
    { t: 3.8, lean: 0.32, chestLean: 0.06, headPitch: 0.05, headYaw: -0.2 },
    { t: 5.8, hold: true, lean: 0.32, chestLean: 0.06, headPitch: 0.05, headYaw: -0.2 },
    { t: 6.5, lean: 0.22, chestLean: 0, headPitch: 0.35, headYaw: 0 },
    { t: 8.3, lean: 0.12, headPitch: 0.15 },
    { t: 9.6, lean: 0.1, headPitch: 0.15 },
  ])));
  // a: hanging -> lifted; b: -> over the deck's edge; i: -> in before the chest; cc: -> over the tub
  const rimKeys = curve(carry([
    { t: 0, a: 0, b: 0, i: 0, cc: 0, th: 0, poured: 0 },
    { t: 0.6, a: 0 }, { t: 1.3, a: 1 }, { t: 1.9, b: 1 }, { t: 2.4, i: 1 }, { t: 3.05, cc: 0 }, { t: 3.8, cc: 1, th: 0.2 },
    { t: 4.5, th: 1.55, poured: 0.3 }, { t: 5.2, hold: true, th: 1.72, poured: 1 }, { t: 5.8, th: 0.3 }, { t: 6.4, cc: 0, th: 0 },
    { t: 7.3, i: 1 }, { t: 7.8, i: 0 }, { t: 8.3, b: 0 }, { t: 9.0, a: 0 }, { t: 9.6, a: 0 },
  ]));
  // the hands: the right on the bail (bail 1) or the rim (0); the left on its hold (grab 1) or the rim (0)
  const handKeys = curve(carry([
    { t: 0, bail: 1, grab: 1 }, { t: 2.3, grab: 1 }, { t: 2.7, grab: 0 }, { t: 2.71, bail: 1 }, { t: 3.05, bail: 0 },
    { t: 6.4, bail: 0 }, { t: 6.8, bail: 1 }, { t: 6.85, grab: 0 }, { t: 7.3, grab: 1 }, { t: 9.6, grab: 1 },
  ]));
  const POUR_T = 9.6, holdAt = contactAt(HL, climb, false);
  return { feet: { L, R }, hands: { L: HL }, body: c, climb, standAt, POUR_T, end: 2 * climb + POUR_T, x0: stand, x: stand, y: 0,
    pour: { bodyKeys, rimKeys, handKeys, over, lift, edge, front, holdAt }, S };
}
// The bucket's rim and axis for the pour's channels, at pelvis pel when it hangs.
function tubRim(Pp, K, pel) {
  const hang = V(pel.x + BUCKET_HANG.fw, pel.y - BUCKET_HANG.drop - HANG_RIM, BUCKET_OUT);
  let r = lerpV(hang, Pp.lift, smooth(K.a));
  r = lerpV(r, Pp.edge, smooth(K.b));
  r = lerpV(r, Pp.front, smooth(K.i));
  r = lerpV(r, Pp.over, smooth(K.cc));
  return { rim: r, up: tipFwd(K.th) };
}
function fillTubPose(t, s, F) {
  const W = scriptOf('fill-tub', F), Pp = W.pour, c = W.climb, P = W.POUR_T;
  t = Math.min(Math.max(0, t), W.end);
  const phase = t <= c ? 'up' : t <= c + P ? 'pour' : 'down', tc = phase === 'up' ? t : phase === 'pour' ? c : c - (t - c - P), u = phase === 'pour' ? t - c : 0;
  const B = { ...BODY, ...(phase === 'pour' ? Pp.bodyKeys(u) : W.body(tc)) };
  const K = Pp.rimKeys(u), Hk = Pp.handKeys(u);
  const { rim, up } = tubRim(Pp, phase === 'pour' ? K : { a: 0, b: 0, i: 0, cc: 0, th: 0 }, B.pel);
  // the right hand: on the bail over the rim (a bucket hangs plumb), or on the rim's right
  const bail = V(rim.x, rim.y + HANG_RIM, rim.z), rimR = add(rim, V(-0.02, 0.035, VESSEL.half)), rimL = add(rim, V(-0.02, 0.035, -VESSEL.half));
  B.wR = 1; B.gR = lerpV(rimR, bail, smooth(Hk.bail)); B.cR = 0.85; B.poleR = V(-0.6, -0.8, 0.4);
  // the left: its plan up and down the ladder; in the pour from its hold to the rim's left and back
  let H = { L: W.hands.L };
  B.wL = 1; B.cL = 0.85; B.poleL = V(-0.3, -0.7, -1);
  if (phase === 'pour') { H = null; B.dL = Pp.holdAt.dir; B.dwL = smooth(Hk.grab); B.gL = madd(lerpV(rimL, Pp.holdAt.p, smooth(Hk.grab)), UP, 0.12 * Math.sin(Math.PI * smooth(Hk.grab))); if (Hk.grab > 0.999) H = { L: [{ at: Pp.holdAt.p, dir: Pp.holdAt.dir }] }; }
  // knees forward and out round the rungs on the ladder; straighter stood up on the fill rung
  const on = smooth((tc - 0.9) / 0.3) * (1 - 0.8 * smooth((tc - W.standAt) / 0.8));
  B.kR = norm(V(1, 0.3 * on, 0.12 - 0.07 * on)); B.kL = norm(V(1, 0.3 * on, -0.12 + 0.07 * on));
  const { J, contacts } = poseOf(s, tc, B, W.feet, H);
  const poured = phase === 'up' ? 0 : phase === 'down' ? 1 : K.poured;
  return { J, items: [{ kind: 'vessel', at: mul(rim, s), up, poured }], contacts };
}

// The lever (zmh-materials' tub valve, under the deck): a wooden arm turning about a pivot `pivot` to
// the bather's right of the rose, its grip `r` out from it and `h` over the floor; shut it points to
// the bather's right, open it is turned `turn` toward the stall's open front (the bather faces it).
// leverGrip(open, h) is where the grip is; zmh-materials' test checks showerInfo().lever agrees.
// lever: standing under the rose, reach up with the right hand, take the grip, push it round to open
// and let go, the arm back down: once through to open; a host plays it backwards to shut. Made for
// the grip's height over the floor (MOVES.lever.at). Its item { kind: 'lever', open, pivot, grip } is how
// far open the lever is (0 shut, 1 open), for a host to turn its valve (zmh-materials' tubValve(open)),
// and where its pivot and grip are.
export const LEVER = Object.freeze({ pivot: 0.07, r: 0.32, turn: Math.PI / 3, h: 2.0, fit: Object.freeze([1.8, 2.0]) });
export const leverGrip = (open, h = LEVER.h) => { const a = LEVER.turn * open; return V(LEVER.r * Math.sin(a), h, LEVER.pivot + LEVER.r * Math.cos(a)); };
const leverKeys = curve(carry([
  { t: 0, reach: 0, open: 0, headPitch: 0.05, sideLean: 0, near: 0 },
  { t: 0.15, near: 0 }, { t: 0.3, reach: 0 }, { t: 0.75, near: 1, reach: 0.5 }, { t: 1.2, reach: 1, headPitch: -0.35, sideLean: -0.05 }, { t: 1.3, hold: true, reach: 1, open: 0 },
  { t: 2.3, hold: true, reach: 1, open: 1 }, { t: 2.4, reach: 1, open: 1 }, { t: 2.75, near: 1, reach: 0.5 }, { t: 3.2, reach: 0, headPitch: 0.05, sideLean: 0 }, { t: 3.35, near: 0 }, { t: 3.5, reach: 0, near: 0, open: 1 },
]));
// the stance under the rose and the one stepped toward the lever: the grip is out of a standing reach
// from under the rose (the wrist 0.58 m from the shoulder; the arm is 0.55)
const LEVER_FEET = { L0: V(0.0, ANK, -0.12), R0: V(-0.02, ANK, 0.12), L1: V(0.08, ANK, -0.02), R1: V(0.08, ANK, 0.22) };
const LEVER_STEP = { L: [{ at: LEVER_FEET.L0 }, { at: LEVER_FEET.L1, t0: 0.15, t1: 0.5 }, { at: LEVER_FEET.L0, t0: 2.95, t1: 3.3 }],
  R: [{ at: LEVER_FEET.R0 }, { at: LEVER_FEET.R1, t0: 0.4, t1: 0.75 }, { at: LEVER_FEET.R0, t0: 2.7, t1: 3.05 }] };
function leverPose(t, s, h) {
  h = h ?? LEVER.h;
  const T = MOVES.lever.period, u = Math.min(Math.max(0, t), T), K = leverKeys(u), k = smooth(K.near);
  const B = { ...BODY, pel: V(lerp(-0.01, 0.07, k), 0.94 + 0.025 * smooth(K.reach), lerp(0, 0.1, k)), lean: 0.02, headPitch: K.headPitch, sideLean: K.sideLean };
  B.breath = breathOf(t, T, s);
  // the wrist under the grip, the hand up to it; from the side, the arm hanging
  const grip = leverGrip(K.open, h), wrist = add(grip, V(-0.02, -0.07, 0.01)), side = V(0.02 + 0.08 * k, 0.72, 0.24 + 0.1 * k);
  B.wR = 1; B.gR = lerpV(side, wrist, K.reach); B.cR = lerp(0.3, 0.85, smooth((K.reach - 0.5) * 2)); B.poleR = V(0.5, -0.3, 1);
  // the fingers up to the grip, a little forward and in (straight up leaves the hand no way to turn)
  B.dR = norm(V(0.2, 1, -0.25)); B.dwR = smooth(K.reach);
  const { J, contacts } = poseOf(s, u, B, LEVER_STEP, null);
  return { J, items: [{ kind: 'lever', open: K.open, pivot: mul(V(0, h, LEVER.pivot), s), grip: mul(grip, s) }], contacts };
}

// shower: standing under the rose (the head under it, face up into the water at first), both hands
// scrubbing the hair, wiping down the face, each hand rubbing the other arm, then the chest; a round
// every 8 seconds.
const showerKeys = track([
  { t: 0, headPitch: -0.3, gL: V(0.2, 1.15, -0.14), gR: V(0.2, 1.15, 0.14), cL: 0.3, cR: 0.3 },
  { t: 0.12, headPitch: -0.25, gL: V(0.0, 1.72, -0.17), gR: V(0.0, 1.72, 0.17), cL: 0.5, cR: 0.5 },
  { t: 0.2, headPitch: 0.1, gL: V(0.06, 1.74, -0.15), gR: V(-0.05, 1.72, 0.17), cL: 0.55, cR: 0.55 },
  { t: 0.28, headPitch: 0.1, gL: V(-0.05, 1.72, -0.17), gR: V(0.06, 1.74, 0.15), cL: 0.55, cR: 0.55 },
  { t: 0.33, headPitch: 0.2, gL: V(0.12, 1.68, -0.16), gR: V(0.12, 1.68, 0.16), cL: 0.3, cR: 0.3 },
  { t: 0.38, headPitch: 0.25, gL: V(0.16, 1.5, -0.07), gR: V(0.16, 1.5, 0.07), cL: 0.15, cR: 0.15 },
  { t: 0.48, headPitch: 0.15, gL: V(0.2, 1.3, -0.06), gR: V(0.2, 1.3, 0.06), cL: 0.15, cR: 0.15 },
  { t: 0.58, headPitch: 0.3, gL: V(0.1, 1.24, 0.21), gR: V(0.22, 1.1, 0.12), cL: 0.2, cR: 0.3 },
  { t: 0.66, headPitch: 0.3, gL: V(0.12, 1.02, 0.25), gR: V(0.22, 1.1, 0.12), cL: 0.2, cR: 0.3 },
  { t: 0.74, headPitch: 0.3, gL: V(0.22, 1.1, -0.12), gR: V(0.1, 1.24, -0.21), cL: 0.3, cR: 0.2 },
  { t: 0.82, headPitch: 0.3, gL: V(0.22, 1.1, -0.12), gR: V(0.12, 1.02, -0.25), cL: 0.3, cR: 0.2 },
  { t: 0.9, headPitch: 0.2, gL: V(0.17, 1.2, -0.05), gR: V(0.17, 1.12, 0.05), cL: 0.15, cR: 0.15 },
]);
function showerPose(t, s) {
  const T = MOVES.shower.period, K = showerKeys(frac(t / T));
  const B = { ...BODY, ...standFeet(V(0.02, ANK, -0.12), V(-0.02, ANK, 0.12), 0.18), pel: V(-0.01, 0.94, 0), lean: 0.02, headPitch: K.headPitch, headYaw: 0 };
  B.breath = breathOf(t, T, s);
  B.wL = 1; B.wR = 1; B.gL = K.gL; B.gR = K.gR; B.cL = K.cL; B.cR = K.cR; B.poleL = V(0, -0.6, -1); B.poleR = V(0, -0.6, 1);
  const { J, contacts } = poseOf(s, t, B, {}, null);
  return { J, items: [], contacts };
}

/* ============================== A BED ============================== */

// Getting into a bed, sleeping on it and getting out (version 14, for zmh-materials' bed in a cabin, a
// person standing in the aisle beside it: Colony Sim's cabin by the pond). Move space: the figure
// stands at the origin facing +x, along the bed toward its head; the bed lies to its right (side 1,
// +z; side -1, the same mirrored to its left), its near long edge BED.edge out from the line the
// figure stands on, its middle BED.along ahead, its top (the mat) h over the floor. bed-in turns its
// back to the bed, sits on the edge with the hands on the mat, then lies back along it, turning as it
// goes, while the legs swing up onto it: it ends lying face up, head toward the head of the bed, as
// sleep-bed lies (exactly its phase 0). bed-out is bed-in backwards. All three are made for the bed's
// height and side, B = { h, side } (h in the figure's units, BED.fit; a number is h on side 1; null
// the kit's bed), and keep the settler's place (passSpan: from the origin, no travel): the body lies
// in the bed beside where the host's figure stands. Assumed, not measured on people: the edge, the
// seat 17 cm in from the edge, 4.3 s to lie down.
export const BED = Object.freeze({ h: 0.42, w: 0.9, d: 2.0, edge: 0.2, along: 0.05, seat: 0.17, mat: 0.06, fit: Object.freeze([0.36, 0.6]) });
export function bedOf(B) {
  const b = B == null ? { h: BED.h, side: 1 } : typeof B === 'number' ? { h: B, side: 1 } : { h: B.h ?? BED.h, side: B.side ?? 1 };
  if (!(b.h >= BED.fit[0] - 1e-9 && b.h <= BED.fit[1] + 1e-9)) throw new Error(`move: no bed move is made for a bed ${b.h} m high (it fits ${BED.fit[0]}-${BED.fit[1]} m)`);
  if (b.side !== 1 && b.side !== -1) throw new Error(`move: a bed's side is 1 (on the right) or -1 (on the left), not ${b.side}`);
  return b;
}
// The flat foot turned toward the horizontal heading (hx, hz).
const toward = (hx, hz) => { const l = Math.hypot(hx, hz); return V(Math.cos(FLAT) * hx / l, -Math.sin(FLAT), Math.cos(FLAT) * hz / l); };
function bedInScript(h) {
  const E = BED.edge, zc = E + BED.w / 2, seat = E + BED.seat, keys = [], PI = Math.PI;
  const K = (t, o) => keys.push({ t, ...o });
  const rest = V(0.05, 0.52, 0.07), lieArm = V(0.05, 0.52, 0.1), pel = V(0.13, h + 0.13, zc);
  K(0, { pel: V(-0.01, 0.93, 0), yaw: 0, pitch: 0, lean: 0.03, headPitch: 0.05, headYaw: 0, aL: rest, aR: rest, wL: 0, wR: 0, gL: V(-0.27, h + 0.03, seat + 0.02), gR: V(0.27, h + 0.03, seat + 0.02), cL: 0.35, cR: 0.35, poleL: V(0, 0, 0), poleR: V(0, 0, 0) });
  K(0.3, { hold: true });
  // a turn on the spot, a step each foot, to face across the aisle with the bed behind
  K(0.8, { pel: V(-0.01, 0.935, -0.02), yaw: -0.85, headPitch: 0.12, headYaw: -0.2 });
  K(1.3, { pel: V(0, 0.93, 0.0), yaw: -PI / 2, headPitch: 0.1, headYaw: 0 });
  K(1.5, { hold: true });
  // down onto the edge, leaning forward, the hands going back to the mat either side
  K(1.95, { pel: V(0, Math.max(0.7, h + 0.24), 0.16), lean: 0.45, headPitch: -0.05, wL: 0.5, wR: 0.5, cL: 0.2, cR: 0.2, poleL: V(-0.3, -0.2, 1), poleR: V(0.3, -0.2, 1) });
  K(2.45, { pel: V(0, h + 0.12, seat), lean: 0.1, headPitch: 0.1, wL: 1, wR: 1, cL: 0.1, cR: 0.1 });
  K(2.75, { hold: true });
  // back onto the mat, turning to lie along it as the legs come up
  K(3.3, { pel: V(0.05, h + 0.13, (seat + zc) / 2), pitch: -0.75, yaw: -2.3, lean: 0.05, headPitch: 0.2, wL: 0.4, wR: 0.4 });
  K(3.95, { pel, pitch: -PI / 2, yaw: -PI, lean: 0, headPitch: 0.1, aL: lieArm, aR: lieArm, wL: 0, wR: 0, cL: 0.35, cR: 0.35, poleL: V(0, 0, 0), poleR: V(0, 0, 0) });
  K(4.3, { hold: true });
  // facing across the aisle the left foot is toward -x; lying, the left is +z (the head toward +x)
  // the toes up, falling a little toward the foot of the bed; each turned no further than keeps the
  // swing from the floor short of turning the foot end for end (swingDir's tucked-toe branch, which
  // lands 0.3 rad off and flicked the left toe at 12.6 m/s)
  const up = (sg) => norm(V(-0.12, 1, sg > 0 ? 0.01 : -0.05)), A = (sg) => V(pel.x - 0.92, h + 0.08, zc + sg * 0.13);   // the legs nearly straight (lie's 0.84 bends the knees up 17 cm)
  const L = [{ at: V(0, ANK, -0.11) }, { at: V(-0.12, ANK, -0.03), dir: toward(-0.15, -1), t0: 0.35, t1: 0.85 },
    { at: A(1), dir: up(1), t0: 2.85, t1: 3.85, via: V(-0.4, h + 0.22, 0.38), roll: 0 }];
  const R = [{ at: V(-0.02, ANK, 0.11) }, { at: V(0.12, ANK, -0.03), dir: toward(0.15, -1), t0: 0.75, t1: 1.25 },
    { at: A(-1), dir: up(-1), t0: 2.9, t1: 3.9, via: V(-0.35, h + 0.22, 0.26), roll: 0 }];
  return { feet: { L, R }, body: curve(withBody(keys)), end: 4.3, x: 0, x0: 0, y: 0 };
}
// A pose mirrored across the figure's middle (z to -z, left and right swapped): side -1.
const MIRROR = [0, 1, 2, 3, 4, 9, 10, 11, 12, 5, 6, 7, 8, 17, 18, 19, 20, 13, 14, 15, 16, 21];
function mirrored(r) {
  const M = (p) => (p && p.x != null ? V(p.x, p.y, -p.z) : p);
  const J = MIRROR.map((k) => M(r.J[k]));
  if (r.J.hands) { const hh = (x) => { if (!x) return x; const o = {}; for (const k in x) o[k] = M(x[k]); return Object.freeze(o); }; J.hands = { L: hh(r.J.hands.R), R: hh(r.J.hands.L) }; }
  const c = r.contacts || {}, mc = (x) => x && { ...x, p: M(x.p), dir: M(x.dir) };
  return { J, items: r.items, contacts: { L: mc(c.R), R: mc(c.L), hL: mc(c.hR), hR: mc(c.hL) } };
}
function bedPose(name, t, s, B) {
  const b = bedOf(B), W = scriptOf('bed-in', b.h);
  let r;
  if (name === 'sleep-bed') {
    const Bd = { ...BODY, ...W.body(W.end) };
    Bd.breath = breathOf(t, MOVES['sleep-bed'].period, s, 0.007);
    const { J, contacts } = poseOf(s, W.end, Bd, W.feet, null);
    r = { J, items: [], contacts };
  } else r = pass('bed-in', name === 'bed-out' ? W.end - t : t, s, b.h);
  return b.side < 0 ? mirrored(r) : r;
}

/* ============================== A WINDOW'S SHUTTER ============================== */

// Opening and shutting a window's shutter from inside a cabin, across the bed under it (version 15, for
// zmh-materials' ventcabin: Colony Sim's shore cabins). Move space: the figure stands in the aisle at the
// origin facing +x, along the bed, the window's middle straight to its right (side 1, +z; side -1 the same
// mirrored to its left); the bed (its top h) runs along the aisle from BED.edge out to BED.edge + BED.w,
// the wall's inside face is `out` from the line the figure stands on and the window's sill `sill` over the
// floor. The shutter (zmh-materials' board shutter) hangs outside the wall from a hinge SHUTTER.hang over
// the opening's head, top-hinged, shut flat on the wall's outside face; open, it is turned SHUTTER.turn out
// from the wall and its prop holds it. shutter-open turns to face the window, gets up onto the bed's edge
// on the knees (the right, then the left) and in two steps on each knee kneels up against the wall, puts the
// left hand flat on the wall beside the window and the right out through it on the shutter SHUTTER.push down
// from its hinge, pushes it out until it is open, lets go, gets back off the bed and turns back; shutter-shut
// is shutter-open backwards (the shutter pulled in). Kneeling up, the head is over the window's head, so it
// stays in the room and only the arm goes out: version 15's first draft bowed in under the window's head
// and never cleared both the wall over the window and the one under it for every window it was made for.
// Its item
// { kind: 'shutter', open, turn, hinge, grip } is how far open it is (0 shut, 1 open; turn in radians out
// from the wall, for a host to swing its shutter: zmh-materials' shutterMesh), where its hinge is and where
// the hand pushes it. Made for W = { h, side, out, sill } in the figure's units (windowOf), and keeps the
// figure's place (passSpan: no travel). It fits the windows and beds of zmh-materials' ventcabin as a
// settler 0.96-1.06 tall sees them (SHUTTER.fit; measured on 80 cabins). Assumed, not measured on people:
// the knees SHUTTER.knee in from the wall, the hand SHUTTER.push down the shutter, 12 s.
export const SHUTTER = Object.freeze({ wall: 0.2, winW: 0.6, winH: 0.6, hang: 0.05, h: 0.7, turn: Math.PI / 3, push: 0.22, right: -0.08, out: 1.13, sill: 0.91, knee: 0.22,
  fit: Object.freeze({ h: Object.freeze([0.39, 0.45]), out: Object.freeze([1.06, 1.18]), sill: Object.freeze([0.85, 0.96]) }) });
export function windowOf(W) {
  const w = W == null ? {} : W, b = bedOf({ h: w.h, side: w.side }), out = w.out ?? SHUTTER.out, sill = w.sill ?? SHUTTER.sill, F = SHUTTER.fit;
  if (!(b.h >= F.h[0] - 1e-9 && b.h <= F.h[1] + 1e-9)) throw new Error(`move: no shutter move is made for a bed ${b.h} m high (it fits ${F.h[0]}-${F.h[1]} m)`);
  if (!(out >= F.out[0] - 1e-9 && out <= F.out[1] + 1e-9)) throw new Error(`move: no shutter move is made for a wall ${out} m out (it fits ${F.out[0]}-${F.out[1]} m)`);
  if (!(sill >= F.sill[0] - 1e-9 && sill <= F.sill[1] + 1e-9)) throw new Error(`move: no shutter move is made for a sill ${sill} m high (it fits ${F.sill[0]}-${F.sill[1]} m)`);
  return { h: b.h, side: b.side, out, sill };
}
const windowKey = (W) => [W.h, W.side, W.out, W.sill].map((v) => v.toFixed(4)).join(',');
// The shutter's hinge and the point the hand pushes it at, open `open` (0-1), on side 1 at scale 1
export const shutterHinge = (W) => { const w = windowOf(W); return V(0, w.sill + SHUTTER.winH + SHUTTER.hang, w.out + SHUTTER.wall); };
export function shutterGrip(open, W) { const H = shutterHinge(W), a = SHUTTER.turn * open; return V(SHUTTER.right, H.y - SHUTTER.push * Math.cos(a), H.z + SHUTTER.push * Math.sin(a)); }
// the wrist behind the palm pushing on the shutter's inside face (the fingers up and a little out)
const SHUT_WRIST = V(0, -0.06, -0.07), SHUT_FINGERS = norm(V(0, 1, 0.35));
function shutterScript(W) {
  const { h, out, sill } = W, PI = Math.PI, E = BED.edge, keys = [], K = (t, o) => keys.push({ t, ...o });
  // kneeling up against the wall, the pelvis over the knees (a thigh up, 4 cm ahead along the trunk), the
  // shins flat behind: near enough that the hand reaches the shutter open, far enough that the head (over
  // the window's head) stays in the room; reached by two steps on each knee from the bed's edge
  const kz = out - SHUTTER.knee, edgeK = E + 0.17, kmid = (edgeK + kz) / 2;
  const tuck = norm(V(0, -0.25, -1)), rest = V(0.05, 0.52, 0.07), ready = V(1.2, 0.2, 0), KY = 0.06;
  const hipOn = (kn, a) => V(0, h + KY + 0.45 * Math.cos(a) + 0.04, kn + 0.49 * Math.sin(a));
  const half = V(0, Math.max(0.94, h + 0.5), E - 0.06), atEdge = hipOn(edgeK, 0.05), mid = hipOn(kmid, 0.05), kneel = hipOn(kz, 0.05), stand = V(0, 0.93, -0.08);
  // the left hand flat on the wall beside the window, the right out through it on the shutter (shutterPose)
  const wallL = V(SHUTTER.winW / 2 + 0.1, sill + 0.22, out - 0.05);
  K(0, { pel: V(-0.01, 0.93, 0), yaw: 0, lean: 0.03, chestLean: 0, headPitch: 0.05, twist: 0, aL: rest, aR: rest, wL: 0, wR: 0, cL: 0.35, cR: 0.35, open: 0, kL: V(0, 0, 0), kR: V(0, 0, 0) });
  K(0.3, { hold: true });
  // a turn on the spot to face the window across the bed: the right foot steps back from the bed first
  K(0.8, { pel: V(0, 0.935, -0.03), yaw: 0.85, headPitch: 0.12 });
  K(1.3, { pel: stand, yaw: PI / 2, headPitch: 0.15 });
  K(1.5, { hold: true });
  // up onto the bed's edge on the knees, the right then the left, the feet over the edge
  K(2.2, { pel: half, lean: 0.2, headPitch: 0.1, kL: V(0.4, 0, 1), kR: V(0, 0, 1) });
  K(2.9, { pel: atEdge, lean: 0.06, headPitch: 0.05, kL: V(0, 0, 1) });
  K(3.0, { hold: true });
  // two steps on each knee, the right first, up to the wall
  K(3.8, { pel: mid });
  K(4.65, { pel: kneel, headPitch: 0.1 });
  K(4.75, { hold: true });
  // the left hand to the wall and the right arm up, then the right hand out onto the shutter
  K(5.15, { aR: ready, wL: 1, cL: 0.1 });
  K(5.5, { wR: 1, cR: 0.2 });
  K(5.6, { hold: true });
  // pushed out until it is open (its prop holds it), held, let go and drawn back in
  K(6.6, { open: 1, lean: 0.08, hold: true });
  K(6.85, { hold: true });
  K(7.15, { wR: 0, wL: 0, cL: 0.35, cR: 0.35 });
  K(7.45, { aR: rest, lean: 0.06 });
  // back to the edge on the knees, the left first, down off the bed and turned back along the aisle
  K(8.25, { pel: mid, headPitch: 0.05 });
  K(9.15, { pel: atEdge });
  K(9.9, { pel: half, lean: 0.2, headPitch: 0.1 });
  K(10.6, { pel: stand, lean: 0.03, headPitch: 0.15, kL: V(0, 0, 0), kR: V(0, 0, 0) });
  K(10.75, { hold: true });
  K(11.25, { pel: V(0, 0.935, -0.03), yaw: 0.85, headPitch: 0.12 });
  K(11.75, { pel: V(-0.01, 0.93, 0), yaw: 0, headPitch: 0.05 });
  K(12.05, { hold: true });
  const fwd = (dx) => toward(dx, 1), up = (x) => V(x, h + 0.3, E - 0.2);
  const hang = (x) => ({ at: V(x, h + 0.1, edgeK - 0.42), dir: tuck, free: true });
  const mat = (x, kn) => ({ at: V(x, h + 0.11, kn - 0.43), dir: tuck, lift: 0.05, roll: 0 });
  const floor = (x) => ({ at: V(x, ANK, -0.14), dir: fwd(0) }), back = toward(1, 0);
  const L = [{ at: V(0, ANK, -0.11) }, { ...floor(0.11), t0: 0.75, t1: 1.25 },
    { ...hang(0.12), t0: 2.25, t1: 2.85, via: up(0.12), roll: 0 },
    { ...mat(0.12, kmid), t0: 3.4, t1: 3.8 }, { ...mat(0.12, kz), t0: 4.25, t1: 4.65 },
    { ...mat(0.12, kmid), t0: 7.45, t1: 7.85 }, { ...hang(0.12), t0: 8.3, t1: 8.75, lift: 0.05, roll: 0 },
    { ...floor(0.11), t0: 9.3, t1: 9.9, via: up(0.12), roll: 0 },
    { at: V(0, ANK, -0.11), dir: back, t0: 10.8, t1: 11.3 }];
  const R = [{ at: V(-0.02, ANK, 0.11) }, { ...floor(-0.11), t0: 0.35, t1: 0.85 },
    { ...hang(-0.12), t0: 1.6, t1: 2.2, via: up(-0.12), roll: 0 },
    { ...mat(-0.12, kmid), t0: 3.0, t1: 3.4 }, { ...mat(-0.12, kz), t0: 3.85, t1: 4.25 },
    { ...mat(-0.12, kmid), t0: 7.85, t1: 8.25 }, { ...hang(-0.12), t0: 8.75, t1: 9.2, lift: 0.05, roll: 0 },
    { ...floor(-0.11), t0: 9.95, t1: 10.55, via: up(-0.12), roll: 0 },
    { at: V(-0.02, ANK, 0.11), dir: back, t0: 11.2, t1: 11.7 }];
  return { feet: { L, R }, body: curve(withBody(keys)), end: 12.05, x: 0, x0: 0, y: 0, wallL };
}
function shutterPose(name, t, s, W) {
  const w = windowOf(W), S = scriptOf('shutter-open', w), T = S.end, u = name === 'shutter-shut' ? T - t : t;
  const B = { ...BODY, ...S.body(u) }, open = clamp01(B.open);
  B.breath = breathOf(u, T, s);
  // the right wrist behind the palm on the shutter, the left on the sill; from the side, the arm hanging
  const grip = shutterGrip(open, w);
  B.gR = add(grip, SHUT_WRIST); B.dR = SHUT_FINGERS; B.dwR = B.wR; B.poleR = V(0, -1, -0.6);
  B.gL = S.wallL; B.dL = norm(V(0, 1, 0.3)); B.dwL = B.wL; B.poleL = V(0.6, -1, 0);
  const { J, contacts } = poseOf(s, u, B, S.feet, null);
  const r = { J, items: [{ kind: 'shutter', open, turn: SHUTTER.turn * open, hinge: mul(shutterHinge(w), s), grip: mul(grip, s) }], contacts };
  if (w.side > 0) return r;
  const m = mirrored(r), M = (p) => V(p.x, p.y, -p.z);
  return { ...m, items: m.items.map((it) => ({ ...it, hinge: M(it.hinge), grip: M(it.grip) })) };
}

/* ============================== REGISTRY ============================== */

const poleItems = (O) => O;
// Each move: period (s), loop, travel, obstacle, and fn(t, s, opts). Passes cache their script.
export const MOVES = {
  idle: { period: 8, loop: true, fn: (t, s) => cycle('idle', t, s, { keys: idleKeys, feet: standFeet() }) },
  'sit-ground': { period: 6, loop: true, fn: (t, s) => cycle('sit-ground', t, s, { keys: sitGroundKeys, feet: SIT_G, hands: (B, ph) => sitGroundHands(B, false, ph) }) },
  'eat-ground': { period: 5, loop: true, fn: (t, s) => cycle('eat-ground', t, s, { keys: sitGroundKeys, feet: SIT_G, hands: (B, ph) => sitGroundHands(B, true, ph) }) },
  'sit-cross': { period: 6, loop: true, fn: (t, s) => cycle('sit-cross', t, s, { keys: sitCrossKeys, feet: SIT_X,
    hands: (B) => { B.kL = V(0.15, 0.3, -1); B.kR = V(0.15, 0.3, 1); B.wL = 1; B.wR = 1; B.gL = V(0.33, 0.29, -0.35); B.gR = V(0.33, 0.29, 0.34); B.cL = 0.3; B.cR = 0.3; } }) },
  'sit-chair': { period: 6, loop: true, seat: CHAIR_H, fn: (t, s) => cycle('sit-chair', t, s, { keys: (ph) => ({ ...seatKeys(ph), pel: V(0, CHAIR_H + 0.07, 0) }), feet: seatFeet(CHAIR_H), hands: (B, ph) => seatHands(B, false, ph, CHAIR_H) }) },
  'sit-boat': { period: 6, loop: true, seat: ROW.seat, boat: true, fn: (t, s) => cycle('sit-boat', t, s, { keys: (ph) => ({ ...seatKeys(ph), pel: V(0, ROW.seat + 0.07, 0) }), feet: seatFeet(ROW.seat), hands: (B, ph) => seatHands(B, false, ph, ROW.seat) }) },
  row: { period: ROW.rate, loop: true, seat: ROW.seat, boat: true, oars: true, fn: (t, s) => rowPose(t, s) },
  'make-rope-ground': { period: 1.5, loop: true, fn: (t, s) => cycle('make-rope-ground', t, s, { keys: (ph) => ({ ...sitCrossKeys(ph), lean: 0.3, chestLean: 0.12, headPitch: 0.45, headYaw: 0.15 }), feet: SIT_X, hands: (B, ph) => ropeHands(B, ph, null) }) },
  'make-rope': { period: 1.5, loop: true, seat: LOG_H, fn: (t, s) => cycle('make-rope', t, s, { keys: (ph) => ({ ...ropeKeys(ph), pel: V(0, LOG_H + 0.07, 0) }), feet: seatFeet(LOG_H), hands: (B, ph) => ropeHands(B, ph, LOG_H) }) },
  lash: { period: 2.4, loop: true, at: LASH.fit, fn: (t, s, h) => lashPose(t, s, h) },
  'sit-log': { period: 6, loop: true, seat: LOG_H, fn: (t, s) => cycle('sit-log', t, s, { keys: (ph) => ({ ...seatKeys(ph), pel: V(0, LOG_H + 0.07, 0) }), feet: seatFeet(LOG_H), hands: (B, ph) => seatHands(B, false, ph, LOG_H) }) },
  'eat-log': { period: 5, loop: true, seat: LOG_H, fn: (t, s) => cycle('eat-log', t, s, { keys: (ph) => ({ ...seatKeys(ph), pel: V(0, LOG_H + 0.07, 0) }), feet: seatFeet(LOG_H), hands: (B, ph) => seatHands(B, true, ph, LOG_H) }) },
  sleep: { period: 8, loop: true, fn: (t, s) => lie(t, s, 8, false) },
  collapsed: { period: 4, loop: true, fn: (t, s) => lie(t, s, 4, true) },
  squat: { period: 6, loop: true, fn: (t, s) => cycle('squat', t, s, { keys: squatKeys, feet: standFeet(V(0.02, ANK, -0.17), V(0.02, ANK, 0.17), 0.45),
    hands: (B) => { B.kp = V(1, 0, 0); B.aL = V(0.55, 0.5, 0.12); B.aR = V(0.55, 0.5, 0.12); } }) },
  'set-down': { period: 5, loop: true, fn: (t, s) => {
    const ph = frac(t / 5), K = setDownKeys(ph);
    return cycle('set-down', t, s, { keys: () => K, feet: standFeet(V(0.02, ANK, -0.15), V(-0.02, ANK, 0.15), 0.3),
      hands: (B) => {
        B.kp = V(1, 0, 0);
        const ground = V(SET_DOWN.reach, SET_DOWN.lift, 0);
        const c = K.load > 0.5 ? setDownGrips(B.pel, K.low, X, Z, V(0, 0, 0)).c : lerpV(madd(B.pel, UP, -0.4), ground, K.low);
        const w = K.load > 0.5 ? 1 : K.low;
        B.wL = w; B.wR = w; B.gL = madd(c, Z, -0.17); B.gR = madd(c, Z, 0.17); B.cL = 0.6; B.cR = 0.6;
        B.poleL = V(0, -0.4, -1); B.poleR = V(0, -0.4, 1);   // the elbows down and out throughout (v3: a pole switched on mid-move flipped an elbow)
      },
      items: (J, p, sc) => setDownItems(J, p, sc, K) });
  } },
  talk: { period: 4, loop: true, fn: (t, s) => cycle('talk', t, s, { keys: talkKeys, feet: standFeet(V(0.02, ANK, -0.12), V(-0.06, ANK, 0.12), 0.2) }) },
  look: { period: 8, loop: true, fn: (t, s) => cycle('look', t, s, { keys: (ph) => ({ ...lookKeys(ph), pel: V(-0.01, 0.94, 0) }), feet: standFeet(),
    hands: (B) => { const hd = V(0.12, 1.62, 0.02); B.wR = 1; B.gR = madd(madd(hd, Z, 0.08), X, -0.12 + 0.0); B.cR = 0.1; B.poleR = V(0.2, 0, 1); } }) },
  // made for the water's depth (BATHE_FIT); `water` is the depth of its own prop, the default
  bathe: { period: 5, loop: true, water: WATER_Y, at: BATHE_FIT, fn: (t, s, d) => bathePose(t, s, d) },
  // swimming (version 10): posed about the surface, SWIM.water over the floor; swim-off and swim-stand
  // made for the depth stood in (SWIM.from), joining the stroke at its phase 0
  swim: { period: SWIM.period, loop: true, swim: true, water: SWIM.water, speed: SWIM.speed, fn: (t, s) => swimCycle('swim', t, s, (ph) => bsAt(ph)) },
  tread: { period: SWIM.tread, loop: true, swim: true, water: SWIM.water, fn: (t, s) => swimCycle('tread', t, s, trTrack) },
  'swim-off': { loop: false, swim: true, water: 1.25, fit: SWIM.from, script: () => swimOffScript(1.25), made: (d) => swimOffScript(d), fn: (t, s, h) => pass('swim-off', t, s, fitted('swim-off', h)) },
  'swim-stand': { loop: false, swim: true, water: 1.25, fit: SWIM.from, script: () => swimStandScript(1.25), made: (d) => swimStandScript(d), fn: (t, s, h) => pass('swim-stand', t, s, fitted('swim-stand', h)) },
  // water (version 11): drinking from a cup; at the water's edge (made for its level, EDGE_FIT) drinking
  // from the hands and filling a vessel; pouring into a mouth (made for its height, POUR.fit)
  drink: { period: 6, loop: true, fn: (t, s) => drinkPose(t, s) },
  'drink-water': { period: 4, loop: true, water: EDGE_W, edge: true, at: EDGE_FIT, fn: (t, s, w) => drinkWaterPose(t, s, w) },
  fill: { period: 5, loop: true, edge: true, vessel: true, at: EDGE_FIT, fn: (t, s, w) => fillPose(t, s, w) },
  pour: { period: 5, loop: true, vessel: true, at: POUR.fit, fn: (t, s, h) => pourPose(t, s, h) },
  // the shower (version 13): filling its tub from its ladder (a pass made for the tub ladder, tubOf),
  // its lever (once through to open, backwards to shut; made for the grip's height) and washing under it
  'fill-tub': { loop: false, obstacle: TUB_LADDER, tub: true, vessel: true, script: () => fillTubScript(null), made: (F) => fillTubScript(F), fn: (t, s, F) => fillTubPose(t, s, F) },
  lever: { period: 3.5, loop: true, once: true, at: LEVER.fit, fn: (t, s, h) => leverPose(t, s, h) },
  shower: { period: 8, loop: true, fn: (t, s) => showerPose(t, s) },
  // a bed (version 14): in, asleep and out, made for the bed's height and side (bedOf); bed-in ends as
  // sleep-bed begins and bed-out is bed-in backwards, all three from where the figure stands beside it
  'bed-in': { loop: false, bed: true, script: () => bedInScript(BED.h), made: (h) => bedInScript(h), fn: (t, s, B) => bedPose('bed-in', t, s, B) },
  'sleep-bed': { period: 8, loop: true, bed: true, fn: (t, s, B) => bedPose('sleep-bed', t, s, B) },
  'bed-out': { loop: false, bed: true, fn: (t, s, B) => bedPose('bed-out', t, s, B) },
  // a window's shutter (version 15): opened from inside across the bed under it, and shut (the same
  // backwards), made for the window and the bed (windowOf), keeping the figure's place
  'shutter-open': { loop: false, window: true, fn: (t, s, W) => shutterPose('shutter-open', t, s, W) },
  'shutter-shut': { loop: false, window: true, fn: (t, s, W) => shutterPose('shutter-shut', t, s, W) },
  walk: { loop: false, script: walkScript, fn: (t, s) => pass('walk', t, s) },
  'carry-shoulder': { loop: false, carry: 'shoulder', script: () => carryScript('shoulder'), fn: (t, s) => carryPass('carry-shoulder', t, s) },
  'carry-arms': { loop: false, carry: 'arms', script: () => carryScript('arms'), fn: (t, s) => carryPass('carry-arms', t, s) },
  'carry-stone': { loop: false, carry: 'stone', script: () => carryScript('stone'), fn: (t, s) => carryPass('carry-stone', t, s) },
  'carry-drag': { loop: false, carry: 'drag', script: () => carryScript('drag'), fn: (t, s) => carryPass('carry-drag', t, s) },
  'carry-buckets': { loop: false, carry: 'buckets', script: () => carryScript('buckets'), fn: (t, s) => carryPass('carry-buckets', t, s) },
  'carry-bucket': { loop: false, carry: 'bucket', script: () => carryScript('bucket'), fn: (t, s) => carryPass('carry-bucket', t, s) },
  'duck-head': { loop: false, obstacle: HEAD_POLE, script: duckHeadScript, fn: (t, s) => pass('duck-head', t, s) },
  'duck-chest': { loop: false, obstacle: CHEST_POLE, script: duckChestScript, fn: (t, s) => pass('duck-chest', t, s),
    items: (J, t, s) => { const g = J[12]; return [{ kind: 'sack', c: V(g.x - 0.32 * s, 0.13 * s, g.z + 0.02 * s), to: g, r: 0.13 * s }]; } },
  'crawl-under': { loop: false, obstacle: KNEE_POLE, script: crawlScript, fn: (t, s) => pass('crawl-under', t, s) },
  'step-over': { loop: false, obstacle: SHIN_WALL, script: () => stepOverScript(SHIN_WALL), fn: (t, s) => pass('step-over', t, s) },
  'climb-over': { loop: false, obstacle: WAIST_WALL, script: () => climbOverScript(WAIST_WALL), fn: (t, s) => pass('climb-over', t, s) },
  'step-up': { loop: false, obstacle: SHIN_LEDGE, fit: [0.12, 0.32], script: () => stepUpScript(SHIN_LEDGE), made: (h) => stepUpScript({ ...SHIN_LEDGE, h }), fn: (t, s, h) => pass('step-up', t, s, fitted('step-up', h)) },
  // stairs and stairs-down are made for a flight (h: a flight, FLIGHT; null: their prop, STAIRS); the
  // stairs-down takes the at and yaw of the stairs up the same flight and walks down it facing down
  stairs: { loop: false, obstacle: STAIRS, flight: true, script: () => stepUpScript(STAIRS), made: (F) => stepUpScript(F), fn: (t, s, F) => pass('stairs', t, s, fitted('stairs', F)) },
  'stairs-down': { loop: false, obstacle: STAIRS, flight: true, turned: true, script: () => stepDownScript(STAIRS), made: (F) => stepDownScript(F), fn: (t, s, F) => turnedPass('stairs-down', t, s, fitted('stairs-down', F)) },
  'climb-up': { loop: false, obstacle: WAIST_LEDGE, fit: [0.95, 1.02], script: () => climbUpScript(WAIST_LEDGE), made: (h) => climbUpScript({ ...WAIST_LEDGE, h }), fn: (t, s, h) => pass('climb-up', t, s, fitted('climb-up', h)) },
  // up and down a ladder against a face, made for its height (LADDER_FIT); the ladder-down is the
  // ladder-up backwards, placed like it (yaw into the face), backing down facing the rungs
  'ladder-up': { loop: false, obstacle: LADDER, fit: LADDER_FIT, script: () => ladderScript(LADDER), made: (h) => ladderScript({ ...LADDER, h }), fn: (t, s, h) => pass('ladder-up', t, s, fitted('ladder-up', h)) },
  'ladder-down': { loop: false, obstacle: LADDER, fit: LADDER_FIT, reverse: 'ladder-up',
    fn: (t, s, h) => { const k = fitted('ladder-down', h), [a, b] = scriptOf('ladder-up', k).mount; return pass('ladder-up', b - Math.min(Math.max(0, t), b - a), s, k); } },
  // Climbing down a waist-high ledge is the climb-up backwards, from standing on the top to standing
  // before the face (its walks on and off left out): facing the face all the way, as people climb down
  // a ledge that high, lowering on the hands. Placed like the climb-up of the same face.
  'climb-down': { loop: false, obstacle: WAIST_LEDGE, fit: [0.95, 1.02], reverse: 'climb-up',
    fn: (t, s, h) => { const k = fitted('climb-down', h), [a, b] = scriptOf('climb-up', k).mount; return pass('climb-up', b - Math.min(Math.max(0, t), b - a), s, k); } },
};
// Where a pass starts and ends, and how long it takes, for a pass made for height h (null: its own
// prop): { period, from (the pelvis's place on the floor when it starts, in move space: (START, 0) but
// for a pass that runs backwards), travel (from there to where it ends) }, and for a pass that runs
// backwards back: { of, from }: its pose at t is that of `of` at from - t.
export function passSpan(name, h = null) {
  const M = MOVES[name];
  if (!M || M.loop) throw new Error(`passSpan: "${name}" is not a pass`);
  // the bed's passes keep the figure's place: the body goes into the bed beside it and back
  if (M.bed) return { period: scriptOf('bed-in', bedOf(h).h).end, from: V(0, 0, 0), travel: V(0, 0, 0) };
  // and so do a window's: the body kneels on the bed beside it and comes back
  if (M.window) return { period: scriptOf('shutter-open', windowOf(h)).end, from: V(0, 0, 0), travel: V(0, 0, 0) };
  const k = M.fit || M.flight || M.tub ? fitted(name, h) : null;
  if (M.turned) { const W = scriptOf(name, k); return { period: W.end, from: V(W.turn - START, W.top, 0), travel: V(START - W.x, -W.top, 0) }; }
  // (a pass that starts somewhere other than START, the swimming ones, names its x0)
  if (!M.reverse) { const W = scriptOf(name, k), x0 = W.x0 ?? START; return { period: W.end, from: V(x0, 0, 0), travel: V(W.x - x0, W.y || 0, 0) }; }
  const W = scriptOf(M.reverse, k), [a, b] = W.mount, top = W.y;
  const xa = pass(M.reverse, a, 1, k).J[0].x, xb = pass(M.reverse, b, 1, k).J[0].x;
  return { period: b - a, from: V(xb, top, 0), travel: V(xa - xb, -top, 0), back: { of: M.reverse, from: b } };
}
// A pass's period and travel at its own prop.
for (const [name, M] of Object.entries(MOVES)) {
  if (M.loop) { M.travel = V(0, 0, 0); continue; }
  Object.defineProperty(M, 'period', { get: () => passSpan(name).period, enumerable: true });
  Object.defineProperty(M, 'travel', { get: () => passSpan(name).travel, enumerable: true });
}
void poleItems;

// The pose of a move at time t (seconds) for a figure of scale s: { J, items, contacts }.
// A cycle loops on its period; a pass holds its last frame after it ends. h: the height a pass made
// for heights (MOVES[name].fit: step-up, climb-up, climb-down) is made for, at scale 1; null for its prop.
export function move(name, t, s = 1, h = null) {
  const M = MOVES[name];
  if (!M) throw new Error(`move: unknown move "${name}" (known: ${Object.keys(MOVES).join(', ')})`);
  if (h != null && !M.fit && !M.flight && !M.at && !M.tub && !M.bed && !M.window) throw new Error(`move: "${name}" is not made for a height`);
  if (M.loop) {
    if (M.bed) return M.fn(t, s, h);
    // a cycle worked at a height (lash: the joint's), over the heights its hands reach (M.at)
    if (h != null && !(h >= M.at[0] - 1e-9 && h <= M.at[1] + 1e-9)) throw new Error(`move: no ${name} is made for ${h} m (it works ${M.at[0]}-${M.at[1]} m)`);
    return M.fn(t, s, h);
  }
  return M.fn(Math.min(Math.max(0, t), passSpan(name, h).period), s, h);
}

/* ============================== HOSTING A PASS ============================== */
// The placement contract for playing a pass in a host's world. The host knows where its walker meets
// an obstruction: `at`, the point on the ground where the walker's line crosses the obstruction's near
// face (a wall, a ledge, stairs) or, for a pole, its axis, and `yaw`, the way across it (along the
// obstruction's normal, never along the walker's path: the passes are made square on). passPlace gives
// where the pelvis stands when the pass starts (-START metres short of `at`, on the ground) and when it
// ends (travel on from there), and passPose the whole pose at time t in the world, the pass's flat
// ground laid at `at.y`. A host walks its figure to the start, plays the pass, then walks on from the
// end; the pass's own walk-in and closing step are part of it (it starts and ends standing).
// h: for a pass made for heights (step-up, climb-up, climb-down), the ledge's height over at.y at scale
// 1 (in its fit; passFor names only a pass that fits); null plays it at its own prop's height. The
// climb-down takes the at and yaw of the climb-up of the same face (yaw into the ledge): it starts on
// the top and ends on the ground before the face, facing the face throughout.
export function passPlace(name, at, yaw, s = 1, h = null) {
  const M = MOVES[name];
  if (!M || M.loop) throw new Error(`passPlace: "${name}" is not a pass`);
  const fw = V(Math.cos(yaw), 0, Math.sin(yaw)), rt = V(-fw.z, 0, fw.x), G = passSpan(name, h), F = G.from, T = G.travel;
  const start = V(at.x + fw.x * F.x * s, at.y + F.y * s, at.z + fw.z * F.x * s);
  const end = V(start.x + fw.x * T.x * s, start.y + T.y * s, start.z + fw.z * T.x * s);
  // move space (the figure at the origin facing +x, the obstruction at x = 0) to the world
  const dir = (d) => V(fw.x * d.x + rt.x * d.z, d.y, fw.z * d.x + rt.z * d.z);
  const point = (p) => { const q = dir(p); return V(at.x + q.x, at.y + q.y, at.z + q.z); };
  return { name, h, start, end, yaw, period: G.period, dir, point };
}
// The pose of a placed pass (from passPlace) at t seconds: move()'s { J, items, contacts } in the world.
export function passPose(place, t, s = 1) {
  const r = move(place.name, t, s, place.h ?? null), W = place.point, D = place.dir;
  const J = r.J.map(W);
  if (r.J.hands) { const h = (x) => x && { ...x, dir: D(x.dir), thumb: D(x.thumb) }; J.hands = { L: h(r.J.hands.L), R: h(r.J.hands.R) }; }
  // an item's points into the world (a rope's ends, a vessel's rim, a lever's pivot and grip) and its
  // axis turned with the pass (a vessel's `up`)
  const pt = (v) => (v && v.x != null ? W(v) : v);
  const items = r.items.map((it) => { const o = { ...it }; for (const k of ['a', 'b', 'c', 'to', 'at', 'pivot', 'grip']) if (o[k]) o[k] = pt(o[k]); if (o.up) o.up = D(o.up); return o; });
  return { J, items, contacts: r.contacts };
}
// Which pass gets past an obstruction, from its heights over the ground at scale s (metres at scale 1,
// for a 1.75 m figure): { under, top } for a thing across the way (under its underside, 0 for a thing
// lying on the ground; top its highest point), { rise } for a step up in the ground (a ledge, a rock),
// { drop } for a step down off one, { stairs: true } for a flight, { ladder: h } (down: true for the
// way down) for a ladder h high that someone has built (a host chooses a ladder; no height of ground
// calls for one): ladder-up / ladder-down where h is in their fit, null elsewhere. Returns the move's name, 'walk' for
// a thing the walk clears (a ledge under a stride's clearance or a drop of up to STEP_DOWN, which the
// gait walks down; a bar above the head), or null for one no move gets past (a wall over the waist; a
// ledge or a drop no pass is made for: step-up fits rises of 0.12-0.32 m and climb-up and climb-down
// 0.95-1.02 m, measured clean at those heights; between them nothing does yet). The thresholds for
// things across the way sit between the passes' own props (SHIN_WALL 0.30, WAIST_WALL 0.95, the poles at
// 0.5, 1.12 and 1.54): assumed, not measured on people.
export const PASS_LIMITS = Object.freeze({ stride: 0.12, stepOver: 0.45, climbOver: 1.05, headroom: 1.8, duckHead: 1.42, duckChest: 1.0, crawl: 0.42, stepUp: 0.32, climbFrom: 0.95, climbUp: 1.02 });
export const STEP_DOWN = 0.45;
export function passFor(o, s = 1) {
  const L = PASS_LIMITS, h = (v) => v / s;
  if (o.stairs) return o.down ? 'stairs-down' : 'stairs';
  if (o.ladder != null) { const r = h(o.ladder); return r >= LADDER_FIT[0] && r <= LADDER_FIT[1] ? (o.down ? 'ladder-down' : 'ladder-up') : null; }
  if (o.rise != null) {
    const r = h(o.rise);
    return r <= L.stride ? 'walk' : r <= L.stepUp ? 'step-up' : r >= L.climbFrom && r <= L.climbUp ? 'climb-up' : null;
  }
  if (o.drop != null) {
    const d = h(o.drop);
    return d <= STEP_DOWN ? 'walk' : d >= L.climbFrom && d <= L.climbUp ? 'climb-down' : null;
  }
  const under = h(o.under || 0), top = h(o.top);
  if (under >= L.headroom) return 'walk';
  if (under >= L.duckHead) return 'duck-head';
  if (under >= L.duckChest) return 'duck-chest';
  if (under >= L.crawl) return 'crawl-under';
  return top <= L.stride ? 'walk' : top <= L.stepOver ? 'step-over' : top <= L.climbOver ? 'climb-over' : null;
}
// What a pass costs a router, in seconds over walking the same ground at `speed` m/s (scale 1): the
// pass's own time less the walk it replaces, plus a little for the effort (PASS_EFFORT, assumed: a
// stoop or a step is cheap, a crawl or a mantle is work), so a router takes the quicker way overall.
export const PASS_EFFORT = Object.freeze({ 'duck-head': 0.5, 'duck-chest': 1.5, 'crawl-under': 4, 'step-over': 0.5, 'climb-over': 2.5, 'step-up': 0.5, stairs: 0.5, 'stairs-down': 0.3, 'climb-up': 3, 'climb-down': 2, 'ladder-up': 2, 'ladder-down': 2 });
export function passCost(name, speed = 1.4, h = null) {
  const M = MOVES[name];
  if (!M || M.loop || !(name in PASS_EFFORT)) throw new Error(`passCost: "${name}" is not a pass past something`);
  const G = passSpan(name, h);
  return Math.max(0, G.period - Math.abs(G.travel.x) / speed) + PASS_EFFORT[name];
}

// Capsules for checks: [a, b, r] per body part (scale s), close to the skinned mesh's surface; the
// head as a ball. Used by the tests to keep a body clear of the ground and of what it gets past.
export function bodyCapsules(J, s = 1) {
  const C = (i, k, r) => [J[i], J[k], r * s];
  const hu = norm(sub(J[4], J[3]));
  return [
    C(13, 17, 0.11), C(0, 1, 0.12), C(1, 2, 0.13), C(5, 9, 0.07), C(2, 3, 0.05),
    C(5, 6, 0.05), C(6, 7, 0.04), C(7, 8, 0.03), C(9, 10, 0.05), C(10, 11, 0.04), C(11, 12, 0.03),
    C(13, 14, 0.075), C(14, 15, 0.055), C(15, 16, 0.04), C(17, 18, 0.075), C(18, 19, 0.055), C(19, 20, 0.04),
    [madd(J[4], hu, -0.02 * s), madd(J[4], hu, 0.03 * s), 0.11 * s],
  ];
}
export const CAPSULE_NAMES = Object.freeze(['hips', 'belly', 'chest', 'shoulders', 'neck', 'upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'head']);
void dot;
