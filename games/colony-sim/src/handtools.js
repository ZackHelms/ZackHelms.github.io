/*
 * VENDORED from zmhstudio plugins/zmh-3d/handtools/lib/handtools.mjs at commit ace70e4 (the zmh-3d hand-tool kit, skill zmh-3d:hand-tools).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js / ./handtools-mesh.js).
 */
// handtools.mjs - zmh-3d's hand-tool kit: realistic modern steel hand tools as triangle meshes
// at real size, with the points a hand holds them by and the point that does the work.
//
//   axe     felling axe: 36 in hickory handle, 3.5 lb painted head with a curved, ground bit
//   pick    pickaxe: 36 in hickory handle, a curved head with a point and a chisel
//   hammer  16 oz claw hammer: hickory handle, polished head, round face, curved split claw
//   knife   fixed-blade sheath knife: 4 in drop-point blade with a Scandi grind, walnut scales
//           on a full tang, brass pins
//   spear   fishing gig: a 1.66 m ash pole, a steel ferrule and a three-tine barbed gig head
//   puck    sharpening puck: a round two-grit stone, coarse below and fine above
//
// Every tool is modelled in its own frame, metres: the origin at the end of the handle (the
// butt), +y along the handle toward the head, +x the way it works (the axe's bit, the pick's
// point, the hammer's face, the knife's edge; for the spear and the puck, +y itself), z =
// cross(x, y). toolInfo() gives its grips (named points on the handle axis with the handle's
// half-sizes there), the strike point and direction, mass and the sources the sizes came from.
//
// Meshes are { pos, nrm, mat, idx } (Float32Array, Float32Array, Uint8Array, Uint32Array),
// triangles wound counter-clockwise seen from outside, mat an index into TOOL_MATERIALS.
// placeTool() moves a mesh into a frame. Deterministic, no imports beyond ./mesh.mjs.
// MIT License, Copyright (c) 2026 Zack Helms.

import { newMesh, patch, loft, capRing, plate, stationRings, dome, packMesh, v3 } from './handtools-mesh.js';

// Bumped whenever a change alters a tool's mesh or info; say what changed in the plan.
export const HANDTOOLS_VERSION = 1;

// Materials: display-encoded sRGB colour (0..1) and a specular highlight [power, strength].
export const TOOL_MATERIALS = Object.freeze([
  { name: 'hickory', color: [0.74, 0.57, 0.37], spec: [14, 0.1] },
  { name: 'end grain', color: [0.5, 0.36, 0.22], spec: [8, 0.04] },
  { name: 'forged steel', color: [0.24, 0.25, 0.27], spec: [24, 0.3] },
  { name: 'bright steel', color: [0.8, 0.82, 0.84], spec: [70, 0.9] },
  { name: 'red paint', color: [0.66, 0.11, 0.08], spec: [30, 0.35] },
  { name: 'walnut', color: [0.38, 0.25, 0.16], spec: [22, 0.18] },
  { name: 'ash', color: [0.8, 0.7, 0.52], spec: [12, 0.08] },
  { name: 'brass', color: [0.8, 0.63, 0.3], spec: [40, 0.6] },
  { name: 'coarse stone', color: [0.34, 0.35, 0.37], spec: [6, 0.03] },
  { name: 'fine stone', color: [0.66, 0.6, 0.5], spec: [8, 0.05] },
  { name: 'polished steel', color: [0.56, 0.58, 0.61], spec: [55, 0.75] },
].map((m) => Object.freeze(m)));
const M = Object.freeze(Object.fromEntries(TOOL_MATERIALS.map((m, i) => [m.name.replace(' ', '_'), i])));
export const TOOL_MATERIAL = M;

const SEG = 20;

/* ============================== THE TOOLS ============================== */

function axe() {
  const m = newMesh();
  // handle: a knob at the butt, an oval grip (3.4 x 2.4 cm), a slimmer throat, a swell into the eye
  const st = [[0, 0.019, 0.0145], [0.025, 0.0225, 0.016], [0.065, 0.0172, 0.0122], [0.3, 0.0168, 0.012], [0.62, 0.0158, 0.0114],
    [0.74, 0.0152, 0.011], [0.81, 0.019, 0.0115], [0.855, 0.0275, 0.0118], [0.918, 0.0292, 0.0118]];
  const R = stationRings(st, 46, 2.2);
  loft(m, [...dome(R[0], [0, -1, 0], 0.006).reverse(), ...R], SEG, M.hickory);
  capRing(m, R[R.length - 1], SEG, M.end_grain, [0, 0.9, 0]);
  // head: poll at x -0.033, eye round the handle, cheeks tapering to a curved bit at x ~0.125-0.134
  const ue = 0.36, ub = 0.93;
  const xe = (v) => 0.125 + 0.009 * (1 - (2 * v - 1) ** 2);
  const fl = (u) => Math.max(0, (u - ue) / (1 - ue)) ** 1.6;
  const yb = (u) => 0.849 - 0.036 * fl(u), yt = (u) => 0.915 + 0.012 * fl(u);
  const Mh = (u, v) => [-0.033 + u * (xe(v) + 0.033), yb(u) + (yt(u) - yb(u)) * v, 0];
  const th = (u, v) => {
    const round = 0.86 + 0.14 * Math.sin(Math.PI * v);
    if (u <= ue) return 0.0168 * round;
    if (u <= ub) return (0.0026 + (0.0168 - 0.0026) * (1 - (u - ue) / (ub - ue)) ** 1.5) * round;
    return 0.0026 * round + ((0.0004 - 0.0026 * round) * (u - ub)) / (1 - ub);
  };
  plate(m, { M: Mh, N: () => [0, 0, 1], t: th, nu: 30, nv: 14, uCuts: [ub], mat: (u) => (u > ub ? M.bright_steel : M.red_paint) });
  return m;
}

function pick() {
  const m = newMesh();
  const st = [[0, 0.019, 0.0145], [0.025, 0.021, 0.0158], [0.07, 0.018, 0.0132], [0.5, 0.0188, 0.0136], [0.78, 0.0215, 0.015],
    [0.86, 0.0245, 0.0168], [0.928, 0.0262, 0.0176]];
  const R = stationRings(st, 40, 2.3);
  loft(m, [...dome(R[0], [0, -1, 0], 0.006).reverse(), ...R], SEG, M.hickory);
  capRing(m, R[R.length - 1], SEG, M.end_grain, [0, 0.9, 0]);
  // head: an arc in the x-y plane through the eye (0, 0.89), curving down toward both tips
  const yc = 0.89, Rc = 0.6;
  const C = (x) => [x, yc - (x * x) / (2 * Rc), 0];
  const T = (x) => v3.norm([1, -x / Rc, 0]);
  const xs = [];
  for (let i = 0; i <= 44; i++) xs.push(-0.245 + (0.51 * i) / 44);
  const rings = xs.map((x) => {
    const t = T(x), Y = [0, 0, 1], X = v3.cross(Y, t);   // X in plane, perpendicular to the arc (up-ish)
    // a boss round the eye easing into two arms: the point tapers to a needle, the chisel
    // flattens (thin in the swing plane) and widens across it
    const ax = Math.abs(x), L = x > 0 ? 0.265 : 0.245;
    const bw = Math.min(1, Math.max(0, (ax - 0.026) / 0.04)), boss = 1 - bw * bw * (3 - 2 * bw);
    const w = Math.min(1, Math.max(0, (ax - 0.03) / (L - 0.03)));
    let a, b, e;
    if (x > 0) { a = 0.0016 + 0.0172 * (1 - w) ** 1.15; b = 0.0016 + 0.0134 * (1 - w) ** 1.1; e = 2 + 0.8 * (1 - w); }
    else { a = 0.0008 + 0.018 * (1 - w) ** 1.25; b = 0.015 + 0.004 * w; e = 2.6 + 1.4 * w; }
    a += (0.033 - a) * boss; b += (0.024 - b) * boss;
    return { c: C(x), X, Y, a: Math.max(0.0006, a), b: Math.max(0.0006, b), e };
  });
  const tipR = { ...rings[rings.length - 1], a: 0, b: 0, c: v3.madd(C(0.265), T(0.265), 0.008) };
  const all = [...rings, tipR];
  loft(m, all, SEG, (i) => (xs[i] !== undefined && xs[i] < -0.215) || i >= all.length - 4 ? M.bright_steel : M.forged_steel);
  capRing(m, rings[0], SEG, M.bright_steel, C(-0.2));
  return m;
}

function hammer() {
  const m = newMesh();
  const st = [[0, 0.0158, 0.0122], [0.015, 0.0168, 0.0128], [0.05, 0.0162, 0.0122], [0.12, 0.0148, 0.0108], [0.2, 0.0122, 0.0088],
    [0.255, 0.0106, 0.0076], [0.29, 0.0112, 0.0076], [0.319, 0.0118, 0.0078]];
  const R = stationRings(st, 32, 2.4);
  loft(m, [...dome(R[0], [0, -1, 0], 0.005).reverse(), ...R], SEG, M.hickory);
  capRing(m, R[R.length - 1], SEG, M.end_grain, [0, 0.3, 0]);
  const yh = 0.302, X = [0, 1, 0], Z = [0, 0, 1], along = (x, r, e = 2, a = r) => ({ c: [x, yh, 0], X, Y: Z, a, b: r, e });
  // face, neck and eye block along +x
  const face = [along(0.046, 0.0126), along(0.0448, 0.0145), along(0.036, 0.0146), along(0.028, 0.0128), along(0.022, 0.0104), along(0.016, 0.011)];
  loft(m, face, SEG, M.polished_steel);
  capRing(m, face[0], SEG, M.bright_steel, [0.03, yh, 0]);
  const block = [along(0.017, 0.0115, 3, 0.0165), along(0.0, 0.0118, 3, 0.017), along(-0.017, 0.0112, 3, 0.0158)];
  loft(m, block, SEG, M.polished_steel);
  capRing(m, block[0], SEG, M.polished_steel, [0, yh, 0]);
  capRing(m, block[2], SEG, M.polished_steel, [0, yh, 0]);
  // the claw: two tines curving down toward the handle, split by a V that closes at the block
  for (const sg of [-1, 1]) {
    const rings = [];
    for (let i = 0; i <= 16; i++) {
      const w = i / 16, x = -0.012 - 0.069 * w, drop = 0.024 * w * w;
      const t = v3.norm([-0.069, -0.048 * w, 0]);
      const Xp = v3.cross(Z, t);
      rings.push({ c: [x, yh - drop, sg * (0.0042 + 0.0026 * w)], X: Xp, Y: Z, a: 0.0118 - 0.0098 * w ** 0.9, b: 0.0064 - 0.0034 * w, e: 2.6 });
    }
    loft(m, rings, 14, (i) => (i >= 14 ? M.bright_steel : M.polished_steel));
    capRing(m, rings[rings.length - 1], 14, M.bright_steel, rings[13].c);
  }
  return m;
}

function knife() {
  const m = newMesh();
  // full tang: a thin steel strip the length of the handle, just proud of the scales' edges
  const w = (y) => 0.0116 + 0.0014 * Math.sin(Math.PI * Math.min(1, y / 0.116)) ** 0.7;
  const tk = (y) => 0.0086 + 0.0022 * Math.sin(Math.PI * Math.min(1, y / 0.116)) ** 0.6;
  const scale = [], tang = [];
  for (let i = 0; i <= 24; i++) {
    const y = 0.002 + (0.114 * i) / 24;
    scale.push({ c: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: w(y), b: tk(y), e: 2.8 });
    tang.push({ c: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: w(y) + 0.0004, b: 0.0017, e: 6 });
  }
  loft(m, [...dome(scale[0], [0, -1, 0], 0.004).reverse(), ...scale], SEG, M.walnut);
  capRing(m, scale[scale.length - 1], SEG, M.walnut, [0, 0.1, 0]);
  loft(m, tang, 16, M.forged_steel);
  capRing(m, tang[0], 16, M.forged_steel, [0, 0.05, 0]);
  // brass pins through the scales
  for (const y of [0.032, 0.084]) {
    const pz = (z) => ({ c: [0, y, z], X: [1, 0, 0], Y: [0, 1, 0], a: 0.0026, b: 0.0026 });
    const rings = [pz(-0.0113), pz(0.0113)];
    loft(m, rings, 10, M.brass);
    capRing(m, rings[0], 10, M.brass, [0, y, 0]);
    capRing(m, rings[1], 10, M.brass, [0, y, 0]);
  }
  // blade: u across the width (spine 0 to edge 1), v along it (heel 0, inside the handle, to tip 1)
  const y = (v) => 0.108 + 0.108 * v;
  const xs = (v) => { const q = Math.max(0, (v - 0.6) / 0.4); return -0.0125 + 0.0082 * q ** 1.8; };
  const xe = (v) => { const q = Math.max(0, (v - 0.45) / 0.55); return 0.0125 - 0.0168 * q ** 2.2; };
  const Mb = (u, v) => [xs(v) + (xe(v) - xs(v)) * u, y(v), 0];
  const ug = 0.6;
  const th = (u, v) => {
    const spine = 0.00175 * (1 - 0.55 * v * v);
    return u <= ug ? spine : spine + ((0.00018 - spine) * (u - ug)) / (1 - ug);
  };
  plate(m, { M: Mb, N: () => [0, 0, 1], t: th, nu: 10, nv: 30, uCuts: [ug], mat: (u) => (u > ug ? M.bright_steel : M.polished_steel) });
  return m;
}

function spear() {
  const m = newMesh();
  const st = [[0, 0.0128, 0.0128], [0.02, 0.014, 0.014], [0.8, 0.0138, 0.0138], [1.6, 0.0122, 0.0122], [1.64, 0.0118, 0.0118]];
  const R = stationRings(st, 40, 2);
  loft(m, [...dome(R[0], [0, -1, 0], 0.008).reverse(), ...R], 16, M.ash);
  // ferrule and socket
  const ring = (y, r) => ({ c: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: r, b: r });
  const fer = [ring(1.61, 0.0136), ring(1.612, 0.0142), ring(1.66, 0.0138), ring(1.69, 0.0105), ring(1.712, 0.0085)];
  loft(m, fer, 16, M.forged_steel);
  capRing(m, fer[0], 16, M.forged_steel, [0, 1.65, 0]);
  // a crossbar on the socket, the outer tines rising from its ends and the middle one from the
  // socket; each tine has a barb a little below its point, pointing back and outward
  const bar = [-0.031, 0.031].map((x) => ({ c: [x, 1.716, 0], X: [0, 1, 0], Y: [0, 0, 1], a: 0.0038, b: 0.0038 }));
  loft(m, bar, 10, M.forged_steel);
  for (const r of bar) capRing(m, r, 10, M.forged_steel, [0, 1.716, 0]);
  for (const k of [-1, 0, 1]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const w = i / 12; pts.push([k * (0.028 + 0.004 * w * w), 1.712 + 0.135 * w, 0]); }
    const rings = pts.map((c, i) => {
      const t = v3.norm(v3.sub(pts[Math.min(12, i + 1)], pts[Math.max(0, i - 1)]));
      const Y = [0, 0, 1], X = v3.cross(Y, t), r = 0.0029 - 0.0019 * (i / 12) ** 1.4;
      return { c, X, Y, a: r, b: r };
    });
    rings.push({ ...rings[12], c: v3.madd(pts[12], [0, 1, 0], 0.012), a: 0, b: 0 });
    loft(m, rings, 10, (i) => (i >= 10 ? M.bright_steel : M.forged_steel));
    capRing(m, rings[0], 10, M.forged_steel, rings[3].c);
    const out = k === 0 ? [0, 0, 1] : [k, 0, 0], at = v3.add(pts[10], [0, -0.004, 0]);
    const tip = v3.add(v3.madd(at, out, 0.0075), [0, -0.013, 0]);
    const bt = v3.norm(v3.sub(tip, at)), bY = Math.abs(bt[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1], bX = v3.cross(bY, bt);
    loft(m, [{ c: at, X: bX, Y: bY, a: 0.0018, b: 0.0018 }, { c: v3.lerp(at, tip, 0.5), X: bX, Y: bY, a: 0.001, b: 0.001 }, { c: tip, X: bX, Y: bY, a: 0, b: 0 }], 8, M.bright_steel);
  }
  return m;
}

function puck() {
  const m = newMesh();
  const r = (y, rad) => ({ c: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: rad, b: rad });
  const lo = [r(0, 0.0365), r(0.0015, 0.038), r(0.0125, 0.038)], hi = [r(0.0125, 0.038), r(0.0235, 0.038), r(0.025, 0.0365)];
  loft(m, lo, 32, M.coarse_stone);
  loft(m, hi, 32, M.fine_stone);
  capRing(m, lo[0], 32, M.coarse_stone, [0, 0.01, 0]);
  capRing(m, hi[2], 32, M.fine_stone, [0, 0.01, 0]);
  return m;
}

const BUILDERS = { axe, pick, hammer, knife, spear, puck };
export const TOOL_NAMES = Object.freeze(Object.keys(BUILDERS));

/* ============================== INFO ============================== */

// grips: name -> { y, a, b } (on the handle axis at height y; a, b the handle's half-sizes along
// x and z there). strike: { p, dir } in the tool frame. mass in kg.
const INFO = {
  axe: {
    title: 'Felling axe', length: 0.927, mass: 2.3,
    grips: { butt: { y: 0.07, a: 0.0172, b: 0.0122 }, slide: { y: 0.55, a: 0.0161, b: 0.0116 } },
    strike: { p: [0.134, 0.87, 0], dir: [1, 0, 0] },
    sources: ['Council Tool and Gransfors Bruk felling axe listings: 3.5-4 lb heads, 28-36 in hickory handles, Gransfors American Felling Axe 35 in, 2.2 kg',
      'US Forest Service axe guidance (via search snippet): a felling axe handle about ground-to-hip length'],
  },
  pick: {
    title: 'Pickaxe', length: 0.928, mass: 2.7,
    grips: { butt: { y: 0.07, a: 0.018, b: 0.0132 }, slide: { y: 0.5, a: 0.0188, b: 0.0136 } },
    strike: { p: [0.273, 0.83, 0], dir: [0.9, -0.43, 0] },
    sources: ['Bob Vila, Canadian Tire, Engineer Fix: 36 in handle, head 13-23 in (Canadian Tire 57 cm), about 5-6 lb overall, a point and a chisel'],
  },
  hammer: {
    title: 'Claw hammer, 16 oz', length: 0.319, mass: 0.62,
    grips: { butt: { y: 0.055, a: 0.0162, b: 0.0122 }, choke: { y: 0.16, a: 0.0135, b: 0.0098 } },
    strike: { p: [0.046, 0.302, 0], dir: [1, 0, 0] },
    sources: ['Estwing 16 oz: 13 in overall, 1 in face, 4 7/8 in head; Stanley 16 oz: 13 1/4 in, 1 3/16 in face, 5 1/4 in head; Klein: 12.8 in, 5.2 in head'],
  },
  knife: {
    title: 'Fixed-blade sheath knife', length: 0.216, mass: 0.16,
    grips: { grip: { y: 0.058, a: 0.0128, b: 0.0108 } },
    strike: { p: [-0.0043, 0.216, 0], dir: [0, 1, 0] },
    edge: { p: [0.0125, 0.16, 0], dir: [1, 0, 0] },
    sources: ['Fiddleback Forge: 4.00 in blade, 8.50 in overall, 0.16 in stock; Morakniv Bushcraft: 4.25 / 9.25 in, 0.13 in; Benchmade 163-1: 4.38 / 9.04 in, 0.164 in'],
  },
  spear: {
    title: 'Fishing gig', length: 1.859, mass: 1.1,
    grips: { rear: { y: 0.6, a: 0.0137, b: 0.0137 }, front: { y: 1.12, a: 0.0131, b: 0.0131 } },
    strike: { p: [0, 1.859, 0], dir: [0, 1, 0] },
    sources: ['Pole spears 5-9 ft; 12 in three-prong paralyzer tips, barbed or barbless; shore spearing from above the water line (assumed: a three-tine barbed gig on an ash pole)'],
  },
  puck: {
    title: 'Sharpening puck', length: 0.025, mass: 0.16,
    grips: { palm: { y: 0.0125, a: 0.038, b: 0.038 } },
    strike: { p: [0, 0.025, 0], dir: [0, 1, 0] },
    sources: ['Field and Stream, Outdoor Life, BladeHQ: a round two-grit axe stone about 3 in across, used in small circles at the bevel angle, coarse then fine'],
  },
};
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
freeze(INFO);

// A tool's facts: { name, title, length (m), mass (kg), grips, strike, sources, ... }.
export function toolInfo(name) {
  if (!INFO[name]) throw new Error(`toolInfo: unknown tool "${name}" (known: ${TOOL_NAMES.join(', ')})`);
  return { name, ...INFO[name] };
}

// A tool's mesh in its own frame (cached; treat as read-only).
const cache = new Map();
export function toolMesh(name) {
  if (!BUILDERS[name]) throw new Error(`toolMesh: unknown tool "${name}" (known: ${TOOL_NAMES.join(', ')})`);
  if (!cache.has(name)) cache.set(name, Object.freeze(packMesh(BUILDERS[name]())));
  return cache.get(name);
}

// The mesh moved into a frame { o, x, y, z } (origin and unit axes as [x, y, z] arrays): a
// tool-frame point p lands at o + x p0 + y p1 + z p2. A fresh mesh; mat and idx are shared.
export function placeTool(mesh, F, out) {
  const n = mesh.pos.length;
  const pos = out && out.pos && out.pos.length === n ? out.pos : new Float32Array(n);
  const nrm = out && out.nrm && out.nrm.length === n ? out.nrm : new Float32Array(n);
  const { o, x, y, z } = F, P = mesh.pos, N = mesh.nrm;
  for (let i = 0; i < n; i += 3) {
    const a = P[i], b = P[i + 1], c = P[i + 2], d = N[i], e = N[i + 1], f = N[i + 2];
    pos[i] = o[0] + x[0] * a + y[0] * b + z[0] * c; pos[i + 1] = o[1] + x[1] * a + y[1] * b + z[1] * c; pos[i + 2] = o[2] + x[2] * a + y[2] * b + z[2] * c;
    nrm[i] = x[0] * d + y[0] * e + z[0] * f; nrm[i + 1] = x[1] * d + y[1] * e + z[1] * f; nrm[i + 2] = x[2] * d + y[2] * e + z[2] * f;
  }
  return { pos, nrm, mat: mesh.mat, idx: mesh.idx };
}

// A frame point / direction in world terms.
export const toolPoint = (F, p) => [F.o[0] + F.x[0] * p[0] + F.y[0] * p[1] + F.z[0] * p[2], F.o[1] + F.x[1] * p[0] + F.y[1] * p[1] + F.z[1] * p[2], F.o[2] + F.x[2] * p[0] + F.y[2] * p[1] + F.z[2] * p[2]];
export const toolDir = (F, d) => [F.x[0] * d[0] + F.y[0] * d[1] + F.z[0] * d[2], F.x[1] * d[0] + F.y[1] * d[1] + F.z[1] * d[2], F.x[2] * d[0] + F.y[2] * d[1] + F.z[2] * d[2]];

export { patch };
