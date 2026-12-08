// flora-host.js - Colony Sim's plants, from zmhstudio's zmh-flora kit (src/flora-*.js, vendored):
// which plants the island grows (FLORA_JOBS), how one is grown (floraBuild), and growing them off
// the main thread (startFlora). Each plant takes about a second to grow, so they are grown in a Web
// Worker built from the bundle's own flora code (build.mjs wraps those modules in FLORA_KIT for
// exactly this) and handed back as plain arrays. Where no worker can be made (src/ served as
// modules, or a browser that refuses a blob worker) they grow on the main thread one per timer
// tick instead, which stalls the page for about a second each. render.js draws its old boxes for a
// kind until its first plant arrives.
import { makeTree, makeShrub, limbsOf, pruneTree } from './flora-flora.js';
import { makeLods } from './flora-lod.js';
import { treeMesh } from './flora-mesh.js';

// The island's kinds (island-terrain.js: oak and pine 7-13 m, palm 6-9 m) at the middle of their range;
// render.js scales each instance to its own height. Two of each tree so a forest is not one tree
// repeated; the bush in three states of picking (Colony's bushes hold 6 portions of berries).
// Order is what arrives first: the camp's oaks and bushes before the far pines.
export const FLORA_JOBS = [
  { key: 'oak', variant: 0, species: 'oak', kind: 'tree', opts: { seed: 1, height: 10 } },
  { key: 'currant', variant: 0, species: 'currant', kind: 'shrub', opts: { seed: 1, fruit: 1 } },
  { key: 'currant', variant: 1, species: 'currant', kind: 'shrub', opts: { seed: 1, fruit: 0.5 } },
  { key: 'currant', variant: 2, species: 'currant', kind: 'shrub', opts: { seed: 1, fruit: 0 } },
  { key: 'pine', variant: 0, species: 'pine', kind: 'tree', opts: { seed: 1, height: 10 } },
  { key: 'palm', variant: 0, species: 'palm', kind: 'tree', opts: { seed: 1, height: 7.5 } },
  { key: 'oak', variant: 1, species: 'oak', kind: 'tree', opts: { seed: 2, height: 10 } },
  { key: 'pine', variant: 1, species: 'pine', kind: 'tree', opts: { seed: 2, height: 10 } },
  { key: 'palm', variant: 1, species: 'palm', kind: 'tree', opts: { seed: 2, height: 7.5 } },
  // the fruit patches (patches.js; zmh-flora v2), each in three states of picking like the bush
  ...['raspberry', 'blueberry', 'banana'].flatMap((sp) => [1, 0.5, 0].map((fruit, variant) => ({ key: sp, variant, species: sp, kind: 'shrub', opts: { seed: 1, fruit } }))),
].map((j, i) => ({ ...j, id: i }));

// One plant, grown and taken down its level-of-detail ladder. The result is plain data (typed
// arrays and numbers) so it can cross from a worker. The materials are the species' shared maps;
// lod2's own card material is sent apart from them so the maps cross once.
//
// A tree being limbed (CD, 2026-12-06) is grown again on demand: job.cut n is the tree without its
// n lowest limbs (trees.js cuts them in that order), drawn like any tree; job.limb j is its j-th
// lowest limb alone, in the tree's own frame, drawn for the second it takes to fall - its full mesh
// at every distance, no levels of detail and no impostor baked (a 1-texel stand-in fills the slot).
export function floraBuild(job) {
  let plant = job.kind === 'shrub' ? makeShrub(job.species, job.opts) : makeTree(job.species, job.opts);
  if (job.cut || job.limb != null) {
    const ids = limbsOf(plant).map((l) => l.id);
    const pr = pruneTree(plant, job.limb != null ? { only: [ids[job.limb]] } : { cut: ids.slice(0, job.cut) });
    pr.lod0 = treeMesh(pr, { barkMaterial: plant.barkMaterial }); pr.barkMaterial = plant.barkMaterial; pr.materials = plant.materials;
    pr.info = { ...pr.info, height: plant.info.height };
    if (job.limb != null) {
      const m = pr.lod0, px = { w: 1, h: 1, data: new Uint8Array([0, 0, 0, 0]) };
      return {
        id: job.id, height: plant.info.height, materials: plant.materials, card: { color: [0.2, 0.3, 0.1] },
        lods: { lod0: m, lod1: m, lod2: m, impostor: { atlas: { albedo: px, normal: { ...px, data: new Uint8Array(4) }, mat: { ...px, data: new Uint8Array(4) } }, layout: { azimuths: 1, elevations: [0] }, center: [0, 0, 0], extent: 1 },
          distances: { near: 1e6, mid: 2e6, far: 3e6, fade: 1 }, triangles: [m.triangleCount, m.triangleCount, m.triangleCount, 2] },
      };
    }
    plant = pr;
  }
  const L = makeLods(plant, {});
  return {
    id: job.id, height: plant.info.height, materials: plant.materials, card: L.lod2Materials.card,
    lods: { lod0: L.lod0, lod1: L.lod1, lod2: L.lod2, impostor: L.impostor, distances: L.distances, triangles: L.triangles },
  };
}

// The buffers a result can give away rather than copy (each once: a buffer listed twice throws).
// Not the materials': the worker keeps those cached for the next plant of the species.
export function floraTransfers(r) {
  const out = new Set();
  for (const m of [r.lods.lod0, r.lods.lod1, r.lods.lod2]) for (const k of ['pos', 'nrm', 'tan', 'uv', 'ao', 'wind', 'idx']) out.add(m[k].buffer);
  for (const t of [r.lods.impostor.atlas.albedo, r.lods.impostor.atlas.normal, r.lods.impostor.atlas.mat, r.card.albedo, r.card.normal, r.card.mat]) if (t) out.add(t.data.buffer);
  return [...out];
}

// Grow every job, calling onPlant(job, result) as each arrives, onError(job, message) if one fails.
// Returns { mode: 'worker' | 'main', pending(), add(job) }: add grows one more later (a job's id must
// be new; the worker stays up for them).
export function startFlora(onPlant, onError, jobs = FLORA_JOBS) {
  let left = 0;
  const byId = new Map();
  const done = (job, r) => { left--; byId.delete(job.id); if (r.error) onError(job, r.error); else onPlant(job, r); };
  const kit = typeof FLORA_KIT === 'function' ? FLORA_KIT : null;
  let post = null;
  if (kit && typeof Worker === 'function' && typeof Blob === 'function') {
    try {
      const src = `'use strict';\nlet ${kit.names};\n(${kit.toString()})();\nconst floraBuild = ${floraBuild.toString()};\nconst floraTransfers = ${floraTransfers.toString()};\n` +
        'onmessage = (e) => { let r; try { r = floraBuild(e.data); } catch (err) { postMessage({ id: e.data.id, error: String((err && err.stack) || err) }); return; } postMessage(r, floraTransfers(r)); };\n';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = new Worker(url);
      let broken = false;
      w.onmessage = (e) => { const job = byId.get(e.data.id); if (job) done(job, e.data); };
      w.onerror = (e) => {   // the worker could not run at all: grow what is left here instead
        e.preventDefault?.();
        if (broken) return; broken = true; w.terminate();
        post = mainThread(); for (const j of byId.values()) post(j);
      };
      post = (j) => w.postMessage(j);
    } catch { post = null; }
  }
  const mode = post ? 'worker' : 'main';
  if (!post) post = mainThread();
  const add = (job) => { if (byId.has(job.id)) return; byId.set(job.id, job); left++; post(job); };
  for (const j of jobs) add(j);
  return { mode, pending: () => left, add };
  // one plant a timer tick, in the order asked
  function mainThread() {
    const queue = [];
    let busy = false;
    const next = () => {
      const job = queue.shift(); if (!job) { busy = false; return; }
      let r; try { r = floraBuild(job); } catch (err) { r = { id: job.id, error: String((err && err.stack) || err) }; }
      done(job, r);
      setTimeout(next, 30);
    };
    return (job) => { queue.push(job); if (!busy) { busy = true; setTimeout(next, 30); } };
  }
}
