// steps.js - the steps the settlers build up the scarp (the CD, 2026-12-07: "Both": the scarp
// staircase first, a goals-board job, climbed with zmh-anim's stairs and used by the router when it
// is quicker; the shore steps were dropped the same day). Colony Sim's glue: where the flight goes on this island, the
// treads it is made of, and the two ways it adds to the walking map. The climbing is zmh-anim's
// (`stairs` and `stairs-down`, made for the flight that is there: moves version 5).
//
// Where (assumed, not decided): the scarp is 20-26 m of near-vertical rock (2 m cells), so a flight
// laid straight up it would stand 9-13 m off the face. The flight runs across the face instead, near
// the falls: a straight line in plan along which the ground climbs, its treads 0.28 m deep, each a step
// of 0.12-0.18 m or a landing where the ground runs level, as low as it can be and never below the
// ground under the walker (the treads are built out from the face, each a block of the scarp's own
// rock from its top down to the ground). Of the lines across the face within 90 m of the falls, the
// one with the least fill (how far a tread stands over the ground beside it), a little for length and
// distance from the pond, that saves a walk at least three times its own length.
import { heightAt, coverAt, walkCost, COVER } from './island-terrain.js';
import { findPath, nearestPassable, WALK } from './nav.js';
import { passPlace, PASS_EFFORT } from './anim-moves.js';

export const STAIR = Object.freeze({ tread: 0.28, rise: [0.12, 0.18], width: 1.2, clear: 0.45 });
const REAL_S = 48;   // game seconds per real second at 1x (sim.js)

const ok = (isl, x, z) => Number.isFinite(walkCost(isl, x, z));
const wet = (isl, x, z) => { const k = coverAt(isl, x, z); return k === COVER.POND || k === COVER.RIVER || k === COVER.SEA; };

// A line through (cx, cz) along (ux, uz): the profile a flight would take across the scarp there, or
// null. Samples a tread apart; fb the highest ground across the walker's width, fl the lowest across
// the flight's; s the lowest profile over fb that climbs at most a step a tread and never comes down.
function profile(isl, cx, cz, ux, uz, half = 70) {
  const T = STAIR.tread, G = STAIR.rise[1], nx = -uz, nz = ux, n = Math.round(2 * half / T);
  const P = [], fb = [], fl = [], walk = [], water = [];
  for (let i = 0; i <= n; i++) {
    const d = -half + i * T, x = cx + ux * d, z = cz + uz * d;
    water.push(wet(isl, x, z));
    let hi = -1e9, lo = 1e9;
    for (const o of [-STAIR.clear, 0, STAIR.clear]) hi = Math.max(hi, heightAt(isl, x + nx * o, z + nz * o));
    for (const o of [-STAIR.width / 2, STAIR.width / 2]) lo = Math.min(lo, heightAt(isl, x + nx * o, z + nz * o));
    fb.push(hi); fl.push(lo); walk.push(ok(isl, x, z)); P.push({ x, z });
  }
  const B = fb.slice(); for (let i = n - 1; i >= 0; i--) B[i] = Math.max(fb[i], B[i + 1] - G);
  // the run of face the line was drawn through (its middle), the foot below it where the climbing
  // envelope meets the ground, and the top where the profile from the foot meets it again (within a
  // step: the brim's walkable ground can lie a little under the rock beside it)
  const mid = n >> 1; if (walk[mid]) return null;
  let c0 = mid, c1 = mid; while (c0 > 0 && !walk[c0 - 1]) c0--; while (c1 < n && !walk[c1 + 1]) c1++;
  let a = c0; while (a > 0 && B[a] - fb[a] > 0.02) a--;
  const s = []; let rm = -1e9; for (let i = 0; i <= n; i++) { if (i >= a) rm = Math.max(rm, fb[i]); s.push(i < a ? fb[i] : Math.max(rm, B[i])); }
  let b = c1; while (b < n && (s[b] - fb[b] > STAIR.rise[0] || !walk[b])) b++;
  if (a <= 0 || b >= n || !walk[a]) return null;
  for (let i = Math.max(0, a - 4); i <= Math.min(n, b + 4); i++) if (water[i]) return null;   // no water on or by the flight
  let fill = 0; for (let i = a; i <= b; i++) fill = Math.max(fill, s[i] - fl[i]);
  return { P, s, a, b, fill, len: (b - a) * T, rise: s[b] - s[a] };
}

// The flight on a profile: riser 0 where the ground is left, a rise per tread (0 a landing), and the
// top floor where the ground is met again. Null if the top does not meet the ground.
function flightOn(isl, L, ux, uz) {
  const { s, P } = L, T = STAIR.tread, [lo, hi] = STAIR.rise;
  let a = L.a;
  const rises = [];
  let c = s[a];
  for (let i = a; i < L.b; i++) {
    const need = Math.max(s[i], s[i + 1]) - c, r = need <= 0.003 ? 0 : Math.min(hi, Math.max(lo, need));
    rises.push(r); c += r;
  }
  while (rises.length && rises[0] === 0) { rises.shift(); a++; }
  while (rises.length && rises[rises.length - 1] === 0) rises.pop();
  if (rises.length < 8) return null;
  const foot = P[a], y = s[a], top = y + rises.reduce((u, r) => u + r, 0);
  // the top floor goes on onto the ground ahead, within a stride of the top tread
  const ahead = { x: foot.x + ux * (rises.length + 1) * T, z: foot.z + uz * (rises.length + 1) * T };
  const g = heightAt(isl, ahead.x, ahead.z);
  if (!ok(isl, ahead.x, ahead.z) || g > top + 0.05 || g < top - 0.3) return null;
  if (Math.abs(heightAt(isl, foot.x - ux, foot.z - uz) - y) > 0.3) return null;
  return { x: foot.x, z: foot.z, y, yaw: Math.atan2(uz, ux), rises: rises.map((r) => Math.round(r * 1e4) / 1e4), tread: T, top };
}

// How far a point is from the falls' sheet of water (the line from its top to its foot, in plan): the
// flight keeps FALLS_CLEAR from it, so no tread is drawn behind the water
const FALLS_CLEAR = 8;
function fallsGap(falls, p) {
  const ax = falls.top.x, az = falls.top.z, bx = falls.bottom.x - ax, bz = falls.bottom.z - az, L2 = bx * bx + bz * bz || 1;
  const k = Math.max(0, Math.min(1, ((p.x - ax) * bx + (p.z - az) * bz) / L2));
  return Math.hypot(p.x - ax - bx * k, p.z - az - bz * k);
}
// The flight up the scarp on this island (null if there is none), searched once per island.
const FOUND = new WeakMap();
export function scarpStairs(isl, nav) {
  if (FOUND.has(isl)) return FOUND.get(isl);
  const { falls, pond } = isl, fx = falls.top.x, fz = falls.top.z, cands = [], rise = Math.max(8, 0.8 * (falls.top.y - falls.bottom.y));
  for (let r = 16; r <= 90; r += 3) for (let k = 0; k < 64; k++) {
    const ang = k / 64 * 2 * Math.PI, px = fx + Math.cos(ang) * r, pz = fz + Math.sin(ang) * r;
    if (ok(isl, px, pz)) continue;   // a point on the face
    const gx = heightAt(isl, px + 1, pz) - heightAt(isl, px - 1, pz), gz = heightAt(isl, px, pz + 1) - heightAt(isl, px, pz - 1);
    if (Math.hypot(gx, gz) < 1) continue;
    const ga = Math.atan2(gz, gx);
    for (let off = 30; off <= 88; off += 4) for (const sg of [-1, 1]) {
      const a = ga + sg * off * Math.PI / 180, ux = Math.cos(a), uz = Math.sin(a), L = profile(isl, px, pz, ux, uz);
      if (!L || L.rise < rise) continue;
      const F = flightOn(isl, L, ux, uz);
      if (!F || F.rises.length > 400 || stairTreads(F).some((t) => fallsGap(falls, t) < FALLS_CLEAR)) continue;
      cands.push({ F, score: L.fill + 0.04 * L.len + 0.01 * Math.hypot(F.x - pond.x, F.z - pond.z) });
    }
  }
  cands.sort((p, q) => p.score - q.score);
  let found = null;
  for (const { F } of cands.slice(0, 40)) {
    const [up] = stairLinks(F);
    const foot = up.from, top = up.to;
    const near = (p) => { const q = nearestPassable(nav, p); return q && Math.hypot(q.x - p.x, q.z - p.z) <= 8 ? q : null; };
    const a = near(foot), b = near(top);
    if (!a || !b) continue;
    const path = findPath(nav, a, b);
    if (!path) continue;
    let walked = 0, p0 = a; for (const p of path) { walked += Math.hypot(p.x - p0.x, p.z - p0.z); p0 = p; }
    if (walked >= 3 * F.rises.length * F.tread) { found = F; break; }
  }
  FOUND.set(isl, found);
  return found;
}

// The treads of a flight as blocks: { x, z (centre), along (its middle's distance from riser 0), top
// (the tread's height) } per tread, the last the top tread.
export function stairTreads(F) {
  const ux = Math.cos(F.yaw), uz = Math.sin(F.yaw), out = [];
  let y = F.y;
  F.rises.forEach((r, i) => { y += r; const d = (i + 0.5) * F.tread; out.push({ x: F.x + ux * d, z: F.z + uz * d, along: d, top: y }); });
  return out;
}

// The two ways the flight adds to the walking map, at scale 1: up (from the stairs pass's start
// before riser 0 to its end on the top) and down (the stairs-down's start on the top to its end before
// riser 0), each costing its pass's time and effort in walking metres (nav.js: a metre at cost 1).
export function stairLinks(F, id = 0) {
  const at = { x: F.x, y: F.y, z: F.z }, flight = { rises: F.rises, tread: F.tread }, m = WALK * REAL_S;
  return ['stairs', 'stairs-down'].map((name, k) => {
    const P = passPlace(name, at, F.yaw, 1, flight);
    return { id: id * 2 + k, site: id, name, from: { x: P.start.x, z: P.start.z }, to: { x: P.end.x, z: P.end.z }, g: (P.period + PASS_EFFORT[name]) * m };
  });
}
