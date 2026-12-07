/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/gait.mjs at commit 76225ed (the zmh-anim kit, skill zmh-anim:procedural-animation).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// gait.mjs - the locomotion core: a figure's drawn root, facing, gait clock, feet, pelvis height
// and lean, walking and running on a host's ground.
//
// Provenance: the locomotion core of games/colony-sim/src/rig.js, Colony Sim
// (ZackHelms/ZackHelms.github.io) at commit f99d1b6. MIT License, Copyright (c) 2026 Zack Helms.
// Transcribed, then generalised only at the seams: Colony Sim's settler view (`st`) became `input`,
// its act groups became `mode`, `heightAt(isl, x, z)` became `g.ground(x, z)`, `rig.skate` became
// `input.slide`. Inside the transcribed functions the expression order and the why-comments are the
// source's, verbatim: tests/gait.test.mjs replays a fixture recorded from Colony Sim's own code and
// holds every frame to 1e-9.
// Since: `terrain` (2026-12-06), from Colony Sim after it grew fallen logs to climb over (3c1d575):
// its feet stand on the log surface while its lean and sliding feet keep the bare heightfield.
// Omitted, terrain is ground and every frame of the fixture is unchanged.
//
// The rules (see skills/procedural-animation, "Why procedural gaits snap"): swings are events on
// their own clock that start from the drawn ankle and land on a gliding target along a sin^2 arc,
// heights and leans are springs, the facing turns with inertia (turnStep), the drawn root is sprung
// toward the host's point, the pelvis previews where a swinging foot will land, a start from
// standing lifts the rear foot at once, a standing figure takes settle steps, and the gait plays in
// motion time (advanceGait).
//
// Host contract
//   createGait({ x, z, yaw, scale = 1, ground, terrain = ground }) -> g
//       ground(x, z) returns the height of what a foot stands on, steps and all (a host's fallen log
//       or ledge): the feet plant on it and the pelvis is carried over it. terrain(x, z), optional,
//       is the smooth ground under those steps, for the two things that must not see a step: the
//       slope the trunk leans into, and the feet of the sliding cycle, which ride with the body
//       with no swing to carry them up (on ground they would jump onto a step in one frame).
//       Colony Sim passes its fallen-log surface as ground and the bare heightfield as terrain.
//       The feet are planted at rest and one zero-length
//       'stand' substep runs (Colony Sim's makeRig :48-49), so g.py is set. A host that draws
//       before its first advance calls gaitPose once (makeRig's pose() at :50).
//   advanceGait(g, dt, mult, input, { cap = 4 } = {}) -> { mdt, slide }
//       one real frame: dt real seconds (clamped to 0..0.1), the game speed mult (missing = 1,
//       negative = 0). The gait plays mdt = dt x min(mult, cap) motion-seconds in substeps of at
//       most 1/60, the root target interpolated from the previous frame's (tx, tz) to this one's;
//       above the cap a 'move' figure plays the sliding cycle (slide). g.t keeps the real seconds
//       (the standing breath bob reads it). Hosts without a speed control pass mult = 1.
//   stepGait(g, h, input): one substep of h motion-seconds (Colony Sim's motion()).
//       input = { tx, tz, pace, heading, mode, pelvisDrop = 0, slide = false }
//         tx, tz      the point the drawn root springs toward this substep
//         pace        the natural pace in m/s (the pace at 1x, never pace x mult): over 0.15 it is
//                     moving, over 2.6 the run; also turnStep's speed
//         heading     the yaw to face when not travelling
//         mode        'move' (walk or run), 'stand' (settle steps; any standing work pose),
//                     'sit' (no lifts; the pelvis at 0.47 x scale above the ground), 'held' (the
//                     host poses the body and places the feet with plantFoot; only the root,
//                     the facing and the lean are kept)
//         pelvisDrop  how far a standing pose crouches (x scale; Colony Sim's CROUCH)
//         slide       the sliding cycle (advanceGait sets it; only meaningful in 'move')
//       turnStep's contract lives here: leaving 'sit' or 'held' zeroes g.yawRate (no spin carried
//       back into locomotion). It runs on the first substep of the frame that changes the mode, as
//       Colony Sim's updateRig did before that frame's substeps.
//   gaitPose(g, P, { mode = g.mode, slide = g.slide, carry = false } = {}) -> P
//       writes what the gait owns into a buildPose block: ankL/R, toeL/R, pelvis, and in 'move'
//       also lean, roll, sideLean, armL/R, twist. Never f, u, softIK, sagPoles or breath (the
//       host's), nor the standing arms or a work pose; with carry the arm swing is skipped (the
//       host sets its grips). 'held' writes nothing. It also advances what the drawn feet carry
//       into the next swing (f.ank, f.a, f.heel) and may pull the pelvis down to an outrun foot
//       (reachFix), so call it once per frame, after the frame's substeps.
//   teleportGait(g, x, z, yaw): root, velocity, facing, yawRate = 0, feet replanted, pelvis
//       reset, g.epoch++.
//   plantFoot(g, i, ankle, yaw): a host that poses the feet itself (mode 'held') pins foot i
//       (0 left, 1 right) with its ankle at `ankle`, the plant 0.08 x scale below it. A host that
//       also holds the pelvis writes g.py (and g.pyV = 0), as Colony Sim's lie does.
//   Read-only, for harnesses: g.mdt, g.t, g.epoch, g.nLift, g.nEarly (early lifts), g.nReach
//   (reach fixes), g.steps (swings started), per foot f.sw and f.heel (-1 swinging or sliding,
//   else the heel lift).
//
// The blend between poses and its extrapolated snapshot stay the host's: they act on every joint,
// work poses included (skill, section Pose).
//
// Deterministic: no randomness, no clock. Imports only ./rig.mjs.
import { springStep, turnStep, vec } from './anim-rig.js';

const { V, sub, madd, dot, norm, lerp, lerpV, clamp } = vec;
const wrapA = vec.wrapAngle;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);

const approach = (c, t, dt, tau) => c + (t - c) * (1 - Math.exp(-dt / tau));
const halfWrap = (d) => frac(d + 0.5) - 0.5;
const dirOf = (yaw) => V(Math.cos(yaw), 0, Math.sin(yaw));
const toeDir = (yaw, a) => V(Math.cos(yaw) * Math.cos(a), Math.sin(a), Math.sin(yaw) * Math.cos(a));
const swingShare = (ra) => lerp(0.4, 0.62, ra);                       // the share of a cycle a foot is in the air
const strideFor = (v, s) => clamp(0.84 + 0.44 * v / s, 1.05, 2.6) * s;  // metres per cycle (two steps), the kit's formula
const LEG = 0.86;          // hip-to-ankle distance the pelvis is planned for (x s): short of soft IK's zone (0.865)
const STAND_DUR = 0.3;     // motion-seconds a settle step takes
const MOVING_PACE = 0.15;  // a natural pace above this is moving (Colony Sim's moving(st))
const RUN_PACE = 2.6;      // a natural pace above this runs
const MODES = new Set(['move', 'stand', 'sit', 'held']);
const moving = (pace) => pace > MOVING_PACE;

// Motion time. The gait runs on its own clock, real seconds x tempo, tempo = min(game speed, 4): at
// 1x-4x a figure plays its natural walk or run faster, feet planted, like sped-up film; above 4x the
// cycle stays at 4x tempo and stance feet are carried along (the sliding cycle); paused, it freezes
// mid-stride. Breathing (and the host's work poses and blend) keep real seconds (g.t).
export function createGait({ x, z, yaw, scale = 1, ground, terrain = ground }) {
  if (typeof ground !== 'function') throw new TypeError('createGait: ground(x, z) must be a function');
  if (typeof terrain !== 'function') throw new TypeError('createGait: terrain(x, z) must be a function');
  const s = scale;
  const g = {
    s, ground, terrain, x, z, xV: 0, zV: 0, tx0: x, tz0: z, aF: 0, yaw, yawRate: 0,
    py: null, pyV: 0, phase: 0, rate: 0, cyc: strideFor(1.6, s), aOff: 0, aOffV: 0, mv: 0, mvV: 0, lean: 0, leanV: 0, runAmt: 0, runAmtV: 0,
    wasMoving: false, steps: 0, nLift: 0, nEarly: 0, nReach: 0, feet: [null, null],
    mode: 'stand', slide: false, t: 0, mdt: 0, epoch: 0,
  };
  plantFeet(g);
  stepGait(g, 0, { tx: x, tz: z, pace: 0, heading: yaw, mode: 'stand' });
  return g;
}
function restFoot(g, i) {
  const rt = V(-Math.sin(g.yaw), 0, Math.cos(g.yaw)), sg = i ? 1 : -1;
  return V(g.x + rt.x * sg * 0.11 * g.s, 0, g.z + rt.z * sg * 0.11 * g.s);
}
function plantFeet(g) {
  for (let i = 0; i < 2; i++) {
    const p = restFoot(g, i); p.y = g.ground(p.x, p.z);
    g.feet[i] = { plant: p, fyaw: g.yaw, sw: false, t: 0, dur: STAND_DUR, hl: 0, hlV: 0, heel: 0, st: 1, a: -0.46, landA: null, ank: null, toS: null, toG: 0, toYaw: g.yaw, ty: 0, tyV: 0, fromAnk: null, fromG: 0, fromYaw: 0, fromA: 0 };
  }
}

// One real frame (Colony Sim's updateRig :74-78 and :95-100): the tempo, the sliding flag and the
// substeps toward the host's point, interpolated across the frame.
export function advanceGait(g, dt, mult, input, { cap = 4 } = {}) {
  dt = clamp(dt || 0, 0, 0.1);
  g.t += dt;
  mult = Number.isFinite(mult) ? Math.max(0, mult) : 1;                // no game speed plays at 1x
  const mdt = dt * Math.min(mult, cap);
  g.mdt = mdt;                                                         // read-only: motion seconds this frame
  const slide = mult > cap && input.mode === 'move';                   // the sliding cycle
  g.slide = slide;
  // locomotion state in substeps of at most 1/60 motion-second, toward the host's point interpolated
  // across the frame; the pose is built once, after the last
  const n = Math.max(1, Math.ceil(mdt * 60 - 1e-6)), h = mdt / n;
  const sub1 = { ...input, slide };
  for (let k = 1; k <= n; k++) {
    sub1.tx = lerp(g.tx0, input.tx, k / n); sub1.tz = lerp(g.tz0, input.tz, k / n);
    stepGait(g, h, sub1);
  }
  g.tx0 = input.tx; g.tz0 = input.tz;
  return { mdt, slide };
}

// A teleport resets everything (Colony Sim's updateRig :80-84).
export function teleportGait(g, x, z, yaw) {
  g.x = g.tx0 = x; g.z = g.tz0 = z; g.xV = g.zV = g.aF = 0;
  g.yaw = yaw; g.yawRate = 0; g.py = null; g.pyV = 0; g.wasMoving = false;
  plantFeet(g); g.epoch++;
}

// A foot the host poses itself (Colony Sim's lie, pose() :337).
export function plantFoot(g, i, ankle, yaw) {
  const f = g.feet[i], s = g.s, a = V(ankle.x, ankle.y, ankle.z);
  f.plant = V(a.x, a.y - 0.08 * s, a.z); f.sw = false; f.fyaw = yaw; f.hl = 0; f.hlV = 0; f.st = 1; f.landA = null; f.ank = a; f.heel = -1;
}

// One substep of motion time h: the drawn root, the facing, the gait clock, the feet, the pelvis
// height and the lean. Everything here is state that must not jump; gaitPose() only reads it (and
// reachFix's few-frame correction).
export function stepGait(g, h, input) {
  const { tx, tz, heading, mode, pelvisDrop = 0, slide = false } = input;
  const pace = input.pace || 0;
  if (!MODES.has(mode)) throw new RangeError('stepGait: unknown mode ' + mode);
  if (mode !== g.mode) {
    if (g.mode === 'sit' || g.mode === 'held') g.yawRate = 0;         // turnStep's contract: no spin carried back into locomotion
    g.mode = mode;
  }
  const s = g.s;
  // the drawn root follows the host's point through a critically damped spring (no velocity step at
  // a tick or a path corner), never more than 0.5 m behind
  const x0 = g.x, z0 = g.z, vx0 = g.xV, vz0 = g.zV;
  springStep(g, 'x', tx, h, 12); springStep(g, 'z', tz, h, 12);
  const ox = g.x - tx, oz = g.z - tz, ol = Math.hypot(ox, oz);
  if (ol > 0.5) { g.x = tx + ox / ol * 0.5; g.z = tz + oz / ol * 0.5; if (h > 0) { g.xV = (g.x - x0) / h; g.zV = (g.z - z0) / h; } }
  const v = Math.hypot(g.xV, g.zV), dir = v > 1e-4 ? V(g.xV / v, 0, g.zV / v) : dirOf(g.yaw);
  if (h > 0) g.aF = approach(g.aF, ((g.xV - vx0) * dir.x + (g.zV - vz0) * dir.z) / h, h, 0.1);
  // the facing turns with inertia (the kit's turnStep) toward the direction of travel, or the
  // figure's own heading when it is not going anywhere
  const ra = clamp(g.runAmt, 0, 1);
  turnStep(g, h, wrapA((v > 0.3 ? Math.atan2(g.zV, g.xV) : heading) - g.yaw), { speed: pace, scale: s, runAmt: ra });
  springStep(g, 'runAmt', moving(pace) && pace > RUN_PACE ? 1 : 0, h, 5);
  springStep(g, 'mv', clamp(v / (1.2 * s), 0, 1), h, 8);
  springStep(g, 'aOff', 0, h, 7);
  const loco = mode === 'move', sf = swingShare(ra);
  const fw = dirOf(g.yaw), rtF = V(-fw.z, 0, fw.x);
  const g0 = g.ground(g.x, g.z);
  // the lean: the gait's posture and the slope, plus the acceleration (a/g forward; braking leans
  // back only a little, people brake with their feet)
  let leanT = 0;
  if (loco) {
    const slope = (g.terrain(g.x + fw.x, g.z + fw.z) - g.terrain(g.x - fw.x, g.z - fw.z)) / 2, a = g.aF;
    leanT = lerp(0.04, 0.16, ra) + clamp(slope, -0.3, 0.5) * 0.5 + clamp(a > 0 ? a / 9.81 : 0.025 * a, -0.06, 0.15);
  }
  springStep(g, 'lean', leanT, h, 10);
  if (mode === 'held') { g.wasMoving = false; return; }              // held: the host places everything

  if (slide) {
    // above 4x: the natural cycle at 4x tempo, the feet carried with the body
    g.cyc = approach(g.cyc, strideFor(pace, s), h, 0.18);
    g.rate = clamp(pace / g.cyc, 0.55, 1.7);
    g.phase = frac(g.phase + g.rate * h);
    const pyT = g0 + lerp(0.92, 0.88, ra) * s;
    if (g.py == null) { g.py = pyT; g.pyV = 0; } else springStep(g, 'py', pyT, h, 18);
    g.wasMoving = true;
    return;
  }

  // ---- the gait clock: cadence from the drawn root's speed and a stride that grows with it
  const movingF = v > 0.1 * s, feet = g.feet;
  g.cyc = approach(g.cyc, strideFor(v, s), h, 0.18);
  const rate = movingF ? Math.max(0.85, v / g.cyc) : 0;
  const retime = (np) => { g.aOff -= halfWrap(np - g.phase); g.phase = frac(np); };
  if (movingF && !g.wasMoving) {
    // setting off: the foot already swinging keeps its place in the cycle, or the rear foot lifts now
    const k = feet.findIndex((f) => f.sw);
    if (k >= 0) retime(Math.min(1, feet[k].t) * sf - k * 0.5);
    else {
      const b = feet.map((f) => (f.plant.x - g.x) * dir.x + (f.plant.z - g.z) * dir.z), i = b[0] <= b[1] ? 0 : 1;
      retime(-i * 0.5); lift(g, i, sf / rate);
    }
  }
  g.wasMoving = movingF;
  const ph0 = g.phase; g.phase = frac(g.phase + rate * h); g.rate = rate;
  const rtT = V(-dir.z, 0, dir.x);
  const pyRef = g.py == null ? g0 + 0.92 * s : g.py;
  const hipOf = (i) => V(g.x + rtF.x * (i ? 1 : -1) * 0.1 * s, pyRef - 0.04 * s, g.z + rtF.z * (i ? 1 : -1) * 0.1 * s);
  const misplaced = (i) => {
    const f = feet[i], r = restFoot(g, i), d = Math.hypot(f.plant.x - r.x, f.plant.z - r.z) / (0.16 * s), y = Math.abs(wrapA(f.fyaw - g.yaw)) / 0.6;
    return Math.max(d, y);
  };
  for (let i = 0; i < 2; i++) {
    const f = feet[i], sg = i ? 1 : -1, lp0 = frac(ph0 + i * 0.5), lp = frac(g.phase + i * 0.5);
    // ---- lift-off: a swing is an event with its own clock, its length fixed when it starts
    if (!f.sw && mode !== 'sit') {
      if (movingF) {
        if (lp < lp0) lift(g, i, sf / rate);                           // its phase came round
        else {
          // a stance foot really out of reach lifts early and re-times the clock (counted: should be rare)
          const hip = hipOf(i), sa = stanceAnkle(g, f);
          const behind = (f.plant.x - g.x) * dir.x + (f.plant.z - g.z) * dir.z < -(0.62 + 0.25 * ra) * s;
          const reach = Math.hypot(sa.x - hip.x, sa.y - hip.y, sa.z - hip.z) > 0.93 * s;
          const o = feet[1 - i];
          if ((behind || reach) && (!o.sw || o.t > 0.5)) { retime(-i * 0.5); lift(g, i, sf / rate); g.nEarly++; }
        }
      } else if (!feet[1 - i].sw && misplaced(i) > 1 && misplaced(i) >= misplaced(1 - i)) lift(g, i, STAND_DUR);   // a settle step
    }
    // ---- the swing: toward a landing that glides (tau 0.06 s) until 85 %, then is committed
    if (f.sw) {
      f.t += h > 0 ? h / f.dur : 0;
      const t = Math.min(1, f.t);
      let raw;
      if (movingF) {
        // where the root will be 42 % of the way into this foot's stance, along the direction of travel
        const T = (1 - t) * f.dur + (1 - sf) / Math.max(rate, 0.85) * 0.42, lead = v * T;
        raw = V(g.x + dir.x * lead + rtT.x * sg * 0.1 * s, 0, g.z + dir.z * lead + rtT.z * sg * 0.1 * s);
      } else raw = restFoot(g, i);
      // the foot turns toward the body's facing (the knee bends in the body's own plane), unwrapped
      // so a facing near a half turn away never flips the toe from one side to the other
      f.toYaw += wrapA(g.yaw - f.toYaw);
      if (!f.toS) f.toS = raw;
      else if (t < 0.85) f.toS = lerpV(f.toS, raw, 1 - Math.exp(-h / 0.06));
      f.toG = g.ground(f.toS.x, f.toS.z);
      if (f.ty == null) { f.ty = f.toG; f.tyV = 0; }
      springStep(f, 'ty', f.toG, h, 40);
      if (f.t >= 1) {
        f.sw = false; f.plant = V(f.toS.x, f.toG, f.toS.z); f.fyaw = wrapA(f.toYaw);
        f.landA = f.a; f.st = 0; f.hl = 0; f.hlV = 0;
      }
    }
    // ---- stance: planted, the heel peeling late in the stance and whenever the hip has moved past
    // what the flat foot reaches
    if (!f.sw) {
      f.plant.y = g.ground(f.plant.x, f.plant.z);
      f.st += h;
      const sp = movingF ? clamp((lp - sf) / (1 - sf), 0, 1) : 0;
      const tgt = Math.max(smooth((sp - 0.62) / 0.38) * 0.09 * s * clamp(g.mv, 0, 1), heelNeed(hipOf(i), f.plant, dirOf(f.fyaw), s));
      springStep(f, 'hl', tgt, h, 45);
      if (f.hl < 0) { f.hl = 0; f.hlV = Math.max(0, f.hlV); } else if (f.hl > 0.09 * s) { f.hl = 0.09 * s; f.hlV = Math.min(0, f.hlV); }
    }
  }

  // ---- the pelvis height, through a spring: the gait's or the work's height, brought down to what
  // the planted feet reach, and to where a swinging foot will land, seen from where the hip will be
  let pyT;
  if (mode === 'sit') pyT = g0 + 0.47 * s;
  else {
    if (loco) {
      let gs = 0, nG = 0;
      for (const f of feet) if (!f.sw) { gs += f.plant.y; nG++; }
      pyT = (nG ? Math.min(g0, gs / nG + 0.05) : g0) + lerp(0.92, 0.88, ra) * s;
    } else pyT = g0 + (0.92 - (pelvisDrop || 0)) * s;
    const L = LEG * s;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], sg = i ? 1 : -1;
      let a, hx = g.x + rtF.x * sg * 0.1 * s, hz = g.z + rtF.z * sg * 0.1 * s, extra = 0;
      if (f.sw) {
        if (!f.toS) continue;
        const t = Math.min(1, f.t), rem = (1 - t) * f.dur;
        a = V(f.toS.x, f.toG + 0.08 * s, f.toS.z); hx += g.xV * rem; hz += g.zV * rem;
        extra = (1 - smooth((t - 0.1) / 0.5)) * 0.5 * s;
      } else a = stanceAnkle(g, f);
      const hd = Math.hypot(a.x - hx, a.z - hz);
      if (hd < L) pyT = Math.min(pyT, a.y + Math.sqrt(L * L - hd * hd) + 0.04 * s + extra);
    }
  }
  if (g.py == null) { g.py = pyT; g.pyV = 0; } else springStep(g, 'py', pyT, h, 18);
}

function lift(g, i, dur) {
  const f = g.feet[i];
  f.fromAnk = stanceAnkle(g, f);                // from what is drawn (the heel raised), not the flat foot
  f.fromG = f.plant.y; f.fromYaw = f.fyaw; f.toYaw = f.fyaw + wrapA(g.yaw - f.fyaw); f.fromA = f.a;
  f.sw = true; f.t = 0; f.dur = Math.max(0.12, dur); f.toS = null; f.ty = null;
  g.steps++; g.nLift++;
}
function stanceAnkle(g, f) {
  const fd = dirOf(f.fyaw), hl = f.hl;
  return V(f.plant.x + fd.x * hl * 0.4, f.plant.y + 0.08 * g.s + hl, f.plant.z + fd.z * hl * 0.4);
}
// How far a planted heel must rise (the foot rolling onto its toes) for the hip to reach it (the
// Animation Rigs A004 rule; the reach a little short of soft IK's zone).
function heelNeed(hip, plant, fd, s) {
  const Lr = 0.855 * s, d = V(hip.x - plant.x, hip.y - plant.y - 0.08 * s, hip.z - plant.z), e = V(0.4 * fd.x, 1, 0.4 * fd.z);
  const dd = dot(d, d); if (dd <= Lr * Lr) return 0;
  const de = dot(d, e), ee = dot(e, e), disc = de * de - ee * (dd - Lr * Lr);
  return disc < 0 ? 0.15 * s : clamp((de - Math.sqrt(disc)) / ee, 0, 0.15 * s);
}

// The feet as drawn: a swinging ankle on a sin^2 arc from where it lifted to its landing, its heel
// offset decaying; a planted one on its plant with the heel raised. Writes f.ank, f.a and f.heel.
function footPose(g, i, P) {
  const f = g.feet[i], s = g.s, ra = clamp(g.runAmt, 0, 1);
  let a, toe;
  if (f.sw && f.toS) {
    const t = Math.min(1, f.t), e = smooth(t);
    const toY = lerp(f.ty, f.toG, smooth((t - 0.8) / 0.2));
    const hx = lerp(f.fromAnk.x, f.toS.x, e), hz = lerp(f.fromAnk.z, f.toS.z, e);
    const line = f.fromG + (toY - f.fromG) * e, arc = Math.sin(Math.PI * t) ** 2;
    const liftH = arc * lerp(0.11, 0.2, ra) * lerp(0.6, 1, clamp(g.mv, 0, 1)) * s;
    const h0 = f.fromAnk.y - (f.fromG + 0.08 * s);
    a = V(hx, line + 0.08 * s + liftH + h0 * (1 - smooth(t / 0.35)), hz);
    const fy = lerp(f.fromYaw, f.toYaw, e);
    f.a = lerp(f.fromA, -0.45 + lerp(-0.6, 0.3, t), smooth(t / 0.3));
    toe = madd(a, toeDir(fy, f.a), 0.15 * s);
    f.heel = -1;
  } else {
    a = stanceAnkle(g, f);
    const fd = dirOf(f.fyaw), tp = V(f.plant.x + fd.x * 0.13 * s, f.plant.y + 0.015, f.plant.z + fd.z * 0.13 * s);
    let d = norm(sub(tp, a));
    if (f.landA != null && f.st < 0.12) d = norm(lerpV(toeDir(f.fyaw, f.landA), d, smooth(f.st / 0.12)));
    f.a = Math.atan2(d.y, Math.hypot(d.x, d.z));
    toe = madd(a, d, 0.15 * s);
    f.heel = f.hl;
  }
  f.ank = a;
  P[i ? 'ankR' : 'ankL'] = a; P[i ? 'toeR' : 'toeL'] = toe;
}

// A planted foot the pelvis has outrun: bring the pelvis down to it over a few frames, never in one
// (counted: should be rare).
function reachFix(g, P, fw) {
  const s = g.s, rt = V(-fw.z, 0, fw.x), Lm = 0.895 * s;
  for (let i = 0; i < 2; i++) {
    const f = g.feet[i]; if (f.sw) continue;
    const sg = i ? 1 : -1, a = f.ank, hx = P.pelvis.x + rt.x * sg * 0.1 * s - a.x, hz = P.pelvis.z + rt.z * sg * 0.1 * s - a.z, dy = P.pelvis.y - 0.04 * s - a.y;
    const hd2 = hx * hx + hz * hz;
    if (dy > 0 && hd2 < Lm * Lm && dy * dy + hd2 > Lm * Lm) {
      const k = Math.min(dy - Math.sqrt(Lm * Lm - hd2), 0.03 * s);
      P.pelvis = V(P.pelvis.x, P.pelvis.y - k, P.pelvis.z); g.py -= k; g.pyV = Math.min(0, g.pyV); g.nReach++;
    }
  }
}

// What the gait draws, into a buildPose block (Colony Sim's pose() :345-351 and loco()).
export function gaitPose(g, P, { mode = g.mode, slide = g.slide, carry = false } = {}) {
  const s = g.s, yaw = g.yaw, t = g.t;
  const fw = V(Math.cos(yaw), 0, Math.sin(yaw)), rt = V(-Math.sin(yaw), 0, Math.cos(yaw));
  if (mode === 'held') return P;                                     // held: the host poses everything
  if (mode === 'move') locoPose(g, P, fw, rt, slide, carry);
  else {
    // standing still: feet from the shared foot machine (settle steps), the pelvis at its sprung height
    const g0 = g.ground(g.x, g.z);
    for (let i = 0; i < 2; i++) footPose(g, i, P);
    const py = g.py == null ? g0 + 0.92 * s : g.py;
    P.pelvis = V(g.x, py + Math.sin(t * 1.6) * 0.004 * s, g.z);
    if (mode !== 'sit') reachFix(g, P, fw);
  }
  return P;
}

// Walking and running as drawn. Reads the state stepGait() advanced; the arms, twist and bob follow
// the gait clock plus its sprung re-timing offset (aOff), so a re-timed clock never jumps them.
function locoPose(g, P, fw, rt, slide, carry) {
  const s = g.s, ra = clamp(g.runAmt, 0, 1), mv = clamp(g.mv, 0, 1), sf = swingShare(ra);
  const ph = g.phase + g.aOff;
  if (slide) {
    // the sliding cycle (above 4x): the feet ride with the body, on the smooth terrain
    for (let i = 0; i < 2; i++) {
      const f = g.feet[i], sg = i ? 1 : -1, lp = frac(g.phase + i * 0.5);
      const k = Math.sin(lp * Math.PI * 2);
      const a = V(g.x + fw.x * k * 0.35 * s + rt.x * sg * 0.1 * s, 0, g.z + fw.z * k * 0.35 * s + rt.z * sg * 0.1 * s);
      a.y = g.terrain(a.x, a.z) + 0.08 * s + Math.max(0, -Math.cos(lp * Math.PI * 2)) * 0.12 * s;
      f.plant = V(a.x, g.terrain(a.x, a.z), a.z); f.sw = false; f.fyaw = g.yaw; f.hl = 0; f.hlV = 0; f.st = 1; f.landA = null; f.ank = a; f.heel = -1;
      P[i ? 'ankR' : 'ankL'] = a;
    }
  } else for (let i = 0; i < 2; i++) footPose(g, i, P);
  const bob = lerp(1, -1.6, ra) * 0.018 * s * Math.cos(4 * Math.PI * (ph - (1 + sf) / 2)) * mv;
  P.pelvis = V(g.x, (g.py == null ? g.ground(g.x, g.z) + 0.92 * s : g.py) + bob, g.z);
  if (!slide) reachFix(g, P, fw);
  P.lean = g.lean;
  // life: the swing-side hip drops (~4 deg), the trunk leans toward the stance side
  const sw = g.feet.map((f) => (f.sw && !slide ? Math.sin(Math.PI * Math.min(1, f.t)) : 0)), side = (sw[1] - sw[0]) * mv;
  P.roll = 0.07 * side; P.sideLean = -0.02 * side;
  const swing = Math.sin(ph * Math.PI * 2) * lerp(0.35, 0.8, ra) * mv;
  if (!carry) { P.armL = { sw: swing, reach: lerp(0.52, 0.42, ra) * s, out: 0.07 * s }; P.armR = { sw: -swing, reach: lerp(0.52, 0.42, ra) * s, out: 0.07 * s }; }   // carrying: the host's grips hold the arms
  P.twist = Math.sin(ph * Math.PI * 2) * 0.12 * mv;
}
