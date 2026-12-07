/*
 * VENDORED from zmhstudio plugins/zmh-3d/island/lib/water.mjs at commit 6db96b4 (the zmh-3d island kit, skill zmh-3d:island).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./island-x.js). Copied by tools/vendor-island.mjs.
 */
// water.mjs - the island's water (zmh-3d island kit, version 1): the sea, the pond, the river and the
// falls as one mesh, a depth map of the sea floor that colours the water by how deep it is, and the
// WebGL2 shaders that draw them, plus the far sea out to the horizon. Moved from Colony Sim's
// src/render.js (ZackHelms.github.io, 2026-12-07) unchanged, so the page draws what it drew before.
//
// waterMesh(isl) -> { pos, kind }: plain arrays, three floats a vertex and one; kind 0 the sea plane
//   (7 km x 6.7 km at y 0, its waves made in the vertex shader), 1 a pond or river cell (a quad at the
//   water's height), 2 the falls (a curtain from the lip to the pond).
// seaDepthTexels(isl) -> Uint8Array(W * H): each cell's ground height mapped from SEA_DEPTH.lo to
//   lo + span onto 0-255, one R8 texel a cell, row 0 at z 0. Sample it linearly, clamped to the edge.
// WATER_VS, waterFS(light), FAR_SEA_VS, farSeaFS(light): GLSL ES 3.00. `light` is the host's lighting
//   snippet, pasted in before the water's own code; it must declare the uniforms uEye, uSun, uMoon,
//   uSunCol, uMoonCol, uAmbSky (vec3) and uTime (float), and a function
//   vec3 light(vec3 worldPos, vec3 normal, vec3 albedo) that lights and fogs a surface.
//   The water shader also takes uVP (mat4), uDepth (the depth map) and uMap (vec4: the map's x0, z0,
//   width, height in metres); attributes aPos (location 0) and aK (location 1, the kind). It blends
//   (it writes alpha), so draw it after the opaque pass. The far sea takes uInvVP (mat4) and uRing
//   (vec3[16]: the sky's horizon colour at 16 compass bearings, east = +x, north = -z) and draws a
//   full-screen triangle (gl_VertexID 0-2, no attributes) at the far plane with depth func LEQUAL,
//   after the sky and before the water.
import { COVER } from './island-terrain.js';

export const WATER_VERSION = 1;
export const SEA_DEPTH = { lo: -30, span: 60 };   // the depth map's range in metres (waterFS: * 60 - 30)

export function seaDepthTexels(isl) {
  const W = isl.W, H = isl.H;
  const dpx = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) dpx[i] = Math.max(0, Math.min(255, (isl.h[i] + 30) / 60 * 255));
  return dpx;
}

export function waterMesh(isl) {
  const W = isl.W, H = isl.H, C = isl.CELL;
  const wp = [], wk = [];
  const quad = (x0, z0, x1, z1, y, k) => { wp.push(x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z0, x1, y, z1, x0, y, z1); for (let i = 0; i < 6; i++) wk.push(k); };
  quad(-3000, -3000, 4000, 3700, 0, 0);
  const pondY = isl.falls.bottom.y + 0.1;
  for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
    const k = isl.cover[cz * W + cx]; if (k !== COVER.POND && k !== COVER.RIVER) continue;
    const y = k === COVER.POND ? pondY : Math.max(0.05, isl.h[cz * W + cx] + 0.45);
    quad(cx * C, cz * C, cx * C + C, cz * C + C, y, 1);
  }
  { // the falls: a curtain from the lip to the pond
    const t = isl.falls.top, b = isl.falls.bottom, dx = t.x - b.x, dz = t.z - b.z, L = Math.hypot(dx, dz) || 1, sx = -dz / L * 2.2, sz = dx / L * 2.2;
    const lip = { x: b.x + dx / L * 4, z: b.z + dz / L * 4 };
    const v = [[lip.x - sx, t.y + 0.4, lip.z - sz], [lip.x + sx, t.y + 0.4, lip.z + sz], [b.x - sx * 1.2, b.y, b.z - sz * 1.2], [b.x + sx * 1.2, b.y, b.z + sz * 1.2]];
    for (const q of [0, 2, 1, 1, 2, 3]) { wp.push(...v[q]); wk.push(2); }
  }
  return { pos: wp, kind: wk };
}

export const WATER_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in float aK;
uniform mat4 uVP; uniform float uTime; out vec3 vW; out float vK;
void main(){ vec3 p = aPos; if (aK < 0.5) p.y += 0.05 * sin(p.x * 0.11 + uTime * 0.9) * cos(p.z * 0.13 + uTime * 0.7); vW = p; vK = aK; gl_Position = uVP * vec4(p, 1.0); }`;
export const waterFS = (light) => `#version 300 es
precision highp float;
in vec3 vW; in float vK; out vec4 o;
${light}
uniform sampler2D uDepth; uniform vec4 uMap;
void main(){
  vec2 uv = (vW.xz - uMap.xy) / uMap.zw; float ground = texture(uDepth, uv).r * 60.0 - 30.0;
  float depth = max(vW.y - ground, 0.0);
  vec3 deep = vec3(0.03, 0.18, 0.32), shallow = vec3(0.18, 0.55, 0.6);
  if (vK > 1.5) { // the falls
    float s = fract(vW.y * 0.6 + uTime * 2.6 + sin(vW.x * 3.0) * 0.3);
    vec3 c = mix(vec3(0.75, 0.88, 0.95), vec3(0.95), step(0.6, s));
    o = vec4(pow(light(vW, vec3(0.0, 0.3, 1.0), c), vec3(1.0/2.2)), 0.85); return;
  }
  vec3 V = normalize(uEye - vW);
  float fres = pow(1.0 - max(V.y, 0.0), 3.0);
  vec3 c = mix(shallow, deep, clamp(depth / 6.0, 0.0, 1.0));
  vec3 N = normalize(vec3(0.04 * sin(vW.x * 0.7 + uTime * 1.3), 1.0, 0.04 * cos(vW.z * 0.6 + uTime * 1.1)));
  float sp = pow(max(dot(reflect(-uSun, N), V), 0.0), 80.0);
  float mp = pow(max(dot(reflect(-uMoon, N), V), 0.0), 80.0);
  c = light(vW, N, c) + uSunCol * sp * 0.8 + uMoonCol * mp * 0.8 + uAmbSky * fres * 0.4;
  float foam = smoothstep(0.35, 0.0, depth) * (0.5 + 0.5 * sin(uTime * 2.0 + vW.x * 0.5 + vW.z * 0.3));
  c = mix(c, vec3(0.9), foam * 0.5);
  o = vec4(pow(c, vec3(1.0/2.2)), clamp(0.55 + depth * 0.15 + fres * 0.3, 0.0, 0.94));
}`;
/* The far sea: the sea beyond the sea mesh, out to the horizon. zmh-sky shades every direction below the
   horizon black (it is ground to the kit), and the sea mesh ends a few km out, so without this
   a black band shows between the far water and the sky, wider the higher the camera. A
   full-screen triangle at the far plane (LEQUAL, after the sky, before the water) shades only
   background pixels whose ray points down: the ray meets y = 0, that point is lit and fogged as
   the water is, then blended into the sky's own horizon colour at that compass bearing
   (uRing, 16 bearings, east = +x, north = -z) as the distance grows past the mesh, so the sea
   meets the sky with no seam. */
export const FAR_SEA_VS = `#version 300 es
uniform mat4 uInvVP; out vec3 vRay;
vec3 unp(vec3 p){ vec4 h = uInvVP * vec4(p, 1.0); return h.xyz / h.w; }
void main(){
  vec2 ndc = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(ndc, 1.0, 1.0);
  vRay = unp(vec3(ndc, 1.0)) - unp(vec3(ndc, -1.0));
}`;
export const farSeaFS = (light) => `#version 300 es
precision highp float;
in vec3 vRay; out vec4 o;
${light}
uniform vec3 uRing[16];
void main(){
  vec3 d = normalize(vRay);
  if (d.y > -1e-5) discard;
  float t = uEye.y / -d.y; vec3 W = vec3(uEye.x + d.x * t, 0.0, uEye.z + d.z * t);
  vec3 V = -d, N = normalize(vec3(0.04 * sin(W.x * 0.7 + uTime * 1.3), 1.0, 0.04 * cos(W.z * 0.6 + uTime * 1.1)));
  float fres = pow(1.0 - max(V.y, 0.0), 3.0);
  float sp = pow(max(dot(reflect(-uSun, N), V), 0.0), 80.0), mp = pow(max(dot(reflect(-uMoon, N), V), 0.0), 80.0);
  vec3 c = light(W, N, vec3(0.03, 0.18, 0.32)) + uSunCol * sp * 0.8 + uMoonCol * mp * 0.8 + uAmbSky * fres * 0.4;
  float a = atan(d.x, -d.z) / 6.2831853 * 16.0; a = a < 0.0 ? a + 16.0 : a;
  int i = int(floor(a)) & 15; vec3 hz = mix(uRing[i], uRing[(i + 1) & 15], fract(a));
  c = mix(c, hz, smoothstep(4500.0, 40000.0, t));
  o = vec4(pow(max(c, 0.0), vec3(1.0/2.2)), 1.0);
}`;
