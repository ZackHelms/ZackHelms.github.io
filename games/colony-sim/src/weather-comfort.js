/*
 * VENDORED from zmhstudio plugins/zmh-weather/lib/weather-comfort.mjs at commit 944ae0b (the zmh-weather kit, skill zmh-weather:weather).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import path differs from upstream (./x.mjs -> ./x.js). Copied by tools/vendor-weather.mjs.
 */
// zmh-weather comfort - what a person feels under a shelter, how far that is past what they tolerate, and
// the chance they say so.
//
// A shelter changes the weather a person feels in three ways: it cuts the wind (so the felt temperature
// rises), it keeps the rain off (a person the rain falls on feels colder), and it holds some warmth (a back
// wall and a fire before it, or walls and a roof). It is judged twice: for the cold, with its warmth, and for
// the heat, where a lean-to does nothing for you and still air indoors makes it a little worse. Each is the
// Bureau of Meteorology's apparent temperature (weather.mjs feelsLike) of the hour's air, humidity and the
// wind left under the shelter.
//
// A tolerance is the range of felt temperatures a person is comfortable in ({ cold, hot }, deg C). How far
// past it they are is degrees on one side or the other. The chance they say so to someone (a complaint, a
// wish) is proportional to it, COMPLAIN_PER_DEG for each degree, up to 1: the first host's brief (Colony
// Sim, 2026-12-10): "The percent chance that a settler will 'wish' or mention this issue to the leader
// increases proportionally as the temperature at night exceeds each individual's tolerance".
//
// Deterministic: no Math.random, no clock. Every export is a declaration.
//
// A room (a cabin: walls, a roof and openings) is judged by what goes on inside it (feltIn): the sleepers' and
// the walls' heat warm its air, and the air that comes through its openings carries the heat away. The
// breeze drives air through openings on opposite walls, and warm air rising drives it in low and out high
// (the stack effect); the walls and roof lose heat too. Its air is warmer than outside by the heat over what
// carries it away. Open windows on both sides let some of the breeze reach the sleepers. The host describes
// the room (zmh-materials' postCabinPlan gives a cabin's `room`) and says which openings are open.
//
// A person gets used to the climate they live in (acclimatize): their comfortable range shifts with the
// recent outdoor temperature, by the adaptive comfort model of ASHRAE 55 and EN 16798-1 (the comfort
// temperature is 0.33 of the running mean of the daily mean outdoor temperature, plus a constant). The host
// keeps each person's running mean (runningMean, once a day) and shifts their tolerance by it
// (adaptedTolerance), from the climate their tolerance was set in.
//
// Rain blows in under a roof through its open sides (rainInside): a raindrop falls at its terminal speed and
// is carried sideways by the wind, so through an opening that faces into the wind it slants in, reaching
// h x (the wind across the opening) / (its fall speed) past the opening's top edge, h above the sleeper. The
// rain that crosses the opening falls on that strip at the rate it falls outside (the flux through the
// opening, spread over the strip), so the sleeping floor gets the rain times the share of it the strips
// cover. The host describes the openings (which way each faces, how high, how deep the floor behind it is).
// feltUnder takes that share in place of a shelter's fixed one.
//
// Assumed, not decided (named constants below): the three shelters' wind, rain, warmth and heat; the rain's
// chill and the rain that wets; 10% a degree; in ROOM, the heat the walls give back at night, the leaks, the
// breeze's pressure across a room, how much of it reaches a sleeper and a room's warmth; ADAPT's home climate;
// the wind at a sleeper's height (NEAR_GROUND).

import { feelsLike, dewPoint, humidityAt } from './weather.js';

export const COMFORT_VERSION = 3;
// wind: the share of the wind left under it; rain: the share of the rain that reaches you; warm: degrees it
// adds when the cold is judged; hot: degrees it adds when the heat is judged
export const SHELTERS = Object.freeze({
  open: Object.freeze({ wind: 1, rain: 1, warm: 0, hot: 0 }),
  leanto: Object.freeze({ wind: 0.5, rain: 0.2, warm: 2, hot: 0 }),
  walls: Object.freeze({ wind: 0, rain: 0, warm: 4, hot: 1 }),
});
export const RAIN_CHILL = 3;         // deg C colder for someone the rain falls on
export const RAIN_WETS = 0.2;        // mm an hour that wets a person in the open
export const COMPLAIN_PER_DEG = 0.1; // the chance to say so, for each degree past the tolerance

// What the hour `at` (weatherAt's) feels like under `shelter` (one of SHELTERS, or one of its names):
// { cold, hot } in deg C, the felt temperature judged for the cold and for the heat. `rain`, if given, is the
// share of the rain that reaches the sleeper (rainInside's share) in place of the shelter's own.
export function feltUnder(at, shelter, { rain } = {}) {
  const S = typeof shelter === 'string' ? SHELTERS[shelter] : shelter;
  if (!S) throw new Error('feltUnder: no shelter ' + shelter);
  const base = feelsLike(at.tC, at.rh, at.windMs * S.wind);
  const wet = at.rainMmH >= RAIN_WETS ? RAIN_CHILL * (rain ?? S.rain) : 0;
  return { cold: base + S.warm - wet, hot: base + S.hot };
}
// ---------------------------------------------------------------- rain blown in
// Sources: the median raindrop's diameter, D50 = 1.3 R^0.232 mm for R mm an hour (Laws & Parsons 1943, as fitted
// by Best 1950); its terminal speed, 9.65 - 10.3 exp(-0.6 D) m/s (Atlas, Srivastava & Sekhon 1973); the wind at
// about a metre over open ground, 0.6 of the 10 m wind (the log profile with a 3 cm roughness length). The rain
// through a vertical opening is the same flux the semi-empirical driving-rain formula gives (ISO 15927-3,
// 0.222 U R^0.88: 1 / 0.222 is about a drop's fall speed).
export const NEAR_GROUND = 0.6;
// The fall speed of the median raindrop in rain of `mmH` mm an hour (m/s)
export function dropSpeed(mmH) {
  const D = 1.3 * Math.pow(Math.max(mmH, 0.01), 0.232);
  return 9.65 - 10.3 * Math.exp(-0.6 * D);
}
// How far the rain at hour `at` slants in past an opening (m): the opening { facingDeg, h } faces facingDeg
// (compass, the way out of it) with its top edge h above the sleeper; the wind blows from at.windFromDeg
export function rainReach(at, { facingDeg, h }) {
  if (!(at.rainMmH > 0)) return 0;
  const across = at.windMs * NEAR_GROUND * Math.cos((at.windFromDeg - facingDeg) * Math.PI / 180);
  return across > 0 ? h * across / dropSpeed(at.rainMmH) : 0;
}
// The rain that reaches a sleeping floor under a roof through `openings` ([{ facingDeg, h, d }], d the depth
// of the floor behind the opening): { share, mmH, reach }, the share of the floor it falls on (the strips
// behind each opening taken as independent), the rain on the floor (mm an hour, averaged over it) and the
// longest reach. A shelter with no openings has none.
export function rainInside(at, openings) {
  let dry = 1, reach = 0;
  for (const o of openings) {
    const r = rainReach(at, o);
    reach = Math.max(reach, r); dry *= 1 - Math.min(1, o.d > 0 ? r / o.d : 0);
  }
  const share = 1 - dry;
  return { share, mmH: (at.rainMmH || 0) * share, reach };
}

// ---------------------------------------------------------------- a room
// A room's physics. Sources: a sleeper's heat, ASHRAE 55 (sleeping 0.7 met x 58.2 W/m2 x 1.8 m2 = 73 W);
// the openings' discharge coefficient and the stack and wind flow equations, CIBSE AM10 / ASHRAE Handbook,
// Fundamentals ch. 16 (wind and stack flows combined in quadrature); a breeze through windows in opposite
// walls of 30-40% of the outdoor speed, Givoni, Man, Climate and Architecture (for openings about a third of
// the wall, less for smaller ones); the conductivities, softwood 0.12 and thatch 0.07 W/m K, CIBSE Guide A,
// with surface resistances of 0.17 m2 K/W.
export const ROOM = Object.freeze({
  sleeperW: 73,       // W, a sleeper's heat
  releaseW: 5,        // W per m2 of floor, the day's heat the walls and roof give back at night (assumed)
  rhoC: 1206,         // J/m3 K, air's heat capacity
  cd: 0.6,            // an opening's discharge coefficient
  dCp: 0.5,           // the breeze's pressure difference across the room, windward to leeward (assumed)
  leakAch: 3,         // air changes an hour through a shut room's cracks (assumed: log walls and thatch leak)
  velCoef: 0.3,       // the share of the breeze that reaches a sleeper through windows open on both sides...
  velFrac: 0.1,       // ...when the windows open on each side are this share of its wall or more (assumed)
  warm: 2,            // deg felt warmer for the cold: walls and a roof instead of the night sky (a lean-to's 2)
  rSurf: 0.17,        // m2 K/W, the inside and outside surfaces
  k: Object.freeze({ log: 0.12, plank: 0.12, palmthatch: 0.07, thatch: 0.07 }),
});
const G = 9.81;
// two openings air goes through one after the other, as one (m2)
const series = (a, b) => (a > 0 && b > 0 ? 1 / Math.sqrt(1 / (a * a) + 1 / (b * b)) : 0);
// The room `room` (postCabinPlan's room: floor, volume, sideWall, envelope [{ material, thick, area }],
// openings [{ kind, side (-1, 0 or 1), area, y }]) at the hour `at`, with `people` asleep in it and `open(o)`
// saying which openings are open (all by default): { tIn, rhIn, rise, flow, airMs, ua }. rise is how much
// warmer its air is than outside (deg C), flow the air through it (m3/s), airMs the breeze on a sleeper.
export function roomAir(at, room, { people = 0, open = () => true } = {}) {
  const R = ROOM, ops = room.openings.filter(open), sum = (f) => ops.filter(f).reduce((a, o) => a + o.area, 0);
  const ua = room.envelope.reduce((a, e) => a + e.area / (R.rSurf + e.thick / (R.k[e.material] ?? R.k.log)), 0);
  const heat = people * R.sleeperW + room.floor * R.releaseW, v = at.windMs;
  // the breeze: in on one side, out on the other (the two sides in series)
  const qWind = R.cd * series(sum((o) => o.side < 0), sum((o) => o.side > 0)) * v * Math.sqrt(R.dCp);
  // warm air rising: in by the low openings and out by the high ones, H apart
  const hi = ops.filter((o) => o.kind === 'ridge'), lo = ops.filter((o) => o.kind !== 'ridge');
  const wins = lo.filter((o) => o.kind === 'window'), eaves = lo.filter((o) => o.kind === 'eaves');
  const yOf = (L) => L.reduce((a, o) => a + o.y * o.area, 0) / Math.max(1e-9, L.reduce((a, o) => a + o.area, 0));
  const [aLo, aHi, H] = hi.length ? [sum((o) => o.kind !== 'ridge'), sum((o) => o.kind === 'ridge'), yOf(hi) - yOf(lo)]
    : wins.length && eaves.length ? [sum((o) => o.kind === 'window'), sum((o) => o.kind === 'eaves'), yOf(eaves) - yOf(wins)] : [0, 0, 0];
  const aStack = H > 0 ? series(aLo, aHi) : 0, qLeak = R.leakAch * room.volume / 3600;
  let rise = 1, flow = 0;
  for (let i = 0; i < 40; i++) {
    const qStack = R.cd * aStack * Math.sqrt(2 * G * H * Math.max(0, rise) / (at.tC + rise + 273.15));
    flow = Math.sqrt(qWind * qWind + qStack * qStack + qLeak * qLeak);
    const next = heat / (ua + R.rhoC * flow);
    if (Math.abs(next - rise) < 1e-9) { rise = next; break; }
    rise = (rise + next) / 2;
  }
  const tIn = at.tC + rise, rhIn = humidityAt(tIn, dewPoint(at.tC, at.rh));
  // the breeze on a sleeper: only through windows open on both sides
  const winOn = (side) => sum((o) => o.kind === 'window' && o.side === side) / room.sideWall;
  const airMs = R.velCoef * v * Math.min(1, Math.min(winOn(-1), winOn(1)) / R.velFrac);
  return { tIn, rhIn, rise, flow, airMs, ua };
}
// What the hour `at` feels like asleep in the room: { cold, hot } in deg C felt, as feltUnder, and the air
export function feltIn(at, room, o = {}) {
  const A = roomAir(at, room, o), base = feelsLike(A.tIn, A.rhIn, A.airMs);
  return { cold: base + ROOM.warm, hot: base, air: A };
}

// ---------------------------------------------------------------- getting used to it
// The adaptive comfort model (ASHRAE 55-2020 section 5.4; EN 16798-1): the comfortable temperature moves by
// `slope` for each degree of the running mean of the daily mean outdoor temperature, Trm = (1 - alpha) x
// yesterday's mean + alpha x yesterday's Trm, for Trm `from`-`to` (outside it, no further). `home` is the
// running mean a tolerance is written for (assumed: a temperate climate), where it is as written.
export const ADAPT = Object.freeze({ slope: 0.33, alpha: 0.8, from: 10, to: 33.5, home: 20 });
// The running mean after a day whose mean temperature was dayMeanC
export function runningMean(trm, dayMeanC, alpha = ADAPT.alpha) {
  return alpha * trm + (1 - alpha) * dayMeanC;
}
// A tolerance ({ cold, hot }) shifted for a person whose running mean is trm: { cold, hot, shift }
export function adaptedTolerance(tol, trm, home = ADAPT.home) {
  const c = (t) => Math.min(ADAPT.to, Math.max(ADAPT.from, t)), shift = ADAPT.slope * (c(trm) - c(home));
  return { ...tol, cold: tol.cold + shift, hot: tol.hot + shift, shift };
}

// How far `felt` ({ cold, hot }) is past `tol` ({ cold, hot }): degrees on each side, the side that is past
// ('cold', 'hot' or null) and how far (`deg`).
export function pastTolerance(felt, tol) {
  const cold = Math.max(0, tol.cold - felt.cold), hot = Math.max(0, felt.hot - tol.hot);
  const side = cold > hot ? 'cold' : hot > 0 ? 'hot' : null;
  return { cold, hot, side, deg: Math.max(cold, hot) };
}
// The chance a person says so, `deg` degrees past their tolerance
export function complaintChance(deg, perDeg = COMPLAIN_PER_DEG) {
  return deg > 0 ? Math.min(1, deg * perDeg) : 0;
}
