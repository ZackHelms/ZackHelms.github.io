// climate.js — where the island is on the globe, and its weather (phase 3, item 9a step W1). The CD,
// 2026-12-10: "Random latitude affects the weather, climate, seasons, sky, etc.", on a real 365-day year,
// the weather from zmh-weather (vendored: weather.js, weather-stations.js). The sim keeps only
// sim.place = { latDeg, start, v }: the weather is derived from it and the seed, never saved (a save
// cannot drift from it). Read by the HUD, the renderer's sky and, since W2, a settler's night (comfort.js).
// Assumed, not decided: the latitude is drawn area-uniform up to PLACE.maxLat either side of the equator
// (30 degrees, so the island's coconut palms and bananas stay plausible until its plants follow its
// climate); it comes from a hash of the seed, never the sim's random streams, so a game plays exactly as
// before; the start date is the one the sky already used (5 July 2027); a save from before keeps the
// island at 15 degrees south, where the sky had it.
import { createWeather, weatherAt, WEATHER_VERSION } from './weather.js';

export const PLACE = { maxLat: 30, start: { y: 2027, m: 7, d: 5 }, oldLat: -15 };
function mix(seed) {
  let h = Math.imul((seed | 0) ^ 0x2c1b3c6d, 0x297a2d39) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
// the island's place for a new game on this seed
export function placeOf(seed) {
  const h = mix(seed), u = (h >>> 8) / 16777216, r = Math.PI / 180;
  const lat = Math.asin(u * Math.sin(PLACE.maxLat * r)) / r;
  return { latDeg: Math.round(((h & 1) ? -lat : lat) * 100) / 100, start: { ...PLACE.start }, v: WEATHER_VERSION };
}
// a save from before the place: the island the sky drew, 15 degrees south
export const oldPlace = () => ({ latDeg: PLACE.oldLat, start: { ...PLACE.start }, v: WEATHER_VERSION });
// The island's weather (zmh-weather), made once per island and kept: a few islands at most (a page, or a
// tool playing seeds one after another).
const kept = new Map();
export function weatherOf(sim) {
  const p = sim.place, key = sim.seed + '|' + p.latDeg + '|' + p.start.y + '-' + p.start.m + '-' + p.start.d;
  let w = kept.get(key);
  if (!w) { w = createWeather({ seed: sim.seed, latDeg: p.latDeg, start: p.start }); kept.set(key, w); if (kept.size > 4) kept.delete(kept.keys().next().value); }
  return w;
}
// The weather now: game day 1 is the start date (zmh-weather's day 0), the hour local solar time, as the sky's
const DAY_S = 86400;
export function weatherNow(sim) { return weatherAtTime(sim, sim.t); }
export function weatherAtTime(sim, t) { return weatherAt(weatherOf(sim), Math.floor(t / DAY_S), (t % DAY_S) / 3600); }
// A number in [0, 1) from the seed and up to two integers, never the sim's random streams (so a draw that
// is not taken moves nothing else): comfort.js's chance to complain, a newcomer's tolerance
export function seedDraw(seed, a, b = 0) { return mix((mix(seed) ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca77)) | 0) / 4294967296; }
// "15°S" / "8.2°N"
export function latText(latDeg) { const a = Math.abs(latDeg); return (a >= 10 ? Math.round(a) : Math.round(a * 10) / 10) + '°' + (latDeg < 0 ? 'S' : 'N'); }
