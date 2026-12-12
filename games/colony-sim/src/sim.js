// sim.js — the colony simulation. DOM-free, render-free, seeded: the same seed and the
// same inputs always play out the same. A tick is 10 game seconds. Settlers know where
// they are, how fast they move and what they are doing; joints are the renderer's business.
import { makeRng, keyedDraw, hashState } from './rng.js';
import { emit, listen } from './bus.js';
import { genIsland, heightAt, coverAt, COVER, ISLAND_VERSION, ledgeCrossings } from './island-terrain.js';
import { makeNav, findPath, nearestPassable, setObstacles, setLinks, setPathCells, WALK, NAV_CELL } from './nav.js';
import { PATH, ST, DONE, STAGES, STAGE, pathWanted, pathProg, clearItem, poiLabel } from './paths.js';
import { stairLinks } from './steps.js';
import { TUNE, FOUNDERS, NEWCOMERS, TOOLS, CRATE_TOOLS, CRATE_LIST, BUILDINGS, GOALS, DEFAULT_GOALS, PHASE1_BUILDS, PHASE1_SLEEPS, SLEEP_ORDER, ARRIVAL_RATIONS, ARRIVAL_HOURS, LESSONS, BATH_DEPTH } from './data.js';
import { think, checkInterrupts, leaderTick, makeTask, applyPlayerInput, tellLeader } from './brain.js';
import { lessonParam, evidence, risked, calmDay, beliefsFromLessons } from './beliefs.js';
import { STRUCTURES, SEAT_SPOTS, SHOWER, SHOWER_STALLS, SHOWER_LADDER_Z, SHOWER_FACE_Z, CABIN, VENT, VENT_OPTS, VENT_WIN_BED, SHORE_BED0 } from './structures.js';
import { isLog, isStone, logClass, logFt, logKey, addTo, addAll, countOf, roomFor, dragged, rockBlocks, describe, DRAG_PACE } from './materials.js';
import { partsOf, shownOf, pierLocal, deckEnd, ladderOf, PIER } from './pier.js';
import { patchesOf, patchPlant, PATCH, POIS, SEE_PATCH } from './patches.js';
import { fallenPieces, setFallen, setDeck, setPiers, treeLimbs, treePieces, limbPieces, freedByCut } from './trees.js';
import { BOAT, SEATS, CRATE, boatPath, boatPose, toWorld, wayOut, wayLength, along } from './boat.js';
import { passFor, passCost, passPlace, SWIM, BED, windowOf } from './anim-moves.js';
import { placeOf, oldPlace } from './climate.js';
import { COMFORT, WHERE, sleepPast, restPast, nightOf, complaintOf, badNightMood, checkComfort, rainOn, wetDeg, windowsOf, bestWindows, shoreBed } from './comfort.js';
import { heardVote, meetTrade, scrumTick, checkScrum, scrumOver, scrumSit } from './scrum.js';
import { newColony, oldColony, noteLeg, noteNight, noteTask, checkColony, sleepLostBy } from './colony.js';

export const TICK = 10;
const HOUR = 3600, DAYS = 86400;
export const DAY = DAYS;

export function eff(v) { return v < 50 ? Math.max(0, v) / 50 : v <= 80 ? 1 : 1 + 0.2 * (Math.min(100, v) - 80) / 20; }
export const hourOf = (sim) => (sim.t % DAYS) / HOUR;
export const dayOf = (sim) => Math.floor(sim.t / DAYS) + 1;
export function clockOf(sim) { const s = sim.t % DAYS; return { day: dayOf(sim), hour: Math.floor(s / HOUR), minute: Math.floor((s % HOUR) / 60) }; }
export const isDark = (sim) => { const h = hourOf(sim); return h < 5.9 || h > 19.6; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/* ------------------------------ camp layout ------------------------------ */
export function layoutOf(isl) {
  const c = isl.camp, L = isl.landing, dl = Math.hypot(c.x - L.x, c.z - L.z) || 1;
  const fwd = { x: (c.x - L.x) / dl, z: (c.z - L.z) / dl }, right = { x: -fwd.z, z: fwd.x };
  const at = (f, r) => ({ x: c.x + fwd.x * f + right.x * r, z: c.z + fwd.z * f + right.z * r });
  const yaw = Math.atan2(fwd.z, fwd.x);
  const slots = {};
  for (const k in BUILDINGS) if (BUILDINGS[k].f !== undefined) slots[k] = { ...at(BUILDINGS[k].f, BUILDINGS[k].r), yaw };
  // a point in a building's own frame (structures.js: x to the camp's right, z inland) to the world
  const local = (type, x, z) => at(BUILDINGS[type].f + z, BUILDINGS[type].r + x);
  // places round the fire: on the log seats once they are built, on the ground until then (a little
  // nearer the fire, between where the seats will go), all facing the fire
  const face = (p) => ({ ...p, yaw: Math.atan2(c.z - p.z, c.x - p.x) });
  const seats = SEAT_SPOTS.map((q) => face(local('seats', q.x, q.z)));
  const groundSeats = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; groundSeats.push(face(at(Math.sin(a) * 1.9, Math.cos(a) * 1.9))); }
  // sleeping places under the lean-tos: four abreast under the big one, two under each small one
  const beds = {};
  for (const k of SLEEP_ORDER) { const n = BUILDINGS[k].sleeps; beds[k] = []; for (let i = 0; i < n; i++) beds[k].push({ ...local(k, (i - (n - 1) / 2) * 1.15, 0.15), yaw }); }
  const ground = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ground.push(at(Math.cos(a) * 4.2 + 1, Math.sin(a) * 4.2)); }
  // a bathing spot: the beach just above the waterline, straight down from camp
  let bx = L.x, bz = L.z; for (let s = 0; s < 40; s++) { const x = L.x + fwd.x * -s, z = L.z + fwd.z * -s; if (heightAt(isl, x, z) < 0.3) break; bx = x; bz = z; }
  // ...and on along the same line, a quarter metre at a time, out to where the sea is `depth` deep
  // (then halved down to a centimetre, so the floor is that depth and not up to a step's drop deeper).
  // A settler wades out to wash where it is BATH_DEPTH times their height (the kit's figure scales
  // with them); none within 60 m of the beach: they wash on the beach
  const wadeFor = (depth) => {
    for (let s = 0.25; s <= 60; s += 0.25) {
      if (heightAt(isl, bx - fwd.x * s, bz - fwd.z * s) > -depth) continue;
      let lo = s - 0.25, hi = s;
      while (hi - lo > 0.01) { const m = (lo + hi) / 2; if (heightAt(isl, bx - fwd.x * m, bz - fwd.z * m) > -depth) lo = m; else hi = m; }
      return { x: bx - fwd.x * hi, z: bz - fwd.z * hi };
    }
    return null;
  };
  const wade = wadeFor(BATH_DEPTH);
  // fishing spots along the shore within 160 m of the landing
  const fishing = [];
  for (let a = 0; a < 48; a++) {
    const ang = a / 48 * Math.PI * 2;
    for (let r = 30; r < 170; r += 10) {
      const x = L.x + Math.cos(ang) * r, z = L.z + Math.sin(ang) * r, k = coverAt(isl, x, z);
      if ((k === COVER.SAND || k === COVER.ROCKY) && coverAt(isl, x + Math.cos(ang) * 4, z + Math.sin(ang) * 4) === COVER.SEA) { fishing.push({ x, z }); break; }
    }
  }
  const pondCamp = pondCampOf(isl);
  const lay = { fwd, right, at, local, yaw, slots, beds, seats, groundSeats, ground, bath: { x: bx, z: bz }, wade, wadeFor, fishing, fire: at(0, 0), pile: at(BUILDINGS.storage.f, BUILDINGS.storage.r), food: at(BUILDINGS.foodstore.f, BUILDINGS.foodstore.r), pondCamp, showers: showersOf(isl, pondCamp, fwd, right) };
  // the cabins' places, in the order they are built (8c-ii(b): another once the beds are full); the first is
  // where the one cabin stood before there could be more
  lay.pondCabins = [];
  for (let k = 0; k < CABINS.max; k++) { const c = cabinOf(isl, pondCamp, lay.showers, fwd, right, lay.pondCabins); if (!c) break; lay.pondCabins.push(c); }
  lay.pondCabin = lay.pondCabins[0] || null;
  lay.shoreCabins = shoreCabinsOf(isl, lay);
  return lay;
}
// The camp by the pond (phase 3, item 8a; the CD's answers, 2026-12-08): where its fire goes and where
// people sit and sleep round it, derived from the island (never saved, like the rest of the layout).
// On the camp's side of the pond, within 0.8 rad of the way back to camp, PONDCAMP.from to .to metres
// past the water's edge: dry land (no sand, pond, river or cliff) as level as can be found over a
// PONDCAMP.R m circle, with the fewest trees in it and none on the fire, the nearest to the water and
// the straightest line home breaking ties. Assumed, not decided: all of it. Null if nothing will do.
export const PONDCAMP = { from: 7, to: 18, R: 5, sleepR: 4.2, seatR: 1.9, clearFire: 2.5, clearBed: 1.0 };
export function pondCampOf(isl) {
  const p = isl.pond, c = isl.camp; if (!p || !c) return null;
  const a0 = Math.atan2(c.z - p.z, c.x - p.x);
  const dry = (x, z) => { const k = coverAt(isl, x, z); return k === COVER.GRASS || k === COVER.FOREST || k === COVER.ROCKY; };
  const near = (arr, x, z, r) => arr.filter((o) => Math.hypot(o.x - x, o.z - z) < r + (o.s || 0)).length;
  let best = null;
  for (let i = -8; i <= 8; i++) {
    const a = a0 + i * 0.1;
    for (let d = p.r + PONDCAMP.from; d <= p.r + PONDCAMP.to; d += 1) {
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h0 = heightAt(isl, x, z);
      // (the ring below finds water or sand round the fire; a check of the fire's own spot could never fail)
      if (near(isl.trees, x, z, PONDCAMP.clearFire) || near(isl.rocks, x, z, PONDCAMP.clearFire)) continue;
      let ok = true, slope = 0;
      for (let k = 0; k < 8 && ok; k++) for (const r of [PONDCAMP.R / 2, PONDCAMP.R]) {
        const qx = x + Math.cos(k * Math.PI / 4) * r, qz = z + Math.sin(k * Math.PI / 4) * r;
        if (!dry(qx, qz)) { ok = false; break; }
        slope = Math.max(slope, Math.abs(heightAt(isl, qx, qz) - h0) / r);
      }
      if (!ok || slope > 0.35) continue;
      const score = slope * 4 + near(isl.trees, x, z, PONDCAMP.R + 1) * 0.15 + near(isl.rocks, x, z, PONDCAMP.R) * 0.1 + Math.abs(i) * 0.02 + (d - p.r) * 0.01;
      if (!best || score < best.score) best = { x, z, score };
    }
  }
  if (!best) return null;
  const fire = { x: best.x, z: best.z }, face = (q) => ({ ...q, yaw: Math.atan2(fire.z - q.z, fire.x - q.x) });
  // sleeping places round it, each moved in or out a little where a trunk, a rock or water is in the way
  const ground = [];
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2 + a0;
    let at = null;
    for (const r of [PONDCAMP.sleepR, 3.4, 5.0, 2.8, 5.8]) {
      const q = { x: fire.x + Math.cos(a) * r, z: fire.z + Math.sin(a) * r };
      if (dry(q.x, q.z) && !near(isl.trees, q.x, q.z, PONDCAMP.clearBed) && !near(isl.rocks, q.x, q.z, PONDCAMP.clearBed)) { at = q; break; }
    }
    ground.push(face(at || { x: fire.x + Math.cos(a) * PONDCAMP.sleepR, z: fire.z + Math.sin(a) * PONDCAMP.sleepR }));
  }
  const seats = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + Math.PI / 8 + a0; seats.push(face({ x: fire.x + Math.cos(a) * PONDCAMP.seatR, z: fire.z + Math.sin(a) * PONDCAMP.seatR })); }
  return { fire, ground, seats, slope: best.score };
}

// The three shower stalls by the pond fire (phase 3, item 8b-i; the CD's answers, 2026-12-08): where
// they stand, derived from the island like the camp itself (never saved). In the camp's frame like every
// building (structures.js: fronts toward the sea, ladders inland), SHOWERS.from to .to metres from the
// pond fire (which keeps them outside its sleeping ring; test-sim checks it): dry land as level as can be found under the three stalls and the
// ground behind their ladders, clear of trunks and rocks, the fire in front of them rather than behind,
// the nearest to the fire breaking ties. Assumed, not decided: all of it. Null if nothing will do.
// clear: from the stalls' footprint (their fronts, sides and the ground behind the ladders) to a rock's edge,
// or to a trunk's centre plus trunk per metre of the tree's height (a 10 m oak 1.6 m off: a trunk 0.5 m
// in front of a stall passed a 0.6 m test against sample points, seed 1)
export const SHOWERS = { from: 7, to: 14, level: 0.45, clear: 0.6, trunk: 0.1 };
export function showersOf(isl, pc, fwd, right) {
  if (!pc) return null;
  const f = pc.fire, dry = (x, z) => { const k = coverAt(isl, x, z); return k === COVER.GRASS || k === COVER.FOREST || k === COVER.ROCKY; };
  const halfW = SHOWER_STALLS[SHOWER_STALLS.length - 1] + SHOWER.w / 2 + 0.1, back = SHOWER_LADDER_Z + 0.7, front = -SHOWER.d / 2 - 0.3;
  let best = null;
  for (let a = 0; a < 48; a++) for (let d = SHOWERS.from; d <= SHOWERS.to; d += 0.5) {
    const x = f.x + Math.cos(a / 48 * 2 * Math.PI) * d, z = f.z + Math.sin(a / 48 * 2 * Math.PI) * d;
    // the footprint in the stalls' frame, and how far a thing is from it
    const off = (o) => { const dx = o.x - x, dz = o.z - z, px = dx * right.x + dz * right.z, pz = dx * fwd.x + dz * fwd.z; return Math.hypot(Math.max(0, Math.abs(px) - halfW), Math.max(0, front - pz, pz - back)); };
    let ok = !isl.trees.some((t) => Math.abs(t.x - x) < 8 && Math.abs(t.z - z) < 8 && off(t) < SHOWERS.clear + SHOWERS.trunk * t.h)
      && !isl.rocks.some((k) => Math.abs(k.x - x) < 8 && Math.abs(k.z - z) < 8 && off(k) < SHOWERS.clear + k.s), lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 6 && ok; i++) for (let j = 0; j <= 3; j++) {
      const px = -halfW + (2 * halfW * i) / 6, pz = front + ((back - front) * j) / 3;
      const wx = x + right.x * px + fwd.x * pz, wz = z + right.z * px + fwd.z * pz;
      if (!dry(wx, wz)) { ok = false; break; }
      const h = heightAt(isl, wx, wz); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (!ok || hi - lo > SHOWERS.level) continue;
    const behind = Math.max(0, (f.x - x) * fwd.x + (f.z - z) * fwd.z);   // the fire inland of the stalls: their backs to it
    const score = (hi - lo) * 10 + behind * 0.4 + d * 0.1;
    if (!best || score < best.score) best = { x, z, score, level: hi - lo };
  }
  if (!best) return null;
  // each stall: where its bather stands, its ladder's foot (for a filler) and the face its ladder stands
  // off (zmh-anim's fill-tub is placed there), in the world; `yaw` the way the bather and a filler on the
  // ladder face (the stalls' open fronts, toward the sea)
  const W = (px, pz) => ({ x: best.x + right.x * px + fwd.x * pz, z: best.z + right.z * px + fwd.z * pz });
  const stalls = SHOWER_STALLS.map((cx) => ({ stand: W(cx, SHOWER.tub.z), ladder: W(cx, SHOWER_LADDER_Z + 0.35), face: W(cx, SHOWER_FACE_Z), front: W(cx, -SHOWER.d / 2 - 0.7) }));
  return { x: best.x, z: best.z, level: best.level, stalls, yaw: Math.atan2(-fwd.z, -fwd.x) };
}

// The cabin at the camp by the pond (phase 3, item 8c-i; the CD's answers, 2026-12-09): where it stands,
// derived from the island like the stalls (never saved). In the camp's frame like every building (its door
// toward the sea), CABINS.from to .to metres from the pond fire: dry land as level as can be found under
// its footprint and the ground before its door, clear of trunks and rocks (as the stalls are), clear of the
// stalls by CABINS.gap, and with the sleeping places round the fire and the fire itself outside it; the
// fire before the door rather than behind the cabin, then the nearest, breaking ties. Assumed, not decided:
// all of it. Null if nothing will do (no cabin is offered then).
// Another cabin (8c-ii(b)) goes where the first would have, and also clear of the cabins already placed
// (`others`): their eaves and porches CABINS.apart apart, so the walk round a corner (cabinRoute) is between
// them, and none of them on the walk from another's door to the fire, so a sleeper going in or out at one
// does not walk into another. Up to CABINS.max of them (12 beds for 8 settlers, the beach camp its own).
export const CABINS = { from: 8, to: 30, level: 0.6, clear: 0.6, trunk: 0.1, gap: 1.5, porch: 1.5, eave: 0.5, max: 3, apart: 2.0, lane: 0.4 };
export function cabinOf(isl, pc, sh, fwd, right, others = [], keep = []) {
  if (!pc) return null;
  const f = pc.fire, dry = (x, z) => { const k = coverAt(isl, x, z); return k === COVER.GRASS || k === COVER.FOREST || k === COVER.ROCKY; };
  const hw = CABIN.w / 2 + CABINS.eave, front = -CABIN.d / 2 - CABINS.porch, back = CABIN.d / 2 + CABINS.eave;
  const frameOf = (o, x, z) => { const dx = o.x - x, dz = o.z - z; return [dx * right.x + dz * right.z, dx * fwd.x + dz * fwd.z]; };
  // how far a point is outside the footprint (eaves and porch) of a cabin standing at (x, z)
  const offAt = (o, x, z) => { const [px, pz] = frameOf(o, x, z); return Math.hypot(Math.max(0, Math.abs(px) - hw), Math.max(0, front - pz, pz - back)); };
  const doorOf = (x, z) => ({ x: x - fwd.x * (CABIN.d / 2 + 0.6), z: z - fwd.z * (CABIN.d / 2 + 0.6) });
  // the walk from a door to the fire, clear of a cabin at (x, z)
  const laneClear = (d, x, z) => { const n = Math.ceil(Math.hypot(f.x - d.x, f.z - d.z) / 0.25); for (let i = 0; i <= n; i++) if (offAt({ x: d.x + (f.x - d.x) * i / n, z: d.z + (f.z - d.z) * i / n }, x, z) < CABINS.lane) return false; return true; };
  // the stalls' footprint in the camp's frame (the same frame: both are axis-aligned in it)
  const stHalf = SHOWER_STALLS[SHOWER_STALLS.length - 1] + SHOWER.w / 2 + 0.1, stFront = -SHOWER.d / 2 - 0.3, stBack = SHOWER_LADDER_Z + 0.7;
  let best = null;
  for (let a = 0; a < 48; a++) for (let d = CABINS.from; d <= CABINS.to; d += 0.5) {
    const x = f.x + Math.cos(a / 48 * 2 * Math.PI) * d, z = f.z + Math.sin(a / 48 * 2 * Math.PI) * d;
    const off = (o) => { const [px, pz] = frameOf(o, x, z); return Math.hypot(Math.max(0, Math.abs(px) - hw), Math.max(0, front - pz, pz - back)); };
    if ([f, ...pc.ground].some((p) => off(p) < 1.0)) continue;
    // (the camp's buildings, as points over their ground: shoreCabinsOf)
    if (keep.some((p) => Math.abs(p.x - x) < 9 && Math.abs(p.z - z) < 9 && off(p) < 0.5)) continue;
    if (others.some((o) => {
      const [ox, oz] = frameOf(o, x, z), gx = Math.abs(ox) - 2 * hw, gz = Math.max(oz + front - back, front - oz - back);
      return Math.max(gx, gz) < CABINS.apart || !laneClear(o.door, x, z) || !laneClear(doorOf(x, z), o.x, o.z);
    })) continue;
    if (sh) {
      const [sx, sz] = frameOf(sh, x, z);   // the stalls' middle, from the cabin's
      if (Math.abs(sx) < hw + stHalf + CABINS.gap && sz + stBack > front - CABINS.gap && sz + stFront < back + CABINS.gap) continue;
    }
    let ok = !isl.trees.some((t) => Math.abs(t.x - x) < 10 && Math.abs(t.z - z) < 10 && off(t) < CABINS.clear + CABINS.trunk * t.h)
      && !isl.rocks.some((k) => Math.abs(k.x - x) < 10 && Math.abs(k.z - z) < 10 && off(k) < CABINS.clear + k.s), lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 6 && ok; i++) for (let j = 0; j <= 6; j++) {
      const px = -hw + (2 * hw * i) / 6, pz = front + ((back - front) * j) / 6;
      const wx = x + right.x * px + fwd.x * pz, wz = z + right.z * px + fwd.z * pz;
      if (!dry(wx, wz)) { ok = false; break; }
      const h = heightAt(isl, wx, wz); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (!ok || hi - lo > CABINS.level) continue;
    const behind = Math.max(0, (f.x - x) * fwd.x + (f.z - z) * fwd.z);   // the fire inland of the cabin: its back to it
    const score = (hi - lo) * 10 + behind * 1.5 + d * 0.3;
    if (!best || score < best.score) best = { x, z, score, level: hi - lo };
  }
  if (!best) return null;
  const W = (px, pz) => ({ x: best.x + right.x * px + fwd.x * pz, z: best.z + right.z * px + fwd.z * pz });
  // each bed (phase 3, item 8c-ii): set on the highest ground under its legs (gy; the floor is the ground,
  // so the bed is drawn there and its top is gy + its height), and where a sleeper stands in the aisle
  // to get in (zmh-anim's bed-in: BED.edge out from the bed's near long side, its middle BED.along ahead,
  // facing the bed's head, the back of the cabin), with the side the bed is on for that figure: the site
  // frame is a mirror of the world's, so the side is worked out in the world
  const yaw = Math.atan2(fwd.z, fwd.x), figR = { x: -fwd.z, z: fwd.x };
  const beds = CABIN.beds.map((b) => {
    const sg = Math.sign(b.x), hx = b.w / 2 - 0.05, hz = b.d / 2 - 0.05;
    let gy = -Infinity;
    for (const [u, v] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) { const q = W(b.x + u, b.z + v); gy = Math.max(gy, heightAt(isl, q.x, q.z)); }
    const stand = W(b.x - sg * (b.w / 2 + BED.edge), b.z - BED.along), c = W(b.x, b.z);
    const side = (c.x - stand.x) * figR.x + (c.z - stand.z) * figR.z > 0 ? 1 : -1;
    return { ...c, gy, top: gy + b.h, stand: { ...stand, y: heightAt(isl, stand.x, stand.z) }, yaw, side };
  });
  return { x: best.x, z: best.z, level: best.level, door: W(0, -CABIN.d / 2 - 0.6), beds };
}
// The cabins at the shore (item 9a, W3b-3; built since E3a): where the pond's are placed (cabinOf), round the shore
// camp's fire, clear of its sleeping places and seats and of every building with a place in the camp (lean-tos,
// storage, food store, latrine, tool bench, drying rack: points over each one's ground and a margin), up to
// SHORE_CABINS of them. Assumed, not decided: all of it. Derived from the island, never saved.
export const SHORE_CABINS = 2;
function shoreCabinsOf(isl, lay) {
  const keep = [];
  for (const k in lay.slots) {
    if (k === 'campfire' || k === 'seats') continue;
    const [w, d] = BUILDINGS[k].size, m = 0.5;
    for (let x = -w / 2 - m; x <= w / 2 + m + 1e-6; x += 0.5) for (let z = -d / 2 - m; z <= d / 2 + m + 1e-6; z += 0.5) keep.push(lay.local(k, x, z));
  }
  const pc = { fire: lay.fire, ground: [...lay.ground, ...lay.groundSeats, ...lay.seats] }, out = [];
  for (let k = 0; k < SHORE_CABINS; k++) { const c = cabinOf(isl, pc, null, lay.fwd, lay.right, out, keep); if (!c) break; out.push(c); }
  for (const P of out) P.windows = ventWindows(isl, lay, P);
  return out;
}
// A shore cabin's windows (item 9a, W3c: every shore cabin is zmh-materials' ventcabin, structures.js VENT), in
// the world, one for each of the plan's windows in its order: where a settler stands in the aisle to work its
// shutter (the window's middle straight beside them, facing the back of the cabin as for bed-in; zmh-anim's
// shutter-open), the window as that move is made for it (`W`: the bed's top, the wall's inside face and the sill
// from the aisle floor there, in metres; brain.js scales them to the settler), the bed under it (its index in
// P.beds), the shutter's hinge, the way out through the wall (n) and the opening's top (comfort.js: rain blown in)
function ventWindows(isl, lay, P) {
  const { right, fwd } = lay, W = (px, pz) => ({ x: P.x + right.x * px + fwd.x * pz, z: P.z + right.z * px + fwd.z * pz });
  const gy = heightAt(isl, P.x, P.z), yaw = Math.atan2(fwd.z, fwd.x), figR = { x: -fwd.z, z: fwd.x }, r = VENT_OPTS.logR;
  return VENT.windows.map((wn, w) => {
    const sg = Math.sign(wn.x), j = VENT_WIN_BED[w], b = VENT.beds[j];
    const sx = sg * (Math.abs(b.x) - b.w / 2 - BED.edge), st = W(sx, wn.z), sy = heightAt(isl, st.x, st.z), c = W(wn.x, wn.z), o = W(wn.x + sg, wn.z);
    const side = (c.x - st.x) * figR.x + (c.z - st.z) * figR.z > 0 ? 1 : -1, hg = W(sg * (Math.abs(wn.x) + r), wn.z);
    return { stand: { x: st.x, y: sy, z: st.z }, yaw, side, bed: j, W: { h: P.beds[j].top - sy, side, out: Math.abs(wn.x) - r - Math.abs(sx), sill: gy + wn.sill - sy },
      hinge: { x: hg.x, y: gy + wn.sill + wn.h + 0.05, z: hg.z }, n: { x: o.x - c.x, z: o.z - c.z }, top: gy + wn.sill + wn.h };
  });
}
// The way in and out of a cabin (phase 3, item 8c-ii): settlers walk through buildings (they are not on
// the walking map), so a walk to or from a point inside a cabin goes by its door: to just outside it by
// the map (round the cabin's front corners from beside or behind it), in through the doorway, and on; from
// one cabin to another (8c-ii(b)), out of the one by its door and into the other by its; and the legs walked by
// the map go round any cabin they would cross, by its corners (roundCabins). Undefined when no cabin is built
// or neither end is inside one.
const CABIN_WAY = { corner: 0.9, inDoor: 0.35, outDoor: 0.6 };
// The cabins built (8c-ii(b): a site keeps the place it stands at, `cabin`, the first's 0 in a save from before),
// the pond's then the shore's (W3c: walked into by the door and round like the pond's), each with the number of
// its first bed (`base`) and whether it is at the shore
const builtAt = (sim, type, k) => sim.sites.some((x) => x.type === type && x.done && (x.cabin ?? 0) === k);
export const cabinsBuilt = (sim) => [
  ...(sim.lay.pondCabins || []).map((P, k) => ({ P, k, base: k * CABIN.beds.length })).filter(({ k }) => builtAt(sim, 'pondcabin', k)),
  ...(sim.lay.shoreCabins || []).map((P, k) => ({ P, k, shore: true, base: SHORE_BED0 + k * VENT.beds.length })).filter(({ k }) => builtAt(sim, 'shorecabin', k)),
];
export const pondCabinsBuilt = (sim) => cabinsBuilt(sim).filter((c) => !c.shore);
// A place left for another cabin by the pond
export const cabinsLeft = (sim) => pondCabinsBuilt(sim).length < (sim.lay.pondCabins || []).length;
// A bed by its number: the k-th cabin by the pond's beds are numbered from k times a cabin's beds (so a save from
// before the second cabin keeps its bed); the shore cabins' from SHORE_BED0 (W3c), the same way
export const cabinBed = (sim, id) => {
  const sh = id >= SHORE_BED0, j = sh ? id - SHORE_BED0 : id, P = ((sh ? sim.lay.shoreCabins : sim.lay.pondCabins) || [])[Math.floor(j / CABIN.beds.length)];
  return P ? P.beds[j % CABIN.beds.length] : null;
};
// The shore cabins' beds (item 9a, W3c; the CD, 2026-12-11: "Most sleep lost"): each bed its sleeper's own. When a
// shore cabin is finished the beds of every shore cabin built are given out again, to those who slept at the
// shore camp over the last week, the most sleep lost under the lean-tos first (colony.js sleepLostBy; the
// statistic the leader proposed the cabins on), a bed only to a settler it is made for (zmh-anim's BED.fit at
// their height). sim.shoreBeds: bed number -> settler id. Saved.
export function assignShoreBeds(sim) {
  const lost = sleepLostBy(sim), who = sim.settlers.filter((q) => lost[q.id] != null).sort((a, b) => lost[b.id] - lost[a.id] || a.id - b.id), own = {};
  for (const { P, base } of cabinsBuilt(sim).filter((c) => c.shore)) P.beds.forEach((b, i) => {
    const k = who.findIndex((q) => { const h = (b.top - b.stand.y) / ((q.look && q.look.height) || 1); return h >= BED.fit[0] && h <= BED.fit[1]; });
    if (k >= 0) { own[base + i] = who[k].id; who.splice(k, 1); }
  });
  sim.shoreBeds = own;
  const n = Object.keys(own).length;
  if (n) event(sim, null, 'beds', 'The beds in the shore ' + (cabinsBuilt(sim).filter((c) => c.shore).length > 1 ? 'cabins' : 'cabin') + ' went to ' + Object.values(own).map((id) => sim.settlers.find((q) => q.id === id).name).join(', ') + ', who lost the most sleep under the lean-tos.');
}
// The bed in a shore cabin that is s's own, or null
export function shoreBedOf(sim, s) {
  for (const k in sim.shoreBeds || {}) if (sim.shoreBeds[k] === s.id) { const i = +k, b = cabinBed(sim, i); if (b) return { i, b }; }
  return null;
}
// The lean-to place s has at the shore camp (item 9a, W3d), { home, n } (the lean-to's type in SLEEP_ORDER and the
// place under it), or null: the settlers with no shore bed of their own fill the lean-tos in SLEEP_ORDER, in settler
// order, the big one first, skipping any taken down or coming down (a lean-to not yet built keeps its places, as
// before: they sleep on the ground until it is). Before any shore bed is given this is every settler's place as it
// always was; once beds are given the lean-tos nobody needs sleep nobody, and the leader proposes taking them down.
export function leantoPlace(sim, s) {
  let n = 0;
  for (const q of sim.settlers) { if (q === s) break; if (!shoreBedOf(sim, q)) n++; }
  for (const home of SLEEP_ORDER) {
    if (sim.sites.some((x) => x.type === home && (x.gone || x.down))) continue;
    const m = BUILDINGS[home].sleeps;
    if (n < m) return { home, n };
    n -= m;
  }
  return null;
}
// How many have a place under lean-to `home` (W3d: none, and the leader may take it down): the settlers with no shore
// bed, as leantoPlace fills the lean-tos, and the newcomers phase 1 built for who are not on the island's roster yet
// (they join it as the boat sets out: arrivals), after them. Without the newcomers counted the leader proposed taking
// down both small lean-tos the day phase 1 ended, with only the founders on the island, and two newcomers slept on
// the ground for 35 days (seed 1).
export function leantoSleepers(sim, home) {
  let n = sim.settlers.filter((q) => !shoreBedOf(sim, q)).length + Math.max(0, FOUNDERS.length + NEWCOMERS.length - sim.settlers.length);
  for (const k of SLEEP_ORDER) {
    if (sim.sites.some((x) => x.type === k && (x.gone || x.down))) continue;
    const m = Math.min(n, BUILDINGS[k].sleeps);
    if (k === home) return m;
    n -= m;
  }
  return 0;
}
// Seeing to shore cabin k's windows (W3c; the CD, 2026-12-11: "the one awake sets the windows to whatever the
// comfort model says sleeps better for those in the cabin"): those asleep in its beds and s, about to get into
// their own (comfort.js bestWindows); for each window to change, nearest first, a walk to the aisle beside it
// and zmh-anim's shutter-open or shutter-shut, made for the bed under it, the wall and the sill at s's height
// (where it is not made for them, the shutter set by hand: assumed, not seen on the island), then back to
// `back`. The steps to splice in after the windows step, none if nothing would sleep better.
export function windowSteps(sim, s, k, back) {
  const P = (sim.lay.shoreCabins || [])[k], own = shoreBedOf(sim, s);
  if (!P || !P.windows) return [];
  const who = sim.settlers.filter((q) => q !== s && q.bed && shoreBed(q.bed.i) && shoreBed(q.bed.i).k === k).map((q) => ({ s: q, i: q.bed.i }));
  if (own && shoreBed(own.i).k === k) who.push({ s, i: own.i });
  const B = bestWindows(sim, k, who), cur = windowsOf(sim, k), out = [], sc = (s.look && s.look.height) || 1;
  if (!(B.cost < B.now - TUNE.windowGain)) return [];
  const todo = cur.map((v, w) => w).filter((w) => B.mask[w] !== cur[w]);
  let at = { x: s.x, z: s.z };
  while (todo.length) {
    todo.sort((a, b) => Math.hypot(P.windows[a].stand.x - at.x, P.windows[a].stand.z - at.z) - Math.hypot(P.windows[b].stand.x - at.x, P.windows[b].stand.z - at.z));
    const w = todo.shift(), Wn = P.windows[w], open = B.mask[w] === 1, h = { h: Wn.W.h / sc, side: Wn.W.side, out: Wn.W.out / sc, sill: Wn.W.sill / sc };
    let fits = true; try { windowOf(h); } catch { fits = false; }
    const set = { fx: 'setWindow', cabin: k, w, open: open ? 1 : 0 };
    out.push({ do: 'go', to: { x: Wn.stand.x, z: Wn.stand.z }, label: 'go to the window' },
      fits ? { do: 'pass', name: open ? 'shutter-open' : 'shutter-shut', at: { ...Wn.stand }, yaw: Wn.yaw, h, label: open ? 'open the shutter' : 'shut the shutter', ...set }
        : { do: 'work', act: 'pick', mins: 0.5, label: open ? 'open the shutter' : 'shut the shutter', outdoor: false, meters: [], ...set });
    at = Wn.stand;
  }
  out.push({ do: 'go', to: { x: back.x, z: back.z }, label: 'back to bed' });
  return out;
}
// Is someone already seeing to shore cabin k's windows (a windows step, or a shutter to set, still ahead in their task)?
const seeingTo = (sim, k) => sim.settlers.some((q) => q.task && q.task.steps && q.task.steps.slice(q.task.i).some((st) => (st.do === 'windows' || st.fx === 'setWindow') && st.cabin === k));
// A shore cabin's window w opened or shut (sim.windows; comfort.js windowsOf)
export function setWindow(sim, k, w, open) {
  sim.windows ??= {};
  const a = [...windowsOf(sim, k)]; a[w] = open ? 1 : 0; sim.windows[k] = a;
}
// A built cabin's ways: what is inside it, the corners round it to its door, whether a walk crosses its walls,
// the way round it by its corners, and the points just outside and inside its door (cabinRoute, roundCabins)
function cabinWay(sim, P) {
  const { right, fwd } = sim.lay, hd = CABIN.d / 2, hw = CABIN.w / 2, I = CABIN.inside;
  const loc = (q) => { const dx = q.x - P.x, dz = q.z - P.z; return [dx * right.x + dz * right.z, dx * fwd.x + dz * fwd.z]; };
  const W = (px, pz) => ({ x: P.x + right.x * px + fwd.x * pz, z: P.z + right.z * px + fwd.z * pz });
  const inside = (q) => { const [px, pz] = loc(q); return px > I.x0 && px < I.x1 && pz > I.z0 && pz < I.z1; };
  // round the front corners from beside the cabin or behind it, to outside the door
  const round = (q) => {
    const [px, pz] = loc(q), sg = px < 0 ? -1 : 1, c = hw + CABIN_WAY.corner, w = [];
    if (pz < -hd) return w;                                                             // in front: straight to the door
    if (pz > hd) w.push(W(sg * c, hd + CABIN_WAY.corner));                              // behind: a back corner first
    if (Math.abs(px) > hw || pz > hd) w.push(W(sg * c, -hd - CABIN_WAY.corner));        // beside or behind: a front corner
    return w;
  };
  // does the walk p-q cross its walls (a hand's breadth to spare)? (the slabs of its box in its frame)
  const crosses = (p, q) => {
    const [ax, az] = loc(p), [bx, bz] = loc(q), m = 0.1; let t0 = 0, t1 = 1;
    for (const [a, d, lo, hi] of [[ax, bx - ax, -hw - m, hw + m], [az, bz - az, -hd - m, hd + m]]) {
      if (Math.abs(d) < 1e-12) { if (a < lo || a > hi) return false; continue; }
      let u = (lo - a) / d, v = (hi - a) / d; if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false;
    }
    return true;
  };
  const c = hw + CABIN_WAY.corner, e = hd + CABIN_WAY.corner, ring = [W(-c, -e), W(c, -e), W(c, e), W(-c, e)];
  // round it from p to q by its corners, the shortest way that crosses no wall
  const detour = (p, q) => {
    let best = null, bl = Infinity;
    for (let i = 0; i < 4; i++) for (const dir of [1, 3]) for (let n = 0; n < 4; n++) {
      const seq = []; for (let j = 0; j <= n; j++) seq.push(ring[(i + dir * j) % 4]);
      if (crosses(p, seq[0]) || crosses(seq[n], q)) continue;
      let L = Math.hypot(seq[0].x - p.x, seq[0].z - p.z) + Math.hypot(q.x - seq[n].x, q.z - seq[n].z);
      for (let j = 1; j <= n; j++) L += Math.hypot(seq[j].x - seq[j - 1].x, seq[j].z - seq[j - 1].z);
      if (L < bl) { bl = L; best = seq; }
    }
    return best;
  };
  const inBox = (q) => { const [px, pz] = loc(q); return Math.abs(px) < hw + 0.1 && Math.abs(pz) < hd + 0.1; };
  return { inside, inBox, round, crosses, detour, out: W(0, -hd - CABIN_WAY.outDoor), inn: W(0, -hd + CABIN_WAY.inDoor) };
}
// A path by the map (or a straight step) round every built cabin it would walk through, by its corners: no
// building is on the walking map, so a walk past a cabin went through its walls (seen in play, 8c-ii(b)). A
// step of the path inside one is dropped first (the last, where it is going, kept); a part of the walk that
// starts or ends inside a cabin is cabinRoute's, and is left as it is.
function roundAll(ws, p, path) {
  if (!ws.length) return path;
  path = path.filter((r, i) => i === path.length - 1 || !ws.some((w) => w.inBox(r)));
  for (let i = 0, n = 0; i < path.length && n < 12; i++) {
    const a = i ? path[i - 1] : p, w = ws.find((x) => x.crosses(a, path[i])), d = w && w.detour(a, path[i]);
    if (d) { path.splice(i, 0, ...d.map((r) => ({ x: r.x, z: r.z }))); n++; i--; }
  }
  return path;
}
export const roundCabins = (sim, from, path) => roundAll(cabinsBuilt(sim).map(({ P }) => cabinWay(sim, P)), from, path);
// Is q in a built cabin or within m of its walls? (a spot to go to that is not on the map's own terms)
export const inCabin = (sim, q, m = 0.6) => cabinsBuilt(sim).some(({ P }) => { const dx = q.x - P.x, dz = q.z - P.z; return Math.abs(dx * sim.lay.right.x + dz * sim.lay.right.z) < CABIN.w / 2 + m && Math.abs(dx * sim.lay.fwd.x + dz * sim.lay.fwd.z) < CABIN.d / 2 + m; });
// A straight step (to the water's edge, onto a ladder) taken from inside a cabin: out by its door and round
// toward where it goes first, then straight on round any cabin in the way (8c-ii(b): out of bed to drink at
// the pond, through the back wall)
export function straightPath(sim, from, to) {
  const ws = cabinsBuilt(sim).map(({ P }) => cabinWay(sim, P)), A = ws.find((w) => w.inside(from));
  const pre = A ? [A.inn, A.out, ...A.round(to).reverse()].map((q) => ({ x: q.x, z: q.z })) : [];
  return [...pre, ...roundAll(ws, pre.length ? pre[pre.length - 1] : from, [{ x: to.x, z: to.z }])];
}
export function cabinRoute(sim, from, to) {
  const B = cabinsBuilt(sim);
  if (!B.length) return undefined;
  const ws = B.map(({ P }) => cabinWay(sim, P)), A = ws.find((w) => w.inside(from)), Z = ws.find((w) => w.inside(to));
  if (!A && !Z) return undefined;
  // a leg by the map from p, round every cabin it would walk through
  const leg = (p, q) => { const path = findPath(sim.nav, p, q); return path && roundAll(ws, p, path); };
  if (A && A === Z) return [{ x: to.x, z: to.z }];
  // out: through the door, and round the corners toward where they are going
  let start = from, pre = [];
  if (A) { pre = [A.inn, A.out, ...A.round(Z ? Z.out : to).reverse()]; start = pre[pre.length - 1]; }
  if (Z) {
    // in: by the map to the first corner (or the door), round it, through the door to the point
    const via = Z.round(start), first = via[0] || Z.out, head = leg(start, first);
    if (!head) return null;
    return [...pre, ...head, ...via.slice(1), ...(via.length ? [Z.out] : []), Z.inn, { x: to.x, z: to.z }];
  }
  const tail = leg(start, to);
  if (!tail) return null;
  return [...pre, ...tail];
}

/* ------------------------------ creation ------------------------------ */
// opts.ashore: everyone starts on the landing with no boat in (the founders' trip already over), for
// tests that set a scene on the first tick.
// opts.islandV: the island kit's version to make the island with (a new game the newest; a save the
// one it was started on, so a game begun before the ledges keeps its island: the CD, 2026-12-07).
export function createSim(seed, opts = {}) {
  const islandV = opts.islandV ?? ISLAND_VERSION;
  const isl = genIsland(seed, { version: islandV }), nav = makeNav(isl), lay = layoutOf(isl);
  const sim = {
    v: SAVE_V, seed, islandV, tick: 0, t: 6 * HOUR, isl, nav, lay,
    place: placeOf(seed),   // where the island is on the globe and its first day (climate.js; item 9a, W1)
    R: {},   // the random streams, made as they are first asked for (rnd below); the master seed is sim.seed
    settlers: [], stock: {}, food: [], piles: [], sites: [], traps: [],
    world: { felled: {}, fallen: {}, limbs: {}, rocks: {}, bushes: {}, reserved: {}, wear: {}, patch: {} },
    goals: DEFAULT_GOALS.slice(), tools: {}, nudges: [], events: [], bubbles: [], chronicle: [], seen: {}, discovered: {}, known: {}, foundBy: {},
    phase1: null, okSince: null, call: null, nextId: 1, speedHint: 1, boat: null, crates: [],
    water: TUNE.startWater,   // litres in the cask by the fire (brain.js caskAt), landed with the founders
    still: { sea: [0, 0] },    // the stills at the fire: sea water in each pot (stillTick; the second's pot comes in the call's crate)
    // the buckets the architect has made (brain.js § buckets): each { id, water (litres), x, z } (x and z
    // null: at home by the cask; a bucket carried is in its carrier's carry.buckets); how many the camp
    // wants (the leader's goal); and when someone went to the pond for water with none to carry it in
    buckets: [], bucketsWanted: 0,
    // the shower stalls' tubs (brain.js § showers): the litres in each and how far open its valve is
    // (0 shut, 1 open: drawn so while the water runs)
    tubs: SHOWER_STALLS.map(() => ({ water: 0, open: 0 })),
    // the wishes for a cabin by the pond said to the leader (brain.js tellLeader), kept TUNE.c.days (colony.js)
    cabinWishes: [],
    windows: {}, shoreBeds: {},   // the shore cabins' windows and whose each bed is (W3c: setWindow, assignShoreBeds)
    // the complaints said to the leader (item 9a, W2; comfort.js): each { t, sid, k, side, at, deg }, kept
    // TUNE.gripeKeepDays; the goals board lists them as problems (problemsOf)
    gripes: [],
    // the leader's guidebook ideas and their votes (W3b-2, scrum.js): { [id]: { votes: [{ t, sid, w, use }],
    // placed, own, asked, design, rankedW } }; and today's morning scrum (null before the first is called)
    ideas: {}, scrum: null,
    // the leader's statistics and projects (E3a, colony.js)
    colony: newColony(),
  };
  for (const k of TOOLS) sim.tools[k] = { cond: 100, by: null };
  addFood(sim, 'meal', TUNE.startMeals);
  FOUNDERS.forEach((f, i) => sim.settlers.push(newSettler(sim, f, i, true)));
  for (const s of sim.settlers) for (const o of sim.settlers) if (o !== s) s.rel[o.id] = 40 + Math.floor(rnd(sim, 'settlers').next() * 21);
  // what a walker stands on starts as bare ground (trees.js keeps it one-per-page), and the router
  // knows the ledges' costs from the start (a restored game sets both in restore(); a new one left
  // them until the first tree fell, so a save taken before then routed differently when loaded)
  updateObstacles(sim); setDeck(null); setPiers([]);
  // they come in by rowboat (the CD, 2026-12-07), and step ashore when it beaches
  if (!opts.ashore) launchBoat(sim, 'founders', sim.settlers.map((s) => s.id), { crate: true });
  return sim;
}

// A settler stepping ashore: the i-th of a group of four at the landing
function newSettler(sim, f, i, founder) {
  const lay = sim.lay, isl = sim.isl, a = (i - 1.5) * 1.6;
  const p = nearestPassable(sim.nav, { x: isl.landing.x + lay.right.x * a, z: isl.landing.z + lay.right.z * a });
  return {
    id: f.id, name: f.name, role: f.role, title: f.title, attrs: { ...f.attrs }, look: f.look, founder,
    x: p.x, z: p.z, yaw: Math.atan2(lay.fwd.z, lay.fwd.x), speed: 0, act: 'idle', face: null,
    m: { health: 100, energy: 88, hunger: 82, thirst: 85, mood: 78, bladder: 92, bowel: 86, clean: 92 },
    carry: null, task: null, plan: [], beliefs: {}, dayRisk: {}, dayHarm: {}, rel: {}, log: [],
    sleep: null, ateHot: -1e9, bathT: 0, persevere: false, sore: 0, groundMins: 0,
    stats: { pee: 0, poo: 0, baths: 0, injuries: 0, collapses: 0, refusals: 0, meals: 0, accidents: 0, learned: 0, lowest: 100, lowWhat: '' },
  };
}
// The save's version: a save of another version is refused whole (the page sets it aside and starts
// fresh). 2 (2026-12-05): logs and stones by size, felled trees, lean-tos for eight.
export const SAVE_V = 2;

/* ------------------------------ randomness ------------------------------ */
// One stream per system and actor, each drawn from the master seed by its name alone (step E1 of the
// course correction, ADR 0002), so a draw by one never moves another's: a trip an hour longer for one
// settler changes their own later draws and nobody else's. Made when first asked for, saved and restored
// with the game. The names:
//   settlers        - who the settlers are as they land (how well each pair gets on to start with)
//   life/<sid>      - a settler's accidents at work
//   learn/<sid>     - whether a mistake teaches a settler its lesson
//   fish/<sid>      - a fisher's catch
//   trap/<id>       - what a snare catches
//   decide/<sid>    - (E2) the seeded noise in a settler's choices
// A one-off fact about a thing is a keyed draw instead, from the seed and the thing's name, kept nowhere:
//   fell/<tree id>  - which way a felled tree's top lands
// Not here: the island and its plants (the island kit from the seed), the fruit patches (patches.js's
// own stream), the weather and a settler's tolerance or complaint (climate.js seedDraw).
export function rnd(sim, name) {
  return sim.R[name] || (sim.R[name] = makeRng(sim.seed).stream(name));
}
export const keyed = (sim, name) => keyedDraw(sim.seed, name);
// the streams of saves from before E1, one each for every settler and thing: not carried on
const OLD_STREAMS = ['life', 'work', 'learn', 'food', 'social'];

/* ------------------------------ helpers ------------------------------ */
// A line for the log and a speech bubble: both are messages on the event bus (bus.js).
export function event(sim, s, type, text) { emit(sim, { type, sid: s ? s.id : null, text }); }
export function say(sim, s, text, kind = 'say') { emit(sim, { type: 'say', sid: s.id, text, kind }); }
export const site = (sim, id) => sim.sites.find((x) => x.id === id);
// a building standing: finished and not taken down (W3d: a lean-to's site stays, `gone`, so its goal stays done)
export const built = (sim, type) => sim.sites.some((x) => x.type === type && x.done && !x.gone);
export function goalDone(sim, g) {
  const G = GOALS[g];
  if (G.food) return mealUnits(sim) >= foodTarget(sim);
  if (G.explore) return POIS.every((k) => known(sim, k));
  if (G.buckets) return (sim.buckets || []).length >= bucketsWant(sim);
  if (G.down) return sim.sites.some((x) => x.type === G.down && x.gone);   // a lean-to taken down (W3d)
  const need = {}; for (const b of G.builds) need[b] = (need[b] || 0) + 1;
  for (const b in need) if (sim.sites.filter((x) => x.type === b && x.done && x.goal === g).length < need[b]) return false;
  return true;
}
export const goalOpen = (sim, g) => GOALS[g].prereq.every((p) => goalDone(sim, p)) && !goalDone(sim, g);

/* food: batches with an expiry; the food store keeps them longer */
export function addFood(sim, kind, n) {
  if (n <= 0) return;
  const stored = built(sim, 'foodstore') || (kind === 'dried');
  const days = (stored ? TUNE.spoilStored : TUNE.spoil)[kind];
  sim.food.push({ kind, n, exp: sim.t + days * DAYS });
}
export const foodCount = (sim, kind) => sim.food.reduce((a, b) => a + (b.kind === kind ? b.n : 0), 0);
export function takeFood(sim, kind, n) {
  let got = 0;
  sim.food.sort((a, b) => a.exp - b.exp);
  for (const b of sim.food) { if (b.kind !== kind || got >= n) continue; const k = Math.min(b.n, n - got); b.n -= k; got += k; }
  sim.food = sim.food.filter((b) => b.n > 1e-9);
  return got;
}
export const mealUnits = (sim) => foodCount(sim, 'meal') + foodCount(sim, 'dried') + foodCount(sim, 'meat') * 2 + foodCount(sim, 'fish') * 1.5 + foodCount(sim, 'berries') / 3;
export const foodTarget = (sim) => TUNE.foodGoalDays * (sim.settlers.length + 1) * TUNE.mealsPerDay;

export function toolEff(sim, name) { return name ? sim.tools[name].cond / 100 : 1; }

/* ------------------------------ needs ------------------------------ */
const HEAVY = new Set(['chop', 'buck', 'mine', 'build', 'carry']);
const LIGHT = new Set(['forage', 'cook', 'trap', 'fish', 'tidy', 'bathe', 'shower', 'lever', 'talk', 'maintain', 'pick', 'walk', 'run', 'look', 'lash', 'swim', 'tread', 'drink', 'drinkw', 'fill', 'pour']);
const DIRTY = new Set(['chop', 'buck', 'mine', 'build', 'trap', 'forage', 'carry']);

export function moodTarget(sim, s) {
  let t = 62;
  if (s.sleep && s.sleep.place && s.sleep.place !== 'wild') t += s.sleep.place === 'bed' ? 10 : s.sleep.place === 'ground' ? 2 : 6;
  if (sim.t - s.ateHot < 10 * HOUR) t += 6;
  t -= badNightMood(sim, s);                              // a night past their tolerance (comfort.js)
  const rels = Object.values(s.rel).sort((a, b) => b - a).slice(0, 2);
  t += (rels.reduce((a, b) => a + b, 0) / Math.max(1, rels.length) - 50) / 4;
  if (s.cheerUntil > sim.t) t += 10;
  if (s.pondUntil > sim.t) t += 8;
  for (const k of ['health', 'energy', 'hunger', 'thirst', 'clean']) if (s.m[k] < 25) t -= 12;
  if (sim.stock && built(sim, 'latrine')) t += 2;
  if (s.role === 'leader' && s.act === 'sit') t += 8;
  if (s.sore > 30) t -= Math.min(10, s.sore / 12);       // a sore back from the bare ground
  return clamp(t, 5, 100);
}

export function drain(sim, s, dt) {   // exported for test-sim (a night's rest under the rain)
  const h = dt / HOUR, m = s.m, asleep = s.act === 'sleep' || s.act === 'collapsed';
  const act = s.act, heavy = HEAVY.has(act) || (s.carry && (act === 'walk' || act === 'run')), light = LIGHT.has(act);
  const con = 1 - 0.03 * (s.attrs.CON - 10);
  if (asleep) {
    // past their tolerance of heat or cold, the night rests less (item 9a, W2: comfort.js), and so does rain on
    // them (W3b-1: as degrees past it, wetDeg); the sums make the night's average when they wake (FX.wake)
    const past = sleepPast(sim, s), wd = wetDeg(rainOn(sim, s)), [rate, cap] = restPast(...TUNE.sleep[s.sleep ? s.sleep.place : 'ground'], past.deg + wd);
    if (m.energy < cap) m.energy = Math.min(cap, m.energy + rate * h);
    if (s.sleep) {
      s.sleep.cold = (s.sleep.cold || 0) + past.cold * h; s.sleep.hot = (s.sleep.hot || 0) + past.hot * h; s.sleep.hrs = (s.sleep.hrs || 0) + h;
      if (wd > 0) { s.sleep.wet = (s.sleep.wet || 0) + wd * h; s.sleep.wetH = (s.sleep.wetH || 0) + h; }
      // the rest it cost them (W3b-2, comfort.js nightOf): the energy an hour the place gives, less what it gave
      // past their tolerance, over the hours asleep (counted as it goes, so the rest caught up once the rain
      // stops does not hide it)
      if (s.sleep.lost != null) s.sleep.lost += (TUNE.sleep[s.sleep.place || 'ground'][0] - rate) * h;
    }
  } else m.energy -= (heavy ? TUNE.energyWork : light ? TUNE.energyLight : TUNE.energyIdle) * h * con * (act === 'run' ? 1.6 : 1);
  m.hunger -= (asleep ? TUNE.hungerSleep : TUNE.hungerAwake * (heavy ? 1.25 : 1)) * h;
  m.thirst -= (asleep ? TUNE.thirstSleep : TUNE.thirstAwake * (heavy ? TUNE.thirstHeavy : 1)) * h;
  m.bladder -= (asleep ? TUNE.bladderSleep : TUNE.bladderAwake) * h;
  m.bowel -= (asleep ? TUNE.bowelSleep : TUNE.bowelAwake) * h;
  m.clean -= (asleep ? TUNE.cleanSleep : DIRTY.has(act) ? TUNE.cleanDirty : TUNE.cleanAwake) * h;
  // sitting on the bare ground: dirtier, and sore for a while after
  const st = s.task && s.task.steps ? s.task.steps[s.task.i] : null;
  if ((act === 'sit' || act === 'eat' || act === 'rope') && st && st.ground) { m.clean -= TUNE.groundDirty * h; s.sore = (s.sore || 0) + dt / 60; s.groundMins = (s.groundMins || 0) + dt / 60; }
  else if (s.sore > 0) s.sore = Math.max(0, s.sore - TUNE.soreFade * h);
  m.health += (asleep ? TUNE.healSleep : heavy ? TUNE.healWork : TUNE.healIdle) * h * (m.hunger > 20 && m.thirst > 20 ? 1 : 0.2);
  const mt = moodTarget(sim, s);
  m.mood += clamp(mt - m.mood, -TUNE.moodRate * h, TUNE.moodRate * h);
  for (const k in m) m[k] = clamp(m[k], 0, 100);
  for (const k of ['health', 'energy', 'hunger', 'thirst', 'mood', 'clean']) {
    if (m[k] < s.stats.lowest) { s.stats.lowest = m[k]; s.stats.lowWhat = k; }
    if (!s.dayMin) s.dayMin = {};
    if (!(s.dayMin[k] <= m[k])) s.dayMin[k] = m[k];
  }

  // things that happen at zero
  if (m.bladder <= 0 || m.bowel <= 0) {
    const k = m.bladder <= 0 ? 'bladder' : 'bowel';
    m[k] = 100; m.clean = Math.max(0, m.clean - 40); m.mood = Math.max(0, m.mood - 15); s.stats.accidents++;
    event(sim, s, 'accident', s.name + ' had an accident.'); say(sim, s, 'Oh no. That was humiliating.', 'refuse');
  }
  if (!asleep && m.energy <= 0) {
    s.stats.collapses++; event(sim, s, 'collapse', s.name + ' collapsed from exhaustion and slept where they fell.');
    evidence(sim, s, 'overwork', true, 'collapsed from exhaustion');
    if (s.sleep && s.sleep.lateStart) evidence(sim, s, 'lateNight', true, 'collapsed after a late night', { delayed: true });
    replaceTask(sim, s, makeTask(sim, s, 'collapse'));
  } else if (!s.persevere && !(s.persevereUntil > sim.t) && (m.hunger <= 0 || m.thirst <= 0 || m.health <= 0)) {
    const why = m.hunger <= 0 ? 'hunger' : m.thirst <= 0 ? 'thirst' : 'injury';
    s.stats.collapses++; s.persevere = true; s.persevereUntil = sim.t + 6 * HOUR;
    event(sim, s, 'collapse', s.name + ' collapsed (' + why + ') and is dragging themselves back to camp.');
    say(sim, s, why === 'hunger' ? "Can't... think. Need food. Back to camp." : why === 'thirst' ? 'So dry... Water. Back to camp.' : 'I need to get back to camp.', 'refuse');
    evidence(sim, s, why === 'hunger' ? 'skipMeal' : why === 'thirst' ? 'thirst' : 'overwork', true, 'collapsed (' + why + ')');
    replaceTask(sim, s, makeTask(sim, s, 'persevere'));
  }
}

/* ------------------------------ movement ------------------------------ */
// Getting past what lies across the way (the CD, 2026-12-06: fallen logs to step or climb over, limbs
// held up to duck under or crawl under): zmh-anim's passes, placed by its contract (passPlace). Walking
// a path, a settler looks along the leg it is on for the nearest piece lying across it (setAcross, from
// updateObstacles); passFor picks the pass for its height over the ground where the leg crosses it. The
// settler walks to the pass's start (inserted into the path as a waypoint), turns square to the piece
// and plays the pass (s.pass, in the save: the move, where it crosses, which way, its clock in real
// seconds at 1x), moving from start to end as it plays; then it walks on. Assumed, not decided: a leg
// that meets the piece at more than 50 degrees off square, a pass no move makes (too high), a settler
// already inside the start, or one carrying a load for anything but a step-over, a duck at head height
// or a step up, walks over as before (the gait climbs onto the log).
export const PASS_COST_UNIT = WALK * 48 / NAV_CELL;
// What lies across the ways (lying pieces and low limbs), kept beside the sim rather than on it (a
// snapshot copies the sim's own fields), with a grid of the nav cells each piece crosses for the look
// ahead. A test can hand its own list to setAcross.
const ACROSS = new WeakMap();
export function setAcross(sim, pieces) {
  const grid = new Map();
  for (const p of pieces) {
    const L = Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]), n = Math.max(1, Math.ceil(L * 2)), seen = new Set();
    for (let i = 0; i <= n; i++) for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const c = sim.nav.cellOf(p.a[0] + (p.b[0] - p.a[0]) * i / n + ox * p.r, p.a[2] + (p.b[2] - p.a[2]) * i / n + oz * p.r);
      if (c < 0 || seen.has(c)) continue; seen.add(c);
      (grid.get(c) || grid.set(c, []).get(c)).push(p);
    }
  }
  ACROSS.set(sim, { pieces, grid });
}
// The low limbs still on standing trees (the CD: low branches across a path), found near the walk when
// it looks ahead rather than for the whole island (17,777 pieces on seed 1, 2.8 s to work out): the
// trees by nav cell (once an island), each tree's limbs in reach not yet cut, thicker than a stick and
// under 1.9 m somewhere, cached by how many are cut. Assumed, not decided: under a standing tree's limb
// a settler ducks only at head height (duck-head); a lower limb stays part of the tree, walked through
// as before, and none of them costs the router anything (a duck is about a step's time).
const TREE_GRID = new WeakMap(), OVERHEAD = new Map();   // (ROCK_GRID below)
function treesNear(sim, c) { return near3(sim, c, TREE_GRID, sim.isl.trees); }
// the things of a list (trees, rocks) in a nav cell and its eight neighbours, by a grid made once an island
function near3(sim, c, grids, list) {
  let G = grids.get(sim.isl);
  if (!G) { G = new Map(); for (const t of list) { const k = sim.nav.cellOf(t.x, t.z); if (k >= 0) (G.get(k) || G.set(k, []).get(k)).push(t); } grids.set(sim.isl, G); }
  const out = [], NW = sim.nav.NW, cx = c % NW, cz = (c - cx) / NW;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const g = G.get((cz + dz) * NW + cx + dx); if (g && cx + dx >= 0 && cx + dx < NW) out.push(...g); }
  return out;
}
// Walking round what stands in the way (the trunks and stumps of trees, and loose rocks, which the
// walking map's 4 m cells cannot see): a leg that would pass within a body's breadth of one gets a
// waypoint beside it, on the side the leg already passes. Assumed, not decided: a boulder is walked
// round, not stepped up onto (the island's are at most 0.47 m high and 1.3 m long, and zmh-anim's
// step-up is made for a ledge 3 m deep, ending 1.5 m past its edge); step-up waits for ledges. A leg
// that ends at the thing (a tree to fell, a rock to quarry) or starts beside it goes straight.
const ROCK_GRID = new WeakMap(), SOLID_CLEAR = 0.3, SOLID_SIDE = 0.45;
export function solidsNear(sim, c) {
  const out = [];
  for (const t of treesNear(sim, c)) out.push({ x: t.x, z: t.z, r: treePieces(sim.isl, t).baseDia / 2 });
  for (const k of near3(sim, c, ROCK_GRID, sim.isl.rocks)) {
    const n = rockBlocks(k.s), left = sim.world.rocks[k.id] ?? n; if (left <= 0) continue;
    out.push({ x: k.x, z: k.z, r: 0.62 * 1.35 * k.s * Math.cbrt(Math.max(0.15, left / n)) });   // as render.js draws it
  }
  return out;
}
function detourAhead(sim, s, q) {
  const dx = q.x - s.x, dz = q.z - s.z, L = Math.hypot(dx, dz);
  if (L < 1e-6) return null;
  const ux = dx / L, uz = dz / L, look = Math.min(L, PASS_LOOK), cells = new Set();
  for (let d = 0; d <= look + 1; d += 0.5) { const c = sim.nav.cellOf(s.x + ux * Math.min(d, look), s.z + uz * Math.min(d, look)); if (c >= 0) cells.add(c); }
  const seen = new Set(); let best = null;
  for (const c of cells) for (const o of solidsNear(sim, c)) {
    const key = o.x + ',' + o.z; if (seen.has(key)) continue; seen.add(key);
    const t = (o.x - s.x) * ux + (o.z - s.z) * uz, side = (o.x - s.x) * -uz + (o.z - s.z) * ux;
    if (t < 0.3 || t > look || Math.abs(side) >= o.r + SOLID_CLEAR) continue;
    if (Math.hypot(q.x - o.x, q.z - o.z) < o.r + 0.6 || Math.hypot(s.x - o.x, s.z - o.z) < o.r + SOLID_CLEAR) continue;
    if (!best || t < best.t) best = { o, t, side };
  }
  if (!best) return null;
  const { o } = best, sg = best.side > 0 ? -1 : 1;   // pass on the side the leg is already on
  for (const k of [sg, -sg]) {
    const w = { x: o.x - uz * k * (o.r + SOLID_SIDE), z: o.z + ux * k * (o.r + SOLID_SIDE) };
    if (Number.isFinite(sim.nav.costAt(w.x, w.z))) return w;
  }
  return null;
}
function overheadOf(sim, t) {
  if (sim.world.felled[t.id] || sim.world.fallen[t.id]) return [];
  const cut = sim.world.limbs[t.id] ? sim.world.limbs[t.id].n : 0, ck = sim.isl.seed + ':' + t.id + ':' + cut;
  if (OVERHEAD.has(ck)) return OVERHEAD.get(ck);
  const Ls = treeLimbs(sim.isl, t), out = [];
  if (cut < Ls.length) {
    const P = treePieces(sim.isl, t).pieces, g = heightAt(sim.isl, t.x, t.z);
    for (const L of Ls.slice(cut)) for (const i of L.pieces) {
      const q = P[i]; if (q.key[0] === 'K' || Math.min(q.a[1], q.b[1]) - q.dia / 2 > 1.9) continue;
      out.push({ key: q.key, r: q.dia / 2, a: [q.a[0], g + q.a[1], q.a[2]], b: [q.b[0], g + q.b[1], q.b[2]], tree: t.id });
    }
  }
  OVERHEAD.set(ck, out);
  return out;
}   // a nav cost per second lost (a cell's cost is its slowness)
const PASS_LOOK = 8, PASS_SQUARE = Math.cos(50 * Math.PI / 180), CARRY_PASSES = new Set(['step-over', 'duck-head', 'step-up', 'stairs', 'stairs-down']);
const REAL_S = 48;                                     // game seconds per real second at 1x
function crossingAhead(sim, s, q) {
  const dx = q.x - s.x, dz = q.z - s.z, L = Math.hypot(dx, dz), A = ACROSS.get(sim);
  if (L < 1e-6 || !A) return null;
  const ux = dx / L, uz = dz / L, look = Math.min(L, PASS_LOOK), near = new Set();
  const cells = new Set();
  for (let d = 0; d <= look + 1; d += 0.5) { const c = sim.nav.cellOf(s.x + ux * Math.min(d, look), s.z + uz * Math.min(d, look)); if (c >= 0) cells.add(c); }
  const trees = new Set();
  for (const c of cells) { const g = A.grid.get(c); if (g) for (const p of g) near.add(p); for (const t of treesNear(sim, c)) trees.add(t); }
  for (const t of trees) for (const p of overheadOf(sim, t)) near.add(p);
  // the crossings along the leg, nearest first; a standing tree's limb counts only where it is ducked
  // under at head height (above), so a lower one is passed by and the next crossing looked at
  const hits = [];
  for (const p of near) {
    const ax = p.a[0], az = p.a[2], bx = p.b[0] - ax, bz = p.b[2] - az;
    const den = ux * bz - uz * bx; if (Math.abs(den) < 1e-9) continue;
    const ox = ax - s.x, oz = az - s.z, tl = (ox * bz - oz * bx) / den, tp = (ox * uz - oz * ux) / den;
    if (tl < 0 || tl > look || tp < 0 || tp > 1) continue;
    hits.push({ p, d: tl, tp });
  }
  hits.sort((u, v) => u.d - v.d);
  for (const best of hits) {
    const c = placeCrossing(sim, s, best, ux, uz);
    if (c !== 'skip') return c;
  }
  return null;
}
function placeCrossing(sim, s, best, ux, uz) {
  const p = best.p, bx = p.b[0] - p.a[0], bz = p.b[2] - p.a[2], bl = Math.hypot(bx, bz) || 1;
  let nx = -bz / bl, nz = bx / bl; if (nx * ux + nz * uz < 0) { nx = -nx; nz = -nz; }
  const cx = p.a[0] + bx * best.tp, cz = p.a[2] + bz * best.tp, g = heightAt(sim.isl, cx, cz), y = p.a[1] + (p.b[1] - p.a[1]) * best.tp - g;
  const sc = (s.look && s.look.height) || 1, name = passFor({ under: Math.max(0, y - p.r), top: y + p.r }, sc);
  if (p.tree != null && name !== 'duck-head') return 'skip';
  if (!name || name === 'walk' || nx * ux + nz * uz < PASS_SQUARE || (s.carry && !CARRY_PASSES.has(name))) return null;
  const wall = name === 'step-over' || name === 'climb-over', at = { x: cx - (wall ? nx * p.r : 0), y: g, z: cz - (wall ? nz * p.r : 0) };
  const P = passPlace(name, at, Math.atan2(nz, nx), sc);
  if ((P.start.x - s.x) * nx + (P.start.z - s.z) * nz < 0.2) return null;   // already inside the start
  return { d: best.d, name, at, yaw: P.yaw, sc, start: { x: P.start.x, z: P.start.z }, end: { x: P.end.x, z: P.end.z }, period: P.period };
}
// Getting up onto and down off the island's rock ledges (the CD, 2026-12-07: rocks and ledges, step up
// or climb; new islands only): along the leg, the nearest side of a ledge within the look. Its pass is
// zmh-anim's for the height there (passFor { rise } going up, { drop } coming down), made for that
// height (passPlace's h), placed where the leg meets the side, square to it; a drop of up to 0.45 m and a
// rise of up to 0.12 m are walked (the gait steps down or up onto surfaceAt). The walker squares up at
// the start whatever angle it came at, turning on the spot first (s.pass.t starts below 0; the gait
// turns a standing figure): a climb down starts on the top facing the ledge, so it turns round.
// Assumed, not decided: a ledge is gone up only where the leg's way off it is passable too, never
// within LEDGE_EDGE of a corner, and with a load only by a step up; otherwise, and where no pass fits
// the height (zmh-anim's step-up fits 0.12-0.32 m, its climbs 0.95-1.02 m), the walker goes round the
// ledge by its nearest corner. Coming down with no pass that fits, it walks off.
const LEDGE_EDGE = 0.6, LEDGE_SIDE = 0.8, TURN_S = 1.2;
function ledgeWay(s, c, sc) {
  const name = c.up ? passFor({ rise: c.rise }, sc) : passFor({ drop: c.rise }, sc);
  if (name === 'walk') return 'walk';
  if (!name || c.edge < LEDGE_EDGE || (s.carry && !CARRY_PASSES.has(name))) return null;
  return name;
}
function ledgeAhead(sim, s, q) {
  const isl = sim.isl; if (!isl.ledges || !isl.ledges.length) return null;
  const L = Math.hypot(q.x - s.x, q.z - s.z); if (L < 1e-6) return null;
  const X = ledgeCrossings(isl, s, q), h = X[0];
  if (!h || h.d > Math.min(L, PASS_LOOK)) return null;
  const sc = (s.look && s.look.height) || 1;
  let name = ledgeWay(s, h, sc);
  if (name && h.up) { const out = X.find((c) => c.ledge === h.ledge && !c.up); if (out && !ledgeWay(s, out, sc)) name = null; }
  // no way up: round it; and where the leg never comes down off it, the point it heads for is on the top
  // (the router's path runs through a ledge's cells at the price of walking round), out of reach
  if (!name) return h.up ? { d: h.d, way: roundLedge(sim, s, q, h.ledge), onTop: !X.some((c) => c.ledge === h.ledge && !c.up) } : null;
  if (name === 'walk') return null;
  const at = { x: h.x, y: heightAt(isl, h.x, h.z), z: h.z }, yaw = Math.atan2(-h.nz, -h.nx), k = h.rise / sc;
  const P = passPlace(name, at, yaw, sc, k);
  return { d: h.d, name, at, yaw, sc, h: k, turn: true, start: { x: P.start.x, z: P.start.z }, end: { x: P.end.x, z: P.end.z }, period: P.period };
}
// Up or down the steps the settlers built (steps.js): the path takes the flight as a link from its
// pass's start to its end; within the look of the start the walker plays zmh-anim's stairs (or
// stairs-down) made for the flight as built, scaled to the walker (the kit's flight is at scale 1), at
// riser 0 and up the flight, turning first to face the way it goes.
export const facing = (name, yaw) => (name === 'stairs-down' ? yaw + Math.PI : yaw);
function stairAhead(sim, s, q) {
  const L = sim.nav.links.find((k) => k.id === q.link), x = L && site(sim, L.site);
  if (!x || !x.done) return null;
  const F = x.stair, sc = (s.look && s.look.height) || 1, h = { rises: F.rises.map((r) => r / sc), tread: F.tread / sc }, at = { x: F.x, y: F.y, z: F.z };
  const P = passPlace(L.name, at, F.yaw, sc, h);
  return { d: Math.hypot(P.start.x - s.x, P.start.z - s.z), name: L.name, at, yaw: F.yaw, sc, h, turn: true, start: { x: P.start.x, z: P.start.z }, end: { x: P.end.x, z: P.end.z }, period: P.period };
}
// Round a ledge: the corner (LEDGE_SIDE out from it) that the walker can see and that makes the way on
// shortest; the next look takes it on from there.
function roundLedge(sim, s, q, Lg) {
  const c = Math.cos(Lg.yaw), sn = Math.sin(Lg.yaw), a = Lg.len / 2 + LEDGE_SIDE, b = Lg.depth / 2 + LEDGE_SIDE;
  let best = null, bd = Infinity;
  for (const [u, v] of [[a, b], [a, -b], [-a, b], [-a, -b]]) {
    const w = { x: Lg.x + u * c - v * sn, z: Lg.z + u * sn + v * c }, d0 = Math.hypot(w.x - s.x, w.z - s.z);
    if (d0 < 0.5 || !Number.isFinite(sim.nav.costAt(w.x, w.z)) || ledgeCrossings(sim.isl, s, w).some((x) => x.ledge === Lg)) continue;
    const d = d0 + Math.hypot(q.x - w.x, q.z - w.z);
    if (d < bd) { bd = d; best = w; }
  }
  return best;
}
// One tick of a pass under way: the clock runs in real seconds at 1x, the settler moves from the start
// to the end in step with it, and when it ends the walk goes on from the end (waypoints the pass has
// carried the settler past, behind the line it crossed, are dropped).
function advancePass(sim, s, dt) {
  const P = s.pass;
  P.t = Math.min(P.period, P.t + dt / REAL_S);
  if (P.t < 0) { s.x = P.start.x; s.z = P.start.z; s.yaw = facing(P.name, P.yaw); s.speed = 0; s.act = 'pass'; return; }   // turning to face it
  const k = P.t / P.period;
  s.x = P.start.x + (P.end.x - P.start.x) * k; s.z = P.start.z + (P.end.z - P.start.z) * k;
  s.yaw = facing(P.name, P.yaw); s.speed = 0; s.act = 'pass';
  if (P.t < P.period) return;
  s.pass = null;
  if (P.name === 'bed-out') s.bed = null;   // out of bed (bedOut)
  const st = s.task && s.task.steps[s.task.i];
  if (st && st.do === 'go' && st.path) {
    // the way the pass went (a climb down faces back the way it goes), past the waypoints behind it
    const tx = P.end.x - P.start.x, tz = P.end.z - P.start.z, tl = Math.hypot(tx, tz) || 1;
    const nx = tl > 1e-6 ? tx / tl : Math.cos(P.yaw), nz = tl > 1e-6 ? tz / tl : Math.sin(P.yaw);
    while (st.pi < st.path.length - 1 && (st.path[st.pi].x - P.at.x) * nx + (st.path[st.pi].z - P.at.z) * nz < 0.5) st.pi++;
  }
}
function moveAlong(sim, s, step, dt) {
  if (!step.path && step.straight) { step.path = straightPath(sim, s, step.to); step.pi = 0; step.cross = null; step.look = null; }
  if (!step.path && step.wade) {
    // a wade goes where the walking map cannot (the sea is not walkable): straight to its end from the
    // water or the beach spot, and by the map to the beach spot first from anywhere else (a wash taken
    // up again after something else). Out of the water needs no wade: findPath starts at the nearest
    // walkable cell
    const shore = sim.lay.bath, on = onPier(sim, s), from = !on && (Math.hypot(s.x - shore.x, s.z - shore.z) < 2 || !Number.isFinite(sim.nav.costAt(s.x, s.z)));
    step.path = on ? [{ x: on.x, z: on.z }, ...(findPath(sim.nav, on, shore) || [])] : from ? [] : (findPath(sim.nav, s, shore) || []);
    step.path.push({ x: step.to.x, z: step.to.z }); step.pi = 0; step.cross = null; step.look = null;
  }
  if (!step.path) {
    const to = step.toId != null ? sim.settlers[step.toId] : step.to;
    step.path = cabinRoute(sim, s, to);
    if (step.path === undefined) {
      step.path = pierRoute(sim, s, to, step.pier);
      if (step.path === undefined) step.path = findPath(sim.nav, s, to) || null;
      if (step.path) step.path = roundCabins(sim, s, step.path);   // a walk past a cabin goes round it
    }
    step.pi = 0; step.cross = null; step.look = null;
    if (!step.path) return 'fail';
  }
  // a way up or down steps that are no longer there (a load from before they were): plan again
  const nq = step.path[step.pi];
  if (nq && nq.link != null && !sim.nav.links.some((k) => k.id === nq.link)) { step.path = null; return 'go'; }
  // the pace of the ground itself (nav.base): what a log or a ledge adds to a cell (setObstacles) is
  // the router's price for its pass, paid in the pass's own time, not a slower walk round it
  const c0 = sim.nav.cellOf(s.x, s.z), terrain = c0 < 0 ? Infinity : sim.nav.base[c0];
  const mob = Math.max(0.45, Math.min(1, eff(s.m.energy) * 0.5 + 0.5) * Math.min(1, eff(s.m.health) * 0.6 + 0.4));
  let sp = (step.run ? 2.2 : 1) * WALK * mob / (Number.isFinite(terrain) ? terrain : 2.5) * (s.carry ? (s.carry.drag ? DRAG_PACE : 0.85) : 1) * (s.persevere ? 0.5 : 1);
  if (isDark(sim)) sp *= 0.85;
  let left = sp * dt, moved = 0;
  if (!step.cross && step.pi < step.path.length) {
    // look again when the leg changes or every 3 m along it (the look reaches 8 m, a start lies 2 m
    // short); where it last looked is kept in the step, so a loaded game looks when the unbroken one
    // would have (a throttle held beside the sim made a restored run diverge)
    const lk = step.look;
    if (!lk || lk.pi !== step.pi || Math.hypot(s.x - lk.x, s.z - lk.z) >= 3) for (let again = 0; again < 8; again++) {
      step.look = { pi: step.pi, x: s.x, z: s.z };
      const w = detourAhead(sim, s, step.path[step.pi]);
      if (w) step.path.splice(step.pi, 0, w);
      const q = step.path[step.pi], c0 = crossingAhead(sim, s, q), g = ledgeAhead(sim, s, q);
      const c = g && (!c0 || g.d < c0.d) ? g : c0;
      if (c && c.onTop) {
        // a point on top of a ledge with no way up (each corner would send the walker to the other, for
        // hours: seed 5, 2026-12-10): on to the next point, looked at again; the walk's end there, its
        // corner nearest the way on instead
        if (step.pi < step.path.length - 1) { step.path.splice(step.pi, 1); continue; }
        if (c.way) step.path[step.pi] = c.way;
      } else if (c && c.way) step.path.splice(step.pi, 0, c.way);
      else if (c && c.name) { step.path.splice(step.pi, 0, { x: c.start.x, z: c.start.z, cross: true }); step.cross = c; }
      else if (q.link != null && Math.hypot(q.x - s.x, q.z - s.z) <= PASS_LOOK) {
        // the start of a flight of steps: the walker's own start for it, then the flight
        const f = stairAhead(sim, s, q);
        if (f) { step.path[step.pi] = { x: f.start.x, z: f.start.z, cross: true, link: q.link }; step.cross = f; }
      }
      break;
    }
  }
  while (left > 1e-6 && step.pi < step.path.length) {
    const q = step.path[step.pi], dx = q.x - s.x, dz = q.z - s.z, d = Math.hypot(dx, dz);
    if (q.cross && step.cross && d <= left) {
      // at the start of a pass: it takes over from here (execStep plays it)
      s.x = q.x; s.z = q.z; moved += d; step.pi++;
      const c = step.cross; step.cross = null; step.look = null;
      const face = facing(c.name, c.yaw), turn = c.turn ? -TURN_S * Math.abs(Math.atan2(Math.sin(face - s.yaw), Math.cos(face - s.yaw))) / Math.PI : 0;
      s.pass = { name: c.name, at: c.at, yaw: c.yaw, sc: c.sc, start: c.start, end: c.end, period: c.period, t: turn };
      if (c.h != null) s.pass.h = c.h;
      s.speed = moved / dt; s.act = 'pass'; s.yaw = face;
      return 'go';
    }
    const x0 = s.x, z0 = s.z;
    if (d <= left) { s.x = q.x; s.z = q.z; left -= d; moved += d; step.pi++; }
    else { s.x += dx / d * left; s.z += dz / d * left; moved += left; left = 0; }
    if (!step.wet) tread(sim, x0, z0, s.x, s.z);   // no path worn through the pond
    if (d > 1e-4) s.yaw = Math.atan2(dz, dx);
  }
  s.speed = moved / dt;
  s.act = step.run ? 'run' : 'walk';
  if (step.pi >= step.path.length) { s.speed = 0; return 'done'; }
  return 'go';
}

// The way to `to` when a pier is part of it (undefined when none is): off a pier by its root, back
// along it as it was come out; out along one from its root, straight, the last leg (the sea is not on
// the walking map). pierId: the pier `to` is on.
function pierRoute(sim, s, to, pierId) {
  const on = onPier(sim, s), dest = pierId != null ? site(sim, pierId) : null;
  if (!on && !dest) return undefined;
  if (on && dest && on === dest) return [{ x: to.x, z: to.z }];
  const out = []; let from = s;
  if (on) { const r = { x: on.x, z: on.z }; out.push(r); from = r; }
  // to a metre up the beach from the root, then out along the pier
  const foot = dest ? { x: dest.x - dest.pier.ux, z: dest.z - dest.pier.uz } : to;
  const p = findPath(sim.nav, from, foot);
  if (!p) return null;
  out.push(...p);
  if (dest) out.push({ x: dest.x, z: dest.z }, { x: to.x, z: to.z });
  return out;
}

// Trodden ground: every metre walked wears the 2 m cell it crosses (sampled each half metre), so
// paths, the camp's yard and the ways to work wear down where the settlers actually go. Kept in the
// save as world.wear { cell index: 0..1 }, thousandths; the grass takes it back slowly (worldHourly).
function tread(sim, x0, z0, x1, z1) {
  const isl = sim.isl, C = isl.CELL, L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L * 2)), per = TUNE.wearPerM * L / n;
  if (L < 1e-6) return;
  const wear = sim.world.wear;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, cx = Math.floor((x0 + (x1 - x0) * f) / C), cz = Math.floor((z0 + (z1 - z0) * f) / C);
    if (cx < 0 || cz < 0 || cx >= isl.W || cz >= isl.H) continue;
    const k = cz * isl.W + cx;
    wear[k] = Math.min(1, Math.round(((wear[k] || 0) + per) * 1e4) / 1e4);
  }
}

/* ------------------------------ steps ------------------------------ */
function workRate(sim, s, st) {
  let r = 1;
  for (const k of st.meters || ['energy', 'health']) r *= eff(s.m[k]);
  r *= 0.85 + 0.15 * Math.min(1.2, eff(s.m.mood));
  if (st.attr) r *= 0.75 + 0.05 * (s.attrs[st.attr] - 10);
  if (st.tool) r *= toolEff(sim, st.tool);
  if (st.outdoor !== false && isDark(sim) && st.act !== 'sleep' && st.act !== 'collapsed') r *= 0.6;
  if (st.role && st.role !== s.role) r *= 0.75;
  if (st.slow) r *= st.slow;
  return Math.max(0.05, r);
}

function execStep(sim, s, dt) {
  const T = s.task, st = T.steps[T.i];
  if (!st) return 'done';
  if (s.pass) { advancePass(sim, s, dt); return 'busy'; }
  // in a bed and called to something else (a need, a task in its place, a sleep cut short): out of bed
  // first, the way they got in backwards
  if (s.bed && !st.inBed) { bedOut(sim, s); return 'busy'; }
  if (st.do === 'go') {
    // where the walk began and the time spent on it (a walk put aside for a need and resumed later counts
    // only its walking), for the leader's statistics (colony.js noteLeg)
    if (!st.w0) { st.w0 = [s.x, s.z]; st.wt = 0; }
    st.wt += dt;
    const r = moveAlong(sim, s, st, dt);
    if (r === 'fail') return 'fail';
    if (r === 'done') noteLeg(sim, s, st, T);
    return r === 'done' ? 'next' : 'busy';
  }
  if (st.do === 'climb') {
    // up or down the pier's ladder (pier.js ladderOf): zmh-anim's ladder pass made for its height,
    // scaled to the climber; done once the pass has ended
    if (st.began) return 'next';
    const x = site(sim, st.site); if (!x || !x.done || !x.pier) return 'fail';
    const D = ladderOf(x.pier), sc = (s.look && s.look.height) || 1, name = st.down ? 'ladder-down' : 'ladder-up', h = D.h / sc;
    const P = passPlace(name, D.at, D.yaw, sc, h);
    const face = facing(name, D.yaw), turn = -TURN_S * Math.abs(Math.atan2(Math.sin(face - s.yaw), Math.cos(face - s.yaw))) / Math.PI;
    s.x = P.start.x; s.z = P.start.z;
    s.pass = { name, at: D.at, yaw: D.yaw, sc, h, start: { x: P.start.x, z: P.start.z }, end: { x: P.end.x, z: P.end.z }, period: P.period, t: turn };
    st.began = sim.t; s.speed = 0; s.act = 'pass'; s.yaw = face;
    return 'busy';
  }
  if (st.do === 'pass') {
    // a pass the brain placed itself (zmh-anim's swim-off and swim-stand: brain.js pondSwim), its floor
    // at.y and made for h, played from where the settler is: done once it has ended
    if (st.began) { if (st.fx) FX[st.fx](sim, s, st, T); return 'next'; }
    const sc = (s.look && s.look.height) || 1, P = passPlace(st.name, st.at, st.yaw, sc, st.h);
    s.x = P.start.x; s.z = P.start.z;
    s.pass = { name: st.name, at: { ...st.at }, yaw: st.yaw, sc, h: st.h, start: { x: P.start.x, z: P.start.z }, end: { x: P.end.x, z: P.end.z }, period: P.period, t: 0 };
    // into a bed (brain.js sleepSpot): which, and where they got in, until they are out again
    if (st.name === 'bed-in') s.bed = { i: st.bed, at: { ...st.at }, yaw: st.yaw, h: { ...st.h } };
    st.began = sim.t; s.speed = 0; s.act = 'pass'; s.yaw = facing(st.name, st.yaw);
    return 'busy';
  }
  if (st.do === 'windows') {
    // a shore cabin's windows seen to before getting into bed (windowSteps): the walks and shutters spliced in
    // after this step
    T.steps.splice(T.i + 1, 0, ...windowSteps(sim, s, st.cabin, st.back));
    return 'next';
  }
  if (st.do === 'swim') {
    // swimming (zmh-anim's swim, a stroke in place): along the waypoints at SWIM.speed at the swimmer's
    // scale, in real metres a second (REAL_S game seconds each), at the surface st.y
    if (st.pi == null) st.pi = 0;
    const sc = (s.look && s.look.height) || 1;
    let left = SWIM.speed * sc / REAL_S * dt, moved = 0;
    while (left > 1e-9 && st.pi < st.path.length) {
      const q = st.path[st.pi], dx = q.x - s.x, dz = q.z - s.z, d = Math.hypot(dx, dz);
      if (d > 1e-4) s.yaw = Math.atan2(dz, dx);
      if (d <= left) { s.x = q.x; s.z = q.z; left -= d; moved += d; st.pi++; }
      else { s.x += dx / d * left; s.z += dz / d * left; moved += left; left = 0; }
    }
    s.speed = moved / dt; s.act = 'swim';
    if (st.pi >= st.path.length) { s.speed = 0; return 'next'; }
    return 'busy';
  }
  if (st.do === 'work') {
    s.speed = 0; s.act = st.act; const fc = st.faceSid != null ? sim.settlers.find((q) => q.id === st.faceSid) : st.face; if (fc) s.yaw = Math.atan2(fc.z - s.z, fc.x - s.x);
    if (st.tool && sim.tools[st.tool].by !== s.id) {
      if (sim.tools[st.tool].by != null) { if (!st.optTool) return 'fail'; st.tool = null; st.slow = 0.6; }
      else sim.tools[st.tool].by = s.id;
    }
    if (!st.began) { st.began = sim.t; if (st.start && FX[st.start](sim, s, st, T) === false) return 'fail'; }
    const rate = workRate(sim, s, st);
    st.done = (st.done || 0) + dt * rate;
    if (st.each && FX[st.each](sim, s, st, T, dt, rate) === false) return 'fail';
    if (st.tool) sim.tools[st.tool].cond = Math.max(TUNE.toolFloor, sim.tools[st.tool].cond - TUNE.toolWear * dt / HOUR);
    if (st.heavy || HEAVY.has(st.act)) maybeInjure(sim, s, st, dt);
    const finished = st.until ? UNTIL[st.until](sim, s, st) : st.done >= st.mins * 60;
    if (finished) {
      if (st.tool && sim.tools[st.tool].by === s.id) sim.tools[st.tool].by = null;
      if (st.fx && FX[st.fx](sim, s, st, T) === false) return 'fail';
      return 'next';
    }
    return 'busy';
  }
  return 'next';
}

// Out of a bed (phase 3, item 8c-ii): zmh-anim's bed-out from where the settler got in (s.bed), whatever
// takes them out of it; s.bed is cleared when it ends (advancePass).
function bedOut(sim, s) {
  const B = s.bed, sc = (s.look && s.look.height) || 1, P = passPlace('bed-out', B.at, B.yaw, sc, B.h);
  s.x = P.start.x; s.z = P.start.z;
  s.pass = { name: 'bed-out', at: { ...B.at }, yaw: B.yaw, sc, h: { ...B.h }, start: { x: P.start.x, z: P.start.z }, end: { x: P.end.x, z: P.end.z }, period: P.period, t: 0 };
  s.speed = 0; s.act = 'pass'; s.yaw = B.yaw;
}

function maybeInjure(sim, s, st, dt) {
  // the risks the beliefs warn of, taken at heavy work today (beliefs.js: unhurt by evening, they count against)
  const lead = sim.settlers.find((x) => x.role === 'leader') || s, dull = st.tool && sim.tools[st.tool].cond < 65;
  if (s.m.energy < 30) risked(s, 'overwork', 'worked on empty and came to no harm');
  if (isDark(sim)) risked(s, 'farAtDusk', 'worked after dark and came to no harm');
  if (dull) risked(lead, 'dullTools', 'dull tools in use and nobody hurt');
  const p = TUNE.injuryPerHour * dt / HOUR * (1 + 3 * (1 - Math.min(1, eff(s.m.energy))) + (isDark(sim) ? 2 : 0) + (s.attrs.DEX < 12 ? 0.3 : 0));
  const R = rnd(sim, 'life/' + s.id);
  if (R.next() < p) {
    const dmg = 8 + R.next() * 20;
    s.m.health = Math.max(0, s.m.health - dmg); s.stats.injuries++;
    event(sim, s, 'injury', s.name + ' was hurt while working (' + st.act + ', -' + dmg.toFixed(0) + ' health).');
    say(sim, s, s.m.energy < 30 ? 'Argh! My hands are shaking, I should have stopped.' : 'Ouch! That one hurt.', 'refuse');
    if (s.m.energy < 30) evidence(sim, s, 'overwork', true, 'hurt working on empty');
    if (isDark(sim)) evidence(sim, s, 'farAtDusk', true, 'hurt working after dark');
    if (dull) evidence(sim, lead, 'dullTools', true, (lead === s ? 'hurt' : s.name + ' hurt') + ' with a dull ' + st.tool);
  }
}

export function dropCarry(sim, s) {
  if (!s.carry) return;
  if (s.carry.buckets) setBucketsDown(sim, s, s.x, s.z);   // buckets put down where they are, water and all
  else if (s.carry.food) addFood(sim, s.carry.item, s.carry.n);
  else if (countOf(s.carry.load)) sim.piles.push({ id: sim.nextId++, x: s.x, z: s.z, load: s.carry.load });
  s.carry = null;
}

// how many buckets the camp wants: the leader's count, or a first pair for a goal put on the board by hand
export const bucketsWant = (sim) => Math.max(sim.bucketsWanted || 0, TUNE.bucketsFirst);
// who carries bucket id, or null
export const carriedBy = (sim, id) => sim.settlers.find((q) => q.carry && q.carry.buckets && q.carry.buckets.includes(id)) || null;
function setBucketsDown(sim, s, x, z) {
  for (const id of s.carry.buckets) { const b = sim.buckets.find((q) => q.id === id); if (b) { b.x = x; b.z = z; } }
  s.carry = null;
}
function releaseTask(sim, s, T) {
  if (T && T.makings) { addTo(sim.stock, 'plank', 1); addTo(sim.stock, 'rope', 1); T.makings = false; }   // a bucket left half made: its plank and rope back on the stack
  if (!T) return;
  // a shower left part way: its valve shut again (assumed: nobody leaves the water running)
  if (T.tub != null && sim.tubs && sim.tubs[T.tub]) sim.tubs[T.tub].open = 0;
  if (T.horses) { sim.piles.push({ id: sim.nextId++, x: s.x, z: s.z, load: T.horses }); T.horses = null; }   // a log left on the sawhorses
  for (const k in sim.tools) if (sim.tools[k].by === s.id) sim.tools[k].by = null;
  for (const k in sim.world.reserved) if (sim.world.reserved[k] === s.id) delete sim.world.reserved[k];
}

function runSettler(sim, s, dt) {
  if (s.aboard) return;   // in the boat: the trip moves them (stepBoat)
  if (!s.task) { think(sim, s); if (!s.task) return; }
  if (sim.tick % 30 === s.id % 30) checkInterrupts(sim, s);
  const r = execStep(sim, s, dt);
  if (r === 'next') { s.task.i++; if (s.task.i >= s.task.steps.length) { finishTask(sim, s, true); } }
  else if (r === 'fail') finishTask(sim, s, false);
  else if (r === 'done') finishTask(sim, s, true);
  else if (sim.t - s.task.started > 12 * HOUR && s.task.kind !== 'sleep' && s.task.kind !== 'collapse') {
    event(sim, s, 'abandon', s.name + ' gave up on "' + s.task.label + '" (too long).'); finishTask(sim, s, false);
  }
}
function finishTask(sim, s, ok) {
  const T = s.task;
  releaseTask(sim, s, T);
  noteTask(sim, s, T);
  if (!ok) { dropCarry(sim, s); if (T) event(sim, s, 'fail', null); }
  if (T && T.kind === 'sleep' || T && T.kind === 'collapse') { s.sleep = s.sleep ? { ...s.sleep, end: sim.t } : null; }
  if (T && T.kind === 'persevere') s.persevere = false;
  s.task = null; s.act = 'idle';
}
export function replaceTask(sim, s, T2) {
  if (s.task) { releaseTask(sim, s, s.task); dropCarry(sim, s); }
  s.task = T2; T2.started = sim.t;
}
export function preempt(sim, s, T2) {
  const T = s.task;
  if (T && T.kind !== 'collapse' && T.kind !== 'persevere') {
    releaseTask(sim, s, T);
    // resume by walking back: a job interrupted at its work (a meal, bedtime) is picked up where it
    // was left, so the walk to it comes first (without this, a chop resumed by the fire was chopped
    // at the fire: 18% of all chopping, traced 2026-12-05)
    if (T.steps[T.i] && T.steps[T.i].do === 'work' && T.i > 0 && T.steps[T.i - 1].do === 'go') T.i--;
    const st = T.steps[T.i]; if (st && st.do === 'go') { st.path = null; st.cross = null; st.look = null; }
    if (s.carry && s.carry.load && T.keepCarry) setLoadDown(sim, s, T);
    if (!s.carry || T.keepCarry) s.plan.unshift(T); else { dropCarry(sim, s); }
  }
  s.task = T2; T2.started = sim.t;
}
// A haul interrupted by a need (item 8c-i½, the CD's call 2026-12-09): the logs or stone are set down where
// the settler stands, held for the haul, and the haul resumes by walking back and picking them up. Kept in
// hand through a shower, a meal and a night's sleep, a dragged medium log cost hours at half a walk (8c-i's
// soak). Food and buckets stay in hand: food is eaten from the hand, buckets are light (assumed).
function setLoadDown(sim, s, T) {
  const p = { id: sim.nextId++, x: s.x, z: s.z, load: s.carry.load, by: s.id, task: T.id };
  sim.piles.push(p); s.carry = null;
  T.steps.splice(T.i, 0, { do: 'go', to: { x: p.x, z: p.z }, label: 'walk back to the ' + describe(p.load) },
    { do: 'work', act: 'pick', mins: 1, label: 'pick it up again', fx: 'pickPile', pile: p.id, outdoor: false, meters: [] });
}
// A pile set down for a haul its settler still means to finish (in hand or in their plan): nobody else's to tidy
export function heldPile(sim, p) {
  if (p.by == null) return false;
  const s = sim.settlers.find((q) => q.id === p.by);
  return !!s && ((s.task && s.task.id === p.task) || s.plan.some((it) => it.id === p.task));
}
// The last leg of a haul and short (TUNE.haulFinish game seconds at the carrying pace, as the crow flies):
// finished before the need is seen to (brain.js checkInterrupts)
export function shortHaulLeft(sim, s, T) {
  if (!s.carry || !s.carry.load || !T || !T.keepCarry) return false;
  const st = T.steps[T.i], nx = T.steps[T.i + 1], drop = (q) => q && q.do === 'work' && (q.fx === 'dropStock' || q.fx === 'toSite');
  if (drop(st)) return true;
  if (!st || st.do !== 'go' || !drop(nx)) return false;
  return Math.hypot(st.to.x - s.x, st.to.z - s.z) / (WALK * (s.carry.drag ? DRAG_PACE : 0.85)) <= TUNE.haulFinish;
}

/* ------------------------------ effects ------------------------------ */
const UNTIL = {
  rested(sim, s, st) {
    const h = hourOf(sim), cap = TUNE.sleep[s.sleep ? s.sleep.place : 'ground'][1];
    if (h >= TUNE.latestWake && h < 18) return true;
    if (h >= TUNE.wakeHour && h < 18 && s.m.energy >= Math.min(cap - 1, 60)) return true;
    const full = s.m.energy >= cap - 0.5, slept = s.sleep ? sim.t - s.sleep.start : 0;
    if (full && (slept >= 10 * HOUR || (h >= 4.5 && h < 18))) return true;
    return false;
  },
  recovered(sim, s) { return s.m.energy >= TUNE.sleep.wild[1] - 0.01; },
  napped(sim, s, st) { return st.done >= st.mins * 60 || s.m.energy >= 70; },
  siteDone(sim, s, st) { const x = site(sim, st.site); return !x || x.done || st.done >= st.mins * 60; },
  // building until the next part to go up is a lashing (a builder walks to its joint for that), or
  // lashing until that one is tied (st.part)
  // a path's stage until its stretch has moved on (paths.js)
  pathStep(sim, s, st) {
    const x = site(sim, st.site);
    return !x || x.done || !x.path || !x.path.segs[st.seg] || x.path.segs[st.seg].st !== st.stage || st.done >= st.mins * 60;
  },
  // taking down until the next part to come off is a lashing (untied at its joint), or untying until that one is off
  unbuildStep(sim, s, st) {
    const x = site(sim, st.site); if (!x || x.gone || st.done >= st.mins * 60) return true;
    const n = shownOf(x);
    if (st.part != null) return n <= st.part;
    const q = partsOf(x)[n - 1]; return !!(q && q.lash);
  },
  buildStep(sim, s, st) {
    const x = site(sim, st.site); if (!x || x.done || st.done >= st.mins * 60) return true;
    if (st.part != null) return shownOf(x) > st.part;
    const q = nextPart(x); return !!(q && q.lash);
  },
  scrumOver,   // the morning scrum (W3b-2, scrum.js): sitting at the fire until it is over
  fixed(sim, s, st) { return TOOLS.every((k) => sim.tools[k].cond >= 98 || (sim.tools[k].by != null && sim.tools[k].by !== s.id)) || st.done >= st.mins * 60; },
};

export const FX = {
  scrumSit,
  sleepStart(sim, s, st) {
    const h = hourOf(sim);
    s.sleep = { place: st.place, slot: st.slot, start: sim.t, lateStart: h >= 23.25 || h < 4, startEnergy: s.m.energy, lost: 0 };
    if (s.sleep.lateStart) s.stats.lateStarts = (s.stats.lateStarts || 0) + 1;
  },
  wake(sim, s, st) {
    const sl = s.sleep;
    // a night slept rough by the pond fire (not a nap; the leader counts what it cost, colony.js noteNight below):
    // the sleeper wishes for a cabin out there until they have said so to the leader (social) or the wish is old
    // (colony.js colonyTick)
    if (sl && sl.slot === 'pond' && sl.place === 'ground' && st && st.until === 'rested') {
      // (with a cabin built, a night out there means its beds were full: 8c-ii(b), another cabin, while there is room for one)
      if (s.role !== 'leader' && cabinsLeft(sim) && !(sim.t - (s.wished ?? -Infinity) < TUNE.cabinDays * DAY)) s.wish = { k: 'cabin', t: sim.t };
    }
    // a night past their tolerance of heat or cold (item 9a, W2: comfort.js): remembered for the next day's
    // mood, and complained of if it cost them sleep (W3b-2, the CD's rule): the leader notes their own, the rest
    // tell the leader when they are near (social) or at the morning scrum (scrum.js)
    if (sl && st && st.until === 'rested') {
      const n = nightOf(sim, sl);
      noteNight(sim, s, sl, n);
      s.night = { t: n.t, cold: n.cold, hot: n.hot, side: n.side, deg: n.deg, wet: n.wet, wetH: n.wetH, lost: n.lost };
      const g = complaintOf(sim, s, n);
      if (g) { if (s.role === 'leader') heardGripe(sim, s, s, g); else s.gripe = g; }
    }
    if (sl && sl.lateStart && s.m.energy < 72) { event(sim, s, 'badnight', s.name + ' slept badly after a late night.'); say(sim, s, 'Ugh. Too late to bed again.', 'say'); evidence(sim, s, 'lateNight', true, 'slept badly after a late night', { delayed: true }); }
    else if (sl && sl.lateStart) evidence(sim, s, 'lateNight', false, 'a late night, and slept well');
  },
  // a shutter set (windowSteps), at the end of its move
  setWindow(sim, s, st) { setWindow(sim, st.cabin, st.w, st.open); },
  // asleep in a shore cabin (W3c; the CD, 2026-12-11: "whenever a sleeper wakes past their tolerance"): once a
  // weather step, a sleeper past their tolerance (or rained on through the window) whose cabin would sleep better
  // with its windows set otherwise (comfort.js bestWindows, by TUNE.windowGain degrees summed) gets up, sees to
  // them and gets back in; at most once in TUNE.windowGap hours of their night, and not while someone else is at them
  sleepEach(sim, s, st, T) {
    const sl = s.sleep; if (!sl || !s.bed || UNTIL.rested(sim, s, st)) return;
    const b = Math.floor(sim.t / TUNE.feltStep); if (sl.winB === b) return; sl.winB = b;
    if (sim.t - (sl.winT ?? sl.start) < TUNE.windowGap * HOUR) return;
    if (!(sleepPast(sim, s).deg + wetDeg(rainOn(sim, s)) > 0) || seeingTo(sim, st.cabin)) return;
    const B = s.bed, own = shoreBedOf(sim, s); if (!own || own.i !== B.i) return;
    const who = sim.settlers.filter((q) => q.bed && shoreBed(q.bed.i) && shoreBed(q.bed.i).k === st.cabin).map((q) => ({ s: q, i: q.bed.i }));
    const W = bestWindows(sim, st.cabin, who); if (!(W.cost < W.now - TUNE.windowGain)) return;
    sl.winT = sim.t;
    event(sim, s, 'windows', s.name + ' got up in the night to see to the windows.');
    T.steps.splice(T.i, 0, { do: 'windows', cabin: st.cabin, back: { x: B.at.x, z: B.at.z }, label: 'see to the windows' },
      { do: 'pass', name: 'bed-in', at: { ...B.at }, yaw: B.yaw, h: { ...B.h }, bed: B.i, label: 'back into bed', inBed: true });
  },
  collapseStart(sim, s, st) { s.sleep = { place: 'wild', start: sim.t, lateStart: false, startEnergy: s.m.energy, lost: 0 }; say(sim, s, 'Can’t... keep... going...', 'refuse'); },
  eat(sim, s) {
    let got = 0, hot = false;
    if (takeFood(sim, 'meal', 1)) { got = TUNE.meal; hot = true; }
    else if (takeFood(sim, 'dried', 1)) got = TUNE.meal;
    else { const b = takeFood(sim, 'berries', 4); got = b * TUNE.berry; if (!b) { const f = takeFood(sim, 'fish', 1); got = f * TUNE.rawFish; } }
    if (!got) { event(sim, s, 'nofood', s.name + ' found nothing to eat at camp.'); return false; }   // the task fails; the next thought is foraging
    s.m.hunger = Math.min(100, s.m.hunger + got); s.stats.meals++; s.ateAt = sim.t;
    // heading out for the day: pack a lunch if the store can spare it
    if (hourOf(sim) < 9.5 && !(s.packed > 0) && s.role !== 'leader' && foodCount(sim, 'meal') + foodCount(sim, 'dried') >= sim.settlers.length + 1) {
      if (takeFood(sim, 'meal', 1) || takeFood(sim, 'dried', 1)) s.packed = 1;
    }
    if (hot) s.ateHot = sim.t;
    drinkFrom(sim, s);   // and a cup of water with it
    for (const o of sim.settlers) if (o !== s && o.act === 'eat' && dist(o, s) < 8) { s.rel[o.id] = Math.min(100, s.rel[o.id] + 2); }
  },
  eatCarry(sim, s) {
    if (!s.carry || !s.carry.food) return;
    const per = s.carry.item === 'fish' ? TUNE.rawFish : TUNE.berry, k = Math.min(s.carry.n, s.carry.item === 'fish' ? 1 : 4);
    s.carry.n -= k; s.m.hunger = Math.min(100, s.m.hunger + k * per); s.stats.meals++; s.ateAt = sim.t;
    if (s.carry.n <= 0) s.carry = null;
  },
  eatPacked(sim, s) { if (s.packed > 0) { s.packed--; s.m.hunger = Math.min(100, s.m.hunger + TUNE.meal); s.stats.meals++; s.ateAt = sim.t; } },
  eatBerries(sim, s, st) {
    const b = sim.world.bushes[st.bush] ?? sim.isl.bushes[st.bush].berries;
    const k = Math.min(b, 4); sim.world.bushes[st.bush] = b - k;
    if (b - k <= 0) sim.world.bushes['r' + st.bush] = sim.t + TUNE.bushRegrowDays * DAYS;
    s.m.hunger = Math.min(100, s.m.hunger + k * TUNE.berry); if (k) s.stats.meals++;
  },
  // water (brain.js § water): a cup from the cask takes what the meter wants, as far as the cask goes
  drinkCask(sim, s) { drinkFrom(sim, s); },
  drinkPond(sim, s) { s.m.thirst = 100; s.drankAt = sim.t; },
  potOn(sim, s, st) { sim.still.sea[st.pot ?? 0] = TUNE.potL; say(sim, s, 'Sea water on to boil. The leaf catches the steam.', 'say'); },
  // buckets (brain.js § buckets): a plank and a length of rope taken from the stack to cooper one at the
  // tool bench; the bucket made; taken up by the bail, filled at the pond, poured into the cask and set
  // down at home
  takeMakings(sim, s, st, T) {
    if (!((sim.stock.plank || 0) >= 1 && (sim.stock.rope || 0) >= 1)) return false;
    addTo(sim.stock, 'plank', -1); addTo(sim.stock, 'rope', -1); if (T) T.makings = true;
  },
  makeBucket(sim, s, st, T) {
    if (T && !T.makings) return false;   // broken off and resumed: its plank and rope went back on the stack
    if (T) T.makings = false;
    sim.buckets.push({ id: sim.nextId++, water: 0, x: null, z: null }); s.stats.buckets = (s.stats.buckets || 0) + 1;
    event(sim, s, 'bucket', s.name + ' finished a bucket (' + sim.buckets.length + ' now).');
  },
  takeBuckets(sim, s, st) {
    const ids = (st.ids || []).filter((id) => { const b = sim.buckets.find((q) => q.id === id); return b && !carriedBy(sim, id); });
    if (!ids.length) return false;
    for (const id of ids) { const b = sim.buckets.find((q) => q.id === id); b.x = null; b.z = null; }
    s.carry = { buckets: [...((s.carry && s.carry.buckets) || []), ...ids] };
  },
  fillBucket(sim, s, st) { const b = sim.buckets.find((q) => q.id === st.bucket); if (b) b.water = TUNE.bucketL; },
  pourBucket(sim, s, st) {
    const b = sim.buckets.find((q) => q.id === st.bucket); if (!b) return;
    const k = Math.min(b.water, TUNE.caskL - (sim.water || 0));
    sim.water = (sim.water || 0) + k; b.water -= k; sim.fetched = (sim.fetched || 0) + k;
  },
  setBuckets(sim, s) { setBucketsDown(sim, s, null, null); },
  leaveBuckets(sim, s) { setBucketsDown(sim, s, s.x, s.z); },   // put down where they stand (at the shower stalls)
  // the shower stalls (brain.js § showers): a bucket tipped into a stall's tub at the end of zmh-anim's
  // fill-tub; the valve turned at the end of the lever's move (open, or shut again); and a shower, the
  // tub's water run out through the rose: clean to 100%, a little happier, and a lesson in the walk
  pourTub(sim, s, st) {
    const b = sim.buckets.find((q) => q.id === st.bucket), tub = sim.tubs[st.tub]; if (!b || !tub) return;
    const k = Math.min(b.water, TUNE.tubL - tub.water); tub.water += k; b.water -= k;
  },
  valve(sim, s, st) { const tub = sim.tubs[st.tub]; if (tub) tub.open = st.open; },
  showered(sim, s, st) {
    const tub = sim.tubs[st.tub]; if (tub) tub.water = 0;
    s.m.clean = 100; s.m.mood = Math.min(100, s.m.mood + TUNE.showerMood); s.stats.baths++; s.stats.showers = (s.stats.showers || 0) + 1; s.bathT = sim.t;
    evidence(sim, s, 'showerWalk', true, 'a shower after a walk');
  },
  pee(sim, s) { s.m.bladder = 100; s.stats.pee++; if (!built(sim, 'latrine')) s.m.mood = Math.max(0, s.m.mood - 1); },
  poo(sim, s) { s.m.bowel = 100; s.stats.poo++; if (!built(sim, 'latrine')) { s.m.mood = Math.max(0, s.m.mood - 2); s.m.clean = Math.max(0, s.m.clean - 3); } },
  bathe(sim, s, st) {
    const cap = st.pond ? 100 : 70;
    s.m.clean = Math.max(s.m.clean, Math.min(cap, s.m.clean + 70)); s.stats.baths++; s.bathT = sim.t;
    s.m.mood = Math.min(100, s.m.mood + (st.pond ? 8 : 3));
    if (st.pond) s.pondUntil = sim.t + 12 * HOUR;
  },
  // a resumed fell: the tree may have been felled, or claimed, while this settler was away
  treeStanding(sim, s, st) {
    if (sim.world.felled[st.tree]) return false;
    const k = 't' + st.tree, who = sim.world.reserved[k];
    if (who != null && who !== s.id) return false;
    sim.world.reserved[k] = s.id;
  },
  // the tree comes down, its top away from camp (seeded jitter of up to 0.6 rad)
  fell(sim, s, st) {
    const tr = sim.isl.trees[st.tree], fire = sim.lay.fire;
    const dir = Math.atan2(tr.z - fire.z, tr.x - fire.x) + (keyed(sim, 'fell/' + tr.id) - 0.5) * 1.2;
    sim.world.felled[tr.id] = sim.t;
    // the limbs already cut off it are not on it any more
    const off = sim.world.limbs[tr.id] ? treeLimbs(sim.isl, tr).slice(0, sim.world.limbs[tr.id].n).flatMap((L) => L.pieces) : [];
    sim.world.fallen[tr.id] = { dir, taken: off };
    delete sim.world.reserved['t' + tr.id];
    event(sim, s, 'fell', s.name + ' felled a ' + tr.kind + ' (' + tr.h.toFixed(0) + ' m).');
    updateObstacles(sim);
  },
  // one piece cut free of a fallen tree and added to the load
  buck(sim, s, st) {
    const f = sim.world.fallen[st.tree];
    if (!f || f.taken.includes(st.piece)) return;                // someone else took it: on to the next
    f.taken.push(st.piece);
    if (!s.carry || !s.carry.load) s.carry = { load: {} };
    addTo(s.carry.load, st.key, 1); s.carry.drag = dragged(s, s.carry.load);
    if (f.taken.length >= fallenPieces(sim.isl, sim.isl.trees[st.tree], f.dir).length) delete sim.world.fallen[st.tree];
    updateObstacles(sim);
  },
  // limbing (CD, 2026-12-06): a resumed limb cut, if the limb is still on the tree and no one else is at it
  limbStanding(sim, s, st) {
    if (sim.world.felled[st.tree] || (sim.world.limbs[st.tree]?.n ?? 0) !== st.limb) return false;
    const k = 't' + st.tree, who = sim.world.reserved[k];
    if (who != null && who !== s.id) return false;
    sim.world.reserved[k] = s.id;
  },
  // the limb comes off and drops to the ground under where it grew (render.js draws it falling); the
  // cut that took it off freed its butt end
  limbCut(sim, s, st) {
    const tr = sim.isl.trees[st.tree], L = (sim.world.limbs[tr.id] ??= { n: 0, down: [] });
    if (sim.world.felled[tr.id] || L.n !== st.limb) return false;
    L.n++;
    const root = freedByCut(limbPieces(sim.isl, tr, st.limb));
    L.down.push({ j: st.limb, t: sim.t, bucked: root, taken: [] });
    delete sim.world.reserved['t' + tr.id];
    event(sim, s, 'limb', s.name + ' cut a limb off a ' + tr.kind + '.');
    updateObstacles(sim);
  },
  // one piece of a limb on the ground cut free, left where it lies
  limbBuck(sim, s, st) {
    const d = limbDown(sim, st.tree, st.limb);
    if (!d || d.bucked.includes(st.piece)) return;
    d.bucked.push(st.piece);
  },
  // the cut pieces of a limb picked up, as many as one load holds (one too heavy to lift, alone, dragged)
  limbTake(sim, s, st) {
    const d = limbDown(sim, st.tree, st.limb); if (!d) return;
    const tr = sim.isl.trees[st.tree];
    if (!s.carry || !s.carry.load) s.carry = { load: {} };
    for (const p of limbPieces(sim.isl, tr, st.limb)) {
      if (!d.bucked.includes(p.i) || d.taken.includes(p.i)) continue;
      if (roomFor(s, s.carry.load, p.key) < 1) continue;
      addTo(s.carry.load, p.key, 1); d.taken.push(p.i);
    }
    s.carry.drag = dragged(s, s.carry.load);
    if (!countOf(s.carry.load)) s.carry = null;
    const L = sim.world.limbs[st.tree];
    if (d.taken.length >= limbPieces(sim.isl, tr, st.limb).length) L.down = L.down.filter((q) => q !== d);
    updateObstacles(sim);
  },
  // quarrying: a large block chipped off a rock with the pick, or two slabs of a small rock by hand
  takeRock(sim, s, st) {
    const rk = sim.isl.rocks[st.rock], left = sim.world.rocks[rk.id] ?? rockBlocks(rk.s);
    delete sim.world.reserved['r' + rk.id];
    if (left <= 0) return false;
    sim.world.rocks[rk.id] = left - 1;
    s.carry = { load: st.small ? { sM: 2 } : { sL: 1 } }; s.carry.drag = dragged(s, s.carry.load);
  },
  // a block split in two at the stack, or a slab into four cubes (the pick as a wedge)
  split(sim, s, st) {
    if (!(sim.stock[st.from] > 0)) return;
    addTo(sim.stock, st.from, -1); addTo(sim.stock, st.to, st.from === 'sL' ? 2 : 4);
  },
  pickPile(sim, s, st) {
    const p = sim.piles.find((x) => x.id === st.pile); if (!p) return false;
    delete sim.world.reserved['p' + p.id];
    const load = {};
    for (const k of Object.keys(p.load)) { const n = Math.min(p.load[k], roomFor(s, load, k)); if (n > 0) { addTo(load, k, n); addTo(p.load, k, -n); } }
    if (!countOf(p.load)) sim.piles = sim.piles.filter((x) => x !== p);
    if (!countOf(load)) return false;
    s.carry = { load, drag: dragged(s, load) };
  },
  dropStock(sim, s) { if (s.carry && s.carry.load) { addAll(sim.stock, s.carry.load); s.carry = null; } },
  dropFood(sim, s) { if (s.carry && s.carry.food) { addFood(sim, s.carry.item, s.carry.n); s.carry = null; } },
  // a plant of a fruit patch (patches.js): up to 4 portions, carried as berries (assumed, not decided:
  // raspberries, blueberries and bananas are all the stock's berries, a banana hand a portion)
  pickPatch(sim, s, st) {
    const q = patchPlant(sim.isl, sim.nav, st.plant); if (!q) return;
    const b = sim.world.patch[q.id] ?? q.portions, k = Math.min(b, 4);
    sim.world.patch[q.id] = b - k;
    if (b - k <= 0) sim.world.patch['~' + q.id] = sim.t + PATCH[q.kind].regrowDays * DAYS;
    delete sim.world.reserved['f' + q.id];
    if (s.carry && s.carry.item === 'berries') s.carry.n += k; else if (k) s.carry = { item: 'berries', n: k, food: true };
  },
  pickBerries(sim, s, st) {
    const b = sim.world.bushes[st.bush] ?? sim.isl.bushes[st.bush].berries;
    const k = Math.min(b, 4); sim.world.bushes[st.bush] = b - k;
    if (b - k <= 0) sim.world.bushes['r' + st.bush] = sim.t + TUNE.bushRegrowDays * DAYS;
    delete sim.world.reserved['b' + st.bush];
    if (s.carry && s.carry.item === 'berries') s.carry.n += k; else if (k) s.carry = { item: 'berries', n: k, food: true };
  },
  fishEach(sim, s, st, T, dt, rate) {
    if (rnd(sim, 'fish/' + s.id).next() < TUNE.fishPerHour * (st.deep ? TUNE.pierFish : 1) * dt / HOUR * rate) st.caught = (st.caught || 0) + 1;
  },
  fishDone(sim, s, st) {
    if (st.caught) { s.carry = { item: 'fish', n: st.caught, food: true }; event(sim, s, 'fish', s.name + ' caught ' + st.caught + ' fish.'); }
    else event(sim, s, 'fish', s.name + ' caught nothing.');
  },
  setTrap(sim, s, st) { sim.traps.push({ id: sim.nextId++, x: st.at.x, z: st.at.z, set: sim.t, catch: 0, owner: s.id }); },
  checkTrap(sim, s, st) {
    const tr = sim.traps.find((x) => x.id === st.trap); if (!tr) return;
    if (tr.catch) { if (s.carry && s.carry.item === 'meat') s.carry.n += tr.catch; else s.carry = { item: 'meat', n: tr.catch, food: true }; event(sim, s, 'trap', s.name + ' found a rabbit in a trap.'); tr.catch = 0; }
    tr.checked = sim.t;
  },
  cook(sim, s) {
    const meat = takeFood(sim, 'meat', 99), fish = takeFood(sim, 'fish', 99);
    const meals = meat * 2 + Math.floor(fish * 1.5);
    let ber = 0; if (meals < 4) { ber = takeFood(sim, 'berries', Math.floor(foodCount(sim, 'berries') / 3) * 3); }
    const total = meals + ber / 3;
    if (total) { addFood(sim, 'meal', total); event(sim, s, 'cook', s.name + ' cooked ' + total.toFixed(0) + ' meals.'); }
  },
  // a large log taken from the stack to the tool bench to be ripped (a longer one cut down, the rest
  // back on the stack), and the boards planed and stacked as planks (TUNE.planksPerLog)
  takePlankLog(sim, s, st) {
    if (!takeFromStock(sim.stock, 'L4')) return false;
    s.carry = { load: { L4: 1 } }; if (dragged(s, s.carry.load)) s.carry.drag = true;
  },
  // the log goes up on the sawhorses and stays the task's (T.horses) until it is planks: a task broken off
  // after this (a need, the night) leaves it there as a pile for tidying, as a load carried is dropped
  // (it was lost before: /colony-harden 2026-12-08)
  ripLog(sim, s, st, T) { if (s.carry && s.carry.load && s.carry.load.L4) { if (T) T.horses = s.carry.load; s.carry = null; } },
  makePlanks(sim, s, st, T) {
    if (T) T.horses = null;
    addTo(sim.stock, 'plank', TUNE.planksPerLog); s.stats.planks = (s.stats.planks || 0) + TUNE.planksPerLog;
    event(sim, s, 'planks', s.name + ' ripped a log into boards and planed ' + TUNE.planksPerLog + ' planks.');
  },
  // rope rolled at the fire goes in with the stock (st.n lengths)
  makeRope(sim, s, st) { addTo(sim.stock, 'rope', st.n || 1); s.stats.rope = (s.stats.rope || 0) + (st.n || 1); },
  dryFood(sim, s) {
    const meat = takeFood(sim, 'meat', 4), fish = takeFood(sim, 'fish', 4);
    const n = meat * 2 + fish * 1.5; if (n) addFood(sim, 'dried', n);
  },
  // load up at the stack for a site: what its next parts want, in the order they go up; a longer
  // log of the right size is cut to length here and the offcut goes back on the stack
  takeStock(sim, s, st) {
    const x = site(sim, st.site); if (!x) return false;
    const load = {};
    for (const k of wanted(x)) {
      if (roomFor(s, load, k) < 1) break;
      if (!takeFromStock(sim.stock, k)) continue;
      addTo(load, k, 1);
    }
    if (!countOf(load)) return false;
    s.carry = { load, drag: dragged(s, load) };
  },
  toSite(sim, s, st) {
    const x = site(sim, st.site);
    if (!x || !s.carry || !s.carry.load) { dropCarry(sim, s); return; }
    for (const k in s.carry.load) {
      const put = Math.min(s.carry.load[k], (x.need[k] || 0) - (x.have[k] || 0));
      if (put > 0) addTo(x.have, k, put);
      if (s.carry.load[k] - Math.max(0, put) > 0) addTo(sim.stock, k, s.carry.load[k] - Math.max(0, put));
    }
    s.carry = null;
  },
  buildEach(sim, s, st, T, dt, rate) {
    const x = site(sim, st.site); if (!x || x.done) return;
    const allowed = readyParts(x) / partCount(x) * x.hours + 1e-9;
    if (x.prog >= allowed) { st.done = st.mins * 60; return; }
    const was = x.type === 'pier' ? shownOf(x) : 0;
    x.prog = Math.min(allowed, x.prog + dt * rate * (s.role === 'architect' ? 1 : 0.6) / HOUR);
    if (x.prog >= x.hours - 1e-9) completeSite(sim, x, s);
    else if (x.type === 'pier' && shownOf(x) !== was) updatePiers(sim);
  },
  // a building taken down (W3d: a lean-to nobody sleeps under): the hours go into x.down (TUNE.downFrac of its
  // build's, at a builder's rates), its parts coming off from the last up (pier.js shownOf), each log and length of
  // rope onto the pile beside it (reclaim) and the thatch thrown away; down to its last part, it is gone
  unbuildEach(sim, s, st, T, dt, rate) {
    const x = site(sim, st.site); if (!x || x.gone || !x.done) { st.done = st.mins * 60; return; }
    x.down ??= { prog: 0, hours: Math.round(x.hours * TUNE.downFrac * 10) / 10 };
    const was = shownOf(x);
    x.down.prog = Math.min(x.down.hours, x.down.prog + dt * rate * (s.role === 'architect' ? 1 : 0.6) / HOUR);
    const now = shownOf(x), P = partsOf(x);
    for (let i = now; i < was; i++) reclaim(sim, x, P[i]);
    if (x.down.prog >= x.down.hours - 1e-9) {
      x.gone = true; x.down.prog = x.down.hours; x.goneT = sim.t;
      const p = sim.piles.find((q) => q.id === x.pile), label = BUILDINGS[x.type].label;
      event(sim, s, 'down', label + ' taken down' + (p ? ': ' + describe(p.load) + ' wait beside it for the stack.' : '.'));
      say(sim, s, 'That is the ' + label.toLowerCase() + ' down.', 'say');
    }
  },
  // a path's stage at work (paths.js): the hours go into the stretch; a clearing cuts the next limb in
  // reach or grubs out the next bush as each one's time comes, and ends the step there, so the worker
  // walks to the next one
  pathEach(sim, s, st, T, dt, rate) {
    const x = site(sim, st.site); if (!x || x.done || !x.path) return false;
    const g = x.path.segs[st.seg]; if (!g || g.st !== st.stage) { st.done = st.mins * 60; return; }
    const add = dt * rate * (s.role === 'architect' ? 1 : 0.6) / HOUR;
    if (STAGES[g.st] === 'clear') {
      const it = clearItem(sim, g);
      if (!it) { pathStage(sim, s, x, st.seg); st.done = st.mins * 60; return; }
      if (!st.item || it.tree !== st.item.tree || it.limb !== st.item.limb || it.bush !== st.item.bush) { st.done = st.mins * 60; return; }
      const need = it.tree != null ? treeLimbs(sim.isl, sim.isl.trees[it.tree])[it.limb].mins / 60 : PATH.grubH;
      g.iw = (g.iw || 0) + add; g.w = Math.min(g.ch, g.w + add); x.prog = Math.min(x.hours, x.prog + add);
      if (g.iw < need) return;
      g.iw = 0;
      if (it.tree != null) FX.limbCut(sim, s, { tree: it.tree, limb: it.limb });
      else {
        sim.world.bushes[it.bush] = 0; sim.world.bushes['g' + it.bush] = 1; delete sim.world.bushes['r' + it.bush];
        event(sim, s, 'grub', s.name + ' grubbed out a bush in the way of the path to the ' + poiLabel(x.path.to) + '.');
      }
      if (!clearItem(sim, g)) pathStage(sim, s, x, st.seg);
      st.done = st.mins * 60;
      return;
    }
    const h = STAGE[STAGES[g.st]].h;
    g.w = Math.min(h, g.w + add); x.prog = Math.min(x.hours, x.prog + add);
    if (g.w >= h - 1e-9) { pathStage(sim, s, x, st.seg); st.done = st.mins * 60; }
  },
  rest(sim, s) { s.m.mood = Math.min(100, s.m.mood + 4); },
  restEach(sim, s, st, T, dt) { s.m.energy = Math.min(85, s.m.energy + 3 * dt / HOUR); },
  cheer(sim, s, st) {
    const o = sim.settlers[st.toId]; if (!o) return;
    const lift = 6 + (s.attrs.CHA - 10) * 1.2;
    o.m.mood = Math.min(100, o.m.mood + lift); o.cheerUntil = sim.t + 8 * HOUR;
    o.rel[s.id] = Math.min(100, (o.rel[s.id] || 50) + 5); s.rel[o.id] = Math.min(100, (s.rel[o.id] || 50) + 3);
    event(sim, s, 'cheer', s.name + ' talked things through with ' + o.name + '.');
  },
  fixEach(sim, s, st, T, dt, rate) {
    const k = Object.keys(sim.tools).filter((t) => sim.tools[t].by == null || sim.tools[t].by === s.id).sort((a, b) => sim.tools[a].cond - sim.tools[b].cond)[0];
    if (k) sim.tools[k].cond = Math.min(100, sim.tools[k].cond + TUNE.toolFix * rate * dt / HOUR);
  },
  look(sim, s) { discover(sim, s); },
  // the view from above the falls, once a few days (brain.js 'lookout')
  lookout(sim, s) {
    sim.lookoutDay = dayOf(sim);
    s.m.mood = Math.min(100, s.m.mood + 8);
    say(sim, s, 'You can see the whole island from up here.', 'say');
    event(sim, s, 'lookout', s.name + ' climbed the steps and looked out over the island from above the falls.');
  },
  idle() {},
};

// A stretch of path done with its stage: what the stage used, the next stage, the walk quicker once
// it is tamped, and the path finished with its last stretch
function pathStage(sim, s, x, i) {
  const g = x.path.segs[i], S = STAGE[STAGES[g.st]];
  if (S.k) { x.used ??= {}; addTo(x.used, S.k, S.n); }
  const was = STAGES[g.st];
  g.st++; g.w = 0; g.iw = 0;
  if (was === 'tamp') updatePaths(sim);
  x.prog = Math.min(x.hours, pathProg(x.path));
  if (x.path.segs.every((q) => q.st >= DONE)) completeSite(sim, x, s);
}
// The cells the tamped stretches run through walk quicker (nav.js setPathCells)
export function updatePaths(sim) {
  const cells = new Set();
  for (const x of sim.sites) if (x.type === 'path' && x.path) for (const g of x.path.segs) if (g.st > ST.tamp) {
    for (let k = 0; k <= 8; k++) { const c = sim.nav.cellOf(g.a[0] + (g.b[0] - g.a[0]) * k / 8, g.a[1] + (g.b[1] - g.a[1]) * k / 8); if (c >= 0) cells.add(c); }
  }
  if (cells.size || sim.nav.ground) setPathCells(sim.nav, cells, PATH.cost);
  updateObstacles(sim);
}

/* ------------------------------ materials ------------------------------ */
// How many of a building's parts can go up with what has been delivered: its parts in order, up to
// the first one whose log or stone is not there yet (thatch needs nothing counted)
// How many parts a site has: its building's, or a flight's treads (cut from the scarp on the spot, so
// nothing is brought: assumed, not decided)
// The part a site puts up next (null for the steps, or when it is done)
export function nextPart(x) {
  if (x.type === 'steps' || x.done) return null;
  return partsOf(x)[shownOf(x)] || null;
}
export const partCount = (x) => (x.type === 'steps' ? x.stair.rises.length : partsOf(x).length);
// What one part takes from the site's pile: its own key, or what a part made on the spot costs (a tub)
export const partNeeds = (p) => (p.k ? [[p.k, 1]] : p.cost ? Object.entries(p.cost) : []);
export function readyParts(x) {
  if (x.type === 'steps') return partCount(x);
  const used = {}; let n = 0;
  for (const p of partsOf(x)) {
    let short = false;
    for (const [k, m] of partNeeds(p)) { used[k] = (used[k] || 0) + m; if (used[k] > (x.have[k] || 0)) short = true; }
    if (short) break;
    n++;
  }
  return n;
}
// What a site still wants, one key per missing part, in the order the parts go up
export function wanted(x) {
  if (x.type === 'steps') return [];
  if (x.type === 'path') return x.path ? pathWanted(x) : [];
  const used = {}, out = [];
  for (const p of partsOf(x)) for (const [k, m] of partNeeds(p)) for (let j = 0; j < m; j++) { used[k] = (used[k] || 0) + 1; if (used[k] > (x.have[k] || 0)) out.push(k); }
  return out;
}
// The stock a log of key k can be cut from: k itself, or the shortest longer log of its size
export function sourceOf(stock, k) {
  if ((stock[k] || 0) > 0) return k;
  if (!isLog(k)) return null;
  for (let ft = logFt(k) + 1; ft <= 8; ft++) { const q = logKey(logClass(k), ft); if ((stock[q] || 0) > 0) return q; }
  return null;
}
// Take one k from a stock map, cutting a longer log down (the offcut back in): false if none
export function takeFromStock(stock, k) {
  const q = sourceOf(stock, k); if (!q) return false;
  addTo(stock, q, -1);
  if (q !== k) addTo(stock, logKey(logClass(k), logFt(q) - logFt(k)), 1);
  return true;
}
// What lies on the ground to be climbed: every piece of a felled tree's trunk and limbs not yet
// carried off, thicker than a stick, makes the cells it crosses slower to walk by what getting past it
// costs (zmh-anim passCost of the pass its height calls for, at its middle: the CD, 2026-12-06, "the
// router takes the quicker way, each obstacle costing its move's time plus a little effort"); one no
// pass gets past (or a pass the walk clears) costs one more, like scrub, as before (assumed)
export const limbDown = (sim, tree, j) => sim.world.limbs[tree]?.down.find((d) => d.j === j) || null;
export function updateObstacles(sim) {
  const extra = new Map(), lying = [];
  const all = [];
  for (const id in sim.world.fallen) { const f = sim.world.fallen[id]; for (const p of fallenPieces(sim.isl, sim.isl.trees[id], f.dir)) if (!f.taken.includes(p.i)) all.push(p); }
  // and limbs cut off standing trees, lying where they dropped
  for (const id in sim.world.limbs) for (const d of sim.world.limbs[id].down) for (const p of limbPieces(sim.isl, sim.isl.trees[id], d.j)) if (!d.taken.includes(p.i)) all.push(p);
  for (const p of all) {
    if (p.key[0] === 'K') continue;
    lying.push(p);
    const L = Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]), n = Math.max(1, Math.ceil(L));
    const mx = (p.a[0] + p.b[0]) / 2, mz = (p.a[2] + p.b[2]) / 2, my = (p.a[1] + p.b[1]) / 2 - heightAt(sim.isl, mx, mz);
    const name = passFor({ under: Math.max(0, my - p.r), top: my + p.r });
    const add = name && name !== 'walk' ? passCost(name) * PASS_COST_UNIT : 1;
    for (let i = 0; i <= n; i++) {
      const c = sim.nav.cellOf(p.a[0] + (p.b[0] - p.a[0]) * i / n, p.a[2] + (p.b[2] - p.a[2]) * i / n);
      if (c >= 0) extra.set(c, Math.max(extra.get(c) || 0, add));
    }
  }
  for (const [c, v] of ledgeCosts(sim)) extra.set(c, Math.max(extra.get(c) || 0, v));
  setObstacles(sim.nav, extra);
  setFallen(lying);
  setAcross(sim, lying);
}

// What a ledge costs the router (the CD: shortest with a cost), in the nav cells under it: over it the
// cheaper way across its depth (up one long side and down the other, each pass's time, a walked step
// free), or where neither way has a pass, the time to walk round (its depth at 1.6 m/s). Once an island.
const LEDGE_COST = new WeakMap();
function ledgeCosts(sim) {
  const isl = sim.isl;
  const was = LEDGE_COST.get(isl);
  if (was && was.of === isl.ledges) return was.map;
  const out = new Map();
  for (const Lg of isl.ledges || []) {
    const c = Math.cos(Lg.yaw), sn = Math.sin(Lg.yaw), P = (u, v) => ({ x: Lg.x + u * c - v * sn, z: Lg.z + u * sn + v * c });
    const A = P(0, -Lg.depth / 2), B = P(0, Lg.depth / 2), rA = Lg.top - heightAt(isl, A.x, A.z), rB = Lg.top - heightAt(isl, B.x, B.z);
    const pay = (n, h) => (n === 'walk' ? 0 : n ? passCost(n, 1.4, h) : Infinity);
    const over = Math.min(pay(passFor({ rise: rA }), rA) + pay(passFor({ drop: rB }), rB), pay(passFor({ rise: rB }), rB) + pay(passFor({ drop: rA }), rA));
    const add = (Number.isFinite(over) ? over : Lg.depth / 1.6) * PASS_COST_UNIT;
    for (let u = -Lg.len / 2; u <= Lg.len / 2 + 1e-9; u += 1) for (let v = -Lg.depth / 2; v <= Lg.depth / 2 + 1e-9; v += 1) {
      const p = P(u, v), k = sim.nav.cellOf(p.x, p.z);
      if (k >= 0) out.set(k, Math.max(out.get(k) || 0, add));
    }
  }
  LEDGE_COST.set(isl, { of: isl.ledges, map: out });
  return out;
}

// The piers' decks as far as their planks are laid, for what walkers stand on (trees.js setPiers)
export function updatePiers(sim) {
  setPiers(sim.sites.filter((x) => x.type === 'pier' && x.pier).map((x) => ({ P: x.pier, end: deckEnd(x.pier, shownOf(x)) })).filter((d) => d.end > 0));
}
// The pier a settler is out on (or wading beside, building it), or null
export function onPier(sim, p) {
  for (const x of sim.sites) if (x.type === 'pier' && x.pier) {
    const q = pierLocal(x.pier, p.x, p.z);
    if (Math.abs(q.a) < 1.3 && q.s > -0.4 && q.s < x.pier.ladder.edge + 3) return x;
  }
  return null;
}
// The ways up and down the flights that are built (steps.js), in the walking map.
export function updateLinks(sim) {
  setLinks(sim.nav, sim.sites.filter((x) => x.type === 'steps' && x.done && x.stair).flatMap((x) => stairLinks(x.stair, x.id)));
}
// A part taken off a building (W3d) onto the pile beside it (one pile a site, made again if the tidying has taken it
// all): a log as the log it is, a lashing as its length of rope; a roof's thatch is thrown away. The pile lies off the
// building's outer side, away from the camp's middle, its middle 1.8 m out so its 8 ft rafters clear the posts (assumed,
// not decided), where anyone may tidy it to the stack.
function reclaim(sim, x, p) {
  if (!p || !p.k) return;
  let P = sim.piles.find((q) => q.id === x.pile);
  if (!P) {
    const B = BUILDINGS[x.type], side = (B.r || 0) < 0 ? -1 : 1, d = side * (B.size[0] / 2 + 1.8), L = sim.lay;
    const want = { x: x.x + L.right.x * d, z: x.z + L.right.z * d }, at = nearestPassable(sim.nav, want) || want;
    P = { id: sim.nextId++, x: at.x, z: at.z, load: {} };
    sim.piles.push(P); x.pile = P.id;
  }
  addTo(P.load, p.k, 1);
}
export function completeSite(sim, x, s) {
  x.done = true; x.prog = x.hours; x.doneT = sim.t;
  const label = x.type === 'path' && x.path ? 'The path to the ' + poiLabel(x.path.to) : BUILDINGS[x.type].label;
  event(sim, s, 'built', label + ' finished.');
  say(sim, s, label + ' is done!', 'say');
  if (x.type === 'steps') updateLinks(sim);
  if (x.type === 'pier') updatePiers(sim);
  if (x.type === 'shorecabin') assignShoreBeds(sim);
  if (x.type === 'foodstore') for (const b of sim.food) b.exp = Math.max(b.exp, b.exp + (TUNE.spoilStored[b.kind] - TUNE.spoil[b.kind]) * DAYS);
  for (const o of sim.settlers) o.m.mood = Math.min(100, o.m.mood + 2);
}

/* ------------------------------ the world ticking ------------------------------ */
// Each evening a settler looks back on the day (beliefs.js): a meter that fell out of the normal range
// (below 50) bears out the belief that would have kept it there, if they tie it to its cause (a delayed
// harm, realized by chance). Then the day's risks that cost nothing (calmDay): only an act the belief warns
// of (heavy work on empty or after dark, a dull tool), never a meter within the CD's normal range.
const REVIEW = { energy: 'lateNight', hunger: 'skipMeal', thirst: 'thirst', clean: 'hygiene', health: 'overwork' };
const REVIEW_WHY = { energy: 'a day short of sleep', hunger: 'a hungry day', thirst: 'a thirsty day', clean: 'a filthy day', health: 'a day hurting' };
function nightlyReview(sim) {
  for (const s of sim.settlers) {
    const D = s.dayMin || {};
    for (const k in REVIEW) if (D[k] < 50) evidence(sim, s, REVIEW[k], true, REVIEW_WHY[k], { delayed: true });
    // an hour a day sat on the bare ground, and a sore back to show for it
    if ((s.groundMins || 0) >= TUNE.groundLesson && !built(sim, 'seats')) evidence(sim, s, 'groundSit', true, 'an hour on the bare ground, and a sore back', { delayed: true });
    calmDay(sim, s);
    s.dayMin = {}; s.groundMins = 0;
  }
}
function worldHourly(sim) {
  if (Math.abs(hourOf(sim) - 21) < 1e-6) nightlyReview(sim);
  // spoilage
  const before = mealUnits(sim);
  sim.food = sim.food.filter((b) => b.exp > sim.t);
  const lost = before - mealUnits(sim);
  if (lost > 0.5) event(sim, null, 'spoil', lost.toFixed(1) + ' meals worth of food spoiled.');
  // bushes regrow
  for (const k in sim.world.bushes) if (k[0] === 'r' && sim.world.bushes[k] <= sim.t) { const id = +k.slice(1); delete sim.world.bushes[k]; sim.world.bushes[id] = sim.isl.bushes[id].berries; }
  // and so do the patches' plants (patches.js; ids are two letters and a number, a regrowing one '~' + id)
  for (const k in sim.world.patch) if (k[0] === '~' && sim.world.patch[k] <= sim.t) { const id = k.slice(1); delete sim.world.patch[k]; delete sim.world.patch[id]; }
  // the grass takes back trodden ground a little each hour; a cell under 2% is grass again
  const keep = Math.pow(1 - TUNE.wearRegrowDay, 1 / 24), wear = sim.world.wear;
  for (const k in wear) { const v = Math.round(wear[k] * keep * 1e4) / 1e4; if (v < 0.02) delete wear[k]; else wear[k] = v; }
  // traps catch
  for (const tr of sim.traps) if (!tr.catch && rnd(sim, 'trap/' + tr.id).next() < TUNE.trapCatchPerDay / 24 * trapRichness(sim, tr)) tr.catch = 1;
}
function trapRichness(sim, tr) {
  const d = Math.hypot(tr.x - sim.isl.camp.x, tr.z - sim.isl.camp.z);
  const crowd = sim.traps.filter((o) => o !== tr && Math.hypot(o.x - tr.x, o.z - tr.z) < 40).length;
  return Math.min(1.4, 0.4 + d / 200) / (1 + crowd * 0.5);
}
export function discover(sim, s) {
  const isl = sim.isl;
  if (!sim.discovered.pond && Math.hypot(s.x - isl.pond.x, s.z - isl.pond.z) < 48) {
    sim.discovered.pond = sim.t;
    event(sim, s, 'discover', s.name + ' found a waterfall falling into a clear pond. Fresh water, and safe to swim.');
    say(sim, s, 'A waterfall! And a pond you could swim in!', 'say');
    s.m.mood = Math.min(100, s.m.mood + 15);
  }
  // the fruit patches (patches.js): found by whoever comes within SEE_PATCH of one, and known to the
  // camp once the finder has brought the news back to the fire and told the leader (the CD's phase 2
  // brief: "Once one of these POIs has been identified, it is made known to the leader")
  const r = lookR(s), cx = Math.floor(s.x / 16), cz = Math.floor(s.z / 16);
  for (const p of patchesOf(isl, sim.nav)) {
    // in sight: within SEE_PATCH, or (a scout) in a cell they look over, so ground a scout has seen is
    // never ground with a patch on it nobody found (traced on seed 4: bananas 40 m off a scout's way)
    const inSight = Math.hypot(s.x - p.x, s.z - p.z) <= SEE_PATCH || (r && Math.abs(Math.floor(p.x / 16) - cx) <= r && Math.abs(Math.floor(p.z / 16) - cz) <= r);
    if (sim.discovered[p.kind] || !inSight) continue;
    sim.discovered[p.kind] = sim.t; sim.foundBy[p.kind] = s.id;
    const L = PATCH[p.kind].label;
    event(sim, s, 'discover', s.name + ' found a patch of ' + L + ', ' + Math.round(Math.hypot(p.x - sim.lay.fire.x, p.z - sim.lay.fire.z)) + ' m from camp.');
    say(sim, s, p.kind === 'banana' ? 'Bananas! A whole stand of them!' : 'Wild ' + L + '! Loads of them!', 'say');
    s.m.mood = Math.min(100, s.m.mood + 10);
  }
  const lead = sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
  for (const k in sim.foundBy) {
    if (sim.known[k] || sim.foundBy[k] !== s.id || (s !== lead && Math.hypot(s.x - sim.lay.fire.x, s.z - sim.lay.fire.z) > 25)) continue;
    sim.known[k] = sim.t;
    event(sim, s, 'report', s === lead ? s.name + ' marked the ' + PATCH[k].label + ' on the map.' : s.name + ' told ' + lead.name + ' where the ' + PATCH[k].label + ' are.');
    if (s !== lead) say(sim, s, 'There are ' + PATCH[k].label + ' out there, I can show you the way.', 'say');
  }
}
// Is a point of interest known to the camp? The pond counts as soon as it is found (as before the
// patches); a patch once its finder has told the leader.
export const known = (sim, k) => (k === 'pond' ? !!sim.discovered.pond : !!(sim.known && sim.known[k]));
// How far round them a settler looks, in 16 m cells: a scout looks about as they go, the cells 32 m
// round them; the rest see only the cell they are in.
const lookR = (s) => (s.task && s.task.kind === 'scout' ? 2 : 0);
function markSeen(sim, s) {
  const cx = Math.floor(s.x / 16), cz = Math.floor(s.z / 16);
  const r = lookR(s);
  for (let oz = -r; oz <= r; oz++) for (let ox = -r; ox <= r; ox++) { const k = (cx + ox) + ',' + (cz + oz); if (!sim.seen[k]) sim.seen[k] = 1; }
}

export function social(sim) {
  const S = sim.settlers;
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const a = S[i], b = S[j];
    if (a.act === 'sleep' || b.act === 'sleep') continue;
    if (dist(a, b) < 15) { a.rel[b.id] = Math.min(100, a.rel[b.id] + 0.5 / 60); b.rel[a.id] = Math.min(100, b.rel[a.id] + 0.5 / 60); }
  }
  // a wish said to the leader in passing (brain.js tellLeader): awake, both of them, and near
  const lead = S.find((o) => o.role === 'leader');
  if (lead && !ASLEEP.has(lead.act)) for (const s of S) if (s.wish && s !== lead && !ASLEEP.has(s.act) && dist(s, lead) < TUNE.wishR) tellLeader(sim, s, lead);
  // a complaint, the same way (item 9a, W2); one not said within TUNE.gripeDays is forgotten
  for (const s of S) if (s.gripe && sim.t - s.gripe.t > TUNE.gripeDays * DAY) delete s.gripe;
  if (lead && !ASLEEP.has(lead.act)) for (const s of S) if (s.gripe && s !== lead && !ASLEEP.has(s.act) && dist(s, lead) < TUNE.wishR) { heardGripe(sim, s, lead, s.gripe); delete s.gripe; }
  // and the trade the guidebook says to ask about an idea, when the leader next meets them (W3b-2, scrum.js)
  if (lead && !ASLEEP.has(lead.act)) meetTrade(sim, lead);
}
// A complaint the leader hears (or, from the leader, notes): kept as a problem (comfort.js problemsOf), and a
// vote for the guidebook's idea that answers it (W3b-2, scrum.js heardVote). `scrum`: said at the morning scrum
export function heardGripe(sim, s, lead, g, scrum = false) {
  sim.gripes.push({ t: sim.t, sid: s.id, k: g.k, side: g.side, at: g.at, deg: g.deg, lost: g.lost || 0 });
  while (sim.gripes.length && sim.t - sim.gripes[0].t > TUNE.gripeKeepDays * DAY) sim.gripes.shift();
  const what = COMFORT[g.k].sides[g.side] + ' ' + WHERE[g.at];
  if (s === lead) event(sim, s, 'gripe', s.name + ' noted a night ' + what + '.');
  else {
    say(sim, s, COMFORT[g.k].said[g.side](WHERE[g.at], g.at), 'say');
    event(sim, s, 'gripe', s.name + ' told ' + lead.name + (scrum ? ' at the morning scrum' : '') + ' the nights are ' + what + '.');
  }
  heardVote(sim, s, lead, g);
}
const ASLEEP = new Set(['sleep', 'collapsed']);

function phase1Check(sim) {
  if (sim.phase1) return;
  const builtAll = PHASE1_BUILDS.every((b) => built(sim, b)) && sleepPlaces(sim) >= PHASE1_SLEEPS;
  const food = mealUnits(sim) >= foodTarget(sim);
  const ok = sim.settlers.every((s) => ['health', 'energy', 'hunger', 'thirst', 'mood', 'clean'].every((k) => s.m[k] >= 50));
  if (!ok) {
    sim.okSince = null;
    if (builtAll) { const b = sim.settlers.flatMap((s) => ['health', 'energy', 'hunger', 'thirst', 'mood', 'clean'].filter((k) => s.m[k] < 50).map((k) => s.name + ' ' + k)); sim.breakers = sim.breakers || {}; for (const k of b) sim.breakers[k] = (sim.breakers[k] || 0) + 1; }
  } else if (sim.okSince == null) sim.okSince = sim.t;
  sim.p1 = { builtAll, food, okHours: sim.okSince == null ? 0 : (sim.t - sim.okSince) / HOUR };
  if (builtAll && food && sim.okSince != null && sim.t - sim.okSince >= 48 * HOUR) {
    sim.phase1 = { done: true, t: sim.t, day: dayOf(sim) };
    event(sim, null, 'phase1', 'Phase 1 complete: the camp can sleep eight. Time to call the mainland.');
  }
}
export const sleepPlaces = (sim) => sim.sites.reduce((a, x) => a + (x.done && !x.gone && BUILDINGS[x.type].sleeps || 0), 0);

// The phone call (CD, 2026-12-05): after phase 1, a call to the mainland reports the camp's state
// and brings a boat: four newcomers, rations, and a crate of tools for phase 2. Input {type:'call'}.
export function callMainland(sim) {
  if (!sim.phase1 || sim.call) return false;
  sim.call = { t: sim.t, arrive: sim.t + ARRIVAL_HOURS * HOUR, landed: null };
  const lead = sim.settlers.find((s) => s.role === 'leader');
  event(sim, lead, 'call', (lead ? lead.name : 'The leader') + ' called the mainland: the camp is ready for four more. A boat is on its way.');
  return true;
}
// The call's boat sets out when it is due (and the last one has gone): the newcomers come in on it and
// step ashore as the founders did; their rations and tools come off it in a crate.
function arrivals(sim) {
  if (!sim.call || sim.call.landed != null || sim.call.boat != null || sim.boat || sim.t < sim.call.arrive) return;
  sim.call.boat = sim.t;
  const k0 = sim.settlers.length;
  NEWCOMERS.forEach((f, i) => sim.settlers.push(newSettler(sim, f, i, false)));
  const S = sim.settlers;
  for (let i = k0; i < S.length; i++) for (const o of S) if (o !== S[i]) { S[i].rel[o.id] = 40 + Math.floor(rnd(sim, 'settlers').next() * 21); if (!(S[i].id in o.rel)) o.rel[S[i].id] = 40 + Math.floor(rnd(sim, 'settlers').next() * 21); }
  launchBoat(sim, 'call', S.slice(k0).map((x) => x.id), { crate: true, rations: ARRIVAL_RATIONS, tools: CRATE_TOOLS.slice() });
  event(sim, null, 'boat', 'A rowboat is coming in from the mainland with ' + NEWCOMERS.map((f) => f.name).join(', ') + '.');
}

/* ------------------------------ the rowboat ------------------------------ */
// One rowboat makes every trip (the CD, 2026-12-07): it rows in from 70 m out, beaches, its
// passengers walk up it and over the bow one by one, its crate is set on the sand, and its rower
// backs it off, turns it and rows away. Its passengers are aboard (s.aboard: their seat, and once
// they stand, how far along their way out they are) and do nothing else until they are ashore.
// Where it goes is boat.js's; the path is the island's, so it is kept beside the nav, not saved.
const PATHS = new WeakMap();
export function pathOf(sim) { let p = PATHS.get(sim.isl); if (!p) { p = boatPath(sim.isl, sim.lay); PATHS.set(sim.isl, p); } return p; }
function launchBoat(sim, trip, ids, cargo) {
  sim.boat = { trip, leg: 'in', d: 0, row: 0, aboard: ids.slice(), cargo, next: null };
  ids.forEach((id, i) => { const s = sim.settlers.find((x) => x.id === id); s.aboard = { seat: i, m: null }; s.act = 'sit-boat'; s.speed = 0; s.task = null; });
  placeAboard(sim);
}
// Seated passengers ride with the boat; one walking out goes along their way at the boat's floor.
function placeAboard(sim) {
  const B = sim.boat, P = boatPose(B, pathOf(sim));
  setDeck(P);
  for (const id of B.aboard) {
    const s = sim.settlers.find((x) => x.id === id); if (!s || !s.aboard) continue;
    const q = SEATS[s.aboard.seat];
    if (s.aboard.m == null) { const w = toWorld(P, q.x, 0, q.z); s.x = w[0]; s.z = w[2]; s.yaw = q.face > 0 ? P.yaw : P.yaw + Math.PI; continue; }
    const W = wayOut(s.aboard.seat), a = along(W, [q.x, q.z], s.aboard.m), b = along(W, [q.x, q.z], s.aboard.m + 0.2);
    const w = toWorld(P, a[0], 0, a[1]), v = toWorld(P, b[0], 0, b[1]);
    s.x = w[0]; s.z = w[2]; if (Math.hypot(v[0] - w[0], v[2] - w[2]) > 1e-6) s.yaw = Math.atan2(v[2] - w[2], v[0] - w[0]);
  }
}
function stepBoat(sim) {
  const B = sim.boat; if (!B) return;
  const v = BOAT.pace * TICK;
  if (B.leg === 'in') {
    B.d += v; B.row += v;
    if (B.d >= BOAT.far) { B.leg = 'ashore'; B.d = 0; B.next = sim.t + BOAT.gap; beached(sim); }
  } else if (B.leg === 'ashore') {
    for (const id of B.aboard.slice()) {
      const s = sim.settlers.find((x) => x.id === id), A = s && s.aboard; if (!A) { B.aboard.splice(B.aboard.indexOf(id), 1); continue; }
      if (A.m == null) continue;
      A.m += BOAT.walk * TICK;
      if (A.m >= wayLength(wayOut(A.seat), [SEATS[A.seat].x, SEATS[A.seat].z])) stepAshore(sim, s);
    }
    if (sim.t >= B.next) {
      const sit = B.aboard.map((id) => sim.settlers.find((x) => x.id === id)).find((s) => s && s.aboard && s.aboard.m == null);
      if (sit) { sit.aboard.m = 0; sit.act = 'walk'; sit.speed = BOAT.walk; B.next = sim.t + BOAT.gap; }
      else if (!B.aboard.length && B.cargo.crate && !B.cargo.ashore) { unload(sim); B.next = sim.t + BOAT.wait; }
      else if (!B.aboard.length) { B.leg = 'back'; B.d = 0; }
    }
  } else if (B.leg === 'back') {
    B.d += v * 0.6; B.row -= v * 0.6;
    if (B.d >= BOAT.back) { B.leg = 'turn'; B.d = 0; }
  } else if (B.leg === 'turn') {
    B.d += TICK; B.row += v * 0.5;
    if (B.d >= BOAT.turn) { B.leg = 'out'; B.d = 0; }
  } else {
    B.d += v; B.row += v;
    if (B.d >= BOAT.far) { sim.boat = null; setDeck(null); event(sim, null, 'boat', 'The rowboat went back to the mainland.'); return; }
  }
  placeAboard(sim);
}
function beached(sim) {
  const B = sim.boat;
  if (B.trip === 'founders') event(sim, null, 'landed', 'The rowboat beached at the landing: the four come ashore with one crate of rations and one set of tools.');
  else { if (sim.call) sim.call.landed = sim.t; event(sim, null, 'arrive', 'The rowboat beached at the landing with ' + NEWCOMERS.map((f) => f.name).join(', ') + '.'); }
}
function stepAshore(sim, s) {
  const B = sim.boat;
  B.aboard.splice(B.aboard.indexOf(s.id), 1);
  const p = nearestPassable(sim.nav, { x: s.x, z: s.z });
  s.x = p.x; s.z = p.z; s.aboard = null; s.act = 'idle'; s.speed = 0;
  s.yaw = Math.atan2(sim.isl.camp.z - s.z, sim.isl.camp.x - s.x);
}
// The crate onto the sand beside the bow (it stays there: the landing's own crate); what it holds
// is the camp's from then on.
function unload(sim) {
  const B = sim.boat, P = boatPose(B, pathOf(sim)), a = CRATE.ashore[sim.crates.length % CRATE.ashore.length], w = toWorld(P, a[0], 0, a[1]);
  sim.crates.push({ x: w[0], z: w[2], yaw: P.yaw + 0.3 * (sim.crates.length - 0.5) });
  B.cargo.ashore = sim.t;
  if (B.cargo.rations) addFood(sim, 'dried', B.cargo.rations);
  if (B.trip === 'call') sim.water = TUNE.caskL;   // and water: the cask filled (assumed, not decided)
  for (const k of B.cargo.tools || []) sim.tools[k] = { cond: 100, by: null };
  if (B.trip === 'call') event(sim, null, 'arrive', 'The crate came ashore: ' + B.cargo.rations + ' dried rations and tools: ' + CRATE_LIST + '.');
}

// A drink from the cask: up to a full meter, as far as the water goes.
export function drinkFrom(sim, s) {
  const want = (100 - s.m.thirst) * TUNE.litrePerThirst, L = Math.min(want, sim.water || 0);
  if (L <= 0) return 0;
  sim.water -= L; s.m.thirst = Math.min(100, s.m.thirst + L / TUNE.litrePerThirst); s.drankAt = sim.t;
  return L;
}

// Each still boils while its pot holds sea water and the campfire is built: fresh water drips into the
// cask (and runs over it, full), TUNE.stillSea times as much sea water boiled off.
function stillTick(sim, dt) {
  const st = sim.still;
  if (!st || !built(sim, 'campfire')) return;
  for (let k = 0; k < st.sea.length; k++) {
    if (st.sea[k] <= 0) continue;
    const f = Math.min(TUNE.stillRate * dt / HOUR, st.sea[k] / TUNE.stillSea);
    st.sea[k] = Math.max(0, st.sea[k] - f * TUNE.stillSea);
    sim.water = Math.min(TUNE.caskL, (sim.water || 0) + f); sim.stilled = (sim.stilled || 0) + f;
  }
}

/* ------------------------------ the tick ------------------------------ */
export function step(sim) {
  sim.tick++; sim.t += TICK;
  stillTick(sim, TICK);
  for (const s of sim.settlers) drain(sim, s, TICK);
  for (const s of sim.settlers) runSettler(sim, s, TICK);
  if (sim.tick % 6 === 0) { social(sim); scrumTick(sim); for (const s of sim.settlers) { markSeen(sim, s); discover(sim, s); } }
  if (sim.tick % 60 === 0) leaderTick(sim);
  if (sim.tick % 360 === 0) { worldHourly(sim); phase1Check(sim); }
  if (sim.call) arrivals(sim);
  if (sim.boat) stepBoat(sim);
  // the hour as ticks: pin any player input to the tick it arrived on
}
export function runFor(sim, secs) { const n = Math.round(secs / TICK); for (let i = 0; i < n; i++) step(sim); }

// A nudge: one of the CD's controls (the goals board's order, a goal added or taken off, a settler's plan
// reordered, Do now, Later, the call to the mainland), or later a storyteller's. It enters the game as a
// message on the event bus (bus.js), which records it with the tick it came on (sim.nudges, kept in the
// save), puts it in the chronicle and carries it out (brain.js applyPlayerInput); the answer is the
// nudge's (true, false or 'refused'). A run with no nudges is the design's ant farm mode.
export function nudge(sim, input, by = 'player') {
  const rec = { ...input, tick: sim.tick, by };
  return emit(sim, { type: 'nudge', sid: rec.sid ?? null, text: nudgeText(sim, rec), rec });
}
listen('nudge', (sim, msg) => { sim.nudges.push(msg.rec); return applyPlayerInput(sim, msg.rec); });
function nudgeText(sim, rec) {
  const s = rec.sid != null ? sim.settlers[rec.sid] : null, g = (id) => (GOALS[id] ? GOALS[id].label.toLowerCase() : id), who = rec.by === 'player' ? 'You' : 'The storyteller';
  switch (rec.type) {
    case 'goalMove': return who + ' moved ' + g(rec.id) + ' to place ' + (rec.to + 1) + ' on the goals board.';
    case 'goalAdd': return who + ' put ' + g(rec.id) + ' on the goals board.';
    case 'goalRemove': return who + ' took ' + g(rec.id) + ' off the goals board.';
    case 'goalUnpin': return who + ' unpinned ' + g(rec.id) + ': the leader ranks it again.';
    case 'call': return who + ' called the mainland.';
    case 'reorder': return s && who + ' moved a job up ' + s.name + "'s plan.";
    case 'doNow': return s && who + ' asked ' + s.name + ' to do a job now.';
    case 'later': return s && who + ' asked ' + s.name + ' to put off ' + (rec.need || 'a need') + ' for ' + (rec.hours || 1) + ' h.';
  }
  return who + ' nudged the colony (' + rec.type + ').';
}
export function assignTask(sim, s, kind, opts = {}) {
  const T = makeTask(sim, s, kind, opts);
  if (!T) return null;
  if (opts.pinned) T.pinned = true;
  preempt(sim, s, T);
  return T;
}

// Re-run a game from its seed, sending each recorded nudge again on the tick it came (a save holds both:
// replay(snap.seed, snap.nudges, snap.tick, { islandV: snap.islandV })).
export function replay(seed, nudges, toTick, opts = {}) {
  const sim = createSim(seed, { islandV: opts.islandV, ashore: opts.ashore });   // ashore: a test's game that began on the sand
  let k = 0;
  while (sim.tick < toTick || (k < nudges.length && nudges[k].tick <= sim.tick)) {
    while (k < nudges.length && nudges[k].tick === sim.tick) { const { tick, by, ...input } = nudges[k++]; nudge(sim, input, by || 'player'); }
    if (sim.tick >= toTick) break;
    step(sim);
  }
  return sim;
}

/* ------------------------------ save / load ------------------------------ */
export function snapshot(sim) {
  const o = {};
  for (const k in sim) if (k !== 'isl' && k !== 'nav' && k !== 'lay' && k !== 'R') o[k] = sim[k];
  o.R = {}; for (const k in sim.R) o.R[k] = sim.R[k].save();
  return JSON.parse(JSON.stringify(o));
}
// A save is only loaded whole: anything missing or malformed throws, and the page starts fresh.
// (Thirst came in 2026-12-08: a save from before it has none, and restore() gives it one.)
const METER_KEYS = ['health', 'energy', 'hunger', 'mood', 'bladder', 'bowel', 'clean'];
export function validateSnap(o) {
  const bad = (why) => { throw new Error('bad save: ' + why); };
  if (!o || typeof o !== 'object') bad('not an object');
  if (!Number.isInteger(o.seed) || !Number.isFinite(o.t) || !Number.isInteger(o.tick)) bad('clock');
  for (const k of ['settlers', 'food', 'sites', 'piles', 'traps', 'goals', 'events', 'bubbles']) if (!Array.isArray(o[k])) bad(k);
  // the nudges (a save from before E1 calls them inputs) and the chronicle (none before E1)
  const nudges = o.nudges ?? o.inputs;
  if (!Array.isArray(nudges) || nudges.some((r) => !r || typeof r.type !== 'string' || !Number.isInteger(r.tick))) bad('nudges');
  if (o.chronicle != null && !(Array.isArray(o.chronicle) && o.chronicle.every((e) => e && Number.isFinite(e.t) && typeof e.type === 'string' && typeof e.text === 'string'))) bad('chronicle');
  if (o.v !== SAVE_V) bad('version ' + o.v);
  if (o.islandV != null && ![1, 2, 3].includes(o.islandV)) bad('island version ' + o.islandV);
  if (o.boat != null) {
    const B = o.boat;
    if (!['in', 'ashore', 'back', 'turn', 'out'].includes(B.leg) || !Number.isFinite(B.d) || !Number.isFinite(B.row) || !Array.isArray(B.aboard) || !B.cargo) bad('boat');
    for (const id of B.aboard) { const s = o.settlers.find((x) => x && x.id === id); if (!s || !s.aboard || !Number.isInteger(s.aboard.seat) || !SEATS[s.aboard.seat] || (s.aboard.m != null && !Number.isFinite(s.aboard.m))) bad('boat passenger'); }
  }
  if (o.water != null && !(Number.isFinite(o.water) && o.water >= 0)) bad('water');
  if (o.buckets != null && !(Array.isArray(o.buckets) && o.buckets.every((b) => b && Number.isInteger(b.id) && Number.isFinite(b.water) && b.water >= 0 && b.water <= TUNE.bucketL && (b.x === null ? b.z === null : Number.isFinite(b.x) && Number.isFinite(b.z))))) bad('buckets');
  if (o.tubs != null && !(Array.isArray(o.tubs) && o.tubs.length === SHOWER_STALLS.length && o.tubs.every((u) => u && Number.isFinite(u.water) && u.water >= 0 && u.water <= TUNE.tubL && Number.isFinite(u.open) && u.open >= 0 && u.open <= 1))) bad('tubs');
  if (o.bucketsWanted != null && !(Number.isInteger(o.bucketsWanted) && o.bucketsWanted >= 0 && o.bucketsWanted <= TUNE.bucketsMax)) bad('buckets wanted');
  for (const k of ['cabinWishes']) if (o[k] != null && !(Array.isArray(o[k]) && o[k].every(Number.isFinite))) bad(k);
  if (o.settlers.every((s) => s && typeof s === 'object')) { checkComfort(o, bad); checkScrum(o, bad); }   // item 9a, W2 (comfort.js), W3b-2 (scrum.js)
  checkColony(o, bad);   // E3a (colony.js); a save from before has none, and restore keeps createSim's
  if (o.still != null && !(o.still && Array.isArray(o.still.sea) && o.still.sea.length === 2 && o.still.sea.every((v) => Number.isFinite(v) && v >= 0))) bad('still');
  if (o.crates != null && (!Array.isArray(o.crates) || o.crates.some((c) => !c || ![c.x, c.z, c.yaw].every(Number.isFinite)))) bad('crates');
  if (o.settlers.length !== FOUNDERS.length && o.settlers.length !== FOUNDERS.length + NEWCOMERS.length) bad('settler count');
  for (const s of o.settlers) {
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z) || !Number.isFinite(s.yaw)) bad('settler position');
    if (s.carry && s.carry.buckets && !(Array.isArray(s.carry.buckets) && s.carry.buckets.every((id) => (o.buckets || []).some((b) => b && b.id === id)))) bad('settler buckets');
    if (!s.m || METER_KEYS.some((k) => !Number.isFinite(s.m[k])) || (s.m.thirst != null && !Number.isFinite(s.m.thirst))) bad('settler meters');
    if (s.pass && (typeof s.pass.name !== 'string' || ![s.pass.t, s.pass.period, s.pass.yaw, s.pass.start?.x, s.pass.end?.z, s.pass.at?.y].every(Number.isFinite) || (s.pass.h != null && !Number.isFinite(s.pass.h) && !(Array.isArray(s.pass.h.rises) && s.pass.h.rises.every(Number.isFinite) && Number.isFinite(s.pass.h.tread)) && !['h', 'fill', 'rim', 'ahead', 'off'].every((k) => Number.isFinite(s.pass.h[k])) && !(Number.isFinite(s.pass.h.h) && (s.pass.h.side === 1 || s.pass.h.side === -1))))) bad('settler pass');
    if (s.bed != null && !(Number.isInteger(s.bed.i) && s.bed.i >= 0 && (s.bed.i < CABIN.beds.length * CABINS.max || (s.bed.i >= SHORE_BED0 && s.bed.i < SHORE_BED0 + VENT.beds.length * SHORE_CABINS)) && [s.bed.at?.x, s.bed.at?.y, s.bed.at?.z, s.bed.yaw, s.bed.h?.h].every(Number.isFinite) && (s.bed.h.side === 1 || s.bed.h.side === -1))) bad('settler bed');
    if (!Array.isArray(s.plan) || !s.stats || !(s.beliefs || (s.lessons && s.exp)) || !s.rel || !Array.isArray(s.log)) bad('settler fields');
    // the beliefs (step E4a): a confidence from 0 to 1 for a written lesson each (a save from before has lessons)
    if (s.beliefs && (typeof s.beliefs !== 'object' || Object.entries(s.beliefs).some(([k, b]) => !LESSONS[k] || !b || !(b.c >= 0 && b.c <= 1) || !Number.isInteger(b.n) || !Number.isFinite(b.day)))) bad('settler beliefs');
    if (s.wish != null && !(s.wish.k === 'cabin' && Number.isFinite(s.wish.t))) bad('settler wish');
    if (s.wished != null && !Number.isFinite(s.wished)) bad('settler wished');
    for (const T of [s.task, ...s.plan.filter((it) => it && it.steps !== undefined)]) if (T && (!Array.isArray(T.steps) || !Number.isInteger(T.i))) bad('task steps');
  }
  if (!o.tools || TOOLS.some((k) => !o.tools[k] || !Number.isFinite(o.tools[k].cond))) bad('tools');
  const isMap = (m) => m && typeof m === 'object' && Object.keys(m).every((k) => (isLog(k) || isStone(k) || k === 'rope' || k === 'plank') && Number.isInteger(m[k]) && m[k] >= 0);
  if (!isMap(o.stock)) bad('stock');
  for (const x of o.sites) if (!x || !isMap(x.need) || !isMap(x.have) || !STRUCTURES[x.type]) bad('site');
  for (const x of o.sites) if (x.type === 'pier' && !(x.pier && Number.isInteger(x.pier.n) && x.pier.n >= 1 && Array.isArray(x.pier.floors) && x.pier.floors.length === x.pier.n + 1 && [x.pier.x, x.pier.z, x.pier.h0, x.pier.ux, x.pier.uz, x.pier.rx, x.pier.rz, ...x.pier.floors].every(Number.isFinite) && x.pier.ladder && [x.pier.ladder.x, x.pier.ladder.z, x.pier.ladder.floor, x.pier.ladder.h, x.pier.ladder.edge].every(Number.isFinite))) bad('pier site');
  for (const x of o.sites) if (x.type === 'path' && !(x.path && POIS.includes(x.path.to) && Array.isArray(x.path.segs) && x.path.segs.length && x.path.segs.every((g) => g && Array.isArray(g.a) && Array.isArray(g.b) && [...g.a, ...g.b, g.w, g.ch].every(Number.isFinite) && g.a.length === 2 && g.b.length === 2 && Number.isInteger(g.st) && g.st >= 0 && g.st <= DONE && Array.isArray(g.trees) && Array.isArray(g.bushes)) && (x.used == null || isMap(x.used)))) bad('path site');
  for (const x of o.sites) if (x.type === 'pondcabin' && x.cabin != null && !(Number.isInteger(x.cabin) && x.cabin >= 0 && x.cabin < CABINS.max)) bad('cabin site');
  for (const x of o.sites) if (x.type === 'shorecabin' && x.cabin != null && !(Number.isInteger(x.cabin) && x.cabin >= 0 && x.cabin < SHORE_CABINS)) bad('shore cabin site');
  // the shore cabins' windows and beds (W3c; a save from before has none)
  const isObj = (m) => m && typeof m === 'object' && !Array.isArray(m);
  if (o.windows != null && !(isObj(o.windows) && Object.keys(o.windows).every((k) => /^\d+$/.test(k) && +k < SHORE_CABINS) && Object.values(o.windows).every((a) => Array.isArray(a) && a.length === VENT.windows.length && a.every((v) => v === 0 || v === 1)))) bad('windows');
  if (o.shoreBeds != null && !(isObj(o.shoreBeds) && Object.entries(o.shoreBeds).every(([k, v]) => /^\d+$/.test(k) && +k >= SHORE_BED0 && +k < SHORE_BED0 + VENT.beds.length * SHORE_CABINS && o.settlers.some((q) => q && q.id === v)))) bad('shore beds');
  // a lean-to being taken down or taken down (W3d; a save from before has none): x.down its hours, x.gone once down,
  // x.pile the pile its parts go to
  const fin0 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  for (const x of o.sites) if ((x.down != null || x.gone != null || x.pile != null) && !(x.done && SLEEP_ORDER.includes(x.type) && (x.down == null || (fin0(x.down.prog) && fin0(x.down.hours) && x.down.hours > 0 && x.down.prog <= x.down.hours)) && (x.gone == null || (x.gone === true && x.down != null)) && (x.pile == null || Number.isInteger(x.pile)))) bad('site taken down');
  for (const x of o.sites) if (x.type === 'steps' && !(x.stair && Array.isArray(x.stair.rises) && x.stair.rises.every(Number.isFinite) && [x.stair.x, x.stair.y, x.stair.z, x.stair.yaw, x.stair.tread].every(Number.isFinite))) bad('steps site');
  for (const p of o.piles) if (!p || !isMap(p.load) || (p.by != null && !(Number.isInteger(p.by) && Number.isInteger(p.task)))) bad('pile');
  if (!o.world || !o.world.felled || !o.world.fallen || !o.world.rocks || !o.world.bushes || !o.world.reserved) bad('world');
  for (const k of ['patch']) if (o.world[k] != null && (typeof o.world[k] !== 'object' || Array.isArray(o.world[k]))) bad('world.' + k);
  for (const k of ['known', 'foundBy']) if (o[k] != null && (typeof o[k] !== 'object' || Array.isArray(o[k]))) bad(k);
  for (const id in o.world.fallen) { const f = o.world.fallen[id]; if (!f || !Number.isFinite(f.dir) || !Array.isArray(f.taken)) bad('fallen tree'); }
  for (const id in o.world.limbs || {}) { const L = o.world.limbs[id]; if (!L || !Number.isInteger(L.n) || !Array.isArray(L.down) || L.down.some((d) => !d || !Number.isInteger(d.j) || !Array.isArray(d.bucked) || !Array.isArray(d.taken))) bad('limbs'); }
  if (!o.R || typeof o.R !== 'object' || Array.isArray(o.R)) bad('random streams');
  for (const k in o.R) if (!Array.isArray(o.R[k]) || o.R[k].length !== 4 || o.R[k].some((v) => !Number.isFinite(v))) bad('random stream ' + k);
}
export function restore(snap) {
  validateSnap(snap);
  const sim = createSim(snap.seed, { islandV: snap.islandV ?? 1 });   // a save from before the ledges: version 1
  for (const k in snap) if (k !== 'R' && k !== 'inputs') sim[k] = snap[k];
  sim.islandV = sim.isl.version;
  for (const k in snap.R) if (!OLD_STREAMS.includes(k)) rnd(sim, k).load(snap.R[k]);
  // a save from before E1: its inputs are the nudges; no chronicle yet
  if (!('nudges' in snap)) sim.nudges = (snap.inputs || []).map((r) => ({ by: 'player', ...r }));
  sim.chronicle ??= [];
  // a save from before E3a: the projects on its board counted as proposed (colony.js oldColony)
  if (!('colony' in snap)) sim.colony = oldColony(sim, snap);
  const defs = [...FOUNDERS, ...NEWCOMERS];
  for (const s of sim.settlers) s.look = defs[s.id] ? defs[s.id].look : s.look;
  sim.world.wear ??= {};   // a save from before trodden ground: none yet
  sim.world.limbs ??= {};  // a save from before limbing: no limb cut yet
  sim.world.patch ??= {};  // a save from before the fruit patches: none picked (none found: createSim's)
  if (!('place' in snap)) sim.place = oldPlace();   // a save from before the place: 15 degrees south, as its sky was
  if (!('boat' in snap)) sim.boat = null;      // a save from before the rowboat: everyone already ashore
  if (!('crates' in snap)) sim.crates = [];    // (and no crate on the sand)
  // a save from before thirst (2026-12-08): everyone has just drunk, and the cask holds what landed
  if (!('water' in snap)) { sim.water = TUNE.startWater; sim.still = { sea: [0, 0] }; for (const s of sim.settlers) s.m.thirst = 85; }
  // (a save from before buckets keeps createSim's: none made, none wanted)
  // a save whose crate came ashore before it held the pier and path tools: they were in it after all
  // (assumed, not decided: no second trip for them)
  if (sim.tools.sledge) for (const k of CRATE_TOOLS) sim.tools[k] ??= { cond: 100, by: null };
  // a save from before rope: a site under way wants the lashings its building now has
  for (const x of sim.sites) if (!x.done && BUILDINGS[x.type]) for (const k in BUILDINGS[x.type].cost) if (!(k in x.need)) x.need[k] = BUILDINGS[x.type].cost[k];
  // a save from before the shore cabins were the ventcabin (W3c): a shore cabin under way wants what the ventcabin
  // is made of (its windows, shutters and vent), and one built gives out its beds
  if (!('windows' in snap)) {
    for (const x of sim.sites) if (x.type === 'shorecabin' && !x.done) x.need = { ...BUILDINGS.shorecabin.cost };
    sim.windows = {};
    if (sim.sites.some((x) => x.type === 'shorecabin' && x.done)) assignShoreBeds(sim);
  }
  sim.shoreBeds ??= {};
  // a save from before the beliefs (E4a): each lesson learned a belief as sure as its number was far along
  for (const s of sim.settlers) {
    if (!s.beliefs) s.beliefs = beliefsFromLessons(s);
    delete s.lessons; delete s.exp; s.dayRisk ??= {}; s.dayHarm ??= {};
  }
  setDeck(sim.boat ? boatPose(sim.boat, pathOf(sim)) : null);
  updatePaths(sim);
  updateLinks(sim);
  updatePiers(sim);
  return sim;
}
export function simHash(sim) { return hashState(snapshot(sim)); }
