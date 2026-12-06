/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/gl.mjs at commit 0e4ed65 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// gl.mjs - a small WebGL2 renderer for zmh-flora plants and grass, for hosts that draw their own
// world in WebGL2 and want the plants dropped in (Colony Sim is the first).
//
//   const flora = createFloraGL(gl, { light });              // light: GLSL, see lib/shaders.mjs
//   const oak = flora.addPlant(makeLods(makeTree('oak')), plant.materials, plant.info.height);
//   flora.setInstances(oak, [{ x, y, z, yaw, scale, tint }, ...]);
//   flora.removePlant(oak);                                  // frees its GPU memory; draws nothing after
//   flora.addGrass(grassPatch('meadow'), { base, tip, dry });  // colours: display-encoded 0..255
//   flora.setGrassCells([{ x, y, z, sx, sz, scale }, ...]);    // a patch's corner on the ground + slope
//   // each frame, inside the host's pass (depth test on, its framebuffer bound):
//   flora.draw({ VP, eye, wind: { t, dir, strength }, focus, grassRadius, uniforms(prog) {...} });
//   (also: lightValues { uSun: [..], ... }, lodScale, forceLod 0..3, minLod 0..3, grassDensity 0..1)
//   minLod: the nearest level any plant draws (1 = never the full-leaf mesh, for slow devices)
//
// draw() picks a level for every instance by its distance (lib/lod.mjs distances, times the
// instance's scale), culls instances outside the view, hands off between levels by dithered
// crossfade, and draws each level of each plant as one instanced call per material.
// uniforms(prog) is called after each program is bound, for the host's lighting uniforms (with
// the default light: uSun, uSunCol, uAmbSky, uAmbGround; or pass opts.lightValues).

import { GRASS_VS, IMPOSTOR_VS, PLANT_VS, grassFS, impostorFS, plantFS, FLORA_LIGHT_DEFAULT } from './flora-shaders.js';
import { STRIDE } from './flora-grass.js';

const KIND = { bark: 1, bark2: 1, leaf: 2, card: 2, berry: 4 };

// The level for a plant d metres out (already divided by its scale and lodScale), D its distances
// { near, mid, far, fade }: lod 0..3, and band >= 0 inside a crossfade from band to band + 1, fade
// 0..1 across it. Nothing nearer than minLod: inside it the plant draws minLod outright, and the
// handover from minLod to the next level still crossfades.
export function pickLod(d, D, minLod = 0) {
  const bounds = [D.near, D.mid, D.far], half = D.fade / 2;
  let lod = 3, fade = 1, band = -1;
  for (let i = 0; i < 3; i++) {
    if (d < bounds[i] - half) { lod = i; break; }
    if (d < bounds[i] + half) { lod = i; band = i; fade = (d - (bounds[i] - half)) / D.fade; break; }
  }
  if (lod < minLod) { lod = minLod; band = -1; fade = 1; }
  return { lod, band, fade };
}

export function createFloraGL(gl, opts = {}) {
  const light = opts.light ?? FLORA_LIGHT_DEFAULT;
  const prog = (vs, fs) => {
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('zmh-flora shader: ' + gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('zmh-flora link: ' + gl.getProgramInfoLog(p));
    const U = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); U[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
    return { p, U };
  };
  const P = { plant: prog(PLANT_VS, plantFS(light)), imp: prog(IMPOSTOR_VS, impostorFS(light)), grass: prog(GRASS_VS, grassFS(light)) };
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');

  function texture(t, repeat) {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return { tx, size: [t.w, t.h] };
  }
  const solid = (rgba) => ({ w: 1, h: 1, data: new Uint8Array(rgba), wrap: 'clamp' });
  const enc = (v) => Math.round(Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2) * 255);
  function material(name, M) {
    const albedo = M.albedo ?? solid([...M.color.map(enc), 255]);
    const normal = M.normal ?? solid([128, 128, 255, 255]);
    const mat = M.mat ?? solid([Math.round((M.roughness ?? 0.8) * 255), Math.round((M.translucency ?? 0) * 255), 255, 255]);
    const repeat = albedo.wrap === 'repeat';
    return {
      name, alb: texture(albedo, repeat), nrm: texture(normal, repeat), mat: texture(mat, repeat),
      cutoff: M.alphaTest ?? (M.albedo && albedo.wrap !== 'repeat' ? 0.5 : 0), twoSided: !!M.twoSided,
      kind: KIND[name] ?? M.kind ?? 1, backTint: M.backTint ?? [1, 1, 1],
    };
  }

  function instanceAttribs(ib) {
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    for (const [loc, off] of [[6, 0], [7, 16]]) {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1);
    }
  }
  function meshVAO(m, ib) {
    const vao = gl.createVertexArray(), bufs = []; gl.bindVertexArray(vao);
    const attr = (data, loc, size) => {
      const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(m.pos, 0, 3); attr(m.nrm, 1, 3); attr(m.tan, 2, 3); attr(m.uv, 3, 2); attr(m.ao, 4, 1); attr(m.wind, 5, 4);
    instanceAttribs(ib);
    const e = gl.createBuffer(); bufs.push(e); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, groups: m.groups, bufs };
  }
  const quad = (() => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW); return b; })();

  const plants = [];
  // lods: lib/lod.mjs makeLods() output; materials: the plant's (bark, bark2, leaf, berry)
  function addPlant(lods, materials, height) {
    const mats = {};
    for (const [k, M] of Object.entries({ ...materials, ...lods.lod2Materials })) mats[k] = material(k, M);
    const ibs = [0, 1, 2, 3].map(() => gl.createBuffer());
    const meshes = [lods.lod0, lods.lod1, lods.lod2].map((m, i) => meshVAO(m, ibs[i]));
    const iv = gl.createVertexArray(); gl.bindVertexArray(iv);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    instanceAttribs(ibs[3]); gl.bindVertexArray(null);
    const I = lods.impostor;
    const imp = { vao: iv, alb: texture(I.atlas.albedo), nrm: texture(I.atlas.normal), mat: texture(I.atlas.mat), layout: I.layout, center: I.center, extent: I.extent };
    const p = { meshes, imp, mats, ibs, height, dist: lods.distances, radius: Math.max(I.extent + Math.hypot(...I.center), height), inst: [], buf: [[], [], [], []], counts: [0, 0, 0, 0], tris: lods.triangles };
    plants.push(p);
    return plants.length - 1;
  }
  function setInstances(id, list) { const p = plants[id]; if (p.removed) return; p.inst = list.map((o) => ({ x: o.x, y: o.y, z: o.z, yaw: o.yaw ?? 0, scale: o.scale ?? 1, tint: o.tint ?? 0.5 })); }
  // Free a plant's buffers, VAOs and textures (a host that grows plants as the world changes, such as
  // a tree with limbs cut off, drops the ones nothing draws any more). Its id is never reused; it
  // draws nothing from then on and setInstances on it is ignored.
  function removePlant(id) {
    const p = plants[id]; if (!p || p.removed) return;
    p.removed = true; p.inst = []; p.counts = [0, 0, 0, 0];
    for (const b of p.ibs) gl.deleteBuffer(b);
    for (const m of p.meshes) { gl.deleteVertexArray(m.vao); for (const b of m.bufs) gl.deleteBuffer(b); }
    gl.deleteVertexArray(p.imp.vao);   // not its quad, which every plant shares
    const tx = new Set([p.imp.alb.tx, p.imp.nrm.tx, p.imp.mat.tx]);
    for (const m of Object.values(p.mats)) for (const t of [m.alb, m.nrm, m.mat]) tx.add(t.tx);
    for (const t of tx) gl.deleteTexture(t);
  }

  // grass
  let grass = null, cells = [];
  function addGrass(patch, colors, segs = 4) {
    const n = patch.count, vb = new Float32Array(n * (segs + 1) * 2 * 10), idx = new Uint32Array(n * segs * 6);
    let v = 0, ii = 0;
    for (let b = 0; b < n; b++) {
      const o = b * STRIDE, base = v;
      for (let k = 0; k <= segs; k++) for (const s of [-1, 1]) {
        const q = v * 10;
        for (let j = 0; j < 8; j++) vb[q + j] = patch.blades[o + j];
        vb[q + 8] = s; vb[q + 9] = k / segs; v++;
      }
      for (let k = 0; k < segs; k++) { const a = base + k * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], ii); ii += 6; }
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, vb, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 40, 16);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 40, 32);
    const ib = gl.createBuffer(); instanceAttribs(ib);
    const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const lin = (c) => c.map((x) => Math.pow(x / 255, 2.2));
    grass = { vao, ib, size: patch.size, perBlade: segs * 6, blades: n, base: lin(colors.base), tip: lin(colors.tip), dry: lin(colors.dry ?? [170, 160, 100]) };
  }
  function setGrassCells(list) { cells = list; }

  // frustum planes of VP (column-major), each [a, b, c, d] with a x + b y + c z + d >= 0 inside
  function planes(m) {
    const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]], R0 = r(0), R1 = r(1), R2 = r(2), R3 = r(3);
    return [[1, R0], [-1, R0], [1, R1], [-1, R1], [1, R2], [-1, R2]].map(([s, R]) => {
      const p = R3.map((v, k) => v + s * R[k]), l = Math.hypot(p[0], p[1], p[2]);
      return p.map((v) => v / l);
    });
  }
  const inside = (F, x, y, z, r) => F.every((p) => p[0] * x + p[1] * y + p[2] * z + p[3] >= -r);

  const stats = { instances: [0, 0, 0, 0], triangles: 0, grassCells: 0, grassBlades: 0 };
  function setCommon(pr, f) {
    const U = pr.U;
    gl.uniformMatrix4fv(U.uVP, false, f.VP);
    if (U.uFloraEye) gl.uniform3fv(U.uFloraEye, f.eye);
    const W = f.wind ?? { t: 0, dir: [1, 0], strength: 0 };
    if (U.uWindDir) gl.uniform2fv(U.uWindDir, W.dir);
    if (U.uWindT) gl.uniform1f(U.uWindT, W.t);
    if (U.uWindS) gl.uniform1f(U.uWindS, W.strength);
    if (f.lightValues) for (const [k, v] of Object.entries(f.lightValues)) if (U[k]) gl.uniform3fv(U[k], v);
    if (f.uniforms) f.uniforms(pr.p, pr.U);
  }
  function bindTex(pr, m) {
    const U = pr.U;
    [[m.alb, 'uAlb'], [m.nrm, 'uNrm'], [m.mat, 'uMat']].forEach(([t, nm], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.tx); gl.uniform1i(U[nm], i); });
    if (U.uTexSize) gl.uniform2fv(U.uTexSize, m.alb.size);
  }

  function draw(f) {
    const F = planes(f.VP), [ex, ey, ez] = f.eye, scale = f.lodScale ?? 1;
    stats.instances = [0, 0, 0, 0]; stats.triangles = 0;
    for (const p of plants) {
      for (const b of p.buf) b.length = 0;
      const D = p.dist;
      for (const o of p.inst) {
        const cy = o.y + p.height * o.scale * 0.5;
        if (!inside(F, o.x, cy, o.z, p.radius * o.scale)) continue;
        const d = Math.hypot(o.x - ex, cy - ey, o.z - ez) / (o.scale * scale);
        const { lod, band, fade } = pickLod(d, D, f.minLod ?? 0);
        const push = (l, fd) => p.buf[l].push(o.x, o.y, o.z, o.yaw, o.scale, fd, o.tint, 0);
        if (f.forceLod != null) push(f.forceLod, 1);
        else if (band >= 0) { push(band, Math.max(1e-3, 1 - fade)); push(band + 1, -Math.max(1e-3, fade)); }
        else push(lod, 1);
      }
      for (let l = 0; l < 4; l++) {
        p.counts[l] = p.buf[l].length / 8;
        if (!p.counts[l]) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, p.ibs[l]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p.buf[l]), gl.DYNAMIC_DRAW);
        stats.instances[l] += p.counts[l]; stats.triangles += p.counts[l] * p.tris[l];
      }
    }
    // meshes
    const pr = P.plant;
    gl.useProgram(pr.p); setCommon(pr, f);
    for (const p of plants) {
      gl.uniform1f(pr.U.uH, p.height);
      for (let l = 0; l < 3; l++) {
        if (!p.counts[l]) continue;
        const M = p.meshes[l];
        gl.bindVertexArray(M.vao);
        for (const g of M.groups) {
          const m = p.mats[g.material]; if (!m) continue;
          bindTex(pr, m);
          gl.uniform1f(pr.U.uCutoff, m.cutoff); gl.uniform1f(pr.U.uKind, m.kind); gl.uniform3fv(pr.U.uBackTint, m.backTint);
          if (m.twoSided) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
          gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4, p.counts[l]);
        }
      }
    }
    gl.disable(gl.CULL_FACE);
    // impostors
    const pi = P.imp;
    gl.useProgram(pi.p); setCommon(pi, f);
    for (const p of plants) {
      if (!p.counts[3]) continue;
      const I = p.imp, L = I.layout;
      bindTex(pi, I);
      gl.uniform4f(pi.U.uLayout, L.azimuths, L.elevations.length, L.azimuths, L.elevations.length);
      const el = [0, 0, 0, 0]; L.elevations.slice(0, 4).forEach((e, i) => { el[i] = (e * Math.PI) / 180; });
      gl.uniform4fv(pi.U.uElev, el);
      gl.uniform4f(pi.U.uImp, I.center[0], I.center[1], I.center[2], I.extent);
      gl.uniform1f(pi.U.uH, p.height);
      gl.bindVertexArray(I.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, p.counts[3]);
    }
    // grass: the patches within grassRadius of the focus, in three bands of thinning
    stats.grassCells = 0; stats.grassBlades = 0;
    if (grass && cells.length && f.focus) {
      const R = f.grassRadius ?? 24, bands = [[], [], []], [fx, , fz] = f.focus, hs = grass.size / 2;
      for (const c of cells) {
        const cx = c.x + hs, cz = c.z + hs, d = Math.hypot(cx - fx, cz - fz);
        if (d > R + hs * 1.5) continue;
        if (!inside(F, cx, c.y, cz, hs * 1.6 + 0.6)) continue;
        const b = d < R * 0.35 ? 0 : d < R * 0.65 ? 1 : 2;
        bands[b].push(c.x, c.y, c.z, c.scale ?? 1, c.sx ?? 0, c.sz ?? 0, 0, 0);
      }
      const pg = P.grass;
      gl.useProgram(pg.p); setCommon(pg, f);
      gl.uniform3fv(pg.U.uFocus, f.focus); gl.uniform1f(pg.U.uRadius, R);
      gl.uniform3fv(pg.U.uBase, grass.base); gl.uniform3fv(pg.U.uTip, grass.tip); gl.uniform3fv(pg.U.uDry, grass.dry);
      gl.bindVertexArray(grass.vao);
      bands.forEach((b, i) => {
        const n = b.length / 8; if (!n) return;
        const blades = Math.round(grass.blades * [1, 0.5, 0.25][i] * (f.grassDensity ?? 1));
        gl.bindBuffer(gl.ARRAY_BUFFER, grass.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b), gl.DYNAMIC_DRAW);
        gl.drawElementsInstanced(gl.TRIANGLES, blades * grass.perBlade, gl.UNSIGNED_INT, 0, n);
        stats.grassCells += n; stats.grassBlades += n * blades; stats.triangles += n * blades * grass.perBlade / 3;
      });
    }
    gl.bindVertexArray(null);
  }

  return { addPlant, setInstances, removePlant, addGrass, setGrassCells, draw, stats, programs: P };
}
