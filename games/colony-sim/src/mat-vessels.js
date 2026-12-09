/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/vessels.mjs at commit 0e8c777 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// vessels.mjs - things that hold water: a coopered bucket and cask, an iron pot, a wooden cup, and a
// still of a leaf over a pot that turns sea water into drinking water.
//
//   bucketMesh({ seed, bail: 'up' | 'down', made })   a coopered bucket of planks and rope, ~10 L:
//       staves round a plank base, two rope hoops, a rope bail through two taller staves (the ears);
//       `made` (0-1, default 1) draws it as a cooper raises it (BUCKET_MAKING)
//   caskMesh({ seed })                          a coopered water cask, ~50 L, iron-hooped, its head on
//   potMesh({ seed })                           a cast-iron cooking pot on three legs, ~5 L, iron bail
//   cupMesh({ seed })                           a turned wooden cup, ~0.3 L
//   stillMesh({ rim, reach, seed })             the still's frame: two sticks and a large leaf
//       angled over a pot whose rim is `rim` above the ground (the pot is the host's: potMesh), its
//       tip dripping into a cup `reach` from the pot's centre (the cup too: cupMesh)
//   tubMesh({ seed, open })                     a shower's reservoir: an open coopered tub (two buckets'
//       worth) on a deck, and under the deck its valve (a gate turned by a wooden lever, `open` 0-1)
//       and the rose drilled with holes; base on y = 0, the plumbing below it
//   tubValve(open)                              where the lever, its grip and the rose are, and how much
//       of the bung the gate uncovers (`flow`, 0-1)
//   litres(kind)                                what a vessel holds, from its own inside profile
//   waterLevel(kind, litres)                    where water that much stands in it: { y, r }, its
//       surface's height over the vessel's base and its radius there (a host draws its own surface)
//   stillFaults(info)                           what is wrong with a still (an empty list: nothing)
//
// Every mesh stands on y = 0, centred on the y axis (the still: the pot's centre at the origin and the
// cup out along +x). Each carries `info`: its kind, size and the points a host or a figure needs - the
// bail's grip, the rim, the mouth (where water goes in or out). Materials: 'sawn' (staves, base, cup),
// 'endgrain' (the staves' tops), 'rope' (the bucket's hoops and bail), 'iron' (the cask's hoops, the pot),
// 'bark' (the still's sticks), 'leaf' (the still's leaf).
//
// The still (the CD, 2026-12-08, for Colony Sim: "desalinate by boiling and collecting the steam as
// condensation. For example steam can rise up to hit a large leaf angled so it drips into a container
// for fresh water"): sea water boils in the pot, the steam condenses on the leaf's cool underside, and
// the drops run down its midrib, which is lower than its edges (a trough), to the tip, over the cup.
// The salt stays in the pot. What a leaf catches is not modelled here (that is the host's tuning).

import { MeshBuilder, placeMesh, mergeMeshes } from './mat-mesh.js';
import { MATERIALS } from './mat-textures.js';
import { ropeMesh, ROPE } from './mat-rope.js';
import { logMesh } from './mat-lumber.js';
import { hash32, rng } from './mat-rng.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

// The sizes (each assumed from the source named; a host reads them, never its own copies).
export const VESSELS = Object.freeze({
  bucket: Object.freeze({ h: 0.29, rBase: 0.122, rTop: 0.152, wall: 0.014, base: 0.03, staves: 14, hoops: Object.freeze([0.05, 0.24]), ear: 0.045, bail: 0.2,
    source: 'a 10-12 litre (2.5-3 gallon) coopered pail: 28-30 cm tall, flaring from about 24 to 30 cm across; staves about 1.5 cm thick (assumed from period cooper\'s pails)' }),
  cask: Object.freeze({ h: 0.56, rHead: 0.17, rBilge: 0.205, wall: 0.018, chime: 0.025, staves: 18, hoops: Object.freeze([0.04, 0.15, 0.41, 0.52]),
    source: 'a 12-13 US gallon (about 50 litre) water cask, the size a ship\'s boat carries ashore (assumed): 56 cm tall, 34 cm across the heads and 41 at the bilge' }),
  pot: Object.freeze({ h: 0.185, r: 0.122, rim: 0.108, wall: 0.006, leg: 0.03, bail: 0.16,
    source: 'a cast-iron camp pot of about 5 litres (Dutch oven / kettle sizes: 4-6 quarts), on three short legs, with a wire bail (assumed)' }),
  cup: Object.freeze({ h: 0.1, rBase: 0.034, rTop: 0.04, wall: 0.006, base: 0.012, source: 'a turned wooden cup of about a third of a litre (assumed)' }),
  still: Object.freeze({ rim: 0.32, reach: 0.72, over: 0.3, leafW: 0.34, trough: 0.025, drip: 0.07,
    source: 'assumed: the leaf 30 cm over the pot\'s rim, clear of the flame and in the steam; its tip 7 cm over the cup; a banana-sized leaf about a third of a metre wide' }),
  // A shower's reservoir (for Colony Sim, 2026-12-08): an open coopered tub that takes two full buckets,
  // standing on a deck `deck` thick over the bather. Under the deck, its valve: a wooden gate, a disc on a
  // pin beside the bung hole, which its lever turns through `turn` to bring the disc's own hole under the
  // bung (open) or away from it (shut); under the gate, a short bored pipe and the rose, a block drilled
  // through with `holes` holes by a brace and bit.
  tub: Object.freeze({ h: 0.32, rBase: 0.185, rTop: 0.2, wall: 0.016, base: 0.03, staves: 18, hoops: Object.freeze([0.06, 0.27]), bung: 0.022,
    deck: 0.04, gate: Object.freeze({ r: 0.1, th: 0.03, pivot: 0.07 }), lever: Object.freeze({ len: 0.32, r: 0.014, grip: 0.09, turn: Math.PI / 3 }),
    pipe: Object.freeze({ r: 0.022, drop: 0.055 }), rose: Object.freeze({ r: 0.07, th: 0.035, holes: 19, hole: 0.003, pitch: 0.022 }),
    source: 'assumed: a camp shower of 20-25 litres (a bucket shower bag holds about 20 L; a 4-5 minute shower at 5 L a minute), so two 12.7 L buckets fill it; a quarter-inch (6 mm) auger bit for the rose\'s holes; a gate valve because a lever turning a disc is all a wooden valve needs' }),
});

/* ------------------------------ helpers ------------------------------ */

// Flat quads round the y axis between profile points [r, y] (faceted, as staves and a cast pot read at
// a few metres), from angle a0 to a1 in `cols` columns. `side` +1: the outside (faces outward), -1:
// the inside. u runs round (tiles of the material's width), v up the profile.
function lathe(B, mat, prof, a0, a1, cols, side, uOff = 0, vOff = 0) {
  const [tu, tv] = MATERIALS[mat].size;
  let vAcc = 0; const vs = [0];
  for (let i = 1; i < prof.length; i++) vs.push(vAcc += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  for (let i = 0; i + 1 < prof.length; i++) for (let j = 0; j < cols; j++) {
    const aa = lerp(a0, a1, j / cols), ab = lerp(a0, a1, (j + 1) / cols), am = (aa + ab) / 2;
    const p = (k, a) => [prof[k][0] * Math.cos(a), prof[k][1], prof[k][0] * Math.sin(a)];
    const P = [p(i, aa), p(i, ab), p(i + 1, ab), p(i + 1, aa)];
    const uv = (k, a) => [uOff + (a * Math.max(0.01, (prof[k][0] + prof[k + (k + 1 < prof.length ? 1 : -1)][0]) / 2)) / tu, vOff + vs[k] / tv];
    const UV = [uv(i, aa), uv(i, ab), uv(i + 1, ab), uv(i + 1, aa)];
    // which way the face looks: out from (or in to) the axis, tipped by the profile's slope
    const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1;
    const nr = dy / l, ny = -dr / l;
    B.quad(mat, P, UV, undefined, null, [side * nr * Math.cos(am), side * ny, side * nr * Math.sin(am)]);
  }
}
// A flat ring (or disc, r0 = 0) at height y facing up (+1) or down (-1).
function ring(B, mat, y, r0, r1, a0, a1, cols, up, uOff = 0) {
  const [tu, tv] = MATERIALS[mat].size;
  for (let j = 0; j < cols; j++) {
    const aa = lerp(a0, a1, j / cols), ab = lerp(a0, a1, (j + 1) / cols);
    const P = [[r0 * Math.cos(aa), y, r0 * Math.sin(aa)], [r1 * Math.cos(aa), y, r1 * Math.sin(aa)], [r1 * Math.cos(ab), y, r1 * Math.sin(ab)], [r0 * Math.cos(ab), y, r0 * Math.sin(ab)]];
    if (r0 === 0) P[3] = [P[3][0] + 1e-5 * Math.cos(ab), y, P[3][2] + 1e-5 * Math.sin(ab)];
    const UV = P.map((q) => [uOff + q[0] / tu, q[2] / tv]);
    B.quad(mat, P, UV, undefined, null, [0, up, 0]);
  }
}
// A coopered body: `n` staves round a profile of outer radius R(y) from 0 to h, `wall` thick, each
// stave its own strip of board (its grain offset, so the joints read), its top end grain; `ears`: the
// staves at angles 0 and pi run `ear` higher (a bucket's bail goes through them).
function staves(B, o) {
  const { n, h, R, wall, seed, ears = 0, rows = 6, upTo = n } = o, R1 = rng(hash32(seed, 'staves'));
  for (let i = 0; i < n; i++) {
    if (i >= upTo) break;   // not yet raised (the staves go up in order, so each keeps its own grain)
    const a0 = (TAU * i) / n, a1 = (TAU * (i + 1)) / n, am = (a0 + a1) / 2;
    const ear = ears && (Math.abs(Math.sin(am)) < Math.sin(Math.PI / n) * 1.01) ? ears : 0;
    const top = h + ear;
    const outer = [], inner = [];
    for (let k = 0; k <= rows; k++) { const y = (top * k) / rows, r = R(Math.min(y, h)); outer.push([r, y]); inner.push([r - wall, y]); }
    const uo = R1.next() * 3, vo = R1.next() * 3;
    lathe(B, 'sawn', outer, a0, a1, 2, 1, uo, vo);
    lathe(B, 'sawn', inner, a0, a1, 2, -1, uo + 0.5, vo);
    ring(B, 'endgrain', top, R(Math.min(top, h)) - wall, R(Math.min(top, h)), a0, a1, 2, 1, R1.next());
    ring(B, 'endgrain', 0, R(0) - wall, R(0), a0, a1, 2, -1, R1.next());
  }
}
// The inside volume (litres) of a profile [r, y] (inner radius), by frusta.
function volume(prof) {
  let v = 0;
  for (let i = 0; i + 1 < prof.length; i++) { const [r0, y0] = prof[i], [r1, y1] = prof[i + 1]; v += (Math.PI * (y1 - y0) * (r0 * r0 + r0 * r1 + r1 * r1)) / 3; }
  return v * 1000;
}

/* ------------------------------ the vessels ------------------------------ */

const bucketR = (y) => lerp(VESSELS.bucket.rBase, VESSELS.bucket.rTop, y / VESSELS.bucket.h);
// a cask's bilge: the staves bow out to the widest at mid height (a parabola, the usual approximation)
const caskR = (y) => { const C = VESSELS.cask, k = (2 * y) / C.h - 1; return C.rBilge - (C.rBilge - C.rHead) * k * k; };
const ring3 = (r, y, n = 28) => Array.from({ length: n }, (_, i) => [r * Math.cos((TAU * i) / n), y, r * Math.sin((TAU * i) / n)]);

// How a cooper raises a bucket (bucketMesh's `made`, 0-1): the staves stood up one by one round the
// base to `staves` (each one once made reaches its share), the base set in the croze at `base`, the
// lower and upper hoops bound on at `hoops`, the bail knotted through the ears at `bail` (assumed: the
// order of the work, not its times).
export const BUCKET_MAKING = Object.freeze({ staves: 0.6, base: 0.7, hoops: Object.freeze([0.8, 0.9]), bail: 1 });
export function bucketMesh(o = {}) {
  const V = VESSELS.bucket, seed = o.seed ?? 1, bail = o.bail ?? 'up', made = Math.min(1, Math.max(0, o.made ?? 1)), K = BUCKET_MAKING;
  const up = Math.min(V.staves, Math.floor((made / K.staves) * V.staves + 1e-9));
  const B = new MeshBuilder();
  staves(B, { n: V.staves, h: V.h, R: bucketR, wall: V.wall, seed, ears: V.ear, upTo: up });
  // the base: a disc of plank set in the croze, its top V.base up
  if (made >= K.base) {
    ring(B, 'sawn', V.base, 0, bucketR(V.base) - V.wall + 0.002, 0, TAU, V.staves, 1, 0.3);
    ring(B, 'sawn', V.base - 0.018, 0, bucketR(V.base) - V.wall + 0.002, 0, TAU, V.staves, -1, 0.6);
  }
  const parts = up ? [B.build(['sawn', 'endgrain'])] : [];
  // the hoops: rope bound round the staves, lying on them
  V.hoops.forEach((y, i) => { if (made >= K.hoops[i]) parts.push(ropeMesh(ring3(bucketR(y) + ROPE.radius, y), { closed: true })); });
  const done = made >= K.bail;
  if (!done) {
    const M = parts.length ? mergeMeshes(parts) : null;
    if (M) M.info = { kind: 'bucket', made, staves: up, base: made >= K.base, hoops: K.hoops.filter((k) => made >= k).length, bail: null, litres: 0, h: V.h, rim: { y: V.h, r: V.rTop }, mouth: null, grip: null };
    return M;
  }
  // the bail: through the ears (+x and -x, just under their tops), up over the middle (or down on the rim)
  const ey = V.h + V.ear - 0.02, ex = bucketR(V.h) + 0.004, path = [];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI * (i / 16), x = -ex * Math.cos(a);
    path.push(bail === 'up' ? [x, ey + Math.sin(a) * V.bail, 0] : [x, ey + Math.sin(a) * 0.02, Math.sin(a) * (ex + 0.03)]);
  }
  parts.push(ropeMesh([[-ex - 0.012, ey, 0], ...path, [ex + 0.012, ey, 0]], { radius: ROPE.radius * 0.9 }));
  const M = mergeMeshes(parts);
  M.info = { kind: 'bucket', made: 1, staves: V.staves, base: true, hoops: V.hoops.length, litres: litres('bucket'), h: V.h, rim: { y: V.h, r: V.rTop }, mouth: [0, V.h, 0], grip: bail === 'up' ? [0, ey + V.bail, 0] : null, bail };
  return M;
}

export function caskMesh(o = {}) {
  const V = VESSELS.cask, seed = o.seed ?? 1;
  const B = new MeshBuilder();
  staves(B, { n: V.staves, h: V.h, R: caskR, wall: V.wall, seed, rows: 10 });
  // the two heads, set in the croze V.chime in from each end
  for (const [y, up] of [[V.h - V.chime, 1], [V.chime, -1]]) {
    ring(B, 'sawn', y, 0, caskR(y) - V.wall + 0.002, 0, TAU, V.staves, up, 0.2);
  }
  // the iron hoops: bands 3.5 cm wide standing 3 mm proud of the staves
  for (const y of V.hoops) {
    const prof = [-0.0175, -0.006, 0.006, 0.0175].map((d) => [caskR(y + d) + 0.003, y + d]);
    lathe(B, 'iron', prof, 0, TAU, V.staves, 1);
    ring(B, 'iron', y + 0.0175, caskR(y + 0.0175) - 0.001, caskR(y + 0.0175) + 0.003, 0, TAU, V.staves, 1);
    ring(B, 'iron', y - 0.0175, caskR(y - 0.0175) - 0.001, caskR(y - 0.0175) + 0.003, 0, TAU, V.staves, -1);
  }
  const M = B.build(['sawn', 'endgrain', 'iron']);
  M.info = { kind: 'cask', litres: litres('cask'), h: V.h, rim: { y: V.h, r: V.rHead }, mouth: [0, V.h - V.chime, 0] };
  return M;
}

const potOuter = () => { const V = VESSELS.pot; return [[0.001, V.leg], [V.r * 0.82, V.leg], [V.r, V.leg + 0.05], [V.r, V.leg + 0.1], [V.rim + 0.004, V.h - 0.01], [V.rim + 0.008, V.h]]; };
const potInner = () => { const V = VESSELS.pot; return [[0.001, V.leg + V.wall], [V.r * 0.82 - V.wall, V.leg + V.wall], [V.r - V.wall, V.leg + 0.05], [V.r - V.wall, V.leg + 0.1], [V.rim - V.wall + 0.004, V.h - 0.01], [V.rim, V.h]]; };
export function potMesh(o = {}) {
  const V = VESSELS.pot, seed = o.seed ?? 1, R1 = rng(hash32(seed, 'pot'));
  const B = new MeshBuilder(), u0 = R1.next();
  lathe(B, 'iron', potOuter(), 0, TAU, 20, 1, u0);
  lathe(B, 'iron', potInner(), 0, TAU, 20, -1, u0 + 0.4);
  ring(B, 'iron', V.h, V.rim, V.rim + 0.008, 0, TAU, 20, 1);
  // three stubby legs
  for (let i = 0; i < 3; i++) {
    const a = (TAU * i) / 3 + 0.3, cx = Math.cos(a) * V.r * 0.6, cz = Math.sin(a) * V.r * 0.6;
    const leg = new MeshBuilder();
    lathe(leg, 'iron', [[0.012, 0], [0.014, V.leg + 0.004]], 0, TAU, 6, 1);
    placeLegs(B, leg, cx, cz);
  }
  const body = B.build(['iron']);
  // the bail: an iron wire from two lugs under the rim, over the top
  const ey = V.h - 0.015, ex = V.rim + 0.012, path = [];
  for (let i = 0; i <= 14; i++) { const a = Math.PI * (i / 14); path.push([-ex * Math.cos(a), ey + Math.sin(a) * V.bail, 0]); }
  const M = mergeMeshes([body, ropeMesh(path, { radius: 0.004, material: 'iron', sides: 5 })]);
  M.info = { kind: 'pot', litres: litres('pot'), h: V.h, rim: { y: V.h, r: V.rim }, mouth: [0, V.h, 0], grip: [0, ey + V.bail, 0] };
  return M;
}
// copy a small builder's iron group into B at (cx, 0, cz)
function placeLegs(B, leg, cx, cz) {
  const src = leg.g.get('iron'), G = B.group('iron'), base = G.pos.length / 3;
  for (let i = 0; i < src.pos.length; i += 3) { G.pos.push(src.pos[i] + cx, src.pos[i + 1], src.pos[i + 2] + cz); }
  G.nrm.push(...src.nrm); G.tan.push(...src.tan); G.uv.push(...src.uv); G.ao.push(...src.ao); G.col.push(...src.col);
  for (const k of src.idx) G.idx.push(k + base);
}

/* ------------------------------ the shower's tub ------------------------------ */

const tubR = (y) => lerp(VESSELS.tub.rBase, VESSELS.tub.rTop, y / VESSELS.tub.h);
// A small dark disc facing `up` (+1 / -1) at height y: a hole seen end on (the rose's, the bung's).
function hole(B, mat, x, y, z, r, up) {
  const n = 6, dark = [0.08, 0.06, 0.05];
  for (let j = 0; j < n; j++) {
    const a0 = (TAU * j) / n, a1 = (TAU * (j + 1)) / n;
    const am = (a0 + a1) / 2, rm = r;   // a kite: a twelve-sided hole in six pieces
    const P = [[x, y, z], [x + r * Math.cos(a0), y, z + r * Math.sin(a0)], [x + rm * Math.cos(am), y, z + rm * Math.sin(am)], [x + r * Math.cos(a1), y, z + r * Math.sin(a1)]];
    B.quad(mat, P, P.map((q) => [q[0] / 0.1, q[2] / 0.1]), undefined, dark, [0, up, 0]);
  }
}
// A short round block from y0 down to y1 (y0 > y1), radius r, at (x, z): sawn round its side, end grain
// top and bottom (the gate, the rose). Returns nothing; adds to B.
function block(B, x, z, r, y0, y1, cols, u0) {
  const side = new MeshBuilder();
  lathe(side, 'sawn', [[r, y1], [r, y0]], 0, TAU, cols, 1, u0);
  ring(side, 'endgrain', y0, 0, r, 0, TAU, cols, 1, u0);
  ring(side, 'endgrain', y1, 0, r, 0, TAU, cols, -1, u0 + 0.5);
  for (const k of ['sawn', 'endgrain']) {
    const src = side.g.get(k), G = B.group(k), base = G.pos.length / 3;
    for (let i = 0; i < src.pos.length; i += 3) G.pos.push(src.pos[i] + x, src.pos[i + 1], src.pos[i + 2] + z);
    G.nrm.push(...src.nrm); G.tan.push(...src.tan); G.uv.push(...src.uv); G.ao.push(...src.ao); G.col.push(...src.col);
    for (const q of src.idx) G.idx.push(q + base);
  }
}
// Where the tub's valve and rose are, with the lever turned `open` of the way (0 shut, 1 open), in the
// tub's frame: its base on y = 0 (the deck's top), the rose under it. The lever points along +x when
// shut and swings toward -z (the front, where a bather faces it from) as it opens.
export function tubValve(open = 0) {
  const V = VESSELS.tub, o = Math.min(1, Math.max(0, open)), a = V.lever.turn * o;
  const yg = -V.deck - V.gate.th / 2, pivot = [V.gate.pivot, yg, 0], dir = [Math.cos(a), 0, -Math.sin(a)];
  const end = [pivot[0] + dir[0] * V.lever.len, yg, pivot[2] + dir[2] * V.lever.len];
  // the gate's own hole: on its pin's circle, under the bung (0, 0) when the lever is right over
  const ha = Math.PI - V.lever.turn + a, hc = [pivot[0] + V.gate.pivot * Math.cos(ha), pivot[2] - V.gate.pivot * Math.sin(ha)];
  const d = Math.hypot(hc[0], hc[1]), r = V.bung;
  // the share of the bung uncovered: two circles of radius r, d apart
  const flow = d >= 2 * r ? 0 : (2 * r * r * Math.acos(d / (2 * r)) - (d / 2) * Math.sqrt(4 * r * r - d * d)) / (Math.PI * r * r);
  const yr = -V.deck - V.gate.th - V.pipe.drop - V.rose.th;
  return { open: o, angle: a, pivot, dir, end, grip: [end[0], yg - V.lever.grip, end[2]], gateHole: hc, flow, rose: { x: 0, y: yr, z: 0, r: V.rose.r, holes: V.rose.holes } };
}
// The rose's holes: a hexagonal pattern `pitch` apart inside its face, as many as V.rose.holes
export function roseHoles() {
  const R = VESSELS.tub.rose, out = [[0, 0]];
  for (let ringN = 1; out.length < R.holes; ringN++) {
    for (let s = 0; s < 6 && out.length < R.holes; s++) for (let j = 0; j < ringN && out.length < R.holes; j++) {
      const a0 = (s * Math.PI) / 3, a1 = ((s + 1) * Math.PI) / 3, t = j / ringN;
      const p0 = [Math.cos(a0) * ringN, Math.sin(a0) * ringN], p1 = [Math.cos(a1) * ringN, Math.sin(a1) * ringN];
      out.push([lerp(p0[0], p1[0], t) * R.pitch, lerp(p0[1], p1[1], t) * R.pitch]);
    }
  }
  return out;
}
// The tub with its valve and rose (see VESSELS.tub): base on y = 0, the plumbing hanging below it, the
// lever `open` of the way (0-1).
export function tubMesh(o = {}) {
  const V = VESSELS.tub, seed = o.seed ?? 1, R1 = rng(hash32(seed, 'tub')), T = tubValve(o.open ?? 0);
  const B = new MeshBuilder();
  staves(B, { n: V.staves, h: V.h, R: tubR, wall: V.wall, seed });
  // the base, set in the croze, its bung hole through the middle
  const rb = tubR(V.base) - V.wall + 0.002;
  ring(B, 'sawn', V.base, V.bung, rb, 0, TAU, V.staves, 1, 0.3);
  ring(B, 'sawn', V.base - 0.018, V.bung, rb, 0, TAU, V.staves, -1, 0.6);
  lathe(B, 'endgrain', [[V.bung, V.base - 0.018], [V.bung, V.base]], 0, TAU, 8, -1);
  hole(B, 'endgrain', 0, V.base - 0.017, 0, V.bung, 1);
  // the gate on its pin under the deck, the pipe under the bung, the rose under that
  const yg0 = -V.deck, yg1 = yg0 - V.gate.th, u0 = R1.next();
  block(B, V.gate.pivot, 0, V.gate.r, yg0, yg1, 14, u0);
  block(B, 0, 0, V.pipe.r, yg1, yg1 - V.pipe.drop, 8, u0 + 0.3);
  const yr0 = yg1 - V.pipe.drop, yr1 = yr0 - V.rose.th;
  block(B, 0, 0, V.rose.r, yr0, yr1, 16, u0 + 0.6);
  for (const [hx, hz] of roseHoles()) hole(B, 'endgrain', hx, yr1 - 0.0006, hz, V.rose.hole, -1);
  const body = B.build(['sawn', 'endgrain']);
  const parts = [body];
  V.hoops.forEach((y) => parts.push(ropeMesh(ring3(tubR(y) + ROPE.radius, y, 32), { closed: true })));
  // the pin through the gate, and the lever: a stick from the pin out along T.dir, a short peg hanging
  // from its end for a hand
  const L = V.lever, pin = logMesh({ length: V.gate.th + 0.03, radius: 0.009, taper: 0, crook: 0, ends: 'sawn', seed: seed * 5 + 1 });
  parts.push(placeMesh(pin, { x: V.gate.pivot, y: T.pivot[1], z: 0, tilt: Math.PI / 2 }));
  const stick = logMesh({ length: L.len, radius: L.r, taper: 0.1, crook: 0.003, ends: 'sawn', seed: seed * 5 + 2 });
  parts.push(placeMesh(stick, { x: T.pivot[0] + (T.dir[0] * L.len) / 2, y: T.pivot[1], z: T.pivot[2] + (T.dir[2] * L.len) / 2, yaw: -T.angle }));
  const peg = logMesh({ length: L.grip + L.r, radius: L.r, taper: 0, crook: 0, ends: 'chopped', seed: seed * 5 + 3 });
  parts.push(placeMesh(peg, { x: T.end[0], y: T.pivot[1] - (L.grip - L.r) / 2, z: T.end[2], tilt: Math.PI / 2 }));
  const M = mergeMeshes(parts);
  M.info = { kind: 'tub', litres: litres('tub'), h: V.h, rim: { y: V.h, r: V.rTop }, mouth: [0, V.h, 0], deck: V.deck,
    valve: { open: T.open, flow: T.flow, pivot: T.pivot, end: T.end, grip: T.grip }, rose: T.rose };
  return M;
}

const cupOuter = () => { const V = VESSELS.cup; return [[0.001, 0], [V.rBase, 0], [V.rBase + 0.001, 0.02], [V.rTop, V.h]]; };
const cupInner = () => { const V = VESSELS.cup; return [[0.001, V.base], [V.rBase - V.wall, V.base], [V.rBase - V.wall + 0.001, V.base + 0.01], [V.rTop - V.wall, V.h]]; };
export function cupMesh(o = {}) {
  const V = VESSELS.cup, seed = o.seed ?? 1, R1 = rng(hash32(seed, 'cup'));
  const B = new MeshBuilder(), u0 = R1.next();
  lathe(B, 'sawn', cupOuter(), 0, TAU, 14, 1, u0);
  lathe(B, 'sawn', cupInner(), 0, TAU, 14, -1, u0 + 0.3);
  ring(B, 'endgrain', V.h, V.rTop - V.wall, V.rTop, 0, TAU, 14, 1, 0.5);
  const M = B.build(['sawn', 'endgrain']);
  M.info = { kind: 'cup', litres: litres('cup'), h: V.h, rim: { y: V.h, r: V.rTop }, mouth: [0, V.h, 0] };
  return M;
}

// A vessel's inside, [r, y] from its floor up to its rim (the inner radius).
function inside(kind) {
  if (kind === 'bucket') { const V = VESSELS.bucket; return [0, 1, 2, 3, 4].map((k) => { const y = lerp(V.base, V.h, k / 4); return [bucketR(y) - V.wall, y]; }); }
  if (kind === 'cask') { const V = VESSELS.cask; return Array.from({ length: 13 }, (_, k) => { const y = lerp(V.chime, V.h - V.chime, k / 12); return [caskR(y) - V.wall, y]; }); }
  if (kind === 'tub') { const V = VESSELS.tub; return [0, 1, 2, 3, 4].map((k) => { const y = lerp(V.base, V.h, k / 4); return [tubR(y) - V.wall, y]; }); }
  if (kind === 'pot') return potInner();
  if (kind === 'cup') return cupInner();
  throw new Error(`zmh-materials: no vessel '${kind}'`);
}
// What each vessel holds, from its own inside profile (to its rim; a host fills it a little short).
export function litres(kind) { return volume(inside(kind)); }
// Where `L` litres stand in a vessel upright on the ground: { y, r }, the surface's height over the
// vessel's base (y = 0 of its mesh) and its radius there; L at most what it holds (litres), 0 its floor.
export function waterLevel(kind, L) {
  const P = inside(kind), full = volume(P), want = Math.min(full, Math.max(0, L));
  const rAt = (y) => { for (let i = 0; i + 1 < P.length; i++) if (y <= P[i + 1][1] || i + 2 === P.length) return lerp(P[i][0], P[i + 1][0], (y - P[i][1]) / (P[i + 1][1] - P[i][1] || 1)); return P[0][0]; };
  const upTo = (y) => volume(P.filter((q) => q[1] < y).concat([[rAt(y), y]]));
  let lo = P[0][1], hi = P[P.length - 1][1];
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (upTo(m) < want) lo = m; else hi = m; }
  const y = want <= 0 ? P[0][1] : (lo + hi) / 2;
  return { y, r: rAt(y) };
}

/* ------------------------------ the still ------------------------------ */

// The still's frame round a pot whose rim is `rim` above the ground at the origin (on the host's
// hearth stones or a trivet): the leaf's stem end over the pot's far side, `over` above the rim, its
// blade running out along +x and down to its tip `drip` over the mouth of the vessel it drips into
// (`into`: 'cup', the default, 'bucket' or 'cask', standing on the ground), `reach` from the pot's
// centre. A stick holds it up near each end. The blade is a trough: its midrib `trough` lower than
// its edges, so the drops run down the middle to the tip.
// The rims and reaches it is made for: a pot on the embers (0.2) to one on a hearth of stones (0.45);
// the vessel just outside a fire ring's stones (0.6) to well out (0.9). The vessel's mouth may be at
// most `over` (STILL_FIT.mouth) above the pot's rim: higher, and a leaf that still sheds water to it
// would rise more than 60 cm over the pot, where the steam has gone (a cask, 56 cm, wants the pot's rim
// at 0.41 or more). Outside them it throws.
export const STILL_FIT = Object.freeze({ rim: Object.freeze([0.2, 0.45]), reach: Object.freeze([0.6, 0.9]), mouth: 0.15 });
const INTO = (kind) => {
  const V = VESSELS[kind];
  if (!V || !['cup', 'bucket', 'cask'].includes(kind)) throw new Error(`stillMesh: no still drips into a ${kind}`);
  return { kind, h: V.h, r: (kind === 'cask' ? V.rHead : V.rTop) - V.wall };
};
export function stillMesh(o = {}) {
  const S = VESSELS.still, rim = o.rim ?? S.rim, reach = o.reach ?? S.reach, seed = o.seed ?? 1, R1 = rng(hash32(seed, 'still'));
  for (const [k, v] of [['rim', rim], ['reach', reach]]) if (!(v >= STILL_FIT[k][0] - 1e-9 && v <= STILL_FIT[k][1] + 1e-9)) throw new Error(`stillMesh: no still is made for a ${k} of ${v} m (it is made for ${STILL_FIT[k].join('-')} m)`);
  const into = INTO(o.into ?? 'cup');
  if (into.h > rim + STILL_FIT.mouth + 1e-9) throw new Error(`stillMesh: no still is made for a ${into.kind} ${into.h} m tall under a pot's rim at ${rim} m (it is made for a mouth at most ${STILL_FIT.mouth} m over the rim)`);
  // the tip over the vessel's mouth; the stem end over the pot's far side, `over` above the rim, or higher
  // where a short reach would bring the midrib within 20 cm of the rim over the pot's near side, or where
  // the leaf would slope under 14 degrees down to a tall vessel's mouth
  const b = [reach, into.h + S.drip, 0], xa = -VESSELS.pot.rim * 0.9, r = VESSELS.pot.rim;
  const a = [xa, Math.max(rim + S.over, ((rim + 0.2) * (b[0] - xa) - b[1] * (r - xa)) / (b[0] - r), b[1] + Math.tan((14 * Math.PI) / 180) * (b[0] - xa)), 0];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), W = S.leafW;
  const B = new MeshBuilder();
  const ROWS = 10, COLS = 6;
  // the blade's point at (t along it 0-1, w across -1..1): its outline elliptic, pointed at the tip, the
  // trough's sides rising with w squared
  const at = (t, w) => {
    const half = (W / 2) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.98 + 0.02)), 0.75) * (t < 0.08 ? 0.35 + 8 * t : 1);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + S.trough * w * w, w * half];
  };
  const [tu, tv] = MATERIALS.leaf.size;
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
    const t0 = i / ROWS, t1 = (i + 1) / ROWS, w0 = -1 + (2 * j) / COLS, w1 = -1 + (2 * (j + 1)) / COLS;
    const P = [at(t0, w0), at(t0, w1), at(t1, w1), at(t1, w0)];
    const UV = [[(w0 + 1) / 2, (t0 * L) / tv], [(w1 + 1) / 2, (t0 * L) / tv], [(w1 + 1) / 2, (t1 * L) / tv], [(w0 + 1) / 2, (t1 * L) / tv]];
    B.quad('leaf', P, UV, undefined, null, [0, 1, 0]);                          // the top
    B.quad('leaf', P.map((p) => [p[0], p[1] - 0.002, p[2]]), UV, [0.8, 0.8, 0.8, 0.8], null, [0, -1, 0]);   // the underside, where the steam beads
  }
  const leaf = B.build(['leaf']);
  // two sticks under the midrib, at 15% and 75% along it, leaning a little out of the fire
  const stick = (t, k) => {
    // a stick from 10 cm in the ground up to just under the midrib, leaning `lean` out over its height
    const p = at(t, 0), h = p[1] - 0.012, lean = 0.08 * (k ? 1 : -1), tilt = Math.atan2(h, lean), len = h / Math.sin(tilt) + 0.1;
    const top = [p[0], h], mid = [top[0] - (len / 2) * Math.cos(tilt), top[1] - (len / 2) * Math.sin(tilt)];
    return placeMesh(logMesh({ length: len, radius: 0.016, taper: 0.2, crook: 0.006, ends: 'chopped', seed: seed * 7 + k }), { x: mid[0], y: mid[1], z: 0.012 * (k ? 1 : -1), yaw: 0, tilt });
  };
  void R1;
  const M = mergeMeshes([leaf, stick(0.15, 0), stick(0.75, 1)]);
  const slope = Math.atan2(a[1] - b[1], b[0] - a[0]);
  M.info = { kind: 'still', drip: b.slice(), stem: a.slice(), slope, length: L, width: W,
    into: { kind: into.kind, x: reach, z: 0, y: into.h, r: into.r }, pot: { x: 0, z: 0, rim, r: VESSELS.pot.rim },
    // the lowest of the midrib over the pot's mouth (where the steam rises)
    under: Math.min(...Array.from({ length: 41 }, (_, i) => at(i / 40, 0)).filter((p) => Math.abs(p[0]) <= VESSELS.pot.rim).map((p) => p[1])) };
  return M;
}

// What is wrong with a still, from its info: [] when the steam reaches the leaf and the leaf's drops
// reach the vessel under its tip. (The checks a test runs, and a host can run on its own placement.)
export function stillFaults(I) {
  const out = [], C = I.into, n = C.kind, dx = I.drip[0] - C.x, dz = I.drip[2] - C.z;
  if (Math.hypot(dx, dz) > C.r * 0.6) out.push(`the tip drips ${(Math.hypot(dx, dz) * 100).toFixed(1)} cm off the ${n}'s centre (its mouth is ${(C.r * 100).toFixed(1)} cm)`);
  const fall = I.drip[1] - C.y;
  if (!(fall > 0.01 && fall < 0.15)) out.push(`the tip is ${(fall * 100).toFixed(1)} cm over the ${n}'s rim (wants 1-15 cm)`);
  if (!(I.slope > (12 * Math.PI) / 180)) out.push(`the leaf slopes ${((I.slope * 180) / Math.PI).toFixed(1)} degrees (drops run at 12 or more)`);
  if (!(I.stem[0] < I.pot.x - I.pot.r * 0.5)) out.push('the leaf does not reach over the pot\'s far side, so the steam misses it');
  if (!(I.under - I.pot.rim > 0.15)) out.push(`the leaf is ${((I.under - I.pot.rim) * 100).toFixed(1)} cm over the pot's rim (in the flame; wants over 15)`);
  if (!(I.under - I.pot.rim < 0.6)) out.push(`the leaf is ${((I.under - I.pot.rim) * 100).toFixed(1)} cm over the pot's rim (the steam is gone by then; wants under 60)`);
  if (!(Math.hypot(C.x - I.pot.x, C.z - I.pot.z) > I.pot.r + C.r + 0.25)) out.push(`the ${n} sits in the fire`);
  return out;
}
