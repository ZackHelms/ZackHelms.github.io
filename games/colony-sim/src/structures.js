// structures.js — the camp's buildings as the logs and stones they are made of (CD, 2026-12-05: "we
// don't have any hand tools that could be used to easily convert logs into planks, so all the initial
// structures should look like they are built with logs of those various diameters and lengths").
// Each building is an ordered list of parts, footings first and thatch last; what it costs is counted
// off those parts, and the renderer draws exactly those parts as the work reaches them, so a site's
// bill of materials and its look cannot disagree. Every size is assumed. DOM-free.
//
// A site's frame: x to the camp's right, y up, z toward the island's interior (the open front faces
// -z, the sea). A log part is { k, x, y, z, yaw, tilt }: its centre, and its axis (cos tilt cos yaw,
// sin tilt, cos tilt sin yaw) in that frame. A stone part is { k, x, y, z, yaw } with y its foot. A
// thatch part is { roof: spec for zmh-materials' roofMesh, x, y, z (the ridge's top), fall } falling
// toward (cos fall, sin fall). Thatch is palm fronds gathered with the sticks and not counted.
// A lashing part is { k: 'rope', lash: [i, j], a, b, x, y, z, h }: one length of sennit (the stock's
// 'rope', about 5 m) binding parts i and j, which come before it (the CD, 2026-12-07: rope "to bind
// logs together when basic stacking/tension/pressure methods are not sufficient"); a and b are the two
// logs as segments { p0, p1, r } in the site's frame, (x, y, z) the joint (zmh-materials' lashPath) and
// h its height, where a builder lashes it (zmh-anim's lash, 1.0-1.7 m). Where rope goes is assumed,
// not decided: where a log rests on another with nothing to hold it but its weight and a lean - a
// lean-to's beam on its posts, and the heads of the drying rack's A-frames.
import { FT, logLen, logR, STONES } from './materials.js';
import { lashPath } from './mat-rope.js';

const PI = Math.PI;

export function builder() {
  const parts = [];
  const api = {
    parts,
    // a log lying or leaning from a to b (its own length, centred between them)
    span(k, a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
      parts.push({ k, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, yaw: Math.atan2(dz, dx), tilt: Math.asin(dy / L) });
    },
    // a log lying level along x (yaw 0) or z (yaw pi/2), its centre at (x, y, z)
    lie(k, x, y, z, yaw = 0) { parts.push({ k, x, y, z, yaw, tilt: 0 }); },
    // a post standing on y0 (sunk `sink` into the ground below that)
    post(k, x, y0, z, sink = 0) { parts.push({ k, x, y: y0 + logLen(k) / 2 - sink, z, yaw: 0, tilt: PI / 2 }); },
    stone(k, x, y, z, yaw = 0) { parts.push({ k, x, y, z, yaw }); },
    roof(spec, x, y, z, fall) { parts.push({ roof: { material: 'palmthatch', ...spec }, x, y, z, fall }); },
    lash(i, j) {
      const a = segOf(parts[i]), b = segOf(parts[j]), c = lashPath({ a, b }).centre;
      parts.push({ k: 'rope', lash: [i, j], a, b, x: c[0], y: c[1], z: c[2], h: c[1] });
    },
  };
  return api;
}
// A log part as the segment it fills (its axis end to end, its radius), in the site's frame
function segOf(p) {
  const L = logLen(p.k) / 2, ax = [Math.cos(p.tilt) * Math.cos(p.yaw), Math.sin(p.tilt), Math.cos(p.tilt) * Math.sin(p.yaw)];
  return { p0: [p.x - ax[0] * L, p.y - ax[1] * L, p.z - ax[2] * L], p1: [p.x + ax[0] * L, p.y + ax[1] * L, p.z + ax[2] * L], r: logR(p.k) };
}
const r = logR;
const top = (k) => 2 * r(k);
const sL = STONES.sL.size[1], sM = STONES.sM.size[1], sS = STONES.sS.size[1];

// A lean-to `w` wide: front posts (M5, 1.4 m above ground), a beam on them, rafters falling to the
// ground behind (S8), purlins of sticks across them, palm thatch. Sleeps two per 8 ft bay.
function leanto(bays) {
  const B = builder(), w = bays * 8 * FT - 0.1, zf = -0.9, postTop = 5 * FT - 0.12;
  const posts = bays + 1;
  for (let i = 0; i < posts; i++) B.post('M5', -w / 2 + (w * i) / (posts - 1), 0, zf, 0.12);
  const by = postTop + r('M8');
  for (let i = 0; i < bays; i++) B.lie('M8', -w / 2 + (w / bays) * (i + 0.5), by, zf);
  // each post's top lashed to the beam over it (the middle post to the second beam)
  for (let i = 0; i < posts; i++) B.lash(i, posts + Math.min(i, bays - 1));
  // rafters: from just over the beam to the ground behind, each one S8 (2.44 m)
  const ry = by + r('M8') + r('S8'), run = Math.sqrt(logLen('S8') ** 2 - ry ** 2);
  const nr = bays * 3 + 1;
  for (let i = 0; i < nr; i++) { const x = -w / 2 + 0.08 + ((w - 0.16) * i) / (nr - 1); B.span('S8', [x, ry, zf - 0.05], [x, r('S8'), zf - 0.05 + run]); }
  // purlins: four rows of sticks laid across the rafters
  const pitch = Math.atan2(ry - r('S8'), run);
  for (let j = 1; j <= 4; j++) {
    const f = j / 5, y = ry - (ry - r('S8')) * f + r('S8') + r('K8'), z = zf - 0.05 + run * f;
    for (let i = 0; i < bays; i++) B.lie('K8', -w / 2 + (w / bays) * (i + 0.5), y, z);
  }
  const ridgeY = ry + r('S8') + 2 * r('K8'), eave = 0.25;
  for (const [from, to] of [[0.62, 1], [0.3, 0.66], [0, 0.34]]) B.roof({ length: Math.round((w + 0.3) * 20) / 20, run: Math.round((run + eave) * 20) / 20, pitch, thick: 0.12, from, to }, 0, ridgeY, zf - 0.05, PI / 2);
  return B.parts;
}

// The log seats round the fire: four large 4 ft logs on small stone cubes, two seats on each, the
// seat 0.41 m up (4 ft: a large log much longer is rare on these trees, whose large wood is a trunk's
// butt; measured). Small cubes, not large blocks: eight cubes are one quarried block, eight large
// blocks would be eight trips (measured: that delayed the camp enough to starve settlers on 4 seeds).
export const SEAT_R = 2.45;
export const SEAT_TOP = sS + top('L4');
function seats() {
  const B = builder();
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2 + PI / 4, cx = Math.cos(a) * SEAT_R, cz = Math.sin(a) * SEAT_R, tx = -Math.sin(a), tz = Math.cos(a);
    for (const s of [-0.38, 0.38]) B.stone('sS', cx + tx * s, 0, cz + tz * s, a);
    B.lie('L4', cx, sS + r('L4'), cz, a + PI / 2);
  }
  return B.parts;
}
// Where people sit round the fire, in the fire's frame: two places on each seat log, facing the fire
export const SEAT_SPOTS = (() => {
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2 + PI / 4, cx = Math.cos(a) * SEAT_R, cz = Math.sin(a) * SEAT_R, tx = -Math.sin(a), tz = Math.cos(a);
    for (const s of [-0.3, 0.3]) out.push({ x: cx + tx * s, z: cz + tz * s, yaw: Math.atan2(-cz, -cx) });
  }
  return out;
})();

function campfire() {
  const B = builder();
  for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; B.stone('sM', Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62, a); }
  // firewood in a cone: four split lengths and six sticks leaning in
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.3; B.span('S2', [Math.cos(a) * 0.32, r('S2'), Math.sin(a) * 0.32], [Math.cos(a) * 0.02, 0.42, Math.sin(a) * 0.02]); }
  for (let i = 0; i < 6; i++) { const a = i * PI / 3; B.span('K2', [Math.cos(a) * 0.3, r('K2'), Math.sin(a) * 0.3], [Math.cos(a) * 0.04, 0.5, Math.sin(a) * 0.04]); }
  return B.parts;
}

export const DECK_TOP = sL + top('M8') + top('S8');
function storage() {
  const B = builder();
  for (const x of [-1.0, 1.0]) for (const z of [-1.0, 0, 1.0]) B.stone('sL', x, 0, z);
  for (const x of [-1.0, 1.0]) B.lie('M8', x, sL + r('M8'), 0, PI / 2);
  for (let i = 0; i < 10; i++) B.lie('S8', 0, sL + top('M8') + r('S8'), -1.08 + i * 0.24);
  for (const x of [-1.1, 1.1]) B.post('S4', x, 0, 1.3, 0.2);
  B.lie('S8', 0, 4 * FT - 0.2 + r('S8'), 1.3);
  return B.parts;
}

function foodstore() {
  const B = builder(), c = 1.0;
  for (const x of [-c, c]) for (const z of [-c, c]) B.stone('sL', x, 0, z);
  for (const x of [-c, c]) for (const z of [-c, c]) B.post('M3', x, sL, z);
  const fy = sL + logLen('M3');
  for (const x of [-c, c]) B.lie('M8', x, fy + r('M8'), 0, PI / 2);
  const floor = fy + top('M8') + top('S8');
  for (let i = 0; i < 10; i++) B.lie('S8', 0, floor - r('S8'), -1.08 + i * 0.24);
  // wattle walls: stakes round the floor, two courses of sticks woven along each side
  const stake = [[-1.1, -1.1], [0, -1.1], [1.1, -1.1], [-1.1, 1.1], [0, 1.1], [1.1, 1.1], [-1.1, -0.37], [-1.1, 0.37], [1.1, -0.37], [1.1, 0.37], [-0.55, 1.1], [0.55, 1.1]];
  for (const [x, z] of stake) B.post('K4', x, floor, z);
  for (const y of [floor + 0.35, floor + 0.85]) {
    B.lie('K8', 0, y, 1.13); B.lie('K8', 0, y, -1.13);
    B.lie('K8', 1.13, y, 0, PI / 2); B.lie('K8', -1.13, y, 0, PI / 2);
  }
  const wallTop = floor + logLen('K4');
  for (const x of [-1.25, 1.25]) B.post('S6', x, floor, 0);
  const ridge = floor + logLen('S6') + r('S8');
  B.lie('S8', 0, ridge, 0);
  const run = 1.35, pitch = Math.atan2(ridge - wallTop + 0.05, run);
  for (const fall of [PI / 2, -PI / 2]) for (const [from, to] of [[0.5, 1], [0, 0.54]]) B.roof({ length: 2.8, run: Math.round((run + 0.2) * 20) / 20, pitch, thick: 0.12, from, to }, 0, ridge + r('S8'), 0, fall);
  return B.parts;
}

function latrine() {
  const B = builder();
  const stakes = [[-0.7, -0.4], [-0.7, 0.15], [-0.7, 0.7], [0.7, -0.4], [0.7, 0.15], [0.7, 0.7], [-0.35, 0.75], [0, 0.75], [0.35, 0.75], [-0.4, -0.75]];
  for (const [x, z] of stakes) B.post('K6', x, 0, z, 0.2);
  for (const z of [-0.2, 0.25]) B.lie('S4', 0, r('S4'), z);
  return B.parts;
}

export const BENCH_TOP = 0.82;     // zmh-anim tool use's bench top
function toolbench() {
  const B = builder(), cy = BENCH_TOP - r('M8');
  for (const x of [-0.95, 0.95]) for (const z of [-0.2, 0.2]) B.post('M2', x, cy - r('M8') - logLen('M2'), z);
  for (const z of [-0.2, 0, 0.2]) B.lie('M8', 0, cy, z);
  return B.parts;
}

function dryrack() {
  const B = builder();
  for (const x of [-1.1, 1.1]) { B.span('S6', [x, 0, -0.5], [x, 1.7, 0.05]); B.span('S6', [x, 0, 0.5], [x, 1.7, -0.05]); }
  B.lash(0, 1); B.lash(2, 3);   // each A-frame's head
  B.lie('S8', 0, 1.6, 0);
  for (const z of [-0.2, 0.2]) B.lie('K8', 0, 1.15, z);
  return B.parts;
}

export const STRUCTURES = {
  campfire: campfire(), seats: seats(), leanto: leanto(2), leanto2: leanto(1), leanto3: leanto(1),
  storage: storage(), foodstore: foodstore(), latrine: latrine(), toolbench: toolbench(), dryrack: dryrack(),
  // the steps up the scarp: a tread a part, cut and set on the spot and drawn by render.js (steps.js)
  steps: [],
  // the pier: its parts are made for the beach it is built off (pier.js pierParts), kept in its site
  pier: [],
  // a path: its stretches and their stages are made for the way it runs (paths.js), kept in its site
  path: [],
};
// What a building costs: its parts counted by key
export function costOf(type) {
  const m = {};
  for (const p of STRUCTURES[type]) if (p.k) m[p.k] = (m[p.k] || 0) + 1;
  return m;
}
// How many of a building's parts stand at progress k (0..1): thatch counts as a part
export const partsAt = (type, k) => Math.floor(STRUCTURES[type].length * Math.min(1, Math.max(0, k)) + 1e-9);
