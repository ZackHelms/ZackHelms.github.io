/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/shaders.mjs at commit 8ba7736 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// shaders.mjs - reference GLSL ES 3.00 for drawing zmh-materials meshes (logs, boards, rocks, roofs,
// whole structures) on a WebGL2 host, instanced. lib/gl.mjs builds its program from these; a host
// with its own renderer can lift them.
//
// Lighting is the host's: the fragment shader ends in
//   vec3 matLight(vec3 W, vec3 N, vec3 V, vec3 albedo, vec4 m)   // m = rough, 0, ao, 0
// returning display-encoded colour (zmh-flora's floraLight has the same shape, so one host chunk can
// define both). MAT_LIGHT_DEFAULT is a sun + sky model on uSun, uSunCol, uAmbSky, uAmbGround
// (linear colours). The camera is uMatEye.
//
// Per vertex (lib/mesh.mjs): aPos, aN, aT, aUV (tiles), aAO, aCol (a linear multiplier on the map).
// Per instance: iP = x, y, z, yaw; iS = scale, tilt, 0, 0; iC = tint (linear multiplier), 0.
// The transform is lib/mesh.mjs placeMesh's: p' = iP.xyz + Ry(yaw) Rz(tilt) (p * scale).

export const MAT_LIGHT_DEFAULT = /* glsl */ `
uniform vec3 uSun, uSunCol, uAmbSky, uAmbGround;
vec3 matLight(vec3 W, vec3 N, vec3 V, vec3 alb, vec4 m) {
  float d = max(dot(N, uSun), 0.0);
  vec3 amb = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5) * m.z;
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(N, H), 0.0), mix(64.0, 4.0, m.x)) * (1.0 - m.x) * 0.25 * d;
  vec3 c = alb * (amb + uSunCol * d * mix(1.0, 0.6 + 0.4 * m.z, 0.5)) + uSunCol * spec;
  c = c / (1.0 + c * 0.15);
  return pow(c, vec3(1.0 / 2.2));
}`;

export const MAT_VS = /* glsl */ `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aT;
layout(location=3) in vec2 aUV; layout(location=4) in float aAO; layout(location=5) in vec3 aCol;
layout(location=6) in vec4 iP; layout(location=7) in vec4 iS; layout(location=8) in vec4 iC;
uniform mat4 uVP;
out vec3 vW, vN, vT, vC; out vec2 vUV; out float vAO;
vec3 matPlace(vec3 p, float ct, float st, float cy, float sy) {
  p = vec3(p.x * ct - p.y * st, p.x * st + p.y * ct, p.z);
  return vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
}
void main() {
  float ct = cos(iS.y), st = sin(iS.y), cy = cos(iP.w), sy = sin(iP.w);
  vW = iP.xyz + matPlace(aPos * iS.x, ct, st, cy, sy);
  vN = matPlace(aN, ct, st, cy, sy); vT = matPlace(aT, ct, st, cy, sy);
  vUV = aUV; vAO = aAO; vC = aCol * iC.rgb;
  gl_Position = uVP * vec4(vW, 1.0);
}`;

export const matFS = (light = MAT_LIGHT_DEFAULT) => /* glsl */ `#version 300 es
precision highp float;
in vec3 vW, vN, vT, vC; in vec2 vUV; in float vAO;
uniform sampler2D uAlb, uNrm, uMat; uniform vec3 uMatEye;
out vec4 o;
${light}
void main() {
  vec3 N = normalize(vN), T = normalize(vT - N * dot(N, vT)), B = cross(N, T);
  vec3 tn = texture(uNrm, vUV).xyz * 2.0 - 1.0;
  vec3 n = normalize(T * tn.x + B * tn.y + N * max(tn.z, 0.05));
  vec3 alb = texture(uAlb, vUV).rgb * vC;              // sRGB texture: read back linear
  vec4 m = texture(uMat, vUV);
  o = vec4(matLight(vW, n, normalize(uMatEye - vW), alb, vec4(m.r, 0.0, m.b * vAO, 0.0)), 1.0);
}`;
