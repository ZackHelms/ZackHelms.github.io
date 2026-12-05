/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/ground.mjs at commit 9eaa9e1 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// ground.mjs - textured terrain: a beach of dry and wet sand, turf, bare soil, gravel and basalt cliff,
// splatted on a host's heightfield in a WebGL2 fragment shader.
//
//   const G = groundMaps({ px: 256 });           // six layers, one texture array per map
//   // upload G.albedo / G.normal / G.mat as TEXTURE_2D_ARRAY (G.w x G.h x G.layers), REPEAT, mipmaps
//   // in the host's terrain fragment shader, after GROUND_GLSL:
//   //   vec3 alb, N; float rough, ao;
//   //   groundShade(vW, normalize(vN), vSplat, alb, N, rough, ao);   // alb linear
//
// Layers (GROUND_LAYERS, in texture-array order): sand, sandwet, turf, soil, gravel, basalt.
// A vertex carries four weights, vSplat = (sand, turf, soil, gravel); basalt takes what is left
// (1 - their sum), and sand turns to wet sand by height above the sea (uGroundWet: the height where
// it is fully dry, and below 0 it is wet whatever). Layers meet by HEIGHT BLENDING: where two
// overlap, the one whose texture stands higher at that point shows (sand fills between pebbles,
// turf thins to soil in its hollows) over a band uGroundBlend wide, rather than cross-fading.
//
// Mapping: world x and z in metres over each layer's real tile size (MATERIALS[*].size), u along +x
// and v along -z, so the normal maps' convention (N x T = +v) holds on flat ground and the tangent
// follows the slope. Anti-tiling (uGroundDetail 1): each layer is read twice, at its tile and at a
// rotated 2.7x tile, mixed by a noise at ~4 m, and the albedo is mottled at 20 m and drier or
// lusher at 40 m; with uGroundDetail 0
// (phones), once. Only the two strongest layers at a pixel are read (2-4 reads of each map), so a
// rare third layer, the weakest, is dropped. Every read uses textureGrad, because the reads sit in
// branches, where implicit derivatives are undefined.
//
// The mat map here packs R roughness, G height (0..1 over the layer's own range), B occlusion.

import { MATERIALS, materialMaps } from './mat-textures.js';

export const GROUND_LAYERS = Object.freeze(['sand', 'sandwet', 'turf', 'soil', 'gravel', 'basalt']);

// Bilinear resample of an RGBA tile (wrapping) to n x n.
function resample(t, n) {
  if (t.w === n && t.h === n) return t.data;
  const o = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x + 0.5) * t.w / n - 0.5, fy = (y + 0.5) * t.h / n - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    const at = (xx, yy, k) => t.data[((((yy % t.h) + t.h) % t.h) * t.w + (((xx % t.w) + t.w) % t.w)) * 4 + k];
    for (let k = 0; k < 4; k++) {
      o[(y * n + x) * 4 + k] = Math.round((at(x0, y0, k) * (1 - ax) + at(x0 + 1, y0, k) * ax) * (1 - ay) + (at(x0, y0 + 1, k) * (1 - ax) + at(x0 + 1, y0 + 1, k) * ax) * ay);
    }
  }
  return o;
}

// The six layers' maps at one square size (px x px, px a power of two), stacked for a texture array.
// tile: each layer's size in metres (u = v for all of these).
export function groundMaps(opts = {}) {
  const n = opts.px ?? 256, seed = opts.seed ?? 1, L = GROUND_LAYERS.length, sz = n * n * 4;
  const albedo = new Uint8Array(sz * L), normal = new Uint8Array(sz * L), mat = new Uint8Array(sz * L), tile = [], mean = [];
  GROUND_LAYERS.forEach((name, i) => {
    const big = MATERIALS[name].size[0] >= 2;              // the 2 m tiles are drawn at twice px
    const m = materialMaps(name, { seed, px: big ? n / 2 : n });
    let lo = Infinity, hi = -Infinity;
    for (const v of m.height) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const span = hi - lo || 1, M = { w: m.mat.w, h: m.mat.h, data: m.mat.data.slice() };
    for (let p = 0; p < m.height.length; p++) M.data[p * 4 + 1] = Math.round((m.height[p] - lo) / span * 255);
    albedo.set(resample(m.albedo, n), sz * i); normal.set(resample(m.normal, n), sz * i); mat.set(resample(M, n), sz * i);
    tile.push(MATERIALS[name].size[0]);
    const a = albedo.subarray(sz * i, sz * (i + 1)), s = [0, 0, 0];
    for (let p = 0; p < n * n; p++) for (let k = 0; k < 3; k++) s[k] += Math.pow(a[p * 4 + k] / 255, 2.2);
    mean.push(s.map((v) => v / (n * n)));                     // linear
  });
  return { w: n, h: n, layers: L, names: GROUND_LAYERS.slice(), albedo, normal, mat, tile, mean };
}

// Upload groundMaps() output as three TEXTURE_2D_ARRAYs; returns { alb, nrm, mat, tile, mean }.
// o.aniso: anisotropic filtering, 1 (off) to 16, default 4; groundAniso() changes it later.
export function groundTextures(gl, G, o = {}) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), level = o.aniso ?? 4;
  const make = (data, srgb) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, G.w, G.h, G.layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, level);
    return t;
  };
  return { alb: make(G.albedo, true), nrm: make(G.normal, false), mat: make(G.mat, false), tile: G.tile, mean: G.mean.flat(), aniso: level };
}

// Change groundTextures()' anisotropic filtering (1 = off). A slow GPU pays for it at grazing angles.
export function groundAniso(gl, T, level) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  T.aniso = level;
  if (!aniso) return;
  for (const t of [T.alb, T.nrm, T.mat]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, level); }
}

// Bind groundTextures() to units u0..u0+2 and set the ground uniforms on the bound program.
// o: { unit, wet, blend, detail, far, eye }. far (m, default 0 = off): beyond it a pixel takes each
// layer's mean colour and reads no texture (faded in from 0.6 far); eye: the camera, needed with far.
export function bindGround(gl, U, T, o = {}) {
  const u0 = o.unit ?? 0;
  [[T.alb, 'uGroundAlb'], [T.nrm, 'uGroundNrm'], [T.mat, 'uGroundMat']].forEach(([t, nm], i) => {
    gl.activeTexture(gl.TEXTURE0 + u0 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); if (U[nm]) gl.uniform1i(U[nm], u0 + i);
  });
  if (U.uGroundTile) gl.uniform1fv(U.uGroundTile, T.tile);
  if (U.uGroundWet) gl.uniform1f(U.uGroundWet, o.wet ?? 0.8);
  if (U.uGroundBlend) gl.uniform1f(U.uGroundBlend, o.blend ?? 0.25);
  if (U.uGroundDetail) gl.uniform1f(U.uGroundDetail, o.detail ?? 1);
  if (U.uGroundFar) gl.uniform1f(U.uGroundFar, o.far ?? 0);
  if (U.uGroundMean && T.mean) gl.uniform3fv(U.uGroundMean, T.mean);
  if (U.uGroundEye && o.eye) gl.uniform3fv(U.uGroundEye, o.eye);
}

// The splat shader (GLSL ES 3.00). Albedo arrays are sRGB textures, so reads come back linear.
export const GROUND_GLSL = /* glsl */ `
uniform mediump sampler2DArray uGroundAlb, uGroundNrm, uGroundMat;
uniform float uGroundTile[6];
uniform float uGroundWet, uGroundBlend, uGroundDetail, uGroundFar;
uniform vec3 uGroundMean[6], uGroundEye;
float groundHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float groundNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1, 0)), f.x), mix(groundHash(i + vec2(0, 1)), groundHash(i + vec2(1, 1)), f.x), f.y);
}
// one layer at one uv (with its gradients): albedo (linear), tangent normal, mat
void groundRead(float L, vec2 uv, vec2 dx, vec2 dy, out vec3 a, out vec3 n, out vec4 m) {
  vec3 p = vec3(uv, L);
  a = textureGrad(uGroundAlb, p, dx, dy).rgb;
  n = textureGrad(uGroundNrm, p, dx, dy).xyz * 2.0 - 1.0;
  m = textureGrad(uGroundMat, p, dx, dy);
}
// one layer, read once at its tile and (uGroundDetail 1) again at a rotated 2.7x tile mixed by noise
void groundLayer(float L, vec2 xz, vec2 dX, vec2 dY, float mixB, out vec3 a, out vec3 n, out vec4 m) {
  float s = 1.0 / uGroundTile[int(L)];
  groundRead(L, xz * s, dX * s, dY * s, a, n, m);
  if (mixB > 0.001) {
    const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);
    vec3 a2, n2; vec4 m2;
    groundRead(L, ROT * xz * (s / 2.7) + vec2(0.37, 0.71), ROT * dX * (s / 2.7), ROT * dY * (s / 2.7), a2, n2, m2);
    n2.xy = n2.xy * ROT;                                  // back from the rotated frame
    a = mix(a, a2, mixB); n = normalize(mix(n, n2, mixB)); m = mix(m, m2, mixB);
  }
}
void groundShade(vec3 W, vec3 Ng, vec4 splat, out vec3 alb, out vec3 N, out float rough, out float ao) {
  float wet = W.y < 0.0 ? 1.0 : 1.0 - smoothstep(uGroundWet * 0.35, uGroundWet, W.y);
  float w[6];
  w[0] = splat.x * (1.0 - wet); w[1] = splat.x * wet; w[2] = splat.y; w[3] = splat.z; w[4] = splat.w;
  w[5] = max(0.0, 1.0 - splat.x - splat.y - splat.z - splat.w);
  // only the two strongest layers are read (a third is rare and the weakest; this keeps the cost to
  // 2-4 reads of each map a pixel wherever the ground is)
  vec3 nt; vec4 mm;
  float b0 = -1.0, b1 = -1.0, i0 = 0.0, i1 = 0.0;
  for (int i = 0; i < 6; i++) {
    if (w[i] > b0) { b1 = b0; i1 = i0; b0 = w[i]; i0 = float(i); }
    else if (w[i] > b1) { b1 = w[i]; i1 = float(i); }
  }
  float sum = b0 + max(b1, 0.0); b0 /= sum; b1 = max(b1, 0.0) / sum;
  // far away a texel is smaller than a pixel: each layer's mean colour, read nothing (uGroundFar > 0)
  float far = uGroundFar > 0.0 ? smoothstep(uGroundFar * 0.6, uGroundFar, length(W - uGroundEye)) : 0.0;
  vec3 farAlb = uGroundMean[int(i0)] * b0 + uGroundMean[int(i1)] * b1;
  vec2 xz = vec2(W.x, -W.z), dX = dFdx(xz), dY = dFdy(xz);     // derivatives outside any branch
  float mixB = uGroundDetail * smoothstep(0.25, 0.75, groundNoise(W.xz * 0.23));
  if (far > 0.999) { alb = farAlb; nt = vec3(0.0, 0.0, 1.0); mm = vec4(0.85, 0.5, 0.9, 1.0); }
  else {
  vec3 a0, n0; vec4 m0;
  groundLayer(i0, xz, dX, dY, mixB, a0, n0, m0);
  alb = a0; nt = n0; mm = m0;
  if (b1 > 0.01) {
    vec3 a1, n1; vec4 m1;
    groundLayer(i1, xz, dX, dY, mixB, a1, n1, m1);
    // height blending: where both overlap, the one standing higher shows, over a band uGroundBlend wide
    float h0 = m0.g + b0 * 1.5, h1 = m1.g + b1 * 1.5, top = max(h0, h1);
    float k0 = max(h0 - top + uGroundBlend, 0.0), k1 = max(h1 - top + uGroundBlend, 0.0), t = k1 / (k0 + k1);
    alb = mix(a0, a1, t); nt = mix(n0, n1, t); mm = mix(m0, m1, t);
  }
  alb = mix(alb, farAlb, far); nt = normalize(mix(nt, vec3(0.0, 0.0, 1.0), far)); mm = mix(mm, vec4(0.85, 0.5, 0.9, 1.0), far);
  }
  // macro variation the tiles cannot carry: brightness at ~20 m, and a dry/lush shift at ~40 m
  float mac = groundNoise(W.xz * 0.05), dry = smoothstep(0.35, 0.8, groundNoise(W.xz * 0.025 + 17.0));
  alb *= 0.88 + 0.24 * mac;
  alb = mix(alb, alb * vec3(1.18, 1.06, 0.72), dry * 0.45);
  vec3 T = normalize(vec3(1.0, 0.0, 0.0) - Ng * Ng.x), B = cross(Ng, T);
  N = normalize(T * nt.x + B * nt.y + Ng * max(nt.z, 0.05));
  rough = mm.r; ao = mm.b;
}`;
