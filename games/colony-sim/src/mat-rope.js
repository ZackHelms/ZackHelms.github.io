/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/rope.mjs at commit dc03cd4 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// rope.mjs - rope, and the lashings that bind two logs where stacking alone would not hold them.
//
//   const m = lashMesh({ a: { p0, p1, r }, b: { p0, p1, r }, turns: 4, seed: 1 });   // in the logs' frame
//   const c = coilMesh({ radius: 0.13, turns: 7 });                                  // a coil of rope
//   const t = ropeMesh(path, { radius: 0.006, closed: true });                       // any path
//
// The rope is sennit: three plies of coconut-husk fibre twisted together, about 12 mm thick, the
// Pacific's cordage, made by rolling the fibre on the thigh and laid up by hand (Buck, Arts and Crafts
// of Hawaii, sennit; assumed thickness). Its material, 'rope', is mapped like everything in this kit:
// u around the rope and v along it, in tiles of one ply's lay, so the twist runs the same way on a
// short lashing and a long coil.
//
// A lashing (`lashPath`, `lashMesh`) is a diagonal lashing, the one that binds two poles at any angle
// and whether or not they touch (shear and square lashings are its special cases; Scouting's Pioneering
// manual): `turns` wraps round both poles along one diagonal, as many along the other, and two frapping
// turns round the bundle between the poles, drawn tight. Each wrap is the tightest loop round the two
// poles' cross-sections in its plane, so it lies on the wood wherever the poles are and however they
// cross. The poles are segments (p0 to p1, radius r) in whatever frame the host gives, and the mesh comes
// back in that frame: a post's top and the beam lying across it are lashed at the post's top, not where
// the post's axis, carried on, would meet the beam's.

import { MeshBuilder } from './mat-mesh.js';
import { hash32, rng } from './mat-rng.js';

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// The rope's sizes (assumed): sennit about 12 mm thick, three plies laid up about 3.5 cm to a turn.
export const ROPE = Object.freeze({ radius: 0.006, lay: 0.035, sides: 6 });

// A tube of rope along a path of points [x, y, z] (closed: back to the first). Rings carry a frame
// transported along the path (no twist from the frame itself), so the ply pattern follows the rope.
export function ropeMesh(path, o = {}) {
  const R = o.radius ?? ROPE.radius, sides = o.sides ?? ROPE.sides, closed = !!o.closed;
  const B = new MeshBuilder(), G = B.group(o.material ?? 'rope');
  const P = closed ? [...path, path[0]] : path, n = P.length;
  if (n < 2) return B.build();
  const T = P.map((_, i) => norm(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)])));
  if (closed) T[0] = T[n - 1] = norm(sub(P[1], P[n - 2]));
  // the first ring's normal: anything square to the first tangent, then transported
  let N = norm(cross(T[0], Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  // u once round the rope whatever its radius (the material's tile is one 12 mm rope round), v a
  // lay to the tile along it
  const tileV = ROPE.lay * (R / ROPE.radius);
  let v = 0;
  const rows = [], Ns = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      v += len(sub(P[i], P[i - 1])) / tileV;
      N = norm(sub(N, mul(T[i], dot(N, T[i]))));   // transport: drop the part along the new tangent
    }
    const Bn = cross(T[i], N), row = []; Ns.push(N);
    for (let j = 0; j <= sides; j++) {
      const a = (TAU * j) / sides, c = Math.cos(a), s = Math.sin(a);
      const nr = add(mul(N, c), mul(Bn, s));
      const tan = add(mul(N, -s), mul(Bn, c));     // around the rope: +u
      row.push(B.vert(G, add(P[i], mul(nr, R)), nr, tan, j / sides, v));
    }
    rows.push(row);
  }
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < sides; j++) {
    const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
    G.idx.push(a, c, d, a, b, c);   // wound outward (until 2026-12-08 a, d, c: every rope was inside out; found by the vessels' mesh check)
  }
  if (!closed && o.caps !== false) for (const [i, dir] of [[0, -1], [n - 1, 1]]) {
    // the end's disc: u along the ring's own N (its first point), v across, turned so N x T runs along +v
    const t = mul(T[i], dir), tn = Ns[i], vs = dir, c = B.vert(G, P[i], t, tn, 0, 0), base = [];
    for (let j = 0; j <= sides; j++) { const k = rows[i][j]; base.push(B.vert(G, [G.pos[k * 3], G.pos[k * 3 + 1], G.pos[k * 3 + 2]], t, tn, 0.3 * Math.cos(TAU * j / sides), vs * 0.3 * Math.sin(TAU * j / sides))); }
    for (let j = 0; j < sides; j++) dir > 0 ? G.idx.push(c, base[j], base[j + 1]) : G.idx.push(c, base[j + 1], base[j]);
  }
  return B.build();
}

// The closest points of two segments (p0-p1 and q0-q1): { s, t } along each (0..1), and the points.
export function closestPoints(p0, p1, q0, q1) {
  const d1 = sub(p1, p0), d2 = sub(q1, q0), r = sub(p0, q0);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
  let s = den > 1e-12 ? clamp((b * f - c * e) / den, 0, 1) : 0;
  let t = (b * s + f) / e;
  if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  return { s, t, pa: add(p0, mul(d1, s)), pb: add(q0, mul(d2, t)) };
}

// A pole's outline in a plane (through `o`, normal `d`), as 2-D points in the plane's axes (ex, ey):
// where its surface (inflated by `pad`) crosses the plane, the crossing kept to the pole's length (a
// plane past a pole's end meets its end face, which the outline then follows).
function outline(pole, o, d, ex, ey, pad, k = 24) {
  const ax = norm(sub(pole.p1, pole.p0)), L = len(sub(pole.p1, pole.p0)), R = pole.r + pad;
  const u = norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(ax, u);
  const den = dot(ax, d), pts = [];
  for (let i = 0; i < k; i++) {
    const a = (TAU * i) / k, off = add(mul(u, R * Math.cos(a)), mul(w, R * Math.sin(a)));
    // along the pole to the plane; a pole lying in the plane (den ~ 0) is cut at its nearest point
    let t = Math.abs(den) > 1e-6 ? dot(sub(o, add(pole.p0, off)), d) / den : dot(sub(o, pole.p0), ax);
    t = clamp(t, 0, L);
    const q = sub(add(add(pole.p0, mul(ax, t)), off), o);
    const qp = sub(q, mul(d, dot(q, d)));         // onto the plane (an end face's rim when clamped)
    pts.push([dot(qp, ex), dot(qp, ey)]);
  }
  return pts;
}

// The convex hull of 2-D points, counter-clockwise (monotone chain).
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// A closed 2-D loop resampled every `step` metres along its length (so a wrap's facets are even).
function resample(loop, step) {
  const n = loop.length, seg = [];
  let L = 0;
  for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(l); L += l; }
  const m = Math.max(8, Math.round(L / step)), out = [];
  let i = 0, acc = 0;
  for (let k = 0; k < m; k++) {
    const want = (L * k) / m;
    while (acc + seg[i] < want && i < n - 1) { acc += seg[i]; i++; }
    const f = seg[i] ? (want - acc) / seg[i] : 0, a = loop[i], b = loop[(i + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

// The paths of a diagonal lashing between poles a and b ({ p0, p1, r }): its wraps along each
// diagonal and its frapping turns, each a closed loop of points. Also where it is (the joint's centre)
// and the rope it takes in metres.
export function lashPath(o) {
  const a = o.a, b = o.b, turns = o.turns ?? 4, R = o.radius ?? ROPE.radius, gap = 2.15 * R;
  const cp = closestPoints(a.p0, a.p1, b.p0, b.p1);
  let da = norm(sub(a.p1, a.p0)), db = norm(sub(b.p1, b.p0));
  if (dot(da, db) < 0) db = mul(db, -1);
  // n: from a's axis to b's (or, where they meet, square to both)
  let nrm = sub(cp.pb, cp.pa);
  if (len(nrm) < 1e-6) nrm = cross(da, db);
  if (len(nrm) < 1e-6) nrm = cross(da, Math.abs(da[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  nrm = norm(nrm);
  const c = mul(add(cp.pa, cp.pb), 0.5), paths = [];
  const rng1 = rng(hash32(o.seed ?? 1, 'lash'));
  let rope = 0;
  const loopLen = (L) => { let s = 0; for (let i = 0; i < L.length; i++) s += len(sub(L[(i + 1) % L.length], L[i])); return s; };
  // the wraps: in planes square to each diagonal, stepped along it a rope's width apart
  const diag = [norm(add(da, db)), norm(sub(da, db))];
  if (len(sub(da, db)) < 1e-3) diag[1] = norm(cross(nrm, da));   // parallel poles: one way round only
  for (const d of diag) {
    const ex = norm(sub(nrm, mul(d, dot(nrm, d)))), ey = cross(d, ex);
    for (let k = 0; k < turns; k++) {
      const s = (k - (turns - 1) / 2) * gap, o2 = add(c, mul(d, s));
      const pts = hull([...outline(a, o2, d, ex, ey, R), ...outline(b, o2, d, ex, ey, R)]);
      const loop = resample(pts, 0.012).map(([x, y]) => add(o2, add(mul(ex, x), mul(ey, y))));
      // each wrap pressed a hair onto the last so the bundle reads as one lashing, not rings
      const j = rng1.range(-0.15, 0.15) * R;
      paths.push(loop.map((p) => add(p, mul(d, j))));
      rope += loopLen(loop);
    }
  }
  // frapping: two turns round the wraps between the poles, square to the line between them, pulled
  // in to the middle (only where the poles stand apart: poles that touch leave no gap to take them)
  const sep = len(sub(cp.pb, cp.pa)), room = sep - a.r - b.r;
  if (room > 1.5 * R) {
    const mid = add(cp.pa, mul(nrm, a.r + Math.max(room, 0) / 2)), ex = norm(add(da, db)), ey = cross(nrm, ex);
    const span = (turns * gap) / 2 + 2 * R;
    for (let k = 0; k < 2; k++) {
      const o2 = add(mid, mul(nrm, (k - 0.5) * gap)), pts = [];
      for (let i = 0; i < 24; i++) { const t = (TAU * i) / 24; pts.push([Math.cos(t) * span, Math.sin(t) * span]); }
      const loop = pts.map(([x, y]) => add(o2, add(mul(ex, x * 0.92), mul(ey, y * 0.92))));
      paths.push(loop);
      rope += loopLen(loop);
    }
  }
  return { paths, centre: c, rope, normal: nrm };
}

// A diagonal lashing as one mesh (material 'rope'), in the poles' frame.
export function lashMesh(o) {
  const { paths } = lashPath(o), B = new MeshBuilder(), G = B.group('rope');
  for (const p of paths) {
    const m = ropeMesh(p, { closed: true, radius: o.radius });
    const base = G.pos.length / 3;
    G.pos.push(...m.pos); G.nrm.push(...m.nrm); G.tan.push(...m.tan); G.uv.push(...m.uv); G.ao.push(...m.ao); G.col.push(...m.col);
    for (const i of m.idx) G.idx.push(i + base);
  }
  return B.build();
}

// A coil of rope lying on the ground: `turns` loops, `radius` across, stacked in two layers, with the
// end tucked through; origin at its centre on the ground, +y up. `length` reports the rope in it.
export function coilMesh(o = {}) {
  const Rc = o.radius ?? 0.13, turns = o.turns ?? 7, R = o.rope ?? ROPE.radius, seed = o.seed ?? 1;
  const r1 = rng(hash32(seed, 'coil')), path = [];
  const per = 28, layers = 2, inLayer = Math.ceil(turns / layers);
  for (let k = 0; k <= turns * per; k++) {
    const t = k / per, layer = Math.min(layers - 1, Math.floor(t / inLayer)), a = TAU * t;
    const rr = Rc - (t % inLayer) * 2.05 * R + 0.003 * Math.sin(a * 3 + seed);   // each turn inside the last
    path.push([Math.cos(a) * rr, R + layer * 1.9 * R + 0.002 * r1.range(-1, 1), Math.sin(a) * rr]);
  }
  // the tail: out across the coil
  const e = path[path.length - 1];
  path.push([e[0] * 0.5, e[1] + R, e[2] * 0.5], [-e[0] * 0.2, R, -e[2] * 0.2 + 0.03]);
  const m = ropeMesh(path, { radius: R });
  let L = 0; for (let i = 1; i < path.length; i++) L += len(sub(path[i], path[i - 1]));
  m.length = L;
  return m;
}
