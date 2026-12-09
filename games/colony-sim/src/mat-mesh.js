/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/mesh.mjs at commit 8ba7736 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// mesh.mjs - the mesh format and the small builders the lumber, rocks and structures are made of.
//
// Mesh = { pos, nrm, tan, uv (Float32Array), ao (Float32Array, 1 = open), col (Float32Array, 3 a
// vertex: a linear multiplier on the albedo, 1 1 1 = the map as it is), idx (Uint32Array),
// groups: [{ material, start, count }] } - one draw per group; `material` names a texture set
// (lib/textures.mjs). The same layout as zmh-flora's meshes, plus `col` and minus `wind`, so
// zmh-flora's rasteriser draws these too.
//
// Texture coordinates are in TILES: a vertex's uv is its position on the surface in metres divided
// by the material's tile size, so a map never stretches whatever a log's length or a rock's size.
// Tangents point along +u, and N x T points along +v (the normal maps' convention); quad() and
// tri() mirror u where a face's mapping would break that, so no caller has to think about it.
//
// placeMesh(mesh, { x, y, z, yaw, tilt, scale }) applies the instance transform every host uses
// (lib/gl.mjs, lib/shaders.mjs): p' = [x y z] + Ry(yaw) Rz(tilt) (p * scale), where tilt turns +x
// toward +y and yaw turns +x toward +z (yaw = atan2(dz, dx) points local +x along (dx, dz)).

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class MeshBuilder {
  constructor() { this.g = new Map(); }
  group(material) {
    if (!this.g.has(material)) this.g.set(material, { pos: [], nrm: [], tan: [], uv: [], ao: [], col: [], idx: [] });
    return this.g.get(material);
  }
  vert(G, p, n, t, u, v, ao = 1, c = null) {
    G.pos.push(p[0], p[1], p[2]); G.nrm.push(n[0], n[1], n[2]); G.tan.push(t[0], t[1], t[2]);
    G.uv.push(u, v); G.ao.push(ao); G.col.push(c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1);
    return G.pos.length / 3 - 1;
  }
  // A flat quad p0 p1 p2 p3 (counter-clockwise seen from outside) with uv per corner (tiles).
  // `out`, if given, is the way the face should look: the corners are turned round to face it.
  quad(material, P, UV, ao = [1, 1, 1, 1], c = null, out = null) {
    let n = norm(cross(sub(P[1], P[0]), sub(P[3], P[0])));
    if (out && dot(n, out) < 0) { P = [P[0], P[3], P[2], P[1]]; UV = [UV[0], UV[3], UV[2], UV[1]]; ao = [ao[0], ao[3], ao[2], ao[1]]; n = n.map((x) => -x); }
    const G = this.group(material);
    const { t, mirror } = frame(P[0], P[1], P[3], UV[0], UV[1], UV[3], n);
    const base = G.pos.length / 3;
    for (let i = 0; i < 4; i++) this.vert(G, P[i], n, t, mirror ? -UV[i][0] : UV[i][0], UV[i][1], ao[i], c);
    G.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  build(order = []) {
    const rank = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
    const names = [...this.g.keys()].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
    let nv = 0, ni = 0;
    for (const k of names) { nv += this.g.get(k).pos.length / 3; ni += this.g.get(k).idx.length; }
    const M = {
      pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), tan: new Float32Array(nv * 3), uv: new Float32Array(nv * 2),
      ao: new Float32Array(nv), col: new Float32Array(nv * 3), idx: new Uint32Array(ni), groups: [],
    };
    let ov = 0, oi = 0;
    for (const k of names) {
      const G = this.g.get(k), n = G.pos.length / 3;
      M.pos.set(G.pos, ov * 3); M.nrm.set(G.nrm, ov * 3); M.tan.set(G.tan, ov * 3); M.uv.set(G.uv, ov * 2);
      M.ao.set(G.ao, ov); M.col.set(G.col, ov * 3);
      for (let i = 0; i < G.idx.length; i++) M.idx[oi + i] = G.idx[i] + ov;
      M.groups.push({ material: k, start: oi, count: G.idx.length });
      ov += n; oi += G.idx.length;
    }
    M.vertexCount = nv; M.triangleCount = ni / 3;
    M.bounds = bounds(M.pos);
    return M;
  }
}

// The tangent (dP/du) of a triangle, and whether its mapping is mirrored (N x T against dP/dv).
export function frame(p0, p1, p2, t0, t1, t2, n) {
  const e1 = sub(p1, p0), e2 = sub(p2, p0), du1 = t1[0] - t0[0], dv1 = t1[1] - t0[1], du2 = t2[0] - t0[0], dv2 = t2[1] - t0[1];
  const r = du1 * dv2 - du2 * dv1 || 1e-9;
  const T = [(e1[0] * dv2 - e2[0] * dv1) / r, (e1[1] * dv2 - e2[1] * dv1) / r, (e1[2] * dv2 - e2[2] * dv1) / r];
  const B = [(e2[0] * du1 - e1[0] * du2) / r, (e2[1] * du1 - e1[1] * du2) / r, (e2[2] * du1 - e1[2] * du2) / r];
  const mirror = dot(cross(n, T), B) < 0;
  const t = norm(mirror ? T.map((x) => -x) : T);
  return { t, mirror };
}

export function bounds(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  return { min: lo, max: hi };
}

// Smooth vertex normals from triangle areas (for meshes built as shared vertices, like rocks).
export function smoothNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const f = cross(e1, e2);
    for (const v of [a, b, c]) { n[v] += f[0]; n[v + 1] += f[1]; n[v + 2] += f[2]; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

// The instance transform (see the header), on a whole mesh: a copy with new pos, nrm and tan.
export function placeMesh(mesh, o = {}) {
  const s = o.scale ?? 1, cy = Math.cos(o.yaw ?? 0), sy = Math.sin(o.yaw ?? 0), ct = Math.cos(o.tilt ?? 0), st = Math.sin(o.tilt ?? 0);
  const X = o.x ?? 0, Y = o.y ?? 0, Z = o.z ?? 0;
  const rot = (x, y, z) => { const x1 = x * ct - y * st, y1 = x * st + y * ct; return [x1 * cy - z * sy, y1, x1 * sy + z * cy]; };
  const pos = new Float32Array(mesh.pos.length), nrm = new Float32Array(mesh.nrm.length), tan = new Float32Array(mesh.tan.length);
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const p = rot(mesh.pos[i] * s, mesh.pos[i + 1] * s, mesh.pos[i + 2] * s), n = rot(mesh.nrm[i], mesh.nrm[i + 1], mesh.nrm[i + 2]), t = rot(mesh.tan[i], mesh.tan[i + 1], mesh.tan[i + 2]);
    pos[i] = p[0] + X; pos[i + 1] = p[1] + Y; pos[i + 2] = p[2] + Z;
    nrm.set(n, i); tan.set(t, i);
  }
  return { ...mesh, pos, nrm, tan, bounds: bounds(pos) };
}

// Many meshes (already placed) as one, groups of the same material merged.
export function mergeMeshes(meshes) {
  const by = new Map();
  for (const m of meshes) for (const g of m.groups) {
    if (!by.has(g.material)) by.set(g.material, []);
    by.get(g.material).push({ m, g });
  }
  let nv = 0, ni = 0;
  for (const m of meshes) { nv += m.pos.length / 3; ni += m.idx.length; }
  const M = { pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), tan: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), ao: new Float32Array(nv), col: new Float32Array(nv * 3), idx: new Uint32Array(ni), groups: [] };
  const off = new Map();
  let ov = 0;
  for (const m of meshes) {
    const n = m.pos.length / 3; off.set(m, ov);
    M.pos.set(m.pos, ov * 3); M.nrm.set(m.nrm, ov * 3); M.tan.set(m.tan, ov * 3); M.uv.set(m.uv, ov * 2); M.ao.set(m.ao, ov);
    if (m.col) M.col.set(m.col, ov * 3); else M.col.fill(1, ov * 3, (ov + n) * 3);
    ov += n;
  }
  let oi = 0;
  for (const [material, list] of by) {
    const start = oi;
    for (const { m, g } of list) { const o = off.get(m); for (let i = g.start; i < g.start + g.count; i++) M.idx[oi++] = m.idx[i] + o; }
    M.groups.push({ material, start, count: oi - start });
  }
  M.vertexCount = nv; M.triangleCount = ni / 3; M.bounds = bounds(M.pos);
  return M;
}
