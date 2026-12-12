// pier.js - the pier the settlers build off the landing beach in phase 2 (the CD's phase 2 brief,
// 2026-12-07: "a simple pier with a ladder", of logs, planks and rope, "for spear fishing in deeper
// water"). Colony Sim's glue: where the pier goes on this island, the parts it is made of in the order
// they go up, where a builder stands for each, and the deck a settler walks on once the planks are
// down. The climbing is zmh-anim's (ladder-up and ladder-down, made for the ladder that is there:
// moves version 8); the driving, sawing and planing its tool use (drive, rip and plane: version 3).
//
// Where and how (assumed, not decided): straight out to sea, parallel to the camp's own line down to
// the beach, PIER.side metres to one side of it (clear of the rowboat's lane), from where the sand is
// low enough for the deck to stand over it to where the sea floor is PIER.depth deep, in bays of
// 2.4 m (an 8 ft stringer each). Each row of the bents is two medium posts driven PIER.sink into the
// floor with the sledgehammer and a small log across their tops, lashed to each with rope; the row on
// the sand is that log alone, laid as a sill. Two medium stringers along each bay, and across them
// planks (materials.js PLANK, ripped and planed at the tool bench), a hand's width apart. A ladder off
// the seaward end: two small logs for rails, bored with the brace for rungs of stick, hung from the
// deck's end (their feet just under the lowest rung, clear of the sea floor) and running LADDER.rail
// past the deck for the hands; an 8 ft log is the longest there is, so a ladder too tall for one is
// no place for a pier. Its deck PIER.top over the sea, the height zmh-anim's fish-deck act is made
// for, so a settler can gig from its end.
// The work goes posts first (wading), then the sill and caps, the lashings and the stringers (still
// wading, under where the deck will be), then the planks from the beach outward, standing on the
// deck already laid, and the ladder last, from the end.
import { heightAt } from './island-terrain.js';
import { builder, STRUCTURES } from './structures.js';
import { FT, logLen, logR, PLANK } from './materials.js';
import { LADDER, LADDER_FIT, rungsOf } from './anim-moves.js';

export const PIER = Object.freeze({ top: 0.45, half: 0.55, bay: 2.4, depth: 1.0, sink: 0.45, maxBays: 8, pitch: 0.3, side: [9, -9, 13, -13, 17, -17, 22, -22] });
const PI = Math.PI;
const STRINGER = 'M8', CAP = 'S4', RUNG = 'K2';
// the heights of the deck's layers over the sea (y = 0): planks on stringers on caps on posts
const PLANK_Y = PIER.top - PLANK.thickness / 2, STR_Y = PIER.top - PLANK.thickness - logR(STRINGER);
const CAP_Y = STR_Y - logR(STRINGER) - logR(CAP), POST_TOP = CAP_Y - logR(CAP);
const RAIL_UP = LADDER.rail, LADDER_OFF = LADDER.off, LADDER_W = LADDER.width;
// a rail's length: from RAIL_FOOT under the lowest rung to RAIL_UP over the deck
const RAIL_FOOT = 0.1, railLen = (h) => h - rungsOf({ h, rung: LADDER.rung })[0] + RAIL_FOOT + RAIL_UP;
const ftFor = (len) => Math.min(8, Math.max(1, Math.ceil(len / FT - 1e-9)));

// Where the pier goes on this island, or null: { x, z (the root, where the deck meets the sand), h0
// (the ground there), ux, uz (out to sea), rx, rz (the camp's right), n (bays), floors [the lowest
// floor under each row], ladder { x, z, floor, h } }. lay: sim.js layoutOf.
export function pierPlan(isl, lay) {
  const f = lay.fwd, rt = lay.right, b = lay.bath;
  for (const side of PIER.side) {
    const o = { x: b.x + rt.x * side, z: b.z + rt.z * side };
    const at = (s, a = 0) => ({ x: o.x - f.x * s + rt.x * a, z: o.z - f.z * s + rt.z * a });
    const hi = (s) => Math.max(heightAt(isl, at(s, -PIER.half).x, at(s, -PIER.half).z), heightAt(isl, at(s, PIER.half).x, at(s, PIER.half).z));
    const lo = (s) => Math.min(heightAt(isl, at(s, -PIER.half).x, at(s, -PIER.half).z), heightAt(isl, at(s, PIER.half).x, at(s, PIER.half).z));
    // the root: the first place, coming down the beach, where the sill can lie under the stringers
    let s0 = null;
    for (let s = -25; s <= 40; s += 0.1) if (hi(s) <= POST_TOP) { s0 = s; break; }
    if (s0 == null || hi(s0 - 3) < POST_TOP - 0.05) continue;   // no beach to walk onto it from
    let n = 0;
    for (let i = 1; i <= PIER.maxBays; i++) { if (lo(s0 + i * PIER.bay) <= -PIER.depth) { n = i; break; } }
    if (!n) continue;
    // the floor never comes back up over the deck's underside along the way
    let ok = true;
    for (let s = s0 + 0.5; s <= s0 + n * PIER.bay; s += 0.5) if (hi(s) > POST_TOP - 0.05) { ok = false; break; }
    if (!ok) continue;
    const floors = []; for (let i = 0; i <= n; i++) floors.push(lo(s0 + i * PIER.bay));
    // the ladder: off the seaward end, its rails LADDER_OFF out from the deck's edge
    const sl = s0 + n * PIER.bay + logR('M8') + LADDER_OFF, lp = at(sl), floor = heightAt(isl, lp.x, lp.z);
    const h = PIER.top - floor;
    if (h < LADDER_FIT[0] || h > LADDER_FIT[1] || railLen(h) > logLen('S8')) continue;
    const root = at(s0);
    return { x: root.x, z: root.z, h0: heightAt(isl, root.x, root.z), ux: -f.x, uz: -f.z, rx: rt.x, rz: rt.z, n, floors, ladder: { x: lp.x, z: lp.z, floor, h, edge: n * PIER.bay + logR('M8') } };
  }
  return null;
}

// The parts of a pier, in the order they go up, in its site's frame (structures.js: x to the camp's
// right, z inland, y over the ground at the root): logs, lashings and planks, each tagged with its
// job (`job`: post, sill, cap, lash, stringer, plank, rail, rung) and `s`, how far out along the pier
// it is (metres from the root). Made once a plan and kept (pierParts).
const CACHE = new WeakMap();
export function pierParts(P) {
  let out = CACHE.get(P); if (out) return out;
  const B = builder(), y = (v) => v - P.h0, z = (s) => -s, tag = (job, s) => { const p = B.parts[B.parts.length - 1]; p.job = job; p.s = s; return B.parts.length - 1; };
  const posts = [];
  // the bents: two posts a row, driven, their tops at POST_TOP
  for (let i = 1; i <= P.n; i++) {
    const s = i * PIER.bay, len = POST_TOP - P.floors[i] + PIER.sink, k = 'M' + ftFor(len), L = logLen(k);
    posts[i] = [];
    for (const x of [-PIER.half, PIER.half]) { B.parts.push({ k, x, y: y(POST_TOP - L / 2), z: z(s), yaw: 0, tilt: PI / 2 }); posts[i].push(tag('post', s)); }
  }
  // the sill on the sand and a cap across each row of posts
  const caps = [];
  for (let i = 0; i <= P.n; i++) { B.lie(CAP, 0, y(CAP_Y), z(i * PIER.bay)); caps[i] = tag(i ? 'cap' : 'sill', i * PIER.bay); }
  // each post lashed to its cap
  for (let i = 1; i <= P.n; i++) for (const j of posts[i]) { B.lash(j, caps[i]); tag('lash', i * PIER.bay); }
  // stringers along each bay
  for (let i = 1; i <= P.n; i++) for (const x of [-0.42, 0.42]) { B.lie(STRINGER, x, y(STR_Y), z((i - 0.5) * PIER.bay), PI / 2); tag('stringer', (i - 0.5) * PIER.bay); }
  // planks across, from the root out
  const m = Math.floor((P.n * PIER.bay + logR('M8')) / PIER.pitch);
  for (let j = 0; j < m; j++) { const s = (j + 0.5) * PIER.pitch; B.parts.push({ k: 'plank', x: 0, y: y(PLANK_Y), z: z(s), yaw: 0, tilt: 0 }); tag('plank', s); }
  // the ladder: two rails from the floor to RAIL_UP over the deck, and rungs between them
  const L = P.ladder, sl = L.edge + LADDER_OFF, rk = 'S' + ftFor(railLen(L.h)), RL = logLen(rk);
  for (const x of [-LADDER_W / 2, LADDER_W / 2]) { B.parts.push({ k: rk, x, y: y(PIER.top + RAIL_UP - RL / 2), z: z(sl), yaw: 0, tilt: PI / 2 }); tag('rail', sl); }
  for (const r of rungsOf({ h: L.h, rung: LADDER.rung })) { B.lie(RUNG, 0, y(L.floor + r), z(sl)); tag('rung', sl); }
  out = B.parts;
  CACHE.set(P, out);
  return out;
}
// A site's parts in the order they go up (a building's from structures.js, a pier's made for its
// beach; none for the steps, which are their own), and how many of them stand: a building being taken down (W3d:
// x.down, its hours' progress) loses them from the last up, and one taken down (x.gone) shows none
export const partsOf = (x) => (x.type === 'pier' ? (x.pier ? pierParts(x.pier) : []) : STRUCTURES[x.type] || []);
export const shownOf = (x) => {
  const n = partsOf(x).length;
  if (x.gone) return 0;
  if (x.down) return n - Math.floor(n * Math.min(1, Math.max(0, x.down.prog / x.down.hours)) + 1e-9);
  return x.done ? n : Math.floor(n * Math.min(1, Math.max(0, x.prog / x.hours)) + 1e-9);
};
// What a pier costs: its parts counted by key
export function pierCost(P) { const m = {}; for (const p of pierParts(P)) if (p.k) m[p.k] = (m[p.k] || 0) + 1; return m; }

// A point s along the pier and a across it (right of the way out), in the world
export const pierAt = (P, s, a = 0) => ({ x: P.x + P.ux * s + P.rx * a, z: P.z + P.uz * s + P.rz * a });
// Where along and across the pier a world point lies: { s, a }
export function pierLocal(P, x, z) { const dx = x - P.x, dz = z - P.z; return { s: dx * P.ux + dz * P.uz, a: dx * P.rx + dz * P.rz }; }
// How far out the deck is laid when `shown` of its parts are up: the far edge of the last plank laid
// in an unbroken run from the root (0 for none)
export function deckEnd(P, shown) {
  const parts = pierParts(P); let end = 0;
  for (let i = 0; i < Math.min(shown, parts.length); i++) if (parts[i].job === 'plank') end = parts[i].s + PIER.pitch / 2;
  return end;
}
// The deck's top at a world point (null off it): the planks laid so far, and a ramp of RAMP metres up
// from the sand onto the root (a log step there, assumed)
export const RAMP = 0.8;
export function deckTop(P, end, x, z) {
  if (!(end > 0)) return null;
  const q = pierLocal(P, x, z);
  if (Math.abs(q.a) > PLANK.length / 2 || q.s > end || q.s < -RAMP) return null;
  if (q.s >= 0) return PIER.top;
  return P.h0 + (PIER.top - P.h0) * (1 + q.s / RAMP);
}
// The ladder as zmh-anim's passes see it: where its face is (the deck's seaward edge, at the deck's
// height), which way is up it (facing inland), and its height
export function ladderOf(P) {
  const e = pierAt(P, P.ladder.edge);
  return { at: { x: e.x, y: P.ladder.floor, z: e.z }, yaw: Math.atan2(-P.uz, -P.ux), h: P.ladder.h };
}
