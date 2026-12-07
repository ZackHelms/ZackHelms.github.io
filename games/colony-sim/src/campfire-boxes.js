/*
 * VENDORED from zmhstudio plugins/zmh-vfx/lib/campfire-boxes.mjs at commit 504366b (the zmh-vfx kit, skill zmh-vfx:vfx-pipeline).
 * Colony Sim uses the firelight only (campfireBoxesLight, CAMPFIRE_BOXES_GLSL.fireLight); the hearth is Colony Sim's campfire structure of hewn stones and split logs, src/structures.js.
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Unchanged from upstream but for this header. Copied by tools/vendor-vfx.mjs.
 */
/*
 * zmh-vfx / campfire, "boxes" technique.
 *
 * A campfire built from instanced boxes: a ring of stones, two crossed logs,
 * three flame boxes, plus the firelight as a JS function and a GLSL snippet.
 * Dependency-free; every number from the source is a named parameter.
 *
 * Provenance: lifted from Colony Sim, ZackHelms.github.io
 * games/colony-sim/src/render.js at commit 75aaca3 (read that commit, never the
 * moved-on working tree):
 *   :12-24    LIGHT glsl (ambient + sun + firelight term)
 *   :29-40    VS_BOX (pitch in the x-y plane, then yaw about +y, then translate;
 *             a negative red channel is the emissive flag)
 *   :41-45    FS_BOX (emissive flames are unlit and NOT linearised)
 *   :215-221  the unit cube (x, z in -0.5..0.5, y in 0..1: a box's y is its base)
 *   :252      box(), the 11-float instance
 *   :341-342  frame(): the fire light 0.8 m above the ground
 *   :384-405  stone / log / flame placement in buildDynamic
 *
 * Bundler rules (Colony Sim build.mjs at 5a910f1, lines 24-41), enforced by
 * tests/campfire.test.mjs by reading this very file:
 *   - no module-loading statements at all
 *   - exported declarations are single-name const / function only (no braced
 *     lists, no default form)
 *   - every exported name starts with campfireBoxes / CAMPFIRE_BOXES / zmhVfx /
 *     ZMH_VFX so it cannot collide with a game's own names (light, box, frame)
 *   - the text never contains a closing script tag
 * Top-level helpers that are not exported carry the same prefixes, because a
 * flat bundle puts every top-level name in one scope.
 *
 * Frame: boxes are in the FIRE-LOCAL frame, origin at the fire's ground
 * centre, +y up, stones in the x-z plane. The host translates to its site.
 *
 * Determinism: only IEEE arithmetic and Math.sin/cos/pow/sqrt/round. No clock,
 * no randomness.
 */

// ---------------------------------------------------------------------------
// helpers (not exported)
// ---------------------------------------------------------------------------

function zmhVfxDeepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    Object.freeze(v);
    for (const k of Object.keys(v)) zmhVfxDeepFreeze(v[k]);
  }
  return v;
}

function zmhVfxIsPlain(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function zmhVfxClone(v) {
  if (Array.isArray(v)) return v.map(zmhVfxClone);
  if (zmhVfxIsPlain(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = zmhVfxClone(v[k]);
    return out;
  }
  return v;
}

// Deep partial merge: objects merge key by key, arrays and scalars replace.
// An unknown key throws, so a typo in a host's override cannot pass silently.
function zmhVfxMerge(base, over, path) {
  const out = zmhVfxClone(base);
  if (over === undefined || over === null) return out;
  if (!zmhVfxIsPlain(over)) throw new TypeError('campfireBoxes params: ' + path + ' must be an object');
  for (const k of Object.keys(over)) {
    if (!Object.prototype.hasOwnProperty.call(base, k)) {
      throw new TypeError('campfireBoxes params: unknown key ' + path + '.' + k);
    }
    if (over[k] === undefined) continue;
    if (zmhVfxIsPlain(base[k])) out[k] = zmhVfxMerge(base[k], over[k], path + '.' + k);
    else out[k] = zmhVfxClone(over[k]);
  }
  return out;
}

// A GLSL float literal: integers get a trailing ".0", everything else is String(n).
function zmhVfxGlslFloat(n) {
  return Number.isInteger(n) ? n + '.0' : String(n);
}

const zmhVfxResolved = new WeakSet();

const TWO_PI_CAMPFIRE_BOXES = Math.PI * 2;

// ---------------------------------------------------------------------------
// parameters
// ---------------------------------------------------------------------------

export const CAMPFIRE_BOXES_DEFAULTS = zmhVfxDeepFreeze({
  stones: { count: 8, ringRadius: 0.8, size: [0.32, 0.24, 0.32], color: [0.52, 0.51, 0.48] },
  logs: {
    size: [1.1, 0.16, 0.16],
    color: [0.44, 0.3, 0.17],
    baseY: [0.05, 0.12],
    yaw: [0.5, -0.6],
    showAbove: 0.5,
  },
  flames: {
    count: 3,
    baseY: 0.15,
    height: { base: 0.5, amp: 0.25, rate: 7, rateStep: 1, phaseStep: 2, step: 0.1 },
    width: { base: 0.35, step: -0.08 },
    sway: { amp: 0.1, rateX: 3, rateZ: 2 },
    spinRate: 1,
    color: { r: 1.0, gBase: 0.45, gStep: 0.15, b: 0.08 },
    emissive: { base: 0.8, amp: 0.2, rate: 17, ySpatial: 9 },
    // Opacity of the flame boxes (1 = solid, as Colony Sim draws them). Below 1 the
    // host draws them in a blended pass (campfireBoxesFadeUniform, the reference shader's uFade).
    alpha: 0.8,
  },
  light: {
    color: [1.0, 0.55, 0.22],
    heightAbove: 0.8,
    falloff: 0.09,
    flicker: { base: 0.85, amp: 0.15, rateA: 13, rateB: 7.3 },
    intensity: { base: 0.3, night: 2.2 },
  },
});
zmhVfxResolved.add(CAMPFIRE_BOXES_DEFAULTS);

// Merge a deep-partial override over the defaults; returns a new frozen object.
export function campfireBoxesParams(partial) {
  const merged = zmhVfxDeepFreeze(zmhVfxMerge(CAMPFIRE_BOXES_DEFAULTS, partial, 'params'));
  zmhVfxResolved.add(merged);
  return merged;
}

function campfireBoxesResolve(params) {
  if (params === undefined || params === null) return CAMPFIRE_BOXES_DEFAULTS;
  if (zmhVfxResolved.has(params)) return params;
  return campfireBoxesParams(params);
}

// ---------------------------------------------------------------------------
// loop quantisation (preview only)
// ---------------------------------------------------------------------------

// omega' = max(1, round(omega * T / 2pi)) * 2pi / T: the nearest angular rate
// that repeats exactly every T seconds. Hosts never use this; the GIF tool does.
export function campfireBoxesLoopRate(omega, T) {
  return (Math.max(1, Math.round((omega * T) / TWO_PI_CAMPFIRE_BOXES)) * TWO_PI_CAMPFIRE_BOXES) / T;
}

function campfireBoxesRateFn(loopPeriod) {
  if (loopPeriod === undefined || loopPeriod === null) return (w) => w;
  return (w) => campfireBoxesLoopRate(w, loopPeriod);
}

// ---------------------------------------------------------------------------
// geometry and animation
// ---------------------------------------------------------------------------

function campfireBoxesBox(x, y, z, yaw, pitch, sx, sy, sz, c, emissive, a) {
  return { x, y, z, yaw, pitch, sx, sy, sz, r: c[0], g: c[1], b: c[2], emissive, a };
}

// The campfire at time t as plain box objects, in stone / log / flame order.
// Every box carries its opacity `a` (1 for stones and logs, flames.alpha for flames).
// opts = { build = 1, lit = true, params, loopPeriod }.
export function campfireBoxes(t, opts = {}) {
  const P = campfireBoxesResolve(opts.params);
  const build = opts.build === undefined ? 1 : opts.build;
  const lit = opts.lit === undefined ? true : opts.lit;
  const q = campfireBoxesRateFn(opts.loopPeriod);
  const boxes = [];
  if (!(build > 0)) return boxes;

  const S = P.stones;
  const stoneH = S.size[1] * Math.min(1, 2 * build);
  for (let i = 0; i < S.count; i++) {
    const a = (i / S.count) * TWO_PI_CAMPFIRE_BOXES;
    boxes.push(
      campfireBoxesBox(
        Math.cos(a) * S.ringRadius, 0, Math.sin(a) * S.ringRadius, 0, 0,
        S.size[0], stoneH, S.size[2], S.color, false, 1,
      ),
    );
  }

  const L = P.logs;
  if (build > L.showAbove) {
    for (let j = 0; j < L.baseY.length; j++) {
      boxes.push(
        campfireBoxesBox(0, L.baseY[j], 0, L.yaw[j], 0, L.size[0], L.size[1], L.size[2], L.color, false, 1),
      );
    }
  }

  const F = P.flames;
  if (lit && build >= 1) {
    const H = F.height;
    for (let i = 0; i < F.count; i++) {
      const fl = H.base + H.amp * Math.sin(t * q(H.rate + H.rateStep * i) + H.phaseStep * i);
      const w = F.width.base + F.width.step * i;
      boxes.push(
        campfireBoxesBox(
          F.sway.amp * Math.sin(q(F.sway.rateX) * t + i),
          F.baseY,
          F.sway.amp * Math.cos(q(F.sway.rateZ) * t + i),
          q(F.spinRate) * t + i,
          0,
          w, fl + H.step * i, w,
          [F.color.r, F.color.gBase + F.color.gStep * i, F.color.b],
          true,
          F.alpha,
        ),
      );
    }
  }
  return boxes;
}

// Colony Sim's 11-float instance per box: x, y, z, yaw, sx, sy, sz, r, g, b,
// pitch, with red NEGATED for emissive boxes (the shader's emissive flag).
export function campfireBoxesInstances(boxes, out = []) {
  for (const b of boxes) {
    if (b.emissive && !(b.r > 0)) {
      throw new RangeError('campfireBoxesInstances: an emissive box needs r > 0 (negative red is the flag)');
    }
    out.push(b.x, b.y, b.z, b.yaw, b.sx, b.sy, b.sz, b.emissive ? -b.r : b.r, b.g, b.b, b.pitch);
  }
  return out;
}

// The reference shader's uFade uniform for this module's flames: (y0, y1, transparency
// at y0, transparency at y1) over an emissive instance's base y. The flames have one
// opacity, so both ends are 1 - flames.alpha. All-zero (an unset uniform) is opaque.
export function campfireBoxesFadeUniform(params) {
  const tr = 1 - campfireBoxesResolve(params).flames.alpha;
  return [0, 1, tr, tr];
}

// ---------------------------------------------------------------------------
// light
// ---------------------------------------------------------------------------

// The fire light at time t, in the fire-local frame. flicker already carries
// the loop quantisation when opts.loopPeriod is set; falloff rides along so
// campfireBoxesFireLight needs nothing else. opts = { night = 1, lit = true,
// params, loopPeriod }.
export function campfireBoxesLight(t, opts = {}) {
  const P = campfireBoxesResolve(opts.params);
  const night = opts.night === undefined ? 1 : opts.night;
  const lit = opts.lit === undefined ? true : opts.lit;
  const q = campfireBoxesRateFn(opts.loopPeriod);
  const Lt = P.light;
  const fk = Lt.flicker;
  return {
    position: [0, Lt.heightAbove, 0],
    color: Lt.color.slice(),
    intensity: lit ? Lt.intensity.base + Lt.intensity.night * night : 0,
    flicker: fk.base + fk.amp * Math.sin(q(fk.rateA) * t) * Math.sin(q(fk.rateB) * t),
    falloff: Lt.falloff,
  };
}

// JS twin of the GLSL zmhVfxFireLight: the added [r, g, b] for a surface point
// W with unit normal N and linear albedo alb. `light` comes from
// campfireBoxesLight (it carries the flicker); t is accepted for call-site
// symmetry with the GLSL and is not read.
export function campfireBoxesFireLight(W, N, alb, light, t) {
  const fx = light.position[0] - W[0];
  const fy = light.position[1] - W[1];
  const fz = light.position[2] - W[2];
  const fd = Math.sqrt(fx * fx + fy * fy + fz * fz);
  const fi = (light.intensity * light.flicker) / (1 + fd * fd * light.falloff);
  const inv = 1 / Math.max(fd, 0.01);
  const k = Math.max(N[0] * fx * inv + N[1] * fy * inv + N[2] * fz * inv, 0);
  const c = light.color;
  return [alb[0] * c[0] * fi * k, alb[1] * c[1] * fi * k, alb[2] * c[2] * fi * k];
}

// JS twin of zmhVfxFlameEmissive: rgb * (base + amp * sin(rate*t + ySpatial*worldY)).
// Unlit and NOT linearised, exactly as the source. opts = { params, loopPeriod }.
export function campfireBoxesEmissive(rgb, worldY, t, opts = {}) {
  const E = campfireBoxesResolve(opts.params).flames.emissive;
  const rate = campfireBoxesRateFn(opts.loopPeriod)(E.rate);
  const m = E.base + E.amp * Math.sin(rate * t + E.ySpatial * worldY);
  return [rgb[0] * m, rgb[1] * m, rgb[2] * m];
}

// ---------------------------------------------------------------------------
// GLSL
// ---------------------------------------------------------------------------

// The two GLSL snippets with the parameter constants baked in. A host that
// overrides params calls this with its params; CAMPFIRE_BOXES_GLSL is the
// defaults. fireI already includes the night term; the function applies the
// flicker and the falloff.
export function campfireBoxesGlsl(params) {
  const P = campfireBoxesResolve(params);
  const f = zmhVfxGlslFloat;
  const Lt = P.light;
  const E = P.flames.emissive;
  const vec3 = (a) => 'vec3(' + f(a[0]) + ', ' + f(a[1]) + ', ' + f(a[2]) + ')';
  const fireLight = `vec3 zmhVfxFireLight(vec3 W, vec3 N, vec3 alb, vec3 firePos, float fireI, float t) {
  vec3 fl = firePos - W;
  float fd = length(fl);
  float fi = fireI * (${f(Lt.flicker.base)} + ${f(Lt.flicker.amp)}*sin(t*${f(Lt.flicker.rateA)})*sin(t*${f(Lt.flicker.rateB)})) / (1.0 + fd*fd*${f(Lt.falloff)});
  return alb * ${vec3(Lt.color)} * fi * max(dot(N, fl/max(fd, 0.01)), 0.0);
}
`;
  const emissive = `vec3 zmhVfxFlameEmissive(vec3 c, float worldY, float t) {
  return c * (${f(E.base)} + ${f(E.amp)}*sin(t*${f(E.rate)} + worldY*${f(E.ySpatial)}));
}
`;
  return { fireLight, emissive };
}

export const CAMPFIRE_BOXES_GLSL = campfireBoxesGlsl();

// ---------------------------------------------------------------------------
// reference WebGL2 shaders and cube
// ---------------------------------------------------------------------------

// A reference instanced-box program: Colony Sim's VS_BOX / FS_BOX with light()
// reduced to ambient + one directional light + zmhVfxFireLight, and no fog.
// Attribute locations: 0 position, 1 normal, 2 iP (x, y, z, yaw), 3 iS
// (sx, sy, sz), 4 iC (r, g, b, pitch; negative r = emissive).
// Uniforms: uVP, uTime, uSun, uSunCol, uAmbSky, uAmbGround, uFire, uFireI, and uFade
// (y0, y1, transparency at y0, at y1): an emissive instance's opacity is
// 1 - mix(z, w, clamp((base y - y0) / (y1 - y0))); unset (all zero) = opaque. Draw
// emissive instances with opacity < 1 in a second pass: BLEND with
// blendFuncSeparate(SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ONE, ONE_MINUS_SRC_ALPHA),
// depthMask(false), CULL_FACE (back), instances sorted farthest first.
export function campfireBoxesShaders(params) {
  const glsl = campfireBoxesGlsl(params);
  const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iP;
layout(location=3) in vec3 iS;
layout(location=4) in vec4 iC;
uniform mat4 uVP;
uniform vec4 uFade;
out vec3 vW;
out vec3 vN;
out vec3 vC;
out float vE;
out float vA;
void main() {
  vec3 p = aPos * iS;
  vec3 n = aNrm;
  float cp = cos(iC.a), sp = sin(iC.a);
  p = vec3(p.x*cp - p.y*sp, p.x*sp + p.y*cp, p.z);
  n = vec3(n.x*cp - n.y*sp, n.x*sp + n.y*cp, n.z);
  float cy = cos(iP.w), sy = sin(iP.w);
  p = vec3(p.x*cy - p.z*sy, p.y, p.x*sy + p.z*cy);
  n = vec3(n.x*cy - n.z*sy, n.y, n.x*sy + n.z*cy);
  vec3 W = p + iP.xyz;
  vW = W;
  vN = n;
  vC = abs(iC.rgb);
  vE = iC.r < 0.0 ? 1.0 : 0.0;
  float fk = clamp((iP.y - uFade.x) / max(uFade.y - uFade.x, 1e-6), 0.0, 1.0);
  vA = iC.r < 0.0 ? 1.0 - mix(uFade.z, uFade.w, fk) : 1.0;
  gl_Position = uVP * vec4(W, 1.0);
}
`;
  const fragment = `#version 300 es
precision highp float;
in vec3 vW;
in vec3 vN;
in vec3 vC;
in float vE;
in float vA;
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uFire;
uniform float uFireI;
out vec4 o;
${glsl.fireLight}${glsl.emissive}
vec3 light(vec3 W, vec3 N, vec3 alb) {
  vec3 c = (mix(uAmbGround, uAmbSky, N.y*0.5 + 0.5) + uSunCol*max(dot(N, uSun), 0.0)) * alb;
  c += zmhVfxFireLight(W, N, alb, uFire, uFireI, uTime);
  return c;
}
void main() {
  vec3 c;
  if (vE > 0.5) c = zmhVfxFlameEmissive(vC, vW.y, uTime);
  else c = light(vW, normalize(vN), pow(vC, vec3(2.2)));
  o = vec4(pow(c, vec3(1.0/2.2)), vA);
}
`;
  return { vertex, fragment };
}

export const CAMPFIRE_BOXES_SHADERS = campfireBoxesShaders();

// The unit cube: 36 vertices, each 6 floats (position xyz, normal xyz), flat
// array. x, z in -0.5..0.5 and y in 0..1 (a box's y is its base). Faces are
// +x, -x, +y, -y, +z, -z, two counter-clockwise triangles each.
export const CAMPFIRE_BOXES_CUBE = zmhVfxDeepFreeze(
  (() => {
    const faces = [
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
      [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
      [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const out = [];
    for (const [n, u, v] of faces) {
      for (const [s, r] of corners) {
        out.push(
          0.5 * n[0] + 0.5 * s * u[0] + 0.5 * r * v[0],
          0.5 + 0.5 * n[1] + 0.5 * s * u[1] + 0.5 * r * v[1],
          0.5 * n[2] + 0.5 * s * u[2] + 0.5 * r * v[2],
          n[0], n[1], n[2],
        );
      }
    }
    return out;
  })(),
);
