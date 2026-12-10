/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/rng.mjs at commit 36f3d65 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// rng.mjs - seeded randomness for zmh-materials. Every generator takes a seed and draws from named
// streams, so adding a draw to one part (the bark) never changes another (the end grain).
// The same generator as zmh-flora's (FNV-1a hash, mulberry32), so the two kits agree on a seed.

export function hash32(...parts) {
  let h = 0x811c9dc5;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    bell: () => (next() + next() + next()) / 1.5 - 1,   // a cheap bell in [-1, 1]
  };
}

// streams(seed)('bark') -> an rng that depends only on the seed and the name.
export const streams = (seed) => (name) => rng(hash32(seed, name));
