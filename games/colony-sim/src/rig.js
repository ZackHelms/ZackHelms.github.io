// rig.js — the settlers' bodies. The pose builder, the spring and the turn limiter come from the
// vendored zmh-anim kit (anim-rig.js); the locomotion here is Colony Sim's own, on the kit's rules:
// swings are events on their own clock that start from the drawn ankle and land on a gliding target
// along a sin^2 arc, heights and leans are springs, the facing turns with inertia, the drawn root is
// sprung toward the sim, and the gait plays in motion time (see makeRig). Feet are planted on the
// island's heightfield. Pure presentation: it reads a settler and never writes one.
import { heightAt } from './island.js';
import { buildPose, springStep, turnStep } from './anim-rig.js';

const V = (x, y, z) => ({ x, y, z });
const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z), sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, k) => V(a.x * k, a.y * k, a.z * k), madd = (a, b, k) => V(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const vlen = (a) => Math.hypot(a.x, a.y, a.z), norm = (a) => { const l = vlen(a) || 1; return V(a.x / l, a.y / l, a.z / l); };
const lerp = (a, b, t) => a + (b - a) * t, lerpV = (a, b, t) => V(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const UP = V(0, 1, 0);

/* ------------------------------ the rig ------------------------------ */
const CROUCH = { pick: 0.36, forage: 0.4, trap: 0.42, drop: 0.3, squat: 0.5, cook: 0.42 };
const SIT = new Set(['eat', 'sit']);
const LIE = new Set(['sleep', 'collapsed']);
const LOCO = new Set(['walk', 'run']);
const approach = (c, t, dt, tau) => c + (t - c) * (1 - Math.exp(-dt / tau));
const halfWrap = (d) => frac(d + 0.5) - 0.5;
const dirOf = (yaw) => V(Math.cos(yaw), 0, Math.sin(yaw));
const toeDir = (yaw, a) => V(Math.cos(yaw) * Math.cos(a), Math.sin(a), Math.sin(yaw) * Math.cos(a));
const swingShare = (ra) => lerp(0.4, 0.62, ra);                       // the share of a cycle a foot is in the air
const strideFor = (v, s) => clamp(0.84 + 0.44 * v / s, 1.05, 2.6) * s;  // metres per cycle (two steps), the kit's formula
const LEG = 0.86;          // hip-to-ankle distance the pelvis is planned for (x s): short of soft IK's zone (0.865)
const STAND_DUR = 0.3;     // motion-seconds a settle step takes

// Motion time. The gait runs on its own clock, real seconds x tempo, tempo = min(game speed, 4): at
// 1x-4x a settler plays its natural walk or run faster, feet planted, like sped-up film; above 4x the
// cycle stays at 4x tempo and stance feet are carried along (the sliding cycle); paused, it freezes
// mid-stride. Work poses, breathing and the 0.35 s blend keep real seconds (rig.t).
export function makeRig(st, isl) {
  const s = st.look.height || 1;
  const rig = {
    s, x: st.x, z: st.z, xV: 0, zV: 0, tx0: st.x, tz0: st.z, aF: 0, yaw: st.yaw, yawRate: 0,
    py: null, pyV: 0, phase: 0, rate: 0, cyc: strideFor(1.6, s), aOff: 0, aOffV: 0, mv: 0, mvV: 0, lean: 0, leanV: 0, runAmt: 0, runAmtV: 0,
    wasMoving: false, steps: 0, nLift: 0, nEarly: 0, nReach: 0, feet: [null, null], J: null, Jprev: null, lastMdt: 0,
    act: null, group: null, snap: null, snapV: null, blendT: 1, blendM: 0, t: 0, mdt: 0, epoch: 0, skate: false, seed: (st.look.shirt || '').length,
  };
  plantFeet(rig, isl);
  motion(rig, st, isl, 0, st.x, st.z);
  rig.J = pose(rig, st, isl);
  return rig;
}
function restFoot(rig, i) {
  const rt = V(-Math.sin(rig.yaw), 0, Math.cos(rig.yaw)), sg = i ? 1 : -1;
  return V(rig.x + rt.x * sg * 0.11 * rig.s, 0, rig.z + rt.z * sg * 0.11 * rig.s);
}
function plantFeet(rig, isl) {
  for (let i = 0; i < 2; i++) {
    const p = restFoot(rig, i); p.y = heightAt(isl, p.x, p.z);
    rig.feet[i] = { plant: p, fyaw: rig.yaw, sw: false, t: 0, dur: STAND_DUR, hl: 0, hlV: 0, heel: 0, st: 1, a: -0.46, landA: null, ank: null, toS: null, toG: 0, toYaw: rig.yaw, ty: 0, tyV: 0, fromAnk: null, fromG: 0, fromYaw: 0, fromA: 0 };
  }
}

// The one view of a settler that the page and tools/gait.mjs share: the position interpolated between
// the last two sim ticks (prev is the settler's previous-tick point, or the settler itself), the
// settler's NATURAL pace (metres per second at 1x: the gait is chosen from it, never from the
// on-screen speed), the game speed `mult` (the rig's tempo), and the fields the rig reads.
export function viewOf(s, prev, a, mult) {
  const p = prev || s, x = p.x + (s.x - p.x) * a, z = p.z + (s.z - p.z) * a;
  return { x, z, yaw: s.yaw, speed: s.speed * 48, mult, act: s.act, look: s.look, carry: s.carry, face: s.face };
}

export function updateRig(rig, st, dt, isl) {
  dt = clamp(dt || 0, 0, 0.1);
  rig.t += dt;
  const mult = Number.isFinite(st.mult) ? Math.max(0, st.mult) : 1;   // a view with no game speed plays at 1x
  const mdt = dt * Math.min(mult, 4);
  rig.mdt = mdt;                                                       // read-only: motion seconds this frame (tools/gait.mjs)
  // a teleport resets everything
  if (Math.hypot(st.x - rig.x, st.z - rig.z) > 6) {
    rig.x = rig.tx0 = st.x; rig.z = rig.tz0 = st.z; rig.xV = rig.zV = rig.aF = 0;
    rig.yaw = st.yaw; rig.yawRate = 0; rig.py = null; rig.pyV = 0; rig.wasMoving = false;
    plantFeet(rig, isl); rig.epoch++;
  }
  const act = moving(st) ? (st.speed > 2.6 ? 'run' : 'walk') : (st.act === 'walk' || st.act === 'run' ? 'idle' : st.act || 'idle');
  const group = LIE.has(act) ? 'lie' : SIT.has(act) ? 'sit' : act;
  if (rig.act !== null && group !== rig.group) {
    // blend from the last drawn pose, carried on at its own velocity (a frozen snapshot is a snap)
    rig.snap = rig.J.map((p) => V(p.x, p.y, p.z));
    rig.snapV = rig.Jprev && rig.lastMdt > 1e-6 ? rig.J.map((p, i) => mul(sub(p, rig.Jprev[i]), 1 / rig.lastMdt)) : null;
    rig.blendT = 0; rig.blendM = 0; rig.epoch++;
    if (rig.group === 'lie' || rig.group === 'sit') rig.yawRate = 0;   // turnStep's contract: no spin carried back into locomotion
  }
  rig.act = act; rig.group = group;
  rig.skate = mult > 4 && LOCO.has(act);                               // read-only annotation: the sliding cycle
  // locomotion state in substeps of at most 1/60 motion-second, toward the sim point interpolated
  // across the frame; the pose is built once, after the last
  const n = Math.max(1, Math.ceil(mdt * 60 - 1e-6)), h = mdt / n;
  for (let k = 1; k <= n; k++) motion(rig, st, isl, h, lerp(rig.tx0, st.x, k / n), lerp(rig.tz0, st.z, k / n));
  rig.tx0 = st.x; rig.tz0 = st.z;
  let J = pose(rig, st, isl);
  if (rig.blendT < 1 && rig.snap) {
    rig.blendT = Math.min(1, rig.blendT + dt / 0.35); rig.blendM += mdt;
    const k = smooth(rig.blendT), ex = 0.12 * (1 - Math.exp(-rig.blendM / 0.12));
    J = J.map((p, i) => lerpV(rig.snapV ? madd(rig.snap[i], rig.snapV[i], ex) : rig.snap[i], p, k));
  }
  if (mdt > 0) { rig.Jprev = rig.J; rig.lastMdt = mdt; }
  rig.J = J;
}
const moving = (st) => st.speed > 0.15;

// One substep of motion time h: the drawn root, the facing, the gait clock, the feet, the pelvis
// height and the lean. Everything here is state that must not jump; pose() only reads it.
function motion(rig, st, isl, h, tx, tz) {
  const s = rig.s;
  // the drawn root follows the sim through a critically damped spring (no velocity step at a tick
  // or a path corner), never more than 0.5 m behind
  const x0 = rig.x, z0 = rig.z, vx0 = rig.xV, vz0 = rig.zV;
  springStep(rig, 'x', tx, h, 12); springStep(rig, 'z', tz, h, 12);
  const ox = rig.x - tx, oz = rig.z - tz, ol = Math.hypot(ox, oz);
  if (ol > 0.5) { rig.x = tx + ox / ol * 0.5; rig.z = tz + oz / ol * 0.5; if (h > 0) { rig.xV = (rig.x - x0) / h; rig.zV = (rig.z - z0) / h; } }
  const v = Math.hypot(rig.xV, rig.zV), dir = v > 1e-4 ? V(rig.xV / v, 0, rig.zV / v) : dirOf(rig.yaw);
  if (h > 0) rig.aF = approach(rig.aF, ((rig.xV - vx0) * dir.x + (rig.zV - vz0) * dir.z) / h, h, 0.1);
  // the facing turns with inertia (the kit's turnStep) toward the direction of travel, or the
  // settler's own heading when it is not going anywhere
  const ra = clamp(rig.runAmt, 0, 1);
  turnStep(rig, h, wrapA((v > 0.3 ? Math.atan2(rig.zV, rig.xV) : st.yaw) - rig.yaw), { speed: st.speed || 0, scale: s, runAmt: ra });
  springStep(rig, 'runAmt', moving(st) && st.speed > 2.6 ? 1 : 0, h, 5);
  springStep(rig, 'mv', clamp(v / (1.2 * s), 0, 1), h, 8);
  springStep(rig, 'aOff', 0, h, 7);
  const group = rig.group, sf = swingShare(ra);
  const fw = dirOf(rig.yaw), rtF = V(-fw.z, 0, fw.x);
  const g0 = heightAt(isl, rig.x, rig.z);
  // the lean: the gait's posture and the slope, plus the acceleration (a/g forward; braking leans
  // back only a little, people brake with their feet)
  let leanT = 0;
  if (LOCO.has(group)) {
    const slope = (heightAt(isl, rig.x + fw.x, rig.z + fw.z) - heightAt(isl, rig.x - fw.x, rig.z - fw.z)) / 2, a = rig.aF;
    leanT = lerp(0.04, 0.16, ra) + clamp(slope, -0.3, 0.5) * 0.5 + clamp(a > 0 ? a / 9.81 : 0.025 * a, -0.06, 0.15);
  }
  springStep(rig, 'lean', leanT, h, 10);
  if (group === 'lie') { rig.wasMoving = false; return; }             // lying: pose() places everything

  if (rig.skate) {
    // above 4x: the natural cycle at 4x tempo, the feet carried with the body
    rig.cyc = approach(rig.cyc, strideFor(st.speed, s), h, 0.18);
    rig.rate = clamp(st.speed / rig.cyc, 0.55, 1.7);
    rig.phase = frac(rig.phase + rig.rate * h);
    const pyT = g0 + lerp(0.92, 0.88, ra) * s;
    if (rig.py == null) { rig.py = pyT; rig.pyV = 0; } else springStep(rig, 'py', pyT, h, 18);
    rig.wasMoving = true;
    return;
  }

  // ---- the gait clock: cadence from the drawn root's speed and a stride that grows with it
  const movingF = v > 0.1 * s, feet = rig.feet;
  rig.cyc = approach(rig.cyc, strideFor(v, s), h, 0.18);
  const rate = movingF ? Math.max(0.85, v / rig.cyc) : 0;
  const retime = (np) => { rig.aOff -= halfWrap(np - rig.phase); rig.phase = frac(np); };
  if (movingF && !rig.wasMoving) {
    // setting off: the foot already swinging keeps its place in the cycle, or the rear foot lifts now
    const k = feet.findIndex((f) => f.sw);
    if (k >= 0) retime(Math.min(1, feet[k].t) * sf - k * 0.5);
    else {
      const b = feet.map((f) => (f.plant.x - rig.x) * dir.x + (f.plant.z - rig.z) * dir.z), i = b[0] <= b[1] ? 0 : 1;
      retime(-i * 0.5); lift(rig, i, sf / rate, isl);
    }
  }
  rig.wasMoving = movingF;
  const ph0 = rig.phase; rig.phase = frac(rig.phase + rate * h); rig.rate = rate;
  const rtT = V(-dir.z, 0, dir.x);
  const pyRef = rig.py == null ? g0 + 0.92 * s : rig.py;
  const hipOf = (i) => V(rig.x + rtF.x * (i ? 1 : -1) * 0.1 * s, pyRef - 0.04 * s, rig.z + rtF.z * (i ? 1 : -1) * 0.1 * s);
  const misplaced = (i) => {
    const f = feet[i], r = restFoot(rig, i), d = Math.hypot(f.plant.x - r.x, f.plant.z - r.z) / (0.16 * s), y = Math.abs(wrapA(f.fyaw - rig.yaw)) / 0.6;
    return Math.max(d, y);
  };
  for (let i = 0; i < 2; i++) {
    const f = feet[i], sg = i ? 1 : -1, lp0 = frac(ph0 + i * 0.5), lp = frac(rig.phase + i * 0.5);
    // ---- lift-off: a swing is an event with its own clock, its length fixed when it starts
    if (!f.sw && group !== 'sit') {
      if (movingF) {
        if (lp < lp0) lift(rig, i, sf / rate, isl);                    // its phase came round
        else {
          // a stance foot really out of reach lifts early and re-times the clock (counted: should be rare)
          const hip = hipOf(i), sa = stanceAnkle(rig, f);
          const behind = (f.plant.x - rig.x) * dir.x + (f.plant.z - rig.z) * dir.z < -(0.62 + 0.25 * ra) * s;
          const reach = Math.hypot(sa.x - hip.x, sa.y - hip.y, sa.z - hip.z) > 0.93 * s;
          const o = feet[1 - i];
          if ((behind || reach) && (!o.sw || o.t > 0.5)) { retime(-i * 0.5); lift(rig, i, sf / rate, isl); rig.nEarly++; }
        }
      } else if (!feet[1 - i].sw && misplaced(i) > 1 && misplaced(i) >= misplaced(1 - i)) lift(rig, i, STAND_DUR, isl);   // a settle step
    }
    // ---- the swing: toward a landing that glides (tau 0.06 s) until 85 %, then is committed
    if (f.sw) {
      f.t += h > 0 ? h / f.dur : 0;
      const t = Math.min(1, f.t);
      let raw;
      if (movingF) {
        // where the root will be 42 % of the way into this foot's stance, along the direction of travel
        const T = (1 - t) * f.dur + (1 - sf) / Math.max(rate, 0.85) * 0.42, lead = v * T;
        raw = V(rig.x + dir.x * lead + rtT.x * sg * 0.1 * s, 0, rig.z + dir.z * lead + rtT.z * sg * 0.1 * s);
      } else raw = restFoot(rig, i);
      // the foot turns toward the body's facing (the knee bends in the body's own plane), unwrapped
      // so a facing near a half turn away never flips the toe from one side to the other
      f.toYaw += wrapA(rig.yaw - f.toYaw);
      if (!f.toS) f.toS = raw;
      else if (t < 0.85) f.toS = lerpV(f.toS, raw, 1 - Math.exp(-h / 0.06));
      f.toG = heightAt(isl, f.toS.x, f.toS.z);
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
      f.plant.y = heightAt(isl, f.plant.x, f.plant.z);
      f.st += h;
      const sp = movingF ? clamp((lp - sf) / (1 - sf), 0, 1) : 0;
      const tgt = Math.max(smooth((sp - 0.62) / 0.38) * 0.09 * s * clamp(rig.mv, 0, 1), heelNeed(hipOf(i), f.plant, dirOf(f.fyaw), s));
      springStep(f, 'hl', tgt, h, 45);
      if (f.hl < 0) { f.hl = 0; f.hlV = Math.max(0, f.hlV); } else if (f.hl > 0.09 * s) { f.hl = 0.09 * s; f.hlV = Math.min(0, f.hlV); }
    }
  }

  // ---- the pelvis height, through a spring: the gait's or the work's height, brought down to what
  // the planted feet reach, and to where a swinging foot will land, seen from where the hip will be
  let pyT;
  if (group === 'sit') pyT = g0 + 0.47 * s;
  else {
    if (LOCO.has(group)) {
      let gs = 0, nG = 0;
      for (const f of feet) if (!f.sw) { gs += f.plant.y; nG++; }
      pyT = (nG ? Math.min(g0, gs / nG + 0.05) : g0) + lerp(0.92, 0.88, ra) * s;
    } else pyT = g0 + (0.92 - (CROUCH[group] || 0)) * s;
    const L = LEG * s;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], sg = i ? 1 : -1;
      let a, hx = rig.x + rtF.x * sg * 0.1 * s, hz = rig.z + rtF.z * sg * 0.1 * s, extra = 0;
      if (f.sw) {
        if (!f.toS) continue;
        const t = Math.min(1, f.t), rem = (1 - t) * f.dur;
        a = V(f.toS.x, f.toG + 0.08 * s, f.toS.z); hx += rig.xV * rem; hz += rig.zV * rem;
        extra = (1 - smooth((t - 0.1) / 0.5)) * 0.5 * s;
      } else a = stanceAnkle(rig, f);
      const hd = Math.hypot(a.x - hx, a.z - hz);
      if (hd < L) pyT = Math.min(pyT, a.y + Math.sqrt(L * L - hd * hd) + 0.04 * s + extra);
    }
  }
  if (rig.py == null) { rig.py = pyT; rig.pyV = 0; } else springStep(rig, 'py', pyT, h, 18);
}

function lift(rig, i, dur, isl) {
  const f = rig.feet[i];
  f.fromAnk = stanceAnkle(rig, f);                // from what is drawn (the heel raised), not the flat foot
  f.fromG = f.plant.y; f.fromYaw = f.fyaw; f.toYaw = f.fyaw + wrapA(rig.yaw - f.fyaw); f.fromA = f.a;
  f.sw = true; f.t = 0; f.dur = Math.max(0.12, dur); f.toS = null; f.ty = null;
  rig.steps++; rig.nLift++;
}
function stanceAnkle(rig, f) {
  const fd = dirOf(f.fyaw), hl = f.hl;
  return V(f.plant.x + fd.x * hl * 0.4, f.plant.y + 0.08 * rig.s + hl, f.plant.z + fd.z * hl * 0.4);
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
function footPose(rig, i, P) {
  const f = rig.feet[i], s = rig.s, ra = clamp(rig.runAmt, 0, 1);
  let a, toe;
  if (f.sw && f.toS) {
    const t = Math.min(1, f.t), e = smooth(t);
    const toY = lerp(f.ty, f.toG, smooth((t - 0.8) / 0.2));
    const hx = lerp(f.fromAnk.x, f.toS.x, e), hz = lerp(f.fromAnk.z, f.toS.z, e);
    const line = f.fromG + (toY - f.fromG) * e, arc = Math.sin(Math.PI * t) ** 2;
    const liftH = arc * lerp(0.11, 0.2, ra) * lerp(0.6, 1, clamp(rig.mv, 0, 1)) * s;
    const h0 = f.fromAnk.y - (f.fromG + 0.08 * s);
    a = V(hx, line + 0.08 * s + liftH + h0 * (1 - smooth(t / 0.35)), hz);
    const fy = lerp(f.fromYaw, f.toYaw, e);
    f.a = lerp(f.fromA, -0.45 + lerp(-0.6, 0.3, t), smooth(t / 0.3));
    toe = madd(a, toeDir(fy, f.a), 0.15 * s);
    f.heel = -1;
  } else {
    a = stanceAnkle(rig, f);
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
function reachFix(rig, P, fw) {
  const s = rig.s, rt = V(-fw.z, 0, fw.x), Lm = 0.895 * s;
  for (let i = 0; i < 2; i++) {
    const f = rig.feet[i]; if (f.sw) continue;
    const sg = i ? 1 : -1, a = f.ank, hx = P.pelvis.x + rt.x * sg * 0.1 * s - a.x, hz = P.pelvis.z + rt.z * sg * 0.1 * s - a.z, dy = P.pelvis.y - 0.04 * s - a.y;
    const hd2 = hx * hx + hz * hz;
    if (dy > 0 && hd2 < Lm * Lm && dy * dy + hd2 > Lm * Lm) {
      const k = Math.min(dy - Math.sqrt(Lm * Lm - hd2), 0.03 * s);
      P.pelvis = V(P.pelvis.x, P.pelvis.y - k, P.pelvis.z); rig.py -= k; rig.pyV = Math.min(0, rig.pyV); rig.nReach++;
    }
  }
}

function pose(rig, st, isl) {
  const s = rig.s, yaw = rig.yaw, t = rig.t;
  const fw = V(Math.cos(yaw), 0, Math.sin(yaw)), rt = V(-Math.sin(yaw), 0, Math.cos(yaw));
  const g0 = heightAt(isl, rig.x, rig.z);
  const act = rig.act;
  const P = { f: fw, u: UP, softIK: true, sagPoles: true, breath: Math.sin(t * 1.6) * 0.004 * s };

  if (LIE.has(act)) {
    // lying on the back, head toward the heading
    const pel = V(rig.x, g0 + 0.13 * s, rig.z);
    P.u = fw; P.f = UP; P.pelvis = pel; P.lean = 0; P.breath = Math.sin(t * (act === 'sleep' ? 1.1 : 2.2)) * 0.006 * s;
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1, a = madd(madd(pel, fw, -0.84 * s), rt, sg * 0.13 * s);
      a.y = heightAt(isl, a.x, a.z) + 0.08 * s;
      P[i ? 'ankR' : 'ankL'] = a; P[i ? 'toeR' : 'toeL'] = madd(a, UP, 0.2);
      const f = rig.feet[i];
      f.plant = V(a.x, a.y - 0.08 * s, a.z); f.sw = false; f.fyaw = yaw; f.hl = 0; f.hlV = 0; f.st = 1; f.landA = null; f.ank = a; f.heel = -1;
    }
    P.armL = { sw: 0.05, reach: 0.52 * s, out: 0.1 * s }; P.armR = { sw: 0.05, reach: 0.52 * s, out: 0.1 * s };
    P.headPitch = act === 'collapsed' ? 0.5 : 0.1; P.headYaw = act === 'collapsed' ? 0.6 : 0;
    rig.py = pel.y; rig.pyV = 0;
    return buildPose(s, P);
  }

  if (LOCO.has(act)) loco(rig, st, isl, P, fw, rt);
  else {
    // standing still: feet from the shared foot machine (settle steps), the pelvis at its sprung height
    for (let i = 0; i < 2; i++) footPose(rig, i, P);
    const py = rig.py == null ? g0 + 0.92 * s : rig.py;
    P.pelvis = V(rig.x, py + Math.sin(t * 1.6) * 0.004 * s, rig.z);
    if (!SIT.has(act)) reachFix(rig, P, fw);
    P.armL = { sw: 0.06, reach: 0.52 * s, out: 0.07 * s }; P.armR = { sw: 0.06, reach: 0.52 * s, out: 0.07 * s };
    workPose(rig, st, isl, P, fw, rt, g0);
  }
  return buildPose(s, P);
}

function workPose(rig, st, isl, P, fw, rt, g0) {
  const s = rig.s, t = rig.t, act = rig.act, pel = P.pelvis;
  const sh = madd(pel, UP, 0.5 * s);
  const front = (d, h, side = 0) => V(rig.x + fw.x * d * s + rt.x * side * s, g0 + h * s, rig.z + fw.z * d * s + rt.z * side * s);
  switch (act) {
    case 'chop': case 'mine': {
      const ph = frac(t / 1.35 + rig.seed * 0.07);
      const up = ph < 0.6 ? smooth(ph / 0.6) : ph < 0.72 ? 1 - smooth((ph - 0.6) / 0.12) : 0;
      const hi = V(rig.x + rt.x * 0.12 * s - fw.x * 0.05 * s, g0 + 1.75 * s, rig.z + rt.z * 0.12 * s - fw.z * 0.05 * s);
      const lo = front(act === 'chop' ? 0.62 : 0.55, act === 'chop' ? 0.85 : 0.35, 0.05);
      const g = lerpV(lo, hi, up);
      P.gripR = g; P.gripL = madd(g, norm(sub(lo, hi)), -0.14 * s); P.wL = 1; P.wR = 1;
      P.lean = lerp(act === 'chop' ? 0.25 : 0.5, -0.05, up); P.twist = lerp(0.1, -0.25, up);
      if (act === 'mine') P.pelvis = V(pel.x, pel.y - 0.1 * s * (1 - up), pel.z);
      break;
    }
    case 'build': {
      const ph = frac(t / 0.75), k = ph < 0.55 ? smooth(ph / 0.55) : 1 - smooth((ph - 0.55) / 0.2);
      P.gripR = front(0.42, 1.0 + 0.28 * k, 0.1); P.gripL = front(0.42, 0.95, -0.12); P.wL = 1; P.wR = 1; P.lean = 0.2;
      break;
    }
    case 'maintain': {
      const k = Math.sin(t * 4);
      P.gripR = front(0.4 + 0.08 * k, 0.98, 0.08); P.gripL = front(0.38, 0.97, -0.1); P.wL = 1; P.wR = 1; P.lean = 0.25; P.headPitch = 0.4;
      break;
    }
    case 'pick': case 'forage': case 'trap': case 'drop': case 'cook': {
      const k = Math.sin(t * (act === 'cook' ? 2.4 : 3.4));
      P.gripR = front(0.5 + 0.05 * k, act === 'cook' ? 0.42 : 0.12 + 0.06 * Math.max(0, k), 0.12); P.gripL = front(0.48, act === 'cook' ? 0.4 : 0.14, -0.14);
      P.wL = 0.9; P.wR = 1; P.lean = 0.55; P.kneePole = norm(add(fw, mul(UP, 0.3))); P.headPitch = 0.3;
      break;
    }
    case 'squat': P.lean = 0.3; P.kneePole = fw; P.armL = { sw: 0.4, reach: 0.5 * s, out: 0.1 * s }; P.armR = { sw: 0.4, reach: 0.5 * s, out: 0.1 * s }; break;
    case 'eat': case 'sit': {
      for (let i = 0; i < 2; i++) { const a = front(0.42, 0.08, i ? 0.13 : -0.13); a.y = heightAt(isl, a.x, a.z) + 0.08 * s; P[i ? 'ankR' : 'ankL'] = a; P[i ? 'toeR' : 'toeL'] = madd(a, fw, 0.2); }
      P.kneePole = norm(add(fw, UP)); P.lean = 0.08;
      const knees = front(0.38, 0.55);
      if (act === 'eat') { const k = 0.5 + 0.5 * Math.sin(t * 1.4); P.gripR = lerpV(knees, madd(madd(sh, fw, 0.16 * s), UP, 0.18 * s), smooth(k)); P.gripL = front(0.3, 0.62, -0.08); P.wL = 1; P.wR = 1; }
      else { P.gripR = front(0.36, 0.6, 0.12); P.gripL = front(0.36, 0.6, -0.12); P.wL = 1; P.wR = 1; }
      break;
    }
    case 'talk': {
      const k = Math.sin(t * 2.1);
      P.gripR = front(0.32, 1.05 + 0.08 * k, 0.22); P.wR = 0.7 + 0.3 * Math.sin(t * 0.7); P.headYaw = 0.15 * Math.sin(t * 0.5);
      break;
    }
    case 'bathe': {
      P.pelvis = V(pel.x, pel.y - 0.12 * s, pel.z);
      const k = Math.sin(t * 3);
      P.gripR = madd(madd(sh, fw, 0.12 * s), rt, (-0.12 + 0.06 * k) * s); P.gripL = madd(madd(sh, fw, 0.1 * s), rt, (0.14 - 0.05 * k) * s); P.wL = 1; P.wR = 1;
      break;
    }
    case 'fish': {
      const ph = frac(t / 4), k = ph > 0.8 ? smooth((ph - 0.8) / 0.1) * (1 - smooth((ph - 0.9) / 0.1)) : 0;
      P.gripR = lerpV(front(0.15, 1.75, 0.18), front(0.7, 1.0, 0.1), k); P.gripL = front(0.4, 1.2, -0.05); P.wL = 0.8; P.wR = 1; P.lean = 0.15 + 0.3 * k; P.headPitch = 0.35;
      break;
    }
    case 'look': {
      P.gripR = madd(madd(sh, UP, 0.24 * s), fw, 0.2 * s); P.wR = 1; P.headYaw = 0.6 * Math.sin(t * 0.6); P.headPitch = -0.1;
      break;
    }
    default: {
      const k = Math.sin(t * 0.35 + rig.seed);
      P.sideLean = 0.02 * k;
    }
  }
  if (st.carry) carryArms(rig, P, fw, rt);
}
function carryArms(rig, P, fw, rt) {
  const s = rig.s, c = madd(madd(P.pelvis, UP, 0.28 * s), fw, 0.3 * s);
  P.gripL = madd(c, rt, -0.16 * s); P.gripR = madd(c, rt, 0.16 * s); P.wL = 1; P.wR = 1;
}

// Walking and running as drawn. Reads the state motion() advanced; the arms, twist and bob follow
// the gait clock plus its sprung re-timing offset (aOff), so a re-timed clock never jumps them.
function loco(rig, st, isl, P, fw, rt) {
  const s = rig.s, ra = clamp(rig.runAmt, 0, 1), mv = clamp(rig.mv, 0, 1), sf = swingShare(ra);
  const ph = rig.phase + rig.aOff;
  if (rig.skate) {
    // the sliding cycle (above 4x): the feet ride with the body
    for (let i = 0; i < 2; i++) {
      const f = rig.feet[i], sg = i ? 1 : -1, lp = frac(rig.phase + i * 0.5);
      const k = Math.sin(lp * Math.PI * 2);
      const a = V(rig.x + fw.x * k * 0.35 * s + rt.x * sg * 0.1 * s, 0, rig.z + fw.z * k * 0.35 * s + rt.z * sg * 0.1 * s);
      a.y = heightAt(isl, a.x, a.z) + 0.08 * s + Math.max(0, -Math.cos(lp * Math.PI * 2)) * 0.12 * s;
      f.plant = V(a.x, heightAt(isl, a.x, a.z), a.z); f.sw = false; f.fyaw = rig.yaw; f.hl = 0; f.hlV = 0; f.st = 1; f.landA = null; f.ank = a; f.heel = -1;
      P[i ? 'ankR' : 'ankL'] = a;
    }
  } else for (let i = 0; i < 2; i++) footPose(rig, i, P);
  const bob = lerp(1, -1.6, ra) * 0.018 * s * Math.cos(4 * Math.PI * (ph - (1 + sf) / 2)) * mv;
  P.pelvis = V(rig.x, (rig.py == null ? heightAt(isl, rig.x, rig.z) + 0.92 * s : rig.py) + bob, rig.z);
  if (!rig.skate) reachFix(rig, P, fw);
  P.lean = rig.lean;
  // life: the swing-side hip drops (~4 deg), the trunk leans toward the stance side
  const sw = rig.feet.map((f) => (f.sw && !rig.skate ? Math.sin(Math.PI * Math.min(1, f.t)) : 0)), side = (sw[1] - sw[0]) * mv;
  P.roll = 0.07 * side; P.sideLean = -0.02 * side;
  const swing = Math.sin(ph * Math.PI * 2) * lerp(0.35, 0.8, ra) * mv;
  P.armL = { sw: swing, reach: lerp(0.52, 0.42, ra) * s, out: 0.07 * s }; P.armR = { sw: -swing, reach: lerp(0.52, 0.42, ra) * s, out: 0.07 * s };
  P.twist = Math.sin(ph * Math.PI * 2) * 0.12 * mv;
  if (st.carry) carryArms(rig, P, fw, rt);
}

/* ------------------------------ flesh ------------------------------ */
// Capsules: [ax,ay,az, bx,by,bz, r0,r1, colour] with colour 0 skin, 1 shirt, 2 pants,
// 3 boots, 4 hair, 5 hat, 6 wood, 7 metal.
export function rigCapsules(rig, st) {
  const J = rig.J, s = rig.s, w = (st && st.look && st.look.width) || 1, look = st && st.look;
  const out = [];
  const cap = (a, b, r0, r1, c) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, r0, r1 == null ? r0 : r1, c);
  const [pel, spine, chest, neck, head, shL, elL, wrL, haL, shR, elR, wrR, haR, hipL, knL, anL, toeL, hipR, knR, anR, toeR, nose] = J;
  cap(hipL, hipR, 0.115 * s * w, null, 2);
  cap(pel, spine, 0.125 * s * w, 0.13 * s * w, 1);
  cap(spine, chest, 0.135 * s * w, 0.125 * s * w, 1);
  cap(shL, shR, 0.075 * s * w, null, 1);
  cap(chest, neck, 0.05 * s, 0.045 * s, 0);
  cap(shL, elL, 0.055 * s * w, 0.047 * s * w, 1); cap(shR, elR, 0.055 * s * w, 0.047 * s * w, 1);
  cap(elL, wrL, 0.042 * s, 0.034 * s, 0); cap(elR, wrR, 0.042 * s, 0.034 * s, 0);
  cap(wrL, haL, 0.036 * s, 0.03 * s, 0); cap(wrR, haR, 0.036 * s, 0.03 * s, 0);
  cap(hipL, knL, 0.08 * s * w, 0.06 * s * w, 2); cap(hipR, knR, 0.08 * s * w, 0.06 * s * w, 2);
  cap(knL, anL, 0.058 * s, 0.045 * s, 2); cap(knR, anR, 0.058 * s, 0.045 * s, 2);
  cap(anL, toeL, 0.048 * s, 0.042 * s, 3); cap(anR, toeR, 0.048 * s, 0.042 * s, 3);
  // head, nose, hair, hat
  const hu = norm(sub(head, neck)), hf = norm(sub(nose, head));
  cap(madd(head, hu, -0.02 * s), madd(head, hu, 0.02 * s), 0.105 * s, null, 0);
  cap(madd(head, hf, 0.095 * s), madd(madd(head, hf, 0.115 * s), hu, -0.02 * s), 0.02 * s, 0.018 * s, 0);
  const style = look ? look.hairStyle : 'short';
  if (style !== 'bald') cap(madd(madd(head, hu, 0.035 * s), hf, -0.015 * s), madd(madd(head, hu, -0.01 * s), hf, -0.045 * s), 0.108 * s, 0.1 * s, 4);
  if (style === 'long') cap(madd(head, hf, -0.06 * s), madd(madd(neck, hf, -0.07 * s), hu, -0.12 * s), 0.08 * s, 0.06 * s, 4);
  if (style === 'pony') cap(madd(madd(head, hf, -0.1 * s), hu, 0.02 * s), madd(madd(head, hf, -0.16 * s), hu, -0.2 * s), 0.03 * s, 0.022 * s, 4);
  if (style === 'bun') cap(madd(madd(head, hf, -0.08 * s), hu, 0.09 * s), madd(madd(head, hf, -0.1 * s), hu, 0.1 * s), 0.05 * s, null, 4);
  if (look && look.beard) cap(madd(madd(head, hf, 0.07 * s), hu, -0.07 * s), madd(madd(head, hf, 0.02 * s), hu, -0.1 * s), 0.05 * s, 0.045 * s, 4);
  if (look && look.hat) { cap(madd(head, hu, 0.07 * s), madd(head, hu, 0.13 * s), 0.11 * s, 0.1 * s, 5); cap(madd(madd(head, hu, 0.07 * s), hf, -0.12 * s), madd(madd(head, hu, 0.07 * s), hf, 0.16 * s), 0.035 * s, null, 5); }
  // the tool in hand
  const act = rig.act;
  const tool = act === 'chop' ? 'axe' : act === 'mine' ? 'pick' : act === 'build' ? 'hammer' : act === 'fish' ? 'spear' : null;
  if (tool) {
    const two = act === 'chop' || act === 'mine';
    let dir = two ? sub(haR, haL) : norm(sub(haR, wrR));
    if (vlen(dir) < 1e-3) dir = sub(haR, wrR);
    dir = norm(dir);
    const len = tool === 'spear' ? 1.6 : tool === 'hammer' ? 0.35 : 0.8;
    const butt = madd(two ? haL : haR, dir, two ? -0.12 : -0.08), tip = madd(two ? haL : haR, dir, len * s);
    cap(butt, tip, 0.018 * s, null, 6);
    const side = norm(cross(dir, UP));
    if (tool === 'axe') cap(madd(tip, side, -0.02), madd(madd(tip, side, 0.12 * s), dir, -0.04), 0.035 * s, 0.025 * s, 7);
    else if (tool === 'pick') cap(madd(madd(tip, side, -0.16 * s), dir, -0.03), madd(madd(tip, side, 0.16 * s), dir, -0.03), 0.02 * s, 0.012 * s, 7);
    else if (tool === 'hammer') cap(madd(tip, side, -0.05 * s), madd(tip, side, 0.05 * s), 0.03 * s, null, 7);
    else cap(tip, madd(tip, dir, 0.12 * s), 0.02 * s, 0.004, 7);
  }
  return out;
}
export const hand = (rig, right) => rig.J[right ? 12 : 8];
export const headOf = (rig) => rig.J[4];
