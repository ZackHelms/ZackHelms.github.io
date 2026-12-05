/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/bake.mjs at commit 1a4c070 (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// bake.mjs - render meshes into texture atlases with the software rasteriser: the clump sprites
// LOD2's cards wear, and the impostor atlas LOD3 is drawn from. Deterministic; no GPU.
//
// A baked cell is an orthographic view of some geometry. Each texel keeps its coverage (alpha), its
// colour, its normal (in a frame the caller picks: the tree's own for an impostor, the card's for a
// clump), its roughness, translucency and occlusion. Cells are packed into three RGBA textures:
//   albedo  rgb display-encoded colour, a coverage
//   normal  xyz the frame's normal (0..255 -> -1..1), a occlusion
//   mat     r roughness, g translucency, b occlusion, a 255
// Transparent texels take the colour of their nearest covered neighbour (dilation), so mipmaps and
// bilinear filtering never pull in black.

import { drawMesh, lookAt, makeTarget, mul, ortho } from './flora-raster.js';
import { cross, norm, sub, scale, add } from './flora-vec.js';

// One view. items: [{ mesh, materials }]; view: { center, dir (view direction, toward the scene),
// up, extent (half-size of the square in metres) }; frame: { t, b, n } unit vectors the normal is
// expressed in (default: world). Returns { size, alb (linear rgb + coverage), nrm, mat } floats.
export function bakeView(items, view, size, frame = null, ss = 3) {
  const S = size * ss, T = makeTarget(S, S);
  const d = norm(view.dir), E = view.extent;
  const eye = sub(view.center, scale(d, E * 4));
  const cam = { viewProj: mul(ortho(-E, E, -E, E, 0.01, E * 8), lookAt(eye, view.center, view.up ?? [0, 1, 0])), dir: d };
  items.forEach((it, k) => drawMesh(T, it.mesh, cam, it.materials, k));
  const n = size * size, alb = new Float32Array(n * 4), nrm = new Float32Array(n * 4), mat = new Float32Array(n * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let cov = 0, r = 0, g = 0, b = 0, nx = 0, ny = 0, nz = 0, ro = 0, tr = 0, oc = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const p = (y * ss + j) * S + x * ss + i;
      if (T.id[p] < 0) continue;
      cov++;
      r += T.alb[p * 4]; g += T.alb[p * 4 + 1]; b += T.alb[p * 4 + 2];
      nx += T.nrm[p * 3]; ny += T.nrm[p * 3 + 1]; nz += T.nrm[p * 3 + 2];
      ro += T.mat[p * 4]; tr += T.mat[p * 4 + 1]; oc += T.mat[p * 4 + 2];
    }
    const o = (y * size + x) * 4;
    if (!cov) continue;
    alb[o] = r / cov; alb[o + 1] = g / cov; alb[o + 2] = b / cov; alb[o + 3] = cov / (ss * ss);
    if (frame) { const w = [nx, ny, nz]; nx = dotv(w, frame.t); ny = dotv(w, frame.b); nz = dotv(w, frame.n); }
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm[o] = nx / l; nrm[o + 1] = ny / l; nrm[o + 2] = nz / l; nrm[o + 3] = oc / cov;
    mat[o] = ro / cov; mat[o + 1] = tr / cov; mat[o + 2] = oc / cov; mat[o + 3] = 1;
  }
  return { size, alb, nrm, mat };
}
const dotv = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Pack baked cells into a cols x rows atlas of three textures (see the header).
export function packAtlas(cells, cols) {
  const size = cells[0].size, rows = Math.ceil(cells.length / cols), w = size * cols, h = size * rows;
  const A = new Uint8Array(w * h * 4), N = new Uint8Array(w * h * 4), M = new Uint8Array(w * h * 4);
  const enc = (v) => Math.round(Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2) * 255);
  const u8 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  cells.forEach((c, k) => {
    const ox = (k % cols) * size, oy = Math.floor(k / cols) * size;
    const filled = dilate(c);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const s = (y * size + x) * 4, d = ((oy + y) * w + ox + x) * 4, f = filled[y * size + x];
      A[d] = enc(c.alb[f * 4]); A[d + 1] = enc(c.alb[f * 4 + 1]); A[d + 2] = enc(c.alb[f * 4 + 2]); A[d + 3] = u8(c.alb[s + 3]);
      N[d] = u8(c.nrm[f * 4] * 0.5 + 0.5); N[d + 1] = u8(c.nrm[f * 4 + 1] * 0.5 + 0.5); N[d + 2] = u8(c.nrm[f * 4 + 2] * 0.5 + 0.5); N[d + 3] = u8(c.nrm[f * 4 + 3]);
      M[d] = u8(c.mat[f * 4]); M[d + 1] = u8(c.mat[f * 4 + 1]); M[d + 2] = u8(c.mat[f * 4 + 2]); M[d + 3] = 255;
    }
  });
  const tex = (data) => ({ w, h, data, wrap: 'clamp' });
  return { cols, rows, cell: size, albedo: tex(A), normal: tex(N), mat: tex(M) };
}

// For every texel, the index of the nearest covered texel (itself when covered); a breadth-first
// flood out from the covered texels. A cell with nothing in it maps to itself.
function dilate(c) {
  const n = c.size * c.size, near = new Int32Array(n).fill(-1), q = new Int32Array(n);
  let h = 0, t = 0;
  for (let i = 0; i < n; i++) if (c.alb[i * 4 + 3] > 0) { near[i] = i; q[t++] = i; }
  while (h < t) {
    const i = q[h++], x = i % c.size, y = (i / c.size) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= c.size || Y >= c.size) continue;
      const j = Y * c.size + X;
      if (near[j] < 0) { near[j] = near[i]; q[t++] = j; }
    }
  }
  for (let i = 0; i < n; i++) if (near[i] < 0) near[i] = i;
  return near;
}

// The impostor's views: azimuths around the plant times elevations above the horizon. The view
// direction of cell k (toward the plant) and its up vector. A host picks the cell whose direction
// best matches its camera's (in the plant's own frame, after the instance's yaw) - impostorCell().
export function impostorViews(azimuths = 8, elevations = [8, 38, 68]) {
  const views = [];
  for (const el of elevations) for (let a = 0; a < azimuths; a++) {
    const az = (a / azimuths) * 2 * Math.PI, e = (el * Math.PI) / 180;
    // the camera sits at (cos az cos e, sin e, sin az cos e) from the plant and looks back at it
    const from = [Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)];
    const dir = scale(from, -1);
    const right = norm(cross(dir, [0, 1, 0])), up = cross(right, dir);
    views.push({ az, el: e, dir, up });
  }
  return { azimuths, elevations, views };
}

// The cells (and blend weights) for a camera at direction `from` (unit, plant to camera, in the
// plant's frame): the two azimuths either side at the nearest elevation.
export function impostorCell(layout, from) {
  const { azimuths, elevations } = layout;
  const el = (Math.asin(Math.max(-1, Math.min(1, from[1]))) * 180) / Math.PI;
  let ei = 0;
  for (let i = 1; i < elevations.length; i++) if (Math.abs(elevations[i] - el) < Math.abs(elevations[ei] - el)) ei = i;
  let az = Math.atan2(from[2], from[0]); if (az < 0) az += 2 * Math.PI;
  const f = (az / (2 * Math.PI)) * azimuths, a0 = Math.floor(f) % azimuths, a1 = (a0 + 1) % azimuths;
  return { cells: [ei * azimuths + a0, ei * azimuths + a1], weight: f - Math.floor(f) };
}

// Bake an impostor atlas of a plant mesh (LOD1 or LOD0): one cell per view, the normal kept in the
// plant's own frame. Returns { atlas, layout, center, extent } - the quad is 2 extent square,
// centred on center (plant-local), facing the camera.
export function bakeImpostor(mesh, materials, opts = {}) {
  const layout = impostorViews(opts.azimuths, opts.elevations);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], mesh.pos[i + k]); hi[k] = Math.max(hi[k], mesh.pos[i + k]); }
  const center = scale(add(lo, hi), 0.5);
  let extent = 0;
  for (let i = 0; i < mesh.pos.length; i += 3) extent = Math.max(extent, Math.hypot(mesh.pos[i] - center[0], mesh.pos[i + 1] - center[1], mesh.pos[i + 2] - center[2]));
  extent *= 1.01;
  const cells = layout.views.map((v) => bakeView([{ mesh, materials }], { center, dir: v.dir, up: v.up, extent }, opts.cell ?? 128, null, opts.ss ?? 2));
  return { atlas: packAtlas(cells, layout.azimuths), layout, center, extent };
}
