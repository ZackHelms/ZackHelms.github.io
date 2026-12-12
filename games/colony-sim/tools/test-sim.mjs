#!/usr/bin/env node
// Colony Sim — headless tests over the DOM-free modules in ../src.
//   node games/colony-sim/tools/test-sim.mjs [section ...]
// Prints one line per check and SIM-TESTS: GREEN|RED last (exit 0/1).
const only = process.argv.slice(2);
let fails = 0, passes = 0;
export function check(name, cond, detail) {
  if (cond) { passes++; console.log('  ok   ' + name); }
  else { fails++; console.log('  FAIL ' + name + (detail !== undefined ? '  — ' + detail : '')); }
}
const sections = [];
const section = (name, fn) => sections.push({ name, fn });
// The sim as the scenario tests use it: a new game starts with everyone ashore and no boat in (the
// founders' rowboat trip over), so a scene set on the first tick plays. The trip itself is tested in
// section 'boat', and the whole-game runs (determinism, round trips, ten days of five seeds) keep it.
async function simAshore() {
  const M = await import('../src/sim.js');
  return { ...M, createSim: (seed, o = {}) => M.createSim(seed, { ashore: true, ...o }) };
}

/* ---------------- rng ---------------- */
section('rng', async () => {
  const { makeRng, hashState } = await import('../src/rng.js');
  const a = makeRng(42), b = makeRng(42);
  let same = true;
  for (let i = 0; i < 1000; i++) if (a.next() !== b.next()) same = false;
  check('rng determinism: same seed, same 1000 values', same);
  const r = makeRng(7); let inRange = true;
  for (let i = 0; i < 10000; i++) { const v = r.next(); if (!(v >= 0 && v < 1)) inRange = false; }
  check('rng range: next() in [0,1)', inRange);
  const p = makeRng(9), sa = p.stream('a'), sb = p.stream('b');
  const A = [...Array(20)].map(() => sa.next()), B = [...Array(20)].map(() => sb.next());
  check('streams differ', A.join() !== B.join());
  const q = makeRng(9), qa = q.stream('a'), qb = q.stream('b');
  for (let i = 0; i < 500; i++) qb.next();          // drawing from b must not shift a
  const A2 = [...Array(20)].map(() => qa.next());
  check('streams independent', A.join() === A2.join());
  const ints = [...Array(2000)].map(() => r.int(3, 5));
  check('int inclusive range', ints.every(v => v >= 3 && v <= 5) && ints.includes(3) && ints.includes(5));
  check('hashState stable', hashState({ a: 1, b: [2, 3] }) === hashState({ a: 1, b: [2, 3] }) && hashState({ a: 1 }) !== hashState({ a: 2 }));
});

/* ---------------- island ---------------- */
const islands = {};
export async function island(seed) {
  const { genIsland } = await import('../src/island-terrain.js');
  return islands[seed] || (islands[seed] = genIsland(seed));
}
section('island', async () => {
  const I = await import('../src/island-terrain.js');
  const { COVER, heightAt, coverAt, walkCost } = I;
  const t0 = Date.now(); await island(1); const ms = Date.now() - t0;
  check('generation under 1.5 s', ms < 1500, ms + ' ms');
  const bad = { flat: [], trees: [], rocks: [], falls: [], drop: [], cliff: [], rocky: [], river: [], bush: [] };
  for (let seed = 1; seed <= 20; seed++) {
    const isl = await island(seed), c = isl.camp;
    let lo = 1e9, hi = -1e9;
    for (let a = 0; a < 64; a++) for (let r = 0; r <= 30; r += 3) {
      const y = heightAt(isl, c.x + Math.cos(a / 64 * 6.283) * r, c.z + Math.sin(a / 64 * 6.283) * r);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (hi - lo > 0.6 || lo < 1.5) bad.flat.push(seed + ':' + lo.toFixed(2) + '..' + hi.toFixed(2));
    const near = (arr, r0, r1) => arr.filter(o => { const d = Math.hypot(o.x - c.x, o.z - c.z); return d >= r0 && d <= r1; }).length;
    if (near(isl.trees, 0, 60) < 40) bad.trees.push(seed + ':' + near(isl.trees, 0, 60));
    if (near(isl.trees, 0, 20) > 0) bad.trees.push(seed + ': tree inside camp');
    if (near(isl.rocks, 0, 60) < 25) bad.rocks.push(seed + ':' + near(isl.rocks, 0, 60));
    if (near(isl.bushes, 0, 150) < 25) bad.bush.push(seed + ':' + near(isl.bushes, 0, 150));
    const dp = Math.hypot(isl.pond.x - isl.landing.x, isl.pond.z - isl.landing.z);
    if (dp < 350 || dp > 550) bad.falls.push(seed + ':' + dp.toFixed(0));
    if (isl.falls.top.y - isl.falls.bottom.y < 12) bad.drop.push(seed + ':' + (isl.falls.top.y - isl.falls.bottom.y).toFixed(1));
    let land = 0, cliff = 0, rocky = 0, riverNear = 0;
    for (let i = 0; i < isl.cover.length; i++) {
      const k = isl.cover[i];
      if (k !== COVER.SEA) land++;
      if (k === COVER.CLIFF) cliff++;
      if (k === COVER.ROCKY) rocky++;
      if (k === COVER.RIVER) {
        const x = (i % isl.W + 0.5) * isl.CELL, z = (Math.floor(i / isl.W) + 0.5) * isl.CELL;
        if (Math.hypot(x - c.x, z - c.z) < 50) riverNear++;
      }
    }
    if (cliff / land < 0.01) bad.cliff.push(seed + ':' + (cliff / land * 100).toFixed(2) + '%');
    if (rocky < 200) bad.rocky.push(seed + ':' + rocky);
    if (riverNear) bad.river.push(seed + ':' + riverNear);
    if (coverAt(isl, isl.pond.x, isl.pond.z) !== COVER.POND) bad.falls.push(seed + ': pond centre not POND');
    if (walkCost(isl, c.x, c.z) !== 1) bad.flat.push(seed + ': camp centre cost ' + walkCost(isl, c.x, c.z));
  }
  check('landing site flat (±0.3 m over 30 m, above 1.5 m)', !bad.flat.length, bad.flat.join(' '));
  check('≥40 trees within 60 m of camp, none within 20 m', !bad.trees.length, bad.trees.join(' '));
  check('≥25 loose rocks within 60 m of camp', !bad.rocks.length, bad.rocks.join(' '));
  check('≥25 berry bushes within 150 m of camp', !bad.bush.length, bad.bush.join(' '));
  check('pond 350-550 m from landing', !bad.falls.length, bad.falls.join(' '));
  check('waterfall drop ≥ 12 m', !bad.drop.length, bad.drop.join(' '));
  check('cliffs ≥ 1% of land', !bad.cliff.length, bad.cliff.join(' '));
  check('rocky shore exists (≥200 cells)', !bad.rocky.length, bad.rocky.join(' '));
  check('no river within 50 m of camp', !bad.river.length, bad.river.join(' '));
  const isl = await island(1);
  check('walkCost: sea impassable', walkCost(isl, 2, 2) === Infinity);
  check('deterministic', JSON.stringify((await import('../src/island-terrain.js')).genIsland(3).trees.slice(0, 20)) === JSON.stringify((await island(3)).trees.slice(0, 20)));
});

/* ---------------- nav ---------------- */
section('nav', async () => {
  const { makeNav, findPath, pathTime, nearestPassable } = await import('../src/nav.js');
  const { COVER, coverAt } = await import('../src/island-terrain.js');
  const bad = { pond: [], cross: [], time: [] };
  for (let seed = 1; seed <= 20; seed++) {
    const isl = await island(seed), nav = makeNav(isl);
    const p = findPath(nav, isl.landing, isl.pond);
    if (!p) { bad.pond.push(seed + ': no path'); continue; }
    const end = p[p.length - 1];
    if (Math.hypot(end.x - isl.pond.x, end.z - isl.pond.z) > isl.pond.r + 8) bad.pond.push(seed + ': ends ' + Math.hypot(end.x - isl.pond.x, end.z - isl.pond.z).toFixed(0) + ' m out');
    const hrs = pathTime(nav, [isl.landing, ...p]) / 3600;
    if (hrs < 3 || hrs > 6) bad.time.push(seed + ':' + hrs.toFixed(2) + 'h');
    let prev = isl.landing;
    for (const q of p) {
      const L = Math.hypot(q.x - prev.x, q.z - prev.z);
      for (let s = 0; s <= L; s += 1) {
        const x = prev.x + (q.x - prev.x) * s / L, z = prev.z + (q.z - prev.z) * s / L, k = coverAt(isl, x, z);
        if (k === COVER.CLIFF || k === COVER.SEA) { bad.cross.push(seed + '@' + x.toFixed(0) + ',' + z.toFixed(0) + ' k' + k); break; }
      }
      prev = q;
    }
  }
  check('path landing→pond exists and reaches the pond edge (20 seeds)', !bad.pond.length, bad.pond.join(' '));
  check('landing→pond walk 3-6 game hours', !bad.time.length, bad.time.join(' '));
  check('paths never cross cliff or sea (1 m samples)', !bad.cross.length, bad.cross.slice(0, 5).join(' '));
  const isl = await island(1), nav = makeNav(isl);
  const top = isl.falls.top, foot = isl.falls.bottom;
  const up = findPath(nav, foot, { x: top.x + (top.x - foot.x), z: top.z + (top.z - foot.z) });
  const len = up ? up.reduce((a, q, i) => a + Math.hypot(q.x - (i ? up[i - 1] : foot).x, q.z - (i ? up[i - 1] : foot).z), 0) : 0;
  const straight = Math.hypot(2 * (top.x - foot.x), 2 * (top.z - foot.z));
  check('climbing the scarp detours round it (via a ramp)', up && len > straight * 2, up ? len.toFixed(0) + ' vs ' + straight.toFixed(0) : 'no path');
  const sea = findPath(nav, isl.camp, { x: isl.landing.x + (isl.landing.x - isl.camp.x), z: isl.landing.z + (isl.landing.z - isl.camp.z) });
  check('a path to the sea ends on passable ground', sea && Number.isFinite(nav.costAt(sea[sea.length - 1].x, sea[sea.length - 1].z)));
  const np = nearestPassable(nav, isl.pond);
  check('nearestPassable of pond centre is passable and near', Number.isFinite(nav.costAt(np.x, np.z)) && Math.hypot(np.x - isl.pond.x, np.z - isl.pond.z) < isl.pond.r + 8);
  const R = (await import('../src/rng.js')).makeRng(5);
  const pts = []; while (pts.length < 400) { const q = { x: R.range(0, 1000), z: R.range(0, 700) }; if (Number.isFinite(nav.costAt(q.x, q.z))) pts.push(q); }
  const t0 = Date.now(); for (let i = 0; i < 200; i++) findPath(nav, pts[i], pts[i + 200]); const ms = Date.now() - t0;
  check('200 random paths under 2 s', ms < 2000, ms + ' ms');
});

/* ---------------- sim core ---------------- */
const DAY = 86400;
section('sim', async () => {
  const S = await simAshore();
  const { step, runFor, snapshot, restore, simHash, eff, clockOf } = S, { createSim } = await import('../src/sim.js');
  const e = [0, 25, 50, 65, 80, 90, 100].map(eff), want = [0, 0.5, 1, 1, 1, 1.1, 1.2];
  check('eff at 0/25/50/65/80/90/100', e.every((v, i) => Math.abs(v - want[i]) < 1e-9), e.join(','));
  check('clock starts day 1 06:00', (() => { const c = clockOf(createSim(1)); return c.day === 1 && c.hour === 6 && c.minute === 0; })());

  const hashes = () => { const sim = createSim(7), out = []; for (let h = 0; h < 72; h++) { runFor(sim, 3600); out.push(simHash(sim)); } return out; };
  const A = hashes(), B = hashes();
  check('determinism: same seed, same hash every game hour for 3 days', A.join() === B.join(), A.findIndex((v, i) => v !== B[i]));

  const s1 = createSim(11); runFor(s1, DAY);
  const s2 = restore(JSON.parse(JSON.stringify(snapshot(s1))));
  runFor(s1, DAY); runFor(s2, DAY);
  check('snapshot/restore round trip replays identically', simHash(s1) === simHash(s2));

  const bad = [], cad = [], longT = [], liveFace = [];
  const t0 = Date.now();
  for (let seed = 1; seed <= 5; seed++) {
    const sim = createSim(seed);
    let maxTask = 0, pee0, poo0;
    for (let tk = 0; tk < 10 * DAY / S.TICK; tk++) {
      step(sim);
      if (tk === Math.round((DAY + 0) / S.TICK)) { pee0 = sim.settlers.map(s => s.stats.pee); poo0 = sim.settlers.map(s => s.stats.poo); }
      if (tk === Math.round(5 * DAY / S.TICK)) sim.settlers.forEach((s, i) => cad.push({ seed, n: s.name, pee: (s.stats.pee - pee0[i]) / 4, poo: (s.stats.poo - poo0[i]) / 4 }));
      if (tk % 60 === 0) for (const s of sim.settlers) {
        if (!Number.isFinite(s.x) || !Number.isFinite(s.z) || Object.values(s.m).some(v => !Number.isFinite(v))) bad.push(seed + ':' + s.name + '@' + tk);
        if (s.task) maxTask = Math.max(maxTask, sim.t - s.task.started);
        for (const st of s.task ? s.task.steps : []) if (st.face && (Object.keys(st.face).join() !== 'x,z' || !Number.isFinite(st.face.x + st.face.z))) liveFace.push(seed + ':' + s.task.kind + '/' + st.act + ' ' + Object.keys(st.face).slice(0, 4).join(','));
      }
    }
    if (maxTask > 12 * 3600) longT.push(seed + ':' + (maxTask / 3600).toFixed(1) + 'h');
  }
  const secs = (Date.now() - t0) / 1000;
  check('no NaN in positions or meters (5 seeds x 10 days)', !bad.length, bad.slice(0, 5).join(' '));
  check('10 game days run in under 4 s per seed', secs / 5 < 4, (secs / 5).toFixed(2) + ' s');
  const offPee = cad.filter(c => c.pee < 1.5 || c.pee > 2.5), offPoo = cad.filter(c => c.poo < 0.7 || c.poo > 1.3);
  check('2 pees a day (1.5-2.5) days 2-6', !offPee.length, offPee.map(c => c.seed + c.n + ':' + c.pee).join(' '));
  check('1 poo a day (0.7-1.3) days 2-6', !offPoo.length, offPoo.map(c => c.seed + c.n + ':' + c.poo).join(' '));
  check('no task runs longer than 12 game hours', !longT.length, longT.join(' '));
  // a step keeps the point it faces, never the thing (a tree, rock or fire held there went into each save as a
  // copy, so a loaded game drifted from the one saved: seed 1 at day 20, found by /colony-harden 2026-12-08)
  check('a work step faces a point {x, z}, never a live object (5 seeds x 10 days)', !liveFace.length, liveFace.slice(0, 4).join(' | '));

  // ocean bath caps at 70
  const sb = S.createSim(2), sbs = sb.settlers[1];
  sbs.m.clean = 10; S.assignTask(sb, sbs, 'bathe', { pinned: true });
  let maxClean = 0; for (let i = 0; i < 6 * 3600 / S.TICK; i++) { step(sb); maxClean = Math.max(maxClean, sbs.m.clean); if (sbs.stats.baths) break; }
  check('ocean bath happened and cleanliness stayed ≤ 70', sbs.stats.baths >= 1 && maxClean <= 70.0001, 'baths ' + sbs.stats.baths + ' max ' + maxClean.toFixed(1));

  // collapse from exhaustion in the forest: sleeps there, wakes at ≤ 50
  const sc = S.createSim(3), sct = sc.settlers[2];
  const far = sc.isl.trees.find(t => Math.hypot(t.x - sc.isl.camp.x, t.z - sc.isl.camp.z) > 150);
  sct.x = far.x + 1.5; sct.z = far.z; sct.m.energy = 0.5; sct.m.hunger = 90; sct.task = null; sct.plan = [];
  let slept = false, woke = null;
  for (let i = 0; i < 16 * 3600 / S.TICK; i++) { step(sc); if (sct.act === 'collapsed') slept = true; if (slept && sct.act !== 'collapsed') { woke = sct.m.energy; break; } }
  check('exhausted settler sleeps where they fell', slept);
  check('…and wakes at ≤ 50% energy', woke !== null && woke <= 50.0001, woke);

  // a tool is taken from the moment a settler sets off with a task that needs it, not only once they hold it:
  // two settlers both walked to fish with the one spear and the second gave up at the water (100-140 failed
  // trips a game; /colony-harden 2026-12-08)
  {
    const B = await import('../src/brain.js');
    const sf = S.createSim(2), [, A, Bq] = sf.settlers;
    for (const q of sf.settlers) { q.task = null; q.plan = []; }
    const tA = B.makeTask(sf, A, 'fish'); S.replaceTask(sf, A, tA);
    const walking = tA && tA.i === 0 && sf.tools.spear.by == null;
    const other = B.makeTask(sf, Bq, 'fish'), own = B.makeTask(sf, A, 'fish');
    A.task = null; const after = B.makeTask(sf, Bq, 'fish');
    check('a settler walking out to fish holds the spear for the trip: no one else sets off to fish meanwhile; once done, they can',
      walking && other === null && own !== null && after !== null, `walking ${walking}, other ${!!other}, own ${!!own}, after ${!!after}`);
  }
});

/* ---------------- minds ---------------- */
section('minds', async () => {
  const S = await simAshore(), B = await import('../src/brain.js');
  const { LESSONS } = await import('../src/data.js');
  const Bel = await import('../src/beliefs.js');
  const sim = S.createSim(3), bram = sim.settlers[1];
  let tries = 0; while (!Bel.learned(bram, 'overwork') && tries < 40) { Bel.evidence(sim, bram, 'overwork', true, 'a test'); tries++; }
  check('a lesson is learned by repeating its mistake (a belief borne out until it is sure enough to refuse on)', Bel.learned(bram, 'overwork') && tries >= 2, tries + ' tries');
  check('…and moves its number toward the target', Bel.lessonParam(bram, 'overwork') > LESSONS.overwork.start);
  check('…and the settler says so', sim.bubbles.some(b => b.sid === bram.id && b.kind === 'learn'));
  const wise = { attrs: { INT: 16, WIS: 16 } }, slow = { attrs: { INT: 8, WIS: 8 } };
  check('INT sets how far a test moves a belief, WIS and INT the chance a delayed harm is tied to its cause', Bel.learnRate(wise) > Bel.learnRate(slow) && Bel.realizeChance(wise) > Bel.realizeChance(slow), Bel.learnRate(wise) + ' vs ' + Bel.learnRate(slow));

  // refusal: learned overwork, exhausted, ordered to chop now
  const r = S.createSim(5); S.runFor(r, 3600);
  const g = r.settlers[1]; Bel.setConfidence(g, 'overwork', 0.9);
  g.m.energy = 20; g.plan.unshift({ id: 999, kind: 'chop', label: 'Chop a tree', owner: 'leader' });
  const out = S.nudge(r, { type: 'doNow', sid: g.id, idx: 0 });
  check('a learned lesson makes them refuse', out === 'refused' && g.task.kind === 'sleep', out + ' / ' + (g.task && g.task.kind));
  check('…with a speech bubble', r.bubbles.some(b => b.sid === g.id && b.kind === 'refuse'));
  check('…and the order waits behind the need', g.plan[0] && g.plan[0].kind === 'chop');
  check('…and the refusal is logged with the nudge', r.nudges.length === 1 && g.stats.refusals === 1);

  // before learning: they obey and push through
  const o = S.createSim(5); S.runFor(o, 3600);
  const g2 = o.settlers[1]; g2.m.energy = 6; g2.plan.unshift({ id: 998, kind: 'chop', label: 'Chop a tree', owner: 'leader' });
  const out2 = S.nudge(o, { type: 'doNow', sid: g2.id, idx: 0 });
  check('without the lesson they obey', out2 === true && g2.task.kind === 'chop' && g2.task.pinned);
  let collapsed = false; for (let i = 0; i < 6 * 360 && !collapsed; i++) { S.step(o); if (g2.act === 'collapsed') collapsed = true; }
  check('…and pushing through ends in a collapse', collapsed);

  // goal order is respected
  const go = S.createSim(8);
  S.nudge(go, { type: 'goalMove', id: 'toolbench', to: 0 });
  S.runFor(go, 8 * DAY);
  const order = go.sites.filter(x => x.done).sort((a, b) => a.doneT - b.doneT).map(x => x.type);
  check('the leader follows the goals board (tool bench moved first: built before the lean-to)', order.indexOf('toolbench') >= 0 && order.indexOf('toolbench') < order.indexOf('leanto'), order.join(','));

  // replay: seed + recorded inputs reproduce the run
  const live = (await import('../src/sim.js')).createSim(9), R = (await import('../src/rng.js')).makeRng(77);   // with the founders' boat, as replay makes it
  for (let k = 0; k < 20; k++) {
    S.runFor(live, R.range(600, 12000));
    const s = live.settlers[R.int(0, 3)];
    if (s.plan.length > 1) S.nudge(live, { type: 'reorder', sid: s.id, from: s.plan.length - 1, to: 0 });
    else S.nudge(live, { type: 'goalMove', id: R.pick(live.goals), to: R.int(0, 5) });
  }
  const again = S.replay(9, JSON.parse(JSON.stringify(live.nudges)), live.tick);
  check('replaying seed + nudges reproduces the run', S.simHash(again) === S.simHash(live), live.nudges.length + ' nudges');
});

/* ---------------- utility AI (ADR 0002, step E2) ---------------- */
section('utility', async () => {
  const S = await simAshore(), B = await import('../src/brain.js'), U = await import('../src/utility.js');
  const { TUNE } = await import('../src/data.js');
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  const full = (s) => { for (const k in s.m) s.m[k] = 90; };
  const clock = (sim, h) => { sim.t = Math.floor(sim.t / 86400) * 86400 + h * 3600; };   // for a scoring-only call
  const opt = (sim, s, kind, o = {}) => U.scoreOptions(sim, s, { noise: false, ...o }).find((x) => x.kind === kind);
  // the curve (the CD, 2026-12-11: the design's default, the lesson moving its knee)
  const pts = [[100, 0], [70, 0.05], [30, 0.3], [10, 1], [0, 1.5]];
  check('urgency: with the line at 10 the curve is the design\'s default (§ 5.4): 0.05 at 70, 0.3 at 30, 1 at 10, 1.5 at 0',
    pts.every(([v, u]) => near(U.urgency(v, 10), u)) && near(U.urgency(50, 10), 0.175), pts.map(([v]) => U.urgency(v, 10)).join());
  const mono = (c) => { let p = -1; for (let v = 100; v >= 0; v -= 0.5) { const u = U.urgency(v, c); if (u < p - 1e-12) return false; p = u; } return true; };
  check('…and a lesson moves its knee: overriding (1) exactly at the line, 0 when full, never falling as the meter falls (lines 12, 32, 52)',
    [12, 32, 52].every((c) => near(U.urgency(c, c), 1) && near(U.urgency(100, c), 0) && mono(c) && U.urgency(c + 1, c) < 1 && U.urgency(c - 1, c) > 1));

  // only a need past its lesson's line interrupts work (the CD's answer: critical below the lesson's line)
  const a = S.createSim(5); S.runFor(a, 4 * 3600);
  const g = a.settlers[1], job = () => { a.settlers.forEach(full); S.assignTask(a, g, 'gather'); g.task.pinned = false; return g.task; };
  job(); g.m.hunger = 30; B.checkInterrupts(a, g); const k30 = g.task.kind;
  job(); g.m.hunger = 10; B.checkInterrupts(a, g); const k10 = g.task.kind;
  (await import('../src/beliefs.js')).setConfidence(g, 'skipMeal', 1);
  job(); g.m.hunger = 45; B.checkInterrupts(a, g); const k45 = g.task.kind; delete g.beliefs.skipMeal;
  check('a hungry settler keeps working above the line (30% against an unlearned 12), stops to eat under it (10%), and with the lesson learned stops at 45% (line 52)',
    k30 === 'gather' && k10 === 'eat' && k45 === 'eat', [k30, k10, k45].join());
  job(); clock(a, 23.9); B.checkInterrupts(a, g); const kbed = g.task.kind;
  job(); clock(a, 22.5); B.checkInterrupts(a, g); const k225 = g.task.kind;
  check('…and the bedtime the "Bed at a sane hour" lesson sets is sleep\'s line: past it (23:54 against 23:36) work stops for bed, before it (22:30) it does not',
    kbed === 'sleep' && k225 === 'gather', [kbed, k225].join());

  // work is an option like any other (the CD's answer): with the job board (E3b) each open job is an option of its
  // own, scored need x fit x role x needs-met, and the best of them wins until a need outscores it
  const b = S.createSim(6); S.runFor(b, 4 * 3600); clock(b, 10);
  const w = b.settlers[2]; b.settlers.forEach(full); w.task = null; B.think(b, w); const fed = w.mind;
  full(w); w.m.thirst = 30; const c = B.caskAt(b); w.x = c.x + 3; w.z = c.z; w.task = null; B.think(b, w); const dry = w.mind;
  const top = (M) => M.top.map((x) => x.kind + ' ' + x.score).join(', ');
  const parts = (x) => x.job && [x.job.h, x.job.need, x.job.fit, x.job.role, x.job.met].every(Number.isFinite) && x.job.fit >= TUNE.j.fitMin && x.job.fit <= TUNE.j.fitMax && x.job.met > 0 && x.job.met <= 1;
  check('with every need met a job off the board wins the decision (the best, or one near it), and the panel shows what made it (hours, need, fit, role, needs met)', fed.top[0].kind === 'work' && fed.top.some((x) => x.kind === 'work' && x.key === fed.chose) && fed.top.filter((x) => x.kind === 'work').every(parts), top(fed));
  check('…and thirsty (30%) beside the cask, a drink outscores the jobs, which stay on the panel; the panel keeps at most five options with what made each',
    dry.chose === 'drink' && dry.top.length <= 5 && dry.top.some((x) => x.kind === 'work' && parts(x)) && dry.top[0].why.some(([k]) => k === 'thirst') && w.task.kind === 'drink', top(dry));

  // the schedule (the CD's answer): mealtimes, the hour before bed, washing by day
  full(w); w.m.hunger = 60; w.m.energy = 60; const f = b.lay.fire; w.x = f.x + 4; w.z = f.z;
  clock(b, 7.5); const meal = opt(b, w, 'eat').score; clock(b, 10); const off = opt(b, w, 'eat').score;
  const bed = (await import('../src/beliefs.js')).lessonParam(w, 'lateNight'); clock(b, bed - 0.25); const late = opt(b, w, 'sleep').score; clock(b, 14); const day = opt(b, w, 'sleep').score;
  w.m.clean = 30; clock(b, 22); const nightWash = opt(b, w, 'bathe').score; clock(b, 10); const dayWash = opt(b, w, 'bathe').score;
  check('the schedule: eating at the fire scores ' + (meal / off).toFixed(2) + 'x at a mealtime, sleep ' + (late / day).toFixed(1) + 'x in the hour before bed than at 14:00, and a wash at 22:00 does not score above zero',
    near(meal / off, TUNE.u.mealtime, 0.05) && late > 6 * day && nightWash <= 0 && dayWash > TUNE.u.duty, [meal, off, late, day, nightWash, dayWash].join());

  // the walk is a cost
  full(w); w.m.thirst = 40; w.x = c.x + 3; w.z = c.z; const here = opt(b, w, 'drink');
  w.x = c.x + 300; const there = opt(b, w, 'drink');
  check('the walk costs: the same drink 300 m from the cask scores ' + (here.score - there.score).toFixed(3) + ' less (2.5 game hours at ' + TUNE.u.travel + ' an hour)',
    near(here.score - there.score, TUNE.u.travel * 297 * 30 / 3600, 0.01) && there.parts.travel > here.parts.travel);

  // Later takes a need out of the decision, unless it is critical
  full(w); w.m.thirst = 30; w.x = c.x + 3; w.z = c.z; S.nudge(b, { type: 'later', sid: w.id, need: 'drink', hours: 2 });
  const put = !!opt(b, w, 'drink'); w.m.thirst = 5; const crit = !!opt(b, w, 'drink');
  check('Later on a drink takes it out of the decision at 30% and leaves it in at 5% (critical)', !put && crit, [put, crit].join());

  // the noise and the pick: deterministic, from each settler's own stream, and live
  const run = () => { const o = S.createSim(8); const minds = []; for (let i = 0; i < 2 * 8640; i++) { S.step(o); for (const s of o.settlers) if (s.mind && (!minds.length || minds[minds.length - 1] !== s.mind)) minds.push(s.mind); } return { o, minds }; };
  const r1 = run(), r2 = run(), uniq = [...new Set(r1.minds)];
  const notBest = uniq.filter((M) => M.chose && M.chose !== M.top[0].kind && M.top[0].score > 0), farOff = notBest.filter((M) => { const x = M.top.find((y) => y.kind === M.chose); return x && x.score < M.top[0].score * TUNE.u.pickNear && !['eat', 'drink', 'job', 'bathe'].includes(M.top[0].kind); });
  check('two days of the same seed decide the same (' + uniq.length + ' decisions); ' + notBest.length + ' took an option other than the best (the weighted pick among the top few), none far below it but where the best could not be made',
    JSON.stringify(r1.o.settlers.map((s) => s.mind)) === JSON.stringify(r2.o.settlers.map((s) => s.mind)) && notBest.length > 0 && farOff.length === 0 && Object.keys(r1.o.R).some((k) => k.startsWith('decide/')), farOff.length + ' far off');
});

/* ---------------- review fixes (2026-11-26 final review) ---------------- */
section('review', async () => {
  const S = await simAshore(), B = await import('../src/brain.js');
  const at = (sim, hour) => { while (Math.abs((sim.t % 86400) / 3600 - hour) > 1e-6) S.step(sim); };
  // "Later" on sleep after the late-night lesson: refused, even when an earlier Later is still running
  const a = S.createSim(4), k = a.settlers[2];
  at(a, 20);
  (await import('../src/beliefs.js')).setConfidence(k, 'lateNight', 1);
  const first = S.nudge(a, { type: 'later', sid: k.id, need: 'sleep', hours: 1 });
  at(a, 20 + 50 / 60);
  const second = S.nudge(a, { type: 'later', sid: k.id, need: 'sleep', hours: 1 });   // before bedtime: fine
  at(a, 21 + 40 / 60);                                                                      // past bedtime, the last delay still running
  const third = S.nudge(a, { type: 'later', sid: k.id, need: 'sleep', hours: 1 });
  check('Later on sleep past the learned bedtime is refused even while an earlier Later runs', first === true && second === true && third === 'refused', [first, second, third].join(','));

  // removing a goal drops its unfinished sites and gives their materials back
  const g = S.createSim(5); S.runFor(g, 1.5 * DAY);
  const n = (m) => Object.values(m).reduce((a, v) => a + v, 0);   // logs and stones by key (materials.js)
  const st = g.sites.find((x) => !x.done && n(x.have) > 0);
  if (!st) check('removing a goal: a part-built site exists to test', false);
  else {
    const before = n(g.stock) + n(st.have);
    S.nudge(g, { type: 'goalRemove', id: st.goal });
    check('removing a goal removes its unfinished site', !g.sites.includes(st));
    check('…and returns its materials to storage, piece for piece', n(g.stock) === before, before + ' -> ' + n(g.stock));
    const t0 = g.t; S.runFor(g, DAY);
    // unless a lesson put the goal back, which the leader says (groundSit puts the seats back: since
    // rope, settlers roll it sitting on the bare ground, 2026-12-07)
    const putBack = g.events.some((e) => e.t >= t0 && e.type === 'goal');
    check('…and nobody builds it afterwards (unless a lesson puts the goal back, and says so)', !g.sites.some((x) => x.goal === st.goal) || (putBack && g.goals.includes(st.goal)));
  }

  // Do now names the job, not its row
  const d = S.createSim(6); S.runFor(d, 3600);
  const s = d.settlers[1];
  s.plan = [{ id: 501, kind: 'gather', label: 'Gather stone', owner: 'leader' }, { id: 502, kind: 'forage', label: 'Forage berries', owner: 'leader' }];
  s.m.energy = 90;
  s.plan.reverse();                                   // the list moved under the cursor
  S.nudge(d, { type: 'doNow', sid: s.id, idx: 1, itemId: 502 });
  check('Do now acts on the job that was clicked, even if the list moved', s.task && s.task.kind === 'forage', s.task && s.task.kind);

  // a chop resumed on a tree someone else felled is given up
  const c = S.createSim(7), bram = c.settlers[1];
  S.assignTask(c, bram, 'chop', { pinned: true });
  while (bram.task.i === 0) S.step(c);                // walked to the tree, now chopping
  const tree = bram.task.steps[1].tree;
  c.world.felled[tree] = c.t;                         // someone else got there first
  for (let i = 0; i < 6; i++) S.step(c);
  check('a chop on an already-felled tree is abandoned', !(bram.task && bram.task.kind === 'chop' && bram.task.steps[1] && bram.task.steps[1].tree === tree && bram.act === 'chop'), bram.act);

  // a learned lesson is refused even when another need (bladder) is more urgent
  const r = S.createSim(8); S.runFor(r, 3600);
  const w = r.settlers[3]; (await import('../src/beliefs.js')).setConfidence(w, 'overwork', 0.9);
  w.m.energy = 10; w.m.bladder = 20;
  w.plan.unshift({ id: 601, kind: 'gather', label: 'Gather stone', owner: 'leader' });
  const out = S.nudge(r, { type: 'doNow', sid: w.id, idx: 0, itemId: 601 });
  check('an exhausted settler who has learned overwork refuses even when they also need the latrine', out === 'refused', out);

  // a broken save is refused by restore, never half-loaded
  const good = S.snapshot(S.createSim(9));
  const broken = [
    (o) => { delete o.settlers[0].m; }, (o) => { delete o.settlers[1].m.energy; }, (o) => { o.settlers[2].x = 'x'; },
    (o) => { delete o.tools.axe; }, (o) => { o.settlers[0].task = { kind: 'chop', i: 0 }; }, (o) => { o.settlers.pop(); },
    (o) => { delete o.settlers[0].beliefs; }, (o) => { o.settlers[1].beliefs.lateNight = { c: 1.5, n: 1, day: 1 }; }, (o) => { o.settlers[1].beliefs.nonsense = { c: 0.5, n: 1, day: 1 }; },
  ];
  const leaked = broken.filter((f) => { const o = JSON.parse(JSON.stringify(good)); f(o); try { S.restore(o); return true; } catch (e) { return false; } });
  check('restore rejects saves with missing meters, tools, steps, settlers or beliefs, a confidence past 1 or a belief no lesson has', leaked.length === 0, leaked.length + ' of ' + broken.length + ' loaded');
  let ok = true; try { S.restore(JSON.parse(JSON.stringify(good))); } catch (e) { ok = false; }
  check('…and still accepts a good save', ok);
});

/* ---------------- economy ---------------- */
section('economy', async () => {
  const S = await simAshore(), D = await import('../src/data.js');
  const forceBuilt = (sim, type, goal) => {
    const pos = sim.lay.slots[type];
    const B = D.BUILDINGS[type];
    sim.sites.push({ id: sim.nextId++, type, goal: goal || type, x: pos.x, z: pos.z, yaw: 0, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: sim.t });
  };
  const a = S.createSim(4); let lean = false;
  for (let i = 0; i < 6 * 8640 && !lean; i++) { S.step(a); lean = a.settlers.some(s => s.sleep && s.sleep.place === 'leanto' && s.act === 'sleep'); }
  check('the lean-to gets built and slept in', lean);

  const w = S.createSim(6); S.runFor(w, 20 * DAY);
  check('tools never wear below 50%', Object.values(w.tools).every(t => t.cond >= 50), JSON.stringify(Object.fromEntries(Object.entries(w.tools).map(([k, t]) => [k, t.cond.toFixed(0)]))));
  const wore = S.createSim(6); wore.tools.axe.cond = 50.2;
  const g = wore.settlers[1]; S.assignTask(wore, g, 'chop', { pinned: true });
  for (let i = 0; i < 400; i++) S.step(wore);
  check('a worn tool stops at exactly 50%', wore.tools.axe.cond === 50, wore.tools.axe.cond);

  const f = S.createSim(7); forceBuilt(f, 'campfire'); forceBuilt(f, 'toolbench');
  for (const k in f.tools) f.tools[k].cond = 50;
  const ines = f.settlers[3]; S.assignTask(f, ines, 'maintain', { pinned: true });
  for (let i = 0; i < 2 * 360; i++) S.step(f);
  check('the tool bench restores tools', Object.values(f.tools).some(t => t.cond > 70), JSON.stringify(Object.fromEntries(Object.entries(f.tools).map(([k, t]) => [k, t.cond.toFixed(0)]))));

  const sp = S.createSim(2); sp.settlers = []; sp.food = []; S.addFood(sp, 'meal', 5); S.runFor(sp, 2.2 * DAY);
  check('meals spoil after 2 days outside the food store', S.foodCount(sp, 'meal') === 0);
  const st = S.createSim(2); st.settlers = []; st.food = []; forceBuilt(st, 'foodstore'); S.addFood(st, 'meal', 5); S.runFor(st, 2.2 * DAY);
  check('…and keep inside it', S.foodCount(st, 'meal') === 5);

  const p = S.createSim(3);
  for (const b of D.PHASE1_BUILDS) forceBuilt(p, b, b);
  S.addFood(p, 'dried', 40);
  for (let i = 0; i < 60 * 360 && !p.phase1; i++) { S.step(p); for (const s of p.settlers) for (const k in s.m) s.m[k] = Math.max(s.m[k], 60); }
  check('the phase 1 finish line is recognised after 48 h at ≥ 50%', p.phase1 && p.phase1.done, JSON.stringify(p.p1));
  check('…and not before 48 h', p.phase1 && p.phase1.t - 6 * 3600 >= 48 * 3600 - 3600, p.phase1 && (p.phase1.t / 3600).toFixed(1));
});

/* ---------------- materials (CD, 2026-12-05: real trees, logs by size, stones by size, seats, the call) ---------------- */
section('materials', async () => {
  const S = await simAshore(), B = await import('../src/brain.js'), T = await import('../src/trees.js');
  const M = await import('../src/materials.js'), D = await import('../src/data.js'), I = await import('../src/island-terrain.js');
  const R = await import('../src/rig.js'), ST = await import('../src/structures.js');
  // a tree's yield is what it looks like: whole feet, 8 ft at most, and 8 ft the commonest length
  const y = S.createSim(1), c = y.lay.pile, near = y.isl.trees.filter((t) => Math.hypot(t.x - c.x, t.z - c.z) < 260);
  const len = {}; let badKey = 0, most = 0;
  for (const t of near) {
    const P = T.treePieces(y.isl, t).pieces; most = Math.max(most, P.length);
    for (const p of P) { const ft = M.logFt(p.key); if (!M.isLog(p.key) || ft < 1 || ft > 8 || ft !== Math.round(ft)) badKey++; if (p.key[0] !== 'K') len[ft] = (len[ft] || 0) + 1; }
  }
  const other = Math.max(...Object.entries(len).filter(([k]) => k !== '8').map(([, v]) => v));
  check('every piece of every tree is a log of 1-8 whole feet', badKey === 0, badKey + ' bad');
  check('8 ft is the commonest length of a non-stick log, by 5x or more', len[8] >= 5 * other, JSON.stringify(len));
  check('the biggest tree near the camp yields 50 or more logs', most >= 50, most);

  // felling and bucking happen at the tree, never in thin air (a resumed task picks up at its walk)
  const f = S.createSim(1); let far = 0, at = 0, fell = 0;
  for (let i = 0; i < 3 * 8640; i++) {
    S.step(f);
    for (const s of f.settlers) {
      const st = s.task && s.task.steps[s.task.i]; if (!st || st.do !== 'work' || !(st.fx === 'fell' || st.fx === 'buck' || st.fx === 'takeRock') || s.act === 'walk') continue;
      at++; if (Math.hypot(s.x - st.face.x, s.z - st.face.z) > 4) far++;
    }
  }
  fell = Object.keys(f.world.fallen).length + Object.keys(f.world.felled).length;
  check('felling, bucking and quarrying happen within 4 m of the tree, piece or rock (3 days, seed 1)', at > 500 && far === 0, far + ' of ' + at + ' ticks far');
  check('…and the stack holds only real logs, stones and rope', Object.keys(f.stock).every((k) => (M.isLog(k) && M.logFt(k) >= 1 && M.logFt(k) <= 8) || M.isStone(k) || k === 'rope') && fell > 0, JSON.stringify(f.stock));

  // stone splits down: a quarry yields large blocks or slabs, and the cubes the seats stand on come of splitting
  // (a check of the splitting, not of the pace: it waits for the seats, up to 12 days)
  const q = S.createSim(1); for (let d = 0; d < 12 * 24 && !q.sites.some((x) => x.type === 'seats' && x.done); d++) S.runFor(q, 3600);
  const seats = q.sites.find((x) => x.type === 'seats' && x.done), fire = q.sites.find((x) => x.type === 'campfire' && x.done);
  check('the campfire\'s 10 slabs and the seats\' 8 small cubes arrive, split from quarried blocks', !!fire && fire.have.sM === 10 && !!seats && seats.have.sS === 8, JSON.stringify([fire && fire.have, seats && seats.have]));

  // a large log wanted, the 16 nearest standing trees without one: the gatherer looks further out
  const w = S.createSim(32), pc = w.lay.pile, d = (t) => Math.hypot(t.x - pc.x, t.z - pc.z);
  const hasL = (t) => T.treePieces(w.isl, t).pieces.some((p) => p.key[0] === 'L');
  w.isl.trees.filter((t) => d(t) < 260).sort((a, b) => d(a) - d(b)).slice(0, 40).forEach((t) => { if (hasL(t)) w.world.felled[t.id] = true; });
  const tr = B.treeToFell(w, { L: 1, M: 0, S: 0, K: 0 }, false);
  check('a large log wanted and none in the 16 nearest trees: the nearest tree that has one is chosen', !!tr && hasL(tr), tr ? d(tr).toFixed(0) + ' m' : 'none');
  // a job whose task cannot be made is passed over for the next, never a breather
  const j = S.createSim(2); for (const t of j.isl.trees) j.world.felled[t.id] = true;
  const g = j.settlers.find((s) => s.role === 'gatherer'); g.task = null; B.think(j, g);
  check('a gatherer with no tree to fell takes the next job, not a breather', g.task && g.task.kind !== 'idle' && g.task.kind !== 'chop', g.task && g.task.kind);

  // the seats: on the ground until they are built, a lesson learned from it, the leader moves them up
  // (learning is a roll at the settler's INT/WIS rate, likelier each time: so the same evening, night after night)
  const sat = (sim) => { for (const o of sim.settlers) o.groundMins = D.TUNE.groundLesson + 10; };
  const learned = (sim) => sim.settlers.some((o) => o.beliefs.groundSit && o.beliefs.groundSit.c >= D.TUNE.b.refuse);
  const L = S.createSim(3); let nights = 0;
  while (!learned(L) && nights < 8) { S.runFor(L, 86400 - 600); sat(L); S.runFor(L, 600); nights++; }
  check('an hour a day on the bare ground is learned (groundSit), and the leader puts Log seats second', learned(L) && L.goals.indexOf('seats') === 1, JSON.stringify([nights, L.goals.slice(0, 3)]));
  const N = S.createSim(3); N.sites.push({ id: N.nextId++, type: 'seats', goal: 'seats', x: N.lay.fire.x, z: N.lay.fire.z, yaw: 0, need: ST.costOf('seats'), have: ST.costOf('seats'), prog: 1, hours: 1, done: true, doneT: N.t });
  for (let i = 0; i < 8; i++) { S.runFor(N, 86400 - 600); sat(N); S.runFor(N, 600); }
  check('…and not once the seats are built', !learned(N));
  check('the seats are large 4 ft logs on small cubes, and a seated settler sits on their top', ST.costOf('seats').L4 === 4 && ST.costOf('seats').sS === 8 && Math.abs(ST.SEAT_TOP - 0.41) < 0.02, ST.SEAT_TOP.toFixed(3));

  // the call: refused before phase 1, then a boat with four, rations and the tool crate
  const k = S.createSim(4);
  const early = S.callMainland(k);
  k.phase1 = { t: k.t, done: true };
  const before = S.foodCount(k, 'dried');
  const ok = S.callMainland(k), again = S.callMainland(k);
  S.runFor(k, (D.ARRIVAL_HOURS + 0.1) * 3600);
  check('the call is refused before phase 1 and once made', early === false && ok === true && again === false, [early, ok, again].join(','));
  const rowing = k.boat && k.boat.trip === 'call' && k.boat.leg === 'in' && k.settlers.slice(4).every((s) => s.aboard && s.aboard.m == null) && !D.CRATE_TOOLS.some((t) => k.tools[t]);
  S.runFor(k, 2 * 3600);
  check('…and the rowboat brings four, who step ashore, with ' + D.ARRIVAL_RATIONS + ' dried rations and ' + D.CRATE_LIST + ' in its crate', rowing && !k.boat && k.call.landed != null && k.settlers.length === 8 && k.settlers.every((s) => !s.aboard) && k.crates.length === 1 && S.foodCount(k, 'dried') >= before + D.ARRIVAL_RATIONS - 4 && D.CRATE_TOOLS.every((t) => k.tools[t] && k.tools[t].cond === 100), JSON.stringify({ rowing, boat: k.boat && k.boat.leg, n: k.settlers.length, dried: S.foodCount(k, 'dried'), crates: k.crates.length }));
  const back = S.restore(JSON.parse(JSON.stringify(S.snapshot(k))));
  check('…and a save with eight settlers restores, the newcomers with their own looks', back.settlers.length === 8 && back.settlers[5].look === D.NEWCOMERS[1].look);
  // a save whose crate landed before it held the pier and path tools gets them (no second trip)
  const old = JSON.parse(JSON.stringify(S.snapshot(k)));
  for (const t of ['brace', 'tiller', 'rake', 'tamper']) delete old.tools[t];
  const mig = S.restore(old), pre = JSON.parse(JSON.stringify(S.snapshot(S.createSim(1))));
  check('…and an older save whose crate came ashore has the brace, tiller, rake and tamper in it; one from before the call has none of the crate',
    ['brace', 'tiller', 'rake', 'tamper'].every((t) => mig.tools[t] && mig.tools[t].cond === 100) && !D.CRATE_TOOLS.some((t) => S.restore(pre).tools[t]),
    JSON.stringify(Object.keys(mig.tools)));
  const v1 = JSON.parse(JSON.stringify(S.snapshot(S.createSim(5)))); v1.v = 1;
  let refused = false; try { S.restore(v1); } catch (e) { refused = true; }
  check('a save from before logs and stones by size is refused, not half-loaded', refused);

  // a site with every part delivered stays buildable to the end, however little is left (seed 44 sat
  // at 99% of a lean-to for 20 days: it stopped 0.038 h short, under the 0.05 h margin)
  const nb = S.createSim(2); S.runFor(nb, 600);
  const xs = nb.sites.find((x) => !x.done && nb.goals.includes(x.goal));
  let fin = null;
  if (xs) { xs.have = ST.costOf(xs.type); xs.prog = xs.hours - 0.03; fin = B.buildable(nb).includes(xs); }
  check('a site with all its parts there and 0.03 h of work left is still offered to build', fin === true, xs ? xs.type + ' ' + fin : 'no open site');

  // climbing: a fallen trunk is something to step up onto
  const cl = S.createSim(3);
  while (!Object.keys(cl.world.fallen).length) S.step(cl);
  const id = Object.keys(cl.world.fallen)[0], fa = cl.world.fallen[id];
  const p = T.fallenPieces(cl.isl, cl.isl.trees[id], fa.dir).filter((q2) => q2.key[0] !== 'K' && !fa.taken.includes(q2.i)).sort((u, v) => v.r - u.r)[0];
  const mx = (p.a[0] + p.b[0]) / 2, mz = (p.a[2] + p.b[2]) / 2, ax = p.b[0] - p.a[0], az = p.b[2] - p.a[2], Ln = Math.hypot(ax, az), nx = -az / Ln, nz = ax / Ln;
  // from four starts a step apart in quarters, so one of them puts a foot down on a short log
  // (a limbed tree leaves only its trunk, one 4 ft log a foot through, which one stride can clear)
  const walk = () => {
    let up = 0;
    for (const off of [0, 0.18, 0.36, 0.54]) {
      const st = { x: mx - nx * (4 + off), z: mz - nz * (4 + off), yaw: Math.atan2(nz, nx), speed: 1.3, act: 'walk', mult: 1, look: cl.settlers[0].look };
      const rig = R.makeRig(st, cl.isl);
      for (let i = 0; i < 370; i++) { st.x += nx * 1.3 / 60; st.z += nz * 1.3 / 60; R.updateRig(rig, st, 1 / 60, cl.isl); for (const ft of rig.feet) if (!ft.sw) up = Math.max(up, ft.plant.y - I.heightAt(cl.isl, ft.plant.x, ft.plant.z)); }
    }
    return up;
  };
  const up = walk();
  check('walking across a fallen ' + p.key + ', a foot is planted on it (10 cm or more up)', up >= 0.1, up.toFixed(2) + ' m');
  T.setFallen([]); const flat = walk(); S.updateObstacles(cl);
  check('…and with nothing lying there the same walk stays on the ground (under 3 cm)', flat < 0.03, flat.toFixed(3) + ' m');
});

/* ---------------- rig ---------------- */
section('rig', async () => {
  const R = await import('../src/rig.js'), I = await import('../src/island-terrain.js'), D = await import('../src/data.js');
  const isl = await island(1);
  const look = D.FOUNDERS[1].look, s = look.height;
  const LEN = [[13, 14, 0.45 * s], [14, 15, 0.44 * s], [17, 18, 0.45 * s], [18, 19, 0.44 * s], [5, 6, 0.29 * s], [6, 7, 0.26 * s], [9, 10, 0.29 * s], [10, 11, 0.26 * s]];
  const ACTS = ['idle', 'walk', 'run', 'chop', 'mine', 'pick', 'build', 'cook', 'forage', 'trap', 'eat', 'sit', 'sleep', 'collapsed', 'talk', 'bathe', 'squat', 'fish', 'look', 'maintain', 'drop', 'rope', 'lash'];
  let worst = 0, bad = [], nonFinite = [];
  for (const act of ACTS) {
    const st = { x: isl.camp.x, z: isl.camp.z, yaw: 0.3, speed: act === 'walk' ? 1.6 : act === 'run' ? 3.5 : 0, act, look, carry: act === 'walk' ? { item: 'wood', n: 2 } : null, face: { x: isl.camp.x + 2, z: isl.camp.z } };
    const rig = R.makeRig(st, isl);
    for (let i = 0; i < 100; i++) {
      if (st.speed) { st.x += Math.cos(st.yaw) * st.speed / 60; st.z += Math.sin(st.yaw) * st.speed / 60; }
      R.updateRig(rig, st, i === 0 ? 0 : (i % 7 ? 1 / 60 : 0.1), isl);
      const J = rig.J;
      if (i > 30) for (const [a, b, L] of LEN) { const d = Math.hypot(J[a].x - J[b].x, J[a].y - J[b].y, J[a].z - J[b].z); const e = Math.abs(d - L); if (e > worst) worst = e; if (e > 1e-6 && bad.length < 3) bad.push(act + ' ' + a + '-' + b + ' ' + e.toExponential(1)); }
      const caps = R.rigCapsules(rig);
      if (!caps.every(Number.isFinite)) nonFinite.push(act);
    }
  }
  check('IK bones keep their exact lengths in every activity (after blends settle)', worst < 1e-6, bad.join(' '));
  check('every capsule is finite at dt 0, 1/60 and 0.1', !nonFinite.length, [...new Set(nonFinite)].join(','));
  // walking up a slope: stance ankles sit on the ground
  const path = { x: isl.camp.x, z: isl.camp.z, yaw: Math.atan2(isl.pond.z - isl.camp.z, isl.pond.x - isl.camp.x), speed: 1.6, act: 'walk', look };
  const rig = R.makeRig(path, isl);
  let maxErr = 0, n = 0;
  for (let i = 0; i < 60 * 60; i++) {
    path.x += Math.cos(path.yaw) * 1.6 / 60; path.z += Math.sin(path.yaw) * 1.6 / 60;
    R.updateRig(rig, path, 1 / 60, isl);
    for (let f = 0; f < 2; f++) if (!rig.feet[f].sw) { const a = rig.J[f ? 19 : 15]; const e = Math.abs(a.y - 0.08 * look.height - I.heightAt(isl, a.x, a.z)); maxErr = Math.max(maxErr, e); n++; }
  }
  check('walking 60 s over the island: stance ankles within 0.1 m of the ground', maxErr < 0.1 && n > 1000, maxErr.toFixed(3) + ' over ' + n);
  const strides = rig.steps / 60;
  check('walking cadence is human (0.7-1.2 steps per foot per second)', strides / 2 > 0.7 && strides / 2 < 1.2, (strides / 2).toFixed(2));
});

/* ---------------- carry ---------------- */
// What a settler carries is laid out in the body's frame (rig.js carryLayout): long logs on the right
// shoulder, short pieces and stone across the forearms. Nothing may pass through the trunk or the head
// (CD, 2026-12-06: logs were drawn through the chest), with a negative row for the old layout.
section('carry', async () => {
  const R = await import('../src/rig.js'), M = await import('../src/materials.js'), D = await import('../src/data.js');
  const isl = await island(1), look = D.FOUNDERS[1].look;
  // the trunk as a capsule pelvis-to-chest (r 0.14), the neck chest-to-neck (r 0.07) and the head a ball
  // (r 0.12); an item as a segment
  // (a log along its axis) or a ball (stone) with its own radius
  const segD = (p, a, b) => { const d = [b.x - a.x, b.y - a.y, b.z - a.z], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = Math.max(0, Math.min(1, ((p.x - a.x) * d[0] + (p.y - a.y) * d[1] + (p.z - a.z) * d[2]) / (L2 || 1))); return Math.hypot(p.x - a.x - d[0] * t, p.y - a.y - d[1] * t, p.z - a.z - d[2] * t); };
  const clear = (rig, items) => {
    const J = rig.J, pel = { x: J[0].x, y: J[0].y + 0.1, z: J[0].z }; let worst = 9;
    for (const it of items) {
      const n = it.len ? 9 : 1;
      for (let q = 0; q < n; q++) {
        const t = n > 1 ? q / (n - 1) - 0.5 : 0, p = { x: it.x + it.ax * it.len * t, y: it.y, z: it.z + it.az * it.len * t };
        worst = Math.min(worst, segD(p, pel, J[2]) - 0.14 - it.rad, segD(p, J[2], J[3]) - 0.07 - it.rad, Math.hypot(p.x - J[4].x, p.y - J[4].y, p.z - J[4].z) - 0.12 - it.rad);
      }
    }
    return worst;
  };
  const place = (rig, c) => R.carryLayout(c).map((it) => {
    const J = rig.J, a = J[8], b = J[12], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, o = it.at === 'sh' ? J[9] : it.at === 'handL' ? a : m;
    const fx = Math.cos(rig.yaw), fz = Math.sin(rig.yaw), y = rig.yaw + it.yaw;
    const st = M.isStone(it.k), h = st ? M.STONES[it.k].size[1] : 0;
    return { x: o.x + (fx * it.f - fz * it.r) * rig.s, y: o.y + it.u * rig.s + h / 2, z: o.z + (fz * it.f + fx * it.r) * rig.s, ax: Math.cos(y), az: Math.sin(y), len: st ? 0 : M.logLen(it.k), rad: st ? M.STONES[it.k].size[0] * 0.5 : M.logR(it.k) };
  });
  // the old layout: every log along the way walked at the hands' midpoint, 10 cm ahead
  const old = (rig, c) => { const J = rig.J, m = { x: (J[8].x + J[12].x) / 2, y: (J[8].y + J[12].y) / 2, z: (J[8].z + J[12].z) / 2 }, fx = Math.cos(rig.yaw), fz = Math.sin(rig.yaw); return Object.keys(c.load).map((k) => ({ x: m.x + fx * 0.1, y: m.y + M.logR(k), z: m.z + fz * 0.1, ax: fx, az: fz, len: M.logLen(k), rad: M.logR(k) })); };
  const LOADS = [{ S8: 1 }, { S6: 1 }, { K8: 12 }, { K4: 12 }, { S3: 2 }, { S2: 4 }, { M2: 1 }, { K2: 12 }, { sS: 4 }, { sM: 2 }, { sL: 1 }, { S8: 1, sS: 2 }];
  let worst = 9, at = '', worstOld = 9; const styles = {};
  for (const load of LOADS) {
    const c = { load }, st = { x: isl.camp.x, z: isl.camp.z, yaw: 0.7, speed: 1.6, act: 'walk', look, carry: c };
    const rig = R.makeRig(st, isl);
    for (let i = 0; i < 180; i++) {
      st.x += Math.cos(st.yaw) * 1.6 / 60; st.z += Math.sin(st.yaw) * 1.6 / 60; R.updateRig(rig, st, 1 / 60, isl);
      if (i < 30) continue;
      const w = clear(rig, place(rig, c)); if (w < worst) { worst = w; at = JSON.stringify(load); }
      if (load.S8 === 1 && !load.sS) worstOld = Math.min(worstOld, clear(rig, old(rig, c)));
    }
    styles[JSON.stringify(load)] = R.carryStyle(c);
  }
  check('carry: nothing carried passes through the trunk or the head while walking (12 loads)', worst > 0, worst.toFixed(3) + ' m at ' + at);
  check('carry (negative): the old layout put an 8 ft log through the chest', worstOld < 0, worstOld.toFixed(3));
  check('carry: logs 4 ft and longer go on the shoulder, shorter ones, sticks and stone in the arms', styles['{"S8":1}'] === 'shoulder' && styles['{"K4":12}'] === 'shoulder' && styles['{"S3":2}'] === 'arms' && styles['{"K2":12}'] === 'arms' && styles['{"sS":4}'] === 'arms' && R.carryStyle({ load: { M8: 1 }, drag: true }) === 'drag', JSON.stringify(styles));
  const lay = R.carryLayout({ load: { S2: 3, sS: 2 } });
  check('carry: every carried thing has its own mesh variant, its place in the load (not where it is)', lay.length === 5 && lay.every((it, i) => it.v === i), JSON.stringify(lay.map((it) => it.v)));
  // the arms are zmh-anim's (carryArms, setDownArms), worn on the gait: walking with an armful the wrists
  // hold it in front at the kit's grips, a dragged log hangs from a straight right arm behind the hip, and
  // a settler setting an armful down squats until the hands are at the ground in front
  const A = await import('../src/anim-moves.js'), { heightAt } = await import('../src/island-terrain.js');
  const walkRig = (c, act = 'walk', n = 120) => {
    const st = { x: isl.camp.x, z: isl.camp.z, yaw: 0.7, speed: act === 'walk' ? 1.6 : 0, act, look, carry: c };
    const rig = R.makeRig(st, isl);
    for (let i = 0; i < n; i++) { if (act === 'walk') { st.x += Math.cos(st.yaw) * 1.6 / 60; st.z += Math.sin(st.yaw) * 1.6 / 60; } R.updateRig(rig, st, 1 / 60, isl); }
    return rig;
  };
  const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const fr = (rig) => ({ fw: { x: Math.cos(rig.yaw), y: 0, z: Math.sin(rig.yaw) }, rt: { x: -Math.sin(rig.yaw), y: 0, z: Math.cos(rig.yaw) } });
  const ar = walkRig({ load: { S2: 3 } }), F = fr(ar), G = A.carryGrips('arms', ar.J[0], F.fw, F.rt, ar.s);
  const eArms = Math.max(d3(ar.J[7], G.gL), d3(ar.J[11], G.gR));
  const dr = walkRig({ load: { M8: 1 }, drag: true }), FD = fr(dr), behind = (dr.J[12].x - dr.J[0].x) * FD.fw.x + (dr.J[12].z - dr.J[0].z) * FD.fw.z, armLen = d3(dr.J[9], dr.J[11]);
  check('carry: the arms are zmh-anim carryArms on the gait (an armful at the kit grips, a drag from a straight right arm behind the hip)',
    eArms < 0.03 && behind < -0.1 && armLen > 0.5, `armful wrists ${(eArms * 100).toFixed(1)} cm off; drag hand ${(behind * 100).toFixed(0)} cm ahead of the pelvis, arm ${(armLen * 100).toFixed(0)} cm`);
  const sd = walkRig({ load: { S2: 3 } }, 'drop', 75), g = heightAt(isl, sd.x, sd.z), handY = (sd.J[7].y + sd.J[11].y) / 2 - g;
  const held = walkRig({ load: { S2: 3 } }, 'idle', 75), heldY = (held.J[7].y + held.J[11].y) / 2 - g;
  check('carry: setting an armful down (drop) squats until the hands are at the ground in front (zmh-anim setDownArms)', handY < 0.25 && heldY > 0.8, `hands ${handY.toFixed(2)} m over the ground setting down, ${heldY.toFixed(2)} m holding`);
});

/* ---------------- crossings ---------------- */
// Getting past what lies across the way (the CD, 2026-12-06): a settler whose walk crosses a fallen
// log stops square to it, plays zmh-anim's pass at the crossing (passPlace / passPose), and walks on
// from the far side; the router pays the pass's time for the cells the log lies in; a save taken
// half way over finishes the same.
section('crossings', async () => {
  const S = await simAshore(), R = await import('../src/rig.js'), T = await import('../src/trees.js'), A = await import('../src/anim-moves.js');
  const { heightAt } = await import('../src/island-terrain.js');
  const sim = S.createSim(3);
  while (!Object.keys(sim.world.fallen).length) S.step(sim);
  const id = Object.keys(sim.world.fallen)[0], fa = sim.world.fallen[id];
  const p = T.fallenPieces(sim.isl, sim.isl.trees[id], fa.dir).filter((q) => q.key[0] !== 'K' && !fa.taken.includes(q.i)).sort((u, v) => v.r - u.r)[0];
  const mx = (p.a[0] + p.b[0]) / 2, mz = (p.a[2] + p.b[2]) / 2, ax = p.b[0] - p.a[0], az = p.b[2] - p.a[2], Ln = Math.hypot(ax, az), nx = -az / Ln, nz = ax / Ln;
  const s = sim.settlers[0];
  // a walk straight across the middle of the log, 7 m each side, on a path of its own (no router)
  const send = (o) => {
    const t = o.settlers[0]; t.x = mx - nx * 7; t.z = mz - nz * 7; t.carry = null; t.pass = null; t.plan = [];
    const to = { x: mx + nx * 7, z: mz + nz * 7 };
    // pinned: an order a bedtime does not cut short (since step E2 the first tree on seed 3 falls at 23:34)
    t.task = { kind: 'wander', label: 'cross', steps: [{ do: 'go', to, path: [to], pi: 0 }], i: 0, started: o.t, pinned: true };
  };
  send(sim);
  const side = (o) => (o.x - mx) * nx + (o.z - mz) * nz;
  let seen = null, ticks = 0, snap = null, snapTick = 0, rig = null, prev = null, worst = 9;
  const segD = (q) => { const L2 = ax * ax + az * az, t = Math.max(0, Math.min(1, ((q.x - p.a[0]) * ax + (q.z - p.a[2]) * az) / L2)); const y = p.a[1] + (p.b[1] - p.a[1]) * t; return Math.hypot(q.x - p.a[0] - ax * t, q.y - y, q.z - p.a[2] - az * t); };
  for (let i = 0; i < 400 && side(s) < 6.5; i++) {
    for (const o of sim.settlers) for (const k in o.m) o.m[k] = 100;
    S.step(sim);
    if (s.pass) {
      seen = seen || { name: s.pass.name, from: side(s) }; ticks++;
      if (!snap && s.pass.t > s.pass.period / 2) { snap = JSON.parse(JSON.stringify(S.snapshot(sim))); snapTick = sim.tick; }
      const v = R.viewOf(s, prev, 1, 1, sim); if (!rig) rig = R.makeRig(v, sim.isl);
      R.updateRig(rig, v, S.TICK / 48, sim.isl);
      if (rig.blendT >= 1) for (const j of [15, 16, 19, 20]) worst = Math.min(worst, segD(rig.J[j]) - p.r);
    }
    prev = { x: s.x, z: s.z, pass: s.pass && { ...s.pass } };
  }
  const y = (p.a[1] + p.b[1]) / 2 - heightAt(sim.isl, mx, mz), want = A.passFor({ under: Math.max(0, y - p.r), top: y + p.r }, s.look.height || 1);
  check('a walk across a fallen ' + p.key + ' plays the zmh-anim pass ' + want + ' at it, square on, and goes on beyond', seen && seen.name === want && ticks > 5 && side(s) > 6.5,
    JSON.stringify({ seen, ticks, side: +side(s).toFixed(2) }));
  check('…the feet stay out of the log all the way over (the pass placed where the log is)', worst > -0.03, (worst * 100).toFixed(1) + ' cm');
  // a save half way over loads still in the pass and finishes exactly where the unbroken run did
  let same = false, why = 'no snapshot taken mid-pass';
  if (snap) {
    const r2 = S.restore(snap), s2 = r2.settlers[0], still = !!s2.pass;
    while (r2.tick < sim.tick) { for (const o of r2.settlers) for (const k in o.m) o.m[k] = 100; S.step(r2); }
    same = still && s2.x === s.x && s2.z === s.z;
    why = JSON.stringify({ still, snapTick, end: sim.tick, d: Math.hypot(s2.x - s.x, s2.z - s.z) });
  }
  check('…and a save taken half way over loads still in the pass and ends where the unbroken run did', same, why);
  // the router pays for it: a cell the log lies in costs the pass's time over its plain ground
  const c = sim.nav.cellOf(mx, mz), extra = sim.nav.cost[c] - sim.nav.base[c], cost = A.passCost(want) * S.PASS_COST_UNIT;
  check('the router pays a log cells the pass time (' + A.passCost(want).toFixed(1) + ' s)', Math.abs(extra - cost) < 1e-6, extra.toFixed(3) + ' vs ' + cost.toFixed(3));
  // a load in the arms gets over a log only where the pass is a step: across a log held waist high (a
  // climb-over), a settler with empty hands climbs it and one with an armful does not try
  const gm = heightAt(sim.isl, mx, mz), bar = { key: 'L8', r: 0.25, a: [mx - ax / Ln * 3, gm + 0.45, mz - az / Ln * 3], b: [mx + ax / Ln * 3, gm + 0.45, mz + az / Ln * 3] };
  const over = (load) => {
    const o = S.createSim(3); while (!Object.keys(o.world.fallen).length) S.step(o);
    send(o); if (load) o.settlers[0].carry = { load };
    let name = null;
    for (let i = 0; i < 400 && side(o.settlers[0]) < 6.5; i++) { for (const q of o.settlers) for (const k in q.m) q.m[k] = 100; S.setAcross(o, [bar]); S.step(o); if (o.settlers[0].pass) name = o.settlers[0].pass.name; }
    return name;
  };
  const bare = over(null), laden = over({ S2: 3 });
  check('over a log held waist high empty hands climb (climb-over), an armful does not try', bare === 'climb-over' && laden === null, JSON.stringify({ bare, laden }));
  // a standing tree's low limb: ducked under at head height, a lower one walked through as before
  // (assumed, not decided: a limb below head height is part of the tree)
  const lim = S.createSim(1), I2 = await import('../src/island-terrain.js');
  const find = (want) => {
    for (const t of lim.isl.trees) {
      const P = T.treePieces(lim.isl, t).pieces, g = I2.heightAt(lim.isl, t.x, t.z);
      for (const L of T.treeLimbs(lim.isl, t)) for (const i of L.pieces) {
        const q = P[i], hl = Math.hypot(q.b[0] - q.a[0], q.b[2] - q.a[2]);
        if (q.key[0] === 'K' || hl < 0.5 || Math.abs(q.b[1] - q.a[1]) > 0.8 * hl) continue;
        const my = (q.a[1] + q.b[1]) / 2, mx3 = (q.a[0] + q.b[0]) / 2, mz3 = (q.a[2] + q.b[2]) / 2, n3x = -(q.b[2] - q.a[2]) / hl, n3z = (q.b[0] - q.a[0]) / hl;
        // on open walkable ground all the way across, clear of the trunk
        if (Math.hypot(mx3 - t.x, mz3 - t.z) < 1.5 || [-6, -3, 0, 3, 6].some((d) => !Number.isFinite(lim.nav.costAt(mx3 + n3x * d, mz3 + n3z * d)))) continue;
        const up = g + my - I2.heightAt(lim.isl, mx3, mz3);   // over the ground where it is crossed
        if (A.passFor({ under: up - q.dia / 2, top: up + q.dia / 2 }) === want) return { t, q, g };
      }
    }
    return null;
  };
  const under = (hit) => {
    if (!hit) return 'no such limb';
    const { q } = hit, mx2 = (q.a[0] + q.b[0]) / 2, mz2 = (q.a[2] + q.b[2]) / 2, bx = q.b[0] - q.a[0], bz = q.b[2] - q.a[2], bl = Math.hypot(bx, bz), nx2 = -bz / bl, nz2 = bx / bl;
    const o = S.createSim(1), t0 = o.settlers[0];
    t0.x = mx2 - nx2 * 6; t0.z = mz2 - nz2 * 6; t0.carry = null; t0.plan = [];
    const to = { x: mx2 + nx2 * 6, z: mz2 + nz2 * 6 };
    t0.task = { kind: 'wander', label: 'under', steps: [{ do: 'go', to, path: [to], pi: 0 }], i: 0, started: o.t };
    S.setAcross(o, []);
    let name = null;
    for (let i = 0; i < 300 && (t0.x - mx2) * nx2 + (t0.z - mz2) * nz2 < 5.5; i++) { for (const w of o.settlers) for (const k in w.m) w.m[k] = 100; S.step(o); if (t0.pass) name = t0.pass.name; }
    return name;
  };
  const head = under(find('duck-head')), chest = under(find('duck-chest'));
  check('under a standing tree limb at head height a settler ducks (duck-head); under one at chest height walks through as before', head === 'duck-head' && chest === null, JSON.stringify({ head, chest }));
  // walking round a trunk or a rock: a walk aimed straight through one passes beside it
  {
    const o = S.createSim(1), w = o.settlers[0];
    const tr = o.isl.trees.find((t) => [-6, -3, 0, 3, 6].every((d) => [[1, 0], [0, 1]].every(([ex, ez]) => Number.isFinite(o.nav.costAt(t.x + ex * d, t.z + ez * d))))
      && S.solidsNear(o, o.nav.cellOf(t.x, t.z)).filter((q) => Math.hypot(q.x - t.x, q.z - t.z) < 3).length === 1);
    const r = T.treePieces(o.isl, tr).baseDia / 2;
    w.x = tr.x - 6; w.z = tr.z; w.carry = null; w.plan = [];
    const to = { x: tr.x + 6, z: tr.z };
    w.task = { kind: 'wander', label: 'round', steps: [{ do: 'go', to, path: [to], pi: 0 }], i: 0, started: o.t };
    S.setAcross(o, []);
    let closest = 99;
    for (let i = 0; i < 400 && w.x < tr.x + 5.5; i++) { for (const v of o.settlers) for (const k in v.m) v.m[k] = 100; S.step(o); closest = Math.min(closest, Math.hypot(w.x - tr.x, w.z - tr.z)); }
    check('a walk aimed through a tree trunk goes round it, a body breadth clear, and on to where it was going', closest >= r + 0.3 && w.x >= tr.x + 5.5, JSON.stringify({ closest: +closest.toFixed(2), r: +r.toFixed(2), x: +(w.x - tr.x).toFixed(2) }));
  }
});

/* ---------------- ledges ---------------- */
// Rock ledges (the CD, 2026-12-07: rocks and ledges; new islands only): a new game's island is the
// island kit's version 2 with its ledges, a save from before them keeps version 1; a walk across a
// ledge steps up a low one and walks down off it, climbs up a waist-high one and climbs down off it
// (turning round on the top first), and goes round one too high to climb or one it cannot climb with
// a load; the router pays the climbs' time for the cells under it; a save taken mid-turn ends the same.
section('ledges', async () => {
  const S = await simAshore(), R = await import('../src/rig.js'), T = await import('../src/trees.js'), A = await import('../src/anim-moves.js');
  const I = await import('../src/island-terrain.js');
  const sim0 = S.createSim(1), sim2 = S.createSim(1, { islandV: 2 });
  const old = JSON.parse(JSON.stringify(S.snapshot(sim0))); delete old.islandV;
  const r1 = S.restore(old), r2 = S.restore(JSON.parse(JSON.stringify(S.snapshot(sim0)))), r3 = S.restore(JSON.parse(JSON.stringify(S.snapshot(sim2))));
  check('a new game is on the island kit\'s version 3 with its ledges and its beach; a save from before the ledges loads on version 1, one from before the beach on 2, a new save on 3',
    sim0.islandV === 3 && sim0.isl.version === 3 && sim0.isl.ledges.length >= 16 && !!sim0.isl.beach && r1.isl.version === 1 && r1.isl.ledges.length === 0 && r1.islandV === 1 && r3.isl.version === 2 && !r3.isl.beach && r3.isl.ledges.length === sim0.isl.ledges.length && r2.isl.version === 3 && r2.isl.ledges.length === sim0.isl.ledges.length,
    JSON.stringify({ v: sim0.isl.version, n: sim0.isl.ledges.length, old: [r1.isl.version, r1.islandV, r1.isl.ledges.length], v2: r3.isl.version, now: [r2.isl.version, r2.isl.ledges.length] }));
  check('…and version 1 is the same ground and trees under them as version 2', Buffer.from(r1.isl.h.buffer).equals(Buffer.from(sim2.isl.h.buffer)) && JSON.stringify(r1.isl.trees) === JSON.stringify(sim2.isl.trees));
  // a test ledge 5 m long and 4 deep on open level grass near the camp (none of the island's own: those
  // keep 62 m off), crossed along its depth from 7 m before it to 7 m beyond
  const isl = sim0.isl, clear = (x, z) => isl.trees.every((t) => Math.hypot(t.x - x, t.z - z) > 4) && isl.rocks.every((r) => Math.hypot(r.x - x, r.z - z) > 4) && isl.bushes.every((b) => Math.hypot(b.x - x, b.z - z) > 3);
  let O = null;
  // (the ground under it level to 3 cm, so every face is in the pass's fit; open, walkable ground 9 m
  // round it for the walks across and round)
  for (let d = 66; d < 400 && !O; d += 6) for (let a = 0; a < 6.28 && !O; a += 0.07) {
    const x = isl.camp.x + Math.cos(a) * d, z = isl.camp.z + Math.sin(a) * d, g = I.heightAt(isl, x, z);
    if (!Number.isFinite(sim0.nav.costAt(x, z)) || isl.ledges.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + 12)) continue;
    const level = [-2.5, -1.25, 0, 1.25, 2.5].every((e) => [-2, -1, 0, 1, 2].every((k) => Math.abs(I.heightAt(isl, x + e, z + k) - g) < 0.03));
    const open = level && [-9, -6, -3, 0, 3, 6, 9].every((k) => [-6, -3, 0, 3, 6].every((e) => { const px = x + e, pz = z + k; return ![I.COVER.SEA, I.COVER.POND, I.COVER.RIVER, I.COVER.CLIFF].includes(I.coverAt(isl, px, pz)) && Number.isFinite(sim0.nav.costAt(px, pz)) && clear(px, pz); }));
    if (open) O = { x, z, g };
  }
  if (!O) { check('found open level grass for the test ledge', false, 'none'); return; }
  const mk = (rise) => ({ id: 0, kind: 'test', band: 'test', x: O.x, z: O.z, yaw: 0, len: 5, depth: 4, top: O.g + rise, r: Math.hypot(5, 4) / 2 });
  const inside = (Lg, x, z) => Math.abs(x - Lg.x) < Lg.len / 2 && Math.abs(z - Lg.z) < Lg.depth / 2;
  const run = (rise, { load = null, snapAt = null, a = 0.4, b = 0.4 } = {}) => {
    const o = S.createSim(1), Lg = mk(rise); o.isl.ledges = [Lg]; S.updateObstacles(o);
    // a straight leg from 7 m before the ledge to 7 m beyond, crossing its near side at x + a and its far side at x + b
    const k = (b - a) / 4;
    const w = o.settlers[0]; w.x = O.x + a - k * 5; w.z = O.z - 7; w.carry = load ? { load } : null; w.plan = []; w.pass = null;
    const to = { x: O.x + b + k * 5, z: O.z + 7 };
    w.task = { kind: 'wander', label: 'ledge', steps: [{ do: 'go', to, path: [to], pi: 0 }], i: 0, started: o.t };
    S.setAcross(o, []);
    const seen = [], out = { seen, turned: false, inside: 0, onTop: [], worst: 9, snap: null };
    let rig = null, prev = null;
    for (let i = 0; i < 900 && w.z < O.z + 6.5; i++) {
      for (const v of o.settlers) for (const k in v.m) v.m[k] = 100;
      S.step(o);
      if (w.pass) { if (seen[seen.length - 1] !== w.pass.name) seen.push(w.pass.name); if (w.pass.t < 0) out.turned = true; if (snapAt && w.pass.name === snapAt && w.pass.t < 0 && !out.snap) out.snap = { s: JSON.parse(JSON.stringify(S.snapshot(o))), led: Lg }; }
      if (inside(Lg, w.x, w.z)) { out.inside++; out.onTop.push(T.surfaceAt(o.isl, w.x, w.z) - Lg.top); }
      const v = R.viewOf(w, prev, 1, 1, o); if (!rig) rig = R.makeRig(v, o.isl);
      R.updateRig(rig, v, S.TICK / 48, o.isl);
      if (rig.blendT >= 1) for (const j of [15, 19]) { const p = rig.J[j]; if (Math.abs(p.x - Lg.x) < Lg.len / 2 - 0.12 && Math.abs(p.z - Lg.z) < Lg.depth / 2 - 0.12) out.worst = Math.min(out.worst, p.y - Lg.top); }
      prev = { x: w.x, z: w.z, pass: w.pass && { ...w.pass } };
    }
    out.beyond = w.z >= O.z + 6.5; out.o = o; out.w = w;
    return out;
  };
  const low = run(0.22), climb = run(0.985), high = run(1.3), laden = run(0.985, { load: { S2: 1 } });
  check('a ledge 0.22 m high: a step up onto it (zmh-anim step-up made for its height), walked off the far side, and on beyond', JSON.stringify(low.seen) === '["step-up"]' && low.beyond && low.inside > 0, JSON.stringify({ seen: low.seen, beyond: low.beyond, inside: low.inside }));
  check('a ledge 0.985 m high: climb-up onto it, turned round on the top, climb-down off it facing it, and on beyond', JSON.stringify(climb.seen) === '["climb-up","climb-down"]' && climb.turned && climb.beyond, JSON.stringify({ seen: climb.seen, turned: climb.turned, beyond: climb.beyond }));
  check('…standing on the top between (surfaceAt is the top) with the ankles never in the rock', climb.onTop.length > 0 && climb.onTop.every((d) => Math.abs(d) < 1e-9) && climb.worst > -0.06, JSON.stringify({ n: climb.onTop.length, worst: +climb.worst.toFixed(3) }));
  // a leg that would climb up the middle of one side and come down 0.3 m from a corner of the other
  // (no pass that close to an end): not climbed at all, rather than climbed and jumped off
  const corner = run(0.985, { a: -1, b: 2.2 });
  check('a ledge 1.3 m high (no pass made for it), the climbable one with a load, and one whose way off is at a corner: walked round, never on it, and on beyond',
    [high, laden, corner].every((r) => r.seen.length === 0 && r.inside === 0 && r.beyond),
    JSON.stringify({ high: [high.seen, high.inside, high.beyond], laden: [laden.seen, laden.inside, laden.beyond], corner: [corner.seen, corner.inside, corner.beyond] }));
  // a waypoint on top of a ledge with no way up (the router's path runs through its cells at the price of
  // walking round): skipped, not walked round to one corner and back to the other for hours (seed 5 on
  // 2026-12-10, Kit, 12 game hours, 81 waypoints); a walk that ends on the top ends at a corner
  {
    const o = S.createSim(1), Lg = mk(1.3); o.isl.ledges = [Lg]; S.updateObstacles(o); S.setAcross(o, []);
    const w = o.settlers[0]; w.carry = null; w.plan = []; w.pass = null;
    const walk = (from, path) => {
      w.x = from.x; w.z = from.z; const st = { do: 'go', to: path[path.length - 1], path: path.map((p) => ({ ...p })), pi: 0 };
      w.task = { kind: 'wander', label: 'ledge', steps: [st], i: 0, started: o.t };
      let i = 0, most = 0, onIt = 0; for (; i < 400 && w.task && w.task.steps[0] === st && st.pi < st.path.length; i++) {
        for (const v of o.settlers) for (const k in v.m) v.m[k] = 100;
        S.step(o); most = Math.max(most, st.path.length); if (inside(Lg, w.x, w.z)) onIt++;
      }
      return { ticks: i, most, onIt, at: { x: w.x, z: w.z } };
    };
    // from in front of the near corner, a point on the top 1 m in from it, then on to beyond the far side
    const top = { x: O.x + 1.5, z: O.z - 1 }, beyond = { x: O.x, z: O.z + 7 };
    const a = walk({ x: O.x + 1.5, z: O.z - 6 }, [top, beyond]);
    const endsOn = walk({ x: O.x + 1.5, z: O.z - 6 }, [top]);
    const cornerD = Math.min(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => Math.hypot(endsOn.at.x - (Lg.x + u * (Lg.len / 2 + 0.8)), endsOn.at.z - (Lg.z + v * (Lg.depth / 2 + 0.8)))));
    check('a waypoint on top of a ledge 1.3 m high (no way up): skipped, never on the ledge, and on beyond in minutes; a walk that ends on the top ends at a corner',
      a.ticks < 120 && a.most <= 4 && a.onIt === 0 && Math.hypot(a.at.x - beyond.x, a.at.z - beyond.z) < 0.5 && endsOn.ticks < 120 && endsOn.onIt === 0 && cornerD < 0.3,
      JSON.stringify({ a, endsOn, cornerD }));
  }
  // the router: the cells under a climbable ledge cost the two climbs' time
  {
    const o = climb.o, c = o.nav.cellOf(O.x, O.z), extra = o.nav.cost[c] - o.nav.base[c], h = 0.985;
    const want = (A.passCost('climb-up', 1.4, h) + A.passCost('climb-down', 1.4, h)) * S.PASS_COST_UNIT;
    check('the router pays a climbable ledge\'s cells the climb up and down (' + (want / S.PASS_COST_UNIT).toFixed(1) + ' s)', Math.abs(extra - want) / want < 0.05, extra.toFixed(3) + ' vs ' + want.toFixed(3));
  }
  // a save taken while turning to climb down ends where the unbroken run did
  {
    const a = run(0.985, { snapAt: 'climb-down' });
    let same = false, why = 'no snapshot mid-turn';
    if (a.snap) {
      const b = S.restore(a.snap.s); b.isl.ledges = [a.snap.led]; S.updateObstacles(b);
      const w2 = b.settlers[0];
      while (b.tick < a.o.tick) { for (const v of b.settlers) for (const k in v.m) v.m[k] = 100; S.setAcross(b, []); S.step(b); }
      same = w2.x === a.w.x && w2.z === a.w.z; why = JSON.stringify({ d: Math.hypot(w2.x - a.w.x, w2.z - a.w.z) });
    }
    check('…and a save taken while turning to climb down loads mid-turn and ends where the unbroken run did', same, why);
  }
});

/* ---------------- steps ---------------- */
// The steps the settlers build up the scarp (the CD, 2026-12-07: "Both", the scarp first): steps.js finds
// a flight near the falls on every island, its treads zmh-anim can climb and never under the ground;
// the leader puts it on the goals board once phase 1 is done and the pond seen; it is built with
// labour only; once built the router takes it where it is quicker (a link from the stairs' start to
// their end, priced at the pass), and a walker goes up it with zmh-anim's stairs made for that flight
// and down it with stairs-down, feet on the treads; a save taken on the flight ends where the unbroken
// run did. Each check has a negative row (unbuilt steps are never taken).
section('steps', async () => {
  const S = await simAshore(), R = await import('../src/rig.js'), St = await import('../src/steps.js'), N = await import('../src/nav.js');
  const I = await import('../src/island-terrain.js'), A = await import('../src/anim-moves.js'), B = await import('../src/brain.js');
  // where: seeds 1-10, each searched once
  const bad = [], found = {}; let worstMs = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const o = S.createSim(seed), t0 = Date.now(), F = St.scarpStairs(o.isl, o.nav); worstMs = Math.max(worstMs, Date.now() - t0);
    if (!F) { bad.push(seed + ': none'); continue; }
    found[seed] = F;
    try { A.flightOf({ rises: F.rises.map((r) => r / 1.06), tread: F.tread / 1.06 }); A.flightOf({ rises: F.rises.map((r) => r / 0.95), tread: F.tread / 0.95 }); } catch (e) { bad.push(seed + ': ' + e.message); }
    const ux = Math.cos(F.yaw), uz = Math.sin(F.yaw), nx = -uz, nz = ux;
    for (const t of St.stairTreads(F)) {
      let g = -1e9; for (const k of [-St.STAIR.clear, 0, St.STAIR.clear]) g = Math.max(g, I.heightAt(o.isl, t.x + nx * k, t.z + nz * k));
      if (t.top < g - 0.03) { bad.push(seed + ': tread ' + (t.along / F.tread - 0.5).toFixed(0) + ' under the ground by ' + (g - t.top).toFixed(2)); break; }
    }
    const fa = o.isl.falls, fx = fa.bottom.x - fa.top.x, fz = fa.bottom.z - fa.top.z;
    for (const t of St.stairTreads(F)) {
      const k = Math.max(0, Math.min(1, ((t.x - fa.top.x) * fx + (t.z - fa.top.z) * fz) / (fx * fx + fz * fz)));
      if (Math.hypot(t.x - fa.top.x - fx * k, t.z - fa.top.z - fz * k) < 8) { bad.push(seed + ': a tread under 8 m from the falls'); break; }
    }
    const top = F.y + F.rises.reduce((u, r) => u + r, 0);
    if (top - F.y < 0.8 * (o.isl.falls.top.y - o.isl.falls.bottom.y)) bad.push(seed + ': climbs ' + (top - F.y).toFixed(1) + ' of the falls\' ' + (o.isl.falls.top.y - o.isl.falls.bottom.y).toFixed(1));
  }
  check('a flight up the scarp on seeds 1-10: rises zmh-anim makes stairs for (at scale 0.95-1.06), every tread over the ground, climbing most of the falls\' drop', !bad.length, bad.join('; '));
  check('…found in under 3 s an island', worstMs < 3000, worstMs + ' ms');

  // the leader proposes it at the review once phase 1 is done and the pond seen (his own idea, TUNE.c.stepsOwn
  // hours a week, the climbs it would save on top), and the site keeps its flight
  {
    const CO = await import('../src/colony.js'), T = (await import('../src/data.js')).TUNE;
    // a camp whose fire is built and whose other goals are met (the goals board holds only what is left), at noon
    const camp = () => {
      const o = S.createSim(1); o.goals = []; o.t = Math.floor(o.t / 86400) * 86400 + 86400 + 12 * 3600;
      o.sites.push({ id: o.nextId++, type: 'campfire', goal: 'campfire', x: o.isl.camp.x, z: o.isl.camp.z, yaw: 0, need: {}, have: {}, prog: 1, hours: 1, done: true });
      return o;
    };
    const p1 = { done: true, t: 0, day: 1 };
    const n1 = camp(); B.leaderTick(n1); const before = n1.goals.includes('steps');
    const n2 = camp(); n2.discovered.pond = 1; B.leaderTick(n2); const noPhase = n2.goals.includes('steps');
    const n3 = camp(); n3.phase1 = p1; B.leaderTick(n3); const noPond = n3.goals.includes('steps');
    const o = camp(); o.phase1 = p1; o.discovered.pond = 1; B.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'steps');
    check('the leader puts steps up the scarp on the goals board at the day\'s review once phase 1 is done and the pond seen (neither alone), and its site holds the flight', !before && !noPhase && !noPond && o.goals.includes('steps') && x && JSON.stringify(x.stair) === JSON.stringify(found[1]) && x.hours > 0,
      JSON.stringify({ before, noPhase, noPond, after: o.goals.includes('steps'), site: !!x }));
    o.goals = o.goals.filter((g) => g !== 'steps'); o.colony.review = 0; B.leaderTick(o);
    check('…once: taken off the board it stays off', !o.goals.includes('steps'));
    // its hours: the leader's own TUNE.c.stepsOwn, and the climbs between the foot of the scarp and the land above
    // it (a leg from one side to the other) times the share of a climb the flight saves (its time against the
    // way round from its foot to its top, 0.4-0.8 on seeds 1-6)
    const F1 = found[1], L1 = St.stairLinks(F1)[0], c = camp(), save = CO.stepsSave(c);
    const sides = [CO.sideOf(c, L1.from), CO.sideOf(c, L1.to), CO.sideOf(c, c.lay.fire)];
    const v = c.settlers[0], leg = (a, b, h) => { v.x = b.x; v.z = b.z; CO.noteLeg(c, v, { w0: [a.x, a.z], wt: h * 3600 }, { kind: 'gather' }); };
    leg(c.lay.fire, L1.to, 2); leg(L1.to, L1.from, 1); leg(c.lay.fire, L1.from, 5);   // up, down, and a walk below
    const R = c.colony.days.find((q) => q.d === S.dayOf(c)), climb = R && R.climb;
    c.t += 86400; const sc = CO.PROJECT_OF.steps.score(c);
    check('…worth ' + T.c.stepsOwn + ' h a week of the leader\'s own, and the climbs up and down the scarp times the share the flight saves (' + save.toFixed(2) + '); a walk below it is no climb', sides.join() === 'down,up,down' && save > 0.4 && save < 0.8 && climb === 3 && Math.abs(sc.h - (T.c.stepsOwn + 3 * T.c.days * save)) < 1e-9 && /climbing the scarp/.test(sc.why),
      JSON.stringify({ sides, save, climb, sc }));
    check('…built with labour only: nothing to bring, every tread ready', S.wanted(x).length === 0 && S.readyParts(x) === x.stair.rises.length && S.partCount(x) === x.stair.rises.length);
  }

  // the router and a walk up and down
  const F = found[1], o0 = S.createSim(1);
  const L = St.stairLinks(F, 7), up = L[0], ux = Math.cos(F.yaw), uz = Math.sin(F.yaw);
  const below = N.nearestPassable(o0.nav, { x: up.from.x - ux * 12, z: up.from.z - uz * 12 }), above = N.nearestPassable(o0.nav, { x: up.to.x + ux * 12, z: up.to.z + uz * 12 });
  const build = (o, done) => {
    o.sites.push({ id: 7, type: 'steps', goal: 'steps', x: F.x, z: F.z, yaw: F.yaw, stair: F, need: {}, have: {}, prog: done ? 1 : 0, hours: 1, done });
    S.updateLinks(o);
  };
  {
    const o = S.createSim(1); build(o, false);
    const p0 = N.findPath(o.nav, below, above), t0 = N.pathTime(o.nav, [below, ...p0]);
    const k = S.createSim(1); build(k, true);
    const p1 = N.findPath(k.nav, below, above), t1 = N.pathTime(k.nav, [below, ...p1]);
    const linked = p1.filter((q) => q.link != null), ends = p1.filter((q) => q.linkEnd != null);
    check('built, the router takes the steps up (one link, its start and end kept through string pulling) and the way is quicker', linked.length === 1 && linked[0].link === 14 && ends.length === 1 && Math.hypot(linked[0].x - up.from.x, linked[0].z - up.from.z) < 1e-6 && t1 < t0,
      JSON.stringify({ links: linked.length, ends: ends.length, hours: [(t0 / 3600).toFixed(2), (t1 / 3600).toFixed(2)] }));
    check('…unbuilt, never: no link in the walking map and none in the way', !p0.some((q) => q.link != null || q.linkEnd != null) && o.nav.links.length === 0);
    const p2 = N.findPath(k.nav, above, below);
    check('…and down: the way down is the stairs-down link', p2.filter((q) => q.link != null).map((q) => q.link).join() === '15');
  }
  // on every island, both ways: each leg of the way but the flight itself on ground a settler can walk
  // (the island's 2 m map, every half metre), so a pulled line never cuts down the scarp to a link's end
  {
    const bad2 = [];
    for (let seed = 1; seed <= 10; seed++) {
      const o = S.createSim(seed), G = found[seed]; if (!G) continue;
      o.sites.push({ id: 3, type: 'steps', goal: 'steps', x: G.x, z: G.z, yaw: G.yaw, stair: G, need: {}, have: {}, prog: 1, hours: 1, done: true }); S.updateLinks(o);
      const [u] = St.stairLinks(G, 3), gx = Math.cos(G.yaw), gz = Math.sin(G.yaw);
      const lo = N.nearestPassable(o.nav, { x: u.from.x - gx * 12, z: u.from.z - gz * 12 }), hi = N.nearestPassable(o.nav, { x: u.to.x + gx * 12, z: u.to.z + gz * 12 });
      for (const [a, b] of [[lo, hi], [hi, lo]]) {
        const p = N.findPath(o.nav, a, b); if (!p || !p.some((q) => q.link != null)) { bad2.push(seed + ': no flight taken'); continue; }
        let prev = a;
        for (const q of p) {
          if (q.linkEnd == null) {
            const L2 = Math.hypot(q.x - prev.x, q.z - prev.z), n2 = Math.max(1, Math.ceil(L2 * 2));
            for (let i = 0; i <= n2; i++) if (!Number.isFinite(I.walkCost(o.isl, prev.x + (q.x - prev.x) * i / n2, prev.z + (q.z - prev.z) * i / n2))) { bad2.push(seed + ': a leg of ' + L2.toFixed(0) + ' m crosses rock'); break; }
          }
          prev = q;
        }
      }
    }
    check('…on seeds 1-10, up and down, every leg but the flight on walkable ground', !bad2.length, bad2.join('; '));
  }
  const walk = (from, to, { snapOn = null } = {}) => {
    const o = S.createSim(1); build(o, true);
    const w = o.settlers[1]; w.x = from.x; w.z = from.z; w.plan = []; w.pass = null; w.carry = null;   // 1.06 tall: the flight is scaled to the walker
    w.task = { kind: 'wander', label: 'steps', steps: [{ do: 'go', to }], i: 0, started: o.t };
    for (const v of o.settlers) if (v !== w) { v.x = o.isl.camp.x; v.z = o.isl.camp.z; }
    const out = { seen: [], worst: 9, high: 0, face: 0, snap: null, o, w };
    let rig = null, prev = null;
    const treads = St.stairTreads(F);
    for (let i = 0; i < 6000 && w.task; i++) {
      for (const v of o.settlers) { for (const k in v.m) v.m[k] = 100; if (v !== w) { v.plan = []; v.task = null; } }
      S.step(o);
      if (w.pass) {
        if (out.seen[out.seen.length - 1] !== w.pass.name) out.seen.push(w.pass.name);
        if (snapOn && w.pass.name === snapOn && w.pass.t > w.pass.period / 2 && !out.snap) out.snap = JSON.parse(JSON.stringify(S.snapshot(o)));
        const v = R.viewOf(w, prev, 1, 1, o); if (!rig) rig = R.makeRig(v, o.isl);
        R.updateRig(rig, v, S.TICK / 48, o.isl);
        if (w.pass.t > 0) {
          // each ankle over the tread under it: never in it; the lower one on a tread (planted) whenever
          // both are over the flight, so a flight drawn for another walker shows
          const over = [];
          for (const j of [15, 19]) {
            const p = rig.J[j], d = (p.x - F.x) * ux + (p.z - F.z) * uz, i2 = Math.floor(d / F.tread);
            if (i2 >= 0 && i2 < treads.length && Math.abs((p.x - F.x) * -uz + (p.z - F.z) * ux) < 0.4) { out.worst = Math.min(out.worst, p.y - treads[i2].top); over.push(p.y - treads[i2].top); }
          }
          if (over.length === 2) out.high = Math.max(out.high, Math.min(...over));
          const want = w.pass.name === 'stairs-down' ? F.yaw + Math.PI : F.yaw;
          out.face = Math.max(out.face, Math.abs(Math.atan2(Math.sin(w.yaw - want), Math.cos(w.yaw - want))));
        }
      } else rig = null;
      prev = { x: w.x, z: w.z, pass: w.pass && { ...w.pass } };
      if (w.task && w.task.i > 0) w.task = null;
    }
    out.end = Math.hypot(w.x - to.x, w.z - to.z);
    return out;
  };
  const U = walk(below, above, { snapOn: 'stairs' }), D = walk(above, below);
  check('a walk from below the scarp to above it goes up the steps (zmh-anim stairs made for the flight) and arrives', JSON.stringify(U.seen) === '["stairs"]' && U.end < 0.5, JSON.stringify({ seen: U.seen, end: +U.end.toFixed(2) }));
  check('…and back down them (stairs-down) and arrives', JSON.stringify(D.seen) === '["stairs-down"]' && D.end < 0.5, JSON.stringify({ seen: D.seen, end: +D.end.toFixed(2) }));
  check('…the ankles never in a tread, and the lower one on a tread, up or down (the flight scaled to a walker 1.06 tall)', U.worst > -0.06 && D.worst > -0.06 && U.high < 0.2 && D.high < 0.2,
    JSON.stringify({ up: [+U.worst.toFixed(3), +U.high.toFixed(3)], down: [+D.worst.toFixed(3), +D.high.toFixed(3)] }));
  check('…facing the way it goes: up the flight going up, down it coming down', U.face < 0.05 && D.face < 0.05, JSON.stringify({ up: +U.face.toFixed(3), down: +D.face.toFixed(3) }));
  {
    let same = false, why = 'no snapshot on the flight';
    if (U.snap) {
      const b = S.restore(U.snap), w2 = b.settlers[1];
      for (let i = 0; i < 6000 && b.tick < U.o.tick; i++) { for (const v of b.settlers) { for (const k in v.m) v.m[k] = 100; if (v !== w2) { v.plan = []; v.task = null; } } S.step(b); if (w2.task && w2.task.i > 0) w2.task = null; }
      same = b.nav.links.length === 2 && w2.x === U.w.x && w2.z === U.w.z; why = JSON.stringify({ links: b.nav.links.length, d: Math.hypot(w2.x - U.w.x, w2.z - U.w.z) });
    }
    check('…and a save taken half way up loads on the flight, with the ways up and down in its walking map, and ends where the unbroken run did', same, why);
  }
  {
    const snap = JSON.parse(JSON.stringify(S.snapshot(U.o))); snap.sites.find((q) => q.type === 'steps').stair.rises = 'no';
    let threw = false; try { S.validateSnap(snap); } catch (e) { threw = true; }
    check('…a save whose steps lost their flight is refused', threw);
  }
});

/* ---------------- tools ---------------- */
// Work with hand tools (zmh-anim's tool use, anim-tooluse.js, drawing zmh-3d's tools): which tool is
// in hand, that a strike lands on the thing it works, and that the hands turn smoothly into and out
// of a grip. Each check has a negative row below it showing it can fail.
section('limbing', async () => {
  // CD, 2026-12-06: the limbs in reach come off a standing tree first, each cut up where it fell and
  // carried home; then on to another tree with limbs in reach, or the tree felled
  const T = await import('../src/trees.js'), S = await simAshore(), I = await import('../src/island-terrain.js');
  const isl = await island(1);
  let bad = 0, limbed = 0, kinds = {};
  for (const t of isl.trees) {
    const Ls = T.treeLimbs(isl, t);
    if (Ls.length) { limbed++; kinds[t.kind] = (kinds[t.kind] || 0) + 1; }
    Ls.forEach((L, j) => { if (L.n !== j || L.cut[1] > T.REACH + 1e-9 || !L.pieces.length) bad++; });
  }
  // every oak on this island has all its limbs under 2 m, so a taller one (the first scale up that
  // puts some limbs out of reach) is what shows the limit bites: its higher limbs stay on
  const oak = isl.trees.find((t) => t.kind === 'oak'), all = T.treeLimbs(isl, oak).length;
  let tl = [], sc = 1;
  for (let i = 1; i <= 30 && !(tl.length >= 1 && tl.length < all); i++) { sc = 1 + i * 0.1; tl = T.treeLimbs(isl, { ...oak, id: 1e7 + i, h: oak.h * sc }); }
  const tallOk = tl.length >= 1 && tl.length < all && tl.every((L) => L.cut[1] <= T.REACH);
  check('only limbs in reach (cut at ' + T.REACH + ' m or lower) come off, a run from the lowest, each with wood on it (and a taller oak keeps its high ones)', bad === 0 && limbed > 0 && tallOk, JSON.stringify({ bad, limbed, kinds, all, scale: +sc.toFixed(1), tall: tl.map((L) => +L.cut[1].toFixed(2)) }));
  // a limb's pieces are its own (no piece in two limbs, none of the trunk) and lie on the ground,
  // pushed out from the trunk, not inside it
  let clash = 0, off = 0, inTrunk = 0;
  for (const t of isl.trees.slice(0, 400)) {
    const seen = new Set(), P = T.treePieces(isl, t).pieces;
    T.treeLimbs(isl, t).forEach((L, j) => {
      for (const i of L.pieces) { if (seen.has(i) || P[i].order < 1 || P[i].limb !== L.id) clash++; seen.add(i); }
      for (const q of T.limbPieces(isl, t, j)) for (const e of [q.a, q.b]) {
        const lift = e[1] - q.r - I.heightAt(isl, e[0], e[2]);
        if (lift < -0.01 || lift > 0.46) off++;
      }
    });
  }
  check("…a limb's pieces are its own, and once it is down they lie on the ground (0-45 cm up, heaped)", clash === 0 && off === 0, JSON.stringify({ clash, off }));
  // the effects, by hand on one tree: a limb only in its turn, the cut drops it, a piece cut free on
  // the ground is picked up, an uncut one is not, and the tree felled after keeps none of the limb's wood
  const k = S.createSim(1), tr = k.isl.trees.find((t) => T.treeLimbs(k.isl, t).length >= 2 && T.treeLimbs(k.isl, t)[0].pieces.length >= 2), s = k.settlers[0];
  const st = (o) => ({ tree: tr.id, ...o });
  const early = S.FX.limbCut(k, s, st({ limb: 1 }));
  S.FX.limbCut(k, s, st({ limb: 0 }));
  const d = S.limbDown(k, tr.id, 0), Lp = T.limbPieces(k.isl, tr, 0), free = Lp.filter((p) => !d.bucked.includes(p.i)), root = d.bucked.length;
  s.carry = null; S.FX.limbTake(k, s, st({ limb: 0 }));
  const took1 = Object.values(s.carry?.load || {}).reduce((a, b) => a + b, 0);
  for (const p of free) S.FX.limbBuck(k, s, st({ limb: 0, piece: p.i }));
  s.carry = null; let rounds = 0;
  while (S.limbDown(k, tr.id, 0) && rounds++ < 20) { s.carry = null; S.FX.limbTake(k, s, st({ limb: 0 })); }
  check('limbCut takes limbs in turn (limb 1 refused first), drops limb 0 in pieces still joined (none picked up), each cut free on the ground; all taken, it is gone from the ground',
    early === false && k.world.limbs[tr.id].n === 1 && root === 0 && took1 === 0 && !S.limbDown(k, tr.id, 0), JSON.stringify({ early, n: k.world.limbs[tr.id].n, took1, root, pieces: Lp.length, rounds }));
  S.FX.fell(k, s, st({}));
  const fa = k.world.fallen[tr.id], gone = T.treeLimbs(k.isl, tr)[0].pieces.every((i) => fa.taken.includes(i)), kept = T.treeLimbs(k.isl, tr)[1].pieces.every((i) => !fa.taken.includes(i));
  check('…and the tree felled after it has none of the cut limb\'s wood on it, and all of the limbs still on it', gone && kept, JSON.stringify({ gone, kept }));
  // three days on seed 7: limbs come off, every tree felled was limbed first, at most one tree a
  // settler is started and not finished, and the save keeps the limbs
  const r = S.createSim(7); let open = 0;
  for (let i = 0; i < 3 * 8640; i++) { S.step(r); if (i % 360 === 0) open = Math.max(open, Object.keys(r.world.limbs).filter((id) => !r.world.felled[id] && r.world.limbs[id].n < T.treeLimbs(r.isl, r.isl.trees[id]).length).length); }
  const cuts = r.events.filter((e) => e.type === 'limb').length, felled = Object.keys(r.world.felled);
  const unlimbed = felled.filter((id) => (r.world.limbs[id]?.n ?? 0) < T.treeLimbs(r.isl, r.isl.trees[id]).length);
  check('3 days (seed 7): limbs come off, every tree felled had its limbs in reach off first, and no settler leaves a tree half done for another',
    cuts >= 5 && felled.length >= 1 && unlimbed.length === 0 && open <= r.settlers.length, JSON.stringify({ cuts, felled: felled.length, unlimbed, open }));
  const back = S.restore(JSON.parse(JSON.stringify(S.snapshot(r))));
  const old = JSON.parse(JSON.stringify(S.snapshot(r))); delete old.world.limbs;
  check('…a save keeps the limbs cut and lying, and a save from before limbing loads with none', JSON.stringify(back.world.limbs) === JSON.stringify(r.world.limbs) && JSON.stringify(S.restore(old).world.limbs) === '{}');
});

section('tools', async () => {
  const R = await import('../src/rig.js'), D = await import('../src/data.js'), TU = await import('../src/anim-tooluse.js');
  const isl = await island(1), look = D.FOUNDERS[1].look, c0 = { x: isl.camp.x + 1, z: isl.camp.z };
  const view = (act, o = {}) => ({ x: c0.x - 1, z: c0.z, yaw: 0, speed: 0, act, look, carry: null, bare: false, anchor: null, ...o });
  const run = (st, n = 40) => { const rig = R.makeRig(st, isl); for (let i = 0; i < n; i++) R.updateRig(rig, st, 1 / 60, isl); return rig; };
  // which tool, which hands
  const wrong = [];
  for (const act of Object.keys(TU.ACTS)) {
    const A = TU.ACTS[act], r = run(view(act));
    if (!r.work || r.work.tool !== A.tool || !r.J.hands) wrong.push(act + ':' + (r.work && r.work.tool));
    if (A.optional) { const b = run(view(act, { bare: true })); if (!b.work || b.work.tool !== null) wrong.push(act + ' bare:' + (b.work && b.work.tool)); }
    if (A.tool && !A.optional) { const b = run(view(act, { bare: true })); if (!b.work || b.work.tool !== A.tool) wrong.push(act + ' needs its tool'); }
    if (run(view(act, { carry: { item: 'wood', n: 2 } })).work) wrong.push(act + ' carrying');
  }
  for (const act of ['walk', 'idle', 'sleep', 'eat', 'drop']) if (run(view(act)).work) wrong.push(act + ' has a tool pose');
  const bench = run(view('maintain')), held = R.workTools(bench).map((t) => t.tool).join(',');
  check('every tool act works with its tool in closed hands, bare where the step\'s tool was taken (optional ones only), never while carrying; the bench has the axe on it',
    !wrong.length && held === 'puck,axe' && R.workBoxes(run(view('build'))).length === 3, wrong.join(' ') + ' bench: ' + held);
  // the strike lands on the near side of the thing worked
  const lowest = (act, anchor) => {
    const st = view(act, { x: anchor.x - 0.9, anchor }), rig = R.makeRig(st, isl);
    let y = Infinity, d = 0;
    for (let i = 0; i < 400; i++) {
      R.updateRig(rig, st, 1 / 60, isl); if (rig.blendT < 1) continue;
      const F = rig.work.frame, sp = TU.TOOL_GRIPS[rig.work.tool].strike, s = rig.s, p = [0, 1, 2].map((q) => F.o[q] + (F.x[q] * sp[0] + F.y[q] * sp[1] + F.z[q] * sp[2]) * s);
      if (p[1] < y) { y = p[1]; d = Math.hypot(p[0] - anchor.x, p[2] - anchor.z) - anchor.r; }
    }
    return d;
  };
  const hits = [['chop', 0.225], ['chop', 0.14], ['mine', 0.09], ['mine', 0.35]].map(([act, r]) => [act + ' ' + r, lowest(act, { x: c0.x, z: c0.z, r })]);
  const far = run(view('chop', { anchor: { x: c0.x + 6, z: c0.z, r: 0.2 } }));
  const bn = run(view('maintain', { x: c0.x, z: c0.z, anchor: { x: c0.x + 0.1, z: c0.z, r: 0.48, yaw: Math.PI / 2 } }), 120);
  const T = TU.ACTS.maintain.target, y = bn.work.yaw, ts = bn.s;   // the act's target, carried into the world as toolPose does
  const bErr = Math.hypot(bn.work.o.x + (Math.cos(y) * T.x - Math.sin(y) * T.z) * ts - (c0.x + 0.1), bn.work.o.z + (Math.sin(y) * T.x + Math.cos(y) * T.z) * ts - (c0.z - 0.48));
  check('an axe and a pick land on the near side of what they work (within 1 cm), a worker on the bench is stood at its edge facing across, and one far from its thing is left alone',
    hits.every(([, d]) => Math.abs(d) < 0.01) && far.work.slid === 0 && Math.abs(bn.yaw - Math.PI / 2) < 0.02 && bErr < 0.01, hits.map(([k, d]) => k + ':' + (d * 100).toFixed(1) + 'cm').join(' ') + ' far:' + far.work.slid + ' bench:' + (bErr * 100).toFixed(1) + 'cm');
  // the hands into and out of a grip: walk in, work, walk off
  const thumbTurn = (frames) => {
    let worst = 0;
    for (let i = 1; i < frames.length; i++) for (const k of ['L', 'R']) {
      const a = frames[i - 1] && frames[i - 1][k], b = frames[i] && frames[i][k];
      if (a && b) worst = Math.max(worst, Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
    }
    return worst;
  };
  // walk in, work, walk off (half the time with a load): started at twelve points of the act's cycle,
  // so the blends meet the grips in every phase (a straight lerp of the hands flips them in some)
  const cycle = (act, k) => {
    const st = view(act, { x: c0.x - 3, speed: 1.4, act: 'walk' }), rig = R.makeRig(st, isl), out = [];
    rig.wt += k * TU.ACTS[act].period / 12;
    for (let i = 0; i < 60 * 6; i++) {
      const ph = i < 60 ? 0 : i < 120 + k * 5 ? 1 : 2;
      st.speed = ph === 1 ? 0 : 1.4; st.act = ph === 1 ? act : 'walk'; st.yaw = ph === 2 ? 2.5 : 0; st.carry = ph === 2 && k % 2 ? { item: 'food', n: 1 } : null;
      if (st.speed) { st.x += Math.cos(st.yaw) * st.speed / 60; st.z += Math.sin(st.yaw) * st.speed / 60; }
      R.updateRig(rig, st, 1 / 60, isl);
      const h = rig.J.hands; out.push(h && { L: h.L && h.L.thumb, R: h.R && h.R.thumb });
    }
    return out;
  };
  const turns = [];
  for (const act of Object.keys(TU.ACTS)) for (let k = 0; k < 12; k++) turns.push([act + ' ' + k + '/12', thumbTurn(cycle(act, k))]);
  const worstT = turns.reduce((a, b) => (b[1] > a[1] ? b : a));
  check('walking in to work and off again, from any point of the swing, turns no thumb more than 0.5 rad in a frame (zmh-anim\'s own swings reach 0.4; a straight lerp of the hands reached 3.1)', worstT[1] < 0.5, worstT[0] + ' ' + worstT[1].toFixed(2));
  // work plays at the game speed's tempo (CD, 2026-12-05: speed reaches how fast they work), capped at
  // 4x like the gait, and stands still when paused: after a second at rest for the blend, the axe at
  // 4x after n frames is where it is at 1x after 4n, at 1000x where it is at 4x, and paused it is where it was
  const axeAt = (mult, n) => {
    const st = view('chop', { mult: 0 }), rig = R.makeRig(st, isl);
    for (let i = 0; i < 60; i++) R.updateRig(rig, st, 1 / 60, isl);
    const o0 = rig.work.frame.o.slice(); st.mult = mult;
    for (let i = 0; i < n; i++) R.updateRig(rig, st, 1 / 60, isl);
    return { o0, o: rig.work.frame.o, wt: rig.wt };
  };
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const w1 = axeAt(1, 52), w4 = axeAt(4, 13), wK = axeAt(1000, 13), w0 = axeAt(0, 40);
  check('a chop swings at the game speed\'s tempo up to 4x (the axe at 4x after 13 frames is where 1x puts it after 52; 1000x is 4x) and holds still when paused',
    d3(w4.o, w1.o) < 1e-6 && d3(wK.o, w4.o) < 1e-6 && d3(w1.o, w1.o0) > 0.05 && d3(w0.o, w0.o0) < 1e-9 && w0.wt === 0,
    '4x vs 1x ' + d3(w4.o, w1.o).toExponential(1) + ', 1000x vs 4x ' + d3(wK.o, w4.o).toExponential(1) + ', moved ' + d3(w1.o, w1.o0).toFixed(2) + ' m, paused ' + d3(w0.o, w0.o0).toExponential(1));
  // negative: the checks can fail
  const flipped = cycle('chop', 0); flipped[100] = { L: flipped[100].L, R: { x: -flipped[100].R.x, y: -flipped[100].R.y, z: -flipped[100].R.z } };
  const missed = lowest('chop', { x: c0.x, z: c0.z, r: 0.225 }) + 0.05;
  check('negative: a thumb flipped for one frame fails the hand check, a strike 5 cm off fails the landing check', thumbTurn(flipped) > 0.5 && Math.abs(missed) > 0.01, thumbTurn(flipped).toFixed(2));
});

/* ---------------- moves ---------------- */
// The stationary acts are zmh-anim's moves (anim-moves.js): which move each act plays, carried into
// the world on the root and facing, nobody sitting on a chair that is not there, a sleeper lying flush
// on a slope, and the hands blending into and out of them. Each check has a negative row.
section('moves', async () => {
  const R = await import('../src/rig.js'), D = await import('../src/data.js'), MV = await import('../src/anim-moves.js');
  const I = await import('../src/island-terrain.js'), ST = await import('../src/structures.js');
  const isl = await island(1), look = D.FOUNDERS[1].look, c0 = { x: isl.camp.x, z: isl.camp.z };
  const view = (act, o = {}) => ({ x: c0.x, z: c0.z, yaw: 0.4, speed: 0, act, look, carry: null, bare: false, anchor: null, seat: null, ...o });
  const run = (st, n = 60) => { const rig = R.makeRig(st, isl); for (let i = 0; i < n; i++) R.updateRig(rig, st, 1 / 60, isl); return rig; };
  // the kit's pose for a move, carried into the world on a frame (flat, or the ground's plane) as the host does
  const kitAt = (rig, name, frame) => {
    const M = MV.MOVES[name], r = MV.move(name, rig.wt + rig.vary * M.period, rig.s), y = rig.yaw, g = I.heightAt(isl, rig.x, rig.z);
    const fw = { x: Math.cos(y), y: 0, z: Math.sin(y) }, [F, U, Rt] = frame || [fw, { x: 0, y: 1, z: 0 }, { x: -fw.z, y: 0, z: fw.x }];
    return r.J.map((p) => ({ x: rig.x + F.x * p.x + U.x * p.y + Rt.x * p.z, y: g + F.y * p.x + U.y * p.y + Rt.y * p.z, z: rig.z + F.z * p.x + U.z * p.y + Rt.z * p.z }));
  };
  const GROUND = new Set(['sleep', 'collapsed', 'sit-ground', 'eat-ground', 'sit-cross']);
  const onFrame = (rig, name) => (GROUND.has(name) ? R.groundFrame(isl, rig.x, rig.z, rig.yaw, rig.s) : null);
  const dJ = (A, B) => A.reduce((m, p, i) => Math.max(m, Math.hypot(p.x - B[i].x, p.y - B[i].y, p.z - B[i].z)), 0);
  // which move each act plays (the camp is flat, so the kit's pose carried flat is the pose drawn)
  const CASES = [['sleep', {}, 'sleep'], ['collapsed', {}, 'collapsed'], ['squat', {}, 'squat'], ['talk', {}, 'talk'], ['look', {}, 'look'], ['bathe', {}, 'bathe'],
    ['eat', { seat: 'log' }, 'eat-log'], ['eat', { seat: 'ground' }, 'eat-ground'], ['eat', {}, 'eat-ground'], ['sit', { seat: 'log' }, 'sit-log']];
  const wrong = [];
  for (const [act, o, name] of CASES) { const r = run(view(act, o)); const e = dJ(r.J, kitAt(r, name, onFrame(r, name))); if (!(e < 1e-6) || r.work) wrong.push(act + JSON.stringify(o) + ' ' + e.toExponential(1)); }
  for (const cross of [true, false]) {
    const r = R.makeRig(view('sit', { seat: 'ground' }), isl); r.cross = cross;
    for (let i = 0; i < 60; i++) R.updateRig(r, view('sit', { seat: 'ground' }), 1 / 60, isl);
    const name = cross ? 'sit-cross' : 'sit-ground', e = dJ(r.J, kitAt(r, name, onFrame(r, name))); if (!(e < 1e-6)) wrong.push(name + ' ' + e.toExponential(1));
  }
  check('each stationary act plays its zmh-anim move, carried onto the root and facing (sleep, collapsed, squat, talk, look, bathe, eating and sitting on a log or the ground, cross-legged by habit)', !wrong.length, wrong.join(' '));
  // no chair: away from a log seat a sitter or eater is on the ground; on one, on the log's top
  const g0 = I.heightAt(isl, c0.x, c0.z), pel = (o) => run(view(o.act, o)).J[0].y - g0;
  const P = { eatField: pel({ act: 'eat' }), sitGround: pel({ act: 'sit', seat: 'ground' }), eatLog: pel({ act: 'eat', seat: 'log' }) };
  check('nobody sits on a chair that is not there: eating in the field or sitting on the ground the pelvis is under 0.2 m up (it was 0.47), on a log seat on its top (within 3 cm)',
    P.eatField < 0.2 && P.sitGround < 0.2 && Math.abs(P.eatLog - (ST.SEAT_TOP + 0.07 * look.height)) < 0.03, JSON.stringify(Object.fromEntries(Object.entries(P).map(([k, v]) => [k, +v.toFixed(3)]))));
  // lying on a slope: a spot within 150 m of camp that slopes both along a facing (0.1-0.35) and
  // across it (0.25-0.4: steep enough that a sleeper not rolled to it misses by 3 cm), evenly over a body's length and width
  let best = null;
  const slope = (x, z, a, d) => (I.heightAt(isl, x + Math.cos(a) * d, z + Math.sin(a) * d) - I.heightAt(isl, x - Math.cos(a) * d, z - Math.sin(a) * d)) / (2 * d);
  for (let i = 0; i < 150 * 150 && !best; i++) {
    const x = c0.x + (i % 150) * 2 - 150, z = c0.z + Math.floor(i / 150) * 2 - 150;
    if (I.heightAt(isl, x, z) < 0.5) continue;
    for (let a = 0; a < 6.28; a += 0.3927) {
      const k = slope(x, z, a, 0.9), kk = slope(x, z, a, 0.3), l = slope(x, z, a + Math.PI / 2, 0.3), ll = slope(x, z, a + Math.PI / 2, 0.1);
      if (k > 0.1 && k < 0.35 && Math.abs(l) > 0.25 && Math.abs(l) < 0.4 && Math.abs(kk - k) < 0.03 && Math.abs(ll - l) < 0.03) { best = { x, z, a, k, l }; break; }
    }
  }
  const lieErr = (J) => Math.max(...[4, 15, 19].map((j) => Math.abs(J[j].y - I.heightAt(isl, J[j].x, J[j].z) - (j === 4 ? 0.15 : 0.08) * look.height)));
  const sl = best && run(view('sleep', { x: best.x, z: best.z, yaw: best.a }));
  const flat = best && kitAt(sl, 'sleep');
  check('lying on a slope (' + (best ? best.k.toFixed(2) + ' along, ' + best.l.toFixed(2) + ' across' : 'none found') + '), the head and both ankles rest on the ground (within 2 cm of where they lie on the flat)', best && lieErr(sl.J) < 0.02, best && lieErr(sl.J).toFixed(3));
  check('negative: the same sleeper carried on flat, not tipped to the slope, misses the ground by more than 8 cm', best && lieErr(flat) > 0.08, best && lieErr(flat).toFixed(3));
  // plants follow the drawn ankles, so walking off starts from the feet; habits differ among the settlers
  const sq = run(view('squat'));
  const plantErr = Math.max(...[0, 1].map((i) => Math.hypot(sq.feet[i].plant.x - sq.J[i ? 19 : 15].x, sq.feet[i].plant.y + 0.08 * sq.s - sq.J[i ? 19 : 15].y, sq.feet[i].plant.z - sq.J[i ? 19 : 15].z)));
  const looks = [...D.FOUNDERS, ...(D.NEWCOMERS || [])].map((f) => R.makeRig(view('idle', { look: f.look }), isl).cross);
  check('a posed settler\'s feet are planted where they are drawn, and the settlers\' habits differ (some sit cross-legged, some legs out)', plantErr < 1e-9 && looks.includes(true) && looks.includes(false), plantErr.toExponential(1) + ' ' + JSON.stringify(looks));
  // the hands into and out of a move: walk in, sit (or lie, talk...), walk off, from twelve phases
  const thumbTurn = (frames) => {
    let worst = 0;
    for (let i = 1; i < frames.length; i++) for (const k of ['L', 'R']) {
      const a = frames[i - 1] && frames[i - 1][k], b = frames[i] && frames[i][k];
      if (a && b) worst = Math.max(worst, Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
    }
    return worst;
  };
  const cyc = (act, o, k) => {
    const st = view('walk', { x: c0.x - 3, yaw: 0, speed: 1.4, ...o }), rig = R.makeRig(st, isl), out = [];
    rig.wt += k * 0.5;
    for (let i = 0; i < 60 * 6; i++) {
      const ph = i < 60 ? 0 : i < 120 + k * 9 ? 1 : 2;
      st.speed = ph === 1 ? 0 : 1.4; st.act = ph === 1 ? act : 'walk'; st.yaw = ph === 2 ? 2.5 : 0;
      if (st.speed) { st.x += Math.cos(st.yaw) * st.speed / 60; st.z += Math.sin(st.yaw) * st.speed / 60; }
      R.updateRig(rig, st, 1 / 60, isl);
      const h = rig.J.hands; out.push(h && { L: h.L && h.L.thumb, R: h.R && h.R.thumb });
    }
    return out;
  };
  const turns = [];
  for (const [act, o] of [['sit', { seat: 'log' }], ['eat', { seat: 'ground' }], ['sit', { seat: 'ground' }], ['sleep', {}], ['squat', {}], ['talk', {}], ['look', {}], ['bathe', {}]]) for (let k = 0; k < 12; k++) turns.push([act + (o.seat ? ':' + o.seat : '') + ' ' + k + '/12', thumbTurn(cyc(act, o, k))]);
  const worstT = turns.reduce((a, b) => (b[1] > a[1] ? b : a));
  check('walking in to a move and off again, from any point of its cycle, turns no thumb more than 0.5 rad in a frame', worstT[1] < 0.5, worstT[0] + ' ' + worstT[1].toFixed(2));
  // paused, a move holds still; at 4x it plays four times as fast
  const at = (mult, n) => { const st = view('talk', { mult: 0 }), rig = run(st); const j0 = rig.J[12]; st.mult = mult; for (let i = 0; i < n; i++) R.updateRig(rig, st, 1 / 60, isl); return { j0, j: rig.J[12] }; };
  const p0 = at(0, 40), p1 = at(1, 40);
  check('paused, a move holds still (a talker\'s hand moves 0); playing, it moves', Math.hypot(p0.j.x - p0.j0.x, p0.j.y - p0.j0.y, p0.j.z - p0.j0.z) < 1e-9 && Math.hypot(p1.j.x - p1.j0.x, p1.j.y - p1.j0.y, p1.j.z - p1.j0.z) > 0.01);
});

/* ---------------- bathing ---------------- */
// Washing in the sea (the CD's call, 2026-12-06: wade into the sea). zmh-anim's bathe move stands in
// water WATER_Y deep and scales with the figure, so each settler washes where the sea floor lies
// WATER_Y times their height under the surface; they walk to the beach, wade straight in past the
// walking map (the sea is not walkable) and back out. Each row has a negative test in negtest.sh.
section('bathing', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), MV = await import('../src/anim-moves.js');
  const R = await import('../src/rig.js'), I = await import('../src/island-terrain.js');
  const LOOKS = [...D.FOUNDERS, ...D.NEWCOMERS].map((f) => f.look), depth = (look) => D.BATH_DEPTH * (look.height || 1);
  // where the sea is deep enough for each body, on ten islands
  const off = [], seen = [];
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 11, 42, 1234]) {
    const sim = S.createSim(seed), b = sim.lay.bath;
    for (const look of LOOKS) {
      const w = sim.lay.wadeFor(depth(look)), h = w ? I.heightAt(sim.isl, w.x, w.z) : NaN, d = w ? Math.hypot(w.x - b.x, w.z - b.z) : NaN;
      if (!(Math.abs(h + depth(look)) < 0.01 && d < 14)) off.push(seed + '/' + look.height + ':' + h.toFixed(3) + '@' + d.toFixed(1)); else seen.push(d);
    }
  }
  check('each settler\'s bath spot is zmh-anim\'s water depth times their height under the sea (BATH_DEPTH = WATER_Y; within 1 cm, 8 bodies on 10 islands), under 14 m out from the beach (version 3 runs out at 1 in 12)',
    D.BATH_DEPTH === MV.WATER_Y && !off.length, off.length ? off.slice(0, 6).join(' ') : 'out ' + Math.min(...seen).toFixed(1) + '-' + Math.max(...seen).toFixed(1) + ' m', true);

  // a bath played through: washes at their spot, then walks out of the water and up to camp
  const sim = S.createSim(2), s = sim.settlers[1], b = sim.lay.bath, w = sim.lay.wadeFor(depth(s.look));
  s.m.clean = 10; S.assignTask(sim, s, 'bathe', { pinned: true });
  let washTicks = 0, washOff = 0, washDeep = [9, -9], wetAfter = 0;
  for (let i = 0; i < 6 * 3600 / S.TICK; i++) {
    S.step(sim);
    if (s.act === 'bathe') { washTicks++; washOff = Math.max(washOff, Math.hypot(s.x - w.x, s.z - w.z)); const g = I.heightAt(sim.isl, s.x, s.z); washDeep = [Math.min(washDeep[0], g), Math.max(washDeep[1], g)]; }
    if (s.stats.baths && I.heightAt(sim.isl, s.x, s.z) < 0) wetAfter += S.TICK;
    if (s.stats.baths && (!s.task || s.task.kind !== 'bathe')) break;
  }
  // out of the water in the time the wade in took, at the off-map pace (WALK / 2.5), with 20% to spare
  const N = await import('../src/nav.js'), outBy = 1.2 * Math.hypot(w.x - b.x, w.z - b.z) / (N.WALK / 2.5);
  const endOk = Number.isFinite(sim.nav.costAt(s.x, s.z)) && I.heightAt(sim.isl, s.x, s.z) > 0, want = -depth(s.look);
  check('a bather wades in and washes at their spot (every tick of the wash within 0.3 m of it, the floor within 2 cm of their depth), is out of the water in the time wading in takes and ends the bath on walkable ground',
    s.stats.baths >= 1 && washTicks > 0 && washOff < 0.3 && washDeep[0] > want - 0.02 && washDeep[1] < want + 0.02 && wetAfter <= outBy && endOk,
    JSON.stringify({ baths: s.stats.baths, washTicks, off: +washOff.toFixed(2), floor: washDeep.map((v) => +v.toFixed(3)), want: +want.toFixed(3), wetAfter, outBy: Math.round(outBy), endOk }), true);

  // drawn there, the scoop meets the water, as the kit draws it: fingers under the surface (up to 5 cm),
  // wrists out of it, feet on the floor, for every body; at the old beach spot the hands stay in the air
  const isl = sim.isl, yaw = Math.atan2(-(b.z - w.z), -(b.x - w.x));
  const scoop = (at, look) => {
    const st = { x: at.x, z: at.z, yaw, speed: 0, act: 'bathe', look, carry: null, bare: false, anchor: null, seat: null };
    const rig = R.makeRig(st, isl); let lo = 9, wrist = 9, ank = 0;
    for (let i = 0; i < 60 * MV.MOVES.bathe.period + 60; i++) {
      R.updateRig(rig, st, 1 / 60, isl); if (i < 60) continue;
      for (const [wr, hd] of [[7, 8], [11, 12]]) if (rig.J[hd].y < lo) { lo = rig.J[hd].y; wrist = rig.J[wr].y; }
      ank = Math.max(ank, Math.abs(rig.J[15].y - I.heightAt(isl, rig.J[15].x, rig.J[15].z) - 0.08 * rig.s));
    }
    return { dip: -lo, wrist, ank };
  };
  const bad = [];
  for (const look of LOOKS) { const q = scoop(sim.lay.wadeFor(depth(look)), look); if (!(q.dip > 0 && q.dip <= 0.05 && q.wrist > 0 && q.ank < 0.03)) bad.push(look.height + ': ' + JSON.stringify(q)); }
  const dry = scoop(b, s.look);
  check('drawn at their spot, every bather\'s fingers go under the sea surface (up to 5 cm) and the wrists stay out, feet on the floor (at the old beach spot the hands stay over 30 cm above it)',
    !bad.length && -dry.dip > 0.3, bad.length ? bad.join(' | ') : 'beach ' + (-dry.dip).toFixed(2) + ' m', true);
});

/* ---------------- swimming ---------------- */
// The pond swim (brain.js pondSwim; the CD's four answers, 2026-12-08): wade down the bank to the chest,
// push off (zmh-anim's swim-off made for that depth), a lap round the pond, tread water, swim back,
// stand up where the feet touch (swim-stand) and wade out; a weak swimmer washes standing at the chest.
section('swimming', async () => {
  const S = await simAshore(), MV = await import('../src/anim-moves.js'), BR = await import('../src/brain.js');
  const R = await import('../src/rig.js'), I = await import('../src/island-terrain.js');
  const swimOf = (seed, who) => {
    const sim = S.createSim(seed), s = sim.settlers.find((x) => x.name === who), isl = sim.isl, p = isl.pond, wy = isl.falls.bottom.y + 0.1, sc = s.look.height || 1;
    for (const v of sim.settlers) if (v !== s) { v.plan = []; v.task = null; }
    s.plan = []; s.m.clean = 20; S.assignTask(sim, s, 'explore', { pinned: true });
    const q = { passes: [], depth: [], swim: 0, tread: 0, bathe: 0, shallow: 0, lap: new Set(), wash: [9, -9] };
    for (let i = 0; i < 16 * 3600 / S.TICK && s.task && s.task.kind === 'explore'; i++) {
      for (const v of sim.settlers) for (const k of ['hunger', 'energy', 'bladder', 'bowel', 'health']) v.m[k] = 100;
      S.step(sim);
      const wet = s.task && s.task.steps[s.task.i] && s.task.steps[s.task.i].wet;
      if (wet) { q.wetFrom ??= sim.t; q.wetTo = sim.t; }
      if (s.pass && /^swim/.test(s.pass.name) && q.passes.at(-1) !== s.pass.name) { q.passes.push(s.pass.name); q.depth.push(+(wy - s.pass.at.y - s.pass.h * sc).toFixed(4)); }
      const deep = wy - I.heightAt(isl, s.x, s.z);
      if (s.act === 'swim') { q.swim++; q.lap.add(Math.floor((Math.atan2(s.z - p.z, s.x - p.x) + Math.PI) / (Math.PI / 6))); if (deep < 1.0 * sc) q.shallow++; }
      if (s.act === 'tread') { q.tread++; if (deep < MV.SWIM.deep * sc) q.shallow++; }
      if (s.act === 'bathe') { q.bathe++; q.wash = [Math.min(q.wash[0], deep / sc), Math.max(q.wash[1], deep / sc)]; }
    }
    q.hours = +(((q.wetTo ?? 0) - (q.wetFrom ?? 0)) / 3600).toFixed(2); delete q.wetFrom; delete q.wetTo; q.lap = q.lap.size;
    q.done = !s.task || s.task.kind !== 'explore'; q.dry = Number.isFinite(sim.nav.costAt(s.x, s.z)); q.baths = s.stats.baths; q.pondUntil = s.pondUntil > sim.t;
    return q;
  };
  const bad = [], hours = [];
  for (const [seed, who] of [[1, 'Kit'], [2, 'Bram'], [3, 'Kit'], [3, 'Ines']]) {
    const q = swimOf(seed, who), lapped = q.lap;
    if (!(q.done && q.passes.join() === 'swim-off,swim-stand' && q.depth.every((d) => Math.abs(d) < 1e-6) && q.swim > 0 && lapped === 12 && q.tread > 0 && !q.shallow && q.dry && q.baths === 1 && q.pondUntil))
      bad.push(seed + '/' + who + ': ' + JSON.stringify(q));
    else hours.push(q.hours);
  }
  check('a swim in the pond (seeds 1-3): pushes off and stands up by zmh-anim’s swim-off and swim-stand made for the depth they stand in, swims a lap all the way round and treads water, never where the water is too shallow (the tread SWIM.deep), and ends on walkable ground, washed',
    !bad.length, bad.length ? bad.join(' | ') : 'in the water ' + Math.min(...hours) + '-' + Math.max(...hours) + ' game hours', true);
  if (hours.length) console.log('       in the water ' + Math.min(...hours) + '-' + Math.max(...hours) + ' game hours');
  const ada = swimOf(1, 'Ada');
  check('a weak swimmer (Ada) does not swim: she wades in and washes standing with the water at her chest (1.2-1.3 of her height in the pond), and comes out',
    ada.done && !ada.passes.length && !ada.swim && !ada.tread && ada.bathe > 0 && ada.wash[0] > 1.2 && ada.wash[1] < 1.3 && ada.dry && ada.baths === 1, JSON.stringify(ada), true);

  // drawn: the swimmer on the pond's surface with the head out of it, the stroke from phase 0 where the
  // push-off leaves off (so the hand-over is seamless), and Ada's wash scooping at the pond's surface
  const sim = S.createSim(1), isl = sim.isl, p = isl.pond, wy = isl.falls.bottom.y + 0.1, bads = [];
  for (const look of [...(await import('../src/data.js')).FOUNDERS].map((f) => f.look)) {
    const st = { x: p.x + 5, z: p.z, yaw: 0, speed: 0.65, mult: 1, act: 'swim', look, carry: null, bare: false, anchor: null, seat: null, swim: { move: 'swim', y: wy } };
    const rig = R.makeRig(st, isl); let head = 9, pel = -9;
    for (let i = 0; i < 60 * (MV.SWIM.period + 1); i++) { R.updateRig(rig, st, 1 / 60, isl); if (i < 30) continue; head = Math.min(head, rig.J[4].y - wy); pel = Math.max(pel, rig.J[0].y - wy); }
    const st2 = { ...st, act: 'tread', speed: 0, swim: { move: 'tread', y: wy } }, rig2 = R.makeRig(st2, isl); let head2 = 9;
    for (let i = 0; i < 60 * (MV.SWIM.tread + 1); i++) { R.updateRig(rig2, st2, 1 / 60, isl); if (i < 30) continue; head2 = Math.min(head2, rig2.J[4].y - wy); }
    const s = look.height || 1;
    if (!(head >= 0.1 * s - 1e-3 && pel <= -0.1 * s && head2 >= 0.1 * s - 1e-3)) bads.push(look.height + ': ' + JSON.stringify({ head: +head.toFixed(3), pel: +pel.toFixed(3), head2: +head2.toFixed(3) }));
  }
  check('drawn swimming and treading water in the pond, every founder has the head out (its centre 10 cm or more over the surface, at their scale) and the body in the water',
    !bads.length, bads.join(' | '));
});

/* ---------------- gait ---------------- */
// How the settlers' bodies move, measured on the real simulation by tools/gait.mjs (one run per
// seed and game speed, shared by the six rows). Every threshold is a target from the plan
// (.claude/plans/colonysime.zmh-anim-motion.md § Targets), never a number read off a run.
section('gait', async () => {
  const { measureGait } = await import('./gait.mjs');
  // The old rig's movement snaps, measured with the same harness on e0dbfb6 (the vendored kit, the
  // old poses), 2026-11-28, seeds 1 and 2, 180 s at 1x: per 1000 movement frames, all and legs only.
  const OLD = { 1: { per1000: 1062.3, legsPer1000: 442.8 }, 2: { per1000: 1058.4, legsPer1000: 439.2 } };
  const SEEDS = [1, 2], MULTS = [1, 2, 4], run = {};
  for (const seed of SEEDS) for (const mult of MULTS) run[seed + '@' + mult + 'x'] = measureGait({ seed, mult, secs: 180 });
  // A run's `problems` say a number cannot be trusted, and a row fails on one rather than pass on a
  // vacuous 0. A problem is held only against the rows that read the number it voids: STEP voids
  // stepLen and cadence, SLIDE voids slideCmPerS; anything else (NaN, no movement) voids every row.
  const STEP = /natural pace of 1\.2-2\.0/, SLIDE = /planted heel-down/;
  const trusted = (cells, uses) => {
    const bad = cells.map((k) => [k, run[k].problems.filter((p) => !(STEP.test(p) && !uses.includes('step')) && !(SLIDE.test(p) && !uses.includes('slide')))])
      .filter(([, ps]) => ps.length).map(([k, ps]) => k + ': ' + ps.join('; '));
    return bad.length ? 'cannot be trusted: ' + bad.join(' | ') : '';
  };
  const each = (mult, test) => SEEDS.every((seed) => test(run[seed + '@' + mult + 'x'], seed));
  const num = (mult, key, d = 2) => SEEDS.map((seed) => { const v = run[seed + '@' + mult + 'x'][key]; return seed + ':' + (Number.isFinite(v) ? v.toFixed(d) : v); }).join(' ');
  const row = (name, cells, uses, test, detail) => {
    const why = trusted(cells, uses);
    check(name, !why && test(), why || detail());
  };
  const k1 = SEEDS.map((s) => s + '@1x');

  row("1x: movement snaps at most 30% of the old rig's (seeds 1, 2)", k1, [],
    () => each(1, (r, seed) => r.per1000 <= 0.3 * OLD[seed].per1000),
    () => 'per1000 ' + num(1, 'per1000', 1) + ' vs limits ' + SEEDS.map((s) => s + ':' + (0.3 * OLD[s].per1000).toFixed(1)).join(' '));
  row("1x: leg snaps at most 20% of the old rig's, worst < 0.35 m/frame²", k1, [],
    () => each(1, (r, seed) => r.legsPer1000 <= 0.2 * OLD[seed].legsPer1000 && r.max < 0.35),
    () => 'legsPer1000 ' + num(1, 'legsPer1000', 1) + ' vs limits ' + SEEDS.map((s) => s + ':' + (0.2 * OLD[s].legsPer1000).toFixed(1)).join(' ') + '; max ' + num(1, 'max', 3));
  row('1x: a walk takes 0.6-0.8 m steps at 0.8-1.15 strides/s', k1, ['step'],
    () => each(1, (r) => r.stepLen >= 0.6 && r.stepLen <= 0.8 && r.cadence >= 0.8 && r.cadence <= 1.15),
    () => 'stepLen ' + num(1, 'stepLen', 3) + '; cadence ' + num(1, 'cadence', 3));
  const k24 = SEEDS.flatMap((s) => [s + '@2x', s + '@4x']);
  row('2x and 4x: a walker walks (no run frames below a 2.6 m/s pace)', k24, [],
    () => each(2, (r) => r.walkerRunFrames === 0) && each(4, (r) => r.walkerRunFrames === 0),
    () => 'walkerRunFrames 2x ' + num(2, 'walkerRunFrames', 0) + '; 4x ' + num(4, 'walkerRunFrames', 0));
  const kAll = SEEDS.flatMap((s) => MULTS.map((m) => s + '@' + m + 'x'));
  row('1x-4x: planted feet hold (heel-down slide ≤ 2 cm/s, no slide-mode frames)', kAll, ['slide', 'step'],
    // Feet that are planted must also keep up: at every speed the walk's step and cadence stay in
    // the 1x band (an uncapped tempo carries the body 2-4x the ground per cycle, or outruns the feet).
    () => MULTS.every((m) => each(m, (r) => r.slideCmPerS <= 2 && r.slideModeFrames === 0 &&
      r.stepLen >= 0.6 && r.stepLen <= 0.8 && r.cadence >= 0.8 && r.cadence <= 1.15)),
    () => MULTS.map((m) => m + 'x slide cm/s ' + num(m, 'slideCmPerS') + ' slideMode ' + num(m, 'slideModeFrames', 0) +
      ' stepLen ' + num(m, 'stepLen', 3) + ' cadence ' + num(m, 'cadence', 3)).join('; '));
  row('1x: turns have inertia (yaw acceleration ≤ 25 rad/s²)', k1, [],
    () => each(1, (r) => r.yawAccMax <= 25),
    () => 'yawAccMax ' + num(1, 'yawAccMax', 1));
});

/* ---------------- trodden ground ---------------- */
section('wear', async () => {
  const S = await simAshore(), { TUNE } = await import('../src/data.js');
  const sim = S.createSim(1), isl = sim.isl, C = isl.CELL, near = new Set(), walked = new Set();
  const far = (() => { for (let i = isl.W * isl.H - 1; i >= 0; i--) if (isl.cover[i] === 0) return i; })();   // a sea cell nobody treads
  sim.world.wear[far] = 1;
  for (let i = 0; i < 8640; i++) {   // a day
    S.step(sim);
    for (const st of sim.settlers) {
      const cx = Math.floor(st.x / C), cz = Math.floor(st.z / C);
      if (st.speed > 0) walked.add(cz * isl.W + cx);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) near.add((cz + dz) * isl.W + cx + dx);
    }
  }
  const W = sim.world.wear, keys = Object.keys(W).map(Number).filter((k) => k !== far);
  const hit = [...walked].filter((k) => W[k] > 0).length / walked.size;
  // (not all: a cell a path only clips at its corner gains under 2% in a crossing and grows back). Measured
  // 2026-12-10 on seeds 1-4: 80.5-84.5% (4db2770) and 80.0-84.3% (W2, whose hot nights reshuffle seed 1's day);
  // with wear off, 0%. The floor sits under that spread, not on its edge
  check('wear: the ground wears where the settlers walk (75%+ of cells they were seen walking on)', hit >= 0.75, (hit * 100).toFixed(1) + '% of ' + walked.size);
  // every worn cell lies on a walk: within 4 m of where a settler stood at some tick (a tick walks up to ~15 m,
  // so a cell crossed between two ticks is checked against the straight line, loosely, by the 95% above)
  const stray = keys.filter((k) => !near.has(k)).length;
  check('wear: nothing wears where nobody walked (worn cells far from any settler\'s tick positions under 30%)', keys.length > 100 && stray / keys.length < 0.3, stray + ' of ' + keys.length);
  const camp = keys.filter((k) => Math.hypot((k % isl.W + 0.5) * C - isl.camp.x, (Math.floor(k / isl.W) + 0.5) * C - isl.camp.z) < 30);
  const mx = (l) => Math.max(0, ...l.map((k) => W[k]));
  check('wear: the camp, walked most, is worn most (the most-worn cell within 30 m of it)', camp.length > 0 && mx(camp) === mx(keys) && mx(camp) > 0.5, 'camp ' + mx(camp) + ', all ' + mx(keys));
  check('wear: left alone, trodden ground grows back ' + TUNE.wearRegrowDay * 100 + '% a day', Math.abs(W[far] - (1 - TUNE.wearRegrowDay)) < 0.002, String(W[far]));
  const back = S.restore(JSON.parse(JSON.stringify(S.snapshot(sim))));
  const old = JSON.parse(JSON.stringify(S.snapshot(sim))); delete old.world.wear;
  check('wear: kept in the save, and a save from before it loads with none', JSON.stringify(back.world.wear) === JSON.stringify(sim.world.wear) && JSON.stringify(S.restore(old).world.wear) === '{}');
});

/* ---------------- the rowboat ---------------- */
// One rowboat makes every trip (the CD, 2026-12-07): a new game's founders row in from the sea, beach
// at the landing, walk up the boat and over its bow onto the sand one by one, their crate is set on
// the sand, and the rower backs the boat off, turns it and rows away; the call's newcomers come the
// same way (section 'minds'). Its keel stays off the ground on the way in and out and comes to the
// ground at the shore; a save mid-trip plays on the same; a save from before the boat has none.
section('boat', async () => {
  const S = await import('../src/sim.js'), Bt = await import('../src/boat.js'), RB = await import('../src/boat-rowboat.js');
  const I = await import('../src/island-terrain.js'), T = await import('../src/trees.js'), N = await import('../src/nav.js');
  // the keel's least clearance over the ground at a pose (sampled every 10 cm stem to stern)
  const clear = (isl, P) => { let c = Infinity; for (let bx = RB.ROWBOAT.stern; bx <= RB.ROWBOAT.stem; bx += 0.1) { const w = Bt.toWorld(P, bx, RB.hullAt(bx).keel, 0); c = Math.min(c, w[1] - I.heightAt(isl, w[0], w[2])); } return c; };
  const trip = (sim) => {
    const q = { legs: [], minClear: Infinity, beachClear: null, aboardRan: 0, ashoreBy: null, goneBy: null, passable: true, onDeck: 0, deckOK: true, crateDry: null };
    for (let i = 0; i < 2000 && sim.boat; i++) {
      S.step(sim);
      if (!sim.boat) { q.goneBy = sim.t; break; }
      const B = sim.boat, P = Bt.boatPose(B, S.pathOf(sim));
      if (!q.legs.length || q.legs[q.legs.length - 1] !== B.leg) q.legs.push(B.leg);
      if (B.leg === 'ashore') { if (q.beachClear == null) q.beachClear = clear(sim.isl, P); } else q.minClear = Math.min(q.minClear, clear(sim.isl, P));
      for (const s of sim.settlers) {
        if (s.aboard && s.task) q.aboardRan++;
        // walking out inside the hull (short of the stem), a walker stands on the boat's deck, over the sea floor
        if (s.aboard && s.aboard.m != null) { const lp = Bt.toBoat(P, s.x, s.z); if (lp[0] < RB.ROWBOAT.stem - 0.3) { q.onDeck++; if (!(T.surfaceAt(sim.isl, s.x, s.z) > I.heightAt(sim.isl, s.x, s.z) + 0.02)) q.deckOK = false; } }
      }
      if (q.ashoreBy == null && sim.settlers.every((s) => !s.aboard)) {
        q.ashoreBy = sim.t;
        q.passable = sim.settlers.every((s) => { const p = N.nearestPassable(sim.nav, { x: s.x, z: s.z }); return Math.hypot(p.x - s.x, p.z - s.z) < 1e-6; });
      }
    }
    q.crateDry = sim.crates.length ? I.heightAt(sim.isl, sim.crates[0].x, sim.crates[0].z) : null;
    return q;
  };
  const okTrip = (q, t0) => q.legs.join() === 'in,ashore,back,turn,out' && q.minClear >= 0 && q.beachClear >= 0 && q.beachClear < 0.08 && q.aboardRan === 0
    && q.ashoreBy != null && q.ashoreBy - t0 < 1.2 * 3600 && q.goneBy != null && q.goneBy - t0 < 2.2 * 3600 && q.passable && q.onDeck > 0 && q.deckOK && q.crateDry > 0.05;
  const bad = [], seen = [];
  for (const seed of [1, 2, 3, 7, 11, 44, 1234]) {
    const sim = S.createSim(seed), t0 = sim.t;
    const seated = sim.settlers.every((s) => s.aboard && s.aboard.m == null && s.act === 'sit-boat') && sim.boat.trip === 'founders' && sim.boat.leg === 'in';
    const q = trip(sim);
    if (!seated || !okTrip(q, t0)) bad.push(seed + ':' + JSON.stringify({ seated, ...q, minClear: +q.minClear.toFixed(3), beachClear: q.beachClear && +q.beachClear.toFixed(3) }));
    else seen.push(((q.ashoreBy - t0) / 60).toFixed(0) + '/' + ((q.goneBy - t0) / 60).toFixed(0) + ' min');
  }
  check('the founders row in seated (doing nothing else), beach with the keel touching the beach (under 8 cm clear, never through it on the way in or out), walk up the boat on its deck and step onto open ground within 72 game minutes; their crate is on dry sand and the boat gone within 132 (7 seeds)', !bad.length, bad.length ? bad.slice(0, 2).join(' ') : seen.join(' '));
  // an island made before the beach: the old landing's bank
  const ob = [];
  for (const seed of [1, 44]) { const sim = S.createSim(seed, { islandV: 2 }), t0 = sim.t, q = trip(sim); if (!okTrip({ ...q, crateDry: q.crateDry > 0.05 ? q.crateDry : 1 }, t0)) ob.push(seed + ':' + JSON.stringify({ ...q, minClear: +q.minClear.toFixed(3) })); }
  check('…and on an island made before the beach (version 2) the boat comes in to the old landing\'s bank the same way', !ob.length, ob.join(' '));
  // a save mid-trip: at each leg's middle, a round trip plays on identically
  const mid = [];
  // (run one after the other, as the page would: the nav's obstacles and the boat's deck are one per page)
  for (const ticks of [120, 266, 320, 355, 400]) {
    const a = S.createSim(5); for (let i = 0; i < ticks; i++) S.step(a);
    const leg = a.boat && a.boat.leg, walking = !!(a.boat && a.boat.aboard.some((id) => a.settlers[id].aboard.m != null)), snap = JSON.parse(JSON.stringify(S.snapshot(a)));
    S.runFor(a, 2 * 3600 + 600 * S.TICK);
    const b = S.restore(snap); S.runFor(b, 2 * 3600 + 600 * S.TICK);
    mid.push(S.simHash(a) === S.simHash(b) ? leg + (leg === 'ashore' && walking ? '+walk' : '') : ticks + ':' + leg + ' differs');
  }
  check('a save taken on each leg (in, ashore with someone walking out, back, turn, out) plays on as the unbroken run did', mid.join() === 'in,ashore+walk,back,turn,out', mid.join());
  // a save from before the boat: everyone ashore, no boat, no crate
  const pre = JSON.parse(JSON.stringify(S.snapshot(S.createSim(6, { ashore: true })))); delete pre.boat; delete pre.crates;
  const r = S.restore(pre);
  check('a save from before the rowboat loads with everyone ashore, no boat and no crate', r.boat === null && r.crates.length === 0 && r.settlers.every((s) => !s.aboard));
  // the deck: a walker in the hull stands on its floor, a thwart's top where they cross it, the stem's top over the bow
  const P = { x: 0, z: 0, yaw: 0.7 }, at = (bx, bz) => { const w = Bt.toWorld(P, bx, 0, bz); return Bt.deckAt(P, w[0], w[2]); };
  const fl = at(-0.8, 0.1), th = at(Bt.SEATS[2].x, 0), st = at(2.0, 0), off = at(0, 0.9);
  check('the boat\'s deck: the floorboards, a thwart\'s top, the stem\'s top, and nothing outside the hull', Math.abs(fl - (Bt.BOAT.lift + RB.ROWBOAT.floor)) < 1e-9 && Math.abs(th - (Bt.BOAT.lift + Bt.SEATS[2].top)) < 1e-9 && st > th && off === null, [fl, th, st, off].map((v) => v == null ? v : v.toFixed(3)).join(' '));
  // the oars: in the rower's hands they pivot in the locks, each hand on the oar on its own side
  const G = Bt.oarGrips(P, 0.2, 1), L = RB.ROWBOAT.rowing.locks, ls = Bt.toWorld(P, ...L.starboard), lp = Bt.toWorld(P, ...L.port);
  const reach = G.map((g) => Math.hypot(g.grip[0] - g.lock[0], g.grip[1] - g.lock[1], g.grip[2] - g.lock[2]));
  check('the oars: the left hand on the starboard oar and the right on the port, each grip the oar\'s reach from its lock', Math.hypot(G[0].lock[0] - ls[0], G[0].lock[2] - ls[2]) < 1e-9 && Math.hypot(G[1].lock[0] - lp[0], G[1].lock[2] - lp[2]) < 1e-9 && reach.every((d) => Math.abs(d - (RB.ROWBOAT.oar.inboard - RB.ROWBOAT.oar.grip)) < 0.01), reach.map((d) => d.toFixed(3)).join(' '));
});

section('rope', async () => {
  const S = await import('../src/sim.js'), ST = await import('../src/structures.js'), R = await import('../src/mat-rope.js');
  const I = await import('../src/island-terrain.js'), AM = await import('../src/anim-moves.js'), D = await import('../src/data.js');
  // the lashings: each binds the two logs it names, on both (zmh-materials' lashPath centre within a
  // rope's thickness of each log's surface), at a height a builder can lash (zmh-anim's lash)
  const seg = (p, q) => { const d = [q.p1[0] - q.p0[0], q.p1[1] - q.p0[1], q.p1[2] - q.p0[2]], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = Math.max(0, Math.min(1, ((p[0] - q.p0[0]) * d[0] + (p[1] - q.p0[1]) * d[1] + (p[2] - q.p0[2]) * d[2]) / L2)); return Math.hypot(p[0] - q.p0[0] - d[0] * t, p[1] - q.p0[1] - d[1] * t, p[2] - q.p0[2] - d[2] * t) - q.r; };
  const bad = [], counts = {};
  for (const type in ST.STRUCTURES) for (const [i, p] of ST.STRUCTURES[type].entries()) {
    if (!p.lash) continue;
    counts[type] = (counts[type] || 0) + 1;
    const c = [p.x, p.y, p.z], [ia, ib] = p.lash;
    if (!(ia < i && ib < i) || seg(c, p.a) > 0.03 || seg(c, p.b) > 0.03 || p.h < AM.MOVES.lash.at[0] || p.h > AM.MOVES.lash.at[1]) bad.push(type + ':' + i);
  }
  for (const type in counts) if (D.BUILDINGS[type].cost.rope !== counts[type]) bad.push(type + ' costs ' + D.BUILDINGS[type].cost.rope);
  check('the lean-tos’ post tops and the drying rack’s A-frame heads are lashed, each lashing on both its logs, after them, at a height to lash (1.0-1.7 m) and costed in rope', !bad.length && counts.leanto === 3 && counts.leanto2 === 2 && counts.leanto3 === 2 && counts.dryrack === 2, JSON.stringify({ bad, counts }));
  // a run: rope is made at the fire sitting down, brought to the sites, and every lashing is tied by a
  // builder standing at its joint, facing it, with the lash move at that joint's height
  const g = S.createSim(3), seen = { roll: 0, rollFar: 0, lash: 0, lashFar: 0, lashH: 0, lashFace: 0 }, tied = new Set();
  for (let i = 0; i < 6 * 86400 / S.TICK && !g.sites.some((x) => x.type === 'leanto' && x.done); i++) {
    S.step(g);
    for (const s of g.settlers) {
      const T = s.task, st = T && T.steps[T.i];
      if (!st || st.do !== 'work' || s.act !== st.act) continue;
      if (s.act === 'rope') { seen.roll++; if (Math.hypot(s.x - g.lay.fire.x, s.z - g.lay.fire.z) > 6) seen.rollFar++; }
      if (s.act === 'lash') {
        const x = S.site(g, st.site), q = ST.STRUCTURES[x.type][st.part], J = { x: x.x + g.lay.right.x * q.x + g.lay.fwd.x * q.z, z: x.z + g.lay.right.z * q.x + g.lay.fwd.z * q.z };
        seen.lash++; tied.add(x.id + ':' + st.part);
        if (Math.abs(Math.hypot(s.x - J.x, s.z - J.z) - AM.LASH.ahead * s.look.height) > 0.02) seen.lashFar++;
        if (!(Math.abs(st.h - (I.heightAt(g.isl, x.x, x.z) + q.y - I.heightAt(g.isl, s.x, s.z))) <= 0.02)) seen.lashH++;
        const a = Math.atan2(J.z - s.z, J.x - s.x) - s.yaw; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.05) seen.lashFace++;
      }
    }
  }
  const lt = g.sites.find((x) => x.type === 'leanto');
  check('rope is rolled at the fire (seated or on the ground, within 6 m of it)', seen.roll > 20 && seen.rollFar === 0, JSON.stringify(seen));
  check('…the first lean-to is built with its three lengths of rope', lt && lt.done && lt.have.rope === 3, lt && JSON.stringify(lt.have));
  check('…and each of its lashings is tied by a builder standing a lash’s reach from the joint, facing it, at its height', ST.STRUCTURES.leanto.map((p, j) => (p.lash ? j : -1)).filter((j) => j >= 0).every((j) => tied.has(lt.id + ':' + j)) && seen.lashFar === 0 && seen.lashH === 0 && seen.lashFace === 0, JSON.stringify({ tied: [...tied], ...seen }));
  // the build task at a lashing, for each founder: stand a lash's reach (their own size) from the
  // joint, toward the fire, and lash at the joint's height over where they stand
  const BR = await import('../src/brain.js'), w = S.createSim(3, { ashore: true }), pos = w.lay.slots.leanto, P = ST.STRUCTURES.leanto, li = P.findIndex((p) => p.lash);
  const ws = { id: 9999, type: 'leanto', goal: w.goals[0], x: pos.x, z: pos.z, yaw: pos.yaw, need: { ...D.BUILDINGS.leanto.cost }, have: { ...D.BUILDINGS.leanto.cost }, prog: (li + 0.01) / P.length * D.BUILDINGS.leanto.hours, hours: D.BUILDINGS.leanto.hours, done: false };
  w.sites.push(ws);
  const q = P[li], J = { x: ws.x + w.lay.right.x * q.x + w.lay.fwd.x * q.z, z: ws.z + w.lay.right.z * q.x + w.lay.fwd.z * q.z }, stand = [];
  for (const f of w.settlers) {
    const T = BR.makeTask(w, f, 'build', { site: ws.id }), go = T && T.steps[0], wk = T && T.steps[1];
    stand.push(T && wk.act === 'lash' ? [f.name, +(Math.hypot(go.to.x - J.x, go.to.z - J.z) - AM.LASH.ahead * f.look.height).toFixed(4), +(wk.h - (I.heightAt(w.isl, ws.x, ws.z) + q.y - I.heightAt(w.isl, go.to.x, go.to.z))).toFixed(4)] : [f.name, T && wk && wk.act]);
  }
  check('a build whose next part is a lashing sends each founder to stand a lash’s reach from the joint, their own size (within 5 mm), to lash at its height', stand.every((r) => r.length === 3 && Math.abs(r[1]) < 0.005 && Math.abs(r[2]) < 0.005), JSON.stringify(stand));
  // the rig: lashing, each founder's right hand circles the joint (its turn's centre within 5 cm of
  // the joint's height and a lash's reach ahead, whatever their size); rolling rope, the pelvis on the
  // log or on the ground as the seat says
  const RG = await import('../src/rig.js'), isl = g.isl, rows = [];
  for (const f of D.FOUNDERS) for (const h of [1.2, 1.45, 1.65]) {
    const st = { x: isl.camp.x, z: isl.camp.z, yaw: 0.3, speed: 0, act: 'lash', look: f.look, carry: null, face: null, h };
    const rig = RG.makeRig(st, isl); let ax = 0, up = 0, n = 0;
    for (let i = 0; i < 300; i++) { RG.updateRig(rig, st, 1 / 60, isl); if (i > 100) { const w = rig.J[11]; ax += Math.hypot(w.x - rig.x, w.z - rig.z); up += w.y - I.heightAt(isl, rig.x, rig.z); n++; } }
    rows.push([f.name, h, +(up / n - h).toFixed(3), +(ax / n - AM.LASH.ahead * f.look.height).toFixed(3)]);
  }
  check('lashing: every founder’s right hand turns round the joint at its height (within 5 cm) and a lash’s reach ahead (within 8 cm), at 1.2, 1.45 and 1.65 m', rows.every((r) => Math.abs(r[2]) < 0.05 && Math.abs(r[3]) < 0.08), JSON.stringify(rows));
  const pel = {};
  for (const seat of ['log', 'ground']) {
    const st = { x: isl.camp.x, z: isl.camp.z, yaw: 0.3, speed: 0, act: 'rope', look: D.FOUNDERS[0].look, carry: null, face: null, seat };
    const rig = RG.makeRig(st, isl); for (let i = 0; i < 120; i++) RG.updateRig(rig, st, 1 / 60, isl);
    pel[seat] = +(rig.J[0].y - I.heightAt(isl, rig.x, rig.z)).toFixed(3);
  }
  check('rolling rope: the pelvis is over the log seat on a log (0.4-0.55 m up) and low on the ground (under 0.25 m)', pel.log > 0.4 && pel.log < 0.55 && pel.ground < 0.25, JSON.stringify(pel));
  // a save from before rope: a lean-to under way with no rope in its need gets it, and is finished
  const o = S.createSim(4, { ashore: true }); S.runFor(o, 1.2 * 86400);
  const snap = JSON.parse(JSON.stringify(S.snapshot(o)));
  for (const x of snap.sites) { delete x.need.rope; delete x.have.rope; }
  delete snap.stock.rope;
  const r = S.restore(snap), open = r.sites.filter((x) => !x.done && D.BUILDINGS[x.type].cost.rope);
  S.runFor(r, 9 * 86400);   // (E3b: every build of phase 1 opens its site at once and is worked in the board's order, so the drying rack, last, is done by about day 8)
  check('a save from before rope: its unfinished sites want their rope, and are finished', open.length > 0 && open.every((x) => x.need.rope === D.BUILDINGS[x.type].cost.rope) && open.every((x) => !S.site(r, x.id) || S.site(r, x.id).done || !r.goals.includes(x.goal)), open.map((x) => x.type + ':' + x.need.rope + ':' + (S.site(r, x.id) || {}).done).join(' '));
});

section('pier', async () => {
  const S = await simAshore(), PR = await import('../src/pier.js'), D = await import('../src/data.js'), I = await import('../src/island-terrain.js');
  const M = await import('../src/materials.js'), AM = await import('../src/anim-moves.js'), TR = await import('../src/trees.js'), BR = await import('../src/brain.js');
  const CO = await import('../src/colony.js');
  // where: on most islands a pier off the landing beach, from sand at the deck's underside out to where
  // the sea is PIER.depth deep, its ladder made for a height zmh-anim's ladder passes fit
  const plans = {}, miss = [];
  for (let seed = 1; seed <= 10; seed++) { const o = S.createSim(seed); plans[seed] = PR.pierPlan(o.isl, o.lay); if (!plans[seed]) miss.push(seed); }
  const isl1 = S.createSim(1).isl;
  check('a pier on at least 8 of seeds 1-10, each 1-8 bays, its end PIER.depth deep or more and its ladder in zmh-anim’s fit', miss.length <= 2 && Object.values(plans).filter(Boolean).every((P) => P.n >= 1 && P.n <= PR.PIER.maxBays && P.floors[P.n] <= -PR.PIER.depth + 1e-9 && P.ladder.h >= AM.LADDER_FIT[0] && P.ladder.h <= AM.LADDER_FIT[1]),
    JSON.stringify({ miss, n: Object.values(plans).map((P) => P && P.n) }));
  // what: each part rests on the one under it, as the work puts them up
  const seg = (p) => { const L = M.logLen(p.k) / 2, ax = [Math.cos(p.tilt) * Math.cos(p.yaw), Math.sin(p.tilt), Math.cos(p.tilt) * Math.sin(p.yaw)]; return { p0: [p.x - ax[0] * L, p.y - ax[1] * L, p.z - ax[2] * L], p1: [p.x + ax[0] * L, p.y + ax[1] * L, p.z + ax[2] * L], r: M.logR(p.k) }; };
  const off = (c, q) => { const d = [q.p1[0] - q.p0[0], q.p1[1] - q.p0[1], q.p1[2] - q.p0[2]], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = Math.max(0, Math.min(1, ((c[0] - q.p0[0]) * d[0] + (c[1] - q.p0[1]) * d[1] + (c[2] - q.p0[2]) * d[2]) / L2)); return Math.hypot(c[0] - q.p0[0] - d[0] * t, c[1] - q.p0[1] - d[1] * t, c[2] - q.p0[2] - d[2] * t) - q.r; };
  const geo = [];
  for (const seed in plans) {
    const P = plans[seed]; if (!P) continue;
    const parts = PR.pierParts(P), W = (p) => p.y + P.h0, of = (job) => parts.filter((p) => p.job === job);
    const capTop = W(of('cap')[0] || of('sill')[0]) + M.logR('S4'), strBot = W(of('stringer')[0]) - M.logR('M8'), strTop = strBot + 2 * M.logR('M8');
    for (const p of of('post')) { const i = Math.round(p.s / PR.PIER.bay), L = M.logLen(p.k); if (Math.abs(W(p) + L / 2 - (capTop - 2 * M.logR('S4'))) > 0.01 || W(p) - L / 2 > P.floors[i] - PR.PIER.sink + 0.01) geo.push(seed + ' post ' + p.s); }
    if (Math.abs(capTop - strBot) > 0.01) geo.push(seed + ' caps under the stringers ' + (capTop - strBot).toFixed(3));
    for (const p of of('plank')) if (Math.abs(W(p) - M.PLANK.thickness / 2 - strTop) > 0.01 || Math.abs(W(p) + M.PLANK.thickness / 2 - PR.PIER.top) > 0.005) geo.push(seed + ' plank ' + p.s.toFixed(2));
    const last = of('plank').at(-1); if (!last || last.s + PR.PIER.pitch / 2 < P.n * PR.PIER.bay) geo.push(seed + ' deck short');
    const rungs = of('rung').map((p) => +(W(p) - P.ladder.floor).toFixed(4)), want = AM.rungsOf({ h: P.ladder.h, rung: AM.LADDER.rung }).map((v) => +v.toFixed(4));
    for (const p of of('rail')) { const L = M.logLen(p.k); if (W(p) - L / 2 > P.ladder.floor + want[0] - 0.05 || W(p) - L / 2 < P.ladder.floor - 0.35 || Math.abs(W(p) + L / 2 - (PR.PIER.top + AM.LADDER.rail)) > 0.01) geo.push(seed + ' rail'); }
    if (rungs.join() !== want.join()) geo.push(seed + ' rungs ' + rungs + ' / ' + want);
    for (const [i, p] of parts.entries()) if (p.lash) { const [a, b] = p.lash, c = [p.x, p.y, p.z]; if (!(a < i && b < i) || off(c, seg(parts[a])) > 0.03 || off(c, seg(parts[b])) > 0.03 || parts[a].job !== 'post' || parts[b].job !== 'cap') geo.push(seed + ' lash ' + i); }
    const order = parts.map((p) => p.job[0] === 's' && p.job !== 'stringer' ? 'S' : p.job === 'stringer' ? 'T' : p.job[0]).join('');
    if (!/^p+Sc+l+T+p+r{2}r+$/.test(order.replace(/^p+/, (m) => m).replace(/rr+$/, (m) => m))) geo.push(seed + ' order ' + order);
    const ps = of('plank').map((p) => p.s); if (ps.some((v, j) => j && v <= ps[j - 1])) geo.push(seed + ' planks out of order');
    const cost = PR.pierCost(P), n = parts.filter((p) => p.k).length; if (Object.values(cost).reduce((a, v) => a + v, 0) !== n || cost.rope !== of('lash').length || cost.plank !== of('plank').length) geo.push(seed + ' cost');
  }
  check('its parts: posts driven PIER.sink into the floor with their tops under the caps, stringers on the caps, planks on the stringers at the deck’s top to its end, the rails from under the lowest rung (at most a foot into the sand) to a handhold over the deck, rungs where zmh-anim’s ladder has them, each post lashed to its cap, in the order they go up and costed off the parts', !geo.length, geo.slice(0, 6).join('; '));
  // the deck: walked on as far as the planks are laid, a ramp up onto it from the sand
  {
    const P = plans[1], parts = PR.pierParts(P), half = parts.findIndex((p) => p.job === 'plank' && p.s > P.n * PR.PIER.bay / 2);
    const end = PR.deckEnd(P, half), at = (sv) => PR.pierAt(P, sv, 0.2);
    const on = PR.deckTop(P, end, at(end - 0.1).x, at(end - 0.1).z), past = PR.deckTop(P, end, at(end + 0.2).x, at(end + 0.2).z), ramp = PR.deckTop(P, end, at(-PR.RAMP / 2).x, at(-PR.RAMP / 2).z);
    TR.setPiers([{ P, end }]); const surf = TR.surfaceAt(isl1, at(end - 0.1).x, at(end - 0.1).z); TR.setPiers([]);
    check('the deck: its top where the planks are laid (and so the walking surface), nothing past the last, a ramp up onto it from the sand', on === PR.PIER.top && past === null && ramp > P.h0 && ramp < PR.PIER.top && surf === PR.PIER.top && PR.deckEnd(P, parts.findIndex((p) => p.job === 'plank')) === 0,
      JSON.stringify({ on, past, ramp, surf }));
  }
  // a camp in phase 2 (the crate landed, the camp built) with the makings of a pier in storage but its
  // planks, to be ripped from large logs: the pier on the board (put there by the leader: colony.js propose;
  // when he does, section 'colony') is built
  const phase2 = (seed) => {
    const o = S.createSim(seed);
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (const b of D.PHASE1_BUILDS.concat(['dryrack'])) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    const P = PR.pierPlan(o.isl, o.lay), c = PR.pierCost(P);
    for (const k in c) if (k !== 'plank') M.addTo(o.stock, k, c[k] + 2);
    M.addTo(o.stock, 'L4', Math.ceil(c.plank / D.TUNE.planksPerLog) + 1);
    M.addTo(o.stock, 'rope', 4);
    for (const k of ['meal']) for (let i = 0; i < 3; i++) o.food.push({ kind: k, n: 20, exp: 30 * 86400 });
    return { o, P };
  };
  // a plank task broken off with its log on the sawhorses leaves the log there as a pile, not lost (it was
  // dropped from the carry as the rip began, and nothing gave it back: /colony-harden 2026-12-08)
  {
    const run = (brk) => {
      const { o } = phase2(2), a = o.settlers.find((q) => q.role === 'architect');
      for (const q of o.settlers) { q.task = null; q.plan = []; }
      S.replaceTask(o, a, BR.makeTask(o, a, 'planks'));
      const piles0 = o.piles.length, planks0 = o.stock.plank || 0;
      let ripping = false;
      for (let i = 0; i < 4 * 3600 / S.TICK && a.task && a.task.kind === 'planks'; i++) {
        for (const q of o.settlers) { if (q !== a) { q.task = null; q.plan = []; } for (const k in q.m) q.m[k] = 100; }
        S.step(o);
        if (a.task && a.act === 'rip') { ripping = true; if (brk) { S.replaceTask(o, a, BR.makeTask(o, a, 'rest')); break; } }
      }
      return { ripping, left: o.piles.slice(piles0).filter((p) => p.load.L4 === 1).length, planks: (o.stock.plank || 0) - planks0 };
    };
    const broke = run(true), whole = run(false);
    check('a plank task broken off with the log on the sawhorses leaves it lying by the bench; one run through makes planks and leaves nothing',
      broke.ripping && broke.left === 1 && whole.ripping && whole.left === 0 && whole.planks === D.TUNE.planksPerLog, JSON.stringify({ broke, whole }));
  }
  {
    const { o } = phase2(1); CO.propose(o, 'pier');
    const seen = { drive: 0, driveFar: 0, driveDry: 0, plank: 0, plankOff: 0, drill: 0, drillOff: 0, rip: 0, plane: 0, benchFar: 0, made: 0, order: 0 };
    let last = 0, x = null;
    for (let i = 0; i < 12 * 86400 / S.TICK && !(x && x.done); i++) {
      S.step(o);
      x = o.sites.find((q) => q.type === 'pier');
      if (!x) continue;
      const n = PR.shownOf(x); if (n < last) seen.order++; last = n;
      const P = x.pier, parts = PR.partsOf(x);
      for (const s of o.settlers) {
        const T = s.task, st = T && T.steps[T.i]; if (!st || st.do !== 'work' || s.act !== st.act) continue;
        const ht = s.look.height || 1, q = st.part != null && st.site === x.id ? parts[st.part] : null, lc = PR.pierLocal(P, s.x, s.z), ground = TR.surfaceAt(o.isl, s.x, s.z);
        if (s.act === 'drive' && q) { seen.drive++; if (Math.abs(q.s - lc.s - ht) > 0.05) seen.driveFar++; if (I.heightAt(o.isl, s.x, s.z) > 0.2) seen.driveDry++; }
        if (s.act === 'build' && q && q.job === 'plank') { seen.plank++; if (lc.s > 0 && ground !== PR.PIER.top) seen.plankOff++; }
        if (s.act === 'drill' && q) { seen.drill++; if (ground !== PR.PIER.top) seen.drillOff++; }
        if (s.act === 'rip' || s.act === 'plane') { seen[s.act]++; const b = o.sites.find((y) => y.type === 'toolbench'); if (Math.hypot(s.x - b.x, s.z - b.z) > 2.6) seen.benchFar++; }
      }
    }
    seen.made = o.settlers.reduce((a, s) => a + (s.stats.planks || 0), 0);
    seen.logs = o.events.filter((e) => e.type === 'planks').length;
    check('in phase 2 a pier the leader puts on the goals board is built, its parts going up in order', o.goals.includes('pier') && x && x.done && !seen.order, JSON.stringify({ goals: o.goals.slice(-2), done: x && x.done, shown: x && PR.shownOf(x) }));
    check('…its planks ripped from large logs on sawhorses beside the tool bench and planed on it, by the crate’s saw and planer', seen.rip > 10 && seen.plane > 10 && !seen.benchFar && seen.made >= PR.pierCost(x.pier).plank && seen.made === seen.logs * D.TUNE.planksPerLog, JSON.stringify(seen));
    check('…its posts driven with the sledgehammer by a builder wading a stride (their own height) landward of each', seen.drive > 10 && !seen.driveFar && !seen.driveDry, JSON.stringify(seen));
    check('…its planks nailed and its ladder bored standing on the deck already laid', seen.plank > 10 && !seen.plankOff && seen.drill > 3 && !seen.drillOff, JSON.stringify(seen));
    // done: the fisher gigs off its end, and a wash goes down the ladder and back up it
    for (const v of o.settlers) { v.plan = []; v.task = null; } for (const k in o.tools) o.tools[k].by = null;   // whoever was fishing as the pier was done puts the spear down
    const hunter = o.settlers.find((s) => s.role === 'hunter'), F = BR.makeTask(o, hunter, 'fish'), fw = F && F.steps.find((q) => q.do === 'work');
    const end = PR.pierLocal(x.pier, F.steps[0].to.x, F.steps[0].to.z);
    check('…the hunter fishes off its end with zmh-anim’s fish-deck, the catch TUNE.pierFish times the shore’s', fw && fw.act === 'fish-deck' && fw.deep === true && F.steps[0].pier === x.id && end.s > x.pier.ladder.edge - 1.5 && D.TUNE.pierFish > 1, JSON.stringify({ act: fw && fw.act, end }));
    const w = o.settlers[2]; w.plan = []; w.task = BR.makeTask(o, w, 'bathe'); w.m.clean = 30;
    for (const v of o.settlers) if (v !== w) { v.plan = []; v.task = null; v.x = o.lay.fire.x + 3; v.z = o.lay.fire.z; }
    const passes = [], top = [];
    let washAt = null;
    for (let i = 0; i < 2 * 86400 / S.TICK && w.task && w.task.kind === 'bathe'; i++) {
      for (const v of o.settlers) { for (const k of ['hunger', 'thirst', 'energy', 'bladder', 'bowel', 'mood', 'health']) if (k in v.m) v.m[k] = 100; if (v !== w) { v.plan = []; v.task = null; } }
      S.step(o);
      // the ladder's passes (a duck under a rack or a lean-to on the way there is the way, not the wash)
      if (w.pass && /^ladder/.test(w.pass.name) && passes.at(-1) !== w.pass.name) { passes.push(w.pass.name); top.push(+(w.pass.h * w.pass.sc).toFixed(3)); }
      if (!washAt && w.act === 'bathe') washAt = { x: w.x, z: w.z, yaw: w.yaw };
    }
    check('…and a wash: down its ladder into the sea and back up it, zmh-anim’s ladder passes made for its height', passes.join() === 'ladder-down,ladder-up' && top.every((h) => Math.abs(h - x.pier.ladder.h) < 1e-3) && w.m.clean > 30, JSON.stringify({ passes, top, h: x.pier.ladder.h, clean: w.m.clean }));
    // drawn at the ladder's foot, the wash is zmh-anim's bathe made for the depth there (moves v9): the
    // fingers go under the surface (up to 5 cm) with the wrists out, for every body. Version 8's, made
    // for 0.55 m, scooped 0.4-0.8 m under it there (zmhstudio TODO: bathing at a depth)
    {
      const R = await import('../src/rig.js'), I = await import('../src/island-terrain.js'), MV = await import('../src/anim-moves.js');
      const deep = washAt ? -I.heightAt(o.isl, washAt.x, washAt.z) : NaN, bad = [];
      for (const look of [...D.FOUNDERS, ...D.NEWCOMERS].map((f) => f.look)) {
        if (!washAt) break;
        const st = { x: washAt.x, z: washAt.z, yaw: washAt.yaw, speed: 0, act: 'bathe', look, carry: null, bare: false, anchor: null, seat: null };
        const rig = R.makeRig(st, o.isl); let lo = 9, wrist = 9;
        for (let i = 0; i < 60 * MV.MOVES.bathe.period + 60; i++) {
          R.updateRig(rig, st, 1 / 60, o.isl); if (i < 60) continue;
          for (const [wr, hd] of [[7, 8], [11, 12]]) if (rig.J[hd].y < lo) { lo = rig.J[hd].y; wrist = rig.J[wr].y; }
        }
        if (!(-lo > 0 && -lo <= 0.05 && wrist > 0)) bad.push(look.height + ': fingers ' + (-lo * 100).toFixed(1) + ' cm under, wrist ' + (wrist * 100).toFixed(1) + ' cm over');
      }
      check('…drawn at the ladder’s foot (0.9-1.3 m of sea), every bather’s fingers go under the surface (up to 5 cm) and the wrists stay out: zmh-anim’s bathe made for the depth there',
        !!washAt && deep > MV.WATER_Y + 0.2 && !bad.length, bad.length ? bad.join(' | ') : 'depth ' + deep.toFixed(2) + ' m');
    }
    // ways on and off: out along it from its root, off it by its root
    const home = S.createSim(1); home.sites = o.sites; const a = PR.pierAt(x.pier, x.pier.ladder.edge - 1, 0);
    const v = home.settlers[0]; v.x = a.x; v.z = a.z; v.plan = []; v.task = { kind: 'wander', label: 't', steps: [{ do: 'go', to: { x: home.lay.fire.x, z: home.lay.fire.z } }], i: 0, started: 0 };
    S.step(home);
    const st0 = v.task && v.task.steps[0], p0 = st0 && st0.path && st0.path[0];
    check('…off the pier, the way goes back along it to its root first (never off its side into the sea)', p0 && Math.hypot(p0.x - x.x, p0.z - x.z) < 1e-6, JSON.stringify(p0));
    // a save mid-build plays on as the unbroken game does
    // saved once a third of it stands (a fixed day went stale when the builders got quicker: 2026-12-08)
    const { o: m } = phase2(3); CO.propose(m, 'pier'); let mx = null;
    for (let h = 0; h < 6 * 24 && !(mx && PR.shownOf(mx) >= PR.partsOf(mx).length / 3); h++) { S.runFor(m, 3600); mx = m.sites.find((q) => q.type === 'pier'); }
    const midway = !!mx && !mx.done;   // under way when saved (it may finish in the day after)
    const snap = JSON.parse(JSON.stringify(S.snapshot(m))), r = S.restore(snap);
    S.runFor(m, 86400); S.runFor(r, 86400);
    check('a save with a pier under way restores and plays on identically (a day on, the same state)', midway && S.simHash(m) === S.simHash(r), JSON.stringify({ shown: mx && PR.shownOf(mx), of: mx && PR.partsOf(mx).length }));
  }
});

/* ---------------- exploring: the four points of interest (phase 2) ---------------- */
section('explore', async () => {
  const S = await simAshore(), PA = await import('../src/patches.js'), D = await import('../src/data.js'), I = await import('../src/island-terrain.js');
  const BR = await import('../src/brain.js');
  // where: three patches on every island, each its kind's ground, apart from the others and the pond
  const bad = [];
  for (let seed = 1; seed <= 10; seed++) {
    const o = S.createSim(seed), isl = o.isl, P = PA.patchesOf(isl, o.nav), cam = isl.camp;
    const water = (x, z) => Math.min(Math.hypot(x - isl.pond.x, z - isl.pond.z) - isl.pond.r, ...isl.river.map((q) => Math.hypot(x - q.x, z - q.z)));
    if (P.map((p) => p.kind).join() !== PA.PATCH_KINDS.join()) { bad.push(seed + ' kinds'); continue; }
    for (const p of P) {
      const K = PA.PATCH[p.kind], d = Math.hypot(p.x - cam.x, p.z - cam.z), c = I.coverAt(isl, p.x, p.z);
      if (d < K.near[0] || d > K.near[1]) bad.push(seed + ' ' + p.kind + ' at ' + d.toFixed(0) + ' m');
      if (p.kind === 'raspberry' && c !== I.COVER.GRASS) bad.push(seed + ' raspberry not on grass');
      if (p.kind === 'banana' && !(water(p.x, p.z) >= 6 && water(p.x, p.z) <= 30)) bad.push(seed + ' banana ' + water(p.x, p.z).toFixed(0) + ' m from water');
      if (P.some((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 80) || Math.hypot(isl.pond.x - p.x, isl.pond.z - p.z) < 80) bad.push(seed + ' ' + p.kind + ' crowded');
      if (p.plants.length !== K.plants) bad.push(seed + ' ' + p.kind + ' ' + p.plants.length + ' plants');
      for (const q of p.plants) {
        const cell = o.nav.cellOf(q.x, q.z);
        if (o.nav.comp[cell] !== o.nav.main || water(q.x, q.z) < 3 || Math.hypot(q.x - p.x, q.z - p.z) > K.spread + 1e-9) bad.push(seed + ' ' + q.id + ' off its ground');
        if (p.plants.some((r) => r !== q && Math.hypot(r.x - q.x, r.z - q.z) < K.apart)) bad.push(seed + ' ' + q.id + ' crowded');
        if (isl.trees.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 1.6)) bad.push(seed + ' ' + q.id + ' on a trunk');
      }
    }
  }
  check('a raspberry, a blueberry and a banana patch on seeds 1-10: each on its own ground at its distance, 80 m from the others and the pond, its plants on walkable land, apart, off the trunks', bad.length === 0, bad.slice(0, 6).join('; '));
  // found by whoever comes near, known once the finder has told the leader at the fire
  {
    const o = S.createSim(1), P = PA.patchesOf(o.isl, o.nav)[0], kit = o.settlers.find((q) => q.role === 'hunter'), lead = o.settlers.find((q) => q.role === 'leader');
    kit.x = P.x + PA.SEE_PATCH - 5; kit.z = P.z; S.discover(o, kit);
    const found = o.discovered[P.kind], early = !!o.known[P.kind];
    kit.x = o.lay.fire.x + 3; kit.z = o.lay.fire.z; S.discover(o, kit);
    const told = o.events.find((e) => e.type === 'report');
    const b = PA.patchesOf(o.isl, o.nav)[1]; lead.x = b.x; lead.z = b.z + PA.SEE_PATCH - 2; S.discover(o, lead);
    check('a patch is found by whoever comes within SEE_PATCH of it, known only once its finder is back at the fire and has told the leader (the leader knows at once)', found && !early && !!o.known[P.kind] && told && told.text.includes(lead.name) && !!o.known[b.kind],
      JSON.stringify({ found, early, known: o.known, told: told && told.text }));
    o.settlers.forEach((q) => { q.x = o.lay.fire.x; q.z = o.lay.fire.z; });
    const far = S.createSim(1), k2 = far.settlers[2]; k2.x = P.x + PA.SEE_PATCH + 3; k2.z = P.z; S.discover(far, k2);
    check('…and not from further off', !far.discovered[P.kind]);
    // a scout finds one in any cell they look over (so ground a scout has seen hides no patch)
    const sc = S.createSim(1), k3 = sc.settlers[2], gx = (Math.floor(P.x / 16) + 2) * 16 + 15, gz = (Math.floor(P.z / 16) + 2) * 16 + 15;
    k3.x = gx; k3.z = gz; k3.task = { kind: 'scout', steps: [], i: 0 }; S.discover(sc, k3);
    check('…but a scout finds one in any cell they look over, ' + Math.round(Math.hypot(gx - P.x, gz - P.z)) + ' m off', Math.hypot(gx - P.x, gz - P.z) > PA.SEE_PATCH && !!sc.discovered[P.kind]);
  }
  // the goal (on the board once the crate has landed: section 'colony'), done when all four are known
  {
    const o = S.createSim(1); o.goals.push('explore');
    const open = !S.goalDone(o, 'explore');
    for (const k of PA.PATCH_KINDS) o.known[k] = 1;
    const noWater = !S.goalDone(o, 'explore');
    o.discovered.pond = 1;
    check('exploring the island is done when fresh water and the three patches are known (not without the water)', open && noWater && S.goalDone(o, 'explore'), JSON.stringify({ open, noWater }));
  }
  // a camp in phase 2 with food in hand: the hunter scouts ground nobody has seen and finds them all
  const phase2 = (seed) => {
    const o = S.createSim(seed);
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (const b of D.PHASE1_BUILDS.concat(['dryrack'])) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (let i = 0; i < 4; i++) o.food.push({ kind: 'meal', n: 20, exp: 60 * 86400 });
    o.goals = o.goals.filter((g) => g !== 'food3');
    return o;
  };
  {
    const o = phase2(1), trips = new Set(), clash = [], told = new Set(), byRole = {};
    let day = null, seen0 = Object.keys(o.seen).length;
    const spots = [];   // where scouts were, now and then: the cells 32 m round each must end up seen
    for (let i = 0; i < 30 * 86400 / S.TICK && day == null; i++) {
      S.step(o);
      if (o.t % 3600 === 0) for (const k of o.food) k.exp = Math.max(k.exp, o.t + 5 * 86400);   // food is not what is under test
      const sc = o.settlers.filter((q) => q.task && q.task.kind === 'scout');
      for (const q of sc) { trips.add(q.id + ':' + q.task.started); byRole[q.role] = (byRole[q.role] || 0) + 1; }
      if (i % 97 === 0) for (const q of sc) spots.push([Math.floor(q.x / 16), Math.floor(q.z / 16)]);
      // (neither one's walk back to the fire counts, as scoutPlan's own `others`: the row once checked only the
      // first's, and a walk home to tell the leader read as a clash once W3c's timing put one beside a far leg)
      if (sc.length > 1) for (const a of sc[0].task.steps) for (const b of sc[1].task.steps) if (a.do === 'go' && b.do === 'go' && Math.hypot(a.to.x - o.lay.fire.x, a.to.z - o.lay.fire.z) > 1 && Math.hypot(b.to.x - o.lay.fire.x, b.to.z - o.lay.fire.z) > 1 && Math.hypot(a.to.x - b.to.x, a.to.z - b.to.z) < 150) clash.push(1);
      for (const e of o.events) if (e.type === 'report') told.add(e.t + e.text);   // the log is bounded: count them as they come
      if (S.goalDone(o, 'explore')) day = o.t / 86400;
    }
    const reports = told.size;   // one a patch: told at the fire, or marked on the map by the leader who found it
    const hunterMost = Object.keys(byRole).every((r) => (byRole[r] || 0) <= (byRole.hunter || 0));   // a soft role (E3b): anyone may scout, the hunter most
    let round = 0, roundSeen = 0;
    for (const [cx, cz] of spots) for (let oz = -2; oz <= 2; oz++) for (let ox = -2; ox <= 2; ox++) { round++; if (o.seen[(cx + ox) + ',' + (cz + oz)]) roundSeen++; }
    const look = round ? roundSeen / round : 0;
    check('phase 2: scouts (the hunter most) go over ground nobody had seen (looking over the cells 32 m round them as they go) and the camp learns of all four points of interest within 30 days, each patch reported once, at the fire or on the leader\'s map', day != null && trips.size >= 2 && reports === 3 && hunterMost && Object.keys(o.seen).length > seen0 + 200 && clash.length === 0 && spots.length > 20 && look > 0.97,
      JSON.stringify({ day: day && +day.toFixed(1), trips: trips.size, reports, byRole, seen: Object.keys(o.seen).length - seen0, clash: clash.length, spots: spots.length, look: +look.toFixed(3) }));
  }
  // foraging: with the bushes near camp bare, a known patch is picked, three plants a trip, and regrows
  {
    const o = phase2(1), P = PA.patchesOf(o.isl, o.nav)[0], g = o.settlers.find((q) => q.role === 'gatherer');
    o.known[P.kind] = 1; o.discovered[P.kind] = 1;
    for (const b of o.isl.bushes) o.world.bushes[b.id] = 0;
    g.plan = []; g.task = BR.makeTask(o, g, 'forage');
    const plants = g.task ? g.task.steps.filter((q) => q.fx === 'pickPatch').map((q) => q.plant) : [];
    const berries0 = S.foodCount(o, 'berries');
    const stored = () => S.foodCount(o, 'berries') >= berries0 + 12 - 4 && !o.settlers.some((q) => q.carry && q.carry.item === 'berries');
    for (let i = 0; i < 2 * 86400 / S.TICK && !(plants.every((id) => o.world.patch[id] != null) && stored()); i++) S.step(o);
    const picked = plants.map((id) => o.world.patch[id]);
    check('with the bushes near camp bare, a forager walks to a known patch, picks three of its plants and stores the fruit as berries', plants.length === 3 && picked.every((n) => n === PA.PATCH[P.kind].portions - 4) && S.foodCount(o, 'berries') >= berries0 + 12 - 4,
      JSON.stringify({ plants, picked, berries: [berries0, S.foodCount(o, 'berries')] }));
    const q = P.plants[0]; o.world.patch[q.id] = 0; o.world.patch['~' + q.id] = o.t + 10;
    delete o.known[P.kind];   // nobody goes back to pick it again in the day (E3b's board sends foragers to known patches all day)
    S.runFor(o, 86400);
    check('…and a picked-bare plant regrows', o.world.patch[q.id] === undefined && !('~' + q.id in o.world.patch));
  }
  // saves: one mid-scout plays on as the unbroken game does; one from before the patches restores
  {
    const o = phase2(2);
    for (let i = 0; i < 20 * 86400 / S.TICK && !o.settlers.some((q) => q.task && q.task.kind === 'scout' && q.task.i > 0); i++) S.step(o);
    const mid = o.settlers.some((q) => q.task && q.task.kind === 'scout');
    const r = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, 86400); S.runFor(r, 86400);
    const old = JSON.parse(JSON.stringify(S.snapshot(S.createSim(3)))); delete old.world.patch; delete old.known; delete old.foundBy;
    const ro = S.restore(old);
    check('a save mid-scout restores and plays on identically; a save from before the patches restores with none found or picked', mid && S.simHash(o) === S.simHash(r) && JSON.stringify(ro.world.patch) === '{}' && JSON.stringify(ro.known) === '{}',
      JSON.stringify({ mid }));
  }
});

/* ---------------- paths (phase 2, step 6) ---------------- */
section('paths', async () => {
  const S = await simAshore(), PA = await import('../src/paths.js'), D = await import('../src/data.js'), I = await import('../src/island-terrain.js');
  const BR = await import('../src/brain.js'), TR = await import('../src/trees.js'), PT = await import('../src/patches.js'), M2 = await import('../src/materials.js');
  const CO = await import('../src/colony.js');
  const phase2 = (seed) => {
    const o = S.createSim(seed);
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (const b of D.PHASE1_BUILDS.concat(['dryrack'])) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (let i = 0; i < 4; i++) o.food.push({ kind: 'meal', n: 20, exp: 60 * 86400 });
    o.goals = o.goals.filter((g) => g !== 'food3');
    o.goals.push('explore');   // the explore goal is not what is under test
    return o;
  };
  // the plan: 8 ft stretches from the yard's edge toward the place, all on dry walkable ground, off the
  // buildings, the patch plants and the trunks, priced at a slab and two small logs a stretch
  {
    const bad = []; let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const o = phase2(seed); o.discovered.pond = 1; for (const k of PT.PATCH_KINDS) o.known[k] = 1;
      const fire = o.lay.fire, plants = PT.patchesOf(o.isl, o.nav).flatMap((q) => q.plants);
      for (const k of PA.PATH_POIS) {
        const P = PA.pathPlan(o, k); if (!P) { bad.push(seed + ' ' + k + ' no plan'); continue; }
        n++;
        const c = PA.pathCost(P);
        if (c[PA.PATH.block] !== P.segs.length || c[PA.PATH.log] !== 2 * P.segs.length) bad.push(seed + ' ' + k + ' cost');
        if (Math.abs(PA.pathHours(P) - P.segs.reduce((a, g) => a + PA.segHours(g), 0)) > 0.01) bad.push(seed + ' ' + k + ' hours');
        for (const g of P.segs) {
          const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), m = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2];
          if (L > PA.PATH.seg + 1e-6 || L < PA.PATH.seg * 0.6) bad.push(seed + ' ' + k + ' length ' + L.toFixed(2));   // 8 ft along the walk, its chord shorter round a bend
          if (Math.hypot(g.a[0] - fire.x, g.a[1] - fire.z) < PA.PATH.yard) bad.push(seed + ' ' + k + ' in the yard');
          for (let t = 0; t <= 4; t++) { const x = g.a[0] + (g.b[0] - g.a[0]) * t / 4, z = g.a[1] + (g.b[1] - g.a[1]) * t / 4, cv = I.coverAt(o.isl, x, z); if ([I.COVER.SEA, I.COVER.POND, I.COVER.RIVER, I.COVER.CLIFF].includes(cv)) bad.push(seed + ' ' + k + ' wet or cliff'); }
          if (o.sites.some((x) => x.type !== 'path' && Math.hypot(x.x - m[0], x.z - m[1]) < Math.max(...D.BUILDINGS[x.type].size.slice(0, 2)) / 2 + 1.5)) bad.push(seed + ' ' + k + ' on a building');
          if (plants.some((p) => PA.segDist(g, p.x, p.z) < 1.4)) bad.push(seed + ' ' + k + ' on a plant');
          if (o.isl.trees.some((t) => PA.segDist(g, t.x, t.z) < PA.PATH.trunkR)) bad.push(seed + ' ' + k + ' through a trunk');
          if ((g.st === PA.ST.clear) !== (g.trees.length + g.bushes.length > 0)) bad.push(seed + ' ' + k + ' clear stage');
        }
        const last = P.segs[P.segs.length - 1];
        if (Math.hypot(last.b[0] - P.tx, last.b[1] - P.tz) > 30) bad.push(seed + ' ' + k + ' ends ' + Math.hypot(last.b[0] - P.tx, last.b[1] - P.tz).toFixed(0) + ' m short');
      }
    }
    check('a path to the pond and each patch on seeds 1-6 (' + n + ' plans): 8 ft stretches outside the yard on dry, walkable ground, off the buildings, plants and trunks, ending near the place, a slab and two small logs a stretch', n === 24 && bad.length === 0, bad.slice(0, 6).join('; '));
  }
  // on the board (when the leader puts a path there: section 'colony'), a path's site holds its plan
  {
    const o = phase2(1); o.known.raspberry = 1; o.discovered.pond = o.t; o.known.pond = 1;
    CO.propose(o, 'path-raspberry'); CO.propose(o, 'path-pond'); BR.leaderTick(o);
    const sites = o.sites.filter((x) => x.type === 'path');
    check('a path on the goals board opens a site with its plan, priced in slabs and logs', sites.length === 2 && sites.every((x) => x.path && x.need[PA.PATH.block] === x.path.segs.length && x.hours === PA.pathHours(x.path)),
      JSON.stringify({ G: o.goals, sites: sites.length }));
  }
  // a whole path, fed and stocked: every stretch cleared, tilled, raked, gravelled, tamped and edged, in
  // order and with the right tool; the brush grubbed and the limbs cut; walking on it quicker
  {
    const o = phase2(1); o.known.raspberry = 1;
    CO.propose(o, 'path-raspberry'); BR.leaderTick(o);
    o.colony.pins['path-raspberry'] = o.t;   // pinned (the CD's drag): nobody has walked to the raspberries yet, so its own hours are the floor
    const x = o.sites.find((q) => q.type === 'path'), P = x && x.path;
    const ok0 = !!P;
    if (P) {
      x.have = { ...x.need };   // everything carried out already: the work is what is under test
      const seq = P.segs.map((g) => [g.st]), tools = {}, wrong = [];
      const brush = P.segs.flatMap((g) => g.bushes), trees = [...new Set(P.segs.flatMap((g) => g.trees))];
      const cell = o.nav.cellOf((P.segs[3].a[0] + P.segs[3].b[0]) / 2, (P.segs[3].a[1] + P.segs[3].b[1]) / 2), base0 = o.nav.base[cell];
      for (let i = 0; i < 40 * 86400 / S.TICK && !x.done; i++) {
        S.step(o);
        if (o.t % 3600 === 0) { for (const k of o.food) k.exp = Math.max(k.exp, o.t + 5 * 86400); if (S.mealUnits(o) < 60) o.food.push({ kind: 'meal', n: 20, exp: o.t + 30 * 86400 }); }
        P.segs.forEach((g, j) => { if (seq[j][seq[j].length - 1] !== g.st) seq[j].push(g.st); });
        for (const q of o.settlers) {
          const T = q.task, st = T && T.steps[T.i];
          if (!st || st.do !== 'work' || st.site !== x.id || st.stage == null) continue;
          const k = PA.STAGES[st.stage], held = Object.keys(o.tools).filter((t) => o.tools[t].by === q.id);
          tools[k] = (tools[k] || new Set()); held.forEach((t) => tools[k].add(t));
          const want = k === 'clear' ? null : PA.STAGE[k].tool;
          if (want && q.act === PA.STAGE[k].act && !held.includes(want)) wrong.push(k + ' without ' + want);   // at it, not on the way
        }
      }
      const order = seq.every((s2) => s2.every((v, j) => !j || v === s2[j - 1] + 1));
      const limbsCut = trees.every((id) => (o.world.limbs[id]?.n ?? 0) === TR.treeLimbs(o.isl, o.isl.trees[id]).length);
      const grubbed = brush.every((id) => o.world.bushes['g' + id]);
      check('a whole path to the raspberries on seed 1, materials there and the camp fed: done within 40 days, every stretch through clear, till, rake, gravel, tamp and edge one stage at a time, each stage with its tool, the brush grubbed out and the limbs in its way cut',
        x.done && P.segs.every((g) => g.st === PA.DONE) && order && wrong.length === 0 && limbsCut && grubbed,
        JSON.stringify({ done: x.done, day: +(o.t / 86400).toFixed(1), left: P.segs.filter((g) => g.st < PA.DONE).length, order, wrong: wrong.slice(0, 3), limbsCut, grubbed, brush: brush.length, trees: trees.length, tools: Object.fromEntries(Object.entries(tools).map(([k, v]) => [k, [...v]])) }));
      check('…every slab and log used (one and two a stretch), the path named on the board, and the ground on it quicker to walk (' + base0.toFixed(2) + ' to ' + o.nav.base[cell].toFixed(2) + ')',
        x.used[PA.PATH.block] === P.segs.length && x.used[PA.PATH.log] === 2 * P.segs.length && S.goalDone(o, 'path-raspberry') && o.nav.base[cell] <= PA.PATH.cost + 1e-6 && base0 > PA.PATH.cost,
        JSON.stringify({ used: x.used, n: P.segs.length }));
      // a save from the finished path restores with the path's ground still quick
      const r = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
      check('…and a save restores the path and its quick ground', r.nav.base[cell] === o.nav.base[cell] && S.simHash(r) === S.simHash(o));
    } else check('a whole path to the raspberries on seed 1', ok0, 'no site');
  }
  // a path job is planned only with a tool nobody else is out with (step E2's soaks: planned anyway, it
  // failed at the work step, "tool held", 96 times on seed 1 by day 70)
  {
    const plan = (claim) => {
      const o = phase2(1); o.known.raspberry = 1; CO.propose(o, 'path-raspberry'); BR.leaderTick(o);
      const x = o.sites.find((q) => q.type === 'path'); x.have = { ...x.need };
      x.path.segs.forEach((g, i) => { g.st = i === 4 ? PA.ST.rake : PA.ST.till; g.w = 0; });
      const arch = o.settlers.find((q) => q.role === 'architect'), other = o.settlers.find((q) => q !== arch);
      if (claim) other.task = { id: o.nextId++, kind: 'build', label: 'x', i: 0, started: o.t, owner: 'self', steps: [{ do: 'go', to: { x: other.x, z: other.z } }, { do: 'work', act: 'till', mins: 30, tool: 'tiller', outdoor: true }] };
      const T = BR.makeTask(o, arch, 'build', { site: x.id }); return T && T.steps.filter((st) => st.do === 'work').map((st) => st.tool).join();
    };
    const free = plan(false), out = plan(true);
    check('a path job is planned with a tool nobody is out with: the tiller when free, the rake job instead while another settler\'s task will need the tiller', free === 'tiller' && out === 'rake', JSON.stringify({ free, out }));
  }
  // a paused task whose tool another settler is out with gives way at the next decision, not walked back to
  // and failed on
  {
    const pick = (held) => {
      const o = phase2(1), q = o.settlers.find((x) => x.role === 'gatherer'), other = o.settlers.find((x) => x !== q);
      for (const s2 of o.settlers) for (const k in s2.m) s2.m[k] = 90;
      const P = { id: o.nextId++, kind: 'chop', label: 'Chop a tree', i: 0, started: o.t, owner: 'self', steps: [{ do: 'go', to: { x: q.x + 30, z: q.z } }, { do: 'work', act: 'chop', mins: 30, tool: 'axe', outdoor: true }] };
      if (held) o.tools.axe.by = other.id; else o.tools.axe.by = null;
      q.plan = [P]; q.task = null; const n0 = o.events.filter((e) => e.type === 'giveway').length; BR.think(o, q);
      return { resumed: q.task === P, kept: q.plan.includes(P), gave: o.events.filter((e) => e.type === 'giveway').length - n0 };
    };
    const a = pick(false), b = pick(true);
    check('a paused chop resumes while its axe is free, and gives way (dropped, said on the bus) while another settler holds it', a.resumed && !b.resumed && !b.kept && b.gave === 1, JSON.stringify({ a, b }));
  }
  // the hold: under 80% of the food target the paths wait (no hauling or supply for them); the architect
  // goes on with what is there while the store is at 70% or more, and forages first under it
  {
    const o = phase2(1); o.known.raspberry = 1; CO.propose(o, 'path-raspberry'); BR.leaderTick(o);   // the path alone on the board
    o.colony.pins['path-raspberry'] = o.t;   // pinned: in a camp with no walking counted yet, its own hours are the 1 h floor
    o.water = D.TUNE.caskL;   // the cask full: water is not what these rows are about (the still comes first)
    const x = o.sites.find((q) => q.type === 'path'); x.have = { ...x.need };
    const arch = o.settlers.find((q) => q.role === 'architect'), gat = o.settlers.find((q) => q.role === 'gatherer');
    const setFood = (f) => { o.food = o.food.filter((k) => k.kind !== 'meal' && k.kind !== 'dried' && k.kind !== 'meat' && k.kind !== 'fish' && k.kind !== 'berries'); o.food.push({ kind: 'meal', n: Math.round(f * S.foodTarget(o)), exp: o.t + 30 * 86400 }); };
    setFood(1); o.pathsHeld = false;
    const on = BR.activeSites(o).includes(x);
    setFood(0.75); BR.pathsOn(o);
    const held = !BR.activeSites(o).includes(x), archB = BR.buildable(o, arch).includes(x), gatB = BR.buildable(o, gat).includes(x);
    const gw = BR.nextWork(o, gat), archW75 = BR.nextWork(o, arch);
    setFood(0.5);
    const archW50 = BR.nextWork(o, arch), archB50 = BR.buildable(o, arch).includes(x);
    setFood(0.9); const still = !BR.pathsOn(o);
    setFood(0.96); const back = BR.pathsOn(o);
    check('paths wait while the food store is under 80% of its target, and go on at 95%; held, the gatherer puts food first and the architect works (at 70% or more) or goes for food ahead of the paths (under it)',
      on && held && archB && !gatB && gw && ['checktraps', 'trap', 'fish', 'forage', 'cook', 'dry', 'hunt'].includes(gw.kind) && archW75 && ['build', 'deliver', 'planks', 'rope'].includes(archW75.kind) && archW50 && ['checktraps', 'trap', 'fish', 'forage'].includes(archW50.kind) && !archB50 && still && back,
      JSON.stringify({ on, held, archB, gatB, gw, archW75, archW50, archB50, still, back }));
    // other builds before a path: with a set of seats waiting on its logs, the architect carries them
    // and does not go to the path
    {
      setFood(1); BR.pathsOn(o); const pin = o.colony.pins['path-raspberry']; delete o.colony.pins['path-raspberry'];
      const B = D.BUILDINGS.seats, q = o.lay.fire, y = { id: o.nextId++, type: 'seats', goal: 'seats-x', x: q.x + 6, z: q.z + 6, yaw: 0, need: { ...B.cost }, have: {}, prog: 0, hours: B.hours, done: false };
      o.sites.push(y); o.goals.push('seats-x'); for (const k in B.cost) M2.addTo(o.stock, k, B.cost[k]);
      const w = BR.nextWork(o, arch);
      check('…and with another build waiting on things in the stack, the architect carries them to it before working on a path', BR.buildable(o, arch).includes(x) && w && w.kind === 'deliver', JSON.stringify(w));
      o.sites.pop(); o.goals.pop(); for (const k in B.cost) M2.addTo(o.stock, k, -B.cost[k]); o.colony.pins['path-raspberry'] = pin;
    }
    // one round of the snares at a time
    const hun = o.settlers.find((q) => q.role === 'hunter');
    const f = o.lay.fire;
    for (let k = 0; k < 3; k++) o.traps.push({ id: o.nextId++, x: f.x + 30 + k * 6, z: f.z + 20, set: o.t - 30 * 3600, catch: 1, owner: hun.id });
    setFood(0.3);
    const a = BR.nextWork(o, gat);
    gat.task = { kind: a && a.kind, steps: [], i: 0 };
    const two = o.settlers.find((q) => q.role === 'leader'); two.role = 'gatherer';   // the camp of eight has two gatherers
    const b = BR.nextWork(o, two); two.role = 'leader';
    check('…and with the snares due, a second settler does not go round them while one already is', a && a.kind === 'checktraps' && b && b.kind !== 'checktraps', JSON.stringify({ a, b }));
    gat.task = null;
  }
  // a save from before the paths restores with none
  {
    const old = JSON.parse(JSON.stringify(S.snapshot(phase2(3)))); delete old.pathsHeld; delete old.colony;
    const r = S.restore(old);
    check('a save from before the paths restores with no path offered or held', !r.sites.some((x) => x.type === 'path') && !r.pathsHeld);
  }
});

/* ---------------- water ---------------- */
// Step 7a (the CD, 2026-12-08): a thirst meter, full to empty in about two days, faster working hard,
// a collapse at 0 as hunger; 30 L landed in the 50 L cask; then the still (sea water boiled, the steam
// on an angled leaf dripping into the cask), its pot filled at the sea.
section('water', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), T = D.TUNE;
  const camp = (seed) => {   // a camp with its fire built and food in store, the pond not yet found
    const o = S.createSim(seed);
    for (const b of ['campfire']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * 86400 });
    return o;
  };
  // the meter: full to empty in about two days, awake 16 hours and asleep 8 (the CD: "Full to empty in 2 days")
  const day = 16 * T.thirstAwake + 8 * T.thirstSleep;
  check('thirst runs from full to empty in about two days (' + (100 / day).toFixed(2) + ' days of 16 h awake, 8 asleep), faster at heavy work',
    100 / day > 1.7 && 100 / day < 2.3 && T.thirstHeavy > 1 && T.thirstSleep < T.thirstAwake);
  {
    const o = camp(1); o.water = 0; o.still.sea = [0, 0]; o.t = 8 * 3600 + Math.floor(o.t / 86400) * 86400;
    for (const q of o.settlers) q.m.thirst = 100;
    const s = o.settlers[0];
    S.runFor(o, 3600);
    const lost = 100 - s.m.thirst;
    check('an hour awake with no water to be had takes ' + lost.toFixed(2) + ' points (' + T.thirstAwake + ' an hour, ' + (T.thirstAwake * T.thirstHeavy).toFixed(2) + ' at heavy work)',
      lost >= T.thirstAwake - 1e-6 && lost <= T.thirstAwake * T.thirstHeavy + 1e-6, lost);
  }
  // at 0, a collapse: the settler drags themselves back to camp, says so and learns to drink before going out
  {
    const o = camp(1); o.water = 0; const s = o.settlers[2]; s.m.thirst = 0.001;
    const c0 = s.stats.collapses;
    for (let i = 0; i < 6; i++) S.step(o);
    const line = o.bubbles.some((b) => b.sid === s.id && /So dry/.test(b.text)), ev = o.events.some((e) => e.sid === s.id && /collapsed \(thirst\)/.test(e.text));
    check('at 0 thirst a settler collapses (thirst, in the log), says so, heads back to camp, and the mistake counts toward the lesson "drink before I go out"',
      s.stats.collapses === c0 + 1 && s.persevere && s.task && s.task.kind === 'persevere' && line && ev && s.beliefs.thirst && s.beliefs.thirst.n === 1,
      JSON.stringify({ coll: s.stats.collapses - c0, task: s.task && s.task.kind, line, ev, belief: s.beliefs.thirst }));
    // the negative: with water in the cask the same settler is not left at 0 (a collapse drinks first)
    const o2 = camp(1); o2.water = 30; const s2 = o2.settlers[2]; s2.m.thirst = 0.001;
    S.runFor(o2, 2 * 3600);
    check('…and with water in the cask the collapsed settler drinks it at camp (thirst back over 80 in 2 h)', s2.m.thirst > 80, s2.m.thirst.toFixed(1));
  }
  // a drink at the cask: a full meter, as far as the cask goes, and the litres taken from it
  {
    const o = camp(1); o.water = 20; const s = o.settlers[1]; s.m.thirst = 30;
    const need = (100 - 30) * T.litrePerThirst;
    S.assignTask(o, s, 'drink', { pinned: true });
    let n = 0; while (s.task && s.task.kind === 'drink' && n++ < 2000) S.step(o);
    check('a drink at the cask fills the meter and takes ' + need.toFixed(2) + ' L from it (' + T.litrePerThirst + ' L a point)',
      s.m.thirst > 95 && Math.abs((20 - o.water) - need) < 0.6, JSON.stringify({ thirst: +s.m.thirst.toFixed(1), took: +(20 - o.water).toFixed(2) }));
    const o2 = camp(1); o2.water = 1; const s2 = o2.settlers[1]; s2.m.thirst = 30;
    const L = S.drinkFrom(o2, s2);
    check('…and from a cask with 1 L left, the settler drinks the 1 L and the cask is dry (never below 0)', Math.abs(L - 1) < 1e-9 && o2.water === 0 && Math.abs(s2.m.thirst - (30 + 1 / T.litrePerThirst)) < 1e-9);
    o2.water = 0; o2.still.sea = [0, 0];
    check('…and with the cask dry and the pond not found, nobody sets out for a drink', !o2.settlers.some((q) => { q.m.thirst = 10; const w = BR.nextWork(o2, q); return w && w.kind === 'drink'; }));
  }
  // the still: a settler fills the pot at the sea when the cask runs low by day; it boils into the cask
  {
    const o = camp(2); o.water = 10; o.still.sea = [0, 0];
    o.t = Math.floor(o.t / 86400) * 86400 + 8 * 3600;
    const gat = o.settlers.find((q) => q.role === 'gatherer'), hun = o.settlers.find((q) => q.role === 'hunter');
    const w = BR.nextWork(o, gat), wh = BR.nextWork(o, hun);
    check("by day with room in the cask for the pot's water and the pot dry, the still is the next work (for anyone: roles are a soft bonus since E3b, the hunter included)", w && w.kind === 'still' && wh && wh.kind === 'still', JSON.stringify({ w, wh }));
    o.water = T.caskL - T.potL / T.stillSea + 0.1; const full = BR.nextWork(o, gat); o.water = 10;
    o.t += 14 * 3600; const night = BR.nextWork(o, gat); o.t -= 14 * 3600;
    o.still.sea = [1, 0]; const boiling = BR.nextWork(o, gat); o.still.sea = [0, 0];
    check('…and not with the cask full enough, at night, or with the pot still boiling', !(full && full.kind === 'still') && !(night && night.kind === 'still') && !(boiling && boiling.kind === 'still'),
      JSON.stringify({ full, night, boiling }));
    S.assignTask(o, gat, 'still', { pinned: true });
    let n = 0, filled = false, wet = false;
    while (gat.task && gat.task.kind === 'still' && n++ < 6000) { S.step(o); if (gat.act === 'fill') { filled = true; wet = I0(o, gat) < 0; } }
    check('the still task fills the pot at the water\'s edge and sets it on the fire (' + T.potL + ' L of sea water)', filled && wet && o.still.sea[0] > T.potL - 0.2 && o.still.sea[1] === 0 && gat.task === null, JSON.stringify({ filled, wet, sea: o.still.sea, n }));
    const w0 = o.water, t0 = o.t;
    S.runFor(o, 2 * 3600);
    const made = o.water - w0, want = Math.min(2 * T.stillRate, T.potL / T.stillSea);
    check('…and it boils into the cask at ' + T.stillRate + ' L an hour, ' + T.stillSea + ' L of sea water a litre (2 h: ' + made.toFixed(2) + ' L, less what the camp drank)',
      Math.abs(T.potL - o.still.sea[0] - want * T.stillSea) < 0.05 && Math.abs(o.stilled - want) < 0.05 && made > 0 && made <= want + 1e-9, JSON.stringify({ made, stilled: o.stilled, sea: o.still.sea, want }));
    // negative: without the campfire built the pot does not boil
    const o2 = camp(2); o2.sites = o2.sites.filter((x) => x.type !== 'campfire'); o2.still.sea = [T.potL, 0]; o2.water = 10;
    for (const q of o2.settlers) q.m.thirst = 100;
    S.runFor(o2, 3600);
    check('…and with no campfire it does not boil', o2.still.sea[0] === T.potL && !(o2.stilled > 0), o2.still.sea);
    // a full cask: the drip runs over it, so the cask never passes its 50 L
    const o3 = camp(2); o3.water = T.caskL - 0.1; o3.still.sea = [T.potL, T.potL]; for (const q of o3.settlers) q.m.thirst = 100;
    S.runFor(o3, 3600);
    check('…and a full cask runs over: never more than its ' + T.caskL + ' L', o3.water <= T.caskL + 1e-9 && o3.water > T.caskL - 3, o3.water);
  }
  // the zmh-materials still fits where Colony Sim puts it: into the cask, at its rim and reach
  {
    const V = await import('../src/mat-vessels.js');
    const [cf, cr] = D.WATER_AT.cask, reach = D.WATER_AT.pots.map(([pf, pr]) => Math.hypot(cf - pf, cr - pr));
    const I = V.stillMesh({ rim: D.STILL_RIM, reach: V.VESSELS.still.reach, into: 'cask' }).info;
    const [a, b] = D.WATER_AT.pots, apart = Math.hypot(a[0] - b[0], a[1] - b[1]), fire = D.WATER_AT.pots.map(([f, r]) => Math.hypot(f, r));
    check("each still at the fire drips into the cask: its pot's hearth (rim " + D.STILL_RIM + ' m) ' + reach.map((v) => v.toFixed(2)).join(' and ') + " m from the cask, as zmh-materials' stillMesh is made for (no faults), the two pots " + apart.toFixed(2) + " m apart (clear of each other's hearth) and " + fire.map((v) => v.toFixed(2)).join(', ') + ' m from the fire',
      reach.every((v) => Math.abs(v - V.VESSELS.still.reach) < 1e-9) && V.stillFaults(I).length === 0 && apart > 2 * (V.VESSELS.pot.r + 0.13) && fire.every((v) => v > 0.8 && v < 1.1), JSON.stringify(V.stillFaults(I)));
  }
  // the second pot comes in the call's crate: one settler takes both down in one trip, nobody else goes,
  // and only what will fit in the cask is filled
  {
    const o = camp(2); o.water = 10; o.still.sea = [0, 0]; o.t = Math.floor(o.t / 86400) * 86400 + 8 * 3600;
    const [p, q] = o.settlers.filter((x) => x.role !== 'hunter');
    const one = BR.stillWanted(o, p);
    o.tools.sledge = { cond: 100, by: null };
    const two = BR.stillWanted(o, p), per = T.potL / T.stillSea;
    S.assignTask(o, p, 'still', { pots: two, pinned: true });
    const other = BR.stillWanted(o, q);
    check("one still before the call's crate, two after: one settler takes both pots down in one trip, and nobody else goes", JSON.stringify(one) === '[0]' && JSON.stringify(two) === '[0,1]' && other.length === 0 && JSON.stringify(p.task.pots) === '[0,1]',
      JSON.stringify({ one, two, other }));
    const fits = (w, sea) => { const r = camp(2); r.tools.sledge = { cond: 100, by: null }; r.t = o.t; r.water = w; r.still.sea = sea; return BR.stillWanted(r, q).length; };
    const F = [fits(T.caskL - 2 * per - 0.1, [0, 0]), fits(T.caskL - 2 * per + 0.1, [0, 0]), fits(T.caskL - per - 0.1, [T.potL, 0]), fits(T.caskL - per - 0.1, [T.potL / 2, 0]), fits(T.caskL - 1.5 * per - 0.1, [T.potL / 2, 0])];
    check('…and the pots are filled only when their water will fit in the cask (' + per.toFixed(1) + ' L a pot), both together when both are dry, counting what a pot on the fire still has to make',
      JSON.stringify(F) === '[2,0,0,0,1]', JSON.stringify(F));
    // a pot on its way up the beach counts as water still to come
    const w = camp(2); w.tools.sledge = { cond: 100, by: null }; w.t = o.t; w.water = T.caskL - 1.5 * per; w.still.sea = [0, 0];
    const [a1, b1] = w.settlers.filter((x) => x.role !== 'hunter');
    S.assignTask(w, a1, 'still', { pots: [0], pinned: true });
    check('…and a pot on its way up from the sea counts as water still to come (no second trip for the other pot while it would run the cask over)', BR.stillWanted(w, b1).length === 0, JSON.stringify(BR.stillWanted(w, b1)));
    let n = 0; const top = [0, 0], tr = [];
    const at = (x) => x.task && x.task.kind === 'still';
    while (at(p) && n++ < 3000) { S.step(o); o.still.sea.forEach((v, k) => { top[k] = Math.max(top[k], v); }); if (p.act === 'fill') tr.push(1); }
    check('…and both pots go on the fire, full, after two fills', top.every((v) => v > T.potL - 0.05) && n < 3000 && tr.length >= 2 * 60 * 2 / S.TICK * 0.9, JSON.stringify({ top, n, fills: tr.length }));
  }
  // saves: an old save gets water; a bad one is refused; a save mid-boil plays on identically
  {
    const o = camp(3); S.runFor(o, 3600);
    const old = JSON.parse(JSON.stringify(S.snapshot(o))); delete old.water; delete old.still; for (const q of old.settlers) delete q.m.thirst;
    const r = S.restore(old);
    check('a save from before water restores with ' + T.startWater + ' L in the cask, the pot dry and everyone at 85 thirst', r.water === T.startWater && r.still.sea.every((v) => v === 0) && r.settlers.every((q) => q.m.thirst === 85));
    const bad = (patch) => { const x = JSON.parse(JSON.stringify(S.snapshot(o))); patch(x); try { S.validateSnap(x); return false; } catch (e) { return true; } };
    check('…and a save with water that is not a number, below 0, or a pot of negative sea water is refused',
      bad((x) => { x.water = 'NaN'; }) && bad((x) => { x.water = -1; }) && bad((x) => { x.still = { sea: [-1, 0] }; }) && bad((x) => { x.still = { sea: 0 }; }) && bad((x) => { x.settlers[0].m.thirst = 'x'; }) && !bad(() => {}));
    o.still.sea = [T.potL, T.potL / 2]; S.runFor(o, 600);
    const a = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, 3 * 3600); S.runFor(a, 3 * 3600);
    check('…and a save mid-boil plays on identically', S.simHash(a) === S.simHash(o) && a.water === o.water);
  }
  function I0(o, s) { return o.isl ? (o.isl.heightAt ? o.isl.heightAt(s.x, s.z) : HT(o.isl, s.x, s.z)) : 0; }
});
section('buckets', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), R = await import('../src/rig.js'), T = D.TUNE;
  const CO = await import('../src/colony.js');
  // a camp with its fire and tool bench built, the crate's tools ashore, food in store, everyone content
  const camp = (seed, o2 = {}) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * 86400 });
    o.t = Math.floor(o.t / 86400) * 86400 + 7 * 3600;
    o.goals = []; o.water = T.caskL;   // no building under way to take the rope, the stills with nothing to do
    if (o2.pond !== false) o.discovered.pond = o.discovered.pond || { by: 0, t: 0 };
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    return o;
  };
  const home = (o, n) => { for (let i = 0; i < n; i++) o.buckets.push({ id: o.nextId++, water: 0, x: null, z: null }); };
  // (the leader puts the first pair on the goals board once the pond is known and the bench and the crate's
  // tools are there: section 'colony')
  // the architect coopers one at the bench, from one plank and one length of rope off the stack
  {
    const o = camp(2); o.goals.push('buckets'); o.bucketsWanted = 2; o.stock.plank = 3; o.stock.rope = 3;
    const a = o.settlers.find((q) => q.role === 'architect');
    const w = BR.nextWork(o, a);
    S.assignTask(o, a, 'cooper', { pinned: true });
    let n = 0, made = 0, took = null;   // the stock read as the plank and rope are taken (others' builds draw on it too)
    while (a.task && a.task.kind === 'cooper' && n++ < 20000) { S.step(o); if (a.task && a.task.makings) { made++; took = took || { p: o.stock.plank || 0, r: o.stock.rope || 0 }; } }
    check('the architect picks coopering when a bucket is wanted and there is a plank and rope, and makes one at the tool bench from one plank and one length of rope (' + (n * S.TICK / 60).toFixed(0) + ' min)',
      w && w.kind === 'cooper' && o.buckets.length === 1 && took && took.p === 2 && took.r === 2 && made > 0 && n < 20000, JSON.stringify({ w, b: o.buckets.length, took, n }));
    // broken off half made: the plank and rope go back on the stack, and the bucket is not made
    const b = camp(2); b.goals.push('buckets'); b.bucketsWanted = 2; b.stock.plank = 1; b.stock.rope = 1;
    const a2 = b.settlers.find((q) => q.role === 'architect');
    S.assignTask(b, a2, 'cooper', { pinned: true });
    let m = 0; while (!(a2.task && a2.task.makings && a2.act === 'plane') && m++ < 20000) S.step(b);
    const mid = { p: b.stock.plank || 0, r: b.stock.rope || 0 };
    S.assignTask(b, a2, 'idle', { pinned: true });
    check('…and a bucket broken off half made puts its plank and rope back on the stack', mid.p === 0 && mid.r === 0 && b.stock.plank === 1 && b.stock.rope === 1 && b.buckets.length === 0, JSON.stringify({ mid, st: b.stock }));
    const c = camp(2); c.goals.push('buckets'); c.bucketsWanted = 2; c.stock.plank = 0; c.stock.rope = 4;
    const a3 = c.settlers.find((q) => q.role === 'architect'), w3 = BR.nextWork(c, a3);
    check('…and with no plank on the stack the architect does not start one (the shortfall asks for planks instead)', !(w3 && w3.kind === 'cooper') && (BR.shortfall ? (BR.shortfall(c).plank || 0) >= 2 : true), JSON.stringify(w3));
    const full = camp(2); full.goals.push('buckets'); full.bucketsWanted = 2; home(full, 2); full.stock.plank = 4; full.stock.rope = 4;
    const w4 = BR.nextWork(full, full.settlers.find((q) => q.role === 'architect'));
    check('…and once the pair is made the goal is done and no more are coopered', S.goalDone(full, 'buckets') && !(w4 && w4.kind === 'cooper'), JSON.stringify(w4));
  }
  // when to fetch: the stills are the usual way (the CD: "they won't really be fetching fresh water")
  {
    const o = camp(3); home(o, 2); const s = o.settlers.find((q) => q.role === 'gatherer');
    const Wt = (w, fire) => { o.water = w; o.sites.find((x) => x.type === 'campfire').done = fire; return BR.fetchWanted(o, s); };
    const F = [Wt(20, true), Wt(0.5, true), Wt(0, true), Wt(0.5, false), Wt(40, false)];
    o.sites.find((x) => x.type === 'campfire').done = true; o.water = 0;
    const night = (() => { const t = o.t; o.t = Math.floor(t / 86400) * 86400 + 22 * 3600; const r = BR.fetchWanted(o, s); o.t = t; return r; })();
    const nob = (() => { const r = camp(3); r.water = 0; return BR.fetchWanted(r, s); })();
    check('pond water is fetched only when the stills cannot keep the cask: not while they run and it holds water, yes when it is dry, yes with no fire and too little for a round trip, not with no fire and plenty, not by night, not with no bucket',
      JSON.stringify(F) === '[false,false,true,true,false]' && !night && !nob, JSON.stringify({ F, night, nob }));
  }
  // the run: both buckets taken from home, filled at the pond, poured into the cask, set down at home
  {
    const o = camp(4); home(o, 2); o.water = 0; o.sites.find((x) => x.type === 'campfire').done = false;
    const s = o.settlers.find((q) => q.role === 'gatherer'); s.m.thirst = 60; const t0 = o.t;
    S.assignTask(o, s, 'fetch', { pinned: true });
    let n = 0, styles = new Set(), pond = Infinity, full = 0;
    while (s.task && s.task.kind === 'fetch' && n++ < 200000) {
      S.step(o); if (s.carry && s.carry.buckets && s.act === 'walk') styles.add(R.carryStyle(s.carry));
      pond = Math.min(pond, Math.hypot(s.x - o.isl.pond.x, s.z - o.isl.pond.z)); if (o.buckets.every((b) => b.water >= T.bucketL)) full++;
    }
    const cask = o.lay.at(...D.WATER_AT.cask);
    check('a water run takes both buckets (one in each hand, zmh-anim\'s carry-buckets) to the pond, drinks there, fills both, pours ' + (2 * T.bucketL) + ' L into the cask and sets them down at home (' + (n * S.TICK / 3600).toFixed(1) + ' h)',
      n < 200000 && [...styles].join() === 'buckets' && full > 0 && Math.abs(o.water - 2 * T.bucketL) < 0.5 && o.buckets.every((b) => b.x === null && b.water === 0) && !s.carry && s.drankAt > t0 && Math.hypot(s.x - cask.x, s.z - cask.z) < 3,
      JSON.stringify({ n, styles: [...styles], water: o.water, b: o.buckets, carry: s.carry, th: s.m.thirst }));
    // one bucket: one hand
    const b = camp(4); home(b, 1); b.water = 0; b.sites.find((x) => x.type === 'campfire').done = false; const s2 = b.settlers.find((q) => q.role === 'gatherer');
    S.assignTask(b, s2, 'fetch', { pinned: true }); let k = 0, st2 = new Set();
    while (s2.task && s2.task.kind === 'fetch' && k++ < 200000) { S.step(b); if (s2.carry && s2.act === 'walk') st2.add(R.carryStyle(s2.carry)); }
    check('…and with one bucket, one hand (carry-bucket), ' + T.bucketL + ' L home', [...st2].join() === 'bucket' && Math.abs(b.water - T.bucketL) < 0.5, JSON.stringify({ st: [...st2], w: b.water }));
    // a full cask takes only what fits; the rest stays in the bucket
    const c = camp(4); home(c, 2); c.water = 0; c.sites.find((x) => x.type === 'campfire').done = false; const s3 = c.settlers.find((q) => q.role === 'gatherer');
    S.assignTask(c, s3, 'fetch', { pinned: true });
    let j = 0; while (!(s3.task && s3.task.steps[s3.task.i] && s3.task.steps[s3.task.i].fx === 'pourBucket') && j++ < 200000) S.step(c);
    c.water = T.caskL - 4; while (s3.task && s3.task.kind === 'fetch' && j++ < 200000) S.step(c);
    check('…and a cask near full takes only what fits, the rest left in the buckets', c.water <= T.caskL + 1e-9 && c.water > T.caskL - 0.5 && Math.abs(c.buckets.reduce((a, q) => a + q.water, 0) - (2 * T.bucketL - 4)) < 0.6, JSON.stringify({ w: c.water, b: c.buckets }));
    // put off on the way (a need, an order): the buckets stay in hand and the run goes on afterwards
    const d = camp(4); home(d, 2); d.water = 0; d.sites.find((x) => x.type === 'campfire').done = false; const s4 = d.settlers.find((q) => q.role === 'gatherer');
    S.assignTask(d, s4, 'fetch', { pinned: true }); let i = 0;
    while (!(s4.carry && s4.carry.buckets && s4.act === 'walk') && i++ < 200000) S.step(d);
    S.runFor(d, 600); S.assignTask(d, s4, 'idle', { pinned: true });
    const kept = s4.carry && s4.carry.buckets && s4.carry.buckets.length === 2 && s4.plan[0] && s4.plan[0].kind === 'fetch';
    s4.task = null; let k2 = 0; while (!(s4.task && s4.task.kind === 'fetch') && k2++ < 2000) S.step(d);
    while (s4.task && s4.task.kind === 'fetch' && k2++ < 200000) S.step(d);
    check('…and a run put off on the way keeps the buckets in hand and goes on afterwards', kept && Math.abs(d.water - 2 * T.bucketL) < 0.5 && !s4.carry, JSON.stringify({ kept, w: d.water }));
    // dropped on the way: the buckets are put down where the carrier is, and the next run goes for them
    S.assignTask(d, s4, 'fetch', { pinned: true }); i = 0; d.water = 0;
    while (!(s4.carry && s4.carry.buckets && s4.act === 'walk') && i++ < 200000) S.step(d);
    S.runFor(d, 600); s4.task = null; s4.plan = []; S.dropCarry(d, s4);
    const out = d.buckets.every((q) => q.x != null && Math.hypot(q.x - s4.x, q.z - s4.z) < 0.01) && !s4.carry;
    const o2 = d.settlers.find((q) => q.role === 'leader'), ids = BR.bucketsFor(d, o2);
    S.assignTask(d, o2, 'fetch', { pinned: true });
    const goesOut = o2.task && o2.task.steps.some((q) => q.start === 'takeBuckets' && q.outdoor);
    check('…and a run given up sets the buckets down where the carrier stands, and the next run goes out for them', out && ids.length === 2 && goesOut, JSON.stringify({ b: d.buckets, ids, goesOut }));
    // nobody takes a bucket another run has claimed
    const e = camp(4); home(e, 2); e.water = 0; const [p1, p2] = e.settlers.filter((q) => q.role !== 'hunter');
    S.assignTask(e, p1, 'fetch', { pinned: true });
    check('…and the buckets a run has claimed are nobody else\'s to take', BR.bucketsFor(e, p2).length === 0 && !BR.fetchWanted(e, p2), JSON.stringify(BR.bucketsFor(e, p2)));
  }
  // a thirsty settler at a dry cask takes the buckets along; with none, the leader hears of it
  {
    const o = camp(5); home(o, 2); o.water = 0; const s = o.settlers.find((q) => q.role === 'gatherer'); s.m.thirst = 30;
    const cask = o.lay.at(...D.WATER_AT.cask); s.x = cask.x + 2; s.z = cask.z;
    S.assignTask(o, s, 'drink', { pinned: true });
    check('a thirsty settler at camp whose cask is dry goes to the pond with the buckets and brings water home (the CD: "they might each carry buckets to bring freshwater back")',
      s.task && s.task.buckets && s.task.buckets.length === 2 && s.task.steps.some((q) => q.fx === 'pourBucket'), JSON.stringify(s.task && s.task.steps.map((q) => q.fx || q.do)));
    const n = camp(5); n.water = 0; home(n, 2); n.bucketsWanted = 2; n.goals.push('buckets');
    const [a, b, c] = n.settlers.filter((q) => q.role !== 'hunter');
    for (const q of [a, b, c]) { q.m.thirst = 30; q.x = cask.x + 2; q.z = cask.z; }
    const short = () => { const R = n.colony.days.find((q) => q.d === S.dayOf(n)); return R ? R.short : 0; };
    const counts = [];
    for (const q of [a, b, c]) { S.assignTask(n, q, 'drink', { pinned: true }); counts.push(short()); }   // a takes the pair
    check('…and each who goes to the pond for water with no bucket left to carry it in is counted in the leader\'s statistics (the first takes the pair)', counts.join() === '0,1,2', JSON.stringify({ counts, a: a.task && a.task.buckets }));
    // the review: trips with none, TUNE.c.shortH hours each, at TUNE.c.propose hours a week ask for another pair
    const ask = (trips, made = 2, wanted = 2) => {
      const x = camp(5); x.water = 0; home(x, made); x.bucketsWanted = wanted;
      for (let k = T.c.days; k >= 1; k--) x.colony.days.push({ d: S.dayOf(x) - k, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: 0 }, wet: 0, fish: 0, wash: 0, short: k === 1 ? trips : 0 });   // a week's records
      x.phase1 = { done: true, t: 0, day: 1 }; CO.review(x); return x;
    };
    const need = Math.ceil(T.c.propose / T.c.shortH), at = ask(need), under = ask(need - 1), unmade = ask(need, 1), full = ask(need, T.bucketsMax, T.bucketsMax);
    check('…and trips like that coming to ' + T.c.propose + ' h a week (' + T.c.shortH + ' h each) make the leader ask for another pair at the review, the trips counted afresh; not under it, nor before the pair wanted is made, nor past ' + T.bucketsMax,
      at.bucketsWanted === 4 && at.goals.includes('buckets') && at.colony.days.every((q) => q.short === 0) && at.bubbles.concat(at.events).some((e) => /another pair/i.test(e.text)) && under.bucketsWanted === 2 && unmade.bucketsWanted === 2 && full.bucketsWanted === T.bucketsMax,
      JSON.stringify({ need, at: at.bucketsWanted, under: under.bucketsWanted, unmade: unmade.bucketsWanted, full: full.bucketsWanted }));
  }
  // saves
  {
    const o = camp(6); home(o, 2); o.water = 0; o.goals.push('buckets'); o.bucketsWanted = 2;
    const s = o.settlers.find((q) => q.role === 'gatherer'); S.assignTask(o, s, 'fetch', { pinned: true });
    let i = 0; while (!(s.carry && s.carry.buckets) && i++ < 200000) S.step(o); S.runFor(o, 300);
    const old = JSON.parse(JSON.stringify(S.snapshot(camp(6)))); delete old.buckets; delete old.bucketsWanted; delete old.colony;
    const r = S.restore(old);
    check('a save from before buckets restores with none made and none wanted', Array.isArray(r.buckets) && r.buckets.length === 0 && r.bucketsWanted === 0);
    const bad = (patch) => { const x = JSON.parse(JSON.stringify(S.snapshot(o))); patch(x); try { S.validateSnap(x); return false; } catch (e) { return true; } };
    check('…and a save with a bucket of too much or negative water, half a position, a carried bucket that does not exist, or too many wanted is refused',
      bad((x) => { x.buckets[0].water = T.bucketL + 1; }) && bad((x) => { x.buckets[0].water = -1; }) && bad((x) => { x.buckets[0].x = 3; x.buckets[0].z = null; }) && bad((x) => { x.settlers.find((q) => q.carry && q.carry.buckets).carry.buckets = [9999]; }) && bad((x) => { x.bucketsWanted = T.bucketsMax + 2; }) && !bad(() => {}));
    const a = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, 4 * 3600); S.runFor(a, 4 * 3600);
    check('…and a save mid-run, buckets in hand, plays on identically', S.simHash(a) === S.simHash(o) && a.water === o.water && JSON.stringify(a.buckets) === JSON.stringify(o.buckets));
  }
});
/* ---------------- the camp by the pond (phase 3, 8a) ---------------- */
section('pondcamp', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), I = await import('../src/island-terrain.js'), T = D.TUNE;
  const CO = await import('../src/colony.js');
  // proposed by the leader and ranked first on the board (the review ranks it by its hours; here it is the next build)
  const ahead = (o, g) => { CO.propose(o, g); o.goals = [g, ...o.goals.filter((q) => q !== g)]; };
  const P = S.PONDCAMP;
  // where it goes: every island has a place, on dry land on the camp's side, clear of trunks and rocks
  {
    const bad = [];
    for (let seed = 1; seed <= 12; seed++) {
      const o = S.createSim(seed), pc = o.lay.pondCamp, p = o.isl.pond, c = o.isl.camp;
      if (!pc) { bad.push(seed + ' none'); continue; }
      const f = pc.fire, d = Math.hypot(f.x - p.x, f.z - p.z) - p.r;
      const da = Math.abs(((Math.atan2(f.z - p.z, f.x - p.x) - Math.atan2(c.z - p.z, c.x - p.x) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      const dry = (q) => [I.COVER.GRASS, I.COVER.FOREST, I.COVER.ROCKY].includes(I.coverAt(o.isl, q.x, q.z));
      const clear = (q, r) => !o.isl.trees.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < r) && !o.isl.rocks.some((k) => Math.hypot(k.x - q.x, k.z - q.z) < r + k.s);
      if (!dry(f) || !clear(f, P.clearFire) || d < P.from - 0.01 || d > P.to + 0.01 || da > 0.81) bad.push(seed + ' fire ' + JSON.stringify({ d, da }));
      const beds = pc.ground.filter((q) => dry(q) && clear(q, P.clearBed)).length;
      if (pc.ground.length !== 8 || beds < 6 || pc.seats.length !== 8) bad.push(seed + ' beds ' + beds);
    }
    check('every island (seeds 1-12) has a place for the camp by the pond: on dry land on the camp\'s side, ' + P.from + '-' + P.to + ' m past the water, no trunk or rock on the fire, eight places to sleep round it (most clear)', bad.length === 0, bad.join('; '));    // a stream laid across the spot it chose (a ring point in water, the fire itself dry): it goes elsewhere,
    // its whole circle dry (real islands never put water there, so this is what makes the ring check bite)
    const o = S.createSim(1), was = o.lay.pondCamp.fire, isl = o.isl, R = P.R;
    for (let cz = 0; cz < isl.H; cz++) for (let cx = 0; cx < isl.W; cx++) {
      const x = (cx + 0.5) * isl.CELL, z = (cz + 0.5) * isl.CELL, d = Math.hypot(x - was.x, z - was.z);
      if (d > R * 0.4 && d < R + 3) isl.cover[cz * isl.W + cx] = I.COVER.RIVER;
    }
    const moved = S.pondCampOf(isl);
    const wet = moved && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => [R / 2, R].some((r) => I.coverAt(isl, moved.fire.x + Math.cos(k * Math.PI / 4) * r, moved.fire.z + Math.sin(k * Math.PI / 4) * r) !== I.coverAt(isl, moved.fire.x, moved.fire.z) && I.coverAt(isl, moved.fire.x + Math.cos(k * Math.PI / 4) * r, moved.fire.z + Math.sin(k * Math.PI / 4) * r) === I.COVER.RIVER));
    check('…and with water round the spot it chose it picks another whose whole circle is dry', !!moved && Math.hypot(moved.fire.x - was.x, moved.fire.z - was.z) > 1 && !wet, JSON.stringify({ was, now: moved && moved.fire }));
  }
  // a camp with its first pair of buckets made, the pond known, the paths on the board
  const camp = (seed, o2 = {}) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * 86400 });
    o.t = Math.floor(o.t / 86400) * 86400 + 7 * 3600; o.water = T.caskL;
    o.goals = ['path-pond', 'path-raspberry']; o.bucketsWanted = 2;
    for (const g of ['explore', 'pier', 'steps', 'buckets', 'path-pond', 'path-raspberry', 'path-blueberry', 'path-banana']) o.colony.proposed[g] = o.t;   // the leader's earlier projects
    if (o2.pond !== false) o.discovered.pond = o.discovered.pond || { by: 0, t: 0 };
    for (let i = 0; i < (o2.buckets ?? 2); i++) o.buckets.push({ id: o.nextId++, water: 0, x: null, z: null });
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    return o;
  };
  const fireAt = (o) => { const B = D.BUILDINGS.pondfire, f = o.lay.pondCamp.fire; o.sites.push({ id: o.nextId++, type: 'pondfire', goal: 'pondcamp', x: f.x, z: f.z, yaw: o.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); };
  const at = (o, s, q, h) => { s.x = q.x; s.z = q.z; o.t = Math.floor(o.t / 86400) * 86400 + h * 3600; };
  // the leader's project: at the review after phase 1, once the pond is known and the first pair of buckets is
  // made (his own idea, TUNE.c.pondCampOwn hours a week, the walks home from work out there on top), ranked
  // ahead of paths nobody walks yet
  {
    const review = (o) => { o.phase1 = { done: true, t: 0, day: 1 }; CO.review(o); BR.leaderTick(o); return o; };
    const o = review(camp(1)), one = review(camp(1, { buckets: 1 })), nop = review(camp(1, { pond: false }));
    const said = o.bubbles.concat(o.events).some((e) => /sleep by it/.test(e.text));
    check('the leader puts a camp by the pond on the goals board at the review once the pond is known and the first pair of buckets is made, ranked ahead of paths nobody walks, and says why',
      o.goals.indexOf('pondcamp') === 0 && o.goals.includes('path-pond') && said && o.colony.proposed.pondcamp === o.t && o.colony.scores.pondcamp.h >= T.c.propose, JSON.stringify({ goals: o.goals, h: o.colony.scores.pondcamp }));
    check('…and not with one bucket made, nor before the pond is found', !one.goals.includes('pondcamp') && !nop.goals.includes('pondcamp'), JSON.stringify([one.goals, nop.goals]));
    const off = review(camp(1)); off.goals = off.goals.filter((g) => g !== 'pondcamp'); off.colony.review = 0; review(off);
    check('…and taken off the board, it stays off', !off.goals.includes('pondcamp'));
    const x = o.sites.find((q) => q.type === 'pondfire'), f = o.lay.pondCamp.fire;
    check('…and its site is opened where the island has room for it, costing what the campfire does',
      !!x && Math.hypot(x.x - f.x, x.z - f.z) < 1e-9 && JSON.stringify(x.need) === JSON.stringify(D.BUILDINGS.campfire.cost), JSON.stringify(x && x.need));
  }
  // built: the stones and firewood there, the architect builds it, and it is the pond's fire, not the camp's
  {
    const o = camp(2); ahead(o, 'pondcamp'); BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'pondfire'); x.have = { ...x.need };
    const a = o.settlers.find((q) => q.role === 'architect'); at(o, a, { x: x.x + 2, z: x.z + 2 }, 8);
    S.assignTask(o, a, 'build', { pinned: true, site: x.id });
    let n = 0; while (!x.done && n++ < 20000) S.step(o);
    check('the architect builds the fire by the pond from its stones and firewood (' + (n * S.TICK / 60).toFixed(0) + ' min), and the beach campfire is still the camp\'s one', x.done && S.goalDone(o, 'pondcamp') && S.built(o, 'campfire') && o.sites.filter((q) => q.type === 'campfire').length === 1, JSON.stringify({ done: x.done, n }));
  }
  // where they sleep: the nearer camp, rough on the ground by the pond fire once it is built
  {
    const o = camp(3), pc = o.lay.pondCamp, s = o.settlers[1], b = o.settlers[2];
    at(o, s, { x: pc.fire.x + 6, z: pc.fire.z }, 22); b.x = o.lay.fire.x + 3; b.z = o.lay.fire.z;
    const before = BR.makeTask(o, s, 'sleep');
    fireAt(o);
    const T1 = BR.makeTask(o, s, 'sleep'), T2 = BR.makeTask(o, b, 'sleep'), bed = T1.steps[0].to, w = T1.steps[1];
    check('at bedtime a settler nearer the pond fire sleeps rough on the ground by it once it is built, and not before; one nearer the beach sleeps there',
      before.steps[1].slot !== 'pond' && w.slot === 'pond' && w.place === 'ground' && Math.hypot(bed.x - pc.fire.x, bed.z - pc.fire.z) < 6.5 && T2.steps[1].slot !== 'pond' && /rough/.test(T1.label), JSON.stringify({ b: before.steps[1].slot, w: w.slot, t2: T2.steps[1].slot }));
    // after a night out there: under roughE they go home to bed, unless too tired for the walk
    const n = (e) => { s.sleep = { place: 'ground', slot: 'pond', start: 0, end: 1 }; s.m.energy = e; return BR.nightCamp(o, s) ? 'pond' : 'beach'; };
    const r = [n(T.roughE + 5), n(T.roughE - 5), n(T.roughWalkE - 5)];
    s.sleep = { place: 'leanto', slot: 'leanto', start: 0, end: 1 }; s.m.energy = T.roughE - 5; r.push(BR.nightCamp(o, s) ? 'pond' : 'beach');
    check('…and after a night sleeping rough: with ' + T.roughE + '% energy or more again by the pond, under it home to bed at the beach, under ' + T.roughWalkE + '% too tired for the walk and rough again; after a night in bed, the pond',
      JSON.stringify(r) === '["pond","beach","pond","pond"]', JSON.stringify(r));
    // out late: the camp by the pond is home enough
    s.sleep = null; s.m.energy = 80;
    const H = BR.makeTask(o, s, 'home'), g = H.steps[0].to;
    check('…and out late near the pond, "home" is the camp by the pond', Math.hypot(g.x - pc.fire.x, g.z - pc.fire.z) < 1e-6 && /pond/.test(H.steps[0].label), JSON.stringify(H.steps[0]));
    const R1 = BR.makeTask(o, s, 'rest'), seat = R1.steps[0].to;
    const I1 = BR.makeTask(o, s, 'idle'), iseat = I1.steps[0].to;
    check('…and a rest or a breather out there is taken sitting on the ground by the pond fire, not three hours\' walk away', Math.hypot(seat.x - pc.fire.x, seat.z - pc.fire.z) < 2.5 && R1.steps[1].ground === true && Math.hypot(iseat.x - pc.fire.x, iseat.z - pc.fire.z) < 2.5, JSON.stringify([seat, iseat]));
    // at dusk, at work near the pond: not sent the three hours home once its fire is built
    const dusk = (built) => { const q = camp(3); if (built) fireAt(q); const w = q.settlers[1], f = q.lay.pondCamp.fire; at(q, w, { x: f.x + 20, z: f.z }, 20.5); S.assignTask(q, w, 'gather'); w.task.pinned = false; BR.checkInterrupts(q, w); return w.task && w.task.kind; };
    const dk = [dusk(false), dusk(true)];
    check('…and at dusk near the pond: sent home without its fire, kept at work with it', dk[0] === 'home' && dk[1] !== 'home', JSON.stringify(dk));
  }
  // worn out in the daytime: a nap that lasts, not a sleep that ends the tick it begins
  {
    const o = camp(4); fireAt(o); const pc = o.lay.pondCamp, s = o.settlers[1];
    at(o, s, pc.ground[1], 14); s.m.energy = 3;
    const need = (await import('../src/utility.js')).criticalNeeds(o, s).find((c) => c.kind === 'sleep');   // the critical need (step E2)
    S.assignTask(o, s, 'sleep', { need, pinned: true });
    const T0 = s.task; let starts = new Set(), n = 0;
    while (s.task === T0 && n++ < 2000) { S.step(o); if (s.sleep && s.act === 'sleep') starts.add(s.sleep.start); }
    const night = (() => { const q = camp(4); at(q, q.settlers[1], q.lay.fire, 22); q.settlers[1].m.energy = 3; return BR.makeTask(q, q.settlers[1], 'sleep', { need: { kind: 'sleep', urgent: true, why: 'energy' } }); })();
    check('a settler worn out in the afternoon naps, once, about two hours (' + (n * S.TICK / 60).toFixed(0) + ' min) and wakes rested a little; at night the same need is a whole night\'s sleep',
      need && need.why === 'energy' && T0.steps[1].until === 'napped' && starts.size === 1 && n * S.TICK >= 100 * 60 && n * S.TICK <= 130 * 60 && s.m.energy > 10 && night.steps[1].until === 'rested', JSON.stringify({ need, starts: starts.size, n, e: s.m.energy, u: night.steps[1].until }));
  }
  // saves
  {
    const o = camp(5); fireAt(o); o.colony.proposed.pondcamp = o.t; o.goals.unshift('pondcamp');
    const pc = o.lay.pondCamp, s = o.settlers[1]; at(o, s, { x: pc.fire.x + 5, z: pc.fire.z }, 22);
    S.assignTask(o, s, 'sleep', { pinned: true }); S.runFor(o, 1800);
    const a = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, 10 * 3600); S.runFor(a, 10 * 3600);
    check('a save with a settler asleep by the pond fire plays on identically', S.simHash(a) === S.simHash(o) && a.colony.proposed.pondcamp === o.colony.proposed.pondcamp && a.sites.some((q) => q.type === 'pondfire' && q.done));
    const old = JSON.parse(JSON.stringify(S.snapshot(camp(5)))); delete old.colony;
    const r = S.restore(old); r.phase1 = { done: true, t: 0, day: 1 }; CO.review(r);
    check('…and a save from before the camp by the pond (and before the colony brain) has it proposed when its time has come', r.goals.includes('pondcamp'));
  }
});
section('showers', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), I = await import('../src/island-terrain.js'), ST = await import('../src/structures.js'), MV = await import('../src/mat-vessels.js'), MS = await import('../src/mat-structures.js'), M = await import('../src/materials.js'), T = D.TUNE;
  const SH = ST.SHOWER, P = S.SHOWERS, PC = S.PONDCAMP, CO = await import('../src/colony.js');
  // proposed by the leader and ranked first on the board (the review ranks it by its hours; here it is the next build,
  // pinned, since a test camp has counted none of the washing that would give it hours of its own)
  const ahead = (o, g) => { CO.propose(o, g); o.goals = [g, ...o.goals.filter((q) => q !== g)]; o.colony.pins[g] = o.t; };
  // where they stand: every island has room by the pond fire, every stall and the ground behind its
  // ladder dry, clear of trunks and rocks, outside the sleeping ring, near level
  {
    const bad = []; let front = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const o = S.createSim(seed), L = o.lay, sh = L.showers, f = L.pondCamp && L.pondCamp.fire;
      if (!sh) { bad.push(seed + ' none'); continue; }
      const dry = (q) => [I.COVER.GRASS, I.COVER.FOREST, I.COVER.ROCKY].includes(I.coverAt(o.isl, q.x, q.z));
      // no trunk or rock within its clearance of any part of the three stalls: posts, ladders, the ground in
      // front (an independent walk round the footprint's edge every 10 cm)
      const W = ST.SHOWER_STALLS[2] + SH.w / 2, F0 = -SH.d / 2, B0 = ST.SHOWER_LADDER_Z, edge = [];
      for (let u = -W; u <= W + 1e-9; u += 0.1) edge.push([u, F0], [u, B0]);
      for (let v = F0; v <= B0 + 1e-9; v += 0.1) edge.push([-W, v], [W, v]);
      const pts = edge.map(([u, v]) => ({ x: sh.x + L.right.x * u + L.fwd.x * v, z: sh.z + L.right.z * u + L.fwd.z * v }));
      const tooNear = (o, r) => pts.some((q) => Math.hypot(o.x - q.x, o.z - q.z) < r);
      const trunk = o.isl.trees.find((t) => Math.hypot(t.x - sh.x, t.z - sh.z) < 10 && tooNear(t, P.clear + P.trunk * t.h)), rock = o.isl.rocks.find((k) => Math.hypot(k.x - sh.x, k.z - sh.z) < 10 && tooNear(k, P.clear + k.s));
      if (trunk || rock) bad.push(seed + ' ' + (trunk ? 'trunk ' + trunk.id : 'rock'));
      const hs = [];
      for (const st of sh.stalls) for (const q of [st.stand, st.ladder]) {
        if (!dry(q) || Math.hypot(q.x - f.x, q.z - f.z) < PC.sleepR + 1.2) bad.push(seed + ' ' + JSON.stringify(q));
        hs.push(I.heightAt(o.isl, q.x, q.z));
      }
      const d = Math.hypot(sh.x - f.x, sh.z - f.z);
      if (Math.max(...hs) - Math.min(...hs) > P.level + 1e-9 || d < P.from - 1e-9 || d > P.to + 1e-9) bad.push(seed + ' level/distance ' + JSON.stringify({ d, lv: Math.max(...hs) - Math.min(...hs) }));
      // the stalls' fronts face -fwd: the fire in front (or beside) rather than behind
      if ((f.x - sh.x) * L.fwd.x + (f.z - sh.z) * L.fwd.z <= 1) front++;
    }
    check('every island (seeds 1-30) has room for the three shower stalls by the pond fire: ' + P.from + '-' + P.to + ' m from it, each stall and its ladder\'s foot on dry ground, every trunk and rock clear of its footprint (a trunk by ' + P.clear + ' m and ' + P.trunk + ' m a metre of tree), outside the sleeping ring, within ' + P.level + ' m of level', bad.length === 0, bad.join('; '));
    check('…with the fire in front of the stalls or beside them, not behind, on most islands (' + front + ' of 30)', front >= 27, String(front));
  }
  // the two limits the islands never reach, made to bite: water laid across the spot it chose (it goes
  // elsewhere, dry), and a tighter cap on how far off level (it keeps to it, or finds nothing)
  {
    const o = S.createSim(1), was = o.lay.showers, isl = o.isl, L = o.lay;
    const ref = isl.cover.slice();
    for (const st of was.stalls) for (const q of [st.stand, st.ladder]) { const cx = Math.floor(q.x / isl.CELL), cz = Math.floor(q.z / isl.CELL); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) isl.cover[(cz + dz) * isl.W + cx + dx] = I.COVER.RIVER; }
    const moved = S.showersOf(isl, L.pondCamp, L.fwd, L.right);
    const wet = !moved || moved.stalls.some((st) => [st.stand, st.ladder].some((q) => I.coverAt(isl, q.x, q.z) === I.COVER.RIVER));
    check('…and with a stream laid across the spot it chose it picks another, every stall on dry ground', !!moved && !wet && Math.hypot(moved.x - was.x, moved.z - was.z) > 0.4, JSON.stringify({ was: [was.x, was.z], now: moved && [moved.x, moved.z] }));
    isl.cover = ref;
    // and a boulder rolled into the middle of it: elsewhere, the boulder clear
    const rocks = isl.rocks, boulder = { x: was.x, z: was.z, s: 0.8 }; isl.rocks = rocks.concat([boulder]);
    const away = S.showersOf(isl, L.pondCamp, L.fwd, L.right); isl.rocks = rocks;
    check('…and with a boulder rolled into the middle of it, it goes where the boulder is clear of every stall', !!away && Math.hypot(away.x - boulder.x, away.z - boulder.z) > 2.6 + boulder.s, JSON.stringify(away && [away.x - boulder.x, away.z - boulder.z]));
    const keep = P.level; P.level = 0.03;
    const flat = S.showersOf(isl, L.pondCamp, L.fwd, L.right); P.level = keep;
    check('…and held to ' + 0.03 + ' m of level it keeps to it or finds nothing (seed 1\'s spot is ' + was.level.toFixed(2) + ' m off)', was.level > 0.03 && (!flat || flat.level <= 0.03 + 1e-9), JSON.stringify(flat && flat.level));
  }
  // the stalls as built: zmh-materials' shower (showerInfo) in this camp's logs
  {
    const parts = ST.STRUCTURES.showers, r = M.logR, bad = [], V = MV.VESSELS.tub;
    const tubs = parts.filter((p) => p.vessel === 'tub');
    if (tubs.length !== 3 || tubs.some((p, i) => Math.abs(p.x - ST.SHOWER_STALLS[i]) > 1e-9 || Math.abs(p.y - SH.deck) > 1e-9 || Math.abs(p.z - SH.tub.z) > 1e-9)) bad.push('tubs ' + JSON.stringify(tubs));
    if (parts.slice(-3).some((p) => p.vessel !== 'tub')) bad.push('tubs not last');
    for (const cx of ST.SHOWER_STALLS) {
      const deck = parts.filter((p) => p.k === 'S4' && Math.abs(p.yaw - Math.PI / 2) < 1e-9 && Math.abs(p.x - cx) < 0.6);
      if (deck.some((p) => Math.abs(p.y + r('S4') - SH.deck) > 1e-6)) bad.push(cx + ' deck height');
      if (deck.some((p) => Math.abs(p.x - cx) - r('S4') < V.pipe.r + 0.01)) bad.push(cx + ' no slot for the pipe');
      for (const sd of [-1, 1]) if (!deck.some((p) => Math.sign(p.x - cx) === sd && Math.abs(p.x - cx) - r('S4') < V.rBase - 0.05)) bad.push(cx + ' tub unsupported ' + sd);
      const beams = parts.filter((p) => p.k === 'S4' && p.yaw === 0 && Math.abs(p.x - cx) < 1e-9);
      if (beams.length !== 2 || beams.some((b) => Math.abs(b.y + r('S4') - (SH.deck - 2 * r('S4'))) > 1e-6)) bad.push(cx + ' beams ' + beams.length);
      const posts = parts.filter((p) => p.k === 'S8' && Math.abs(Math.abs(p.x - cx) - SH.w / 2) < 1e-9);
      if (posts.length !== 4 || posts.some((q) => Math.abs(q.y + M.logLen('S8') / 2 - (beams[0].y - r('S4'))) > 1e-6 || q.y - M.logLen('S8') / 2 > -0.05)) bad.push(cx + ' posts');
      const rungs = parts.filter((p) => p.k === 'K2' && Math.abs(p.x - cx) < 1e-9 && Math.abs(p.z - ST.SHOWER_LADDER_Z) < 1e-9).map((p) => p.y);
      if (JSON.stringify(rungs) !== JSON.stringify(SH.ladder.rungs)) bad.push(cx + ' rungs ' + JSON.stringify(rungs));
    }
    if (ST.SHOWER_LADDER_Z - r('S8') <= SH.d / 2 + r('S4')) bad.push('ladder in the back beam');
    const floor = M.STONES.sM.size[1];
    if (SH.rose.y - floor < MS.SHOWER_FIT.head) bad.push('the rose at ' + (SH.rose.y - floor).toFixed(2) + ' m over the slabs');
    if (Math.max(SH.lever.shut[1], SH.lever.open[1]) - floor > MS.SHOWER_FIT.reach) bad.push('lever out of reach');
    check('each stall is zmh-materials\' shower in this camp\'s logs: the tub on a deck at ' + SH.deck + ' m over a slot for its pipe, a pole under each side of it, the deck on two beams on four sunk posts, the ladder\'s rungs where showerInfo puts them behind the back beam, the rose clear of a ' + MS.SHOWER_FIT.head + ' m head over the slabs and the lever in reach, the tubs last', bad.length === 0, bad.join('; '));
  }
  const camp = (seed) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * 86400 });
    o.t = Math.floor(o.t / 86400) * 86400 + 7 * 3600; o.water = T.caskL;
    o.goals = ['path-pond', 'path-raspberry']; o.bucketsWanted = 2;
    for (const g of ['explore', 'pier', 'steps', 'buckets', 'pondcamp', 'path-pond', 'path-raspberry', 'path-blueberry', 'path-banana']) o.colony.proposed[g] = o.t;   // the leader's earlier projects
    o.discovered.pond = o.discovered.pond || { by: 0, t: 0 };
    for (let i = 0; i < 2; i++) o.buckets.push({ id: o.nextId++, water: 0, x: null, z: null });
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    return o;
  };
  const fireAt = (o) => { const B = D.BUILDINGS.pondfire, f = o.lay.pondCamp.fire; o.sites.push({ id: o.nextId++, type: 'pondfire', goal: 'pondcamp', x: f.x, z: f.z, yaw: o.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); };
  // the leader's project: at the review once the pond fire is built, on the hours a week spent washing (a
  // shower saving TUNE.c.showerSave of them), ranked ahead of paths nobody walks yet
  {
    const review = (o, wash) => {
      for (let k = T.c.days; k >= 1; k--) o.colony.days.push({ d: S.dayOf(o) - k, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: 0 }, wet: 0, fish: 0, wash: wash / T.c.days, short: 0 });
      o.phase1 = { done: true, t: 0, day: 1 }; CO.review(o); BR.leaderTick(o); return o;
    };
    const need = T.c.propose / T.c.showerSave, lit = () => { const q = camp(1); fireAt(q); return q; };
    const o = review(lit(), need + 1), before = review(camp(1), need + 1), few = review(lit(), need - 1);
    const said = o.bubbles.concat(o.events).some((e) => /pull the lever/.test(e.text));
    check('the leader puts three shower stalls on the goals board at the review once the pond fire is built and the camp washes ' + need + ' h a week or more, ranked ahead of paths nobody walks, and says why', o.goals.indexOf('showers') === 0 && o.goals.includes('path-pond') && said && o.colony.proposed.showers === o.t && /washing/.test(o.colony.scores.showers.why), JSON.stringify({ goals: o.goals, h: o.colony.scores.showers }));
    check('…and not before the pond fire is built, nor at less washing', !before.goals.includes('showers') && !few.goals.includes('showers'), JSON.stringify([before.goals, few.goals]));
    const off = review(lit(), need + 1); off.goals = off.goals.filter((g) => g !== 'showers'); off.colony.review = 0; CO.review(off);
    check('…and taken off the board, it stays off', !off.goals.includes('showers'));
    const x = o.sites.find((q) => q.type === 'showers'), L = o.lay.showers, c = D.BUILDINGS.showers.cost;
    check('…and its site is opened where the island has room, costing its logs and slabs, and two planks and a rope for each tub', !!x && Math.hypot(x.x - L.x, x.z - L.z) < 1e-9 && JSON.stringify(x.need) === JSON.stringify(c) && c.plank === 6 && c.rope === 3, JSON.stringify(x && x.need));
    // the tubs wait for their planks and rope: everything else there, the build stops short of them
    x.have = { ...x.need }; delete x.have.plank; delete x.have.rope;
    const n = ST.STRUCTURES.showers.length, w = S.wanted(x);
    const short = S.readyParts(x), wantsTub = JSON.stringify(w) === JSON.stringify(['plank', 'plank', 'rope', 'plank', 'plank', 'rope', 'plank', 'plank', 'rope']);
    x.have.plank = 6; x.have.rope = 3;
    check('…and its tubs wait for their planks and rope: with everything else there it can put up all but the three tubs and wants two planks and a rope for each', short === n - 3 && wantsTub && S.readyParts(x) === n && S.wanted(x).length === 0, JSON.stringify({ short, n, w }));
  }
  // work for a fed camp: held with the paths while the food store is low (a soak took food to nothing on
  // every seed without it), its logs out of the gatherers' shortfall and its carrying off the board
  {
    const o = camp(3); fireAt(o); ahead(o, 'showers'); BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'showers'), meals = (n) => { o.food = [{ kind: 'meal', n, exp: 60 * 86400 }]; };
    meals(1000); const fed = BR.activeSites(o).includes(x);
    meals(0); const hungry = BR.activeSites(o).includes(x);
    const g = o.settlers.find((q) => q.role === 'gatherer'), job = BR.nextWork ? BR.nextWork(o, g) : null;
    check('the stalls are work for a fed camp: on the board with the store full, held with the paths while it is low', fed && !hungry && BR.waitsFed(x) && o.pathsHeld === true, JSON.stringify({ fed, hungry, held: o.pathsHeld, job }));
  }
  // the stalls' wants come ahead of the paths': with the other builds lacking nothing, the woodcutters are
  // asked for the tubs' large log alone, not for it among the paths' hundreds of small ones
  {
    const o = camp(3); fireAt(o); ahead(o, 'showers'); BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'showers'); x.have = { ...x.need }; delete x.have.plank;
    o.food = [{ kind: 'meal', n: 1000, exp: 60 * 86400 }];
    const sh = BR.shortfall(o);
    check('the stalls\' wants come ahead of the paths\': with the other builds lacking nothing the shortfall is the tubs\' planks and the large log they are ripped from, not the paths\'', !!sh && !sh.paths && sh.plank === 6 && sh.logs.L === 2, JSON.stringify(sh));
  }
  // the leader stays at camp to cook at a mealtime: not out to the stalls to carry or build (out there the mealtimes
  // went by and the catch spoiled); the others carry to them. Since E3b roles are a soft bonus, so between meals
  // the leader may carry like anyone, and cooking at a mealtime is the leader's own recurring job (the CD, 2026-12-11)
  {
    const o = camp(4); fireAt(o); ahead(o, 'showers'); BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'showers');
    o.food = [{ kind: 'meal', n: 1000, exp: 60 * 86400 }]; o.t = Math.floor(o.t / 86400) * 86400 + 10 * 3600;
    for (const k of ['S8', 'K6', 'K4', 'K2', 'S4']) o.stock[k] = 40; o.stock.sM = 20;
    x.have = { S8: 12 };   // the first posts there: the leader could put them up as well as carry
    const lead = o.settlers.find((q) => q.role === 'leader'), hunter = o.settlers.find((q) => q.role === 'hunter');
    const H = BR.nextWork(o, hunter), G = BR.nextWork(o, o.settlers.find((q) => q.role === 'gatherer'));
    o.food.push({ kind: 'fish', n: 6, exp: o.t + 86400 }); o.t = Math.floor(o.t / 86400) * 86400 + 11.75 * 3600;
    const L = BR.nextWork(o, lead);
    check('at a mealtime with a catch in, the leader cooks at camp while the stalls go up, neither carrying to them nor building them; between meals the others work for them (carry, chop or roll their rope)', L && L.kind === 'cook' && [H, G].every((q) => q && q.goal === 'showers'), JSON.stringify({ L, H, G }));
  }
  // a large log is wanted (the tubs' planks): with a half-worked tree whose trunk has none, a tree that has
  // one is felled, rather than going on from limb to limb
  {
    const o = camp(5), TR = await import('../src/trees.js'), near = (t) => Math.hypot(t.x - o.lay.pile.x, t.z - o.lay.pile.z);
    const hasL = (t) => BR.treeLeft(o, t).some((p) => p.key[0] === 'L');
    const plain = o.isl.trees.filter((t) => near(t) < 200 && !hasL(t)).sort((a, b) => near(a) - near(b))[0];
    o.world.limbs[plain.id] = { n: TR.treeLimbs(o.isl, plain).length, down: [] };
    const J = BR.treeJob(o, { L: 1, M: 0, S: 0, K: 0 }, false);
    check('a large log wanted, and the tree in hand has none in its trunk: one that has is felled instead', !!J && J.tree !== plain && hasL(J.tree), JSON.stringify({ plain: plain.id, J: J && { id: J.tree.id, limb: J.limb, fell: J.fell } }));
  }
  // built by the architect, and a save mid-build plays on identically
  {
    const o = camp(2); fireAt(o); ahead(o, 'showers'); BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'showers'); x.have = { ...x.need };
    const a = o.settlers.find((q) => q.role === 'architect'); a.x = x.x + 2; a.z = x.z + 2;
    S.assignTask(o, a, 'build', { pinned: true, site: x.id });
    S.runFor(o, 3 * 3600);
    const mid = S.restore(JSON.parse(JSON.stringify(S.snapshot(o)))), p0 = x.prog;
    let n = 0; while (!x.done && n++ < 400000) { S.step(o); if (!a.task || a.task.site !== x.id) { a.m.energy = a.m.hunger = a.m.thirst = 100; S.assignTask(o, a, 'build', { pinned: true, site: x.id }); } }
    check('the architect builds the three stalls (' + (x.prog || x.hours) + ' of ' + x.hours + ' h), and the goal is done', x.done && S.goalDone(o, 'showers'), JSON.stringify({ done: x.done, prog: x.prog, n }));
    const m2 = S.restore(JSON.parse(JSON.stringify(S.snapshot(mid))));
    S.runFor(mid, 3600); S.runFor(m2, 3600);
    check('…and a save made while they go up plays on identically', p0 > 0 && S.simHash(mid) === S.simHash(m2) && mid.colony.proposed.showers === m2.colony.proposed.showers, JSON.stringify({ p0 }));
    const old = JSON.parse(JSON.stringify(S.snapshot((() => { const q = camp(5); fireAt(q); q.goals.push('showers'); return q; })()))); delete old.colony;
    const r = S.restore(old); r.phase1 = { done: true, t: 0, day: 1 }; CO.review(r);
    check('…and a save from before the colony brain with the stalls on its board keeps them there once (counted as proposed)', r.goals.filter((g) => g === 'showers').length === 1 && r.colony.proposed.showers != null, JSON.stringify(r.goals));
  }
  // the shower itself (8b-ii; the CD's answers, 2026-12-08): a pair of buckets kept at the stalls, and a
  // settler due a wash fills a stall's tub from the pond with them (zmh-anim's fill-tub, a bucket at a
  // time), opens the valve (lever), showers and shuts it: clean to 100%, +5 mood, the tub empty again
  const R = await import('../src/rig.js'), A = await import('../src/anim-moves.js');
  const stallsDone = (o) => { fireAt(o); ahead(o, 'showers'); BR.leaderTick(o); const x = o.sites.find((q) => q.type === 'showers'); x.have = { ...x.need }; x.prog = x.hours; x.done = true; x.doneT = o.t; return x; };
  const up = (o, keep) => { for (const q of o.settlers) if (q !== keep) for (const k in q.m) q.m[k] = 100; };
  {
    const o = camp(1), x = stallsDone(o); BR.leaderTick(o);
    const asked = o.bucketsWanted === 4 && !!o.stallBucketsOffered;
    for (let i = 0; i < 2; i++) o.buckets.push({ id: o.nextId++, water: 0, x: null, z: null });
    const g = o.settlers.find((q) => q.role === 'gatherer'), wanted = BR.stallBucketsWanted(o, g);
    S.assignTask(o, g, 'stallBuckets', { pinned: true });
    let n = 0; while (g.task && g.task.kind === 'stallBuckets' && n++ < 300000) { up(o); S.step(o); }
    const kept = o.buckets.filter((b) => BR.atStalls(o, b)).length;
    check('once the stalls are built the leader asks for a pair of buckets for them (' + o.bucketsWanted + ' in all), and once made a settler carries a pair out and leaves them by the stalls', asked && wanted && kept === 2 && !BR.stallBucketsWanted(o, g), JSON.stringify({ asked, wanted, kept, n }));
    // a bather at the stalls, due a wash: a shower (the walk is short), with the pair kept there
    const s = o.settlers.find((q) => q.role === 'architect'), L = o.lay.showers, sc = s.look.height || 1;
    const f = o.lay.pondCamp.fire; Object.assign(s, { x: f.x + 1, z: f.z + 1 }); s.m.clean = 30; s.m.mood = 60;
    o.t = Math.floor(o.t / 86400) * 86400 + 9 * 3600;
    const T0 = S.assignTask(o, s, 'bathe', { pinned: true }), names = T0 ? T0.steps.map((q) => q.name || q.act || q.do) : [];
    const plan = names.filter((q) => q === 'fill-tub').length === 2 && names.filter((q) => q === 'lever').length === 2 && names.includes('shower');
    const k = T0 && T0.tub, gy = I.heightAt(o.isl, x.x, x.z), q = k != null && L.stalls[k];
    const tub = q && { x: q.stand.x, y: gy + SH.deck, z: q.stand.z }, ty = Math.atan2(-o.lay.fwd.x, o.lay.fwd.z), cy = Math.cos(ty), sy = Math.sin(ty);
    const W = (p) => ({ x: tub.x + cy * p[0] - sy * p[2], y: tub.y + p[1], z: tub.z + sy * p[0] + cy * p[2] });
    let most = 0, openRun = true, ran = 0, tipped = 0, overTub = 0, gripMiss = 0, gripN = 0, rig = null, prev = null, mood0 = s.m.mood; n = 0;
    while (s.task && s.task === T0 && n++ < 400000) {
      up(o, s); S.step(o);
      most = Math.max(most, o.tubs[k].water);
      if (s.act === 'shower') { ran++; if (o.tubs[k].open !== 1) openRun = false; }
      if (s.pass || s.act === 'lever') {
        const v = R.viewOf(s, prev, 1, 1, o); if (!rig) rig = R.makeRig(v, o.isl);
        R.updateRig(rig, v, S.TICK / 48, o.isl);
        const it = rig.work && rig.work.items && rig.work.items[0];
        // the bucket tipped over the tub: its rim's middle inside the tub's mouth, over its rim
        if (s.pass && it && it.up && it.up.y < 0) { tipped++; if (Math.hypot(it.at.x - tub.x, it.at.z - tub.z) < MV.VESSELS.tub.rTop && it.at.y > gy + SH.tub.rim) overTub++; }
        // the right palm on the lever's grip as the tub draws it (tubValve, turned as render.js turns the tub)
        if (s.act === 'lever' && it && it.open > 0.2 && it.open < 0.8 && rig.blendT >= 1) { const g = W(MV.tubValve(it.open).grip), w = { x: (rig.J[11].x + rig.J[12].x) / 2, y: (rig.J[11].y + rig.J[12].y) / 2, z: (rig.J[11].z + rig.J[12].z) / 2 }; gripMiss = Math.max(gripMiss, Math.hypot(w.x - g.x, w.y - g.y, w.z - g.z)); gripN++; }
      } else rig = null;
      prev = { x: s.x, z: s.z, pass: s.pass && { ...s.pass } };
    }
    check('a settler due a wash by the stalls takes a shower: the pair kept there filled at the pond and tipped into a stall\'s tub up its ladder (zmh-anim\'s fill-tub, twice), the valve opened (lever), a shower, the valve shut', plan && !!T0 && T0.label === 'Take a shower', JSON.stringify(names));
    check('…the tub fills to ' + T.tubL + ' litres, runs while they shower with its valve open, and is empty and shut after', most === T.tubL && ran > 0 && openRun && o.tubs[k].water === 0 && o.tubs[k].open === 0, JSON.stringify({ most, ran, openRun, tub: o.tubs[k] }));
    check('…and they come out clean (' + s.m.clean.toFixed(0) + '%) and ' + T.showerMood + ' happier, the pair left at the stalls', s.m.clean >= 98 && s.stats.showers === 1 && s.m.mood > mood0 && o.buckets.filter((b) => BR.atStalls(o, b)).length === 2 && s.beliefs.showerWalk && s.beliefs.showerWalk.n === 1, JSON.stringify({ clean: s.m.clean, mood: [mood0, s.m.mood], showers: s.stats.showers, belief: s.beliefs.showerWalk }));
    check('…each bucket is tipped over the tub as the page draws it (its rim inside the mouth, over the rim)', tipped >= 4 && overTub === tipped, JSON.stringify({ tipped, overTub }));
    check('…and the hand is on the lever as the page draws it, all the way round (the palm ' + (gripMiss * 100).toFixed(1) + ' cm from its grip)', gripN > 5 && gripMiss < 0.06, JSON.stringify({ gripN, gripMiss }));
    // too far for this settler: a wash as before; and the tub and its valve in a save
    // (with a pair kept at the stalls and the tubs empty, so only the walk can send them elsewhere)
    const far = camp(1); stallsDone(far); const fs = far.settlers[0]; fs.m.clean = 30;
    for (const b of far.buckets) Object.assign(b, { x: far.lay.showers.stalls[1].ladder.x, z: far.lay.showers.stalls[1].ladder.z });
    const near = BR.showerPlan(far, { ...fs, x: far.lay.showers.x + 3, z: far.lay.showers.z + 3 });
    const TF = S.assignTask(far, fs, 'bathe', { pinned: true });
    check('a settler due a wash further from the stalls than they think a shower worth (' + D.LESSONS.showerWalk.start + ' m to begin with; ' + Math.round(Math.hypot(fs.x - far.lay.showers.x, fs.z - far.lay.showers.z)) + ' m) washes as before, where one close by would shower', !!near && !!TF && TF.label !== 'Take a shower' && !TF.steps.some((q) => q.name === 'fill-tub'), TF && TF.label);
    const snap = JSON.parse(JSON.stringify(S.snapshot(o))); snap.tubs[0].water = T.tubL + 1;
    let threw = false; try { S.restore(snap); } catch { threw = true; }
    const old = JSON.parse(JSON.stringify(S.snapshot(far))); delete old.tubs;
    check('the tubs\' water and valves are in the save; a tub over full is a bad save, and a save from before has them empty and shut', threw && JSON.stringify(S.restore(old).tubs) === JSON.stringify(ST.SHOWER_STALLS.map(() => ({ water: 0, open: 0 }))), String(threw));
    // every settler's scale plays fill-tub on this stall (tubFor holds it inside what the move is made for)
    const sizes = [...D.FOUNDERS, ...D.NEWCOMERS].map((d) => d.look.height || 1), nofit = sizes.filter((h) => { try { A.passPlace('fill-tub', { x: 0, y: 0, z: 0 }, 0, h, BR.tubFor(h)); return false; } catch { return true; } });
    check('every settler, ' + Math.min(...sizes) + '-' + Math.max(...sizes) + ' tall, can fill the stall\'s tub (zmh-anim\'s fill-tub, the stall held inside TUB_FIT for them)', nofit.length === 0, JSON.stringify(nofit));
  }
});
let HT = null;
{ const I = await import('../src/island-terrain.js'); HT = I.heightAt; }

/* ---------------- the cabin by the pond (phase 3, 8c-i) ---------------- */
section('cabin', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), I = await import('../src/island-terrain.js'), ST = await import('../src/structures.js'), M = await import('../src/materials.js'), T = D.TUNE;
  const C = ST.CABIN, K = S.CABINS, PC = S.PONDCAMP, DAY = 86400, CO = await import('../src/colony.js'), CABIN_GOALS = ['pondcabin', 'pondcabin2', 'pondcabin3'];
  // proposed by the leader and ranked first on the board (the review ranks it by its hours; here it is the next build)
  const ahead = (o, g) => { CO.propose(o, g); o.goals = [g, ...o.goals.filter((q) => q !== g)]; };
  // where it stands (sim.js cabinOf): on most islands, every corner of it and the ground before its door dry,
  // within K.level of level, clear of trunks and rocks, clear of the stalls, the fire and its sleeping places
  {
    const bad = []; let none = 0, front = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const o = S.createSim(seed), L = o.lay, c = L.pondCabin, f = L.pondCamp && L.pondCamp.fire;
      if (!c) { none++; continue; }
      const hw = C.w / 2 + K.eave, z0 = -C.d / 2 - K.porch, z1 = C.d / 2 + K.eave, W = (u, v) => ({ x: c.x + L.right.x * u + L.fwd.x * v, z: c.z + L.right.z * u + L.fwd.z * v });
      // an independent walk over the footprint every 25 cm, and round its edge every 10 cm
      const inside = [], edge = [];
      for (let u = -hw; u <= hw + 1e-9; u += 0.25) for (let v = z0; v <= z1 + 1e-9; v += 0.25) inside.push(W(u, v));
      for (let u = -hw; u <= hw + 1e-9; u += 0.1) edge.push(W(u, z0), W(u, z1));
      for (let v = z0; v <= z1 + 1e-9; v += 0.1) edge.push(W(-hw, v), W(hw, v));
      const local = (q) => { const dx = q.x - c.x, dz = q.z - c.z; return [dx * L.right.x + dz * L.right.z, dx * L.fwd.x + dz * L.fwd.z]; };
      const inFoot = (q, m = 0) => { const [u, v] = local(q); return Math.abs(u) < hw + m && v > z0 - m && v < z1 + m; };
      const gap = (q) => inFoot(q) ? 0 : Math.min(...edge.map((e) => Math.hypot(e.x - q.x, e.z - q.z)));
      if (inside.some((q) => ![I.COVER.GRASS, I.COVER.FOREST, I.COVER.ROCKY].includes(I.coverAt(o.isl, q.x, q.z)))) bad.push(seed + ' wet');
      const hs = inside.map((q) => I.heightAt(o.isl, q.x, q.z));
      if (Math.max(...hs) - Math.min(...hs) > K.level + 0.05) bad.push(seed + ' level ' + (Math.max(...hs) - Math.min(...hs)).toFixed(2));
      const trunk = o.isl.trees.find((t) => Math.hypot(t.x - c.x, t.z - c.z) < 12 && gap(t) < K.clear + K.trunk * t.h - 1e-6), rock = o.isl.rocks.find((k) => Math.hypot(k.x - c.x, k.z - c.z) < 12 && gap(k) < K.clear + k.s - 1e-6);
      if (trunk || rock) bad.push(seed + ' ' + (trunk ? 'trunk ' + trunk.id : 'rock'));
      if ([f, ...L.pondCamp.ground].some((q) => gap(q) < 1.0 - 1e-6)) bad.push(seed + ' on the fire or a sleeping place');
      const sh = L.showers;
      if (sh) for (const st of sh.stalls) for (const q of [st.stand, st.ladder]) if (inFoot(q, K.gap)) bad.push(seed + ' on the stalls');
      const d = Math.hypot(c.x - f.x, c.z - f.z);
      if (d < K.from - 1e-9 || d > K.to + 1e-9) bad.push(seed + ' at ' + d.toFixed(1) + ' m');
      if ((f.x - c.x) * L.fwd.x + (f.z - c.z) * L.fwd.z <= 1) front++;
      if (c.beds.length !== 4 || c.beds.some((b) => !inFoot(b))) bad.push(seed + ' beds');
    }
    check('the cabin has a place by the pond fire on most islands (none on ' + none + ' of 40): ' + K.from + '-' + K.to + ' m from it, its footprint and eaves and the ground before its door dry, within ' + K.level + ' m of level, every trunk and rock clear of it, clear of the stalls by ' + K.gap + ' m and of the fire and every sleeping place round it', bad.length === 0 && none <= 4, bad.join('; '));
    check('…its door toward the fire, not its back, on most of them (' + front + ')', front >= 26, String(front));
  }
  // the finder's limits, made to bite on seed 1: a boulder on the spot it chose, a stricter level, a fire with
  // nowhere near it (all trees)
  {
    const o = S.createSim(1), was = o.lay.pondCabin, isl = o.isl, L = o.lay;
    const rocks = isl.rocks, boulder = { x: was.x, z: was.z, s: 0.8 }; isl.rocks = rocks.concat([boulder]);
    const away = S.cabinOf(isl, L.pondCamp, L.showers, L.fwd, L.right); isl.rocks = rocks;
    check('…and with a boulder rolled onto its spot it goes elsewhere, the boulder clear', !!away && Math.hypot(away.x - boulder.x, away.z - boulder.z) > 2.5, JSON.stringify(away && [away.x - was.x, away.z - was.z]));
    const keep = K.level; K.level = 0.05;
    const flat = S.cabinOf(isl, L.pondCamp, L.showers, L.fwd, L.right); K.level = keep;
    check('…and held to 0.05 m of level it keeps to it or finds nothing (seed 1\'s is ' + was.level.toFixed(2) + ' m off)', was.level > 0.05 && (!flat || flat.level <= 0.05 + 1e-9), JSON.stringify(flat && flat.level));
    const trees = isl.trees, f = L.pondCamp.fire, wood = [];
    for (let a = 0; a < 64; a++) for (let r = 6; r <= 32; r += 2) wood.push({ x: f.x + Math.cos(a / 64 * 2 * Math.PI) * r, z: f.z + Math.sin(a / 64 * 2 * Math.PI) * r, h: 10 });
    isl.trees = trees.concat(wood); const crowded = S.cabinOf(isl, L.pondCamp, L.showers, L.fwd, L.right); isl.trees = trees;
    check('…and with trees all round the fire there is no cabin (null)', crowded === null, JSON.stringify(crowded));
    check('…and with no camp by the pond, none', S.cabinOf(isl, null, null, L.fwd, L.right) === null);
  }
  // the cabin as built: zmh-materials' postcabin in this camp's logs, each no longer than 8 ft, each the log of
  // its member's class and the whole foot that covers it (a gable half the one under it), all members there
  {
    const P = ST.STRUCTURES.pondcabin, mem = C.members, bad = [];
    if (P.length !== mem.length) bad.push('parts ' + P.length + ' members ' + mem.length);
    else mem.forEach((m, i) => {
      const p = P[i];
      if (m.role === 'stone') { if (p.k !== 'sM' || Math.hypot(p.x - m.at[0], p.z - m.at[2]) > 1e-9) bad.push(i + ' stone'); return; }
      if (m.role === 'thatch') { if (!p.roof || p.roof.material !== 'palmthatch') bad.push(i + ' thatch'); return; }
      if (m.role === 'bed') { if (!p.bed || JSON.stringify(p.cost) !== JSON.stringify(ST.CABIN_BED) || Math.hypot(p.x - m.at[0], p.z - m.at[2]) > 1e-9) bad.push(i + ' bed'); return; }
      if (!M.isLog(p.k)) { bad.push(i + ' ' + m.role + ' not a log ' + p.k); return; }
      const L = M.logLen(p.k), cls = p.k[0], want = m.r >= 0.08 ? 'M' : m.r >= 0.04 ? 'S' : 'K';
      if (cls !== want) bad.push(i + ' ' + m.role + ' ' + p.k + ' for r ' + m.r);
      if (+p.k.slice(1) > 8) bad.push(i + ' over 8 ft');
      if (m.role === 'gable') { if (L > m.len + 1e-6 || L < m.len - M.FT - 1e-6) bad.push(i + ' gable ' + L.toFixed(2) + ' for ' + m.len.toFixed(2)); }
      else if (L < m.len - 1e-6 || L > m.len + M.FT + 1e-6) bad.push(i + ' ' + m.role + ' ' + L.toFixed(2) + ' for ' + m.len.toFixed(2));
      // where it lies: through its member's middle (centred) or from its inner end (a gable half), along it
      const mid = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, (m.a[2] + m.b[2]) / 2];
      if (m.role === 'post') { if (Math.hypot(p.x - m.a[0], p.z - m.a[2]) > 1e-9 || Math.abs(p.y + L / 2 - m.b[1]) > 1e-6) bad.push(i + ' post top'); }
      else if (m.role === 'king') { const lo = p.y - L / 2; if (lo > m.a[1] + 1e-9 || lo < m.a[1] - 2 * m.r + 1e-9 || p.y + L / 2 < m.b[1] - 1e-9) bad.push(i + ' king ' + lo.toFixed(3)); }
      else if (m.role === 'gable') { const u = [(m.b[0] - m.a[0]) / m.len, (m.b[1] - m.a[1]) / m.len, (m.b[2] - m.a[2]) / m.len], c = [m.a[0] + u[0] * L / 2, m.a[1] + u[1] * L / 2, m.a[2] + u[2] * L / 2]; if (Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2]) > 1e-6) bad.push(i + ' gable from its inner end'); }
      else if (Math.hypot(p.x - mid[0], p.y - mid[1], p.z - mid[2]) > 1e-6) bad.push(i + ' ' + m.role + ' off centre');
    });
    // nothing poking into the doorway (an independent look at every log's ends against the door's opening)
    const dw = C.door.w / 2, dh = C.door.h, dz = C.door.z;
    P.forEach((p, i) => {
      if (!p.k || !M.isLog(p.k)) return;
      const L = M.logLen(p.k), r = M.logR(p.k), dir = [Math.cos(p.tilt || 0) * Math.cos(p.yaw), Math.sin(p.tilt || 0), Math.cos(p.tilt || 0) * Math.sin(p.yaw)];
      for (let t = -0.5; t <= 0.5 + 1e-9; t += 0.05) { const q = [p.x + dir[0] * L * t, p.y + dir[1] * L * t, p.z + dir[2] * L * t]; if (Math.abs(q[0]) < dw - r - 0.01 && q[1] < dh - r - 0.01 && q[1] > 0.05 && Math.abs(q[2] - dz) < 0.15) { bad.push(i + ' ' + p.k + ' in the doorway'); break; } }
    });
    // a bed costs what zmh-materials' bed is made of, counted here independently: its eight slats a plank each,
    // its two 2 m rails, two end bars and four legs (radius 5 cm: small logs) the whole foot over each
    const bedMesh = (await import('../src/mat-structures.js')).structureParts('bed', { seed: 1 }).map((p) => p.mesh);
    const slats = bedMesh.filter((m) => m.type === 'plank' && !m.material), rails = bedMesh.filter((m) => m.type === 'log');
    const wantBed = { plank: slats.length };
    for (const m of rails) { const k = 'S' + Math.ceil(m.length / M.FT - 1e-6); wantBed[k] = (wantBed[k] || 0) + 1; }
    if (slats.length !== 8 || rails.length !== 8 || JSON.stringify(Object.entries(ST.CABIN_BED).sort()) !== JSON.stringify(Object.entries(wantBed).sort())) bad.push('bed cost ' + JSON.stringify(ST.CABIN_BED) + ' want ' + JSON.stringify(wantBed));
    const c = ST.costOf('pondcabin'), logs = Object.entries(c).filter(([k]) => M.isLog(k)).reduce((a, [, v]) => a + v, 0);
    if (c.plank !== 4 * 8 || c.sM !== 16 || logs !== mem.filter((m) => m.len).length + 4 * rails.length) bad.push('cost ' + JSON.stringify(c));
    if (JSON.stringify(D.BUILDINGS.pondcabin.cost) !== JSON.stringify(c)) bad.push('building cost');
    check('the cabin is zmh-materials\' postcabin (' + C.w.toFixed(2) + ' x ' + C.d.toFixed(2) + ' m) in this camp\'s logs, ' + mem.length + ' parts in its build order: every log its class\'s, 8 ft at most, the whole foot over its member centred on it (a gable half the foot under it, from the king post out; a king post down into what it stands on, no further than through it), nothing in the doorway; it costs ' + logs + ' logs, 16 slabs and ' + c.plank + ' planks, four beds of zmh-materials\' bed among them (each ' + JSON.stringify(ST.CABIN_BED) + ')', bad.length === 0, bad.slice(0, 8).join('; '));
  }
  const camp = (seed) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * DAY });
    o.t = Math.floor(o.t / DAY) * DAY + 20 * DAY + 7 * 3600; o.water = T.caskL;
    o.goals = ['showers', 'path-pond', 'path-raspberry']; o.bucketsWanted = 2; o.stallBucketsOffered = o.t;
    for (const g of ['explore', 'pier', 'steps', 'buckets', 'pondcamp', 'showers', 'path-pond', 'path-raspberry', 'path-blueberry', 'path-banana']) o.colony.proposed[g] = o.t;   // the leader's earlier projects
    o.discovered.pond = o.discovered.pond || { by: 0, t: 0 };
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    return o;
  };
  const fireAt = (o) => { const B = D.BUILDINGS.pondfire, f = o.lay.pondCamp.fire; o.sites.push({ id: o.nextId++, type: 'pondfire', goal: 'pondcamp', x: f.x, z: f.z, yaw: o.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); };
  const lead = (o) => o.settlers.find((q) => q.role === 'leader'), hunter = (o) => o.settlers.find((q) => q.role === 'hunter');
  // a night slept rough by the pond fire adds the sleep it lost (against a bed in walls) to the leader's
  // statistics when the sleeper wakes, and leaves them wishing for a cabin; a nap out there adds nothing, a night
  // under a lean-to is the shore's, and the leader's own night counts with no wish
  {
    const o = camp(1); fireAt(o);
    const R = () => o.colony.days.find((q) => q.d === S.dayOf(o)) || { sleep: { pond: 0, shore: 0 } }, pond = () => R().sleep.pond, shore = () => R().sleep.shore;
    const wake = (s, sl, until) => { s.sleep = { start: o.t - 8 * 3600, ...sl }; S.FX.wake(o, s, { until }); };
    const h = hunter(o), g = o.settlers.find((q) => q.role === 'gatherer');
    wake(h, { place: 'ground', slot: 'pond' }, 'rested'); const p1 = pond();
    const a = p1 > 0 && h.wish && h.wish.k === 'cabin' && h.wish.t === o.t;
    wake(g, { place: 'ground', slot: 'pond' }, 'napped');
    const nap = pond() === p1 && !g.wish;
    wake(g, { place: 'leanto', slot: 0 }, 'rested');
    const bed = pond() === p1 && shore() > 0 && !g.wish;
    const wet = () => R().wet || 0, w0 = wet();
    wake(g, { place: 'leanto', slot: 0, hrs: 8, wet: 1, wetH: T.wetNightH / 2 }, 'rested'); const shower = wet() === w0;
    wake(g, { place: 'leanto', slot: 0, hrs: 8, wet: 8, wetH: T.wetNightH }, 'rested'); const rained = wet() === w0 + 1;
    wake(lead(o), { place: 'ground', slot: 'pond' }, 'rested');
    const ld = pond() > p1 && !lead(o).wish;
    check('a night slept rough by the pond fire adds the sleep it lost to the leader\'s statistics when the sleeper wakes, and leaves them wishing for a cabin; a nap out there adds nothing, a night under a lean-to counts as the shore\'s (and as rained on when it was for ' + T.wetNightH + ' h, as a complaint counts it), and the leader\'s own night counts with no wish', a && nap && bed && ld && shower && rained, JSON.stringify({ a, nap, bed, ld, shower, rained, R: R() }));
  }
  // the leader's project: at the review once the pond fire is built, on the hours of sleep a week lost out there
  // (each wish said to him in the week TUNE.c.wishH more), ranked ahead of paths nobody walks; once; not before
  // the pond fire; a week's statistics only
  {
    const make = (lost, wishes, fire = true, age = 0) => {
      const o = camp(2); if (fire) fireAt(o);
      for (let k = T.c.days; k >= 1; k--) o.colony.days.push({ d: S.dayOf(o) - k - age, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: lost / T.c.days }, wet: 0, fish: 0, wash: 0, short: 0 });
      for (let i = 0; i < wishes; i++) o.cabinWishes.push(o.t - i * 60);
      o.phase1 = { done: true, t: 0, day: 1 }; CO.review(o); BR.leaderTick(o); return o;
    };
    const n = T.c.propose, below = make(n - 0.5, 0), at = make(n, 0), wished = make(n - T.c.wishH, 1), noFire = make(n + 4, 0, false), old = make(n + 4, 0, true, T.c.days);
    const said = at.bubbles.concat(at.events).some((e) => /cabin out there|cabin by the pond on the goals board/.test(e.text));
    check('the leader puts a cabin by the pond on the goals board at the review once its nights lose ' + n + ' h of sleep a week, ranked ahead of paths nobody walks, and says why; not at ' + (n - 0.5), at.goals.includes('pondcabin') && at.goals.indexOf('pondcabin') < at.goals.indexOf('path-pond') && said && at.colony.proposed.pondcabin === at.t && /sleep lost/.test(at.colony.scores.pondcabin.why) && !below.goals.includes('pondcabin'), JSON.stringify({ at: at.goals, below: below.goals }));
    check('…a wish said to him counting ' + T.c.wishH + ' h toward it', wished.goals.includes('pondcabin') && /wish/.test(wished.colony.scores.pondcabin.why), JSON.stringify({ goals: wished.goals, h: wished.colony.scores.pondcabin }));
    check('…not before the pond fire is built, and nights older than a week not counted', !noFire.goals.includes('pondcabin') && !old.goals.includes('pondcabin'), JSON.stringify({ noFire: noFire.goals, old: old.goals }));
    at.goals = at.goals.filter((g) => g !== 'pondcabin'); at.colony.review = 0; CO.review(at);
    check('…and taken off the board, it stays off', !at.goals.includes('pondcabin'));
    const x = make(n, 0).sites.find((q) => q.type === 'pondcabin'), o2 = make(n, 0), y = o2.sites.find((q) => q.type === 'pondcabin'), P = o2.lay.pondCabin;
    check('…and its site is opened where the island has room, wanting what the cabin costs', !!x && !!y && Math.hypot(y.x - P.x, y.z - P.z) < 1e-9 && JSON.stringify(y.need) === JSON.stringify(D.BUILDINGS.pondcabin.cost) && BR.waitsFed(y), JSON.stringify(y && y.need));
  }
  // the wish said to the leader in passing (sim.js social): near and both awake; it counts toward the cabin's
  // hours at the next review (above); one wish a settler a week
  {
    const o = camp(3); fireAt(o); ahead(o, 'pondcabin'); BR.leaderTick(o);
    o.goals = ['path-pond', 'pondcabin', 'path-raspberry'];
    const L = lead(o), h = hunter(o), others = o.settlers.filter((q) => q !== L && q !== h);
    for (const q of others) { q.x = L.x + 300; q.z = L.z; }
    const say = () => { h.wish = { k: 'cabin', t: o.t }; delete h.wished; S.social(o); };
    h.x = L.x + T.wishR + 1; h.z = L.z; say();
    const far = !!h.wish && o.cabinWishes.length === 0;
    h.x = L.x + T.wishR - 1; L.act = 'sleep'; say(); const asleep = !!h.wish && o.cabinWishes.length === 0; L.act = null;
    say(); const near = !h.wish && o.cabinWishes.length === 1 && h.wished === o.t && o.goals.join() === 'path-pond,pondcabin,path-raspberry' && o.events.some((e) => e.type === 'wish');
    check('a settler wishing for a cabin says so to the leader when within ' + T.wishR + ' m of him and both awake (not further, not while he sleeps); the wish counts, the board left to the review', far && asleep && near, JSON.stringify({ far, asleep, near, goals: o.goals, w: o.cabinWishes }));
    // once a week: a second night out within the week leaves no new wish
    const s2 = camp(4); fireAt(s2); const h2 = hunter(s2); h2.wished = s2.t - DAY;
    h2.sleep = { place: 'ground', slot: 'pond', start: s2.t - 8 * 3600 }; S.FX.wake(s2, h2, { until: 'rested' });
    const quiet = !h2.wish && s2.colony.days.some((q) => q.sleep.pond > 0);
    h2.wished = s2.t - T.cabinDays * DAY - 1; h2.sleep = { place: 'ground', slot: 'pond', start: s2.t - 8 * 3600 }; S.FX.wake(s2, h2, { until: 'rested' });
    check('…and says it once a week at most: a night out within ' + T.cabinDays + ' days of saying it counts but leaves no new wish', quiet && !!h2.wish, JSON.stringify({ quiet, wish: h2.wish }));
    // a stale wish is forgotten; once a cabin stands at every place the island has for one, nobody wishes
    // (8c-ii(b): with one built and room for another, a night out there still leaves a wish, for another)
    const s3 = camp(5); fireAt(s3); const h3 = hunter(s3); h3.wish = { k: 'cabin', t: s3.t - T.cabinDays * DAY - 1 }; BR.leaderTick(s3);
    const stale = !h3.wish, B = D.BUILDINGS.pondcabin, places = s3.lay.pondCabins;
    const build = (k) => { const P = places[k]; s3.sites.push({ id: s3.nextId++, type: 'pondcabin', goal: CABIN_GOALS[k], cabin: k, x: P.x, z: P.z, yaw: s3.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); };
    build(0); h3.sleep = { place: 'ground', slot: 'pond', start: s3.t - 8 * 3600 }; S.FX.wake(s3, h3, { until: 'rested' });
    const another = !!h3.wish; delete h3.wish; delete h3.wished;
    for (let k = 1; k < places.length; k++) build(k);
    h3.sleep = { place: 'ground', slot: 'pond', start: s3.t - 8 * 3600 }; S.FX.wake(s3, h3, { until: 'rested' });
    check('…a wish not said within ' + T.cabinDays + ' days is forgotten; with a cabin built and room for another a night out there still leaves one, and once a cabin stands at every place the island has (' + places.length + ') nobody wishes', stale && another && !h3.wish && places.length > 1, JSON.stringify({ stale, another, wish: h3.wish, places: places.length }));
  }
  // built by the architect; a save while it goes up plays on identically; the counts and wishes are in the
  // save, a bad one is refused, and a save from before has none
  {
    const o = camp(2); fireAt(o); ahead(o, 'pondcabin'); BR.leaderTick(o);
    o.colony.days.push({ d: S.dayOf(o) - 1, walk: { 'camp|pond': 3 }, home: 1, climb: 0, sleep: { shore: 1, pond: 2 }, wet: 1, fish: 2, wash: 1, short: 0 });   // statistics to keep
    const x = o.sites.find((q) => q.type === 'pondcabin'); x.have = { ...x.need };
    hunter(o).wish = { k: 'cabin', t: o.t }; hunter(o).wished = o.t - DAY;
    const a = o.settlers.find((q) => q.role === 'architect'); a.x = x.x + 3; a.z = x.z - 3;
    S.assignTask(o, a, 'build', { pinned: true, site: x.id });
    S.runFor(o, 3 * 3600);
    const snap = JSON.parse(JSON.stringify(S.snapshot(o))), mid = S.restore(snap), p0 = x.prog;
    const kept = JSON.stringify(mid.colony) === JSON.stringify(o.colony) && JSON.stringify(mid.settlers.map((q) => [q.wish, q.wished])) === JSON.stringify(o.settlers.map((q) => [q.wish, q.wished]));
    let n = 0; while (!x.done && n++ < 600000) { S.step(o); if (!a.task || a.task.site !== x.id) { a.m.energy = a.m.hunger = a.m.thirst = 100; S.assignTask(o, a, 'build', { pinned: true, site: x.id }); } }
    check('the architect builds the cabin (' + x.hours + ' h), and the goal is done', x.done && S.goalDone(o, 'pondcabin'), JSON.stringify({ done: x.done, prog: x.prog, n }));
    const m2 = S.restore(JSON.parse(JSON.stringify(S.snapshot(mid))));
    S.runFor(mid, 3600); S.runFor(m2, 3600);
    check('…and a save made while it goes up keeps the leader\'s statistics, the wishes and when each was said, and plays on identically', p0 > 0 && kept && S.simHash(mid) === S.simHash(m2), JSON.stringify({ p0, kept }));
    const bads = [(q) => { q.colony.days[0].sleep.pond = 'x'; }, (q) => { q.cabinWishes = {}; }, (q) => { q.settlers[1].wish = { k: 'boat', t: 1 }; }, (q) => { q.settlers[1].wish = { k: 'cabin' }; }, (q) => { q.settlers[1].wished = 'soon'; }];
    const leaked = bads.filter((f) => { const q = JSON.parse(JSON.stringify(snap)); f(q); try { S.restore(q); return true; } catch (e) { return false; } });
    check('…and a save with sleep lost that is not a number, wishes that are not a list, a wish for something else or with no time, or a "wished" that is not a time is refused', leaked.length === 0, leaked.length + ' of ' + bads.length + ' loaded');
    const old = JSON.parse(JSON.stringify(S.snapshot((() => { const q = camp(5); fireAt(q); return q; })()))); delete old.cabinWishes; delete old.colony;
    const r = S.restore(old);
    check('…and a save from before the cabin (and the colony brain) has no nights or wishes counted, and nothing proposed', r.colony.days.length === 0 && r.cabinWishes.length === 0 && !r.goals.includes('pondcabin') && r.colony.proposed.pondcabin == null);
  }
});

/* ---------------- beds in the cabin (phase 3, 8c-ii) ---------------- */
// Sleeping in the cabin by the pond: each bed set on the highest ground under its legs, a place in the aisle
// to get in from, a free bed taken first come (sim.js cabinOf, brain.js freeBed), the way in and out by the
// door (sim.js cabinRoute), zmh-anim's bed-in / sleep-bed / bed-out, and out of bed first whatever calls them.
section('beds', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), I = await import('../src/island-terrain.js'), ST = await import('../src/structures.js'), A = await import('../src/anim-moves.js'), R = await import('../src/rig.js'), T = D.TUNE, DAY = 86400;
  const C = ST.CABIN;
  const camp = (seed) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * DAY });
    o.t = Math.floor(o.t / DAY) * DAY + 20 * DAY + 21 * 3600; o.water = T.caskL;
    o.goals = []; o.bucketsWanted = 2; o.stallBucketsOffered = o.t;
    for (const g of ['explore', 'pier', 'steps', 'buckets', 'pondcamp', 'showers', 'pondcabin', 'path-pond', 'path-raspberry', 'path-blueberry', 'path-banana']) o.colony.proposed[g] = o.t;   // the leader's earlier projects
    o.discovered.pond = o.discovered.pond || { by: 0, t: 0 };
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    return o;
  };
  const done = (o, type, at) => { const B = D.BUILDINGS[type]; o.sites.push({ id: o.nextId++, type, goal: type === 'pondfire' ? 'pondcamp' : type, x: at.x, z: at.z, yaw: o.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); };
  const withCabin = (seed) => { const o = camp(seed); done(o, 'pondfire', o.lay.pondCamp.fire); done(o, 'pondcabin', o.lay.pondCabin); return o; };
  const local = (o, q) => { const c = o.lay.pondCabin, dx = q.x - c.x, dz = q.z - c.z; return [dx * o.lay.right.x + dz * o.lay.right.z, dx * o.lay.fwd.x + dz * o.lay.fwd.z]; };
  // each bed on the highest ground under its legs, its top over the aisle floor made for every settler's height;
  // where a sleeper stands to get in in the aisle beside it, facing the bed's head, the bed on the side bed-in is told
  const SEEDS = [];
  {
    const bad = []; let beds = 0, lo = Infinity, hi = -Infinity;
    const heights = [...D.FOUNDERS, ...D.NEWCOMERS].map((f) => (f.look && f.look.height) || 1);
    for (let seed = 1; seed <= 40; seed++) {
      const o = S.createSim(seed), c = o.lay.pondCabin; if (!c) continue;
      if (SEEDS.length < 6) SEEDS.push(seed);
      c.beds.forEach((b, i) => {
        beds++;
        const P = C.beds[i], hx = P.w / 2 - 0.05, hz = P.d / 2 - 0.05;
        for (const [u, v] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) { const q = { x: c.x + o.lay.right.x * (P.x + u) + o.lay.fwd.x * (P.z + v), z: c.z + o.lay.right.z * (P.x + u) + o.lay.fwd.z * (P.z + v) }; if (I.heightAt(o.isl, q.x, q.z) > b.gy + 1e-9) bad.push(seed + ': bed ' + i + ' has a leg in the ground'); }
        const [sx, sz] = local(o, b.stand), d = b.top - b.stand.y;
        lo = Math.min(lo, d); hi = Math.max(hi, d);
        if (!(Math.abs(sx) < C.aisle.x1 - 0.1 && sz > C.inside.z0 && sz < C.inside.z1)) bad.push(seed + ': bed ' + i + ' is got into from outside the aisle');
        // the bed's middle on the figure's right for side 1 (the figure faces fwd, its right is (-fwd.z, fwd.x))
        const r = (b.x - b.stand.x) * -o.lay.fwd.z + (b.z - b.stand.z) * o.lay.fwd.x;
        if (Math.sign(r) !== b.side || Math.abs(Math.abs(r) - (P.w / 2 + A.BED.edge)) > 1e-6) bad.push(seed + ': bed ' + i + ' on side ' + b.side + ' but ' + r.toFixed(2) + ' m to the right');
        if (Math.abs(Math.atan2(Math.sin(b.yaw - Math.atan2(o.lay.fwd.z, o.lay.fwd.x)), Math.cos(b.yaw - Math.atan2(o.lay.fwd.z, o.lay.fwd.x)))) > 1e-9) bad.push(seed + ': bed ' + i + ' not faced toward its head');
        for (const sc of heights) if (!(d / sc >= A.BED.fit[0] && d / sc <= A.BED.fit[1])) bad.push(seed + ': bed ' + i + ' ' + d.toFixed(2) + ' m over the aisle, out of bed-in\'s ' + A.BED.fit + ' for a settler ' + sc + ' tall');
      });
    }
    check('each of the cabin\'s ' + beds + ' beds on 40 islands stands on the highest ground under its legs, is got into from the aisle beside it facing its head with the bed on the side bed-in is told, and its top (' + lo.toFixed(2) + '-' + hi.toFixed(2) + ' m over the aisle floor) is a bed bed-in is made for at every settler\'s height', bad.length === 0 && beds > 100, bad.slice(0, 6).join('; '));
  }
  const seed = SEEDS[0];
  // first come: a free bed is taken by a settler lying in it or with a sleep going to it, in hand or in their
  // plan; their own bed first; none until the cabin is built; none for a settler the bed is not made for
  {
    const o = withCabin(seed), [a, b, c, d] = o.settlers, beds = o.lay.pondCabin.beds;
    const f0 = BR.freeBed(o, a);
    b.bed = { i: 0, at: { ...beds[0].stand }, yaw: beds[0].yaw, h: { h: 0.45, side: beds[0].side } };
    const f1 = BR.freeBed(o, a);
    c.task = { kind: 'sleep', i: 0, steps: [{ do: 'pass', name: 'bed-in', bed: 1 }] };
    d.plan = [{ kind: 'sleep', steps: [{ do: 'pass', name: 'bed-in', bed: 2 }] }];
    const f2 = BR.freeBed(o, a), own = BR.freeBed(o, b);
    const o2 = camp(seed); done(o2, 'pondfire', o2.lay.pondCamp.fire); const none = BR.freeBed(o2, o2.settlers[0]);
    const o3 = withCabin(seed), tall = o3.settlers[0]; tall.look = { ...tall.look, height: 0.5 }; const toolow = BR.freeBed(o3, tall);
    check('a free bed is taken first come: not one a settler lies in, nor one a sleep in hand or in a plan goes to; a settler\'s own bed first; none before the cabin is built, nor for a settler no bed is made for', f0 && f0.i === 0 && f1 && f1.i === 1 && f2 && f2.i === 3 && own && own.i === 0 && none === null && toolow === null,
      JSON.stringify({ f0: f0 && f0.i, f1: f1 && f1.i, f2: f2 && f2.i, own: own && own.i, none, toolow }));
  }
  // the sleep: by the door to the aisle, into the bed, asleep on it, out again; rough by the fire with the beds full
  {
    const o = withCabin(seed), s = o.settlers[1], P = o.lay.pondCamp;
    s.x = P.fire.x + 2; s.z = P.fire.z + 1;
    const T1 = BR.makeTask(o, s, 'sleep', {});
    const kinds = T1.steps.map((st) => st.do + (st.name ? ':' + st.name : st.act ? ':' + st.act : ''));
    const sl = T1.steps.find((st) => st.act === 'sleep');
    for (const q of o.settlers) if (q !== s) q.bed = null;
    // every bed in someone else's plan (four beds, three others: one has two sleeps planned)
    const others = o.settlers.filter((q) => q !== s);
    others.forEach((q) => { q.plan = []; });
    [0, 1, 2, 3].forEach((k) => others[k % others.length].plan.push({ kind: 'sleep', steps: [{ do: 'pass', name: 'bed-in', bed: k }] }));
    const T2 = BR.makeTask(o, s, 'sleep', {});
    check('a settler by the pond fire with the cabin built sleeps in it: by the door to the aisle beside a bed, into it (bed-in), asleep on it (a bed\'s rest), out again (bed-out); with every bed taken, rough by the fire', JSON.stringify(kinds) === JSON.stringify(['go', 'pass:bed-in', 'work:sleep', 'pass:bed-out']) && T1.label === 'Sleep in the cabin' && sl.place === 'bed' && sl.bed && sl.bed.side === T1.steps[1].h.side && T2.steps.length === 2 && T2.steps[1].place === 'ground' && T2.steps[1].slot === 'pond',
      JSON.stringify({ kinds, label: T1.label, t2: T2.steps.map((x) => x.place) }));
  }
  // the way in and out goes by the door: from all round the cabin to a bed's place in the aisle, never through a wall
  {
    const bad = []; let n = 0;
    for (const sd of SEEDS) {
      const o = withCabin(sd), c = o.lay.pondCabin, hd = C.d / 2, hw = C.w / 2;
      const inWall = (q) => { const [u, v] = local(o, q); return Math.abs(u) < hw + 0.05 && v > -hd - 0.05 && v < hd + 0.05 && !(Math.abs(u) < C.door.w / 2 && v < -hd + 0.6) && !(Math.abs(u) < hw - 0.15 && v > -hd + 0.15 && v < hd - 0.15); };
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * 2 * Math.PI, from = { x: c.x + Math.cos(a) * 9, z: c.z + Math.sin(a) * 9 }, to = c.beds[k % 4].stand;
        if (!Number.isFinite(o.nav.costAt(from.x, from.z))) continue;
        for (const [p, q] of [[from, to], [to, from]]) {
          const path = S.cabinRoute(o, p, q); n++;
          if (!path) { bad.push(sd + ': no way'); continue; }
          const pts = [p, ...path];
          for (let i = 1; i < pts.length; i++) for (let f = 0; f <= 1; f += 0.02) { const m = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * f }; if (inWall(m)) { bad.push(sd + ' ' + k + (p === from ? ' in' : ' out') + ': through a wall'); i = pts.length; break; } }
        }
      }
      if (S.cabinRoute(o, { x: c.x + 20, z: c.z }, { x: c.x - 20, z: c.z }) !== undefined) bad.push(sd + ': a walk past the cabin routed by its door');
    }
    check('the way into the cabin to a bed and out again goes by its door, round its corners from beside or behind it, never through a wall (' + n + ' walks on ' + SEEDS.length + ' islands, from all round); a walk past it is not routed by its door', bad.length === 0 && n > 60, bad.slice(0, 6).join('; '));
  }
  // a night in a bed played through: in by the door, into the bed, the bed's rest, out at dawn; the drawn body
  // lies on the mat inside the bed, and the root holds still from getting in to lying asleep (no glide)
  {
    const o = withCabin(seed), s = o.settlers[2], P = o.lay.pondCamp;
    for (const q of o.settlers) if (q !== s) { q.x = P.fire.x + 300; q.z = P.fire.z; q.task = null; q.plan = []; }
    s.x = P.fire.x + 3; s.z = P.fire.z + 1; s.m.energy = 30; s.plan = []; s.task = null;
    S.assignTask(o, s, 'sleep', { pinned: true });
    const bedI = s.task.steps[1].bed, B = o.lay.pondCabin.beds[bedI], sc = s.look.height || 1;
    let rig = null, prev = null, inBed = false, onMat = true, slept = false, out = false, glide = 0, last = null, inside = 0, maxE = 0, snap = null, mid = null;
    const hw = C.w / 2, hd = C.d / 2;
    // a wall crossed between two ticks (the walls, less the doorway; the inside and outside are open)
    const inWall = (q) => { const [u, v] = local(o, q); return Math.abs(u) < hw + 0.05 && v > -hd - 0.05 && v < hd + 0.05 && !(Math.abs(u) < C.door.w / 2 && v < -hd + 0.6) && !(Math.abs(u) < hw - 0.15 && v > -hd + 0.15 && v < hd - 0.15); };
    let walls = 0, was = { x: s.x, z: s.z };
    for (let i = 0; i < 400000 && !out; i++) {
      S.step(o);
      if (!s.pass && !s.bed) { for (let f = 0.05; f <= 1; f += 0.05) if (inWall({ x: was.x + (s.x - was.x) * f, z: was.z + (s.z - was.z) * f })) { walls++; break; } }
      was = { x: s.x, z: s.z };
      if (s.bed) inBed = true;
      const [u, v] = local(o, s); if (Math.abs(u) < hw && v > -hd && v < hd) inside++;
      if (s.act === 'sleep' && s.bed) {
        slept = true; maxE = Math.max(maxE, s.m.energy);
        if (!snap && s.sleep && o.t - s.sleep.start > 3600) { snap = JSON.parse(JSON.stringify(S.snapshot(o))); mid = o.tick; }
      }
      if (inBed || s.pass) {
        const vw = R.viewOf(s, prev, 1, 1, o); if (!rig) rig = R.makeRig(vw, o.isl);
        R.updateRig(rig, vw, S.TICK / 48, o.isl);
        if (s.act === 'sleep' && rig.blendT >= 1) {
          const p = rig.J[0], [pu, pv] = local(o, p), Bp = C.beds[bedI];
          if (!(Math.abs(pu - Bp.x) < Bp.w / 2 && Math.abs(pv - Bp.z) < Bp.d / 2 && p.y > B.top && p.y < B.top + 0.25 * sc)) onMat = false;
        }
        if (last && (s.pass?.name === 'bed-in' || s.act === 'sleep')) glide = Math.max(glide, Math.hypot(rig.x - last.x, rig.z - last.z));
        last = { x: rig.x, z: rig.z };
      }
      if (inBed && !s.bed && !s.pass) out = true;
      prev = { x: s.x, z: s.z, pass: s.pass && { ...s.pass } };
    }
    const atAisle = Math.hypot(s.x - B.stand.x, s.z - B.stand.z) < 0.05;
    check('a night in a bed played through: in by the door (no wall walked through), into the bed, asleep with a bed\'s rest (energy to ' + maxE.toFixed(0) + '), out again where they got in', inBed && slept && out && inside > 0 && walls === 0 && atAisle && maxE > T.sleep.ground[1] && s.sleep && s.sleep.place === 'bed', JSON.stringify({ inBed, slept, out, inside, walls, atAisle, maxE }));
    check('…the drawn sleeper lies on the mat inside the bed (sleep-bed), and the root holds still getting in and asleep (' + (glide * 100).toFixed(1) + ' cm a tick at most)', onMat && glide < 0.01, JSON.stringify({ onMat, glide }));
    let same = false;
    if (snap) { const r = S.restore(snap); const o2 = S.restore(JSON.parse(JSON.stringify(snap))); S.runFor(r, 2 * 3600); S.runFor(o2, 2 * 3600); same = S.simHash(r) === S.simHash(o2) && r.settlers[2].bed && r.settlers[2].bed.i === bedI; }
    check('…and a save made asleep in the bed loads still in it and plays on identically', same);
  }
  // called away while in bed (a need, a task in its place): out of bed first, the way they got in backwards
  {
    const o = withCabin(seed), s = o.settlers[3], B = o.lay.pondCabin.beds[2];
    s.bed = { i: 2, at: { ...B.stand }, yaw: B.yaw, h: { h: (B.top - B.stand.y) / (s.look.height || 1), side: B.side } };
    s.x = B.stand.x; s.z = B.stand.z; s.plan = [];
    s.task = BR.makeTask(o, s, 'drink', {}); s.task.started = o.t;
    S.step(o);
    const first = s.pass && s.pass.name;
    let n = 0; while (s.pass && n++ < 2000) S.step(o);
    check('a settler in bed called to something else gets out of bed first (bed-out from where they got in), then goes', first === 'bed-out' && !s.bed && !s.pass && Math.hypot(s.x - B.stand.x, s.z - B.stand.z) < 0.05, JSON.stringify({ first, bed: s.bed, n }));
  }
  // a bad bed in a save is refused, and a pass made for a bed loads
  {
    const o = withCabin(seed), s = o.settlers[0], B = o.lay.pondCabin.beds[0];
    s.bed = { i: 0, at: { ...B.stand }, yaw: B.yaw, h: { h: 0.45, side: B.side } };
    const P = A.passPlace('bed-out', B.stand, B.yaw, 1, s.bed.h);
    s.pass = { name: 'bed-out', at: { ...B.stand }, yaw: B.yaw, sc: 1, h: { ...s.bed.h }, start: P.start, end: P.end, period: P.period, t: 1 };
    const snap = JSON.parse(JSON.stringify(S.snapshot(o)));
    let ok = true; try { S.restore(JSON.parse(JSON.stringify(snap))); } catch (e) { ok = false; }
    const bads = [(q) => { q.settlers[0].bed.i = C.beds.length * S.CABINS.max; }, (q) => { q.settlers[0].bed.i = 1.5; }, (q) => { q.settlers[0].bed.h.side = 0; }, (q) => { q.settlers[0].bed.at = null; }, (q) => { q.settlers[0].pass.h = { h: 'x', side: 1 }; }, (q) => { q.settlers[0].pass.h.side = 2; }];
    const leaked = bads.filter((f) => { const q = JSON.parse(JSON.stringify(snap)); f(q); try { S.restore(q); return true; } catch (e) { return false; } });
    check('a save in a bed, getting out of it, loads; one with a bed that is not one of the cabins\', a side that is neither, no place got in at, or a pass made for a bed with no height or a bad side is refused', ok && leaked.length === 0, leaked.length + ' of ' + bads.length + ' loaded');
  }
});

/* ---------------- more cabins (phase 3, 8c-ii(b)) ---------------- */
// Another cabin by the pond once the beds are full: each at its own place (sim.js cabinOf with the others),
// proposed by the leader on the sleep lost out there and the wishes since the last was finished (colony.js), the beds numbered across the cabins (sim.js cabinBed, brain.js freeBed), the way in and out by
// each one's door and from one to another (sim.js cabinRoute).
section('cabins', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), I = await import('../src/island-terrain.js'), ST = await import('../src/structures.js'), T = D.TUNE, DAY = 86400;
  const C = ST.CABIN, K = S.CABINS, CG = ['pondcabin', 'pondcabin2', 'pondcabin3'], NB = C.beds.length, CO = await import('../src/colony.js');
  const N2 = await import('../src/nav.js');
  const camp = (seed) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * DAY });
    o.t = Math.floor(o.t / DAY) * DAY + 20 * DAY + 21 * 3600; o.water = T.caskL;
    o.goals = ['pondcabin', 'path-pond', 'path-raspberry']; o.bucketsWanted = 2; o.stallBucketsOffered = o.t;
    for (const g of ['explore', 'pier', 'steps', 'buckets', 'pondcamp', 'showers', 'pondcabin', 'path-pond', 'path-raspberry', 'path-blueberry', 'path-banana']) o.colony.proposed[g] = o.t;   // the leader's earlier projects
    o.discovered.pond = o.discovered.pond || { by: 0, t: 0 };
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    const B = D.BUILDINGS.pondfire, f = o.lay.pondCamp.fire; o.sites.push({ id: o.nextId++, type: 'pondfire', goal: 'pondcamp', x: f.x, z: f.z, yaw: o.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 });
    return o;
  };
  // cabin k built (its goal's site, at its place), finished at t
  const build = (o, k, t = 0, done = true) => { const B = D.BUILDINGS.pondcabin, P = o.lay.pondCabins[k]; const x = { id: o.nextId++, type: 'pondcabin', goal: CG[k], cabin: k, x: P.x, z: P.z, yaw: o.lay.yaw, need: { ...B.cost }, have: done ? { ...B.cost } : {}, prog: done ? B.hours : 0, hours: B.hours, done }; if (done) x.doneT = t; o.sites.push(x); return x; };
  const local = (o, c, q) => { const dx = q.x - c.x, dz = q.z - c.z; return [dx * o.lay.right.x + dz * o.lay.right.z, dx * o.lay.fwd.x + dz * o.lay.fwd.z]; };
  // where each stands: the first where it always was; each after it by the first's rules (dry, level, trunks
  // and rocks clear, the stalls, the fire and its sleeping places clear, its distance from the fire) and clear
  // of the others: eaves and porches K.apart apart, and none on the walk from another's door to the fire
  const SEEDS = [];
  {
    const bad = []; let two = 0, three = 0, places = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const o = S.createSim(seed), L = o.lay, cs = L.pondCabins, f = L.pondCamp && L.pondCamp.fire;
      const first = L.pondCamp ? S.cabinOf(o.isl, L.pondCamp, L.showers, L.fwd, L.right) : null;
      if (JSON.stringify(first) !== JSON.stringify(cs[0] || null) || L.pondCabin !== (cs[0] || null)) bad.push(seed + ': the first moved');
      if (cs.length >= 2) { two++; if (SEEDS.length < 6) SEEDS.push(seed); }
      if (cs.length >= 3) three++;
      if (cs.length > K.max) bad.push(seed + ': ' + cs.length + ' places');
      const hw = C.w / 2 + K.eave, z0 = -C.d / 2 - K.porch, z1 = C.d / 2 + K.eave;
      const foot = (c) => { const W = (u, v) => ({ x: c.x + L.right.x * u + L.fwd.x * v, z: c.z + L.right.z * u + L.fwd.z * v }), inside = [], edge = []; for (let u = -hw; u <= hw + 1e-9; u += 0.25) for (let v = z0; v <= z1 + 1e-9; v += 0.25) inside.push(W(u, v)); for (let u = -hw; u <= hw + 1e-9; u += 0.1) edge.push(W(u, z0), W(u, z1)); for (let v = z0; v <= z1 + 1e-9; v += 0.1) edge.push(W(-hw, v), W(hw, v)); return { inside, edge }; };
      const inFoot = (c, q, m = 0) => { const [u, v] = local(o, c, q); return Math.abs(u) < hw + m && v > z0 - m && v < z1 + m; };
      cs.forEach((c, k) => {
        places++;
        if (k === 0) return;
        const { inside, edge } = foot(c), gap = (q) => inFoot(c, q) ? 0 : Math.min(...edge.map((e) => Math.hypot(e.x - q.x, e.z - q.z)));
        if (inside.some((q) => ![I.COVER.GRASS, I.COVER.FOREST, I.COVER.ROCKY].includes(I.coverAt(o.isl, q.x, q.z)))) bad.push(seed + '/' + k + ' wet');
        const hs = inside.map((q) => I.heightAt(o.isl, q.x, q.z));
        if (Math.max(...hs) - Math.min(...hs) > K.level + 0.05) bad.push(seed + '/' + k + ' level');
        if (o.isl.trees.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < 12 && gap(t) < K.clear + K.trunk * t.h - 1e-6) || o.isl.rocks.some((r) => Math.hypot(r.x - c.x, r.z - c.z) < 12 && gap(r) < K.clear + r.s - 1e-6)) bad.push(seed + '/' + k + ' trunk or rock');
        if ([f, ...L.pondCamp.ground].some((q) => gap(q) < 1.0 - 1e-6)) bad.push(seed + '/' + k + ' on the fire or a sleeping place');
        if (L.showers) for (const st of L.showers.stalls) for (const q of [st.stand, st.ladder]) if (inFoot(c, q, K.gap)) bad.push(seed + '/' + k + ' on the stalls');
        const d = Math.hypot(c.x - f.x, c.z - f.z); if (d < K.from - 1e-9 || d > K.to + 1e-9) bad.push(seed + '/' + k + ' at ' + d.toFixed(1) + ' m');
        for (let j = 0; j < k; j++) {
          const e2 = foot(cs[j]).edge, apart = Math.min(...edge.flatMap((a) => e2.map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
          if (inFoot(c, cs[j]) || apart < K.apart - 0.1) bad.push(seed + '/' + k + ' ' + apart.toFixed(2) + ' m from ' + j);
          // each door's walk to the fire, every 10 cm, clear of the other
          const off = (b, q) => { const [u, v] = local(o, b, q); return Math.hypot(Math.max(0, Math.abs(u) - hw), Math.max(0, z0 - v, v - z1)); };
          for (const [a, b] of [[c, cs[j]], [cs[j], c]]) for (let t = 0; t <= 1; t += 0.005) { const q = { x: a.door.x + (f.x - a.door.x) * t, z: a.door.z + (f.z - a.door.z) * t }; if (off(b, q) < K.lane - 0.02) { bad.push(seed + '/' + k + ' on the walk to the fire'); break; } }
        }
      });
    }
    check('another cabin\'s place by the pond on most islands (a second on ' + two + ' of 40, a third on ' + three + ', ' + places + ' in all): the first where it always was, each after it by the first\'s rules and ' + K.apart + ' m clear of the others eave to eave, none on the walk from another\'s door to the fire; ' + K.max + ' at most', bad.length === 0 && two >= 30, bad.slice(0, 8).join('; '));
  }
  const seed = SEEDS[0], one = (() => { for (let sd = 1; sd <= 40; sd++) { const o = S.createSim(sd); if (o.lay.pondCabins.length === 1) return sd; } return null; })();
  const three = (() => { for (let sd = 1; sd <= 40; sd++) { const o = S.createSim(sd); if (o.lay.pondCabins.length === 3) return sd; } return null; })();
  // the leader's project: once the cabin before is built, on the sleep lost out there in the whole days since it
  // was finished (a wish said to him since counting TUNE.c.wishH); the next at its own place
  {
    const night = (o, d, lost) => o.colony.days.push({ d, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: lost }, wet: 0, fish: 0, wash: 0, short: 0 });
    const review = (o) => { o.colony.days.sort((p, q) => p.d - q.d); o.phase1 = { done: true, t: 0, day: 1 }; CO.review(o); BR.leaderTick(o); return o; };
    // the first finished at noon three days ago; `before` h a week lost up to that day, `after` in the two since
    const make = (sd, before, after, opts = {}) => {
      const o = camp(sd), D0 = S.dayOf(o), t0 = (D0 - 3) * DAY + 12 * 3600;
      build(o, 0, t0, opts.built !== false);
      night(o, D0 - 4, before / T.c.days); night(o, D0 - 3, before / T.c.days); night(o, D0 - 2, after / T.c.days); night(o, D0 - 1, after / T.c.days);
      for (let i = 0; i < (opts.wishes || 0); i++) o.cabinWishes.push(t0 + 7200 + i);
      return opts.hold ? o : review(o);
    };
    const n = T.c.propose, at = make(seed, 0, n), below = make(seed, 50, n - 0.5), wished = make(seed, 0, n - T.c.wishH, { wishes: 1 }), unbuilt = make(seed, 0, n + 4, { built: false }), full = make(one, 0, n + 4);
    const said = at.bubbles.concat(at.events).some((e) => /another cabin out there|another cabin by the pond on the goals board/.test(e.text));
    const y = at.sites.find((q) => q.goal === 'pondcabin2');
    check('once the cabin is built, the leader puts another on the board at the review when the nights out there lose ' + n + ' h of sleep a week since it was finished (the beds full), ranked ahead of paths nobody walks, and says why; the nights before it was finished not counted', at.goals.includes('pondcabin2') && at.goals.indexOf('pondcabin2') < at.goals.indexOf('path-pond') && said && at.colony.proposed.pondcabin2 === at.t && !below.goals.includes('pondcabin2') && below.colony.scores.pondcabin2.h < n, JSON.stringify({ at: at.goals, below: below.goals, h: below.colony.scores.pondcabin2 }));
    check('…a wish said to him since counting ' + T.c.wishH + ' h toward it; not while the cabin before is still going up, nor on an island with room for one cabin only (seed ' + one + ')', wished.goals.includes('pondcabin2') && !unbuilt.goals.includes('pondcabin2') && !full.goals.some((g) => g !== 'pondcabin' && CG.includes(g)), JSON.stringify({ wished: wished.goals, unbuilt: unbuilt.goals, full: full.goals }));
    const P = at.lay.pondCabins[1];
    check('…its site opened at its own place, not the first\'s, wanting what a cabin costs', !!y && y.cabin === 1 && Math.hypot(y.x - P.x, y.z - P.z) < 1e-9 && Math.hypot(y.x - at.lay.pondCabin.x, y.z - at.lay.pondCabin.z) > 3 && JSON.stringify(y.need) === JSON.stringify(D.BUILDINGS.pondcabin.cost), JSON.stringify(y && { cabin: y.cabin, need: y.need }));
    at.goals = at.goals.filter((g) => g !== 'pondcabin2'); at.colony.review = 0; review(at);
    check('…taken off the board, it stays off', !at.goals.includes('pondcabin2') && !at.goals.includes('pondcabin3'), JSON.stringify(at.goals));
    // a third, once the second is built (yesterday), on an island with room for three: the nights before then not
    // counted, a whole day since is
    const o = make(three, 0, n + 10, { hold: true }), D0 = S.dayOf(o); build(o, 1, (D0 - 1) * DAY + 6 * 3600); review(o);
    const early = o.goals.includes('pondcabin3');
    o.t += DAY; night(o, D0, n / T.c.days); o.colony.review = 0; review(o);
    const z = o.sites.find((q) => q.goal === 'pondcabin3');
    check('…and a third once the second is built, on the sleep lost since the second was finished, at the third place (seed ' + three + ')', !early && o.goals.includes('pondcabin3') && z && z.cabin === 2 && Math.hypot(z.x - o.lay.pondCabins[2].x, z.z - o.lay.pondCabins[2].z) < 1e-9, JSON.stringify({ early, goals: o.goals, h: o.colony.scores.pondcabin3 }));
  }
  // the wish with a cabin built: said to the leader, for another
  {
    const o = camp(seed); build(o, 0, o.t - 2 * DAY);
    o.goals = ['pondcabin', 'path-pond', 'pondcabin2', 'path-raspberry'];
    const L = o.settlers.find((q) => q.role === 'leader'), h = o.settlers.find((q) => q.role === 'hunter');
    h.sleep = { place: 'ground', slot: 'pond', start: o.t - 8 * 3600 }; S.FX.wake(o, h, { until: 'rested' });
    const wish = !!h.wish; h.x = L.x + 1; h.z = L.z; L.act = null; S.social(o);
    const told = o.cabinWishes.length === 1 && o.bubbles.some((b) => /the cabin full/.test(b.text));
    check('a settler who slept rough with the cabin built wishes for another, and tells the leader so (the cabin full)', wish && told, JSON.stringify({ wish, goals: o.goals, w: o.cabinWishes }));
  }
  // the beds numbered across the cabins: the first cabin's first, then the next's (cabinBed)
  {
    const o = camp(seed); build(o, 0); build(o, 1);
    const [a, b, c, d] = o.settlers, P0 = o.lay.pondCabins[0], P1 = o.lay.pondCabins[1];
    const f0 = BR.freeBed(o, a);
    b.plan = [{ kind: 'sleep', steps: [0, 1].map((k) => ({ do: 'pass', name: 'bed-in', bed: k })) }]; c.plan = [{ kind: 'sleep', steps: [{ do: 'pass', name: 'bed-in', bed: 2 }] }];
    d.bed = { i: 3, at: { ...P0.beds[3].stand }, yaw: P0.beds[3].yaw, h: { h: 0.45, side: P0.beds[3].side } };
    const f1 = BR.freeBed(o, a);
    d.bed.i = NB + 1; const f2 = BR.freeBed(o, d);
    const o2 = camp(seed); build(o2, 1); const only2 = BR.freeBed(o2, o2.settlers[0]);
    check('the beds are numbered across the cabins built: a free bed in the first cabin first, the next cabin\'s once its beds are taken, a settler\'s own bed first wherever it is; a cabin built at the second place alone has its own beds', f0 && f0.i === 0 && f0.b === P0.beds[0] && f1 && f1.i === NB && f1.b === P1.beds[0] && S.cabinBed(o, NB) === P1.beds[0] && f2 && f2.i === NB + 1 && only2 && only2.i === NB && only2.b === o2.lay.pondCabins[1].beds[0],
      JSON.stringify({ f0: f0 && f0.i, f1: f1 && f1.i, f2: f2 && f2.i, only2: only2 && only2.i }));
  }
  // the way in and out by each cabin's door: from all round to a bed in either, from a bed in one to a bed in
  // the other, never through a wall of either
  {
    const bad = []; let n = 0, cross = 0;
    for (const sd of SEEDS) {
      const o = camp(sd); build(o, 0); build(o, 1);
      const cs = o.lay.pondCabins.slice(0, 2), hd = C.d / 2, hw = C.w / 2;
      const inWall = (q) => cs.some((c) => { const [u, v] = local(o, c, q); return Math.abs(u) < hw + 0.05 && v > -hd - 0.05 && v < hd + 0.05 && !(Math.abs(u) < C.door.w / 2 && v < -hd + 0.6) && !(Math.abs(u) < hw - 0.15 && v > -hd + 0.15 && v < hd - 0.15); });
      const walk = (p, q, tag) => {
        const path = S.cabinRoute(o, p, q); n++;
        if (!path) { bad.push(sd + ' ' + tag + ': no way'); return; }
        const pts = [p, ...path];
        for (let i = 1; i < pts.length; i++) for (let f = 0; f <= 1; f += 0.02) { const m = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * f }; if (inWall(m)) { bad.push(sd + ' ' + tag + ': through a wall'); return; } }
      };
      const mid = { x: (cs[0].x + cs[1].x) / 2, z: (cs[0].z + cs[1].z) / 2 };
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 2 * Math.PI, from = { x: mid.x + Math.cos(a) * 14, z: mid.z + Math.sin(a) * 14 }, c = cs[k % 2], to = c.beds[k % 4].stand;
        if (!Number.isFinite(o.nav.costAt(from.x, from.z))) continue;
        walk(from, to, k + ' in'); walk(to, from, k + ' out');
      }
      for (let i = 0; i < 4; i++) { walk(cs[0].beds[i].stand, cs[1].beds[3 - i].stand, 'bed to bed'); walk(cs[1].beds[i].stand, cs[0].beds[i].stand, 'bed to bed back'); cross += 2; }
    }
    check('with two cabins built, the way into either to a bed and out again, and from a bed in one to a bed in the other (' + cross + '), goes by the doors and round the corners, never through a wall of either (' + n + ' walks on ' + SEEDS.length + ' islands)', bad.length === 0 && n > 100, bad.slice(0, 6).join('; '));
  }
  // a walk past the cabins (no building is on the walking map): by the map or a straight step, from all round
  // them to all round them, it goes round them by their corners, never through a wall; with none built, as it was
  {
    const N = await import('../src/nav.js'), bad = []; let n = 0, moved = 0, same = true;
    for (const sd of SEEDS) {
      const o = camp(sd); build(o, 0); build(o, 1);
      const cs = o.lay.pondCabins.slice(0, 2), hd = C.d / 2, hw = C.w / 2, mid = { x: (cs[0].x + cs[1].x) / 2, z: (cs[0].z + cs[1].z) / 2 }, r = Math.hypot(cs[0].x - cs[1].x, cs[0].z - cs[1].z) / 2 + 9;
      const inWall = (q) => cs.some((c) => { const [u, v] = local(o, c, q); return Math.abs(u) < hw + 0.05 && v > -hd - 0.05 && v < hd + 0.05; });
      const bare = camp(sd);
      for (let i = 0; i < 16; i++) for (const j of [i + 5, i + 8, i + 11]) {
        const at = (k) => ({ x: mid.x + Math.cos(k / 16 * 2 * Math.PI) * r, z: mid.z + Math.sin(k / 16 * 2 * Math.PI) * r }), p = at(i), q = at(j % 16);
        if (!Number.isFinite(o.nav.costAt(p.x, p.z)) || !Number.isFinite(o.nav.costAt(q.x, q.z))) continue;
        const map = N.findPath(o.nav, p, q); if (!map) continue;
        for (const [path0, how] of [[map, 'by the map'], [[{ x: q.x, z: q.z }], 'straight']]) {
          const path = S.roundCabins(o, p, path0.map((w) => ({ ...w }))), pts = [p, ...path]; n++;
          if (path.length !== path0.length) moved++;
          const last = path[path.length - 1]; if (Math.hypot(last.x - q.x, last.z - q.z) > 1e-9) bad.push(sd + ' ' + how + ': ends elsewhere');
          for (let k = 1; k < pts.length; k++) for (let f = 0; f <= 1; f += 0.01) { const m = { x: pts[k - 1].x + (pts[k].x - pts[k - 1].x) * f, z: pts[k - 1].z + (pts[k].z - pts[k - 1].z) * f }; if (inWall(m)) { bad.push(sd + ' ' + i + '-' + (j % 16) + ' ' + how + ': through a wall'); k = pts.length; break; } }
          if (JSON.stringify(S.roundCabins(bare, p, path0.map((w) => ({ ...w })))) !== JSON.stringify(path0)) same = false;
        }
      }
    }
    check('a walk past the cabins, by the map or a straight step, from all round them to all round them goes round them by their corners and never through a wall (' + n + ' walks on ' + SEEDS.length + ' islands, ' + moved + ' sent round); with no cabin built a path is left as it was', bad.length === 0 && moved > 50 && same, bad.slice(0, 6).join('; '));
  }
  // played: behind a cabin, heading back to the pond fire with the cabin between, round it (moveAlong)
  {
    const bad = []; let walks = 0, round = 0;
    for (const sd of SEEDS) for (const k of [0, 1]) for (const how of ['map', 'straight', 'from inside']) {
      const straight = how !== 'map';
      const o = camp(sd); build(o, 0); build(o, 1);
      const c = o.lay.pondCabins[k], f = o.lay.pondCamp.fire, d = Math.hypot(c.x - f.x, c.z - f.z), hd = C.d / 2, hw = C.w / 2;
      const behind = { x: f.x + (c.x - f.x) * (d + 6) / d, z: f.z + (c.z - f.z) * (d + 6) / d };
      if (!Number.isFinite(o.nav.costAt(behind.x, behind.z))) continue;
      const s = o.settlers[1]; for (const q of o.settlers) if (q !== s) { q.x = f.x + 300; q.z = f.z; q.task = null; q.plan = []; }
      s.x = behind.x; s.z = behind.z; s.plan = []; s.task = null; s.m.energy = 100;
      // a straight step (to the water's edge, onto a ladder) the same way; and one from a bed's place in the
      // cabin out to behind it (out of bed to drink at the pond)
      if (how === 'from inside') { const st = c.beds[sd % 4].stand; s.x = st.x; s.z = st.z; }
      S.assignTask(o, s, 'home', { pinned: true }); if (straight) s.task.steps[0].straight = true;
      const goal = how === 'from inside' ? behind : f; if (how === 'from inside') s.task.steps[0].to = { x: behind.x, z: behind.z };
      // in a wall: the box, less the doorway and the inside (a walk past never gets inside without a wall)
      const cs = o.lay.pondCabins.slice(0, 2), inWall = (q) => cs.some((cc) => { const [u, v] = local(o, cc, q); return Math.abs(u) < hw + 0.05 && v > -hd - 0.05 && v < hd + 0.05 && !(Math.abs(u) < C.door.w / 2 && v < -hd + 0.6) && !(Math.abs(u) < hw - 0.15 && v > -hd + 0.15 && v < hd - 0.15); });
      let was = { x: s.x, z: s.z }, walls = 0, n = 0, near = Infinity;
      while (s.task && s.task.kind === 'home' && n++ < 20000) { S.step(o); for (let t = 0.1; t <= 1; t += 0.1) if (inWall({ x: was.x + (s.x - was.x) * t, z: was.z + (s.z - was.z) * t })) { walls++; break; } was = { x: s.x, z: s.z }; near = Math.min(near, Math.hypot(s.x - c.x, s.z - c.z)); }
      walks++; if (walls) bad.push(sd + '/' + k + ' ' + how + ': ' + walls + ' ticks in a wall'); if (Math.hypot(s.x - goal.x, s.z - goal.z) > 3) bad.push(sd + '/' + k + ' ' + how + ': not there');
      if (near < d) round++;
    }
    check('…and played: a settler behind a cabin heading back to the pond fire walks round it, not through it, by the map or a straight step; and a straight step from a bed\'s place inside a cabin to behind it goes out by the door and round (' + walks + ' walks)', bad.length === 0 && walks >= 18, bad.slice(0, 6).join('; '));
  }
  // a private spot away from camp is not in a cabin: one 7 m off that falls on the cabin is turned clear of it;
  // with no cabin there, the same spot as before
  {
    const bad = [];
    for (const sd of SEEDS) for (const k of [0, 1]) {
      const o = camp(sd); build(o, 0); build(o, 1);
      const s = o.settlers.find((q) => q.role === 'hunter'), c = o.lay.pondCabins[k], a = s.id * 2.1;
      s.x = c.x - 7 * Math.cos(a); s.z = c.z - 7 * Math.sin(a);
      const lay = o.lay; lay.fire = { x: s.x + 500, z: s.z };   // away from camp (no latrine walk)
      const T = BR.makeTask(o, s, 'poo', {}), to = T && T.steps[0].to;
      if (!to || S.inCabin(o, to)) bad.push(sd + '/' + k + ' in the cabin');
      const bare = camp(sd), h = bare.settlers.find((q) => q.role === 'hunter'); h.x = s.x; h.z = s.z; bare.lay.fire = lay.fire;
      const T2 = BR.makeTask(bare, h, 'poo', {}), was = N2.nearestPassable(bare.nav, { x: s.x + 7 * Math.cos(a), z: s.z + 7 * Math.sin(a) });
      if (!T2 || JSON.stringify(T2.steps[0].to) !== JSON.stringify({ x: was.x, z: was.z })) bad.push(sd + '/' + k + ' moved with no cabin');
    }
    check('a private spot away from camp that would fall on a cabin is turned clear of it; with no cabin built it is where it was', bad.length === 0, bad.slice(0, 6).join('; '));
  }
  // a night in the second cabin played through, the first's beds taken: in by its door with no wall of either
  // walked through, into a bed, asleep, out where they got in; and a save made asleep there plays on identically
  {
    const o = camp(seed); build(o, 0); build(o, 1);
    const s = o.settlers[2], P = o.lay.pondCamp, others = o.settlers.filter((q) => q !== s);
    others.forEach((q, j) => { q.plan = [{ kind: 'sleep', steps: (j === 0 ? [0, 3] : [j]).map((k) => ({ do: 'pass', name: 'bed-in', bed: k })) }]; });
    s.x = P.fire.x + 3; s.z = P.fire.z + 1; s.m.energy = 30; s.plan = []; s.task = null;
    S.assignTask(o, s, 'sleep', { pinned: true });
    const bedI = s.task.steps[1] && s.task.steps[1].bed;
    for (const q of others) { q.x = P.fire.x + 300; q.z = P.fire.z; q.task = null; q.plan = []; }
    const cs = o.lay.pondCabins.slice(0, 2), hd = C.d / 2, hw = C.w / 2, B = S.cabinBed(o, bedI ?? 0);
    const inWall = (q) => cs.some((c) => { const [u, v] = local(o, c, q); return Math.abs(u) < hw + 0.05 && v > -hd - 0.05 && v < hd + 0.05 && !(Math.abs(u) < C.door.w / 2 && v < -hd + 0.6) && !(Math.abs(u) < hw - 0.15 && v > -hd + 0.15 && v < hd - 0.15); });
    let inBed = false, slept = false, out = false, walls = 0, was = { x: s.x, z: s.z }, snap = null, inside = 0;
    for (let i = 0; i < 400000 && !out; i++) {
      S.step(o);
      if (!s.pass && !s.bed) { for (let f = 0.05; f <= 1; f += 0.05) if (inWall({ x: was.x + (s.x - was.x) * f, z: was.z + (s.z - was.z) * f })) { walls++; break; } }
      was = { x: s.x, z: s.z };
      const [u, v] = local(o, cs[1], s); if (Math.abs(u) < hw && v > -hd && v < hd) inside++;
      if (s.bed) inBed = true;
      if (s.act === 'sleep' && s.bed) { slept = true; if (!snap && s.sleep && o.t - s.sleep.start > 3600) snap = JSON.parse(JSON.stringify(S.snapshot(o))); }
      if (inBed && !s.bed && !s.pass) out = true;
    }
    const atAisle = B && Math.hypot(s.x - B.stand.x, s.z - B.stand.z) < 0.05;
    check('a night in the second cabin, the first\'s beds taken: in by its door (no wall of either walked through), into bed ' + bedI + ', asleep, out again where they got in', bedI >= NB && bedI < 2 * NB && inBed && slept && out && inside > 0 && walls === 0 && atAisle, JSON.stringify({ bedI, inBed, slept, out, inside, walls, atAisle }));
    let same = false;
    if (snap) { const r = S.restore(JSON.parse(JSON.stringify(snap))), r2 = S.restore(JSON.parse(JSON.stringify(snap))); S.runFor(r, 2 * 3600); S.runFor(r2, 2 * 3600); same = S.simHash(r) === S.simHash(r2) && r.settlers[2].bed && r.settlers[2].bed.i === bedI; }
    check('…and a save made asleep there loads still in that bed and plays on identically', same);
  }
  // the save: a cabin's place and when each was proposed are kept; a bad one is refused; a save from before
  // (no colony brain, its one cabin's site with no place) loads as the first and can be proposed another
  {
    const o = camp(seed); build(o, 0, o.t - 2 * DAY); o.colony.proposed.pondcabin2 = o.t - DAY; build(o, 1, 0, false);
    const snap = JSON.parse(JSON.stringify(S.snapshot(o)));
    let ok = true; try { S.restore(JSON.parse(JSON.stringify(snap))); } catch (e) { ok = false; }
    const bads = [(q) => { q.sites.find((x) => x.type === 'pondcabin').cabin = K.max; }, (q) => { q.sites.find((x) => x.type === 'pondcabin').cabin = 'second'; }, (q) => { q.colony.proposed.pondcabin2 = 'soon'; }, (q) => { q.colony.proposed.boat = 3; }];
    const leaked = bads.filter((f) => { const q = JSON.parse(JSON.stringify(snap)); f(q); try { S.restore(q); return true; } catch (e) { return false; } });
    const old = JSON.parse(JSON.stringify(S.snapshot((() => { const q = camp(seed); build(q, 0, q.t - 2 * DAY); return q; })())));
    delete old.colony; for (const x of old.sites) delete x.cabin;
    const r = S.restore(old);
    const firstOk = S.cabinsBuilt(r).length === 1 && S.cabinsBuilt(r)[0].k === 0 && BR.freeBed(r, r.settlers[0]).i === 0;
    r.colony.days.push({ d: S.dayOf(r) - 1, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: T.c.propose / T.c.days }, wet: 0, fish: 0, wash: 0, short: 0 });
    r.phase1 = { done: true, t: 0, day: 1 }; CO.review(r);
    check('a save keeps each cabin\'s place and when each was proposed; one with a cabin at no place, a proposal that is not a time or a proposal of no goal is refused; a save from before loads its cabin as the first and proposes another on the sleep lost since', ok && leaked.length === 0 && firstOk && r.goals.includes('pondcabin2'), JSON.stringify({ ok, leaked: leaked.length, firstOk, goals: r.goals }));
  }
});

/* ---------------- haul ---------------- */
// Item 8c-i½ (the CD's call, 2026-12-09): a haul interrupted by a need sets its load down where the settler
// stands and comes back for it (sim.js preempt, setLoadDown); a short last leg is finished first
// (shortHaulLeft); a pile set down that way is nobody else's to tidy while its haul is still meant (heldPile).
section('haul', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), N = await import('../src/nav.js'), T = D.TUNE;
  const NEEDS = new Set(['pee', 'poo', 'sleep', 'eat', 'drink', 'bathe', 'rest', 'home']);
  const camp = (seed) => {
    const o = S.createSim(seed);
    for (const b of ['campfire']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * 86400 });
    o.t = Math.floor(o.t / 86400) * 86400 + 9 * 3600; o.goals = []; o.water = T.caskL;
    return o;
  };
  // a settler `d` metres (as the crow flies) from storage with an 8 ft medium log, dragged, on the haul's last leg
  const haul = (o, d, load = { M8: 1 }) => {
    const g = o.settlers.find((q) => q.role === 'gatherer'), P = o.lay.pile;
    for (const q of o.settlers) if (q !== g) { q.x = P.x + 200; q.z = P.z + 200; }
    let at = null;
    for (let a = 0; a < 64 && !at; a++) { const c = N.nearestPassable(o.nav, { x: P.x + Math.cos(a / 64 * 6.283) * d, z: P.z + Math.sin(a / 64 * 6.283) * d }); if (Math.abs(Math.hypot(c.x - P.x, c.z - P.z) - d) < 1) at = c; }
    g.x = at.x; g.z = at.z; g.plan = []; g.pass = null;
    for (const k in g.m) g.m[k] = 90;
    g.carry = { load, drag: true };
    const Tk = { id: o.nextId++, kind: 'gather', label: 'Haul a log', i: 0, started: o.t, owner: 'self', keepCarry: true,
      steps: [{ do: 'go', to: { x: P.x, z: P.z }, label: 'carry it to storage' }, { do: 'work', act: 'drop', mins: 1, label: 'stack it', fx: 'dropStock', outdoor: false, meters: [] }] };
    g.task = Tk;
    return { g, Tk };
  };
  // set down where they stand, held for the haul, the haul first in the plan with the walk back and the pick-up ahead of the rest
  {
    const o = camp(1), { g, Tk } = haul(o, 120); g.m.thirst = 8;
    const x0 = g.x, z0 = g.z; BR.checkInterrupts(o, g);
    const p = o.piles.find((q) => q.by === g.id);
    const ok = !g.carry && !!p && p.task === Tk.id && Math.hypot(p.x - x0, p.z - z0) < 1e-9 && p.load.M8 === 1 && g.task.kind === 'drink' && g.plan[0] === Tk
      && Tk.steps[Tk.i].do === 'go' && Math.hypot(Tk.steps[Tk.i].to.x - p.x, Tk.steps[Tk.i].to.z - p.z) < 1e-9 && Tk.steps[Tk.i + 1].fx === 'pickPile' && Tk.steps[Tk.i + 1].pile === p.id && Tk.steps[Tk.i + 2].label === 'carry it to storage';
    check('a haul interrupted by a need (thirst) sets the log down where the settler stands, held for the haul, and the haul waits first in the plan: walk back, pick it up, carry on', ok, JSON.stringify({ carry: g.carry, p, task: g.task.kind, steps: Tk.steps.slice(Tk.i).map((q) => q.label) }));
    if (!p) check('…the rows that follow the pile set down have no pile to follow', false);
    else {
    // nobody else tidies it while the haul is meant; once the haul is given up it is anyone's
    const h = o.settlers.find((q) => q.role === 'hunter'), held = S.heldPile(o, p) && !BR.makeTask(o, h, 'tidy');
    const o2 = S.restore(JSON.parse(JSON.stringify(S.snapshot(o)))), g2 = o2.settlers[o.settlers.indexOf(g)], p2 = o2.piles.find((q) => q.id === p.id);
    const kept = S.heldPile(o2, p2);
    g2.plan = []; const h2 = o2.settlers[o.settlers.indexOf(h)], t2 = BR.makeTask(o2, h2, 'tidy');
    check('…nobody else tidies it away while the haul is meant (kept across a save); given up, it is anyone\'s to tidy', held && kept && !!t2 && t2.steps.some((q) => q.pile === p.id), JSON.stringify({ held, kept, tidy: !!t2 }));
    // the drink, then back for the log and on to storage; never carrying it on the need
    const st0 = o.stock.M8 || 0; let onNeed = 0, n = 0;
    while (n++ < 12 * 3600 / S.TICK && !(g.task !== Tk && !g.plan.includes(Tk))) { S.step(o); if (g.task && NEEDS.has(g.task.kind) && g.carry && g.carry.load) onNeed++; }
    check('…the settler drinks with empty hands, walks back, picks the log up and stacks it at storage, and the pile is gone', onNeed === 0 && (o.stock.M8 || 0) === st0 + 1 && !o.piles.some((q) => q.id === p.id), JSON.stringify({ onNeed, stock: o.stock.M8, st0, piles: o.piles.length, n }));
    // a save with a held pile that names no settler is refused
    const q = JSON.parse(JSON.stringify(S.snapshot(o2))); q.piles.find((r) => r.id === p.id).by = 'x';
    let refused = false; try { S.restore(q); } catch (e) { refused = true; }
    check('…and a save whose held pile names no settler is refused', refused);
    }
  }
  // a short last leg is finished first: TUNE.haulFinish at the carrying pace (dragged 0.55, carried 0.85 of a walk)
  {
    const reach = (pace) => T.haulFinish * N.WALK * pace, cases = [[0.55, 0.7, true], [0.55, 1.4, false], [0.85, 0.7, true], [0.85, 1.4, false]];
    const got = cases.map(([pace, f, short]) => {
      const o = camp(2), d = reach(pace) * f, { g, Tk } = haul(o, d, pace === 0.55 ? { M8: 1 } : { S4: 2 }); g.carry.drag = pace === 0.55; g.m.thirst = 8;
      BR.checkInterrupts(o, g);
      return short ? g.task === Tk && !!g.carry : g.task !== Tk && !g.carry;
    });
    const o = camp(2), { g, Tk } = haul(o, reach(0.55) * 0.7); g.m.thirst = 8;
    let n = 0, done = false, next = null;
    while (n++ < 3 * 3600 / S.TICK && !next) { S.step(o); if (g.task !== Tk) { done = done || !g.carry; if (g.task) next = g.task.kind; } }
    check('a haul on its last leg with ' + T.haulFinish / 60 + ' game minutes or less to go at its pace is finished before the need, and one with more is set down (dragged and carried, 0.7x and 1.4x the reach)', got.every(Boolean) && done && next === 'drink', JSON.stringify({ got, done, next }));
  }
  // food stays in hand (it is eaten from the hand)
  {
    const o = camp(3), h = o.settlers.find((q) => q.role === 'hunter');
    h.carry = { item: 'berries', n: 6, food: true }; h.task = { id: o.nextId++, kind: 'forage', label: 'x', i: 0, started: o.t, owner: 'self', keepCarry: true, steps: [{ do: 'go', to: { x: o.lay.food.x, z: o.lay.food.z }, label: 'carry' }, { do: 'work', act: 'drop', mins: 1, label: 'store', fx: 'dropFood', outdoor: false, meters: [] }] };
    h.x = o.lay.food.x + 80; h.z = o.lay.food.z; for (const k in h.m) h.m[k] = 90; h.m.thirst = 8;
    const piles = o.piles.length; BR.checkInterrupts(o, h);
    check('…food carried home stays in hand (no pile)', h.carry && h.carry.item === 'berries' && o.piles.length === piles && h.task.kind === 'drink');
  }
  // whole games: nobody carries a haul's load through a need, and loads are set down and come back for.
  // Since step E2 only a critical need interrupts work, and in these games none caught a settler mid-haul,
  // so once a game day (days 2-30) the first settler seen on a haul is made thirsty past every line (5%)
  {
    let onNeed = 0, setDown = 0, back = 0, forced = 0; const seen = new Set();
    for (const seed of [1, 2]) {
      const o = S.createSim(seed); let lastDay = 1;
      for (let i = 0; i < 30 * 86400 / S.TICK; i++) {
        S.step(o);
        if (i % 3) continue;
        const day = Math.floor(o.t / 86400);
        if (day > lastDay) { const q = o.settlers.find((x) => x.task && x.task.keepCarry && x.carry && x.carry.load && !NEEDS.has(x.task.kind) && x.task.steps[x.task.i] && x.task.steps[x.task.i].do === 'go'); if (q) { q.m.thirst = 5; lastDay = day; forced++; } }
        for (const q of o.settlers) if (q.task && NEEDS.has(q.task.kind) && q.carry && q.carry.load) onNeed++;
        for (const p of o.piles) if (p.by != null && !seen.has(seed + ':' + p.id)) { seen.add(seed + ':' + p.id); setDown++; }
      }
      for (const k of seen) if (k.startsWith(seed + ':') && !o.piles.some((p) => seed + ':' + p.id === k)) back++;
    }
    check('thirty days on seeds 1 and 2, a settler on a haul made thirsty once a day (' + forced + '): no settler carries a load through a need, and loads were set down (' + setDown + ') and picked up again (' + back + ')', onNeed === 0 && setDown > 0 && back >= setDown - 4, JSON.stringify({ onNeed, setDown, back, forced }));
  }
});

/* ---------------- the island's place and weather (item 9a, W1) ---------------- */
section('climate', async () => {
  const S = await import('../src/sim.js'), C = await import('../src/climate.js'), W = await import('../src/weather.js');
  // a latitude per seed, from a hash of the seed: within 30 degrees, both hemispheres, spread out, the same twice
  const lats = []; for (let s = 1; s <= 400; s++) lats.push(C.placeOf(s).latDeg);
  check('400 seeds: every island within ' + C.PLACE.maxLat + ' degrees of the equator, on both sides, spread from the equator to the edge',
    lats.every((v) => Math.abs(v) <= C.PLACE.maxLat) && lats.filter((v) => v < 0).length > 150 && lats.filter((v) => v > 0).length > 150 &&
    lats.filter((v) => Math.abs(v) < 8).length > 60 && lats.filter((v) => Math.abs(v) > 22).length > 60 && lats.every((v, i) => C.placeOf(i + 1).latDeg === v),
    JSON.stringify({ south: lats.filter((v) => v < 0).length, near: lats.filter((v) => Math.abs(v) < 8).length, far: lats.filter((v) => Math.abs(v) > 22).length }));
  const o = S.createSim(5);
  check('a new game keeps its place: its seed\'s latitude and day 1 on 5 July 2027', JSON.stringify(o.place) === JSON.stringify(C.placeOf(5)) && o.place.start.y === 2027 && o.place.start.m === 7 && o.place.start.d === 5);
  // the weather reads the sim and never moves it: two games, one asked the weather every game hour
  const a = S.createSim(5), b = S.createSim(5); let n = 0, finite = true;
  for (let h = 0; h < 48; h++) { S.runFor(a, 3600); S.runFor(b, 3600); const w = C.weatherNow(b); n++; finite = finite && [w.tC, w.rh, w.feelsC, w.windMs, w.rainMmH].every(Number.isFinite); }
  check('asking the weather every hour for two days changes nothing in the game, and every figure is a number', S.simHash(a) === S.simHash(b) && finite && n === 48);
  const w0 = C.weatherNow(S.createSim(5));
  check('day 1 is 5 July 2027 in the island\'s season (' + w0.day.season.name + ' at ' + C.latText(o.place.latDeg) + ')',
    w0.day.date.y === 2027 && w0.day.date.m === 7 && w0.day.date.d === 5 && w0.day.season.name === (o.place.latDeg < 0 ? 'winter' : 'summer'));
  // the weather is the kit's own, for this island
  const k = W.createWeather({ seed: 5, latDeg: o.place.latDeg, start: o.place.start });
  check('the island\'s weather is zmh-weather\'s for its seed, latitude and start date', JSON.stringify(W.weatherAt(k, 3, 15)) === JSON.stringify(C.weatherNow({ ...o, t: 3 * 86400 + 15 * 3600 })));
  // saves: the place goes with a save; a save from before it is at 15 degrees south, where its sky was
  const r = S.restore(JSON.parse(JSON.stringify(S.snapshot(a))));
  const old = JSON.parse(JSON.stringify(S.snapshot(a))); delete old.place;
  const r2 = S.restore(old);
  // (since W2 a night's comfort reads the latitude, so the old save at 15 degrees south need not play as the
  // same game at its own latitude would: it plays on, and a restored save plays as its original)
  check('a save keeps its place and plays on as its original; a save from before the place is at 15 degrees south and plays on',
    JSON.stringify(r.place) === JSON.stringify(a.place) && r2.place.latDeg === -15 && (() => {
      S.runFor(r2, 7200); S.runFor(r, 7200); S.runFor(a, 7200);
      return S.simHash(r) === S.simHash(a) && r2.settlers.every((q) => Object.values(q.m).every(Number.isFinite));
    })());
});

/* ---------------- comfort: a night past a settler's tolerance (item 9a, W2) ---------------- */
section('comfort', async () => {
  const S = await simAshore(), K = await import('../src/comfort.js'), D = await import('../src/data.js'), C = await import('../src/climate.js');
  const WC = await import('../src/weather-comfort.js'), BR = await import('../src/brain.js'), T = D.TUNE, HR = 3600;
  // tolerances: the founders' as written (the CD's call), each newcomer's from the seed within TOL_RANGE
  {
    const o = S.createSim(5);
    const F = D.FOUNDERS.map((f) => K.baseTolerance(o, { id: f.id }));
    const asWritten = D.FOUNDERS.every((f, i) => F[i] === f.tol) && F.map((t) => t.cold + '/' + t.hot).join(' ') === '18/29 13/34 15/29 20/32';
    const N = []; for (let sd = 1; sd <= 60; sd++) for (const f of D.NEWCOMERS) N.push(K.baseTolerance({ seed: sd }, { id: f.id }));
    const R = D.TOL_RANGE, inRange = N.every((t) => t.cold >= R.cold[0] && t.cold <= R.cold[1] && t.hot >= R.hot[0] && t.hot <= R.hot[1] && t.cold * 2 % 1 === 0 && t.hot * 2 % 1 === 0);
    const spread = Math.min(...N.map((t) => t.cold)) <= R.cold[0] + 0.5 && Math.max(...N.map((t) => t.cold)) >= R.cold[1] - 0.5 && Math.min(...N.map((t) => t.hot)) <= R.hot[0] + 0.5 && Math.max(...N.map((t) => t.hot)) >= R.hot[1] - 0.5;
    const same = D.NEWCOMERS.every((f) => JSON.stringify(K.baseTolerance({ seed: 9 }, { id: f.id })) === JSON.stringify(K.baseTolerance({ seed: 9 }, { id: f.id })));
    const differ = new Set(D.NEWCOMERS.map((f) => JSON.stringify(K.baseTolerance({ seed: 9 }, { id: f.id })))).size > 1;
    check('tolerances: the founders\' as written (the leader 18-29, the gatherer 13-34, the hunter 15-29, the architect 20-32); a newcomer\'s from the seed, in half degrees within ' + JSON.stringify(R) + ', spread across it, the same twice, not all alike', asWritten && inRange && spread && same && differ,
      JSON.stringify({ asWritten, inRange, spread, same, differ, f: F.map((t) => t.cold + '/' + t.hot) }));
  }
  // the shelter each sleeping place is, and what it does on a cold night: open worse than a lean-to worse than walls
  {
    const o = S.createSim(2), ines = o.settlers[3];   // 21 S, in July: winter
    let t = null; for (let d = 0; d < 40 && t == null; d++) { const tt = d * 86400 + 3 * HR; o.t = tt; ines.sleep = { place: 'ground' }; if (K.sleepPast(o, ines).cold > 1.5) t = tt; }
    o.t = t ?? 0;
    const p = Object.fromEntries(['ground', 'leanto', 'bed', 'wild', 'hut'].map((pl) => { ines.sleep = { place: pl }; return [pl, K.sleepPast(o, ines)]; }));
    ines.sleep = null; const awake = K.sleepPast(o, ines);
    const at = C.weatherAtTime(o, Math.floor(o.t / T.feltStep) * T.feltStep), tol = K.toleranceOf(o, ines), byKit = WC.pastTolerance(WC.feltUnder(at, 'leanto'), tol);
    const SR = await import('../src/structures.js'), bedKit = WC.pastTolerance(WC.feltIn(at, SR.CABIN.room, { people: 1 }), tol), hutKit = WC.pastTolerance(WC.feltUnder(at, 'walls'), tol);
    check('a sleeper feels their place\'s shelter (a bed its cabin as a room, a hut walls, a lean-to a lean-to, the ground and a collapse the open): on a cold night at 21 S, past their tolerance most on the ground, less in a lean-to, least in a bed; awake, nothing; the kit\'s numbers', t != null && p.ground.cold > p.leanto.cold && p.leanto.cold >= p.bed.cold && p.wild.cold === p.ground.cold && p.bed.cold === bedKit.cold && p.hut.cold === hutKit.cold && awake.deg === 0 && p.leanto.cold === byKit.cold && K.SHELTER_OF.bed === 'cabin' && K.SHELTER_OF.leanto === 'leanto',
      JSON.stringify({ t, ground: p.ground.cold, leanto: p.leanto.cold, bed: p.bed.cold }));
    // the felt temperature is read once a step, at the step's start, whoever asks and whatever the sim's clock within it
    // (each read on a sim object of its own, so neither finds the other's step already kept)
    const b0 = Math.floor(o.t / T.feltStep) * T.feltStep, late = K.feltNow({ ...o, t: b0 + T.feltStep - 1 }, 'open'), early = K.feltNow({ ...o, t: b0 }, 'open');
    check('the felt temperature is read every ' + T.feltStep + ' s at the step\'s own start: the same whoever asks first and whenever in the step', JSON.stringify(late) === JSON.stringify(early) && JSON.stringify(late) === JSON.stringify(WC.feltUnder(C.weatherAtTime(o, b0), 'open')));
  }
  // the rest: each degree past takes TUNE.restCapPerDeg off the cap and TUNE.restRatePerDeg off the rate (a floor)
  {
    const [r0, c0] = T.sleep.leanto, z = K.restPast(r0, c0, 0), four = K.restPast(r0, c0, 4), far = K.restPast(r0, c0, 40);
    check('a night past the tolerance rests less: none past, the place\'s own; 4 degrees, ' + (c0 - 4 * T.restCapPerDeg) + ' cap and ' + (100 - 4 * T.restRatePerDeg * 100) + '% of the rate; far past, never under ' + T.restRateFloor * 100 + '% of it',
      z[0] === r0 && z[1] === c0 && Math.abs(four[1] - (c0 - 4 * T.restCapPerDeg)) < 1e-9 && Math.abs(four[0] - r0 * (1 - 4 * T.restRatePerDeg)) < 1e-9 && Math.abs(far[0] - r0 * T.restRateFloor) < 1e-9, JSON.stringify({ z, four, far }));
  }
  // played: a night at 8 N (seed 5), the leader asleep in the open with a tolerance the night is well past
  // (comfortable only to 20) beside the same night with it widened: less energy, and the night's sums
  {
    const play = (wide) => {
      const keep = D.FOUNDERS[0].tol; D.FOUNDERS[0].tol = wide ? { cold: -50, hot: 60, note: null } : { cold: 10, hot: 20, note: null };
      try {
        const o = S.createSim(5); while (S.hourOf(o) < 22 || S.hourOf(o) > 23) S.step(o);
        const s = o.settlers[0]; s.m.energy = 30; s.m.hunger = s.m.thirst = s.m.bladder = s.m.bowel = 100;
        S.replaceTask(o, s, BR.makeTask(o, s, 'sleep', {}));
        S.runFor(o, 3 * HR);
        return { e: s.m.energy, sl: s.sleep, act: s.act };
      } finally { D.FOUNDERS[0].tol = keep; }
    };
    const hot = play(false), wide = play(true);
    check('played: the leader asleep at 8 N with a tolerance the night is well past gets less energy than with it widened, and her sleep keeps how far past it she was, hour by hour', hot.act === 'sleep' && wide.act === 'sleep' && hot.e < wide.e - 3 && hot.sl.hot / hot.sl.hrs > 4 && hot.sl.hrs > 2 && hot.sl.hrs <= 3.01 && wide.sl.hot === 0 && hot.sl.cold === 0,
      JSON.stringify({ hot: hot.e, wide: wide.e, sums: hot.sl && [hot.sl.hot, hot.sl.hrs] }));
  }
  // waking: the night's average remembered; complained of if it cost them sleep (W3b-2, the CD's rule: "Each
  // night this happens they complain on those mornings too"; W2 drew a chance of 10% a degree)
  {
    const o = S.createSim(5), s = o.settlers[2], L = o.settlers[0];
    const wake = (who, deg, slot = 'leanto2', until = 'rested', side = 'hot', lost) => {
      delete who.gripe; who.night = null;
      who.sleep = { place: slot === 'pond' ? 'ground' : 'leanto', slot, start: o.t - 8 * HR, cold: side === 'cold' ? deg * 8 : 0, hot: side === 'hot' ? deg * 8 : 0, hrs: 8, lost: lost === undefined ? deg * 4 : lost };
      if (lost === null) delete who.sleep.lost;
      S.FX.wake(o, who, { until });
      return who.gripe;
    };
    const rate = (deg, lost) => { let n = 0; for (let i = 0; i < 300; i++) { o.t += 61; if (wake(s, deg, 'leanto2', 'rested', 'hot', lost)) n++; } return n / 300; };
    const r0 = rate(0, 0), r3 = rate(3, 5), r03 = rate(0.3, T.gripeLost * 0.9), r1 = rate(0.3, T.gripeLost), old = rate(0.3, null);
    const g5 = wake(s, 3, 'leanto2', 'rested', 'hot', 5);
    check('a complaint after a night past the tolerance that cost them sleep, every time (3 deg costing 5: ' + r3 + '); none within it, none for a night that cost under ' + T.gripeLost + ' (' + r03 + ', at it ' + r1 + '); a sleep from before W3b-2 with no cost counted, past it (' + old + '); the cost carried in the complaint', r0 === 0 && r3 === 1 && r03 === 0 && r1 === 1 && old === 1 && g5 && g5.lost === 5 && s.night.lost === 5, JSON.stringify({ r0, r3, r03, r1, old, g5 }));
    o.t += 61; const g = (() => { for (let i = 0; i < 50; i++) { o.t += 61; const q = wake(s, 9, 'pond', 'rested', 'cold'); if (q) return q; } })();
    const nap = wake(s, 30, 'leanto2', 'napped'), napNight = s.night;
    wake(s, 2.5, 'leanto', 'rested', 'hot');
    const night = s.night;
    check('…kept as the settler\'s complaint (what, which side, where, how far, when) until said; the night\'s average kept for the day after; a nap is not a night', g && g.k === 'night' && g.side === 'cold' && g.at === 'pond' && Math.abs(g.deg - 9) < 1e-9 && nap === undefined && napNight === null && night && night.side === 'hot' && Math.abs(night.deg - 2.5) < 1e-9,
      JSON.stringify({ g, nap, napNight, night }));
    // the leader notes her own: straight into the problems, with a line in the log
    const before = o.gripes.length; let noted = false;
    for (let i = 0; i < 50 && !noted; i++) { o.t += 61; wake(L, 20); noted = o.gripes.length > before; }
    check('the leader notes her own complaint at once (no one to tell): kept as a problem, a line in the log, nothing left to say', noted && !L.gripe && o.gripes[o.gripes.length - 1].sid === L.id && o.events.some((e) => e.type === 'gripe' && /noted a night too hot in the lean-tos/.test(e.text)));
  }
  // said to the leader in passing (sim.js social): near and both awake, as a wish is; forgotten after gripeDays
  {
    const o = S.createSim(5), L = o.settlers[0], h = o.settlers[2];
    for (const q of o.settlers) if (q !== L && q !== h) { q.x = L.x + 300; q.z = L.z; }
    const g = () => ({ k: 'night', side: 'hot', at: 'leanto', deg: 3, t: o.t });
    h.gripe = g(); h.x = L.x + T.wishR + 1; h.z = L.z; S.social(o); const far = !!h.gripe && o.gripes.length === 0;
    h.x = L.x + T.wishR - 1; L.act = 'sleep'; S.social(o); const asleep = !!h.gripe && o.gripes.length === 0; L.act = 'idle';
    h.act = 'sleep'; S.social(o); const sleeper = !!h.gripe && o.gripes.length === 0; h.act = 'idle';
    S.social(o); const said = !h.gripe && o.gripes.length === 1 && o.gripes[0].sid === h.id && o.bubbles.some((b) => b.sid === h.id && /Too hot to sleep in the lean-tos/.test(b.text)) && o.events.some((e) => e.type === 'gripe' && e.text === h.name + ' told ' + L.name + ' the nights are too hot in the lean-tos.');
    h.gripe = { ...g(), t: o.t - T.gripeDays * 86400 - 1 }; h.x = L.x + 300; S.social(o); const forgot = !h.gripe;
    check('a complaint is said to the leader when within ' + T.wishR + ' m and both awake (a bubble and a line in the log), not further, not while either sleeps; one not said in ' + T.gripeDays + ' days is forgotten', far && asleep && sleeper && said && forgot, JSON.stringify({ far, asleep, sleeper, said, forgot }));
    // the leader keeps them gripeKeepDays
    o.gripes = [{ t: o.t - (T.gripeKeepDays + 1) * 86400, sid: 1, k: 'night', side: 'cold', at: 'pond', deg: 2 }, ...o.gripes];
    h.gripe = g(); h.x = L.x; S.social(o);
    check('…and the leader keeps what was said ' + T.gripeKeepDays + ' days', o.gripes.length === 2 && o.gripes.every((x) => o.t - x.t <= T.gripeKeepDays * 86400));
  }
  // the problems: this week's complaints by what, side and place, the most said first
  {
    const o = { t: 40 * 86400, gripes: [] }, G = (d, sid, side, at, deg) => o.gripes.push({ t: o.t - d * 86400, sid, k: 'night', side, at, deg });
    // (put in out of the order they are listed in, so the order is the sort's)
    G(6.9, 5, 'cold', 'camp', 1); G(0.5, 3, 'cold', 'pond', 3); G(1, 1, 'hot', 'leanto', 2); G(8, 2, 'cold', 'pond', 9); G(2, 2, 'hot', 'leanto', 4); G(3, 1, 'hot', 'leanto', 1);
    const P = K.problemsOf(o);
    check('the leader\'s problems: this week\'s complaints grouped by what, side and place, the most said first, who said them once each, the worst; older ones not counted',
      P.length === 3 && P[0].label === 'Nights too hot in the lean-tos' && P[0].n === 3 && JSON.stringify(P[0].who) === '[1,2]' && P[0].worst === 4 && P[1].label === 'Nights too cold on the ground by the pond' && P[1].n === 1 && P[1].worst === 3 && P[2].at === 'camp' && K.problemsOf({ t: 0 }).length === 0,
      JSON.stringify(P.map((p) => [p.label, p.n, p.who, p.worst])));
  }
  // the day after: mood aims lower, by the night's degrees, for badNightHours
  {
    const o = S.createSim(5), s = o.settlers[1];
    s.night = null; const base = S.moodTarget(o, s);
    s.night = { t: o.t, cold: 0, hot: 3, side: 'hot', deg: 3 }; const three = S.moodTarget(o, s);
    s.night = { t: o.t, cold: 0, hot: 30, side: 'hot', deg: 30 }; const far = S.moodTarget(o, s);
    s.night = { t: o.t - T.badNightHours * HR, cold: 0, hot: 3, side: 'hot', deg: 3 }; const later = S.moodTarget(o, s);
    check('the day after a night past the tolerance, mood aims ' + T.badNightMoodPerDeg + ' lower a degree (at most ' + T.badNightMoodMax + ') for ' + T.badNightHours + ' hours', Math.abs(base - three - 3 * T.badNightMoodPerDeg) < 1e-9 && Math.abs(base - far - T.badNightMoodMax) < 1e-9 && later === base, JSON.stringify({ base, three, far, later }));
  }
  // a whole stretch: 20 days on a hot island (seed 5, 8 N): hot nights in the lean-tos complained of, the first
  // days' further past than the later ones once they are used to it (W3a; since W3b-2 every night that costs
  // sleep is complained of, so the later ones are complained of too)
  {
    const o = S.createSim(5); S.runFor(o, 20 * 86400);
    const P = K.problemsOf(o, 20), fin = o.settlers.every((q) => Object.values(q.m).every(Number.isFinite) && (!q.night || Number.isFinite(q.night.deg)));
    const g = o.gripes || [], sh = o.settlers.map((q) => K.toleranceOf(o, q).shift);
    const gh = g.filter((x) => x.k === 'night' && x.side === 'hot'), early = gh.filter((x) => x.t < 6 * 86400), late = gh.filter((x) => x.t >= 10 * 86400);
    const avg = (a) => a.reduce((t, x) => t + x.deg, 0) / Math.max(1, a.length);
    check('20 days on a hot island (8 N, July): hot nights in the lean-tos complained of and on the leader\'s list, those of the first days further past (' + avg(early).toFixed(2) + ' deg) than those after day 10 (' + avg(late).toFixed(2) + ') once used to it (tolerances 2-3.3 degrees warmer), each costing them ' + T.gripeLost + ' or more, every number finite',
      P.some((p) => p.side === 'hot' && p.at === 'leanto') && early.length >= 1 && (late.length === 0 || avg(late) < avg(early)) && gh.every((x) => x.lost >= T.gripeLost) && sh.every((x) => x > 2 && x < 3.3) && fin, JSON.stringify({ P: P.map((p) => [p.label, p.n]), at: g.map((x) => +(x.t / 86400).toFixed(1)), sh }));
  }
  // getting used to it (W3a): a settler's running mean is the island's daily means folded from the day they
  // landed (a founder day 0, a newcomer the day the boat beached, today while it has not), and the tolerance
  // moves by the kit's slope from ADAPT.home; derived, the same on a sim restored from its save
  {
    const o = S.createSim(5), W = await import('../src/weather.js'), w = C.weatherOf(o), A = WC.ADAPT;
    o.t = 9 * 86400 + 5 * HR;
    let trm = A.home; for (let d = 0; d < 9; d++) { const x = W.weatherDay(w, d); trm = WC.runningMean(trm, (x.tMax + x.tMin) / 2); }
    const ada = o.settlers[0], kit0 = K.trmOf(o, ada), tol = K.toleranceOf(o, ada), base = K.baseTolerance(o, ada);
    const newc = { id: 5, founder: false }, none = K.trmOf(o, newc);
    o.call = { t: 0, arrive: 0, landed: 6 * 86400 + 7 * HR };
    let t6 = A.home; for (let d = 6; d < 9; d++) { const x = W.weatherDay(w, d); t6 = WC.runningMean(t6, (x.tMax + x.tMin) / 2); }
    const landed = K.trmOf(o, newc);
    const day0 = S.createSim(5); const at0 = K.toleranceOf(day0, day0.settlers[0]);
    check('acclimatize: the running mean folds the island\'s days from the landing (a founder from day 0, a newcomer from the boat\'s beaching, at home while still to land); the tolerance moves 0.33 a degree from home; on day 0 as written; derived, not saved',
      Math.abs(kit0 - trm) < 1e-9 && Math.abs(tol.hot - base.hot - A.slope * (trm - A.home)) < 1e-9 && Math.abs(tol.cold - base.cold - tol.shift) < 1e-12 && tol.note === base.note && none === A.home && Math.abs(landed - t6) < 1e-9 && at0.shift === 0 && at0.hot === base.hot && !('trm' in ada),
      JSON.stringify({ kit0, trm, none, landed, t6, shift: tol.shift }));
  }
  // a bed is its cabin as a room: the sleepers in that cabin's beds warm it, another cabin's do not
  {
    const o = S.createSim(5); o.t = 3 * 86400 + 2 * HR;
    const sl = (q, i) => { q.sleep = { place: 'bed' }; q.bed = { i }; };
    const [a, b, c2, d] = o.settlers; sl(a, 0); for (const q of [b, c2, d]) q.sleep = null;
    const one = K.sleepPast(o, a), n1 = K.cabinSleepers(o, a);
    sl(b, 1); sl(c2, 2); const three = K.sleepPast(o, a), n3 = K.cabinSleepers(o, a);
    sl(d, 4); const other = K.cabinSleepers(o, a), dn = K.cabinSleepers(o, d);
    const SR = await import('../src/structures.js'), at = C.weatherAtTime(o, Math.floor(o.t / T.feltStep) * T.feltStep);
    const want = WC.pastTolerance(WC.feltIn(at, SR.CABIN.room, { people: 3 }), K.toleranceOf(o, a));
    check('a bed is its cabin as a room (zmh-weather feltIn on CABIN.room): the more asleep in that cabin, the warmer; a sleeper in another cabin\'s bed is counted there',
      n1 === 1 && n3 === 3 && other === 3 && dn === 1 && three.hot >= one.hot && three.cold <= one.cold && three.hot === want.hot && K.feltBed(o, 3).hot > K.feltBed(o, 1).hot,
      JSON.stringify({ n1, n3, other, dn, one, three }));
  }
  // wet nights (W3b-1): the lean-to's openings on the island's compass, from the builder's own shape
  {
    const o = S.createSim(5), SR = await import('../src/structures.js'), f = o.lay.fwd, r = o.lay.right;
    const big = K.leantoOpenings(o, 'leanto'), small = K.leantoOpenings(o, 'leanto2'), sh2 = SR.leantoShape(2), sh1 = SR.leantoShape(1);
    const turn = (a, b) => Math.abs(((b - a + 540) % 360) - 180);
    // the bearing of a world direction: +x east, -z north
    const compass = K.bearingOf(0, -1) === 0 && K.bearingOf(1, 0) === 90 && K.bearingOf(0, 1) === 180 && K.bearingOf(-1, 0) === 270;
    // the builder's front post tops and rafters agree with the shape: the beam's underside is a post top, the rafters reach the ground run behind
    const parts = SR.STRUCTURES.leanto, posts = parts.filter((q) => q.k === 'M5'), postTop = Math.max(...posts.map((q) => q.y + 0.5 * 5 * 0.3048));
    check('a lean-to\'s openings for the rain: its front facing back down the camp (-fwd) on the island\'s compass, its two ends facing either side, each over a sleeper ' + T.matH + ' m up, the floor as deep as the rafters run and as wide as the lean-to; the shape is the builder\'s',
      compass && big.length === 3 && Math.abs(big[0].facingDeg - K.bearingOf(-f.x, -f.z)) < 1e-9 && turn(big[0].facingDeg, big[1].facingDeg) === 90 && turn(big[1].facingDeg, big[2].facingDeg) === 180
      && Math.abs(big[0].h - (sh2.under - T.matH)) < 1e-9 && Math.abs(big[1].h - big[0].h / 2) < 1e-9 && big[0].d === sh2.run && big[1].d === sh2.w && small[1].d === sh1.w && sh1.w < sh2.w
      && Math.abs(K.bearingOf(r.x, r.z) - big[1].facingDeg) < 1e-9 && sh2.under > 1.2 && sh2.under < 1.6 && sh2.run > 1.5 && sh2.run < 2.3 && Math.abs(postTop - sh2.under) < 0.05,
      JSON.stringify({ big, sh2, postTop }));
  }
  // the rain on a sleeper: all of it on the ground, the kit's rainInside through a lean-to, none in a bed or hut or awake;
  // as degrees off the night's rest
  {
    const o = S.createSim(5), s = o.settlers[2];
    let t = null; for (let h = 2; h < 200 * 24 && t == null; h++) { const at = C.weatherAtTime(o, h * HR); if (WC.rainInside(at, K.leantoOpenings(o, 'leanto')).mmH >= 2 * WC.RAIN_WETS) t = h * HR; }
    o.t = t ?? 0;
    const at = C.weatherAtTime(o, Math.floor(o.t / T.feltStep) * T.feltStep), R = WC.rainInside(at, K.leantoOpenings(o, 'leanto'));
    const on = (sleep) => { s.sleep = sleep; return K.rainOn(o, s); };
    const ground = on({ place: 'ground', slot: 'ground' }), lean = on({ place: 'leanto', slot: 'leanto' }), bed = on({ place: 'bed', slot: 'cabin' }), hut = on({ place: 'hut' }), awake = on(null);
    // the rain's chill in a lean-to is by the same share
    // (a cold edge far above the night, so the degrees past it read the chill and are not clamped to 0)
    const keepTol = D.FOUNDERS[2].tol; D.FOUNDERS[2].tol = { cold: 45, hot: 60, note: null };
    s.sleep = { place: 'leanto', slot: 'leanto' }; let felt, byKit;
    try { felt = K.sleepPast(o, s); byKit = WC.pastTolerance(WC.feltUnder(at, 'leanto', { rain: R.share }), K.toleranceOf(o, s)); } finally { D.FOUNDERS[2].tol = keepTol; }
    // the wind at the lean-to's back: none in (the same hour, turned round)
    const back = WC.rainInside({ ...at, windFromDeg: (K.leantoOpenings(o, 'leanto')[0].facingDeg + 180) % 360 }, K.leantoOpenings(o, 'leanto')).mmH;
    const wd = [K.wetDeg(0), K.wetDeg(WC.RAIN_WETS / 2), K.wetDeg(1), K.wetDeg(100)];
    check('the rain on a sleeper: on the ground all of it, in a lean-to the kit\'s rainInside through its openings (none with the wind at its back), in a bed or a hut or awake none; its chill in the lean-to by the same share; it rests as ' + T.wetDegPerMm + ' degrees a mm an hour (none under what wets, at most ' + T.wetDegMax + ')',
      t != null && ground === at.rainMmH && lean === R.mmH && lean > 0 && lean < ground && bed === 0 && hut === 0 && awake === 0 && back === 0 && felt.cold === byKit.cold && felt.hot === byKit.hot
      && wd[0] === 0 && wd[1] === 0 && wd[2] === T.wetDegPerMm && wd[3] === T.wetDegMax, JSON.stringify({ t, ground, lean, back, wd }));
    // played: the same rainy night in the lean-to, rained on and (the openings turned away) not: less energy, the wet sums kept
    const play = (dry) => {
      const o2 = S.createSim(5); o2.t = (t ?? 0) - 1 * HR;
      const q = o2.settlers[2]; q.m.energy = 30; q.m.hunger = q.m.thirst = q.m.bladder = q.m.bowel = 100;
      q.sleep = { place: 'leanto', slot: 'leanto', start: o2.t, cold: 0, hot: 0, hrs: 0 }; q.act = 'sleep';
      const keep = T.wetDegPerMm; if (dry) T.wetDegPerMm = 0;
      let expH = 0;   // the steps it rained on them at what wets
      try { for (let i = 0; i < 12; i++) { if (K.rainOn(o2, q) >= WC.RAIN_WETS) expH += 600 / HR; S.drain(o2, q, 600); o2.t += 600; } } finally { T.wetDegPerMm = keep; }
      return { e: q.m.energy, wet: q.sleep.wet || 0, wetH: q.sleep.wetH || 0, expH };
    };
    const wet = play(false), dry = play(true);
    check('played: two hours asleep in a lean-to the rain blows into rest less than the same hours with the rain costing nothing, and the sleep keeps the rain as degree-hours and hours rained on', wet.e < dry.e - 0.2 && wet.wetH > 0.5 && Math.abs(wet.wetH - wet.expH) < 1e-9 && wet.wet > 0 && dry.wetH === 0, JSON.stringify({ wet, dry }));
  }
  // a wet night: always complained of (the CD: "Each night this happens they complain on those mornings"), with its
  // hours; a short wetting judged for heat and cold as before; the words; the leader's note; the problems
  {
    const o = S.createSim(5), s = o.settlers[2], L = o.settlers[0];
    const wake = (who, wetH, slot = 'leanto', deg = 0) => {
      delete who.gripe; who.night = null;
      who.sleep = { place: slot === 'pond' ? 'ground' : 'leanto', slot, start: o.t - 8 * HR, cold: 0, hot: deg * 8, hrs: 8, wet: wetH * 3, wetH };
      S.FX.wake(o, who, { until: 'rested' });
      return who.gripe;
    };
    let all = true; for (let i = 0; i < 100; i++) { o.t += 61; const g = wake(s, 2); all = all && g && g.k === 'wet' && g.side === 'wet' && g.at === 'leanto' && g.deg === 2; }
    let short = 0; for (let i = 0; i < 100; i++) { o.t += 61; if (wake(s, T.wetNightH / 2)) short++; }
    const night = (o.t += 61, wake(s, 3), s.night);
    check('a night rained on ' + T.wetNightH + ' h or more is always complained of, as wet, where, and how many hours; a shorter wetting is not; the night keeps its rain for the day after (mood aims lower by it too)',
      all && short === 0 && night.wetH === 3 && Math.abs(night.wet - 3 * 3 / 8) < 1e-9 && K.badNightMood(o, s) === Math.min(T.badNightMoodMax, T.badNightMoodPerDeg * night.wet), JSON.stringify({ all, short, night }));
    // said to the leader: the words; the leader's own noted; the problems with the hours
    o.t += 61; wake(s, 2.5); s.x = L.x + 1; s.z = L.z; s.act = L.act = 'idle';
    const before = o.events.length; S.social(o); const said = o.events.slice(before).some((e) => e.type === 'gripe' && /nights are wet in the lean-tos/.test(e.text)) && o.bubbles.some((x) => /Rain blew into the lean-to all night/.test(x.text));
    o.t += 61; wake(L, 1.5);
    const noted = o.events.some((e) => e.type === 'gripe' && /noted a night wet in the lean-tos/.test(e.text));
    const P = K.problemsOf(o), w = P.find((p) => p.k === 'wet');
    check('…said to the leader in passing ("Rain blew into the lean-to all night"), the leader\'s own noted; on the problems as "Nights wet in the lean-tos", the most hours rained on given', said && noted && w && w.label === 'Nights wet in the lean-tos' && w.worstText === 'rained on up to 2.5 h' && w.who.includes(s.id) && w.who.includes(L.id),
      JSON.stringify({ said, noted, w, lines: o.bubbles.slice(-3) }));
  }
  // saves: the complaints, the nights and the sleep's sums go with a save; a bad one is refused; an old one plays on
  {
    const o = S.createSim(5); S.runFor(o, 3 * 86400 + 2 * HR);   // 02:00, asleep
    o.settlers[2].gripe = { k: 'night', side: 'hot', at: 'leanto', deg: 2, t: o.t };
    o.settlers[1].gripe = { k: 'wet', side: 'wet', at: 'leanto', deg: 1.5, t: o.t };
    o.gripes.push({ t: o.t, sid: 1, k: 'night', side: 'cold', at: 'pond', deg: 1.5 });
    const sleeping = o.settlers.filter((q) => q.sleep && q.sleep.hrs > 0).length;
    const r = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, 6 * HR); S.runFor(r, 6 * HR);
    const same = S.simHash(o) === S.simHash(r);
    const snap = () => JSON.parse(JSON.stringify(S.snapshot(o)));
    const refused = (f) => { const x = snap(); f(x); try { S.validateSnap(x); return false; } catch { return true; } };
    const bad = [
      refused((x) => { x.gripes = [{ t: 0, sid: 1, k: 'night', side: 'warm', at: 'pond', deg: 1 }]; }),
      refused((x) => { x.gripes = [{ t: 0, sid: 1, k: 'night', side: 'cold', at: 'pond', deg: NaN }]; }),
      refused((x) => { x.gripes = [{ t: 0, sid: 1.5, k: 'night', side: 'cold', at: 'pond', deg: 1 }]; }),
      refused((x) => { x.settlers[1].gripe = { k: 'night', side: 'hot', at: 'attic', deg: 1, t: 0 }; }),
      refused((x) => { x.settlers[1].night = { t: 0, cold: 0, hot: 'x', side: 'hot', deg: 1 }; }),
      refused((x) => { x.settlers[1].sleep = { place: 'leanto', hot: -1 }; }),
      refused((x) => { x.settlers[1].sleep = { place: 'leanto', wetH: NaN }; }),
      refused((x) => { x.settlers[1].night = { t: 0, cold: 0, hot: 0, side: null, deg: 0, wet: -1 }; }),
      refused((x) => { x.gripes = [{ t: 0, sid: 1, k: 'wet', side: 'cold', at: 'leanto', deg: 1 }]; }),
      refused((x) => { x.gripes = 'none'; }),
    ];
    const old = snap(); delete old.gripes; for (const q of old.settlers) { delete q.gripe; delete q.night; if (q.sleep) { delete q.sleep.cold; delete q.sleep.hot; delete q.sleep.hrs; } }
    const r2 = S.restore(old); S.runFor(r2, 12 * HR);
    const oldOk = Array.isArray(r2.gripes) && r2.settlers.every((q) => Object.values(q.m).every(Number.isFinite));
    check('saves: the complaints, the nights and the sleep\'s sums go with a save (' + sleeping + ' asleep when it was made) and it plays on the same; bad ones refused (' + bad.filter(Boolean).length + ' of ' + bad.length + '); a save from before plays on', sleeping > 0 && same && bad.every(Boolean) && oldOk, JSON.stringify({ sleeping, same, bad, oldOk }));
  }
});

/* ---------------- the morning scrum, the guidebook and the votes (item 9a, W3b-2) ---------------- */
section('scrum', async () => {
  const S = await simAshore(), Q = await import('../src/scrum.js'), D = await import('../src/data.js'), BR = await import('../src/brain.js'), CO = await import('../src/colony.js');
  const T = D.TUNE, HR = 3600, DAY = 86400, G = 'shorecabins';
  const hourOf = (o) => (o.t % DAY) / HR;
  const lot = (o) => { o.food = [{ kind: 'meal', n: 999, exp: 1e12 }]; };
  const gr = (o, k, side, at, lost = 5) => ({ k, side, at, deg: 2, lost, t: o.t });
  // the leadership: the founders, and a newcomer whose trade none of them has (all four of the call's)
  {
    const o = S.createSim(5);
    const f = Q.leadershipOf(o).map((q) => q.name).join(' ');
    const more = { settlers: [...o.settlers, ...D.NEWCOMERS.map((n) => ({ id: n.id, founder: false, title: n.title })), { id: 99, founder: false, title: 'Hunter' }] };
    const all = Q.leadershipOf(more).map((q) => q.id);
    check('the leadership: the four founders (' + f + '), and every newcomer whose trade none of them has (Woodcutter, Forager, Carpenter, Mason), not one who shares a founder\'s', f === 'Ada Bram Kit Ines' && D.NEWCOMERS.every((n) => all.includes(n.id)) && !all.includes(99) && all.length === 8, JSON.stringify(all));
  }
  // a vote's weight: the sleep it cost (the CD: "The more sleep it costs them the more weight"), twice from needLost
  {
    const w = [0, 5, T.needLost - 0.01, T.needLost, 30].map(Q.voteWeight);
    const up = [0, 1, 2, 4, 8, 12, 14.9, 15, 20, 40].map(Q.voteWeight).every((x, i, a) => !i || x > a[i - 1]);
    check('a vote weighs 1 for a night that cost nothing, more the more sleep it cost (5: ' + w[1] + '), ' + T.needMult + ' times as much from ' + T.needLost + ' (a need, harming them: ' + w[3] + ')', w[0] === 1 && Math.abs(w[1] - (1 + 5 / T.voteLost)) < 1e-12 && Math.abs(w[3] - T.needMult * (1 + T.needLost / T.voteLost)) < 1e-12 && w[3] > w[2] * 1.5 && up, JSON.stringify(w));
  }
  // the guidebook: a complaint the cabins answer is a vote for them (since E3a it leaves the board to the
  // leader's review: the sleep the lean-tos lose ranks the cabins, colony.js)
  {
    const o = S.createSim(5), L = o.settlers[0], b = o.settlers[1], n0 = o.goals.length;
    S.heardGripe(o, b, L, gr(o, 'night', 'hot', 'leanto', 5));
    const hot = { goals: o.goals.includes(G), vents: Q.ideaWeight(o, G, 'vents'), for: Q.ideaWeight(o, G) };
    S.heardGripe(o, b, L, gr(o, 'wet', 'wet', 'camp', 5));
    const camp = o.ideas[G].votes.length;
    S.heardGripe(o, b, L, gr(o, 'wet', 'wet', 'leanto', 5));
    const voted = Q.ideaWeight(o, G) === 1.5;
    S.heardGripe(o, o.settlers[3], L, gr(o, 'night', 'cold', 'leanto', 0));
    const w2 = Q.ideaWeight(o, G), board = o.goals.length === n0 && !o.goals.includes(G);
    o.t += T.voteDays * DAY; const faded = Q.ideaWeight(o, G);
    check('the guidebook: a hot night in the lean-tos votes for the cabins\' windows and vent only (' + hot.vents + '); rain on the ground at camp votes for nothing (the lean-tos answer it); rain in the lean-tos votes for the cabins (a cold night adds ' + (w2 - 1.5).toFixed(1) + '); none of it moves the board (the leader\'s review does); votes older than ' + T.voteDays + ' days weigh nothing',
      !hot.goals && hot.vents === 1.5 && hot.for === 0 && camp === 1 && voted && Math.abs(w2 - 2.5) < 1e-12 && board && faded === 0, JSON.stringify({ hot, camp, voted, w2, board, goals: o.goals, faded }));
  }
  // the scrum itself: the complaints kept are said, the cabins weighed and moved, the architect asked
  {
    const o = S.createSim(5); o.phase1 = null; lot(o); o.goals.push(G);   // the cabins on the board (the leader's project)
    const [L, b, k, a] = o.settlers;
    b.gripe = gr(o, 'wet', 'wet', 'leanto', 5); a.gripe = gr(o, 'night', 'hot', 'leanto', 5); k.gripe = gr(o, 'night', 'cold', 'leanto', 5);
    const g0 = o.gripes.length;
    Q.holdScrum(o, [0, 1, 3]);
    const told = !b.gripe && !a.gripe && !!k.gripe && o.gripes.length === g0 + 2 && o.events.filter((e) => /told Ada at the morning scrum/.test(e.text)).length === 2;
    const I = o.ideas[G], asked = I && I.asked === o.t && I.design && I.design.walls && I.design.beds && I.design.vents === true;
    const met = [L, b, a].every((q) => q.met === S.dayOf(o)) && k.met == null;
    // the design adjusted at a later scrum by a hot night since (the CD: "adding windows to a cabin")
    const o2 = S.createSim(5); lot(o2); o2.goals.push(G); S.heardGripe(o2, o2.settlers[1], o2.settlers[0], gr(o2, 'wet', 'wet', 'leanto', 5));
    o2.settlers[3].x = 9999; Q.meetTrade(o2, o2.settlers[0]); const far = o2.ideas[G].asked;
    Q.holdScrum(o2, [0, 3]); const plain = o2.ideas[G].design && o2.ideas[G].design.vents === false;
    S.heardGripe(o2, o2.settlers[2], o2.settlers[0], gr(o2, 'night', 'hot', 'leanto', 5));
    Q.holdScrum(o2, [0, 1]); const without = o2.ideas[G].design.vents;
    Q.holdScrum(o2, [0, 3]); const adjusted = o2.ideas[G].design.vents;
    // held with those who sat in it, not those sitting at the end (one away for a pee came back, or not)
    const o3 = S.createSim(5); for (const q of o3.settlers) q.act = 'idle';
    o3.scrum = { day: S.dayOf(o3), t: o3.t - HR, who: [0, 1, 3], sat: [0, 1], start: o3.t - (T.scrumMins + 1) * 60, leadAt: o3.t - HR, done: false };
    Q.scrumTick(o3); const heldSat = o3.scrum.done && JSON.stringify(o3.scrum.held) === '[0,1]';
    // after phase 1 the scrum holds the leader's review: the sleep lost under the lean-tos puts the cabins on the
    // board, ranked; moved by the CD, they stay where put (pinned) at the next day's scrum
    const o4 = S.createSim(5); o4.phase1 = { done: true, t: 0, day: 1 }; lot(o4); o4.goals = ['food3', 'pier', 'steps', 'showers'];
    for (const g of ['explore', 'pier', 'steps', 'buckets', 'showers']) o4.colony.proposed[g] = 0;
    for (let k = T.c.days; k >= 1; k--) o4.colony.days.push({ d: S.dayOf(o4) - k, walk: {}, home: 0, climb: 0, sleep: { shore: 10 / T.c.days, pond: 0 }, wet: 1, fish: 0, wash: 0, short: 0 });
    Q.holdScrum(o4, [0, 1]); const up = o4.goals.indexOf(G) === 1 && o4.colony.proposed[G] === o4.t && o4.events.some((e) => /goals board at the morning scrum/.test(e.text));
    BR.applyPlayerInput(o4, { type: 'goalMove', id: G, to: o4.goals.length - 1 }); o4.t += DAY; Q.holdScrum(o4, [0, 1]);
    const kept = o4.goals.indexOf(G) === o4.goals.length - 1 && o4.colony.pins[G] != null;
    check('the scrum: each there says the complaint they kept (2 told, the one away keeps it), the architect is asked about the cabins on the board and designs walls and beds, with windows and a ridge vent after hot nights; a later hot night adds them at a scrum the architect sits in, not at one without; held with those who sat in it; after phase 1 the review at the scrum puts the cabins on the board on the sleep the lean-tos lose, ranked, and a place the CD gives them is kept (pinned)',
      told && asked && met && far === null && plain && without === false && adjusted === true && heldSat && up && kept, JSON.stringify({ told, asked, met, far, plain, without, adjusted, heldSat, up, kept, goals: o4.goals, design: I && I.design }));
  }
  // "Talk when they next meet": the architect asked when near the leader, awake, the cabins on the board
  {
    const o = S.createSim(5), L = o.settlers[0], a = o.settlers[3]; o.goals.push(G);
    S.heardGripe(o, o.settlers[1], L, gr(o, 'wet', 'wet', 'leanto', 5));
    a.x = L.x + 50; a.z = L.z; S.social(o); const far = o.ideas[G].asked;
    a.x = L.x + 2; a.act = 'sleep'; S.social(o); const asleep = o.ideas[G].asked;
    a.act = 'idle'; S.social(o); const near = o.ideas[G].asked;
    const said = o.bubbles.some((x) => x.sid === a.id && /draw them up/.test(x.text));
    check('the architect asked when the leader next meets them (within ' + T.wishR + ' m, both awake): not far off, not asleep, then yes, and answers', far === null && asleep === null && near === o.t && said, JSON.stringify({ far, asleep, near, said }));
  }
  // calling it: from scrumFrom, the leader awake at the shore fire; the leadership who slept there; none after scrumEnd
  {
    const o = S.createSim(5), L = o.settlers[0], fire = o.lay.fire;
    const to = (h) => { o.t = Math.floor(o.t / DAY) * DAY + DAY + h * HR; };
    for (const q of o.settlers) { q.x = fire.x + 3; q.z = fire.z; q.act = 'idle'; }
    o.settlers[2].x = fire.x + T.scrumR + 30;
    to(T.scrumFrom - 0.2); Q.scrumTick(o); const early = o.scrum;
    to(T.scrumFrom + 0.1); L.act = 'sleep'; Q.scrumTick(o); const asleep = o.scrum;
    L.act = 'idle'; o.settlers[1].act = 'sleep'; Q.scrumTick(o); const S1 = o.scrum && { ...o.scrum, who: o.scrum.who.slice() };
    const callOk = S1 && S1.day === S.dayOf(o) && S1.who.join() === '0,1,3' && !S1.done;
    const fed = Q.scrumFor(o, o.settlers[3]); o.settlers[3].ateAt = o.t - 0.2 * HR; const ate = Q.scrumFor(o, o.settlers[3]);
    const away = Q.scrumFor(o, o.settlers[2]);
    to(T.scrumEnd + 0.1); o.scrum = null; Q.scrumTick(o); const late = o.scrum;
    check('the scrum is called from ' + T.scrumFrom + ':00 with the leader awake at the shore fire (not before, not while asleep), for the leadership who slept at the shore, asleep or not (' + (S1 && S1.who) + '), each coming once they have eaten; one away is not called; none after ' + T.scrumEnd,
      early === null && asleep === null && callOk && !fed && ate && !away && late && late.done && late.who.length === 0, JSON.stringify({ early, asleep, S1, fed, ate, away, late }));
  }
  // played: mornings on seeds 1-3 (days 2-11): held most days, at the fire, after breakfast, for 15 minutes.
  // Averaged over three seeds since E1 (2026-12-10): one seed's count is chaotic (seeds 1-16 held 3-10 of
  // 10 before and after E1's random streams, means 7.5 and 7.25), and seed 5 alone had passed on luck.
  {
    let held = 0, sat = 0, early = 0, len = [], ok = true;
    for (const seed of [1, 2, 3]) {
      const o = S.createSim(seed); let prevDay = 0;
      while (S.dayOf(o) < 12) {
        S.step(o);
        const h = hourOf(o), d = S.dayOf(o);
        for (const q of o.settlers) if (q.task && q.task.kind === 'scrum' && q.act === 'sit' && !(q.ateAt >= o.t - (h - 4) * HR) && h < T.scrumLatest) early++;
        const C = o.scrum;
        if (C && C.done && C.held && C.day === d && prevDay !== d && d >= 2) { prevDay = d; held++; sat += C.held.length; len.push((o.t - C.start) / 60); }
      }
      ok = ok && o.settlers.every((q) => Object.values(q.m).every(Number.isFinite));
    }
    const meanSat = sat / Math.max(1, held), lenOk = len.every((m) => Math.abs(m - T.scrumMins) <= 1);
    check('played, seeds 1-3 days 2-11: a scrum held on ' + (held / 3).toFixed(1) + ' of 10 mornings on average (at least 6) with ' + meanSat.toFixed(1) + ' of the 4 there, each ' + T.scrumMins + ' minutes, nobody sitting in it before breakfast, every number finite',
      held >= 18 && meanSat >= 2.5 && lenOk && early === 0 && ok, JSON.stringify({ held, meanSat, early }));
  }
  // the scrum before a job of their own that a need cut short, not before the CD's orders
  {
    const o = S.createSim(5), q = o.settlers[1];
    o.scrum = { day: S.dayOf(o), t: o.t, who: [1], sat: [], start: null, leadAt: null, done: false };
    q.ateAt = o.t; q.m.hunger = 90; q.m.thirst = 90; q.m.bladder = 90; q.m.bowel = 90; q.m.energy = 90; q.m.clean = 90; q.m.mood = 80;
    const job = BR.makeTask(o, q, 'gather'); job.i = 0; q.plan = [job]; BR.think(o, q); const mine = q.task.kind;
    q.plan = [{ id: 1, kind: 'gather', owner: 'player' }]; BR.think(o, q); const player = q.task.kind;
    // not with the buckets still in hand from a job a need cut short (it would drop them: soak, seed 1)
    const hold = BR.makeTask(o, q, 'gather'); q.plan = [hold]; q.carry = { buckets: [1] }; BR.think(o, q); const carrying = q.task.kind; q.carry = null;
    const T1 = BR.makeTask(o, q, 'scrum'), st = T1.steps[1];
    check('the scrum before a job of their own that a need cut short (' + mine + '), not before the CD\'s order (' + player + ') or with a load still in hand (' + carrying + '); its task sits at the fire until the scrum is over', mine === 'scrum' && player !== 'scrum' && carrying !== 'scrum' && T1.steps[0].do === 'go' && st.act === 'sit' && st.until === 'scrumOver' && st.start === 'scrumSit', JSON.stringify({ mine, player, st }));
  }
  // what the board and the problems say
  {
    const o = S.createSim(5), L = o.settlers[0]; o.goals.push(G);
    S.heardGripe(o, o.settlers[1], L, gr(o, 'wet', 'wet', 'leanto', 5)); S.heardGripe(o, o.settlers[2], L, gr(o, 'wet', 'wet', 'leanto', 15));
    const before = Q.ideaStatus(o, G);
    S.heardGripe(o, o.settlers[2], L, gr(o, 'night', 'hot', 'leanto', 5)); o.settlers[3].x = L.x + 1; o.settlers[3].z = L.z; o.settlers[3].act = 'idle'; Q.meetTrade(o, L);
    const after = Q.ideaStatus(o, G);
    const f = [Q.ideaFor('wet|wet|leanto'), Q.ideaFor('night|hot|leanto'), Q.ideaFor('wet|wet|camp')];
    check('the board says the cabins\' complaints and who designs them ("' + before + '"; "' + after + '"); a problem names what it votes for', before === '2 complaints at the scrum · to ask Ines' && after === '2 complaints at the scrum · designed by Ines, windows and a ridge vent' && f[0].use === 'for' && f[1].use === 'vents' && f[2] === null, JSON.stringify({ before, after, f }));
  }
  // saves: the ideas and the scrum go with a save and play on the same; bad ones refused; a save from before plays on
  {
    const o = S.createSim(5); S.runFor(o, 2 * DAY + 7.5 * HR);
    S.heardGripe(o, o.settlers[1], o.settlers[0], gr(o, 'wet', 'wet', 'leanto', 5));
    const r = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, 6 * HR); S.runFor(r, 6 * HR);
    const same = S.simHash(o) === S.simHash(r) && !!o.scrum;
    const snap = () => JSON.parse(JSON.stringify(S.snapshot(o)));
    const refused = (f) => { const x = snap(); f(x); try { S.validateSnap(x); return false; } catch { return true; } };
    const bad = [
      refused((x) => { x.ideas = { attic: { votes: [] } }; }),
      refused((x) => { x.ideas[G].votes.push({ t: 0, sid: 1, w: -1, use: 'for' }); }),
      refused((x) => { x.ideas[G].votes.push({ t: 0, sid: 1, w: 1, use: 'maybe' }); }),
      refused((x) => { x.ideas[G].design = { walls: true, beds: 'yes', vents: false }; }),
      refused((x) => { x.ideas[G].asked = 'soon'; }),
      refused((x) => { x.scrum = { day: 2, t: 0, who: [1.5], sat: [], start: null, done: false }; }),
      refused((x) => { x.scrum = { day: 2, t: 0, who: [], sat: [], start: null, done: 'no' }; }),
      refused((x) => { x.settlers[1].met = 'today'; }),
      refused((x) => { x.gripes.push({ t: 0, sid: 1, k: 'wet', side: 'wet', at: 'leanto', deg: 1, lost: -2 }); }),
      refused((x) => { x.settlers[1].sleep = { place: 'leanto', lost: NaN }; }),
      refused((x) => { x.settlers[1].night = { t: 0, cold: 0, hot: 0, deg: 0, side: null, lost: -1 }; }),
    ];
    const old = snap(); delete old.ideas; delete old.scrum; for (const q of old.settlers) { delete q.met; if (q.sleep) delete q.sleep.lost; }
    const r2 = S.restore(old); S.runFor(r2, DAY);
    const oldOk = r2.ideas && typeof r2.ideas === 'object' && r2.settlers.every((q) => Object.values(q.m).every(Number.isFinite)) && !!r2.scrum;
    check('saves: the ideas, the votes and the scrum go with a save and it plays on the same; bad ones refused (' + bad.filter(Boolean).length + ' of ' + bad.length + '); a save from before plays on and calls its scrum', same && bad.every(Boolean) && oldOk, JSON.stringify({ same, bad, oldOk }));
  }
});

/* ---------------- the colony brain: statistics and projects (E3a, ADR 0002) ---------------- */
// colony.js: the leader's statistics (a record a day), the projects each scored in settler-hours a week they would
// win back, the review that proposes them past TUNE.c.propose and ranks the board by them, and the CD's pins.
section('colony', async () => {
  const S = await simAshore(), CO = await import('../src/colony.js'), BR = await import('../src/brain.js'), D = await import('../src/data.js'), PA = await import('../src/patches.js');
  const T = D.TUNE, DAY = 86400, HR = 3600, p1 = { done: true, t: 0, day: 1 };
  const rec = (d, f = {}) => ({ d, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: 0 }, wet: 0, fish: 0, wash: 0, short: 0, ...f });
  const built = (o, type, goal = type, k) => { const B = D.BUILDINGS[type], q = o.lay.slots[type] || o.lay.fire; o.sites.push({ id: o.nextId++, type, goal, ...(k != null ? { cabin: k } : {}), x: q.x, z: q.z, yaw: 0, need: {}, have: {}, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); };
  // a camp after phase 1 at noon on day 3: its fire and tool bench built, nothing on the board, no tools
  const camp = (seed = 1) => {
    const o = S.createSim(seed); o.goals = []; o.phase1 = { ...p1 }; o.t = 3 * DAY + 12 * HR;
    for (const k in o.tools) delete o.tools[k];
    built(o, 'campfire'); built(o, 'toolbench');
    return o;
  };
  // where a leg begins and ends: the camp, the pond, a fruit patch, or nowhere named
  {
    const o = camp(), P = o.isl.pond, rp = PA.patchesOf(o.isl, o.nav).find((q) => q.kind === 'raspberry');
    const at = [CO.placeAt(o, o.lay.fire), CO.placeAt(o, { x: P.x + P.r, z: P.z }), CO.placeAt(o, rp), CO.placeAt(o, { x: (o.lay.fire.x + rp.x) / 2, z: (o.lay.fire.z + rp.z) / 2 })];
    check('the leader\'s places: the camp by its fire, the pond by its edge, a fruit patch by its kind, the ground between them none', at.join() === 'camp,pond,raspberry,', JSON.stringify(at));
  }
  // the statistics: a leg between two named places is walking on that route; one ending at camp to sleep from by
  // the pond is a walk home; a night slept rough is sleep lost; a fish from the shore and a wash their hours
  {
    const o = camp(), v = o.settlers[1], P = o.isl.pond, near = { x: P.x + P.r + T.c.poiR + 20, z: P.z }, pond = { x: P.x + P.r, z: P.z };   // near: by the pond, not at it
    const leg = (a, b, h, kind) => { v.x = b.x; v.z = b.z; CO.noteLeg(o, v, { w0: [a.x, a.z], wt: h * HR }, { kind }); };
    leg(o.lay.fire, pond, 3, 'fetch'); leg(pond, o.lay.fire, 2, 'fetch'); leg(near, o.lay.fire, 4, 'sleep'); leg(near, o.lay.fire, 1, 'gather'); leg(o.lay.fire, o.lay.fire, 1, 'idle');
    const fish = { kind: 'fish', started: o.t - 2 * HR, steps: [{ do: 'go' }, { do: 'work' }] }, deep = { kind: 'fish', started: o.t - 2 * HR, steps: [{ do: 'go', deep: true }] }, wash = { kind: 'bathe', started: o.t - 0.5 * HR, steps: [] };
    CO.noteTask(o, v, fish); CO.noteTask(o, v, deep); CO.noteTask(o, v, wash);
    const R = o.colony.days.find((q) => q.d === S.dayOf(o));
    check('the leader\'s statistics, a record a day: walking between the camp and the pond (both ways one route, 5 h), a walk home to sleep from by the pond (4 h; one to work is not), fishing from the shore (2 h; off the pier is not) and washing (0.5 h)',
      R && R.walk['camp|pond'] === 5 && R.home === 4 && R.fish === 2 && R.wash === 0.5 && Object.keys(R.walk).length === 1, JSON.stringify(R));
    // a week: the completed days only, the last TUNE.c.days, scaled to a week while there are fewer
    const w = camp(), d = S.dayOf(w);
    w.colony.days = [rec(d - 9, { fish: 50 }), rec(d - 2, { fish: 2 }), rec(d - 1, { fish: 4 }), rec(d, { fish: 30 })];
    const wk = CO.weekly(w, (q) => q.fish);
    check('…a week of it: the completed days in the last ' + T.c.days + ' (not today\'s, nor one older), scaled to a week (' + wk + ' h)', Math.abs(wk - 6 * T.c.days / 2) < 1e-9, wk);
    // kept: TUNE.c.days + 1 records at most
    const k = camp(); for (let i = 0; i < 20; i++) { k.t += DAY; CO.noteShort(k); }
    check('…and no more than ' + (T.c.days + 1) + ' days of records kept', k.colony.days.length === T.c.days + 1 && k.colony.days.at(-1).d === S.dayOf(k));
  }
  // what each project needs before the leader thinks of it at all (its `can`, and `ready` where it plans a route)
  {
    const C = CO.PROJECT_OF, rows = [];
    const t = (o, k) => { o.tools[k] = { cond: 100, by: null }; return o; };
    const pond = (o) => { o.discovered.pond = { by: 0, t: 0 }; return o; };
    const bk = (o, n) => { for (let i = 0; i < n; i++) o.buckets.push({ id: o.nextId++, water: 0, x: null, z: null }); return o; };
    const ok = (g, yes, no, why) => { const P = C[g], a = yes(), b = no(); const y = P.can(a) && (!P.ready || P.ready(a)), n = P.can(b) && (!P.ready || P.ready(b)); if (!y || n) rows.push(g + ' (' + why + ')' + (y ? '' : ': not when it should') + (n ? ': when it should not' : '')); };
    ok('explore', () => t(camp(), 'sledge'), () => camp(), 'the crate\'s sledgehammer');
    ok('steps', () => pond(camp()), () => camp(), 'the pond seen');
    ok('pier', () => t(camp(), 'sledge'), () => { const o = t(camp(), 'sledge'); o.sites = o.sites.filter((x) => x.type !== 'toolbench'); return o; }, 'the sledgehammer and the tool bench');
    ok('buckets', () => t(pond(camp()), 'planer'), () => pond(camp()), 'the pond, the bench and the planer');
    ok('pondcamp', () => bk(pond(camp()), 2), () => bk(pond(camp()), 1), 'the pond and the first pair of buckets');
    ok('showers', () => { const o = camp(); built(o, 'pondfire', 'pondcamp'); return o; }, () => camp(), 'the pond fire');
    ok('pondcabin', () => { const o = camp(); built(o, 'pondfire', 'pondcamp'); return o; }, () => camp(), 'the pond fire');
    ok('pondcabin2', () => { const o = camp(); built(o, 'pondfire', 'pondcamp'); built(o, 'pondcabin', 'pondcabin', 0); return o; }, () => { const o = camp(); built(o, 'pondfire', 'pondcamp'); return o; }, 'the first cabin built');
    ok('shorecabins', () => camp(), () => { const o = camp(); o.phase1 = null; return o; }, 'phase 1 done');
    ok('shorecabins2', () => { const o = camp(); built(o, 'shorecabin', 'shorecabins', 0); return o; }, () => camp(), 'the first shore cabin built');
    ok('path-raspberry', () => { const o = t(camp(), 'tiller'); o.known.raspberry = 1; return o; }, () => { const o = camp(); o.known.raspberry = 1; return o; }, 'the tiller and the place known');
    check('each project waits for what it takes (' + Object.keys(C).length + ' projects): the sledgehammer to explore, the pond seen for the steps, the bench for the pier, the planer for buckets, the first pair for the camp by the pond, its fire for the stalls and a cabin, a cabin built for the next, phase 1 for a shore cabin, the tiller for a path', rows.length === 0, rows.join('; '));
  }
  // the review: proposed at TUNE.c.propose hours a week, said, once; the CD's own counted as proposed
  {
    const fished = (h) => { const o = camp(); o.tools.sledge = { cond: 100, by: null }; for (const g of ['explore', 'shorecabins']) o.colony.proposed[g] = 0; for (let k = T.c.days; k >= 1; k--) o.colony.days.push(rec(S.dayOf(o) - k, { fish: h / T.c.days })); CO.review(o); return o; };
    const need = T.c.propose / (1 - 1 / T.pierFish), at = fished(need + 0.5), under = fished(need - 0.5);
    const said = at.bubbles.some((b) => /build a pier/.test(b.text)) && at.events.some((e) => /on the goals board \([\d.]+ h a week: [\d.]+ h fishing from the shore/.test(e.text));
    check('the review proposes a project once its hours a week reach ' + T.c.propose + ' (a pier at ' + need.toFixed(1) + ' h of fishing from the shore a week), with the leader\'s reason and the hours behind it; not under them',
      at.goals.includes('pier') && at.colony.proposed.pier === at.t && said && !under.goals.includes('pier') && under.colony.proposed.pier == null, JSON.stringify({ at: at.goals, h: at.colony.scores.pier, under: under.colony.scores.pier }));
    at.goals = []; CO.review(at); const off = !at.goals.includes('pier');
    const added = camp(); BR.applyPlayerInput(added, { type: 'goalAdd', id: 'steps' }); BR.applyPlayerInput(added, { type: 'goalRemove', id: 'steps' }); added.discovered.pond = { by: 0, t: 0 }; CO.review(added);
    check('…once: taken off the board it stays off, and a project the CD put up and took down is not proposed again', off && !added.goals.includes('steps') && added.colony.proposed.steps != null, JSON.stringify(added.goals));
  }
  // the ranking: the unfinished projects by their hours, in the places projects hold; anything else where it is
  {
    const o = camp(); o.goals = ['food3', 'pier', 'leanto2', 'steps', 'showers', 'path-pond'];
    o.colony.scores = { pier: { h: 2, why: '' }, steps: { h: 9, why: '' }, showers: { h: 5, why: '' }, 'path-pond': { h: 5, why: '' } };
    const moved = CO.rankBoard(o), first = o.goals.join(' ');
    const again = CO.rankBoard(o);
    check('the board ranked by need: the projects by their hours a week in the places projects hold (a tie keeps its order), anything else left where it is (' + first + ')',
      moved && !again && first === 'food3 steps leanto2 showers path-pond pier', first);
    // pinned by the CD's move, kept where put until unpinned
    BR.applyPlayerInput(o, { type: 'goalMove', id: 'pier', to: 1 }); const pinned = o.colony.pins.pier === o.t;
    CO.rankBoard(o); const kept = o.goals.join(' ');
    BR.applyPlayerInput(o, { type: 'goalUnpin', id: 'pier' }); CO.rankBoard(o); const back = o.goals.join(' ');
    check('…a project the CD moves is pinned there and the ranking passes it by (' + kept + '); unpinned, it is ranked again in the places projects now hold (' + back + ')',
      pinned && kept === 'food3 pier steps leanto2 showers path-pond' && back === 'food3 steps showers leanto2 path-pond pier' && o.colony.pins.pier == null, JSON.stringify({ kept, back }));
    // a begun build passed by a higher one: its site kept with its work, worked after the higher one's
    const b = camp(); built(b, 'pondfire', 'pondcamp'); b.goals = ['showers'];
    BR.leaderTick(b); const x = b.sites.find((q) => q.type === 'showers'); x.prog = 3;
    b.goals.push('pondcabin'); b.colony.scores = { showers: { h: 5, why: '' }, pondcabin: { h: 12, why: '' } }; CO.rankBoard(b); BR.leaderTick(b);
    const act = BR.activeSites(b, true).map((q) => q.type);
    check('…and a build begun but passed by a higher project keeps its site and its work, and is worked after the higher one (' + act.join(', ') + ')', b.goals.join() === 'pondcabin,showers' && b.sites.includes(x) && x.prog === 3 && act[0] === 'pondcabin' && act.includes('showers'), JSON.stringify({ goals: b.goals, act }));
    // …and the stack's one plank goes to it, a plank short of done, not to the higher cabin that will not use a
    // plank until its hundred logs are up (the showers sat at 98% for weeks on three soaks before this)
    const PR = await import('../src/pier.js'), cab = b.sites.find((q) => q.type === 'pondcabin');
    x.have = {}; for (const q of PR.partsOf(x)) for (const [k, m] of S.partNeeds(q)) x.have[k] = (x.have[k] || 0) + m;
    x.have.plank -= 1; cab.have = {}; b.stock = { plank: 1 };
    b.food = [{ kind: 'meal', n: S.foodTarget(b), exp: b.t + 30 * DAY }]; b.pathsHeld = false;   // fed, so the fed builds are worked
    const g = b.settlers.find((q) => q.role === 'gatherer'), D1 = BR.makeTask(b, g, 'deliver');
    check('…and what the stack has goes first to a site whose next part it is (the showers\' last plank), not to a higher one that would keep it for later', !!cab && S.wanted(x).join() === 'plank' && !!D1 && D1.site === x.id, JSON.stringify({ wantedX: S.wanted(x), cab: !!cab, site: D1 && D1.site, x: x.id, cabId: cab && cab.id }));
  }
  // a shore cabin's hours: the sleep lost under the lean-tos, and its reason names the nights rained on (a week of them)
  {
    const o = camp(), d0 = S.dayOf(o); o.colony.days = [rec(d0 - 2, { sleep: { shore: 3, pond: 0 }, wet: 1 }), rec(d0 - 1, { sleep: { shore: 2, pond: 0 }, wet: 1 })];
    const v = CO.PROJECT_OF.shorecabins.score(o);
    o.colony.days.forEach((R) => { R.wet = 0; }); const dry = CO.PROJECT_OF.shorecabins.score(o);
    check('a shore cabin is worth the sleep lost under the lean-tos a week (17.5 h), its reason naming the nights rained on (7 a week) and not when none were', Math.abs(v.h - 17.5) < 1e-9 && /17\.5 h of sleep lost under the lean-tos, 7 nights rained on/.test(v.why) && !/rained/.test(dry.why), JSON.stringify({ v, dry }));
  }
  // when: once a day after phase 1, at the morning scrum or alone at TUNE.c.reviewAt; never before phase 1
  {
    const o = camp(); o.t = 4 * DAY + (T.c.reviewAt - 1) * HR; BR.leaderTick(o); const early = o.colony.review;
    o.t += 2 * HR; BR.leaderTick(o); const at = o.colony.review;
    o.goals = []; o.tools.sledge = { cond: 100, by: null }; BR.leaderTick(o); const twice = o.goals.includes('explore');
    const n = camp(); n.phase1 = null; n.tools.sledge = { cond: 100, by: null }; n.t = 4 * DAY + 15 * HR; BR.leaderTick(n);
    check('the review: once a day after phase 1, at ' + T.c.reviewAt + ':00 when no scrum held it (not before, not twice a day); never before phase 1', early !== S.dayOf(o) && at === S.dayOf(o) && !twice && n.colony.review === 0 && !n.goals.includes('explore'), JSON.stringify({ early, at, twice, n: n.colony.review }));
  }
  // the board's text: the hours and the reason
  {
    const o = camp(); o.colony.scores.pier = { h: 7.5, why: '20 h fishing from the shore, where the fish are smaller' };
    check('the board\'s line for a project: its hours a week and why', CO.projectLine(o, 'pier') === '7.5 h a week: 20 h fishing from the shore, where the fish are smaller' && CO.projectLine(o, 'steps') === '', CO.projectLine(o, 'pier'));
  }
  // saves: the statistics, the proposals, the pins and the scores go with a save and play on the same; bad ones
  // refused; a save from before keeps the projects on its board (and those the CD took off) off the leader's list
  {
    const o = S.createSim(2); S.runFor(o, 2 * DAY); o.phase1 = { ...p1 }; o.colony.pins.steps = o.t;
    // measures taken on the walking map of an earlier day (paths and buildings change it): kept, not measured again
    o.colony.measure = { steps: 0.123, pond: 9.87 };
    const r = S.restore(JSON.parse(JSON.stringify(S.snapshot(o))));
    S.runFor(o, DAY); S.runFor(r, DAY);
    const same = S.simHash(o) === S.simHash(r) && JSON.stringify(o.colony) === JSON.stringify(r.colony) && o.colony.days.length > 0 && CO.stepsSave(r) === 0.123 && r.colony.measure.pond === 9.87;
    const snap = () => JSON.parse(JSON.stringify(S.snapshot(o)));
    const refused = (f) => { const x = snap(); f(x); try { S.validateSnap(x); return false; } catch { return true; } };
    const bad = [
      refused((x) => { x.colony = 'brain'; }),
      refused((x) => { x.colony.days = {}; }),
      refused((x) => { x.colony.days[0].fish = -1; }),
      refused((x) => { x.colony.days[0].walk['camp|pond'] = NaN; }),
      refused((x) => { x.colony.days[0].d = 1.5; }),
      refused((x) => { x.colony.pins = { attic: 3 }; }),
      refused((x) => { x.colony.proposed.pier = 'soon'; }),
      refused((x) => { x.colony.scores.pier = { h: -2, why: 'x' }; }),
      refused((x) => { x.colony.review = -1; }),
      refused((x) => { x.colony.measure = { steps: -0.5 }; }),
    ];
    const old = snap(); delete old.colony; old.goals = old.goals.concat(['pier']); old.pierOffered = 5; old.showersOffered = 7;
    const q = S.restore(old);
    // what was on the board or offered counts as proposed, and nothing else does (which projects the leader had put up
    // in the day before the save moves with how the day went: E3b's board put up the steps and the shore cabins)
    const P = q.colony.proposed, offered = ['pier', 'showers'];
    const oldOk = P.pier === 0 && P.showers === 0 && Object.keys(P).every((g) => P[g] === 0 && (old.goals.includes(g) || offered.includes(g) || S.goalDone(q, g))) && Object.keys(CO.PROJECT_OF).some((g) => !(g in P)) && q.colony.days.length === 0;
    check('saves: the leader\'s statistics, proposals, pins and scores go with a save and it plays on the same; bad ones refused (' + bad.filter(Boolean).length + ' of ' + bad.length + '); a save from before E3a counts what was on its board or offered as proposed', same && bad.every(Boolean) && oldOk, JSON.stringify({ same, bad, oldOk, proposed: q.colony.proposed }));
  }
});

/* ---------------- foundations (E1 of the course correction, ADR 0002) ---------------- */
section('foundations', async () => {
  const S = await simAshore(), B = await import('../src/bus.js'), { keyedDraw } = await import('../src/rng.js');
  const DAY = 86400;
  // one stream per system and actor: a draw by one never moves another's
  {
    const a = S.createSim(7), b = S.createSim(7);
    for (let i = 0; i < 50; i++) S.rnd(b, 'life/0').next();          // settler 0 has a busy day in b
    S.rnd(b, 'fish/2').next(); S.rnd(b, 'settlers').next();
    const seqA = Array.from({ length: 20 }, () => S.rnd(a, 'life/1').next()), seqB = Array.from({ length: 20 }, () => S.rnd(b, 'life/1').next());
    const distinct = new Set(['life/0', 'life/1', 'learn/1', 'fish/1', 'trap/9'].map((n) => S.rnd(S.createSim(7), n).next())).size === 5;
    const other = S.rnd(S.createSim(8), 'life/1').next() !== S.createSim(7) && S.rnd(S.createSim(8), 'life/1').next() !== S.rnd(S.createSim(7), 'life/1').next();
    check('streams: settler 1\'s accident draws are the same whatever settler 0, the fishers and the landing drew first; each name its own stream; another seed other draws', seqA.join() === seqB.join() && distinct && other, JSON.stringify({ distinct, other }));
  }
  // a keyed draw: a fact about a thing, the same in any order, kept nowhere
  {
    const o = S.createSim(7), x1 = S.keyed(o, 'fell/12'), y = S.keyed(o, 'fell/13'), x2 = S.keyed(o, 'fell/12');
    const saved = JSON.stringify(S.snapshot(o).R);
    check('keyed draws: which way tree 12 falls is the same asked twice or after another tree, differs from tree 13, is the seed\'s alone (' + x1.toFixed(4) + ') and adds nothing to the save', x1 === x2 && x1 !== y && x1 === keyedDraw(7, 'fell/12') && x1 !== keyedDraw(8, 'fell/12') && !/fell/.test(saved), saved.length + ' chars of streams');
  }
  // in play: the streams a game made are in its save, under their names, and nothing else draws
  {
    const o = S.createSim(3); S.runFor(o, 3 * DAY);
    const names = Object.keys(S.snapshot(o).R), okNames = names.every((n) => /^(settlers|(life|learn|fish|decide)\/\d+|trap\/\d+)$/.test(n));
    check('in play: three days on seed 3 made ' + names.length + ' streams, each a system and an actor (' + names.slice(0, 6).join(', ') + '...)', okNames && names.includes('settlers') && names.some((n) => n.startsWith('life/')), names.join(' '));
  }
  // the bus: a line reaches the log, the settler's own log and, if notable, the chronicle; a bubble only the bubbles
  {
    const o = S.createSim(4), s = o.settlers[2], e0 = o.events.length, c0 = o.chronicle.length, b0 = o.bubbles.length, l0 = s.log.length;
    S.event(o, s, 'built', 'A test hut finished.');
    const built = o.events.length === e0 + 1 && o.chronicle.length === c0 + 1 && s.log.length === l0 + 1 && o.chronicle[c0].sid === s.id && o.chronicle[c0].t === o.t;
    S.event(o, s, 'fish', s.name + ' caught a test fish.');
    const fish = o.events.length === e0 + 2 && o.chronicle.length === c0 + 1;
    S.say(o, s, 'Testing.', 'learn');
    const bub = o.bubbles.length === b0 + 1 && o.bubbles[b0].kind === 'learn' && o.events.length === e0 + 2 && o.chronicle.length === c0 + 1;
    const seen = []; B.listen('e1-probe', (sim, m) => { seen.push(m.text); return 42; });
    const out = B.emit(o, { type: 'e1-probe', sid: null, text: 'probe' });
    check('the bus: a building finished goes to the log, the settler\'s log and the chronicle; a fish to the log only; a bubble to the bubbles only; a listener added hears its type and answers', built && fish && bub && out === 42 && seen.join() === 'probe', JSON.stringify({ built, fish, bub, out }));
  }
  // the chronicle in play keeps only notable lines, and keeps them past the log's 400
  {
    const o = S.createSim(2); S.runFor(o, 6 * DAY);
    const types = new Set(o.chronicle.map((e) => e.type)), notable = [...types].every((t) => B.CHRONICLE.has(t));
    check('the chronicle: six days on seed 2 kept ' + o.chronicle.length + ' notable lines (' + [...types].join(', ') + '), all of chronicle types, in time order, with buildings finished among them', notable && types.has('built') && o.chronicle.every((e, i, a) => !i || e.t >= a[i - 1].t), [...types].join(' '));
  }
  // nudges: recorded with the tick and who sent them, told in the chronicle, and a save replays from its seed and nudges
  {
    const live = S.createSim(9), R = (await import('../src/rng.js')).makeRng(77);
    for (let h = 0; h < 72; h++) {
      S.runFor(live, 3600);
      if (h % 9 === 4) { const s = live.settlers[R.int(0, 3)]; if (s.plan.length > 1) S.nudge(live, { type: 'reorder', sid: s.id, from: s.plan.length - 1, to: 0 }); else S.nudge(live, { type: 'goalMove', id: R.pick(live.goals), to: R.int(0, 5) }); }
    }
    const rec = live.nudges.every((r) => Number.isInteger(r.tick) && r.by === 'player'), told = live.chronicle.filter((e) => e.type === 'nudge').length === live.nudges.length;
    const snap = JSON.parse(JSON.stringify(S.snapshot(live)));
    const again = S.replay(snap.seed, snap.nudges, snap.tick, { islandV: snap.islandV, ashore: true });
    // a restored game nudged again replays too
    const back = S.restore(snap); S.nudge(back, { type: 'goalMove', id: back.goals[3], to: 0 }); S.runFor(back, 5 * 3600);
    const snap2 = JSON.parse(JSON.stringify(S.snapshot(back))), again2 = S.replay(snap2.seed, snap2.nudges, snap2.tick, { ashore: true });
    check('nudges: ' + live.nudges.length + ' nudges recorded with their tick and sender and told in the chronicle; the save replays from its seed and nudges to the same state, and so does the restored game nudged once more',
      live.nudges.length >= 6 && rec && told && S.simHash(again) === S.simHash(live) && S.simHash(again2) === S.simHash(back), JSON.stringify({ n: live.nudges.length, rec, told }));
  }
  // saves from before E1: five shared streams and "inputs"; they load, the nudges kept, and bad ones are refused
  {
    const o = S.createSim(6); S.nudge(o, { type: 'goalMove', id: o.goals[2], to: 0 }); S.runFor(o, DAY);
    const old = JSON.parse(JSON.stringify(S.snapshot(o)));
    old.inputs = old.nudges.map(({ by, ...r }) => r); delete old.nudges; delete old.chronicle;
    old.R = { life: [1, 2, 3, 4], work: [5, 6, 7, 8], learn: [1, 1, 1, 1], food: [2, 2, 2, 2], social: [3, 3, 3, 3] };
    const r = S.restore(old); S.runFor(r, DAY);
    const loaded = r.nudges.length === 1 && r.nudges[0].by === 'player' && Array.isArray(r.chronicle) && !('inputs' in S.snapshot(r)) && !Object.keys(r.R).some((k) => ['life', 'work', 'learn', 'food', 'social'].includes(k)) && r.settlers.every((q) => Object.values(q.m).every(Number.isFinite));
    const refuse = (f) => { const x = JSON.parse(JSON.stringify(S.snapshot(o))); f(x); try { S.validateSnap(x); return false; } catch (e) { return true; } };
    const bad = [refuse((x) => { x.nudges = 'no'; }), refuse((x) => { x.nudges = [{ type: 'goalMove' }]; }), refuse((x) => { x.chronicle = [{ t: 'x' }]; }), refuse((x) => { x.R['life/0'] = [1, 2]; }), refuse((x) => { x.R = []; })];
    check('saves from before E1: inputs become nudges, the five shared streams are dropped, a chronicle starts, and it plays on; bad nudges, chronicle and streams refused (' + bad.filter(Boolean).length + ' of ' + bad.length + ')', loaded && bad.every(Boolean), JSON.stringify({ loaded, bad }));
  }
});

/* ---------------- jobs (E3b: the job board, ADR 0002) ---------------- */
section('jobs', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), U = await import('../src/utility.js');
  const CO = await import('../src/colony.js'), J = D.TUNE.j, T = D.TUNE;
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  // a camp with its fire and tool bench up, every tool, food in store, the cask full, everyone's needs met
  const camp = (seed) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (const k of D.CRATE_TOOLS) o.tools[k] = { cond: 100, by: null };
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 30 * 86400 });
    o.t = Math.floor(o.t / 86400) * 86400 + 9 * 3600; o.water = T.caskL;
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    return o;
  };
  const optOf = (o, s, key) => U.scoreOptions(o, s, { crit: [], jobs: BR.jobBoard(o, s), noise: false, only: 'work' }).find((x) => x.job.key === key);
  // fit: the attribute each job wants, 1 + fitPer a point over fitMid, inside the CD's 0.7-1.3
  {
    const o = camp(1), s = o.settlers[0], a0 = { ...s.attrs }, got = {};
    for (const v of [3, 13, 17, 30]) { s.attrs.STR = v; got[v] = U.fitOf(s, 'chop'); }
    s.attrs = a0; s.attrs.INT = 19; const plank = U.fitOf(s, 'planks'); s.attrs.DEX = 7; const rope = U.fitOf(s, 'rope'); s.attrs = a0;
    const every = Object.keys(BR.JOB_ATTR).every((k) => { const f = U.fitOf(s, k); return f >= J.fitMin && f <= J.fitMax; });
    check('fit: chopping follows STR (' + Object.entries(got).map(([v, f]) => v + ' -> ' + f.toFixed(2)).join(', ') + '), planks INT, rope DEX, all within ' + J.fitMin + '-' + J.fitMax,
      near(got[13], 1, 1e-9) && near(got[17], 1 + 4 * J.fitPer, 1e-9) && got[3] === J.fitMin && got[30] === J.fitMax && near(plank, 1 + 6 * J.fitPer, 1e-9) && near(rope, 1 - 6 * J.fitPer, 1e-9) && every, JSON.stringify({ got, plank, rope }));
  }
  // roles are a soft bonus: anyone may take any job, and a role's own kind of work scores TUNE.j.role more
  {
    const o = camp(2), gat = o.settlers.find((q) => q.role === 'gatherer'), arch = o.settlers.find((q) => q.role === 'architect');
    arch.attrs = { ...gat.attrs }; arch.x = gat.x; arch.z = gat.z;
    const kinds = (q) => BR.jobBoard(o, q).map((j) => j.key).sort().join();
    const cg = optOf(o, gat, 'chop'), ca = optOf(o, arch, 'chop');
    check('roles are a soft bonus (the CD, 2026-12-11): with the same attributes, the gatherer and the architect see the same jobs, and the gatherer\'s chopping scores x' + J.role + ' the architect\'s',
      kinds(gat) === kinds(arch) && cg && ca && near(cg.score / ca.score, J.role, 1e-9) && cg.parts.role === J.role && ca.parts.role === 1, JSON.stringify({ g: kinds(gat), a: kinds(arch), cg: cg && cg.score, ca: ca && ca.score }));
  }
  // need x fit x role x met: a hungry settler's jobs score less (looks after themselves first), by TUNE.j.metK at most;
  // and the need is squashed, so a 40 h job is not ten times a 4 h one
  {
    const o = camp(3), s = o.settlers[1], full = optOf(o, s, 'forage');
    s.m.hunger = 20; const hungry = optOf(o, s, 'forage'), met = U.metOf(s); s.m.hunger = 0; const starving = U.metOf(s); s.m.hunger = 100;
    const j40 = U.jobOption(o, s, { key: 'x', kind: 'tidy', h: 40 }, 1), j4 = U.jobOption(o, s, { key: 'x', kind: 'tidy', h: 4 }, 1);
    const r = j40.score / j4.score, want = (40 / (40 + J.half)) / (4 / (4 + J.half));
    check('a job scores need x fit x role x needs met: hungry (20%) the same job scores x' + met.toFixed(2) + ', never under x' + (1 - J.metK) + '; a 40 h job is x' + r.toFixed(2) + ' a 4 h one, not x10',
      full && hungry && near(hungry.score / full.score, met, 1e-9) && met < 1 && starving >= 1 - J.metK - 1e-9 && near(r, want, 1e-9) && near(full.score, J.job * full.parts.need * full.parts.fit * full.parts.role, 1e-9),
      JSON.stringify({ full: full && full.score, hungry: hungry && hungry.score, met, starving, r }));
  }
  // the goals' hours: a project at its own (the review's), phase 1's builds in their order, a pin over what is under it
  {
    const o = camp(4);
    o.goals = ['leanto', 'storage', 'pier', 'latrine'];
    o.colony.scores.pier = { h: 7.5, why: 'test' };
    const H0 = BR.goalHours(o);
    o.colony.pins.latrine = o.t; const H1 = BR.goalHours(o);
    check('a goal\'s hours: a project at its own (' + H0.pier + '), the camp\'s builds ' + J.camp + ' then x' + J.campStep + ' each (' + [H0.leanto, H0.storage, H0.latrine].map((v) => +v.toFixed(2)).join(', ') + '); pinned, a build is wanted at least x' + J.pin + ' the most needed under it, and at least the camp\'s first',
      H0.pier === 7.5 && near(H0.leanto, J.camp, 1e-9) && near(H0.storage, J.camp * J.campStep, 1e-9) && near(H0.latrine, J.camp * J.campStep ** 2, 1e-9) && H1.latrine >= J.camp && H1.pier === 7.5 && H1.leanto === H0.leanto,
      JSON.stringify({ H0, H1 }));
    o.colony.pins.pier = o.t; o.goals = ['pier', 'storage']; delete o.colony.pins.latrine; const H2 = BR.goalHours(o);
    check('…and a pinned project comes before everything under it on the board (x' + J.pin + ' the most needed)', near(H2.pier, Math.max(J.camp, H2.storage * J.pin), 1e-9) && H2.pier > H2.storage, JSON.stringify(H2));
  }
  // crowding: a build already worked by someone is worth less to the next (TUNE.j.crowd each)
  {
    const o = camp(5); o.goals = ['leanto']; BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'leanto'); x.have = { ...x.need };
    const [a, b] = o.settlers.filter((q) => q.role !== 'leader');
    const solo = BR.jobBoard(o, b).find((j) => j.key === 'build:' + x.id);
    a.task = BR.makeTask(o, a, 'build', { site: x.id });
    const two = BR.jobBoard(o, b).find((j) => j.key === 'build:' + x.id);
    check('crowding: with one already building the lean-to, it is on the next settler\'s board at x' + J.crowd + ' its hours (' + (solo && solo.h) + ' -> ' + (two && two.h) + ')',
      solo && two && a.task && a.task.site === x.id && near(two.h, Math.round(solo.h * J.crowd * 10) / 10, 0.051), JSON.stringify({ solo, two, a: a.task && a.task.kind }));
  }
  // planks are a job at the waiting project's hours (the CD's answer 4)
  {
    const o = camp(3); o.goals = ['showers']; CO.propose(o, 'showers'); o.colony.scores.showers = { h: 13.5, why: 'test' };
    o.sites = o.sites.filter((q) => q.type !== 'showers'); BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'showers');
    let pk = null;
    if (x) { x.have = { ...x.need }; delete x.have.plank; o.stock.L4 = 3; pk = BR.jobBoard(o, o.settlers.find((q) => q.role === 'architect')).find((j) => j.kind === 'planks'); }
    check('planks: a project waiting on planks puts the planks job on the board at its own hours (13.5)', !!x && pk && pk.h === 13.5 && pk.goal === 'showers', JSON.stringify({ site: !!x, pk }));
  }
  // the stalls' own pair of buckets: once the stalls are built and want them, the buckets project is worth the
  // washing they would save, not the leader's flat few hours (two of six soaks never made the pair at those)
  {
    const o = camp(2), B = D.BUILDINGS.showers, q = o.lay.showers;
    o.sites.push({ id: o.nextId++, type: 'showers', goal: 'showers', x: q.x, z: q.z, yaw: 0, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 });
    o.colony.days = [{ d: S.dayOf(o) - 1, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: 0 }, wet: 0, fish: 0, wash: 4, short: 0 }];
    const before = CO.PROJECT_OF.buckets.score(o).h;
    o.stallBucketsOffered = o.t; o.bucketsWanted = 4;
    const want = CO.PROJECT_OF.buckets.score(o).h;
    o.buckets = [1, 2, 3, 4].map(() => ({ id: o.nextId++, water: 0, x: null, z: null })); const made = CO.PROJECT_OF.buckets.score(o).h;
    check('the stalls\' own buckets: once wanted, the buckets project is worth the washing they save (' + want + ' h a week, against the leader\'s own ' + before + '), and back to ' + made + ' once they are made',
      before === T.c.bucketsOwn && near(want, 4 * T.c.days * T.c.showerSave, 1e-9) && made === T.c.bucketsOwn, JSON.stringify({ before, want, made }));
  }
  // what the goals board shows: each goal's open jobs as the settlers last saw them
  {
    const o = camp(6); o.goals = ['leanto']; BR.leaderTick(o);
    const x = o.sites.find((q) => q.type === 'leanto'); x.have = { ...x.need };
    for (const q of o.settlers) { q.task = null; BR.think(o, q); }
    const open = BR.openJobs(o);
    check('the goals board\'s open jobs: after everyone has thought, the lean-to lists its build job', open.leanto && open.leanto.has('build'), JSON.stringify(Object.fromEntries(Object.entries(open).map(([k, v]) => [k, [...v]]))));
  }
});

/* ---------------- shore cabins: sleeping in them (item 9a, W3c) ---------------- */
section('shorecabins', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), ST = await import('../src/structures.js'), A = await import('../src/anim-moves.js');
  const K = await import('../src/comfort.js'), WC = await import('../src/weather-comfort.js'), CO = await import('../src/colony.js'), R = await import('../src/rig.js'), P8 = await import('../src/paths.js');
  const T = D.TUNE, DAY = 86400, HR = 3600, V = ST.VENT;
  const heights = [...D.FOUNDERS, ...D.NEWCOMERS].map((f) => (f.look && f.look.height) || 1);
  const local = (o, c, q) => { const dx = q.x - c.x, dz = q.z - c.z; return [dx * o.lay.right.x + dz * o.lay.right.z, dx * o.lay.fwd.x + dz * o.lay.fwd.z]; };
  // the beach camp with the lean-tos built and shore cabin(s) k built
  const shore = (seed, ks = [0]) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench', 'leanto', 'leanto2', 'leanto3']) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 400 * DAY });
    o.t = Math.floor(o.t / DAY) * DAY + 20 * DAY + 21 * HR; o.water = T.caskL; o.goals = [];
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    for (const k of ks) cabin(o, k);
    return o;
  };
  const cabin = (o, k, done = true) => { const B = D.BUILDINGS.shorecabin, P = o.lay.shoreCabins[k], x = { id: o.nextId++, type: 'shorecabin', goal: k ? 'shorecabins2' : 'shorecabins', cabin: k, x: P.x, z: P.z, yaw: o.lay.yaw, need: { ...B.cost }, have: done ? { ...B.cost } : {}, prog: done ? B.hours : 0, hours: B.hours, done }; if (done) x.doneT = o.t; o.sites.push(x); return x; };
  const day = (o, d, by) => ({ d, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: 0 }, wet: 0, fish: 0, wash: 0, short: 0, by });
  const SEEDS = [];
  for (let sd = 1; sd <= 40 && SEEDS.length < 6; sd++) if ((S.createSim(sd).lay.shoreCabins || []).length) SEEDS.push(sd);
  const seed = SEEDS[0];

  // every shore cabin is the ventcabin: its parts are zmh-materials' ventcabin's, a shutter at each window's hinge
  {
    const P = ST.STRUCTURES.shorecabin, sh = P.filter((p) => p.shutter != null), M = V.members.filter((m) => m.role === 'shutter');
    const at = sh.every((p) => { const m = M.find((q) => Math.abs(q.hinge[0] - p.x) < 1e-9 && Math.abs(q.hinge[2] - p.z) < 1e-9); return m && Math.abs(m.hinge[1] - p.y) < 1e-9 && V.windows[p.shutter].side === m.side; });
    const logs = P.filter((p) => p.k).length, plan = V.members.filter((m) => !['bed', 'shutter', 'thatch'].includes(m.role) && m.role !== 'stone').length;
    const cost = ST.costOf('shorecabin'), sum = {}; for (const p of P) { if (p.k) sum[p.k] = (sum[p.k] || 0) + 1; for (const k in p.cost || {}) sum[k] = (sum[k] || 0) + p.cost[k]; }
    check('every shore cabin is zmh-materials\' ventcabin: a shutter (' + JSON.stringify(ST.VENT_SHUTTER) + ' each) at each of its ' + V.windows.length + ' windows\' hinges, after its thatch, and costed with them', sh.length === V.windows.length && new Set(sh.map((p) => p.shutter)).size === V.windows.length && at && P.indexOf(sh[0]) > P.findLastIndex((p) => p.roof) && JSON.stringify(cost) === JSON.stringify(sum) && cost.plank === ST.costOf('pondcabin').plank + 4 * ST.VENT_SHUTTER.plank && D.BUILDINGS.shorecabin.cost.plank === cost.plank,
      JSON.stringify({ n: sh.length, at, logs, plan, cost }));
  }
  // where a settler stands to work each window's shutter: in the aisle beside the window, the window on the side
  // the move is told, the bed under it, and the move (shutter-open) made for that bed, wall and sill at every
  // settler's height; the hinge on the wall's outer face (a doctored cabin is caught)
  const windowFaults = (o, P) => {
    const bad = [], fig = { x: -o.lay.fwd.z, z: o.lay.fwd.x };
    if (!P.windows || P.windows.length !== V.windows.length) return ['no windows'];
    P.windows.forEach((Wn, w) => {
      const [u, v] = local(o, P, Wn.stand), [hu, hv] = local(o, P, Wn.hinge), wn = V.windows[w];
      if (!(Math.abs(u) < V.aisle.x1 - 0.05 && Math.abs(v - wn.z) < 1e-6)) bad.push(w + ': not in the aisle beside it');
      if (Math.sign((Wn.hinge.x - Wn.stand.x) * fig.x + (Wn.hinge.z - Wn.stand.z) * fig.z) !== Wn.side || Wn.side !== Wn.W.side) bad.push(w + ': on the wrong side');
      if (Wn.bed !== ST.VENT_WIN_BED[w]) bad.push(w + ': not the bed under it');
      if (!(Math.abs(Math.abs(hu) - (V.w / 2 + 0.1)) < 1e-6 && Math.abs(hv - wn.z) < 1e-6)) bad.push(w + ': hinge off the outer face');
      if (Math.abs(Wn.W.h - (P.beds[Wn.bed].top - Wn.stand.y)) > 1e-9) bad.push(w + ': the bed\'s height');
      for (const sc of heights) { try { A.windowOf({ h: Wn.W.h / sc, side: Wn.side, out: Wn.W.out / sc, sill: Wn.W.sill / sc }); } catch (e) { bad.push(w + ' at ' + sc + ': ' + e.message.slice(0, 60)); } }
    });
    return bad;
  };
  {
    const bad = []; let n = 0;
    for (let sd = 1; sd <= 40; sd++) { const o = S.createSim(sd); for (const P of o.lay.shoreCabins || []) { n++; bad.push(...windowFaults(o, P).map((f) => sd + ' ' + f)); } }
    const o = S.createSim(seed), P0 = o.lay.shoreCabins[0], cp = () => JSON.parse(JSON.stringify(P0));
    const out = cp(); out.windows[0].stand.x += o.lay.right.x * 0.3 * -Math.sign(V.windows[0].x); out.windows[0].stand.z += o.lay.right.z * 0.3 * -Math.sign(V.windows[0].x); out.windows[0].W.out += 0.3;
    const side = cp(); side.windows[1].side *= -1; side.windows[1].W.side *= -1;
    const bed = cp(); bed.windows[2].bed = (bed.windows[2].bed + 1) % 4;
    const caught = [out, side, bed].map((Q) => windowFaults(o, Q).length > 0);
    check('the shore cabins\' windows (' + n + ' cabins on 40 islands): each worked from the aisle beside it, on the side shutter-open is told, over the bed under it, the move made for that bed, wall and sill at every settler\'s height, the hinge on the outer face; a doctored window (stood 30 cm off, its side flipped, the wrong bed) is caught', bad.length === 0 && n > 40 && caught.every(Boolean), JSON.stringify({ bad: bad.slice(0, 5), caught }));
  }
  // the beds: each its sleeper's own, given to whoever lost the most sleep under the lean-tos over the last week
  // (the CD's answer), none to one who did not sleep out there, nor to one a bed is not made for; given again
  // when a second cabin is finished; older nights not counted
  {
    const o = shore(seed, []), d = S.dayOf(o), [a, b, c, e] = o.settlers;
    o.colony.days = [day(o, d - 9, { [c.id]: 40 }), day(o, d - 2, { [a.id]: 1, [b.id]: 5 }), day(o, d - 1, { [a.id]: 1.5, [e.id]: 0.5 })];
    const lost = CO.sleepLostBy(o);
    const x = cabin(o, 0, false); x.have = { ...x.need }; S.completeSite(o, x, a);
    const own1 = { ...o.shoreBeds };
    const o2 = shore(seed, []); o2.colony.days = JSON.parse(JSON.stringify(o.colony.days)); o2.settlers[1].look = { ...o2.settlers[1].look, height: 0.5 };
    cabin(o2, 0); S.assignShoreBeds(o2);
    const ev = o.events.find((q) => q.type === 'beds');
    check('the shore cabin\'s beds go to those who lost the most sleep under the lean-tos in the last week (' + JSON.stringify(lost) + '), the most first; none to one who did not sleep out there (or only 9 days ago), nor to one no bed is made for; said in the chronicle',
      JSON.stringify(own1) === JSON.stringify({ 100: b.id, 101: a.id, 102: e.id }) && JSON.stringify(o2.shoreBeds) === JSON.stringify({ 100: a.id, 101: e.id }) && lost[c.id] === undefined && ev && /lost the most sleep/.test(ev.text),
      JSON.stringify({ own1, own2: o2.shoreBeds, ev: ev && ev.text }));
    const L = o.lay.shoreCabins.length;
    if (L >= 2) {
      o.colony.days.push(day(o, d, { [c.id]: 9 }));
      const y = cabin(o, 1, false); y.have = { ...y.need }; S.completeSite(o, y, a);
      check('…given again when the second cabin is finished: the one who lost most now first, every one who slept out there a bed', o.shoreBeds[100] === c.id && Object.keys(o.shoreBeds).length === 4 && Object.values(o.shoreBeds).sort().join() === [a.id, b.id, c.id, e.id].sort().join(), JSON.stringify(o.shoreBeds));
    } else check('…given again when the second cabin is finished (seed ' + seed + ' has room for one only)', false);
    // a night's sleep lost is recorded by whose it was, at the shore lean-tos only (a shore cabin night costs nothing)
    const o3 = shore(seed, []), s = o3.settlers[0], R0 = () => o3.colony.days[o3.colony.days.length - 1];
    CO.noteNight(o3, s, { slot: 'leanto', place: 'leanto', start: o3.t - 8 * HR }, { lost: 0 });
    const lean = R0().by && R0().by[s.id];
    CO.noteNight(o3, s, { slot: 'shorecabin', place: 'bed', start: o3.t - 8 * HR }, { lost: 2 });
    check('…each night\'s sleep lost under the lean-tos is recorded as the sleeper\'s (' + (lean ?? 0).toFixed(2) + ' h), and a night in a shore cabin\'s bed adds nothing', lean > 0 && Math.abs(R0().by[s.id] - lean) < 1e-9 && Math.abs(R0().sleep.shore - lean) < 1e-3, JSON.stringify(R0()));
  }
  // the sleep: an owner at the shore camp walks to their own bed, sees to the windows, gets in; others the lean-tos
  {
    const o = shore(seed), [a, b] = o.settlers;
    o.shoreBeds = { 102: a.id };
    const sp = BR.sleepSpot(o, a), spb = BR.sleepSpot(o, b);
    const T1 = BR.makeTask(o, a, 'sleep', {}), kinds = T1.steps.map((st) => st.do + (st.name ? ':' + st.name : st.act ? ':' + st.act : ''));
    const sl = T1.steps.find((st) => st.act === 'sleep'), bed = S.cabinBed(o, 102), h = (bed.top - bed.stand.y) / (a.look.height || 1);
    check('an owner sleeping at the shore camp goes to their own bed in the shore cabin (bed 102): by the door to the aisle, sees to the windows, into the bed, asleep with the windows watched, out again; one with no bed under the lean-to',
      sp.slot === 'shorecabin' && sp.bed === 102 && sp.cabin === 0 && Math.abs(sp.h - h) < 1e-9 && h >= A.BED.fit[0] && h <= A.BED.fit[1] && JSON.stringify(kinds) === JSON.stringify(['go', 'windows', 'pass:bed-in', 'work:sleep', 'pass:bed-out']) && T1.label === 'Sleep in the shore cabin' && sl.each === 'sleepEach' && sl.cabin === 0 && spb.slot === 'leanto',
      JSON.stringify({ sp, kinds, label: T1.label, b: spb.slot }));
  }
  // the windows' comfort over a year of nights: shutting them is never cooler for the heat nor colder for the cold;
  // the rain comes in only through windows facing the wind; and the sleepers' best is to shut the windows the
  // rain comes in by (most rained-on hours) and keep the others open
  const nights = (o) => { const t0 = Math.floor(o.t / DAY) * DAY, out = []; for (let d = 0; d < 365; d++) for (const h of [22, 25, 28]) out.push(t0 + d * DAY + h * HR); return out; };
  {
    const o = shore(seed), who = o.settlers.map((s, j) => ({ s, i: 100 + j }));
    let hours = 0, worse = 0, lee = 0, wetH = 0, shut = 0, dryShut = 0, open = 0;
    for (const t of nights(o)) {
      o.t = t; hours++;
      const op = K.feltShore(o, 4, [1, 1, 1, 1]), sh = K.feltShore(o, 4, [0, 0, 0, 0]);
      if (sh.hot < op.hot - 1e-9 || sh.cold < op.cold - 1e-9) worse++;
      const at = WC.rainReach ? null : null, r = [0, 1, 2, 3].map((w) => K.windowRain(o, w));
      const B = K.bestWindows(o, 0, who);
      if (B.mask.every((v) => v === 1)) open++;
      const wet = [0, 1, 2, 3].filter((w) => r[w] >= WC.RAIN_WETS);
      for (const w of wet) if (r[w ^ 2] > 0) lee++;   // (windows 0, 1 one side, 2, 3 the other)
      if (wet.length) { wetH++; if (wet.every((w) => B.mask[w] === 0)) shut++; if ([0, 1, 2, 3].some((w) => B.mask[w] === 0 && !wet.includes(w) && wet.some((v) => Math.sign(V.windows[v].x) === Math.sign(V.windows[w].x)) === false && r[w] > 0)) dryShut++; }
    }
    check('a year of nights in a shore cabin (' + hours + ' hours): shutting the windows is never cooler for the heat nor colder for the cold; the rain comes in only on the windward side; the sleepers\' best keeps every window open on ' + open + ' and shuts the ones the rain comes in by on ' + shut + ' of ' + wetH + ' rained-on hours',
      worse === 0 && lee === 0 && wetH > 10 && shut >= 0.9 * wetH && open > hours / 2, JSON.stringify({ worse, lee, wetH, shut, open, dryShut }));
  }
  // the rain through a window lands only on the bed under it, and only while that window is open
  {
    const o = shore(seed), s = o.settlers[0];
    let t1 = null; for (const t of nights(o)) { o.t = t; if (K.windowRain(o, 2) >= WC.RAIN_WETS || K.windowRain(o, 0) >= WC.RAIN_WETS) { t1 = t; break; } }
    o.t = t1; const w = K.windowRain(o, 2) >= WC.RAIN_WETS ? 2 : 0, j = ST.VENT_WIN_BED[w], other = ST.VENT_WIN_BED[w ^ 2];
    const lie = (i, mask) => { s.sleep = { place: 'bed', slot: 'shorecabin', start: o.t }; s.bed = { i, at: { x: 0, y: 0, z: 0 }, yaw: 0, h: { h: 0.42, side: 1 } }; o.windows = { 0: mask }; return K.rainOn(o, s); };
    const wetOpen = lie(100 + j, [1, 1, 1, 1]), wetShut = lie(100 + j, [1, 1, 1, 1].map((v, q) => (q === w ? 0 : 1))), dryBed = lie(100 + other, [1, 1, 1, 1]);
    check('the rain through an open window lands on the bed under it (' + wetOpen.toFixed(2) + ' mm/h), none once that window is shut, none on the bed under the leeward window', wetOpen >= WC.RAIN_WETS && wetShut === 0 && dryBed === 0, JSON.stringify({ t1, w, wetOpen, wetShut, dryBed }));
  }
  // seeing to the windows at bedtime, played through: to each window to change, nearest first, its shutter moved
  // by zmh-anim's shutter-shut or -open made for it, back to the bed and in; the windows then as the sleepers'
  // best; nothing to do when they already are; and asleep, a sleeper the rain reaches again gets up, sees to them,
  // gets back in and sleeps on, once in TUNE.windowGap
  {
    const o = shore(seed); let t1 = null, w = -1;
    for (const t of nights(o)) { o.t = t; const r0 = K.windowRain(o, 0), r2 = K.windowRain(o, 2); if (Math.max(r0, r2) >= WC.RAIN_WETS && Math.max(K.windowRain({ ...o, t: t + HR }, 0), K.windowRain({ ...o, t: t + HR }, 2)) >= WC.RAIN_WETS) { t1 = t; w = r2 >= r0 ? 2 : 0; break; } }
    const s = o.settlers[2], j = ST.VENT_WIN_BED[w], P = o.lay.shoreCabins[0];
    o.t = t1 - 600; o.shoreBeds = { [100 + j]: s.id }; o.windows = {};
    for (const q of o.settlers) if (q !== s) { q.x = P.x + 300; q.z = P.z; q.task = null; q.plan = []; }
    s.x = P.door.x; s.z = P.door.z; s.m.energy = 30; s.plan = []; s.task = null;
    S.assignTask(o, s, 'sleep', { pinned: true });
    const passes = []; let asleep = false, i = 0, rig = null, prev = null, turns = [], root = 0;
    for (; i < 200000 && !asleep; i++) {
      S.step(o);
      if (s.pass && !passes.includes(s.pass) ) { if (!passes.length || passes[passes.length - 1].name !== s.pass.name || passes[passes.length - 1].t > s.pass.t) passes.push(s.pass); }
      if (s.pass && /^shutter/.test(s.pass.name)) {
        const vw = R.viewOf(s, prev, 1, 1, o); if (!rig) rig = R.makeRig(vw, o.isl); R.updateRig(rig, vw, S.TICK / 48, o.isl);
        const it = rig.work && rig.work.items && rig.work.items.find((q) => q.kind === 'shutter'); if (it) turns.push(it.turn);
        root = Math.max(root, Math.hypot(rig.x - s.pass.at.x, rig.z - s.pass.at.z));
      }
      prev = { x: s.x, z: s.z, pass: s.pass && { ...s.pass } };
      if (s.act === 'sleep' && s.bed) asleep = true;
    }
    const names = passes.map((p) => p.name), best = K.bestWindows(o, 0, [{ s, i: 100 + j }]).mask;
    const winNow = K.windowsOf(o, 0);
    const mono = turns.length > 10 && turns.every((v, k) => k === 0 || v <= turns[k - 1] + 1e-9) && turns[0] > 1 && turns[turns.length - 1] < 0.05;
    check('at bedtime in the rain, the sleeper under the windward window shuts it (zmh-anim\'s shutter-shut, the shutter drawn swinging from ' + (turns[0] || 0).toFixed(2) + ' to ' + (turns[turns.length - 1] || 0).toFixed(2) + ' rad, the root held at the aisle), walks back and gets in; the windows then the sleepers\' best (' + winNow.join('') + ')',
      asleep && names.includes('shutter-shut') && names[names.length - 1] === 'bed-in' && winNow[w] === 0 && JSON.stringify(winNow) === JSON.stringify(best) && mono && root < 0.01 && s.bed.i === 100 + j,
      JSON.stringify({ t1, w, asleep, names, winNow, best, mono, root: root.toFixed(3), n: turns.length }));
    const none = S.windowSteps(o, s, 0, s.bed.at);
    check('…and with the windows already the sleepers\' best there is nothing to see to', none.length === 0, JSON.stringify(none.map((q) => q.label)));
    // asleep: the windows opened behind them (as if by another), the rain on them again: up, the window shut, back in
    const start = s.sleep.start, wakes = o.events.filter((q) => q.type === 'windows').length;
    o.windows = { 0: [1, 1, 1, 1] }; s.sleep.winT = o.t - 3 * HR; s.sleep.winB = null;
    let out = false, back = false, k2 = 0;
    for (; k2 < 100000 && !back; k2++) { S.step(o); if (s.pass && s.pass.name === 'bed-out') out = true; if (out && s.act === 'sleep' && s.bed) back = true; }
    const ups = o.events.filter((q) => q.type === 'windows').length - wakes, winBack = [...K.windowsOf(o, 0)];
    o.windows = { 0: [1, 1, 1, 1] }; s.sleep.winB = null;
    for (let k = 0; k < 600; k++) S.step(o);
    const again = o.events.filter((q) => q.type === 'windows').length - wakes;
    check('…asleep, with the window opened behind them and the rain on them: up (bed-out), the window shut again, back in and the same night slept on; not again within ' + T.windowGap + ' h',
      out && back && winBack[w] === 0 && s.sleep.start === start && ups === 1 && again === 1, JSON.stringify({ out, back, winBack, same: s.sleep.start === start, ups, again }));
  }
  // saves: the windows and the beds' owners go in the save, a settler in a shore bed loads in it; a malformed one
  // is refused; a save from before W3c gives out the beds of a shore cabin already built
  {
    const o = shore(seed), s = o.settlers[0], b = S.cabinBed(o, 101);
    o.windows = { 0: [1, 0, 1, 1] }; o.shoreBeds = { 101: s.id }; s.bed = { i: 101, at: { ...b.stand }, yaw: b.yaw, h: { h: 0.42, side: b.side } };
    const snap = S.snapshot(o), r = S.restore(JSON.parse(JSON.stringify(snap)));
    const kept = JSON.stringify(r.windows) === JSON.stringify(o.windows) && JSON.stringify(r.shoreBeds) === JSON.stringify(o.shoreBeds) && r.settlers[0].bed.i === 101;
    const refuse = (f) => { const c = JSON.parse(JSON.stringify(snap)); f(c); try { S.validateSnap(c); return false; } catch { return true; } };
    const refused = [(c) => { c.windows = { 0: [1, 1, 1] }; }, (c) => { c.windows = { 0: [1, 2, 1, 1] }; }, (c) => { c.windows = { 5: [1, 1, 1, 1] }; }, (c) => { c.shoreBeds = { 3: 0 }; }, (c) => { c.shoreBeds = { 101: 99 }; }, (c) => { c.settlers[0].bed.i = 140; }, (c) => { c.colony.days.push(day(o, 1, { x: 1 })); }].map(refuse);
    const old = JSON.parse(JSON.stringify(snap)); delete old.windows; delete old.shoreBeds; old.colony.days = [day(o, S.dayOf(o) - 1, { [o.settlers[2].id]: 3 })];
    const ro = S.restore(old);
    check('the windows and whose each shore bed is are saved, a settler in a shore bed loads in it; malformed windows, owners, a shore bed number or a day\'s sleepers are refused; a save from before gives out a built cabin\'s beds',
      kept && refused.every(Boolean) && JSON.stringify(ro.windows) === '{}' && ro.shoreBeds[100] === o.settlers[2].id, JSON.stringify({ kept, refused, ro: ro.shoreBeds }));
  }
  // a path is never laid across a cabin's place, built, planned or not yet either (the CD's pond cabins' rules)
  {
    const bad = []; let n = 0, would = 0;
    for (const sd of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const o = S.createSim(sd), places = [...(o.lay.pondCabins || []), ...(o.lay.shoreCabins || [])], r = Math.max(...D.BUILDINGS.shorecabin.size.slice(0, 2)) / 2 + 1.5;
      const near = (g) => places.some((c) => [g.a, g.b, [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2]].some((q) => Math.hypot(q[0] - c.x, q[1] - c.z) < r));
      for (const k of ['pond', 'raspberry', 'blueberry', 'banana']) {
        const p = P8.pathPlan(o, k); if (p) for (const g of p.segs) { n++; if (near(g)) bad.push(sd + ' ' + k); }
        const bare = { ...o, lay: { ...o.lay, pondCabins: [], shoreCabins: [] } }, q = P8.pathPlan(bare, k); if (q) for (const g of q.segs) if (near(g)) would++;
      }
    }
    check('no path stretch is laid within a cabin\'s place, built or not (' + n + ' stretches on 8 islands; ' + would + ' would be without the rule)', bad.length === 0 && n > 50, bad.slice(0, 5).join('; '));
  }
});

/* ---------------- the lean-tos taken down (item 9a, W3d) ---------------- */
section('leantos', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), BR = await import('../src/brain.js'), ST = await import('../src/structures.js');
  const CO = await import('../src/colony.js'), PI = await import('../src/pier.js'), M = await import('../src/materials.js');
  const T = D.TUNE, DAY = 86400, HR = 3600, ORDER = D.SLEEP_ORDER;
  // the beach camp after phase 1, the lean-tos built, the newcomers on the roster (aboard their boat), daytime
  const camp = (seed = 1, { newcomers = true } = {}) => {
    const o = S.createSim(seed);
    for (const b of ['campfire', 'toolbench', ...ORDER]) { const B = D.BUILDINGS[b], q = o.lay.slots[b]; o.sites.push({ id: o.nextId++, type: b, goal: b, x: q.x, z: q.z, yaw: q.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: 0 }); }
    for (let i = 0; i < 3; i++) o.food.push({ kind: 'meal', n: 20, exp: 400 * DAY });
    o.t = Math.floor(o.t / DAY) * DAY + 20 * DAY + 9 * HR; o.water = T.caskL; o.goals = [];
    for (const q of o.settlers) for (const k in q.m) q.m[k] = 100;
    o.phase1 = { done: true, t: o.t, day: S.dayOf(o) };
    if (newcomers) { S.callMainland(o); o.call.arrive = o.t; S.step(o); for (const q of o.settlers) for (const k in q.m) q.m[k] = 100; }
    return o;
  };
  const siteOf = (o, type) => o.sites.find((x) => x.type === type);
  const beds = (o, ids) => { o.shoreBeds = {}; ids.forEach((id, j) => { o.shoreBeds[ST.SHORE_BED0 + j] = id; }); };
  // (a shore cabin built, so the beds exist: a bed's number is its place in lay.shoreCabins)
  const cabin = (o) => { const B = D.BUILDINGS.shorecabin, P = o.lay.shoreCabins[0]; o.sites.push({ id: o.nextId++, type: 'shorecabin', goal: 'shorecabins', cabin: 0, x: P.x, z: P.z, yaw: o.lay.yaw, need: { ...B.cost }, have: { ...B.cost }, prog: B.hours, hours: B.hours, done: true, doneT: o.t }); };
  const SEED = (() => { for (let sd = 1; sd <= 40; sd++) if ((S.createSim(sd).lay.shoreCabins || []).length) return sd; })();
  const places = (o) => o.settlers.map((q) => { const L = S.leantoPlace(o, q); return L ? L.home + ':' + L.n : '-'; });
  const sleepers = (o) => ORDER.map((h) => S.leantoSleepers(o, h));
  const counts = (P) => { const c = {}; for (const p of P) if (p.k) c[p.k] = (c[p.k] || 0) + 1; return c; };

  // the places: before any shore bed every settler's is the one it always was; with beds, those without fill the big
  // lean-to first, so the newcomers' lean-tos sleep nobody; a lean-to coming down is skipped; the newcomers phase 1
  // built for are counted before they are on the roster
  {
    const o = camp(SEED), old = o.settlers.map((q, i) => { let k = 0, n = i; while (k < ORDER.length && n >= D.BUILDINGS[ORDER[k]].sleeps) { n -= D.BUILDINGS[ORDER[k]].sleeps; k++; } return ORDER[k] + ':' + n; });
    const p0 = places(o), s0 = sleepers(o);
    cabin(o); const ids = o.settlers.map((q) => q.id);
    beds(o, [ids[1], ids[4], ids[6], ids[7]]); const p4 = places(o), s4 = sleepers(o);
    beds(o, [ids[0], ids[5]]); const s2 = sleepers(o);
    siteOf(o, 'leanto2').down = { prog: 0.1, hours: 2 }; const s2d = sleepers(o), p2d = places(o);
    const f = camp(SEED, { newcomers: false }), sf = sleepers(f);
    check('lean-to places: before any shore bed every settler\'s is the one it always was (' + p0.join(' ') + '); with four beds given the four without fill the big lean-to and the newcomers\' sleep nobody (' + s4.join('/') + '), with two the big one and the newcomers\' (' + s2.join('/') + '), the newcomers\' coming down the second newcomers\' instead (' + s2d.join('/') + '); with only the founders ashore the newcomers\' places are kept for them (' + sf.join('/') + ')',
      p0.length === 8 && JSON.stringify(p0) === JSON.stringify(old) && s0.join() === '4,2,2' && s4.join() === '4,0,0' && p4.filter((v, i) => ![1, 4, 6, 7].includes(i)).every((v) => /^leanto:/.test(v)) && s2.join() === '4,2,0' && s2d.join() === '4,0,2' && !p2d.some((v) => /^leanto2:/.test(v)) && f.settlers.length === 4 && sf.join() === '4,2,2',
      JSON.stringify({ p0, old, s4, p4, s2, s2d, sf }));
  }
  // the leader's proposal (the CD: "When the leader proposes it"): after phase 1, once nobody sleeps under it, at the
  // hours its logs and rope would cost (TUNE.c.logH, ropeH); never before the newcomers are counted, never a lean-to
  // anyone needs
  {
    const R = (type) => { const c = counts(ST.STRUCTURES[type]); let logs = 0; for (const k in c) if (M.isLog(k)) logs += c[k]; return { logs, rope: c.rope || 0 }; };
    const want = (type) => { const r = R(type); return Math.round((r.logs * T.c.logH + r.rope * T.c.ropeH) * 10) / 10; };
    const run = (o) => { CO.review(o); return ['leantodown', 'leantodown2', 'leantodown3'].filter((g) => o.goals.includes(g)); };
    const o = camp(SEED); cabin(o); const ids = o.settlers.map((q) => q.id);
    const none = run(camp(SEED));
    beds(o, ids.slice(4)); const four = run(o), sc = o.colony.scores;
    const all = camp(SEED); cabin(all); beds(all, all.settlers.slice(0, 4).map((q) => q.id)); all.lay = { ...all.lay, shoreCabins: [...all.lay.shoreCabins, all.lay.shoreCabins[0]] };
    all.shoreBeds = Object.fromEntries(all.settlers.map((q, j) => [ST.SHORE_BED0 + j, q.id])); const eight = run(all);
    const pre = camp(SEED); cabin(pre); beds(pre, pre.settlers.slice(4).map((q) => q.id)); pre.phase1 = null; const before = run(pre);
    const founders = run(camp(SEED, { newcomers: false }));
    check('the leader proposes taking a lean-to down once phase 1 is done and nobody sleeps under it, at the hours its logs and rope would cost to cut and roll (the newcomers\' ' + sc.leantodown2?.h + ' h: ' + R('leanto2').logs + ' logs, ' + R('leanto2').rope + ' lengths; the big one\'s ' + want('leanto') + ' h); not one anyone sleeps under (' + four.join(',') + '), not before phase 1, not the newcomers\' with only the founders ashore (the bug: taken down before the newcomers came), all three once everyone has a bed',
      none.length === 0 && four.join() === 'leantodown2,leantodown3' && sc.leantodown2.h === want('leanto2') && sc.leantodown3.h === want('leanto3') && sc.leantodown.h === 0 && /nobody sleeps under it/.test(sc.leantodown2.why) && eight.length === 3 && before.length === 0 && founders.length === 0 && R('leanto2').logs === 11 && R('leanto').logs === 20,
      JSON.stringify({ none, four, eight, before, founders, sc: { a: sc.leantodown, b: sc.leantodown2 } }));
  }
  // the job board: taking a proposed lean-to down, at its goal's hours, while nobody has a place under it and nobody is
  // asleep in it; nothing before it is on the board
  {
    const o = camp(SEED); cabin(o); const ids = o.settlers.map((q) => q.id); beds(o, ids.slice(4));
    const s = o.settlers[0], x = siteOf(o, 'leanto2'), key = 'unbuild:' + x.id, on = () => BR.jobBoard(o, s).find((j) => j.key === key);
    const off = !on();
    CO.review(o); const j = on();
    o.settlers[5].sleep = { slot: 'leanto2', place: 'leanto', start: o.t }; const asleep = !on(); o.settlers[5].sleep = null;
    beds(o, ids.slice(6)); const needed = !on();
    check('the job board offers taking the newcomers\' lean-to down once it is on the goals board (' + (j && j.h) + ' h, an architect\'s job), not before, not while someone is asleep in it, not while someone has a place under it',
      off && j && j.kind === 'unbuild' && j.goal === 'leantodown2' && j.h === o.colony.scores.leantodown2.h && BR.JOB_ROLES.unbuild[0] === 'architect' && asleep && needed, JSON.stringify({ off, j, asleep, needed }));
  }
  // taken down: part by part from the last up (thatch, purlins, rafters, then each lashing untied at its joint with
  // zmh-anim's lash, then beams and posts), every log and length of rope onto one pile beside it, the thatch thrown
  // away, in TUNE.downFrac of its build's hours at a builder's rate; then gone: not built, slept under by nobody, its
  // goal done, and its own build goal still done so it is never built again
  {
    const o = camp(SEED); cabin(o); beds(o, o.settlers.slice(4).map((q) => q.id)); CO.review(o);
    const x = siteOf(o, 'leanto3'), P = PI.partsOf(x), s = o.settlers.find((q) => q.role === 'architect');
    const n0 = PI.shownOf(x), shown = [n0], acts = new Set(), lashAct = []; let k = 0, t0 = o.t, up = false, offered = null;
    const stock0 = { ...o.stock };
    for (; k < 20000 && !x.gone; k++) {
      if (offered == null && o.piles.some((p) => p.id === x.pile)) offered = BR.jobBoard(o, o.settlers[1]).some((j) => j.kind === 'tidy');
      if (!s.task || s.task.kind !== 'unbuild') S.assignTask(o, s, 'unbuild', { site: x.id });
      const st = s.task && s.task.steps[s.task.i];
      const before = PI.shownOf(x);
      S.step(o);
      const now = PI.shownOf(x);
      if (now > before) up = true;
      if (now < before) { shown.push(now); if (st) acts.add(st.act); if (P[now].lash) lashAct.push(st && st.act); }
      for (const q of o.settlers) for (const m in q.m) q.m[m] = 100;
    }
    const pile = o.piles.find((p) => p.id === x.pile), got = pile ? { ...pile.load } : {};
    for (const q of o.settlers) if (q.carry && q.carry.load) M.addAll(got, q.carry.load);
    const want = counts(P), hours = (o.t - t0) / HR, h0 = Math.round(x.hours * T.downFrac * 10) / 10;
    const order = shown.every((v, i) => i === 0 || v < shown[i - 1]);
    const thatch = P.filter((p) => p.roof).length, lashes = P.filter((p) => p.lash).length;
    const ev = o.events.find((e) => e.type === 'down');
    check('the second newcomers\' lean-to taken down part by part from the last up (' + n0 + ' parts, ' + thatch + ' of thatch first), its ' + lashes + ' lashings untied at their joints (zmh-anim\'s lash), the rest with the build\'s own move; every log and length of rope onto one pile beside it (' + M.describe(got) + '), none of the thatch; in ' + hours.toFixed(2) + ' h (' + h0 + ' h of an architect\'s work at ' + T.downFrac + ' of its build)',
      x.gone && !up && order && shown[shown.length - 1] === 0 && JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort()) && lashAct.length === lashes && lashAct.every((a) => a === 'lash') && acts.has('build') && x.down.hours === h0 && hours >= h0 * 0.95 && hours < h0 * 3 && ev && /taken down/.test(ev.text),
      JSON.stringify({ gone: x.gone, k, shown: shown.slice(0, 8), up, got, want, lashAct, acts: [...acts], hours, h0 }));
    const goneOk = !S.built(o, 'leanto3') && S.goalDone(o, 'leantodown3') && S.goalDone(o, 'leanto3') && S.sleepPlaces(o) === 6 && S.leantoSleepers(o, 'leanto3') === 0 && PI.shownOf(x) === 0;
    o.goals.push('leanto3'); BR.think && null;
    const before = o.sites.length; for (let i = 0; i < 30; i++) S.step(o);
    check('…then gone: no longer built, nobody sleeps there, its goal done, its places gone from the camp\'s count (6), and never built again (its own build goal still done; no new site)', goneOk && o.sites.length === before && !o.sites.some((q) => q.type === 'leanto3' && !q.gone), JSON.stringify({ goneOk, sites: o.sites.filter((q) => q.type === 'leanto3').length }));
    // the pile is anyone's to tidy to the stack: offered on the job board while it lies there, and carried in
    const q = o.settlers[1]; let k2 = 0;
    while (k2 < 3000 && o.piles.some((p) => p.id === x.pile)) { if (!q.task || q.task.kind !== 'tidy') S.assignTask(o, q, 'tidy'); S.step(o); k2++; for (const r of o.settlers) for (const m in r.m) r.m[m] = 100; }
    for (; k2 < 6000 && o.settlers.some((r) => r.carry && r.carry.load); k2++) S.step(o);
    const gained = Object.fromEntries(Object.keys(want).map((key) => [key, (o.stock[key] || 0) - (stock0[key] || 0)]));
    check('…its pile is on the job board as tidying while it lies there, and all of it is carried to the stack (' + JSON.stringify(gained) + ')', offered === true && !o.piles.some((p) => p.id === x.pile) && Object.keys(want).every((key) => gained[key] >= want[key]), JSON.stringify({ offered, left: o.piles.filter((p) => p.id === x.pile).length, gained, want }));
  }
  // saves: a lean-to coming down and one gone are saved and load the same; doctored ones are refused
  {
    const o = camp(SEED); cabin(o); beds(o, o.settlers.slice(4).map((q) => q.id));
    const a = siteOf(o, 'leanto2'), b = siteOf(o, 'leanto3');
    a.down = { prog: 0.5, hours: 1.2 }; b.down = { prog: 1.2, hours: 1.2 }; b.gone = true; b.pile = 999;
    const snap = S.snapshot(o), r = S.restore(snap), same = JSON.stringify(S.snapshot(r).sites) === JSON.stringify(snap.sites);
    const refuse = (f) => { const c = JSON.parse(JSON.stringify(snap)); f(c); try { S.validateSnap(c); return false; } catch { return true; } };
    const at = (c, type) => c.sites.find((x) => x.type === type);
    const refused = [(c) => { delete at(c, 'leanto3').down; }, (c) => { at(c, 'leanto2').down.prog = 9; }, (c) => { at(c, 'campfire').gone = true; at(c, 'campfire').down = { prog: 1, hours: 1 }; }, (c) => { at(c, 'leanto2').gone = 1; }, (c) => { at(c, 'leanto2').down.hours = 0; }].map(refuse);
    check('a lean-to coming down and one taken down are saved and load the same (' + PI.shownOf(r.sites.find((x) => x.type === 'leanto2')) + ' parts standing, none); a gone one with no hours, hours past their end, a campfire taken down, a gone that is not true, no hours to take it down are refused',
      same && refused.every(Boolean) && PI.shownOf(r.sites.find((x) => x.type === 'leanto3')) === 0 && !S.built(r, 'leanto3') && S.built(r, 'leanto2'), JSON.stringify({ same, refused }));
  }
  // a whole game: the first shore cabin's beds given, the newcomers' lean-tos come down and the big one stays with the
  // four still under it; nobody at the shore sleeps on the ground for want of a place
  {
    const M0 = await import('../src/sim.js'), o = M0.createSim(1);
    let beds0 = null, ground = 0, k = 0;
    // (played until both small lean-tos are down, at most to day 70: when the beds come, and how soon the take-downs
    // win a worker from the projects ranked above them, moves with every change to the game)
    for (const end = 70 * DAY / M0.TICK; k < end && !(k % 360 === 0 && o.events.filter((e) => e.type === 'down').length >= 2); k++) {
      M0.step(o); if (o.phase1 && !o.call) M0.callMainland(o);
      if (beds0 == null && Object.keys(o.shoreBeds || {}).length) beds0 = o.t;
      if (k % 360 === 0 && beds0 != null) for (const q of o.settlers) if (q.act === 'sleep' && q.sleep && q.sleep.slot === 'ground') ground++;
    }
    const L = ORDER.map((t) => { const x = o.sites.find((q) => q.type === t); return !x ? 'none' : x.gone ? 'gone' : 'standing'; });
    const downs = o.events.filter((e) => e.type === 'down').map((e) => +(e.t / DAY).toFixed(2));
    check('seed 1 played until the first shore cabin\'s beds are given (day ' + (beds0 / DAY).toFixed(1) + ') and after them the newcomers\' lean-tos taken down on days ' + downs.join(', ') + ' and the big one standing with ' + M0.leantoSleepers(o, 'leanto') + ' under it; nobody asleep on the ground at camp since the beds',
      beds0 != null && L.join() === 'standing,gone,gone' && downs.length === 2 && downs.every((d) => d * DAY > beds0) && M0.leantoSleepers(o, 'leanto') === 4 && ground === 0, JSON.stringify({ L, downs, ground }));
  }
});

/* ---------------- beliefs (ADR 0002, step E4a) ---------------- */
section('beliefs', async () => {
  const S = await simAshore(), D = await import('../src/data.js'), B = await import('../src/beliefs.js');
  const T = D.TUNE.b;
  // both ways (the CD, 2026-12-12): a risk that cost nothing lowers a belief, and past the line back down they doubt it
  {
    const sim = S.createSim(3), s = sim.settlers[2];
    B.setConfidence(s, 'lateNight', 0.6); const p0 = B.lessonParam(s, 'lateNight');
    let n = 0; while (B.learned(s, 'lateNight') && n < 20) { B.evidence(sim, s, 'lateNight', false, 'a late night, and slept well'); n++; }
    const doubt = sim.events.find((e) => e.type === 'doubt' && e.sid === s.id);
    check('a risk that costs nothing lowers a belief (' + n + ' late nights slept well take 60% under the line), its number slides back (bed ' + D.hhmm(p0) + ' to ' + D.hhmm(B.lessonParam(s, 'lateNight')) + '), the settler doubts it aloud and the chronicle keeps it',
      n >= 2 && n < 20 && !B.learned(s, 'lateNight') && B.lessonParam(s, 'lateNight') > p0 && !!doubt && sim.bubbles.some((b) => b.sid === s.id && b.text === D.DOUBTED.lateNight) && sim.chronicle.some((e) => e.type === 'doubt'), JSON.stringify({ n, c: s.beliefs.lateNight.c }));
    const fresh = sim.settlers[3]; B.evidence(sim, fresh, 'overwork', false, 'worked on empty and came to no harm');
    check('…but teaches nothing to one who never believed it', !fresh.beliefs.overwork);
    // a harm raises it by rate x (1 - c): the step shrinks as it nears 1, and a second learning says "believes again"
    B.setConfidence(s, 'overwork', 0.2); s.beliefs.overwork.since = 1;
    const bub = sim.bubbles.filter((q) => q.sid === s.id && q.kind === 'learn').length;
    const c1 = B.evidence(sim, s, 'overwork', true, 'a test'), r = B.learnRate(s);
    check('a harm moves it by the rate times the surprise (0.20 to ' + c1.toFixed(3) + ' at rate ' + r.toFixed(2) + '); learned again, the chronicle says "believes again" and there is no first-time bubble',
      Math.abs(c1 - (0.2 + r * 0.8)) < 1e-9 && c1 >= T.refuse && sim.chronicle.some((e) => e.type === 'learn' && e.sid === s.id && /believes again/.test(e.text)) && sim.bubbles.filter((q) => q.sid === s.id && q.kind === 'learn').length === bub, c1);
  }
  // a harm that shows only later is tied to its cause by chance (WIS and INT), so some are missed
  {
    const sim = S.createSim(4), s = sim.settlers[1]; let got = 0;
    for (let i = 0; i < 60; i++) { delete s.beliefs.lateNight; if (B.evidence(sim, s, 'lateNight', true, 'a test', { delayed: true }) != null) got++; }
    const p = B.realizeChance(s);
    check('a delayed harm is realized about as often as WIS and INT say (' + got + ' of 60 at ' + p.toFixed(2) + '), an immediate one always', got > 60 * p / 3 && got < 60 * Math.min(1, p * 2.5) && B.evidence(sim, s, 'skipMeal', true, 'collapsed') != null, got);
  }
  // the evening: a risk taken today that cost nothing counts against, unless a harm came of the same belief today
  {
    const sim = S.createSim(5), s = sim.settlers[0], o = sim.settlers[1];
    B.setConfidence(s, 'farAtDusk', 0.8); B.setConfidence(o, 'farAtDusk', 0.8);
    B.risked(s, 'farAtDusk', 'worked after dark and came to no harm'); B.calmDay(sim, s);
    B.risked(o, 'farAtDusk', 'worked after dark and came to no harm'); B.evidence(sim, o, 'farAtDusk', true, 'hurt working after dark'); const c2 = o.beliefs.farAtDusk.c; B.calmDay(sim, o);
    check('the evening weighs the day: a risk that cost nothing lowers the belief (' + s.beliefs.farAtDusk.c.toFixed(3) + '), and not on a day it hurt (' + o.beliefs.farAtDusk.c.toFixed(3) + ')',
      s.beliefs.farAtDusk.c < 0.8 && s.beliefs.farAtDusk.why === 'worked after dark and came to no harm' && o.beliefs.farAtDusk.c === c2 && c2 > 0.8 && !Object.keys(s.dayRisk).length, '');
  }
  // a late night: slept well, it counts against "late nights spoil the next day"; slept badly, it bears it out (if realized)
  {
    const sim = S.createSim(5), s = sim.settlers[0], o = sim.settlers[1];
    B.setConfidence(s, 'lateNight', 0.8); B.setConfidence(o, 'lateNight', 0.8);
    for (const q of [s, o]) q.sleep = { place: 'ground', slot: 'camp', start: sim.t, lateStart: true, startEnergy: 30, lost: 0 };
    s.m.energy = 90; S.FX.wake(sim, s, {}); o.m.energy = 50; S.FX.wake(sim, o, {});
    check('a late night slept well lowers the belief (' + s.beliefs.lateNight.c.toFixed(3) + '), one slept badly does not (' + o.beliefs.lateNight.c.toFixed(3) + ')',
      s.beliefs.lateNight.c < 0.8 && s.beliefs.lateNight.why === 'a late night, and slept well' && o.beliefs.lateNight.c >= 0.8, '');
  }
  // the work that tests them: heavy work exhausted or after dark is a risk; a hurt there bears it out
  {
    const sim = S.createSim(6); S.runFor(sim, 3600); const s = sim.settlers[1];
    S.assignTask(sim, s, 'gather'); s.m.energy = 20;
    for (let i = 0; i < 4000 && !(s.dayRisk && s.dayRisk.overwork); i++) { s.m.energy = 20; S.step(sim); }
    check('heavy work on an empty tank is a risk the overwork belief weighs that evening', !!(s.dayRisk && s.dayRisk.overwork), JSON.stringify(s.dayRisk));
  }
  // an old save: each lesson learned becomes a belief as sure as its number was far along
  {
    const sim = S.createSim(7), snap = S.snapshot(sim), L = D.LESSONS;
    for (const q of snap.settlers) { delete q.beliefs; delete q.dayRisk; delete q.dayHarm; q.lessons = {}; q.exp = {}; }
    snap.settlers[0].lessons.overwork = { v: (L.overwork.start + L.overwork.target) / 2, times: 1, day: 3 };
    snap.settlers[1].lessons.lateNight = { v: L.lateNight.target, times: 2, day: 4 };
    const r = S.restore(snap), a = r.settlers[0].beliefs.overwork, b = r.settlers[1].beliefs.lateNight;
    check('a save from before the beliefs loads its lessons as beliefs (half way: 50%, at the target: 100%), the old fields gone',
      Math.abs(a.c - 0.5) < 1e-9 && b.c === 1 && b.since === 4 && !('lessons' in r.settlers[0]) && !('exp' in r.settlers[0]) && Object.keys(r.settlers[2].beliefs).length === 0, JSON.stringify([a, b]));
  }
  // a wash gives way to a critical need (the soaks: a nine-hour walk to wash took a hunger meter to 0); sleep does not
  {
    const BR = await import('../src/brain.js'), sim = S.createSim(8); S.runFor(sim, 8 * 3600); const s = sim.settlers[2];
    S.assignTask(sim, s, 'bathe'); s.task.pinned = false; const k0 = s.task.kind; s.m.hunger = 5; BR.checkInterrupts(sim, s); const k1 = s.task.kind;
    S.assignTask(sim, s, 'sleep'); s.task.pinned = false; const k2 = s.task.kind; s.m.hunger = 5; BR.checkInterrupts(sim, s); const k3 = s.task.kind;
    S.assignTask(sim, s, 'bathe'); s.task.pinned = false; s.m.hunger = 90; sim.t = Math.floor(sim.t / 86400) * 86400 + 23.5 * 3600; BR.checkInterrupts(sim, s); const k4 = s.task.kind;
    check('a wash gives way to a critical hunger, not to a bedtime; a sleep does not give way (' + [k0, k1, k2, k3, k4].join(' > ') + ')', k0 === 'bathe' && k1 === 'eat' && k2 === 'sleep' && k3 === 'sleep' && k4 === 'bathe', [k0, k1, k2, k3, k4].join());
  }
  // a whole game: beliefs are learned and some doubted, and a save mid-game plays on the same
  {
    const sim = S.createSim(1); S.runFor(sim, 40 * 86400);
    const learn = sim.chronicle.filter((e) => e.type === 'learn').length, doubt = sim.chronicle.filter((e) => e.type === 'doubt').length;
    check('seed 1 to day 40: ' + learn + ' beliefs learned and ' + doubt + ' doubted in the chronicle; every confidence between 0 and 1',
      learn >= 3 && doubt >= 1 && sim.settlers.every((q) => Object.values(q.beliefs).every((b) => b.c > 0 && b.c <= 1)), JSON.stringify({ learn, doubt }));
  }
});

for (const s of sections) {
  if (only.length && !only.includes(s.name)) continue;
  console.log('[' + s.name + ']');
  try { await s.fn(); } catch (e) { fails++; console.log('  FAIL ' + s.name + ' threw: ' + (e && e.stack || e)); }
}
console.log((fails ? 'SIM-TESTS: RED' : 'SIM-TESTS: GREEN') + ` (${passes} passed, ${fails} failed)`);
process.exit(fails ? 1 : 0);
