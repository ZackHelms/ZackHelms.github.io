/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/grass.mjs at commit 1a4c070 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// grass.mjs - meadow grass as instanced blades: a square patch of blade records a host tiles over
// its ground, the blade's shape as a function (JS, and the same in GLSL for a vertex shader), and a
// CPU mesh builder for previews.
//
// A blade is a strip of constant curvature: it rises from its base and bends through angle B over
// its length L, so x(t) = L (1 - cos Bt) / B along its bending direction e and y(t) = L sin(Bt) / B
// up. Wind adds to B and turns e toward the wind, so a blade bends without stretching. Sizes from
// the knowledge base (templates/design/flora/grasses/meadow-grass.md): sward height, blade width,
// lean; renderers draw far fewer, wider blades than the real tillers (habit.bladesPerM2,
// habit.drawnWidthMm, an art call).
//
//   const P = grassPatch('meadow', { size: 2, seed: 1 });
//   P.blades: Float32Array, STRIDE floats a blade: x, z, height, width, facing, lean, tint, phase

import { GRASSES } from './flora-species.js';
import { streams } from './flora-rng.js';
import { windGrass } from './flora-wind.js';

export const STRIDE = 8;

export function grassPatch(name = 'meadow', opts = {}) {
  const G = GRASSES[name];
  if (!G) throw new Error(`grassPatch: unknown grass '${name}'`);
  const kb = G.kb, size = opts.size ?? 2, density = opts.density ?? G.habit.bladesPerM2, seed = opts.seed ?? 1;
  const R = streams(seed)('grass');
  const n = Math.round(size * size * density), out = new Float32Array(n * STRIDE);
  const hs = opts.heightScale ?? 1, [h0, h1] = kb.heightCm;
  // a jittered grid keeps blades apart; a low-frequency term makes taller and shorter swathes
  const cells = Math.ceil(Math.sqrt(n)), cell = size / cells;
  let k = 0;
  for (let j = 0; j < cells && k < n; j++) for (let i = 0; i < cells && k < n; i++, k++) {
    const x = (i + R.next()) * cell, z = (j + R.next()) * cell;
    const sw = 0.5 + 0.5 * Math.sin((x / size) * 2 * Math.PI + seed) * Math.cos((z / size) * 2 * Math.PI * 2 + seed * 0.7);
    const h = ((h0 + (h1 - h0) * (0.35 + 0.65 * sw) * R.range(0.6, 1.1)) / 100) * hs;
    const o = k * STRIDE;
    out[o] = x; out[o + 1] = z; out[o + 2] = h;
    out[o + 3] = (G.habit.drawnWidthMm / 1000) * R.range(0.7, 1.25);
    out[o + 4] = R.range(0, 2 * Math.PI);
    out[o + 5] = (kb.leanDeg * Math.PI / 180) * R.range(0.4, 1.8);
    out[o + 6] = R.chance(0.05) ? 1.5 + R.next() * 0.5 : R.next();   // tint: >= 1.5 is a dry blade
    out[o + 7] = R.range(0, 2 * Math.PI);
  }
  // shuffle the blades so any prefix is an even thinning of the patch (a host draws fewer far away)
  const tmp = new Float32Array(STRIDE);
  for (let i = n - 1; i > 0; i--) {
    const j = R.int(0, i);
    tmp.set(out.subarray(i * STRIDE, i * STRIDE + STRIDE));
    out.copyWithin(i * STRIDE, j * STRIDE, j * STRIDE + STRIDE);
    out.set(tmp, j * STRIDE);
  }
  return { name, size, count: n, blades: out };
}

// The point and normal on a blade at (s across -1..1, t along 0..1), given wind bend and turn.
// windDir: [x, z]. Returns { p, n } with p relative to the blade's base.
export function bladePoint(height, width, facing, lean, s, t, bend = 0, turn = 0, windDir = [1, 0]) {
  let ex = Math.cos(facing), ez = Math.sin(facing);
  ex += (windDir[0] - ex) * turn * 0.7; ez += (windDir[1] - ez) * turn * 0.7;
  const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
  const L = height * 1.15, B = Math.max(1e-3, lean * 1.8 + bend);
  const along = (L * (1 - Math.cos(B * t))) / B, up = (L * Math.sin(B * t)) / B;
  const w = width * 0.5 * (1 - Math.pow(t, 2.2)) * s;
  const sx = -ez, sz = ex;                       // across the blade
  const p = [ex * along + sx * w, up, ez * along + sz * w];
  // normal: the blade's back (its direction is (e sin Bt, cos Bt), so the normal is
  // (-e cos Bt, sin Bt)), creased along the midrib by tilting each half outward
  const dy = Math.cos(B * t);
  let nx = -ex * dy, ny = Math.sin(B * t), nz = -ez * dy;
  const c = 0.35 * s;
  nx += sx * c; nz += sz * c;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return { p, n: [nx / nl, ny / nl, nz / nl] };
}

// A CPU mesh of a patch at time W (for previews and tests): segs segments a blade.
export function grassMesh(patch, W = null, segs = 4, origin = [0, 0]) {
  const n = patch.count, nv = n * (segs + 1) * 2;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), tan = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), ao = new Float32Array(nv), wind = new Float32Array(nv * 4);
  const idx = new Uint32Array(n * segs * 6);
  let v = 0, ii = 0;
  for (let b = 0; b < n; b++) {
    const o = b * STRIDE, x = patch.blades[o], z = patch.blades[o + 1];
    const g = W ? windGrass(x + origin[0], z + origin[1], patch.blades[o + 7], W) : { bend: 0, turn: 0 };
    const base = v;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      for (const s of [-1, 1]) {
        const q = bladePoint(patch.blades[o + 2], patch.blades[o + 3], patch.blades[o + 4], patch.blades[o + 5], s, t, g.bend * t, g.turn, W ? W.dir : [1, 0]);
        pos[v * 3] = x + q.p[0]; pos[v * 3 + 1] = q.p[1]; pos[v * 3 + 2] = z + q.p[2];
        nrm.set(q.n, v * 3);
        tan[v * 3] = -Math.sin(patch.blades[o + 4]); tan[v * 3 + 2] = Math.cos(patch.blades[o + 4]);
        uv[v * 2] = s * 0.5 + 0.5; uv[v * 2 + 1] = t;
        ao[v] = 0.45 + 0.55 * t;                     // the sward's own shade near the ground
        wind[v * 4 + 2] = t; wind[v * 4 + 3] = patch.blades[o + 7];
        v++;
      }
    }
    for (let k = 0; k < segs; k++) {
      const a = base + k * 2;
      idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = a + 2; idx[ii++] = a + 1; idx[ii++] = a + 3; idx[ii++] = a + 2;
    }
  }
  return { pos, nrm, tan, uv, ao, wind, idx, groups: [{ material: 'grass', start: 0, count: idx.length }], vertexCount: nv, triangleCount: idx.length / 3 };
}

// The same blade in GLSL, for an instanced vertex shader (aBlade0 = x, z, height, width;
// aBlade1 = facing, lean, tint, phase; aST = s, t). Needs WIND_GLSL first.
export const GRASS_GLSL = /* glsl */ `
vec3 floraBladeNormal;
vec3 floraBlade(vec4 b0, vec4 b1, vec2 st, vec2 worldXZ) {
  vec2 g = floraWindGrass(worldXZ, b1.w);
  vec2 e = vec2(cos(b1.x), sin(b1.x));
  e += (uWindDir - e) * g.y * 0.7; e = normalize(e);
  float L = b0.z * 1.15, B = max(1e-3, b1.y * 1.8 + g.x * st.y);
  float t = st.y;
  float along = L * (1.0 - cos(B * t)) / B, up = L * sin(B * t) / B;
  float w = b0.w * 0.5 * (1.0 - pow(t, 2.2)) * st.x;
  vec2 sd = vec2(-e.y, e.x);
  float dy = cos(B * t);
  vec3 n = vec3(-e.x * dy, sin(B * t), -e.y * dy) + vec3(sd.x, 0.0, sd.y) * 0.35 * st.x;
  floraBladeNormal = normalize(n);
  return vec3(e.x * along + sd.x * w, up, e.y * along + sd.y * w);
}
`;
