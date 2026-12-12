// render.js — hand-written WebGL2. Terrain is the heightfield the settlers walk on, smooth-shaded
// and textured with zmh-materials' ground (sand, wet sand, turf, soil, gravel, basalt splatted per
// corner); rocks, stumps, logs, stones and the buildings are zmh-materials meshes (src/mat-*.js,
// vendored), a building drawn part by part as it goes up; a few props are still boxes. Trees, bushes and grass are
// zmh-flora plants (src/flora-*.js, vendored; grown by src/flora-host.js). Settlers are zmh-anim skinned meshes
// posed on the GPU (bodies.js, anim-skin-gpu.js), drawn as instanced capsules over their rigs
// (the Combat Simulator approach) until their skin is built. It only reads the simulation.
// The sky is zmh-sky's (src/sky.js, generated): its sun, moon and ambient light the scene.
// This file is the only place a calendar date exists; the sim stays date-free.
import { CELL, COVER, heightAt, standAt } from './island-terrain.js';
import { WATER_VS, waterFS, FAR_SEA_VS, farSeaFS, waterMesh, seaDepthTexels } from './island-water.js';
import { BUILDINGS, WATER_AT, STILL_RIM } from './data.js';
import { stairTreads, STAIR } from './steps.js';
import { patchesOf, PATCH } from './patches.js';
import { ZMH_SKY, SKY_DATA, ZMH_SKY_WEBGL } from './sky.js';
import { DAY, built } from './sim.js';
import { lookColors } from './anim-figure.js';
import { SKIN_GLSL, SKIN_UNIFORM_FLOATS, packSkinBones } from './anim-skin-gpu.js';
import { TOOL_MATERIALS, toolMesh } from './handtools.js';
import { BOAT_MATERIALS, boatMesh, oarMesh, oarFrame } from './boat-rowboat.js';
import { BOAT, CRATE } from './boat.js';
import { workBoxes, workTools, carryLayout, carryStyle } from './rig.js';
import { bucketHang } from './anim-moves.js';
import { potsOf } from './brain.js';
import { campfireParticles, campfireParticlesInstances, CAMPFIRE_PARTICLES_SHADERS, CAMPFIRE_PARTICLES_QUAD } from './campfire-particles.js';
import { campfireBoxesLight, CAMPFIRE_BOXES_GLSL } from './campfire-boxes.js';
import { createFloraGL } from './flora-gl.js';
import { makeWind } from './flora-wind.js';
import { grassPatch } from './flora-grass.js';
import { GRASSES } from './flora-species.js';
import { FLORA_JOBS, startFlora } from './flora-host.js';
import { createMaterialsGL } from './mat-gl.js';
import { rockMesh } from './mat-rocks.js';
import { logMesh, plankMesh, stumpMesh } from './mat-lumber.js';
import { structureParts, partMesh, partKey, structureMesh, shutterMesh } from './mat-structures.js';
import { groundMaps, groundTextures, groundAniso, bindGround, GROUND_GLSL } from './mat-ground.js';
import { logLen, logR, isLog, isStone, STONES, sortKeys, addTo, rockBlocks, PLANK } from './materials.js';
import { STRUCTURES, DECK_TOP, BENCH_TOP, VENT, VENT_OPTS } from './structures.js';
import { windowsOf } from './comfort.js';
import { partsOf, shownOf } from './pier.js';
import { ST, DONE, PATH, segFrame, segDist, edgeLogs, blockAt, pathWaiting } from './paths.js';
import { fallenPieces, treePieces, treeLimbs, limbPieces, pierDeckAt } from './trees.js';
import { hewnMesh } from './mat-hewn.js';
import { lashMesh, coilMesh } from './mat-rope.js';
import { caskMesh, potMesh, cupMesh, bucketMesh, stillMesh, tubMesh, VESSELS, BUCKET_MAKING } from './mat-vessels.js';

// Plan colonysimc's calls (the CD's to overrule):
// The sky's observer and day 1 are the island's place (sim.place, climate.js: a random latitude per island,
// the CD, 2026-12-10), at 150°W; day 1 is 5 July 2027, two days after a new moon.
const SKY_LON = -150;
const SKY_FRAME = { east: [1, 0, 0], up: [0, 1, 0], north: [0, 0, -1] }; // the island's own compass: +x east, +y up, -z north
// Tuned against screenshots: the July sun at 15°S stands 52° up in the north at noon and the
// land rises northward, away from it, so the sun and ambient gains are what keep midday as
// bright as the old overhead sun.
const SUN_GAIN = 1.8;                                                     // sunlight on the scene, x the kit's sun colour
const AMB_GAIN = 1.4;                                                     // sky ambient, x the kit's ambient
const NIGHT_FLOOR = [0.035, 0.042, 0.075];                                // a moonless night still shows the settlers (a watched sim)
// The wind (CD, 2026-12-05: "a random windspeed and wind direction ... so that observing the trees
// and leaves gives a slight indication of which direction the wind is blowing"). Its speed and its
// direction wander at random, on the frame's real seconds like the campfire, so it does not race at
// 16x. Mostly light (the plants then only sway, a tenth of a gale's; zmh-flora's CALM), with spells
// of a fresh breeze in which crowns lean, limbs push and leaves trail downwind. Where it blows from
// starts in the trade wind's quarter at 15 deg S, the east-south-east (assumed, not decided), turned
// up to 35 deg either way by the island's seed, and wanders up to 45 deg either way over minutes.
// The generator is zmh-flora's makeWind (it began here); this is the island's prevailing direction.
const TRADE_WIND = [-0.924, -0.383];                                      // toward x- and a little z-
// The graphics levels. Everything the renderer does differently for a slower device is a field
// here, and nothing reads the device itself (the CD, 2026-12-05: "Don't automatically do anything
// different based on device auto detection, bake these things into the graphics setting levels").
//   dpr          canvas pixels per CSS pixel, at most (and never above the screen's own)
//   lodScale     plants' level-of-detail distances times this: lower hands over nearer the camera
//   minLod       the nearest level a plant draws: 1 = never the full-leaf mesh (1 leaf in 6 kept)
//   grassRadius  metres of grass blades round the camera's target; grassDensity their share
//   groundPx     the ground maps' size; groundDetail its fine detail layer (0 = off)
//   groundFar    metres beyond which the ground is each layer's mean colour, no texture read
//   aniso        anisotropic filtering on the ground and material maps (1 = off)
//   rockDetail   a boulder mesh's subdivision (null = the kit's own)
//   scatterR     metres round the camera's target with loose stones on rock and beach (0 = none)
// Every field applies live when the level changes. ?flora=high|medium|low picks one by hand (checks).
const GFX = {
  high: { dpr: 2, lodScale: 1, minLod: 0, grassRadius: 20, grassDensity: 1, groundPx: 256, groundDetail: 1, groundFar: 160, aniso: 4, rockDetail: null, scatterR: 140 },
  medium: { dpr: 1.5, lodScale: 0.7, minLod: 0, grassRadius: 16, grassDensity: 0.7, groundPx: 256, groundDetail: 1, groundFar: 120, aniso: 2, rockDetail: null, scatterR: 80 },
  low: { dpr: 1, lodScale: 0.35, minLod: 1, grassRadius: 10, grassDensity: 0.3, groundPx: 128, groundDetail: 0, groundFar: 60, aniso: 1, rockDetail: 2, scatterR: 0 },
};
// The level: ?flora= in the URL wins, then the player's choice in Settings (kept in the browser),
// else medium. A choice of 'auto' kept by an older build reads as medium.
const GFX_KEY = 'colonySim.graphics', GFX_DEFAULT = 'medium';
const GFX_URL = typeof location === 'object' ? new URLSearchParams(location.search).get('flora') : null;
let GFX_CHOICE = GFX_DEFAULT;
try { const v = localStorage.getItem(GFX_KEY); if (GFX[v]) GFX_CHOICE = v; } catch (e) { /* no storage */ }
const gfxLevel = () => (GFX[GFX_URL] ? GFX_URL : GFX_CHOICE);
let Q = GFX[gfxLevel()];
// Blades fade in as the camera comes down: none from GRASS_FAR metres out (there a blade is under a
// pixel wide and the flat cell colour already reads as grass), all of them by GRASS_NEAR.
const GRASS_NEAR = 30, GRASS_FAR = 65;

// the terrain: a splat per corner (sand, turf, soil, gravel; basalt the rest), see TERRAIN_SPLAT
const VS_TERRAIN = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aS;
uniform mat4 uVP; out vec3 vW, vN; out vec4 vS;
void main(){ vW = aPos; vN = aN; vS = aS; gl_Position = uVP * vec4(aPos, 1.0); }`;
// the firelight is zmh-vfx's (campfire-boxes.js: zmhVfxFireLight, its flicker, falloff and colour);
// uFire and uFireI come from campfireBoxesLight() at the campfire
const LIGHT = `
uniform vec3 uSun, uSunCol, uMoon, uMoonCol, uAmbSky, uAmbGround, uFog, uEye, uFire; uniform float uFogD, uFireI, uTime;
${CAMPFIRE_BOXES_GLSL.fireLight}
vec3 light(vec3 W, vec3 N, vec3 alb){
  float d = max(dot(N, uSun), 0.0);
  vec3 amb = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5);
  vec3 c = alb * (amb + uSunCol * d + uMoonCol * max(dot(N, uMoon), 0.0));
  c += zmhVfxFireLight(W, N, alb, uFire, uFireI, uTime);
  float f = 1.0 - exp(-length(W - uEye) / uFogD);
  return mix(c, uFog, clamp(f, 0.0, 0.8));
}`;
// zmh-flora's lighting hook (src/flora-shaders.js): this scene's own light() (sun, moon, sky,
// fire, fog) with the leaf terms the kit's default adds, occlusion inside a crown and sunlight
// through a leaf seen against the sun, and the same gamma as every program here.
const FLORA_LIGHT = `${LIGHT}
vec3 floraLight(vec3 W, vec3 N, vec3 V, vec3 alb, vec4 m){
  vec3 c = light(W, N, alb * mix(0.5, 1.0, m.z));
  float back = max(dot(-N, uSun), 0.0) * m.y * (0.5 + 0.5 * pow(max(dot(-V, uSun), 0.0), 4.0));
  float f = clamp(1.0 - exp(-length(W - uEye) / uFogD), 0.0, 0.8);
  c += alb * m.z * uSunCol * back * 0.8 * (1.0 - f);
  return pow(c, vec3(1.0 / 2.2));
}`;
// zmh-materials' lighting hook (src/mat-shaders.js): this scene's light(), the map's occlusion
// darkening the ambient and direct light alike, a little sheen where the map is smooth (wet sand,
// a hewn board), and the same gamma as every program here.
const MAT_LIGHT = `${LIGHT}
vec3 matLight(vec3 W, vec3 N, vec3 V, vec3 alb, vec4 m){
  vec3 c = light(W, N, alb * mix(0.45, 1.0, m.z));
  vec3 H = normalize(uSun + V);
  c += uSunCol * pow(max(dot(N, H), 0.0), mix(60.0, 8.0, m.x)) * (1.0 - m.x) * 0.12 * max(dot(N, uSun), 0.0);
  return pow(c, vec3(1.0 / 2.2));
}`;
const FS_TERRAIN = `#version 300 es
precision highp float;
in vec3 vW, vN; in vec4 vS; out vec4 o;
${LIGHT}
${GROUND_GLSL}
void main(){
  vec3 alb, N; float rough, ao;
  groundShade(vW, normalize(vN), vS, alb, N, rough, ao);
  vec3 c = light(vW, N, alb * mix(0.55, 1.0, ao));
  o = vec4(pow(c, vec3(1.0/2.2)), 1.0);
}`;
const VS_BOX = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN;
layout(location=2) in vec4 iP; layout(location=3) in vec3 iS; layout(location=4) in vec4 iC;
uniform mat4 uVP; out vec3 vW, vN, vC; out float vE;
void main(){
  float cy = cos(iP.w), sy = sin(iP.w), cp = cos(iC.w), sp = sin(iC.w);
  vec3 p = aPos * iS; vec3 n = aN;
  p = vec3(p.x * cp - p.y * sp, p.x * sp + p.y * cp, p.z); n = vec3(n.x * cp - n.y * sp, n.x * sp + n.y * cp, n.z);
  p = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy); n = vec3(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);
  vW = p + iP.xyz; vN = n; vC = abs(iC.rgb); vE = iC.r < 0.0 ? 1.0 : 0.0;
  gl_Position = uVP * vec4(vW, 1.0);
}`;
const FS_BOX = `#version 300 es
precision highp float;
in vec3 vW, vN, vC; in float vE; out vec4 o;
${LIGHT}
void main(){ vec3 c = vE > 0.5 ? vC * (0.8 + 0.2 * sin(uTime * 17.0 + vW.y * 9.0)) : light(vW, normalize(vN), pow(vC, vec3(2.2))); o = vec4(pow(c, vec3(1.0/2.2)), 1.0); }`;
const VS_CAP = `#version 300 es
layout(location=0) in vec3 aDir; layout(location=1) in float aEnd;
layout(location=2) in vec3 iA; layout(location=3) in vec3 iB; layout(location=4) in vec2 iR; layout(location=5) in vec3 iC;
uniform mat4 uVP; out vec3 vW, vN, vC;
void main(){
  vec3 ax = iB - iA; float L = length(ax); ax = L > 1e-5 ? ax / L : vec3(0.0, 1.0, 0.0);
  vec3 t = abs(ax.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 u = normalize(cross(t, ax)), v = cross(ax, u);
  vec3 n = u * aDir.x + ax * aDir.y + v * aDir.z;
  vec3 w = mix(iA, iB, aEnd) + n * mix(iR.x, iR.y, aEnd);
  vW = w; vN = n; vC = iC; gl_Position = uVP * vec4(w, 1.0);
}`;
const FS_CAP = `#version 300 es
precision highp float;
in vec3 vW, vN, vC; out vec4 o;
${LIGHT}
void main(){ vec3 N = normalize(vN); vec3 c = light(vW, N, vC); c += vec3(0.12, 0.13, 0.16) * pow(1.0 - max(dot(N, normalize(uEye - vW)), 0.0), 3.0); o = vec4(pow(c, vec3(1.0/2.2)), 1.0); }`;
// a settler's skinned body: the rest mesh deformed by its pose's bones (zmh-anim SKIN_GLSL)
const VS_SKIN = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aB; layout(location=3) in vec4 aW;
layout(location=4) in float aL; layout(location=5) in vec3 aC;
uniform mat4 uVP; out vec3 vW, vN, vC;
${SKIN_GLSL}
void main(){ vec3 P, N; zmhSkin(aPos, aN, aB, aW, aL, P, N); vW = P; vN = N; vC = aC; gl_Position = uVP * vec4(P, 1.0); }`;
// a hand tool: zmh-3d's mesh in its own frame (butt at the origin, x the working direction, y up
// the handle), placed by the frame toolUse gives it (uO, uX, uY, uZ: a rotation, so normals ride it too)
const VS_TOOL = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC;
uniform mat4 uVP; uniform vec3 uO, uX, uY, uZ; out vec3 vW, vN, vC;
void main(){ vW = uO + uX * aPos.x + uY * aPos.y + uZ * aPos.z; vN = uX * aN.x + uY * aN.y + uZ * aN.z; vC = aC; gl_Position = uVP * vec4(vW, 1.0); }`;
// the water and the far sea out to the horizon: zmh-3d's island kit (island-water.js), lit by this
// renderer's own lighting (LIGHT). The far sea is drawn at the far plane after the sky and before the
// water, so no black band shows between the sea mesh's edge and the sky.
const VS_WATER = WATER_VS, FS_WATER = waterFS(LIGHT), VS_FAR = FAR_SEA_VS, FS_FAR = farSeaFS(LIGHT);
const VS_DISC = `#version 300 es
layout(location=0) in vec2 aP; layout(location=1) in vec4 iD; layout(location=2) in vec4 iC;
uniform mat4 uVP; out vec2 vP; out vec4 vC;
void main(){ vP = aP; vC = iC; vec3 w = vec3(iD.x + aP.x * iD.w, iD.y, iD.z + aP.y * iD.w); gl_Position = uVP * vec4(w, 1.0); }`;
const FS_DISC = `#version 300 es
precision highp float;
in vec2 vP; in vec4 vC; out vec4 o;
void main(){ float r = length(vP); if (r > 1.0) discard;
  float a = vC.a > 0.0 ? (1.0 - smoothstep(0.3, 1.0, r)) * vC.a : smoothstep(0.78, 0.86, r) * (1.0 - smoothstep(0.92, 1.0, r)) * -vC.a;
  o = vec4(vC.rgb, a); }`;

/* ------------------------------ math ------------------------------ */
function persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; }
function lookAt(e, c) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
}
function mmul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function inv(m) {
  const a = m, o = new Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[15] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => Math.pow(v, 2.2)); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// Each land cover's ground layers (sand, turf, soil, gravel; basalt is what is left). Sea floor
// and beach are sand (wet below 0.8 m: zmh-materials' uGroundWet); rocky ground gravel with grit;
// forest floor soil under a little turf; the pond's bed soil, the river's gravel. Assumed, not decided.
const TERRAIN_SPLAT = { 0: [1, 0, 0, 0], 1: [1, 0, 0, 0], 2: [0, 0, 0.2, 0.8], 3: [0, 1, 0, 0], 4: [0, 0.3, 0.7, 0], 5: [0, 0, 0, 0], 6: [0, 0, 1, 0], 7: [0, 0, 0, 1] };
const COVER_COL = { 0: [0.32, 0.30, 0.22], 1: [0.86, 0.79, 0.55], 2: [0.48, 0.46, 0.43], 3: [0.36, 0.58, 0.22], 4: [0.2, 0.38, 0.14], 5: [0.42, 0.38, 0.35], 6: [0.5, 0.45, 0.3], 7: [0.5, 0.45, 0.3] };

// A tree with limbs cut off (CD, 2026-12-06), grown on demand (flora-host.js floraBuild): what 'c',
// the tree without its k lowest limbs, or what 'l', its k-th lowest limb alone (drawn falling). The
// plant if it has arrived, else null (asked for, once); marks it used, so buildStatic keeps it.
function extraPlant(FL, kind, v, what, k, ask = true) {
  const tag = kind + ':' + v + ':' + what + k;
  let e = FL.extra.get(tag);
  if (!e) {
    if (!ask || !FL.add) return null;
    const base = FLORA_JOBS.find((j) => j.key === kind && j.variant === v); if (!base) return null;
    e = { tag, id: null, height: 0 }; FL.extra.set(tag, e);
    FL.add({ ...base, id: FL.nextJob++, tag, ...(what === 'c' ? { cut: k } : { limb: k }) });
  }
  e.used = true;
  return e.id != null ? e : null;
}

/* ------------------------------ the renderer ------------------------------ */
// The plants, one set a page: they grow off the main thread (src/flora-host.js), and a new
// island's renderer draws on the same canvas and context, so it takes the plants already grown
// rather than growing them again beside the old ones.
let FLORA = null;
function floraFor(gl) {
  if (FLORA && FLORA.ctx === gl) return FLORA;
  const FL = FLORA = { ctx: gl, gl: null, plants: {}, ready: 0, failed: [], mode: 'none', pending: () => 0, notify: () => {}, cells: [], cellAt: null, cellSig: '', inst: {}, extra: new Map(), nextJob: 1000, add: null };
  try { FL.gl = createFloraGL(gl, { light: FLORA_LIGHT }); } catch (e) { FL.failed.push('renderer: ' + (e.message || e)); return FL; }
  // the blades take the terrain's own grass colour (darker at the root, paler at the tip), so the
  // patch round the camera does not show as a disc on the flat cells; the shape is the meadow's
  const G = GRASSES.meadow, g = COVER_COL[COVER.GRASS].map((v) => v * 255);
  FL.gl.addGrass(grassPatch('meadow', { size: CELL, seed: 3 }), { base: g.map((v) => v * 0.78), tip: g.map((v, k) => Math.min(255, v * 1.22 + [18, 10, 0][k])), dry: [176, 160, 104] }, G.habit.segs);
  const run = startFlora((job, r) => {
    const id = FL.gl.addPlant({ ...r.lods, lod2Materials: { ...r.materials, card: r.card } }, r.materials, r.height);
    // a tree being limbed, grown again on demand (extraPlant): kept if it is still wanted
    if (job.tag) { const e = FL.extra.get(job.tag); if (e) { e.id = id; e.height = r.height; FL.notify(); } else FL.gl.removePlant(id); return; }
    (FL.plants[job.key] ??= [])[job.variant] = { id, height: r.height };
    FL.ready++; FL.notify();
  }, (job, msg) => FL.failed.push(job.key + ' ' + job.variant + ': ' + msg));
  FL.mode = run.mode; FL.pending = run.pending; FL.add = run.add;
  return FL;
}

// zmh-materials: the renderer and the ground's texture array, one set a page like the plants (a new
// island draws on the same context). The mesh materials are drawn the first time a mesh names them;
// the ground's six layers are drawn here at the level's groundPx (measured: ~0.4 s at 256 px, desktop).
// Beyond the level's groundFar the ground is each layer's mean colour with the kit's 20 m and 40 m
// mottling, no texture read: a pixel there is ~0.2 m at 160 m, so the maps' centimetre detail is gone
// anyway, and the far ground is most of the screen in a far view (measured in software GL at 400 m:
// 4.9 s a frame to 0.42 s).
let MATS = null;
function matsFor(gl) {
  if (MATS && MATS.ctx === gl) return MATS;
  const t0 = performance.now(), px = Q.groundPx;
  const M = MATS = { ctx: gl, gl: null, ground: null, meshes: new Map(), tris: new Map(), failed: [], px, ms: 0 };
  try { M.gl = createMaterialsGL(gl, { light: MAT_LIGHT, px: 128, aniso: Q.aniso }); M.ground = groundTextures(gl, groundMaps({ px }), { aniso: Q.aniso }); }
  catch (e) { M.failed.push(String(e.message || e)); }
  M.ms = Math.round(performance.now() - t0);
  return M;
}
// a level change: the ground maps made again at the new size (the old ones freed), filtering set
function matsLevel(gl, M) {
  if (!M.gl) return;
  M.gl.setAniso(Q.aniso);
  if (M.ground && M.px !== Q.groundPx) {
    const t0 = performance.now();
    for (const t of [M.ground.alb, M.ground.nrm, M.ground.mat]) gl.deleteTexture(t);
    try { M.ground = groundTextures(gl, groundMaps({ px: Q.groundPx }), { aniso: Q.aniso }); M.px = Q.groundPx; }
    catch (e) { M.ground = null; M.failed.push(String(e.message || e)); }
    M.ms = Math.round(performance.now() - t0);
  } else if (M.ground) groundAniso(gl, M.ground, Q.aniso);
}

export function makeRenderer(canvas, isl, place) {
  const SKY_OBSERVER = { latDeg: place.latDeg, lonEastDeg: SKY_LON, heightM: 0 }, SKY_START = place.start;
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) return null;
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const U = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); U[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); } // an array by its bare name (uGroundTile, uSkinBones, uRing)
    return { p, U };
  };
  const P = { terrain: prog(VS_TERRAIN, FS_TERRAIN), box: prog(VS_BOX, FS_BOX), cap: prog(VS_CAP, FS_CAP), skin: prog(VS_SKIN, FS_CAP), tool: prog(VS_TOOL, FS_CAP), water: prog(VS_WATER, FS_WATER), disc: prog(VS_DISC, FS_DISC), far: prog(VS_FAR, FS_FAR), fire: prog(CAMPFIRE_PARTICLES_SHADERS.vertex, CAMPFIRE_PARTICLES_SHADERS.fragment) };
  const farVAO = gl.createVertexArray();   // the far sea's triangle comes from gl_VertexID alone
  // The sky: zmh-sky's pass, created once. A bad config (a mirrored frame) throws here.
  let skyDpr = Math.min(Q.dpr, window.devicePixelRatio || 1);
  const sky = ZMH_SKY_WEBGL.createSky(gl, { data: SKY_DATA, observer: SKY_OBSERVER, frame: SKY_FRAME, dpr: skyDpr });

  /* terrain: one quad per 2 m cell over the heightfield, its corners shared (the same height,
     normal and splat wherever four cells meet), so the ground is smooth-shaded and its layers blend
     across cell edges. Splat per corner: the mean of its four cells' TERRAIN_SPLAT, steep ground
     turning to basalt; trodden ground (the sim's world.wear, wherever the settlers walk) turns turf
     to soil, laid over this base by wearGround() below. */
  const W = isl.W, H = isl.H, C = isl.CELL;
  const cellY = (cx, cz) => isl.h[Math.min(H - 1, Math.max(0, cz)) * W + Math.min(W - 1, Math.max(0, cx))];
  const cornerY = (x, z) => (cellY(x - 1, z - 1) + cellY(x, z - 1) + cellY(x - 1, z) + cellY(x, z)) / 4;
  const coverOf = (cx, cz) => isl.cover[Math.min(H - 1, Math.max(0, cz)) * W + Math.min(W - 1, Math.max(0, cx))];
  const cornerN = (x, z) => { const nx = cornerY(x - 1, z) - cornerY(x + 1, z), nz = cornerY(x, z - 1) - cornerY(x, z + 1), ny = 2 * C, l = Math.hypot(nx, ny, nz); return [nx / l, ny / l, nz / l]; };
  const cornerS = (x, z) => {
    const w = [0, 0, 0, 0];
    for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const sp = TERRAIN_SPLAT[coverOf(x + dx, z + dz)]; for (let k = 0; k < 4; k++) w[k] += sp[k] / 4; }
    const n = cornerN(x, z), steep = Math.max(0, Math.min(1, (0.72 - n[1]) / 0.2));
    for (let k = 0; k < 4; k++) w[k] *= 1 - steep;
    return w;
  };
  const pos = [], nor = [], spl = [], idx = [];
  const cellVi = new Int32Array(W * H).fill(-1);   // a cell's first vertex (its four corners follow), -1 under the sea
  let vi = 0;
  for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
    const y00 = cornerY(cx, cz), y10 = cornerY(cx + 1, cz), y01 = cornerY(cx, cz + 1), y11 = cornerY(cx + 1, cz + 1);
    if (Math.max(y00, y10, y01, y11) < -4) continue;
    cellVi[cz * W + cx] = vi;
    const x0 = cx * C, z0 = cz * C, x1 = x0 + C, z1 = z0 + C;
    pos.push(x0, y00, z0, x1, y10, z0, x0, y01, z1, x1, y11, z1);
    for (const [x, z] of [[cx, cz], [cx + 1, cz], [cx, cz + 1], [cx + 1, cz + 1]]) {
      const n = cornerN(x, z), w = cornerS(x, z);
      nor.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127));
      spl.push(...w.map((v) => Math.round(v * 255)));
    }
    idx.push(vi, vi + 2, vi + 1, vi + 1, vi + 2, vi + 3); vi += 4;
  }
  const tVAO = gl.createVertexArray(); gl.bindVertexArray(tVAO);
  const buf = (data, loc, size, type, normd) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, normd, 0, 0); return b; };
  const splBase = new Uint8Array(spl), splNow = new Uint8Array(spl);
  buf(new Float32Array(pos), 0, 3, gl.FLOAT, false); buf(new Int8Array(nor), 1, 3, gl.BYTE, true);
  const splBuf = buf(splNow, 2, 4, gl.UNSIGNED_BYTE, true);
  const tIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
  const tCount = idx.length;
  /* the paths (paths.js): a ribbon PATH.half a side of each stretch's line laid on the terrain's own
     surface (its quads' triangles, so it never dips under it) 3 cm up, drawn with the terrain's own
     shader and ground layers: turf turned into soil once tilled, soil once raked, gravel once spread,
     packed gravel once tamped. Remade when a stretch moves on a stage. */
  const meshY = (x, z) => {
    const fx = x / C, fz = z / C, cx = Math.floor(fx), cz = Math.floor(fz), u = fx - cx, v = fz - cz;
    const y00 = cornerY(cx, cz), y10 = cornerY(cx + 1, cz), y01 = cornerY(cx, cz + 1), y11 = cornerY(cx + 1, cz + 1);
    return u + v <= 1 ? y00 + (y10 - y00) * u + (y01 - y00) * v : y11 + (y01 - y11) * (1 - u) + (y10 - y11) * (1 - v);
  };
  const PATH_SPLAT = (st) => (st <= ST.rake ? [0, 0.35, 0.65, 0] : st <= ST.spread ? [0, 0, 1, 0] : st <= ST.tamp ? [0, 0, 0.3, 0.7] : [0, 0, 0.08, 0.92]);
  const pVAO = gl.createVertexArray(); gl.bindVertexArray(pVAO);
  const pBuf = [0, 1, 2].map((loc) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); return b; });
  gl.bindBuffer(gl.ARRAY_BUFFER, pBuf[0]); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, pBuf[1]); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, pBuf[2]); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
  const pIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pIdx);
  let pathN = 0, pathSig = '', pathStamp = 0, tilled = [];
  function pathGround(sim) {
    const ps = sim.sites.filter((x) => x.type === 'path' && x.path);
    const sig = ps.map((x) => x.id + ':' + x.path.segs.map((g) => g.st).join('')).join('|');
    if (sig === pathSig) return;
    pathSig = sig; pathStamp++;
    tilled = ps.flatMap((x) => x.path.segs.filter((g) => g.st > ST.till));
    const pos = [], nor = [], spl = [], ix = [];
    for (const g of tilled) {
      const f = segFrame(g), w = PATH_SPLAT(g.st).map((v) => Math.round(v * 255));
      const n = Math.max(2, Math.ceil(f.len / 0.6)), base = pos.length / 3;
      for (let i = 0; i <= n; i++) for (const a of [-PATH.half, 0, PATH.half]) {
        const t = -0.04 + (f.len + 0.08) * i / n, x = g.a[0] + f.ux * t + f.nx * a, z = g.a[1] + f.uz * t + f.nz * a;
        pos.push(x, meshY(x, z) + 0.03, z);
        const nx = meshY(x - 0.5, z) - meshY(x + 0.5, z), nz = meshY(x, z - 0.5) - meshY(x, z + 0.5), l = Math.hypot(nx, 1, nz);
        nor.push(Math.round(nx / l * 127), Math.round(127 / l), Math.round(nz / l * 127));
        spl.push(...w);
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const q = base + i * 3 + j; ix.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
    gl.bindVertexArray(pVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf[0]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf[1]); gl.bufferData(gl.ARRAY_BUFFER, new Int8Array(nor), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf[2]); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(spl), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.DYNAMIC_DRAW);
    pathN = ix.length;
  }
  /* trodden ground: a corner's wear is the mean of its four cells' (sim.world.wear), and it moves up
     to 85% of the corner's turf and soil into soil (a bare path keeps a little green at its edges
     where the corners blend). Only cells whose corners changed are rewritten and sent, a row's run
     at a time; looked at twice a second. */
  const WEAR_SOIL = 0.85;
  let wearSeen = {}, wearAt = -1, wearStamp = 0;
  const wearCell = new Float32Array(W * H);
  function wearGround(sim, now) {
    if (now - wearAt < 0.5) return; wearAt = now;
    const cur = sim.world.wear || {}, touched = new Set();
    for (const k in cur) if (cur[k] !== wearSeen[k]) touched.add(+k);
    for (const k in wearSeen) if (!(k in cur)) touched.add(+k);
    if (!touched.size) return;
    for (const k of touched) wearCell[k] = cur[k] || 0;
    wearSeen = { ...cur }; wearStamp++;
    const dirty = new Set();   // a changed cell's corners are shared with its eight neighbours
    for (const k of touched) { const cx = k % W, cz = (k - cx) / W; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, z = cz + dz; if (x >= 0 && z >= 0 && x < W && z < H) dirty.add(z * W + x); } }
    const wc = (x, z) => (x < 0 || z < 0 || x >= W || z >= H ? 0 : wearCell[z * W + x]);
    const rows = new Map();
    for (const k of dirty) {
      const v0 = cellVi[k]; if (v0 < 0) continue;
      const cx = k % W, cz = (k - cx) / W;
      [[cx, cz], [cx + 1, cz], [cx, cz + 1], [cx + 1, cz + 1]].forEach(([x, z], j) => {
        const o = (v0 + j) * 4, wr = (wc(x - 1, z - 1) + wc(x, z - 1) + wc(x - 1, z) + wc(x, z)) / 4;
        const turf = splBase[o + 1], take = Math.min(turf, Math.round(wr * WEAR_SOIL * (turf + splBase[o + 2])));
        splNow[o] = splBase[o]; splNow[o + 1] = turf - take; splNow[o + 2] = splBase[o + 2] + take; splNow[o + 3] = splBase[o + 3];
      });
      const r = rows.get(cz); if (!r) rows.set(cz, [v0, v0]); else { r[0] = Math.min(r[0], v0); r[1] = Math.max(r[1], v0); }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, splBuf);
    for (const [a, b] of rows.values()) gl.bufferSubData(gl.ARRAY_BUFFER, a * 4, splNow, a * 4, (b - a + 4) * 4);
  }

  /* a depth map of the sea floor for water colour (the island kit's) */
  const dpx = seaDepthTexels(isl);
  const dTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, dpx);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  /* water: the sea plane, the pond and river cells, the falls (the island kit's mesh) */
  const { pos: wp, kind: wk } = waterMesh(isl);
  const wVAO = gl.createVertexArray(); gl.bindVertexArray(wVAO);
  buf(new Float32Array(wp), 0, 3, gl.FLOAT, false); buf(new Float32Array(wk), 1, 1, gl.FLOAT, false);
  const wCount = wp.length / 3;

  /* instanced boxes */
  const cube = [];
  const F = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  for (const n of F) {
    const a = n[0] ? [0, 1, 0] : [1, 0, 0], b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    const c = (s, t) => [n[0] * 0.5 + a[0] * s + b[0] * t, n[1] * 0.5 + a[1] * s + b[1] * t + 0.5, n[2] * 0.5 + a[2] * s + b[2] * t];
    for (const [s, t] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) cube.push(...c(s, t), ...n);
  }
  const mkInst = (baseData, stride, layout, perVertex) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(baseData), gl.STATIC_DRAW);
    let off = 0; for (const [loc, size] of perVertex) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, perVertex.reduce((a, b) => a + b[1], 0) * 4, off); off += size * 4; }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    off = 0; for (const [loc, size] of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off); gl.vertexAttribDivisor(loc, 1); off += size * 4; }
    return { vao, ib, n: 0, verts: baseData.length / perVertex.reduce((a, b) => a + b[1], 0) };
  };
  const boxStatic = mkInst(cube, 11, [[2, 4], [3, 3], [4, 4]], [[0, 3], [1, 3]]);
  const boxDyn = mkInst(cube, 11, [[2, 4], [3, 3], [4, 4]], [[0, 3], [1, 3]]);
  // capsule mesh: a unit sphere split into two hemispheres
  const sph = []; const SEG = 12, RING = 8;
  const sv = (i, j) => { const th = i / SEG * Math.PI * 2, ph = j / RING * Math.PI; return [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)]; };
  for (let j = 0; j < RING; j++) for (let i = 0; i < SEG; i++) {
    const q = [sv(i, j), sv(i + 1, j), sv(i, j + 1), sv(i + 1, j), sv(i + 1, j + 1), sv(i, j + 1)];
    const end = j < RING / 2 ? 1 : 0;
    for (const p of q) sph.push(p[0], p[1], p[2], end);
  }
  // the cylinder between the two hemispheres: equator at end 0 joined to equator at end 1
  for (let i = 0; i < SEG; i++) {
    const a0 = sv(i, RING / 2), a1 = sv(i + 1, RING / 2);
    for (const [p, e] of [[a0, 0], [a1, 0], [a0, 1], [a1, 0], [a1, 1], [a0, 1]]) sph.push(p[0], p[1], p[2], e);
  }
  // skinned bodies: one VAO per built skin, made the first time it is drawn
  const skinVAOs = new WeakMap(), bonesBuf = new Float32Array(SKIN_UNIFORM_FLOATS);
  function skinVAO(skin) {
    let o = skinVAOs.get(skin); if (o) return o;
    const n = skin.rest.pos.length / 3, cols = lookColors(skin.look).map((c) => c.map((v) => Math.pow(v, 2.2))), C = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) C.set(cols[skin.rest.mat[v]], v * 3);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buf(skin.rest.pos, 0, 3, gl.FLOAT, false); buf(skin.rest.nrm, 1, 3, gl.FLOAT, false); buf(Float32Array.from(skin.bones), 2, 4, gl.FLOAT, false);
    buf(skin.weights, 3, 4, gl.FLOAT, false); buf(skin.linear, 4, 1, gl.FLOAT, false); buf(C, 5, 3, gl.FLOAT, false);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skin.rest.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    o = { vao, count: skin.rest.idx.length }; skinVAOs.set(skin, o); return o;
  }
  // hand tools: one VAO per tool, built the first time it is drawn; colours by material, linear
  // (and zmh-3d's rowboat and its oars, drawn the same way: 'boat:hull', 'boat:oar')
  const toolVAOs = new Map(), toolCols = TOOL_MATERIALS.map((m) => m.color.map((v) => Math.pow(v, 2.2)));
  const boatCols = BOAT_MATERIALS.map((m) => m.color.map((v) => Math.pow(v, 2.2)));
  function toolVAO(name) {
    let o = toolVAOs.get(name); if (o) return o;
    const m = name === 'boat:hull' ? boatMesh() : name === 'boat:oar' ? oarMesh() : toolMesh(name), cols = name.startsWith('boat:') ? boatCols : toolCols;
    const n = m.pos.length / 3, C = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) C.set(cols[m.mat[v]], v * 3);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buf(m.pos, 0, 3, gl.FLOAT, false); buf(m.nrm, 1, 3, gl.FLOAT, false); buf(C, 2, 3, gl.FLOAT, false);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    o = { vao, count: m.idx.length }; toolVAOs.set(name, o); return o;
  }
  const capI = mkInst(sph, 11, [[2, 3], [3, 3], [4, 2], [5, 3]], [[0, 3], [1, 1]]);
  const discI = mkInst([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1], 8, [[1, 4], [2, 4]], [[0, 2]]);
  const fireI = mkInst(CAMPFIRE_PARTICLES_QUAD, 8, [[1, 4], [2, 4]], [[0, 2]]);   // zmh-vfx particle fire: aQ corner; iP x, y, z, size; iC r, g, b, a

  /* static scenery: trees, rocks, bushes. Rebuilt when the world changes. */
  let staticSig = '';

  /* plants: zmh-flora's trees, the currant bush and meadow grass (floraFor, below makeRenderer).
     Each kind replaces its boxes as its plant arrives (buildStatic). */
  const FL = floraFor(gl);
  FL.notify = () => { staticSig = ''; }; FL.cellAt = null;
  const windOf = makeWind({ seed: isl.seed, toward: TRADE_WIND });
  const VARIANTS = {};
  for (const j of FLORA_JOBS) VARIANTS[j.key] = Math.max(VARIANTS[j.key] ?? 0, j.variant + 1);
  // the grass cells round the camera's target: 2 m terrain cells of grass cover above the beach,
  // clear of every site, each laid on its terrain quad's first triangle (its corner and slope)
  function grassCells(sim) {
    const R = Q.grassRadius + C * 2, fx = cam.tx, fz = cam.tz;
    const sig = sim.sites.length + ':' + sim.sites.filter((x) => x.done).length + ':' + Math.floor(wearStamp / 20) + ':' + pathStamp;
    if (FL.cellAt && Math.hypot(fx - FL.cellAt[0], fz - FL.cellAt[1]) < C && sig === FL.cellSig) return;
    FL.cellAt = [fx, fz]; FL.cellSig = sig; FL.cells = [];
    for (let cz = Math.max(0, Math.floor((fz - R) / C)); cz <= Math.min(H - 1, Math.floor((fz + R) / C)); cz++) {
      for (let cx = Math.max(0, Math.floor((fx - R) / C)); cx <= Math.min(W - 1, Math.floor((fx + R) / C)); cx++) {
        const i = cz * W + cx, x = (cx + 0.5) * C, z = (cz + 0.5) * C;
        if (isl.cover[i] !== COVER.GRASS || isl.h[i] < 0.6 || Math.hypot(x - fx, z - fz) > R) continue;
        if (sim.sites.some((st) => st.type !== 'path' && Math.hypot(st.x - x, st.z - z) < 3.2)) continue;
        // a path: a cell mostly under it is tilled out, one beside it trodden short (a whole 2 m cell taken
        // out wherever it touched the path left a strip three cells wide with saw-toothed edges)
        let near = 9; for (const g of tilled) if (Math.abs(g.a[0] - x) < 5 && Math.abs(g.a[1] - z) < 5) near = Math.min(near, segDist(g, x, z));
        if (near < 0.7) continue;
        const worn = Math.max(wearCell[i], near < 2.2 ? 0.75 : 0); if (wearCell[i] > 0.6) continue;   // a path: the grass is trodden out
        const y = cornerY(cx, cz), edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => isl.cover[Math.min(H - 1, Math.max(0, cz + dz)) * W + Math.min(W - 1, Math.max(0, cx + dx))] !== COVER.GRASS);
        // shorter at the edge of the grass, so it thins out onto sand and rock instead of standing as a wall
        FL.cells.push({ x: cx * C, y, z: cz * C, sx: (cornerY(cx + 1, cz) - y) / C, sz: (cornerY(cx, cz + 1) - y) / C, scale: (edge ? 0.5 : 1) * (1 - worn * 0.8) });
      }
    }
    FL.gl.setGrassCells(FL.cells);
  }
  /* zmh-materials: meshes by key (made once a page), instances gathered per pass */
  const MT = matsFor(gl);
  // The meshes are the page's, not this island's: a new island's renderer starts them all empty, or the
  // last island's buildings, logs and stones stay drawn (buildParts only empties what it drew itself)
  if (MT.gl) for (const id of MT.meshes.values()) MT.gl.setInstances(id, []);
  const matId = (key, make) => { let id = MT.meshes.get(key); if (id == null && MT.gl) { const m = make(); id = MT.gl.addMesh(m); MT.meshes.set(key, id); MT.tris.set(id, m.idx.length / 3); } return id; };
  const ROCK_V = 6, STUMP_V = 3, LOG_V = 3, STONE_V = 4, PEBBLE_V = 4;
  // a boulder at the level's subdivision: one mesh per detail, made the first time a level asks
  const rockId = (v) => matId('rock' + v + ':' + Q.rockDetail, () => rockMesh({ kind: 'boulder', size: 1, stone: 'basalt', seed: v + 1, ...(Q.rockDetail != null ? { detail: Q.rockDetail } : {}) }));
  const stumpId = (v) => matId('stump' + v, () => stumpMesh({ radius: 0.2, height: 0.45, seed: v + 1 }));
  const pebbleId = (v) => matId('pebble' + v, () => rockMesh({ kind: v < 2 ? 'cobble' : 'pebble', size: v < 2 ? 0.2 : 0.07, stone: v % 2 ? 'limestone' : 'basalt', seed: v + 31, detail: 1 }));
  const partId = (spec) => matId(partKey(spec), () => partMesh(spec));
  // a log of a size and length (materials.js), two of each; a hewn stone of a size, three of each
  // (a mesh's instances are set per pass, so each pass has its own copy: s static, p parts, d dynamic)
  const klogId = (k, v, pass) => matId('klog' + pass + ':' + k + ':' + v, () => logMesh({ length: logLen(k), radius: logR(k), ends: 'chopped', crook: logR(k) * 0.15, seed: v * 7 + k.charCodeAt(0) + +k.slice(1) * 13 }));
  // a lashing (zmh-materials' lashMesh) round its two logs, made in world directions about the joint
  // (the site frame is a mirror of the world's, so it cannot be turned into place): one mesh per
  // building, part and frame, shared by every site of that type facing the same way
  const lashId = (type, i, F, a, b) => matId('lash:' + type + ':' + i + ':' + [F.rx, F.rz, F.fx, F.fz].map((v) => v.toFixed(4)).join(), () => lashMesh({ a, b, seed: i + 1 }));
  // a plank (materials.js PLANK, zmh-materials' plankMesh): three of each, centred, its length along x
  const plankId = (v, pass) => matId('plank' + pass + ':' + v, () => plankMesh({ length: PLANK.length, width: PLANK.width, thickness: PLANK.thickness, seed: v + 1 }));
  const coilId = (v, pass) => matId('coil' + pass + ':' + v, () => coilMesh({ seed: v + 1 }));
  const hewnId = (k, v, pass) => matId('hewn' + pass + ':' + k + ':' + v, () => hewnMesh(STONES[k].size, v + 1));
  // a rock ledge (the island kit's version 2): zmh-materials' hewn basalt the ledge's length and depth,
  // its flat top at the ledge's top (its corners within 4 cm) and its foot 0.25 m into the lowest ground
  // under it; one mesh a ledge (each its own size), made when the island is
  const ledgeH = (Lg) => {
    const c = Math.cos(Lg.yaw), sn = Math.sin(Lg.yaw); let lo = Infinity;
    for (let u = -0.5; u <= 0.5001; u += 0.25) for (let v = -0.5; v <= 0.5001; v += 0.25) lo = Math.min(lo, heightAt(isl, Lg.x + u * Lg.len * c - v * Lg.depth * sn, Lg.z + u * Lg.len * sn + v * Lg.depth * c));
    return Lg.top - lo + 0.25;
  };
  const ledgeId = (Lg, H) => matId('ledge:' + isl.seed + ':' + isl.version + ':' + Lg.id, () => hewnMesh([Lg.len, H, Lg.depth], Lg.id + 101, Math.min(0.12, 0.04 / Math.min(Lg.len, H, Lg.depth))));
  // a tread of the steps up the scarp (steps.js): zmh-materials' hewn basalt a tread deep and the flight
  // wide, as tall as its band (0.25 m bands, its top at the tread's, its foot in the ground), one mesh a
  // band shared by every tread in it
  const stepId = (k) => matId('step:' + k, () => hewnMesh([STAIR.tread + 0.01, k * 0.25, STAIR.width], k + 301, Math.min(0.12, 0.04 / Math.min(STAIR.tread, k * 0.25))));
  const MI = { stat: new Map(), dyn: new Map(), scat: new Map(), parts: new Map() }, dynSeen = new Set();   // mesh id -> instances, per pass
  const push = (pass, id, o) => { if (id == null) return; let l = pass.get(id); if (!l) pass.set(id, l = []); l.push(o); };
  const matCount = { rocks: 0, stumps: 0, fallen: 0, scatter: 0, parts: 0, loose: 0, ledges: 0, ledgesUp: 0, steps: 0, lashings: 0, coils: 0, water: 0 };
  // loose stones on rocky ground and the beach: chosen once, drawn within the level's scatterR of the
  // camera's target (none at all on a level with scatterR 0)
  const scatter = [];
  for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
    const k = isl.cover[cz * W + cx], h = isl.h[cz * W + cx], r = ((cx * 73856093) ^ (cz * 19349663)) >>> 0, u = (r % 1000) / 1000, v = ((r >>> 10) % 1000) / 1000;
    if (k === COVER.ROCKY && u < 0.22) scatter.push({ x: (cx + v) * C, z: (cz + u * 4.5) * C, v: r % 2, scale: 0.8 + v * 1.6 });
    else if (k === COVER.SAND && h > -0.2 && u < 0.05) scatter.push({ x: (cx + v) * C, z: (cz + u * 20) * C, v: 2 + (r % 2), scale: 0.7 + v * 0.8 });
  }
  for (const o of scatter) { o.y = heightAt(isl, o.x, o.z); o.yaw = (o.x * 1.7 + o.z) % 6.2832; }
  let scatterAt = null;
  function scatterNear() {
    if (scatterAt && Math.hypot(cam.tx - scatterAt[0], cam.tz - scatterAt[1]) < 10 && scatterAt[2] === Q.scatterR) return;
    scatterAt = [cam.tx, cam.tz, Q.scatterR]; MI.scat.clear(); matCount.scatter = 0;
    for (const o of scatter) if (Math.hypot(o.x - cam.tx, o.z - cam.tz) < Q.scatterR) { push(MI.scat, pebbleId(o.v), o); matCount.scatter++; }
    for (let v = 0; v < PEBBLE_V; v++) { const id = pebbleId(v); if (id != null) MT.gl.setInstances(id, []); }
    for (const [id, l] of MI.scat) MT.gl.setInstances(id, l);
  }
  const S = [];
  const box = (arr, x, y, z, sx, sy, sz, yaw, c, pitch = 0) => arr.push(x, y, z, yaw || 0, sx, sy, sz, c[0], c[1], c[2], pitch);
  function buildStatic(sim) {
    S.length = 0; MI.stat.clear(); matCount.rocks = 0; matCount.stumps = 0; matCount.fallen = 0; matCount.ledges = 0;
    const W2 = sim ? sim.world : { felled: {}, rocks: {}, bushes: {} };
    const inst = {};   // zmh-flora plant id -> its instances
    for (const e of FL.extra.values()) e.used = false;
    for (const tag of fallTags) { const e = FL.extra.get(tag); if (e) e.used = true; }
    for (const t of isl.trees) {
      const y = heightAt(isl, t.x, t.z), j = (t.id * 2654435761 % 1000) / 1000;
      // limbs cut off it lying where they dropped (not while one is still falling), each piece as
      // the log it will be, a piece cut free rolled a little off the line of the limb
      const Ld = W2.limbs && W2.limbs[t.id];
      if (Ld) for (const d of Ld.down) {
        if (falls.has(t.id + ':' + d.j) && !falls.get(t.id + ':' + d.j).landed) continue;
        for (const p of limbPieces(isl, t, d.j)) {
          if (d.taken.includes(p.i)) continue;
          const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], dz = p.b[2] - p.a[2], L = Math.hypot(dx, dy, dz) || 1, cut = d.bucked.includes(p.i) ? (p.i % 2 ? 0.09 : -0.09) : 0;
          const o = { x: (p.a[0] + p.b[0]) / 2 - dz / L * cut, y: (p.a[1] + p.b[1]) / 2, z: (p.a[2] + p.b[2]) / 2 + dx / L * cut, yaw: Math.atan2(dz, dx) + cut, tilt: Math.asin(dy / L) };
          const lid = klogId(p.key, p.i % 2, 's');
          if (lid != null) { push(MI.stat, lid, o); matCount.fallen++; } else box(S, o.x, o.y - p.r, o.z, L, p.r * 2, p.r * 2, o.yaw, [0.4, 0.29, 0.17], o.tilt);
        }
      }
      if (W2.felled[t.id]) {
        const id = stumpId(t.id % STUMP_V), sc = Math.max(0.7, Math.min(1.4, t.h / 12));
        if (id != null) { push(MI.stat, id, { x: t.x, y: y - 0.05, z: t.z, yaw: j * 6.2832, scale: sc }); matCount.stumps++; } else box(S, t.x, y - 0.1, t.z, 0.45, 0.5, 0.45, j, [0.35, 0.24, 0.13]);
        // the tree where it fell: every piece not yet cut free and carried off, as the log it will be
        const f = W2.fallen && W2.fallen[t.id];
        if (f) for (const p of fallenPieces(isl, t, f.dir)) {
          if (f.taken.includes(p.i)) continue;
          const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], dz = p.b[2] - p.a[2], L = Math.hypot(dx, dy, dz) || 1;
          const o = { x: (p.a[0] + p.b[0]) / 2, y: (p.a[1] + p.b[1]) / 2, z: (p.a[2] + p.b[2]) / 2, yaw: Math.atan2(dz, dx), tilt: Math.asin(dy / L) };
          const lid = klogId(p.key, p.i % 2, 's');
          if (lid != null) { push(MI.stat, lid, o); matCount.fallen++; } else box(S, o.x, o.y - p.r, o.z, L, p.r * 2, p.r * 2, o.yaw, [0.4, 0.29, 0.17], o.tilt);
        }
        continue;
      }
      const vi = t.id % VARIANTS[t.kind], vs = FL.plants[t.kind];
      let p = vs && (vs[vi] || vs.find(Boolean));
      if (p && vs[vi]) {
        // a tree with limbs off: the plant grown without them (while it grows, the nearest with fewer)
        const n = (Ld && Ld.n) || 0;
        for (let k = n; k >= 1; k--) { const q = extraPlant(FL, t.kind, vi, 'c', k, k === n); if (q) { p = q; break; } }
        // a tree someone is at: the next cut's plants grown ahead, so the limb leaves the tree as it falls
        if (W2.reserved && W2.reserved['t' + t.id] != null && n < treeLimbs(isl, t).length) { extraPlant(FL, t.kind, vi, 'c', n + 1); extraPlant(FL, t.kind, vi, 'l', n); }
      }
      if (p) { (inst[p.id] ??= []).push({ x: t.x, y: y - 0.12, z: t.z, yaw: j * 6.2832, scale: t.h / p.height, tint: j }); continue; }
      if (t.kind === 'palm') {
        box(S, t.x, y, t.z, 0.28, t.h, 0.28, j, [0.42, 0.32, 0.2]);
        for (let k = 0; k < 4; k++) box(S, t.x + Math.cos(k * 1.57 + j) * 1.1, y + t.h - 0.2, t.z + Math.sin(k * 1.57 + j) * 1.1, 2.6, 0.18, 0.7, k * 1.57 + j, [0.25, 0.5, 0.16], -0.25);
      } else if (t.kind === 'pine') {
        box(S, t.x, y, t.z, 0.35, t.h * 0.4, 0.35, j, [0.36, 0.25, 0.15]);
        for (let k = 0; k < 3; k++) { const w = 3.2 - k * 0.9; box(S, t.x, y + t.h * 0.3 + k * t.h * 0.22, t.z, w, t.h * 0.26, w, j + k * 0.4, [0.1 + 0.02 * k, 0.28 + 0.04 * j, 0.14]); }
      } else {
        box(S, t.x, y, t.z, 0.45, t.h * 0.55, 0.45, j, [0.38, 0.27, 0.15]);
        box(S, t.x, y + t.h * 0.45, t.z, 3.6 + j, t.h * 0.45, 3.6 + j, j, [0.18 + 0.06 * j, 0.36 + 0.08 * j, 0.12]);
        box(S, t.x + 0.6, y + t.h * 0.75, t.z - 0.4, 2.4, t.h * 0.3, 2.4, j + 0.7, [0.22 + 0.05 * j, 0.42, 0.15]);
      }
    }
    for (const r of isl.rocks) {
      const n = rockBlocks(r.s), left = W2.rocks[r.id] ?? n; if (left <= 0) continue;
      const y = heightAt(isl, r.x, r.z), sc = r.s * Math.cbrt(Math.max(0.15, left / n)), id = rockId(r.id % ROCK_V);
      // a basalt boulder (1.2 m long at scale 1), smaller by the cube root of what is left as blocks are
      // quarried off it (to 0.15 of its volume for the last); long side 1.6 x its size, as the old box's
      if (id != null) { push(MI.stat, id, { x: r.x, y, z: r.z, yaw: r.id * 2.4, scale: sc * 1.35 }); matCount.rocks++; }
      else box(S, r.x, y - 0.1, r.z, sc * 1.6, sc * 1.1, sc * 1.3, r.id, [0.5, 0.49, 0.46]);
    }
    for (const Lg of isl.ledges || []) {
      const H = ledgeH(Lg), id = ledgeId(Lg, H);
      if (id != null) { push(MI.stat, id, { x: Lg.x, y: Lg.top - H, z: Lg.z, yaw: Lg.yaw, scale: 1 }); matCount.ledges++; }
      else box(S, Lg.x, Lg.top - H, Lg.z, Lg.len, H, Lg.depth, Lg.yaw, [0.42, 0.41, 0.4]);
    }
    for (const b of isl.bushes) {
      if (W2.bushes['g' + b.id]) continue;   // grubbed out of a path's way (paths.js)
      const y = heightAt(isl, b.x, b.z), n = W2.bushes[b.id] ?? b.berries;
      // the bush in its state of picking: full (4-6 portions left), half (1-3), bare
      const p = FL.plants.currant?.[n >= 4 ? 0 : n >= 1 ? 1 : 2];
      if (p) { (inst[p.id] ??= []).push({ x: b.x, y: y - 0.05, z: b.z, yaw: (b.id * 2.399) % 6.2832, scale: 1, tint: (b.id * 0.618) % 1 }); continue; }
      box(S, b.x, y, b.z, 1.4, 0.9, 1.4, b.id, [0.16, 0.34, 0.12]);
      for (let k = 0; k < Math.min(6, n); k++) box(S, b.x + Math.cos(k * 2.1 + b.id) * 0.55, y + 0.5 + (k % 3) * 0.12, b.z + Math.sin(k * 2.1 + b.id) * 0.55, 0.16, 0.16, 0.16, 0, [0.7, 0.05, 0.12]);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, boxStatic.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.STATIC_DRAW);
    boxStatic.n = S.length / 11;
    if (MT.gl) {
      // every rock and stump mesh made so far, a boulder of another level's detail emptied
      // (what is sent to the GPU, counted as it goes: a mesh left off this list draws nothing however
      // many instances buildStatic gave it, which is how the ledges were first missing)
      matCount.ledgesUp = 0;
      for (const [key, id] of MT.meshes) if (/^(rock|stump)\d|^klogs|^ledge:/.test(key)) { const l = MI.stat.get(id) || []; MT.gl.setInstances(id, l); if (key.startsWith('ledge:')) matCount.ledgesUp += l.length; }
    }
    // the fruit patches (patches.js): zmh-flora's raspberry, blueberry and banana in their state of
    // picking (full, some picked, bare)
    for (const pt of sim ? patchesOf(isl, sim.nav) : []) for (const q of pt.plants) {
      const y = heightAt(isl, q.x, q.z), n = W2.patch?.[q.id] ?? q.portions, P = PATCH[q.kind];
      // its look (yaw, size, tint) hashed from its whole id, which never moves
      let h = 0; for (let i = 0; i < q.id.length; i++) h = (h * 31 + q.id.charCodeAt(i)) % 9973;
      h %= 97;
      const p = FL.plants[q.kind]?.[n >= P.portions * 0.6 ? 0 : n >= 1 ? 1 : 2];
      if (p) { (inst[p.id] ??= []).push({ x: q.x, y: y - 0.05, z: q.z, yaw: h * 0.0648, scale: 0.9 + (h % 5) * 0.05, tint: (h * 0.618) % 1 }); continue; }
      const tall = q.kind === 'banana' ? 3.5 : 1.5;
      box(S, q.x, y, q.z, q.kind === 'banana' ? 0.3 : 1, tall, q.kind === 'banana' ? 0.3 : 1, 0, [0.18, 0.36, 0.14]);
    }
    FL.inst = inst;   // kept for checks: which plant each tree and bush is drawn as
    if (FL.gl) for (const vs of Object.values(FL.plants)) for (const p of vs) if (p) FL.gl.setInstances(p.id, inst[p.id] || []);
    // pruned trees nothing draws or waits for any more give their memory back
    for (const [tag, e] of FL.extra) {
      if (e.used) { if (e.id != null && tag.includes(':c')) FL.gl.setInstances(e.id, inst[e.id] || []); continue; }
      if (e.id != null) FL.gl.removePlant(e.id);
      FL.extra.delete(tag);
    }
  }
  // limbs falling (CD, 2026-12-06: "I want to see it fall from the tree to the ground, with a puff of
  // dust when it lands"): a limb cut while this renderer is up drops from where it grew under
  // gravity, as the leafy limb (extraPlant 'l') or, until that has grown, as its logs; where it lands
  // it raises a puff of dust and lies as its logs. Real time, whatever the game speed.
  const falls = new Map(), seenFalls = new Set(), fallTags = new Set(), DUST_T = 1.8, G = 9.81;
  let fallsInit = false;
  function updateFalls(sim, t) {
    const W = sim.world.limbs || {};
    for (const id in W) for (const d of W[id].down) {
      const key = id + ':' + d.j;
      if (seenFalls.has(key)) continue;
      seenFalls.add(key);
      if (!fallsInit) continue;   // lying already when the page opened
      const tr = isl.trees[id], L = treeLimbs(isl, tr)[d.j]; if (!L) continue;
      const drop = Math.max(0.3, L.low + 0.1), vi = tr.id % VARIANTS[tr.kind];
      falls.set(key, { key, t0: t, tree: tr, j: d.j, T: Math.sqrt(2 * drop / G), drop, landed: false, tag: tr.kind + ':' + vi + ':l' + d.j, vi });
      staticSig = '';
    }
    fallsInit = true;
    fallTags.clear();
    for (const [key, f] of falls) {
      if (!f.landed && t - f.t0 >= f.T) { f.landed = true; f.tLand = t; staticSig = ''; }
      if (f.landed && t - f.tLand > DUST_T) { falls.delete(key); staticSig = ''; continue; }
      fallTags.add(f.tag);
    }
  }
  // the leafy limbs falling, as instances of their plants (their own frame is the tree's, so the
  // instance is the tree's, dropped); every other limb plant drawn as nothing
  function fallInstances(rt) {
    const by = new Map();
    for (const f of falls.values()) {
      if (f.landed) continue;
      const e = extraPlant(FL, f.tree.kind, f.vi, 'l', f.j); if (!e) continue;
      const k = rt - f.t0, tr = f.tree, j = (tr.id * 2654435761 % 1000) / 1000;
      (by.get(e.id) || by.set(e.id, []).get(e.id)).push({ x: tr.x, y: heightAt(isl, tr.x, tr.z) - 0.12 - 0.5 * G * Math.min(f.T, Math.max(0, k)) ** 2, z: tr.z, yaw: j * 6.2832, scale: tr.h / e.height, tint: j });
      f.leafy = true;
    }
    for (const [tag, e] of FL.extra) if (e.id != null && tag.includes(':l')) FL.gl.setInstances(e.id, by.get(e.id) || []);
  }
  // a limb whose leafy plant has not grown yet falls as its logs, from where they grew to where they lie
  function fallLogs(t) {
    for (const f of falls.values()) {
      if (f.landed || f.leafy) continue;
      const tr = f.tree, P = treePieces(isl, tr).pieces, g = heightAt(isl, tr.x, tr.z), k = Math.min(1, ((t - f.t0) / f.T) ** 2);
      for (const q of limbPieces(isl, tr, f.j)) {
        const s0 = P[q.i], a = [s0.a[0], s0.a[1] + g, s0.a[2]], b = [s0.b[0], s0.b[1] + g, s0.b[2]];
        const A = a.map((v, i) => v + (q.a[i] - v) * k), B = b.map((v, i) => v + (q.b[i] - v) * k);
        const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], L = Math.hypot(dx, dy, dz) || 1;
        emit({ k: q.key, v: q.i, x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, z: (A[2] + B[2]) / 2, yaw: Math.atan2(dz, dx), tilt: Math.asin(dy / L) });
      }
    }
  }
  // the dust: puffs along the fallen limb, thrown out and up, slowing, swelling and thinning
  const dustBuf = [];
  function dust(t, shade) {
    dustBuf.length = 0;
    for (const f of falls.values()) {
      if (!f.landed) continue;
      const u = (t - f.tLand) / DUST_T; if (u >= 1) continue;
      const P = limbPieces(isl, f.tree, f.j); if (!P.length) continue;
      let h = (f.tree.id * 7919 + f.j * 104729) >>> 0;
      const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 26; i++) {
        const p = P[Math.floor(rnd() * P.length)], w = rnd(), a = rnd() * 6.2832, sp = 0.5 + rnd() * 1.1, up = 0.25 + rnd() * 0.6;
        const x0 = p.a[0] + (p.b[0] - p.a[0]) * w, z0 = p.a[2] + (p.b[2] - p.a[2]) * w, y0 = heightAt(isl, x0, z0) + 0.05;
        const tt = u * DUST_T, d = (1 - Math.exp(-tt * 2.2)) / 2.2;   // drag: it slows as it spreads
        dustBuf.push(x0 + Math.cos(a) * sp * d, y0 + up * d + 0.1 * tt, z0 + Math.sin(a) * sp * d, 0.18 + 0.6 * Math.sqrt(u) * (0.7 + 0.6 * rnd()),
          0.62 * shade, 0.55 * shade, 0.44 * shade, 0.5 * (1 - u) ** 1.6 * Math.min(1, u * 12));
      }
    }
    return dustBuf.length / 8;
  }
  buildStatic(null);

  /* camera */
  const cam = { tx: isl.camp.x, ty: heightAt(isl, isl.camp.x, isl.camp.z), tz: isl.camp.z, yaw: Math.atan2(isl.camp.z - isl.landing.z, isl.camp.x - isl.landing.x) + Math.PI, pitch: 0.55, dist: 60, fly: null };
  let VP = null, invVP = null, eye = [0, 0, 0], vw = 1, vh = 1;

  /* Fog: the sky's colour at the horizon, from the kit's disc-free radiance (never sampled
     from the pass, which would put the sun and moon in the fog). The mean over 8 azimuths at
     2° altitude, exposed and mapped 1 - exp(-x) like the pass's zmhAtmosphere, plus the night
     airglow: the pass's own value before its gamma, so the fog meets the horizon. Recomputed
     only when the clock has moved more than a game minute. */
  let fogJd = NaN, fogCol = [0, 0, 0];
  const horRing = new Float32Array(48);
  function skyFog(light) {
    if (Math.abs(light.jdUT - fogJd) <= 1 / 1440) return fogCol;
    const d = light.sun.dir, sunEnu = [d[0], d[1], -d[2]];   // host -> ENU under SKY_FRAME
    const alt = 2 * Math.PI / 180, sum = [0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const az = k / 8 * Math.PI * 2, L = ZMH_SKY.skyRadiance([Math.cos(alt) * Math.sin(az), Math.sin(alt), Math.cos(alt) * Math.cos(az)], sunEnu, { quality: 'low' });
      for (let c = 0; c < 3; c++) sum[c] += 1 - Math.exp(-L[c] * light.exposure);
    }
    const ns = ZMH_SKY_WEBGL.SKY_DEFAULTS.nightSky;
    fogJd = light.jdUT; fogCol = sum.map((v, c) => v / 8 + light.nightFade * ns[c]);
    // the horizon ring for the far sea: the same disc-free colour just above the horizon
    // (0.5°) at 16 bearings, bearing k at azimuth k/16 turn east of north
    const lo = 0.5 * Math.PI / 180;
    for (let k = 0; k < 16; k++) {
      const az = k / 16 * Math.PI * 2, L = ZMH_SKY.skyRadiance([Math.cos(lo) * Math.sin(az), Math.sin(lo), Math.cos(lo) * Math.cos(az)], sunEnu, { quality: 'low' });
      for (let c = 0; c < 3; c++) horRing[k * 3 + c] = 1 - Math.exp(-L[c] * light.exposure) + light.nightFade * ns[c];
    }
    return fogCol;
  }
  /* The framebuffer rows the sky can show in, as [y, height] for gl.scissor. A software GPU
     (SwiftShader, which the gates run on) shades a full-screen pass in full even where the
     depth test then rejects it, and the kit's atmosphere is costly per pixel: unscissored it
     nearly doubled the frame (210 -> 400 ms at noon) with no sky in view. Below an elevation
     of -dip the kit only draws black anyway (it is ground to the kit); whatever background is
     left down there is the far sea's (VS_FAR), drawn unscissored after this. The camera never rolls, so a band of rows is exact, and
     a below-horizon elevation is reached lowest on the screen's side edge (ndc x = 1). */
  const unproj = (nx, ny, z) => { const m = invVP, w = m[3] * nx + m[7] * ny + m[11] * z + m[15]; return [(m[0] * nx + m[4] * ny + m[8] * z + m[12]) / w, (m[1] * nx + m[5] * ny + m[9] * z + m[13]) / w, (m[2] * nx + m[6] * ny + m[10] * z + m[14]) / w]; };
  const rayElev = (ny) => { const a = unproj(1, ny, -1), b = unproj(1, ny, 1), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return d[1] / Math.hypot(d[0], d[1], d[2]); };
  function skyRows(ch) {
    const s = -Math.sin(Math.atan2(Math.max(0, eye[1]), 1500) + 0.01);
    if (rayElev(1) < s) return [0, 0];       // no sky in view: draw nothing, still check the frame
    if (rayElev(-1) >= s) return [0, ch];
    let lo = -1, hi = 1;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (rayElev(m) >= s) hi = m; else lo = m; }
    const y0 = Math.max(0, Math.floor((lo + 1) / 2 * ch) - 2);
    return [y0, ch - y0];
  }
  // Everything the lit programs need, from the kit's lighting for this frame.
  function sceneLight(light) {
    const ambSky = light.ambient.map((a, c) => Math.max(a * AMB_GAIN, NIGHT_FLOOR[c]));
    return {
      sun: light.sun.dir, sunCol: light.sun.color.map((v) => v * SUN_GAIN),
      moon: light.moon.dir, moonCol: light.moon.color,
      ambSky, ambGround: ambSky.map((v) => v * 0.5), fog: skyFog(light),
    };
  }

  function setCommon(pg, U, env, t, fire) {
    gl.uniformMatrix4fv(U.uVP, false, VP);
    if (U.uSun) gl.uniform3fv(U.uSun, env.sun);
    if (U.uSunCol) gl.uniform3fv(U.uSunCol, env.sunCol);
    if (U.uMoon) gl.uniform3fv(U.uMoon, env.moon);
    if (U.uMoonCol) gl.uniform3fv(U.uMoonCol, env.moonCol);
    if (U.uAmbSky) gl.uniform3fv(U.uAmbSky, env.ambSky);
    if (U.uAmbGround) gl.uniform3fv(U.uAmbGround, env.ambGround);
    if (U.uFog) gl.uniform3fv(U.uFog, env.fog);
    if (U.uFogD) gl.uniform1f(U.uFogD, 2200);
    if (U.uEye) gl.uniform3fv(U.uEye, eye);
    if (U.uTime) gl.uniform1f(U.uTime, t);
    if (U.uFire) gl.uniform3fv(U.uFire, fire.p);
    if (U.uFireI) gl.uniform1f(U.uFireI, fire.i);
  }

  const dyn = [], caps = [], discs = [], fireBuf = [];
  function frame(sim, rigs, capsOf, t, opts = {}) {
    const dpr = Math.min(Q.dpr, window.devicePixelRatio || 1);
    if (dpr !== skyDpr) { skyDpr = dpr; sky.setConfig({ dpr }); }
    const cw = Math.floor(canvas.clientWidth * dpr), ch = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    vw = canvas.clientWidth; vh = canvas.clientHeight;
    gl.viewport(0, 0, cw, ch);
    // what the static scene shows: every tree felled, every rock's size and every bush's picking (the
    // whole of each: a sum or a length can stay the same while the scene changes, e.g. a bush first
    // picked bare, which adds a 0)
    // and its limbs: those cut, how far each is bucked and taken, and which trees someone is at (whose
    // next cut is grown ahead)
    const rt = performance.now() / 1000;
    updateFalls(sim, rt);
    const atTree = Object.keys(sim.world.reserved || {}).filter((k) => k[0] === 't').sort().join();
    const sig = Object.keys(sim.world.felled).length + ':' + JSON.stringify(sim.world.fallen) + ':' + JSON.stringify(sim.world.rocks) + ':' + JSON.stringify(sim.world.bushes) + ':' + JSON.stringify(sim.world.patch || {}) + ':' + JSON.stringify(sim.world.limbs || {}) + ':' + atTree;
    if (sig !== staticSig) { staticSig = sig; buildStatic(sim); }
    wearGround(sim, performance.now() / 1000);
    pathGround(sim);
    // camera
    if (cam.fly) { const k = Math.min(1, cam.fly.k += 0.06); const e = k * k * (3 - 2 * k); for (const f of ['tx', 'ty', 'tz', 'dist']) cam[f] = cam.fly.from[f] + (cam.fly.to[f] - cam.fly.from[f]) * e; if (k >= 1) cam.fly = null; }
    const ground = heightAt(isl, cam.tx, cam.tz);
    const cp = Math.cos(cam.pitch), ex = cam.tx + Math.cos(cam.yaw) * cp * cam.dist, ez = cam.tz + Math.sin(cam.yaw) * cp * cam.dist;
    let ey = cam.ty + Math.sin(cam.pitch) * cam.dist; ey = Math.max(ey, heightAt(isl, ex, ez) + 1.2, 0.8);
    eye = [ex, ey, ez];
    const V = lookAt(eye, [cam.tx, cam.ty, cam.tz]);
    VP = mmul(persp(0.9, vw / vh, 0.25, 4000), V);
    invVP = inv(VP);
    // the sky's clock: game day 1 is SKY_START (the island's start date), game noon is local mean solar noon
    const dayIndex = Math.floor(sim.t / DAY), hour = (sim.t % DAY) / 3600;
    const jdUT = ZMH_SKY.gameClockToJd(SKY_START, dayIndex, hour, SKY_OBSERVER.lonEastDeg);
    const light = sky.update(jdUT);   // this frame's sun lights the opaque pass below
    const env = sceneLight(light);
    const night = 1 - Math.max(0, Math.min(1, (Math.sin(light.sun.altDeg * Math.PI / 180) + 0.08) / 0.35));
    // the fire it lights: the built one nearest where the camera looks (zmh-vfx's firelight is one fire;
    // the camp by the pond's is some 370 m from the beach's, where its light has fallen to nothing)
    const fireSite = sim.sites.filter((x) => (x.type === 'campfire' || x.type === 'pondfire') && x.done).sort((a, b) => Math.hypot(a.x - cam.tx, a.z - cam.tz) - Math.hypot(b.x - cam.tx, b.z - cam.tz))[0];
    // zmh-vfx's firelight: its height over the fire and its night-scaled intensity (the flicker is in the shader)
    const fl = campfireBoxesLight(t, { night, lit: !!fireSite });
    const fire = { p: fireSite ? [fireSite.x + fl.position[0], heightAt(isl, fireSite.x, fireSite.z) + fl.position[1], fireSite.z + fl.position[2]] : [0, -999, 0], i: fl.intensity };

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // terrain
    gl.disable(gl.CULL_FACE);
    gl.useProgram(P.terrain.p); setCommon(P.terrain, P.terrain.U, env, t, fire);
    if (MT.ground) bindGround(gl, P.terrain.U, MT.ground, { detail: Q.groundDetail, far: Q.groundFar, eye });
    gl.bindVertexArray(tVAO); gl.drawElements(gl.TRIANGLES, tCount, gl.UNSIGNED_INT, 0);
    if (pathN) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4); gl.bindVertexArray(pVAO); gl.drawElements(gl.TRIANGLES, pathN, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL); }
    // scenery and buildings
    gl.useProgram(P.box.p); setCommon(P.box, P.box.U, env, t, fire);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(boxStatic.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, boxStatic.n);
    // the plants: zmh-flora draws every level of detail and the grass in this pass, lit by setCommon
    let flora = null, wind = null;
    if (FL.gl) {
      const fadeIn = Math.max(0, Math.min(1, (GRASS_FAR - cam.dist) / (GRASS_FAR - GRASS_NEAR))), grass = fadeIn > 0.02;
      if (grass) grassCells(sim);
      wind = windOf(t);
      fallInstances(rt);
      FL.gl.draw({
        VP, eye, wind: { t, ...wind }, focus: grass ? [cam.tx, cam.ty, cam.tz] : null,
        grassRadius: Q.grassRadius, grassDensity: Q.grassDensity * fadeIn, lodScale: Q.lodScale, minLod: Q.minLod, forceLod: opts.forceLod,
        uniforms: (p, U) => setCommon(null, U, env, t, fire),
      });
      const st = FL.gl.stats;
      flora = { ready: FL.ready, pending: FL.pending(), mode: FL.mode, failed: FL.failed.slice(), instances: st.instances.slice(), grassBlades: st.grassBlades, triangles: Math.round(st.triangles) };
      gl.useProgram(P.box.p);
    }
    dyn.length = 0; buildDynamic(sim, rigs, t); fallLogs(rt);
    // the crate: in the boat until it is set on the sand, and every crate set there since
    if (opts.boat && opts.boat.crate) { const q = opts.boat.crate; box(dyn, q[0], q[1], q[2], CRATE.half[0] * 2, CRATE.half[1] * 2, CRATE.half[2] * 2, opts.boat.crateYaw, CRATE_C); }
    for (const q of sim.crates || []) box(dyn, q.x, heightAt(isl, q.x, q.z) - 0.02, q.z, CRATE.half[0] * 2, CRATE.half[1] * 2, CRATE.half[2] * 2, q.yaw, CRATE_C);
    let emissiveBoxes = 0;   // box instances carrying the emissive flag (negative red); the drive suite checks none are left
    for (let i = 7; i < dyn.length; i += 11) if (dyn[i] < 0) emissiveBoxes++;
    gl.bindBuffer(gl.ARRAY_BUFFER, boxDyn.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dyn), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(boxDyn.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, dyn.length / 11);
    // zmh-materials: rocks, stumps, stones on the ground, buildings by progress, loose logs and stones
    let mat = null;
    if (MT.gl) {
      const t0 = performance.now();
      scatterNear();
      for (const id of MI.dyn.keys()) dynSeen.add(id);
      for (const id of dynSeen) MT.gl.setInstances(id, MI.dyn.get(id) || []);
      MT.gl.draw({ VP, eye, uniforms: (p, U) => setCommon(null, U, env, t, fire) });
      const st = MT.gl.stats;
      let rockTris = 0; for (const [key, id] of MT.meshes) if (key.startsWith('rock')) rockTris += (MI.stat.get(id) || []).length * MT.tris.get(id);
      mat = { rocks: matCount.rocks, ledges: matCount.ledges, ledgesUp: matCount.ledgesUp, steps: matCount.steps, rockTris, stumps: matCount.stumps, fallen: matCount.fallen, scatter: matCount.scatter, parts: matCount.parts, loose: matCount.loose, lashings: matCount.lashings, coils: matCount.coils, water: matCount.water, pathTris: pathN / 3, meshes: st.meshes, instances: st.instances, draws: st.draws, triangles: st.triangles, ms: +(performance.now() - t0).toFixed(2), groundMs: MT.ms, failed: MT.failed };
    }
    // settlers
    caps.length = 0;
    const skins = opts.skins || [];
    // capsules only for a settler whose skinned body is not built yet (or when checks ask for them)
    for (let i = 0; i < rigs.length; i++) { if (skins[i]) continue; const arr = capsOf(i); for (let k = 0; k < arr.length; k += 9) caps.push(arr[k], arr[k + 1], arr[k + 2], arr[k + 3], arr[k + 4], arr[k + 5], arr[k + 6], arr[k + 7], ...opts.colors[i][arr[k + 8]]); }
    gl.useProgram(P.cap.p); setCommon(P.cap, P.cap.U, env, t, fire);
    gl.bindBuffer(gl.ARRAY_BUFFER, capI.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(caps), gl.DYNAMIC_DRAW);
    if (caps.length) { gl.bindVertexArray(capI.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, capI.verts, caps.length / 11); }
    let skinned = 0;
    for (let i = 0; i < rigs.length; i++) {
      const skin = skins[i]; if (!skin) continue;
      if (!skinned++) { gl.useProgram(P.skin.p); setCommon(P.skin, P.skin.U, env, t, fire); }
      const o = skinVAO(skin);
      gl.uniform4fv(P.skin.U.uSkinBones, packSkinBones(skin, rigs[i].J, bonesBuf));
      gl.bindVertexArray(o.vao); gl.drawElements(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, 0);
    }
    // the hand tools at work: zmh-3d's meshes where toolUse puts them (in hand, and an axe on the bench)
    let tools = 0;
    const drawn = [];
    for (let i = 0; i < rigs.length; i++) for (const { tool, frame: F } of workTools(rigs[i])) drawn.push({ tool, frame: F });
    // the rowboat and its oars (main.js boatScene): the hull in the boat's frame, the oars between
    // their locks and the rower's hands
    const BS = opts.boat;
    if (BS) {
      const c = Math.cos(BS.P.yaw), sn = Math.sin(BS.P.yaw);
      drawn.push({ tool: 'boat:hull', frame: { o: [BS.P.x, BOAT.lift + BS.P.y0, BS.P.z], x: [c, 0, sn], y: [0, 1, 0], z: [-sn, 0, c] } });
      for (const q of BS.oars) drawn.push({ tool: 'boat:oar', frame: oarFrame(q.lock, q.grip) });
    }
    for (const { tool, frame: F } of drawn) {
      if (!tools++) { gl.useProgram(P.tool.p); setCommon(P.tool, P.tool.U, env, t, fire); }
      const o = toolVAO(tool), U = P.tool.U;
      gl.uniform3fv(U.uO, F.o); gl.uniform3fv(U.uX, F.x); gl.uniform3fv(U.uY, F.y); gl.uniform3fv(U.uZ, F.z);
      gl.bindVertexArray(o.vao); gl.drawElements(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, 0);
    }
    // the sky, at the far plane behind the opaque pass and BEFORE the water: the water writes
    // no depth, so a sky drawn after it would paint over open sea. It leaves BLEND off,
    // DEPTH_TEST on, LESS, depthMask true, and no program, VAO or ARRAY_BUFFER bound.
    // Scissored to the rows where it can show (skyRows); always called, so the kit checks the
    // frame's handedness every frame even when no row of sky is in view.
    const rows = skyRows(ch);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, rows[0], cw, rows[1]);
    sky.draw({ viewProj: VP, jdUT });
    gl.disable(gl.SCISSOR_TEST);
    // the far sea: background pixels below the horizon (the kit leaves them black); see VS_FAR
    gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
    gl.useProgram(P.far.p); setCommon(P.far, P.far.U, env, t, fire);
    gl.uniformMatrix4fv(P.far.U.uInvVP, false, invVP); gl.uniform3fv(P.far.U.uRing, horRing);
    gl.bindVertexArray(farVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS); gl.depthMask(true);
    // water (blended)
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(P.water.p); setCommon(P.water, P.water.U, env, t, fire);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dTex); gl.uniform1i(P.water.U.uDepth, 0); gl.uniform4f(P.water.U.uMap, 0, 0, W * C, H * C);
    gl.bindVertexArray(wVAO); gl.drawArrays(gl.TRIANGLES, 0, wCount);
    // shadows and the selection ring
    discs.length = 0;
    for (let i = 0; i < rigs.length; i++) { if (opts.inBoat && opts.inBoat.has(i)) continue; const r = rigs[i], p = r.J[0], gy = pierDeckAt(p.x, p.z) ?? standAt(isl, p.x, p.z); discs.push(p.x, gy + 0.04, p.z, 0.5, 0, 0, 0, 0.45 * (1 - night * 0.6)); if (opts.selected === i) discs.push(p.x, gy + 0.05, p.z, 0.85, 1, 0.82, 0.3, -0.95); }
    gl.useProgram(P.disc.p); gl.uniformMatrix4fv(P.disc.U.uVP, false, VP);
    gl.bindBuffer(gl.ARRAY_BUFFER, discI.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(discs), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(discI.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, discs.length / 8);
    // the campfire's flame: zmh-vfx's particle fire (campfire.particles.embers), additive sprites
    // with the module's own reference shaders; one fire per built campfire, at its ground point
    fireBuf.length = 0;
    for (const x of sim.sites) {
      if ((x.type !== 'campfire' && x.type !== 'pondfire') || !x.done) continue;
      const n0 = fireBuf.length, gy = heightAt(isl, x.x, x.z);
      campfireParticlesInstances(campfireParticles(t, { embers: true }), fireBuf);
      for (let i = n0; i < fireBuf.length; i += 8) { fireBuf[i] += x.x; fireBuf[i + 1] += gy; fireBuf[i + 2] += x.z; }
    }
    if (fireBuf.length > 0) {
      gl.useProgram(P.fire.p);
      gl.uniformMatrix4fv(P.fire.U.uVP, false, VP);
      gl.uniform3f(P.fire.U.uCamRight, V[0], V[4], V[8]);
      gl.uniform3f(P.fire.U.uCamUp, V[1], V[5], V[9]);
      gl.bindBuffer(gl.ARRAY_BUFFER, fireI.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fireBuf), gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);
      gl.bindVertexArray(fireI.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, fireI.verts, fireBuf.length / 8);
    }
    // the dust where a limb landed: the fire's sprites, blended normally (dust hides, it does not glow)
    const puffs = dust(rt, 1 - 0.75 * night);
    if (puffs > 0) {
      gl.useProgram(P.fire.p);
      gl.uniformMatrix4fv(P.fire.U.uVP, false, VP);
      gl.uniform3f(P.fire.U.uCamRight, V[0], V[4], V[8]);
      gl.uniform3f(P.fire.U.uCamUp, V[1], V[5], V[9]);
      gl.bindBuffer(gl.ARRAY_BUFFER, fireI.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dustBuf), gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.bindVertexArray(fireI.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, fireI.verts, puffs);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    return { night, light, flames: fireBuf.length / 8, dust: puffs, falling: [...falls.values()].filter((f) => !f.landed).map((f) => ({ tree: f.tree.id, j: f.j, leafy: !!f.leafy })), emissiveBoxes, skinned, capsules: caps.length / 11, tools, flora, wind, mat, staticBoxes: boxStatic.n };
  }

  /* buildings by stage, piles, carried loads, traps, the fire */
  const CRATE_C = [0.62, 0.47, 0.3], STEP_ROCK = [0.42, 0.41, 0.4], WOOD = [0.52, 0.36, 0.2], LOG = [0.44, 0.3, 0.17], STONE = [0.52, 0.51, 0.48], THATCH = [0.66, 0.58, 0.32], CLOTH = [0.55, 0.45, 0.35];
  // The buildings, part by part (structures.js): a site's frame has x along the camp's right and z
  // along fwd (inland); a log part's axis (cos tilt cos yaw, sin tilt, cos tilt sin yaw) is in that
  // frame, so its world yaw turns with the frame. The parts that stand are the first shownOf(site) (pier.js).
  const frameOf = (L, o, gy) => ({ x: o.x, z: o.z, gy, rx: L.right.x, rz: L.right.z, fx: L.fwd.x, fz: L.fwd.z });
  const toW = (F, px, pz) => [F.x + F.rx * px + F.fx * pz, F.z + F.rz * px + F.fz * pz];
  const wyaw = (F, a) => Math.atan2(F.rz * Math.cos(a) + F.fz * Math.sin(a), F.rx * Math.cos(a) + F.fx * Math.sin(a));
  const shown = (x) => (!STRUCTURES[x.type] ? 0 : shownOf(x));
  let partsSig = '';
  // The shore cabins' shutters (item 9a, W3c): zmh-materials' shutterMesh about its hinge, at SHUT_Q steps of its
  // swing (a mesh a step, made when first drawn). The site frame is a mirror of the world's (its x is -x of a mesh
  // turned to face fwd), so a shutter on the site's side sg is drawn with the mesh made for side -sg.
  const SHUT_M = VENT.members.find((m) => m.role === 'shutter'), SHUT_Q = 12;
  const shutterId = (side, q) => matId('shutter:' + side + ':' + q, () => shutterMesh({ ...SHUT_M, side, hinge: [0, 0, 0], open: VENT_OPTS.shutters * q / SHUT_Q }, 1));
  // the shutters swinging under a settler's hand now (zmh-anim's shutter-open and -shut, sim.js windowSteps):
  // 'cabin:window' -> the settler
  const swinging = (sim) => {
    const m = new Map();
    for (const s of sim.settlers) if (s.pass && /^shutter-/.test(s.pass.name)) { const st = s.task && s.task.steps[s.task.i]; if (st && st.fx === 'setWindow') m.set(st.cabin + ':' + st.w, s); }
    return m;
  };
  function buildParts(sim) {
    // (and the shower stalls' valves: a tub is drawn with its valve open while its water runs)
    const swing = swinging(sim);
    const sig = sim.sites.map((x) => x.type + ':' + (x.type === 'path' && x.path ? x.path.segs.map((g) => g.st).join('') + JSON.stringify(x.have) : shown(x))).join() + '|' + (sim.tubs || []).map((u) => (u.open > 0.5 ? 1 : 0)).join('') + '|' + JSON.stringify(sim.windows || {}) + [...swing.keys()].join();
    if (sig === partsSig) return;
    partsSig = sig;
    const prev = [...MI.parts.keys()]; MI.parts.clear(); matCount.parts = 0; matCount.lashings = 0;
    for (const x of sim.sites) {
      const P = partsOf(x); if (!P.length) continue;
      const F = frameOf(sim.lay, x, heightAt(isl, x.x, x.z)), n = shown(x);
      // (a pier's lashings are its own: its parts are made for its beach)
      const lt = x.type === 'pier' ? 'pier' + x.x.toFixed(2) + ',' + x.z.toFixed(2) : x.type;
      let tubK = 0, bedK = 0;   // the shower stalls' tubs, in order (sim.tubs); the cabin's beds (lay.pondCabins[x.cabin].beds)
      for (let i = 0; i < n; i++) {
        const p = P[i], [wx, wz] = toW(F, p.x, p.z);
        if (p.lash) {
          // the two logs' segments in world directions, about the joint
          const W = (q) => [F.rx * (q[0] - p.x) + F.fx * (q[2] - p.z), q[1] - p.y, F.rz * (q[0] - p.x) + F.fz * (q[2] - p.z)];
          const seg = (g) => ({ p0: W(g.p0), p1: W(g.p1), r: g.r });
          push(MI.parts, lashId(lt, i, F, seg(p.a), seg(p.b)), { x: wx, y: F.gy + p.y, z: wz, yaw: 0, tilt: 0, scale: 1 }); matCount.lashings++;
        } else if (p.roof) push(MI.parts, partId({ type: 'roof', ...p.roof }), { x: wx, y: F.gy + p.y, z: wz, yaw: wyaw(F, p.fall) - Math.PI / 2, tilt: 0, scale: 1 });   // the site frame is a mirror of the world's: turn after converting
        else if (p.vessel === 'tub') {
          // a shower's tub on its deck, its valve and rose under it (zmh-materials' tubMesh, the lever shut, or
          // open while its water runs: sim.tubs);
          // turned so its front (-z, where the lever opens to) faces the site's front: the site frame is a
          // mirror of the world's, so its yaw comes from fwd rather than from wyaw
          const open = sim.tubs && sim.tubs[tubK++] && sim.tubs[tubK - 1].open > 0.5 ? 1 : 0;
          push(MI.parts, matId('tub:' + open, () => tubMesh({ seed: 1, open })), { x: wx, y: F.gy + p.y, z: wz, yaw: Math.atan2(-F.fx, F.fz), tilt: 0, scale: 1 });
        } else if (p.bed) {
          // a bed in the cabin by the pond: zmh-materials' bed drawn whole (structureMesh), its length along
          // the site's z (yaw from fwd, as the tub's: the site frame is a mirror of the world's), standing on
          // the highest ground under its legs (sim.js cabinOf: the sim's bed top is that plus its height)
          const C = x.type === 'pondcabin' ? (sim.lay.pondCabins || [])[x.cabin ?? 0] : x.type === 'shorecabin' ? (sim.lay.shoreCabins || [])[x.cabin ?? 0] : null, B = C ? C.beds[bedK++] : null;
          push(MI.parts, matId('bed', () => structureMesh('bed', { seed: 1 })), { x: wx, y: (B ? B.gy : F.gy) + p.y, z: wz, yaw: Math.atan2(-F.fx, F.fz), tilt: 0, scale: 1 });
        } else if (p.shutter != null) {
          // a shore cabin's shutter, propped open or shut as its window is (comfort.js windowsOf), or left to the
          // frame's own drawing while a settler swings it (swungShutters)
          const k = x.cabin ?? 0;
          if (!swing.has(k + ':' + p.shutter)) push(MI.parts, shutterId(-Math.sign(p.x), windowsOf(sim, k)[p.shutter] ? SHUT_Q : 0), { x: wx, y: F.gy + p.y, z: wz, yaw: Math.atan2(-F.fx, F.fz), tilt: 0, scale: 1 });
        } else if (p.k === 'plank') push(MI.parts, plankId(i % 3, 'p'), { x: wx, y: F.gy + p.y, z: wz, yaw: wyaw(F, p.yaw), tilt: 0, scale: 1 });
        else if (isStone(p.k)) push(MI.parts, hewnId(p.k, i % 3, 'p'), { x: wx, y: F.gy + p.y - 0.02, z: wz, yaw: wyaw(F, p.yaw), tilt: 0, scale: 1 });
        else push(MI.parts, klogId(p.k, i % 2, 'p'), { x: wx, y: F.gy + p.y, z: wz, yaw: wyaw(F, p.yaw), tilt: p.tilt, scale: 1 });
        matCount.parts++;
      }
    }
    // the paths: a small 8 ft log along each edge of a finished stretch, half sunk; what has been carried
    // out and not used yet beside its stretch (a slab on the right of the way out, logs on the left)
    for (const x of sim.sites) if (x.type === 'path' && x.path) {
      const W = pathWaiting(x);
      x.path.segs.forEach((g, i) => {
        const r = logR(PATH.log), log = (a, b, v, sink) => {
          const ya = meshY(a[0], a[1]), yb = meshY(b[0], b[1]), dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
          push(MI.parts, klogId(PATH.log, v, 'p'), { x: (a[0] + b[0]) / 2, y: (ya + yb) / 2 + r * sink, z: (a[1] + b[1]) / 2, yaw: Math.atan2(dz, dx), tilt: Math.asin((yb - ya) / Math.hypot(L, yb - ya)), scale: 1 });
          matCount.parts++;
        };
        if (g.st >= DONE) edgeLogs(g).forEach((e, k) => log(e.a, e.b, (i + k) % 2, 0.6));
        const f = segFrame(g);
        for (let k = 0; k < W[i].logs; k++) { const o = 1.3 + k * 0.28; log([g.a[0] + f.nx * o + f.ux * 0.1, g.a[1] + f.nz * o + f.uz * 0.1], [g.b[0] + f.nx * o - f.ux * 0.1, g.b[1] + f.nz * o - f.uz * 0.1], k, 1); }
        if (W[i].block) { const B = blockAt(g); push(MI.parts, hewnId(PATH.block, i % 3, 'p'), { x: B.x, y: meshY(B.x, B.z) - 0.02, z: B.z, yaw: Math.atan2(f.uz, f.ux), tilt: 0, scale: 1 }); matCount.parts++; }
      });
    }
    for (const id of prev) if (!MI.parts.has(id)) MT.gl.setInstances(id, []);
    for (const [id, l] of MI.parts) MT.gl.setInstances(id, l);
  }
  // Loose materials in stacks (CD, 2026-12-05: "sitting on top of each other like in a stack"): logs
  // lie along the frame's x, side by side in bays along z, each bay a pyramid (row j has one log
  // fewer and sits in the hollows of the row below, r sqrt 3 higher), one size and length a bay, the
  // longest first; stone in courses beside them. Returns pieces { k, x, y, z, yaw, tilt } in world
  // space. o: { x0 (logs' centre along x), z0, dz (+1 / -1: which way bays go), zMax (where a raised
  // base ends), base (its height), stoneX (where stone starts along x), max }
  const SQ3 = Math.sqrt(3);
  function stack(F, map, o) {
    const out = [], keys = sortKeys(Object.keys(map).filter((k) => map[k] > 0));
    let z = o.z0, base = o.base || 0, n = 0;
    for (const k of keys) {
      if (!isLog(k)) continue;
      const r = logR(k), n0 = Math.max(2, Math.floor(0.62 / (2 * r))), cap = n0 * (n0 + 1) / 2;
      let left = Math.min(map[k], o.max - n);
      while (left > 0) {
        const w = n0 * 2 * r + 0.04;
        if (o.zMax != null && base && (z + w * o.dz) * o.dz > o.zMax * o.dz) { base = 0; z = o.zMax + 0.4 * o.dz; }
        for (let j = 0, m = 0; j < n0 && left > 0; j++) for (let i = 0; i < n0 - j && left > 0; i++, m++) {
          const zz = z + o.dz * (r + j * r + i * 2 * r + 0.02), [wx, wz] = toW(F, o.x0, zz);
          out.push({ k, x: wx, y: F.gy + base + r + j * r * SQ3, z: wz, yaw: wyaw(F, 0), tilt: 0 });
          left--; n++;
        }
        z += w * o.dz;
      }
    }
    // stone: blocks, slabs, cubes in courses of a 3 x 2 layout, then up, a stack a size
    let sx = o.stoneX ?? 1.6;
    for (const k of keys) {
      if (!isStone(k) || k === 'sG') continue;
      const [a, h, c] = STONES[k].size;
      for (let i = 0, m = Math.min(map[k], 60); i < m; i++) {
        const lay = Math.floor(i / 6), q = i % 6, [wx, wz] = toW(F, sx + (q % 3) * (a + 0.02), o.z0 + o.dz * ((Math.floor(q / 3) + 0.5) * (c + 0.02)));
        out.push({ k, x: wx, y: F.gy + lay * (h + 0.005), z: wz, yaw: wyaw(F, (i % 3) * 0.05), tilt: 0, stone: true });
      }
      sx += 3 * (a + 0.02) + 0.15;
    }
    // planks: a pile beside the stone, lying along the frame's z, two side by side, up to 20 high
    for (let i = 0, m = Math.min(map.plank || 0, 40); i < m; i++) {
      const [wx, wz] = toW(F, sx + (i % 2) * (PLANK.width + 0.02) + PLANK.width / 2, o.z0 + o.dz * (PLANK.length / 2 + 0.05));
      out.push({ k: 'plank', v: i % 3, x: wx, y: F.gy + PLANK.thickness * (Math.floor(i / 2) + 0.5), z: wz, yaw: wyaw(F, Math.PI / 2), tilt: 0 });
    }
    if (map.plank > 0) sx += 2 * (PLANK.width + 0.02) + 0.15;
    // rope: coils on the ground beside the stone, four to a row
    for (let i = 0, m = Math.min(map.rope || 0, 12); i < m; i++) {
      const [wx, wz] = toW(F, sx + (i % 4) * 0.3 + 0.15, o.z0 + o.dz * (0.15 + Math.floor(i / 4) * 0.3));
      out.push({ k: 'rope', coil: true, v: i % 3, x: wx, y: F.gy, z: wz, yaw: i * 1.3, tilt: 0 });
    }
    return out;
  }
  const stackCache = new Map();
  function stacked(key, F, map, o) {
    const sig = key + JSON.stringify(map) + F.x.toFixed(2) + F.z.toFixed(2) + (o.base || 0);
    let e = stackCache.get(key);
    if (!e || e.sig !== sig) { e = { sig, list: stack(F, map, o) }; stackCache.set(key, e); }
    return e.list;
  }
  function emit(p) {
    // a thing at rest takes its variant from where it lies; a carried thing passes its own (p.v), its
    // place in the load, so it keeps one shape as it moves
    if (p.coil) {
      if (MT.gl) { push(MI.dyn, coilId(p.v, 'd'), { x: p.x, y: p.y, z: p.z, yaw: p.yaw, tilt: 0, scale: 1 }); matCount.loose++; matCount.coils++; }
      else box(dyn, p.x, p.y, p.z, 0.26, 0.03, 0.26, p.yaw, CLOTH);
      return;
    }
    if (p.k === 'plank') {
      if (MT.gl) { push(MI.dyn, plankId(p.v != null ? p.v % 3 : Math.abs((p.x * 13.1 + p.z * 7.7) | 0) % 3, 'd'), { x: p.x, y: p.y, z: p.z, yaw: p.yaw, tilt: p.tilt || 0, scale: 1 }); matCount.loose++; }
      else box(dyn, p.x, p.y - PLANK.thickness / 2, p.z, PLANK.length, PLANK.thickness, PLANK.width, p.yaw, LOG, p.tilt);
      return;
    }
    if (MT.gl) { push(MI.dyn, p.stone ? hewnId(p.k, p.v != null ? p.v % 3 : Math.abs((p.x * 7.3 + p.z * 3.1) | 0) % 3, 'd') : klogId(p.k, p.v != null ? p.v % 2 : (Math.abs(p.x * 13.1 + p.z * 7.7) | 0) % 2, 'd'), { x: p.x, y: p.y, z: p.z, yaw: p.yaw, tilt: p.tilt, scale: 1 }); matCount.loose++; return; }
    if (p.stone) { const sz = STONES[p.k].size; box(dyn, p.x, p.y, p.z, sz[0], sz[1], sz[2], p.yaw, STONE); }
    else { const r = logR(p.k); box(dyn, p.x, p.y - r, p.z, logLen(p.k), r * 2, r * 2, p.yaw, LOG, p.tilt); }
  }
  // The water (brain.js § water), zmh-materials' vessels: the cask by the fire; once the campfire is
  // built, the still's pot on two hearth stones (its rim STILL_RIM up) under the leaf that drips into
  // the cask, the pot gone from them while someone takes it down to the sea; and what a settler's move
  // holds (zmh-anim moves v11): a cup to drink from, the pot filled at the water's edge. An item gives
  // the point it is held by (`at`: a cup's base, a vessel's rim) and its axis (`up`), which turns the
  // mesh's +y: yaw toward the axis's lean, tilt down from upright.
  const vesselIds = { cask: () => matId('cask', () => caskMesh({ seed: 1 })), pot: () => matId('pot', () => potMesh({ seed: 1 })), cup: () => matId('cup', () => cupMesh({ seed: 1 })),
    bucket: () => matId('bucket', () => bucketMesh({ seed: 1 })),
    still: () => matId('still:cask', () => stillMesh({ rim: STILL_RIM, reach: VESSELS.still.reach, into: 'cask', seed: 1 })), hearth: () => matId('hearth', () => hewnMesh([0.26, STILL_RIM - VESSELS.pot.h, 0.1], 41, 0.12)) };
  const POT_GRIP = potMesh({ seed: 1 }).info.grip[1] - 0.02;   // the bail's top, less the hand's grip on it
  // whether a still task has pot k away from its hearth: until the step that sets it on is done
  const potAway = (T, k) => { if (!T || T.kind !== 'still' || !(T.pots || []).includes(k)) return false; const j = T.steps.findIndex((q) => q.fx === 'potOn' && q.pot === k); return j >= 0 && T.i <= j; };
  const axis = (u) => ({ yaw: Math.atan2(u.z, u.x), tilt: -Math.atan2(Math.hypot(u.x, u.z), u.y) });
  function water(sim, rigs) {
    const L = sim.lay, at = (q) => { const p = L.at(...q); return { x: p.x, z: p.z, y: heightAt(isl, p.x, p.z) }; };
    const cask = at(WATER_AT.cask), put = (k, o) => { push(MI.dyn, vesselIds[k](), { tilt: 0, scale: 1, ...o }); matCount.water++; };
    put('cask', { x: cask.x, y: cask.y, z: cask.z, yaw: Math.atan2(L.fwd.z, L.fwd.x) + 0.4 });
    // each still (the second once the call's crate has brought its pot), its leaf from the pot to the cask
    if (built(sim, 'campfire')) for (let k = 0; k < potsOf(sim); k++) {
      const pot = at(WATER_AT.pots[k]), yaw = Math.atan2(cask.z - pot.z, cask.x - pot.x);
      put('still', { x: pot.x, y: pot.y, z: pot.z, yaw });
      for (const sd of [-1, 1]) put('hearth', { x: pot.x - Math.sin(yaw) * 0.1 * sd, y: pot.y, z: pot.z + Math.cos(yaw) * 0.1 * sd, yaw });
      if (!sim.settlers.some((s) => potAway(s.task, k))) put('pot', { x: pot.x, y: pot.y + STILL_RIM - VESSELS.pot.h, z: pot.z, yaw });
    }
    // the pots someone has taken to the sea: by the bail in the right hand (the first) and the left, on
    // the way down and back; while one is filled, the other stands in the shallows beside them
    rigs.forEach((r, i) => {
      const s = sim.settlers[i], T = s && s.task;
      if (!T || T.kind !== 'still') return;
      const st = T.steps[T.i], held = T.pots.filter((k) => potAway(T, k));
      held.forEach((k, j) => {
        if (st && st.act === 'fill' && st.pot === k && r.work && r.work.items) return;   // the move holds it
        if (st && st.act === 'fill') { const y = s.yaw || 0, x = s.x - Math.sin(y) * 0.4 * (j ? -1 : 1), z = s.z + Math.cos(y) * 0.4 * (j ? -1 : 1); put('pot', { x, y: heightAt(isl, x, z), z, yaw: y }); return; }
        const h = r.J[j ? 12 : 8]; put('pot', { x: h.x, y: h.y - POT_GRIP, z: h.z, yaw: s.yaw || 0 });
      });
    });
    rigs.forEach((r, i) => {
      const s = sim.settlers[i], st = s && s.task && s.task.steps[s.task.i];
      for (const it of (r.work && r.work.items) || []) {
        if (it.kind !== 'cup' && it.kind !== 'vessel') continue;
        // the vessel a move holds by its rim (zmh-anim's fill and pour): the step's, a pot or a bucket
        const k = it.kind === 'cup' ? 'cup' : st && st.vessel === 'bucket' ? 'bucket' : 'pot', h = k === 'bucket' ? VESSELS.bucket.h : VESSELS.pot.h;
        const u = it.up, base = k === 'cup' ? it.at : { x: it.at.x - u.x * h, y: it.at.y - u.y * h, z: it.at.z - u.z * h };
        put(k, { x: base.x, y: base.y, z: base.z, ...axis(u) });
      }
    });
    buckets(sim, rigs, put);
  }
  // The buckets (brain.js § buckets): at home by the cask, put down where they were left, hanging by
  // their bails from a carrier's hands (zmh-anim's bucketHang), or, while the carrier works one at the
  // water or the cask, sits or lies, set on the ground at their side; and one being coopered, raised
  // stave by stave on the tool bench (zmh-materials' bucketMesh made, in twentieths).
  const MADE_STEPS = 20;
  const madeId = (q) => matId('bucket:made:' + q, () => bucketMesh({ seed: 1, made: q / MADE_STEPS }));
  function buckets(sim, rigs, put) {
    const L = sim.lay, carried = new Set();
    rigs.forEach((r, i) => {
      const s = sim.settlers[i], ids = s && s.carry && s.carry.buckets; if (!ids || !r.J) return;
      const st = s.task && s.task.steps[s.task.i], held = st && r.work && r.work.items && r.work.items.some((it) => it.kind === 'vessel') ? st.bucket : null;
      const hanging = ['walk', 'run', 'idle', 'pick', 'squat'].includes(s.act);
      ids.forEach((id, j) => {
        carried.add(id);
        if (id === held) return;   // the move holds it
        if (hanging) {
          const side = carryStyle(s.carry) === 'bucket' ? 'R' : j ? 'R' : 'L', h = bucketHang(r.J, side, r.s || 1);
          put('bucket', { x: h.base.x, y: h.base.y, z: h.base.z, yaw: s.yaw || 0 }); return;
        }
        const y = s.yaw || 0, sd = j ? 1 : -1, x = s.x - Math.sin(y) * 0.45 * sd, z = s.z + Math.cos(y) * 0.45 * sd;
        put('bucket', { x, y: heightAt(isl, x, z), z, yaw: y });
      });
    });
    sim.buckets.forEach((b, k) => {
      if (carried.has(b.id)) return;
      const p = b.x == null ? L.at(...WATER_AT.bucket(k)) : { x: b.x, z: b.z };
      put('bucket', { x: p.x, y: heightAt(isl, p.x, p.z), z: p.z, yaw: L.yaw + k * 0.7 });
    });
    // the one being coopered stands on the work top in front of its maker (zmh-anim tool use's bench
    // height), where the hammer and the brace come down
    sim.settlers.forEach((s, i) => {
      const T = s.task, st = T && T.kind === 'cooper' && T.steps[T.i], r = rigs[i];
      if (!st || st.do !== 'work' || !st.cooper || !T.makings || !r) return;
      const f = Math.min(1, (st.done || 0) / (st.mins * 60)), made = st.cooper[0] + (st.cooper[1] - st.cooper[0]) * f, q = Math.floor(made * MADE_STEPS);
      if (q / MADE_STEPS < BUCKET_MAKING.staves / VESSELS.bucket.staves) return;   // not a stave up yet
      const x = s.x + Math.cos(r.yaw) * 0.5, z = s.z + Math.sin(r.yaw) * 0.5;
      push(MI.dyn, madeId(q), { x, y: heightAt(isl, s.x, s.z) + BENCH_TOP, z, yaw: r.yaw, tilt: 0, scale: 1 }); matCount.water++;
    });
  }
  // A shutter swinging under a settler's hand: at the angle the move's item gives (zmh-anim's shutterPose: its
  // turn), about the window's hinge (sim.js ventWindows)
  function swungShutters(sim, rigs) {
    for (const [key, s] of swinging(sim)) {
      const r = rigs[sim.settlers.indexOf(s)], it = r && r.work && r.work.items && r.work.items.find((q) => q.kind === 'shutter');
      const [k, w] = key.split(':').map(Number), Wn = sim.lay.shoreCabins && sim.lay.shoreCabins[k] && sim.lay.shoreCabins[k].windows[w];
      if (!it || !Wn || !Number.isFinite(it.turn)) continue;
      const q = Math.max(0, Math.min(SHUT_Q, Math.round(it.turn / VENT_OPTS.shutters * SHUT_Q))), sg = Math.sign(VENT.windows[w].x);
      push(MI.dyn, shutterId(-sg, q), { x: Wn.hinge.x, y: Wn.hinge.y, z: Wn.hinge.z, yaw: Math.atan2(-sim.lay.fwd.x, sim.lay.fwd.z), tilt: 0, scale: 1 });
    }
  }
  function buildDynamic(sim, rigs, t) {
    const L = sim.lay, fwd = L.fwd, right = L.right;
    const kit = !!MT.gl;
    MI.dyn.clear(); matCount.loose = 0; matCount.steps = 0; matCount.coils = 0; matCount.water = 0;
    if (kit) { buildParts(sim); swungShutters(sim, rigs); }
    const local = (x, f, r, y, sx, sy, sz, c, pitch = 0, dyaw = 0) => {
      const px = x.x + fwd.x * f + right.x * r, pz = x.z + fwd.z * f + right.z * r;
      box(dyn, px, heightAt(isl, x.x, x.z) + y, pz, sx, sy, sz, (x.yaw == null ? L.yaw : x.yaw) + dyaw, c, pitch);
    };
    for (const x of sim.sites) {
      if (!STRUCTURES[x.type] || x.done || x.type === 'steps' || x.type === 'path') continue;
      const P = partsOf(x);
      // what has been brought and not yet put up, stacked in front of the site (its -z side; a pier's
      // up the beach beside its root)
      const n = shown(x), wait = { ...x.have };
      for (let i = 0; i < n; i++) if (P[i].k) addTo(wait, P[i].k, -1);
      const d = BUILDINGS[x.type].size[1], F = frameOf(L, x, heightAt(isl, x.x, x.z));
      const o = x.type === 'pier' ? { x0: 2.2, z0: 1.2, dz: 1, stoneX: 3.4, max: 60 } : { x0: -0.6, z0: -d / 2 - 0.9, dz: -1, stoneX: 1.0, max: 60 };
      for (const p of stacked('site' + x.id, F, wait, o)) emit(p);
      if (!kit && n === 0) { local({ ...x, yaw: L.yaw }, 0, -1, 0, 0.08, 0.5, 0.08, [0.8, 0.7, 0.4]); }
    }
    // the steps up the scarp (steps.js): a block of hewn rock a tread, from the lowest ground under it
    // to its top, laid from the foot up as the work goes on; the slight shade per tread shows the courses
    for (const x of sim.sites) if (x.type === 'steps' && x.stair) {
      const T = stairTreads(x.stair), n = x.done ? T.length : Math.floor(T.length * Math.min(1, x.prog / x.hours) + 1e-9);
      const nx = -Math.sin(x.stair.yaw), nz = Math.cos(x.stair.yaw), w = STAIR.width / 2;
      for (let i = 0; i < n; i++) {
        const t = T[i], lo = Math.min(heightAt(isl, t.x + nx * w, t.z + nz * w), heightAt(isl, t.x - nx * w, t.z - nz * w), heightAt(isl, t.x, t.z)) - 0.15;
        if (MT.gl) { const k = Math.max(1, Math.ceil((t.top - lo) / 0.25)); push(MI.dyn, stepId(k), { x: t.x, y: t.top - k * 0.25, z: t.z, yaw: x.stair.yaw, tilt: 0, scale: 1 }); matCount.steps++; continue; }
        const k = 0.94 + 0.06 * ((i * 7) % 5) / 4;
        box(dyn, t.x, lo, t.z, x.stair.tread + 0.01, t.top - lo, STAIR.width, x.stair.yaw, [STEP_ROCK[0] * k, STEP_ROCK[1] * k, STEP_ROCK[2] * k]);
      }
    }
    // the bench's sharpened tools lie on its top (0.82 m, zmh-anim tool use's bench)
    for (const x of sim.sites) if (x.type === 'toolbench' && x.done) { const fy = { ...x, yaw: Math.atan2(fwd.z, fwd.x) }; local(fy, 0, -0.4, 0.82, 0.1, 0.06, 0.5, [0.6, 0.6, 0.62]); local(fy, 0.1, 0.3, 0.82, 0.3, 0.06, 0.08, [0.4, 0.3, 0.2]); }
    // what the settlers at work are working on that the world does not draw (zmh-anim's props) and
    // their loose items: a board on trestles, a log seat, stones picked up, a snare's stick
    for (const r of rigs) for (const b of workBoxes(r)) box(dyn, ...b);
    if (kit) water(sim, rigs);
    // the stockpile at the storage spot: on the deck once it is built (logs along the deck's boards,
    // which are 8 ft), what will not fit behind it on the ground; stone to its right
    const deck = built(sim, 'storage'), F = frameOf(L, L.pile, heightAt(isl, L.pile.x, L.pile.z));
    for (const p of stacked('stock', F, sim.stock, { x0: 0, z0: -1.15, dz: 1, zMax: deck ? 1.15 : null, base: deck ? DECK_TOP : 0, stoneX: 1.75, max: 400 })) emit(p);
    // food: baskets by the food store
    const units = sim.food.reduce((a, b) => a + b.n, 0);
    for (let i = 0; i < Math.min(12, Math.ceil(units / 3)); i++) local({ x: L.food.x, z: L.food.z, yaw: Math.atan2(fwd.z, fwd.x) }, -2.2, -1.5 + i * 0.4, 0, 0.35, 0.3, 0.35, [0.62, 0.5, 0.3]);
    // loads put down where they were (a job given up): a small stack each
    for (const p of sim.piles) for (const q of stacked('pile' + p.id, frameOf(L, p, heightAt(isl, p.x, p.z)), p.load, { x0: 0, z0: -0.4, dz: 1, stoneX: 0.6, max: 30 })) emit(q);
    for (const tr of sim.traps) { box(dyn, tr.x, heightAt(isl, tr.x, tr.z), tr.z, 0.06, 0.5, 0.06, 0, WOOD); if (tr.catch) box(dyn, tr.x + 0.25, heightAt(isl, tr.x, tr.z), tr.z, 0.4, 0.22, 0.22, 0, [0.6, 0.5, 0.4]); }
    // what each settler carries (rig.js carryLayout): long logs on the right shoulder, short ones, sticks
    // and stone across the forearms, a log too heavy to lift dragged from the hands
    sim.settlers.forEach((s, i) => {
      if (!s.carry || s.carry.buckets) return; const r = rigs[i]; if (!r) return;   // buckets: water() draws them
      const a = r.J[8], b = r.J[12], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      const fx = Math.cos(r.yaw), fz = Math.sin(r.yaw), rx = -fz, rz = fx, sc = r.s || 1;
      if (s.carry.load) {
        if (s.carry.drag) {
          // one end in the right hand, low behind the hip (zmh-anim's drag), the other on the ground behind
          const h = r.J[12];
          let v = 0;
          for (const k of sortKeys(Object.keys(s.carry.load))) for (let n = 0; n < Math.min(s.carry.load[k], 6); n++) {
            if (isStone(k)) { emit({ k, stone: true, v: v++, x: h.x - fx * 0.05, y: h.y - 0.2, z: h.z - fz * 0.05, yaw: r.yaw }); continue; }
            const len = logLen(k), rr = logR(k), g = heightAt(isl, h.x, h.z), hy = Math.max(0, h.y - rr - g), run = Math.sqrt(Math.max(0.01, len * len - hy * hy));
            emit({ k, v: v++, x: h.x - fx * (run / 2 - 0.03), y: g + hy / 2, z: h.z - fz * (run / 2 - 0.03), yaw: r.yaw + Math.PI, tilt: -Math.asin(Math.min(1, hy / len)) });
          }
          return;
        }
        for (const it of carryLayout(s.carry)) {
          const o = it.at === 'sh' ? r.J[9] : it.at === 'handL' ? a : m;
          emit({ k: it.k, stone: it.stone, v: it.v, x: o.x + (fx * it.f + rx * it.r) * sc, y: o.y + it.u * sc, z: o.z + (fz * it.f + rz * it.r) * sc, yaw: r.yaw + it.yaw, tilt: 0 });
        }
        return;
      }
      const yaw = r.yaw;
      const it = s.carry.item;
      box(dyn, m.x, m.y - 0.15, m.z, 0.42, 0.3, 0.32, yaw, it === 'fish' ? [0.5, 0.6, 0.65] : it === 'meat' ? [0.55, 0.42, 0.32] : [0.62, 0.48, 0.28]);
    });
  }

  function project(x, y, z) {
    if (!VP) return null;
    const m = VP, cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.01) return null;
    return { sx: (cx / cw * 0.5 + 0.5) * vw, sy: (1 - (cy / cw * 0.5 + 0.5)) * vh, depth: cw };
  }
  // Where a screen point meets the ground (a ray march over the heightfield).
  function pickGround(sx, sy) {
    if (!invVP) return null;
    const nx = sx / vw * 2 - 1, ny = 1 - sy / vh * 2;
    const un = (z) => { const m = invVP, x = m[0] * nx + m[4] * ny + m[8] * z + m[12], y = m[1] * nx + m[5] * ny + m[9] * z + m[13], zz = m[2] * nx + m[6] * ny + m[10] * z + m[14], w = m[3] * nx + m[7] * ny + m[11] * z + m[15]; return [x / w, y / w, zz / w]; };
    const a = un(-1), b = un(1), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
    for (let s = 0; s < Math.min(L, 3000); s += 1) { const p = [a[0] + d[0] / L * s, a[1] + d[1] / L * s, a[2] + d[2] / L * s]; if (p[1] < Math.max(0, heightAt(isl, p[0], p[2]))) return { x: p[0], z: p[2] }; }
    return null;
  }
  return {
    gl, cam, frame, project, pickGround, flora: FL, windAt: (t) => windOf(t),
    // for checks: the meshes the dynamic pass drew last frame (a carried thing's mesh must not change as it moves)
    dynIds: () => [...MI.dyn.keys()].filter((k) => MI.dyn.get(k).length).sort(),
    // for checks: the splat (sand, turf, soil, gravel; 0..255) at a cell's first corner as drawn, and as laid before wear
    splatAt: (cx, cz) => { const v = cellVi[cz * W + cx]; return v < 0 ? null : { now: [...splNow.slice(v * 4, v * 4 + 4)], base: [...splBase.slice(v * 4, v * 4 + 4)] }; },
    // the graphics level (Settings): choice is 'auto' or a preset; level is what is drawn
    // the graphics level (Settings): choice is the player's, level is what is drawn (?flora= wins), dpr
    // the canvas pixels per CSS pixel this frame
    graphics: () => ({ choice: GFX_CHOICE, level: gfxLevel(), url: GFX[GFX_URL] ? GFX_URL : null, preset: { ...Q }, dpr: skyDpr }),
    setGraphics(choice) {
      if (!GFX[choice]) return;
      GFX_CHOICE = choice; Q = GFX[gfxLevel()];
      FL.cellAt = null; staticSig = ''; scatterAt = null;   // the grass, the rocks and the stones laid again
      matsLevel(gl, MT);
      try { localStorage.setItem(GFX_KEY, choice); } catch (e) { /* no storage */ }
    },
    orbit(dx, dy) { cam.yaw += dx * 0.006; cam.pitch = Math.max(0.08, Math.min(1.45, cam.pitch + dy * 0.005)); },
    pan(dx, dy) {
      // drag the ground: the point under the cursor follows it
      const k = cam.dist * 0.0016, fx = -Math.cos(cam.yaw), fz = -Math.sin(cam.yaw), rx = -fz, rz = fx;
      cam.tx += (-rx * dx + fx * dy) * k; cam.tz += (-rz * dx + fz * dy) * k;
      cam.tx = Math.max(-100, Math.min(1100, cam.tx)); cam.tz = Math.max(-100, Math.min(800, cam.tz));
      cam.ty = Math.max(0, heightAt(isl, cam.tx, cam.tz));
    },
    zoom(f) { cam.dist = Math.max(3, Math.min(900, cam.dist * f)); },
    flyTo(x, y, z, dist) { cam.fly = { k: 0, from: { tx: cam.tx, ty: cam.ty, tz: cam.tz, dist: cam.dist }, to: { tx: x, ty: y, tz: z, dist: dist == null ? cam.dist : dist } }; },
    colorsFor: (look) => [hex(look.skin), hex(look.shirt), hex(look.pants), hex(look.boots), hex(look.hair), hex(look.hat || look.hair), [0.4, 0.28, 0.15], [0.55, 0.56, 0.6]],
  };
}
