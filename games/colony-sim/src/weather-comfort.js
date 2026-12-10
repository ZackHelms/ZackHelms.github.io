/*
 * VENDORED from zmhstudio plugins/zmh-weather/lib/weather-comfort.mjs at commit 122efe1 (the zmh-weather kit, skill zmh-weather:weather).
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
// Assumed, not decided (named constants below): the three shelters' wind, rain, warmth and heat; the rain's
// chill and the rain that wets; 10% a degree.

import { feelsLike } from './weather.js';

export const COMFORT_VERSION = 1;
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
// { cold, hot } in deg C, the felt temperature judged for the cold and for the heat.
export function feltUnder(at, shelter) {
  const S = typeof shelter === 'string' ? SHELTERS[shelter] : shelter;
  if (!S) throw new Error('feltUnder: no shelter ' + shelter);
  const base = feelsLike(at.tC, at.rh, at.windMs * S.wind);
  const wet = at.rainMmH >= RAIN_WETS ? RAIN_CHILL * S.rain : 0;
  return { cold: base + S.warm - wet, hot: base + S.hot };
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
