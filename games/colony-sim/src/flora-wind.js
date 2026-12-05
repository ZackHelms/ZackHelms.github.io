/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/wind.mjs at commit 1a4c070 (the zmh-flora foliage kit, skill zmh-flora:foliage).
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

export function gust(x, z, W) {
  const a = x * W.dir[0] + z * W.dir[1], b = -x * W.dir[1] + z * W.dir[0];
  return 0.62 + 0.38 * Math.sin(a * 0.09 - W.t * 1.6) * (0.65 + 0.35 * Math.sin(b * 0.045 + W.t * 0.27));
}

// Displace a plant-local point. p, n: local position and normal; w: [flex, phase, flutter, leafPhase];
// H: the plant's height; o: [x, z] its base in the world (for the gust field and its own rhythm).
export function windTree(p, n, w, H, o, W) {
  const s = W.strength * gust(o[0], o[1], W);
  const ph0 = (o[0] * 0.37 + o[1] * 0.71) % 6.2832;
  // main bending: a lean that breathes with the gust plus a slow rock
  const lean = H * (0.012 + 0.03 * s) * s * (0.85 + 0.15 * Math.sin(W.t * 0.9 + ph0));
  const rock = H * 0.004 * (0.3 + s) * Math.sin(W.t * 1.3 + ph0);
  const h = Math.max(0, p[1]) / H, bf = h * h;
  let x = p[0] + (W.dir[0] * lean - W.dir[1] * rock * 0.5) * bf;
  let z = p[2] + (W.dir[1] * lean + W.dir[0] * rock * 0.5) * bf;
  let y = p[1];
  const l0 = Math.hypot(p[0], p[1], p[2]), l1 = Math.hypot(x, y, z);
  if (l1 > 1e-6) { const k = l0 / l1; x *= k; y *= k; z *= k; }
  // detail bending: the limb's own sway, up-and-down bob and a sideways shiver
  const A = w[0] * (0.05 + 0.1 * s) * Math.min(1, H / 12 + 0.25);
  const sw = 0.5 + 0.5 * Math.sin(W.t * 1.9 + w[1]);
  const bob = Math.sin(W.t * 2.7 + w[1] * 1.3);
  const sh = Math.sin(W.t * 1.3 + w[1] * 0.7);
  x += A * (W.dir[0] * sw * s - W.dir[1] * sh * 0.3);
  z += A * (W.dir[1] * sw * s + W.dir[0] * sh * 0.3);
  y += A * bob * 0.35;
  // leaf flutter along the normal
  const f = w[2] * (0.012 + 0.03 * s) * Math.sin(W.t * (8.0 + w[3]) + w[3] * 7.0);
  return [x + n[0] * f, y + n[1] * f, z + n[2] * f];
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
// p, n: plant-local; w: (flex, phase, flutter, leafPhase); H: plant height; o: base xz in the world
vec3 floraWindTree(vec3 p, vec3 n, vec4 w, float H, vec2 o) {
  float s = uWindS * floraGust(o);
  float ph0 = mod(o.x * 0.37 + o.y * 0.71, 6.2832);
  float lean = H * (0.012 + 0.03 * s) * s * (0.85 + 0.15 * sin(uWindT * 0.9 + ph0));
  float rock = H * 0.004 * (0.3 + s) * sin(uWindT * 1.3 + ph0);
  float h = max(0.0, p.y) / H, bf = h * h;
  vec3 q = vec3(p.x + (uWindDir.x * lean - uWindDir.y * rock * 0.5) * bf, p.y,
                p.z + (uWindDir.y * lean + uWindDir.x * rock * 0.5) * bf);
  float l1 = length(q);
  if (l1 > 1e-6) q *= length(p) / l1;
  float A = w.x * (0.05 + 0.1 * s) * min(1.0, H / 12.0 + 0.25);
  float sw = 0.5 + 0.5 * sin(uWindT * 1.9 + w.y);
  float bob = sin(uWindT * 2.7 + w.y * 1.3);
  float sh = sin(uWindT * 1.3 + w.y * 0.7);
  q.x += A * (uWindDir.x * sw * s - uWindDir.y * sh * 0.3);
  q.z += A * (uWindDir.y * sw * s + uWindDir.x * sh * 0.3);
  q.y += A * bob * 0.35;
  float f = w.z * (0.012 + 0.03 * s) * sin(uWindT * (8.0 + w.w) + w.w * 7.0);
  return q + n * f;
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
