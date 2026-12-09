/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/structures.mjs at commit 0e8c777 (the zmh-materials kit, skill zmh-materials:materials).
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
  shower: { w: 1.0, d: 1.0, deck: 2.25, wallH: 1.75, tubZ: 0.15, what: 'A shower stall: four posts sunk in the ground, a floor of slats, a palisade of poles round three sides and half the front, two beams and a board deck over head with a coopered tub on it, its valve lever and drilled rose under the deck, and a ladder up the back to fill the tub by bucket.' },
});
export const STRUCTURE_NAMES = Object.freeze(Object.keys(STRUCTURES));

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

const BUILDERS = { cabin, leanto, granary: (o, s) => cabin({ ...o, logD: 0.15, door: { w: 0.6, h: 0.8 }, eave: 0.35 }, s), platform, privy, firepit, bench, rack, bed, shower };

export function structureParts(kind, opts = {}) {
  const S = STRUCTURES[kind];
  if (!S) throw new Error(`zmh-materials: no structure '${kind}'`);
  const { what, ...defaults } = S;
  return BUILDERS[kind]({ ...defaults, ...opts }, opts.seed ?? 1);
}
