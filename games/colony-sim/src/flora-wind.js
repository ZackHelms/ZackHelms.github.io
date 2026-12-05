/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/wind.mjs at commit fcf5589 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// wind.mjs - one wind model for trees, shrubs and grass, in JS and the same maths in GLSL.
//
// After Sousa, "Vegetation Procedural Animation and Shading in Crysis" (GPU Gems 3, ch. 16):
//   main bending  the whole plant leans and rocks with height above its base, squared, and the
//                 point is put back on the sphere round the base so the trunk does not stretch;
//   detail        each limb sways on its own phase, scaled by flex (0 at the trunk, rising with
//                 path length out along the limbs, so a joint moves with both its branches);
//   flutter       each leaf rocks along its normal, scaled by flutter (0 at its stem: the stem
//                 never leaves its twig).
// Gusts travel across the world along the wind direction (a sum of sines of the plant's world
// position, as Ghost of Tsushima's grass samples one shared wind field), so a forest ripples.
//
// W = { t (seconds), dir: [x, z] unit vector the wind blows toward, strength 0..1 }
// Vertex attributes (lib/mesh.mjs): wind = [flex, phase, flutter, leafPhase].
//
// Two kinds of motion, kept apart so the wind can be read off the trees (2026-12-05, after the CD
// saw a forest sway in lockstep):
//   sway      what a plant does in still air: a slow rock, its limbs' bob and shiver, its leaves'
//             flutter. A tenth of the old sway in a calm (CALM), rising with the square of the wind to
//             all of it in a gale; and every plant on its own clock, rate and size (plantRand, from
//             its base position), because the limbs' phases are baked into the mesh and every copy of
//             a plant shares them.
//   the wind  what only moving air does, all of it downwind: the crown's lean, the limbs pushed and
//             let go, the leaves trailing; nothing in a calm, growing with the wind, carried across
//             the world by the gusts. This is what tells an onlooker which way it blows.

export const CALM = 0.1;   // a plant's sway in still air, as a share of its sway in a gale

const fract = (v) => v - Math.floor(v);
// Two numbers in 0..1 from a plant's base position: its own rhythm. Small multipliers only, so the
// GLSL twin (float32) gives the same answers for bases a few kilometres out.
export function plantRand(o) {
  const a = fract(o[0] * 0.1031 + o[1] * 0.0973);
  const r1 = fract(a * (a + 19.19) * 3.7);
  return [r1, fract(r1 * 13.7 + a * 5.3)];
}

export function gust(x, z, W) {
  const a = x * W.dir[0] + z * W.dir[1], b = -x * W.dir[1] + z * W.dir[0];
  return 0.62 + 0.38 * Math.sin(a * 0.09 - W.t * 1.6) * (0.65 + 0.35 * Math.sin(b * 0.045 + W.t * 0.27));
}

// Displace a plant-local point. p, n: local position and normal; w: [flex, phase, flutter, leafPhase];
// H: the plant's height; o: [x, z] its base in the world (for the gust field and its own rhythm).
export function windTree(p, n, w, H, o, W) {
  const s = W.strength * gust(o[0], o[1], W);
  const [r1, r2] = plantRand(o);
  const T = W.t * (0.82 + 0.36 * r1) + r2 * 6.2832;           // this plant's own clock
  const m = (CALM + (1 - CALM) * s * s) * (0.75 + 0.5 * r2);    // how much it sways
  // main bending: a lean downwind that breathes with the gust, plus a slow rock
  const lean = H * (0.01 + 0.04 * s) * s * (0.85 + 0.15 * Math.sin(T * 0.9));
  const rock = H * 0.004 * (0.3 + s) * m * Math.sin(T * 1.3);
  const h = Math.max(0, p[1]) / H, bf = h * h;
  let x = p[0] + (W.dir[0] * lean - W.dir[1] * rock * 0.5) * bf;
  let z = p[2] + (W.dir[1] * lean + W.dir[0] * rock * 0.5) * bf;
  let y = p[1];
  const l0 = Math.hypot(p[0], p[1], p[2]), l1 = Math.hypot(x, y, z);
  if (l1 > 1e-6) { const k = l0 / l1; x *= k; y *= k; z *= k; }
  // detail bending: each limb pushed downwind and let go (the wind), its bob and shiver (sway)
  const A = w[0] * (0.05 + 0.1 * s) * Math.min(1, H / 12 + 0.25);
  const sw = 0.5 + 0.5 * Math.sin(T * 1.9 + w[1]);
  const bob = Math.sin(T * 2.7 + w[1] * 1.3);
  const sh = Math.sin(T * 1.3 + w[1] * 0.7);
  const push = A * sw * s * (0.3 + 0.7 * s), cross = A * sh * 0.3 * m;
  x += W.dir[0] * push - W.dir[1] * cross;
  z += W.dir[1] * push + W.dir[0] * cross;
  y += A * bob * 0.35 * m;
  // leaves: flutter along the normal (more in a wind) and trail downwind (only in a wind)
  const f = w[2] * (0.012 + 0.03 * s) * (0.3 + 0.7 * s) * Math.sin(T * (8.0 + w[3]) + w[3] * 7.0);
  const trail = w[2] * 0.03 * s * s;
  return [x + n[0] * f + W.dir[0] * trail, y + n[1] * f, z + n[2] * f + W.dir[1] * trail];
}

// Grass: the extra bend (radians) a blade at world (x, z) gets, and the turn toward the wind.
export function windGrass(x, z, phase, W) {
  const s = W.strength * gust(x, z, W);
  return { bend: s * 0.9 + (0.08 + 0.18 * s) * Math.sin(W.t * 2.3 + phase + (x * W.dir[0] + z * W.dir[1]) * 0.8), turn: s };
}

export const WIND_GLSL = /* glsl */ `
// zmh-flora wind: the same maths as lib/wind.mjs. uWindDir (blows toward, unit xz), uWindT (s),
// uWindS (strength 0..1).
uniform vec2 uWindDir;
uniform float uWindT, uWindS;
float floraGust(vec2 o) {
  float a = dot(o, uWindDir), b = -o.x * uWindDir.y + o.y * uWindDir.x;
  return 0.62 + 0.38 * sin(a * 0.09 - uWindT * 1.6) * (0.65 + 0.35 * sin(b * 0.045 + uWindT * 0.27));
}
vec2 floraPlantRand(vec2 o) {
  float a = fract(o.x * 0.1031 + o.y * 0.0973);
  float r1 = fract(a * (a + 19.19) * 3.7);
  return vec2(r1, fract(r1 * 13.7 + a * 5.3));
}
// p, n: plant-local; w: (flex, phase, flutter, leafPhase); H: plant height; o: base xz in the world
vec3 floraWindTree(vec3 p, vec3 n, vec4 w, float H, vec2 o) {
  float s = uWindS * floraGust(o);
  vec2 r = floraPlantRand(o);
  float T = uWindT * (0.82 + 0.36 * r.x) + r.y * 6.2832;
  float m = (${CALM.toFixed(3)} + ${(1 - CALM).toFixed(3)} * s * s) * (0.75 + 0.5 * r.y);
  float lean = H * (0.01 + 0.04 * s) * s * (0.85 + 0.15 * sin(T * 0.9));
  float rock = H * 0.004 * (0.3 + s) * m * sin(T * 1.3);
  float h = max(0.0, p.y) / H, bf = h * h;
  vec3 q = vec3(p.x + (uWindDir.x * lean - uWindDir.y * rock * 0.5) * bf, p.y,
                p.z + (uWindDir.y * lean + uWindDir.x * rock * 0.5) * bf);
  float l1 = length(q);
  if (l1 > 1e-6) q *= length(p) / l1;
  float A = w.x * (0.05 + 0.1 * s) * min(1.0, H / 12.0 + 0.25);
  float sw = 0.5 + 0.5 * sin(T * 1.9 + w.y);
  float bob = sin(T * 2.7 + w.y * 1.3);
  float sh = sin(T * 1.3 + w.y * 0.7);
  float push = A * sw * s * (0.3 + 0.7 * s), cross = A * sh * 0.3 * m;
  q.x += uWindDir.x * push - uWindDir.y * cross;
  q.z += uWindDir.y * push + uWindDir.x * cross;
  q.y += A * bob * 0.35 * m;
  float f = w.z * (0.012 + 0.03 * s) * (0.3 + 0.7 * s) * sin(T * (8.0 + w.w) + w.w * 7.0);
  float trail = w.z * 0.03 * s * s;
  return q + n * f + vec3(uWindDir.x, 0.0, uWindDir.y) * trail;
}
// grass: x = extra bend (radians), y = turn toward the wind (0..1)
vec2 floraWindGrass(vec2 o, float phase) {
  float s = uWindS * floraGust(o);
  return vec2(s * 0.9 + (0.08 + 0.18 * s) * sin(uWindT * 2.3 + phase + dot(o, uWindDir) * 0.8), s);
}
`;

// A mesh displaced by the wind on the CPU (previews, tests, CPU hosts): a copy with new positions.
// H: the plant's height; o: its base [x, z] in the world (the gust field's input).
export function windMesh(mesh, W, H, o = [0, 0]) {
  const pos = new Float32Array(mesh.pos.length), p = [0, 0, 0], n = [0, 0, 0], w = [0, 0, 0, 0];
  for (let i = 0; i < mesh.pos.length / 3; i++) {
    for (let k = 0; k < 3; k++) { p[k] = mesh.pos[i * 3 + k]; n[k] = mesh.nrm[i * 3 + k]; }
    for (let k = 0; k < 4; k++) w[k] = mesh.wind[i * 4 + k];
    const q = windTree(p, n, w, H, o, W);
    pos[i * 3] = q[0]; pos[i * 3 + 1] = q[1]; pos[i * 3 + 2] = q[2];
  }
  return { ...mesh, pos };
}
