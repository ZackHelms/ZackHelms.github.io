/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/gl.mjs at commit 36f3d65 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// gl.mjs - a small WebGL2 renderer for zmh-materials meshes, for hosts that draw their own world in
// WebGL2 and want real logs, boards, stones and buildings dropped in (Colony Sim is the first).
//
//   const M = createMaterialsGL(gl, { light, px: 128, aniso: 4 });  // light: GLSL (lib/shaders.mjs); aniso 1 = off, M.setAniso(n) later
//   const log = M.addMesh(logMesh({ length: 2 }));            // any lib/mesh.mjs mesh; returns an id
//   M.setInstances(log, [{ x, y, z, yaw, tilt, scale, tint: [r, g, b] }, ...]);
//   // each frame, inside the host's pass (depth test on, its framebuffer bound):
//   M.draw({ VP, eye, uniforms(prog, U) {...} });
//
// Each material's maps (lib/textures.mjs) are made and uploaded the first time a mesh names it, at
// `px`; albedo goes up as sRGB, so shaders read linear colour. draw() draws every mesh with
// instances as one instanced call per material group, back faces culled (every mesh here is
// closed or faces outward). setInstances() re-uploads that mesh's instance buffer only.
// uniforms(prog, U) is called once after the program is bound, for the host's lighting uniforms.

import { MAT_VS, matFS, MAT_LIGHT_DEFAULT } from './mat-shaders.js';
import { materialMaps } from './mat-textures.js';

const STRIDE = 12;

export function createMaterialsGL(gl, opts = {}) {
  const px = opts.px ?? 128, seed = opts.seed ?? 1;
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('zmh-materials shader: ' + gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, MAT_VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, matFS(opts.light ?? MAT_LIGHT_DEFAULT))); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('zmh-materials link: ' + gl.getProgramInfoLog(p));
  const U = {}, nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < nu; i++) { const u = gl.getActiveUniform(p, i); U[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), texs = [];
  let anisoLevel = opts.aniso ?? 4;   // anisotropic filtering, 1 (off) to 16; setAniso() changes it

  function texture(t, srgb) {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = t.wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, anisoLevel);
    texs.push(tx);
    return tx;
  }
  const mats = new Map();
  function material(name) {
    if (!mats.has(name)) {
      const m = (opts.maps && opts.maps[name]) || materialMaps(name, { px, seed });
      mats.set(name, { alb: texture(m.albedo, true), nrm: texture(m.normal, false), mat: texture(m.mat, false) });
    }
    return mats.get(name);
  }

  const meshes = [];
  function addMesh(m) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const attr = (data, loc, size) => {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    const nv = m.pos.length / 3;
    attr(m.pos, 0, 3); attr(m.nrm, 1, 3); attr(m.tan, 2, 3); attr(m.uv, 3, 2); attr(m.ao, 4, 1); attr(m.col ?? new Float32Array(nv * 3).fill(1), 5, 3);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    for (const [loc, off] of [[6, 0], [7, 16], [8, 32]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, STRIDE * 4, off); gl.vertexAttribDivisor(loc, 1); }
    const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    for (const g of m.groups) material(g.material);
    meshes.push({ vao, ib, groups: m.groups, n: 0, tris: m.idx.length / 3 });
    return meshes.length - 1;
  }
  const scratch = { buf: new Float32Array(STRIDE * 64) };
  function setInstances(id, list) {
    const M = meshes[id], n = list.length;
    if (scratch.buf.length < n * STRIDE) scratch.buf = new Float32Array(n * STRIDE * 2);
    const b = scratch.buf;
    for (let i = 0; i < n; i++) {
      const o = list[i], q = i * STRIDE, t = o.tint;
      b[q] = o.x; b[q + 1] = o.y; b[q + 2] = o.z; b[q + 3] = o.yaw ?? 0;
      b[q + 4] = o.scale ?? 1; b[q + 5] = o.tilt ?? 0; b[q + 6] = 0; b[q + 7] = 0;
      b[q + 8] = t ? t[0] : 1; b[q + 9] = t ? t[1] : 1; b[q + 10] = t ? t[2] : 1; b[q + 11] = 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, M.ib); gl.bufferData(gl.ARRAY_BUFFER, b.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW);
    M.n = n;
  }

  const stats = { meshes: 0, instances: 0, draws: 0, triangles: 0 };
  function draw(f) {
    stats.meshes = 0; stats.instances = 0; stats.draws = 0; stats.triangles = 0;
    if (!meshes.some((m) => m.n)) return;
    gl.useProgram(p);
    gl.uniformMatrix4fv(U.uVP, false, f.VP);
    if (U.uMatEye) gl.uniform3fv(U.uMatEye, f.eye);
    if (f.lightValues) for (const [k, v] of Object.entries(f.lightValues)) if (U[k]) gl.uniform3fv(U[k], v);
    if (f.uniforms) f.uniforms(p, U);
    gl.uniform1i(U.uAlb, 0); gl.uniform1i(U.uNrm, 1); gl.uniform1i(U.uMat, 2);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    let bound = null;
    for (const M of meshes) {
      if (!M.n) continue;
      stats.meshes++; stats.instances += M.n; stats.triangles += M.n * M.tris;
      gl.bindVertexArray(M.vao);
      for (const g of M.groups) {
        const t = mats.get(g.material);
        if (t !== bound) {
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.alb);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.nrm);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t.mat);
          bound = t;
        }
        gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4, M.n);
        stats.draws++;
      }
    }
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  function setAniso(level) {
    anisoLevel = level;
    if (aniso) for (const tx of texs) { gl.bindTexture(gl.TEXTURE_2D, tx); gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, level); }
  }
  return { addMesh, setInstances, draw, setAniso, stats, program: { p, U }, materials: mats };
}
