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
//  3. once it is over, it is said if it cost them sleep (W3b-2; W2 drew a chance in proportion to the degrees)
//     — a complaint is s.gripe until it is said to the leader (sim.js social, or at the morning scrum:
//     scrum.js) or forgotten (TUNE.gripeDays);
//  4. said, it joins sim.gripes, which the leader keeps (TUNE.gripeKeepDays) and reads as problems
//     (problemsOf), the board's list; a later step's solution answers a problem.
// Derived, never saved: tolerances and the felt temperature. Saved: s.sleep's running sums, s.night,
// s.gripe, sim.gripes (sim.js validateSnap).
//
// Step W3a (2026-12-10): a night in a cabin is judged as a room (zmh-weather's feltIn on the cabin plan's
// `room`: the sleepers in it and the walls warm its air, the breeze through its open eaves carries the heat
// off; no breeze reaches a sleeper), and settlers get used to the island (the CD: "Settlers acclimatize
// too"): a tolerance moves with the running mean of the island's daily mean temperature since the settler
// came ashore (zmh-weather's adaptedTolerance, the adaptive comfort model), from ADAPT.home where it is as
// written. Both derived, never saved: the running mean is a fold over the weather's days from the day they
// landed (trmOf), so an old save gets it too.
//
// Step W3b-1 (2026-12-10): wet nights. The CD, asked what should move the leader to build the shore cabins:
// "Wet, windy nights" (and better beds, W3b-2), and "The more sleep it costs them the more weight the
// complaint holds. Each night this happens they complain on those mornings too." The rain that reaches a
// sleeper is zmh-weather's rainInside through the lean-to's open front and ends (leantoOpenings: which way they
// face on the island, from the camp's frame, and the lean-to's own shape), all of it on the ground, none in a
// bed or a hut. While it rains on them (RAIN_WETS or more) the night rests less, as if TUNE.wetDegPerMm degrees
// past their tolerance a millimetre an hour (at most TUNE.wetDegMax); the rain's chill joins the felt
// temperature by the same share. A night rained on for TUNE.wetNightH or more is always complained of (the
// 'wet' row), with how long; a night that is not is judged for heat and cold as before.
//
// Step W3b-2 (2026-12-10): the CD's rule replaces W2's chance in step 3: every night past the tolerance that
// cost the sleeper rest is complained of that morning (a night of TUNE.gripeLost energy or more lost). What a
// night cost is s.sleep.lost, summed in sim.js drain step by step (the energy an hour the place gives, less
// what it gave past their tolerance, over the hours asleep): nightOf's `lost`, carried in the
// complaint, from which the leader's guidebook weighs it as a vote (scrum.js). A sleep from before W3b-2 has
// none: its lost is null, and a night past the tolerance counts.
import { TUNE, FOUNDERS, NEWCOMERS, TOL_RANGE, SLEEP_ORDER } from './data.js';
import { weatherAtTime, weatherOf, seedDraw } from './climate.js';
import { weatherDay } from './weather.js';
import { feltUnder, feltIn, pastTolerance, runningMean, adaptedTolerance, ADAPT, rainInside, RAIN_WETS } from './weather-comfort.js';
import { CABIN, VENT, VENT_OPTS, VENT_WIN_BED, SHORE_BED0, leantoShape } from './structures.js';

const DEFS = [...FOUNDERS, ...NEWCOMERS];
// the shelter each sleeping place is (TUNE.sleep's places); a bed is in a cabin, judged as its room (feltBed)
export const SHELTER_OF = { bed: 'cabin', hut: 'walls', leanto: 'leanto', ground: 'open', wild: 'open' };
// the discomforts (a night too cold or too hot; a night rained on), each side's words, how the worst is told
// and where it was felt: `at` is a sleep's slot made into a place (whereSlept)
export const COMFORT = {
  night: {
    sides: { cold: 'too cold', hot: 'too hot' },
    said: { cold: (w) => 'Cold night ' + w + '. I hardly slept.', hot: (w) => 'Too hot to sleep ' + w + ' last night.' },
    worst: (d) => 'up to ' + Math.round(d) + '° past',
  },
  wet: {
    sides: { wet: 'wet' },
    said: { wet: (w, at) => (at === 'leanto' ? 'Rain blew into the lean-to all night. Soaked through.' : 'Rained on all night ' + w + '. Soaked through.') },
    worst: (d) => 'rained on up to ' + (Math.round(d * 10) / 10) + ' h',
  },
};
export const WHERE = { leanto: 'in the lean-tos', camp: 'on the ground at camp', pond: 'on the ground by the pond', cabin: 'in the cabins by the pond', shore: 'in the cabins at the shore' };
function whereSlept(sl) {
  if (!sl || !sl.slot) return null;
  return SLEEP_ORDER.includes(sl.slot) ? 'leanto' : sl.slot === 'ground' ? 'camp' : sl.slot === 'pond' ? 'pond' : sl.slot === 'cabin' ? 'cabin' : sl.slot === 'shorecabin' ? 'shore' : null;
}

// A settler's tolerance as written { cold, hot, note }: a founder's hand-set, a newcomer's from the seed
export function baseTolerance(sim, s) {
  const F = DEFS[s.id];
  if (F && F.tol) return F.tol;
  const u = seedDraw(sim.seed, 1000 + s.id, 1), v = seedDraw(sim.seed, 1000 + s.id, 2), r = (a, x) => Math.round((a[0] + (a[1] - a[0]) * x) * 2) / 2;
  return { cold: r(TOL_RANGE.cold, u), hot: r(TOL_RANGE.hot, v), note: null };
}
// The day a settler came ashore (a founder day 0; a newcomer the day the boat beached, today while it has not)
const DAY = 86400;
export function landedDay(sim, s) {
  const today = Math.floor(sim.t / DAY);
  if (s.founder) return 0;
  return sim.call && sim.call.landed != null ? Math.min(today, Math.floor(sim.call.landed / DAY)) : today;
}
// The running mean of the island's daily mean temperature a settler is used to at the start of today: from
// ADAPT.home the day they landed, folded a day at a time (kept per sim and landing day, never saved)
const trmKept = new WeakMap();
export function trmOf(sim, s) {
  const today = Math.floor(sim.t / DAY), from = landedDay(sim, s);
  let k = trmKept.get(sim);
  if (!k) trmKept.set(sim, (k = new Map()));
  let e = k.get(from);
  if (!e || e.day > today) e = { day: from, trm: ADAPT.home };
  const w = weatherOf(sim);
  while (e.day < today) { const d = weatherDay(w, e.day); e.trm = runningMean(e.trm, (d.tMax + d.tMin) / 2); e.day++; }
  k.set(from, e);
  return e.trm;
}
// A settler's tolerance now { cold, hot, note, shift }: as written, shifted for what they are used to
export function toleranceOf(sim, s) {
  return adaptedTolerance(baseTolerance(sim, s), trmOf(sim, s));
}
// What a shelter feels like now ({ cold, hot }, deg C felt), read every TUNE.feltStep seconds of game time at
// the step's own start, so it is the same whoever asks first (kept per sim, never saved)
const kept = new WeakMap();
function stepNow(sim) {
  const b = Math.floor(sim.t / TUNE.feltStep);
  let k = kept.get(sim);
  if (!k || k.b !== b) { k = { b, at: weatherAtTime(sim, b * TUNE.feltStep), v: {} }; kept.set(sim, k); }
  return k;
}
export function feltNow(sim, shelter) {
  const k = stepNow(sim);
  return k.v[shelter] ??= feltUnder(k.at, shelter);
}
// The island's compass (render.js SKY_FRAME: +x east, -z north): the bearing of a world direction (deg)
export const bearingOf = (dx, dz) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
// A lean-to's openings for the rain ([{ facingDeg, h, d }]): its open front (facing back down the camp's
// frame, -fwd: the builder's front is at -z, which is -fwd on the island) and its two open ends, each top edge
// over a sleeper lying TUNE.matH up; an end's height is its triangle's mean. Every lean-to shares the frame.
export function leantoOpenings(sim, slot) {
  const S = leantoShape(slot === 'leanto' ? 2 : 1), f = sim.lay.fwd, r = sim.lay.right, h = S.under - TUNE.matH;
  return [
    { facingDeg: bearingOf(-f.x, -f.z), h, d: S.run },
    { facingDeg: bearingOf(r.x, r.z), h: h / 2, d: S.w },
    { facingDeg: bearingOf(-r.x, -r.z), h: h / 2, d: S.w },
  ];
}
// The rain on a sleeper now (mm an hour): all of it in the open, through a lean-to's openings, none in a bed or a
// hut; kept like feltNow
export function rainOn(sim, s) {
  if (!s.sleep) return 0;
  const sh = SHELTER_OF[s.sleep.place] || 'open', k = stepNow(sim);
  if (sh === 'open') return k.at.rainMmH || 0;
  if (s.sleep.slot === 'shorecabin' && s.bed) return shoreBedRain(sim, s.bed.i);
  if (sh !== 'leanto') return 0;
  return (k.v['rain:' + s.sleep.slot] ??= rainInside(k.at, leantoOpenings(sim, s.sleep.slot))).mmH;
}
// How much less a night rests for the rain on the sleeper: as many degrees past their tolerance
export function wetDeg(mmH) {
  return mmH >= RAIN_WETS ? Math.min(TUNE.wetDegMax, TUNE.wetDegPerMm * mmH) : 0;
}
// What a bed feels like now: its cabin as a room (CABIN.room, every cabin the default plan, its eaves open),
// with however many are asleep in that cabin's beds; kept like feltNow, by the number asleep
export function cabinSleepers(sim, s) {
  const k = s.bed ? Math.floor(s.bed.i / CABIN.beds.length) : -1;
  if (k < 0) return 1;
  return Math.max(1, sim.settlers.filter((o) => o.sleep && o.sleep.place === 'bed' && o.bed && Math.floor(o.bed.i / CABIN.beds.length) === k).length);
}
// The shore cabins (item 9a, W3c: every one zmh-materials' ventcabin, structures.js VENT): a shore cabin's windows,
// open (1) or shut (0), in VENT.windows' order; the plan's shutters are propped open until someone shuts them
// (sim.windows, saved; sim.js setWindow)
export const windowsOf = (sim, k) => (sim.windows && sim.windows[k]) || VENT.windows.map(() => 1);
// which shore cabin and which of its beds a bed number is (sim.js cabinBed), or null for a bed by the pond
export const shoreBed = (i) => (i >= SHORE_BED0 ? { k: Math.floor((i - SHORE_BED0) / VENT.beds.length), j: (i - SHORE_BED0) % VENT.beds.length } : null);
// the room's openings that are windows, each its index in VENT.windows
const WIN_OF = new Map(VENT.room.openings.filter((o) => o.kind === 'window').map((o) => [o, VENT.windows.findIndex((w) => w.side === o.side && Math.abs(w.z - o.z) < 1e-9)]));
// The rain through a window onto the bed under it: through the gap under its shutter propped open (the shutter's
// lower edge, out from its hinge, is the opening's top), over a sleeper lying TUNE.matH up on the bed, the bed's
// width behind it; its facing the window's way out on the island (the camp's frame, as leantoOpenings: the
// site's x is lay.right). Kept like feltNow, by window (every shore cabin shares the frame and the plan).
const SHUT = VENT.members.find((m) => m.role === 'shutter');
const WIN_RAIN = VENT.windows.map((wn, w) => ({ side: Math.sign(wn.x), h: SHUT.hinge[1] - SHUT.h * Math.cos(VENT_OPTS.shutters) - VENT.beds[VENT_WIN_BED[w]].h - TUNE.matH, d: VENT.beds[VENT_WIN_BED[w]].w }));
export function windowRain(sim, w) {
  const k = stepNow(sim), r = sim.lay.right, R = WIN_RAIN[w];
  return (k.v['wrain:' + w] ??= rainInside(k.at, [{ facingDeg: bearingOf(R.side * r.x, R.side * r.z), h: R.h, d: R.d }])).mmH;
}
// the rain on shore bed i now: through its window if that is open
function shoreBedRain(sim, i, mask) {
  const B = shoreBed(i); if (!B) return 0;
  const w = VENT_WIN_BED.indexOf(B.j), m = mask || windowsOf(sim, B.k);
  return m[w] ? windowRain(sim, w) : 0;
}
// What a shore cabin feels like now with `people` asleep in it and its windows as `mask`: the ventcabin's room
// with only those windows open (the eaves and ridge vent always open); kept like feltNow
export function feltShore(sim, people, mask) {
  feltNow(sim, 'open');
  const k = kept.get(sim);
  return k.v['vent' + people + ':' + mask.join('')] ??= feltIn(k.at, VENT.room, { people, open: (o) => o.kind !== 'window' || mask[WIN_OF.get(o)] === 1 });
}
// The windows that sleep best for shore cabin k's sleepers (the CD, 2026-12-11: "the one awake sets the windows
// to whatever the comfort model says sleeps better for those in the cabin"): of the sixteen ways to set its four
// windows, the one with the least degrees past their tolerances, summed over the sleepers (`who`: [{ s, i }],
// each settler and their bed's number), the rain through each one's window counted as degrees (wetDeg); the
// windows as they are win a tie, then the fewest shutters to change, then the lowest mask. { mask, cost, now }:
// the best, its cost and the cost of the windows as they are.
export function bestWindows(sim, k, who) {
  const cur = windowsOf(sim, k), n = Math.max(1, who.length), costOf = (m) => who.reduce((a, { s, i }) => a + pastTolerance(feltShore(sim, n, m), toleranceOf(sim, s)).deg + wetDeg(shoreBedRain(sim, i, m)), 0);
  const now = costOf(cur);
  let best = { mask: cur, cost: now, d: 0, b: -1 };
  for (let b = 0; b < 1 << cur.length; b++) {
    const m = cur.map((_, w) => (b >> w) & 1), c = costOf(m), d = m.reduce((a, v, w) => a + (v !== cur[w]), 0);
    if (c < best.cost - 1e-9 || (Math.abs(c - best.cost) < 1e-9 && (d < best.d || (d === best.d && best.b >= 0 && b < best.b)))) best = { mask: m, cost: c, d, b };
  }
  return { mask: best.mask, cost: best.cost, now };
}
export function feltBed(sim, people) {
  feltNow(sim, 'open');                      // the step's weather, kept
  const k = kept.get(sim);
  return k.v['cabin' + people] ??= feltIn(k.at, CABIN.room, { people });
}
// How far past their tolerance a sleeper is now ({ cold, hot, side, deg }); none for someone not asleep
export function sleepPast(sim, s) {
  if (!s.sleep) return { cold: 0, hot: 0, side: null, deg: 0 };
  const sh = SHELTER_OF[s.sleep.place] || 'open';
  if (sh === 'leanto') {
    // the rain's chill by the share of the floor it reaches (W3b-1), not the kit's fixed share
    rainOn(sim, s);
    const k = stepNow(sim), R = k.v['rain:' + s.sleep.slot];
    return pastTolerance(k.v['leanto:' + s.sleep.slot] ??= feltUnder(k.at, 'leanto', { rain: R.share }), toleranceOf(sim, s));
  }
  if (sh === 'cabin' && s.bed && shoreBed(s.bed.i)) return pastTolerance(feltShore(sim, cabinSleepers(sim, s), windowsOf(sim, shoreBed(s.bed.i).k)), toleranceOf(sim, s));
  return pastTolerance(sh === 'cabin' ? feltBed(sim, cabinSleepers(sim, s)) : feltNow(sim, sh), toleranceOf(sim, s));
}
// A night's rest past the tolerance: [rate, cap] of the energy the place gives, made less by `deg` degrees
export function restPast(rate, cap, deg) {
  return [rate * Math.max(TUNE.restRateFloor, 1 - TUNE.restRatePerDeg * deg), cap - TUNE.restCapPerDeg * deg];
}
// The night just slept, from its running sums (sim.js drain): { t, cold, hot, side, deg, wet, wetH, at, lost },
// the average degrees past on each side over the hours asleep, the rain's as degrees (wet), the hours rained on,
// and the energy the discomfort cost them against the place's own rest (null for a sleep from before W3b-2)
export function nightOf(sim, sl) {
  const h = sl && sl.hrs > 0 ? sl.hrs : 0, cold = h ? sl.cold / h : 0, hot = h ? sl.hot / h : 0;
  const wet = h && sl.wet ? sl.wet / h : 0, wetH = (sl && sl.wetH) || 0;
  const lost = sl && sl.lost != null ? sl.lost : null;
  return { t: sim.t, cold, hot, side: cold > hot ? 'cold' : hot > 0 ? 'hot' : null, deg: Math.max(cold, hot), wet, wetH, at: whereSlept(sl), lost };
}
// What this night is complained of, or null (the CD: "Each night this happens they complain on those mornings
// too"): a night rained on for TUNE.wetNightH or more, with the hours; else a night past the tolerance that cost
// them TUNE.gripeLost energy or more. Each carries what it cost (lost), which weighs it as a vote (scrum.js)
export function complaintOf(sim, s, night) {
  if (night.at == null) return null;
  const lost = night.lost == null ? 0 : night.lost;
  if (night.wetH >= TUNE.wetNightH) return { k: 'wet', side: 'wet', at: night.at, deg: night.wetH, lost, t: sim.t };
  if (night.deg > 0 && (night.lost == null || night.lost >= TUNE.gripeLost)) return { k: 'night', side: night.side, at: night.at, deg: night.deg, lost, t: sim.t };
  return null;
}
// How much lower mood aims the day after a night past it (0 once TUNE.badNightHours have gone)
export function badNightMood(sim, s) {
  const n = s.night, d = n ? n.deg + (n.wet || 0) : 0;
  if (!n || !(d > 0) || sim.t - n.t >= TUNE.badNightHours * 3600) return 0;
  return Math.min(TUNE.badNightMoodMax, TUNE.badNightMoodPerDeg * d);
}
// The leader's problems: what was said to the leader in the last TUNE.gripeDays, by kind, side and place, the most
// said first: [{ k, side, at, n, who: [ids], worst, label }]
export function problemsOf(sim, days = TUNE.gripeDays) {
  const by = new Map();
  for (const g of sim.gripes || []) {
    if (sim.t - g.t > days * 86400) continue;
    const key = g.k + '|' + g.side + '|' + g.at;
    let p = by.get(key);
    if (!p) { p = { k: g.k, side: g.side, at: g.at, n: 0, who: [], worst: 0, label: 'Nights ' + COMFORT[g.k].sides[g.side] + ' ' + WHERE[g.at], worstText: '' }; by.set(key, p); }
    p.n++; p.worst = Math.max(p.worst, g.deg); p.worstText = COMFORT[g.k].worst(p.worst); if (!p.who.includes(g.sid)) p.who.push(g.sid);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || b.worst - a.worst);
}
// A save's comfort fields, checked (sim.js validateSnap): throws through `bad`
export function checkComfort(o, bad) {
  const isG = (g) => g && COMFORT[g.k] && COMFORT[g.k].sides[g.side] && WHERE[g.at] && Number.isFinite(g.t) && Number.isFinite(g.deg) && g.deg > 0 && (g.lost == null || (Number.isFinite(g.lost) && g.lost >= 0));
  if (o.gripes != null && !(Array.isArray(o.gripes) && o.gripes.every((g) => isG(g) && Number.isInteger(g.sid)))) bad('gripes');
  for (const s of o.settlers) {
    if (s.gripe != null && !isG(s.gripe)) bad('settler gripe');
    if (s.night != null && !([s.night.t, s.night.cold, s.night.hot, s.night.deg].every(Number.isFinite) && [s.night.wet, s.night.wetH, s.night.lost].every((v) => v == null || (Number.isFinite(v) && v >= 0)) && (s.night.side === null || s.night.side === 'cold' || s.night.side === 'hot'))) bad('settler night');
    if (s.sleep && ['cold', 'hot', 'hrs', 'wet', 'wetH', 'lost'].some((k) => s.sleep[k] != null && !(Number.isFinite(s.sleep[k]) && s.sleep[k] >= 0))) bad('settler sleep comfort');
  }
}
