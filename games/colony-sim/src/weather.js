/*
 * VENDORED from zmhstudio plugins/zmh-weather/lib/weather.mjs at commit 944ae0b (the zmh-weather kit, skill zmh-weather:weather).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import path differs from upstream (./x.mjs -> ./x.js). Copied by tools/vendor-weather.mjs.
 */
// zmh-weather - an island's climate and its weather, day by day and hour by hour, for any latitude.
//
// Climatology: monthly normals of small oceanic island stations from the equator to 38 degrees
// (weather-stations.mjs), each station's months moved half a year if it is in the south, smoothed across
// latitude by a local linear fit (a Gaussian kernel KERNEL_DEG wide), and moved back for a southern
// island. Between months, values are interpolated linearly between mid-months.
// Meteorology: a seeded day-by-day weather generator of the Richardson (1981) kind: wet or dry days from a
// two-state Markov chain whose wet-day share is the climate's, rain on a wet day from a gamma
// distribution, the day's highest and lowest temperatures as the normals plus two correlated AR(1)
// anomalies, wet days a little cooler by day and warmer by night, a cloud cover, a wind and a mean
// humidity. Hour by hour: the lowest at sunrise and the highest at PEAK_H, a cosine rise and an
// exponential fall to the next sunrise (in the spirit of Parton & Logan 1981), the humidity from the
// day's dew point (blended into the next day's), a wind with a sea breeze in the afternoon, and a felt temperature by
// the Australian Bureau of Meteorology's apparent temperature (Steadman 1994, shade, no sun).
// The wind's direction (added 2026-12-10; every other number as before): the prevailing wind of the
// latitude's belt (the trades from the east-north-east in the north and the east-south-east in the south,
// the westerlies beyond, the two blended across the subtropical ridge, where the wind is most variable),
// turned each day by an AR(1) anomaly drawn from a stream of its own, so no other draw moves.
//
// Deterministic: no Math.random, no clock. Days are generated in order and kept; each day draws from its
// own stream (hash of the seed and the day), so a rejection loop in one day never moves another.
// The calendar is the real Gregorian one: day 0 is the host's start date. Sunrise and sunset come from
// a simple solar declination (dayLength); a host with zmh-sky may pass its own to weatherAt.
// Every export is a declaration (a host that bundles by stripping `export` takes this file unchanged).
//
// Assumed, not decided (the model's own numbers; each is a named constant below): the kernel width, the
// wet-day persistence, the rain amounts' gamma shape, the anomalies' size, memory and correlation, the
// wet-day shifts, the cloud and wind ranges, the hour of the highest temperature, the night's cooling,
// and the conversion of a rain-day count under 1 mm to one at 1 mm; the wind's belts, its turning and the
// turning's memory.

import { STATIONS } from './weather-stations.js';

export const WEATHER_VERSION = 1;
export const KERNEL_DEG = 4;          // the latitude kernel's width (sd, degrees)
export const LAT_RANGE = [0, 37.741]; // |latitude| the stations span; beyond it the climate is the edge's
export const WET_DAY_MM = 1;          // a wet day has at least this much rain
export const RAINDAY_TO_1MM = 0.8;    // rain days counted at a lower threshold, as days of 1 mm or more
export const WET_PERSIST = 0.35;      // lag-1 correlation of wet days: P(wet | wet) = p + d (1 - p)
export const RAIN_SHAPE = 0.75;       // gamma shape of a wet day's rain above WET_DAY_MM
export const ANOM_RHO = 0.65;         // day-to-day memory of the temperature anomalies
export const ANOM_CORR = 0.6;         // how alike the highest's and the lowest's anomalies are
export const ANOM_SD = [0.7, 0.035];  // sd of the highest's anomaly: a + b |latitude| (deg C); the lowest's 0.8 of it
export const WET_COOL = 1.5;          // a wet day's highest is this much below a dry day's (deg C)
export const WET_WARM = 0.4;          // a wet night's lowest is this much above a dry night's
export const PEAK_H = 14;             // the hour of the day's highest (local solar time)
export const NIGHT_K = 3;             // the night's cooling: the fall from the highest is exp(-K x) shaped
export const WIND_MS = [6, 7];        // a typical day's wind (m/s) in the trades (|lat| <= 25) and beyond 35
// the compass direction the wind blows from (deg, 0 north, 90 east) in the trades and in the westerlies,
// for the north; the south's is the mirror (180 - it). Between 25 and 35 degrees the two are blended.
export const WIND_FROM = [60, 240];
export const WIND_TURN_SD = [25, 60, 90]; // sd of the day's turn from it (deg): trades, westerlies, the ridge between
export const WIND_TURN_RHO = 0.7;         // day-to-day memory of the turn
export const WIND_EQ_DEG = 5;             // the trades from due east at the equator, their belt's direction from here

const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- calendar
export function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
// days since 1970-01-01 of a date, and back (H. Hinnant's civil-from-days)
export function daysFromCivil(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + (yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy) - 719468;
}
export function civilFromDays(z) {
  z += 719468;
  const era = Math.floor(z / 146097), doe = z - era * 146097, yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp + (mp < 10 ? 3 : -9);
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}
// the date `dayIndex` days after `start` ({ y, m, d }), with its day of the year (1 = 1 January)
export function dateOf(start, dayIndex) {
  const c = civilFromDays(daysFromCivil(start.y, start.m, start.d) + dayIndex);
  return { ...c, doy: daysFromCivil(c.y, c.m, c.d) - daysFromCivil(c.y, 1, 1) + 1 };
}

// ---------------------------------------------------------------- the sun, simply
// solar declination (deg) on a day of the year (Cooper 1969)
export function declinationDeg(doy) { return 23.44 * Math.sin(2 * Math.PI * (284 + doy) / 365); }
// sunrise and sunset (local solar hours) and the day's length, with the sun's upper limb and refraction
// (-0.833 deg); in polar day or night the length is 24 or 0
export function dayLength(latDeg, doy) {
  const r = Math.PI / 180, phi = latDeg * r, dec = declinationDeg(doy) * r;
  const c = (Math.sin(-0.833 * r) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  const h = c <= -1 ? 12 : c >= 1 ? 0 : Math.acos(c) / r / 15;
  return { sunrise: 12 - h, sunset: 12 + h, hours: 2 * h };
}

// ---------------------------------------------------------------- climate
// a month's values for one station, in the northern calendar (a southern station's months moved by 6)
function stationMonths(st) {
  const k = (i) => (st.lat < 0 ? (i + 6) % 12 : i);
  const thr = st.rainDayMm < WET_DAY_MM ? RAINDAY_TO_1MM : 1;
  return Array.from({ length: 12 }, (_, i) => {
    const j = k(i), wd = st.rdays[j] * thr;
    return { tMax: st.tmax[j], tMin: st.tmin[j], wetP: wd / MDAYS[j], wetMm: st.rain[j] / Math.max(0.5, wd), rh: st.rh ? st.rh[j] : null };
  });
}
// local linear regression of y on |lat| at a, Gaussian weights; rows with y null are left out
function localLinear(xs, ys, a) {
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    if (ys[i] == null) continue;
    const w = Math.exp(-0.5 * ((xs[i] - a) / KERNEL_DEG) ** 2), x = xs[i] - a;
    sw += w; sx += w * x; sy += w * ys[i]; sxx += w * x * x; sxy += w * x * ys[i];
  }
  const det = sw * sxx - sx * sx;
  return Math.abs(det) < 1e-9 ? sy / sw : (sy * sxx - sx * sxy) / det;   // the fitted line's value at a
}
// The climate of an island at latDeg: twelve months (January first, in the island's own calendar) of
// normals, the annual figures and which stations weigh most. Clamped to LAT_RANGE (`edge` says so).
export function climateAt(latDeg) {
  if (!Number.isFinite(latDeg) || Math.abs(latDeg) > 90) throw new RangeError('latitude out of range: ' + latDeg);
  const a = clamp(Math.abs(latDeg), LAT_RANGE[0], LAT_RANGE[1]), xs = STATIONS.map((s) => Math.abs(s.lat));
  const rows = STATIONS.map(stationMonths), north = [];
  for (let i = 0; i < 12; i++) {
    const f = (k) => localLinear(xs, rows.map((r) => r[i][k]), a);
    north.push({ tMax: f('tMax'), tMin: f('tMin'), wetP: clamp(f('wetP'), 0.02, 0.95), wetMm: Math.max(1.5, f('wetMm')), rh: clamp(f('rh'), 40, 98) });
  }
  const months = Array.from({ length: 12 }, (_, i) => {
    const n = north[latDeg < 0 ? (i + 6) % 12 : i];
    if (n.tMin > n.tMax - 1) n.tMin = n.tMax - 1;
    return { ...n, rainMm: n.wetP * MDAYS[i] * n.wetMm, wetDays: n.wetP * MDAYS[i] };
  });
  const rainMm = months.reduce((s, m) => s + m.rainMm, 0);
  const tMean = months.reduce((s, m, i) => s + (m.tMax + m.tMin) / 2 * MDAYS[i], 0) / 365;
  const near = STATIONS.map((s) => ({ id: s.id, w: Math.exp(-0.5 * ((Math.abs(s.lat) - a) / KERNEL_DEG) ** 2) })).sort((p, q) => q.w - p.w).slice(0, 3).map((p) => p.id);
  return { latDeg, edge: Math.abs(latDeg) > LAT_RANGE[1], months, rainMm, tMean, near };
}
// mid-month days of the year (non-leap), for interpolating between months
const MID = MDAYS.map((d, i) => MDAYS.slice(0, i).reduce((s, x) => s + x, 0) + (d + 1) / 2);
// the normals on a day of the year, linear between mid-months (and round the year's end)
export function normalsOn(clim, doy) {
  const t = clamp(doy, 1, 365);
  let i = MID.findIndex((m) => m > t) - 1;
  if (i === -2) i = 11; if (i === -1) i = 11;
  const j = (i + 1) % 12, t0 = MID[i], t1 = j === 0 ? MID[0] + 365 : MID[j], tt = t < t0 ? t + 365 : t, f = (tt - t0) / (t1 - t0);
  const A = clim.months[i], B = clim.months[j], L = (k) => A[k] + (B[k] - A[k]) * f;
  const annual = clim.rainMm / 365, perDay = L('wetP') * L('wetMm');
  return { tMax: L('tMax'), tMin: L('tMin'), wetP: L('wetP'), wetMm: L('wetMm'), rh: L('rh'), rainShare: perDay / annual };
}
// the season on a date: the meteorological season for the island's hemisphere, and 'wet' or 'dry'
// where the normal rain is 1.25x or 0.8x the year's mean or more so (null between)
export function seasonOf(latDeg, m, rainShare) {
  const N = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
  const S = { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' };
  const name = latDeg < 0 ? S[N[m - 1]] : N[m - 1];
  return { name, rains: rainShare >= 1.25 ? 'wet' : rainShare <= 0.8 ? 'dry' : null };
}

// ---------------------------------------------------------------- seeded numbers
function hash32(a, b) {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return h >>> 0;
}
function stream(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => { const a = Math.max(u(), 1e-12), b = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); };
  return { u, n };
}
// a gamma variate of shape k and mean m (Marsaglia & Tsang 2000; k < 1 by the u^(1/k) boost)
function gamma(r, k, m) {
  const kk = k < 1 ? k + 1 : k, d = kk - 1 / 3, c = 1 / Math.sqrt(9 * d);
  let v;
  for (;;) { const x = r.n(); v = 1 + c * x; if (v <= 0) continue; v = v * v * v; const u = r.u(); if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) break; }
  let g = d * v; if (k < 1) g *= Math.pow(Math.max(r.u(), 1e-12), 1 / k);
  return g * m / k;
}

// ---------------------------------------------------------------- weather
// A weather for an island: createWeather({ seed, latDeg, start: { y, m, d } }). seed an integer.
export function createWeather({ seed, latDeg, start }) {
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');
  if (!start || !Number.isInteger(start.y) || !Number.isInteger(start.m) || !Number.isInteger(start.d)) throw new TypeError('start must be { y, m, d }');
  return { version: WEATHER_VERSION, seed, latDeg, start: { y: start.y, m: start.m, d: start.d }, clim: climateAt(latDeg), days: [], st: null };
}
const SALT = 0x5eed1e57, DIR_SALT = 0x77d1e0f5;
const DEG = Math.PI / 180, norm360 = (a) => ((a % 360) + 360) % 360;
// The prevailing wind's direction at a latitude (deg from) and the sd of a day's turn from it
export function prevailingWind(latDeg) {
  const al = Math.abs(latDeg), wb = clamp((al - 25) / 10, 0, 1), m = (a) => (latDeg < 0 ? 180 - a : a);
  // the trades turn through east across the equator (within WIND_EQ_DEG of it), not in a jump
  const a = 90 + (WIND_FROM[0] - 90) * clamp(latDeg / WIND_EQ_DEG, -1, 1), b = m(WIND_FROM[1]), x = (1 - wb) * Math.sin(a * DEG) + wb * Math.sin(b * DEG), y = (1 - wb) * Math.cos(a * DEG) + wb * Math.cos(b * DEG);
  const ridge = 1 - Math.abs(2 * wb - 1), sd = (1 - wb) * WIND_TURN_SD[0] + wb * WIND_TURN_SD[1] + ridge * (WIND_TURN_SD[2] - Math.max(WIND_TURN_SD[0], WIND_TURN_SD[1]));
  return { fromDeg: norm360(Math.atan2(x, y) / DEG), sd };
}
function genDay(w, i) {
  const L = w.latDeg, al = Math.abs(L), date = dateOf(w.start, i), nm = normalsOn(w.clim, date.doy);
  const p = w.st || { wet: false, a1: 0, a2: 0 };
  const r = stream(hash32(w.seed ^ SALT, i));
  // fixed draws first, whatever the day turns out to be
  const uOcc = r.u(), z1 = r.n(), z2 = r.n(), z3 = r.n(), z4 = r.n(), uCloud = r.u(), uStart = r.u();
  const k = Math.sqrt(1 - ANOM_RHO * ANOM_RHO), a1 = ANOM_RHO * p.a1 + k * z1, a2 = ANOM_RHO * p.a2 + k * (ANOM_CORR * z1 + Math.sqrt(1 - ANOM_CORR * ANOM_CORR) * z2);
  const pi = nm.wetP, p11 = pi + WET_PERSIST * (1 - pi), p01 = pi * (1 - p11) / (1 - pi);
  const wet = uOcc < (p.wet ? p11 : p01);
  const sd = ANOM_SD[0] + ANOM_SD[1] * al;
  let tMax = nm.tMax + sd * a1 + (wet ? -WET_COOL * (1 - pi) : WET_COOL * pi);
  let tMin = nm.tMin + 0.8 * sd * a2 + (wet ? WET_WARM * (1 - pi) : -WET_WARM * pi);
  if (tMax - tMin < 1.5) { const mid = (tMax + tMin) / 2; tMax = mid + 0.75; tMin = mid - 0.75; }
  const rainMm = wet ? WET_DAY_MM + gamma(r, RAIN_SHAPE, Math.max(0.1, nm.wetMm - WET_DAY_MM)) : 0;
  const cloud = wet ? 0.7 + 0.3 * uCloud : 0.1 + 0.5 * uCloud;
  const wb = clamp((al - 25) / 10, 0, 1), windMs = (WIND_MS[0] + (WIND_MS[1] - WIND_MS[0]) * wb) * Math.exp(0.3 * z3 - 0.045) * (wet ? 1.2 : 1);
  const rhMean = clamp(nm.rh + (wet ? 6 * (1 - pi) : -6 * pi) + 3 * z4, 40, 99);
  const tMean = (tMax + tMin) / 2, dewC = dewPoint(tMean, rhMean);
  const sun = dayLength(L, date.doy);
  const hours = wet ? clamp(1 + rainMm / 5, 1, 14) : 0, from = uStart * 24;
  const pw = prevailingWind(L), turn = WIND_TURN_RHO * (p.turn || 0) + Math.sqrt(1 - WIND_TURN_RHO * WIND_TURN_RHO) * stream(hash32(w.seed ^ DIR_SALT, i)).n();
  w.st = { wet, a1, a2, turn };
  return {
    i, date: { y: date.y, m: date.m, d: date.d }, doy: date.doy, season: seasonOf(L, date.m, nm.rainShare),
    tMax, tMin, wet, rainMm, rain: wet ? { from, to: from + hours, mmPerH: rainMm / hours } : null,
    cloud, windMs, windFromDeg: norm360(pw.fromDeg + pw.sd * turn), rhMean, dewC, sunrise: sun.sunrise, sunset: sun.sunset, normal: nm,
  };
}
// The weather of day `i` (0 = the start date): days are made in order and kept.
export function weatherDay(w, i) {
  if (!Number.isInteger(i) || i < 0) throw new RangeError('day must be an integer >= 0');
  while (w.days.length <= i) w.days.push(genDay(w, w.days.length));
  return w.days[i];
}
// dew point (Magnus, WMO constants) and humidity back from it
const MB = 17.62, MC = 243.12;
export function dewPoint(tC, rh) { const g = Math.log(clamp(rh, 1, 100) / 100) + MB * tC / (MC + tC); return MC * g / (MB - g); }
export function humidityAt(tC, dewC) { return Math.min(100, 100 * Math.exp(MB * dewC / (MC + dewC) - MB * tC / (MC + tC))); }
// the apparent temperature (deg C) of air at tC, rh %, wind m/s, in the shade (Bureau of Meteorology)
export function feelsLike(tC, rh, windMs) {
  const e = rh / 100 * 6.105 * Math.exp(17.27 * tC / (237.7 + tC));
  return tC + 0.33 * e - 0.70 * windMs - 4.00;
}
// the night's fall from a highest to the next lowest, x from 0 (the peak) to 1 (sunrise)
const fall = (x) => (Math.exp(-NIGHT_K * x) - Math.exp(-NIGHT_K)) / (1 - Math.exp(-NIGHT_K));
// The temperature on day i at hour h (local solar time, 0-24).
export function temperatureAt(w, i, h, sun) {
  const D = weatherDay(w, i), sr = sun ? sun.sunrise : D.sunrise;
  if (h < sr) {
    if (i === 0) return D.tMin + (D.tMax - D.tMin) * fall(1 - (sr - h) / (sr + 24 - PEAK_H));   // no yesterday: today's highest stands in
    const P = weatherDay(w, i - 1), x = (h - (PEAK_H - 24)) / (sr - PEAK_H + 24);
    return D.tMin + (P.tMax - D.tMin) * fall(x);
  }
  if (h <= PEAK_H) return D.tMin + (D.tMax - D.tMin) * (1 - Math.cos(Math.PI * (h - sr) / (PEAK_H - sr))) / 2;
  const N = weatherDay(w, i + 1), x = (h - PEAK_H) / ((sun && sun.nextSunrise != null ? sun.nextSunrise : N.sunrise) + 24 - PEAK_H);
  return N.tMin + (D.tMax - N.tMin) * fall(x);
}
// How hard it rains on day i at hour h, in mm an hour (a wet day's rain falls in one spell, which may
// run past midnight into the next day's)
export function rainAt(w, i, h) {
  const D = weatherDay(w, i);
  let r = D.rain && h >= D.rain.from && h < D.rain.to ? D.rain.mmPerH : 0;
  if (i > 0) { const P = weatherDay(w, i - 1); if (P.rain && h + 24 < P.rain.to) r += P.rain.mmPerH; }   // yesterday's, on top
  return r;
}
// Everything at an hour: temperature, humidity, wind, felt temperature, rain (mm/h), the day.
// `sun` ({ sunrise, nextSunrise } in local solar hours) is optional: a host with zmh-sky may pass its own.
// The day's dew point and wind are its values at noon, blended linearly into the next day's (and from the
// last), so the humidity and the felt temperature do not jump at midnight.
function across(w, i, h, k) {
  const D = weatherDay(w, i);
  if (h >= 12) return D[k] + (weatherDay(w, i + 1)[k] - D[k]) * (h - 12) / 24;
  const P = i > 0 ? weatherDay(w, i - 1) : D;
  return P[k] + (D[k] - P[k]) * (h + 12) / 24;
}
// The direction the wind blows from on day i at hour h (deg, 0 north, 90 east): each day's at noon, turned
// the shorter way into the next day's
export function windFromAt(w, i, h) {
  const [a, b, f] = h >= 12 ? [weatherDay(w, i), weatherDay(w, i + 1), (h - 12) / 24] : [i > 0 ? weatherDay(w, i - 1) : weatherDay(w, i), weatherDay(w, i), (h + 12) / 24];
  const d = ((b.windFromDeg - a.windFromDeg + 540) % 360) - 180;
  return norm360(a.windFromDeg + d * f);
}
export function weatherAt(w, i, h, sun) {
  const D = weatherDay(w, i), tC = temperatureAt(w, i, h, sun);
  const rh = humidityAt(tC, across(w, i, h, 'dewC')), windMs = across(w, i, h, 'windMs') * (1 + 0.25 * Math.cos(2 * Math.PI * (h - PEAK_H) / 24));
  return { tC, rh, windMs, windFromDeg: windFromAt(w, i, h), feelsC: feelsLike(tC, rh, windMs), rainMmH: rainAt(w, i, h), cloud: D.cloud, day: D };
}
// A line a person would say about it: "24°C, feels 27°, humid, light rain".
export function weatherLine(at) {
  const r = at.rainMmH, rain = r >= 8 ? 'heavy rain' : r >= 2.5 ? 'rain' : r > 0 ? 'light rain' : at.cloud > 0.7 ? 'overcast' : at.cloud > 0.4 ? 'cloudy' : 'clear';
  const hum = at.rh >= 85 ? ', humid' : at.rh <= 45 ? ', dry' : '', wind = at.windMs >= 10 ? ', windy' : '';
  return `${Math.round(at.tC)}°C, feels ${Math.round(at.feelsC)}°${hum}${wind}, ${rain}`;
}
