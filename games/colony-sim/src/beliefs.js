// Beliefs (step E4a of the course correction, ADR 0002; the CD's answers, 2026-12-12): each written lesson
// is now a belief a settler holds with a confidence from 0 to 1 ("late nights spoil the next day", 64%), in
// place of a number that only ever moved toward its target. The design's rule (.claude/colony-sim-2-design.md
// § 8.1): when a settler lives through a test of a belief, confidence += rate x (outcome - expected), where
// the expected outcome is the confidence itself, the rate scales with INT, and a harm that shows only later
// (a poor day after a late night) is realized by a WIS and INT chance, or never. It moves both ways (the CD's
// answer): a risk taken that costs nothing lowers it a little, so a settler can drift back into a mistake
// and learn it again.
//
// What a belief does is what its lesson did: its number (when to stop work, when to go to bed, ...) is the
// lesson's start moved toward its target by the confidence, and past TUNE.b.refuse the settler refuses an
// order that repeats the mistake. Colony Sim's own code (the CD, 2026-12-12), like utility.js.
import { TUNE, LESSONS, LEARNED, DOUBTED } from './data.js';
import { rnd, dayOf, event, say, goalDone } from './sim.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** How sure s is of the belief behind lesson `key` (0 if they have never tested it). */
export const confidence = (s, key) => (s.beliefs[key] ? s.beliefs[key].c : 0);
/** The lesson's number s acts on: its start moved toward its target by the confidence. */
export function lessonParam(s, key) { const L = LESSONS[key]; return L.start + confidence(s, key) * (L.target - L.start); }
/** Sure enough to refuse an order that repeats the mistake (and to act on it unasked). */
export const learned = (s, key) => confidence(s, key) >= TUNE.b.refuse;
/** How far one test moves a belief: INT sets it (the design's § 5.1, "learning rate"). */
export function learnRate(s) { return clamp(TUNE.b.rate + TUNE.b.rateInt * (s.attrs.INT - 12), TUNE.b.rateMin, TUNE.b.rateMax); }
/** The chance a harm that shows only later is tied back to its cause (WIS and INT, as the lessons were). */
export function realizeChance(s) { return clamp(0.15 + 0.04 * ((s.attrs.INT + s.attrs.WIS) / 2 - 10), 0.1, 0.6); }

/**
 * s lives through a test of the belief behind lesson `key`. `yes`: the outcome bore it out (the harm it
 * warns of came, or a shower was worth the walk); otherwise the risk was taken and nothing came of it.
 * `why`: what happened, in words, for the panel. `delayed`: a harm that shows only later, realized by
 * chance. `sev`: how hard the outcome hit (1 a collapse; less a bad day). Returns the new confidence, or
 * null if the settler did not make the connection.
 */
export function evidence(sim, s, key, yes, why, opts = {}) {
  const L = LESSONS[key]; if (!L) return null;
  if (yes) { s.dayHarm ??= {}; s.dayHarm[key] = true; }
  if (yes && opts.delayed && rnd(sim, 'learn/' + s.id).next() >= realizeChance(s)) return null;
  const b0 = s.beliefs[key], c0 = b0 ? b0.c : 0, rate = learnRate(s);
  if (!yes && !(c0 > 0)) return null;   // nothing to doubt: a risk that costs nothing teaches only one who believed it
  const c = yes ? c0 + rate * (opts.sev ?? 1) * (1 - c0) : c0 - rate * TUNE.b.calm * c0;
  const b = s.beliefs[key] = { c, n: (b0 ? b0.n : 0) + 1, day: dayOf(sim), why, since: b0 ? b0.since : null };
  const line = TUNE.b.refuse;
  if (c0 < line && c >= line) {
    const first = b.since == null;
    b.since = dayOf(sim); s.stats.learned++;
    event(sim, s, 'learn', s.name + (first ? ' learned: ' : ' believes again: ') + L.belief + ' (' + pct(c) + ', ' + L.fmt(lessonParam(s, key)) + ').');
    if (first) say(sim, s, LEARNED[key], 'learn');
    if (key === 'groundSit' && first) seatsNext(sim);
  } else if (c0 >= line && c < line) {
    event(sim, s, 'doubt', s.name + ' doubts: ' + L.belief + ' (' + pct(c) + ', ' + L.fmt(lessonParam(s, key)) + ').');
    say(sim, s, DOUBTED[key], 'say');
  }
  if (yes && key === 'dullTools' && s.role === 'leader') toolbenchFirst(sim, s);
  if (!(c0 < line && c >= line) && !(c0 >= line && c < line) && yes) {
    event(sim, s, 'belief', s.name + ': ' + L.belief + ', ' + pct(c0) + ' to ' + pct(c) + ' (' + why + ').');
  }
  return c;
}
const pct = (c) => Math.round(c * 100) + '%';

// CD, 2026-12-05: sore and dirty from the bare ground, they learn; the leader puts the log seats near the
// top of the goals (second, after whatever is first)
function seatsNext(sim) {
  if (goalDone(sim, 'seats') || sim.goals.indexOf('seats') === 1) return;
  const lead = sim.settlers.find((o) => o.role === 'leader'), i = sim.goals.indexOf('seats');
  if (i >= 0) sim.goals.splice(i, 1);
  sim.goals.splice(Math.min(1, sim.goals.length), 0, 'seats');
  if (lead) { say(sim, lead, 'Enough sitting in the dirt. Some log seats round the fire, next.', 'say'); event(sim, lead, 'goal', lead.name + ' put log seats near the top of the goals.'); }
}
// a hurt from a dull tool: the leader puts the tool bench first, until it is built (as the lesson did)
function toolbenchFirst(sim, s) {
  if (goalDone(sim, 'toolbench')) return;
  const i = sim.goals.indexOf('toolbench'); if (i > 0) { sim.goals.splice(i, 1); sim.goals.unshift('toolbench'); }
  else if (i < 0) sim.goals.unshift('toolbench');
  say(sim, s, 'These tools are getting dangerous. The tool bench comes first now.', 'say');
  event(sim, s, 'goal', s.name + ' moved the tool bench to the top of the goals.');
}

/** Each evening (sim.js nightlyReview): the risks taken today that cost nothing lower their beliefs. */
export function calmDay(sim, s) {
  const R = s.dayRisk || {}, H = s.dayHarm || {};
  for (const k in R) if (!H[k]) evidence(sim, s, k, false, R[k]);
  s.dayRisk = {}; s.dayHarm = {};
}
/** A risk s took today that the belief behind `key` warns of (weighed in calmDay). */
export function risked(s, key, why) { s.dayRisk ??= {}; s.dayRisk[key] ??= why; }

/** A test sets a confidence outright. */
export function setConfidence(s, key, c) { s.beliefs[key] = { c, n: 1, day: 1, why: 'set', since: c >= TUNE.b.refuse ? 1 : null }; }

/** A save from before E4a: each lesson learned becomes a belief as sure as its number was far along. */
export function beliefsFromLessons(s) {
  const B = {};
  for (const k in s.lessons || {}) {
    const L = LESSONS[k], l = s.lessons[k]; if (!L || !Number.isFinite(l.v)) continue;
    const c = clamp((l.v - L.start) / (L.target - L.start), 0, 1);
    B[k] = { c, n: l.times || 1, day: l.day || 1, why: 'learned before beliefs', since: c >= TUNE.b.refuse ? (l.day || 1) : null };
  }
  return B;
}
