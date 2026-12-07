/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/skin-gpu.mjs at commit 7c23281 (the zmh-anim kit, skill zmh-anim:humanoid-appearance).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// skin-gpu.mjs - technique B (body-skinned.mjs) posed on the GPU: the skin's rest mesh is
// uploaded once and a vertex shader deforms it, so a frame costs the CPU 35 bone
// transforms per figure (17 body bones and 18 finger and thumb bones) instead of a pass over ~40k vertices.
//
//  1. buildSkin(look) once per look (the slow part; cache it).
//  2. Upload, per vertex: skin.rest.pos, skin.rest.nrm, skin.bones (4, as floats),
//     skin.weights (4), skin.linear (1) and a colour from lookColors(look)[skin.rest.mat[v]];
//     skin.rest.idx is the index buffer (Uint32: use UNSIGNED_INT).
//  3. Every frame and figure: packSkinBones(skin, J, buf) and upload buf to the uniform
//     array SKIN_GLSL declares (gl.uniform4fv(loc, buf)), then draw.
//  4. In the vertex shader, paste SKIN_GLSL and call
//     zmhSkin(aPos, aNrm, aBones, aWeights, aLinear, P, N) for the posed position and normal.
//
// The shader is the same blend poseSkin does on the CPU: dual quaternions, with a vertex's
// skin.linear share (hems) mixed toward plain linear blending. skinVertexPacked is that
// shader written in JS, so tests can prove the packing and the GLSL arithmetic against
// poseSkin without a GPU.
//
// Layout: SKIN_VEC4_PER_BONE (5) vec4s per bone, bones in prims.mjs BODY_BONES order:
//  [0] the rotation as a quaternion (w, x, y, z)
//  [1] the dual part (w, x, y, z): v' = R v + t
//  [2..4] the rows of R with t in .w, for the linear blend
//
// MIT License, Copyright (c) 2026 Zack Helms.

import { BODY_BONES } from './anim-prims.js';
import { boneTransforms, boneDualQuats } from './anim-skinned.js';

export const SKIN_VEC4_PER_BONE = 5;
export const SKIN_BONE_COUNT = BODY_BONES.length;
export const SKIN_UNIFORM_FLOATS = SKIN_BONE_COUNT * SKIN_VEC4_PER_BONE * 4;

// Pack pose J's bone transforms for skin into buf (a Float32Array of SKIN_UNIFORM_FLOATS;
// a fresh one when omitted). Returns buf.
export function packSkinBones(skin, J, buf) {
  const out = buf && buf.length === SKIN_UNIFORM_FLOATS ? buf : new Float32Array(SKIN_UNIFORM_FLOATS);
  const T = boneTransforms(skin.restJ, J), Q = boneDualQuats(T);
  for (let b = 0; b < T.length; b++) {
    const { R, o, o0 } = T[b], q = Q[b], k = b * SKIN_VEC4_PER_BONE * 4;
    for (let i = 0; i < 8; i++) out[k + i] = q[i];
    const t = [o.x - (R[0] * o0.x + R[1] * o0.y + R[2] * o0.z), o.y - (R[3] * o0.x + R[4] * o0.y + R[5] * o0.z), o.z - (R[6] * o0.x + R[7] * o0.y + R[8] * o0.z)];
    for (let r = 0; r < 3; r++) {
      out[k + 8 + r * 4] = R[r * 3]; out[k + 9 + r * 4] = R[r * 3 + 1]; out[k + 10 + r * 4] = R[r * 3 + 2]; out[k + 11 + r * 4] = t[r];
    }
  }
  return out;
}

// GLSL ES 3.00, for a vertex shader. Declares the uniform array uSkinBones and the function
// zmhSkin. Bones arrive as floats (vec4) so the attribute can be a plain float buffer.
export const SKIN_GLSL = `
uniform vec4 uSkinBones[${SKIN_BONE_COUNT * SKIN_VEC4_PER_BONE}];
void zmhSkin(vec3 p, vec3 n, vec4 bones, vec4 w, float lin, out vec3 P, out vec3 N){
  int b0 = int(bones.x + 0.5) * ${SKIN_VEC4_PER_BONE};
  vec4 q0 = uSkinBones[b0];
  vec4 qr = vec4(0.0), qd = vec4(0.0);
  vec3 lp = vec3(0.0), ln = vec3(0.0);
  for (int s = 0; s < 4; s++) {
    float ws = w[s];
    if (ws == 0.0) continue;
    int k = int(bones[s] + 0.5) * ${SKIN_VEC4_PER_BONE};
    vec4 r = uSkinBones[k], d = uSkinBones[k + 1];
    vec4 m0 = uSkinBones[k + 2], m1 = uSkinBones[k + 3], m2 = uSkinBones[k + 4];
    lp += ws * vec3(dot(m0, vec4(p, 1.0)), dot(m1, vec4(p, 1.0)), dot(m2, vec4(p, 1.0)));
    ln += ws * vec3(dot(m0.xyz, n), dot(m1.xyz, n), dot(m2.xyz, n));
    float sw = dot(r, q0) < 0.0 ? -ws : ws;   // the short way round
    qr += sw * r; qd += sw * d;
  }
  float l = length(qr); qr /= l; qd /= l;
  float rw = qr.x, dw = qd.x; vec3 rv = qr.yzw, dv = qd.yzw;
  vec3 t = 2.0 * (rw * dv - dw * rv + cross(rv, dv));
  vec3 dp = p + 2.0 * cross(rv, cross(rv, p) + rw * p) + t;
  vec3 dn = n + 2.0 * cross(rv, cross(rv, n) + rw * n);
  P = mix(dp, lp, lin);
  N = normalize(mix(normalize(dn), normalize(ln), lin));
}
`;

// The shader in JS: vertex v of skin posed by a packed buffer, as { p: [x,y,z], n: [x,y,z] }.
// For tests; poseSkin is the CPU path to use.
export function skinVertexPacked(skin, U, v) {
  const P0 = skin.rest.pos, N0 = skin.rest.nrm, W = skin.weights, B = skin.bones, lin = skin.linear ? skin.linear[v] : 0;
  const p = [P0[v * 3], P0[v * 3 + 1], P0[v * 3 + 2]], n = [N0[v * 3], N0[v * 3 + 1], N0[v * 3 + 2]];
  const at = (k) => [U[k * 4], U[k * 4 + 1], U[k * 4 + 2], U[k * 4 + 3]];
  const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nz = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const q0 = at(B[v * 4] * SKIN_VEC4_PER_BONE);
  const qr = [0, 0, 0, 0], qd = [0, 0, 0, 0], lp = [0, 0, 0], ln = [0, 0, 0];
  for (let s = 0; s < 4; s++) {
    const ws = W[v * 4 + s];
    if (ws === 0) continue;
    const k = B[v * 4 + s] * SKIN_VEC4_PER_BONE, r = at(k), d = at(k + 1), m = [at(k + 2), at(k + 3), at(k + 4)];
    for (let i = 0; i < 3; i++) {
      lp[i] += ws * (m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] + m[i][3]);
      ln[i] += ws * (m[i][0] * n[0] + m[i][1] * n[1] + m[i][2] * n[2]);
    }
    const sw = dot4(r, q0) < 0 ? -ws : ws;
    for (let i = 0; i < 4; i++) { qr[i] += sw * r[i]; qd[i] += sw * d[i]; }
  }
  const l = Math.hypot(...qr);
  for (let i = 0; i < 4; i++) { qr[i] /= l; qd[i] /= l; }
  const rw = qr[0], dw = qd[0], rv = qr.slice(1), dv = qd.slice(1), c = cross(rv, dv);
  const t = [0, 1, 2].map((i) => 2 * (rw * dv[i] - dw * rv[i] + c[i]));
  const rot = (x) => { const a = cross(rv, x), b = cross(rv, [a[0] + rw * x[0], a[1] + rw * x[1], a[2] + rw * x[2]]); return [x[0] + 2 * b[0], x[1] + 2 * b[1], x[2] + 2 * b[2]]; };
  const dp = rot(p), dn = nz(rot(n)), lnn = nz(ln);
  return {
    p: [0, 1, 2].map((i) => dp[i] + t[i] + lin * (lp[i] - dp[i] - t[i])),
    n: nz([0, 1, 2].map((i) => dn[i] + lin * (lnn[i] - dn[i]))),
  };
}
