// colony.js — the colony brain's first tier: the leader's statistics and projects (step E3a of the course
// correction, ADR 0002; the design's § 7.1, `.claude/colony-sim-2-design.md`).
//
// The CD's four answers (2026-12-11; TODO.md § Colony Sim, step E3):
//  - E3 split, projects first: the leader keeps colony statistics, a table of projects replaces the leader's
//    hard-coded offers (brain.js offerX before E3a), the goals board after phase 1 is ranked by need, and the
//    shore cabins are the first project the wet nights raise. The job board (E3b) comes next.
//  - Priority in one currency: **settler-hours a week** a project would win back. A path is the walking it saves
//    on its route, a cabin the sleep lost and the nights rained on, buckets the water trips with none. The leader
//    proposes a project past a threshold (TUNE.c.propose) and the board is sorted by it; a begun build passed by a
//    higher one is put aside and picked up again later.
//  - The board shows each project's hours and the statistic behind them; the CD's move pins it at that place
//    until unpinned (sim.colony.pins).
//  - Phase 1's builds keep their fixed order (the leader's starting list); the ranking takes over after phase 1.
//
// What the leader watches (`sim.colony.days`, a record a day, the last TUNE.c.days kept, in the save):
//  - walk: hours walked a day on each route between two places (placeAt: the camp, the pond, a fruit patch),
//    by its key 'a|b' (the two names sorted), a leg at a time (sim.js execStep's go steps: noteLeg);
//  - home: hours walked home from out by the pond to sleep at the beach (a leg ending at camp in a task to sleep
//    or to head home, begun within TUNE.c.outR of the pond): what a camp out there would save;
//  - climb: hours walked between the foot of the scarp and the land above it (a leg from one side to the other,
//    sideOf): what the steps up it would save;
//  - sleep: the hours of sleep a night lost against a bed in walls (TUNE.sleep.bed), by where it was slept
//    ('shore', under the lean-tos or by the fire at the beach; 'pond', on the ground by the pond fire): a night
//    under a lean-to rests at 11.5 an hour against a bed's 12, so 8 hours there lose a third of an hour, more
//    with the rain and the cold the night cost (sim.js nightOf `lost`);
//  - fish: hours spent fishing from the shore (a fish task's whole length, the walk included);
//  - wash: hours spent washing (a wash task's whole length);
//  - short: trips to the pond for water with no bucket free (brain.js, the cask dry).
// Each project's hours a week are worked out from the completed days (weekly: the last TUNE.c.days, scaled to a
// week while there are fewer).
//
// Saved: sim.colony; checked by checkColony.
import { TUNE, GOALS, GUIDE, GUIDE_WHY, BUILDINGS } from './data.js';
import { dayOf, hourOf, built, goalDone, known, say, event, bucketsWant, leantoSleepers } from './sim.js';
import { STRUCTURES } from './structures.js';
import { isLog } from './materials.js';
import { patchesOf, POIS } from './patches.js';
import { pathPlan, poiLabel, PATH } from './paths.js';
import { pierPlan } from './pier.js';
import { scarpStairs, stairLinks } from './steps.js';
import { findPath, pathTime, WALK } from './nav.js';
import { heightAt } from './island-terrain.js';

const HOUR = 3600;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const round1 = (v) => Math.round(v * 10) / 10;

export const newColony = () => ({ days: [], proposed: {}, scores: {}, pins: {}, review: 0 });

/* ------------------------------ the statistics ------------------------------ */
// The named place a point is at, or null: the camp at the beach, the pond, or a fruit patch (by its kind)
export function placeAt(sim, p) {
  if (dist(p, sim.lay.fire) < TUNE.c.campR) return 'camp';
  const P = sim.isl.pond;
  if (P && Math.hypot(p.x - P.x, p.z - P.z) < P.r + TUNE.c.poiR) return 'pond';
  for (const q of patchesOf(sim.isl, sim.nav)) if (dist(p, q) < TUNE.c.poiR) return q.kind;
  return null;
}
// Which side of the scarp a point is on: 'up' within the top quarter of the falls' drop or above it, 'down'
// within the bottom quarter or below it, null on the face
export function sideOf(sim, p) {
  const f = sim.isl.falls; if (!f) return null;
  const y = heightAt(sim.isl, p.x, p.z), drop = f.top.y - f.bottom.y;
  return y > f.top.y - 0.25 * drop ? 'up' : y < f.bottom.y + 0.25 * drop ? 'down' : null;
}
const routeKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
// today's record, begun when first written to
function today(sim) {
  const C = sim.colony, d = dayOf(sim);
  let R = C.days[C.days.length - 1];
  if (!R || R.d !== d) {
    R = { d, walk: {}, home: 0, climb: 0, sleep: { shore: 0, pond: 0 }, wet: 0, fish: 0, wash: 0, short: 0 };
    C.days.push(R);
    while (C.days.length > TUNE.c.days + 1) C.days.shift();
  }
  return R;
}
const HOME_TASKS = new Set(['sleep', 'home']);
// A go step walked to its end (sim.js execStep): st.w0 is where it began, [x, z], and st.wt the seconds walked
export function noteLeg(sim, s, st, T) {
  const w = st.w0; if (!w) return;
  const h = (st.wt || 0) / HOUR; if (!(h > 0)) return;
  const from = { x: w[0], z: w[1] }, a = placeAt(sim, from), b = placeAt(sim, s);
  if (a && b && a !== b) { const R = today(sim), k = routeKey(a, b); R.walk[k] = (R.walk[k] || 0) + h; }
  const u = sideOf(sim, from), v = sideOf(sim, s);
  if (u && v && u !== v) today(sim).climb += h;
  const P = sim.isl.pond;
  if (b === 'camp' && T && HOME_TASKS.has(T.kind) && P && Math.hypot(from.x - P.x, from.z - P.z) < P.r + TUNE.c.outR) today(sim).home += h;
}
// A night slept (sim.js FX.wake, a whole night, not a nap): the hours of sleep it lost against a bed in walls
export function noteNight(sim, s, sl, n) {
  const where = sl.slot === 'pond' ? 'pond' : sl.slot === 'cabin' || sl.slot === 'shorecabin' ? null : 'shore';
  if (!where) return;
  const bed = TUNE.sleep.bed[0], rate = (TUNE.sleep[sl.place] || TUNE.sleep.ground)[0], h = (sim.t - sl.start) / HOUR;
  if (!(h > 0)) return;
  const R = today(sim);
  const lost = Math.max(0, h * (1 - rate / bed) + (n && n.lost > 0 ? n.lost : 0) / bed);
  R.sleep[where] += lost;
  // and whose it was, at the shore (W3c: the shore cabins' beds go to those who lost the most, sleepLostBy)
  if (where === 'shore') { R.by ??= {}; R.by[s.id] = round3((R.by[s.id] || 0) + lost); }
  if (where === 'shore' && n && n.wetH >= TUNE.wetNightH) R.wet++;   // a night rained on, as a complaint counts it (comfort.js)
}
const round3 = (v) => Math.round(v * 1000) / 1000;
// The hours of sleep each settler lost under the lean-tos over the last week, today's nights included (sim.js
// assignShoreBeds): settler id -> hours, for everyone who slept a night out there in that time
export function sleepLostBy(sim) {
  const d = dayOf(sim), out = {};
  for (const R of sim.colony.days) if (R.d >= d - TUNE.c.days) for (const id in R.by || {}) out[id] = (out[id] || 0) + R.by[id];
  return out;
}
// A task ended (sim.js finishTask): the hours spent fishing from the shore or washing
export function noteTask(sim, s, T) {
  if (!T || !(sim.t > T.started)) return;
  const h = (sim.t - T.started) / HOUR;
  if (T.kind === 'fish' && !T.steps.some((q) => q.deep)) today(sim).fish += h;
  else if (T.kind === 'bathe') today(sim).wash += h;
}
// A trip to the pond for water with no bucket free (brain.js: the cask dry)
export function noteShort(sim) { today(sim).short++; }

// The completed days' records within the last week (today's is not complete)
const doneDays = (sim) => { const d = dayOf(sim); return sim.colony.days.filter((R) => R.d < d && R.d >= d - TUNE.c.days); };
// A statistic a week: summed over the completed days, scaled to a week while there are fewer
export function weekly(sim, f) {
  const D = doneDays(sim); if (!D.length) return 0;
  return D.reduce((a, R) => a + f(R), 0) * TUNE.c.days / D.length;
}
const walkWeek = (sim, a, b) => weekly(sim, (R) => R.walk[routeKey(a, b)] || 0);

/* ------------------------------ the save ------------------------------ */
export function checkColony(o, bad) {
  const C = o.colony; if (C == null) return;   // a save from before E3a: made new on restore
  if (typeof C !== 'object' || !Array.isArray(C.days) || typeof C.proposed !== 'object' || typeof C.pins !== 'object' || typeof C.scores !== 'object') return bad('colony');
  const fin = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  for (const R of C.days) {
    if (!R || !Number.isInteger(R.d) || typeof R.walk !== 'object' || !R.sleep) return bad('colony day');
    if (![R.home, R.climb ?? 0, R.sleep.shore, R.sleep.pond, R.wet ?? 0, R.fish, R.wash, R.short, ...Object.values(R.walk)].every(fin)) return bad('colony day');
    if (R.by != null && !(typeof R.by === 'object' && Object.keys(R.by).every((k) => /^\d+$/.test(k)) && Object.values(R.by).every(fin))) return bad('colony day');
  }
  for (const k in C.pins) if (!GOALS[k] || !(typeof C.pins[k] === 'number' && Number.isFinite(C.pins[k]))) return bad('colony pin');
  for (const k in C.proposed) if (!GOALS[k] || !(typeof C.proposed[k] === 'number' && Number.isFinite(C.proposed[k]))) return bad('colony proposed');
  for (const k in C.scores) { const S = C.scores[k]; if (!GOALS[k] || !S || !(typeof S.h === 'number' && Number.isFinite(S.h) && S.h >= 0) || typeof S.why !== 'string') return bad('colony score'); }
  if (!Number.isInteger(C.review) || C.review < 0) bad('colony review');
  if (C.measure != null && (typeof C.measure !== 'object' || !Object.values(C.measure).every(fin))) bad('colony measure');
}
// A save from before E3a: the projects already on the board, or offered and taken off by the CD (each kept off),
// counted as proposed, so none is proposed again
export function oldColony(sim, snap) {
  const C = newColony(), off = {
    explore: snap.exploreOffered, steps: snap.stepsOffered, pier: snap.pierOffered, buckets: snap.bucketsOffered,
    pondcamp: snap.pondCampOffered, showers: snap.showersOffered, pondcabin: snap.cabinOffered,
    pondcabin2: (snap.cabinMore || [])[0], pondcabin3: (snap.cabinMore || [])[1],
  };
  for (const k of POIS) if (snap.pathOffered && snap.pathOffered[k] === true) off['path-' + k] = 0;
  for (const P of PROJECTS) if (sim.goals.includes(P.goal) || off[P.goal] != null || goalDone(sim, P.goal)) C.proposed[P.goal] = 0;
  return C;
}

/* ------------------------------ the projects ------------------------------ */
// What each project would win back, in settler-hours a week, and the statistic behind it (the board's text).
// `can`: what it takes before the leader thinks of it at all (a tool, a place known, room on the island: the
// conditions of the leader's offers before E3a); `say`: the leader's words when it goes on the board.
const leaderOf = (sim) => sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
const DAY = 24 * HOUR;
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
// a statistic a week counting only the days after t0 (a cabin's need counts the nights since the last was built)
function weeklySince(sim, f, t0) {
  const d0 = t0 > -Infinity ? Math.floor(t0 / DAY) : -Infinity, D = doneDays(sim).filter((R) => R.d > d0);   // the whole days after t0's
  return D.length ? D.reduce((a, R) => a + f(R), 0) * TUNE.c.days / D.length : 0;
}
// when the last cabin of a kind was finished (-Infinity before the first)
const lastBuilt = (sim, type) => sim.sites.reduce((m, x) => (x.type === type && x.done ? Math.max(m, x.doneT ?? 0) : m), -Infinity);
// How much of a climb from the foot of the scarp to the land above it the steps would save: the flight's own time
// against the way round from its foot to its top by the walking map (0 if no flight). Measured the first time it
// is asked for and kept in the save (`colony.measure`): the walking map changes as paths and buildings go up, so a
// value worked out again after a load would differ from the one the game had been using.
function measured(sim, k, f) {
  const C = sim.colony, M = C.measure || (C.measure = {});
  if (M[k] == null) M[k] = f();
  return M[k];
}
export function stepsSave(sim) {
  return measured(sim, 'steps', () => {
    const F = scarpStairs(sim.isl, sim.nav);
    if (!F) return 0;
    const up = stairLinks(F)[0], P = findPath(sim.nav, up.from, up.to);
    const round = P ? pathTime(sim.nav, [up.from, ...P.filter((q) => q.link == null && q.linkEnd == null)]) : 0;
    return round > 0 ? Math.max(0, Math.min(0.95, 1 - up.g / WALK / round)) : 0;
  });
}
// The camp to the pond, one way, by the walking map, in hours (measured once and saved, as above)
function pondWalk(sim) {
  return measured(sim, 'pond', () => {
    const P = sim.isl.pond, fire = sim.lay.fire, Q = P && findPath(sim.nav, fire, P);
    return Q ? pathTime(sim.nav, [fire, ...Q]) / HOUR : 0;
  });
}
const cabin = (k, type, goals, label) => ({
  goal: goals[k], k, type,
  can: (sim) => (type === 'pondcabin' ? built(sim, 'pondfire') && !!(sim.lay.pondCabins || [])[k] : !!sim.phase1 && !!(sim.lay.shoreCabins || [])[k]) && (k === 0 || goalDone(sim, goals[k - 1])),
  score(sim) {
    const since = k ? lastBuilt(sim, type) : -Infinity, where = type === 'pondcabin' ? 'pond' : 'shore';
    const lost = weeklySince(sim, (R) => R.sleep[where], since);
    if (where === 'pond') {
      const w = (sim.cabinWishes || []).filter((t) => t > since && sim.t - t < TUNE.c.days * DAY).length;
      return { h: lost + w * TUNE.c.wishH, why: round1(lost) + ' h of sleep lost on the ground by the pond fire' + (k ? ', the beds full' : '') + (w ? ', ' + plural(w, 'wish') + ' for a cabin' : '') };
    }
    const wet = Math.round(weeklySince(sim, (R) => R.wet || 0, since));
    return { h: lost, why: round1(lost) + ' h of sleep lost under the lean-tos' + (wet ? ', ' + plural(wet, 'night') + ' rained on' : '') };
  },
  say(sim) {
    if (type === 'pondcabin') return k ? 'The beds out by the pond are full and the rest sleep on the ground. We build another cabin out there.' : 'Nights on the ground by the pond fire. We build a cabin out there, with beds.';
    const B = GUIDE.shorecabins, by = {};
    for (const g of sim.gripes) { const key = g.k + '|' + g.side + '|' + g.at; if (B.answers.includes(key)) by[key] = (by[key] || 0) + 1; }
    const top = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
    return k ? 'The lean-tos still lose us sleep. Another cabin at the shore.' : (top ? GUIDE_WHY[top] : B.own) + ' A cabin at the shore goes on the list.';
  },
});
// A lean-to taken down (item 9a, W3d; the CD, 2026-12-12: "When the leader proposes it", ranked by what it wins
// back): once phase 1 is done and nobody has a place under it (sim.js leantoSleepers: the settlers with no shore bed
// fill the lean-tos, the big one first), worth the cutting and carrying of the logs it gives back and the rolling of
// its rope (TUNE.c.logH and ropeH), won once and counted as a week's, like the leader's own reasons; nothing while
// anyone sleeps under it
const reclaimable = (type) => {
  const P = STRUCTURES[type] || [];
  return { logs: P.filter((p) => p.k && isLog(p.k)).length, rope: P.filter((p) => p.k === 'rope').length };
};
const leantoDown = (goal, type) => ({
  goal, down: type,
  can: (sim) => !!sim.phase1 && built(sim, type),   // (and nobody under it: its score is nothing until then)
  score(sim) {
    const n = leantoSleepers(sim, type);
    if (n) return { h: 0, why: plural(n, 'settler') + ' sleeping under it' };
    const R = reclaimable(type);
    return { h: R.logs * TUNE.c.logH + R.rope * TUNE.c.ropeH, why: 'nobody sleeps under it now, and it gives back ' + R.logs + ' logs and ' + plural(R.rope, 'length') + ' of rope' };
  },
  say: () => 'Nobody sleeps under the ' + BUILDINGS[type].label.toLowerCase() + ' now. We take it down and put its logs on the stack.',
});
const path = (k) => ({
  goal: 'path-' + k, path: k,
  can: (sim) => !!sim.tools.tiller && known(sim, k),
  // checked last, once the hours say it is wanted (it plans the whole path): a place with no way to it yet
  // (the pond above the scarp before the steps) is tried again at the next review
  ready: (sim) => !!pathPlan(sim, k),
  score(sim) {
    const w = walkWeek(sim, 'camp', k);
    return { h: w * (1 - PATH.cost), why: round1(w) + ' h walked between the camp and the ' + poiLabel(k) };
  },
  say: () => 'We will be going to the ' + poiLabel(k) + ' a lot. Let us make a proper path there.',
});
const PROJECTS = [
  {
    goal: 'explore',
    can: (sim) => !!sim.tools.sledge && !goalDone(sim, 'explore'),
    score: () => ({ h: TUNE.c.explore, why: 'the island past the beach unknown' }),
    say: () => 'There is more to this island than our beach. Fresh water, fruit. Let us find it.',
  },
  {
    // the leader's own idea once the pond below the falls is seen (the land above them only the long way round),
    // and the climbs it would save on top
    goal: 'steps',
    can: (sim) => !!sim.discovered.pond && !!scarpStairs(sim.isl, sim.nav),
    score(sim) {
      const w = weekly(sim, (R) => R.climb || 0), f = stepsSave(sim);
      return { h: TUNE.c.stepsOwn + w * f, why: w ? round1(w) + ' h climbing the scarp the long way round, ' + Math.round(f * 100) + '% of it saved by steps' : 'the land above the falls only the long way round the scarp' };
    },
    say: () => 'The long way round the scarp takes half a day. Let us cut steps up it, by the falls.',
  },
  {
    goal: 'pier',
    can: (sim) => !!sim.tools.sledge && built(sim, 'toolbench'),
    ready: (sim) => !!pierPlan(sim.isl, sim.lay),
    score(sim) {
      const f = weekly(sim, (R) => R.fish);
      return { h: f * (1 - 1 / TUNE.pierFish), why: round1(f) + ' h fishing from the shore, where the fish are smaller' };
    },
    say: () => 'With the sledgehammer and the saws we can build a pier, out to where the fish are bigger.',
  },
  {
    // the first pair: the CD's brief, "once they find freshwater source, they will build buckets" (2026-12-07),
    // a reason from the leader's guidebook rather than a statistic; more pairs: buckets (below)
    goal: 'buckets',
    can: (sim) => known(sim, 'pond') && built(sim, 'toolbench') && !!sim.tools.planer,
    // once the shower stalls are built and want their own pair, the washing they would save waits on it (step E3b:
    // at the leader's own 5 h the stalls' pair was never made on two of six soaks, and the stalls stood unused)
    score(sim) {
      if (sim.stallBucketsOffered && built(sim, 'showers') && (sim.buckets || []).length < bucketsWant(sim)) {
        const w = weekly(sim, (R) => R.wash) * TUNE.c.showerSave;
        if (w > TUNE.c.bucketsOwn) return { h: w, why: 'the shower stalls waiting on their own pair: ' + round1(w / TUNE.c.showerSave) + ' h washing in the sea and the pond' };
      }
      return { h: TUNE.c.bucketsOwn, why: 'fresh water at the pond and nothing to carry it in' };
    },
    say: () => 'The pond water is good. Let us cooper a pair of buckets, in case we ever need to carry it home.',
  },
  {
    // the leader's own idea once the first pair of buckets is made (the best water on the island, half a day
    // away: before E3a, the CD's answers of 2026-12-08, "Pond known + buckets"), and the walks home from work out
    // there on top
    goal: 'pondcamp',
    can: (sim) => known(sim, 'pond') && (sim.buckets || []).length >= TUNE.bucketsFirst && !!sim.lay.pondCamp,
    score(sim) {
      const w = weekly(sim, (R) => R.home);
      return { h: TUNE.c.pondCampOwn + 2 * w, why: w ? round1(w) + ' h walking home from work by the pond to sleep, and as long back out' : 'the best water on the island, ' + round1(pondWalk(sim)) + ' h walk from the camp' };
    },
    say: () => 'The pond has the best water on the island. A fire there, and whoever works out that way can sleep by it instead of walking home.',
  },
  {
    goal: 'showers',
    can: (sim) => built(sim, 'pondfire') && !!sim.lay.showers,
    score(sim) {
      const w = weekly(sim, (R) => R.wash);
      return { h: w * TUNE.c.showerSave, why: round1(w) + ' h washing in the sea and the pond' };
    },
    say: () => 'Three stalls by the pond fire, each with a tub over it. Fill it from the pond, pull the lever, and wash in fresh water.',
  },
  ...[0, 1, 2].map((k) => cabin(k, 'pondcabin', ['pondcabin', 'pondcabin2', 'pondcabin3'])),
  ...[0, 1].map((k) => cabin(k, 'shorecabin', ['shorecabins', 'shorecabins2'])),
  leantoDown('leantodown3', 'leanto3'), leantoDown('leantodown2', 'leanto2'), leantoDown('leantodown', 'leanto'),
  ...POIS.map(path),
];
export const PROJECT_OF = Object.fromEntries(PROJECTS.map((P) => [P.goal, P]));
export const isProject = (g) => !!PROJECT_OF[g];

// Each project's hours a week and why, now (sim.colony.scores: the board's text between reviews)
function scoreAll(sim) {
  const C = sim.colony;
  for (const P of PROJECTS) { const S = P.score(sim); C.scores[P.goal] = { h: round1(Math.max(0, S.h)), why: S.why }; }
}
// The unfinished projects on the board in the order of their hours, each where one of them was; those the CD
// pinned stay where they are. True if the order changed.
export function rankBoard(sim) {
  const C = sim.colony, at = [], gs = [];
  sim.goals.forEach((g, i) => { if (isProject(g) && !goalDone(sim, g) && C.pins[g] == null) { at.push(i); gs.push(g); } });
  const h = (g) => (C.scores[g] ? C.scores[g].h : 0);
  const order = gs.map((g, j) => [g, j]).sort((a, b) => h(b[0]) - h(a[0]) || a[1] - b[1]).map((x) => x[0]);
  let moved = false;
  order.forEach((g, j) => { if (sim.goals[at[j]] !== g) { moved = true; sim.goals[at[j]] = g; } });
  return moved;
}
// The leader's review (once a day after phase 1: at the morning scrum, or alone at TUNE.c.reviewAt): every
// project scored, those past TUNE.c.propose put on the board with the leader's reason (once: taken off by the
// CD, one stays off), more buckets if they are wanted, and the board ranked.
export function review(sim, atScrum = false) {
  const C = sim.colony, lead = leaderOf(sim);
  C.review = dayOf(sim);
  scoreAll(sim);
  for (const P of PROJECTS) {
    const g = P.goal, S = C.scores[g];
    if (C.proposed[g] != null || sim.goals.includes(g) || goalDone(sim, g)) continue;
    if (S.h < TUNE.c.propose || !P.can(sim) || (P.ready && !P.ready(sim))) continue;
    propose(sim, g, atScrum);
  }
  moreBuckets(sim, lead);
  if (rankBoard(sim)) {
    const top = sim.goals.filter((g) => isProject(g) && !goalDone(sim, g)).slice(0, 3);
    event(sim, lead, 'goal', lead.name + ' ranked the goals board by need' + (atScrum ? ' at the morning scrum' : '') + ': ' + top.map((g) => GOALS[g].label.toLowerCase() + ' (' + C.scores[g].h + ' h)').join(', ') + (top.length ? ' first.' : '.'));
  }
}
// The leader puts a project on the goals board (at the bottom: the ranking moves it), with the leader's reason
export function propose(sim, g, atScrum = false) {
  const C = sim.colony, lead = leaderOf(sim), P = PROJECT_OF[g], S = C.scores[g] || (C.scores[g] = (() => { const v = P.score(sim); return { h: round1(Math.max(0, v.h)), why: v.why }; })());
  C.proposed[g] = sim.t; sim.goals.push(g);
  say(sim, lead, P.say(sim), 'say');
  event(sim, lead, 'goal', lead.name + ' put ' + GOALS[g].label.toLowerCase() + ' on the goals board' + (atScrum ? ' at the morning scrum' : '') + ' (' + S.h + ' h a week: ' + S.why + ').');
}
// Another pair of buckets once the camp's are made and the trips to the pond with none to carry water in
// (noteShort) come to TUNE.c.propose hours a week, TUNE.c.shortH each (there and back for nothing), to TUNE.bucketsMax
// (the trips counted again from nothing once asked)
function moreBuckets(sim, lead) {
  const h = weekly(sim, (R) => R.short) * TUNE.c.shortH;
  if (h < TUNE.c.propose || (sim.buckets || []).length < bucketsWant(sim) || sim.bucketsWanted >= TUNE.bucketsMax) return;
  sim.bucketsWanted = Math.min(TUNE.bucketsMax, bucketsWant(sim) + 2);
  if (!sim.goals.includes('buckets')) sim.goals.push('buckets');
  for (const R of sim.colony.days) R.short = 0;
  say(sim, lead, 'We keep walking to the pond for water with nothing to carry it home in. Another pair of buckets.', 'say');
  event(sim, lead, 'goal', lead.name + ' asked for another pair of buckets (' + sim.bucketsWanted + ' in all; ' + round1(h) + ' h a week walked for water with none).');
}
// Every tick (brain.js leaderTick): the daily review once phase 1 is done, at TUNE.c.reviewAt if no scrum held it;
// and the shower stalls' own pair of buckets once they are built (their plan: the bather fills the tub with a pair
// kept out there, the CD's answers of 2026-12-08)
export function colonyTick(sim) {
  for (const s of sim.settlers) if (s.wish && !(sim.t - s.wish.t < TUNE.c.days * DAY)) delete s.wish;
  if (sim.phase1 && sim.colony.review !== dayOf(sim) && hourOf(sim) >= TUNE.c.reviewAt) review(sim);
  if (!sim.stallBucketsOffered && built(sim, 'showers')) {
    const lead = leaderOf(sim);
    sim.stallBucketsOffered = sim.t; sim.bucketsWanted = Math.min(TUNE.bucketsMax, bucketsWant(sim) + 2);
    if (!sim.goals.includes('buckets')) sim.goals.push('buckets');
    say(sim, lead, 'The showers want a pair of buckets of their own, kept out there by the pond.', 'say');
    event(sim, lead, 'goal', lead.name + ' asked for a pair of buckets for the showers (' + sim.bucketsWanted + ' in all).');
  }
}
// The board's text for a project: its hours a week and why, and whether the CD pinned it (ui.js)
export function projectLine(sim, g) {
  const S = sim.colony.scores[g]; if (!S) return '';
  return S.h + ' h a week: ' + S.why;
}
