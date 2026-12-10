// comfort.js — how a settler's night feels against their tolerance of heat and cold, and the complaints
// that come of it (phase 3, item 9a, step W2). The CD, 2026-12-10 (TODO.md § Colony Sim, item 9a, verbatim):
// each settler has a temperature tolerance; the chance they mention it to the leader grows in proportion to
// how far past it the night was; such a night is less restful (energy, comfort); a cabin's walls keep out
// cold, rain and wind; and "This kind of mechanism can be leveraged to influence emergent behavior related to
// other comfort things too ... lets solidify this type of mechanism in the code base". Then four answers:
// the founders' tolerances hand-set and the newcomers' from the seed; a shelter shifts what the sleeper feels
// (zmh-weather's weather-comfort.js: open, a lean-to, walls); a complaint is said to the leader and listed on
// the goals board; a night past it means less energy and a lower mood.
//
// The mechanism, written for more than nights (straw hats against the sun are the CD's next example):
//  1. a COMFORT row names a discomfort: what it is past, where, and the words for it;
//  2. while it lasts, pastTolerance() says how far past (degrees); the effect follows from that number;
//  3. once it is over, the chance to say so is complaintChance(the average degrees), drawn from the seed
//     (seedDraw: no random stream moves) — a complaint is s.gripe until it is said to the leader (sim.js social)
//     or forgotten (TUNE.gripeDays);
//  4. said, it joins sim.gripes, which the leader keeps (TUNE.gripeKeepDays) and reads as problems
//     (problemsOf), the board's list; a later step's solution answers a problem.
// Derived, never saved: tolerances and the felt temperature. Saved: s.sleep's running sums, s.night,
// s.gripe, sim.gripes (sim.js validateSnap).
import { TUNE, FOUNDERS, NEWCOMERS, TOL_RANGE, SLEEP_ORDER } from './data.js';
import { weatherAtTime, seedDraw } from './climate.js';
import { feltUnder, pastTolerance, complaintChance } from './weather-comfort.js';

const DEFS = [...FOUNDERS, ...NEWCOMERS];
// the shelter each sleeping place is (TUNE.sleep's places)
export const SHELTER_OF = { bed: 'walls', hut: 'walls', leanto: 'leanto', ground: 'open', wild: 'open' };
// the discomforts (one so far: a night too cold or too hot), each side's words, and where it was felt:
// `at` is a sleep's slot made into a place (whereSlept)
export const COMFORT = {
  night: {
    sides: { cold: 'too cold', hot: 'too hot' },
    said: { cold: (w) => 'Cold night ' + w + '. I hardly slept.', hot: (w) => 'Too hot to sleep ' + w + ' last night.' },
  },
};
export const WHERE = { leanto: 'in the lean-tos', camp: 'on the ground at camp', pond: 'on the ground by the pond', cabin: 'in the cabins by the pond' };
function whereSlept(sl) {
  if (!sl || !sl.slot) return null;
  return SLEEP_ORDER.includes(sl.slot) ? 'leanto' : sl.slot === 'ground' ? 'camp' : sl.slot === 'pond' ? 'pond' : sl.slot === 'cabin' ? 'cabin' : null;
}

// A settler's tolerance { cold, hot, note }: a founder's as written, a newcomer's from the seed
export function toleranceOf(sim, s) {
  const F = DEFS[s.id];
  if (F && F.tol) return F.tol;
  const u = seedDraw(sim.seed, 1000 + s.id, 1), v = seedDraw(sim.seed, 1000 + s.id, 2), r = (a, x) => Math.round((a[0] + (a[1] - a[0]) * x) * 2) / 2;
  return { cold: r(TOL_RANGE.cold, u), hot: r(TOL_RANGE.hot, v), note: null };
}
// What a shelter feels like now ({ cold, hot }, deg C felt), read every TUNE.feltStep seconds of game time at
// the step's own start, so it is the same whoever asks first (kept per sim, never saved)
const kept = new WeakMap();
export function feltNow(sim, shelter) {
  const b = Math.floor(sim.t / TUNE.feltStep);
  let k = kept.get(sim);
  if (!k || k.b !== b) { k = { b, at: weatherAtTime(sim, b * TUNE.feltStep), v: {} }; kept.set(sim, k); }
  return k.v[shelter] ??= feltUnder(k.at, shelter);
}
// How far past their tolerance a sleeper is now ({ cold, hot, side, deg }); none for someone not asleep
export function sleepPast(sim, s) {
  if (!s.sleep) return { cold: 0, hot: 0, side: null, deg: 0 };
  return pastTolerance(feltNow(sim, SHELTER_OF[s.sleep.place] || 'open'), toleranceOf(sim, s));
}
// A night's rest past the tolerance: [rate, cap] of the energy the place gives, made less by `deg` degrees
export function restPast(rate, cap, deg) {
  return [rate * Math.max(TUNE.restRateFloor, 1 - TUNE.restRatePerDeg * deg), cap - TUNE.restCapPerDeg * deg];
}
// The night just slept, from its running sums (sim.js drain): { t, cold, hot, side, deg, at }, the average
// degrees past on each side over the hours asleep
export function nightOf(sim, sl) {
  const h = sl && sl.hrs > 0 ? sl.hrs : 0, cold = h ? sl.cold / h : 0, hot = h ? sl.hot / h : 0;
  return { t: sim.t, cold, hot, side: cold > hot ? 'cold' : hot > 0 ? 'hot' : null, deg: Math.max(cold, hot), at: whereSlept(sl) };
}
// Whether this night is complained of: the chance in proportion to how far past it was, drawn from the seed,
// the settler and the hour they woke
export function complains(sim, s, night) {
  return night.deg > 0 && night.at != null && seedDraw(sim.seed, s.id, Math.floor(sim.t / 60)) < complaintChance(night.deg);
}
// How much lower mood aims the day after a night past it (0 once TUNE.badNightHours have gone)
export function badNightMood(sim, s) {
  const n = s.night;
  if (!n || !(n.deg > 0) || sim.t - n.t >= TUNE.badNightHours * 3600) return 0;
  return Math.min(TUNE.badNightMoodMax, TUNE.badNightMoodPerDeg * n.deg);
}
// The leader's problems: what was said to the leader in the last TUNE.gripeDays, by kind, side and place, the most
// said first: [{ k, side, at, n, who: [ids], worst, label }]
export function problemsOf(sim, days = TUNE.gripeDays) {
  const by = new Map();
  for (const g of sim.gripes || []) {
    if (sim.t - g.t > days * 86400) continue;
    const key = g.k + '|' + g.side + '|' + g.at;
    let p = by.get(key);
    if (!p) { p = { k: g.k, side: g.side, at: g.at, n: 0, who: [], worst: 0, label: 'Nights ' + COMFORT[g.k].sides[g.side] + ' ' + WHERE[g.at] }; by.set(key, p); }
    p.n++; p.worst = Math.max(p.worst, g.deg); if (!p.who.includes(g.sid)) p.who.push(g.sid);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || b.worst - a.worst);
}
// A save's comfort fields, checked (sim.js validateSnap): throws through `bad`
export function checkComfort(o, bad) {
  const isG = (g) => g && COMFORT[g.k] && COMFORT[g.k].sides[g.side] && WHERE[g.at] && Number.isFinite(g.t) && Number.isFinite(g.deg) && g.deg > 0;
  if (o.gripes != null && !(Array.isArray(o.gripes) && o.gripes.every((g) => isG(g) && Number.isInteger(g.sid)))) bad('gripes');
  for (const s of o.settlers) {
    if (s.gripe != null && !isG(s.gripe)) bad('settler gripe');
    if (s.night != null && !([s.night.t, s.night.cold, s.night.hot, s.night.deg].every(Number.isFinite) && (s.night.side === null || s.night.side === 'cold' || s.night.side === 'hot'))) bad('settler night');
    if (s.sleep && ['cold', 'hot', 'hrs'].some((k) => s.sleep[k] != null && !(Number.isFinite(s.sleep[k]) && s.sleep[k] >= 0))) bad('settler sleep comfort');
  }
}
