/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/textures.mjs at commit 475e35c (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// textures.mjs - texture maps for wood, stone, sand, earth and thatch, drawn in plain JS (no canvas),
// deterministic from a seed. The same map format as zmh-flora's, so its rasteriser and its WebGL2
// conventions take them unchanged:
//   albedo  RGBA bytes, display-encoded colour, alpha 255;
//   normal  RGBA bytes, tangent-space normal (x along +u, y along +v, z out), from a height field in
//           metres over the tile's real size, so a 3 mm sand ripple and a 2 cm bark fissure light as
//           deep as they are;
//   mat     RGBA bytes: R roughness, G unused (0), B occlusion (cavities darker), A 255.
// Texture { w, h, data, wrap }. Every map here tiles ('repeat') but the end grain ('clamp': a log's
// cut face, u and v across it with the pith near the middle).
//
// materialMaps(name, { seed, px }) -> { albedo, normal, mat, height (Float32Array, metres), size: [u metres, v metres] }
// MATERIALS lists the names and what each is: its tile's real size, its colours (display-encoded
// 0..1) and where they come from. A host maps world or mesh coordinates in metres onto a tile by
// dividing by `size`; lib/lumber.mjs, lib/rocks.mjs and lib/structures.mjs already do.

import { fbm2, cells2, hash01 } from './mat-noise.js';
import { hash32 } from './mat-rng.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const TAU = Math.PI * 2;

// The catalogue. size: one tile's real extent [along u, along v] in metres. Colours are display-
// encoded (sRGB-like) 0..1. `source` says where the look and the numbers come from.
export const MATERIALS = Object.freeze({
  bark: { size: [0.5, 1.0], what: 'Bark on a felled log: coarse ridges along the trunk, split by fissures, with grey weathering and a little lichen.', dark: rgb(0x382b20), light: rgb(0x8e7d69), source: 'assumed: a generic hardwood, mean albedo ~0.12 linear; fissure depth ~1.5 cm (typical of mature oak bark)' },
  endgrain: { size: [1, 1], what: 'A cut log end: growth rings, pale sapwood under the bark, a darker heart, a pith and drying checks running in from the edge. Mapped across the cut (u, v 0..1).', heart: rgb(0xa0703f), sap: rgb(0xd8b98a), bark: rgb(0x3a2c20), source: 'rings 2-6 mm apart; checks are radial, from drying (USDA Wood Handbook ch. 4, drying defects)' },
  sawn: { size: [0.25, 1.0], what: 'A hand-hewn board face: grain along the board, latewood lines and the odd knot, with faint adze scallops across it.', early: rgb(0xc49a68), late: rgb(0x8a6038), source: 'assumed: a light tropical hardwood, unfinished; adze scallops ~8 cm apart' },
  thatch: { size: [1, 1], what: 'Straw or reed thatch, v down the slope: strands in courses about 25 cm deep, each course\'s butt ends shading the one below.', straw: rgb(0xb89a5e), weathered: rgb(0x7d7260), source: 'courses ~25 cm; a coat is ~30 cm thick (water reed and long straw thatching practice)' },
  palmthatch: { size: [1, 1], what: 'Coconut-frond thatch, v down the slope: folded leaflets lying diagonally in courses about 20 cm deep, sun-bleached grey-brown.', leaf: rgb(0x9c8a66), dry: rgb(0x6e6250), source: 'Pacific practice: plaited or folded coconut fronds lapped ~20 cm (assumed spacing)' },
  basalt: { size: [1, 1], what: 'Basalt, the dark volcanic rock of a high island: fine-grained grey-black, gas vesicles, tan weathering rind.', base: rgb(0x5e5c58), rind: rgb(0x80715f), source: 'basalt albedo ~0.1-0.15 (dark; the mean here measures ~0.1 linear); vesicles mm to cm' },
  granite: { size: [0.6, 0.6], what: 'Granite: pale feldspar and quartz speckled with black mica and hornblende.', base: rgb(0xa49c92), pink: rgb(0xb5978a), dark: rgb(0x2a2826), source: 'crystals 1-5 mm' },
  limestone: { size: [1, 1], what: 'Coral limestone: pale cream-grey, pitted by solution, with darker streaks.', base: rgb(0xc8c0ac), stain: rgb(0x8a8575), source: 'raised reef limestone (makatea) on Pacific islands' },
  sand: { size: [2, 2], what: 'Dry coral sand: cream, fine grains with white shell fragments and a few dark volcanic ones, combed into wind ripples ~7 cm apart.', base: rgb(0xe0cfa6), source: 'coral sand is bright (albedo ~0.4-0.5); wind ripples 5-15 cm apart, a few mm high (Bagnold, The Physics of Blown Sand)' },
  sandwet: { size: [2, 2], what: 'Wet sand below the swash: darker and smoother, a sheen, with fine swash lines.', base: rgb(0xa89670), source: 'wet sand reflects about half what dry sand does (water fills the pores); low roughness gives the sheen' },
  soil: { size: [1.5, 1.5], what: 'Bare earth under trees and round a camp: brown clods, leaf litter and twigs.', base: rgb(0x5e4630), litter: rgb(0x8a6a3e), source: 'assumed' },
  turf: { size: [2, 2], what: 'The ground under the grass, seen from too far to draw blades: green mottled with straw-coloured patches and soil.', base: rgb(0x5c9438), dry: rgb(0xa09a50), soil: rgb(0x5a4a30), source: 'assumed; the colour Colony Sim gives its grass cells' },
  matting: { size: [0.5, 0.5], what: 'A woven mat of dried pandanus or palm leaf: strips about 2.5 cm wide in a two-over-two twill, for floors and bedding.', a: rgb(0xc7ae7a), b: rgb(0x9e8358), source: 'Pacific plaited mats (pandanus), strips 1-3 cm (assumed width)' },
  rope: { size: [0.0377, 0.035], what: 'Sennit: three plies of coconut-husk fibre laid up into a rope about 12 mm thick, u once round the rope and v along it a lay (3.5 cm) to a tile, so the plies spiral; coarse, hairy, tan-brown.', fibre: rgb(0xa67c4e), dark: rgb(0x5e4128), source: 'Pacific sennit (coconut-husk cordage; Buck, Arts and Crafts of Hawaii); coir is reddish-brown; 12 mm and the lay assumed' },
  gravel: { size: [1, 1], what: 'Rocky ground and scree: grey pebbles packed in dark grit.', base: rgb(0x77726a), grit: rgb(0x3e3a35), source: 'assumed; pebbles 2-6 cm' },
  iron: { size: [0.25, 0.25], what: 'Cast and wrought iron, used and kept: near-black with a dull sheen, a mottle of casting skin, and rust bloom where water sits.', base: rgb(0x2b2a29), rust: rgb(0x7a4a2a), source: 'blackened cast iron (a seasoned camp pot; the hoops of a cask); albedo ~0.05 linear, rust ~0.15 (assumed)' },
  leaf: { size: [1, 0.35], what: 'A broad green leaf (banana-like), u across the blade from edge to edge and v along it a third of a metre to a tile: a pale midrib down the middle, fine parallel veins running out to the edges, a waxy sheen.', green: rgb(0x4f7d2c), pale: rgb(0x9cba5e), source: 'banana leaves: parallel veins at right angles to a stout midrib, 30-60 cm wide (assumed for the leaf of a still)' },
});
export const MATERIAL_NAMES = Object.freeze(Object.keys(MATERIALS));
// The kit's version: the library's asset ids carry it (materials.<what>-v<N>.<view>).
export const MATERIALS_VERSION = 1;

const tex = (w, h, wrap) => ({ w, h, wrap, data: new Uint8Array(w * h * 4) });

// Run a recipe over a w x h tile: f(u, v, x, y) -> { c: [r, g, b] display 0..1, h: height in metres,
// r: roughness, o: occlusion }. Returns the three maps. The normal comes from the heights over the
// tile's real size (texel = size / px); `bump` scales it (1 = true depth).
function paint(w, h, size, wrap, f, bump = 1) {
  const A = tex(w, h, wrap), M = tex(w, h, wrap), N = tex(w, h, wrap), hf = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = f((x + 0.5) / w, (y + 0.5) / h, x, y), i = y * w + x;
    for (let k = 0; k < 3; k++) A.data[i * 4 + k] = Math.round(clamp(s.c[k]) * 255);
    A.data[i * 4 + 3] = 255;
    hf[i] = s.h ?? 0;
    M.data[i * 4] = Math.round(clamp(s.r ?? 0.85) * 255); M.data[i * 4 + 1] = 0;
    M.data[i * 4 + 2] = Math.round(clamp(s.o ?? 1) * 255); M.data[i * 4 + 3] = 255;
  }
  const tu = size[0] / w, tv = size[1] / h, rep = wrap === 'repeat';
  const at = (x, y) => {
    if (rep) { x = ((x % w) + w) % w; y = ((y % h) + h) % h; } else { x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1); }
    return hf[y * w + x];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) / (2 * tu) * bump, dy = (at(x, y + 1) - at(x, y - 1)) / (2 * tv) * bump;
    const il = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    N.data[i] = Math.round((-dx * il * 0.5 + 0.5) * 255);
    N.data[i + 1] = Math.round((-dy * il * 0.5 + 0.5) * 255);
    N.data[i + 2] = Math.round((il * 0.5 + 0.5) * 255);
    N.data[i + 3] = 255;
  }
  return { albedo: A, normal: N, mat: M, height: hf };
}

// ---------------------------------------------------------------------------------------- wood

function bark(o) {
  const M = MATERIALS.bark, w = o.px, h = o.px * 2, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 4, 2, 4), G = fbm2(hash32(s, 'g'), 16, 4, 3), P = fbm2(hash32(s, 'p'), 6, 5, 4), L = fbm2(hash32(s, 'l'), 4, 4, 3);
  const Fib = fbm2(hash32(s, 'fib'), 64, 4, 2);
  return paint(w, h, M.size, 'repeat', (u, v, x, y) => {
    // plates run along v (the trunk), parted by narrow dark fissures that wander and fork; cross
    // breaks cut the plates into lengths
    const warp = (F(u, v) - 0.5) * 1.6;
    const ph = u * 14 + warp, fr = ph - Math.floor(ph);
    const fiss = 1 - sstep(0.0, 0.16, Math.min(fr, 1 - fr) * (1.4 - 0.8 * P(u, v)));
    const brk = sstep(0.66, 0.7, P(u * 2, v)) * (1 - sstep(0.72, 0.76, P(u * 2, v)));
    const top = (1 - fiss) * (1 - brk * 0.8);
    const fib = Fib(u, v), g = G(u, v), sp = hash01(s, x, y) - 0.5;
    const lich = sstep(0.7, 0.75, L(u, v)) * top;
    let c = mix(M.dark, M.light, clamp(0.3 + top * 0.35 + (g - 0.5) * 0.6 + (fib - 0.5) * 0.3));
    c = mix(c, [0.58, 0.6, 0.5], lich * 0.6);
    c = c.map((q) => q * (1 + sp * 0.1) * (1 - fiss * 0.7));
    return { c, h: top * 0.012 + (fib - 0.5) * 0.002 + (g - 0.5) * 0.003, r: 0.92, o: 1 - fiss * 0.6 };
  }, 1);
}

// u, v across the cut: the log's centre at (0.5, 0.5), its bark at radius 0.5.
function endgrain(o) {
  const M = MATERIALS.endgrain, n = o.px * 2, s = o.seed;
  const A = fbm2(hash32(s, 'a'), 6, 6, 3), B = fbm2(hash32(s, 'b'), 3, 3, 3), C = fbm2(hash32(s, 'c'), 16, 16, 2);
  const cx = 0.5 + (hash01(s, 1, 2) - 0.5) * 0.08, cy = 0.5 + (hash01(s, 3, 4) - 0.5) * 0.08;   // the pith is rarely central
  const rings = 22 + Math.floor(hash01(s, 5, 6) * 14);
  const checks = [];
  for (let k = 0, nk = 2 + Math.floor(hash01(s, 7, 8) * 3); k < nk; k++) checks.push({ a: hash01(s, k, 9) * TAU, len: 0.25 + hash01(s, k, 10) * 0.45, w: 0.006 + hash01(s, k, 11) * 0.008 });
  return paint(n, n, M.size, 'clamp', (u, v, x, y) => {
    const dx = u - 0.5, dy = v - 0.5, R = Math.hypot(dx, dy) * 2;          // 1 at the bark
    const px = u - cx, py = v - cy, a = Math.atan2(py, px);
    const rp = Math.hypot(px, py) / (0.5 + (cx - 0.5) * Math.cos(a) + (cy - 0.5) * Math.sin(a));   // 0 at the pith, ~1 at the bark
    if (R > 1.0) return { c: M.bark, h: 0, r: 0.95, o: 0.6 };
    if (R > 0.9) {                                                          // the bark's own thickness
      const t = A(u, v);
      return { c: mix(M.bark, [0.45, 0.36, 0.27], t * 0.5), h: 0.003 * t - 0.002, r: 0.95, o: 0.85 };
    }
    // rings: closer toward the bark (growth slows), wobbling with the angle
    const wob = (B(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3) - 0.5) * 0.06;
    const ph = Math.pow(clamp(rp + wob), 0.85) * rings;
    const f = ph - Math.floor(ph);
    const late = sstep(0.72, 0.9, f) * (1 - sstep(0.96, 1.0, f));
    const sap = sstep(0.68, 0.76, rp);                                      // sapwood: the outer band, paler
    let c = mix(M.heart, M.sap, sap);
    c = mix(c, c.map((q) => q * 0.72), late);
    const pith = 1 - sstep(0.008, 0.02, Math.hypot(px, py));
    c = mix(c, [0.3, 0.2, 0.12], pith);
    // radial checks from drying, wider at the bark
    let ck = 0;
    for (const k of checks) {
      let da = Math.abs(((a - k.a + Math.PI) % TAU + TAU) % TAU - Math.PI);
      const span = 1 - k.len;
      if (rp > span) ck = Math.max(ck, 1 - sstep(0, k.w * (0.3 + (rp - span) / k.len), da * rp));
    }
    const grain = (C(u, v) - 0.5) * 0.08 + (hash01(s, x, y) - 0.5) * 0.05;
    c = c.map((q) => q * (1 + grain) * (1 - ck * 0.75));
    return { c, h: -ck * 0.004 + late * 0.0003 + grain * 0.002, r: 0.8, o: 1 - ck * 0.6 };
  }, 1);
}

function sawn(o) {
  const M = MATERIALS.sawn, w = o.px / 2, h = o.px * 2, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 2, 4, 4), G = fbm2(hash32(s, 'g'), 24, 2, 2), K = fbm2(hash32(s, 'k'), 4, 8, 3);
  // a knot or two per tile
  const knots = [];
  for (let k = 0, nk = 1 + Math.floor(hash01(s, 1, 1) * 2); k < nk; k++) knots.push({ u: hash01(s, k, 2), v: hash01(s, k, 3), r: 0.012 + hash01(s, k, 4) * 0.014 });
  return paint(w, h, M.size, 'repeat', (u, v, x, y) => {
    // grain lines: across u, bent into arches by a slow wave down the board and round the knots
    let f = u * 18 + (F(u, v) - 0.5) * 5 + Math.sin(v * TAU * 2 + F(v, u) * 3) * 1.2;
    let kn = 0;
    for (const k of knots) {
      for (const dv of [-1, 0, 1]) for (const du of [-1, 0, 1]) {
        const ex = (u - k.u - du) * M.size[0], ey = (v - k.v - dv) * M.size[1], d = Math.hypot(ex, ey * 0.55);
        f += Math.exp(-(d * d) / (k.r * k.r * 30)) * 4 * Math.sign(ex || 1);
        kn = Math.max(kn, 1 - sstep(k.r * 0.6, k.r, d));
      }
    }
    const fr = f - Math.floor(f);
    const late = sstep(0.62, 0.8, fr) * (1 - sstep(0.9, 1, fr));
    const fine = (G(u, v) - 0.5) * 0.12 + (hash01(s, x, y) - 0.5) * 0.05;
    let c = mix(M.early, M.late, clamp(late * 0.75 + (K(u, v) - 0.5) * 0.5));
    c = mix(c, [0.32, 0.2, 0.12], kn);
    c = c.map((q) => q * (1 + fine));
    const adze = Math.pow(Math.abs(Math.sin(v * TAU * 12 + (F(u, v) - 0.5) * 2)), 0.5);   // 12 scallops a metre
    return { c, h: adze * 0.0012 - late * 0.0002 - kn * 0.001, r: 0.78 - late * 0.05, o: 1 - kn * 0.3 };
  }, 1);
}

// ------------------------------------------------------------------------------------- thatch

function thatch(o, palm) {
  const M = MATERIALS[palm ? 'palmthatch' : 'thatch'], n = o.px * 2, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 4, 4, 4), G = fbm2(hash32(s, 'g'), 8, 4, 3), W = fbm2(hash32(s, 'w'), 6, 2, 3);
  const courses = palm ? 5 : 4;   // per metre down the slope
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    // the course this texel is in: butt ends make a ragged edge at the course's foot
    const edge = (W(u, 0.37) - 0.5) * 0.35;
    const cv = v * courses + edge, ci = Math.floor(cv), t = cv - ci;      // t: 0 at the course's top .. 1 at its butts
    let hgt, c, rough = 0.9, occ;
    if (!palm) {
      const sw = (hash01(s, ci, 99) - 0.5) * 0.6;
      const strand = 0.5 + 0.5 * Math.sin((u * 220 + sw * 30 + (F(u, v) - 0.5) * 8) * TAU);
      const s2 = 0.5 + 0.5 * Math.sin((u * 97 + (G(u, v) - 0.5) * 6) * TAU);
      const butt = sstep(0.75, 1.0, t);                                     // the cut ends: lighter, rougher
      hgt = t * 0.06 + strand * 0.004 + s2 * 0.003;
      c = mix(M.weathered, M.straw, clamp(0.35 + strand * 0.25 + s2 * 0.2 + (F(u, v) - 0.5) * 0.6 + butt * 0.2));
      occ = 0.55 + 0.45 * sstep(0, 0.35, t);
    } else {
      // leaflets ~3 cm wide lying 35 deg across the slope, each with a midrib
      const lw = 33, lu = u * lw + t * 1.4 + (hash01(s, ci, 7) - 0.5) * 3, li = Math.floor(lu), lf = lu - li;
      const rib = 1 - sstep(0, 0.08, Math.abs(lf - 0.5));
      const gap = sstep(0.0, 0.08, lf) * sstep(0.0, 0.08, 1 - lf);
      const shade = hash01(s, li, ci);
      hgt = t * 0.04 + gap * 0.003 + rib * 0.001;
      c = mix(M.dry, M.leaf, clamp(0.3 + shade * 0.5 + (F(u, v) - 0.5) * 0.6 + rib * 0.15));
      c = c.map((q) => q * (0.65 + 0.35 * gap));
      occ = (0.55 + 0.45 * sstep(0, 0.4, t)) * (0.7 + 0.3 * gap);
      rough = 0.8;
    }
    c = c.map((q) => q * (0.7 + 0.3 * occ) * (1 + (hash01(s, x, y) - 0.5) * 0.08));
    return { c, h: hgt, r: rough, o: occ };
  }, 1);
}

// --------------------------------------------------------------------------------------- stone

function basalt(o) {
  const M = MATERIALS.basalt, n = o.px, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 4, 4, 5), V = cells2(hash32(s, 'v'), 24, 24), V2 = cells2(hash32(s, 'v2'), 9, 9), R = fbm2(hash32(s, 'r'), 5, 5, 4);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const f = F(u, v);
    const ves = Math.max(1 - sstep(0.12, 0.2, V(u, v).f1), (1 - sstep(0.07, 0.13, V2(u, v).f1)) * 0.8);   // gas holes
    const rind = sstep(0.5, 0.75, R(u, v));
    const sp = hash01(s, x, y);
    let c = mix(M.base, M.rind, rind * 0.35);
    c = c.map((q) => q * (0.85 + f * 0.3) * (1 - ves * 0.55) * (sp > 0.985 ? 1.35 : 1));
    return { c, h: f * 0.01 - ves * 0.004, r: 0.85 + ves * 0.1, o: 1 - ves * 0.5 };
  }, 1);
}

function granite(o) {
  const M = MATERIALS.granite, n = o.px, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 4, 4, 4), C = cells2(hash32(s, 'c'), 60, 60), D = cells2(hash32(s, 'd'), 34, 34);
  return paint(n, n, M.size, 'repeat', (u, v) => {
    const c1 = C(u, v), crystal = hash01(s, c1.id, 1), edge = sstep(0.0, 0.08, c1.f2 - c1.f1);
    const mica = D(u, v).f1 < 0.18 && hash01(s, D(u, v).id, 2) < 0.45 ? 1 : 0;
    let c = crystal < 0.3 ? M.pink : crystal < 0.85 ? M.base : [0.82, 0.82, 0.8];
    c = mix(M.dark, c, 1 - mica);
    c = mix(M.base, c, 0.7).map((q) => q * (0.88 + F(u, v) * 0.22) * (0.9 + 0.1 * edge));
    return { c, h: F(u, v) * 0.006 + edge * 0.0004, r: mica ? 0.5 : 0.75, o: 0.9 + 0.1 * edge };
  }, 1);
}

function limestone(o) {
  const M = MATERIALS.limestone, n = o.px, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 3, 3, 5), P = cells2(hash32(s, 'p'), 20, 20), S = fbm2(hash32(s, 's'), 2, 12, 3);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const f = F(u, v), pit = 1 - sstep(0.08, 0.16, P(u, v).f1 * (0.7 + f * 0.6));
    const streak = sstep(0.6, 0.8, S(u, v));
    let c = mix(M.base, M.stain, clamp(streak * 0.5 + pit * 0.5 + (0.5 - f) * 0.3));
    c = c.map((q) => q * (1 + (hash01(s, x, y) - 0.5) * 0.06));
    return { c, h: f * 0.012 - pit * 0.008, r: 0.9, o: 1 - pit * 0.45 };
  }, 1);
}

// ---------------------------------------------------------------------------------- the ground

function sand(o, wet) {
  const M = MATERIALS[wet ? 'sandwet' : 'sand'], n = o.px * 2, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 3, 3, 4), W = fbm2(hash32(s, 'w'), 2, 2, 3), Q = fbm2(hash32(s, 'q'), 32, 32, 2);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    // ripples: crests across a direction with whole cycles over the tile (so it tiles), ~7 cm apart
    // on a 2 m tile, bent by a slow warp; lee faces steeper than stoss
    const ph = u * 26 + v * 9 + (W(u, v) - 0.5) * 3.5;
    const fr = ph - Math.floor(ph), rip = fr < 0.7 ? fr / 0.7 : (1 - fr) / 0.3;
    const amp = (wet ? 0.0008 : 0.003) * (0.4 + 0.6 * F(u, v));
    const g = hash01(s, x, y), g2 = hash01(s + 1, x >> 1, y >> 1);
    let c = M.base.map((q) => q * (0.92 + (F(u, v) - 0.5) * 0.18 + (Q(u, v) - 0.5) * 0.08));
    const grainAmp = wet ? 0.06 : 0.14;
    c = c.map((q) => q * (1 + (g - 0.5) * grainAmp));
    if (g2 > 0.985) c = wet ? c.map((q) => q * 1.15) : [0.96, 0.93, 0.88];           // shell fragments
    else if (g2 < 0.012) c = c.map((q) => q * 0.45);                                  // dark grains
    if (wet) {                                                                        // swash lines
      const sw = Math.abs(Math.sin((v * 3 + (W(u * 2, v) - 0.5) * 1.5) * TAU));
      c = c.map((q) => q * (1 - (1 - sstep(0, 0.04, sw)) * 0.12));
    } else c = c.map((q) => q * (0.9 + rip * 0.14));                               // crests catch more light
    return { c, h: rip * amp, r: wet ? 0.35 : 0.95, o: 1 };
  }, 1);
}

function soil(o) {
  const M = MATERIALS.soil, n = o.px, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 4, 4, 5), C = cells2(hash32(s, 'c'), 18, 18), L = cells2(hash32(s, 'l'), 30, 30);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const f = F(u, v), cl = C(u, v), clod = sstep(0.0, 0.25, cl.f2 - cl.f1);
    const lc = L(u, v), leaf = lc.f1 < 0.33 && hash01(s, lc.id, 1) < 0.22 ? 1 : 0;
    const twig = Math.abs(Math.sin((u * 7 + v * 3 + hash01(s, lc.id, 3)) * TAU * 3)) < 0.03 && hash01(s, lc.id, 2) < 0.15 ? 1 : 0;
    let c = M.base.map((q) => q * (0.75 + f * 0.45) * (0.75 + 0.25 * clod));
    if (leaf) c = mix(M.litter, [0.55, 0.42, 0.25], hash01(s, lc.id, 4));
    if (twig) c = [0.36, 0.28, 0.2];
    c = c.map((q) => q * (1 + (hash01(s, x, y) - 0.5) * 0.1));
    return { c, h: f * 0.012 + clod * 0.004 + leaf * 0.001, r: 0.95, o: 0.7 + 0.3 * clod };
  }, 1);
}

function turf(o) {
  const M = MATERIALS.turf, n = o.px * 2, s = o.seed;
  const F = fbm2(hash32(s, 'f'), 6, 6, 5), D = fbm2(hash32(s, 'd'), 8, 8, 4), B = fbm2(hash32(s, 'b'), 64, 64, 2);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const f = F(u, v), dry = sstep(0.55, 0.75, D(u, v)), bare = sstep(0.72, 0.85, F(u + 0.37, v + 0.61));
    const blade = B(u, v), g = hash01(s, x, y);
    let c = mix(M.base, M.dry, dry * 0.35);                 // small dry tufts; big patches are the host's (low-frequency) job
    c = mix(c, M.soil, bare * 0.5);
    c = c.map((q) => q * (0.78 + blade * 0.35 + (g - 0.5) * 0.12) * (0.9 + f * 0.2));
    return { c, h: blade * 0.006 + f * 0.01 - bare * 0.004, r: 0.9, o: 0.75 + 0.25 * blade };
  }, 1);
}

function gravel(o) {
  const M = MATERIALS.gravel, n = o.px, s = o.seed;
  const C = cells2(hash32(s, 'c'), 22, 22), F = fbm2(hash32(s, 'f'), 4, 4, 4);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const c1 = C(u, v), e = c1.f2 - c1.f1, top = sstep(0.0, 0.35, e), tone = hash01(s, c1.id, 1);
    let c = mix(M.grit, M.base.map((q) => q * (0.75 + tone * 0.5)), top);
    if (tone > 0.85) c = mix(c, [0.48, 0.42, 0.34], top * 0.6);                        // a rusty one
    c = c.map((q) => q * (0.9 + F(u, v) * 0.2) * (1 + (hash01(s, x, y) - 0.5) * 0.08));
    return { c, h: Math.sqrt(top) * 0.02, r: 0.85, o: 0.55 + 0.45 * top };
  }, 1);
}

function matting(o) {
  const M = MATERIALS.matting, n = o.px, s = o.seed, F = fbm2(hash32(s, 'f'), 4, 4, 3);
  const strips = 20;   // across the 0.5 m tile: 2.5 cm strips
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const a = u * strips, b = v * strips, ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
    const over = ((ia + (ib >> 1) * 0 + Math.floor((ib + ia) / 2)) & 1) === 0;            // two over, two under
    const along = over ? fa : fb, edge = sstep(0, 0.12, Math.min(along, 1 - along));
    const tone = hash01(s, over ? ia : 1000 + ib, 3);
    let c = mix(M.b, M.a, clamp(0.4 + tone * 0.5 + (F(u, v) - 0.5) * 0.4));
    c = c.map((q) => q * (0.72 + 0.28 * edge) * (over ? 1 : 0.9) * (1 + (hash01(s, x, y) - 0.5) * 0.06));
    return { c, h: edge * 0.0015 + (over ? 0.0012 : 0), r: 0.75, o: 0.6 + 0.4 * edge };
  }, 1);
}

// Sennit, u once round the rope: three plies spiralling a lay to the tile, each a rounded strand of
// fibres running along it, with stray fibres standing off (hairy, as coir is).
function rope(o) {
  const M = MATERIALS.rope, w = o.px / 2, h = o.px, s = o.seed, F = fbm2(hash32(s, 'f'), 3, 6, 3);
  return paint(w, h, M.size, 'repeat', (u, v, x, y) => {
    const ph = (u * 3 + v * 3) % 1, ply = Math.floor((u * 3 + v * 3) % 3), across = Math.sin(Math.PI * ph);
    const fibre = hash01(s, Math.floor(ph * 14) + ply * 31, Math.floor((v * 3 - u) * 40));
    const tone = clamp(0.35 + 0.35 * across + (fibre - 0.5) * 0.4 + (F(u, v) - 0.5) * 0.3 + (ply - 1) * 0.06);
    const c = mix(M.dark, M.fibre, tone).map((q) => q * (1 + (hash01(s, x, y) - 0.5) * 0.1));
    return { c, h: across * 0.002, r: 0.9, o: 0.45 + 0.55 * across };
  }, 1);
}

// Cast iron: a mottled black skin, slightly shiny, with spots and streaks of rust bloom.
function iron(o) {
  const M = MATERIALS.iron, n = o.px, s = o.seed, F = fbm2(hash32(s, 'f'), 5, 5, 4), R = fbm2(hash32(s, 'r'), 3, 3, 3);
  return paint(n, n, M.size, 'repeat', (u, v, x, y) => {
    const skin = F(u, v), rust = sstep(0.62, 0.8, R(u, v)) * (0.5 + 0.5 * hash01(s, x >> 2, y >> 2));
    const c = mix(M.base.map((q) => q * (0.8 + skin * 0.45)), M.rust, rust * 0.8).map((q) => q * (1 + (hash01(s, x, y) - 0.5) * 0.06));
    return { c, h: skin * 0.0006 + rust * 0.0004, r: 0.5 + rust * 0.4, o: 0.85 + 0.15 * skin };
  }, 1);
}

// A broad leaf across its width (u 0 and 1: the two edges, 0.5: the midrib): the midrib pale and
// raised, veins every centimetre or so running out from it, a little darker between.
function leaf(o) {
  const M = MATERIALS.leaf, w = o.px, h = o.px / 2, s = o.seed, F = fbm2(hash32(s, 'f'), 3, 2, 3);
  return paint(w, h, M.size, 'repeat', (u, v, x, y) => {
    const d = Math.abs(u - 0.5), rib = 1 - sstep(0.008, 0.02, d);
    // parallel veins leaving the midrib at a slant toward the tip (+v): lines of constant v - d * 0.3
    const vein = Math.pow(Math.abs(Math.sin(Math.PI * (v - d * 0.3) * 32)), 18);
    const edge = sstep(0.47, 0.5, d), tone = (F(u, v) - 0.5) * 0.2;
    let c = mix(M.green, M.pale, clamp(rib * 0.9 + vein * 0.12 + edge * 0.25 + tone));
    c = c.map((q) => q * (1 + (hash01(s, x, y) - 0.5) * 0.05));
    return { c, h: rib * 0.002 + vein * 0.0002, r: 0.45, o: 1 - edge * 0.15 };
  }, 1);
}

const RECIPES = {
  bark, endgrain, sawn, thatch: (o) => thatch(o, false), palmthatch: (o) => thatch(o, true),
  basalt, granite, limestone, sand: (o) => sand(o, false), sandwet: (o) => sand(o, true), soil, turf, gravel, matting, rope, iron, leaf,
};

// The maps for one material. px: the tile's base resolution (the recipe picks its aspect: a board
// is long, a sand tile square and doubled, since it covers 2 m). seed: any integer.
export function materialMaps(name, opts = {}) {
  const M = MATERIALS[name];
  if (!M) throw new Error(`zmh-materials: no material '${name}'`);
  const maps = RECIPES[name]({ seed: opts.seed ?? 1, px: opts.px ?? 128 });
  return { name, albedo: maps.albedo, normal: maps.normal, mat: maps.mat, height: maps.height, size: M.size.slice() };
}

// The average display colour of an albedo map (for a host's far-away flat colour that matches).
export function meanColor(albedo) {
  const d = albedo.data, n = d.length / 4, s = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) s[k] += Math.pow(d[i * 4 + k] / 255, 2.2);
  return s.map((v) => Math.pow(v / n, 1 / 2.2));
}

// Every material's maps, made once per (px, seed): { bark: { albedo, normal, mat, size }, ... }.
// The object a mesh's groups name their materials in (zmh-flora's rasteriser and lib/gl.mjs take it).
const SETS = new Map();
export function materialSet(opts = {}) {
  const key = (opts.px ?? 128) + ':' + (opts.seed ?? 1) + ':' + (opts.names ?? MATERIAL_NAMES).join(',');
  if (!SETS.has(key)) {
    const set = {};
    for (const n of opts.names ?? MATERIAL_NAMES) set[n] = materialMaps(n, opts);
    SETS.set(key, set);
  }
  return SETS.get(key);
}
