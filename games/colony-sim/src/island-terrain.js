/*
 * VENDORED from zmhstudio plugins/zmh-3d/island/lib/terrain.mjs at commit 5d604e4 (the zmh-3d island kit, skill zmh-3d:island).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./island-x.js). Copied by tools/vendor-island.mjs.
 */
// terrain.mjs - a castaway island generated from a seed (zmh-3d island kit, version 1): a 1 km x
// 700 m heightfield on a 2 m grid and a land-cover grid baked once, so everything a host does with
// the island (drawing it, walking it, placing jobs on it) samples the same arrays and can never
// disagree. One seed gives one island: a south-shore landing with a camp clearing 48 m inland, a
// scarp ~420 m behind the camp with two ramps, a falls off the scarp into a pond at its foot, a river
// from the pond to the sea, sand, rocky shore, scree, cliffs, grassland and forest, and the trees,
// loose rocks and berry bushes on it. Moved from Colony Sim's src/island.js (ZackHelms.github.io,
// 2026-12-07) unchanged: tests/island.test.mjs holds the islands it made then, hashed, as fixtures.
//
// Version 2 (2026-12-07, the CD: "new islands only") adds rock ledges, flat-topped shelves of rock
// at the scarp's foot and on the rocky shore, each a step, a climb or too high for either, from a stream of their own and placed
// clear of everything else, so the ground, the cover and every tree, rock and bush are version 1's
// bit for bit. genIsland(seed, { version: 1 }) makes the island an older save was started on.
//
// Version 3 (2026-12-07, the CD: a rowboat lands everyone, so "this beach must always be suitable as a
// place where the boat can easily park from the water onto the land"; assumed, not decided: the
// grade and the widths below) gives the landing a beach. Versions 1 and 2 drop 1.8 m into the sea
// everywhere (land is never below 0.6 m, the sea floor never above -1.2 m), so the landing was a bank.
// Version 3 lays a sand slope of 1 in 12 there, 28 m wide at full grade and blended out to 52 m, from
// 8 m inland of the old shore (blending into the bank behind by 16 m, short of the camp) to 16 m out (1.3 m deep), after everything else is placed: outside
// that lane the ground, the cover and every tree, rock, bush and ledge are version 2's bit for bit.
// beach: { x, z, dir, grade, half }: where the slope meets the sea (height 0), dir the unit vector
//   out to sea along its middle, grade its rise over run, half the half-width at full grade.
// beachPoint(isl, depth): the point on the beach's middle line where the sea is `depth` deep
//   (negative: that high above the sea); null on an island without a beach (versions 1 and 2).
//
// genIsland(seed, { version }) -> { seed, version, CELL, W, H, h, cover, seaD, landing, camp, pond,
//   falls, river, trees, rocks, bushes, ledges }: h heights in metres (sea level 0) and cover a COVER value per cell, row-major
//   (x across, z down; cell i's centre at ((i % W) + 0.5) * CELL, (floor(i / W) + 0.5) * CELL);
//   seaD each cell's distance to the sea in cells.
// heightAt / coverAt / slopeAt / walkCost(isl, x, z): bilinear height, the cover under a point, the
//   slope (rise over run) and the seconds-per-metre walking multiplier (Infinity where nobody walks).
// ledges: { id, kind: 'foot' | 'shore', band: 'step' | 'climb' | 'high', x, z, yaw, len, depth, top, r }: a box of rock len long along
//   yaw and depth across it, centred on (x, z), its flat top at height top (r: its bounding radius).
// ledgeAt / standAt(isl, x, z): the ledge whose top is over a point (or null), and the height a
//   walker stands at there (the ledge's top, else the ground). ledgeCrossings(isl, a, b): where the
//   segment a -> b goes up onto or down off a ledge, nearest a first (see below).
export const ISLAND_VERSION = 3;
import { seededRng } from './island-rng.js';

export const CELL = 2;           // 1000 m x 700 m
export const IW = 500;
export const IH = 350;
export const COVER = { SEA: 0, SAND: 1, ROCKY: 2, GRASS: 3, FOREST: 4, CLIFF: 5, POND: 6, RIVER: 7 };
const CAMP_Y = 2.8;

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

function makeNoise(rng) {
  const P = new Uint16Array(512), V = new Float32Array(256);
  for (let i = 0; i < 256; i++) { P[i] = i; V[i] = rng.next(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const v = (x, z) => V[P[(P[x & 255] + z) & 511] & 255];
  const n2 = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
    const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
    return lerp(lerp(v(xi, zi), v(xi + 1, zi), u), lerp(v(xi, zi + 1), v(xi + 1, zi + 1), u), w);
  };
  return (x, z, oct = 4) => {
    let s = 0, a = 1, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += a * n2(x * f + o * 17.3, z * f - o * 9.1); n += a; a *= 0.5; f *= 2; }
    return s / n;
  };
}

export function genIsland(seed, { version = ISLAND_VERSION } = {}) {
  if (version !== 1 && version !== 2 && version !== 3) throw new Error(`genIsland: no island version ${version}`);
  const rng = seededRng(seed), R = rng.stream('island');
  const fbm = makeNoise(rng.stream('noise'));
  const W = IW, H = IH, N = W * H;
  const h = new Float32Array(N), cover = new Uint8Array(N);
  const cx0 = 500, cz0 = 350, rx = 440, rz = 300;
  const cellX = (i) => (i % W + 0.5) * CELL, cellZ = (i) => (Math.floor(i / W) + 0.5) * CELL;
  const mask = (x, z) => {
    const dx = (x - cx0) / rx, dz = (z - cz0) / rz;
    return 1 - Math.hypot(dx, dz) - 0.16 * (fbm(x / 170, z / 170) - 0.5) * 2;
  };

  // landing on the south shore (z+), camp 48 m inland
  const la = Math.PI / 2 + R.range(-0.3, 0.3);
  const dir = { x: Math.cos(la), z: Math.sin(la) };
  let sr = 0; while (mask(cx0 + dir.x * sr, cz0 + dir.z * sr) > 0 && sr < 600) sr += 1;
  const shore = { x: cx0 + dir.x * sr, z: cz0 + dir.z * sr };
  const landing = { x: shore.x - dir.x * 6, z: shore.z - dir.z * 6 };
  const camp = { x: shore.x - dir.x * 48, z: shore.z - dir.z * 48, r: 32 };
  const north = { x: -dir.x, z: -dir.z }, northA = Math.atan2(north.z, north.x);

  // the scarp: a cliff band ~430 m inland, on the far side of the island from camp, with two ramps
  const R0 = 418 + R.range(-8, 8), HS = 20 + R.range(0, 4);
  const ramp = [R.range(0.45, 0.6), -R.range(0.45, 0.6)];
  let pondA = R.range(-0.25, 0.25);
  const scarpAt = (x, z) => {
    const d = Math.hypot(x - camp.x, z - camp.z), a = wrapA(Math.atan2(z - camp.z, x - camp.x) - northA);
    const t = sstep(1.15, 0.85, Math.abs(a));
    let g = 1; for (const q of ramp) g *= sstep(0.04, 0.11, Math.abs(a - q));
    const r0 = R0 + 18 * (fbm(a * 2.2 + 40, 3.3, 2) - 0.5), w = lerp(80, 5, g);   // a ramp is the same rise over 80 m
    return HS * t * sstep(r0 - w / 2, r0 + w / 2, d);
  };

  for (let i = 0; i < N; i++) {
    const x = cellX(i), z = cellZ(i), m = mask(x, z);
    if (m < 0) { h[i] = -1.2 - 24 * Math.min(1, -m * 5); continue; }
    const back = Math.max(0, ((x - camp.x) * north.x + (z - camp.z) * north.z) / 600);
    const nf = 0.45 + 0.9 * Math.min(1, back);
    let y = 1.0 + 34 * Math.pow(sstep(0, 0.7, m), 1.3) * (0.5 + 0.7 * fbm(x / 260, z / 260)) * nf;
    y += 5 * (fbm(x / 55, z / 55, 3) - 0.5) * sstep(0, 0.15, m);
    y += scarpAt(x, z) * sstep(0, 0.04, m);
    h[i] = Math.max(y, 0.6);
  }
  // flatten the camp
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(cellX(i) - camp.x, cellZ(i) - camp.z);
    const w = 1 - sstep(34, 62, d);
    if (w > 0) h[i] = lerp(h[i], CAMP_Y + 0.08 * (fbm(cellX(i) / 9, cellZ(i) / 9, 2) - 0.5), w);
  }
  const idx = (x, z) => Math.min(H - 1, Math.max(0, Math.floor(z / CELL))) * W + Math.min(W - 1, Math.max(0, Math.floor(x / CELL)));

  // pond at the foot of the scarp, the falls above it
  const pdir = { x: Math.cos(northA + pondA), z: Math.sin(northA + pondA) };
  let pd = R0 - 30; while (pd < R0 + 40 && scarpAt(camp.x + pdir.x * pd, camp.z + pdir.z * pd) < 0.5) pd += 0.5;
  const footD = pd - 16;
  const pond = { x: camp.x + pdir.x * footD, z: camp.z + pdir.z * footD, r: 13 };
  const ph = h[idx(pond.x, pond.z)] - 0.6;
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(cellX(i) - pond.x, cellZ(i) - pond.z);
    if (d < pond.r) { h[i] = ph - 1.6; cover[i] = 255; }
    else if (d < pond.r + 8) h[i] = lerp(ph + 0.2, h[i], sstep(pond.r, pond.r + 8, d));
  }
  const topP = { x: camp.x + pdir.x * (pd + 9), z: camp.z + pdir.z * (pd + 9) };
  const falls = { top: { x: topP.x, z: topP.z, y: h[idx(topP.x, topP.z)] }, bottom: { x: camp.x + pdir.x * (footD + pond.r - 2), z: camp.z + pdir.z * (footD + pond.r - 2), y: ph } };
  // the stream that feeds the falls, cut into the plateau
  for (let s = 9; s < 60; s += 1) {
    const x = camp.x + pdir.x * (pd + s), z = camp.z + pdir.z * (pd + s), i = idx(x, z);
    if (h[i] > 0) cover[i] = 254;
  }

  // the river from the pond to the sea, bending away from camp
  const side = pondA >= 0 ? 1 : -1;
  const rA = Math.atan2(camp.z - pond.z, camp.x - pond.x) + side * 0.95;
  const river = [];
  let rx_ = pond.x + Math.cos(rA) * pond.r, rz_ = pond.z + Math.sin(rA) * pond.r;
  for (let s = 0; s < 900; s += 2) {
    const a = rA + 0.35 * Math.sin(s / 37) + 0.25 * (fbm(s / 60, 7.7, 2) - 0.5);
    rx_ += Math.cos(a) * 2; rz_ += Math.sin(a) * 2;
    if (rx_ < 2 || rz_ < 2 || rx_ > W * CELL - 2 || rz_ > H * CELL - 2) break;
    river.push({ x: rx_, z: rz_ });
    if (h[idx(rx_, rz_)] < -0.5) break;
  }
  let prevY = ph;
  for (const p of river) {
    const i0 = idx(p.x, p.z), y = Math.max(h[i0] - 0.6, -0.4); prevY = y;   // the bed follows the ground: no canyon walls
    for (let dz = -3; dz <= 3; dz += CELL) for (let dx = -3; dx <= 3; dx += CELL) {
      if (dx * dx + dz * dz > 9) continue;
      const i = idx(p.x + dx, p.z + dz);
      if (cover[i] === 255) continue;
      if (h[i] > -0.3) { h[i] = Math.min(h[i], y); cover[i] = 253; }
    }
  }

  // distance to the sea, in cells (8-neighbour BFS)
  const seaD = new Uint16Array(N).fill(65535), q = new Int32Array(N);
  let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (h[i] < 0 && cover[i] === 0) { seaD[i] = 0; q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++], cx = i % W, cz = (i - cx) / W, nd = seaD[i] + 1;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const x = cx + ox, z = cz + oz; if (x < 0 || z < 0 || x >= W || z >= H) continue;
      const j = z * W + x; if (seaD[j] > nd) { seaD[j] = nd; q[qt++] = j; }
    }
  }

  // land cover
  const slopeCell = (i) => {
    const cx = i % W, cz = (i - cx) / W; let m = 0;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cx + ox, z = cz + oz; if (x < 0 || z < 0 || x >= W || z >= H) continue;
      m = Math.max(m, Math.abs(h[z * W + x] - h[i]) / CELL);
    }
    return m;
  };
  for (let i = 0; i < N; i++) {
    const x = cellX(i), z = cellZ(i), dc = Math.hypot(x - camp.x, z - camp.z), sd = seaD[i] * CELL;
    if (cover[i] === 255) { cover[i] = COVER.POND; continue; }
    if (cover[i] === 254 || cover[i] === 253) { cover[i] = COVER.RIVER; continue; }
    if (h[i] < 0) { cover[i] = COVER.SEA; continue; }
    if (dc < 36) { cover[i] = COVER.GRASS; continue; }
    if (slopeCell(i) > 1.1) { cover[i] = COVER.CLIFF; continue; }
    const dl = Math.hypot(x - landing.x, z - landing.z);
    if (sd < 16 && fbm(x / 40, z / 40, 3) > 0.6 && dl > 110) { cover[i] = COVER.ROCKY; continue; }
    if (sd < 22 && h[i] < 4.5) { cover[i] = COVER.SAND; continue; }
    if (scarpAt(x, z) > HS * 0.15 && scarpAt(x, z) < HS * 0.9 && fbm(x / 12, z / 12, 2) > 0.45) { cover[i] = COVER.ROCKY; continue; }
    if (fbm(x / 140 + 50, z / 140, 4) > 0.45 + 0.1 * sstep(160, 40, dc)) { cover[i] = COVER.FOREST; continue; }
    cover[i] = COVER.GRASS;
  }
  // scree: rocky ground at the scarp's foot
  for (let i = 0; i < N; i++) {
    if (cover[i] !== COVER.GRASS && cover[i] !== COVER.FOREST) continue;
    const x = cellX(i), z = cellZ(i);
    if (scarpAt(x, z) < 0.3 && scarpAt(x + north.x * 8, z + north.z * 8) > HS * 0.5 && fbm(x / 9, z / 9, 2) > 0.5) cover[i] = COVER.ROCKY;
  }

  const isl = { seed, CELL, W, H, h, cover, seaD, landing, camp, pond, falls, river, trees: [], rocks: [], bushes: [] };
  const O = rng.stream('objects');
  const free = (x, z, r) => Math.hypot(x - camp.x, z - camp.z) > r && Math.hypot(x - pond.x, z - pond.z) > pond.r + 6;
  const okLand = (x, z) => { const k = isl.cover[idx(x, z)]; return k === COVER.GRASS || k === COVER.FOREST || k === COVER.SAND; };
  const addTree = (x, z) => {
    const k = cover[idx(x, z)], y = h[idx(x, z)];
    const kind = k === COVER.SAND ? 'palm' : (y > 26 || fbm(x / 90, z / 90 + 9, 2) > 0.62) ? 'pine' : 'oak';
    isl.trees.push({ id: isl.trees.length, x, z, h: kind === 'palm' ? O.range(6, 9) : O.range(7, 13), kind, wood: 3 });
  };
  for (let z = 3; z < H * CELL; z += 5) for (let x = 3; x < W * CELL; x += 5) {
    const px = x + O.range(-2, 2), pz = z + O.range(-2, 2), k = cover[idx(px, pz)];
    const p = k === COVER.FOREST ? 0.55 : k === COVER.GRASS ? 0.04 : (k === COVER.SAND && seaD[idx(px, pz)] > 3) ? 0.035 : 0;
    if (p && O.chance(p) && free(px, pz, 22) && slopeAt(isl, px, pz) < 0.7) addTree(px, pz);
  }
  // the grove behind camp
  for (let z = -62; z <= 62; z += 6) for (let x = -62; x <= 62; x += 6) {
    const px = camp.x + x + O.range(-2.5, 2.5), pz = camp.z + z + O.range(-2.5, 2.5), d = Math.hypot(px - camp.x, pz - camp.z);
    const back = ((px - camp.x) * north.x + (pz - camp.z) * north.z) / Math.max(d, 1);
    if (d >= 25 && d <= 60 && back > -0.25 && okLand(px, pz) && O.chance(0.6)) addTree(px, pz);
  }
  // loose rocks: clusters near camp, scattered on rocky ground
  for (let c = 0; c < 4; c++) {
    const a = northA + O.range(-1.6, 1.6), d = O.range(28, 52), ccx = camp.x + Math.cos(a) * d, ccz = camp.z + Math.sin(a) * d;
    for (let k = 0; k < 9; k++) {
      const px = ccx + O.range(-6, 6), pz = ccz + O.range(-6, 6);
      if (h[idx(px, pz)] > 0.5 && free(px, pz, 21)) isl.rocks.push({ id: isl.rocks.length, x: px, z: pz, s: O.range(0.25, 0.5), n: 2 });
    }
  }
  for (let i = 0; i < N; i += 1) if (cover[i] === COVER.ROCKY && O.chance(0.05)) isl.rocks.push({ id: isl.rocks.length, x: cellX(i) + O.range(-0.8, 0.8), z: cellZ(i) + O.range(-0.8, 0.8), s: O.range(0.3, 0.8), n: 3 });
  // berry bushes: forest edges, thicker 40-150 m out
  for (let z = 4; z < H * CELL; z += 7) for (let x = 4; x < W * CELL; x += 7) {
    const px = x + O.range(-3, 3), pz = z + O.range(-3, 3), k = cover[idx(px, pz)], d = Math.hypot(px - camp.x, pz - camp.z);
    if (!(k === COVER.GRASS || k === COVER.FOREST) || !free(px, pz, 30)) continue;
    const p = (k === COVER.FOREST ? 0.05 : 0.02) + (d > 40 && d < 150 ? 0.06 : 0);
    if (O.chance(p)) isl.bushes.push({ id: isl.bushes.length, x: px, z: pz, berries: 6 });
  }
  isl.version = version; isl.ledges = version >= 2 ? placeLedges(isl, rng.stream('ledges'), { scarpAt, north, HS }) : [];
  isl.beach = version >= 3 ? layBeach(isl, shore, dir) : null;
  return isl;
}

// The landing's beach (version 3): see the header. Cells of the river are left alone. Where the old
// coast wanders across the lane's blended edges the waterline moves a cell or two, so the sea's
// distance grid is worked out again.
export const BEACH = { grade: 1 / 12, half: 14, fade: 26, inland: 8, inlandFade: 16, out: 16, outFade: 30 };
function layBeach(isl, shore, dir) {
  const { W, H, h, cover, seaD } = isl, N = W * H, B = BEACH;
  for (let i = 0; i < N; i++) {
    const x = (i % W + 0.5) * CELL - shore.x, z = (Math.floor(i / W) + 0.5) * CELL - shore.z;
    const s = x * dir.x + z * dir.z, t = Math.abs(-x * dir.z + z * dir.x);
    if (t >= B.fade || s <= -B.inlandFade || s >= B.outFade || cover[i] === COVER.RIVER || cover[i] === COVER.POND) continue;
    const wa = s < -B.inland ? 1 - sstep(-B.inland, -B.inlandFade, s) : s > B.out ? 1 - sstep(B.out, B.outFade, s) : 1;
    const w = wa * (1 - sstep(B.half, B.fade, t));
    if (w <= 0) continue;
    h[i] = lerp(h[i], -s * B.grade, w);
    cover[i] = h[i] < 0 ? COVER.SEA : (cover[i] === COVER.SEA || cover[i] === COVER.CLIFF ? COVER.SAND : cover[i]);
  }
  seaD.fill(65535); const q = new Int32Array(N); let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (h[i] < 0 && cover[i] === COVER.SEA) { seaD[i] = 0; q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++], cx = i % W, cz = (i - cx) / W, nd = seaD[i] + 1;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const x = cx + ox, z = cz + oz; if (x < 0 || z < 0 || x >= W || z >= H) continue;
      const j = z * W + x; if (seaD[j] > nd) { seaD[j] = nd; q[qt++] = j; }
    }
  }
  return { x: shore.x, z: shore.z, dir: { x: dir.x, z: dir.z }, grade: B.grade, half: B.half };
}
export function beachPoint(isl, depth) {
  const b = isl.beach; if (!b) return null;
  let lo = -B_SPAN, hi = B_SPAN;   // ground falls along dir: find where it is -depth
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (heightAt(isl, b.x + b.dir.x * m, b.z + b.dir.z * m) > -depth) lo = m; else hi = m; }
  const m = (lo + hi) / 2; return { x: b.x + b.dir.x * m, z: b.z + b.dir.z * m, s: m };
}
const B_SPAN = 14;

// Rock ledges (version 2). Assumed, not decided: about 10 at the scarp's foot (within 14 m of where it
// starts to rise), all high, and 12 on the rocky shore (6-16 m from the sea), four of each band, each
// 4-9 m long along the slope's contour and 3-5 m deep, its top flat and in its band over the ground
// everywhere under it (a step 0.18-0.3 m, a climb 0.96-1.01 m, a high one 1.2 to about 1.8 m: on a
// slope a terrace, lower uphill than down), kept 62 m from the camp's middle, 30 m from
// the landing, off water and cliff, and clear of every tree, rock, bush and other ledge by 1.2 m (3 m
// between ledges, room to walk between). The number placed falls short where the ground has no room.
// Three bands of height over the highest ground under a ledge, so a walker's passes fit its faces
// (zmh-anim moves v4: step-up 0.12-0.32 m, climb-up and climb-down 0.95-1.02 m): a step, a climb and
// one too high for either; each band with the most the ground under it may vary (spread), so the
// faces stay in the band, and how many of it to look for at the scarp's foot and on the shore. The
// foot of the scarp is never level enough for a step or a climb (none placed in 450 tries a seed),
// so its ledges are all high: the scarp is gone up by the steps the settlers build.
export const LEDGE = Object.freeze({ len: [4, 9], depth: [3, 5], clear: 1.2, apart: 3,
  bands: Object.freeze([
    Object.freeze({ name: 'step', rise: [0.18, 0.3], spread: 0.1, foot: 0, shore: 4 }),
    Object.freeze({ name: 'climb', rise: [0.96, 1.01], spread: 0.05, foot: 0, shore: 4 }),
    Object.freeze({ name: 'high', rise: [1.2, 1.5], spread: 0.6, foot: 10, shore: 4 }),
  ]) });
function placeLedges(isl, R, { scarpAt, north, HS }) {
  const { W, H, h, cover, seaD, camp, landing, pond } = isl, N = W * H;
  const cellX = (i) => (i % W + 0.5) * CELL, cellZ = (i) => (Math.floor(i / W) + 0.5) * CELL;
  const foot = [], shore = [];
  for (let i = 0; i < N; i++) {
    const k = cover[i], x = cellX(i), z = cellZ(i);
    if (k === COVER.ROCKY && seaD[i] * CELL >= 6 && seaD[i] * CELL <= 16) shore.push(i);
    else if ((k === COVER.GRASS || k === COVER.FOREST || k === COVER.ROCKY) && scarpAt(x, z) < 0.5 && scarpAt(x + north.x * 14, z + north.z * 14) > HS * 0.5) foot.push(i);
  }
  const out = [], dry = new Set([COVER.SAND, COVER.ROCKY, COVER.GRASS, COVER.FOREST]);
  const near = (o, L, m) => { const c = Math.cos(L.yaw), s = Math.sin(L.yaw), dx = o.x - L.x, dz = o.z - L.z; return Math.abs(dx * c + dz * s) < L.len / 2 + m && Math.abs(-dx * s + dz * c) < L.depth / 2 + m; };
  const tryOne = (i, kind, B) => {
    const x = cellX(i) + R.range(-0.9, 0.9), z = cellZ(i) + R.range(-0.9, 0.9);
    const gx = heightAt(isl, x + 2, z) - heightAt(isl, x - 2, z), gz = heightAt(isl, x, z + 2) - heightAt(isl, x, z - 2);
    const yaw = (Math.hypot(gx, gz) > 0.02 ? Math.atan2(gz, gx) + Math.PI / 2 : R.range(0, Math.PI)) % Math.PI;
    const L = { id: 0, kind, band: B.name, x, z, yaw, len: R.range(...LEDGE.len), depth: R.range(...LEDGE.depth), top: 0, r: 0 }, rise = R.next();
    L.r = Math.hypot(L.len, L.depth) / 2;
    if (Math.hypot(x - camp.x, z - camp.z) < camp.r + 30 || Math.hypot(x - landing.x, z - landing.z) < 30 || Math.hypot(x - pond.x, z - pond.z) < pond.r + 10 + L.r) return null;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let lo = Infinity, hi = -Infinity;
    for (let a = -1; a <= 1.0001; a += 0.25) for (let b = -1; b <= 1.0001; b += 0.25) {
      const u = a * (L.len / 2 + 1), v = b * (L.depth / 2 + 1), px = x + u * c - v * s, pz = z + u * s + v * c;
      if (!dry.has(coverAt(isl, px, pz)) || heightAt(isl, px, pz) < 0.3) return null;
      if (Math.abs(a) <= 0.9 && Math.abs(b) <= 0.9) { const g = heightAt(isl, px, pz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    }
    if (hi - lo > B.spread) return null;
    // the top over the highest ground by as much as keeps the lowest within the band
    L.top = hi + B.rise[0] + rise * Math.max(0, B.rise[1] - B.rise[0] - (hi - lo));
    for (const list of [isl.trees, isl.rocks, isl.bushes]) for (const o of list) if (Math.abs(o.x - x) < L.r + 2 && Math.abs(o.z - z) < L.r + 2 && near(o, L, LEDGE.clear)) return null;
    for (const M of out) if (Math.hypot(M.x - x, M.z - z) < L.r + M.r + LEDGE.apart) return null;
    return L;
  };
  for (const [list, kind] of [[foot, 'foot'], [shore, 'shore']]) for (const B of LEDGE.bands) {
    const want = B[kind];
    let got = 0;
    for (let tries = 0; tries < want * 150 && got < want && list.length; tries++) {
      const L = tryOne(list[Math.floor(R.next() * list.length)], kind, B);
      if (L) { L.id = out.length; out.push(L); got++; }
    }
  }
  return out;
}
const inLedge = (L, x, z) => {
  const dx = x - L.x, dz = z - L.z; if (dx * dx + dz * dz > L.r * L.r) return false;
  const c = Math.cos(L.yaw), s = Math.sin(L.yaw);
  return Math.abs(dx * c + dz * s) <= L.len / 2 && Math.abs(-dx * s + dz * c) <= L.depth / 2;
};
export function ledgeAt(isl, x, z) {
  for (const L of isl.ledges || []) if (inLedge(L, x, z)) return L;
  return null;
}
export function standAt(isl, x, z) {
  const L = ledgeAt(isl, x, z), g = heightAt(isl, x, z);
  return L ? Math.max(g, L.top) : g;
}
// Where the segment a -> b ({x, z}) crosses a ledge's sides, nearest a first: { ledge, d (metres from
// a), x, z (on the side), nx, nz (the side's outward normal, unit), up (true going up onto the ledge,
// false coming down off it), rise (the top over the ground at that point: how far up or down), edge
// (how far the point is from the nearer end of that side) }. A segment along a side or through a corner
// exactly is counted on whichever side the clipping finds first.
export function ledgeCrossings(isl, a, b) {
  const out = [], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  if (len < 1e-9) return out;
  for (const L of isl.ledges || []) {
    // the segment's nearest approach to the middle, against the bounding radius
    const t0 = Math.max(0, Math.min(1, ((L.x - a.x) * dx + (L.z - a.z) * dz) / (len * len)));
    if (Math.hypot(a.x + dx * t0 - L.x, a.z + dz * t0 - L.z) > L.r) continue;
    const c = Math.cos(L.yaw), s = Math.sin(L.yaw);
    const au = (a.x - L.x) * c + (a.z - L.z) * s, av = -(a.x - L.x) * s + (a.z - L.z) * c;
    const du = dx * c + dz * s, dv = -dx * s + dz * c;
    let tin = 0, tout = 1, fin = null, fout = null;
    for (const [p, d, half, ax] of [[au, du, L.len / 2, 'u'], [av, dv, L.depth / 2, 'v']]) {
      if (Math.abs(d) < 1e-12) { if (Math.abs(p) > half) { tin = 2; break; } continue; }
      let t1 = (-half - p) / d, t2 = (half - p) / d, s1 = -1, s2 = 1;
      if (t1 > t2) { [t1, t2] = [t2, t1]; [s1, s2] = [s2, s1]; }
      if (t1 > tin) { tin = t1; fin = [ax, s1]; }
      if (t2 < tout) { tout = t2; fout = [ax, s2]; }
    }
    if (tin > tout) continue;
    const hit = (t, f, up) => {
      const x = a.x + dx * t, z = a.z + dz * t, [ax, sg] = f;
      const nx = ax === 'u' ? c * sg : -s * sg, nz = ax === 'u' ? s * sg : c * sg;
      const along = ax === 'u' ? -(x - L.x) * s + (z - L.z) * c : (x - L.x) * c + (z - L.z) * s, half = ax === 'u' ? L.depth / 2 : L.len / 2;
      out.push({ ledge: L, d: t * len, x, z, nx, nz, up, rise: L.top - heightAt(isl, x, z), edge: half - Math.abs(along) });
    };
    if (fin && tin > 0 && tin < 1) hit(tin, fin, true);
    if (fout && tout < 1 && tout > 0) hit(tout, fout, false);
  }
  return out.sort((p, q) => p.d - q.d);
}

export function heightAt(isl, x, z) {
  const fx = x / isl.CELL - 0.5, fz = z / isl.CELL - 0.5;
  const x0 = Math.max(0, Math.min(isl.W - 2, Math.floor(fx))), z0 = Math.max(0, Math.min(isl.H - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - x0)), tz = Math.min(1, Math.max(0, fz - z0)), W = isl.W, h = isl.h;
  const a = h[z0 * W + x0], b = h[z0 * W + x0 + 1], c = h[(z0 + 1) * W + x0], d = h[(z0 + 1) * W + x0 + 1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
}
export function coverAt(isl, x, z) {
  const cx = Math.floor(x / isl.CELL), cz = Math.floor(z / isl.CELL);
  if (cx < 0 || cz < 0 || cx >= isl.W || cz >= isl.H) return COVER.SEA;
  return isl.cover[cz * isl.W + cx];
}
export function slopeAt(isl, x, z) {
  const e = 1;
  return Math.hypot(heightAt(isl, x + e, z) - heightAt(isl, x - e, z), heightAt(isl, x, z + e) - heightAt(isl, x, z - e)) / (2 * e);
}
// Seconds-per-metre multiplier for walking; Infinity where nobody can walk.
export function walkCost(isl, x, z) {
  const k = coverAt(isl, x, z);
  if (k === COVER.SEA || k === COVER.CLIFF || k === COVER.POND) return Infinity;
  if (slopeAt(isl, x, z) > 0.9) return Infinity;
  if (k === COVER.ROCKY) return 1 / 0.35;
  if (k === COVER.RIVER) return 1 / 0.4;
  if (k === COVER.FOREST) return 1 / 0.8;
  return 1;
}
