/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/ground.mjs at commit 1bddc15 (the zmh-materials kit, skill zmh-materials:materials).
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
// (phones), once. Every read uses textureGrad, because the reads sit in branches (a layer with no
// weight here is skipped), where implicit derivatives are undefined.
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

// Upload groundMaps() output as three TEXTURE_2D_ARRAYs; returns { alb, nrm, mat, tile }.
export function groundTextures(gl, G) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const make = (data, srgb) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, G.w, G.h, G.layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  };
  return { alb: make(G.albedo, true), nrm: make(G.normal, false), mat: make(G.mat, false), tile: G.tile };
}

// Bind groundTextures() to units u0..u0+2 and set the ground uniforms on the bound program.
export function bindGround(gl, U, T, o = {}) {
  const u0 = o.unit ?? 0;
  [[T.alb, 'uGroundAlb'], [T.nrm, 'uGroundNrm'], [T.mat, 'uGroundMat']].forEach(([t, nm], i) => {
    gl.activeTexture(gl.TEXTURE0 + u0 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); if (U[nm]) gl.uniform1i(U[nm], u0 + i);
  });
  if (U.uGroundTile) gl.uniform1fv(U.uGroundTile, T.tile);
  if (U.uGroundWet) gl.uniform1f(U.uGroundWet, o.wet ?? 0.8);
  if (U.uGroundBlend) gl.uniform1f(U.uGroundBlend, o.blend ?? 0.25);
  if (U.uGroundDetail) gl.uniform1f(U.uGroundDetail, o.detail ?? 1);
}

// The splat shader (GLSL ES 3.00). Albedo arrays are sRGB textures, so reads come back linear.
export const GROUND_GLSL = /* glsl */ `
uniform mediump sampler2DArray uGroundAlb, uGroundNrm, uGroundMat;
uniform float uGroundTile[6];
uniform float uGroundWet, uGroundBlend, uGroundDetail;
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
void groundShade(vec3 W, vec3 Ng, vec4 splat, out vec3 alb, out vec3 N, out float rough, out float ao) {
  float wet = W.y < 0.0 ? 1.0 : 1.0 - smoothstep(uGroundWet * 0.35, uGroundWet, W.y);
  float w[6];
  w[0] = splat.x * (1.0 - wet); w[1] = splat.x * wet; w[2] = splat.y; w[3] = splat.z; w[4] = splat.w;
  w[5] = max(0.0, 1.0 - splat.x - splat.y - splat.z - splat.w);
  vec2 xz = vec2(W.x, -W.z), dX = dFdx(xz), dY = dFdy(xz);
  float mixB = uGroundDetail * smoothstep(0.25, 0.75, groundNoise(W.xz * 0.23));
  const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);
  vec3 A[6], Nt[6]; vec4 M[6]; float h[6]; float top = -1.0;
  for (int i = 0; i < 6; i++) {
    A[i] = vec3(0.0); Nt[i] = vec3(0.0, 0.0, 1.0); M[i] = vec4(0.8, 0.0, 1.0, 1.0); h[i] = -1.0;
    if (w[i] < 0.01) continue;
    float s = 1.0 / uGroundTile[i];
    vec3 a, n; vec4 m;
    groundRead(float(i), xz * s, dX * s, dY * s, a, n, m);
    if (mixB > 0.001) {
      vec2 uv2 = ROT * xz * (s / 2.7) + vec2(0.37, 0.71);
      vec3 a2, n2; vec4 m2;
      groundRead(float(i), uv2, ROT * dX * (s / 2.7), ROT * dY * (s / 2.7), a2, n2, m2);
      n2.xy = n2.xy * mat2(0.80, 0.60, -0.60, 0.80);       // back from the rotated frame
      a = mix(a, a2, mixB); n = normalize(mix(n, n2, mixB)); m = mix(m, m2, mixB);
    }
    A[i] = a; Nt[i] = n; M[i] = m;
    h[i] = m.g + w[i] * 1.5;
    top = max(top, h[i]);
  }
  float sw = 0.0; alb = vec3(0.0); vec3 nt = vec3(0.0); vec4 mm = vec4(0.0);
  for (int i = 0; i < 6; i++) {
    float b = max(h[i] - top + uGroundBlend, 0.0);
    alb += A[i] * b; nt += Nt[i] * b; mm += M[i] * b; sw += b;
  }
  alb /= sw; nt /= sw; mm /= sw;
  // macro variation the tiles cannot carry: brightness at ~20 m, and a dry/lush shift at ~40 m
  float mac = groundNoise(W.xz * 0.05), dry = smoothstep(0.35, 0.8, groundNoise(W.xz * 0.025 + 17.0));
  alb *= 0.88 + 0.24 * mac;
  alb = mix(alb, alb * vec3(1.18, 1.06, 0.72), dry * 0.45);
  vec3 T = normalize(vec3(1.0, 0.0, 0.0) - Ng * Ng.x), B = cross(Ng, T);
  N = normalize(T * nt.x + B * nt.y + Ng * max(nt.z, 0.05));
  rough = mm.r; ao = mm.b;
}`;
