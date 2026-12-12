// paths.js - the paths the settlers build from camp to each point of interest they know of (the CD's
// phase 2 brief, 2026-12-07: "they begin working on clearing a nicer path from base camp to P.O.I ...
// removing low-hanging branches from trees or clearing away other foliage like bushes. Then the path
// can be hardened to prevent grass from growing there by using tools like a hand tiller and rake to
// dislodge grasses from the dirt and cleared them away, leaving only dirt, then spread gravel and
// compact it with a tamper ... The final step for the pathways can be to put logs along the left and
// right edges of the gravel path."). Colony Sim's glue: where a path runs on this island, the stages
// each stretch of it goes through, what each needs, and the jobs open on it now. The tools and the
// acts are the crate's and zmh-anim's (the twist tiller, the rake and the tamper: tool use version 2;
// the axe and the pick as ever); the ground the path is drawn with is zmh-materials' (soil, gravel).
//
// How (assumed, not decided): the way a settler would walk from the fire to the place (nav.js
// findPath, so a later path follows an earlier one wherever that is quicker), cut into stretches of
// PATH.seg (an 8 ft log, so one log edges each side of a stretch) PATH.half a side of its line.
// Nothing is built inside the camp's yard (PATH.yard of the fire), on a building's ground, in water or
// on a cliff, where another path already runs, or the last PATH.short before the place; a stretch
// that would run over a trunk or a stump moves aside up to a metre, and is left out if it cannot.
// Each stretch goes through the STAGES in order, each by one worker at a time: clear (the limbs in
// reach of trees whose trunks stand within PATH.clearR, cut lowest first, and the bushes within
// PATH.bushR grubbed out with the pick), till, rake the loosened grass away, break a medium slab into
// gravel (the pick: 15 kg of basalt, a dressing a few millimetres deep rather than a bed; a bed of 5 cm
// would be ten times the stone, more than the quarry and the carrying can give), rake the gravel out,
// tamp it into the soil, and a small 8 ft log set along each edge. The
// block and the logs are brought out to the stretch they are for. Different stretches go through
// their stages at once, as far as the tools go round: so a crew strings out along the path, the
// tiller ahead and the logs last. A stretch whose gravel is tamped is quicker to walk (PATH.cost of
// grass's time, nav.js), and grass does not grow on a stretch once it is tilled.
import { heightAt, coverAt, COVER } from './island-terrain.js';
import { findPath, nearestPassable } from './nav.js';
import { treeLimbs } from './trees.js';
import { patchesOf, PATCH, POIS } from './patches.js';
import { FT, logR } from './materials.js';
import { BUILDINGS } from './data.js';

export const PATH = Object.freeze({
  seg: 8 * FT, half: 0.5, yard: 12, short: 3, clearR: 2.2, bushR: 1.2, trunkR: 0.75,
  block: 'sM', log: 'S8', cost: 0.85, grubH: 0.2,
});
export const STAGES = Object.freeze(['clear', 'till', 'rake', 'smash', 'spread', 'tamp', 'edge']);
export const ST = Object.freeze(Object.fromEntries(STAGES.map((k, i) => [k, i])));
export const DONE = STAGES.length;
// what each stage is: its working hours a stretch (assumed, not decided), zmh-anim's act, the tool,
// the attribute it leans on, and what it uses
export const STAGE = Object.freeze({
  clear: { act: 'chop', tool: 'axe', attr: 'STR', label: 'clear the way' },
  till: { h: 0.3, act: 'till', tool: 'tiller', attr: 'STR', label: 'till the turf' },
  rake: { h: 0.15, act: 'rake', tool: 'rake', attr: 'DEX', label: 'rake the loosened grass away' },
  smash: { h: 0.25, act: 'mine', tool: 'pick', attr: 'STR', k: PATH.block, n: 1, label: 'break a slab into gravel' },
  spread: { h: 0.1, act: 'rake', tool: 'rake', attr: 'DEX', label: 'rake the gravel out' },
  tamp: { h: 0.2, act: 'tamp', tool: 'tamper', attr: 'STR', label: 'tamp the gravel down' },
  edge: { h: 0.15, act: 'build', tool: null, attr: 'STR', k: PATH.log, n: 2, label: 'set a log along each edge' },
});
export const poiLabel = (k) => (k === 'pond' ? 'pond' : PATCH[k].label);
export const PATH_POIS = POIS;
export const pathTarget = (isl, nav, fire, kind) => {
  const p = kind === 'pond' ? isl.pond : patchesOf(isl, nav).find((q) => q.kind === kind);
  if (!p) return null;
  const d = Math.hypot(fire.x - p.x, fire.z - p.z) || 1, back = kind === 'pond' ? (isl.pond.r || 6) + 2 : 4;
  return nearestPassable(nav, { x: p.x + (fire.x - p.x) / d * back, z: p.z + (fire.z - p.z) / d * back });
};

// The stretches of the way from the fire to a point of interest, or null. sim: the trees, bushes,
// sites and other paths it keeps clear of.
export function pathPlan(sim, kind) {
  const isl = sim.isl, nav = sim.nav, fire = sim.lay.fire;
  const to = pathTarget(isl, nav, fire, kind); if (!to) return null;
  const pts = findPath(nav, fire, to); if (!pts || !pts.length) return null;
  // the walked runs (a leg that starts at a link's foot is the link: steps, not ground)
  const runs = [[{ x: fire.x, z: fire.z }]];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], prev = i ? pts[i - 1] : null;
    if (prev && prev.link != null) runs.push([]);
    runs[runs.length - 1].push({ x: p.x, z: p.z });
  }
  const segs = [], others = sim.sites.filter((x) => x.type === 'path' && x.path).flatMap((x) => x.path.segs);
  const sites = sim.sites.filter((x) => x.type !== 'path' && x.type !== 'steps' && x.type !== 'pier');
  // (and every cabin's place, built, planned or not yet either: a path is never laid across a cabin, W3c. The
  // places are the island's, sim.js cabinOf, so one on a path already laid could otherwise go up on it)
  sites.push(...[...(sim.lay.pondCabins || []).map((P) => ({ ...P, type: 'pondcabin', place: true })), ...(sim.lay.shoreCabins || []).map((P) => ({ ...P, type: 'shorecabin', place: true }))]);
  const plants = patchesOf(isl, nav).flatMap((q) => q.plants);
  runs.forEach((run, r) => {
    const cum = [0]; for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i].x - run[i - 1].x, run[i].z - run[i - 1].z));
    const total = cum[cum.length - 1], end = r === runs.length - 1 ? total - PATH.short : total;
    const at = (s) => { let i = 1; while (i < run.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return { x: run[i - 1].x + (run[i].x - run[i - 1].x) * t, z: run[i - 1].z + (run[i].z - run[i - 1].z) * t }; };
    for (let s = 0; s + PATH.seg <= end + 1e-6; s += PATH.seg) {
      const a0 = at(s), b0 = at(s + PATH.seg);
      if (Math.hypot(a0.x - fire.x, a0.z - fire.z) < PATH.yard) continue;
      const len = Math.hypot(b0.x - a0.x, b0.z - a0.z); if (len < PATH.seg * 0.6) continue;
      const ux = (b0.x - a0.x) / len, uz = (b0.z - a0.z) / len, nx = -uz, nz = ux;
      const g = place(sim, a0, b0, nx, nz, sites, others, plants);
      if (g) segs.push(g);
    }
  });
  return segs.length ? { to: kind, tx: to.x, tz: to.z, segs } : null;
}
// one stretch from a0 to b0, moved aside off any trunk; null where it cannot go
function place(sim, a0, b0, nx, nz, sites, others, plants) {
  const isl = sim.isl;
  for (const off of [0, 0.5, -0.5, 1, -1]) {
    const a = [a0.x + nx * off, a0.z + nz * off], b = [b0.x + nx * off, b0.z + nz * off];
    const m = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 };
    let ok = true;
    for (let k = 0; k <= 4 && ok; k++) {
      const x = a[0] + (b[0] - a[0]) * k / 4, z = a[1] + (b[1] - a[1]) * k / 4, c = coverAt(isl, x, z);
      if (c === COVER.SEA || c === COVER.POND || c === COVER.RIVER || c === COVER.CLIFF || heightAt(isl, x, z) < 0.4) ok = false;
    }
    if (!ok) return null;
    if (sites.some((x) => Math.hypot(x.x - m.x, x.z - m.z) < Math.max(...BUILDINGS[x.type].size.slice(0, 2)) / 2 + 1.5)) return null;
    if (sites.some((x) => x.place && [a, b].some((q) => Math.hypot(x.x - q[0], x.z - q[1]) < Math.max(...BUILDINGS[x.type].size.slice(0, 2)) / 2 + 1.5))) return null;
    if (others.some((o) => segDist(o, m.x, m.z) < 1.2 && Math.abs(((o.b[0] - o.a[0]) * (b[0] - a[0]) + (o.b[1] - o.a[1]) * (b[1] - a[1])) / PATH.seg / PATH.seg) > 0.6)) return null;
    const g = { a, b };
    if (plants.some((p) => segDist(g, p.x, p.z) < 1.4)) return null;
    if (isl.trees.some((t) => Math.abs(t.x - m.x) < 4 && Math.abs(t.z - m.z) < 4 && segDist(g, t.x, t.z) < PATH.trunkR)) continue;
    // what is in the way: trees whose low limbs reach over it, bushes on it
    const trees = isl.trees.filter((t) => !sim.world.felled[t.id] && Math.abs(t.x - m.x) < 5 && Math.abs(t.z - m.z) < 5 && segDist(g, t.x, t.z) < PATH.clearR && (sim.world.limbs[t.id]?.n ?? 0) < treeLimbs(isl, t).length).map((t) => t.id);
    const bushes = isl.bushes.filter((q) => !sim.world.bushes['g' + q.id] && segDist(g, q.x, q.z) < PATH.bushR).map((q) => q.id);
    let ch = bushes.length * PATH.grubH;
    for (const id of trees) { const t = isl.trees[id]; for (const L of treeLimbs(isl, t).slice(sim.world.limbs[id]?.n ?? 0)) ch += L.mins / 60; }
    return { a, b, trees, bushes, ch: Math.round(ch * 1000) / 1000, st: trees.length || bushes.length ? ST.clear : ST.till, w: 0 };
  }
  return null;
}
// distance from (x, z) to a stretch's line
export function segDist(g, x, z) {
  const dx = g.b[0] - g.a[0], dz = g.b[1] - g.a[1], L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - g.a[0]) * dx + (z - g.a[1]) * dz) / L2));
  return Math.hypot(g.a[0] + dx * t - x, g.a[1] + dz * t - z);
}
// a stretch's frame: its middle, its direction along, and its left
export function segFrame(g) {
  const dx = g.b[0] - g.a[0], dz = g.b[1] - g.a[1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
  return { mx: (g.a[0] + g.b[0]) / 2, mz: (g.a[1] + g.b[1]) / 2, ux, uz, nx: -uz, nz: ux, len: L };
}
// a stretch's working hours in all (its clearing as planned)
export const segHours = (g) => g.ch + STAGES.slice(1).reduce((a, k) => a + STAGE[k].h, 0);
export const pathHours = (P) => Math.round(P.segs.reduce((a, g) => a + segHours(g), 0) * 100) / 100;
export const pathCost = (P) => ({ [PATH.block]: P.segs.length, [PATH.log]: P.segs.length * 2 });
// the hours done: the stages finished and the one under way
export function pathProg(P) {
  let h = 0;
  for (const g of P.segs) {
    if (g.st > ST.clear) h += g.ch;
    for (let k = 1; k < Math.min(g.st, DONE); k++) h += STAGE[STAGES[k]].h;
    if (g.st >= DONE) h += STAGE.edge.h;
    h += g.w;
  }
  return h;
}

// What has been brought and not yet used, given to the stretches in order: per stretch { block, logs }
export function pathWaiting(x) {
  const P = x.path, used = x.used || {};
  let blocks = (x.have[PATH.block] || 0) - (used[PATH.block] || 0), logs = (x.have[PATH.log] || 0) - (used[PATH.log] || 0);
  return P.segs.map((g) => {
    const w = { block: 0, logs: 0 };
    if (g.st <= ST.smash && blocks > 0) { w.block = 1; blocks--; }
    if (g.st <= ST.edge) { const n = Math.min(2, Math.max(0, logs)); w.logs = n; logs -= n; }
    return w;
  });
}
// What a path still wants brought, one key per item, nearest the camp first (sim.js wanted)
export function pathWanted(x) {
  const out = [];
  pathWaiting(x).forEach((w, i) => {
    const g = x.path.segs[i];
    if (g.st <= ST.smash && !w.block) out.push(PATH.block);
    if (g.st <= ST.edge) for (let k = w.logs; k < 2; k++) out.push(PATH.log);
  });
  return out;
}
// Where a load is set down: beside the first stretch still waiting for the first thing in it (a block
// on the right of the way out, logs on the left)
export function pathDrop(x, k) {
  const W = pathWaiting(x), P = x.path;
  for (let i = 0; i < P.segs.length; i++) {
    const g = P.segs[i], w = W[i];
    if (k === PATH.block ? g.st <= ST.smash && !w.block : g.st <= ST.edge && w.logs < 2) {
      const f = segFrame(g), side = k === PATH.block ? -1.1 : 1.3;
      return { x: f.mx + f.nx * side, z: f.mz + f.nz * side };
    }
  }
  const g = P.segs[P.segs.length - 1], f = segFrame(g);
  return { x: f.mx, z: f.mz };
}
// The block's place and the logs' places beside a stretch (render.js and the smash's face)
export const blockAt = (g) => { const f = segFrame(g); return { x: f.mx - f.nx * 1.1, z: f.mz - f.nz * 1.1 }; };
export const edgeLogs = (g) => {
  const f = segFrame(g), o = PATH.half + logR(PATH.log);
  return [1, -1].map((sd) => ({ a: [g.a[0] + f.nx * o * sd, g.a[1] + f.nz * o * sd], b: [g.b[0] + f.nx * o * sd, g.b[1] + f.nz * o * sd] }));
};

// The next thing in the way on a stretch being cleared: { tree, limb } or { bush }, or null when it
// is clear (a tree felled or limbed by someone else meanwhile is passed over)
export function clearItem(sim, g) {
  for (const id of g.trees) {
    const t = sim.isl.trees[id]; if (sim.world.felled[id]) continue;
    const n = sim.world.limbs[id]?.n ?? 0;
    if (n < treeLimbs(sim.isl, t).length) return { tree: id, limb: n };
  }
  for (const id of g.bushes) if (!sim.world.bushes['g' + id]) return { bush: id };
  return null;
}
// The jobs open on a path now, nearest the camp first: { i, stage, item }. s: who would take one (the
// tools they already hold count as free); null for anyone.
export function pathJobs(sim, x, s) {
  const P = x.path, W = pathWaiting(x), out = [];
  const free = (k) => !k || (sim.tools[k] && (sim.tools[k].by == null || (s && sim.tools[k].by === s.id)));
  P.segs.forEach((g, i) => {
    if (g.st >= DONE) return;
    const who = sim.world.reserved['w' + x.id + ':' + i];
    if (who != null && (!s || who !== s.id)) return;
    const stage = STAGES[g.st], S = STAGE[stage];
    if (stage === 'clear') {
      const it = clearItem(sim, g);
      if (it && it.tree != null) { const r = sim.world.reserved['t' + it.tree]; if ((r != null && (!s || r !== s.id)) || !free('axe')) return; }
      if (it && it.bush != null && !free('pick')) return;
      out.push({ i, stage, item: it });
      return;
    }
    if (!free(S.tool)) return;
    if (stage === 'smash' && !W[i].block) return;
    if (stage === 'edge' && W[i].logs < 2) return;
    out.push({ i, stage, item: null });
  });
  return out;
}
