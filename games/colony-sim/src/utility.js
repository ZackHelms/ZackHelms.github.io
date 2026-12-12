// utility.js — how a settler decides what to do next: the utility AI of the CD's design (ADR 0002, step
// E2; `.claude/colony-sim-2-design.md` §§ 5.4 and 6). Colony Sim's own simulation, not a zmhstudio block.
//
// Each need turns its meter into an URGENCY through a curve (the design's default shape, moved by the
// lesson that covers the need). Each action ADVERTISES what it gives (the meters it fills, and where it
// is done). A decision, made when an action ends, SCORES every action:
//
//   score = sum over needs of urgency(need) x gain(action, need)
//           x confidence x traits x schedule  -  travel  -  risk  +  seeded noise
//
// and picks among the top few, weighted by score. Every open job on the board (brain.js jobBoard, step E3b) is
// an action of its own, scored need x fit x role x needs met (jobOption); what the plan holds ahead of the board
// (the scrum, a paused task, an order of the CD's) is one action at the best job's score. Only a CRITICAL need (past the line its
// lesson sets) interrupts what a settler is doing (brain.js checkInterrupts); any other need waits for the
// next decision. The CD's four answers (2026-12-11): the design's curve with the lesson moving its knee;
// critical below the lesson's line; work a scored option; mealtimes and bedtime schedule modifiers.
import { TUNE } from './data.js';
import { rnd, hourOf, foodCount } from './sim.js';
import { waterFor, caskAt, pondEdge, seatOf, nearCamp, sleepSpot, bathroomSpot, showerPlan, isMealtime, nearestBush, JOB_ATTR, JOB_ROLES } from './brain.js';
import { lessonParam } from './beliefs.js';
import { WALK } from './nav.js';

const HOUR = 3600;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// The design's default urgency curve (§ 5.4), on a meter where 100 is fully met: near 0 from 100 to 70,
// rising gradually from 70 to 30, steeply from 30 to 10, and overriding (past 1) below 10.
export const CURVE = [[100, 0], [70, 0.05], [30, 0.3], [10, 1], [0, 1.5]];
// The needs a decision weighs. `lesson`: the lesson whose number is the need's line (lessonParam); `line`:
// a fixed line where no lesson covers it. A `critical` need past its line interrupts work (the CD, 2026-12-
// 11: "below the lesson's line"); the others never do (cleanliness, mood and health never end in a
// collapse: § Meters). Assumed, not decided: the mood and health lines (where the old rules rested).
export const NEEDS = {
  hunger: { label: 'hunger', lesson: 'skipMeal', critical: true },
  thirst: { label: 'thirst', lesson: 'thirst', critical: true },
  energy: { label: 'energy', lesson: 'overwork', critical: true },
  bladder: { label: 'bladder', line: () => TUNE.peeAt, critical: true },
  bowel: { label: 'bowel', line: () => TUNE.pooAt, critical: true },
  clean: { label: 'cleanliness', lesson: 'hygiene' },
  mood: { label: 'mood', line: () => TUNE.u.restMood },
  health: { label: 'health', line: () => TUNE.u.restHealth },
};
export const lineOf = (s, k) => (NEEDS[k].lesson ? lessonParam(s, NEEDS[k].lesson) : NEEDS[k].line());

// The need's urgency at meter value v, for a settler whose line for it is c. The lesson moves the curve's
// knee (the CD's answer, 2026-12-11): the meter from c to 100 is laid over the default curve's 10 to 100,
// and 0 to c over its 0 to 10, so the curve keeps its shape and turns overriding exactly at the line. With
// c at 10 it is the design's curve unchanged.
export function urgency(v, c) {
  const x = v >= c ? 10 + (v - c) * 90 / Math.max(1e-6, 100 - c) : c > 0 ? v * 10 / c : 0;
  for (let i = 1; i < CURVE.length; i++) {
    const [x0, u0] = CURVE[i - 1], [x1, u1] = CURVE[i];
    if (x >= x1) return u0 + (u1 - u0) * (x0 - x) / (x0 - x1);
  }
  return CURVE[CURVE.length - 1][1];
}
// A gain counts in quarter-meters: 25 points of a need is a full answer to it (assumed, not decided), so a
// meal (36) answers hunger whatever the meter reads and a cup of water at 90% answers little.
export const gainOf = (pts) => Math.max(0, Math.min(1, pts / TUNE.u.gainUnit));

// What makes a need critical now: its meter past its line (thirst only with water to be had), or, for
// sleep, the hour past the bedtime the "Bed at a sane hour" lesson sets (or before 04:30), which is that
// lesson's line. A need put off with Later is not critical while the Later runs, except a meter past its
// line. Returns [{ need, kind, lesson, why }], the most pressing first.
const ACT = { hunger: 'eat', thirst: 'drink', energy: 'sleep', bladder: 'pee', bowel: 'poo' };
// With o.later false a Later is not looked at (a refusal is judged on the need itself: brain.js learnedNeed).
export function criticalNeeds(sim, s, o = {}) {
  const out = [], m = s.m, h = hourOf(sim), delayed = (k) => o.later !== false && s.delay && s.delay[k] > sim.t;
  for (const k of ['bladder', 'bowel', 'energy', 'hunger', 'thirst']) {
    if (m[k] >= lineOf(s, k)) continue;
    if (k === 'thirst' && !waterFor(sim, s)) continue;
    out.push({ need: k, kind: ACT[k], lesson: NEEDS[k].lesson || null, why: k });
  }
  if ((h >= lessonParam(s, 'lateNight') || h < 4.5) && !delayed('sleep') && !out.some((c) => c.kind === 'sleep')) out.push({ need: 'energy', kind: 'sleep', lesson: 'lateNight', why: 'bedtime' });
  return out;
}

// What each personal action gives (in meter points) and where it is done, for this settler now: the same
// choices makeTask makes, so the advertisement is what the task will do. An action with nothing to offer
// (no water to be had, no food anywhere) is not advertised.
export function advertise(sim, s) {
  const m = s.m, lay = sim.lay, fire = lay.fire, out = [];
  const ad = (kind, gains, at, extra = {}) => out.push({ kind, gains, at, ...extra });
  const bath = bathroomSpot(sim, s);
  ad('pee', { bladder: 100 - m.bladder }, bath || s);
  ad('poo', { bowel: 100 - m.bowel }, bath || s);
  // sleep: up to what the place allows (a nap by day: two hours or to 70%)
  const sp = sleepSpot(sim, s), h = hourOf(sim), cap = (TUNE.sleep[sp.place === 'bed' ? 'bed' : sp.place === 'leanto' ? 'leanto' : 'ground'] || [0, 72])[1];
  const nap = h >= TUNE.latestWake && h < 18;
  ad('sleep', { energy: Math.max(0, (nap ? Math.min(70, cap) : cap) - m.energy), health: nap ? 2 : 10 }, sp.at, { nap });
  // eat: what they carry, a packed lunch, the camp's store at the fire, or a bush
  const far = dist(s, fire) >= 60, ready = foodCount(sim, 'meal') + foodCount(sim, 'dried') + foodCount(sim, 'fish') + foodCount(sim, 'berries') / 4;
  if (s.carry && s.carry.food && s.carry.item !== 'meat' && far && !(s.packed > 0)) ad('eat', { hunger: (s.carry.item === 'fish' ? TUNE.rawFish : 4 * TUNE.berry) }, s, { src: 'carry' });
  else if (s.packed > 0 && far) ad('eat', { hunger: TUNE.meal }, s, { src: 'packed' });
  else if ((ready >= 0.25 || foodCount(sim, 'meat') > 0) && dist(s, fire) < 150) ad('eat', { hunger: TUNE.meal, mood: 2 }, seatOf(sim, s), { src: 'fire' });
  else { const b = nearestBush(sim, s); if (b) ad('eat', { hunger: 4 * TUNE.berry }, b, { src: 'bush' }); }
  // drink: the cask or the pond's bank (waterFor)
  const w = waterFor(sim, s);
  if (w === 'cask') ad('drink', { thirst: Math.min(100 - m.thirst, (sim.water || 0) / TUNE.litrePerThirst) }, caskAt(sim));
  else if (w === 'pond') { const E = pondEdge(sim, s); if (E) ad('drink', { thirst: 100 - m.thirst }, E.edge); }
  // a wash: a shower where the stalls are worth the walk, else the sea (to 70% at most)
  const sh = showerPlan(sim, s);
  ad('bathe', sh ? { clean: 100 - m.clean, mood: 6 } : { clean: Math.max(0, 70 - m.clean), mood: 3 }, sh ? lay.showers : lay.bath);
  // rest by the fire: a little mood, a little energy (to 85%), and time to heal
  const P = nearCamp(sim, s);
  ad('rest', { mood: 8, energy: Math.max(0, Math.min(85, m.energy + 2.25) - m.energy), health: 4 }, P ? P.fire : fire);
  return out;
}

// The schedule modifier (the CD's answer, 2026-12-11): mealtimes, and another settler already eating at
// the fire, make eating at the fire likelier; the hour before bedtime makes sleep likelier, and the day
// makes it less likely (a nap only when worn out); washing is a daytime thing (assumed, not decided, as
// the old rule had it). Assumed, not decided: every number (TUNE.u).
export function scheduleOf(sim, s, a) {
  const h = hourOf(sim), U = TUNE.u;
  if (a.kind === 'eat') {
    let k = isMealtime(h) ? U.mealtime : 1;
    if (a.src === 'fire' && sim.settlers.some((o) => o !== s && o.act === 'eat' && dist(o, sim.lay.fire) < 15)) k *= U.company;
    return k;
  }
  if (a.kind === 'sleep') {
    const bed = lessonParam(s, 'lateNight');
    if (h >= bed || h < 4.5) return U.night;
    if (h >= bed - 1) return 1 + (U.night - 1) * (h - (bed - 1));
    return U.day;
  }
  if (a.kind === 'bathe') return h > 6.5 && h < 20 ? 1 : 0;
  return 1;
}
// Trait modifiers come with traits as data (step E5); confidence and risk with beliefs (step E4). Until
// then each is neutral, and the inspector says so.
const traitOf = () => 1, confidenceOf = () => 1, riskOf = () => 0;
// The cost of the walk: U.travel a game hour of walking (WALK metres a game second).
export const travelOf = (s, at) => (at ? TUNE.u.travel * dist(s, at) / WALK / HOUR : 0);

// How well a settler's own needs are met, for the job board (the design's § 7.3: "hungry or exhausted settlers
// take care of themselves first"): 1 - TUNE.j.metK x the worst urgency among their needs (at most 1)
export function metOf(s) {
  let w = 0;
  for (const k in NEEDS) if (s.m[k] != null) w = Math.max(w, urgency(s.m[k], lineOf(s, k)));
  return 1 - TUNE.j.metK * Math.min(1, w);
}
// A job's fit for s: the attribute it wants (brain.js JOB_ATTR), 1 + fitPer a point over fitMid, within the CD's
// 0.7-1.3 (2026-12-11; skills come with E5)
export const fitOf = (s, kind) => { const J = TUNE.j, a = JOB_ATTR[kind]; return a ? clamp(1 + J.fitPer * (s.attrs[a] - J.fitMid), J.fitMin, J.fitMax) : 1; };
// A job from the board as an option for s: job x need x fit x role x met (the CD's answers, 2026-12-11), the need
// h / (h + half) so a 40 h project is not ten times a 4 h one
export function jobOption(sim, s, j, met, n = 0) {
  const J = TUNE.j, need = j.h / (j.h + J.half), fit = fitOf(s, j.kind), role = (JOB_ROLES[j.kind] || []).includes(s.role) ? J.role : 1;
  return { kind: 'work', key: 'work:' + j.key, job: j, score: J.job * need * fit * role * met + n, why: [], parts: { sched: 1, travel: 0, noise: n, need, fit, role, met } };
}

// Score every option for settler s now. `crit`: the critical needs (criticalNeeds), whose urgency is held
// at 1 at least (a bedtime past makes sleep overriding whatever the energy meter reads). Options: the
// advertised actions, the jobs on the board (`jobs`: brain.js jobBoard, each one option), and idling. When the
// plan's head holds something that comes before the board (`plan`: its label; the scrum, a paused task, an order
// of the CD's), it is one option in the jobs' place, at the best job's score or the old flat duty, whichever is
// more (as E2 took it before any job).
// `only: 'work'` scores the jobs alone. Returns them highest first, each { kind, key, score, label, why:
// [[need, urgency, gain]], parts: { sched, travel, noise, and for a job need, fit, role, met } }.
export function scoreOptions(sim, s, o = {}) {
  const crit = o.crit || criticalNeeds(sim, s, o), U = TUNE.u, delayed = (k) => o.later !== false && s.delay && s.delay[k] > sim.t;
  const critKinds = new Set(crit.map((c) => c.kind)), critNeed = new Set(crit.map((c) => c.need));
  const R = o.noise === false ? null : rnd(sim, 'decide/' + s.id), noise = () => (R ? (R.next() - 0.5) * 2 * U.noise : 0);
  const res = [];
  if (o.jobs) {
    const met = metOf(s), J = o.jobs.map((j) => jobOption(sim, s, j, met, o.plan ? 0 : noise())).sort((a, b) => b.score - a.score);
    if (o.only === 'work') return J;
    if (o.plan) { const n = noise(); res.push({ kind: 'job', key: 'plan', score: Math.max(U.duty, J.length ? J[0].score : 0) + n, label: o.plan, why: [], parts: { sched: 1, travel: 0, noise: n } }); }
    else res.push(...J);
  }
  for (const a of advertise(sim, s)) {
    if (delayed(a.kind) && !critKinds.has(a.kind)) continue;
    let sum = 0; const why = [];
    for (const k in a.gains) {
      // the action that answers a critical need answers it in full (a bedtime's sleep, whatever the meter)
      const cr = critNeed.has(k) && critKinds.has(a.kind) && ACT[k] === a.kind;
      if (!NEEDS[k] || (a.gains[k] <= 0 && !cr)) continue;
      const u = cr ? Math.max(1, urgency(s.m[k], lineOf(s, k))) : urgency(s.m[k], lineOf(s, k));
      const g = cr ? 1 : gainOf(a.gains[k]); if (u * g < 1e-4) continue;
      sum += u * g; why.push([k, u, g]);
    }
    const sched = critKinds.has(a.kind) ? Math.max(scheduleOf(sim, s, a), U.critFloor) : scheduleOf(sim, s, a);
    const travel = travelOf(s, a.at), n = noise();
    const score = sum * confidenceOf(sim, s, a) * traitOf(sim, s, a) * sched - travel - riskOf(sim, s, a) + n;
    res.push({ kind: a.kind, key: a.kind, score, why, parts: { sched, travel, noise: n }, nap: a.nap, src: a.src });
  }
  res.push({ kind: 'idle', key: 'idle', score: U.idle, why: [], parts: { sched: 1, travel: 0, noise: 0 } });
  return res.sort((a, b) => b.score - a.score);
}

// The pick: a weighted draw among the top few (at most U.pickTop, each within U.pickNear of the best's
// score), from the settler's own decide stream, so they are not perfectly robotic and yet never far from
// their best. Returns the options in the order to try them: the pick first, then the rest by score.
export function pickOrder(sim, s, opts) {
  const U = TUNE.u, best = opts[0];
  if (!best || best.score <= 0) return opts;
  const pool = opts.filter((x, i) => i < U.pickTop && x.score > 0 && x.score >= best.score * U.pickNear);
  if (pool.length < 2) return opts;
  const tot = pool.reduce((a, x) => a + x.score, 0);
  let r = rnd(sim, 'decide/' + s.id).next() * tot, k = 0;
  while (k < pool.length - 1 && r >= pool[k].score) { r -= pool[k].score; k++; }
  return [pool[k], ...opts.filter((x) => x !== pool[k])];
}

// The words for an option, for the settler panel's "Thinking" list.
export function optionLabel(x) {
  const L = { pee: 'Find a private spot', poo: 'Go to the latrine', sleep: x.nap ? 'Nap' : 'Sleep', eat: x.src === 'bush' ? 'Eat berries off a bush' : x.src === 'packed' ? 'Eat the packed lunch' : x.src === 'carry' ? 'Eat what they gathered' : 'Eat at the fire', drink: 'Drink', bathe: 'Wash', rest: 'Rest by the fire', idle: 'Idle' };
  return x.kind === 'job' ? x.label : x.kind === 'work' ? x.job.label : L[x.kind] || x.kind;
}
