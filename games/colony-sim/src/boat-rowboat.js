/*
 * VENDORED from zmhstudio plugins/zmh-3d/boats/lib/rowboat.mjs at commit 5d604e4 (the zmh-3d boats kit, skill zmh-3d:boats).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import path differs from upstream (../../handtools/lib/mesh.mjs -> ./handtools-mesh.js). Copied by tools/vendor-boats.mjs.
 */
// rowboat.mjs - zmh-3d's rowboat: a 14 ft wooden rowboat (a skiff with a transom stern) and its pair
// of oars as triangle meshes at real size, with the seats, the oarlocks, the hull's lines and a frame
// that puts an oar between its lock and the rower's hand. Made for Colony Sim (ZackHelms.github.io),
// whose settlers and their gear come ashore in it (the CD, 2026-12-07), and rowed with zmh-anim's `row`
// move, whose numbers (ROW: the seat over the boards, the locks from the seat, a handle's grip from
// its lock) are this boat's `rowing` seen from the rower (tests/rowboat.test.mjs checks they agree).
//
// The boat's frame, metres: the origin on the centre line amidships at the waterline (the boat as it
// floats with a rower and a load), +x toward the bow, +y up, +z to starboard (z = cross(x, y)). The
// rower sits on the middle thwart facing the stern (-x), as a rower does.
// The oar's frame: the origin at the end of the handle, +y along the oar to the blade's tip, +x square
// to the blade's face, z = cross(x, y) across the blade.
//
// ROWBOAT: { title, length, beam, depth, mass, draft, stern, stem, floor, seats, rowing, oar, sources }
// hullAt(x) -> { half, keel, sheer }: the half-beam at the gunwale, the keel's underside and the
//   gunwale's top at station x (between ROWBOAT.stern and ROWBOAT.stem; 0 width at the stem).
// hullSection(x, t) -> [x, y, z]: the outside of the hull at station x, t from -1 (the port gunwale)
//   through 0 (the keel) to 1 (the starboard gunwale).
// boatMesh() / oarMesh(): the meshes (cached; read-only), { pos, nrm, mat, idx } as the hand tools'.
// oarFrame(lock, grip, up): the frame an oar is drawn in (placeTool from handtools.mjs places it) so
//   that it pivots at `lock` and its handle runs through `grip` (both in one space, up its up), its
//   blade square to the water. The grip is ROWBOAT.oar.grip from the handle's end.
// Deterministic; imports only the hand tools' mesh builder. MIT License, Copyright (c) 2026 Zack Helms.

import { newMesh, patch, loft, packMesh, v3 } from './handtools-mesh.js';

export const ROWBOAT_VERSION = 1;
export const BOAT_MATERIALS = Object.freeze([
  { name: 'hull paint', color: [0.84, 0.82, 0.76], spec: [18, 0.12] },
  { name: 'bottom paint', color: [0.42, 0.2, 0.15], spec: [10, 0.06] },
  { name: 'oak', color: [0.6, 0.44, 0.28], spec: [16, 0.12] },
  { name: 'pine boards', color: [0.72, 0.6, 0.42], spec: [8, 0.05] },
  { name: 'brass', color: [0.8, 0.63, 0.3], spec: [40, 0.6] },
  { name: 'ash', color: [0.8, 0.7, 0.52], spec: [12, 0.08] },
  { name: 'leather', color: [0.42, 0.27, 0.16], spec: [10, 0.1] },
  { name: 'green trim', color: [0.2, 0.36, 0.3], spec: [20, 0.15] },
].map((m) => Object.freeze(m)));
const M = Object.freeze(Object.fromEntries(BOAT_MATERIALS.map((m, i) => [m.name.replace(' ', '_'), i])));
export const BOAT_MATERIAL = M;

const STERN = -2.0, STEM = 2.27, WIDE = -0.3, HALF = 0.71;
const sq = (x) => x * x;
export function hullAt(x) {
  x = Math.min(STEM, Math.max(STERN, x));
  const half = x <= WIDE ? HALF - 0.21 * sq((WIDE - x) / (WIDE - STERN)) : HALF * (1 - Math.pow((x - WIDE) / (STEM - WIDE), 1.8));
  const sheer = 0.41 + 0.2 * sq(Math.max(0, (x - 0.3) / (STEM - 0.3))) + 0.05 * sq(Math.max(0, (-0.3 - x) / (-0.3 - STERN)));
  const keel = x > 0.9 ? -0.17 + 0.36 * sq((x - 0.9) / (STEM - 0.9)) : x < -1.2 ? -0.17 + 0.07 * sq((-1.2 - x) / (-1.2 - STERN)) : -0.17;
  return { half, keel, sheer };
}
// The section: a flat floor turning up through a round bilge to the gunwale, flaring a little.
export function hullSection(x, t) {
  const { half, keel, sheer } = hullAt(x), a = Math.abs(t) * Math.PI / 2;
  return [x, keel + (sheer - keel) * Math.pow(1 - Math.cos(a), 1.1), Math.sign(t) * half * Math.pow(Math.sin(a), 0.8)];
}
// The inside of the planking: where the hull is at height y at station x (the half-width there).
function halfAt(x, y) {
  let lo = 0, hi = 1;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (hullSection(x, m)[1] < y) lo = m; else hi = m; }
  return hullSection(x, (lo + hi) / 2)[2] - PLANK;
}
const PLANK = 0.014;
// The inside of the planking under a point: its height at station x, z out from the centre line.
function floorAt(x, z) {
  let lo = 0, hi = 1;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (hullSection(x, m)[2] < Math.abs(z)) lo = m; else hi = m; }
  return hullSection(x, (lo + hi) / 2)[1] + PLANK;
}

const FLOOR = -0.1, ROW_X = 0, ROW_TOP = FLOOR + 0.28;
export const ROWBOAT = Object.freeze({
  title: 'Rowboat, 14 ft', length: STEM - STERN, beam: 2 * HALF, depth: hullAt(0).sheer - hullAt(0).keel, mass: 95, draft: -hullAt(0).keel,
  stern: STERN, stem: STEM, floor: FLOOR,
  // the thwarts: x the middle, top the seat's height (the boat's frame)
  seats: Object.freeze({ stern: Object.freeze({ x: -1.6, top: FLOOR + 0.3 }), row: Object.freeze({ x: ROW_X, top: ROW_TOP }), bow: Object.freeze({ x: 1.16, top: FLOOR + 0.3 }) }),
  // the rower: the point of the thwart's top under the pelvis, facing -x; the oarlocks' pivots
  rowing: Object.freeze({ seat: Object.freeze([ROW_X, ROW_TOP, 0]), faces: -1,
    locks: Object.freeze({ port: Object.freeze([ROW_X - 0.3, ROW_TOP + 0.23, -0.7]), starboard: Object.freeze([ROW_X - 0.3, ROW_TOP + 0.23, 0.7]) }) }),
  oar: Object.freeze({ length: 2.3, inboard: 0.64, grip: 0.06, blade: Object.freeze([1.75, 2.3]) }),
  sources: Object.freeze(['Small wooden rowboats and skiffs: 12-16 ft, beam 4-5 ft, 60-120 kg; oarlocks 9-12 in aft of the rowing thwart and about 9 in above it, the span between them about twice the oar\'s inboard length; oars 7-7.5 ft for a 4.5 ft span, inboard about 0.28 of the length (rowing guides: Chapelle, Boat Building; Gardner, The Dory Book; Shaw and Tenney oar length tables)']),
});

/* ============================== THE MESHES ============================== */

// A box with flat faces, its corners x0..x1, y0..y1, z0..z1.
function box(m, x0, x1, y0, y1, z0, z1, mat) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const F = [
    [[x1, y0, z0], [x1, y1, z0], [x1, y0, z1], [x1, y1, z1]], [[x0, y0, z0], [x0, y1, z0], [x0, y0, z1], [x0, y1, z1]],
    [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [x1, y1, z1]], [[x0, y0, z0], [x1, y0, z0], [x0, y0, z1], [x1, y0, z1]],
    [[x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]], [[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0]],
  ];
  for (const q of F) patch(m, 2, 2, (i, j) => q[i * 2 + j], mat, () => c);
}

function buildBoat() {
  const m = newMesh(), NU = 56, NV = 29;
  const X = (i) => STERN + (STEM - 0.012 - STERN) * (i / (NU - 1));   // short of the stem's zero width: no triangle without area
  const T = (j) => -1 + 2 * (j / (NV - 1));
  // the planking, outside and in (the inside PLANK in from the outside, toward the boat's middle),
  // painted below the waterline on the outside
  const inner = (x, t) => { const p = hullSection(x, t), c = [x, hullAt(x).sheer, 0], d = v3.norm(v3.sub(c, p)); return v3.madd(p, d, PLANK); };
  // one smooth patch each (rows across the hull, columns along it), the outside painted below the
  // waterline amidships (|t| under tw) and the colour band carried fore and aft at that t
  let tw = 0; while (hullSection(0, tw)[1] < 0.03) tw += 0.005;
  const bottom = (i) => (Math.abs((T(i) + T(i + 1)) / 2) < tw ? M.bottom_paint : M.hull_paint);
  patch(m, NV, NU, (i, j) => hullSection(X(j), T(i)), bottom, (i, j) => [X(j), 0.25, 0]);
  patch(m, NV, NU, (i, j) => inner(X(j), T(i)), M.hull_paint, (i, j) => [X(j), -2, 0]);
  // the transom: a board across the stern, outside and in
  // (filled from its outline to a line down its middle, so no triangle closes on a single point)
  const hs = hullAt(STERN), tr = (j) => hullSection(STERN, T(j));
  const tc = (j) => [STERN, hs.sheer - (hs.sheer - hs.keel) * 0.5 * (1 - Math.abs(T(j))), 0], my = (hs.keel + hs.sheer) / 2;
  patch(m, 2, NV, (i, j) => (i ? tc(j) : tr(j)), M.hull_paint, () => [STERN + 0.5, my, 0]);
  patch(m, 2, NV, (i, j) => v3.add(i ? tc(j) : tr(j), [0.03, 0, 0]), M.hull_paint, () => [STERN - 0.5, my, 0]);
  // the gunwales: a rounded rail along each sheer, a trim strip under it
  for (const sg of [-1, 1]) {
    const rings = [];
    for (let i = 0; i < NU; i++) { const p = hullSection(Math.min(X(i), STEM - 0.03), sg); rings.push({ c: v3.add(p, [0, 0.008, -sg * 0.006]), X: [0, 1, 0], Y: [0, 0, 1], a: 0.024, b: 0.028, e: 3 }); }
    loft(m, rings, 10, M.oak);
    const strip = [];
    for (let i = 0; i < NU; i++) { const p = hullSection(Math.min(X(i), STEM - 0.03), sg * 0.97); strip.push({ c: v3.add(p, [0, 0, sg * 0.004]), X: [0, 1, 0], Y: [0, 0, 1], a: 0.02, b: 0.008, e: 3 }); }
    loft(m, strip, 8, M.green_trim);
  }
  // the stem: an oak post up the bow
  box(m, STEM - 0.05, STEM + 0.02, hullAt(STEM).keel - 0.02, hullAt(STEM).sheer + 0.04, -0.03, 0.03, M.oak);
  // the floorboards, between the stern sheets and the bow thwart
  const fx0 = -1.45, fx1 = 1.0, fw = Math.min(halfAt(fx0, FLOOR), halfAt(fx1, FLOOR)) - 0.02;
  for (let k = -3; k <= 3; k++) { const z = k * fw / 3.5; box(m, fx0, fx1, FLOOR - 0.02, FLOOR, z - fw / 7.6, z + fw / 7.6, M.pine_boards); }
  // the thwarts, end to end across the hull at their height, each on a pair of knees
  for (const s of Object.values(ROWBOAT.seats)) {
    const w = s.x < -1 ? 0.3 : 0.22, half = halfAt(s.x, s.top - 0.03);
    box(m, s.x - w / 2, s.x + w / 2, s.top - 0.03, s.top, -half, half, M.oak);
    for (const sg of [-1, 1]) { const z = sg * (half - 0.1); box(m, s.x - 0.03, s.x + 0.03, Math.max(FLOOR, floorAt(s.x, Math.abs(z) + 0.02)), s.top - 0.03, z - 0.02, z + 0.02, M.oak); }
  }
  // the oarlocks: a brass socket on the rail and a horned fork the oar turns in
  for (const L of Object.values(ROWBOAT.rowing.locks)) {
    const [x, y, z] = L;
    box(m, x - 0.025, x + 0.025, y - 0.045, y - 0.015, z - 0.025, z + 0.025, M.brass);
    box(m, x - 0.035, x - 0.022, y - 0.015, y + 0.045, z - 0.008, z + 0.008, M.brass);
    box(m, x + 0.022, x + 0.035, y - 0.015, y + 0.045, z - 0.008, z + 0.008, M.brass);
    box(m, x - 0.035, x + 0.035, y - 0.03, y - 0.015, z - 0.008, z + 0.008, M.brass);
  }
  return m;
}

function buildOar() {
  const m = newMesh(), O = ROWBOAT.oar, seg = 12;
  const ring = (y, r, rb = r) => ({ c: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: r, b: rb });
  // the handle, the loom with a leather collar where it sits in the lock, the throat
  loft(m, [ring(0, 0.0001), ring(0.004, 0.012), ring(0.012, 0.016), ring(0.13, 0.016)], seg, M.ash);
  loft(m, [ring(0.13, 0.016), ring(0.16, 0.021), ring(O.inboard - 0.08, 0.022)], seg, M.ash);
  loft(m, [ring(O.inboard - 0.08, 0.025), ring(O.inboard + 0.08, 0.025)], seg, M.leather);
  loft(m, [ring(O.inboard + 0.08, 0.022), ring(O.blade[0] - 0.1, 0.02), ring(O.blade[0], 0.016, 0.03)], seg, M.ash);
  // the blade: flat, widening to 15 cm and rounded at the tip, thinning to its edges
  const B0 = O.blade[0], B1 = O.blade[1], NB = 12, NW = 7;
  const W = (u) => 0.03 + 0.045 * Math.sin(Math.min(1, u / 0.35) * Math.PI / 2) - 0.03 * Math.max(0, (u - 0.85) / 0.15) ** 2;
  const P = (sg) => (i, j) => { const u = i / (NB - 1), w = (j / (NW - 1)) * 2 - 1, y = B0 + (B1 - B0) * u; return [sg * 0.007 * (1 - w * w * 0.7), y, w * W(u)]; };
  patch(m, NB, NW, P(1), M.ash, () => [-1, (B0 + B1) / 2, 0]);
  patch(m, NB, NW, P(-1), M.ash, () => [1, (B0 + B1) / 2, 0]);
  patch(m, 2, NW, (i, j) => P(i ? -1 : 1)(NB - 1, j), M.ash, () => [0, B0, 0]);
  return m;
}

const cache = new Map();
export function boatMesh() { if (!cache.has('boat')) cache.set('boat', Object.freeze(packMesh(buildBoat()))); return cache.get('boat'); }
export function oarMesh() { if (!cache.has('oar')) cache.set('oar', Object.freeze(packMesh(buildOar()))); return cache.get('oar'); }

// The frame an oar is drawn in: pivoting at `lock`, its handle through `grip` (O.grip from its end),
// its blade's face square to the water (x horizontal, across the oar).
export function oarFrame(lock, grip, up = [0, 1, 0]) {
  const y = v3.norm(v3.sub(lock, grip)), o = v3.madd(grip, y, -ROWBOAT.oar.grip);
  let x = v3.cross(up, y); if (Math.hypot(...x) < 1e-6) x = [1, 0, 0];
  x = v3.norm(x);
  return { o, x, y, z: v3.cross(x, y) };
}
