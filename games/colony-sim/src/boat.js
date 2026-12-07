// boat.js - every trip to the island in one rowboat (the CD, 2026-12-07: "a row boat that brings them
// (any settlers and their equipment) in from ocean to base camp landing area ... There can be one person
// always on the boat rowing, and that person can take the boat away when they are done unloading";
// asked, "One rowboat, every trip": the founders on day 1, the call's newcomers and every later
// delivery). zmh-3d's rowboat (boat-rowboat.js) and zmh-anim's `row` and `sit-boat` (anim-moves.js),
// placed in the island's world: where the boat comes in and beaches, where each seat is, the boat's
// floor for a walker, and the frames the rower, the passengers and the oars are drawn in. DOM-free:
// the sim (sim.js) runs a trip with these, the page (main.js, render.js) draws it.
//
// A boat pose is { x, z, yaw }: the boat's origin (amidships on the centre line) and the way its bow
// points (yaw as a settler's: forward is (cos yaw, sin yaw), right is (-sin yaw, cos yaw)), which is
// the boat kit's frame (+x the bow, +z starboard) laid on the world.

import { heightAt } from './island-terrain.js';
import { ROWBOAT, hullAt } from './boat-rowboat.js';
import { ROW, rowHands } from './anim-moves.js';

// Assumed, not decided (the CD asked for the boat, not its numbers).
export const BOAT = Object.freeze({
  lift: 0.16,          // the boat's waterline over the sea's: it rides light, so the floorboards stay
                       // over the water's waves (+-5 cm) and no water is drawn inside it
  pace: 1.3 / 48,      // metres a game second: 1.3 m/s at 1x, a steady pull
  far: 70,             // a trip starts and ends this far out to sea from where it beaches
  back: 8,             // backed off the beach stern first before turning round
  turn: 150,           // game seconds to turn round
  stroke: 2.4,         // metres the boat runs a stroke (2.6 s a stroke at 1.3 m/s, about 23 a minute)
  walk: (1 / 30) * 0.6,  // a passenger going up the boat and over the bow: 0.6 of a walk, metres a game second
  gap: 30,             // game seconds between one passenger standing up and the next
  wait: 60,            // game seconds the rower waits after the last of it is ashore
});

// The passengers' places (the boat's frame): two on the bow thwart facing aft, two on the stern sheets
// facing forward, all looking at the rower; the rower on the rowing thwart facing the stern. A seat's
// move stands on the floor `ROW.seat` under the seat's top (zmh-anim's sit-boat sits that high).
const S = ROWBOAT.seats;
export const SEATS = Object.freeze([
  { x: S.bow.x, z: -0.21, top: S.bow.top, face: -1 }, { x: S.bow.x, z: 0.21, top: S.bow.top, face: -1 },
  { x: S.stern.x, z: -0.25, top: S.stern.top, face: 1 }, { x: S.stern.x, z: 0.25, top: S.stern.top, face: 1 },
].map((q) => Object.freeze(q)));
export const ROWER_SEAT = Object.freeze({ x: S.row.x, z: 0, top: S.row.top, face: -1 });
// The crate: on the floor forward of the bow thwart, where the bow narrows (boat frame, centre and
// half sizes), and where it is set down ashore (beside the stem, on the sand).
export const CRATE = Object.freeze({ x: 1.66, y: 0.12, half: [0.2, 0.14, 0.17], ashore: [[3.3, 0.9], [3.3, -0.9], [3.9, 0]] });

// Boat frame -> world, for a pose P and a rise y0 (the bob of the water under it; the sim has none).
export function toWorld(P, bx, by, bz, y0 = 0) {
  const c = Math.cos(P.yaw), s = Math.sin(P.yaw);
  return [P.x + c * bx - s * bz, BOAT.lift + by + y0, P.z + s * bx + c * bz];
}
export function toBoat(P, x, z) {
  const c = Math.cos(P.yaw), s = Math.sin(P.yaw), dx = x - P.x, dz = z - P.z;
  return [c * dx + s * dz, -s * dx + c * dz];
}

// Where trips go: seaward along the beach (the island kit's version 3) or, on an island made before
// the beach, straight out from the landing away from the camp. The boat beaches where its keel comes
// within 2 cm of the ground with the bow at the shore (the keel sampled every 10 cm, its line rising
// to the stem), searched in from 60 m out a quarter metre at a time: the beach on a new island, the
// foot of the old landing's 1.8 m bank on an old one.
export function boatPath(isl, lay) {
  const dir = isl.beach ? { x: isl.beach.dir.x, z: isl.beach.dir.z } : { x: -lay.fwd.x, z: -lay.fwd.z };
  const L = isl.beach || isl.landing, yaw = Math.atan2(-dir.z, -dir.x);
  const clear = (u) => {
    let c = Infinity;
    for (let bx = ROWBOAT.stern; bx <= ROWBOAT.stem; bx += 0.1) c = Math.min(c, hullAt(bx).keel + BOAT.lift - heightAt(isl, L.x + dir.x * (u - bx), L.z + dir.z * (u - bx)));
    return c;
  };
  let u = 60; while (u > -20 && clear(u - 0.25) >= 0.02) u -= 0.25;
  return { dir, yaw, u, beached: { x: L.x + dir.x * u, z: L.z + dir.z * u, yaw } };
}

// The boat's pose on a trip (sim.boat: its leg and how far along it), from the path.
export function boatPose(B, path) {
  const p = path.beached, d = path.dir, at = (u, yaw) => ({ x: p.x + d.x * u, z: p.z + d.z * u, yaw });
  switch (B.leg) {
    case 'in': return at(BOAT.far - B.d, path.yaw);
    case 'back': return at(B.d, path.yaw);
    case 'turn': return at(BOAT.back, path.yaw + Math.PI * Math.min(1, B.d / BOAT.turn));
    case 'out': return at(BOAT.back + B.d, path.yaw + Math.PI);
    default: return at(0, path.yaw);   // 'ashore'
  }
}
// Is the boat pulling (its rower at the oars) on this leg?
export const rowing = (B) => B.leg !== 'ashore';

// A passenger's way out: up the boat on their own side (past the rower, wide of the oars) and over
// the bow onto the sand (boat frame points; the last is ashore, 0.6 m past the stem).
export function wayOut(seat) {
  const q = SEATS[seat], out = [[ROWBOAT.stem + 0.6, 0]];
  if (q.x < 0) return [[q.x + 0.35, q.z * 1.6], [0.7, q.z * 1.6], [1.8, 0], ...out];
  return [[q.x + 0.4, q.z], [1.8, 0], ...out];
}
export function wayLength(W, from) {
  let n = 0, p = from;
  for (const q of W) { n += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
  return n;
}
// The point `m` metres along a way from `from` (boat frame).
export function along(W, from, m) {
  let p = from;
  for (const q of W) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (m <= L) { const k = L ? m / L : 0; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; } m -= L; p = q; }
  return p;
}

// What a walker stands on inside the hull (trees.js surfaceAt asks, while a boat is in): the
// floorboards, the thwarts where they cross, and the stem's top over the bow (stepped up onto and
// off, like a log lying on the ground); null outside the hull.
export function deckAt(P, x, z) {
  const [bx, bz] = toBoat(P, x, z);
  if (bx < ROWBOAT.stern || bx > ROWBOAT.stem) return null;
  const h = hullAt(bx); if (Math.abs(bz) > h.half - 0.04) return null;
  if (bx > 1.85) return BOAT.lift + h.sheer;
  for (const k in S) if (Math.abs(bx - S[k].x) < 0.12) return BOAT.lift + S[k].top;
  return BOAT.lift + Math.max(ROWBOAT.floor, h.keel + 0.04);
}

// The frame a seated move is drawn in: its origin on the floor under the seat (the seat's top less
// ROW.seat) and its facing (the move faces +x). `P` the pose, y0 the water's rise.
export function seatFrame(P, q, y0 = 0) {
  const o = toWorld(P, q.x, q.top - ROW.seat, q.z, y0);
  return { o, yaw: q.face > 0 ? P.yaw : P.yaw + Math.PI };
}
// The oars: in the rower's hands at stroke phase `ph` (zmh-anim's rowHands, turned into the boat:
// the rower faces the stern, so the left hand works the starboard oar), or shipped, lying along the
// gunwales with the blades aft, while the boat is beached.
export function oarGrips(P, ph, s, y0 = 0) {
  const R = ROWBOAT.rowing, out = [];
  for (const [side, L] of [['L', R.locks.starboard], ['R', R.locks.port]]) {
    let g;
    if (ph == null) g = [L[0] + ROW.r, L[1] - 0.06, L[2] * 0.8];
    else { const h = rowHands(ph, s)[side]; g = [R.seat[0] - h.x, R.seat[1] + (h.y - ROW.seat), -h.z]; }
    out.push({ lock: toWorld(P, L[0], L[1], L[2], y0), grip: toWorld(P, g[0], g[1], g[2], y0) });
  }
  return out;
}
// The water's rise at (x, z), time t (seconds): the island kit's water shader moves its open sea by
// this, so a boat afloat rides it.
export const swell = (x, z, t) => 0.05 * Math.sin(x * 0.11 + t * 0.9) * Math.cos(z * 0.13 + t * 0.7);
