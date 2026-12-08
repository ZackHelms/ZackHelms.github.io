/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/body-skinned.mjs at commit 33d5d9a (the zmh-anim kit, skill zmh-anim:humanoid-appearance).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// body-skinned.mjs - appearance technique B, "skinned": one continuous skin mesh per
// look, bound to a skeleton and deformed by dual-quaternion skinning every frame.
//
// Building the skin (once per look, buildSkin):
//  1. Lay out technique A's shapes (body-shapes.mjs) on the rest pose (figure.mjs
//     restPose: arms and legs apart so no two limbs touch).
//  2. Sample their signed distance on a grid. The 'body' group (flesh and clothing)
//     is joined with a smooth minimum, so parts flow into each other the way flesh
//     and cloth do; hair and hats are smooth within their own group and meet the body
//     with a hard edge; 'detail' shapes (eyes, brows, lips) stay out of the field.
//  3. Extract the surface with surface nets (one vertex per surface cell, one quad per
//     crossing grid edge); normals from the field's gradient.
//  4. Colour each vertex by the shape nearest to it, a garment winning over what it
//     covers when the two are within a few millimetres (layer order). Then cut every
//     triangle whose corners differ in colour where the colour changes along its
//     edges, so colour edges are sharp lines, not grid-sized smears (option seams).
//  5. Weight each vertex to up to four bones (prims.mjs BODY_BONES) by how near it is
//     to each bone's shapes, so joints bend smoothly. A hem (skirt, tunic) is weighted
//     from the hips toward the mean of the two thighs, so it follows a stride or a seat.
//  Detail shapes are tessellated directly and ride their bone rigidly.
//
// Posing (poseSkin): every bone's rest-to-pose transform is read off the 22-point pose
// (trunk bones from the body frames, limb bones as the parent's rotation plus the swing
// onto the posed bone direction), then each vertex is the weighted blend of its bones'
// transforms, blended as dual quaternions so bent joints keep their volume ('linear',
// the plain matrix blend, is kept as an option). Hem vertices blend linearly in both
// paths. Known limits: no forearm twist, a hem can bunch over sharply bent legs.
//
// MIT License, Copyright (c) 2026 Zack Helms.

import { vec } from './anim-rig.js';
import { bodyFrames, restPose } from './anim-figure.js';
import { BODY_BONES, BONE, FINGER_BONES, primBounds, primSDF, tessellate } from './anim-prims.js';
import { bodyShapes, handFrameOf, handPoints } from './anim-shapes.js';

const { V, sub, norm, cross, dot } = vec;

// The technique's version: 1 since 2026-12-04 (the first milestone). Bump it whenever a
// change alters what a look produces, and say what changed in the humanoid-appearance plan.
export const SKIN_VERSION = 1;

export const SKIN_DEFAULTS = Object.freeze({ res: 0.01, blend: 0.022, hairBlend: 0.01, layerEps: 0.004, sigma: 0.012, seams: true });
const GROUPS = ['body', 'hair', 'hat'];

const smin = (a, b, k) => {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
};

/* ============================== BONE TRANSFORMS ============================== */

// 3x3 rotations as 9-number arrays, row-major.
const matCols = (r, u, f) => [r.x, u.x, f.x, r.y, u.y, f.y, r.z, u.z, f.z];
const mmul = (A, B) => {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return o;
};
const mT = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const mv = (A, v) => V(A[0] * v.x + A[1] * v.y + A[2] * v.z, A[3] * v.x + A[4] * v.y + A[5] * v.z, A[6] * v.x + A[7] * v.y + A[8] * v.z);
// the smallest rotation carrying unit a onto unit b
function swing(a, b) {
  const c = dot(a, b), ax = cross(a, b), s = Math.hypot(ax.x, ax.y, ax.z);
  if (s < 1e-9) return c > 0 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : null;
  const x = ax.x / s, y = ax.y / s, z = ax.z / s, t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}

// The orientation (as a rotation matrix) of each trunk bone in pose J.
function trunkFrames(J) {
  const F = bodyFrames(J);
  const u = norm(sub(J[4], J[3])), r0 = F.chest.r, r = norm(sub(r0, V(u.x * dot(r0, u), u.y * dot(r0, u), u.z * dot(r0, u)))), f = cross(u, r);
  return [F.hips, F.waist, F.chest, { r, u, f }, F.head].map((q) => matCols(q.r, q.u, q.f));
}

// Per bone { R (rest-to-pose rotation), o (posed proximal joint), o0 (rest proximal joint) }.
// A hand the pose sets (J.hands, buildPose's handL / handR) turns its hand bone to that hand's
// frame and its finger and thumb bones to the grip (body-shapes.mjs handPoints); without one the
// digits ride the hand bone exactly, so a pose with no hands moves every vertex as it always did.
export function boneTransforms(restJ, J) {
  const T0 = trunkFrames(restJ), T1 = trunkFrames(J), out = [];
  BODY_BONES.forEach(([name, p, d, parent], i) => {
    let R;
    if (parent < 0) R = mmul(T1[i], mT(T0[i]));
    else if (DIGIT.test(name)) { out.push(out[parent]); return; }   // placeholder: set below
    else {
      const Rp = out[parent].R;
      const restDir = mv(Rp, norm(sub(restJ[d], restJ[p]))), poseDir = norm(sub(J[d], J[p]));
      const S = swing(restDir, poseDir);
      R = S ? mmul(S, Rp) : Rp;
    }
    out.push({ R, o: J[p], o0: restJ[p] });
  });
  if (J.hands) for (const [sg, h, hb, fb] of [[-1, J.hands.L, BONE.handL, FINGER_BONES.L], [1, J.hands.R, BONE.handR, FINGER_BONES.R]]) {
    if (!h) continue;
    const [wi, hi] = sg < 0 ? [7, 8] : [11, 12];
    const k = Math.hypot(restJ[hi].x - restJ[wi].x, restJ[hi].y - restJ[wi].y, restJ[hi].z - restJ[wi].z) / 0.08;
    const H0 = handFrameOf(restJ, sg, bodyFrames(restJ).chest.r), H1 = handFrameOf(J, sg, bodyFrames(J).chest.r);
    const Rh = mmul(matCols(H1.r, H1.u, H1.f), mT(matCols(H0.r, H0.u, H0.f)));
    out[hb] = { R: Rh, o: J[wi], o0: restJ[wi] };
    const p0 = handPoints(restJ[wi], restJ[hi], H0, sg, k, null), p1 = handPoints(J[wi], J[hi], H1, sg, k, h);
    const seg = (a0, b0, a1, b1) => {
      const S = swing(mv(Rh, norm(sub(b0, a0))), norm(sub(b1, a1)));
      return { R: S ? mmul(S, Rh) : Rh, o: a1, o0: a0 };
    };
    p0.fingers.forEach((f0, n) => {
      const f1 = p1.fingers[n];
      out[fb[n][0]] = seg(f0.kn, f0.mid, f1.kn, f1.mid);
      out[fb[n][1]] = seg(f0.mid, f0.tip, f1.mid, f1.tip);
    });
    out[fb[4]] = seg(p0.thumb[1], p0.thumb[2], p1.thumb[1], p1.thumb[2]);
  }
  return out;
}
const DIGIT = /^(finger|thumb)/;

/* ============================== BUILD ============================== */

// Build the skin for a look. Returns { look, restJ, rest: { pos, nrm, mat, idx },
// weights: Float32Array(4n), bones: Uint8Array(4n), stats }.
export function buildSkin(look, options) {
  const o = { ...SKIN_DEFAULTS, ...(options || {}) };
  const restJ = restPose(look);
  const prims = bodyShapes(restJ, look);
  const fieldPrims = prims.filter((p) => p.g !== 'detail');
  const h = o.res, margin = o.blend + 2 * h;

  // grid over the figure
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const boxes = fieldPrims.map((p) => { const b = primBounds(p); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.min[i]); hi[i] = Math.max(hi[i], b.max[i]); } return b; });
  for (let i = 0; i < 3; i++) { lo[i] -= margin; hi[i] += margin; }
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const N = nx * ny * nz, at = (i, j, k) => (k * ny + j) * nx + i;
  const fields = GROUPS.map(() => new Float32Array(N).fill(margin));
  const q = V(0, 0, 0);
  fieldPrims.forEach((p, pi) => {
    const gi = GROUPS.indexOf(p.g), F = fields[gi], kk = gi === 0 ? o.blend : o.hairBlend, b = boxes[pi];
    const i0 = Math.max(0, Math.floor((b.min[0] - margin - lo[0]) / h)), i1 = Math.min(nx - 1, Math.ceil((b.max[0] + margin - lo[0]) / h));
    const j0 = Math.max(0, Math.floor((b.min[1] - margin - lo[1]) / h)), j1 = Math.min(ny - 1, Math.ceil((b.max[1] + margin - lo[1]) / h));
    const k0 = Math.max(0, Math.floor((b.min[2] - margin - lo[2]) / h)), k1 = Math.min(nz - 1, Math.ceil((b.max[2] + margin - lo[2]) / h));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      q.x = lo[0] + i * h; q.y = lo[1] + j * h; q.z = lo[2] + k * h;
      const d = primSDF(q, p), idx = at(i, j, k);
      F[idx] = smin(F[idx], d, kk);
    }
  });
  const field = new Float32Array(N);
  for (let n = 0; n < N; n++) field[n] = Math.min(fields[0][n], fields[1][n], fields[2][n]);

  // surface nets: one vertex per cell with a sign change
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cat = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
  const pos = [], nrm = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = (c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1];
  const grad = (i, j, k) => {
    const g = (a, b) => field[at(Math.min(nx - 1, Math.max(0, a[0])), Math.min(ny - 1, Math.max(0, a[1])), Math.min(nz - 1, Math.max(0, a[2])))] - field[at(Math.min(nx - 1, Math.max(0, b[0])), Math.min(ny - 1, Math.max(0, b[1])), Math.min(nz - 1, Math.max(0, b[2])))];
    return [g([i + 1, j, k], [i - 1, j, k]), g([i, j + 1, k], [i, j - 1, k]), g([i, j, k + 1], [i, j, k - 1])];
  };
  const v8 = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) { const [a, b, d] = corner(c); v8[c] = field[at(i + a, j + b, k + d)]; if (v8[c] < 0) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [c0, c1] of E) {
      const a = v8[c0], b = v8[c1];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b), p0 = corner(c0), p1 = corner(c1);
      sx += p0[0] + (p1[0] - p0[0]) * t; sy += p0[1] + (p1[1] - p0[1]) * t; sz += p0[2] + (p1[2] - p0[2]) * t; n++;
    }
    const fx = sx / n, fy = sy / n, fz = sz / n;
    cellVert[cat(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + fx) * h, lo[1] + (j + fy) * h, lo[2] + (k + fz) * h);
    // gradient: trilinear blend of the corner gradients
    let gx = 0, gy = 0, gz = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, d] = corner(c), w = (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (d ? fz : 1 - fz), g = grad(i + a, j + b, k + d);
      gx += g[0] * w; gy += g[1] * w; gz += g[2] * w;
    }
    const gl = Math.hypot(gx, gy, gz) || 1;
    nrm.push(gx / gl, gy / gl, gz / gl);
  }
  const idx = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = field[at(i, j, k)];
    // edges along +x, +y, +z from grid point (i, j, k): the four cells round each edge
    const dirs = [
      [field[at(i + 1, j, k)], [[0, 0, 0], [0, -1, 0], [0, -1, -1], [0, 0, -1]]],
      [field[at(i, j + 1, k)], [[0, 0, 0], [0, 0, -1], [-1, 0, -1], [-1, 0, 0]]],
      [field[at(i, j, k + 1)], [[0, 0, 0], [-1, 0, 0], [-1, -1, 0], [0, -1, 0]]],
    ];
    for (const [v1, cells] of dirs) {
      if ((v0 < 0) === (v1 < 0)) continue;
      const vs = cells.map(([a, b, c]) => (i + a < nx - 1 && j + b < ny - 1 && k + c < nz - 1 ? cellVert[cat(i + a, j + b, k + c)] : -1));
      if (vs.some((v) => v < 0)) continue;
      if (v0 < 0) idx.push(vs[0], vs[1], vs[2], vs[0], vs[2], vs[3]);
      else idx.push(vs[0], vs[2], vs[1], vs[0], vs[3], vs[2]);
    }
  }

  // colour and weights per vertex, from the shapes near it (in its own group)
  const nV = pos.length / 3, mat = new Array(nV), weights = new Float32Array(nV * 4), bones = new Uint8Array(nV * 4);
  // how much of a hem each vertex is, 0..1: it mixes the hem's weights into the vertex's
  // own and, at posing, linear blending into dual quaternions. A field, not a flag: where it
  // jumped (at the hem's edge, at a seam cut) neighbours with near-equal weights were posed
  // by the two methods and tore apart at a bent hip (edges 10x their rest length)
  const lin = new Array(nV).fill(0), HEM_BAND = 0.03;
  // the hem's reference: the hip-borne skirt cone (top and length) and where each hip joint
  // lies across the rest hips
  const sk = fieldPrims.find((pr) => pr.hem && pr.k === 'cone' && pr.bone === BONE.hips);
  const skirt = sk && { a: sk.a, len: Math.hypot(sk.b.x - sk.a.x, sk.b.y - sk.a.y, sk.b.z - sk.a.z) || 1 };
  const Hr = bodyFrames(restJ).hips;
  const across = (q) => (q.x - Hr.o.x) * Hr.r.x + (q.y - Hr.o.y) * Hr.r.y + (q.z - Hr.o.z) * Hr.r.z;
  const xL = across(restJ[13]), xR = across(restJ[17]);
  const near = (b, p, m) => p.x >= b.min[0] - m && p.x <= b.max[0] + m && p.y >= b.min[1] - m && p.y <= b.max[1] + m && p.z >= b.min[2] - m && p.z <= b.max[2] + m;
  const reach = 6 * o.sigma;
  const bw = new Float64Array(BODY_BONES.length);
  // which shape colours point p: the nearest in p's group, a higher layer winning within layerEps
  const classify = (p) => {
    const ds = [], gmin = [Infinity, Infinity, Infinity];
    fieldPrims.forEach((pr, pi) => {
      if (!near(boxes[pi], p, reach)) return;
      const d = primSDF(p, pr), gi = GROUPS.indexOf(pr.g);
      ds.push([d, pr, gi]);
      if (d < gmin[gi]) gmin[gi] = d;
    });
    const gi = gmin.indexOf(Math.min(...gmin));
    let best = null;
    for (const [d, pr, g] of ds) {
      if (g !== gi) continue;
      if (!best || (pr.layer > best.pr.layer && d <= best.d + o.layerEps) || (pr.layer === best.pr.layer && d < best.d) || (pr.layer < best.pr.layer && d < best.d - o.layerEps)) best = { d, pr };
    }
    return { ds, gi, dmin: gmin[gi], best };
  };
  for (let v = 0; v < nV; v++) {
    const p = V(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    const { ds, gi, dmin, best } = classify(p);
    bw.fill(0);
    for (const [d, pr, g] of ds) {
      if (g !== gi) continue;
      const x = d - dmin;
      if (x < reach) bw[pr.bone] += Math.exp(-x / o.sigma);
    }
    mat[v] = best ? best.pr.m : 0;
    let dHem = Infinity;
    for (const [d, pr, g] of ds) if (g === gi && pr.hem && d < dHem) dHem = d;
    const xh = best && best.pr.hem ? 0 : (dHem - dmin) / HEM_BAND, h = xh >= 1 || !skirt ? 0 : (1 - xh) * (1 - xh) * (1 + 2 * xh);
    if (h > 0) {
      let sum = 0;
      for (let b = 0; b < bw.length; b++) sum += bw[b];
      const prox = Array.from(bw, (w) => (sum > 0 ? w / sum : 0));
      // every hem vertex (the skirt cone and the covers over each thigh alike) takes one
      // smooth field, or neighbours on different shapes would tear apart: the further down
      // it hangs the more it follows the thighs, the left thigh on the left, the right on
      // the right, both in the middle between them
      const t = Math.min(1, Math.max(0, (skirt.a.y - p.y) / skirt.len));
      const x = (p.x - Hr.o.x) * Hr.r.x + (p.y - Hr.o.y) * Hr.r.y + (p.z - Hr.o.z) * Hr.r.z;
      const w = Math.min(1, Math.max(0, (x - xR) / (xL - xR))), sL = w * w * (3 - 2 * w);
      for (let b = 0; b < bw.length; b++) bw[b] = (1 - h) * prox[b];
      bw[BONE.hips] += h * (1 - 0.8 * t); bw[BONE.thighL] += h * 0.8 * t * sL; bw[BONE.thighR] += h * 0.8 * t * (1 - sL);
      lin[v] = h;   // a mix of two thighs is a mix of positions: dual quaternions would balloon it
    }
    const order = [...bw.keys()].sort((a, b) => bw[b] - bw[a] || a - b).slice(0, 4);
    let sum = 0;
    for (const b of order) sum += bw[b];
    order.forEach((b, s) => { bones[v * 4 + s] = b; weights[v * 4 + s] = sum > 0 ? bw[b] / sum : s === 0 ? 1 : 0; });
  }

  // crisp colour seams: a triangle whose corners differ in colour is cut along the true
  // boundary (found by bisecting each mixed edge with classify), and each piece gets
  // its own copies of the cut points, so a colour edge is a line, not a grid staircase
  const W = Array.from(weights), Bo = Array.from(bones);
  let seams = 0;
  if (o.seams) {
    const matAt = (x, y, z) => { const b = classify(V(x, y, z)).best; return b ? b.pr.m : 0; };
    const cuts = new Map(), copies = new Map();
    const lerpVert = (i, j, t) => {
      const n = pos.length / 3;
      for (let a = 0; a < 3; a++) pos.push(pos[i * 3 + a] + (pos[j * 3 + a] - pos[i * 3 + a]) * t);
      let nx = nrm[i * 3] * (1 - t) + nrm[j * 3] * t, ny = nrm[i * 3 + 1] * (1 - t) + nrm[j * 3 + 1] * t, nz = nrm[i * 3 + 2] * (1 - t) + nrm[j * 3 + 2] * t;
      const nl = Math.hypot(nx, ny, nz) || 1; nrm.push(nx / nl, ny / nl, nz / nl);
      const acc = new Map();
      for (let s = 0; s < 4; s++) {
        acc.set(Bo[i * 4 + s], (acc.get(Bo[i * 4 + s]) || 0) + W[i * 4 + s] * (1 - t));
        acc.set(Bo[j * 4 + s], (acc.get(Bo[j * 4 + s]) || 0) + W[j * 4 + s] * t);
      }
      const top = [...acc.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
      const sum = top.reduce((a, e) => a + e[1], 0) || 1;
      for (let s = 0; s < 4; s++) { Bo.push(top[s] ? top[s][0] : 0); W.push(top[s] ? top[s][1] / sum : 0); }
      mat.push(mat[i]); lin.push(lin[i] * (1 - t) + lin[j] * t);
      return n;
    };
    // the point on edge i-j where the colour changes, as a vertex index (shared by both triangles)
    const cutPoint = (i, j) => {
      const a = Math.min(i, j), b = Math.max(i, j), key = a * 1e7 + b;
      if (cuts.has(key)) return cuts.get(key);
      const m0 = mat[a];
      let lo = 0, hi = 1;
      for (let it = 0; it < 10; it++) {
        const t = (lo + hi) / 2;
        if (matAt(pos[a * 3] + (pos[b * 3] - pos[a * 3]) * t, pos[a * 3 + 1] + (pos[b * 3 + 1] - pos[a * 3 + 1]) * t, pos[a * 3 + 2] + (pos[b * 3 + 2] - pos[a * 3 + 2]) * t) === m0) lo = t; else hi = t;
      }
      const v = lerpVert(a, b, (lo + hi) / 2);
      cuts.set(key, v);
      return v;
    };
    // a copy of vertex v coloured m (cut points sit on two colours at once)
    const copyAs = (v, m) => {
      const key = v * 64 + m;
      if (copies.has(key)) return copies.get(key);
      const n = pos.length / 3;
      pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
      for (let s = 0; s < 4; s++) { Bo.push(Bo[v * 4 + s]); W.push(W[v * 4 + s]); }
      mat.push(m); lin.push(lin[v]);
      copies.set(key, n);
      return n;
    };
    const out = [];
    for (let t = 0; t < idx.length; t += 3) {
      let [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      const ma = mat[a], mb = mat[b], mc = mat[c];
      if (ma === mb && mb === mc) { out.push(a, b, c); continue; }
      seams++;
      if (ma !== mb && mb !== mc && ma !== mc) {
        // three colours: cut every edge and meet at the centroid
        const ab = cutPoint(a, b), bc = cutPoint(b, c), ca = cutPoint(c, a);
        const g = pos.length / 3;
        for (let k = 0; k < 3; k++) pos.push((pos[a * 3 + k] + pos[b * 3 + k] + pos[c * 3 + k]) / 3);
        let nx = nrm[a * 3] + nrm[b * 3] + nrm[c * 3], ny = nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1], nz = nrm[a * 3 + 2] + nrm[b * 3 + 2] + nrm[c * 3 + 2];
        const nl = Math.hypot(nx, ny, nz) || 1; nrm.push(nx / nl, ny / nl, nz / nl);
        for (let s = 0; s < 4; s++) { Bo.push(Bo[a * 4 + s]); W.push(W[a * 4 + s]); }
        mat.push(ma); lin.push((lin[a] + lin[b] + lin[c]) / 3);
        for (const [v, m, p0, p1] of [[a, ma, ab, ca], [b, mb, bc, ab], [c, mc, ca, bc]]) {
          const q0 = copyAs(p0, m), q1 = copyAs(p1, m), gg = copyAs(g, m);
          out.push(v, q0, gg, v, gg, q1);
        }
        continue;
      }
      // two colours: rotate so the odd corner comes first, keeping the winding
      if (mb !== ma && mb !== mc) [a, b, c] = [b, c, a];
      else if (mc !== ma && mc !== mb) [a, b, c] = [c, a, b];
      const p = cutPoint(a, b), q = cutPoint(a, c), m1 = mat[a], m2 = mat[b];
      out.push(a, copyAs(p, m1), copyAs(q, m1));
      const p2 = copyAs(p, m2), q2 = copyAs(q, m2);
      out.push(p2, b, c, p2, c, q2);
    }
    idx.length = 0;
    for (const v of out) idx.push(v);
  }
  const nField = pos.length / 3;

  // detail shapes: tessellated, rigid on their bone
  const det = tessellate(prims.filter((p) => p.g === 'detail'), 12, 8);
  const base = nField;
  for (let i = 0; i < det.pos.length / 3; i++) {
    pos.push(det.pos[i * 3], det.pos[i * 3 + 1], det.pos[i * 3 + 2]);
    nrm.push(det.nrm[i * 3], det.nrm[i * 3 + 1], det.nrm[i * 3 + 2]);
    mat.push(det.mat[i]);
  }
  for (const t of det.idx) idx.push(base + t);
  const nAll = pos.length / 3;
  const W2 = new Float32Array(nAll * 4), B2 = new Uint8Array(nAll * 4);
  W2.set(W); B2.set(Bo);
  for (let i = 0; i < det.pos.length / 3; i++) { B2[(base + i) * 4] = det.bone[i]; W2[(base + i) * 4] = 1; }
  const L2 = new Float32Array(nAll); L2.set(lin);

  return {
    look, restJ,
    rest: { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), mat: Uint8Array.from(mat), idx: Uint32Array.from(idx) },
    weights: W2, bones: B2, linear: L2,
    stats: { grid: [nx, ny, nz], vertices: nAll, triangles: idx.length / 3, shapes: prims.length, seams },
  };
}

/* ============================== POSE ============================== */

// A rotation matrix (row-major 9) as a unit quaternion [w, x, y, z].
function quatOf(R) {
  const t = R[0] + R[4] + R[8];
  let w, x, y, z;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (R[7] - R[5]) / s; y = (R[2] - R[6]) / s; z = (R[3] - R[1]) / s; }
  else if (R[0] > R[4] && R[0] > R[8]) { const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2; w = (R[7] - R[5]) / s; x = s / 4; y = (R[1] + R[3]) / s; z = (R[2] + R[6]) / s; }
  else if (R[4] > R[8]) { const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2; w = (R[2] - R[6]) / s; x = (R[1] + R[3]) / s; y = s / 4; z = (R[5] + R[7]) / s; }
  else { const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2; w = (R[3] - R[1]) / s; x = (R[2] + R[6]) / s; y = (R[5] + R[7]) / s; z = s / 4; }
  const l = Math.hypot(w, x, y, z);
  return [w / l, x / l, y / l, z / l];
}

// Each bone's rest-to-pose transform as a dual quaternion [real w,x,y,z, dual w,x,y,z]:
// v' = R v + t with t = o - R o0.
export function boneDualQuats(T) {
  return T.map(({ R, o, o0 }) => {
    const [w, x, y, z] = quatOf(R);
    const tx = o.x - (R[0] * o0.x + R[1] * o0.y + R[2] * o0.z), ty = o.y - (R[3] * o0.x + R[4] * o0.y + R[5] * o0.z), tz = o.z - (R[6] * o0.x + R[7] * o0.y + R[8] * o0.z);
    // dual = 0.5 * (0, t) * real
    return [w, x, y, z, -0.5 * (tx * x + ty * y + tz * z), 0.5 * (tx * w + ty * z - tz * y), 0.5 * (-tx * z + ty * w + tz * x), 0.5 * (tx * y - ty * x + tz * w)];
  });
}

// The skin deformed onto pose J: { pos, nrm, mat, idx } (pos and nrm fresh Float32Arrays;
// mat and idx shared with the rest mesh). Pass `out` to reuse its arrays.
// opts.method: 'dq' (default) blends dual quaternions, which keeps a bent elbow or knee
// round where plain matrix blending ('linear') pinches it.
export function poseSkin(skin, J, out, opts) {
  const T = boneTransforms(skin.restJ, J);
  if (!opts || opts.method !== 'linear') return poseSkinDQ(skin, T, out);
  const { pos: P0, nrm: N0, mat, idx } = skin.rest, W = skin.weights, Bn = skin.bones, n = P0.length / 3;
  const pos = out && out.pos && out.pos.length === P0.length ? out.pos : new Float32Array(P0.length);
  const nrm = out && out.nrm && out.nrm.length === N0.length ? out.nrm : new Float32Array(N0.length);
  for (let v = 0; v < n; v++) {
    const px = P0[v * 3], py = P0[v * 3 + 1], pz = P0[v * 3 + 2], qx = N0[v * 3], qy = N0[v * 3 + 1], qz = N0[v * 3 + 2];
    let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0;
    for (let s = 0; s < 4; s++) {
      const w = W[v * 4 + s];
      if (w === 0) continue;
      const t = T[Bn[v * 4 + s]], R = t.R;
      const dx = px - t.o0.x, dy = py - t.o0.y, dz = pz - t.o0.z;
      x += w * (t.o.x + R[0] * dx + R[1] * dy + R[2] * dz);
      y += w * (t.o.y + R[3] * dx + R[4] * dy + R[5] * dz);
      z += w * (t.o.z + R[6] * dx + R[7] * dy + R[8] * dz);
      a += w * (R[0] * qx + R[1] * qy + R[2] * qz);
      b += w * (R[3] * qx + R[4] * qy + R[5] * qz);
      c += w * (R[6] * qx + R[7] * qy + R[8] * qz);
    }
    const l = Math.hypot(a, b, c) || 1;
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    nrm[v * 3] = a / l; nrm[v * 3 + 1] = b / l; nrm[v * 3 + 2] = c / l;
  }
  return { pos, nrm, mat, idx };
}

function poseSkinDQ(skin, T, out) {
  const Q = boneDualQuats(T);
  const { pos: P0, nrm: N0, mat, idx } = skin.rest, W = skin.weights, Bn = skin.bones, n = P0.length / 3;
  const pos = out && out.pos && out.pos.length === P0.length ? out.pos : new Float32Array(P0.length);
  const nrm = out && out.nrm && out.nrm.length === N0.length ? out.nrm : new Float32Array(N0.length);
  const lin = skin.linear;
  for (let v = 0; v < n; v++) {
    const hl = lin ? lin[v] : 0;
    if (hl >= 1) { linearVertex(skin, T, v, pos, nrm); continue; }
    const q0 = Q[Bn[v * 4]];
    let rw = 0, rx = 0, ry = 0, rz = 0, dw = 0, dx = 0, dy = 0, dz = 0;
    for (let s = 0; s < 4; s++) {
      let w = W[v * 4 + s];
      if (w === 0) continue;
      const q = Q[Bn[v * 4 + s]];
      if (q[0] * q0[0] + q[1] * q0[1] + q[2] * q0[2] + q[3] * q0[3] < 0) w = -w;   // the short way round
      rw += w * q[0]; rx += w * q[1]; ry += w * q[2]; rz += w * q[3];
      dw += w * q[4]; dx += w * q[5]; dy += w * q[6]; dz += w * q[7];
    }
    const l = Math.hypot(rw, rx, ry, rz) || 1;
    rw /= l; rx /= l; ry /= l; rz /= l; dw /= l; dx /= l; dy /= l; dz /= l;
    // translation = 2 * dual * conj(real), vector part
    const tx = 2 * (-dw * rx + dx * rw - dy * rz + dz * ry), ty = 2 * (-dw * ry + dx * rz + dy * rw - dz * rx), tz = 2 * (-dw * rz - dx * ry + dy * rx + dz * rw);
    const rot = (x, y, z) => {
      // v + 2 r x (r x v + w v)
      const cx = ry * z - rz * y + rw * x, cy = rz * x - rx * z + rw * y, cz = rx * y - ry * x + rw * z;
      return [x + 2 * (ry * cz - rz * cy), y + 2 * (rz * cx - rx * cz), z + 2 * (rx * cy - ry * cx)];
    };
    const p = rot(P0[v * 3], P0[v * 3 + 1], P0[v * 3 + 2]), m = rot(N0[v * 3], N0[v * 3 + 1], N0[v * 3 + 2]);
    pos[v * 3] = p[0] + tx; pos[v * 3 + 1] = p[1] + ty; pos[v * 3 + 2] = p[2] + tz;
    const ml = Math.hypot(m[0], m[1], m[2]) || 1;
    nrm[v * 3] = m[0] / ml; nrm[v * 3 + 1] = m[1] / ml; nrm[v * 3 + 2] = m[2] / ml;
    if (hl > 0) {
      // part hem: mix in the linear blend
      linearVertex(skin, T, v, LV, LN, 0);
      let nx = 0, ny = 0, nz = 0;
      for (let a = 0; a < 3; a++) pos[v * 3 + a] += hl * (LV[a] - pos[v * 3 + a]);
      nx = nrm[v * 3] + hl * (LN[0] - nrm[v * 3]); ny = nrm[v * 3 + 1] + hl * (LN[1] - nrm[v * 3 + 1]); nz = nrm[v * 3 + 2] + hl * (LN[2] - nrm[v * 3 + 2]);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nrm[v * 3] = nx / nl; nrm[v * 3 + 1] = ny / nl; nrm[v * 3 + 2] = nz / nl;
    }
  }
  return { pos, nrm, mat, idx };
}

// One vertex by plain linear blending (used for hems inside a dual-quaternion pose), written
// to pos/nrm at slot `at` (default: the vertex's own).
const LV = new Float64Array(3), LN = new Float64Array(3);
function linearVertex(skin, T, v, pos, nrm, at = v) {
  const P0 = skin.rest.pos, N0 = skin.rest.nrm, W = skin.weights, Bn = skin.bones;
  const px = P0[v * 3], py = P0[v * 3 + 1], pz = P0[v * 3 + 2], qx = N0[v * 3], qy = N0[v * 3 + 1], qz = N0[v * 3 + 2];
  let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0;
  for (let s = 0; s < 4; s++) {
    const w = W[v * 4 + s];
    if (w === 0) continue;
    const t = T[Bn[v * 4 + s]], R = t.R, dx = px - t.o0.x, dy = py - t.o0.y, dz = pz - t.o0.z;
    x += w * (t.o.x + R[0] * dx + R[1] * dy + R[2] * dz); y += w * (t.o.y + R[3] * dx + R[4] * dy + R[5] * dz); z += w * (t.o.z + R[6] * dx + R[7] * dy + R[8] * dz);
    a += w * (R[0] * qx + R[1] * qy + R[2] * qz); b += w * (R[3] * qx + R[4] * qy + R[5] * qz); c += w * (R[6] * qx + R[7] * qy + R[8] * qz);
  }
  const l = Math.hypot(a, b, c) || 1;
  pos[at * 3] = x; pos[at * 3 + 1] = y; pos[at * 3 + 2] = z;
  nrm[at * 3] = a / l; nrm[at * 3 + 1] = b / l; nrm[at * 3 + 2] = c / l;
}
