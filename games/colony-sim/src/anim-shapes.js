/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/body-shapes.mjs at commit 5d604e4 (the zmh-anim kit, skill zmh-anim:humanoid-appearance).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// body-shapes.mjs - appearance technique A, "shapes": a humanoid as about a hundred
// shaped solids (ellipsoids and tapered capsules) placed on a pose every frame.
//
// Each body part gets a shape of its own rather than one capsule per bone: a cranium,
// face and jaw with a nose, ears, eyes, brows and lips; a ribcage, abdomen, pelvis and
// glutes; shoulders, a bust or pecs; muscle bellies on the upper arm, forearm, thigh and
// calf; mitten hands with a thumb; heeled feet. Garments are the same solids grown a few
// millimetres over the parts they cover, and their edges (belt, collar, hems) are rings
// of small capsules wrapped round the measured body. Hair and hats are their own solids.
//
// bodyShapes(J, look) -> primitive list (see prims.mjs). Draw it with shapesMesh() (or
// tessellate()) for any triangle renderer, or as instanced primitives. Pure function of
// the pose and look.
//
// shapesMesh(J, look, opts) -> { pos, nrm, mat, bone, idx }: the shapes tessellated with
// smooth shading across overlaps (SHAPES_DEFAULTS: 16 x 10 per shape, smooth 0.01 m), so
// a shirt over a chest, or a face on a head, reads as one surface rather than a cluster.
//
// MIT License, Copyright (c) 2026 Zack Helms.

import { vec } from './anim-rig.js';
import { MAT, bodyFrames, atFrame } from './anim-figure.js';
import { BONE, FINGER_BONES, cap, cone, ell, inflate, surfaceAlong, tessellate } from './anim-prims.js';

const { V, add, sub, mul, madd, dot, cross, norm, lerpV } = vec;
const bsOrtho = (a, ref) => norm(madd(a, ref, -dot(a, ref)));

// A limb frame at point o: up from dist toward prox, right from sideRef.
function limbFrame(o, prox, dist, sideRef) {
  const u = norm(sub(prox, dist)), r = bsOrtho(sideRef, u);
  return { o, r, u, f: cross(u, r) };
}

// The fingers as [f offset across the knuckles, length, radius] at scale 1, index first.
export const FINGERS = Object.freeze([[0.021, 0.072, 0.0088], [0.007, 0.08, 0.009], [-0.007, 0.075, 0.0086], [-0.02, 0.06, 0.0078]].map((r) => Object.freeze(r)));

// The hand frame of one arm: the forearm's own (the hand continues it, palm toward the body)
// or, when buildPose was given a hand (J.hands), that one: thumb side Hn.f, fingers -Hn.u.
export function handFrameOf(J, side, sideRef) {
  const [wr, ha] = side < 0 ? [J[7], J[8]] : [J[11], J[12]];
  const h = J.hands && (side < 0 ? J.hands.L : J.hands.R);
  if (!h) return limbFrame(wr, wr, ha, sideRef);
  const u = mul(h.dir, -1);
  return { o: wr, r: cross(h.thumb, u), u, f: h.thumb };
}

// Where a hand's fingers and thumb are: { fingers: [{ kn, mid, tip, r }], thumb: [base, th1, th2] }
// for the hand of side sg (-1 left, +1 right) with frame Hn between wrist wr and hand point ha,
// at scale k, closed by h (J.hands' entry: curl 0..1 round a handle of radius h.grip) or open
// (h null, the rest hand). Each finger is a knuckle-to-middle and a middle-to-tip segment; a
// closed finger wraps a circle of radius grip + its own radius whose near side touches its knuckle,
// each segment a chord of it. The thumb's last segment turns to cross the far side of the handle.
// Shared with body-skinned.mjs, whose finger bones turn the rest hand into this one.
export function handPoints(wr, ha, Hn, sg, k, h) {
  const dn = mul(Hn.u, -1), med = mul(Hn.r, -sg);
  const at = (t, f, m) => madd(madd(lerpV(wr, ha, t), Hn.f, f * k), med, m * k);
  const fingers = FINGERS.map(([f, len, r]) => {
    const kn = at(1.04, f, 0.002);
    if (!h) {
      const mid = madd(madd(kn, dn, 0.55 * len * k), med, 0.1 * len * k);
      return { kn, mid, tip: madd(madd(mid, dn, 0.4 * len * k), med, 0.3 * len * k), r };
    }
    const [a1, a2] = fingerAngles(len, r, h.grip / k, h.curl);
    const L1 = Math.hypot(0.55, 0.1) * len * k, L2 = 0.5 * len * k;
    const d = (a) => madd(mul(dn, Math.cos(a)), med, Math.sin(a));
    const mid = madd(kn, d(a1), L1);
    return { kn, mid, tip: madd(mid, d(a2), L2), r };
  });
  const base = at(0.4, 0.026, 0.008), th1 = at(0.62, 0.034, 0.012), rest2 = at(1.12, 0.044, 0.02);
  let th2 = rest2;
  if (h && h.curl > 0) {
    const Lt = Math.hypot(rest2.x - th1.x, rest2.y - th1.y, rest2.z - th1.z), g = h.grip + FINGERS[0][2] * k;
    // across the far side of the handle, over the index and middle fingers
    const T = madd(madd(at(1.04, 0.012, 0.002), med, g + h.grip * 0.9 + 0.004 * k), dn, -0.45 * h.grip);
    const dr = norm(sub(rest2, th1)), dg = norm(sub(T, th1));
    th2 = madd(th1, norm(lerpV(dr, dg, h.curl)), Lt);
  }
  return { fingers, thumb: [base, th1, th2] };
}

// A finger's two segment angles (radians from the finger line toward the palm side), open
// (curl 0, the rest hand) to wrapped round a handle of radius grip (curl 1). Scale 1 lengths.
export function fingerAngles(len, r, grip, curl) {
  const o1 = Math.atan2(0.1, 0.55), o2 = Math.atan2(0.3, 0.4);
  const R = grip + r, L1 = Math.hypot(0.55, 0.1) * len, L2 = 0.5 * len;
  const p1 = 2 * Math.asin(Math.min(1, L1 / (2 * R))), p2 = 2 * Math.asin(Math.min(1, L2 / (2 * R)));
  const g1 = p1 / 2, g2 = p1 + p2 / 2;
  return [o1 + (g1 - o1) * curl, o2 + (g2 - o2) * curl];
}

// A ring of capsules round a body: n points on the surface of `body` (the trunk) in the plane
// through o spanned by F.r and F.f, pushed out by `out`, joined by capsules of radius rad.
function ring(body, o, F, out, rad, m, bone, layer, n = 14) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n, d = norm(add(mul(F.r, Math.cos(a)), mul(F.f, Math.sin(a))));
    pts.push(madd(o, d, surfaceAlong(body, o, d) + out));
  }
  const res = [];
  for (let i = 0; i < n; i++) res.push(cap(pts[i], pts[(i + 1) % n], rad, rad, m, bone, { layer }));
  return res;
}

// The covered part [0, cover] of a limb running a -> b -> c (0 = a, 0.5 = b, 1 = c), as a
// loose sleeve: tapered capsules of radius rA, rB, rC (body radius plus ease).
function sleeve(a, b, c, rA, rB, rC, cover, m, boneAB, boneBC, layer, hem = false) {
  const out = [], o = { layer, hem };
  if (cover <= 0) return out;
  const q1 = Math.min(1, cover / 0.5);
  const F0 = { r: { x: 1, y: 0, z: 0 }, u: { x: 0, y: 1, z: 0 }, f: { x: 0, y: 0, z: 1 } };
  out.push(ell(a, F0, rA, rA, rA, m, boneAB, o));   // a round top where the garment starts
  out.push(cone(a, lerpV(a, b, q1), rA, rA + (rB - rA) * q1, m, boneAB, o));
  if (cover > 0.5) {
    const q2 = Math.min(1, (cover - 0.5) / 0.5);
    out.push(cone(b, lerpV(b, c, q2), rB, rB + (rC - rB) * q2, m, boneBC, o));
  }
  return out;
}

// The skull's three skin shapes in head frame Hd (scale hk).
function headSkin(Hd, hk) {
  return [
    ell(atFrame(Hd, 0, 0.012, -0.012, hk), Hd, 0.077 * hk, 0.098 * hk, 0.094 * hk, MAT.skin, BONE.head),   // cranium
    ell(atFrame(Hd, 0, -0.04, 0.022, hk), Hd, 0.063 * hk, 0.062 * hk, 0.066 * hk, MAT.skin, BONE.head),    // face
    ell(atFrame(Hd, 0, -0.078, 0.045, hk), Hd, 0.034 * hk, 0.028 * hk, 0.034 * hk, MAT.skin, BONE.head),   // chin
  ];
}

// The hair's shapes in head frame Hd (scale hk) for a hair style other than 'bald'.
function hairShapes(Hd, hk, hair) {
  const HG = { g: 'hair' }, out = [], S = MAT;
  const g = hair === 'crop' ? 0.009 : 0.013;
  out.push(ell(atFrame(Hd, 0, 0.036, -0.032, hk), Hd, (0.078 + g) * hk, (0.094 + g) * hk, (0.094 + g) * hk, S.hair, BONE.head, HG));
  if (hair === 'long') {
    out.push(ell(atFrame(Hd, 0, -0.06, -0.062, hk), Hd, 0.088 * hk, 0.13 * hk, 0.055 * hk, S.hair, BONE.head, HG));
    for (const sg of [-1, 1]) out.push(cap(atFrame(Hd, sg * 0.07, 0.02, -0.01, hk), atFrame(Hd, sg * 0.072, -0.16, -0.04, hk), 0.024 * hk, 0.03 * hk, S.hair, BONE.head, HG));
  } else if (hair === 'pony') {
    out.push(ell(atFrame(Hd, 0, 0.02, -0.105, hk), Hd, 0.024 * hk, 0.024 * hk, 0.02 * hk, S.hair, BONE.head, HG));
    out.push(cap(atFrame(Hd, 0, 0.015, -0.115, hk), atFrame(Hd, 0, -0.18, -0.14, hk), 0.028 * hk, 0.016 * hk, S.hair, BONE.head, HG));
  } else if (hair === 'bun') {
    out.push(ell(atFrame(Hd, 0, 0.075, -0.098, hk), Hd, 0.045 * hk, 0.042 * hk, 0.042 * hk, S.hair, BONE.head, HG));
  }
  return out;
}

// The technique's version: 1 since 2026-12-04 (the first milestone). Bump it whenever a
// change alters what a look produces, and say what changed in the humanoid-appearance plan.
export const SHAPES_VERSION = 1;

export const SHAPES_DEFAULTS = Object.freeze({ seg: 16, ring: 10, smooth: 0.01, edge: 0.02 });

export function shapesMesh(J, look, opts) {
  const o = { ...SHAPES_DEFAULTS, ...opts };
  return tessellate(bodyShapes(J, look), o.seg, o.ring, { smooth: o.smooth, edge: o.edge });
}

export function bodyShapes(J, look) {
  const s = look.height || 1, B = look.build, k = s;
  const mus = 0.9 + 0.25 * B.muscle, hs = B.head;
  const { hips: H, waist: W, chest: C, head: Hd } = bodyFrames(J);
  const [pel, spine, chest, neck, head, shL, elL, wrL, haL, shR, elR, wrR, haR, hipL, knL, anL, toeL, hipR, knR, anR, toeR] = J;
  const S = MAT, out = [];
  const P = (p) => { out.push(p); return p; };

  /* ---- trunk ---- */
  const pelvis = P(ell(atFrame(H, 0, -0.012, -0.004, k), H, 0.152 * B.hips * k, 0.13 * k, 0.105 * k, S.skin, BONE.hips));
  const glutes = [-1, 1].map((sg) => P(ell(atFrame(H, sg * 0.064 * B.hips, -0.06, -0.045, k), H, 0.07 * B.hips * k, 0.082 * k, 0.064 * k, S.skin, BONE.hips)));
  const abdomen = P(ell(atFrame(W, 0, -0.02, 0.004 + 0.02 * B.belly, k), W, (0.128 * B.waist + 0.016 * B.belly) * k, 0.16 * k, (0.09 + 0.045 * B.belly) * k, S.skin, BONE.waist));
  const ribcage = P(ell(atFrame(C, 0, -0.1, 0, k), C, 0.142 * B.shoulders * k, 0.17 * k, 0.104 * k, S.skin, BONE.chest));
  const yoke = P(cap(atFrame(C, -0.13 * B.shoulders, -0.01, -0.012, k), atFrame(C, 0.13 * B.shoulders, -0.01, -0.012, k), 0.062 * k, 0.062 * k, S.skin, BONE.chest));
  const traps = [[shL, -1], [shR, 1]].map(([sh, sg]) => P(cap(atFrame(C, sg * 0.045, 0.065, -0.018, k), sh, 0.045 * k, 0.05 * mus * k, S.skin, BONE.chest)));
  const delts = [shL, shR].map((sh) => P(ell(madd(sh, C.u, -0.01 * k), C, 0.056 * mus * k, 0.06 * mus * k, 0.056 * mus * k, S.skin, BONE.chest)));
  const front = B.bust > 0
    ? [-1, 1].map((sg) => P(ell(atFrame(C, sg * 0.064, -0.115, 0.062 + 0.01 * B.bust, k), C, (0.058 + 0.012 * B.bust) * k, (0.052 + 0.01 * B.bust) * k, (0.035 + 0.022 * B.bust) * k, S.skin, BONE.chest)))
    : [-1, 1].map((sg) => P(ell(atFrame(C, sg * 0.062, -0.078, 0.066 + 0.008 * B.muscle, k), C, 0.07 * k, 0.05 * k, 0.03 * k, S.skin, BONE.chest)));
  const neckP = P(cap(atFrame(C, 0, 0.04, -0.012, k), madd(head, Hd.u, -0.055 * k), 0.052 * k, 0.047 * k, S.skin, BONE.neck));

  /* ---- head ---- */
  const hk = hs * k;
  out.push(...headSkin(Hd, hk));   // cranium, face, chin
  P(cap(atFrame(Hd, 0, 0, 0.082, hk), atFrame(Hd, 0, -0.03, 0.097, hk), 0.011 * hk, 0.015 * hk, S.skin, BONE.head));    // nose
  for (const sg of [-1, 1]) {
    P(ell(atFrame(Hd, sg * 0.078, -0.008, -0.004, hk), Hd, 0.012 * hk, 0.028 * hk, 0.018 * hk, S.skin, BONE.head));    // ear
    // an eye: a white, an iris (the look's eye colour) and an upper lid that makes it almond
    P(ell(atFrame(Hd, sg * 0.03, 0.006, 0.07, hk), Hd, 0.0135 * hk, 0.0085 * hk, 0.009 * hk, S.sclera, BONE.head, { g: 'detail' }));
    P(ell(atFrame(Hd, sg * 0.029, 0.0068, 0.0772, hk), Hd, 0.0066 * hk, 0.0066 * hk, 0.0034 * hk, S.eye, BONE.head, { g: 'detail' }));
    P(ell(atFrame(Hd, sg * 0.03, 0.0142, 0.0708, hk), Hd, 0.0152 * hk, 0.0056 * hk, 0.0098 * hk, S.skin, BONE.head, { g: 'detail' }));
    P(cap(atFrame(Hd, sg * 0.013, 0.027, 0.082, hk), atFrame(Hd, sg * 0.05, 0.025, 0.071, hk), 0.0055 * hk, 0.004 * hk, S.hair, BONE.head, { g: 'detail' }));
  }
  if (look.beard === 'none') P(cap(atFrame(Hd, -0.017, -0.054, 0.0815, hk), atFrame(Hd, 0.017, -0.054, 0.0815, hk), 0.0056 * hk, 0.0056 * hk, S.lip, BONE.head, { g: 'detail' }));

  /* ---- arms ---- */
  const limbs = [];
  for (const [sh, el, wr, ha, sg, bu, bf, bh] of [[shL, elL, wrL, haL, -1, BONE.upperArmL, BONE.forearmL, BONE.handL], [shR, elR, wrR, haR, 1, BONE.upperArmR, BONE.forearmR, BONE.handR]]) {
    const U = limbFrame(sh, sh, el, C.r), Fa = limbFrame(el, el, wr, C.r), Hn = handFrameOf(J, sg, C.r);
    const upper = P(cap(sh, el, 0.047 * mus * k, 0.037 * k, S.skin, bu));
    const bicep = P(ell(madd(lerpV(sh, el, 0.45), U.f, 0.006 * k), U, 0.043 * mus * k, 0.11 * k, 0.047 * mus * k, S.skin, bu));
    const elbow = P(ell(el, Fa, 0.034 * k, 0.034 * k, 0.034 * k, S.skin, bf));
    const fore = P(cap(el, wr, 0.039 * k, 0.026 * k, S.skin, bf));
    const foreM = P(ell(lerpV(el, wr, 0.3), Fa, 0.04 * mus * k, 0.085 * k, 0.04 * mus * k, S.skin, bf));
    // the hand: a palm, four two-jointed fingers curling a little toward the palm (which
    // faces the body, -sg along Hn.r), and a thumb on a fleshy base, index side forward;
    // closed round a handle when the pose says so (J.hands, handPoints)
    const med = mul(Hn.r, -sg);
    const at = (t, f, m) => madd(madd(lerpV(wr, ha, t), Hn.f, f * k), med, m * k);
    const DG = { g: 'detail' };   // finer than a skin grid can hold: drawn as they are, rigid on the hand
    const hp = handPoints(wr, ha, Hn, sg, k, J.hands ? (sg < 0 ? J.hands.L : J.hands.R) : null);
    const fb = sg < 0 ? FINGER_BONES.L : FINGER_BONES.R;
    P(ell(lerpV(wr, ha, 0.55), Hn, 0.017 * k, 0.05 * k, 0.039 * k, S.skin, bh));                          // palm
    hp.fingers.forEach(({ kn, mid, tip, r }, i) => {
      P(cap(kn, mid, r * k, 0.92 * r * k, S.skin, fb[i][0], DG));
      P(cap(mid, tip, 0.92 * r * k, 0.8 * r * k, S.skin, fb[i][1], DG));
    });
    P(ell(at(0.38, 0.02, 0.006), Hn, 0.014 * k, 0.026 * k, 0.016 * k, S.skin, bh));                         // thumb base
    const [thb, th1, th2] = hp.thumb;
    P(cap(thb, th1, 0.0115 * k, 0.0105 * k, S.skin, bh));
    P(cap(th1, th2, 0.0105 * k, 0.0085 * k, S.skin, fb[4], DG));                                              // thumb
    limbs.push({ sh, el, wr, bu, bf, parts: [upper, bicep, elbow, fore, foreM], U });
  }

  /* ---- legs ---- */
  const legs = [];
  const tw = 0.9 + 0.15 * B.hips;
  for (const [hp, kn, an, to, bt, bs, bft] of [[hipL, knL, anL, toeL, BONE.thighL, BONE.shinL, BONE.footL], [hipR, knR, anR, toeR, BONE.thighR, BONE.shinR, BONE.footR]]) {
    const T = limbFrame(hp, hp, kn, H.r), Sh = limbFrame(kn, kn, an, H.r);
    const thigh = P(cap(hp, kn, 0.078 * tw * k, 0.05 * k, S.skin, bt));
    const quad = P(ell(madd(lerpV(hp, kn, 0.42), T.f, 0.012 * k), T, 0.068 * tw * mus * k, 0.2 * k, 0.07 * mus * k, S.skin, bt));
    const knee = P(ell(kn, Sh, 0.047 * k, 0.047 * k, 0.047 * k, S.skin, bs));
    const shin = P(cap(kn, an, 0.045 * k, 0.032 * k, S.skin, bs));
    const calf = P(ell(madd(lerpV(kn, an, 0.3), Sh.f, -0.016 * k), Sh, 0.046 * mus * k, 0.12 * k, 0.049 * mus * k, S.skin, bs));
    const ankle = P(ell(an, Sh, 0.033 * k, 0.033 * k, 0.033 * k, S.skin, bft));
    // the foot: heel to toe tip, along the sole
    const aa = norm(sub(to, an)), ra = bsOrtho(H.r, aa), ua = cross(ra, aa);
    const sole = norm(madd(aa, ua, 0.5)), uf = cross(ra, sole);
    const heel = madd(madd(an, sole, -0.06 * k), uf, -0.055 * k);
    const Ff = { o: heel, r: ra, u: uf, f: sole };
    const foot = P(ell(atFrame(Ff, 0, 0.022, 0.125, k), Ff, 0.044 * k, 0.034 * k, 0.13 * k, S.skin, bft));
    if (look.shoes === 'bare') {
      // toes, the big one on the inside (+Ff.r for the left foot, -Ff.r for the right)
      const ms = legs.length === 0 ? 1 : -1;
      for (const [x, z, rx, ry, rz] of [[0.024, 0.242, 0.0125, 0.012, 0.017], [0.006, 0.238, 0.0085, 0.0095, 0.013], [-0.008, 0.231, 0.008, 0.009, 0.012], [-0.02, 0.222, 0.0075, 0.0085, 0.011], [-0.031, 0.209, 0.007, 0.008, 0.01]]) {
        P(ell(atFrame(Ff, ms * x, 0.014, z, k), Ff, rx * k, ry * k, rz * k, S.skin, bft, { g: 'detail' }));
      }
    }
    legs.push({ hp, kn, an, bt, bs, bft, parts: [thigh, quad, knee, shin, calf], ankle, foot, Ff, Sh });
  }

  // the bare trunk, for wrapping belts and collars: never the limbs, or a hand
  // swinging past the hip would drag the belt out to it
  const trunk = [pelvis, ...glutes, abdomen, ribcage, yoke, ...traps, ...delts, ...front, neckP];
  // a hem hangs between straight down and along the thighs, so it follows a step or a seat
  const hipMid = lerpV(hipL, hipR, 0.5), kneeMid = lerpV(knL, knR, 0.5);
  const hemDir = norm(add(mul(H.u, -0.35), mul(norm(sub(kneeMid, hipMid)), 0.65)));
  // as the thighs come up (0 standing, 1 seated) the cloth between them shortens and
  // narrows, lying over the lap instead of hanging through the seat in a bell
  const bend = Math.min(1, Math.max(0, 1 - dot(norm(sub(kneeMid, hipMid)), mul(H.u, -1))));
  const hemLen = (d) => d * (1 - 0.4 * bend), hemR = (r) => r * (1 - 0.4 * bend);
  // ...and over each thigh the same cloth as a loose cover reaching as far down the leg as
  // the hem hangs, so what is worn underneath never shows through a stride, a crouch or a
  // seat (one cone cannot hold two legs that part); `drop` is the hem's length below the hips
  const thighCover = (drop, rTop, rEnd, m, layer) => {
    for (const L of legs) {
      const len = Math.hypot(L.kn.x - L.hp.x, L.kn.y - L.hp.y, L.kn.z - L.hp.z) || 1;
      const cover = Math.min(0.5, (drop / len) * 0.5), q = cover / 0.5;
      out.push(...sleeve(L.hp, L.kn, L.an, rTop, rTop + (rEnd - rTop) / Math.max(q, 1e-3), rEnd, cover, m, L.bt, L.bs, layer, true));
    }
  };

  /* ---- top ---- */
  const top = look.top;
  if (top.kind !== 'none') {
    const t = 0.007 * k;
    for (const p of [abdomen, ribcage, yoke, ...traps, ...delts, ...front]) P(inflate(p, t, S.top, { layer: 1 }));
    if (B.bust > 0) P(ell(atFrame(C, 0, -0.13, 0.05 + 0.008 * B.bust, k), C, 0.12 * k, 0.06 * k, (0.05 + 0.024 * B.bust) * k, S.top, BONE.chest, { layer: 1 }));   // drape across the bust
    P(inflate(pelvis, 0.002 * k, S.top, { layer: 1 })).ry *= 0.6;   // tucked in
    out.push(...ring(trunk, atFrame(C, 0, 0.058, -0.008, k), C, 0.004 * k, 0.008 * k, S.top, BONE.chest, 1, 18));   // collar
    for (const L of limbs) {
      out.push(...sleeve(L.sh, L.el, L.wr, 0.06 * mus * k, 0.049 * k, 0.038 * k, top.sleeves, S.top, L.bu, L.bf, 1));
      if (top.sleeves > 0.3) P(inflate(L.parts[1], 0.009 * k, S.top, { layer: 1 }));
      if (top.sleeves > 0.55) P(inflate(L.parts[2], 0.009 * k, S.top, { layer: 1 }));
      if (top.sleeves > 0.75) P(inflate(L.parts[4], 0.009 * k, S.top, { layer: 1 }));
    }
    if (top.kind === 'tunic') {
      // a flared hem from the waist down toward the knee
      const drop = (0.12 + 0.32 * top.length) * k;
      thighCover(drop - 0.02 * k, 0.116 * tw * k, (0.112 + 0.03 * top.length) * k, S.top, 1.5);
      P(cone(atFrame(H, 0, 0.09, -0.004, k), madd(atFrame(H, 0, -0.04, -0.01, k), hemDir, hemLen(drop)), 0.15 * B.waist * k, hemR((0.175 * B.hips + 0.05 * top.length) * k), S.top, BONE.hips, { layer: 1.5, hem: true }));
    }
  }
  if (look.over.kind === 'vest') {
    for (const p of [abdomen, ribcage, yoke, ...front]) P(inflate(p, 0.012 * k, S.over, { layer: 2 }));
  }

  /* ---- bottom ---- */
  const bot = look.bottom;
  if (bot.kind === 'trousers') {
    const t = 0.008 * k;
    P(inflate(pelvis, t, S.bottom, { layer: 1 }));
    for (const g of glutes) P(inflate(g, t, S.bottom, { layer: 1 }));
    for (const L of legs) {
      out.push(...sleeve(L.hp, L.kn, L.an, 0.09 * tw * k, 0.058 * k, 0.047 * k, bot.length, S.bottom, L.bt, L.bs, 1));
      if (bot.length > 0.3) P(inflate(L.parts[1], 0.01 * k, S.bottom, { layer: 1 }));
      if (bot.length > 0.55) P(inflate(L.parts[2], 0.01 * k, S.bottom, { layer: 1 }));
      if (bot.length > 0.7) P(inflate(L.parts[4], 0.01 * k, S.bottom, { layer: 1 }));
    }
  } else if (bot.kind === 'skirt') {
    const drop = (0.2 + 0.45 * bot.length) * k;
    P(inflate(pelvis, 0.008 * k, S.bottom, { layer: 1 }));
    thighCover(drop - 0.06 * k, 0.1 * tw * k, (0.1 + 0.04 * bot.length) * k, S.bottom, 1);
    P(cone(atFrame(H, 0, 0.07, -0.004, k), madd(atFrame(H, 0, 0, -0.01, k), hemDir, hemLen(drop)), 0.155 * B.hips * k, hemR((0.19 + 0.08 * bot.length) * B.hips * k), S.bottom, BONE.hips, { layer: 1, hem: true }));
  }
  if (look.belt) out.push(...ring(trunk, atFrame(H, 0, 0.085, 0, k), H, 0.014 * k, 0.014 * k, S.belt, BONE.hips, 2, 16));

  /* ---- feet ---- */
  for (const L of legs) {
    if (look.shoes === 'bare') continue;
    P(inflate(L.foot, 0.008 * k, S.shoes, { layer: 1 }));
    P(ell(atFrame(L.Ff, 0, 0.004, 0.118, k), L.Ff, 0.05 * k, 0.014 * k, 0.13 * k, S.shoes, L.bft, { layer: 1 }));   // sole
    P(inflate(L.ankle, 0.008 * k, S.shoes, { layer: 1 }));
    if (look.shoes === 'boots') P(cone(madd(L.an, L.Sh.u, -0.02 * k), lerpV(L.an, L.kn, 0.38), 0.048 * k, 0.054 * k, S.shoes, L.bs, { layer: 2 }));
  }

  /* ---- hair ---- */
  const hair = look.hair, HG = { g: 'hair' };
  if (hair !== 'bald') {
    out.push(...hairShapes(Hd, hk, hair));
  }
  if (look.beard === 'full') {
    P(ell(atFrame(Hd, 0, -0.066, 0.034, hk), Hd, 0.068 * hk, 0.052 * hk, 0.064 * hk, S.hair, BONE.head, HG));
    for (const sg of [-1, 1]) P(cap(atFrame(Hd, sg * 0.068, 0.0, 0.0, hk), atFrame(Hd, sg * 0.05, -0.07, 0.04, hk), 0.012 * hk, 0.02 * hk, S.hair, BONE.head, HG));
  }

  /* ---- hat ---- */
  const HT = { g: 'hat', layer: 2 };
  if (look.hat === 'brim') {
    P(ell(atFrame(Hd, 0, 0.072, -0.008, hk), Hd, 0.17 * hk, 0.011 * hk, 0.18 * hk, S.hat, BONE.head, HT));
    P(ell(atFrame(Hd, 0, 0.1, -0.012, hk), Hd, 0.088 * hk, 0.068 * hk, 0.098 * hk, S.hat, BONE.head, HT));
    P(ell(atFrame(Hd, 0, 0.083, -0.012, hk), Hd, 0.091 * hk, 0.014 * hk, 0.101 * hk, S.belt, BONE.head, HT));   // band
  } else if (look.hat === 'cap') {
    P(ell(atFrame(Hd, 0, 0.052, -0.012, hk), Hd, 0.087 * hk, 0.075 * hk, 0.1 * hk, S.hat, BONE.head, HT));
    P(ell(atFrame(Hd, 0, 0.058, 0.095, hk), Hd, 0.075 * hk, 0.008 * hk, 0.06 * hk, S.hat, BONE.head, HT));
  } else if (look.hat === 'beanie') {
    P(ell(atFrame(Hd, 0, 0.05, -0.016, hk), Hd, 0.088 * hk, 0.088 * hk, 0.1 * hk, S.hat, BONE.head, HT));
  }
  return out;
}
