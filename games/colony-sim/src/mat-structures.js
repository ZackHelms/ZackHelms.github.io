/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/structures.mjs at commit dc03cd4 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// structures.mjs - the buildings of a camp in the wild, made of real logs, boards, stones and thatch,
// in the order they are built.
//
//   const parts = structureParts('cabin', { w: 5.5, d: 4.5, seed: 1 });
//   // [{ mesh: { type: 'log', length, radius, ... }, x, y, z, yaw, tilt, k }, ...]
//   for (const p of parts) if (p.k <= progress) draw(partMesh(p.mesh), p);   // p: the instance transform
//
// A structure's frame: its origin on the ground at the middle of its footprint, its width w along x,
// its depth d along z, its front (the door, the open side) facing -z. Each part is a mesh spec
// (partMesh() builds it, once per distinct spec: logs share lengths to the 5 cm and come in three
// variants, so a cabin of ~70 logs is a dozen meshes) placed by the transform of lib/mesh.mjs
// (yaw, tilt; no scale). `k` (0..1) is how far into the build the part is in place: footings and
// sills first, floor, then the walls a course at a time, the gables, ridge and rafters, and the
// thatch from the eaves up. A host shows the parts with k <= its progress.
//
// STRUCTURES lists the kinds, their default sizes and how each is built.

import { logMesh, plankMesh, SIZES } from './mat-lumber.js';
import { rockMesh } from './mat-rocks.js';
import { roofMesh, THATCH } from './mat-roof.js';
import { hash32, rng } from './mat-rng.js';
import { tubMesh, tubValve, litres, VESSELS } from './mat-vessels.js';
import { placeMesh, mergeMeshes } from './mat-mesh.js';

export const STRUCTURES = Object.freeze({
  cabin: { w: 5.5, d: 4.5, wallH: 1.6, what: 'A log cabin: footing stones, sill logs, a board floor, saddle-notched log walls with a door, log gables, a ridge pole and rafters, palm thatch.' },
  leanto: { w: 5, d: 3, h: 2.2, what: 'A lean-to: two tall posts in front, two short behind, beams, rafters and a thatch roof falling to the back; mats on the floor.' },
  granary: { w: 3, d: 3, wallH: 1.0, raise: 0.7, what: 'A store on stilts (out of reach of rats and damp): posts on stones, a log floor, low log walls, a small door, thatch.' },
  platform: { w: 4, d: 4, what: 'A storage deck: stones, sleeper logs, a board deck and a rail along the back.' },
  privy: { w: 1.6, d: 1.6, h: 2.0, what: 'A privy: a palisade of poles round three sides and half the front, a thatch roof.' },
  firepit: { r: 0.75, what: 'A fire pit: a ring of cobbles and split firewood stacked in a cone.' },
  bench: { w: 2.4, d: 1.0, top: 0.82, what: 'A work bench: log legs and stretchers, a top of heavy boards (top at 0.82 m, zmh-anim tool use\'s bench height).' },
  rack: { w: 2.4, d: 1.0, h: 1.6, what: 'A drying rack: an A-frame of poles at each end, a ridge pole and two rails to hang fish and meat from.' },
  bed: { w: 0.9, d: 2.0, h: 0.42, what: 'A bed: four short legs, log rails, board slats and a woven mat.' },
  postcabin: { w: 10 * 0.3048, d: 16 * 0.3048, wallH: 1.6, logR: 0.1, bay: 8 * 0.3048, door: Object.freeze({ w: 0.8, h: 1.9 }), pitch: 40 * Math.PI / 180, eave: 0.3, beds: 4, windows: 0, ridgeVent: false, eaves: 'open', shutters: 0, what: 'A cabin of short logs (piece-sur-piece): grooved posts no more than 8 ft apart with logs slid down between them, on flat stones; plates on the side walls, log gables front and back with the door in the front one, couples of rafters, purlins and palm thatch; four beds along the side walls.' },
  ventcabin: { w: 10 * 0.3048, d: 16 * 0.3048, wallH: 1.6, logR: 0.1, bay: 8 * 0.3048, door: Object.freeze({ w: 0.8, h: 1.9 }), pitch: 40 * Math.PI / 180, eave: 0.3, beds: 4, windows: 4, ridgeVent: true, eaves: 'open', shutters: 60 * Math.PI / 180, what: 'The cabin of short logs built to stay cool: a window in every bay of the side walls, opposite each other, with a top-hinged board shutter propped open (it sheds rain open); a ridge vent, the thatch stopped short of the apex under a raised cap on struts; the eaves left open between the rafters (soffit vents).' },
  shower: { w: 1.0, d: 1.0, deck: 2.25, wallH: 1.75, tubZ: 0.15, what: 'A shower stall: four posts sunk in the ground, a floor of slats, a palisade of poles round three sides and half the front, two beams and a board deck over head with a coopered tub on it, its valve lever and drilled rose under the deck, and a ladder up the back to fill the tub by bucket.' },
});
export const STRUCTURE_NAMES = Object.freeze(Object.keys(STRUCTURES));
// A kind's options, as STRUCTURES holds them; throws for a kind there is none of. For a host that cannot import
// STRUCTURES under its own name (Colony Sim's bundle declares every imported name once, and the game has a
// STRUCTURES of its own), e.g. postCabinPlan(structureOptions('ventcabin')).
export function structureOptions(kind) {
  const o = typeof kind === 'string' && Object.hasOwn(STRUCTURES, kind) ? STRUCTURES[kind] : null;
  if (!o) throw new Error('structures: no kind "' + kind + '" (one of ' + STRUCTURE_NAMES.join(', ') + ')');
  return o;
}

const round5 = (x) => Math.round(x * 20) / 20;
const PI = Math.PI;

// The mesh for a part spec, built once per distinct spec.
const CACHE = new Map();
export function partKey(m) { return JSON.stringify(m); }
export function partMesh(m) {
  const key = partKey(m);
  if (CACHE.has(key)) return CACHE.get(key);
  let mesh;
  if (m.type === 'log') mesh = logMesh(m);
  else if (m.type === 'plank') mesh = plankMesh(m);
  else if (m.type === 'rock') mesh = rockMesh(m);
  else if (m.type === 'roof') mesh = roofMesh(m);
  else if (m.type === 'vessel' && m.kind === 'tub') mesh = tubMesh(m);
  else throw new Error(`zmh-materials: no part type '${m.type}'`);
  CACHE.set(key, mesh);
  return mesh;
}

function builder(seed) {
  const parts = [], R = rng(hash32(seed, 'structure'));
  let v = 0;
  const variant = () => (v++ % 3) + 1 + (seed % 7) * 3;
  const add = (mesh, x, y, z, yaw = 0, tilt = 0, w = 1) => parts.push({ mesh, x, y, z, yaw, tilt, w });
  const api = {
    R, parts,
    log: (len, r, x, y, z, yaw = 0, tilt = 0, ends = 'sawn', w = 1) => add({ type: 'log', length: round5(len), radius: r, seed: variant(), ends }, x, y, z, yaw, tilt, w),
    // a log along x (yaw 0) or z (yaw pi/2), lying
    logX: (len, r, x, y, z, ends) => api.log(len, r, x, y, z, 0, 0, ends),
    logZ: (len, r, x, y, z, ends) => api.log(len, r, x, y, z, PI / 2, 0, ends),
    // a post: upright, its foot at y0
    post: (h, r, x, y0, z) => api.log(h, r, x, y0 + h / 2, z, 0, PI / 2, ['sawn', 'chopped']),
    plank: (len, wid, th, x, y, z, yaw = 0, extra = {}) => add({ type: 'plank', length: round5(len), width: wid, thickness: th, seed: variant(), ...extra }, x, y, z, yaw, 0, 0.5),
    stone: (size, x, z, stone = 'basalt', kind = 'boulder') => add({ type: 'rock', kind, stone, size, seed: variant() + 40, detail: 2 }, x, 0, z, R.range(0, 2 * PI), 0, 0.5),
    roof: (spec, x, y, z, yaw, w = 3) => add({ type: 'roof', ...spec }, x, y, z, yaw, 0, w),
    vessel: (spec, x, y, z, yaw, w = 2) => add(spec, x, y, z, yaw, 0, w),
    done() {
      const total = parts.reduce((a, p) => a + p.w, 0);
      let acc = 0;
      for (const p of parts) { acc += p.w; p.k = Math.round((acc / total) * 1e4) / 1e4; delete p.w; }
      return parts;
    },
  };
  return api;
}

// A gable roof on a ridge along x at height ridgeY over depth d: ridge pole, rafters, thatch in
// three bands a side from the eaves up.
function gableRoof(B, o) {
  const { w, d, ridgeY, pitch, mat, eave = 0.45, gableOver = 0.35, rr = 0.07 } = o;
  const run = d / 2, thick = THATCH[mat].thick * (o.thin ?? 1), cp = Math.cos(pitch), sp = Math.sin(pitch);
  B.logX(w + 2 * gableOver, rr, 0, ridgeY, 0);                                   // the ridge pole
  const slope = (run + eave) / cp, nRaft = Math.max(2, Math.round(w / 0.9) + 1);
  for (let i = 0; i < nRaft; i++) {
    const x = -w / 2 + (w * i) / (nRaft - 1);
    for (const s of [1, -1]) {
      const zc = s * (slope / 2) * cp, yc = ridgeY - (slope / 2) * sp;
      B.log(slope, 0.045, x, yc, zc, s > 0 ? PI / 2 : -PI / 2, -pitch);
    }
  }
  const len = w + 2 * gableOver, top = ridgeY + rr;
  const bands = [[0.62, 1], [0.3, 0.66], [0, 0.34]];
  for (const [from, to] of bands) for (const s of [1, -1]) {
    B.roof({ material: mat, length: round5(len), run: round5(run + eave), pitch, thick, from, to }, 0, top + thick * cp, s * thick * sp, s > 0 ? 0 : PI, 3);
  }
}

function cabin(o, seed) {
  const B = builder(seed), { w, d, wallH = 1.6, raise = 0 } = o, D = o.logD ?? 2 * SIZES.wallLog.radius, r = D / 2, sp = D * 0.8, over = 0.18;
  const mat = o.thatch ?? 'palmthatch', pitch = o.pitch ?? THATCH[mat].pitch;
  // footings: stones under the corners and the middle of each long side (and the stilts' feet)
  const foot = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]];
  for (const [fx, fz] of foot) B.stone(raise ? 0.42 : 0.38, fx * (w / 2 - r), fz * (d / 2 - r));
  let y0 = 0.16 + r;
  if (raise) {
    for (const [fx, fz] of foot) B.post(raise + 0.1, 0.07, fx * (w / 2 - r), 0.12, fz * (d / 2 - r));
    y0 = raise + 0.12 + r;
    for (let i = 0, n = Math.round((w - D) / D); i < n; i++) B.logZ(d - D * 0.5, r * 0.75, -w / 2 + D + (i + 0.5) * ((w - 2 * D) / n), y0 - r * 0.3, 0);   // a floor of poles
  } else {
    const n = Math.floor((w - D) / 0.25);
    for (let i = 0; i < n; i++) B.plank(d - D, 0.25, 0.04, -((n - 1) * 0.25) / 2 + i * 0.25, y0 - r * 0.2, 0, PI / 2);   // boards across, on the sills
  }
  const courses = Math.max(3, Math.round(wallH / sp)), door = o.door ?? { w: 0.8, h: Math.min(1.7, wallH - 0.1) };
  for (let i = 0; i < courses; i++) {
    const yf = y0 + i * sp, ys = yf + sp / 2;
    // back wall whole; front wall split round the door while the course is below its lintel
    B.logX(w + 2 * over, r, 0, yf, d / 2 - r);
    if (yf + r < y0 + door.h) {
      const L = w / 2 + over - door.w / 2;
      B.logX(L, r, -(w / 2 + over + door.w / 2) / 2, yf, -(d / 2 - r));
      B.logX(L, r, (w / 2 + over + door.w / 2) / 2, yf, -(d / 2 - r));
    } else B.logX(w + 2 * over, r, 0, yf, -(d / 2 - r));
    B.logZ(d + 2 * over, r, -(w / 2 - r), ys, 0);
    B.logZ(d + 2 * over, r, w / 2 - r, ys, 0);
  }
  const wallTop = y0 + (courses - 1) * sp + sp / 2 + r;
  // door posts and lintel
  for (const s of [-1, 1]) B.post(door.h, 0.06, s * (door.w / 2 + 0.03), y0 - r, -(d / 2 - r));
  // gables: the side walls go on up in logs that shorten to the ridge
  const rise = (d / 2) * Math.tan(pitch), ridgeY = wallTop + rise;
  for (let j = 0; ; j++) {
    const y = wallTop + j * sp + r, frac = 1 - (y - wallTop + r) / rise, len = d * frac;
    if (len < 0.4) break;
    for (const s of [-1, 1]) B.logZ(len, r * 0.9, s * (w / 2 - r), y, 0);
  }
  gableRoof(B, { w, d, ridgeY, pitch, mat, eave: o.eave ?? 0.45 });
  return B.done();
}

function leanto(o, seed) {
  const B = builder(seed), { w, d, h } = o, hb = o.hBack ?? 0.9, mat = o.thatch ?? 'palmthatch', r = 0.08;
  const xs = w > 3.5 ? [-w / 2, 0, w / 2] : [-w / 2, w / 2];
  for (const x of xs) { B.stone(0.32, x, -d / 2); B.stone(0.3, x, d / 2); }
  for (const x of xs) { B.post(h, r, x, 0.08, -d / 2); B.post(hb, r * 0.9, x, 0.06, d / 2); }
  B.logX(w + 0.6, r, 0, h + 0.02, -d / 2);                                         // front beam
  B.logX(w + 0.6, r * 0.9, 0, hb + 0.02, d / 2);                                    // back beam
  const pitch = Math.atan2(h - hb, d), front = 0.35, back = 0.5, slope = (d + front + back) / Math.cos(pitch);
  const nR = Math.max(3, Math.round(w / 0.8) + 1);
  for (let i = 0; i < nR; i++) {
    const x = -w / 2 + (w * i) / (nR - 1), zc = -d / 2 - front + (d + front + back) / 2, yc = h + r + 0.045 - ((zc + d / 2) * Math.tan(pitch));
    B.log(slope, 0.045, x, yc, zc, PI / 2, -pitch);
  }
  const thick = THATCH[mat].thick, cp = Math.cos(pitch), spn = Math.sin(pitch);
  const z0 = -d / 2 - front, yTop = h + r + 0.09 + front * Math.tan(pitch);
  for (const [from, to] of [[0.62, 1], [0.3, 0.66], [0, 0.34]]) B.roof({ material: mat, length: round5(w + 0.8), run: round5(d + front + back), pitch, thick, from, to }, 0, yTop + thick * cp, z0 + thick * spn, 0, 3);
  // sleeping mats on the floor
  for (let i = 0; i < Math.max(1, Math.floor(w / 1.2)); i++) B.plank(1.9, 0.9, 0.02, -w / 2 + 0.7 + i * 1.15, 0.01, 0.1, PI / 2, { material: 'matting' });
  return B.done();
}

function platform(o, seed) {
  const B = builder(seed), { w, d } = o, r = 0.1;
  for (const fx of [-1, 0, 1]) for (const fz of [-1, 1]) B.stone(0.34, fx * (w / 2 - 0.3), fz * (d / 2 - 0.3));
  for (const fz of [-1, 0, 1]) B.logX(w, r, 0, 0.16 + r, fz * (d / 2 - 0.3));        // sleepers
  const n = Math.floor(w / 0.25);
  for (let i = 0; i < n; i++) B.plank(d, 0.25, 0.04, -((n - 1) * 0.25) / 2 + i * 0.25, 0.16 + 2 * r + 0.02, 0, PI / 2);
  const top = 0.16 + 2 * r + 0.04;
  for (const x of [-w / 2 + 0.1, 0, w / 2 - 0.1]) B.post(0.75, 0.06, x, top, d / 2 - 0.1);
  for (const s of [-1, 1]) B.post(0.75, 0.06, s * (w / 2 - 0.1), top, 0);
  B.logX(w, 0.06, 0, top + 0.68, d / 2 - 0.1);
  for (const s of [-1, 1]) B.logZ(d / 2 + 0.1, 0.055, s * (w / 2 - 0.1), top + 0.66, d / 4);
  return B.done();
}

function privy(o, seed) {
  const B = builder(seed), { w, d, h } = o, r = 0.05, gap = 0.7, mat = o.thatch ?? 'palmthatch';
  const line = (x0, z0, x1, z1, skip) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / (2 * r + 0.005));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      if (skip && skip(x, z)) continue;
      B.post(h * (z > 0 ? 0.92 : 1) + B.R.range(-0.05, 0.05), r, x, -0.05, z);
    }
  };
  line(-w / 2, d / 2, w / 2, d / 2);
  line(-w / 2, -d / 2 + 0.11, -w / 2, d / 2 - 0.11);
  line(w / 2, -d / 2 + 0.11, w / 2, d / 2 - 0.11);
  line(-w / 2, -d / 2, w / 2, -d / 2, (x) => Math.abs(x - 0.15) < gap / 2);
  const pitch = 0.35, thick = THATCH[mat].thick * 0.8;
  B.logX(w + 0.3, 0.06, 0, h + 0.02, -d / 2); B.logX(w + 0.3, 0.06, 0, h * 0.92 + 0.02, d / 2);
  B.roof({ material: mat, length: round5(w + 0.6), run: round5(d + 0.6), pitch, thick, from: 0, to: 1 }, 0, h + 0.1 + thick * Math.cos(pitch) + 0.3 * Math.tan(pitch), -d / 2 - 0.3 + thick * Math.sin(pitch), 0, 3);
  return B.done();
}

function firepit(o, seed) {
  const B = builder(seed), R0 = o.r ?? 0.75, n = 9;
  for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI + B.R.range(-0.08, 0.08); B.stone(B.R.range(0.26, 0.34), Math.cos(a) * R0, Math.sin(a) * R0, 'basalt', 'boulder'); }
  // split wood in a cone: each stick leans in, its foot out on the ash
  const m = 6;
  for (let i = 0; i < m; i++) {
    const a = (i / m) * 2 * PI + 0.3, L = 0.6, lean = 0.95, rf = 0.28;
    const cx = Math.cos(a) * (rf - (L / 2) * Math.cos(lean)), cz = Math.sin(a) * (rf - (L / 2) * Math.cos(lean));
    B.log(L, SIZES.firewood.radius, cx, 0.03 + (L / 2) * Math.sin(lean), cz, a + PI, lean, 'chopped', 0.4);
  }
  return B.done();
}

function bench(o, seed) {
  const B = builder(seed), { w, d } = o, top = o.top ?? 0.82, th = 0.06, legH = top - th, r = 0.055;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.post(legH, r, sx * (w / 2 - 0.2), 0, sz * (d / 2 - 0.12));
  for (const sx of [-1, 1]) B.logZ(d - 0.1, 0.04, sx * (w / 2 - 0.2), 0.25, 0);       // stretchers
  B.logX(w - 0.3, 0.04, 0, 0.25, 0);
  const n = Math.max(2, Math.round(d / 0.25));
  for (let i = 0; i < n; i++) B.plank(w, d / n - 0.005, th, 0, top - th / 2, -d / 2 + (i + 0.5) * (d / n));
  return B.done();
}

function rack(o, seed) {
  const B = builder(seed), { w, d, h } = o, foot = d / 2, L = Math.hypot(h, foot) + 0.2, t = Math.atan2(h, -foot);
  for (const sx of [-1, 1]) for (const sz of [1, -1]) {
    // a leg from (z = sz * foot, y = 0) to the apex (z = 0, y = h), along (0, sin t, cos t) toward the apex
    const tt = sz > 0 ? t : PI - t;
    B.log(L, 0.045, sx * (w / 2 - 0.1), h / 2, sz * foot / 2, PI / 2, tt, ['chopped', 'sawn']);
  }
  B.logX(w + 0.3, 0.05, 0, h + 0.03, 0);
  for (const s of [-1, 1]) B.logX(w - 0.1, 0.035, 0, h * 0.55, s * foot * 0.45);
  return B.done();
}

function bed(o, seed) {
  const B = builder(seed), { w, d, h } = o, r = 0.05, legH = h - 0.1;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.post(legH, r, sx * (w / 2 - r), 0, sz * (d / 2 - r));
  for (const sx of [-1, 1]) B.logZ(d, r, sx * (w / 2 - r), legH - r, 0);
  for (const sz of [-1, 1]) B.logX(w - 4 * r, r * 0.9, 0, legH - r, sz * (d / 2 - r));
  const n = Math.round((d - 0.2) / 0.22);
  for (let i = 0; i < n; i++) B.plank(w - 0.04, 0.16, 0.025, 0, legH + 0.012, -d / 2 + 0.15 + i * ((d - 0.3) / (n - 1)));
  B.plank(d - 0.12, w - 0.14, 0.07, 0, legH + 0.06, 0, PI / 2, { material: 'matting' });
  return B.done();
}

// A shower stall (for Colony Sim, 2026-12-08: "three shower stalls that have a water reservoir above
// that is filled via bucket and a wooden hand lever can be used to turn off or on the water valve at the
// top, which when open, let water flow through a piece of wood with holes drilled in it"). Where its
// parts are is showerInfo(): a host and a figure's moves read them from there.
const LADDER_OFF = 0.18;
export const SHOWER_FIT = Object.freeze({ head: 1.9, reach: 2.2, chest: Object.freeze([1.1, 1.2]), source: 'assumed: the rose clears a person 1.9 m tall standing on the floor; the lever\'s grip within an overhead reach of 2.2 m from the floor (a person of 1.75 m reaches about 2.3); measured: the tub\'s rim 1.1-1.2 m over the rung a filler stands on, where zmh-anim\'s fill-tub tips a bucket in clean (its TUB_FIT.chest; first assumed 1.1-1.45)' });
export function showerInfo(opts = {}) {
  const S = { ...STRUCTURES.shower, ...opts }, { w, d, deck, tubZ } = S, V = VESSELS.tub;
  const floor = 0.08 + 0.025;                                           // sleepers 0.08 across, slats 2.5 cm on them
  // the ladder stands LADDER_OFF out from the back posts and beam (0.06 round), so a foot finds room on
  // a rung (zmh-anim's ladder moves are made for its LADDER.off, 0.18 m, which the test checks; at 0.05,
  // the first stall's, a toe on a rung was in the post behind it)
  const railZ = d / 2 + 0.06 + LADDER_OFF, rung = 0.3, n = Math.max(2, Math.round(deck / rung));
  const rungs = Array.from({ length: n - 1 }, (_, i) => Math.round((((i + 1) * deck) / n) * 1e4) / 1e4);
  // the rung a filler stands on: the one that puts the rim nearest the middle of chest height, if any does
  const rim = deck + V.h, mid = (SHOWER_FIT.chest[0] + SHOWER_FIT.chest[1]) / 2;
  let fill = -1;
  rungs.forEach((y, i) => { const u = rim - y; if (u >= SHOWER_FIT.chest[0] && u <= SHOWER_FIT.chest[1] && (fill < 0 || Math.abs(u - mid) < Math.abs(rim - rungs[fill] - mid))) fill = i; });
  const at = (p) => [p[0], deck + p[1], tubZ + p[2]];
  const shut = tubValve(0), open = tubValve(1);
  return {
    w, d, deck, floor, wallH: S.wallH,
    tub: { x: 0, y: deck, z: tubZ, rim, r: V.rTop, litres: litres('tub') },
    rose: { x: 0, y: deck + shut.rose.y, z: tubZ, r: shut.rose.r },
    stand: [0, floor, tubZ],
    lever: { shut: at(shut.grip), open: at(open.grip) },
    ladder: { x: 0, z: railZ, w: 0.5, h: deck, rung, rungs, fill, fillY: rungs[fill], off: LADDER_OFF, ahead: railZ - tubZ },
  };
}

function shower(o, seed) {
  const B = builder(seed), { w, d, deck, wallH, tubZ } = o, I = showerInfo(o), r = 0.06, beamY = deck - 0.04 - r;
  // the posts, sunk 0.35 m, their tops under the beams
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.post(beamY - r + 0.35, r, sx * w / 2, -0.35, sz * d / 2);
  // the floor: two sleepers and slats across them
  for (const s of [-1, 1]) B.logZ(d - 0.1, 0.04, s * (w / 2 - 0.2), 0.04, 0);
  for (let i = 0; i < 6; i++) B.plank(w - 0.1, 0.12, 0.025, 0, I.floor - 0.0125, -d / 2 + 0.12 + i * ((d - 0.24) / 5));
  // the palisade: poles close together round the sides and back, and half the front (the doorway on the left)
  const pr = 0.03, line = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / (2 * pr + 0.004));
    for (let i = 0; i <= n; i++) B.post(wallH + 0.1 + B.R.range(-0.04, 0.04), pr, x0 + ((x1 - x0) * i) / n, -0.1, z0 + ((z1 - z0) * i) / n);
  };
  const ins = r + pr + 0.005;
  line(-w / 2, -d / 2 + ins, -w / 2, d / 2 - ins);
  line(w / 2, -d / 2 + ins, w / 2, d / 2 - ins);
  line(-w / 2 + ins, d / 2, w / 2 - ins, d / 2);
  line(0.05, -d / 2, w / 2 - ins, -d / 2);
  // the beams front and back across the posts' tops, and the deck: boards front to back, leaving a slot
  // down the middle for the tub's pipe, out over the back beam to the ladder's head, which holds it off
  for (const s of [-1, 1]) B.logX(w + 0.25, r, 0, beamY, s * d / 2);
  const z0 = -d / 2 - 0.1, z1 = I.ladder.z + 0.02;
  for (const x of [-0.39, -0.16, 0.16, 0.39]) B.plank(z1 - z0, 0.21, 0.04, x, deck - 0.02, (z0 + z1) / 2, PI / 2);
  // the ladder up the back: two rails and rungs rung apart (zmh-anim's ladder spacing)
  for (const s of [-1, 1]) B.post(deck + 0.2, 0.04, s * I.ladder.w / 2, -0.1, I.ladder.z);
  for (const y of I.ladder.rungs) B.logX(I.ladder.w + 0.12, 0.02, 0, y, I.ladder.z);
  // the tub on the deck, its valve and rose under it, last
  B.vessel({ type: 'vessel', kind: 'tub', seed: 1 }, 0, deck, tubZ, 0, 4);
  return B.done();
}

// A cabin of short logs (for Colony Sim's camp by the pond, 2026-12-09; the CD: "Posts + log infill, 4
// beds", since the camp cuts its logs to 8 ft at most and a notched cabin of 8 ft logs is too small for a
// bed). Piece-sur-piece, the way short logs make a long wall: posts stand no more than `bay` apart round
// the walls, each with a groove down its sides, and logs cut to the gap are slid down between them course
// on course, the bottom course on flat stones. The ridge runs front to back (z): the side walls carry
// plates on their posts, a couple of rafters every 0.8 m or so stands on the plates and meets at the apex,
// purlins run along the slopes and the palm thatch goes on them. The end walls go on up as log gables,
// each course in two halves meeting at a king post in the middle and shorter course by course under the
// rafters; the front's door is its middle bay, between two door posts under a lintel the front king post
// stands on. The floor is the ground. Four beds (the `bed` structure) stand two end to end along each side
// wall, heads to the back, an aisle down the middle from the door.
//
// Its ventilation (Colony Sim's shore, 2026-12-10, the CD: for hot cabins "windows that can be opened and
// closed as needed, a ridge vent so warm air escapes at the top while rain stays out, and vented soffits so
// air can flow in under the eaves"; cabins still serve cold, wind and rain). Options, all off by default so
// the plan is the cabin it was:
// - `windows` (0, 2 or 4): a window in the back bay of each side wall (2) or in every side bay (4), the two
//   walls' opposite each other for a breeze through. In a window's bay the courses beside the opening run
//   from the post's groove to a grooved jamb (role jamb) standing on the sill course; the course over it is
//   the head. A board shutter (role shutter) hangs from the head outside, top-hinged: `shutters` is how far
//   it is propped open (radians, 0 shut), and open it still sheds the rain.
// - `ridgeVent`: the thatch stops short of the apex each side (a slot), and a cap of thatch rides over the
//   slot on a pole held up by struts from each couple's apex (roles ventpost, ventridge), an air gap under
//   it, wide enough that rain falling straight down cannot reach the slot.
// - `eaves`: 'open' (the default, as the cabin always was: the gaps between the rafters over the plates are
//   open to the air, soffit vents) or 'blocked' (a short log laid on the plate in each gap, role block, the
//   rest stuffed with thatch: a cabin for the cold).
// The plan's `room` describes the cabin as a room for a comfort model (zmh-weather's feltIn): its floor,
// volume, walls and roof, and every opening with its area, height and side.
//
// postCabinPlan(opts) lays it out as members, in the order they are built: { role, a, b, r, len } for a
// log from a to b (centreline, radius r; role post, course, plate, lintel, king, gable, rafter, purlin),
// { role: 'stone', at, top } a flat stone with its top at `top`, { role: 'thatch', spec, at, yaw } a band
// of roofMesh, { role: 'bed', at, yaw } a bed, { role: 'shutter', hinge, side, w, h, open } a board shutter
// hung by its top edge at `hinge` on the wall at x side (-1 or 1), `open` radians out from the wall. A host builds the cabin from the members with its own logs
// (a log of the next whole foot up hides its extra length in the posts' grooves; see CABIN_FIT) and reads
// the door, the beds and the aisle from the plan. Sizes are assumed, not decided: 10 x 16 ft (8 ft rafters
// reach the apex at palm thatch's 40 deg over 10 ft, not over 12), walls 1.6 m to the eaves, the door 0.8 x
// 1.9 m, grooves 40% of a log's radius deep; a window 0.6 m wide and three courses (0.6 m) high with its
// sill about 0.9 m up (over a bed); the ridge vent's slot 0.1 m each side of the apex, its cap 0.4 m out and
// 6 cm over the thatch.
export const CABIN_VENT = Object.freeze({ winW: 0.6, sill: 0.9, winH: 0.6, slot: 0.1, capRun: 0.4, capGap: 0.06, capThick: 0.1, board: 0.025, blockR: 0.07, blockLeft: 0.1, source: 'assumed: a window a person can see out of over a bed and a breeze can come through; a ridge slot and cap like a thatched roof\'s raised ridge; blocked eaves stuffed with thatch leave a tenth of the gap' });
export const CABIN_FIT = Object.freeze({ maxLog: 8 * 0.3048, head: 1.9, aisle: 0.6, gap: 0.03, source: 'the CD (2026-12-09): logs of 8 ft at most; assumed: a doorway a person 1.9 m tall walks through upright, an aisle of 0.6 m or more beside every bed to sit on it from, beds 3 cm off the walls and each other' });
export function postCabinPlan(opts = {}) {
  const S = { ...STRUCTURES.postcabin, ...opts }, { w, d, wallH, logR: r, bay, door, pitch, eave } = S;
  const V = CABIN_VENT, nWinBays = S.windows | 0, blocked = S.eaves === 'blocked';
  if (![0, 2, 4].includes(nWinBays)) throw new Error('postCabinPlan: windows is 0, 2 or 4');
  if (S.eaves !== 'open' && !blocked) throw new Error("postCabinPlan: eaves is 'open' or 'blocked'");
  const hw = w / 2, hd = d / 2, D = 2 * r, groove = 0.4 * r, tp = Math.tan(pitch), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const foot = 0.11, n = Math.max(3, Math.round(wallH / D)), wallTop = foot + n * D, plateTop = wallTop + D;
  const rr = 0.06, kr = 0.025, over = 0.3;   // rafters (small logs), purlins (sticks), the thatch past the gables
  const M = [];
  const log = (role, a, b, R = r) => M.push({ role, a, b, r: R, len: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) });
  const span = (L, k) => Array.from({ length: k + 1 }, (_, i) => -L / 2 + (L * i) / k);
  // the posts round each wall, in order along it; the front's two door posts stand either side of the door
  const dx = door.w / 2 + r, doorTop = door.h + D;
  const xs = span(w, Math.ceil(w / bay - 1e-9)), zs = span(d, Math.ceil(d / bay - 1e-9));
  const walls = [
    { posts: zs.map((z) => [-hw, z]) }, { posts: zs.map((z) => [hw, z]) },
    { posts: xs.map((x) => [x, hd]) },
    { posts: [[-hw, -hd], [-dx, -hd], [dx, -hd], [hw, -hd]], door: 1 },
  ];
  const isDoorPost = (x, z) => z === -hd && Math.abs(Math.abs(x) - dx) < 1e-9;
  const seen = new Set(), posts = [];
  for (const W of walls) for (const p of W.posts) if (!seen.has(p.join())) { seen.add(p.join()); posts.push(p); }
  // flat stones under the ends of each bay's bottom course (beside the posts)
  for (const W of walls) for (let j = 0; j + 1 < W.posts.length; j++) {
    if (W.door === j) continue;
    const [x0, z0] = W.posts[j], [x1, z1] = W.posts[j + 1], L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
    for (const f of [r + 0.14, L - r - 0.14]) M.push({ role: 'stone', at: [x0 + ux * f, 0, z0 + uz * f], top: foot });
  }
  for (const [x, z] of posts) log('post', [x, 0, z], [x, isDoorPost(x, z) ? doorTop : wallTop, z]);
  // the windows: in the side walls (0 and 1), the back bay or both; three courses of a bay left out but for a
  // short log each side between the post and a jamb
  const iSill = Math.round((V.sill - foot) / D), nWin = Math.round(V.winH / D);
  if (nWinBays && iSill + nWin >= n) throw new Error('postCabinPlan: the walls are too low for a window');
  const winAt = new Map(), windows = [];
  for (const wi of nWinBays ? [0, 1] : []) for (let j = 0; j + 1 < walls[wi].posts.length; j++) {
    if (nWinBays === 2 && j !== walls[wi].posts.length - 2) continue;
    const [x0, z0] = walls[wi].posts[j], [x1, z1] = walls[wi].posts[j + 1], cz = (z0 + z1) / 2, side = wi === 0 ? -1 : 1;
    const jz = V.winW / 2 + r, jambs = [[x0, cz - jz], [x0, cz + jz]];
    winAt.set(wi + '|' + j, jambs);
    windows.push({ side, x: x0, z: cz, w: V.winW, h: nWin * D, sill: foot + iSill * D, jambs });
  }
  const inBand = (i) => i >= iSill && i < iSill + nWin;
  // the walls, a course at a time all round; a log runs from groove to groove
  const between = (p0, p1, y) => {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / L, uz = (p1[1] - p0[1]) / L, e = r - groove;
    return [[p0[0] + ux * e, y, p0[1] + uz * e], [p1[0] - ux * e, y, p1[1] - uz * e]];
  };
  for (let i = 0; i < n; i++) {
    const y = foot + r + i * D;
    if (i === iSill) for (const wn of windows) for (const [x, z] of wn.jambs) log('jamb', [x, wn.sill, z], [x, wn.sill + wn.h, z]);
    walls.forEach((W, wi) => { for (let j = 0; j + 1 < W.posts.length; j++) {
      if (W.door === j) continue;
      const jb = inBand(i) && winAt.get(wi + '|' + j);
      if (jb) { log('course', ...between(W.posts[j], jb[0], y)); log('course', ...between(jb[1], W.posts[j + 1], y)); }
      else log('course', ...between(W.posts[j], W.posts[j + 1], y));
    } });
  }
  // the plates on the side walls' posts, a bay at a time (the rafters stand on them), the lintel over the door
  for (const W of walls.slice(0, 2)) for (let j = 0; j + 1 < W.posts.length; j++) {
    const [x0, z0] = W.posts[j], [x1, z1] = W.posts[j + 1];
    log('plate', [x0, wallTop + r, z0], [x1, wallTop + r, z1]);
  }
  log('lintel', ...between([-dx, -hd], [dx, -hd], door.h + r));
  // the rafters' centreline, x out from the middle: through the plate's top at x = hw, falling outward at
  // the pitch; its underside (what a gable log must stay under) rr / cos(pitch) lower
  const yC = (x) => plateTop + rr + (hw - x) * tp, yU = (x) => yC(x) - rr / cp, apex = yC(0);
  // king posts in the middle of each gable: on the lintel at the front, on the back wall's middle post
  log('king', [0, doorTop, -hd], [0, yU(r), -hd]);
  log('king', [0, wallTop, hd], [0, yU(r), hd]);
  // the gables: courses on up in halves, from the king post (or a door post, beside the door) out to where
  // the rafters come down to them; a half shorter than a foot is left out
  for (let i = n; ; i++) {
    // its top (y + r) under the rafters' underside where it ends: yU(out) >= y + r
    const y = foot + r + i * D, out = Math.min(hw - (r - groove), hw - (y + r - yU(hw)) / tp);
    if (out < r) break;
    let made = 0;
    for (const z of [-hd, hd]) {
      const xi = z < 0 && y - r < doorTop ? dx + (r - groove) : r - groove;
      if (out - xi < 0.3048) continue;
      for (const s of [-1, 1]) { log('gable', [s * xi, y, z], [s * out, y, z]); made++; }
    }
    if (!made && y - r >= doorTop) break;
  }
  // the couples: a pair of rafters every 0.8 m or so, from past the eaves up to the apex
  const nr = Math.max(2, Math.round(d / 0.8)), coupleZ = span(d, nr);
  for (const z of coupleZ) for (const s of [-1, 1]) log('rafter', [s * (hw + eave), yC(hw + eave), z], [0, apex, z], rr);
  // blocked eaves: a short log on the plate in each gap between the rafters, a little inside the wall line
  // (clear of the thatch and the lowest purlin over it)
  if (blocked) for (const s of [-1, 1]) for (let i = 0; i < nr; i++) {
    const x = s * (hw - 0.04), y = plateTop + V.blockR;
    log('block', [x, y, coupleZ[i] + rr], [x, y, coupleZ[i + 1] - rr], V.blockR);
  }
  // purlins along each slope, on the rafters, each run in pieces no longer than a bay
  const runL = d + 2 * over, pieces = Math.ceil(runL / bay - 1e-9);
  for (const f of [0.15, 0.45, 0.75]) for (const s of [-1, 1]) {
    const x = (hw + eave) * (1 - f), y = yC(x) + rr / cp + kr;
    for (let k = 0; k < pieces; k++) log('purlin', [s * x, y, -runL / 2 + (runL * k) / pieces], [s * x, y, -runL / 2 + (runL * (k + 1)) / pieces], kr);
  }
  // the ridge vent's cap stands on struts from each couple's apex and a pole along them: the thatch's top
  // face is the plane y = top + T.thick / cp - x tan(pitch), and the cap's underside is parallel to it
  // V.capGap above
  const T = THATCH.palmthatch, top = apex + rr / cp + 2 * kr / cp, run = hw + eave;
  const capU = top + T.thick / cp + V.capGap, vr = rr;
  if (S.ridgeVent) {
    for (const z of coupleZ) log('ventpost', [0, apex + rr, z], [0, capU - 2 * vr, z], kr);
    for (let k = 0; k < pieces; k++) log('ventridge', [0, capU - vr, -runL / 2 + (runL * k) / pieces], [0, capU - vr, -runL / 2 + (runL * (k + 1)) / pieces], vr);
  }
  // the thatch from the eaves up: its coat starts on the purlins, the ridge at the apex (with a ridge vent, a
  // slot V.slot wide each side of it, and the cap last)
  const f0 = S.ridgeVent ? V.slot / run : 0;
  for (const [from, to] of [[0.62, 1], [0.3, 0.66], [f0, 0.34]]) for (const s of [1, -1]) {
    M.push({ role: 'thatch', spec: { material: 'palmthatch', length: round5(runL), run: round5(run), pitch, thick: T.thick, from, to }, at: [s * T.thick * sp, top + T.thick * cp, 0], yaw: s > 0 ? -PI / 2 : PI / 2 });
  }
  if (S.ridgeVent) for (const s of [1, -1]) {
    M.push({ role: 'thatch', cap: true, spec: { material: 'palmthatch', length: round5(runL), run: V.capRun, pitch, thick: V.capThick, from: 0, to: 1 }, at: [s * V.capThick * sp, capU + V.capThick * cp, 0], yaw: s > 0 ? -PI / 2 : PI / 2 });
  }
  // the shutters, hung from each window's head outside
  const shH = nWin * D + 0.1, shW = V.winW + 2 * r;
  for (const wn of windows) M.push({ role: 'shutter', hinge: [wn.side * (hw + r), wn.sill + wn.h + 0.05, wn.z], side: wn.side, w: shW, h: shH, open: S.shutters || 0 });
  // the beds, two end to end along each side wall, heads to the back
  const Bd = STRUCTURES.bed, g = CABIN_FIT.gap, bx = hw - r - g - Bd.w / 2, zBack = hd - r - g - Bd.d / 2;
  const beds = [[-bx, zBack], [bx, zBack], [-bx, zBack - Bd.d - g], [bx, zBack - Bd.d - g]].slice(0, S.beds)
    .map(([x, z]) => ({ x, z, yaw: 0, w: Bd.w, d: Bd.d, h: Bd.h, side: x < 0 ? -1 : 1 }));
  for (const b of beds) M.push({ role: 'bed', at: [b.x, 0, b.z], yaw: 0 });
  // the room, for a comfort model: the eaves' gaps over the plates between the couples (the lowest purlin
  // runs over the wall line, so a gap is the rafters' depth less the purlin's), the windows' openings and the
  // ridge vent's way out (the cap's air gap along both sides, inside the gables), heights from the ground
  const gapH = top - hw * tp - plateTop - 2 * kr, eaveA = nr * ((d / nr) - 2 * rr) * gapH * (blocked ? V.blockLeft : 1);
  const openings = [-1, 1].map((side) => ({ kind: 'eaves', side, area: eaveA, y: plateTop + gapH / 2 }));
  for (const wn of windows) openings.push({ kind: 'window', side: wn.side, area: wn.w * wn.h, y: wn.sill + wn.h / 2, z: wn.z });
  if (S.ridgeVent) openings.push({ kind: 'ridge', side: 0, area: 2 * d * V.capGap, y: apex });
  const gableA = 2 * (w * w / 4) * tp, wallA = 2 * (w + d) * wallTop + gableA - door.w * door.h - windows.reduce((a, wn) => a + wn.w * wn.h, 0);
  const room = {
    floor: (w - D) * (d - D), volume: (w - D) * (d - D) * (wallTop + (apex - wallTop) / 2), sideWall: d * wallTop, sleepY: STRUCTURES.bed.h,
    envelope: [{ material: 'log', thick: D, area: wallA }, { material: 'palmthatch', thick: T.thick, area: 2 * runL * run / cp }],
    openings,
  };
  return {
    w, d, wallTop, plateTop, apex, foot, pitch, room, windows,
    door: { x: 0, z: -hd, w: 2 * (dx - r), h: door.h, sill: 0 },
    aisle: { x0: -(bx - Bd.w / 2), x1: bx - Bd.w / 2 },
    inside: { x0: -hw + r, x1: hw - r, z0: -hd + r, z1: hd - r },
    posts, beds, members: M,
    // the rafters' underside x out from the middle: nothing under the roof reaches above it
    under: (x) => yU(Math.abs(x)),
  };
}

// A board shutter hung by its top edge: boards side by side along the wall, two battens across them outside,
// and, open, a prop from its foot back to the wall. u runs down the boards from the hinge, n out of their face.
function shutter(B, m) {
  const { hinge: [hx, hy, hz], side: s, w, h, open: th } = m, th0 = CABIN_VENT.board, nb = Math.max(2, Math.round(w / 0.2)), bw = w / nb;
  const u = [s * Math.sin(th), -Math.cos(th)], nn = [s * Math.cos(th), Math.sin(th)], tilt = s > 0 ? th - PI / 2 : PI / 2 - th;
  for (let k = 0; k < nb; k++) {
    const z = hz - w / 2 + bw * (k + 0.5);
    B.parts.push({ mesh: { type: 'plank', length: round5(h), width: round5(bw - 0.005), thickness: th0, seed: k + 1 }, x: hx + u[0] * h / 2 + nn[0] * th0 / 2, y: hy + u[1] * h / 2 + nn[1] * th0 / 2, z, yaw: 0, tilt, w: 0.5 });
  }
  const kr = 0.02;
  for (const f of [0.15, 0.85]) B.log(w, kr, hx + u[0] * h * f + nn[0] * (th0 + kr), hy + u[1] * h * f + nn[1] * (th0 + kr), hz, PI / 2, 0);
  if (th > 0.05) {
    // the prop: from the shutter's foot back to the wall face at the opening's sill, at one end of the shutter
    const a = [hx + u[0] * h, hy + u[1] * h, hz + w / 2 - 0.06], b = [hx, hy - h + 0.05, hz + w / 2 - 0.06];
    const L = Math.hypot(a[0] - b[0], a[1] - b[1]);
    B.log(L, kr, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2], Math.atan2(0, a[0] - b[0]), Math.asin((a[1] - b[1]) / L));
  }
}

// One board shutter on its own: its parts, or one mesh of them, for a host that swings each shutter itself
// (zmh-anim's shutter-open and shutter-shut, whose item says how far open it is). m is a plan's shutter
// member with `open` set to the angle to draw it at (radians out from the wall); give it hinge [0, 0, 0]
// for the shutter about its own hinge, to place and turn as one piece.
export function shutterParts(m, seed = 1) { const B = builder(seed); shutter(B, m); return B.done(); }
export function shutterMesh(m, seed = 1) { return mergeMeshes(shutterParts(m, seed).map((p) => placeMesh(partMesh(p.mesh), p))); }

function postcabin(o, seed) {
  const B = builder(seed), P = postCabinPlan(o), weight = { stone: 0.5, thatch: 3, bed: 0.2 };
  for (const m of P.members) {
    if (m.role === 'stone') B.stone(0.24, m.at[0], m.at[2], 'basalt', 'cobble');
    else if (m.role === 'thatch') B.roof(m.spec, m.at[0], m.at[1], m.at[2], m.yaw, weight.thatch);
    else if (m.role === 'bed') for (const p of structureParts('bed', { seed })) B.parts.push({ ...p, x: p.x + m.at[0], z: p.z + m.at[2], w: weight.bed });
    else if (m.role === 'shutter') shutter(B, m);
    else {
      const [a, b] = [m.a, m.b], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      B.log(m.len, m.r, c[0], c[1], c[2], Math.atan2(b[2] - a[2], b[0] - a[0]), Math.asin((b[1] - a[1]) / m.len), m.role === 'post' || m.role === 'king' ? ['sawn', 'chopped'] : 'sawn');
    }
  }
  return B.done();
}

// A structure as one mesh: its parts placed and merged, a group per material (for furniture a host draws
// whole, a bed in a cabin).
export function structureMesh(kind, opts = {}) {
  return mergeMeshes(structureParts(kind, opts).map((p) => placeMesh(partMesh(p.mesh), p)));
}

const BUILDERS = { postcabin, ventcabin: postcabin, cabin, leanto, granary: (o, s) => cabin({ ...o, logD: 0.15, door: { w: 0.6, h: 0.8 }, eave: 0.35 }, s), platform, privy, firepit, bench, rack, bed, shower };

export function structureParts(kind, opts = {}) {
  const S = STRUCTURES[kind];
  if (!S) throw new Error(`zmh-materials: no structure '${kind}'`);
  const { what, ...defaults } = S;
  return BUILDERS[kind]({ ...defaults, ...opts }, opts.seed ?? 1);
}
