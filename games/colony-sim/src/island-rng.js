/*
 * VENDORED from zmhstudio plugins/zmh-3d/island/lib/rng.mjs at commit bcb8a48 (the zmh-3d island kit, skill zmh-3d:island).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./island-x.js). Copied by tools/vendor-island.mjs.
 */
// rng.mjs - seeded randomness for the island kit: an sfc32 generator with named streams, so one
// part of the island's draws (the trees) never shifts another's (the terrain). The generator Colony
// Sim's own src/rng.js uses (ZackHelms.github.io), kept bit for bit so the islands it generated
// before the kit are the islands the kit generates. A stream: next() in [0, 1), range(a, b),
// int(a, b), pick(list), chance(p), stream(name), save() and load(state).
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function wrap(seed, name, st) {
  const r = {
    s: st,
    next() {
      const s = r.s;
      let a = s[0] >>> 0, b = s[1] >>> 0, c = s[2] >>> 0, d = s[3] >>> 0;
      let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
      s[0] = a >>> 0; s[1] = b >>> 0; s[2] = c >>> 0; s[3] = d >>> 0;
      return (t >>> 0) / 4294967296;
    },
    range: (a, b) => a + r.next() * (b - a),
    int: (a, b) => a + Math.floor(r.next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(r.next() * arr.length)],
    chance: (p) => r.next() < p,
    stream: (n) => gen(seed, name + '/' + n),
    save: () => r.s.slice(),
    load: (arr) => { r.s = arr.slice(); return r; },
  };
  return r;
}
function gen(seed, name) {
  const h = fnv1a(String(seed) + '|' + name);
  const r = wrap(seed, name, [h, h ^ 0x9e3779b9, (Math.imul(h, 31) ^ 0x85ebca6b) >>> 0, fnv1a(name + '#' + seed)]);
  for (let i = 0; i < 12; i++) r.next();
  return r;
}
export function seededRng(seed) { return gen(seed >>> 0, 'root'); }
