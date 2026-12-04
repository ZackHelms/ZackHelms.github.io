#!/usr/bin/env node
// Colony Sim — the gait harness: how the settlers' bodies move, measured on the real simulation.
//   node games/colony-sim/tools/gait.mjs --seed 1 --mult 1 --secs 180      one JSON line of metrics
//   node games/colony-sim/tools/gait.mjs --seed 1 --mult 1 --trace <settler> <from> <to>
//        a per-frame table for diagnosing (--trace takes frame numbers at 60 Hz; <settler> is an
//        index 0-3 or a name; the table is a tool, not a gate)
//
// It mirrors src/main.js's frame loop at 60 Hz: the accumulator that steps the sim (TICK at 48x the
// game speed), the night skip, G.prev, viewOf(), and updateRig() with dt = 1/60. Snaps are counted
// with the vendored zmh-anim kit's counter (tools/anim-snaps.mjs); the thresholds assume 60 Hz and
// about 1 m of leg, which is what this runs at.
//
// measureGait({ seed, mult, secs }) returns
//   per1000, legsPer1000, max   snap impulses per 1000 settler-frames over MOVEMENT frames (a rig
//                               act group of walk, run or idle, blend frames into those included),
//                               the legs' share, and the worst second difference (m/frame^2);
//                               history is keyed act + ':' + epoch, so a deliberate discontinuity
//                               (a group change, a teleport) is never counted
//   allPer1000                  the same count over every frame
//   stepLen, cadence            over walk frames at a natural pace of 1.2-2.0 m/s: the metres the drawn
//                               root (the pelvis) covered per swing started, and strides (two swings)
//                               per motion-second
//   walkerRunFrames             frames a walker (natural pace 0.15-2.6 m/s) plays the run cycle
//   slideCmPerS                 mean xz speed (cm per motion-second) of a planted, heel-down ankle
//   slideModeFrames             frames in the sliding (skate) cycle
//   yawAccMax                   max |change of the rig's yaw rate| per motion-second (rad/s^2)
//   ms                          mean wall milliseconds a frame spends in its updateRig calls
// plus the counts behind them (moveFrames, walkFrames, ...) and `problems`: a list of reasons a
// number cannot be trusted (NaN, no walk frames, no planted samples). A caller must fail on a
// non-empty list; nothing is ever reported as a silent 0.
//
// Motion time: the rig plays its gait at tempo min(game speed, 4) and publishes rig.mdt, the motion
// seconds it advanced this frame; the harness reads it (else dt). "Natural pace" is the settler's
// sim speed x 48, its pace at 1x, which is also what viewOf() hands the rig as view.speed.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createSim, step, TICK } from '../src/sim.js';
import { makeRig, updateRig, viewOf } from '../src/rig.js';
import { JOINTS } from '../src/anim-rig.js';
import { createSnapCounter } from './anim-snaps.mjs';

const DT = 1 / 60;
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const MOVE = new Set(['walk', 'run', 'idle']);
const HEEL_DOWN = 0.003;   // m of heel lift under which a planted foot counts as heel-down

// The leg joints, found by name so a change of the kit's order cannot silently move them.
const LEGS = JOINTS.map((n, i) => (/^(hip|knee|ankle|toe)[LR]$/.test(n) ? i : -1)).filter((i) => i >= 0);
if (LEGS.join() !== '13,14,15,16,17,18,19,20') throw new Error('the kit\'s leg joints are not 13-20: ' + LEGS.join());
const ANKLE = [15, 19];

// The shared loop. onFrame({ frame, sim, rigs, views, mult }) runs after every frame's updateRig calls.
function drive({ seed, mult, secs, nightSkip = true, onFrame }) {
  const sim = createSim(seed);
  let prev = sim.settlers.map((s) => ({ x: s.x, z: s.z }));
  const views = sim.settlers.map((s, i) => viewOf(s, prev[i] || s, 1, 1, sim));
  const rigs = sim.settlers.map((s, i) => makeRig(views[i], sim.isl));
  let acc = 0, wall = 0;
  const frames = Math.round(secs * 60);
  for (let frame = 0; frame < frames; frame++) {
    let m = mult;
    if (nightSkip && m > 0 && m < 16 && sim.settlers.every((s) => s.act === 'sleep' || s.act === 'collapsed')) m = 16;
    acc += DT * 48 * m;
    let n = 0;
    while (acc >= TICK && n < 400) {
      if (acc < 2 * TICK) prev = sim.settlers.map((s) => ({ x: s.x, z: s.z }));
      step(sim); acc -= TICK; n++;
    }
    if (n >= 400) { acc = 0; prev = sim.settlers.map((s) => ({ x: s.x, z: s.z })); }
    const a = Math.min(1, acc / TICK);
    const t0 = performance.now();
    sim.settlers.forEach((s, i) => { views[i] = viewOf(s, prev[i] || s, a, m, sim); updateRig(rigs[i], views[i], DT, sim.isl); });
    wall += performance.now() - t0;
    if (onFrame) onFrame({ frame, sim, rigs, views, mult: m });
  }
  return { sim, rigs, wallMs: wall, frames };
}

export function measureGait({ seed = 1, mult = 1, secs = 180, nightSkip = true } = {}) {
  const move = createSnapCounter({ legs: LEGS }), all = createSnapCounter({ legs: LEGS });
  const last = [];   // per settler: the previous frame's record
  let moveFrames = 0, walkFrames = 0, nan = 0, walkerRun = 0, slideMode = 0, yawAccMax = 0;
  let dist = 0, swings = 0, mTime = 0, slideSum = 0, slideN = 0, gaitFrames = 0;
  const res = drive({
    seed, mult, secs, nightSkip,
    onFrame({ rigs, sim }) {
      rigs.forEach((rig, i) => {
        const key = rig.act + ':' + rig.epoch, group = rig.group, J = rig.J.slice(0, 21);
        if (!J.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) { nan++; return; }
        all.push(i, key, J);
        const isMove = MOVE.has(group);
        if (isMove) { move.push(i, key, J); moveFrames++; }
        const pace = sim.settlers[i].speed * 48, mdt = Number.isFinite(rig.mdt) ? rig.mdt : DT;
        if (rig.act === 'run' && pace > 0.15 && pace <= 2.6) walkerRun++;
        if (rig.skate) slideMode++;
        const L = last[i], same = L && L.epoch === rig.epoch && L.act === rig.act;
        const rate = L ? wrapA(rig.yaw - L.yaw) / mdt : 0;
        if (L && isMove && L.isMove && L.epoch === rig.epoch && mdt > 0) yawAccMax = Math.max(yawAccMax, Math.abs(rate - L.rate) / mdt);
        if (rig.act === 'walk') walkFrames++;
        if (same && rig.act === 'walk' && pace >= 1.2 && pace <= 2.0 && L.pace >= 1.2 && L.pace <= 2.0 && mdt > 0) {
          dist += Math.hypot(J[0].x - L.root.x, J[0].z - L.root.z); swings += rig.steps - L.steps; mTime += mdt; gaitFrames++;
        }
        if (same && (rig.act === 'walk' || rig.act === 'run') && rig.blendT >= 1 && L.blendT >= 1 && mdt > 0) {
          for (let f = 0; f < 2; f++) {
            const h = rig.feet[f].heel, h0 = L.heel[f];
            if (h >= 0 && h < HEEL_DOWN && h0 >= 0 && h0 < HEEL_DOWN) {
              slideSum += Math.hypot(J[ANKLE[f]].x - L.ank[f].x, J[ANKLE[f]].z - L.ank[f].z) / mdt; slideN++;
            }
          }
        }
        last[i] = { epoch: rig.epoch, act: rig.act, isMove, yaw: rig.yaw, rate, pace, root: J[0], steps: rig.steps, blendT: rig.blendT, heel: rig.feet.map((f) => (f.heel == null ? -1 : f.heel)), ank: ANKLE.map((k) => J[k]) };
      });
    },
  });
  const mv = move.result(), al = all.result(), problems = [];
  if (nan) problems.push(nan + ' settler-frames had a non-finite joint');
  if (!(mv.frames > 0)) problems.push('no movement frames');
  if (!(walkFrames > 0)) problems.push('no walk frames');
  if (!(gaitFrames > 0 && swings > 0)) problems.push('no walk frames at a natural pace of 1.2-2.0 m/s with a swing, so no step length or cadence');
  if (!(slideN > 0)) problems.push('no planted heel-down samples' + (slideMode ? ' (the sliding cycle was playing)' : ''));
  const out = {
    seed, mult, secs,
    per1000: mv.per1000, legsPer1000: 1000 * mv.legs / mv.frames, max: mv.max, allPer1000: al.per1000,
    stepLen: swings > 0 ? dist / swings : null, cadence: mTime > 0 ? swings / 2 / mTime : null,
    walkerRunFrames: walkerRun, slideCmPerS: slideN > 0 ? 100 * slideSum / slideN : null, slideModeFrames: slideMode,
    yawAccMax, ms: res.wallMs / res.frames,
    moveFrames: mv.frames, walkFrames, gaitFrames, slideSamples: slideN, nan, problems,
  };
  for (const k of ['per1000', 'legsPer1000', 'max', 'allPer1000', 'yawAccMax', 'ms']) if (!Number.isFinite(out[k])) problems.push(k + ' is not finite');
  return out;
}

// Per-frame table for one settler: the tool to look at a snap with, not a gate.
function trace({ seed, mult, secs, who, from, to }) {
  const rows = [], H = [];
  let idx = -1;
  const res = drive({
    seed, mult, secs,
    onFrame({ frame, sim, rigs, views }) {
      if (idx < 0) { idx = /^\d+$/.test(who) ? +who : sim.settlers.findIndex((s) => s.name.toLowerCase().startsWith(who.toLowerCase())); if (idx < 0 || idx >= rigs.length) throw new Error('no settler ' + who); }
      const rig = rigs[idx], J = rig.J.slice(0, 21), key = rig.act + ':' + rig.epoch;
      if (!H.length || H[H.length - 1].key !== key) H.length = 0;
      H.push({ key, J });
      if (H.length > 3) H.shift();
      if (frame < from || frame > to) return;
      let worst = 0, wj = -1;
      if (H.length === 3) for (let j = 0; j < 21; j++) {
        const [a, b, d] = [H[0].J[j], H[1].J[j], H[2].J[j]];
        const c = Math.hypot(d.x - 2 * b.x + a.x, d.y - 2 * b.y + a.y, d.z - 2 * b.z + a.z);
        if (c > worst) { worst = c; wj = j; }
      }
      const foot = (f) => (rig.feet[f].sw ? 'sw' : 'pl') + (rig.feet[f].heel > 0 ? '+' + rig.feet[f].heel.toFixed(3) : '');
      rows.push({
        frame, act: rig.act, epoch: rig.epoch, root: [J[0].x, J[0].y, J[0].z].map((v) => +v.toFixed(3)).join(','),
        pace: +(sim.settlers[idx].speed * 48).toFixed(2), view: +views[idx].speed.toFixed(2), yaw: +rig.yaw.toFixed(3),
        yawRate: +(rows.length ? wrapA(rig.yaw - rows[rows.length - 1]._yaw) * 60 : 0).toFixed(2), feet: foot(0) + ' ' + foot(1),
        skate: rig.skate ? 1 : 0, worst: +worst.toFixed(3), joint: wj < 0 ? '-' : JOINTS[wj], _yaw: rig.yaw,
      });
    },
  });
  console.log('settler ' + idx + ' (' + res.sim.settlers[idx].name + '), frames ' + from + '-' + to + ', mult ' + mult);
  console.log(['frame', 'act', 'ep', 'root x,y,z', 'pace', 'view', 'yaw', 'yawRate', 'feet L R', 'skate', 'worst', 'joint'].join('\t'));
  for (const r of rows) console.log([r.frame, r.act, r.epoch, r.root, r.pace, r.view, r.yaw, r.yawRate, r.feet, r.skate, r.worst, r.joint].join('\t'));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  const get = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : +argv[i + 1]; };
  const seed = get('seed', 1), mult = get('mult', 1), secs = get('secs', 180);
  const ti = argv.indexOf('--trace');
  if (ti >= 0) {
    const [who, from, to] = [argv[ti + 1], +argv[ti + 2], +argv[ti + 3]];
    if (who == null || !Number.isFinite(from) || !Number.isFinite(to)) { console.error('usage: --trace <settler> <from frame> <to frame>'); process.exit(2); }
    trace({ seed, mult, secs: (to + 1) / 60, who, from, to });
  } else {
    const r = measureGait({ seed, mult, secs });
    console.log(JSON.stringify(r));
    if (r.problems.length) { console.error('PROBLEMS: ' + r.problems.join('; ')); process.exit(1); }
  }
}
