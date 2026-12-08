// patches.js - the island's three patches of fruit, points of interest for phase 2's exploring
// (the CD's phase 2 brief, 2026-12-07: "clusters of harvestable food sources... raspberry bushes,
// blueberries, bananas"; with fresh water, the four points of interest). Where each patch is on this
// island and the plants in it, a pure function of the island (so nothing about placement is saved;
// what has been picked is, in sim.world.patch). The plants are zmh-flora's raspberry, blueberry and
// banana (flora v2), drawn by render.js.
//
// Assumed, not decided (Colony Sim's placement, like steps.js and pier.js): raspberries on grass at a
// forest edge 110-320 m from camp; blueberries on the highest open grass 180-450 m out; bananas on
// wet ground 6-30 m from the river or the pond, 120-450 m out; every patch at least 80 m from the
// others and from the pond; 8, 6 and 5 plants in a patch, within 9-10 m of its middle.

import { COVER } from './island-terrain.js';
import { makeRng } from './rng.js';

export const PATCH = Object.freeze({
  raspberry: { label: 'raspberries', plants: 8, spread: 9, apart: 2.2, portions: 4, regrowDays: 4, near: [110, 320] },
  blueberry: { label: 'blueberries', plants: 6, spread: 9, apart: 2.6, portions: 4, regrowDays: 4, near: [180, 450] },
  banana: { label: 'bananas', plants: 5, spread: 10, apart: 3.5, portions: 6, regrowDays: 10, near: [120, 450] },
});
export const PATCH_KINDS = Object.freeze(Object.keys(PATCH));
// the four points of interest the exploring goal looks for: fresh water and the three patches
export const POIS = Object.freeze(['pond', ...PATCH_KINDS]);
export const SEE_PATCH = 35;       // metres: a patch is found by anyone who comes this close

const cache = new WeakMap();
// [{ kind, x, z, plants: [{ id, kind, x, z, portions }] }] for this island, in PATCH_KINDS order;
// a kind with nowhere to go is left out.
export function patchesOf(isl, nav) {
  if (cache.has(isl)) return cache.get(isl);
  const R = makeRng(isl.seed).stream('patches'), C = isl.CELL, cam = isl.camp, out = [];
  const cov = (x, z) => { const cx = Math.floor(x / C), cz = Math.floor(z / C); return cx < 0 || cz < 0 || cx >= isl.W || cz >= isl.H ? COVER.SEA : isl.cover[cz * isl.W + cx]; };
  const hAt = (x, z) => isl.h[Math.min(isl.H - 1, Math.max(0, Math.floor(z / C))) * isl.W + Math.min(isl.W - 1, Math.max(0, Math.floor(x / C)))];
  const walk = (x, z) => { const c = nav.cellOf(x, z); return c >= 0 && nav.comp[c] === nav.main && Number.isFinite(nav.base[c]); };
  const near = (x, z, k, r) => { for (let a = 0; a < 8; a++) if (cov(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) === k) return true; return false; };
  const water = (x, z) => Math.min(Math.hypot(x - isl.pond.x, z - isl.pond.z) - isl.pond.r, ...isl.river.map((p) => Math.hypot(x - p.x, z - p.z)));
  const taken = [{ x: isl.pond.x, z: isl.pond.z }];
  for (const kind of PATCH_KINDS) {
    const P = PATCH[kind], cand = [];
    for (let z = 3; z < isl.H * C; z += 6) for (let x = 3; x < isl.W * C; x += 6) {
      const d = Math.hypot(x - cam.x, z - cam.z), k = cov(x, z);
      if (d < P.near[0] || d > P.near[1] || !walk(x, z) || taken.some((t) => Math.hypot(t.x - x, t.z - z) < 80)) continue;
      if (kind === 'raspberry' && !(k === COVER.GRASS && near(x, z, COVER.FOREST, 8))) continue;
      if (kind === 'blueberry' && k !== COVER.GRASS) continue;
      if (kind === 'banana') { const w = water(x, z); if (!(k === COVER.GRASS || k === COVER.FOREST) || w < 6 || w > 30) continue; }
      if (water(x, z) < 6) continue;
      cand.push({ x, z, score: kind === 'blueberry' ? hAt(x, z) : R.next() });
    }
    if (!cand.length) continue;
    cand.sort((a, b) => b.score - a.score);
    const at = cand[Math.floor(R.next() * Math.min(cand.length, kind === 'blueberry' ? 12 : 40))];
    taken.push(at);
    const plants = [];
    for (let t = 0; t < 400 && plants.length < P.plants; t++) {
      const a = R.range(0, 2 * Math.PI), r = P.spread * Math.sqrt(R.next()), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
      if (!walk(x, z) || water(x, z) < 3 || cov(x, z) === COVER.CLIFF) continue;
      if (plants.some((p) => Math.hypot(p.x - x, p.z - z) < P.apart) || isl.trees.some((tr) => Math.abs(tr.x - x) < 2 && Math.abs(tr.z - z) < 2 && Math.hypot(tr.x - x, tr.z - z) < 1.6)) continue;
      plants.push({ id: kind.slice(0, 2) + plants.length, kind, x, z, portions: P.portions });
    }
    out.push({ kind, x: at.x, z: at.z, plants });
  }
  cache.set(isl, out);
  return out;
}
// every plant of every patch, by id
export function patchPlant(isl, nav, id) {
  for (const p of patchesOf(isl, nav)) for (const q of p.plants) if (q.id === id) return q;
  return null;
}
