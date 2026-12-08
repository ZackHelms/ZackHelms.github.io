/*
 * VENDORED from zmhstudio plugins/zmh-3d/handtools/lib/handtools.mjs at commit db7140f (the zmh-3d hand-tool kit, skill zmh-3d:hand-tools).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import path differs from upstream (./mesh.mjs -> ./handtools-mesh.js). Copied by tools/vendor-handtools.mjs.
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
//   brace   brace and bit (the hand drill): a 10 in sweep, a walnut head and crank handle, a
//           3/4 in auger bit; the frame's y runs from the head down the bit
//   tiller  twist tiller: a T handle with foam grips on a steel shaft, four curved tines at its foot
//   rake    bow rake: an ash handle, two bows to a 16-tine steel head
//   tamper  hand tamper: a hickory handle in a steel socket on an 8 x 8 in plate
//
// Every tool is modelled in its own frame, metres: the origin at the end of the handle (the
// butt), +y along the handle toward the head, +x the way it works (the axe's bit, the pick's
// point, the hammer's face, the knife's edge; for the spear and the puck, +y itself), z =
// cross(x, y). toolInfo() gives its grips (named points on the handle axis with the handle's
// half-sizes there; a grip off the main axis says where, at: [x, z], and a grip whose handle runs
// another way says which, axis: [x, y, z], as a brace's crank and a tiller's T handle do), the strike point and direction, mass and the sources the sizes came from.
//
// Meshes are { pos, nrm, mat, idx } (Float32Array, Float32Array, Uint8Array, Uint32Array),
// triangles wound counter-clockwise seen from outside, mat an index into TOOL_MATERIALS.
// placeTool() moves a mesh into a frame. Deterministic, no imports beyond ./mesh.mjs.
// MIT License, Copyright (c) 2026 Zack Helms.

import { newMesh, patch, loft, capRing, plate, stationRings, dome, packMesh, pathRings, roundPath, v3 } from './handtools-mesh.js';

// Bumped whenever a change alters a tool's mesh or info; say what changed in the plan.
// 2: the brace, tiller, rake and tamper (Colony Sim's phase 2 tools), grips off the main axis.
export const HANDTOOLS_VERSION = 3;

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
  { name: 'black rubber', color: [0.08, 0.08, 0.09], spec: [10, 0.05] },
  { name: 'green paint', color: [0.16, 0.36, 0.18], spec: [30, 0.3] },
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

// A rod along a path: rings square to it, capped at both ends.
function rod(m, pts, a, b, mat, seg = 12, e = 2) {
  const R = pathRings(pts, a, b, e);
  loft(m, R, seg, mat);
  capRing(m, R[0], seg, typeof mat === 'function' ? mat(0) : mat, R[1].c);
  capRing(m, R[R.length - 1], seg, typeof mat === 'function' ? mat(R.length - 2) : mat, R[R.length - 2].c);
  return R;
}
const ring = (y, r, x = 0, z = 0) => ({ c: [x, y, z], X: [1, 0, 0], Y: [0, 0, 1], a: r, b: r });
function turned(m, st, n, mat, seg = SEG, at = [0, 0]) {
  const R = stationRings(st, n).map((q) => ({ ...q, c: [q.c[0] + at[0], q.c[1], at[1]] }));
  loft(m, R, seg, mat);
  capRing(m, R[0], seg, mat, R[1].c);
  capRing(m, R[R.length - 1], seg, mat, R[R.length - 2].c);
  return R;
}

// Brace and bit: the head (a walnut knob the palm presses) at the frame's origin, the crank of
// 3/8 in steel rod swept out 127 mm (a 10 in sweep) with a walnut sleeve on it, the chuck, and a
// 3/4 in auger bit with a lead screw; y runs down the drill's axis to the screw's point.
const SWEEP = 0.127;
function brace() {
  const m = newMesh();
  const pad = stationRings([[0, 0.022, 0.022], [0.006, 0.031, 0.031], [0.02, 0.033, 0.033], [0.038, 0.027, 0.027], [0.048, 0.012, 0.012]], 12);
  loft(m, [...dome(pad[0], [0, -1, 0], 0.004).reverse(), ...pad], SEG, M.walnut);
  capRing(m, pad[pad.length - 1], SEG, M.walnut, pad[pad.length - 2].c);
  rod(m, roundPath([[0, 0.04, 0], [0, 0.075, 0], [SWEEP, 0.105, 0], [SWEEP, 0.265, 0], [0, 0.295, 0], [0, 0.315, 0]], 0.02, 8, 0.015), 0.0055, 0.0055, M.forged_steel);
  turned(m, [[0.12, 0.0128, 0.0128], [0.13, 0.0148, 0.0148], [0.185, 0.015, 0.015], [0.24, 0.0148, 0.0148], [0.25, 0.0128, 0.0128]], 16, M.walnut, SEG, [SWEEP, 0]);
  turned(m, [[0.305, 0.011, 0.011], [0.315, 0.0175, 0.0175], [0.345, 0.0172, 0.0172], [0.37, 0.009, 0.009]], 10, M.forged_steel);
  turned(m, [[0.365, 0.0052, 0.0052], [0.435, 0.0052, 0.0052]], 4, M.bright_steel, 12);
  // the twist: a flattened section turning half a turn every 25 mm, so its flutes read as a spiral
  const tw = [];
  for (let i = 0; i <= 24; i++) {
    const y = 0.43 + (0.145 * i) / 24, th = (Math.PI * (y - 0.43)) / 0.025, X = [Math.cos(th), 0, Math.sin(th)];
    tw.push({ c: [0, y, 0], X, Y: v3.cross([0, 1, 0], X).map((v) => -v), a: 0.0095, b: 0.0058, e: 2.4 });
  }
  const screw = [{ ...tw[24], c: [0, 0.578, 0], a: 0.0045, b: 0.0045 }, { ...tw[24], c: [0, 0.59, 0], a: 0.002, b: 0.002 }, { ...tw[24], c: [0, 0.598, 0], a: 0, b: 0 }];
  loft(m, [...tw, ...screw], 14, M.bright_steel);
  capRing(m, tw[0], 14, M.bright_steel, tw[1].c);
  return m;
}

// Twist tiller: a T handle (7/8 in tube, foam grips) on a 1 in steel shaft, a hub and four tines
// curving out and round, so a twist of the handle drives them through the soil.
function tiller() {
  const m = newMesh();
  rod(m, [[-0.2, 0.012, 0], [-0.1, 0.012, 0], [0, 0.012, 0], [0.1, 0.012, 0], [0.2, 0.012, 0]], 0.0115, 0.0115, M.green_paint, 14);
  for (const sg of [-1, 1]) rod(m, [[sg * 0.065, 0.012, 0], [sg * 0.07, 0.012, 0], [sg * 0.13, 0.012, 0], [sg * 0.19, 0.012, 0], [sg * 0.195, 0.012, 0]], (k) => (k === 0 || k === 1 ? 0.0135 : 0.016), (k) => (k === 0 || k === 1 ? 0.0135 : 0.016), M.black_rubber, 16);
  turned(m, [[0.0, 0.0125, 0.0125], [0.9, 0.0125, 0.0125]], 10, M.green_paint, 14);
  turned(m, [[0.885, 0.014, 0.014], [0.9, 0.03, 0.03], [0.925, 0.03, 0.03], [0.935, 0.016, 0.016]], 8, M.forged_steel, 16);
  for (let k = 0; k < 4; k++) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const w = i / 14, r = 0.022 + 0.07 * Math.sin((Math.PI / 2) * Math.min(1, w * 1.4)) - 0.012 * Math.max(0, w - 0.7), a = (k * Math.PI) / 2 + 0.6 * w * w;
      pts.push([r * Math.cos(a), 0.915 + 0.105 * w ** 1.3, r * Math.sin(a)]);
    }
    const R = pathRings(pts, (q) => 0.0062 - 0.0042 * q ** 1.2);
    R.push({ ...R[R.length - 1], c: v3.madd(pts[14], v3.norm(v3.sub(pts[14], pts[13])), 0.006), a: 0, b: 0 });
    loft(m, R, 10, (i) => (i >= 12 ? M.bright_steel : M.forged_steel));
    capRing(m, R[0], 10, M.forged_steel, R[1].c);
  }
  return m;
}

// Bow rake: an ash handle in a steel ferrule, two bows springing out to the ends of a steel head
// bar, sixteen tines 75 mm long along +x (into the soil); it is drawn back along -y.
const RAKE_Y = 1.545, RAKE_TINES = 16, RAKE_PITCH = 0.0245;
function rake() {
  const m = newMesh();
  const st = [[0, 0.0135, 0.0135], [0.02, 0.0145, 0.0145], [1.38, 0.0145, 0.0145], [1.4, 0.014, 0.014]];
  const R = stationRings(st, 30);
  loft(m, [...dome(R[0], [0, -1, 0], 0.006).reverse(), ...R], 16, M.ash);
  capRing(m, R[R.length - 1], 16, M.end_grain, R[R.length - 2].c);
  turned(m, [[1.37, 0.0158, 0.0158], [1.42, 0.0158, 0.0158], [1.45, 0.0105, 0.0105], [1.455, 0.006, 0.006]], 10, M.forged_steel, 16);
  for (const sg of [-1, 1]) rod(m, roundPath([[0, 1.43, sg * 0.003], [0, 1.47, sg * 0.05], [0, 1.515, sg * 0.15], [0, RAKE_Y, sg * 0.16]], 0.03, 8, 0.012), 0.0035, 0.0065, M.forged_steel, 10, 3);
  rod(m, [[0, RAKE_Y, -0.192], [0, RAKE_Y, -0.1], [0, RAKE_Y, 0], [0, RAKE_Y, 0.1], [0, RAKE_Y, 0.192]], 0.0075, 0.0075, M.forged_steel, 10, 4);
  for (let i = 0; i < RAKE_TINES; i++) {
    const z = (i - (RAKE_TINES - 1) / 2) * RAKE_PITCH, pts = [];
    for (let j = 0; j <= 8; j++) { const w = j / 8; pts.push([0.075 * w, RAKE_Y + 0.006 * Math.sin(Math.PI * w * 0.8), z]); }
    const T = pathRings(pts, (q) => 0.0036 - 0.0024 * q);
    T.push({ ...T[8], c: [0.079, RAKE_Y + 0.006 * Math.sin(Math.PI * 0.8), z], a: 0, b: 0 });
    loft(m, T, 8, M.forged_steel);
    capRing(m, T[0], 8, M.forged_steel, T[1].c);
  }
  return m;
}

// Hand tamper: a hickory handle in a steel socket welded to an 8 x 8 in plate; y runs down the
// handle to the plate's face.
const TAMP_Y = 1.112;
function tamper() {
  const m = newMesh();
  const R = stationRings([[0, 0.0155, 0.0155], [0.02, 0.0165, 0.0165], [0.98, 0.0165, 0.0165]], 24);
  loft(m, [...dome(R[0], [0, -1, 0], 0.006).reverse(), ...R], 16, M.hickory);
  capRing(m, R[R.length - 1], 16, M.end_grain, R[R.length - 2].c);
  turned(m, [[0.94, 0.0195, 0.0195], [1.05, 0.0185, 0.0185], [1.09, 0.03, 0.03], [1.102, 0.04, 0.04]], 12, M.forged_steel, 16);
  const sq = (y) => ({ c: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: 0.1016, b: 0.1016, e: 10 });
  const P = [sq(1.1), sq(1.106), sq(TAMP_Y)];
  loft(m, P, 40, M.forged_steel);
  capRing(m, P[0], 40, M.forged_steel, [0, 1.106, 0]);
  capRing(m, P[2], 40, M.forged_steel, [0, 1.106, 0]);
  return m;
}

// Sledgehammer, 8 lb: a 36 in hickory handle and a double-faced head, 165 mm face to face and
// 64 mm square with rounded corners, its faces chamfered and ground bright; +x one face.
const SLEDGE_Y = 0.86, SLEDGE_L = 0.0825, SLEDGE_H = 0.032;
function sledge() {
  const m = newMesh();
  const R = stationRings([[0, 0.016, 0.012], [0.02, 0.0185, 0.0135], [0.07, 0.0172, 0.0122], [0.55, 0.0165, 0.0118], [0.8, 0.018, 0.013],
    [SLEDGE_Y + SLEDGE_H - 0.004, 0.0195, 0.014]], 40, 2.4);
  loft(m, [...dome(R[0], [0, -1, 0], 0.005).reverse(), ...R], SEG, M.hickory);
  capRing(m, R[R.length - 1], SEG, M.end_grain, R[R.length - 2].c);
  const X = [0, 1, 0], Z = [0, 0, 1], sq = (x, h, e = 3.2) => ({ c: [x, SLEDGE_Y, 0], X, Y: Z, a: h, b: h, e });
  const H = [sq(-SLEDGE_L, 0.025), sq(-SLEDGE_L + 0.006, SLEDGE_H, 3.2), sq(SLEDGE_L - 0.006, SLEDGE_H, 3.2), sq(SLEDGE_L, 0.025)];
  loft(m, H, 28, (i) => (i === 1 ? M.forged_steel : M.forged_steel));
  capRing(m, H[0], 28, M.bright_steel, [0, SLEDGE_Y, 0]);
  capRing(m, H[3], 28, M.bright_steel, [0, SLEDGE_Y, 0]);
  return m;
}

// Rip saw, 26 in: a taper-ground blade 150 mm deep at the heel and 60 at the toe, 1 mm thick, its
// teeth (5 to the inch) along x = 0 working toward +x; a closed walnut handle behind the heel whose
// grip runs from the teeth side up and back. The frame's origin is under the handle; y runs along
// the blade to the toe.
const SAW_HEEL = 0.14, SAW_TOE = 0.8, SAW_P = 0.0025;
const SAW_GRIP = { p1: [-0.03, 0.06], d: [-0.94, -0.34] };
function saw() {
  const m = newMesh(), rings = [];
  const n = Math.round((SAW_TOE - SAW_HEEL) / SAW_P);
  for (let k = 0; k <= n; k++) {
    const y = SAW_HEEL + k * SAW_P, xs = -(0.15 - 0.09 * (y - SAW_HEEL) / (SAW_TOE - SAW_HEEL)), xt = k % 2 ? -0.004 : 0;
    rings.push({ c: [(xt + xs) / 2, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: (xt - xs) / 2, b: 0.0005, e: 10 });
  }
  loft(m, rings, 8, M.polished_steel);
  capRing(m, rings[0], 8, M.polished_steel, [rings[0].c[0], SAW_HEEL + 0.01, 0]);
  capRing(m, rings[n], 8, M.polished_steel, [rings[n].c[0], SAW_TOE - 0.01, 0]);
  // the handle: cheeks over the heel, the grip, the bar below it and the horn above it
  const ch = [0.11, 0.125, 0.15, 0.165].map((y, i) => ({ c: [-0.0875, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: i % 3 ? 0.0675 : 0.06, b: i % 3 ? 0.012 : 0.009, e: 5 }));
  loft(m, ch, 24, M.walnut);
  capRing(m, ch[0], 24, M.walnut, ch[1].c);
  capRing(m, ch[3], 24, M.walnut, ch[2].c);
  const [g1x, g1y] = SAW_GRIP.p1, [dx, dy] = SAW_GRIP.d, g2 = [g1x + 0.1 * dx, g1y + 0.1 * dy];
  rod(m, [[g1x - 0.012 * dx, g1y - 0.012 * dy, 0], ...[0, 0.25, 0.5, 0.75, 1].map((w) => [g1x + 0.1 * w * dx, g1y + 0.1 * w * dy, 0]), [g2[0] + 0.012 * dx, g2[1] + 0.012 * dy, 0]],
    0.0135, 0.0135, M.walnut, 16);
  rod(m, roundPath([[g1x, g1y, 0], [-0.022, 0.085, 0], [-0.02, 0.115, 0]], 0.01), 0.011, 0.011, M.walnut, 12);
  rod(m, roundPath([[g2[0], g2[1], 0], [-0.152, 0.022, 0], [-0.17, 0.06, 0], [-0.16, 0.115, 0]], 0.012), 0.012, 0.012, M.walnut, 12);
  return m;
}

// Jack plane, No. 5: a 14 in cast iron body with a flat sole (x = 0) and cheeks rising to the
// middle, a 2 in iron bedded at 45 degrees with its edge at the mouth, a lever cap, a rosewood tote
// at the heel leaning back and a turned knob at the toe. The sole is the working face (+x into the
// wood); y runs from the heel to the toe, the way the plane is pushed.
const PLANE_L = 0.356, PLANE_MOUTH = 0.17, PLANE_TOTE = { y: 0.04, x: -0.085, d: [-0.94, -0.34] }, PLANE_KNOB = { y: 0.3, x: -0.08 };
function plane() {
  const m = newMesh(), body = [];
  for (let k = 0; k <= 14; k++) {
    const y = (PLANE_L * k) / 14, w = Math.sin((Math.PI * y) / PLANE_L), h = 0.03 + 0.018 * Math.min(1, w * 1.6);
    body.push({ c: [-h / 2, y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: h / 2, b: 0.03 - 0.002 * (1 - w), e: 8 });
  }
  loft(m, body, 24, M.forged_steel);
  capRing(m, body[0], 24, M.forged_steel, body[1].c);
  capRing(m, body[14], 24, M.forged_steel, body[13].c);
  // the iron and the lever cap over it, up and back from the mouth at 45 degrees
  const up = v3.norm([-1, -1, 0]), nrm = v3.norm([-1, 1, 0]);
  const strip = (s0, s1, t, w, off, mat) => {
    const R = [0, 1, 2, 3].map((i) => { const s = s0 + ((s1 - s0) * i) / 3; return { c: [up[0] * s + nrm[0] * off, PLANE_MOUTH + up[1] * s + nrm[1] * off, 0], X: nrm, Y: [0, 0, 1], a: t, b: w, e: 10 }; });
    loft(m, R, 12, mat); capRing(m, R[0], 12, mat, R[1].c); capRing(m, R[3], 12, mat, R[2].c);
  };
  strip(0, 0.14, 0.0013, 0.025, 0, M.bright_steel);
  strip(0.03, 0.12, 0.0025, 0.0235, 0.0038, M.polished_steel);
  // the tote, leaning back from the heel, and the knob
  const [tx, ty] = [PLANE_TOTE.x, PLANE_TOTE.y], [dx, dy] = PLANE_TOTE.d;
  rod(m, [-0.06, -0.035, -0.01, 0.015, 0.04, 0.065].map((s) => [tx + s * dx, ty + s * dy, 0]), 0.0135, 0.0135, M.walnut, 16);
  const kr = (x, r) => ({ c: [x, PLANE_KNOB.y, 0], X: [0, 1, 0], Y: [0, 0, 1], a: r, b: r });
  const K = [kr(-0.045, 0.018), kr(-0.055, 0.0235), kr(-0.07, 0.025), kr(-0.09, 0.025), kr(-0.104, 0.022), kr(-0.11, 0.014)];
  loft(m, K, 20, M.walnut);
  capRing(m, K[0], 20, M.walnut, K[1].c);
  capRing(m, K[5], 20, M.walnut, K[4].c);
  return m;
}

const BUILDERS = { axe, pick, hammer, knife, spear, puck, brace, tiller, rake, tamper, sledge, saw, plane };
export const TOOL_NAMES = Object.freeze(Object.keys(BUILDERS));

/* ============================== INFO ============================== */

// grips: name -> { y, a, b } (on the handle axis at height y; a, b the handle's half-sizes along
// x and z there), with at: [x, z] for a grip off the main axis and axis: [x, y, z] for one whose
// handle runs another way (then a is its half-size along y made square to the axis, b along the
// third direction: z for an axis in the x-y plane). strike: { p, dir } in the
// tool frame. mass in kg. down: the tool is used with its y pointing down (the head, or the T
// handle, at the top: the brace, the tiller, the tamper). flat: it is used lying on its +x face
// (the plane on its sole).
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
  brace: {
    title: 'Brace and bit', length: 0.598, mass: 1.5, down: true,
    grips: { head: { y: 0.02, a: 0.033, b: 0.033 }, crank: { y: 0.185, a: 0.015, b: 0.015, at: [SWEEP, 0] } },
    strike: { p: [0, 0.598, 0], dir: [0, 1, 0] },
    turn: { centre: [0, 0], sweep: SWEEP },
    sources: ['Stanley and Millers Falls braces: an 8-12 in sweep (10 in usual), about 14 in from head to chuck (assumed: 10 in, the head and crank sleeve in walnut)',
      'Irwin solid-centre auger bits: 3/4 in, 7 1/2 in long, a lead screw that pulls the bit in'],
  },
  tiller: {
    title: 'Twist tiller', length: 1.026, mass: 2.6, down: true,
    grips: { left: { y: 0.012, a: 0.016, b: 0.016, at: [-0.13, 0], axis: [1, 0, 0] }, right: { y: 0.012, a: 0.016, b: 0.016, at: [0.13, 0], axis: [1, 0, 0] } },
    strike: { p: null, dir: [0, 1, 0] },
    sources: ['Garden Weasel Garden Claw and Yard Butler twist tillers: about 38-40 in tall, a 15-16 in T handle with foam grips, four curved tines about 7 in across (assumed: 1.03 m, 0.4 m handle)'],
  },
  rake: {
    title: 'Bow rake', length: 1.556, mass: 1.9,
    grips: { rear: { y: 0.12, a: 0.0145, b: 0.0145 }, front: { y: 0.6, a: 0.0145, b: 0.0145 } },
    strike: { p: null, dir: [0, -1, 0] },
    sources: ['True Temper and Ames bow rakes: 14-16 tines on a 14-16 in head, 3 in tines, a 54-60 in handle, about 66 in overall (assumed: 16 tines, 0.39 m head, 1.56 m overall)'],
  },
  sledge: {
    title: 'Sledgehammer, 8 lb', length: SLEDGE_Y + SLEDGE_H, mass: 4.6,
    grips: { butt: { y: 0.07, a: 0.0172, b: 0.0122 }, slide: { y: 0.55, a: 0.0165, b: 0.0118 } },
    strike: { p: [SLEDGE_L, SLEDGE_Y, 0], dir: [1, 0, 0] },
    sources: ['Estwing, Fiskars and Truper 8 lb sledgehammers: 32-36 in hickory or fibreglass handles, about 10-11 lb overall, double faces about 2 1/2 in square (assumed: 36 in hickory, 165 mm head)'],
  },
  saw: {
    title: 'Rip saw, 26 in', length: SAW_TOE, mass: 0.75,
    grips: { grip: { y: SAW_GRIP.p1[1] + 0.05 * SAW_GRIP.d[1], a: 0.0135, b: 0.0135, at: [SAW_GRIP.p1[0] + 0.05 * SAW_GRIP.d[0], 0], axis: [...SAW_GRIP.d, 0] } },
    strike: { p: [0, 0.47, 0], dir: [1, 0, 0] },
    sources: ['Disston D-8 and Bahco rip saws: a 26 in taper-ground blade, 5 1/2 points to the inch for ripping, a closed wooden handle; held with the forearm in line with the blade, ripping at about 60 degrees to the board'],
  },
  plane: {
    title: 'Jack plane, No. 5', length: PLANE_L, mass: 2.6, flat: true,
    grips: {
      tote: { y: PLANE_TOTE.y + 0.0125 * PLANE_TOTE.d[1], a: 0.0135, b: 0.0135, at: [PLANE_TOTE.x + 0.0125 * PLANE_TOTE.d[0], 0], axis: [...PLANE_TOTE.d, 0] },
      knob: { y: PLANE_KNOB.y, a: 0.025, b: 0.025, at: [PLANE_KNOB.x, 0], axis: [-1, 0, 0] },
    },
    strike: { p: [0, PLANE_MOUTH, 0], dir: [0, 1, 0] },
    sources: ['Stanley and WoodRiver No. 5 jack planes: 14 in long, a 2 in iron bedded at 45 degrees, about 5-6 lb, a rear tote and a front knob'],
  },
  tamper: {
    title: 'Hand tamper', length: TAMP_Y, mass: 4.5, down: true,
    grips: { top: { y: 0.08, a: 0.0165, b: 0.0165 }, low: { y: 0.32, a: 0.0165, b: 0.0165 } },
    strike: { p: [0, TAMP_Y, 0], dir: [0, 1, 0] },
    sources: ['Bully Tools and Truper hand tampers: an 8 x 8 in (or 10 x 10 in) plate, a 42-48 in handle, 8-10 lb (assumed: 8 x 8 in, 1.11 m, 4.5 kg)'],
  },
};
// the tiller's working point: the first tine's tip; the rake's: the middle tine's tip
{
  const tm = tiller(), rm = rake(), far = (mm, f) => { let b = null, bv = -Infinity; for (let i = 0; i < mm.pos.length; i += 3) { const v = f(mm.pos[i], mm.pos[i + 1], mm.pos[i + 2]); if (v > bv) { bv = v; b = [mm.pos[i], mm.pos[i + 1], mm.pos[i + 2]]; } } return b; };
  const r4 = (p) => p.map((v) => Math.round(v * 1e4) / 1e4);
  INFO.tiller.strike.p = r4(far(tm, (x, y) => y));
  const zm = (RAKE_TINES / 2 - (RAKE_TINES - 1) / 2) * RAKE_PITCH;
  INFO.rake.strike.p = r4(far(rm, (x, y, z) => x - 10 * Math.abs(z - zm)));
}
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
