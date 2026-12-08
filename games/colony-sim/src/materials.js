// materials.js — what the camp is built from (CD, 2026-12-05): logs in four diameters (large, medium,
// small, stick) cut to a whole number of feet, 1 to 8 ft, and stone in four sizes (a large rough
// block one person can carry, a medium slab that is half of it, a small cube that is a quarter of the
// slab, and gravel). DOM-free; the sim, the builds and the renderer all read it.
//
// A material is a key: 'M8' is a medium log 8 ft long, 'sL' a large stone block. Stock, a site's
// need and have, a pile and a load are all plain { key: count } maps.

export const FT = 0.3048;
export const MAX_FT = 8;

// Diameters (assumed): the bands a log falls in by its small end, the way logs are scaled. A log is
// drawn at its class's diameter.
export const LOGS = {
  L: { label: 'large', dia: 0.30, min: 0.25 },
  M: { label: 'medium', dia: 0.20, min: 0.16 },
  S: { label: 'small', dia: 0.12, min: 0.09 },
  K: { label: 'stick', dia: 0.05, min: 0.035 },
};
export const LOG_CLASSES = ['L', 'M', 'S', 'K'];
// Stone (assumed sizes, basalt at 2.9 t/m3): the large block 22 cm a side (31 kg), the medium slab half
// of it (22 x 22 x 11 cm), the small cube a quarter of the slab (11 cm), gravel a small cube smashed.
export const STONES = {
  sL: { label: 'large stone', size: [0.22, 0.22, 0.22] },
  sM: { label: 'medium slab', size: [0.22, 0.11, 0.22] },
  sS: { label: 'small stone', size: [0.11, 0.11, 0.11] },
  sG: { label: 'gravel', size: [0.11, 0.11, 0.11] },
};
const WOOD_KG = 700, STONE_KG = 2900;   // green wood and basalt, kg per cubic metre (assumed)

export const isLog = (k) => k.length >= 2 && LOGS[k[0]] && k[0] !== 's';
export const isStone = (k) => !!STONES[k];
export const logKey = (c, ft) => c + ft;
export const logClass = (k) => k[0];
export const logFt = (k) => +k.slice(1);
export const logLen = (k) => logFt(k) * FT;
export const logR = (k) => LOGS[k[0]].dia / 2;
// The class a log of this small-end diameter falls in, or null for brush too thin to keep
export function classOf(dia) { for (const c of LOG_CLASSES) if (dia >= LOGS[c].min) return c; return null; }

// Rope: a length of sennit (zmh-materials' rope, 12 mm husk fibre), about 5 m, coiled; the stock key
// 'rope'. 0.5 kg (assumed: 0.1 kg a metre).
export const ROPE_KG = 0.5;
// A plank (the pier's deck, phase 2): a 4 ft board 25 cm wide and 4 cm thick, ripped from a medium log
// with the crate's saw and planed; the stock key 'plank' (assumed sizes: zmh-materials' SIZES.board).
export const PLANK = Object.freeze({ length: 4 * 0.3048, width: 0.25, thickness: 0.04 });
export function kgOf(k) {
  if (k === 'rope') return ROPE_KG;
  if (k === 'plank') return PLANK.length * PLANK.width * PLANK.thickness * WOOD_KG;
  if (isStone(k)) { const s = STONES[k].size; return s[0] * s[1] * s[2] * STONE_KG; }
  const r = logR(k); return Math.PI * r * r * logLen(k) * WOOD_KG;
}
export function labelOf(k) {
  if (k === 'rope') return 'rope';
  if (k === 'plank') return 'plank';
  if (isStone(k)) return STONES[k].label;
  return LOGS[k[0]].label + ' ' + logFt(k) + ' ft';
}
// A plural phrase for a load, e.g. "2 small 8 ft logs, 6 sticks"
export function describe(map) {
  const parts = [];
  for (const k of sortKeys(Object.keys(map))) {
    const n = map[k]; if (!(n > 0)) continue;
    if (k === 'rope') parts.push(n + (n > 1 ? ' lengths' : ' length') + ' of rope');
    else if (k === 'plank') parts.push(n + ' plank' + (n > 1 ? 's' : ''));
    else if (isStone(k)) parts.push(n + ' ' + STONES[k].label + (n > 1 && k !== 'sG' ? 's' : ''));
    else if (k[0] === 'K') parts.push(n + ' ' + logFt(k) + ' ft stick' + (n > 1 ? 's' : ''));
    else parts.push(n + ' ' + LOGS[k[0]].label + ' ' + logFt(k) + ' ft log' + (n > 1 ? 's' : ''));
  }
  return parts.join(', ') || 'nothing';
}
// Keys in a fixed order: logs by class (large first) and length (longest first), then stone by size
export function sortKeys(keys) {
  const rank = (k) => k === 'rope' ? 2000 : k === 'plank' ? 1900 : isStone(k) ? 1000 + ['sL', 'sM', 'sS', 'sG'].indexOf(k) : LOG_CLASSES.indexOf(k[0]) * 100 + (MAX_FT - logFt(k));
  return keys.slice().sort((a, b) => rank(a) - rank(b));
}

// What one settler can carry (assumed): 30 kg, 3 more for each point of STR over 10. A load of one
// thing heavier than that is dragged (a log) at about half pace; sticks go in a bundle of at most 12.
export const capKg = (s) => 30 + 3 * (s.attrs.STR - 10);
export const DRAG_PACE = 0.55;
export const BUNDLE = 12;
export function loadKg(load) { let kg = 0; for (const k in load) kg += kgOf(k) * load[k]; return kg; }
export function countOf(map) { let n = 0; for (const k in map) n += map[k]; return n; }
// How many more of k fit in a load (0 if none; a load that is empty always takes one, dragged if heavy)
export function roomFor(s, load, k) {
  const n = countOf(load), kg = loadKg(load), cap = capKg(s), w = kgOf(k);
  if (n && dragged(s, load)) return 0;
  let room = Math.max(n ? 0 : 1, Math.floor((cap - kg) / w));
  if (k[0] === 'K') room = Math.min(room, BUNDLE - n);
  return Math.max(0, room);
}
export const dragged = (s, load) => countOf(load) === 1 && loadKg(load) > capKg(s);

// map arithmetic
export function addTo(map, k, n) { map[k] = (map[k] || 0) + n; if (map[k] <= 0) delete map[k]; }
export function addAll(map, other) { for (const k in other) addTo(map, k, other[k]); }

// How many large blocks a loose rock or boulder of size s (island-terrain.js, metres) gives: its volume
// (the kit draws it about 1.6 s across, a lumpy third of a cube) as blocks, 70% of it usable
// (assumed). A rock under 0.3 m is picked up by hand as two slabs a trip, not quarried.
export const rockBlocks = (s) => Math.max(1, Math.floor(0.35 * (1.62 * s) ** 3 / (STONES.sL.size[0] ** 3) * 0.7));
export const SMALL_ROCK = 0.3;
