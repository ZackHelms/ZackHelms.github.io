// rig.js — the settlers' bodies, built from the vendored zmh-anim kit: the pose builder (anim-rig.js),
// the locomotion (anim-gait.js: swings are events on their own clock that land on a gliding target
// along a sin^2 arc, heights and leans are springs, the facing turns with inertia, the drawn root is
// sprung toward the sim, and the gait plays in motion time), work with hand tools (anim-tooluse.js)
// and the stationary acts (sleep, sit, eat, squat, talk, look, bathe: anim-moves.js). Colony Sim's own
// part is the glue: which act plays what, what a walker stands on (the ground, or a fallen log being
// climbed over: surfaceAt), where a worker stands at the thing worked, the blend, and the carrying arms.
// Pure presentation: it reads a settler and never writes one.
import { heightAt, standAt } from './island-terrain.js';
import { buildPose } from './anim-rig.js';
import { createGait, advanceGait, gaitPose, teleportGait, plantFoot } from './anim-gait.js';
import { ACTS, toolUse } from './anim-tooluse.js';
import { MOVES, SWIM, move, carryArms, setDownArms, passPlace, passPose } from './anim-moves.js';
import { bodyFrames } from './anim-figure.js';
import { handFrameOf } from './anim-shapes.js';
import { BUILDINGS } from './data.js';
import { treePieces, surfaceAt, workGround } from './trees.js';
import { rockBlocks, isLog, isStone, logLen, logR, STONES, sortKeys, PLANK } from './materials.js';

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
// The stationary acts drawn by zmh-anim's moves (anim-moves.js): which move an act plays. A seat that
// is not a log is the bare ground (Colony Sim has no chairs); resting on the ground a settler sits
// legs out or cross-legged, by habit (rig.cross).
function moveOf(rig, act) {
  switch (act) {
    // asleep in a bed (moves v14, the cabin by the pond): sleep-bed, where bed-in left them
    case 'sleep': return rig.bed ? 'sleep-bed' : 'sleep';
    case 'collapsed': case 'squat': case 'talk': case 'look': case 'bathe': return act;
    case 'eat': return rig.seat === 'log' ? 'eat-log' : 'eat-ground';
    case 'sit': return rig.seat === 'log' ? 'sit-log' : rig.cross ? 'sit-cross' : 'sit-ground';
    case 'rope': return rig.seat === 'log' ? 'make-rope' : 'make-rope-ground';
    case 'lash': return 'lash';
    // water (zmh-anim moves v11): a cup to the lips, the hands cupped at the pond's bank, the pot
    // filled at the sea's edge, a cup poured into the cask
    case 'drink': return 'drink';
    case 'drinkw': return 'drink-water';
    case 'fill': return 'fill';
    case 'pour': return 'pour';
    // the shower stalls (moves v13): the valve's lever pushed open (played backwards to shut), and the
    // shower under the rose
    case 'lever': return 'lever';
    case 'shower': return 'shower';
  }
  return null;
}
// The moves that lie or sit on the ground, tipped to the slope along the way the figure faces.
const ON_GROUND = new Set(['sleep', 'collapsed', 'sit-ground', 'eat-ground', 'sit-cross', 'make-rope-ground']);
// A settler's habits, from what they look like (stable for the settler, nothing to do with the world).
function habitOf(look) {
  let h = 2166136261;
  for (const c of JSON.stringify(look || {})) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

// Motion time. The gait runs on its own clock, real seconds x tempo, tempo = min(game speed, 4): at
// 1x-4x a settler plays its natural walk or run faster, feet planted, like sped-up film; above 4x the
// cycle stays at 4x tempo and stance feet are carried along (the sliding cycle); paused, it freezes
// mid-stride. Work poses run on the same tempo (rig.wt: a chop at 4x swings four times as fast, and
// stops when paused; CD, 2026-12-05: speed must reach how fast they work); breathing and the 0.35 s
// blend keep real seconds (rig.t).
// The rig IS the kit's gait (createGait's object) with Colony Sim's fields beside it, so the gait's
// state and read-only fields (feet, py, mdt, epoch, steps, nLift, nEarly, nReach) are the rig's own.
// Its feet stand on surfaceAt (the ground, or a fallen log being climbed over); its lean and the
// feet of the sliding cycle keep the bare heightfield (terrain), so they never see a log as a slope
// or jump onto one.
export function makeRig(st, isl) {
  const s = st.look.height || 1;
  const rig = Object.assign(createGait({ x: st.x, z: st.z, yaw: st.yaw, scale: s, ground: (x, z) => surfaceAt(isl, x, z),
    terrain: (x, z) => heightAt(isl, x, z) }), {
    J: null, Jprev: null, lastMdt: 0, act: null, group: null, snap: null, snapV: null, blendT: 1, blendM: 0, wt: 0, skate: false,
    seed: (st.look.shirt || '').length, vary: habitOf(st.look),
  });
  rig.cross = rig.vary < 0.5;
  rig.J = pose(rig, st, isl);
  return rig;
}

// The one view of a settler that the page and tools/gait.mjs share: the position interpolated between
// the last two sim ticks (prev is the settler's previous-tick point, or the settler itself), the
// settler's NATURAL pace (metres per second at 1x: the gait is chosen from it, never from the
// on-screen speed), the game speed `mult` (the rig's tempo), and the fields the rig reads.
// With sim, a view at work also says whether the hands are bare (a step whose optional tool was
// taken) and what is being worked (anchorOf), so the rig can stand the figure at it.
export function viewOf(s, prev, a, mult, sim) {
  const p = prev || s, x = p.x + (s.x - p.x) * a, z = p.z + (s.z - p.z) * a;
  // the step being worked; or, the tick a step ends and before the next has set the act, the one just
  // done (so its floor, height and water hold to the act's last frame rather than dropping for a tick)
  const T = s.task, st = T && T.steps ? T.steps[T.i] : null, was = T && T.steps && T.i > 0 ? T.steps[T.i - 1] : null;
  const work = st && st.do === 'work' && st.act === s.act ? st : was && was.do === 'work' && was.act === s.act ? was : null;
  return { x, z, yaw: s.yaw, speed: s.speed * 48, mult, act: s.act, look: s.look, carry: s.carry, face: s.face,
    bare: !!(work && !work.tool), anchor: sim && work ? anchorOf(sim, s, work) : null,
    seat: work && work.ground ? 'ground' : work && work.seat ? 'log' : null, pass: passOf(s, prev, a), h: work && work.h != null ? work.h : null, back: !!(work && work.back), floor: work && work.floor != null ? work.floor : null,
    props: !(work && work.props === false), swim: swimOf(s, st), water: work && work.water != null ? work.water : null, bed: work && work.bed ? work.bed : null };
}
// Swimming (brain.js pondSwim): the stroke along a swim step, treading water at a tread step; y is
// the water's surface.
function swimOf(s, st) {
  if (!st) return null;
  if (st.do === 'swim' && s.act === 'swim') return { move: 'swim', y: st.y };
  if (st.do === 'work' && st.swimY != null && s.act === st.act) return { move: 'tread', y: st.swimY };
  return null;
}
// A pass under way (sim.js s.pass), its clock carried between ticks like the position. Before its
// clock reaches 0 the settler is turning on the spot to face it: no pass yet, the gait turns them.
function passOf(s, prev, a) {
  const P = s.pass; if (!P) return null;
  const t0 = prev && prev.pass && prev.pass.name === P.name && prev.pass.t <= P.t ? prev.pass.t : P.t;
  const t = t0 + (P.t - t0) * a;
  return t < 0 ? null : { name: P.name, at: P.at, yaw: P.yaw, t, h: P.h ?? null };
}

// What a tool act works on, for the rig to stand the figure at: the thing's centre (x, z) and how
// far its near side is from that centre toward the worker (r, metres). Only for acts whose thing
// is drawn in the world (a trunk, a rock, a bush, the tool bench); the others carry their own props.
export function anchorOf(sim, s, st) {
  const f = st.face; if (!f) return null;
  // the trunk as the page draws it: the butt of the tree's own skeleton (trees.js)
  if (s.act === 'chop') return { x: f.x, z: f.z, r: f.kind ? treePieces(sim.isl, f).baseDia / 2 : 0.2 };
  if (s.act === 'buck') return { x: f.x, z: f.z, r: 0.08 };    // a log on the ground, the axe swung down onto it
  if (s.act === 'mine' && st.rock != null) {
    const n = rockBlocks(f.s), left = (sim.world && sim.world.rocks[f.id]) ?? n, sc = f.s * Math.cbrt(Math.max(0.15, left / n));
    // the pick lands 0.26 m up (zmh-anim's MINE_S): into the face of a rock taller than that (r
    // between the box's half depth and half width), onto the top of a low one, a third of the way in
    return { x: f.x, z: f.z, r: (1.1 * sc - 0.1 > 0.28 ? 0.7 : 0.3) * sc };
  }
  if (s.act === 'forage') return { x: f.x, z: f.z, r: 0.55 };   // into the outer twigs of a 1.4 m bush
  if (s.act === 'maintain' && f.type === 'toolbench') {
    // at the bench's long side nearer the worker, facing across it, the front edge a hand's breadth
    // in (yaw: the rig faces this way, whatever the sim's facing of the bench's centre)
    const L = sim.lay, d = BUILDINGS.toolbench.size[1], sg = (f.x - s.x) * L.fwd.x + (f.z - s.z) * L.fwd.z >= 0 ? 1 : -1;
    return { x: f.x, z: f.z, r: d / 2 - 0.12, yaw: Math.atan2(sg * L.fwd.z, sg * L.fwd.x) };
  }
  return null;
}

export function updateRig(rig, st, dt, isl) {
  dt = clamp(dt || 0, 0, 0.1);
  // a teleport resets everything
  if (Math.hypot(st.x - rig.x, st.z - rig.z) > 6) teleportGait(rig, st.x, st.z, st.yaw);
  // bucking is the pick's downward swing with the axe in hand (zmh-anim has no buck of its own)
  let act = st.swim ? st.swim.move : st.boat ? st.boat.move : st.pass ? 'pass' : moving(st) ? (st.speed > 2.6 ? 'run' : 'walk') : (st.act === 'walk' || st.act === 'run' || st.act === 'pass' ? 'idle' : st.act || 'idle');
  rig.axeDown = act === 'buck';
  if (act === 'buck') act = 'mine';
  rig.seat = st.seat; rig.moveH = st.h ?? null; rig.water = st.water ?? null; rig.back = !!st.back; rig.floor = st.floor ?? null; rig.bed = st.bed ?? null;
  // a tool act is its own group per tool in hand and load carried: taking the tool away (another
  // settler claimed it) or picking up a load changes the pose, so it blends like a new act
  // setting an armful down is its own group: zmh-anim's setDownArms lowers the body itself, so the
  // drop's crouch does not apply, and the load leaving the arms blends like a new act
  const group = st.swim ? 'swim:' + st.swim.move : st.boat ? 'boat:' + st.boat.move : st.pass ? 'pass:' + st.pass.name : LIE.has(act) ? 'lie' : SIT.has(act) ? 'sit' : ACTS[act] ? act + (ACTS[act].optional && st.bare ? ':bare' : '') + (st.carry ? ':carry' : '') : act === 'drop' && carryStyle(st.carry) === 'arms' ? 'drop:set' : act;
  if (rig.act !== null && group !== rig.group) {
    // blend from the last drawn pose, carried on at its own velocity (a frozen snapshot is a snap)
    rig.snap = rig.J.map((p) => V(p.x, p.y, p.z)); rig.snapHands = rig.J.hands || null; rig.handQ = {};
    rig.snapV = rig.Jprev && rig.lastMdt > 1e-6 ? rig.J.map((p, i) => mul(sub(p, rig.Jprev[i]), 1 / rig.lastMdt)) : null;
    rig.blendT = 0; rig.blendM = 0; rig.epoch++;
  }
  if (act !== rig.act) { rig.workYaw = rig.yaw; rig.actWt = rig.wt; }  // the way it faced, and the work clock, as the act began
  rig.act = act; rig.group = group;
  // a worker standing on the thing it works (a bush, the bench) keeps the way it walked in, rather
  // than the sim's facing of a point under its own feet
  if (st.anchor && st.anchor.yaw != null) st = { ...st, yaw: st.anchor.yaw };
  else if (st.anchor && Math.hypot(st.anchor.x - st.x, st.anchor.z - st.z) < 0.3) st = { ...st, yaw: rig.workYaw };
  // the gait's mode: a walk or a run moves; a body the kit poses whole (a move, or tool work with the
  // arms free) is held, its feet planted where that pose puts them (toolPose, movePose); anything
  // else stands, taking settle steps, crouched for its work. advanceGait plays the frame in substeps
  // toward the sim point interpolated across it; the pose is built once, after the last.
  const mode = st.boat || st.swim ? 'held' : LOCO.has(act) ? 'move' : st.pass || moveOf(rig, act) || (ACTS[act] && !st.carry) ? 'held' : 'stand';
  const { mdt, slide } = advanceGait(rig, dt, st.mult, { tx: st.x, tz: st.z, pace: st.speed || 0, heading: st.yaw, mode, pelvisDrop: CROUCH[group] || 0 });
  rig.skate = slide;                                                   // read-only annotation: the sliding cycle
  rig.wt += mdt; rig.swimDt = mdt;                                     // work time: swings, stirring, eating at the gait's tempo, still when paused
  let J = pose(rig, st, isl);
  if (rig.blendT < 1 && rig.snap) {
    rig.blendT = Math.min(1, rig.blendT + dt / 0.35); rig.blendM += mdt;
    const k = smooth(rig.blendT), ex = 0.12 * (1 - Math.exp(-rig.blendM / 0.12));
    const S = rig.snapV ? rig.snap.map((p, i) => madd(p, rig.snapV[i], ex)) : rig.snap, T = J;
    J = T.map((p, i) => lerpV(S[i], p, k));
    const hands = blendHands(rig, rig.snapHands, S, T, J, k);
    if (hands) J.hands = hands;
    // a tool picked up rides the hand nearest its handle while the arms blend to their grips
    const F = rig.work && rig.work.frame;
    if (F) {
      const hi = rig.work.hand, d = sub(J[hi], T[hi]);
      rig.work.frame = { ...F, o: [F.o[0] + d.x, F.o[1] + d.y, F.o[2] + d.z] };
    }
  }
  if (mdt > 0) { rig.Jprev = rig.J; rig.lastMdt = mdt; }
  rig.J = J;
}
const moving = (st) => st.speed > 0.15;

// The hands across a blend: each side set at either end (J.hands) turns from one end's hand to the
// other's - direction, thumb, curl, grip - and its hand point is put back on that direction. A side
// with no hand at one end uses the hand that end's arm gives it (open, its natural roll). The turn
// is a slerp of the two hand frames, the far end's sign kept from frame to frame (rig.handQ) so the
// path never swaps ways as the target moves; a lerp of the points, or of the thumbs, passes through
// zero when the ends are far apart and flips the hand mid-blend.
function blendHands(rig, A, S, T, J, k) {
  let out = null, chS = null, chT = null;
  for (const [key, sg, wi, hi] of [['L', -1, 7, 8], ['R', 1, 11, 12]]) {
    const a = A && A[key], b = T.hands && T.hands[key];
    if (!a && !b) continue;
    const ta = a ? a.thumb : handFrameOf(S, sg, (chS = chS || bodyFrames(S).chest.r)).f;
    const tb = b ? b.thumb : handFrameOf(T, sg, (chT = chT || bodyFrames(T).chest.r)).f;
    const va = sub(S[hi], S[wi]), vb = sub(T[hi], T[wi]);
    // quatOf's sign depends on which branch it takes, so both ends keep theirs from frame to frame
    let qa = quatOf(norm(va), ta), qb = quatOf(norm(vb), tb);
    const was = rig.handQ && rig.handQ[key];
    if (was && qdot(qa, was[0]) < 0) qa = qa.map((x) => -x);
    if (was ? qdot(qb, was[1]) < 0 : qdot(qb, qa) < 0) qb = qb.map((x) => -x);
    if (rig.handQ) rig.handQ[key] = [qa, qb];
    const { dir, thumb } = frameOfQuat(slerp(qa, qb, k));
    J[hi] = madd(J[wi], dir, lerp(vlen(va), vlen(vb), k));
    (out = out || {})[key] = { dir, thumb, curl: lerp(a ? a.curl : 0, b ? b.curl : 0, k), grip: (b || a).grip };
  }
  return out && { L: out.L || null, R: out.R || null };
}
// A hand frame (columns thumb, dir, thumb x dir) as a unit quaternion [x, y, z, w], and back.
function quatOf(dir, thumb) {
  const X = norm(madd(thumb, dir, -dot(thumb, dir))), Y = dir, Z = cross(X, Y);
  const m00 = X.x, m11 = Y.y, m22 = Z.z, tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const r = Math.sqrt(1 + tr) * 2; q = [(Y.z - Z.y) / r, (Z.x - X.z) / r, (X.y - Y.x) / r, 0.25 * r]; }
  else if (m00 > m11 && m00 > m22) { const r = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [0.25 * r, (Y.x + X.y) / r, (Z.x + X.z) / r, (Y.z - Z.y) / r]; }
  else if (m11 > m22) { const r = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(Y.x + X.y) / r, 0.25 * r, (Z.y + Y.z) / r, (Z.x - X.z) / r]; }
  else { const r = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(Z.x + X.z) / r, (Z.y + Y.z) / r, 0.25 * r, (X.y - Y.x) / r]; }
  return q;
}
const qdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
function slerp(a, b, k) {
  const c = Math.min(1, qdot(a, b));
  if (c > 0.9995) { const q = a.map((x, i) => x + (b[i] - x) * k), l = Math.hypot(...q); return q.map((x) => x / l); }
  const th = Math.acos(c), s = Math.sin(th), wa = Math.sin((1 - k) * th) / s, wb = Math.sin(k * th) / s;
  return a.map((x, i) => x * wa + b[i] * wb);
}
function frameOfQuat([x, y, z, w]) {
  return { thumb: V(1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)), dir: V(2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)) };
}

function pose(rig, st, isl) {
  const s = rig.s, yaw = rig.yaw, t = rig.t;
  const fw = V(Math.cos(yaw), 0, Math.sin(yaw)), rt = V(-Math.sin(yaw), 0, Math.cos(yaw));
  const g0 = standAt(isl, rig.x, rig.z);   // the ground, or a ledge's top
  const act = rig.act;
  const P = { f: fw, u: UP, softIK: true, sagPoles: true, breath: Math.sin(t * 1.6) * 0.004 * s };
  rig.work = null;
  if (st.boat) return boatRig(rig, st.boat);
  if (st.swim) return swimRig(rig, st);
  if (st.pass) return passRig(rig, st.pass);
  if (ACTS[act] && !st.carry) return toolPose(rig, st, isl, fw, rt);

  const mv = moveOf(rig, act);
  if (mv) return movePose(rig, isl, fw, rt, mv);

  if (LOCO.has(act)) {
    // walking and running: the gait's feet, pelvis, lean, sway, arm swing and twist
    gaitPose(rig, P, { mode: 'move', slide: rig.skate });
    if (st.carry) carryHands(rig, P, fw, rt, st.carry);
  } else {
    // standing still: the gait's feet (settle steps) and its sprung pelvis, then the work's arms
    gaitPose(rig, P, { mode: 'stand' });
    P.armL = { sw: 0.06, reach: 0.52 * s, out: 0.07 * s }; P.armR = { sw: 0.06, reach: 0.52 * s, out: 0.07 * s };
    workPose(rig, st, isl, P, fw, rt, g0);
  }
  return buildPose(s, P);
}

// Work with hand tools: zmh-anim's tool use (anim-tooluse.js), whose figure stands at the origin
// facing +x with its right +z, carried into the world on the rig's root and facing. Where the view
// names the thing worked (anchor), the figure is slid so the act's target lands on its near side -
// presentation only, and not at all when the worker is clearly elsewhere (more than 1.6 m beyond
// the thing's near side: a step that has not reached it, or a thing gone).
// The ground is the ground under that root (the act's feet stand on a flat floor). The tool, its
// frame and the act's loose items go on rig.work for the renderer; the drawn ankles become the
// feet's plants, so walking off starts from where the feet are.
function toolPose(rig, st, isl, fw, rt) {
  const s = rig.s, act = rig.act, A = ACTS[act], bare = !!(A.optional && st.bare);
  const r = toolUse(act, rig.wt + rig.seed * 0.07 * A.period, s, { bare });
  let ox = rig.x, oz = rig.z, slid = 0;
  const an = st.anchor;
  if (an) {
    const T = A.target, tx = rig.x + (fw.x * T.x + rt.x * T.z) * s, tz = rig.z + (fw.z * T.x + rt.z * T.z) * s;
    const dx = an.x - fw.x * an.r - tx, dz = an.z - fw.z * an.r - tz;
    if (Math.hypot(an.x - rig.x, an.z - rig.z) < an.r + 1.6) { ox += dx; oz += dz; slid = Math.hypot(dx, dz); }
  }
  const g = workGround(isl, ox, oz);   // a pier's deck where the work is on one
  const W = (p) => V(ox + fw.x * p.x + rt.x * p.z, g + p.y, oz + fw.z * p.x + rt.z * p.z);
  const Wd = (d) => V(fw.x * d.x + rt.x * d.z, d.y, fw.z * d.x + rt.z * d.z);
  const Wa = (a) => { const q = W(V(a[0], a[1], a[2])); return [q.x, q.y, q.z]; };
  const Wda = (a) => { const q = Wd(V(a[0], a[1], a[2])); return [q.x, q.y, q.z]; };
  const frameW = (F) => ({ o: Wa(F.o), x: Wda(F.x), y: Wda(F.y), z: Wda(F.z) });
  const J = r.J.map(W);
  if (r.J.hands) { const h = (x) => x && { ...x, dir: Wd(x.dir), thumb: Wd(x.thumb) }; J.hands = { L: h(r.J.hands.L), R: h(r.J.hands.R) }; }
  const items = (r.items || []).map((it) => {
    const o = { ...it };
    for (const k of ['c', 'p', 'a', 'b']) if (it[k]) o[k] = W(it[k]);
    if (it.y != null) o.y = it.y + g;
    if (it.frame) o.frame = frameW(it.frame);
    return o;
  });
  const frame = r.frame && frameW(r.frame);
  // the hand nearest the handle's butt carries the tool while a blend is under way
  const hand = frame ? (Math.hypot(J[8].x - frame.o[0], J[8].y - frame.o[1], J[8].z - frame.o[2]) < Math.hypot(J[12].x - frame.o[0], J[12].y - frame.o[1], J[12].z - frame.o[2]) ? 8 : 12) : 12;
  rig.work = { act, tool: rig.axeDown && r.tool ? 'axe' : r.tool, frame, items, o: V(ox, g, oz), yaw: rig.yaw, bare, slid, hand, props: st.props !== false };
  for (let i = 0; i < 2; i++) plantFoot(rig, i, J[i ? 19 : 15], rig.yaw);
  rig.py = J[0].y; rig.pyV = 0;
  return J;
}

// The stationary acts: zmh-anim's moves (anim-moves.js), whose figure stands at the origin facing +x
// with its right +z on a flat floor at y = 0, carried into the world on the rig's root and facing, the
// floor the ground under the root. A move that lies or sits on the ground is laid on the ground's
// plane there (groundFrame: tipped forward and rolled sideways, a rotation about the root), so a
// sleeper's head and both feet rest on a slope. Each settler plays its cycle from its own phase (rig.vary), in
// work time. The drawn ankles become the feet's plants, so walking off starts from where they are.
// A pass (zmh-anim's passPose at the crossing the sim placed): the whole body from the kit, the feet
// written back as the gait's plants and the body's place and facing following the pelvis, so the walk
// goes on from where the pass leaves the figure. What is carried is drawn at the hands as ever.
function passRig(rig, P) {
  const place = passPlace(P.name, P.at, P.yaw, rig.s, P.h ?? null), R = passPose(place, P.t, rig.s), J = R.J;
  // (the bed's passes keep the root where the settler stands in the aisle: the body goes into the bed
  // beside it, and sleep-bed is posed from there, so a root that followed the pelvis would glide back)
  // (and so do the window's, zmh-anim's shutter-open and -shut: up onto the bed under the window and back to the aisle)
  const still = MOVES[P.name].bed || MOVES[P.name].window;
  rig.yaw = P.yaw; rig.x = still ? P.at.x : J[0].x; rig.z = still ? P.at.z : J[0].z;
  // what the pass holds (fill-tub's bucket: zmh-anim's items, in the world), for render.js
  if (R.items && R.items.length) rig.work = { act: 'pass', tool: null, frame: null, items: R.items, o: V(J[0].x, P.at.y, J[0].z), yaw: P.yaw, props: false };
  for (let i = 0; i < 2; i++) plantFoot(rig, i, J[i ? 19 : 15], rig.yaw);
  rig.py = J[0].y; rig.pyV = 0;
  return J;
}
// In the rowboat (boat.js): zmh-anim's `row` or `sit-boat`, its floor the boat's floor under the seat
// (B.o) and its +x the way the figure faces (B.yaw). The rower's stroke runs on the boat's own clock
// (B.t: the distance rowed, so the oars bite as fast as the boat goes, and backwards when it backs
// off); a passenger sits on the settler's own phase in work time.
function boatRig(rig, B) {
  const name = B.move, r = move(name, B.t != null ? B.t : rig.wt + rig.vary * MOVES[name].period, rig.s);
  const c = Math.cos(B.yaw), sn = Math.sin(B.yaw);
  const Wd = (d) => V(c * d.x - sn * d.z, d.y, sn * d.x + c * d.z);
  const J = r.J.map((p) => { const q = Wd(p); return V(B.o[0] + q.x, B.o[1] + q.y, B.o[2] + q.z); });
  if (r.J.hands) { const h = (x) => x && { ...x, dir: Wd(x.dir), thumb: Wd(x.thumb) }; J.hands = { L: h(r.J.hands.L), R: h(r.J.hands.R) }; }
  rig.yaw = B.yaw; rig.x = B.o[0]; rig.z = B.o[2];
  for (let i = 0; i < 2; i++) plantFoot(rig, i, J[i ? 19 : 15], rig.yaw);
  rig.py = J[0].y; rig.pyV = 0;
  return J;
}
// Swimming and treading water (zmh-anim's swim and tread, moves v10, posed about the surface with the
// floor SWIM.water under it): the floor put SWIM.water at the figure's scale under the pond's surface,
// at the sim's point. The stroke is in place (the sim moves the swimmer at SWIM.speed) from phase 0 as
// it begins, where the push-off ends; the facing turns toward the sim's at most 1.2 rad a second, so
// the lap's corners round off.
function swimRig(rig, st) {
  const name = st.swim.move, s = rig.s, r = move(name, Math.max(0, rig.wt - rig.actWt), s);
  const d = Math.atan2(Math.sin(st.yaw - rig.yaw), Math.cos(st.yaw - rig.yaw));
  rig.yaw += clamp(d, -1.2 * rig.swimDt, 1.2 * rig.swimDt);
  const c = Math.cos(rig.yaw), sn = Math.sin(rig.yaw), y0 = st.swim.y - SWIM.water * s;
  const Wd = (v) => V(c * v.x - sn * v.z, v.y, sn * v.x + c * v.z);
  const J = r.J.map((p) => { const q = Wd(p); return V(st.x + q.x, y0 + q.y, st.z + q.z); });
  if (r.J.hands) { const h = (x) => x && { ...x, dir: Wd(x.dir), thumb: Wd(x.thumb) }; J.hands = { L: h(r.J.hands.L), R: h(r.J.hands.R) }; }
  rig.x = st.x; rig.z = st.z;
  for (let i = 0; i < 2; i++) plantFoot(rig, i, J[i ? 19 : 15], rig.yaw);
  rig.py = J[0].y; rig.pyV = 0;
  return J;
}
function movePose(rig, isl, fw, rt, name) {
  const s = rig.s, M = MOVES[name];
  // a move made for a height (lash: the joint's, in metres) is given it in the figure's own units
  // (a move made for a figure 1 tall and scaled by s), held inside the heights it is made for. A wash
  // (zmh-anim's bathe, moves v9) is made for the water's depth: the sea's surface (y = 0) over the
  // ground the figure stands on (or the pond's, rig.water, for a wash standing in it: brain.js
  // pondSwim), so a bather off the pier's ladder washes at the surface there. On
  // dry ground (the pond's bank, a beach with no water deep enough) that is below the fit, and the
  // wash is version 2's, made for 0.55 m
  // (on a floor of its own where the step gives one: a shower stall's slabs)
  const ox = rig.x, oz = rig.z, g = rig.floor ?? standAt(isl, ox, oz);
  // the moves at the water's edge (moves v11) are made for its level against the feet the same way
  const want = name === 'bathe' || MOVES[name].edge ? (rig.water ?? 0) - g : rig.moveH;
  // (a bed's moves are made for the bed's height and side, in the figure's units: the work step's bed)
  const h = M.bed ? rig.bed : M.at ? clamp(want != null ? want / s : (M.at[0] + M.at[1]) / 2, M.at[0], M.at[1]) : undefined;
  // a move played once through (zmh-anim's `once`: the lever) runs from the act's start and holds at its
  // end, backwards for a step that undoes it (the lever pulled shut); a cycle from the settler's own phase
  const t = M.once ? (rig.back ? M.period - clamp(rig.wt - rig.actWt, 0, M.period) : clamp(rig.wt - rig.actWt, 0, M.period)) : rig.wt + rig.vary * M.period;
  const r = move(name, t, s, h);
  const [F, U, Rt] = ON_GROUND.has(name) ? groundFrame(isl, ox, oz, rig.yaw, s) : [fw, UP, rt];
  const Wd = (d) => V(F.x * d.x + U.x * d.y + Rt.x * d.z, F.y * d.x + U.y * d.y + Rt.y * d.z, F.z * d.x + U.z * d.y + Rt.z * d.z);
  const W = (p) => { const q = Wd(p); return V(ox + q.x, g + q.y, oz + q.z); };
  const J = r.J.map(W);
  if (r.J.hands) { const h = (x) => x && { ...x, dir: Wd(x.dir), thumb: Wd(x.thumb) }; J.hands = { L: h(r.J.hands.L), R: h(r.J.hands.R) }; }
  // what the move holds (a cup, a vessel: zmh-anim's items, `at` and its axis `up`; the shower's lever,
  // its `pivot` and `grip`), for render.js: whichever points an item has, into the world
  const itemW = (it) => { const o = { ...it }; for (const k of ['at', 'pivot', 'grip']) if (o[k]) o[k] = W(o[k]); if (o.up) o.up = Wd(o.up); return o; };
  if (r.items && r.items.length) rig.work = { act: rig.act, tool: null, frame: null, items: r.items.map(itemW), o: V(ox, g, oz), yaw: rig.yaw, props: false };
  for (let i = 0; i < 2; i++) plantFoot(rig, i, J[i ? 19 : 15], rig.yaw);
  rig.py = J[0].y; rig.pyV = 0;
  return J;
}

// The ground's plane under a figure at (x, z) facing yaw, as a rotated figure frame [forward, up,
// right]: the slopes along the facing and across it measured over a body's length (0.8 m) and width
// (0.3 m) either side, each held to 0.6 (31 degrees). Exported for the tests.
export function groundFrame(isl, x, z, yaw, s = 1) {
  const fw = V(Math.cos(yaw), 0, Math.sin(yaw)), rt = V(-fw.z, 0, fw.x), d = 0.8 * s, e = 0.3 * s;
  const kf = clamp((heightAt(isl, x + fw.x * d, z + fw.z * d) - heightAt(isl, x - fw.x * d, z - fw.z * d)) / (2 * d), -0.6, 0.6);
  const kr = clamp((heightAt(isl, x + rt.x * e, z + rt.z * e) - heightAt(isl, x - rt.x * e, z - rt.z * e)) / (2 * e), -0.6, 0.6);
  const F = norm(V(fw.x, kf, fw.z)), U = norm(cross(V(rt.x, kr, rt.z), F));
  return [F, U, cross(F, U)];
}

// The fixed props of an act the world has nothing for (zmh-anim's library set dressing, as boxes in
// the figure frame: [x0, x1, y0, y1, z0, z1, colour]): a board on trestles to nail, a log seat and
// a chopping board by the fire.
const BOARD_C = [0.72, 0.6, 0.42], TRESTLE_C = [0.5, 0.4, 0.28], BARK_C = [0.42, 0.33, 0.25];
const PROPS = {
  build: [[0.3, 0.72, 0.775, 0.8, -0.55, 0.45, BOARD_C], [0.36, 0.66, 0, 0.775, -0.45, -0.4, TRESTLE_C], [0.36, 0.66, 0, 0.775, 0.3, 0.35, TRESTLE_C]],
  // the board being ripped on its sawhorses, and the one being planed on the tool bench (the bench is
  // the camp's own, to the figure's right: brain.js stands them there); zmh-anim's tool-use props
  rip: [[0.3, 1.9, 0.57, 0.62, 0.05, 0.3, BOARD_C], [1.0, 1.05, 0, 0.57, 0, 0.35, TRESTLE_C], [1.6, 1.65, 0, 0.57, 0, 0.35, TRESTLE_C]],
  plane: [[-0.1, 1.0, 0.82, 0.86, 0.18, 0.32, BOARD_C]],
  cook: [[-0.25, 0.15, 0.02, 0.42, -0.4, 0.4, BARK_C], [0.22, 0.5, 0.57, 0.59, -0.16, 0.16, [0.74, 0.62, 0.45]]],
};
// The props and loose items of a rig at work, as boxes for render.js: [x, y, z, sx, sy, sz, yaw, colour, pitch]
// (x, y, z the bottom centre). Stones, the stick a snare is set with; a nail is too small to see.
export function workBoxes(rig) {
  const w = rig.work, out = [];
  if (!w) return out;
  const fw = V(Math.cos(w.yaw), 0, Math.sin(w.yaw)), rt = V(-fw.z, 0, fw.x), s = rig.s;
  for (const [x0, x1, y0, y1, z0, z1, c] of (w.props ? PROPS[w.act] : null) || []) {
    const cx = (x0 + x1) / 2 * s, cz = (z0 + z1) / 2 * s;
    out.push([w.o.x + fw.x * cx + rt.x * cz, w.o.y + y0 * s, w.o.z + fw.z * cx + rt.z * cz, (x1 - x0) * s, (y1 - y0) * s, (z1 - z0) * s, w.yaw, c, 0]);
  }
  for (const it of w.items) {
    if (it.kind === 'stone') out.push([it.c.x, it.c.y - it.r, it.c.z, it.r * 2.3, it.r * 2, it.r * 1.9, w.yaw, [0.52, 0.5, 0.47], 0]);
    else if (it.kind === 'stick') {
      const d = sub(it.b, it.a), L = vlen(d), m = lerpV(it.a, it.b, 0.5);
      out.push([m.x, m.y - it.r, m.z, L, it.r * 2, it.r * 2, Math.atan2(d.z, d.x), [0.6, 0.5, 0.33], Math.asin(clamp(d.y / (L || 1), -1, 1))]);
    }
  }
  return out;
}
// The hand tools of a rig at work, for render.js: [{ tool, frame }] in world space - the one in hand
// and any lying on the bench.
export function workTools(rig) {
  const w = rig.work, out = [];
  if (!w) return out;
  if (w.tool) out.push({ tool: w.tool, frame: w.frame });
  for (const it of w.items) if (it.kind === 'tool') out.push({ tool: it.tool, frame: it.frame });
  return out;
}

function workPose(rig, st, isl, P, fw, rt, g0) {
  const s = rig.s, t = rig.wt, act = rig.act, pel = P.pelvis;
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
    case 'drop':
      if (carryStyle(st.carry) === 'arms') {
        // an armful set down in front (zmh-anim setDownArms): down over about 0.8 s of work time, then held
        // there until the sim takes the load (a drop lasts a game minute, 1.25 s at 1x)
        setDownArms(P, smooth(clamp(((rig.wt - (rig.actWt || 0)) / 0.8), 0, 1)), { fw, rt, s, foot: V(rig.x, g0, rig.z) });
        return;
      }
    // falls through: a drop with nothing in the arms (picking up the pieces) or a load the arms do not hold
    case 'pick': case 'forage': case 'trap': case 'cook': {
      const k = Math.sin(t * (act === 'cook' ? 2.4 : 3.4));
      P.gripR = front(0.5 + 0.05 * k, act === 'cook' ? 0.42 : 0.12 + 0.06 * Math.max(0, k), 0.12); P.gripL = front(0.48, act === 'cook' ? 0.4 : 0.14, -0.14);
      P.wL = 0.9; P.wR = 1; P.lean = 0.55; P.kneePole = norm(add(fw, mul(UP, 0.3))); P.headPitch = 0.3;
      break;
    }
    case 'fish': {
      const ph = frac(t / 4), k = ph > 0.8 ? smooth((ph - 0.8) / 0.1) * (1 - smooth((ph - 0.9) / 0.1)) : 0;
      P.gripR = lerpV(front(0.15, 1.75, 0.18), front(0.7, 1.0, 0.1), k); P.gripL = front(0.4, 1.2, -0.05); P.wL = 0.8; P.wR = 1; P.lean = 0.15 + 0.3 * k; P.headPitch = 0.35;
      break;
    }
    default: {
      const k = Math.sin(t * 0.35 + rig.seed);
      P.sideLean = 0.02 * k;
    }
  }
  if (st.carry) carryHands(rig, P, fw, rt, st.carry);
}
// The carry's arms are zmh-anim's (carryArms): a log on the shoulder, an armful or a stone in front, a
// log too heavy to lift dragged behind by the right hand. This glue (carryHands) is only which carry a
// load is (carryStyle) and where the shoulder pile lies (carryLayout), so the hand rests on its top.
function carryHands(rig, P, fw, rt, c) {
  const style = carryStyle(c);
  if (style === 'none') return;
  const load = style === 'shoulder' ? { f: 0.12, r: 0.03, top: Math.min(0.12, carryLayout(c).reduce((a, it) => Math.max(a, it.u), 0)) } : undefined;
  carryArms(P, style, { fw, rt, s: rig.s, load });
}

// What a settler carries, laid out in the body's own frame (CD, 2026-12-06: logs were drawn through the
// chest). f forward, r right, u up, in metres at s = 1 from the anchor: 'sh' is the right shoulder joint,
// 'arms' the point between the hands. A log 4 ft or longer rides on the right shoulder along the way
// walked, the right hand on it; shorter logs, sticks and stone are held across the forearms in front of
// the chest. A log's u is its centre, a stone's its base. Each item's mesh variant (v) is its place in
// the load, never a hash of where it is in the world, so a carried thing cannot change shape as it moves
// (it did: the old variant came from the world position and changed ~11 times a second at a walk).
export const SHOULDER_LEN = 1.0;
// Where the hands go for each carry is zmh-anim's (anim-moves.js carryArms); the items are laid out
// from the joints the pose put there (render.js).
export function carryStyle(c) {
  // buckets by their bails, one in each hand (or one in the right): zmh-anim's bucket carry, moves v12
  if (c && c.buckets) return c.buckets.length > 1 ? 'buckets' : 'bucket';
  if (!c || !c.load) return 'none';
  if (c.drag) return 'drag';
  // rope alone is a coil over the shoulder (not drawn): the arms swing free
  if (Object.keys(c.load).every((k) => k === 'rope')) return 'none';
  return Object.keys(c.load).some((k) => c.load[k] > 0 && (k === 'plank' || (isLog(k) && logLen(k) > SHOULDER_LEN))) ? 'shoulder' : 'arms';
}
export function carryLayout(c) {
  const out = [], style = carryStyle(c);
  if (style !== 'shoulder' && style !== 'arms') return out;
  const keys = sortKeys(Object.keys(c.load).filter((k) => c.load[k] > 0));
  let v = 0, shU = 0.07, armU = 0.04, stoneU = 0;
  for (const k of keys) {
    const n = Math.min(c.load[k], 12);
    if (k === 'rope') continue;
    if (k === 'plank') {
      // planks flat on the shoulder, along the way walked, one on another
      const T = PLANK.thickness;
      for (let i = 0; i < n; i++) out.push({ k, v: v++, at: 'sh', f: 0.1, r: 0.04, u: shU + T * (i + 0.5), yaw: 0 });
      shU += n * T;
      continue;
    }
    if (isStone(k)) {
      // stone on the forearms (or, with a log on the shoulder, in the left hand by the hip)
      const [a, h] = STONES[k].size, cols = Math.max(1, Math.floor(0.3 / (a + 0.01)));
      for (let i = 0; i < n; i++) {
        const col = i % cols, row = Math.floor(i / cols), r = (col - (cols - 1) / 2) * (a + 0.01);
        if (style === 'shoulder') out.push({ k, stone: true, v: v++, at: 'handL', f: 0.02, r: 0, u: -h - 0.02 - row * (h + 0.005), yaw: 0 });
        else out.push({ k, stone: true, v: v++, at: 'arms', f: 0.02, r, u: armU + stoneU + row * (h + 0.005), yaw: 0 });
      }
      if (style !== 'shoulder') armU += Math.ceil(n / cols) * (h + 0.005);
      continue;
    }
    const rr = logR(k);
    if (style === 'shoulder') {
      // a small pile on the shoulder: as many across as fit in 15 cm, rows up from the shoulder, its
      // inside edge clear of the neck
      const cols = Math.max(1, Math.floor(0.15 / (2 * rr)));
      for (let i = 0; i < n; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        out.push({ k, v: v++, at: 'sh', f: 0.12, r: (col - (cols - 1) / 2) * 2 * rr + 0.03, u: shU + rr + row * 2 * rr * 0.87, yaw: 0 });
      }
      shU += Math.ceil(n / cols) * 2 * rr * 0.87;
    } else {
      // across the forearms, perpendicular to the way walked: as many deep as fit in 24 cm, then up
      const cols = Math.max(1, Math.floor(0.24 / (2 * rr)));
      for (let i = 0; i < n; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        out.push({ k, v: v++, at: 'arms', f: -0.1 + rr + col * 2 * rr, r: 0, u: armU + rr + row * 2 * rr * 0.87, yaw: Math.PI / 2 });
      }
      armU += Math.ceil(n / cols) * 2 * rr * 0.87;
    }
  }
  return out;
}

/* ------------------------------ flesh ------------------------------ */
// Capsules: [ax,ay,az, bx,by,bz, r0,r1, colour] with colour 0 skin, 1 shirt, 2 pants,
// 3 boots, 4 hair, 5 hat. The tools are zmh-3d meshes now (workTools), not capsules.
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
  return out;
}
export const hand = (rig, right) => rig.J[right ? 12 : 8];
export const headOf = (rig) => rig.J[4];
