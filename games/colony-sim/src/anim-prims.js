/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/prims.mjs at commit dc03cd4 (the zmh-anim kit, skill zmh-anim:humanoid-appearance).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// prims.mjs - the two solid primitives every appearance technique is built from, and
// the bone table the skinned technique binds to.
//
//  cap - a tapered capsule (round cone): the convex hull of a sphere of radius r0 at a
//        and one of radius r1 at b.
//  cone - a capped cone: radius r0 at a, r1 at b, flat ends (hems, cuffs, skirts).
//  ell - an ellipsoid: centre c, orthonormal axes R (right), U (up), F (forward) and
//        semi-axes rx, ry, rz along them.
//
// Every primitive also carries m (a figure.mjs MAT id), bone (a BODY_BONES index),
// g (group: 'body' | 'hair' | 'hat' | 'detail') and layer (0 body, 1 clothing,
// 2 clothing over clothing) and hem (true for a skirt or tunic hem). The groups and layers matter to body-skinned.mjs: 'body'
// primitives blend smoothly into one skin, other groups keep a hard edge, 'detail'
// stays out of the skin altogether (eyes, brows, lips), and where a garment and the
// body coincide the higher layer colours the surface.
//
// Exports: the constructors cap() and ell(), primSDF() (signed distance, metres),
// primBounds() (axis-aligned box), tessellate() (triangle mesh with exact normals),
// BODY_BONES. Deterministic, no imports. MIT License, Copyright (c) 2026 Zack Helms.

const pV = (x, y, z) => ({ x, y, z });
const pSub = (a, b) => pV(a.x - b.x, a.y - b.y, a.z - b.z);
const pDot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const pCross = (a, b) => pV(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const pNorm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return pV(a.x / l, a.y / l, a.z / l); };

/* ============================== BONES ============================== */

// The skinning skeleton over buildPose's joints: [name, proximal joint, distal joint,
// parent bone or -1]. Trunk bones (parent -1) take their orientation from the body
// frames; limb bones take their parent's rotation plus the swing that carries the
// rest direction onto the posed one (no twist of their own).
export const BODY_BONES = Object.freeze([
  ['hips', 0, 1, -1], ['waist', 1, 2, -1], ['chest', 2, 3, -1], ['neck', 3, 4, -1], ['head', 4, 21, -1],
  ['upperArmL', 5, 6, 2], ['forearmL', 6, 7, 5], ['handL', 7, 8, 6],
  ['upperArmR', 9, 10, 2], ['forearmR', 10, 11, 8], ['handR', 11, 12, 9],
  ['thighL', 13, 14, 0], ['shinL', 14, 15, 11], ['footL', 15, 16, 12],
  ['thighR', 17, 18, 0], ['shinR', 18, 19, 14], ['footR', 19, 20, 15],
  // the digits (since 2026-12-04): per hand, each finger's two segments and the thumb's last,
  // parented to the hand. They have no joints of their own in a pose: the wrist and hand
  // joints are listed, and body-skinned.mjs turns them by the pose's grip (J.hands)
  ...['L', 'R'].flatMap((h) => {
    const [wr, ha, hand] = h === 'L' ? [7, 8, 7] : [11, 12, 10];
    return [0, 1, 2, 3].flatMap((i) => [[`finger${h}${i}a`, wr, ha, hand], [`finger${h}${i}b`, wr, ha, hand]]).concat([[`thumb${h}`, wr, ha, hand]]);
  }),
].map((r) => Object.freeze(r)));
export const BONE = Object.freeze(Object.fromEntries(BODY_BONES.map((b, i) => [b[0], i])));
// Per hand: [[proximal, distal] bone of each finger, index first]..., then the thumb's bone.
export const FINGER_BONES = Object.freeze(Object.fromEntries(['L', 'R'].map((h) => [h, Object.freeze([0, 1, 2, 3].map((i) => Object.freeze([BONE[`finger${h}${i}a`], BONE[`finger${h}${i}b`]])).concat([BONE[`thumb${h}`]]))])));

/* ============================== CONSTRUCTORS ============================== */

const META = (m, bone, o) => ({ m, bone, g: (o && o.g) || 'body', layer: (o && o.layer) || 0, hem: !!(o && o.hem) });

// A tapered capsule from a (radius r0) to b (radius r1).
export function cap(a, b, r0, r1, m, bone, o) {
  return { k: 'cap', a, b, r0, r1: r1 == null ? r0 : r1, ...META(m, bone, o) };
}

// A capped cone from a (radius r0) to b (radius r1) with flat ends.
export function cone(a, b, r0, r1, m, bone, o) {
  return { k: 'cone', a, b, r0, r1: r1 == null ? r0 : r1, ...META(m, bone, o) };
}

// An ellipsoid at c with semi-axes rx, ry, rz along the frame's r, u, f.
export function ell(c, F, rx, ry, rz, m, bone, o) {
  return { k: 'ell', c, R: F.r, U: F.u, F: F.f, rx, ry, rz, ...META(m, bone, o) };
}

// The same primitive grown by t on every side, re-coloured and re-layered.
export function inflate(p, t, m, o) {
  const meta = META(m, p.bone, o);
  if (p.k === 'cap' || p.k === 'cone') return { ...p, r0: p.r0 + t, r1: p.r1 + t, ...meta };
  return { ...p, rx: p.rx + t, ry: p.ry + t, rz: p.rz + t, ...meta };
}

/* ============================== DISTANCE ============================== */

// Signed distance from point q to primitive p (exact for cap, a close bound for ell).
export function primSDF(q, p) {
  if (p.k === 'ell') {
    const d = pSub(q, p.c);
    const x = pDot(d, p.R), y = pDot(d, p.U), z = pDot(d, p.F);
    const k0 = Math.hypot(x / p.rx, y / p.ry, z / p.rz);
    const k1 = Math.hypot(x / (p.rx * p.rx), y / (p.ry * p.ry), z / (p.rz * p.rz));
    if (k1 === 0) return -Math.min(p.rx, p.ry, p.rz);
    return (k0 * (k0 - 1)) / k1;
  }
  if (p.k === 'cone') {
    // capped cone (after Inigo Quilez, sdCappedCone with arbitrary end points)
    const ba = pSub(p.b, p.a), baba = pDot(ba, ba), pa = pSub(q, p.a);
    const papa = pDot(pa, pa), paba = pDot(pa, ba) / baba, rba = p.r1 - p.r0;
    const x = Math.sqrt(Math.max(0, papa - paba * paba * baba));
    const cax = Math.max(0, x - (paba < 0.5 ? p.r0 : p.r1)), cay = Math.abs(paba - 0.5) - 0.5;
    const kk = rba * rba + baba, f = Math.min(1, Math.max(0, (rba * (x - p.r0) + paba * baba) / kk));
    const cbx = x - p.r0 - f * rba, cby = paba - f;
    const sg = cbx < 0 && cay < 0 ? -1 : 1;
    return sg * Math.sqrt(Math.min(cax * cax + cay * cay * baba, cbx * cbx + cby * cby * baba));
  }
  // round cone (after Inigo Quilez, sdRoundCone with arbitrary end points)
  const ba = pSub(p.b, p.a), l2 = pDot(ba, ba), rr = p.r0 - p.r1;
  const pa = pSub(q, p.a);
  if (l2 < 1e-12 || rr * rr >= l2) {
    const da = Math.hypot(pa.x, pa.y, pa.z) - p.r0, pb = pSub(q, p.b);
    return Math.min(da, Math.hypot(pb.x, pb.y, pb.z) - p.r1);
  }
  const a2 = l2 - rr * rr, il2 = 1 / l2;
  const y = pDot(pa, ba), z = y - l2;
  const wx = pa.x * l2 - ba.x * y, wy = pa.y * l2 - ba.y * y, wz = pa.z * l2 - ba.z * y;
  const x2 = wx * wx + wy * wy + wz * wz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - p.r1;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - p.r0;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - p.r0;
}

// The outward direction of primitive p's surface nearest q (unit): the gradient of its
// distance, exact for an ellipsoid's level set and the capsule's sides, near enough for
// shading elsewhere (a tapered side tilts by its slope; cone rims pick side or cap).
export function primGrad(q, p) {
  if (p.k === 'ell') {
    const d = pSub(q, p.c);
    const x = pDot(d, p.R) / (p.rx * p.rx), y = pDot(d, p.U) / (p.ry * p.ry), z = pDot(d, p.F) / (p.rz * p.rz);
    return pNorm(pV(p.R.x * x + p.U.x * y + p.F.x * z, p.R.y * x + p.U.y * y + p.F.y * z, p.R.z * x + p.U.z * y + p.F.z * z));
  }
  const ba = pSub(p.b, p.a), l2 = pDot(ba, ba) || 1e-12, pa = pSub(q, p.a), L = Math.sqrt(l2);
  const t = pDot(pa, ba) / l2, ax = pV(ba.x / L, ba.y / L, ba.z / L);
  const tc = Math.min(1, Math.max(0, t));
  const rad = pSub(pa, pV(ba.x * tc, ba.y * tc, ba.z * tc)), rl = Math.hypot(rad.x, rad.y, rad.z);
  if (p.k === 'cone') {
    const r = p.r0 + (p.r1 - p.r0) * tc;
    if ((t < 0 || t > 1) && rl < r) return t < 0 ? pV(-ax.x, -ax.y, -ax.z) : ax;
    const radial = pDot(pa, ba) / l2, perp = pSub(pa, pV(ba.x * radial, ba.y * radial, ba.z * radial));
    const pl = Math.hypot(perp.x, perp.y, perp.z) || 1, sl = (p.r0 - p.r1) / L;
    return pNorm(pV(perp.x / pl + ax.x * sl, perp.y / pl + ax.y * sl, perp.z / pl + ax.z * sl));
  }
  if (rl < 1e-12) return t <= 0.5 ? pV(-ax.x, -ax.y, -ax.z) : ax;
  if (t <= 0 || t >= 1) return pV(rad.x / rl, rad.y / rl, rad.z / rl);
  const sl = (p.r0 - p.r1) / L;
  return pNorm(pV(rad.x / rl + ax.x * sl, rad.y / rl + ax.y * sl, rad.z / rl + ax.z * sl));
}

// Axis-aligned bounds { min: [x,y,z], max: [x,y,z] } of primitive p.
export function primBounds(p) {
  if (p.k === 'cap' || p.k === 'cone') {
    return {
      min: [Math.min(p.a.x - p.r0, p.b.x - p.r1), Math.min(p.a.y - p.r0, p.b.y - p.r1), Math.min(p.a.z - p.r0, p.b.z - p.r1)],
      max: [Math.max(p.a.x + p.r0, p.b.x + p.r1), Math.max(p.a.y + p.r0, p.b.y + p.r1), Math.max(p.a.z + p.r0, p.b.z + p.r1)],
    };
  }
  const ext = (i) => Math.hypot(p.R[i] * p.rx, p.U[i] * p.ry, p.F[i] * p.rz);
  const c = [p.c.x, p.c.y, p.c.z], e = [ext('x'), ext('y'), ext('z')];
  return { min: [c[0] - e[0], c[1] - e[1], c[2] - e[2]], max: [c[0] + e[0], c[1] + e[1], c[2] + e[2]] };
}

// Signed distance to the union of a list of primitives (hard minimum).
export function unionSDF(q, prims) {
  let d = Infinity;
  for (const p of prims) { const v = primSDF(q, p); if (v < d) d = v; }
  return d;
}

// How far from `o` along unit `dir` the surface of `prims` first lies (o must be
// inside). Marches out in `step`s to the first point outside, then bisects that step,
// so a second solid further along the ray (an arm beside the waist) is never reached.
// Used to wrap belts and collars round a body.
export function surfaceAlong(prims, o, dir, far = 0.5, step = 0.004) {
  let lo = 0, hi = far;
  for (let t = step; t <= far; t += step) {
    const q = pV(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t);
    if (unionSDF(q, prims) >= 0) { hi = t; break; }
    lo = t;
  }
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const q = pV(o.x + dir.x * mid, o.y + dir.y * mid, o.z + dir.z * mid);
    if (unionSDF(q, prims) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/* ============================== TESSELLATION ============================== */

function perpBasis(d) {
  const ref = Math.abs(d.y) < 0.9 ? pV(0, 1, 0) : pV(1, 0, 0);
  const e1 = pNorm(pCross(ref, d));
  return [e1, pCross(d, e1)];
}

// Append primitive p as triangles to mesh { pos, nrm, mat, bone, idx } (plain arrays).
// seg: segments around; ring: rings pole to pole. Normals are exact.
export function tessellatePrim(p, mesh, seg = 16, ring = 10) {
  const base = mesh.pos.length / 3;
  const push = (x, y, z, nx, ny, nz) => { mesh.pos.push(x, y, z); mesh.nrm.push(nx, ny, nz); mesh.mat.push(p.m); mesh.bone.push(p.bone); };
  let rows;   // number of vertex rows (each seg + 1 wide)
  if (p.k === 'cone') {
    const ba = pSub(p.b, p.a), L = Math.hypot(ba.x, ba.y, ba.z) || 1e-9;
    const d = pV(ba.x / L, ba.y / L, ba.z / L), [e1, e2] = perpBasis(d);
    const sl = Math.atan2(p.r0 - p.r1, L), cs = Math.cos(sl), sn = Math.sin(sl);
    // rows: cap a centre, cap a rim, side a, side b, cap b rim, cap b centre
    const rowsSpec = [[p.a, 0, -1], [p.a, p.r0, -1], [p.a, p.r0, 0], [p.b, p.r1, 0], [p.b, p.r1, 1], [p.b, 0, 1]];
    for (const [c, r, cap] of rowsSpec) {
      for (let i = 0; i <= seg; i++) {
        const ph = (2 * Math.PI * i) / seg, ox = e1.x * Math.cos(ph) + e2.x * Math.sin(ph), oy = e1.y * Math.cos(ph) + e2.y * Math.sin(ph), oz = e1.z * Math.cos(ph) + e2.z * Math.sin(ph);
        const n = cap ? pV(d.x * cap, d.y * cap, d.z * cap) : pV(ox * cs + d.x * sn, oy * cs + d.y * sn, oz * cs + d.z * sn);
        push(c.x + ox * r, c.y + oy * r, c.z + oz * r, n.x, n.y, n.z);
      }
    }
    rows = rowsSpec.length;
  } else if (p.k === 'ell') {
    for (let j = 0; j <= ring; j++) {
      const th = -Math.PI / 2 + (Math.PI * j) / ring, ct = Math.cos(th), st = Math.sin(th);
      for (let i = 0; i <= seg; i++) {
        const ph = (2 * Math.PI * i) / seg, ux = ct * Math.cos(ph), uz = ct * Math.sin(ph), uy = st;
        const lx = ux * p.rx, ly = uy * p.ry, lz = uz * p.rz;
        const gx = ux / p.rx, gy = uy / p.ry, gz = uz / p.rz;
        const nx = p.R.x * gx + p.U.x * gy + p.F.x * gz, ny = p.R.y * gx + p.U.y * gy + p.F.y * gz, nz = p.R.z * gx + p.U.z * gy + p.F.z * gz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        push(p.c.x + p.R.x * lx + p.U.x * ly + p.F.x * lz, p.c.y + p.R.y * lx + p.U.y * ly + p.F.y * lz, p.c.z + p.R.z * lx + p.U.z * ly + p.F.z * lz,
          nx / nl, ny / nl, nz / nl);
      }
    }
    rows = ring + 1;
  } else {
    const ba = pSub(p.b, p.a), L = Math.hypot(ba.x, ba.y, ba.z);
    const d = L > 1e-9 ? pV(ba.x / L, ba.y / L, ba.z / L) : pV(0, 1, 0);
    const [e1, e2] = perpBasis(d);
    // a sphere wholly inside the other: draw only the larger one
    const only = L < 1e-9 || Math.abs(p.r0 - p.r1) >= L ? (p.r0 >= p.r1 ? 'a' : 'b') : null;
    const sinA = only ? 0 : (p.r0 - p.r1) / L, ths = Math.asin(Math.max(-1, Math.min(1, sinA)));
    const ringsA = only ? ring : Math.max(2, Math.round((ring * (ths + Math.PI / 2)) / Math.PI));
    const ringsB = only ? 0 : Math.max(2, ring - ringsA);
    const lats = [];   // [theta, which sphere]
    if (only) for (let j = 0; j <= ring; j++) lats.push([-Math.PI / 2 + (Math.PI * j) / ring, only]);
    else {
      for (let j = 0; j <= ringsA; j++) lats.push([-Math.PI / 2 + ((ths + Math.PI / 2) * j) / ringsA, 'a']);
      for (let j = 0; j <= ringsB; j++) lats.push([ths + ((Math.PI / 2 - ths) * j) / ringsB, 'b']);
    }
    for (const [th, w] of lats) {
      const c = w === 'a' ? p.a : p.b, r = w === 'a' ? p.r0 : p.r1, ct = Math.cos(th), st = Math.sin(th);
      for (let i = 0; i <= seg; i++) {
        const ph = (2 * Math.PI * i) / seg, cp = Math.cos(ph) * ct, sp = Math.sin(ph) * ct;
        const nx = d.x * st + e1.x * cp + e2.x * sp, ny = d.y * st + e1.y * cp + e2.y * sp, nz = d.z * st + e1.z * cp + e2.z * sp;
        push(c.x + nx * r, c.y + ny * r, c.z + nz * r, nx, ny, nz);
      }
    }
    rows = lats.length;
  }
  const W = seg + 1;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = base + j * W + i, b = a + 1, c = a + W, e = c + 1;
      mesh.idx.push(a, c, b, b, c, e);
    }
  }
  return mesh;
}

// A whole primitive list as one mesh. Returns plain arrays
// { pos, nrm (unit), mat (MAT id per vertex), bone (BODY_BONES index per vertex), idx }.
// opts.smooth (metres, default 0 = off): shading normals blended across overlapping shapes
// of the same group and material (see smoothNormals), so a face meets its head, or a shirt
// its own pieces, without a crease of light. Geometry is unchanged.
// opts.edge (metres, default 0 = off): pick each shape's segments from its size, about one
// per `edge` round its widest girth (between 8 and seg), rings in proportion, so small
// shapes (fingers, brows, the links of a belt) cost far fewer vertices than big ones.
export function tessellate(prims, seg = 16, ring = 10, opts) {
  const mesh = { pos: [], nrm: [], mat: [], bone: [], idx: [] };
  const starts = [], edge = (opts && opts.edge) || 0;
  for (const p of prims) {
    starts.push(mesh.pos.length / 3);
    if (!edge) { tessellatePrim(p, mesh, seg, ring); continue; }
    const r = p.k === 'ell' ? Math.max(p.rx, p.ry, p.rz) : Math.max(p.r0, p.r1);
    const s = 2 * Math.max(4, Math.min(seg / 2, Math.round((Math.PI * r) / edge)));
    tessellatePrim(p, mesh, s, Math.max(5, Math.round((s * ring) / seg)));
  }
  starts.push(mesh.pos.length / 3);
  if (opts && opts.smooth > 0) smoothNormals(prims, mesh, starts, opts.smooth);
  return mesh;
}

// Replace each vertex's normal with the gradient of an exponential smooth minimum over the
// shapes near it that share its shape's group and material: sum of exp(-d/k) * grad d,
// normalised. On a lone shape this is its own normal; where two shapes cross, the normals
// of both sides turn toward each other within about k of the crease. starts[i] is the first
// vertex of prims[i] (starts has one more entry, the vertex count).
export function smoothNormals(prims, mesh, starts, k) {
  const n = prims.length, bb = prims.map(primBounds), reach = 3 * k;
  const near = prims.map((p, i) => {
    if (p.g === 'detail') return [];
    const A = bb[i], out = [];
    for (let j = 0; j < n; j++) {
      const q = prims[j], B = bb[j];
      if (j === i || q.g !== p.g || q.m !== p.m) continue;
      if (A.max[0] + reach < B.min[0] || B.max[0] + reach < A.min[0] || A.max[1] + reach < B.min[1] || B.max[1] + reach < A.min[1] || A.max[2] + reach < B.min[2] || B.max[2] + reach < A.min[2]) continue;
      out.push(j);
    }
    return out;
  });
  const P = mesh.pos, N = mesh.nrm;
  for (let i = 0; i < n; i++) {
    const nb = near[i];
    if (!nb.length) continue;
    for (let v = starts[i]; v < starts[i + 1]; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      let gx = N[v * 3], gy = N[v * 3 + 1], gz = N[v * 3 + 2], any = false;   // own shape: d = 0, weight 1
      for (const j of nb) {
        const B = bb[j];
        if (x < B.min[0] - reach || x > B.max[0] + reach || y < B.min[1] - reach || y > B.max[1] + reach || z < B.min[2] - reach || z > B.max[2] + reach) continue;
        const q = prims[j], at = pV(x, y, z), d = primSDF(at, q);
        if (d > reach) continue;
        if (d < -reach) { any = false; break; }   // buried in a neighbour: never seen, leave it
        const w = Math.exp(-d / k), g = primGrad(at, q);
        gx += w * g.x; gy += w * g.y; gz += w * g.z; any = true;
      }
      if (!any) continue;
      const l = Math.hypot(gx, gy, gz) || 1;
      N[v * 3] = gx / l; N[v * 3 + 1] = gy / l; N[v * 3 + 2] = gz / l;
    }
  }
  return mesh;
}
