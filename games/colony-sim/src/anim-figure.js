/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/figure.mjs at commit c7544a0 (the zmh-anim kit, skill zmh-anim:humanoid-appearance).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// figure.mjs - what a humanoid looks like, shared by every appearance technique.
//
// A LOOK is plain data: build (proportions), colours, hair, and garments as slots
// (top, over, bottom, shoes, hat, belt). Each technique (body-capsules, body-shapes,
// body-skinned) turns the same pose + look into its own geometry, so one look can be
// compared across techniques. Poses are the 22-point arrays rig.mjs's buildPose returns.
//
// Also here: the material table every technique colours by, the body frames (local
// axes of the hips, chest and head) read off a pose, and the showcase poses the
// library previews and the viewer play (stand, walk in place, crouch, sit), each a
// seamless loop.
//
// Deterministic: no randomness, no clock. MIT License, Copyright (c) 2026 Zack Helms.

import { buildPose, vec } from './anim-rig.js';

/* ============================== MATERIALS ============================== */

// Material ids. Every primitive or vertex a technique emits carries one of these.
export const MATERIALS = Object.freeze(['skin', 'hair', 'eye', 'top', 'over', 'bottom', 'shoes', 'hat', 'belt', 'lip', 'sclera']);
export const MAT = Object.freeze(Object.fromEntries(MATERIALS.map((m, i) => [m, i])));

/* ============================== LOOKS ============================== */

// Defaults for every field. A look given to makeLook overrides any subset.
//  height   - the rig scale s (1 = about 1.79 m to the crown)
//  build    - proportions, each about 1 for average (bust and belly 0 = none)
//  hair     - 'bald' | 'crop' | 'short' | 'long' | 'pony' | 'bun'
//  beard    - 'none' | 'full'
//  top      - kind 'none' | 'shirt' | 'tunic'; sleeves 0 (sleeveless) .. 1 (to the wrist);
//             length 0 (waist) .. 1 (tunic hem at the knee)
//  over     - kind 'none' | 'vest'
//  bottom   - kind 'none' | 'trousers' | 'skirt'; length 0 (hip) .. 1 (ankle)
//  shoes    - 'bare' | 'shoes' | 'boots'
//  hat      - 'none' | 'brim' | 'cap' | 'beanie'
//  belt     - true | false
//  colors   - one '#rrggbb' per MATERIALS entry
export const LOOK_DEFAULTS = Object.freeze({
  height: 1,
  build: { shoulders: 1, hips: 1, waist: 1, bust: 0, belly: 0, muscle: 0.5, limbs: 1, head: 1 },
  hair: 'short',
  beard: 'none',
  top: { kind: 'shirt', sleeves: 0.5, length: 0 },
  over: { kind: 'none' },
  bottom: { kind: 'trousers', length: 1 },
  shoes: 'shoes',
  hat: 'none',
  belt: false,
  colors: {
    skin: '#c99a76', hair: '#3b2a1f', eye: '#1d1712', top: '#2f6f8f', over: '#5a4632',
    bottom: '#4a4237', shoes: '#3a2a1c', hat: '#6b5a3a', belt: '#2a1d12', lip: '#9c5e50', sclera: '#e9e2d6',
  },
});

// The preset looks the library and the viewer show. Colours and builds follow Colony
// Sim's four founders (games/colony-sim/src/data.js); garments are new.
export const LOOKS = Object.freeze({
  castaway: {
    height: 0.97, build: { shoulders: 0.94, hips: 1.08, waist: 0.9, bust: 0.7, muscle: 0.4 },
    hair: 'long',
    top: { kind: 'shirt', sleeves: 0.35, length: 0 }, bottom: { kind: 'trousers', length: 0.4 }, shoes: 'bare',
    colors: { skin: '#a8754f', hair: '#1c1612', top: '#d8c9a3', bottom: '#2c3e50' },
  },
  workwear: {
    height: 1.06, build: { shoulders: 1.12, hips: 1, waist: 1.08, belly: 0.4, muscle: 0.8 },
    hair: 'crop', beard: 'full',
    top: { kind: 'shirt', sleeves: 1, length: 0 }, over: { kind: 'vest' }, bottom: { kind: 'trousers', length: 1 },
    shoes: 'boots', belt: true,
    colors: { skin: '#7a4e2d', hair: '#151010', top: '#a0452d', over: '#4a3a28', bottom: '#3d4a5c', shoes: '#2b211a' },
  },
  tunic: {
    height: 1, build: { shoulders: 0.95, hips: 1.04, waist: 0.92, bust: 0.5, muscle: 0.5 },
    hair: 'bun',
    top: { kind: 'tunic', sleeves: 0.8, length: 0.75 }, bottom: { kind: 'trousers', length: 1 }, belt: true,
    colors: { skin: '#c99a76', hair: '#3b2a1f', top: '#2f6f8f', bottom: '#4a4237', shoes: '#3a2a1c', belt: '#5b3b22' },
  },
  ranger: {
    height: 0.96, build: { shoulders: 0.96, hips: 1.02, waist: 0.95, bust: 0.3, muscle: 0.6 },
    hair: 'pony', hat: 'brim',
    top: { kind: 'shirt', sleeves: 0.9, length: 0 }, bottom: { kind: 'trousers', length: 1 }, shoes: 'boots',
    colors: { skin: '#e0b48e', hair: '#a8642a', top: '#4f6b34', bottom: '#5b4a33', shoes: '#3d2e20', hat: '#6b5a3a' },
  },
});

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
function mergeLook(base, over) {
  const out = {};
  for (const k of Object.keys(base)) out[k] = isObj(base[k]) ? mergeLook(base[k], isObj(over && over[k]) ? over[k] : {}) : base[k];
  if (over) for (const k of Object.keys(over)) if (!isObj(base[k]) && over[k] !== undefined) out[k] = over[k];
  return out;
}

// A complete look: the defaults overlaid with `partial` (a LOOKS name or an object).
export function makeLook(partial) {
  const p = typeof partial === 'string' ? LOOKS[partial] : partial;
  if (typeof partial === 'string' && !p) throw new Error(`makeLook: unknown look "${partial}" (known: ${Object.keys(LOOKS).join(', ')})`);
  return mergeLook(LOOK_DEFAULTS, p || {});
}

const hexRGB = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// Display-encoded [r, g, b] in 0..1 per MATERIALS entry.
export function lookColors(look) {
  return MATERIALS.map((m) => hexRGB(look.colors[m]));
}

/* ============================== BODY FRAMES ============================== */

const { V, add, sub, mul, madd, dot, cross, norm } = vec;
const ortho = (a, ref) => norm(madd(a, ref, -dot(a, ref)));   // a with its component along unit ref removed

// Local axes read off a pose J (buildPose order). Each frame is { o, r, u, f }: origin,
// right, up and forward, orthonormal, right = cross(forward, up) as in buildPose.
//  hips  - at the pelvis, right along the hip line, up toward the spine
//  waist - at the spine, up toward the chest, right between the hip and shoulder lines
//  chest - at the chest, up toward the neck, right along the shoulder line
//  head  - at the head joint, up away from the neck, forward toward the nose
export function bodyFrames(J) {
  const frame = (o, up, right) => {
    const u = norm(up), r = ortho(right, u), f = cross(u, r);
    return { o, r, u, f };
  };
  const rh = norm(sub(J[17], J[13])), rs = norm(sub(J[9], J[5]));
  const hips = frame(J[0], sub(J[1], J[0]), rh);
  const waist = frame(J[1], sub(J[2], J[1]), add(rh, rs));
  const chest = frame(J[2], sub(J[3], J[2]), rs);
  const hu = norm(sub(J[4], J[3])), hf = ortho(sub(J[21], J[4]), hu);
  const head = { o: J[4], r: cross(hf, hu), u: hu, f: hf };
  return { hips, waist, chest, head };
}

// A point in a frame's local coordinates (x right, y up, z forward), times scale k.
export const atFrame = (F, x, y, z, k = 1) => add(F.o, add(add(mul(F.r, x * k), mul(F.u, y * k)), mul(F.f, z * k)));

/* ============================== SHOWCASE POSES ============================== */

// The showcase poses: name -> period (s). Every pose is a seamless loop of its period.
export const POSES = Object.freeze({ stand: 4, walk: 1.2, crouch: 4, sit: 4 });

// The buildPose parameter block for showcase pose `name` at time t, for scale s.
// The figure stands at the origin facing +x.
export function showcaseParams(name, t, s = 1) {
  const T = POSES[name];
  if (!T) throw new Error(`showcaseParams: unknown pose "${name}" (known: ${Object.keys(POSES).join(', ')})`);
  const ph = (2 * Math.PI * t) / T;
  const f = V(1, 0, 0), u = V(0, 1, 0);
  const base = { f, u, softIK: true, sagPoles: true };
  const ank = (x, y, z) => V(x * s, y * s, z * s);
  if (name === 'stand') {
    const b = Math.sin(ph);
    return { ...base, pelvis: V(0, 0.975 * s, 0.004 * s * Math.sin(ph * 0.5 + 0.3)), ankL: ank(0, 0.08, -0.11), ankR: ank(0.02, 0.08, 0.11),
      breath: 0.004 * s * b, headYaw: 0.12 * Math.sin(ph * 0.5), headPitch: 0.04 * b,
      armL: { sw: 0.04, reach: 0.52 * s, out: 0.075 * s }, armR: { sw: 0.02, reach: 0.52 * s, out: 0.075 * s } };
  }
  if (name === 'walk') {
    // walking in place on a treadmill: each foot's stance slides back, its swing lifts forward
    const foot = (p, side) => {
      const x = 0.21 * Math.sin(p), lift = Math.max(0, Math.cos(p));
      return ank(x, 0.08 + 0.075 * lift * lift, side * 0.1);
    };
    const pL = ph, pR = ph + Math.PI;
    const ankL = foot(pL, -1), ankR = foot(pR, 1);
    const toe = (a, p) => madd(a, norm(V(0.9, -0.45 + 0.35 * Math.max(0, Math.sin(p)) - 0.3 * Math.max(0, -Math.sin(p)), 0)), 0.15 * s);
    return { ...base, pelvis: V(0, (0.955 + 0.012 * Math.cos(2 * ph)) * s, 0.012 * s * Math.sin(ph)), ankL, ankR,
      toeL: toe(ankL, pL), toeR: toe(ankR, pR),
      lean: 0.05, twist: -0.1 * Math.sin(ph), roll: 0.04 * Math.sin(ph), breath: 0.002 * s * Math.sin(2 * ph),
      armL: { sw: -0.32 * Math.sin(pL), reach: 0.5 * s, out: 0.07 * s }, armR: { sw: -0.32 * Math.sin(pR), reach: 0.5 * s, out: 0.07 * s } };
  }
  if (name === 'crouch') {
    const b = Math.sin(ph);
    return { ...base, pelvis: V(-0.12 * s, (0.56 + 0.01 * b) * s, 0), ankL: ank(0.02, 0.08, -0.16), ankR: ank(0.1, 0.08, 0.15),
      kneePole: norm(V(1, 0.3, 0)), lean: 0.5, headPitch: -0.35, breath: 0.004 * s * b,
      gripL: ank(0.34, 0.42, -0.12), gripR: ank(0.38 + 0.03 * b, 0.4, 0.12), wL: 1, wR: 1 };
  }
  // sit: on a seat 0.47 m high (not drawn), hands on the thighs
  const b = Math.sin(ph);
  return { ...base, pelvis: V(-0.05 * s, 0.56 * s, 0), ankL: ank(0.4, 0.08, -0.12), ankR: ank(0.44, 0.08, 0.13),
    kneePole: norm(V(1, 1, 0)), lean: 0.08, headPitch: 0.05 * b, headYaw: 0.2 * Math.sin(ph * 0.5), breath: 0.004 * s * b,
    gripL: ank(0.3, 0.64, -0.13), gripR: ank(0.33, 0.64, 0.13), wL: 1, wR: 1 };
}

// The 22-point pose of showcase `name` at time t for a look (its height is the scale).
export function showcasePose(name, t, look) {
  const s = (look && look.height) || 1;
  return buildPose(s, showcaseParams(name, t, s));
}

// The rest pose the skinned technique binds its mesh in: standing, arms out from the
// sides and feet apart so no two limbs touch. Not a showcase pose.
export function restParams(s = 1) {
  return { f: V(1, 0, 0), u: V(0, 1, 0), softIK: true, sagPoles: true, pelvis: V(0, 0.975 * s, 0),
    ankL: V(0, 0.08 * s, -0.13 * s), ankR: V(0, 0.08 * s, 0.13 * s),
    armL: { sw: 0, reach: 0.52 * s, out: 0.2 * s }, armR: { sw: 0, reach: 0.52 * s, out: 0.2 * s } };
}
export function restPose(look) {
  const s = (look && look.height) || 1;
  return buildPose(s, restParams(s));
}
