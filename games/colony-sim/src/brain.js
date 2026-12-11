// brain.js — what each settler decides to do: their needs, the leader's assignments,
// lessons learned by trial and error, refusals, and the player's orders (controls A and B).
import { TUNE, BUILDINGS, GOALS, LESSONS, REFUSALS, LEARNED, TOOLS, SLEEP_ORDER, BATH_DEPTH, FOUNDERS, NEWCOMERS, WATER_AT, hhmm } from './data.js';
import { nearestPassable, WALK } from './nav.js';
import { COVER, coverAt, heightAt } from './island-terrain.js';
import { rnd, hourOf, dayOf, event, say, site, built, cabinsBuilt, cabinsLeft, cabinBed, inCabin, goalDone, goalOpen, mealUnits, foodTarget, foodCount, preempt, dropCarry, wanted, readyParts, partCount, nextPart, sourceOf, takeFromStock, callMainland, known, carriedBy, bucketsWant, heldPile, shortHaulLeft } from './sim.js';
import { patchesOf, PATCH, POIS } from './patches.js';
import { pathPlan, pathCost, pathHours, pathJobs, pathDrop, segFrame, blockAt, clearItem, poiLabel, STAGE, STAGES, PATH } from './paths.js';
import { BATHE_FIT, BED, EDGE_FIT, LASH, POUR, SWIM, TUB_FIT, TUB_LADDER, passPlace, rungsOf } from './anim-moves.js';
import { SHOWER, SHOWER_LADDER_Z } from './structures.js';
import { pierPlan, pierCost, pierAt, partsOf, shownOf, ladderOf } from './pier.js';
import { scarpStairs } from './steps.js';
import { scrumFor } from './scrum.js';
import { criticalNeeds, scoreOptions, pickOrder, optionLabel } from './utility.js';
import { LOG_CLASSES, STONES, isLog, isStone, logClass, addTo, addAll, countOf, roomFor, describe, labelOf, rockBlocks, SMALL_ROCK } from './materials.js';
import { treePieces, fallenPieces, treeLimbs, limbPieces, freedByCut } from './trees.js';

const HOUR = 3600, DAYS = 86400;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ------------------------------ lessons ------------------------------ */
export function lessonParam(s, key) { return s.lessons[key] ? s.lessons[key].v : LESSONS[key].start; }
export const learned = (s, key) => !!s.lessons[key];
export function learnChance(s) { return clamp(0.15 + 0.04 * ((s.attrs.INT + s.attrs.WIS) / 2 - 10), 0.1, 0.6); }
export function learnEvent(sim, s, key) {
  const L = LESSONS[key]; if (!L) return false;
  s.exp[key] = (s.exp[key] || 0) + 1;
  // the same mistake again makes the lesson likelier to stick
  if (rnd(sim, 'learn/' + s.id).next() >= Math.min(0.9, learnChance(s) * (1 + 0.3 * (s.exp[key] - 1)))) return false;
  const cur = lessonParam(s, key), v = cur + 0.6 * (L.target - cur);
  const first = !s.lessons[key];
  s.lessons[key] = { v, times: (s.lessons[key] ? s.lessons[key].times : 0) + 1, day: dayOf(sim) };
  s.stats.learned++;
  event(sim, s, 'learn', s.name + (first ? ' learned: ' : ' refined: ') + L.label + ' (' + L.fmt(v) + ').');
  if (first) say(sim, s, LEARNED[key], 'learn');
  if (key === 'groundSit' && first && !goalDone(sim, 'seats') && sim.goals.indexOf('seats') !== 1) {
    // CD, 2026-12-05: sore and dirty from the bare ground, they learn; the leader puts the log seats
    // near the top of the goals (second, after whatever is first)
    const lead = sim.settlers.find((o) => o.role === 'leader') || s, i = sim.goals.indexOf('seats');
    if (i >= 0) sim.goals.splice(i, 1);
    sim.goals.splice(Math.min(1, sim.goals.length), 0, 'seats');
    say(sim, lead, 'Enough sitting in the dirt. Some log seats round the fire, next.', 'say');
    event(sim, lead, 'goal', lead.name + ' put log seats near the top of the goals.');
  }
  if (key === 'dullTools' && s.role === 'leader' && !goalDone(sim, 'toolbench')) {
    const i = sim.goals.indexOf('toolbench'); if (i > 0) { sim.goals.splice(i, 1); sim.goals.unshift('toolbench'); }
    else if (i < 0) sim.goals.unshift('toolbench');
    say(sim, s, 'These tools are getting dangerous. The tool bench comes first now.', 'say');
    event(sim, s, 'goal', s.name + ' moved the tool bench to the top of the goals.');
  }
  return true;
}

/* ------------------------------ deciding ------------------------------ */
// A settler decides what to do next when what they were doing ends (think), and is interrupted only by a
// critical need (checkInterrupts): the utility AI of ADR 0002's step E2 (utility.js). The leader's job and
// the player's orders come in through the job option (jobTask); a need past its lesson's line that the
// settler has learned to look after is refused to be put off (learnedNeed).
export const isMealtime = (h) => (h >= 6.8 && h < 8.2) || (h >= 12 && h < 13.6) || (h >= 18.6 && h < 20.2);
const NEED_KINDS = new Set(['pee', 'poo', 'sleep', 'eat', 'drink', 'bathe', 'rest', 'collapse', 'persevere', 'home']);

// The job, as think() used to take it after the needs: the morning scrum (before a job of their own a need cut
// short, which resumes after; the CD's orders first), a paused task resumed, an order of the CD's, or the
// leader's next work (a job whose task cannot be made, no tree in reach or nothing to carry, is skipped for
// the next best). Null when there is nothing to do.
function jobTask(sim, s) {
  if (scrumFor(sim, s) && !(s.plan[0] && (s.plan[0].owner === 'player' || s.plan[0].pinned))) { const T = makeTask(sim, s, 'scrum'); if (T) return T; }
  while (s.plan.length) {
    const it = s.plan[0];
    if (it.steps) {                                                    // a preempted task resumes,
      // unless a tool it still needs is held by another settler or out with one (a paused task claims no
      // tool): then it gives way, rather than being walked back to and failed on. Its site, tree or log keeps
      // what was done, for whoever comes next. Found by step E2's soaks: with the camp fed the paths are on,
      // and "tool held" on resumed path and chop work went from 22 to 205 failures on seed 1 by day 70
      const T = s.plan.shift();
      if (T.steps.some((st, j) => j >= T.i && st.do === 'work' && st.tool && !st.optTool && sim.tools[st.tool] && !toolFree(sim, st.tool, s))) { event(sim, s, 'giveway', null); continue; }
      return T;
    }
    if (it.owner === 'player' || it.pinned) { s.plan.shift(); const T = makeTask(sim, s, it.kind, it.opts || {}); if (T) { T.pinned = !!it.pinned; T.owner = 'player'; return T; } continue; }
    break;
  }
  const o = {};
  for (let i = 0; i < 3; i++) { const k = nextWork(sim, s, o); if (!k) break; const T = makeTask(sim, s, k.kind, k.opts || {}); if (T) return T; if (i === 0) o.skip = k.kind; else o.skip2 = k.kind; }
  return null;
}
const jobLabel = (sim, s) => { const it = s.plan[0]; return it ? it.label || LABEL[it.kind] || it.kind : scrumFor(sim, s) ? LABEL.scrum : 'Their job'; };
// The task for a scored option, or null when it cannot be made now
function optionTask(sim, s, x, crit) {
  if (x.kind === 'job') return jobTask(sim, s);
  if (x.kind === 'idle') return makeTask(sim, s, 'idle');
  const c = crit.find((q) => q.kind === x.kind);
  return makeTask(sim, s, x.kind, { need: { kind: x.kind, why: c ? c.why : null, lesson: c ? c.lesson : null } });
}
// What the settler panel shows of the last decision: the top five options and their scores
function remember(sim, s, opts, chose) {
  s.mind = { t: sim.t, chose: chose ? chose.kind : null, top: opts.slice(0, 5).map((x) => ({ kind: x.kind, label: optionLabel(x), score: Math.round(x.score * 1000) / 1000, why: x.why.map(([k, u, g]) => [k, Math.round(u * 100) / 100, Math.round(g * 100) / 100]), sched: Math.round(x.parts.sched * 100) / 100, travel: Math.round(x.parts.travel * 1000) / 1000 })) };
}

export function think(sim, s) {
  const crit = criticalNeeds(sim, s), opts = scoreOptions(sim, s, { crit, job: jobLabel(sim, s) });
  let T = null, chose = null;
  for (const x of pickOrder(sim, s, opts)) { T = optionTask(sim, s, x, crit); if (T) { chose = x; break; } }
  if (!T) T = makeTask(sim, s, 'idle');
  remember(sim, s, opts, chose);
  T.started = sim.t; s.task = T;
  forecast(sim, s);
}

// Keep a short "what I plan to do next" list: the player's own items stay put, the leader's are refreshed.
function forecast(sim, s) {
  s.plan = s.plan.filter((it) => it.steps || it.owner === 'player' || it.pinned);
  const k1 = nextWork(sim, s, { dry: true, skip: s.task && s.task.kind });
  if (k1) s.plan.push({ id: sim.nextId++, kind: k1.kind, label: LABEL[k1.kind] || k1.kind, owner: 'leader', opts: k1.opts });
  const k2 = nextWork(sim, s, { dry: true, skip: k1 && k1.kind, skip2: s.task && s.task.kind });
  if (k2 && (!k1 || k2.kind !== k1.kind)) s.plan.push({ id: sim.nextId++, kind: k2.kind, label: LABEL[k2.kind] || k2.kind, owner: 'leader', opts: k2.opts });
  if (s.plan.length > 8) s.plan.length = 8;
}

// Called every 5 game minutes: a critical need interrupts work, unless the player pinned it. Which need
// it answers first is scored among the critical ones (a meal and a drink both due: the nearer, the more
// urgent). A bedtime does not cut an exploring trip short (it has its own way home).
export function checkInterrupts(sim, s) {
  const T = s.task; if (!T || NEED_KINDS.has(T.kind)) return;
  if (T.steps && T.steps[T.i] && T.steps[T.i].wet) return;   // in the pond: out of it first (pondSwim)
  if (shortHaulLeft(sim, s, T)) return;                       // nearly there with a load: set it down at the end (8c-i½)
  // out late, far from camp
  if (dist(s, (nightCamp(sim, s) || sim.lay).fire) > 110 && hourOf(sim) >= lessonParam(s, 'farAtDusk') && hourOf(sim) < 23 && !T.pinned && (T.kind !== 'explore' || learned(s, 'farAtDusk'))) {
    preempt(sim, s, makeTask(sim, s, 'home')); return;
  }
  const crit = criticalNeeds(sim, s).filter((c) => !(c.why === 'bedtime' && (T.pinned || T.kind === 'explore')));
  if (!crit.length) return;
  if (T.pinned) {
    const L = learnedNeed(sim, s, true);
    if (L) { refuse(sim, s, L.lesson); T.pinned = false; preempt(sim, s, makeTask(sim, s, L.kind, { need: L })); }
    return;                                                    // obeying the player: pushing through
  }
  const kinds = new Set(crit.map((c) => c.kind)), opts = scoreOptions(sim, s, { crit }).filter((x) => kinds.has(x.kind));
  for (const x of opts) { const N = optionTask(sim, s, x, crit); if (N) { remember(sim, s, opts, x); preempt(sim, s, N); return; } }
}

// The first need that a lesson this settler has learned says to look after now, whatever is more urgent
// and whatever the player has put off: a critical one (past its line; with urgentOnly, only those past a
// meter's line, not a bedtime), or, without urgentOnly, one they have learned whose action they would
// choose over their job now (it outscores the job's duty, with no noise).
export function learnedNeed(sim, s, urgentOnly) {
  const crit = criticalNeeds(sim, s, { later: false }).filter((c) => c.lesson && learned(s, c.lesson) && (!urgentOnly || c.why !== 'bedtime'));
  if (crit.length) return { kind: crit[0].kind, urgent: true, lesson: crit[0].lesson, why: crit[0].why };
  if (urgentOnly) return null;
  // (sleep's lesson line is the bedtime, a critical line, above; drinking has no soft one)
  const LES = { eat: 'skipMeal', bathe: 'hygiene' };
  const opts = scoreOptions(sim, s, { crit: [], noise: false, later: false });
  for (const x of opts) {
    if (x.score <= TUNE.u.duty) break;
    if (LES[x.kind] && learned(s, LES[x.kind])) return { kind: x.kind, urgent: false, lesson: LES[x.kind] };
  }
  return null;
}
const planIndex = (s, rec, idx) => {
  if (rec.itemId == null) return idx;
  return s.plan.findIndex((it) => it.id === rec.itemId);
};

function refuse(sim, s, key) {
  s.stats.refusals++;
  say(sim, s, REFUSALS[key], 'refuse');
  event(sim, s, 'refuse', s.name + ' refused: ' + REFUSALS[key]);
}

/* ------------------------------ the leader ------------------------------ */
// Sites for the first open build goals, in the order of the goals board.
function ensureSites(sim) {
  let opened = 0;
  for (const g of sim.goals) {
    const G = GOALS[g]; if (!G || !G.builds || goalDone(sim, g)) continue;
    if (!goalOpen(sim, g)) continue;
    const have = sim.sites.filter((x) => x.goal === g);
    const want = {}; for (const b of G.builds) want[b] = (want[b] || 0) + 1;
    for (const b in want) {
      let n = have.filter((x) => x.type === b).length;
      while (n < want[b]) {
        const B = BUILDINGS[b];
        if (b === 'pier') {
          // the pier off the landing beach (pier.js), its plan kept in the site: hours by its parts
          const P = pierPlan(sim.isl, sim.lay); if (!P) break;
          const site0 = { id: sim.nextId++, type: b, goal: g, x: P.x, z: P.z, yaw: sim.lay.yaw, pier: P, need: pierCost(P), have: {}, prog: 0, hours: 0, done: false };
          site0.hours = Math.round(partsOf(site0).length * TUNE.pierPartHours * 10) / 10;
          sim.sites.push(site0);
        } else if (b === 'path') {
          // a path to a point of interest (paths.js), its stretches kept in the site: hours by their stages
          const P = pathPlan(sim, G.path); if (!P) break;
          const f = segFrame(P.segs[0]);
          sim.sites.push({ id: sim.nextId++, type: b, goal: g, x: f.mx, z: f.mz, yaw: 0, path: P, need: pathCost(P), have: {}, used: {}, prog: 0, hours: pathHours(P), done: false });
        } else if (b === 'steps') {
          // the flight up the scarp (steps.js), its geometry kept in the site: hours by its treads
          const F = scarpStairs(sim.isl, sim.nav); if (!F) break;
          sim.sites.push({ id: sim.nextId++, type: b, goal: g, x: F.x, z: F.z, yaw: F.yaw, stair: F, need: {}, have: {}, prog: 0, hours: Math.round(F.rises.length * TUNE.stepHours * 10) / 10, done: false });
        } else if (b === 'showers') {
          // the three shower stalls by the pond fire, where the island has room (sim.js showersOf)
          const P = sim.lay.showers; if (!P) break;
          sim.sites.push({ id: sim.nextId++, type: b, goal: g, x: P.x, z: P.z, yaw: sim.lay.yaw, need: { ...B.cost }, have: {}, prog: 0, hours: B.hours, done: false });
        } else if (b === 'pondcabin') {
          // a cabin by the pond fire, at the goal's own place where the island has room (sim.js cabinOf)
          const k = G.cabin ?? 0, P = (sim.lay.pondCabins || [])[k]; if (!P) break;
          sim.sites.push({ id: sim.nextId++, type: b, goal: g, cabin: k, x: P.x, z: P.z, yaw: sim.lay.yaw, need: { ...B.cost }, have: {}, prog: 0, hours: B.hours, done: false });
        } else if (b === 'pondfire') {
          // the camp by the pond's fire, where the island has room for it (sim.js pondCampOf)
          const P = sim.lay.pondCamp; if (!P) break;
          sim.sites.push({ id: sim.nextId++, type: b, goal: g, x: P.fire.x, z: P.fire.z, yaw: sim.lay.yaw, need: { ...B.cost }, have: {}, prog: 0, hours: B.hours, done: false });
        } else {
          const pos = sim.lay.slots[b];
          sim.sites.push({ id: sim.nextId++, type: b, goal: g, x: pos.x, z: pos.z, yaw: pos.yaw, need: { ...B.cost }, have: {}, prog: 0, hours: B.hours, done: false });
        }
        n++;
      }
    }
    if (++opened >= 2) break;
  }
}
// Work for a fed camp: the paths, and the builds marked `fed` (the shower stalls), held together (pathsOn)
export const waitsFed = (x) => x.type === 'path' || !!(BUILDINGS[x.type] && BUILDINGS[x.type].fed);
// a fed build that is not a path: out by the pond (the shower stalls), where the leader does not go to work
const awayFed = (x) => waitsFed(x) && x.type !== 'path';
export const activeSites = (sim, all) => sim.sites.filter((x) => !x.done && sim.goals.includes(x.goal) && (!waitsFed(x) || all || pathsOn(sim))).sort((a, b) => sim.goals.indexOf(a.goal) - sim.goals.indexOf(b.goal));
// Paths are work for a fed camp (assumed, not decided). Four of them would take every spare hour, so
// while the food store is under 80% of its target (until it is back at 95%) the paths are held:
//  - the gatherers stop cutting wood and quarrying for them and carrying out to them, and once the
//    other builds lack nothing put food ahead of the rest (nextWork);
//  - the architects, once the other builds and their planks and rope are seen to, forage while the
//    store is under 70%, and above it go on with the stages and the carrying the things already cut
//    allow (archOn), since held they would only rest;
//  - the snares are checked by one settler at a time (foodJob).
// Measured on seeds 1-6 to day 70 (TODO.md § Colony Sim, step 6): with no hold the camp went hungry for
// good (seed 1: food 0 from day 24 to 60); a hold at 50/70% still let seed 2 sit at 0 for weeks, because
// a path's logs leave the stack and its buffer is cut again ahead of food. With all of it the store
// stays at 20-58 meals and the first path is done by about day 56.
const PATHS_HOLD = 0.8, PATHS_GO = 0.95;
export function pathsOn(sim) {
  const f = mealUnits(sim), t = foodTarget(sim);
  if (sim.pathsHeld && f >= t * PATHS_GO) sim.pathsHeld = false;
  else if (!sim.pathsHeld && f < t * PATHS_HOLD) sim.pathsHeld = true;
  return !sim.pathsHeld;
}
// What the builds still need that the stack and the loose piles cannot supply: logs by size
// (a longer log of the right size will do, cut down), stone as large blocks (a block splits into
// two slabs, a slab into four cubes) and lengths of rope. Returns { logs: { L, M, S, K }, wood, stone, rope }.
// The paths come last: their wood and stone count only once the other builds lack nothing (a path's
// small logs otherwise kept the gatherer from the large ones the pier's planks wanted).
// In three tiers: the builds that do not wait for a fed camp, then those that do and are not paths (the
// shower stalls: counted with the paths, their one large log for the tubs' planks was lost among the
// paths' hundreds of small ones and never felled, soak 2026-12-09), then the paths.
export function shortfall(sim) {
  const lacks = (q) => q.wood || q.stone || q.rope || q.plank;
  const first = shortOf(sim, 0), fed = activeSites(sim).filter(waitsFed);
  if (lacks(first) || !fed.length) return first;
  if (fed.some((x) => x.type !== 'path')) { const second = shortOf(sim, 1); if (lacks(second)) return second; }
  return { ...shortOf(sim, 2), paths: true };
}
// tier: 0 the builds that do not wait for a fed camp, 1 those and the fed builds that are not paths, 2 all
function shortOf(sim, tier) {
  const need = {}, takes = (x) => !waitsFed(x) || (tier >= 1 && x.type !== 'path') || tier >= 2, paths = tier >= 2;
  for (const x of activeSites(sim)) if (takes(x)) for (const k of wanted(x)) addTo(need, k, 1);
  // look one goal ahead so the gatherer is never idle at a hand-over
  const next = sim.goals.find((g) => GOALS[g] && GOALS[g].builds && !goalDone(sim, g) && !sim.sites.some((x) => x.goal === g));
  if (next && (tier >= 1 || !GOALS[next].builds.some((b) => BUILDINGS[b].fed))) for (const b of GOALS[next].builds) addAll(need, BUILDINGS[b].cost);
  // the buckets still to make: a plank and a length of rope each (one being made has taken its own)
  if (!paths) { const n = bucketsToMake(sim); if (n) { addTo(need, 'plank', n); addTo(need, 'rope', n); } }
  const avail = { ...sim.stock };
  for (const p of sim.piles) addAll(avail, p.load);
  for (const s of sim.settlers) if (s.carry && s.carry.load) addAll(avail, s.carry.load);
  // planks the stack lacks are large 4 ft logs to rip at the tool bench (TUNE.planksPerLog a log)
  const plank = Math.max(0, (need.plank || 0) - (avail.plank || 0));
  if (plank) addTo(need, 'L4', Math.ceil(plank / TUNE.planksPerLog));
  const logs = { L: 0, M: 0, S: 0, K: 0 };
  const keys = Object.keys(need).filter(isLog).sort((a, b) => +b.slice(1) - +a.slice(1));   // longest first
  for (const k of keys) for (let n = need[k]; n > 0; n--) if (!takeFromStock(avail, k)) logs[logClass(k)]++;
  // stone only splits down: a block makes slabs or cubes, never the other way. Largest first; what
  // is missing is counted in the large blocks a quarrier brings (a slab is half one, a cube an eighth)
  let lack = 0;
  for (const [k, per] of [['sL', 1], ['sM', 2], ['sS', 8]]) {
    let n = Math.max(0, (need[k] || 0) - (avail[k] || 0));
    if (k === 'sS' && n) { const m = Math.min(avail.sM || 0, Math.ceil(n / 4)); avail.sM = (avail.sM || 0) - m; n = Math.max(0, n - 4 * m); }
    if (k !== 'sL' && n) { const l = Math.min(avail.sL || 0, Math.ceil(n / per)); avail.sL = (avail.sL || 0) - l; n = Math.max(0, n - per * l); }
    if (k === 'sL') avail.sL = Math.max(0, (avail.sL || 0) - (need.sL || 0));
    lack += n / per;
  }
  return { logs, wood: logs.L + logs.M + logs.S + logs.K, stone: Math.ceil(lack - 1e-9), rope: Math.max(0, (need.rope || 0) - (avail.rope || 0)), plank };
}
// Logs by size worth cutting now: what the builds lack, or, if the stack is low, the buffer
function woodWanted(sim, sh) {
  const w = { ...sh.logs };
  for (const c of LOG_CLASSES) {
    let have = 0; for (const k in sim.stock) if (isLog(k) && k[0] === c) have += sim.stock[k];
    w[c] = Math.max(w[c], TUNE.logBuffer[c] - have);
  }
  return w;
}
const anyWanted = (w) => LOG_CLASSES.some((c) => w[c] > 0);
export function leaderTick(sim) {
  offerSteps(sim);
  offerPier(sim);
  offerExplore(sim);
  offerBuckets(sim);
  offerPondCamp(sim);
  offerShowers(sim);
  offerStallBuckets(sim);
  offerCabin(sim);
  offerPaths(sim);
  ensureSites(sim);
  for (const s of sim.settlers) if (s.delay) for (const k in s.delay) if (s.delay[k] <= sim.t) delete s.delay[k];
}

// Once phase 1 is done and the scarp has been seen, the leader puts steps up it on the goals board,
// once (taken off, it stays off; the CD can put it back), if this island has a flight there.
// Once the call's crate has landed, the leader puts exploring the island on the goals board, once
// (the CD's phase 2 brief: "others can explore for... POIs"), unless all four are known already.
function offerExplore(sim) {
  if (sim.exploreOffered || !sim.tools.sledge || sim.goals.includes('explore') || goalDone(sim, 'explore')) return;
  sim.exploreOffered = sim.t;
  sim.goals.push('explore');
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  say(sim, lead, 'There is more to this island than our beach. Fresh water, fruit. Let us find it.', 'say');
  event(sim, lead, 'goal', lead.name + ' put exploring the island on the goals board.');
}
// Once a point of interest is known and the crate has brought the tiller, the rake and the tamper, the
// leader puts a path to it on the goals board (the CD's phase 2 brief), in the order they became known.
// A place there is no way to yet (the pond above the scarp before the steps) is tried again a day on.
function offerPaths(sim) {
  if (!sim.tools.tiller) return;
  sim.pathOffered ??= {};
  const when = (k) => (k === 'pond' ? sim.discovered.pond : sim.known[k]);
  for (const k of POIS.filter((q) => known(sim, q)).sort((a, b) => when(a) - when(b))) {
    const g = 'path-' + k, o = sim.pathOffered[k];
    if (o === true || sim.goals.includes(g) || goalDone(sim, g)) continue;
    if (o != null && sim.t - o < 24 * HOUR) continue;
    if (!pathPlan(sim, k)) { sim.pathOffered[k] = sim.t; continue; }
    sim.pathOffered[k] = true;
    sim.goals.push(g);
    const lead = sim.settlers.find((q) => q.role === 'leader') || sim.settlers[0];
    say(sim, lead, 'We will be going to the ' + poiLabel(k) + ' a lot. Let us make a proper path there.', 'say');
    event(sim, lead, 'goal', lead.name + ' put a path to the ' + poiLabel(k) + ' on the goals board.');
  }
}
function offerSteps(sim) {
  if (sim.stepsOffered || !sim.phase1 || !sim.discovered.pond || sim.goals.includes('steps') || goalDone(sim, 'steps')) return;
  sim.stepsOffered = sim.t;
  if (!scarpStairs(sim.isl, sim.nav)) return;
  sim.goals.push('steps');
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  say(sim, lead, 'The long way round the scarp takes half a day. Let us cut steps up it, by the falls.', 'say');
  event(sim, lead, 'goal', lead.name + ' put steps up the scarp on the goals board.');
}
// Once the call's crate has landed (its sledgehammer, saws and planer) and the tool bench stands, the
// leader puts a pier with a ladder on the goals board, once (the CD's phase 2 brief), if this beach
// has a place for one (pier.js).
function offerPier(sim) {
  if (sim.pierOffered || !sim.tools.sledge || !built(sim, 'toolbench') || sim.goals.includes('pier') || goalDone(sim, 'pier')) return;
  sim.pierOffered = sim.t;
  if (!pierPlan(sim.isl, sim.lay)) return;
  sim.goals.push('pier');
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  say(sim, lead, 'With the sledgehammer and the saws we can build a pier, out to where the fish are bigger.', 'say');
  event(sim, lead, 'goal', lead.name + ' put a pier with a ladder on the goals board.');
}
// Once the pond is known and the tool bench and the crate's saws and planer are there, the leader puts a
// pair of buckets on the goals board (the CD's phase 2 brief: "Once they find freshwater source, they will
// build buckets using planks and rope"; the CD, 2026-12-08: "One pair of buckets initially"). Another
// pair, to TUNE.bucketsMax, once settlers have gone to the pond for water with none to carry it in
// TUNE.bucketShortN times in TUNE.bucketShortDays days ("if they learn of any reasons they might need
// more buckets, then the leader might identify this high-level need and add the task").
// Once the shower stalls are built, the leader asks for one more pair of buckets, to be kept at the
// stalls (the CD's answers, 2026-12-08: the bather fills the tub with a pair from the pond; assumed, not
// decided: a pair kept there, so a bather by the pond need not fetch the camp's from the beach)
function offerStallBuckets(sim) {
  if (sim.stallBucketsOffered || !built(sim, 'showers')) return;
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  sim.stallBucketsOffered = sim.t; sim.bucketsWanted = Math.min(TUNE.bucketsMax, bucketsWant(sim) + 2);
  if (!sim.goals.includes('buckets')) sim.goals.push('buckets');
  say(sim, lead, 'The showers want a pair of buckets of their own, kept out there by the pond.', 'say');
  event(sim, lead, 'goal', lead.name + ' asked for a pair of buckets for the showers (' + sim.bucketsWanted + ' in all).');
}
function offerBuckets(sim) {
  const lead = () => sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  if (!sim.bucketsOffered && known(sim, 'pond') && built(sim, 'toolbench') && sim.tools.planer) {
    sim.bucketsOffered = sim.t; sim.bucketsWanted = Math.max(sim.bucketsWanted || 0, TUNE.bucketsFirst);
    if (!sim.goals.includes('buckets')) sim.goals.push('buckets');
    say(sim, lead(), 'The pond water is good. Let us cooper a pair of buckets, in case we ever need to carry it home.', 'say');
    event(sim, lead(), 'goal', lead().name + ' put a pair of buckets on the goals board.');
  }
  sim.bucketShort = (sim.bucketShort || []).filter((t) => sim.t - t < TUNE.bucketShortDays * DAYS);
  if (sim.bucketShort.length >= TUNE.bucketShortN && sim.bucketsWanted < TUNE.bucketsMax && sim.buckets.length >= sim.bucketsWanted) {
    sim.bucketsWanted = Math.min(TUNE.bucketsMax, sim.bucketsWanted + 2); sim.bucketShort = [];
    if (!sim.goals.includes('buckets')) sim.goals.push('buckets');
    say(sim, lead(), 'We keep walking to the pond for water with nothing to carry it home in. Another pair of buckets.', 'say');
    event(sim, lead(), 'goal', lead().name + ' asked for another pair of buckets (' + sim.bucketsWanted + ' in all).');
  }
}
// Once the pond is known and the first pair of buckets is made, the leader puts a camp by the pond on the
// goals board, once (phase 3; the CD's answers, 2026-12-08: "Pond known + buckets", "Whoever works there",
// cabins at both camps, the fire and sleeping rough first). Taken off, it stays off; the CD can put it back.
function offerPondCamp(sim) {
  if (sim.pondCampOffered || !known(sim, 'pond') || (sim.buckets || []).length < TUNE.bucketsFirst || sim.goals.includes('pondcamp') || goalDone(sim, 'pondcamp')) return;
  sim.pondCampOffered = sim.t;
  if (!sim.lay.pondCamp) return;
  // ahead of the paths, which come after every other build (§ paths): the leader opens two builds at a
  // time in board order, and behind four paths it was never begun (seeds 1-6, 2026-12-08)
  const k = sim.goals.findIndex((g) => g.startsWith('path-'));
  sim.goals.splice(k < 0 ? sim.goals.length : k, 0, 'pondcamp');
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  say(sim, lead, 'The pond has the best water on the island. A fire there, and whoever works out that way can sleep by it instead of walking home.', 'say');
  event(sim, lead, 'goal', lead.name + ' put a camp by the pond on the goals board.');
}
// Once the pond fire is built, the leader puts three shower stalls on the board, once, ahead of the paths
// as the camp was (phase 3, item 8b; the CD's answers, 2026-12-08: the bather fills the tub, a shower
// cleans to 100% and is quick, everyone uses them by choice). Taken off, it stays off.
function offerShowers(sim) {
  if (sim.showersOffered || !built(sim, 'pondfire') || sim.goals.includes('showers') || goalDone(sim, 'showers')) return;
  sim.showersOffered = sim.t;
  if (!sim.lay.showers) return;
  const k = sim.goals.findIndex((g) => g.startsWith('path-'));
  sim.goals.splice(k < 0 ? sim.goals.length : k, 0, 'showers');
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  say(sim, lead, 'Three stalls by the pond fire, each with a tub over it. Fill it from the pond, pull the lever, and wash in fresh water.', 'say');
  event(sim, lead, 'goal', lead.name + ' put three shower stalls on the goals board.');
}
// The cabin by the pond (phase 3, item 8c-i; the CD's answers, 2026-12-09: "Demand based, like how many
// settlers are working near enough to there regularly, leader observes and identifies the need for new
// lodgings and adds it to the task board. Also other settlers might wish they had a cabin there and mention
// it to the leader which either gets it on the leaders radar (if not already there) or increases the
// perceived priority for it"). The leader keeps count of the nights slept rough by the pond fire (sim.js
// FX.wake: the ones he sleeps out there himself, and the beds he sees empty at home) over the last
// TUNE.cabinDays days; each wish a settler says to him (tellLeader) counts TUNE.cabinWish nights more. At
// TUNE.cabinNeed he puts a cabin on the board, ahead of the paths as the camp and the stalls were; taken off,
// it stays off. Then another (8c-ii(b)), on the same rules, once the one before is built: a night slept
// rough out there with a cabin built means its beds were full, and only the nights and wishes since the
// last was finished count. Each at its own place (sim.js cabinOf), as many as the island has room for, up
// to CABINS.max. Assumed, not decided: the numbers (data.js), the window, counting from the last finished.
const kept = (sim, t) => sim.t - t < TUNE.cabinDays * DAYS;
export const CABIN_GOALS = Object.keys(GOALS).filter((g) => GOALS[g].cabin != null).sort((a, b) => GOALS[a].cabin - GOALS[b].cabin);
// when the last cabin was finished (-Infinity before the first)
const cabinSince = (sim) => sim.sites.reduce((m, x) => (x.type === 'pondcabin' && x.done ? Math.max(m, x.doneT ?? 0) : m), -Infinity);
export const cabinNeed = (sim) => { const t0 = cabinSince(sim), n = (a) => a.filter((t) => kept(sim, t) && t > t0).length; return n(sim.roughNights) + TUNE.cabinWish * n(sim.cabinWishes); };
function offerCabin(sim) {
  sim.roughNights = sim.roughNights.filter((t) => kept(sim, t)); sim.cabinWishes = sim.cabinWishes.filter((t) => kept(sim, t));
  for (const s of sim.settlers) if (s.wish && !kept(sim, s.wish.t)) delete s.wish;
  // the next to offer: the first, and then one more for each offered after it
  const more = sim.cabinMore || [], k = sim.cabinOffered ? 1 + more.length : 0, g = CABIN_GOALS[k];
  if (!g || !(sim.lay.pondCabins || [])[k] || !built(sim, 'pondfire') || sim.goals.includes(g) || goalDone(sim, g)) return;
  if (k > 0 && !goalDone(sim, CABIN_GOALS[k - 1])) return;
  if (cabinNeed(sim) < TUNE.cabinNeed) return;
  if (k === 0) sim.cabinOffered = sim.t; else sim.cabinMore = [...more, sim.t];
  const at = sim.goals.findIndex((q) => q.startsWith('path-'));
  sim.goals.splice(at < 0 ? sim.goals.length : at, 0, g);
  const t0 = cabinSince(sim), lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  const n = sim.roughNights.filter((t) => t > t0).length, w = sim.cabinWishes.filter((t) => t > t0).length;
  say(sim, lead, (n === 1 ? 'A night' : n + ' nights') + ' on the ground by the pond this week' + (k ? ' with the beds full' : '') + (w ? ', and I keep hearing about it' : '') + (k ? '. We build another cabin out there.' : '. We build a cabin out there, with beds.'), 'say');
  event(sim, lead, 'goal', lead.name + ' put ' + (k ? 'another' : 'a') + ' cabin by the pond on the goals board (' + n + ' night' + (n === 1 ? '' : 's') + ' slept rough out there in ' + TUNE.cabinDays + ' days' + (k ? ', its beds full' : '') + (w ? ', ' + w + ' wish' + (w === 1 ? '' : 'es') + ' for one' : '') + ').');
}
// A settler's wish for a cabin by the pond, said to the leader when they are near each other and both awake
// (sim.js social): it counts toward the need he sees (offerCabin), and once the cabin is on the board it
// moves it up a place, past the next goal ahead of it that is not done yet (the CD's "increases the
// perceived priority for it"), but never past a food goal or one already begun: moved past the shower
// stalls while they were going up, the cabin took every delivery and no stalls were built by day 70 on six
// seeds (2026-12-09). Assumed, not decided.
const begun = (sim, g) => sim.sites.some((x) => x.goal === g && !x.done && (x.prog > 0 || countOf(x.have) > 0));
export function tellLeader(sim, s, lead) {
  const w = s.wish; delete s.wish;
  if (!w || w.k !== 'cabin' || !cabinsLeft(sim)) return;
  s.wished = sim.t;   // said once a week at most (sim.js FX.wake)
  sim.cabinWishes.push(sim.t);
  const full = cabinsBuilt(sim).length > 0;
  say(sim, s, full ? 'Another night on the ground by the pond, the cabin full. Another one out there would be something.' : 'Another night on the ground by the pond. A cabin out there would be something.', 'say');
  // the cabin on the board and not built yet, if there is one (the next is offered only once the last is built)
  const g = CABIN_GOALS.find((q) => sim.goals.includes(q) && !goalDone(sim, q)), i = g ? sim.goals.indexOf(g) : -1;
  let j = i - 1; while (j >= 0 && goalDone(sim, sim.goals[j])) j--;
  if (i > 0 && j >= 0 && !(GOALS[sim.goals[j]] && GOALS[sim.goals[j]].food) && !begun(sim, sim.goals[j])) {
    sim.goals.splice(i, 1); sim.goals.splice(j, 0, g);
    say(sim, lead, 'You are not the first to say so. The cabin goes up the board.', 'say');
    event(sim, lead, 'goal', s.name + ' asked ' + lead.name + ' for a cabin by the pond; ' + lead.name + ' moved it up the goals board.');
  }
}
// The camp s is nearer, the pond's once its fire is built: where they sleep, rest and head back to when
// out late (the CD, 2026-12-08: each settler sleeps at the camp nearer their day's work, on the ground by
// the pond fire until it has cabins). Null for the camp on the beach.
export function nearCamp(sim, s) {
  const pc = sim.lay.pondCamp;
  return pc && built(sim, 'pondfire') && dist(s, pc.fire) < dist(s, sim.lay.fire) ? pc : null;
}
// Where s spends the night: the nearer camp, unless that is the pond's and they slept rough last night
// and are under TUNE.roughE energy, when the bed at the beach wins ("to save travel time at the expense
// of discomfort": the CD's brief); but under TUNE.roughWalkE, too tired for the walk, they sleep rough
// again. With no such rule two rough nights running wore settlers down to collapse (seeds 1 and 3,
// 2026-12-08); with no floor one set off home at 22:00 at 10% and walked until 2 in the morning at 1%
// (seed 1). Assumed, not decided.
export function nightCamp(sim, s) {
  const P = nearCamp(sim, s), e = s.m.energy;
  return P && s.sleep && s.sleep.slot === 'pond' && e < TUNE.roughE && e >= TUNE.roughWalkE ? null : P;
}
// (a site with all its parts there is always buildable: one stopped under 0.05 h short of done was
// otherwise never offered again, and seed 44 sat at 99% of a lean-to for 20 days)
const archOn = (sim, s) => !!s && s.role === 'architect' && mealUnits(sim) >= foodTarget(sim) * 0.7;
export const buildable = (sim, s) => activeSites(sim, archOn(sim, s)).filter((x) => (x.type === 'path' ? !!x.path && pathJobs(sim, x, null).length > 0 : readyFrac(x) * x.hours > x.prog + 0.05 || (readyFrac(x) === 1 && x.prog < x.hours)));
const LOOKOUT_DAYS = 3;
const readyFrac = (x) => readyParts(x) / partCount(x);
// Can something the site wants be taken from the stack, as it is or split / cut down?
const canSupply = (sim, k) => !!sourceOf(sim.stock, k) || (k === 'sM' && sim.stock.sL > 0) || (k === 'sS' && (sim.stock.sM > 0 || sim.stock.sL > 0));
const notPathFirst = (xs) => xs.filter((x) => x.type !== 'path').concat(xs.filter((x) => x.type === 'path'));
const deliverable = (sim, s) => notPathFirst(activeSites(sim, archOn(sim, s))).find((x) => wanted(x).some((k) => canSupply(sim, k)));
// A tool is free if nobody holds it and no one else's task still has a step that needs it. A step takes its
// tool only when it starts, so without the second half two settlers both set off to fish with the one spear
// and the second gave up at the shore: 100-140 failed fishing trips a game (found by /colony-harden,
// 2026-12-08).
const claimed = (sim, k, s) => sim.settlers.some((q) => q !== s && q.task && q.task.steps.some((st, j) => j >= q.task.i && st.tool === k));
const toolFree = (sim, k, s) => (sim.tools[k].by == null || sim.tools[k].by === s.id) && !claimed(sim, k, s);
// Planks wanted, a bench to make them at, its saw and planer free and a large log to rip
const canPlank = (sim, s, sh) => sh.plank > 0 && built(sim, 'toolbench') && !!sim.tools.saw && toolFree(sim, 'saw', s) && toolFree(sim, 'planer', s) && !!sourceOf(sim.stock, 'L4');
// a loose pile anyone may tidy: not being tidied, and not set down for a haul its settler will come back to
const freePile = (sim, p) => !sim.world.reserved['p' + p.id] && !heldPile(sim, p);
const anyPile = (sim) => sim.piles.some((p) => freePile(sim, p));
const trapsReady = (sim) => sim.traps.some((t) => t.catch || sim.t - (t.checked || t.set) > 20 * HOUR);
const rawFood = (sim) => foodCount(sim, 'meat') + foodCount(sim, 'fish');

export function nextWork(sim, s, o = {}) {
  const skip = (k) => o.skip === k || o.skip2 === k;
  const sh = shortfall(sim), food = mealUnits(sim), target = foodTarget(sim), h = hourOf(sim), N = sim.settlers.length;
  const B = buildable(sim, s), D = deliverable(sim, s);
  const pick = (...opts) => { for (const [cond, kind] of opts) if (cond && !skip(kind)) return { kind }; return null; };
  // the morning scrum before the day's work, once their needs are seen to (W3b-2, scrum.js: think() puts needs
  // first, so the wake, the meal and the bathroom come before it)
  if (!skip('scrum') && scrumFor(sim, s)) return { kind: 'scrum' };
  const foodJob = () => {
    // one round of the snares at a time: a second checker walks the same snares for nothing (seen on
    // seed 2 in phase 2, three or four at once while the store was empty)
    if (trapsReady(sim) && !sim.settlers.some((o) => o !== s && o.task && o.task.kind === 'checktraps')) return 'checktraps';
    if (sim.traps.length < 4) return 'trap';
    if (toolFree(sim, 'spear', s) && h < 17.5) return 'fish';
    return 'forage';
  };
  const W = woodWanted(sim, sh), wood = anyWanted(W);
  const allBuilt = !sim.goals.some((g) => GOALS[g] && !GOALS[g].food && !GOALS[g].buckets && !goalDone(sim, g));
  if (allBuilt && s.role !== 'leader' && s.role !== 'hunter' && food < target + 10 && !skip('forage')) {
    if (s.role === 'gatherer' && toolFree(sim, 'spear', s) && h < 17.5 && !skip('fish')) return { kind: 'fish' };
    return { kind: 'forage' };
  }
  const lowTool = TOOLS.some((k) => sim.tools[k].cond < Math.max(55, lessonParam(s, 'dullTools')));
  // water for the cask before anything else on the list (assumed, not decided): the still's pot filled
  // by whoever is free first but the hunter, who is out after food
  if (s.role !== 'hunter' && !skip('still') && stillWanted(sim, s).length) return { kind: 'still', opts: { pots: stillWanted(sim, s) } };
  // and pond water in the buckets when the stills cannot keep the cask (fetchWanted: rare by design)
  if (!skip('fetch') && fetchWanted(sim, s)) return { kind: 'fetch' };
  // and a pair of buckets out to the shower stalls, once the camp has made them (offerStallBuckets)
  if (s.role !== 'leader' && s.role !== 'hunter' && !skip('stallBuckets') && stallBucketsWanted(sim, s)) return { kind: 'stallBuckets' };
  if (s.role === 'leader') {
    const sad = sim.settlers.find((o2) => o2 !== s && o2.m.mood < 50 && o2.act !== 'sleep');
    return pick(
      [((h >= 6 && h < 7.5) || (h >= 17.6 && h < 19.2) || (h >= 11.5 && h < 12.3)) && (rawFood(sim) > 0 || (foodCount(sim, 'meal') < N && foodCount(sim, 'berries') >= 3)), 'cook'],
      [built(sim, 'dryrack') && rawFood(sim) > 2 && foodCount(sim, 'meal') >= N * 2, 'dry'],
      [sad && s.m.mood > 55, 'cheer'],
      [s.m.mood < 70 && h > 14, 'rest'],
      [built(sim, 'toolbench') && lowTool, 'maintain'],
      [anyPile(sim), 'tidy'],
      // not out to the shower stalls, to carry or to build: the leader cooks, and out at the pond the
      // mealtimes went by and the catch spoiled (seed 3: 54 meals to nothing in a day, soak 2026-12-09)
      [D && !awayFed(D), 'deliver'],
      [B.length && !awayFed(B[0]) && !sim.settlers.some((o2) => o2.role === 'architect' && o2.task && o2.task.kind === 'build' && o2.task.site === B[0].id) , 'build'],
      [food < target * (allBuilt ? 1.2 : 0.6), 'forage'],
      [sh.rope > 0, 'rope'],
      [sh.stone > 0, 'gather'],
      [true, 'rest'],
    );
  }
  if (s.role === 'hunter') {
    const explore = !sim.discovered.pond && food >= N * 4 && h >= 6 && h < 8.5 && dayOf(sim) >= 2;
    // once the steps are built, a morning up them every few days to look out over the island (assumed,
    // not decided: the hunter, every LOOKOUT_DAYS, with food in hand)
    const steps = sim.sites.find((x) => x.type === 'steps' && x.done);
    const lookout = steps && food >= N * 4 && h >= 6 && h < 8.5 && dayOf(sim) >= (sim.lookoutDay || 0) + LOOKOUT_DAYS;
    // phase 2's exploring goal (the CD's brief): the hunters set out in the morning to look over ground
    // nobody has seen, two at most at a time (assumed, not decided); until 10:00, after the morning scrum (W3b-2)
    const scout = sim.goals.includes('explore') && goalOpen(sim, 'explore') && food >= N * 2 && h >= 6 && h < 10
      && sim.settlers.filter((o) => o !== s && o.task && o.task.kind === 'scout').length < 2;
    return pick(
      [explore, 'explore'],
      [scout, 'scout'],
      [lookout, 'lookout'],
      [food < target + 4, foodJob()],
      [sh.stone > 0, 'gather'],
      [D, 'deliver'],
      [sh.wood > 0 && toolFree(sim, 'axe', s), 'chop'],
      [B.length, 'build'],
      [true, foodJob()],
    );
  }
  if (s.role === 'gatherer') {
    return pick(
      [sh.wood > 0 && toolFree(sim, 'axe', s), 'chop'],
      [sh.stone > 0, 'gather'],
      // then food while the paths wait for it (pathsOn; held, their needs are out of the shortfall): a
      // path's logs leave the stack, and the stack's buffer would otherwise be cut again ahead of food
      // (seed 2 went without for two weeks)
      [sim.pathsHeld && food < target, foodJob()],
      [anyPile(sim), 'tidy'],
      [D, 'deliver'],
      [B.length, 'build'],
      [wood && toolFree(sim, 'axe', s), 'chop'],
      [food < target, foodJob()],
      [true, 'gather'],
    );
  }
  // architect
  return pick(
    // the other builds, and the planks and rope they want, before a path (a path can take every spare
    // hour: the pier's planks waited on one for a week)
    [B.some((x) => !waitsFed(x)), 'build'],
    [D && !waitsFed(D), 'deliver'],
    [canPlank(sim, s, sh), 'planks'],
    [sh.rope > 0, 'rope'],
    [canCooper(sim, s), 'cooper'],
    // and the stone and wood they lack (the pier's large logs are felled by the architects as much as the
    // gatherers: with the architects on a path the pier waited weeks for them)
    [!sh.paths && sh.stone > 0, 'gather'],
    [!sh.paths && sh.wood > 0 && toolFree(sim, 'axe', s), 'chop'],
    // then foraging, ahead of the paths, while they wait for food and the store is low (pathsOn)
    [sim.pathsHeld && food < target * 0.7, 'forage'],
    [B.length, 'build'],
    [D, 'deliver'],
    [built(sim, 'toolbench') && lowTool, 'maintain'],
    [sh.stone > 0, 'gather'],
    [anyPile(sim), 'tidy'],
    [sh.wood > 0 && toolFree(sim, 'axe', s), 'chop'],
    [food < target * 0.7, 'forage'],
    [true, 'rest'],
  );
}

/* ------------------------------ tasks ------------------------------ */
export const LABEL = {
  sleep: 'Sleep', collapse: 'Collapsed', persevere: 'Get back to camp', eat: 'Eat', pee: 'Pee', poo: 'Bathroom',
  bathe: 'Wash', stallBuckets: 'Take buckets to the showers', rest: 'Rest by the fire', chop: 'Cut wood', gather: 'Gather stone', forage: 'Forage berries',
  fish: 'Fish from the shore', trap: 'Set a snare', checktraps: 'Check the snares', cook: 'Cook', dry: 'Dry meat and fish',
  deliver: 'Bring materials to a build', build: 'Build', tidy: 'Tidy up loose materials', cheer: 'Talk with someone',
  maintain: 'Sharpen the tools', drink: 'Drink', fetch: 'Fetch water from the pond', cooper: 'Make a bucket', still: 'Fill the still with sea water', rope: 'Make rope', planks: 'Make planks', scrum: 'Morning scrum at the fire', explore: 'Scout inland', scout: 'Explore the island', lookout: 'Look out from above the falls', home: 'Head back to camp', idle: 'Take a breather',
};
const go = (to, label, extra) => ({ do: 'go', to: { x: to.x, z: to.z }, label, ...extra });
// A step keeps only the point it faces, never the thing: a live tree, rock or fire held in a step went into
// every save as a copy, so a loaded game no longer matched the one saved (found by /colony-harden,
// 2026-12-08). A settler to face is named by id (faceSid) and looked up when it is used, since they move.
const work = (act, mins, label, extra) => { const w = { do: 'work', act, mins, label, ...extra }; if (w.face) w.face = { x: w.face.x, z: w.face.z }; return w; };
const nearest = (arr, p, ok) => { let best = null, bd = 1e9; for (const o of arr) { if (!ok(o)) continue; const d = dist(o, p); if (d < bd) { bd = d; best = o; } } return best; };
// the nearest bush with a few berries on it that nobody has claimed (the eat task's last resort)
export const nearestBush = (sim, s) => nearest(sim.isl.bushes, s, (b) => (sim.world.bushes[b.id] ?? b.berries) >= 2 && !sim.world.reserved['b' + b.id]);

// Settler i sleeps under the lean-to SLEEP_ORDER gives them (the founders the big one, newcomers two
// to each small one), by the fire until it is built
// A bed in a cabin by the pond (phase 3, item 8c-ii): first come. One is taken while a settler lies in it
// (s.bed) or has a sleep in hand or in their plan that goes to it; a bed is only for a settler it is made
// for (its top over the aisle floor in zmh-anim's BED.fit at their height). Null if none is free. Beds are
// numbered across the cabins built (sim.js cabinBed), the first cabin's first, so a bed is taken in the
// oldest cabin with one free (8c-ii(b)).
const bedsOf = (T) => (T && T.steps ? T.steps.filter((st) => st.bed != null && st.do === 'pass' && st.name === 'bed-in').map((st) => st.bed) : []);
export function freeBed(sim, s) {
  const C = cabinsBuilt(sim);
  if (!C.length) return null;
  const taken = new Set();
  for (const q of sim.settlers) {
    if (q === s) continue;
    if (q.bed) taken.add(q.bed.i);
    for (const b of [...bedsOf(q.task), ...q.plan.flatMap(bedsOf)]) taken.add(b);
  }
  const sc = (s.look && s.look.height) || 1;
  // their own bed first (still in it, or going to it)
  const own = s.bed ? s.bed.i : bedsOf(s.task)[0];
  const ids = C.flatMap(({ P, k }) => P.beds.map((_, i) => k * P.beds.length + i)), order = own != null && ids.includes(own) ? [own, ...ids] : ids;
  for (const i of order) {
    const b = cabinBed(sim, i), h = (b.top - b.stand.y) / sc;
    if (!taken.has(i) && h >= BED.fit[0] && h <= BED.fit[1]) return { i, h, b };
  }
  return null;
}
export function sleepSpot(sim, s) {
  const lay = sim.lay, i = sim.settlers.indexOf(s);
  const P = nightCamp(sim, s);
  const B = P && freeBed(sim, s);
  if (B) return { at: B.b.stand, place: 'bed', slot: 'cabin', bed: B.i, h: B.h, side: B.b.side, yaw: B.b.yaw };
  if (P) return { at: P.ground[i % P.ground.length], place: 'ground', slot: 'pond' };
  let k = 0, n = i;
  while (k < SLEEP_ORDER.length && n >= BUILDINGS[SLEEP_ORDER[k]].sleeps) { n -= BUILDINGS[SLEEP_ORDER[k]].sleeps; k++; }
  const home = SLEEP_ORDER[k];
  if (home && built(sim, home)) return { at: lay.beds[home][n], place: 'leanto', slot: home };
  return { at: lay.ground[i % lay.ground.length], place: 'ground', slot: 'ground' };
}
// A place by the fire: on the log seats if they are built, on the ground if not
export function seatOf(sim, s) {
  const i = sim.settlers.indexOf(s), on = built(sim, 'seats');
  const p = (on ? sim.lay.seats : sim.lay.groundSeats)[i % 8];
  return { x: p.x, z: p.z, yaw: p.yaw, ground: !on };
}
// A swim in the pond (the CD's four answers, 2026-12-08): wade straight down the bank to water to
// the chest (SWIM.from: 1.25 m at the settler's scale), push off (zmh-anim's swim-off), a lap round the
// pond SWIM_LAP m from its middle (1.7 m deep on every seed: deep enough for the tread, SWIM.deep), tread
// water a while, swim back to where they went in, stand up where the feet touch (swim-stand, made for
// that depth) and wade out. A weak swimmer (Ada) stays where she can stand: she wades in to the chest
// and washes there. Each step in the water is `wet`, so no need pulls a settler out across it.
// Null where the bank on that side is not found (the wash on the bank, as before).
export const SWIM_LAP = 9.5;
const traitsOf = (s) => [...FOUNDERS, ...NEWCOMERS].find((f) => f.name === s.name);
export function pondSwim(sim, s, from) {
  const isl = sim.isl, p = isl.pond, wy = isl.falls.bottom.y + 0.1, sc = (s.look && s.look.height) || 1;
  const a = Math.atan2(from.z - p.z, from.x - p.x), ux = Math.cos(a), uz = Math.sin(a), at = (r) => ({ x: p.x + ux * r, z: p.z + uz * r });
  const deep = (r) => { const q = at(r); return wy - heightAt(isl, q.x, q.z); };
  // the rim (the water's edge) out from the lap, and the place in the bank where the water is to the chest
  let rim = SWIM_LAP; while (rim < p.r + 8 && deep(rim) > 0) rim += 0.02;
  if (deep(rim) > 0) return null;
  let r = rim; while (r > SWIM_LAP + 0.5 && deep(r) < 1.25 * sc) r -= 0.02;
  const d = deep(r) / sc;
  if (d < SWIM.from[0] || d > SWIM.from[1] || r - SWIM.stand * sc - SWIM.push * sc < SWIM_LAP) return null;
  const edge = at(rim + 0.15), W = at(r), y = wy - d * sc, wet = { wet: true };
  const inward = a + Math.PI, out = { x: W.x, z: W.z };
  const steps = [go(edge, 'walk down to the water', { straight: true }), go(W, 'wade in to the chest', { straight: true, ...wet })];
  const weak = (traitsOf(s)?.weaknesses || []).includes('Weak swimmer');
  if (weak) {
    steps.push(work('bathe', 30, 'wash standing in the pond', { fx: 'bathe', pond: true, water: wy, outdoor: false, meters: [], ...wet }));
  } else {
    const lap = [];
    for (let k = 1; k <= 24; k++) { const b = a + (k / 24) * 2 * Math.PI; lap.push({ x: p.x + Math.cos(b) * SWIM_LAP, z: p.z + Math.sin(b) * SWIM_LAP }); }
    const stand = at(r - SWIM.stand * sc);
    steps.push({ do: 'pass', name: 'swim-off', at: { x: W.x, y, z: W.z }, yaw: inward, h: d, label: 'push off into a swim', ...wet },
      { do: 'swim', path: lap, y: wy, label: 'swim a lap of the pond', ...wet },
      work('tread', 10, 'tread water', { fx: 'bathe', pond: true, swimY: wy, outdoor: false, meters: [], ...wet }),
      { do: 'swim', path: [stand], y: wy, label: 'swim back to where they went in', ...wet },
      { do: 'pass', name: 'swim-stand', at: { x: stand.x, y, z: stand.z }, yaw: a, h: d, label: 'stand up where the feet touch', ...wet });
  }
  steps.push(go(edge, 'wade out', { straight: true, ...wet }));
  return steps;
}

export function bathroomSpot(sim, s) {
  const lat = sim.sites.find((x) => x.type === 'latrine' && x.done);
  if (dist(s, sim.lay.fire) < 70) {
    if (lat) return lat;
    return nearestPassable(sim.nav, sim.lay.at(26 + (s.id % 2) * 4, -24 + s.id * 14));
  }
  // a spot 7 m off, turned until it is clear of the cabins by the pond (one fell in a cabin's wall: 8c-ii(b))
  let q = null;
  for (let k = 0; k < 9 && (k === 0 || (q && inCabin(sim, q))); k++) { const a = s.id * 2.1 + k * 0.7; q = nearestPassable(sim.nav, { x: s.x + 7 * Math.cos(a), z: s.z + 7 * Math.sin(a) }); }
  return q;
}

/* ------------------------------ water ------------------------------ */
// Water (the CD's answers, 2026-12-08): a thirst meter; water brought on the boat in a cask by the
// fire, then sea water boiled in the pot and its steam caught on a leaf that drips into a cup (the
// still); and, once the pond is found, a drink from the hands at its bank. The pond's is the only
// fresh water a settler drinks from (assumed, not decided: the river below it is left for later).
export const caskAt = (sim) => sim.lay.at(...WATER_AT.cask);
export const potAt = (sim, k = 0) => sim.lay.at(...WATER_AT.pots[k]);
// Where to kneel at the pond for a drink or to fill a vessel, on the side toward `from`: the bank just
// out of the water, and the water's level against the feet there (EDGE_FIT); null where the bank on
// that side is not found.
export function pondEdge(sim, from) {
  const isl = sim.isl, p = isl.pond, wy = isl.falls.bottom.y + 0.1;
  const a = Math.atan2(from.z - p.z, from.x - p.x), at = (r) => ({ x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r });
  let rim = SWIM_LAP; while (rim < p.r + 8 && wy - heightAt(isl, at(rim).x, at(rim).z) > 0) rim += 0.02;
  for (let r = rim; r < rim + 1; r += 0.02) {
    const q = at(r), w = wy - heightAt(isl, q.x, q.z);
    if (w >= EDGE_FIT[0] && w <= 0.02) return { edge: q, w, water: wy, toward: nearestPassable(sim.nav, { x: p.x + (from.x - p.x) * 0.06 + Math.cos(a) * p.r, z: p.z + (from.z - p.z) * 0.06 + Math.sin(a) * p.r }), face: { x: p.x, z: p.z } };
  }
  return null;
}
// Where a settler would drink now: the pond's bank once it is known, for a settler nearer it than the
// camp (out that way already: the pond is a long walk from camp until a path is built) or for anyone
// once the cask is dry (the CD, 2026-12-08: "if they ... desperately need freshwater, then they might
// choose to go to the pond"), and the cask while it holds a cupful; null when there is no water to be had.
export function waterFor(sim, s) {
  const cask = caskAt(sim), wet = (sim.water || 0) >= 0.2;
  const pond = known(sim, 'pond') ? sim.isl.pond : null;
  if (pond && (!wet || (dist(s, pond) < dist(s, cask) && dist(s, pond) < 150))) return 'pond';
  return wet ? 'cask' : null;
}
/* ------------------------------ buckets ------------------------------ */
// (the CD's answers, 2026-12-08) The architect coopers the buckets the leader wants (offerBuckets); pond
// water is fetched in them only when the camp's state calls for it, "it should be easy enough in general
// to distill their own water from the beach, so they won't really be fetching fresh water and hauling it
// back to the beach camp": a thirsty settler at camp whose cask is dry takes them along to the pond (the
// drink task), and anyone takes them when the stills cannot keep the cask, with no fire to boil on and
// not enough in it for the camp to drink while someone walks there and back (fetchWanted). The stills
// stay: the leader takes them down only once he sees buckets doing better, which this camp, a three hour
// walk from the pond, cannot show (phase 3's camp by the pond, TODO.md).
export const bucketsToMake = (sim) => (sim.goals.includes('buckets') ? Math.max(0, bucketsWant(sim) - sim.buckets.length - sim.settlers.filter((o) => o.task && o.task.kind === 'cooper' && o.task.makings).length) : 0);
const canCooper = (sim, s) => bucketsToMake(sim) > 0 && built(sim, 'toolbench') && !!sim.tools.saw && (sim.stock.plank || 0) >= 1 && (sim.stock.rope || 0) >= 1
  && !sim.settlers.some((o) => o !== s && o.task && o.task.kind === 'cooper' && bucketsToMake(sim) <= 1);
// The buckets s may take: not carried, not another's to take, nearest first, two (a hand each); the
// camp's, or (stall) the pair kept at the shower stalls (atStalls)
export function bucketsFor(sim, s, stall = false) {
  const taken = new Set(sim.settlers.filter((o) => o !== s).flatMap((o) => [o.task, ...o.plan].filter((T) => T && T.buckets).flatMap((T) => T.buckets)));
  const where = (b, k) => (b.x == null ? sim.lay.at(...WATER_AT.bucket(k)) : { x: b.x, z: b.z });
  return sim.buckets.map((b, k) => ({ b, at: where(b, k) })).filter(({ b }) => !carriedBy(sim, b.id) && !taken.has(b.id) && atStalls(sim, b) === stall)
    .sort((p, q) => dist(s, p.at) - dist(s, q.at)).slice(0, 2).map(({ b }) => b.id);
}
// Whether to fetch pond water now (as work): the pond known, a bucket free, by day, and the stills unable
// to keep the cask: dry, or no fire to boil on (the campfire not built; when fuel comes in, a fire out)
// and less in the cask than the camp drinks while a trip there and back is walked, half again.
export const stillsUp = (sim) => built(sim, 'campfire');
export function fetchWanted(sim, s) {
  if (!known(sim, 'pond') || !bucketsFor(sim, s).length) return false;
  const h = hourOf(sim); if (h < 6 || h >= 18) return false;
  const w = sim.water || 0;
  if (w < 0.2) return true;
  if (stillsUp(sim)) return false;
  const trip = (2 * 1.3 * dist(caskAt(sim), sim.isl.pond)) / (WALK * HOUR), drink = sim.settlers.length * TUNE.thirstAwake * TUNE.litrePerThirst;
  return w < drink * trip * 1.5;
}
// The steps of a water run: the buckets taken up where they stand (at home by the cask, or where they
// were put down), carried to the pond's bank, a drink there if wanted, each filled (zmh-anim's fill,
// made for the water's level), carried home and poured into the cask (pour, made for its mouth: the
// cask's head, POUR.h), and set down at home.
function fetchSteps(sim, s, T, S, ids, E, drink) {
  const lay = sim.lay, home = [], out = [];
  for (const id of ids) { const b = sim.buckets.find((q) => q.id === id); (b.x == null ? home : out).push(b); }
  T.label = 'Fetch water from the pond'; T.buckets = ids.slice(); T.keepCarry = true;
  if (home.length) S.push(go(lay.at(...WATER_AT.pour), home.length > 1 ? 'pick up the buckets' : 'pick up a bucket'), work('pick', 1, 'take them by the bails', { start: 'takeBuckets', ids: home.map((b) => b.id), outdoor: false, meters: [] }));
  for (const b of out) S.push(go(nearestPassable(sim.nav, b), 'go for the bucket left out'), work('pick', 1, 'take it by the bail', { start: 'takeBuckets', ids: [b.id], outdoor: true, meters: [] }));
  if (dist(caskAt(sim), E.edge) > 30) S.push(go(E.toward, 'carry the buckets to the pond'));
  S.push(go(E.edge, 'kneel at the water', { straight: true }));
  if (drink) S.push(work('drinkw', 4, 'drink from the hands', { fx: 'drinkPond', face: E.face, water: E.water, outdoor: true, meters: [] }));
  for (const id of ids) S.push(work('fill', 2, 'fill a bucket', { bucket: id, vessel: 'bucket', fx: 'fillBucket', face: E.face, water: E.water, outdoor: true, meters: [] }));
  S.push(go(lay.at(...WATER_AT.pour), 'carry the water home'));
  for (const id of ids) S.push(work('pour', 1, 'pour a bucket into the cask', { bucket: id, vessel: 'bucket', fx: 'pourBucket', face: caskAt(sim), h: POUR.h, outdoor: false, meters: [] }));
  S.push(work('squat', 1, 'set the buckets down', { fx: 'setBuckets', outdoor: false, meters: [] }));
}
/* ------------------------------ showers ------------------------------ */
// The shower stalls by the pond (phase 3, item 8b-ii; the CD's answers, 2026-12-08): "the bather fills the
// tub", a pair of buckets carried from the pond, climbed up the stall's ladder and tipped in (zmh-anim's
// fill-tub, a bucket at a time); one fill is one shower; a shower is quick, 100% clean and +5 mood (the
// swim stays the fun one); everyone uses them by choice: a settler due a wash walks there from anywhere
// they think it worth the walk (the lesson showerWalk, learned from the showers taken). A pair of buckets
// is kept at the stalls (offerStallBuckets, stallBucketsWanted).
export const atStalls = (sim, b) => b.x != null && !!sim.lay.showers && built(sim, 'showers') && Math.hypot(b.x - sim.lay.showers.x, b.z - sim.lay.showers.z) <= TUNE.stallNear;
// whether s should take a pair of the camp's buckets out to the stalls: the stalls built, every bucket
// the leader wants made, fewer than two kept there, and nobody else on the way with some
export function stallBucketsWanted(sim, s) {
  if (!built(sim, 'showers') || sim.buckets.length < bucketsWant(sim)) return false;
  if (sim.settlers.some((o) => o !== s && [o.task, ...o.plan].some((T) => T && T.kind === 'stallBuckets'))) return false;
  return keptAtStalls(sim) < 2 && bucketsFor(sim, s).length > 0;
}
// the buckets kept at the stalls: there, or in a bather's hands (a bucket taken up is nowhere until put down)
const keptAtStalls = (sim) => sim.buckets.filter((b) => atStalls(sim, b) || (carriedBy(sim, b.id)?.task?.tub != null)).length;
// The stall's tub as zmh-anim's fill-tub is made for it at a settler's scale sc (in the figure's units):
// the ladder, the rung nearest the stall's fill rung on the move's own rungs, the rim and the tub's middle
// held inside TUB_FIT (a settler 0.96 tall finds the rim 1.21 of their units over the rung and the tub
// 0.61 in, just past what the move is made for: played at the nearest it is made for, under 1.5 cm out)
export function tubFor(sc) {
  const L = SHOWER.ladder, h = L.h / sc, fy = L.fillY / sc, cl = (v, [a, b]) => clamp(v, a, b);
  const fill = rungsOf({ h, rung: TUB_LADDER.rung }).reduce((a, y) => (Math.abs(y - fy) < Math.abs(a - fy) ? y : a));
  return { h, fill, rim: fill + cl(SHOWER.tub.rim / sc - fill, TUB_FIT.chest), ahead: cl((SHOWER_LADDER_Z - SHOWER.tub.z) / sc, TUB_FIT.ahead), off: L.off / sc };
}
// Whether s takes a shower for this wash, and where: the stalls built and within the walk s thinks a
// shower worth, a stall nobody else is using (the fullest tub first), and, unless its tub is full, the
// pair kept there and the pond's bank to fill them at. Null for the wash as before.
export function showerPlan(sim, s) {
  const P = sim.lay.showers; if (!P || !built(sim, 'showers')) return null;
  if (dist(s, P) > lessonParam(s, 'showerWalk')) return null;
  const busy = new Set(sim.settlers.filter((o) => o !== s).flatMap((o) => [o.task, ...o.plan]).filter((T) => T && T.tub != null).map((T) => T.tub));
  const free = P.stalls.map((_, i) => i).filter((i) => !busy.has(i)).sort((a, b) => sim.tubs[b].water - sim.tubs[a].water);
  if (!free.length) return null;
  const i = free[0], full = sim.tubs[i].water >= TUNE.tubL - 1e-6;
  if (full) return { i, ids: [], E: null };
  const ids = bucketsFor(sim, s, true), E = pondEdge(sim, P);
  return ids.length >= 2 && E ? { i, ids, E } : null;
}
// The steps of a shower: the pair kept at the stalls taken up, filled at the pond's bank, carried to the
// stall's ladder and set down; a bucket at a time taken up the ladder and tipped into the tub (zmh-anim's
// fill-tub, made for the stall: tubFor) and set down again at the ladder's foot; round to the open front
// and in under the rose, the valve's lever pushed open (zmh-anim's lever, made for the grip's height),
// a shower while the tub runs out (showerMins), the lever pulled shut, and out.
function showerSteps(sim, s, T, S, sh) {
  const P = sim.lay.showers, q = P.stalls[sh.i], gy = heightAt(sim.isl, P.x, P.z), sc = (s.look && s.look.height) || 1;
  T.label = 'Take a shower'; T.tub = sh.i;
  if (sh.ids.length) {
    const F = tubFor(sc), at = { x: q.face.x, y: gy, z: q.face.z }, foot = passPlace('fill-tub', at, P.yaw, sc, F).start;
    T.buckets = sh.ids.slice(); T.keepCarry = true;
    for (const id of sh.ids) { const b = sim.buckets.find((x) => x.id === id); S.push(go(nearestPassable(sim.nav, b), 'go for a bucket kept at the showers'), work('pick', 1, 'take it by the bail', { start: 'takeBuckets', ids: [id], outdoor: true, meters: [] })); }
    S.push(go(sh.E.toward, 'carry the buckets to the pond'), go(sh.E.edge, 'kneel at the water', { straight: true }));
    for (const id of sh.ids) S.push(work('fill', 2, 'fill a bucket', { bucket: id, vessel: 'bucket', fx: 'fillBucket', face: sh.E.face, water: sh.E.water, outdoor: true, meters: [] }));
    S.push(go(nearestPassable(sim.nav, foot), 'carry the water to the shower'), go(foot, 'to the foot of the ladder', { straight: true }),
      work('squat', 1, 'set the buckets down', { fx: 'leaveBuckets', outdoor: true, meters: [] }));
    for (const id of sh.ids) S.push(work('pick', 1, 'take a bucket by the bail', { start: 'takeBuckets', ids: [id], outdoor: true, meters: [] }),
      { do: 'pass', name: 'fill-tub', at, yaw: P.yaw, h: F, label: 'climb the ladder and tip the bucket into the tub', bucket: id, vessel: 'bucket', tub: sh.i, fx: 'pourTub' },
      work('squat', 1, 'set the bucket down', { fx: 'leaveBuckets', outdoor: true, meters: [] }));
  }
  const ahead = { x: q.stand.x + Math.cos(P.yaw) * 2, z: q.stand.z + Math.sin(P.yaw) * 2 };
  // on the stall's slabs (structures.js), the lever's grip over them
  const floor = gy + STONES.sM.size[1], grip = gy + SHOWER.lever.shut[1] - floor;
  S.push(go(nearestPassable(sim.nav, q.front), 'round to the front of the shower'), go(q.stand, 'step in under the rose', { straight: true }),
    work('lever', 3, 'reach up and open the valve', { fx: 'valve', tub: sh.i, open: 1, h: grip, floor, face: ahead, outdoor: false, meters: [] }),
    work('shower', TUNE.showerMins, 'shower', { fx: 'showered', tub: sh.i, floor, face: ahead, outdoor: false, meters: [] }),
    work('lever', 3, 'shut the valve', { fx: 'valve', tub: sh.i, open: 0, back: true, h: grip, floor, face: ahead, outdoor: false, meters: [] }),
    go(q.front, 'step out', { straight: true }));
}
// The stills (assumed, not decided). One to begin with; a second pot comes in the call's crate (one
// still kept four in water, and eight ran the cask dry for most of the game), derived from the crate's
// tools. The pond is a long walk until a path is built, so the stills are the camp's water until 7b's
// buckets bring the pond's.
export const potsOf = (sim) => (sim.tools.sledge ? 2 : 1);
// The pots to fill, [] for none: by day (TUNE.stillUntil) with the campfire built (they boil on it),
// every dry pot that nobody else is taking to the sea, once the water of all of them fits in the cask
// with what is still to come (the pots on the fire and those on their way up), so none runs over. One
// settler takes them all, a pot in each hand: the walk to the sea is most of the work, and a pot taken
// alone while the other waited dry doubled the trips (measured, 2026-12-08).
export function stillWanted(sim, s) {
  const h = hourOf(sim), st = sim.still, per = TUNE.potL / TUNE.stillSea;
  if (!st || !built(sim, 'campfire') || h < 6 || h >= TUNE.stillUntil) return [];
  const away = (k) => sim.settlers.some((o) => o !== s && o.task && o.task.kind === 'still' && (o.task.pots || []).includes(k));
  const pots = [...Array(potsOf(sim)).keys()], dry = pots.filter((k) => st.sea[k] <= 0 && !away(k));
  const coming = st.sea.reduce((a, v) => a + v, 0) / TUNE.stillSea + pots.filter(away).length * per;
  return dry.length && (sim.water || 0) + coming + dry.length * per <= TUNE.caskL ? dry : [];
}

export function makeTask(sim, s, kind, opts = {}) {
  const lay = sim.lay, fire = lay.fire, seat = seatOf(sim, s), sat = { seat: !seat.ground, ground: seat.ground, face: fire };
  const T = { id: sim.nextId++, kind, label: LABEL[kind] || kind, steps: [], i: 0, started: sim.t, owner: opts.owner || 'self' };
  const S = T.steps;
  switch (kind) {
    case 'sleep': {
      const sp = sleepSpot(sim, s), h = hourOf(sim);
      T.label = sp.place === 'bed' ? 'Sleep in the cabin' : sp.place === 'leanto' ? 'Sleep under the lean-to' : sp.slot === 'pond' ? 'Sleep rough by the pond fire' : 'Sleep by the fire';
      // worn out in the daytime: a nap (napped: two hours, or 70% energy). `rested` wakes anyone from 09:00
      // to 18:00 at once, so a sleep there ended the tick it began, and the next began: found 2026-12-08
      // when nights sleeping rough by the pond left a settler exhausted by mid-afternoon (354 sleeps in a day)
      const nap = opts.need && opts.need.why === 'energy' && h >= TUNE.latestWake && h < 18;
      if (nap) T.label = 'Nap' + (sp.place === 'bed' ? ' in the cabin' : sp.slot === 'pond' ? ' by the pond fire' : sp.place === 'leanto' ? ' under the lean-to' : ' by the fire');
      const sleep = (extra) => work('sleep', nap ? 120 : 480, nap ? 'nap' : 'sleep', { place: sp.place, slot: sp.slot, start: 'sleepStart', until: nap ? 'napped' : 'rested', fx: 'wake', outdoor: false, meters: [], ...extra });
      if (sp.place === 'bed') {
        // into the cabin by its door (sim.js cabinRoute) to the aisle beside the bed, into it (zmh-anim's
        // bed-in, made for the bed's top over the aisle floor and its side), asleep on it, and out again
        const at = { x: sp.at.x, y: sp.at.y, z: sp.at.z }, B = { h: sp.h, side: sp.side }, inBed = { inBed: true };
        S.push(go(sp.at, 'walk to bed in the cabin'),
          { do: 'pass', name: 'bed-in', at, yaw: sp.yaw, h: B, bed: sp.bed, label: 'get into bed', ...inBed },
          sleep({ bed: B, floor: at.y, ...inBed }),
          { do: 'pass', name: 'bed-out', at, yaw: sp.yaw, h: B, label: 'get out of bed', ...inBed });
      } else S.push(go(sp.at, 'walk to bed'), sleep());
      break;
    }
    case 'collapse':
      S.push(work('collapsed', 600, 'out cold', { start: 'collapseStart', until: 'recovered', outdoor: false, meters: [] }));
      break;
    case 'persevere':
      S.push(go(seat, 'drag themselves home'), work('sit', 60, 'recover at the fire', { ...sat, each: 'restEach', fx: 'rest', outdoor: false, meters: [] }));
      if (s.m.hunger < 30) S.push(work('eat', 25, 'eat', { fx: 'eat', outdoor: false, meters: [] }));
      if (s.m.thirst < 30 && (sim.water || 0) >= 0.2) { const c = caskAt(sim); S.push(go(sim.lay.at(...WATER_AT.drink), 'drag themselves to the cask'), work('drink', 3, 'drink from the cask', { fx: 'drinkCask', face: c, outdoor: false, meters: [] })); }
      break;
    case 'home': {
      const P = nightCamp(sim, s);
      S.push(go(P ? P.fire : fire, P ? 'walk back to the camp by the pond' : 'walk back to camp'));
      break;
    }
    case 'eat': {
      if (s.carry && s.carry.food && s.carry.item !== 'meat' && dist(s, fire) >= 60 && !(s.packed > 0)) {
        T.label = 'Eat some of what they gathered';
        S.push(work('eat', 10, 'eat from the basket', { fx: 'eatCarry', outdoor: false, meters: [] }));
        break;
      }
      if (s.packed > 0 && dist(s, fire) >= 60) {
        T.label = 'Eat a packed lunch';
        S.push(work('eat', 15, 'eat the packed lunch', { fx: 'eatPacked', outdoor: false, meters: [] }));
        break;
      }
      const ready = foodCount(sim, 'meal') + foodCount(sim, 'dried') + foodCount(sim, 'fish') + foodCount(sim, 'berries') / 4;
      if (ready >= 0.25 && dist(s, fire) < 150) {
        S.push(go(seat, 'walk to the fire'), work('eat', 25, 'eat', { ...sat, fx: 'eat', outdoor: false, meters: [] }));
      } else if (foodCount(sim, 'meat') > 0 && dist(s, fire) < 150) {
        T.label = 'Cook something and eat';
        S.push(go(seat, 'walk to the fire'), work('cook', 20, 'cook', { fx: 'cook', outdoor: false, meters: [], face: fire }), work('eat', 25, 'eat', { ...sat, fx: 'eat', outdoor: false, meters: [] }));
      } else {
        const bush = nearestBush(sim, s);
        if (!bush) return null;
        T.label = 'Eat berries off a bush';
        S.push(go(nearestPassable(sim.nav, bush), 'walk to a berry bush'), work('forage', 15, 'eat berries', { fx: 'eatBerries', bush: bush.id, face: bush, meters: [] }));
      }
      break;
    }
    case 'drink': {
      const where = waterFor(sim, s);
      if (where === 'cask') {
        const c = caskAt(sim);
        T.label = 'Drink from the cask';
        S.push(go(lay.at(...WATER_AT.drink), 'walk to the cask'), work('drink', 3, 'drink a cup of water', { fx: 'drinkCask', face: c, outdoor: false, meters: [] }));
      } else if (where === 'pond') {
        const E = pondEdge(sim, s);
        if (!E) return null;
        // the cask dry and the pond the only water: from camp, take the buckets and bring some home (or,
        // with none free, note it for the leader: bucketShort)
        if ((sim.water || 0) < 0.2 && dist(s, caskAt(sim)) < 40) {
          const ids = bucketsFor(sim, s);
          if (ids.length) { fetchSteps(sim, s, T, S, ids, E, true); break; }
          if (sim.buckets.length) sim.bucketShort.push(sim.t);
        }
        T.label = 'Drink at the pond';
        if (dist(s, E.edge) > 30) S.push(go(E.toward, 'walk to the pond'));
        S.push(go(E.edge, 'kneel at the water', { straight: true }), work('drinkw', 4, 'drink from the hands', { fx: 'drinkPond', face: E.face, water: E.water, outdoor: true, meters: [] }));
      } else return null;
      break;
    }
    case 'fetch': {
      // pond water home in the buckets (fetchWanted), a drink at the pond on the way if wanted
      const E = pondEdge(sim, s), ids = bucketsFor(sim, s);
      if (!E || !ids.length) return null;
      fetchSteps(sim, s, T, S, ids, E, s.m.thirst < 80);
      break;
    }
    case 'stallBuckets': {
      // a pair of the camp's buckets out to the shower stalls, set down by the middle stall's ladder
      const P = sim.lay.showers, ids = bucketsFor(sim, s).slice(0, 2 - keptAtStalls(sim));
      if (!P || !ids.length) return null;
      T.label = 'Take a pair of buckets to the showers'; T.buckets = ids.slice(); T.keepCarry = true;
      for (const id of ids) {
        const b = sim.buckets.find((x) => x.id === id), k = sim.buckets.indexOf(b), p = b.x == null ? lay.at(...WATER_AT.bucket(k)) : b;
        S.push(go(nearestPassable(sim.nav, p), 'go for a bucket'), work('pick', 1, 'take it by the bail', { start: 'takeBuckets', ids: [id], outdoor: true, meters: [] }));
      }
      S.push(go(nearestPassable(sim.nav, P.stalls[1].ladder), 'carry the buckets out to the showers'), work('squat', 1, 'set the buckets down', { fx: 'leaveBuckets', outdoor: true, meters: [] }));
      break;
    }
    case 'cooper': {
      // a bucket coopered at the tool bench (the CD, 2026-12-08: of planks and rope, by the architect):
      // the plank ripped into staves on the sawhorses (the crate's saw), the staves shaved and hollowed
      // on the bench (the planer), raised round the base and the rope hoops driven down (the hammer), the
      // ears bored for the bail (the brace and bit). About an hour and a half a bucket (assumed, not
      // decided); a half-made bucket is drawn on the bench (render.js, zmh-materials' bucketMesh made)
      const b = sim.sites.find((q) => q.type === 'toolbench' && q.done); if (!b) return null;
      const R = lay.right, F = lay.fwd, at = (r, f) => ({ x: b.x + R.x * r + F.x * f, z: b.z + R.z * r + F.z * f });
      const rip = at(2.0, 0.6), plane = at(-0.35, 0.455), top = at(0.65, 0.455);
      S.push(go(lay.pile, 'fetch a plank and a length of rope'), work('pick', 1, 'take a plank and some rope', { start: 'takeMakings', outdoor: false, meters: [] }),
        go(rip, 'carry them to the tool bench'), work('rip', 15, 'rip the plank into staves', { tool: 'saw', attr: 'STR', face: at(3.0, 0.6), outdoor: true }),
        go(plane, 'step up to the bench'), work('plane', 25, 'shave and hollow the staves', { tool: 'planer', attr: 'DEX', face: top, outdoor: true }),
        work('build', 40, 'raise the staves and drive the hoops down', { tool: toolFree(sim, 'hammer', s) ? 'hammer' : null, optTool: true, attr: 'DEX', face: top, outdoor: true, cooper: [0.02, 0.9] }),
        work('drill', 10, 'bore the ears for the bail', { tool: toolFree(sim, 'brace', s) ? 'brace' : null, optTool: true, attr: 'DEX', face: top, fx: 'makeBucket', outdoor: true, cooper: [0.9, 0.99] }));
      break;
    }
    case 'still': {
      // fill the pot with sea water at the water's edge and set it on its hearth stones at the fire (the
      // CD: sea water boiled, the steam caught on an angled leaf that drips into a container: the cask);
      // it boils by itself from there (sim.js stillTick)
      const pots = opts.pots || stillWanted(sim, s), shore = lay.wadeFor(0.06), two = pots.length > 1;
      if (!shore || !pots.length) return null;
      T.pots = pots.slice();
      S.push(go(lay.bath, two ? 'take the pots down to the sea' : 'take the pot down to the sea'), go(shore, 'step into the shallows', { wade: true }));
      for (const k of pots) S.push(work('fill', 2, 'fill the pot with sea water', { pot: k, water: 0, face: { x: shore.x - lay.fwd.x, z: shore.z - lay.fwd.z }, outdoor: true, meters: [] }));
      pots.forEach((k, j) => S.push(go(lay.at(...WATER_AT.tends[k]), j ? 'carry the other pot round' : two ? 'carry the pots up to the fire' : 'carry the pot up to the fire'),
        work('squat', 1, 'set the pot over the fire', { fx: 'potOn', pot: k, face: potAt(sim, k), outdoor: false, meters: [] })));
      break;
    }
    case 'pee': case 'poo': {
      const sp = bathroomSpot(sim, s);
      S.push(go(sp, kind === 'pee' ? 'find a private spot' : 'head for the latrine'), work('squat', kind === 'pee' ? 3 : 8, kind, { fx: kind, outdoor: false, meters: [] }));
      break;
    }
    case 'bathe': {
      // a shower, where the stalls are built and the walk is worth it to this settler (showerPlan)
      const sh = showerPlan(sim, s);
      if (sh) { showerSteps(sim, s, T, S, sh); break; }
      // once the pier is built, down its ladder into the deep water and back up it (assumed, not
      // decided: everyone; zmh-anim's ladder-down and ladder-up made for its height), unless the sea at
      // its foot is deeper than zmh-anim's bathe is made for, for this body (BATHE_FIT; none of seeds
      // 1-30, 0.83-1.32 of a settler's height: the wash then goes back to the beach)
      const pier = sim.sites.find((q) => q.type === 'pier' && q.done && q.pier), sc = (s.look && s.look.height) || 1;
      const foot = pier && (() => { const D = ladderOf(pier.pier), e = passPlace('ladder-down', D.at, D.yaw, sc, D.h / sc).end; return -heightAt(sim.isl, e.x, e.z) / sc; })();
      if (pier && foot <= BATHE_FIT[1]) {
        const P = pier.pier, D = ladderOf(P), up = passPlace('ladder-up', D.at, D.yaw, sc, D.h / sc).start;
        S.push(go(pierAt(P, P.ladder.edge - 0.6, 0), 'walk out to the end of the pier', { pier: pier.id }),
          { do: 'climb', site: pier.id, down: true, label: 'climb down the ladder' },
          work('bathe', 30, 'wash in the sea off the pier', { fx: 'bathe', outdoor: false, meters: [] }),
          go({ x: up.x, z: up.z }, 'swim back to the ladder', { straight: true }),
          { do: 'climb', site: pier.id, down: false, label: 'climb up the ladder' },
          go(fire, 'walk back up'));
        break;
      }
      S.push(go(lay.bath, 'walk down to the sea'));
      const wade = lay.wadeFor(BATH_DEPTH * (s.look.height || 1));
      if (wade) S.push(go(wade, 'wade in', { wade: true }));
      S.push(work('bathe', 30, 'wash in the sea', { fx: 'bathe', outdoor: false, meters: [] }));
      S.push(go(fire, 'walk back up'));   // from the water: the walking map starts at its nearest walkable cell
      break;
    }
    case 'rest': {
      // on the bare ground, only as long as the lesson says they will put up with it; at the nearer camp's fire
      const P = nearCamp(sim, s), st = P ? P.seats[sim.settlers.indexOf(s) % P.seats.length] : seat, on = P ? { seat: false, ground: true, face: P.fire } : sat;
      const mins = on.ground ? Math.min(45, Math.max(10, lessonParam(s, 'groundSit'))) : 45;
      S.push(go(st, 'walk to the fire'), work('sit', mins, on.ground ? 'sit on the ground and rest' : 'sit and rest', { ...on, each: 'restEach', fx: 'rest', outdoor: false, meters: [] }));
      break;
    }
    case 'scrum': {
      // the morning scrum (W3b-2, scrum.js): at the shore fire, sitting until it is over (an hour at most)
      S.push(go(seat, 'walk to the fire for the scrum'), work('sit', 60, 'meet at the fire', { ...sat, start: 'scrumSit', until: 'scrumOver', outdoor: false, meters: [] }));
      break;
    }
    case 'idle': {
      const P = nearCamp(sim, s), st = P ? P.seats[sim.settlers.indexOf(s) % P.seats.length] : seat, on = P ? { seat: false, ground: true, face: P.fire } : sat;
      S.push(go(st, 'wander to the fire'), work('sit', 10, 'catch their breath', { ...on, fx: 'idle', outdoor: false, meters: [] }));
      break;
    }
    case 'chop': {
      // CD, 2026-12-05: walk to a real tree, fell it, then cut it up where it lies over many trips
      if (!toolFree(sim, 'axe', s)) return null;
      const W = woodWanted(sim, shortfall(sim));
      if (!anyWanted(W) && opts.owner !== 'player') return null;
      const all = !anyWanted(W);
      // wood already on the ground first: a felled tree's pieces, a cut limb's
      if (buckTask(sim, s, T, W, all) || limbGroundTask(sim, s, T)) break;
      const job = treeJob(sim, W, all);
      if (!job) return null;
      const tr = job.tree;
      sim.world.reserved['t' + tr.id] = s.id;
      if (job.limb != null) { limbTask(sim, s, T, tr, job.limb); break; }
      const P = treePieces(sim.isl, tr);
      T.label = 'Fell a ' + tr.kind;
      const stand = nearestPassable(sim.nav, { x: tr.x - 1.3, z: tr.z + 0.4 });
      S.push(go(stand, 'walk to a ' + tr.kind), work('chop', P.fellMins, 'fell it', { tool: 'axe', attr: 'STR', fx: 'fell', each: 'treeStanding', tree: tr.id, face: tr, heavy: true, role: 'gatherer' }));
      break;
    }
    case 'gather': {
      // a rock: a large block chipped off with the pick, or two slabs of a small one by hand
      const big = toolFree(sim, 'pick', s);
      const rk = nearest(sim.isl.rocks, lay.pile, (r) => (sim.world.rocks[r.id] ?? rockBlocks(r.s)) > 0 && !sim.world.reserved['r' + r.id] && (big || r.s < SMALL_ROCK) && dist(r, fire) < 220);
      if (!rk) return null;
      sim.world.reserved['r' + rk.id] = s.id;
      const small = rk.s < SMALL_ROCK;
      T.label = small ? 'Pick up stone slabs' : 'Quarry a stone block';
      S.push(go(nearestPassable(sim.nav, { x: rk.x - 0.9, z: rk.z }), 'walk to the rock'),
        work(small ? 'pick' : 'mine', small ? 9 : 25, small ? 'lift two slabs' : 'chip a block off', { tool: small ? null : 'pick', attr: 'STR', fx: 'takeRock', rock: rk.id, small, face: rk, heavy: true, role: 'gatherer' }),
        go(lay.pile, 'carry stone to storage'), work('drop', 1, 'stack it', { fx: 'dropStock', outdoor: false, meters: [] }));
      T.keepCarry = true;
      break;
    }
    case 'tidy': {
      const p = nearest(sim.piles, s, (q) => freePile(sim, q));
      if (!p) return null;
      sim.world.reserved['p' + p.id] = s.id;
      S.push(go(p, 'walk to the loose ' + describe(p.load)), work('pick', 1, 'pick it up', { fx: 'pickPile', pile: p.id, outdoor: false, meters: [] }),
        go(lay.pile, 'carry it to storage'), work('drop', 1, 'stack it', { fx: 'dropStock', outdoor: false, meters: [] }));
      T.keepCarry = true;
      break;
    }
    case 'forage': {
      const bush = nearest(sim.isl.bushes, fire, (b) => (sim.world.bushes[b.id] ?? b.berries) >= 2 && !sim.world.reserved['b' + b.id] && dist(b, fire) < 260);
      if (!bush) {
        // the bushes near camp picked bare: a known fruit patch, up to three of its plants in one trip
        // (patches.js; assumed, not decided: the nearest known patch with fruit, three plants a trip)
        const pk = patchesOf(sim.isl, sim.nav).filter((p) => known(sim, p.kind))
          .map((p) => ({ p, ripe: p.plants.filter((q) => (sim.world.patch[q.id] ?? q.portions) >= 2 && !sim.world.reserved['f' + q.id]) }))
          .filter((o) => o.ripe.length).sort((a, b) => dist(a.p, fire) - dist(b.p, fire))[0];
        if (!pk) return null;
        const take = pk.ripe.slice(0, 3), knife = toolFree(sim, 'knife', s) ? 'knife' : null;
        for (const q of take) {
          sim.world.reserved['f' + q.id] = s.id;
          S.push(go(nearestPassable(sim.nav, q), 'walk to the ' + PATCH[q.kind].label), work('forage', 20, 'pick ' + PATCH[q.kind].label, { tool: knife, optTool: true, attr: 'DEX', fx: 'pickPatch', plant: q.id, face: q, role: 'hunter' }));
        }
        S.push(go(lay.food, 'carry them to the food store'), work('drop', 1, 'store them', { fx: 'dropFood', outdoor: false, meters: [] }));
        T.keepCarry = true;
        break;
      }
      sim.world.reserved['b' + bush.id] = s.id;
      S.push(go(nearestPassable(sim.nav, bush), 'walk to a berry bush'), work('forage', 20, 'pick berries', { tool: toolFree(sim, 'knife', s) ? 'knife' : null, optTool: true, attr: 'DEX', fx: 'pickBerries', bush: bush.id, face: bush, role: 'hunter' }),
        go(lay.food, 'carry them to the food store'), work('drop', 1, 'store them', { fx: 'dropFood', outdoor: false, meters: [] }));
      T.keepCarry = true;
      break;
    }
    case 'fish': {
      if (!toolFree(sim, 'spear', s)) return null;
      // off the end of the pier once it is built: deeper water, a better catch (TUNE.pierFish), with
      // zmh-anim's fish-deck (gigging down from a deck 0.45 m over the sea), facing out to the side
      const pier = sim.sites.find((q) => q.type === 'pier' && q.done && q.pier);
      if (pier) {
        const P = pier.pier, at = pierAt(P, P.ladder.edge - 1.2, 0.12);
        S.push(go(at, 'walk out to the end of the pier', { pier: pier.id }), work('fish-deck', 90, 'fish with the spear off the pier', { tool: 'spear', attr: 'DEX', each: 'fishEach', fx: 'fishDone', deep: true, face: pierAt(P, P.ladder.edge - 1.2, 3), role: 'hunter' }),
          go(lay.food, 'carry the catch home'), work('drop', 1, 'store it', { fx: 'dropFood', outdoor: false, meters: [] }));
        T.keepCarry = true;
        break;
      }
      const spots = lay.fishing.slice().sort((a, b) => dist(a, fire) - dist(b, fire));
      const sp = spots[(sim.tick >> 6) % Math.min(3, spots.length)] || lay.bath;
      S.push(go(nearestPassable(sim.nav, sp), 'walk to the shore'), work('fish', 75, 'fish with the spear', { tool: 'spear', attr: 'DEX', each: 'fishEach', fx: 'fishDone', face: { x: sp.x + (sp.x - fire.x), z: sp.z + (sp.z - fire.z) }, role: 'hunter' }),
        go(lay.food, 'carry the catch home'), work('drop', 1, 'store it', { fx: 'dropFood', outdoor: false, meters: [] }));
      T.keepCarry = true;
      break;
    }
    case 'trap': {
      const near = (p) => sim.traps.some((t) => dist(t, p) < 45);
      const tr = nearest(sim.isl.trees, fire, (t) => dist(t, fire) > 70 && dist(t, fire) < 220 && !near(t) && coverAt(sim.isl, t.x, t.z) === COVER.FOREST);
      if (!tr) return null;
      const at = nearestPassable(sim.nav, { x: tr.x + 1.6, z: tr.z });
      S.push(go(at, 'walk into the woods'), work('trap', 30, 'set a snare', { tool: toolFree(sim, 'knife', s) ? 'knife' : null, optTool: true, attr: 'DEX', fx: 'setTrap', at, face: tr, role: 'hunter' }));
      break;
    }
    case 'checktraps': {
      const list = sim.traps.filter((t) => t.catch || sim.t - (t.checked || t.set) > 20 * HOUR).sort((a, b) => dist(a, fire) - dist(b, fire)).slice(0, 4);
      if (!list.length) return null;
      for (const t of list) S.push(go(t, 'walk to a snare'), work('trap', 6, 'check the snare', { fx: 'checkTrap', trap: t.id, attr: 'DEX', role: 'hunter' }));
      S.push(go(lay.food, 'carry any catch home'), work('drop', 1, 'store it', { fx: 'dropFood', outdoor: false, meters: [] }));
      T.keepCarry = true;
      break;
    }
    case 'cook':
      S.push(go(seat, 'walk to the fire'), work('cook', 35, 'cook a meal', { face: fire, fx: 'cook', tool: toolFree(sim, 'knife', s) ? 'knife' : null, optTool: true, outdoor: false, meters: ['energy'] }));
      break;
    case 'dry': {
      const r = sim.sites.find((x) => x.type === 'dryrack' && x.done); if (!r) return null;
      S.push(go(r, 'walk to the drying rack'), work('cook', 25, 'hang meat and fish to dry', { fx: 'dryFood', outdoor: false, meters: [] }));
      break;
    }
    case 'deliver': {
      const x = notPathFirst(activeSites(sim, archOn(sim, s))).find((q) => wanted(q).some((k) => canSupply(sim, k)));
      if (!x) return null;
      // what it will carry (a plan; takeStock decides at the stack), and any stone to split first
      const est = { ...sim.stock }, load = {}, splits = [];
      for (const k of wanted(x)) {
        if (roomFor(s, load, k) < 1) break;
        if (k === 'sM' && !(est.sM > 0) && est.sL > 0) { addTo(est, 'sL', -1); addTo(est, 'sM', 2); splits.push(['sL', 'sM']); }
        if (k === 'sS' && !(est.sS > 0)) {
          if (!(est.sM > 0) && est.sL > 0) { addTo(est, 'sL', -1); addTo(est, 'sM', 2); splits.push(['sL', 'sM']); }
          if (est.sM > 0) { addTo(est, 'sM', -1); addTo(est, 'sS', 4); splits.push(['sM', 'sS']); }
        }
        if (takeFromStock(est, k)) addTo(load, k, 1);
      }
      if (!countOf(load)) return null;
      T.site = x.id; T.label = 'Bring ' + describe(load) + ' to the ' + (x.type === 'path' ? 'path to the ' + poiLabel(x.path.to) : BUILDINGS[x.type].label.toLowerCase());
      S.push(go(lay.pile, 'walk to storage'));
      for (const [from, to] of splits) S.push(work('mine', from === 'sL' ? 12 : 8, from === 'sL' ? 'split a block into slabs' : 'split a slab into small stones', { tool: toolFree(sim, 'pick', s) ? 'pick' : null, optTool: true, attr: 'STR', fx: 'split', from, to, heavy: true, outdoor: false }));
      S.push(work('pick', 1, 'load up', { fx: 'takeStock', site: x.id, outdoor: false, meters: [] }),
        go(x.type === 'path' ? nearestPassable(sim.nav, pathDrop(x, Object.keys(load)[0])) : x, x.type === 'path' ? 'carry it out along the path' : 'carry it to the site'), work('drop', 1, 'set it down', { fx: 'toSite', site: x.id, outdoor: x.type === 'path', meters: [] }));
      T.keepCarry = true;
      break;
    }
    case 'build': {
      const x = (opts.site && site(sim, opts.site)) || notPathFirst(buildable(sim, s))[0];
      if (!x || x.done) return null;
      T.site = x.id; T.label = 'Build the ' + BUILDINGS[x.type].label.toLowerCase();
      if (x.type === 'pier') { const W = pierWork(sim, s, x); if (!W) return null; S.push(...W); break; }
      if (x.type === 'path') { const W = pathWork(sim, s, x); if (!W) return null; T.label = 'Build the path to the ' + poiLabel(x.path.to); S.push(...W); break; }
      // a lashing next: to its joint, standing on the side toward the fire, and tie it (zmh-anim's
      // lash, at the joint's height over the ground stood on)
      const q = nextPart(x);
      if (q && q.lash && readyParts(x) > partsOf(x).indexOf(q)) {
        const L = sim.lay, J = { x: x.x + L.right.x * q.x + L.fwd.x * q.z, z: x.z + L.right.z * q.x + L.fwd.z * q.z };
        const d = Math.hypot(fire.x - J.x, fire.z - J.z) || 1, k = LASH.ahead * ((s.look && s.look.height) || 1) / d, at = { x: J.x + (fire.x - J.x) * k, z: J.z + (fire.z - J.z) * k };
        const h = heightAt(sim.isl, x.x, x.z) + q.y - heightAt(sim.isl, at.x, at.z);
        T.label = 'Lash the ' + BUILDINGS[x.type].label.toLowerCase();
        S.push(go(at, 'walk to the joint'), work('lash', 60, 'lash the joint', { attr: 'DEX', each: 'buildEach', until: 'buildStep', part: partsOf(x).indexOf(q), h, site: x.id, face: J, role: 'architect', outdoor: true }));
        break;
      }
      // the steps are built from their foot, up as they go (assumed, not decided: the builder works at the foot)
      const at = x.type === 'steps' ? { x: x.x - Math.cos(x.yaw) * 1.5, z: x.z - Math.sin(x.yaw) * 1.5 } : { x: x.x + 1.5, z: x.z + 1.5 };
      S.push(go(nearestPassable(sim.nav, at), 'walk to the site'),
        work('build', 90, 'build', { tool: toolFree(sim, 'hammer', s) ? 'hammer' : null, optTool: true, attr: 'DEX', each: 'buildEach', until: 'buildStep', site: x.id, face: x, heavy: true, role: 'architect' }));
      break;
    }
    case 'planks': {
      // at the tool bench: a large log ripped into boards on sawhorses beside it (zmh-anim's rip, the
      // crate's saw), then the boards planed on the bench (plane, the crate's planer), TUNE.planksPerLog
      // planks to the stack (assumed, not decided: the architects, a log at a time)
      const b = sim.sites.find((q) => q.type === 'toolbench' && q.done); if (!b) return null;
      const R = lay.right, F = lay.fwd, at = (r, f) => ({ x: b.x + R.x * r + F.x * f, z: b.z + R.z * r + F.z * f });
      const rip = at(2.0, 0.6), plane = at(-0.35, 0.455);
      S.push(go(lay.pile, 'fetch a large log from storage'), work('pick', 1, 'shoulder the log', { start: 'takePlankLog', outdoor: false, meters: [] }),
        go(rip, 'carry it to the tool bench'), work('rip', 50, 'rip the log into boards', { start: 'ripLog', tool: 'saw', attr: 'STR', face: at(3.0, 0.6), heavy: true, outdoor: true }),
        go(plane, 'step up to the bench'), work('plane', 40, 'plane the boards smooth', { tool: 'planer', attr: 'DEX', fx: 'makePlanks', face: at(0.65, 0.455), outdoor: true }));
      break;
    }
    case 'rope': {
      // sennit (the CD, 2026-12-07: rope "from plant fibers"): husks gathered under a palm, then
      // rolled into rope sitting at the fire (assumed, not decided: husks never run out, three 5 m
      // lengths in 80 minutes - two left phase 1 two days slower, three put it back where it was -
      // made by the leader and the architect)
      const palm = nearest(sim.isl.trees, fire, (t) => t.kind === 'palm' && !sim.world.felled[t.id] && dist(t, fire) < 260);
      if (!palm) return null;
      S.push(go(nearestPassable(sim.nav, { x: palm.x + 1.2, z: palm.z }), 'walk to a palm'),
        work('pick', 15, 'gather fallen husks', { face: palm, outdoor: true, meters: [] }),
        go(seat, 'carry them to the fire'),
        work('rope', 80, 'roll husk fibre into rope', { ...sat, attr: 'DEX', fx: 'makeRope', n: 3, outdoor: false, meters: ['energy'] }));
      break;
    }
    case 'cheer': {
      const o = sim.settlers.filter((q) => q !== s && q.act !== 'sleep' && q.act !== 'collapsed').sort((a, b) => a.m.mood - b.m.mood)[0];
      if (!o) return null;
      T.label = 'Talk with ' + o.name;
      S.push(go(o, 'go and find ' + o.name, { toId: o.id }), work('talk', 15, 'talk it through', { fx: 'cheer', toId: o.id, faceSid: o.id, outdoor: false, meters: ['mood'] }));
      break;
    }
    case 'maintain': {
      const b = sim.sites.find((x) => x.type === 'toolbench' && x.done); if (!b) return null;
      S.push(go(b, 'walk to the tool bench'), work('maintain', 90, 'sharpen and oil the tools', { each: 'fixEach', until: 'fixed', attr: 'DEX', outdoor: false, face: b }));
      break;
    }
    case 'lookout': {
      // up the steps (the router takes them from their foot: steps.js makes sure that is quicker),
      // a look from the top, and home the quickest way
      const x = sim.sites.find((q) => q.type === 'steps' && q.done); if (!x) return null;
      const F = x.stair, ux = Math.cos(F.yaw), uz = Math.sin(F.yaw), n = F.rises.length * F.tread;
      const foot = nearestPassable(sim.nav, { x: F.x - ux * 6, z: F.z - uz * 6 }), top = nearestPassable(sim.nav, { x: F.x + ux * (n + 4), z: F.z + uz * (n + 4) });
      S.push(go(foot, 'walk to the foot of the steps'), go(top, 'climb the steps'), work('look', 20, 'look out over the island', { fx: 'lookout', outdoor: true, meters: [] }), go(fire, 'walk back to camp'));
      break;
    }
    case 'scout': {
      const W = scoutPlan(sim, s);
      if (!W.length) return null;
      sim.scoutTrips = (sim.scoutTrips || 0) + 1;
      const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
      for (const w of W) S.push(go(w, 'explore ground nobody has seen'), work('look', 12, 'look around', { fx: 'look', outdoor: true, meters: [] }));
      S.push(go(fire, 'walk back to camp' + (lead !== s ? ' to tell ' + lead.name : '')));
      break;
    }
    case 'explore': {
      const p = sim.isl.pond, toward = nearestPassable(sim.nav, { x: p.x + (fire.x - p.x) * 0.06, z: p.z + (fire.z - p.z) * 0.06 });
      S.push(go(toward, 'head inland toward the sound of water'), work('look', 15, 'look around', { fx: 'look', outdoor: true, meters: [] }));
      const swim = pondSwim(sim, s, toward);
      if (swim) S.push(...swim);
      else S.push(work('bathe', 30, 'swim in the pond', { fx: 'bathe', pond: true, outdoor: false, meters: [] }));
      S.push(go(fire, 'walk back to camp'));
      break;
    }
    default: return null;
  }
  return T;
}

/* ------------------------------ the pier ------------------------------ */
// The next part of the pier and how it goes up (pier.js): walk out along the pier (or the line it will
// take, wading) to stand landward of the part, and work it: a post driven with the sledgehammer, a
// post lashed to its cap, the ladder bored with the brace, a log set or a plank nailed down (zmh-anim's
// build, its bench and nail left out: the work is the pier). Null when the part is waiting on
// materials or the tool is taken.
/* ------------------------------ paths ------------------------------ */
// The first job open on a path (paths.js pathJobs), nearest the camp, and how it is done: walk to the
// stretch and work its stage there, the stretch held for this worker. A limb is cut from beside its
// trunk as the woodcutter does it, a bush grubbed out from the path's side of it, the block broken
// where it was set down, and the rest done standing on the stretch facing out along it.
// The tool a path job is done with: a bush grubbed out with the pick, the first look over the way with none
const pathTool = (J) => (J.item && J.item.bush != null ? 'pick' : J.stage === 'clear' && !(J.item && J.item.tree != null) ? null : STAGE[J.stage].tool);
function pathWork(sim, s, x) {
  // the first job whose tool is free (or needs none): a job whose tool another settler holds or is out with
  // was planned anyway and failed at the work step ("tool held"; step E2's soaks, 2026-12-11)
  const J = pathJobs(sim, x, s).find((q) => { const k = pathTool(q); return !k || !sim.tools[k] || toolFree(sim, k, s); }); if (!J) return null;
  const g = x.path.segs[J.i], f = segFrame(g), S = STAGE[J.stage], it = J.item;
  const remain = J.stage === 'clear' ? g.ch : S.h - g.w;
  let at = { x: f.mx - f.ux * 0.6, z: f.mz - f.uz * 0.6 }, face = { x: f.mx + f.ux * 3, z: f.mz + f.uz * 3 }, act = S.act, tool = S.tool, label = S.label;
  if (it && it.tree != null) {
    const tr = sim.isl.trees[it.tree], L = treeLimbs(sim.isl, tr)[it.limb], a = Math.atan2(L.cut[2] - tr.z, L.cut[0] - tr.x) + (it.limb % 2 ? 0.9 : -0.9), r = treePieces(sim.isl, tr).baseDia / 2 + 0.75;
    at = { x: tr.x + Math.cos(a) * r, z: tr.z + Math.sin(a) * r }; face = tr; label = 'cut a low limb over the path off a ' + tr.kind;
    sim.world.reserved['t' + it.tree] = s.id;
  } else if (it && it.bush != null) {
    const b = sim.isl.bushes[it.bush], d = Math.hypot(f.mx - b.x, f.mz - b.z) || 1;
    at = { x: b.x + (f.mx - b.x) / d * 0.8, z: b.z + (f.mz - b.z) / d * 0.8 }; face = b; act = 'mine'; tool = 'pick'; label = 'grub out a bush on the path';
  } else if (J.stage === 'clear') { act = 'drop'; tool = null; label = 'look the way over'; }
  else if (J.stage === 'smash') { const B = blockAt(g); at = { x: B.x + f.nx * 0.75, z: B.z + f.nz * 0.75 }; face = B; }
  else if (J.stage === 'edge') { at = { x: f.mx, z: f.mz }; face = { x: f.mx + f.nx, z: f.mz + f.nz }; }
  sim.world.reserved['w' + x.id + ':' + J.i] = s.id;
  const mins = Math.max(1, Math.ceil(remain * 60 / 0.6) + 5);
  return [go(nearestPassable(sim.nav, at), 'walk out along the path'),
    work(act, mins, label, { tool, attr: S.attr, each: 'pathEach', until: 'pathStep', site: x.id, seg: J.i, stage: STAGES.indexOf(J.stage), item: it, face: { x: face.x, z: face.z }, heavy: act !== 'rake', role: 'architect', outdoor: true })];
}

/* ------------------------------ scouting ------------------------------ */
// Where a scout goes (phase 2's exploring goal): up to three points, SCOUT_APART apart, over ground nobody has seen
// (sim.seen, 16 m cells; a scout marks 32 m round them as they go), each the passable point on a 24 m
// lattice with the most unseen cells within 40 m, in a sector that turns by the golden angle every
// trip so trips fan out round the camp, the whole round trip at most SCOUT_REACH as the crow flies.
// Empty when nothing is left unseen in reach.
const SCOUT_REACH = 1300, SCOUT_RING = [70, 480], SCOUT_LEGS = 3, SCOUT_APART = 90;
function scoutPlan(sim, s) {
  const isl = sim.isl, fire = sim.lay.fire, nav = sim.nav, seen = sim.seen;
  const heading = (sim.scoutTrips || 0) * 2.39996 + (s.id % 2) * Math.PI;
  const will = new Set();   // cells the legs chosen so far will show
  const cells = (x, z, f) => { const cx = Math.floor(x / 16), cz = Math.floor(z / 16); for (let oz = -2; oz <= 2; oz++) for (let ox = -2; ox <= 2; ox++) f((cx + ox) + ',' + (cz + oz)); };
  const unseen = (x, z) => { let n = 0; cells(x, z, (k) => { if (!seen[k] && !will.has(k)) n++; }); return n; };
  const pts = [];
  for (let z = 12; z < isl.H * isl.CELL; z += 24) for (let x = 12; x < isl.W * isl.CELL; x += 24) {
    const d = Math.hypot(x - fire.x, z - fire.z); if (d < SCOUT_RING[0] || d > SCOUT_RING[1]) continue;
    const c = nav.cellOf(x, z); if (c < 0 || nav.comp[c] !== nav.main || !Number.isFinite(nav.cost[c])) continue;
    pts.push({ x, z, d, n: unseen(x, z), a: Math.atan2(z - fire.z, x - fire.x) });
  }
  const off = (a) => Math.abs(((a - heading) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  // not where another scout is already bound
  const others = sim.settlers.filter((o) => o !== s && o.task && o.task.kind === 'scout').flatMap((o) => o.task.steps.filter((q) => q.do === 'go' && q.to && Math.hypot(q.to.x - fire.x, q.to.z - fire.z) > 1).map((q) => q.to));
  const taken = (p) => others.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 150);
  const out = [];
  let at = fire, used = 0;
  for (let leg = 0; leg < SCOUT_LEGS; leg++) {
    let best = null, bs = 0;
    for (const p of pts) {
      if (p.n === 0 || taken(p) || out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < SCOUT_APART)) continue;
      if (leg) p.n = unseen(p.x, p.z);
      const step = Math.hypot(p.x - at.x, p.z - at.z), back = Math.hypot(p.x - fire.x, p.z - fire.z);
      if (used + step + back > SCOUT_REACH) continue;
      // the most unseen ground, in this trip's sector first, not too far from where the scout is
      const sc = p.n * (off(p.a) < 1.2 ? 2 : 1) - step / 60;
      if (sc > bs) { bs = sc; best = p; }
    }
    if (!best) break;
    out.push(best); used += Math.hypot(best.x - at.x, best.z - at.z); at = best;
    cells(best.x, best.z, (k) => will.add(k));
  }
  return out.map((p) => ({ x: p.x, z: p.z }));
}

function pierWork(sim, s, x) {
  const parts = partsOf(x), i = shownOf(x), q = parts[i];
  if (!q || readyParts(x) <= i) return null;
  const P = x.pier, ht = (s.look && s.look.height) || 1, W = (sv, av) => pierAt(P, sv, av), part = W(q.s, q.x);
  const base = { attr: 'DEX', each: 'buildEach', until: 'buildStep', part: i, site: x.id, role: 'architect', outdoor: true };
  const hammer = toolFree(sim, 'hammer', s) ? 'hammer' : null;
  let at, w;
  if (q.job === 'post') {
    if (!toolFree(sim, 'sledge', s)) return null;
    at = W(q.s - 1.0 * ht, q.x * 0.6);
    w = work('drive', 45, 'drive a post with the sledgehammer', { ...base, attr: 'STR', tool: 'sledge', face: part, heavy: true });
  } else if (q.job === 'lash') {
    at = W(q.s - LASH.ahead * ht, q.x);
    w = work('lash', 60, 'lash the post to its cap', { ...base, h: P.h0 + q.y - heightAt(sim.isl, at.x, at.z), face: part });
  } else if (q.job === 'rail' || q.job === 'rung') {
    if (!toolFree(sim, 'brace', s)) return null;
    at = W(P.ladder.edge - 0.55 * ht, 0);
    w = work('drill', 40, q.job === 'rail' ? 'bore the ladder rail for its rungs' : 'set a rung in the ladder', { ...base, tool: 'brace', face: W(P.ladder.edge + 1, 0) });
  } else if (q.job === 'plank') {
    at = W(q.s - 0.6 * ht, 0);
    w = work('build', 30, 'nail a plank down', { ...base, tool: hammer, optTool: true, face: part, props: false });
  } else {
    at = W(q.s - 0.8 * ht, 0);
    w = work('build', 40, 'set the ' + (q.job === 'sill' ? 'sill on the sand' : q.job === 'cap' ? 'cap across the posts' : 'stringer on the caps'), { ...base, tool: hammer, optTool: true, face: part, props: false, heavy: true });
  }
  return [go(at, 'walk out to the pier', { pier: x.id }), w];
}

/* ------------------------------ wood ------------------------------ */
// The tree to fell: of the nearest standing trees in reach of the stack, the one whose wood best
// fits what is wanted (large and medium logs count most), nearer is better
const CLASS_W = { L: 4, M: 2, S: 1.5, K: 0.15 };
// The best of the 16 nearest standing trees for what is wanted; if none of those yields any of it
// (the nearest big trees are already down and only large wood is wanted), the nearest that does,
// out to 260 m. Only looking at the nearest 16 left a gatherer idle for days with large wood
// standing 30 m further out (seed 32, 2026-12-05).
// What is still on a standing tree: its pieces less those of the limbs already cut off it
export function treeLeft(sim, t) {
  const n = sim.world.limbs[t.id]?.n ?? 0; if (!n) return treePieces(sim.isl, t).pieces;
  const off = new Set(treeLimbs(sim.isl, t).slice(0, n).flatMap((L) => L.pieces));
  return treePieces(sim.isl, t).pieces.filter((p, i) => !off.has(i));
}
// Which tree to work, and how (CD, 2026-12-06): the limbs in reach come off a tree before it is
// felled, lowest first. A tree already started is finished first; once its limbs in reach are off,
// the woodcutter fells it if its trunk is wanted, else goes on to the nearest tree within 60 m with
// limbs in reach of a wanted size (assumed rule), else fells it anyway. { tree, limb: n } or
// { tree, fell: true }.
export function treeJob(sim, W, all) {
  const lay = sim.lay, wants = (ps) => all || ps.some((p) => W[p.key[0]] > 0);
  const free = (t) => !sim.world.felled[t.id] && !sim.world.reserved['t' + t.id];
  const nextLimb = (t) => { const n = sim.world.limbs[t.id]?.n ?? 0; return n < treeLimbs(sim.isl, t).length ? n : null; };
  let started = null, sd = 1e9;
  for (const id in sim.world.limbs) {
    const t = sim.isl.trees[id], d = dist(t, lay.pile);
    if (free(t) && d < 260 && d < sd) { sd = d; started = t; }
  }
  if (started) {
    const n = nextLimb(started);
    if (n != null) return { tree: started, limb: n };
    if (wants(treeLeft(sim, started))) return { tree: started, fell: true };
    // a large log comes only from a trunk: wanted, and not in this one, a tree that has one is felled
    // (with a half-limbed tree always at hand the woodcutters went from limb to limb for weeks and the
    // shower stalls waited on their last planks, soak 2026-12-09)
    if (!all && W.L > 0) { const tr = treeToFell(sim, { L: W.L, M: 0, S: 0, K: 0 }, false); if (tr) { const n = nextLimb(tr); return n != null ? { tree: tr, limb: n } : { tree: tr, fell: true }; } }
    let other = null, od = 60;
    for (const t of sim.isl.trees) {
      const d = dist(t, started); if (d >= od || !free(t)) continue;
      const m = nextLimb(t); if (m == null) continue;
      if (!wants(treeLimbs(sim.isl, t)[m].pieces.map((i) => treePieces(sim.isl, t).pieces[i]))) continue;
      od = d; other = { tree: t, limb: m };
    }
    return other || { tree: started, fell: true };
  }
  const tr = treeToFell(sim, W, all); if (!tr) return null;
  const n = nextLimb(tr);
  return n != null ? { tree: tr, limb: n } : { tree: tr, fell: true };
}
export function treeToFell(sim, W, all) {
  const lay = sim.lay;
  const cand = sim.isl.trees.filter((t) => !sim.world.felled[t.id] && !sim.world.reserved['t' + t.id] && dist(t, lay.pile) < 260)
    .sort((a, b) => dist(a, lay.pile) - dist(b, lay.pile));
  let best = null, bs = 0;
  for (let i = 0; i < cand.length; i++) {
    if (i >= 16 && best) break;
    const t = cand[i], y = {};
    for (const p of treeLeft(sim, t)) y[p.key[0]] = (y[p.key[0]] || 0) + 1;
    let sc = 0; for (const c of LOG_CLASSES) sc += CLASS_W[c] * Math.min(all ? y[c] || 0 : W[c], y[c] || 0);
    sc /= 1 + dist(t, lay.pile) / 40;
    if (sc > bs) { bs = sc; best = t; }
  }
  return best;
}
// Cutting up a fallen tree: the pieces still on it, in the order they come off (limbs from their
// tips, the trunk last), those of a wanted size, as many as one load holds, then home to the stack
function buckTask(sim, s, T, W, all) {
  const lay = sim.lay;
  let best = null, bd = 1e9;
  for (const id in sim.world.fallen) {
    const t = sim.isl.trees[id], d = dist(t, lay.pile); if (d > 260) continue;
    const f = sim.world.fallen[id], P = fallenPieces(sim.isl, t, f.dir);
    const left = P.filter((p) => !f.taken.includes(p.i) && sim.world.reserved['f' + id + ':' + p.i] == null && (all || W[p.key[0]] > 0));
    if (left.length && d < bd) { bd = d; best = { id, t, left }; }
  }
  if (!best) return null;
  const S = T.steps, load = {};
  for (const p of best.left) {
    if (roomFor(s, load, p.key) < 1) continue;
    addTo(load, p.key, 1);
    sim.world.reserved['f' + best.id + ':' + p.i] = s.id;
    // stand beside the cut, off the line of the log
    const ax = p.b[0] - p.a[0], az = p.b[2] - p.a[2], L = Math.hypot(ax, az) || 1;
    const at = nearestPassable(sim.nav, { x: p.a[0] - az / L * 0.7, z: p.a[2] + ax / L * 0.7 });
    S.push(go(at, 'climb to the next cut'), work('buck', Math.max(1, p.mins), 'cut ' + labelOf(p.key) + ' free', { tool: 'axe', attr: 'STR', fx: 'buck', tree: +best.id, piece: p.i, key: p.key, face: { x: p.a[0], z: p.a[2], y: p.a[1] }, heavy: true, role: 'gatherer' }));
    if (countOf(load) >= 12) break;
  }
  if (!countOf(load)) return null;
  T.label = 'Cut up the fallen ' + best.t.kind;
  S.push(go(lay.pile, 'carry ' + describe(load) + ' to storage'), work('drop', 1, 'stack them', { fx: 'dropStock', outdoor: false, meters: [] }));
  T.keepCarry = true;
  return T;
}

// Cutting a limb off a standing tree (CD, 2026-12-06): stand beside the trunk off to one side of the
// limb (not under it), cut it off, then cut it up where it fell and carry the pieces home
function limbTask(sim, s, T, tr, j) {
  const L = treeLimbs(sim.isl, tr)[j], ux = L.cut[0] - tr.x, uz = L.cut[2] - tr.z, ul = Math.hypot(ux, uz) || 1;
  const a = Math.atan2(uz, ux) + (j % 2 ? 0.9 : -0.9), r = treePieces(sim.isl, tr).baseDia / 2 + 0.75;
  const stand = nearestPassable(sim.nav, { x: tr.x + Math.cos(a) * r, z: tr.z + Math.sin(a) * r });
  T.label = 'Limb a ' + tr.kind;
  T.steps.push(go(stand, 'walk to a ' + tr.kind), work('chop', L.mins, 'cut a limb off it', { tool: 'axe', attr: 'STR', fx: 'limbCut', each: 'limbStanding', tree: tr.id, limb: j, face: tr, heavy: true, role: 'gatherer' }));
  sim.world.reserved['l' + tr.id + ':' + j] = s.id;
  limbSteps(sim, T, tr, j, new Set(freedByCut(limbPieces(sim.isl, tr, j))));
  T.keepCarry = true;
  return T;
}
// A limb on the ground: its pieces cut free one by one and left where they lie, then all of them
// gathered up and carried home (as many trips as it takes; each later trip is its own task)
function limbSteps(sim, T, tr, j, bucked) {
  const P = limbPieces(sim.isl, tr, j);
  for (const p of P) {
    if (bucked.has(p.i)) continue;
    const ax = p.b[0] - p.a[0], az = p.b[2] - p.a[2], L = Math.hypot(ax, az) || 1;
    const at = nearestPassable(sim.nav, { x: p.a[0] - az / L * 0.7, z: p.a[2] + ax / L * 0.7 });
    T.steps.push(go(at, 'step to the next cut'), work('buck', Math.max(1, p.mins), 'cut ' + labelOf(p.key) + ' from the limb', { tool: 'axe', attr: 'STR', fx: 'limbBuck', tree: tr.id, limb: j, piece: p.i, face: { x: p.a[0], z: p.a[2], y: p.a[1] }, heavy: true, role: 'gatherer' }));
  }
  let mx = 0, mz = 0; for (const p of P) { mx += (p.a[0] + p.b[0]) / 2; mz += (p.a[2] + p.b[2]) / 2; }
  const mid = nearestPassable(sim.nav, { x: mx / P.length, z: mz / P.length });
  T.steps.push(go(mid, 'gather up the pieces'), work('drop', 1, 'pick up the pieces', { fx: 'limbTake', tree: tr.id, limb: j, outdoor: true }),
    go(sim.lay.pile, 'carry the pieces to storage'), work('drop', 1, 'stack them', { fx: 'dropStock', outdoor: false, meters: [] }));
}
// The nearest cut limb still on the ground that no one else is working: finish cutting it up, or
// carry the next load of it home
function limbGroundTask(sim, s, T) {
  let best = null, bd = 1e9;
  for (const id in sim.world.limbs) {
    const t = sim.isl.trees[id], d = dist(t, sim.lay.pile); if (d > 260) continue;
    for (const dn of sim.world.limbs[id].down) if (sim.world.reserved['l' + id + ':' + dn.j] == null && d < bd) { bd = d; best = { t, dn }; }
  }
  if (!best) return null;
  sim.world.reserved['l' + best.t.id + ':' + best.dn.j] = s.id;
  T.label = 'Cut up a ' + best.t.kind + ' limb';
  limbSteps(sim, T, best.t, best.dn.j, new Set(best.dn.bucked));
  T.keepCarry = true;
  return T;
}

/* ------------------------------ the player's orders ------------------------------ */
export function applyPlayerInput(sim, rec) {
  const s = rec.sid != null ? sim.settlers[rec.sid] : null;
  switch (rec.type) {
    case 'goalMove': {
      const i = sim.goals.indexOf(rec.id); if (i < 0) return false;
      sim.goals.splice(i, 1); sim.goals.splice(clamp(rec.to, 0, sim.goals.length), 0, rec.id); return true;
    }
    case 'call': return callMainland(sim);
    case 'goalAdd': if (!GOALS[rec.id] || sim.goals.includes(rec.id)) return false; sim.goals.push(rec.id); return true;
    case 'goalRemove': {
      const i = sim.goals.indexOf(rec.id); if (i < 0) return false;
      sim.goals.splice(i, 1);
      // its unfinished sites go; what was delivered to them goes back to storage
      for (const x of sim.sites.filter((q) => q.goal === rec.id && !q.done)) addAll(sim.stock, x.have);
      sim.sites = sim.sites.filter((q) => q.goal !== rec.id || q.done);
      return true;
    }
    case 'reorder': {
      if (!s) return false;
      const from = planIndex(s, rec, rec.from), it = s.plan[from]; if (!it) return false;
      s.plan.splice(from, 1); it.owner = 'player'; s.plan.splice(clamp(rec.to, 0, s.plan.length), 0, it); return true;
    }
    case 'doNow': {
      if (!s) return false;
      const idx = planIndex(s, rec, rec.idx), it = s.plan[idx]; if (!it) return false;
      s.plan.splice(idx, 1);
      const n = learnedNeed(sim, s, false);
      const T = it.steps ? it : makeTask(sim, s, it.kind, { ...(it.opts || {}), owner: 'player' });
      if (!T) { say(sim, s, "I can't do that right now.", 'refuse'); return false; }
      T.pinned = true; T.owner = 'player';
      if (n) {
        refuse(sim, s, n.lesson); T.pinned = false;
        preempt(sim, s, makeTask(sim, s, n.kind, { need: n })); s.plan.unshift(T); return 'refused';
      }
      preempt(sim, s, T); return true;
    }
    case 'later': {
      if (!s) return false;
      // judged on the need itself, not on whether an earlier Later is still hiding it
      const n = learnedNeed(sim, s, false);
      if (n && n.kind === rec.need) { refuse(sim, s, n.lesson); return 'refused'; }
      s.delay = s.delay || {}; s.delay[rec.need] = sim.t + (rec.hours || 1) * HOUR;
      if (s.task && s.task.kind === rec.need && s.task.steps[s.task.i] && s.task.steps[s.task.i].do === 'go') { s.task = null; }
      return true;
    }
  }
  return false;
}
export function forecastNeeds(sim, s) {
  const out = [], h = hourOf(sim);
  const bed = lessonParam(s, 'lateNight');
  out.push({ kind: 'sleep', at: bed, label: 'Sleep around ' + hhmm(bed) });
  const nextMeal = h < 7 ? 7 : h < 19 ? 19 : 31;
  out.push({ kind: 'eat', at: nextMeal, label: 'Eat at ' + hhmm(nextMeal % 24) });
  return out;
}
