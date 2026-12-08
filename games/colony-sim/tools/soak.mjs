#!/usr/bin/env node
// Colony Sim - whole games past phase 1, with the invariants a watcher would see broken.
//   node games/colony-sim/tools/soak.mjs [--seeds 1,2,3] [--days 70] [--every 10] [--quiet]
// run.mjs stops when phase 1 is done; this keeps going (the call is made as soon as phase 1 ends)
// and reports, per seed:
//   - failed and abandoned tasks by what was being done (task kind and the step's act), worst days;
//   - hours by task kind after phase 1 (how the camp spends its time), and hours with no task;
//   - the food store's low and high after phase 1 (and day 12), when the low came, hours under 10 meals and the lowest hunger meter (the store can run low while
//     everyone eats what is brought in), the largest stock entries at the end;
//   - the water cask's low after phase 1, the hours it was dry (under 1 L) and the lowest thirst meter;
//   - every goal's progress at the end, and goals whose progress stayed flat for 8+ days;
//   - a non-finite number anywhere in the state (checked every game day): a FAIL;
//   - validateSnap on a snapshot every game day: a FAIL if it throws;
//   - a save at day --every multiples restored and run one more day beside the original: the two
//     must end at the same simHash, or it is a FAIL.
// Exit 1 if any seed has a FAIL. Made by /colony-harden's first run (2026-12-08) from the scratch
// runners of the paths session; the numbers it prints are the ones .claude/notes/colony-harden-log.md
// compares between runs.
import { DONE as PATH_DONE } from '../src/paths.js';
import { createSim, step, goalDone, callMainland, snapshot, validateSnap, restore, simHash, mealUnits, TICK, DAY } from '../src/sim.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const SEEDS = String(arg('seeds', '1,2,3')).split(',').map(Number), DAYS = +arg('days', 70), EVERY = +arg('every', 10), QUIET = !!arg('quiet', false);
const H = TICK / 3600;

function nonFinite(o, path, out, depth = 0) {
  if (out.length > 4 || depth > 12 || o == null) return;
  if (typeof o === 'number') { if (!Number.isFinite(o)) out.push(path); return; }
  if (typeof o !== 'object') return;
  for (const k in o) nonFinite(o[k], path + '.' + k, out, depth + 1);
}
// sim.goals is the board's list of goal ids; a goal's progress is its sites' (done or the share of hours worked)
const goalProg = (sim, g) => {
  if (goalDone(sim, g)) return 1;
  const xs = sim.sites.filter((x) => x.goal === g);
  // a path counts finished stretches, as the goals board does (its hours run out long before its edge logs come)
  const share = (x) => x.done ? 1 : x.path ? x.path.segs.filter((g) => g.st >= PATH_DONE).length / x.path.segs.length : Math.min(1, x.prog / (x.hours || 1));
  return xs.length ? xs.reduce((a, x) => a + share(x), 0) / xs.length : 0;
};

let failed = 0;
for (const seed of SEEDS) {
  const t0 = Date.now(), sim = createSim(seed), fails = [], seen = new WeakSet(), hours = {}, flags = [];
  let lo = 1e9, hi = 0, lastDay = -1, msPhase1 = null, twin = null, phaseDay = null, loDay = null, under10 = 0, hungerLo = 100, thirstLo = 100, waterLo = 1e9, dryH = 0;
  const goalHist = {};
  for (const e of sim.events) seen.add(e);
  const before = new Map();
  for (let k = 0, end = DAYS * DAY / TICK; k < end; k++) {
    for (const s of sim.settlers) { const T = s.task; before.set(s.id, T ? T.kind + (T.steps[T.i] ? '/' + (T.steps[T.i].act || T.steps[T.i].type || '?') : '') : null); }
    step(sim);
    if (sim.phase1 && !sim.call) { callMainland(sim); if (msPhase1 == null) { msPhase1 = Date.now() - t0; phaseDay = (sim.t / DAY).toFixed(1); } }
    for (let i = sim.events.length - 1; i >= 0 && !seen.has(sim.events[i]); i--) {
      const e = sim.events[i]; seen.add(e);
      if (e.type === 'fail' || e.type === 'abandon') fails.push({ d: Math.floor(e.t / DAY), what: (e.type === 'abandon' ? 'abandon ' : '') + (before.get(e.sid) || '?') });
    }
    const day = sim.t / DAY;
    if (day > 12 && sim.phase1) {   // after phase 1 (the founders' hunger before it is the design)
      for (const s of sim.settlers) { const kk = s.task ? s.task.kind : '(none)'; hours[kk] = (hours[kk] || 0) + H; }
      const m = mealUnits(sim); if (m < lo) { lo = m; loDay = day; } hi = Math.max(hi, m); if (m < 10) under10 += H;
      for (const s of sim.settlers) if (!s.aboard && s.m.hunger < hungerLo) hungerLo = s.m.hunger;
      for (const s of sim.settlers) if (!s.aboard && s.m.thirst != null && s.m.thirst < thirstLo) thirstLo = s.m.thirst;
      if (sim.water != null) { waterLo = Math.min(waterLo, sim.water); if (sim.water < 1) dryH += TICK / 3600; }
    }
    const d = Math.floor(day);
    if (d !== lastDay) {
      lastDay = d;
      const snap = snapshot(sim), bad = [];
      nonFinite(snap, 'sim', bad);
      if (bad.length) flags.push(`day ${d}: non-finite ${bad.join(', ')}`);
      try { validateSnap(snap); } catch (e) { flags.push(`day ${d}: ${e.message}`); }
      for (const g of sim.goals) (goalHist[g] = goalHist[g] || {})[d] = goalProg(sim, g);   // keyed by day: goals join the board late
      if (d > 0 && d % EVERY === 0 && d + 1 <= DAYS) {
        const copy = restore(JSON.parse(JSON.stringify(snap)));
        const a = sim.tick, n = DAY / TICK;
        // run the copy one day; the original is checked when it reaches the same tick
        for (let j = 0; j < n; j++) { step(copy); if (copy.phase1 && !copy.call) callMainland(copy); }
        twin = { tick: a + n, hash: simHash(copy), day: d };
      }
    }
    if (twin && sim.tick === twin.tick) {
      const T = twin; twin = null;
      const h = simHash(sim);
      if (h !== T.hash) flags.push(`day ${T.day}: a save restored ran to a different state a day later`);
    }
  }
  // flat goals: open goals whose progress moved less than 1% over any 8 days after day 12
  const flat = [];
  for (const [id, h] of Object.entries(goalHist)) {
    if (!sim.goals.includes(id) || goalDone(sim, id)) continue;
    for (let d = 12; d + 8 <= DAYS; d++) if (h[d] != null && h[d + 8] != null && h[d] > 0 && h[d] < 1 && h[d + 8] - h[d] < 0.01) { flat.push(`${id} ${Math.round(h[d] * 100)}% days ${d}-${d + 8}`); break; }
  }
  const byWhat = {}, byDay = {};
  for (const f of fails) { byWhat[f.what] = (byWhat[f.what] || 0) + 1; byDay[f.d] = (byDay[f.d] || 0) + 1; }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  const ms = Date.now() - t0;
  console.log(`seed ${seed}: ${DAYS} days in ${(ms / 1000).toFixed(0)} s (${(ms / DAYS).toFixed(0)} ms a game day; phase 1 done day ${phaseDay ?? '-'}), ${sim.settlers.length} settlers`);
  console.log(`  failed/abandoned tasks: ${fails.length}; by what: ${top(byWhat, 8).map(([k, v]) => k + ' ' + v).join(', ')}`);
  console.log(`  worst days: ${top(byDay, 4).map(([k, v]) => 'day ' + k + ' ' + v).join(', ')}`);
  if (!QUIET) console.log(`  hours after phase 1: ${top(hours, 12).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', ')}`);
  console.log(`  food after phase 1: ${lo === 1e9 ? '-' : Math.round(lo) + '-' + Math.round(hi) + ' meals (low on day ' + loDay.toFixed(1) + '; ' + under10.toFixed(0) + ' h under 10); lowest hunger meter ' + hungerLo.toFixed(0)}; water after phase 1: ${waterLo === 1e9 ? '-' : 'cask low ' + waterLo.toFixed(1) + ' L, ' + dryH.toFixed(0) + ' h dry, lowest thirst meter ' + thirstLo.toFixed(0)}; stock top: ${top(sim.stock, 6).map(([k, v]) => k + ' ' + v).join(', ')}`);
  console.log(`  goals: ${sim.goals.map((g) => g + ' ' + Math.round(goalProg(sim, g) * 100) + '%').join(', ')}`);
  if (flat.length) console.log(`  flat goals: ${flat.join('; ')}`);
  for (const f of flags) console.log('  FAIL ' + f);
  if (flags.length) failed++;
}
console.log(failed ? `SOAK: RED (${failed} of ${SEEDS.length} seeds)` : `SOAK: GREEN (${SEEDS.length} seeds, ${DAYS} days)`);
process.exit(failed ? 1 : 0);
