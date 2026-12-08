/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/rng.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// rng.mjs - seeded randomness for zmh-flora. Every generator takes a seed and draws from named
// streams, so adding a draw to one part (leaves) never changes another (branches).

// 32-bit string/number hash (FNV-1a over the text).
export function hash32(...parts) {
  let h = 0x811c9dc5;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// mulberry32: a small, well-mixed 32-bit generator.
export function floraRng(seed) {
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
    jitter: (v, frac) => v * (1 + (next() * 2 - 1) * frac),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    // a sum of three uniforms: a cheap bell in [-1, 1]
    bell: () => (next() + next() + next()) / 1.5 - 1,
  };
}

// streams(seed)('leaves') -> an rng that depends only on the seed and the name.
export function streams(seed) {
  return (name) => floraRng(hash32(seed, name));
}
