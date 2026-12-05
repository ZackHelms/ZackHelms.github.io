/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/shaders.mjs at commit 9eaa9e1 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// shaders.mjs - reference GLSL ES 3.00 for drawing zmh-flora plants on a WebGL2 host: the plant
// meshes (LOD0-LOD2, bark and leaves and cards), the impostor (LOD3), and grass. lib/gl.mjs builds
// programs from these; a host with its own renderer can lift them.
//
// Lighting is the host's: every fragment shader ends in
//   vec3 floraLight(vec3 W, vec3 N, vec3 V, vec3 albedo, vec4 m)   // m = rough, translucency, ao, kind
// and returns display-encoded colour. The flora shaders' own uniforms are prefixed uFlora where a
// host's lighting chunk might declare the same name (the camera is uFloraEye). FLORA_LIGHT_DEFAULT is a sun + sky + translucency model on
// the uniforms uSun, uSunCol, uAmbSky, uAmbGround (linear colours); pass your own to match a scene.
//
// LOD crossfade: an instance in a hand-off band is drawn at both levels, each discarding a
// complementary half of a screen-space dither (floraDither), so levels swap without a pop and
// without blending. Alpha-tested foliage keeps its coverage when minified (floraCoverage): the
// alpha is sharpened by the mip level, so distant crowns do not go thin.

import { WIND_GLSL } from './flora-wind.js';
import { GRASS_GLSL } from './flora-grass.js';

export const FLORA_LIGHT_DEFAULT = /* glsl */ `
uniform vec3 uSun, uSunCol, uAmbSky, uAmbGround;
vec3 floraLight(vec3 W, vec3 N, vec3 V, vec3 alb, vec4 m) {
  float d = max(dot(N, uSun), 0.0);
  vec3 amb = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5) * m.z;
  // leaves let light through: lit from behind, the far face glows in the leaf's own colour
  float back = max(dot(-N, uSun), 0.0) * m.y * (0.5 + 0.5 * pow(max(dot(-V, uSun), 0.0), 4.0));
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(N, H), 0.0), mix(64.0, 4.0, m.x)) * (1.0 - m.x) * 0.25 * d;
  vec3 c = alb * (amb + uSunCol * (d * mix(1.0, 0.6 + 0.4 * m.z, 0.5) + back * 0.8)) + uSunCol * spec;
  c = c / (1.0 + c * 0.15);
  return pow(c, vec3(1.0 / 2.2));
}`;

const COMMON = /* glsl */ `
float floraDither(vec2 fc) {        // 4x4 Bayer, 0..1
  ivec2 p = ivec2(fc) & 3;
  int i = p.x + p.y * 4;
  int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(b[i]) + 0.5) / 16.0;
}
// fade > 0: keep the first fade of the dither; fade < 0: keep the rest. |fade| = 1 keeps all.
bool floraFadeOut(float fade, vec2 fc) {
  float d = floraDither(fc);
  return fade >= 0.0 ? d > fade : d <= 1.0 + fade;
}
float floraCoverage(float a, vec2 uv, vec2 texSize, float cutoff) {
  vec2 dx = dFdx(uv * texSize), dy = dFdy(uv * texSize);
  float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  return (a - cutoff) / max(fwidth(a), 1e-4) * 0.5 + 0.5 + mip * 0.12;
}
vec3 floraLin(vec3 c) { return pow(c, vec3(2.2)); }
`;

// Plant meshes. Per vertex: aPos, aN, aT, aUV, aAO, aWind (lib/mesh.mjs). Per instance: iP = x, y,
// z, yaw; iS = scale, fade (see COMMON), tint (0..1), unused.
export const PLANT_VS = /* glsl */ `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aT;
layout(location=3) in vec2 aUV; layout(location=4) in float aAO; layout(location=5) in vec4 aWind;
layout(location=6) in vec4 iP; layout(location=7) in vec4 iS;
uniform mat4 uVP; uniform float uH;
out vec3 vW, vN, vT; out vec2 vUV; out float vAO, vFade, vTint;
${WIND_GLSL}
void main() {
  float c = cos(iP.w), s = sin(iP.w);
  mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vec3 n = R * aN;
  vec3 p = floraWindTree(R * aPos * iS.x, n, aWind, uH * iS.x, iP.xz);
  vW = iP.xyz + p; vN = n; vT = R * aT; vUV = aUV; vAO = aAO; vFade = iS.y; vTint = iS.z;
  gl_Position = uVP * vec4(vW, 1.0);
}`;

export const plantFS = (light = FLORA_LIGHT_DEFAULT) => /* glsl */ `#version 300 es
precision highp float;
in vec3 vW, vN, vT; in vec2 vUV; in float vAO, vFade, vTint;
uniform sampler2D uAlb, uNrm, uMat; uniform vec2 uTexSize;
uniform float uCutoff, uKind; uniform vec3 uBackTint, uFloraEye;
out vec4 o;
${COMMON}
${light}
void main() {
  if (floraFadeOut(vFade, gl_FragCoord.xy)) discard;
  vec4 a = texture(uAlb, vUV);
  if (uCutoff > 0.0 && floraCoverage(a.a, vUV, uTexSize, uCutoff) < 0.5) discard;
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N));
  vec3 V = normalize(uFloraEye - vW);
  vec3 alb = floraLin(a.rgb);
  float side = 1.0;
  if (!gl_FrontFacing) { N = -N; side = -1.0; alb *= uBackTint; }
  vec3 B = cross(N, T) * side;
  vec3 m = texture(uNrm, vUV).xyz * 2.0 - 1.0;
  N = normalize(T * m.x + B * m.y + N * m.z);
  vec4 mt = texture(uMat, vUV);
  alb *= mix(0.88, 1.12, vTint);
  o = vec4(floraLight(vW, N, V, alb, vec4(mt.r, mt.g, mt.b * vAO, uKind)), 1.0);
}`;

// The impostor: a camera-facing quad per instance (aQ = corner -1..1), its picture blended from
// the two atlas cells either side of the camera's azimuth at the nearest baked elevation.
// uLayout = azimuths, elevation count, cols, rows; uElev = the elevations in radians (up to 4);
// uImp = centre (plant-local, xyz) and extent.
export const IMPOSTOR_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 aQ;
layout(location=6) in vec4 iP; layout(location=7) in vec4 iS;
uniform mat4 uVP; uniform vec3 uFloraEye; uniform vec4 uLayout, uImp, uElev; uniform float uH;
out vec2 vUV0, vUV1; out float vW1, vFade, vTint, vYaw; out vec3 vW;
${WIND_GLSL}
vec2 cellUV(float cell, vec2 q) {
  float col = mod(cell, uLayout.z), row = floor(cell / uLayout.z);
  return (vec2(col, row) + vec2(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5)) / uLayout.zw;
}
void main() {
  vec3 C = iP.xyz + uImp.xyz * iS.x;
  float c = cos(iP.w), s = sin(iP.w);
  vec3 toCam = normalize(uFloraEye - C);
  // the camera's direction in the plant's own frame (undo the yaw)
  vec3 f = vec3(c * toCam.x - s * toCam.z, toCam.y, s * toCam.x + c * toCam.z);
  float el = asin(clamp(f.y, -1.0, 1.0)), ei = 0.0, best = 1e9;
  for (int i = 0; i < 4; i++) { if (float(i) >= uLayout.y) break; float d = abs(uElev[i] - el); if (d < best) { best = d; ei = float(i); } }
  float az = atan(f.z, f.x); if (az < 0.0) az += 6.2831853;
  float fa = az / 6.2831853 * uLayout.x, a0 = floor(fa);
  vW1 = fa - a0;
  float c0 = ei * uLayout.x + mod(a0, uLayout.x), c1 = ei * uLayout.x + mod(a0 + 1.0, uLayout.x);
  vUV0 = cellUV(c0, aQ); vUV1 = cellUV(c1, aQ);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam)), up = cross(toCam, right);
  float E = uImp.w * iS.x;
  vec3 p = C + (right * aQ.x + up * aQ.y) * E;
  // main bending only: the quad's top leans with the wind as the mesh's crown would
  vec3 local = p - iP.xyz;
  p = iP.xyz + floraWindTree(local, vec3(0.0), vec4(0.0), uH * iS.x, iP.xz);
  vW = p; vFade = iS.y; vTint = iS.z; vYaw = iP.w;
  gl_Position = uVP * vec4(p, 1.0);
}`;

export const impostorFS = (light = FLORA_LIGHT_DEFAULT) => /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV0, vUV1; in float vW1, vFade, vTint, vYaw; in vec3 vW;
uniform sampler2D uAlb, uNrm, uMat; uniform vec2 uTexSize; uniform vec3 uFloraEye;
out vec4 o;
${COMMON}
${light}
void main() {
  if (floraFadeOut(vFade, gl_FragCoord.xy)) discard;
  // the two views either side of the camera, blended by angle (texels the other view does not
  // cover fall back to the one that does, so the crown never thins between views)
  vec4 a0 = texture(uAlb, vUV0), a1 = texture(uAlb, vUV1);
  float w = vW1;
  if (a0.a < 0.05) w = 1.0; else if (a1.a < 0.05) w = 0.0;
  vec4 a = mix(a0, a1, w);
  if (floraCoverage(a.a, vUV0, uTexSize, 0.5) < 0.5) discard;
  vec4 nn = mix(texture(uNrm, vUV0), texture(uNrm, vUV1), w), mt = mix(texture(uMat, vUV0), texture(uMat, vUV1), w);
  vec3 n = normalize(nn.xyz * 2.0 - 1.0);
  float c = cos(vYaw), s = sin(vYaw);
  vec3 N = normalize(vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z));
  vec3 alb = floraLin(a.rgb) * mix(0.88, 1.12, vTint);
  o = vec4(floraLight(vW, N, normalize(uFloraEye - vW), alb, vec4(mt.r, mt.g, mt.b, 2.0)), 1.0);
}`;

// Grass: one static mesh holds a whole patch (lib/grass.mjs); per vertex aB0 = x, z, height,
// width; aB1 = facing, lean, tint, phase; aST = across, along. Per instance (a patch on the
// ground): iG = x0, y0, z0, scale; iSl = dy/dx, dy/dz, unused, unused (the ground's slope, so
// blades follow it).
export const GRASS_VS = /* glsl */ `#version 300 es
layout(location=0) in vec4 aB0; layout(location=1) in vec4 aB1; layout(location=2) in vec2 aST;
layout(location=6) in vec4 iG; layout(location=7) in vec4 iSl;
uniform mat4 uVP; uniform vec3 uFocus; uniform float uRadius;
out vec3 vW, vN; out float vT, vTint, vAO;
${WIND_GLSL}
${GRASS_GLSL}
void main() {
  vec2 xz = iG.xz + aB0.xy;
  float y0 = iG.y + iSl.x * aB0.x + iSl.y * aB0.y;
  // blades shrink away to nothing at the edge of the grass radius
  float r = length(xz - uFocus.xz) / uRadius, k = 1.0 - smoothstep(0.75, 1.0, r);
  vec4 b0 = vec4(aB0.xy, aB0.z * iG.w * k, aB0.w * (0.6 + 0.4 * k));
  vec3 p = floraBlade(b0, aB1, aST, xz);
  vW = vec3(xz.x + p.x, y0 + p.y, xz.y + p.z);
  vN = floraBladeNormal; vT = aST.y; vTint = aB1.z; vAO = 0.45 + 0.55 * aST.y;
  gl_Position = uVP * vec4(vW, 1.0);
}`;

export const grassFS = (light = FLORA_LIGHT_DEFAULT) => /* glsl */ `#version 300 es
precision highp float;
in vec3 vW, vN; in float vT, vTint, vAO;
uniform vec3 uBase, uTip, uDry, uFloraEye;
out vec4 o;
${light}
void main() {
  vec3 N = normalize(vN); vec3 V = normalize(uFloraEye - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec3 c = mix(uBase, uTip, smoothstep(0.0, 1.0, vT * (0.8 + 0.4 * fract(vTint * 7.0))));
  if (vTint >= 1.5) c = mix(c, uDry, 0.7);
  else c *= mix(0.85, 1.15, vTint);
  o = vec4(floraLight(vW, N, V, c, vec4(0.6, 0.55, vAO, 3.0)), 1.0);
}`;
