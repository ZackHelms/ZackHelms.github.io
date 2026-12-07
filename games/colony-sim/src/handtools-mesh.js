/*
 * VENDORED from zmhstudio plugins/zmh-3d/handtools/lib/mesh.mjs at commit c48771b (the zmh-3d hand-tool kit, skill zmh-3d:hand-tools).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import path differs from upstream (./mesh.mjs -> ./handtools-mesh.js). Copied by tools/vendor-handtools.mjs.
 */
// mesh.mjs - the small mesh builder the hand-tool models are made with: patches (quad grids
// with smooth normals inside and a hard edge at their borders), lofts (rings along a path),
// plates (a mid surface given a thickness, with walls) and flat caps. Deterministic, no imports.
// Meshes are { pos, nrm, mat, idx } plain arrays while being built.
// MIT License, Copyright (c) 2026 Zack Helms.

export const v3 = Object.freeze({
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  madd: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
});
const { add, sub, mul, madd, dot, cross, norm } = v3;

export const newMesh = () => ({ pos: [], nrm: [], mat: [], idx: [] });

// A grid of rows x cols points P(i, j) (cols wrap round when wrap is set) as triangles.
// Normals are area-weighted face normals averaged over the whole grid, so it is smooth inside;
// its border is a hard edge against any other patch. mat(i) is the material of the strip of
// quads between rows i and i + 1; a row between two strips of different material is emitted
// twice, so the colour changes on a line with no blur. inside(i, j) is a point inside the solid
// near point (i, j): the patch is wound so its normals face away from it.
export function patch(mesh, rows, cols, P, mat, inside, wrap = false) {
  const pts = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) pts.push(P(i, j));
  const qc = wrap ? cols : cols - 1, at = (i, j) => i * cols + (j % cols);
  // orientation: which way the quads face, against the inside points
  let side = 0;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < qc; j++) {
    const a = pts[at(i, j)], b = pts[at(i, j + 1)], c = pts[at(i + 1, j)];
    side += dot(cross(sub(c, a), sub(b, a)), sub(a, inside(i, j)));
  }
  const flip = side < 0;
  const nr = pts.map(() => [0, 0, 0]);
  const tri = (a, b, c) => {
    const n = cross(sub(pts[b], pts[a]), sub(pts[c], pts[a]));
    for (const k of [a, b, c]) { nr[k][0] += n[0]; nr[k][1] += n[1]; nr[k][2] += n[2]; }
  };
  const quads = [];
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < qc; j++) {
    const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), e = at(i + 1, j + 1);
    const t = flip ? [[a, b, c], [b, e, c]] : [[a, c, b], [b, c, e]];
    for (const [x, y, z] of t) tri(x, y, z);
    quads.push([i, t]);
  }
  // emit: one copy of each row per material strip that touches it
  const copies = new Map();
  const vert = (k, m) => {
    const key = k * 64 + m;
    if (copies.has(key)) return copies.get(key);
    const id = mesh.pos.length / 3, n = norm(nr[k]);
    mesh.pos.push(...pts[k]); mesh.nrm.push(...n); mesh.mat.push(m);
    copies.set(key, id);
    return id;
  };
  for (const [i, t] of quads) {
    const m = typeof mat === 'function' ? mat(i) : mat;
    for (const [x, y, z] of t) mesh.idx.push(vert(x, m), vert(y, m), vert(z, m));
  }
  return mesh;
}

// A superellipse ring point: angle th, half-sizes a (along X) and b (along Y), exponent e
// (2 an ellipse, larger a rounded rectangle).
export function sePoint(th, a, b, e = 2) {
  const c = Math.cos(th), s = Math.sin(th), k = 2 / e;
  return [a * Math.sign(c) * Math.pow(Math.abs(c), k), b * Math.sign(s) * Math.pow(Math.abs(s), k)];
}

// A loft: rings[i] = { c (centre), X, Y (unit axes of the ring's plane), a, b (half-sizes along
// them), e (superellipse exponent, default 2) } joined round by seg points each. A ring with
// a = b = 0 closes the end to a point; mat(i) as in patch. Smooth along its length; flat caps
// are separate (capRing).
export function loft(mesh, rings, seg, mat) {
  return patch(mesh, rings.length, seg, (i, j) => {
    const r = rings[i], [x, y] = sePoint((2 * Math.PI * j) / seg, r.a, r.b, r.e || 2);
    return add(add(r.c, mul(r.X, x)), mul(r.Y, y));
  }, mat, (i) => rings[i].c, true);
}

// A flat cap over ring r (as in loft), facing away from point inside.
export function capRing(mesh, r, seg, mat, inside) {
  return patch(mesh, 2, seg, (i, j) => {
    if (i === 1) return r.c;
    const [x, y] = sePoint((2 * Math.PI * j) / seg, r.a, r.b, r.e || 2);
    return add(add(r.c, mul(r.X, x)), mul(r.Y, y));
  }, mat, () => inside, true);
}

// A plate: a mid surface M(u, v) over the unit square, thickened by +-t(u, v) along the unit
// normal N(u, v). Its two faces are cut into bands at uCuts (each band its own patch, so a
// band edge is a crease, as a ground bevel is) and coloured by mat(u, v) at each band's middle;
// four walls close its border. nu x nv points over the whole square.
export function plate(mesh, { M, N, t, nu, nv, uCuts = [], mat, wallMat }) {
  const us = [0, ...uCuts, 1];
  const face = (sg) => (u, v) => madd(M(u, v), N(u, v), sg * t(u, v));
  for (let b = 0; b < us.length - 1; b++) {
    const u0 = us[b], u1 = us[b + 1], rows = Math.max(2, Math.round(((u1 - u0) * nu))) + 1;
    const m = mat((u0 + u1) / 2);
    for (const sg of [1, -1]) {
      const F = face(sg);
      patch(mesh, rows, nv, (i, j) => F(u0 + ((u1 - u0) * i) / (rows - 1), j / (nv - 1)), m,
        (i, j) => M(u0 + ((u1 - u0) * i) / (rows - 1), j / (nv - 1)));
    }
    // walls along v = 0 and v = 1 for this band
    for (const v of [0, 1]) {
      patch(mesh, rows, 2, (i, j) => face(j ? -1 : 1)(u0 + ((u1 - u0) * i) / (rows - 1), v), wallMat ? wallMat((u0 + u1) / 2, v) : m,
        (i) => M(u0 + ((u1 - u0) * i) / (rows - 1), v === 0 ? 0.08 : 0.92));
    }
  }
  // walls at u = 0 and u = 1
  for (const u of [0, 1]) {
    patch(mesh, nv, 2, (i, j) => face(j ? -1 : 1)(u, i / (nv - 1)), wallMat ? wallMat(u, 0.5) : mat(u === 0 ? 0 : 1),
      (i) => M(u === 0 ? 0.04 : 0.96, i / (nv - 1)));
  }
  return mesh;
}

// Rings along +y from a station table [[y, a, b], ...] (a along x, b along z), resampled at
// n rings with a cosine ease between stations; e the superellipse exponent; x(y) an optional
// sideways offset of the centre line (a curved handle).
export function stationRings(stations, n, e = 2, x = () => 0) {
  const y0 = stations[0][0], y1 = stations[stations.length - 1][0], out = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * i) / (n - 1);
    let k = 0;
    while (k < stations.length - 2 && y > stations[k + 1][0]) k++;
    const A = stations[k], B = stations[k + 1], w = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, (y - A[0]) / (B[0] - A[0]))))) / 2;
    out.push({ c: [x(y), y, 0], X: [1, 0, 0], Y: [0, 0, 1], a: A[1] + (B[1] - A[1]) * w, b: A[2] + (B[2] - A[2]) * w, e });
  }
  return out;
}

// A domed end for a ring list: extra rings past ring r (towards direction d, unit) closing to a
// point over height h on a quarter ellipse.
export function dome(r, d, h, steps = 4) {
  const out = [];
  for (let k = 1; k <= steps; k++) {
    const th = (Math.PI / 2) * (k / steps), s = Math.cos(th);
    out.push({ ...r, c: madd(r.c, d, h * Math.sin(th)), a: r.a * s, b: r.b * s });
  }
  return out;
}

// Rings along a path of points (a rod, a strap, a tine), each ring square to the path and framed by
// parallel transport so it does not twist; a and b half-sizes (numbers, or functions of the fraction
// along the path), e the superellipse exponent.
export function pathRings(pts, a, b = a, e = 2) {
  const n = pts.length, out = [], f = (v, k) => (typeof v === 'function' ? v(k) : v);
  let X = null;
  for (let i = 0; i < n; i++) {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (!X) X = norm(cross(Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], t));
    else X = norm(madd(X, t, -dot(X, t)));
    const k = n > 1 ? i / (n - 1) : 0;
    out.push({ c: pts[i], X, Y: cross(t, X), a: f(a, k), b: f(b, k), e });
  }
  return out;
}
// A path through corner points with each inner corner rounded (a quadratic curve from rr before the
// corner to rr after it, k points), straight runs sampled every `step` metres.
export function roundPath(pts, rr, k = 6, step = 0.02) {
  const out = [], seg = (a, b) => { const L = Math.hypot(...sub(b, a)), m = Math.max(1, Math.ceil(L / step)); for (let i = 0; i < m; i++) out.push(v3.lerp(a, b, i / m)); };
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const P = pts[i], din = norm(sub(P, pts[i - 1])), dout = norm(sub(pts[i + 1], P));
    const a = madd(P, din, -rr), b = madd(P, dout, rr);
    seg(from, a);
    for (let j = 0; j < k; j++) { const t = j / k, u = 1 - t; out.push(add(add(mul(a, u * u), mul(P, 2 * u * t)), mul(b, t * t))); }
    from = b;
  }
  seg(from, pts[pts.length - 1]);
  out.push(pts[pts.length - 1]);
  return out;
}

// The finished mesh as typed arrays.
export function packMesh(m) {
  return { pos: Float32Array.from(m.pos), nrm: Float32Array.from(m.nrm), mat: Uint8Array.from(m.mat), idx: Uint32Array.from(m.idx) };
}
