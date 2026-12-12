// structures.js — the camp's buildings as the logs and stones they are made of (CD, 2026-12-05: "we
// don't have any hand tools that could be used to easily convert logs into planks, so all the initial
// structures should look like they are built with logs of those various diameters and lengths").
// Each building is an ordered list of parts, footings first and thatch last; what it costs is counted
// off those parts, and the renderer draws exactly those parts as the work reaches them, so a site's
// bill of materials and its look cannot disagree. Every size is assumed. DOM-free.
//
// A site's frame: x to the camp's right, y up, z toward the island's interior (the open front faces
// -z, the sea). A log part is { k, x, y, z, yaw, tilt }: its centre, and its axis (cos tilt cos yaw,
// sin tilt, cos tilt sin yaw) in that frame. A stone part is { k, x, y, z, yaw } with y its foot. A
// thatch part is { roof: spec for zmh-materials' roofMesh, x, y, z (the ridge's top), fall } falling
// toward (cos fall, sin fall). Thatch is palm fronds gathered with the sticks and not counted.
// A lashing part is { k: 'rope', lash: [i, j], a, b, x, y, z, h }: one length of sennit (the stock's
// 'rope', about 5 m) binding parts i and j, which come before it (the CD, 2026-12-07: rope "to bind
// logs together when basic stacking/tension/pressure methods are not sufficient"); a and b are the two
// logs as segments { p0, p1, r } in the site's frame, (x, y, z) the joint (zmh-materials' lashPath) and
// h its height, where a builder lashes it (zmh-anim's lash, 1.0-1.7 m). Where rope goes is assumed,
// not decided: where a log rests on another with nothing to hold it but its weight and a lean - a
// lean-to's beam on its posts, and the heads of the drying rack's A-frames.
import { FT, MAX_FT, LOGS, PLANK, logLen, logR, STONES } from './materials.js';
import { lashPath } from './mat-rope.js';
import { showerInfo, postCabinPlan, structureParts, structureOptions, shutterParts } from './mat-structures.js';

const PI = Math.PI;

export function builder() {
  const parts = [];
  const api = {
    parts,
    // a log lying or leaning from a to b (its own length, centred between them)
    span(k, a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
      parts.push({ k, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, yaw: Math.atan2(dz, dx), tilt: Math.asin(dy / L) });
    },
    // a log lying level along x (yaw 0) or z (yaw pi/2), its centre at (x, y, z)
    lie(k, x, y, z, yaw = 0) { parts.push({ k, x, y, z, yaw, tilt: 0 }); },
    // a post standing on y0 (sunk `sink` into the ground below that)
    post(k, x, y0, z, sink = 0) { parts.push({ k, x, y: y0 + logLen(k) / 2 - sink, z, yaw: 0, tilt: PI / 2 }); },
    stone(k, x, y, z, yaw = 0) { parts.push({ k, x, y, z, yaw }); },
    roof(spec, x, y, z, fall) { parts.push({ roof: { material: 'palmthatch', ...spec }, x, y, z, fall }); },
    lash(i, j) {
      const a = segOf(parts[i]), b = segOf(parts[j]), c = lashPath({ a, b }).centre;
      parts.push({ k: 'rope', lash: [i, j], a, b, x: c[0], y: c[1], z: c[2], h: c[1] });
    },
  };
  return api;
}
// A log part as the segment it fills (its axis end to end, its radius), in the site's frame
function segOf(p) {
  const L = logLen(p.k) / 2, ax = [Math.cos(p.tilt) * Math.cos(p.yaw), Math.sin(p.tilt), Math.cos(p.tilt) * Math.sin(p.yaw)];
  return { p0: [p.x - ax[0] * L, p.y - ax[1] * L, p.z - ax[2] * L], p1: [p.x + ax[0] * L, p.y + ax[1] * L, p.z + ax[2] * L], r: logR(p.k) };
}
const r = logR;
const top = (k) => 2 * r(k);
const sL = STONES.sL.size[1], sM = STONES.sM.size[1], sS = STONES.sS.size[1];

// A lean-to's shape for the weather (comfort.js leantoOpenings), from the builder's own numbers below: its
// width, the height under the beam at its open front, and how far behind the front the rafters meet the ground
export function leantoShape(bays) {
  const w = bays * 8 * FT - 0.1, by = 5 * FT - 0.12 + r('M8'), ry = by + r('M8') + r('S8');
  return { w, under: by - r('M8'), run: Math.sqrt(logLen('S8') ** 2 - ry ** 2) };
}

// A lean-to `w` wide: front posts (M5, 1.4 m above ground), a beam on them, rafters falling to the
// ground behind (S8), purlins of sticks across them, palm thatch. Sleeps two per 8 ft bay.
function leanto(bays) {
  const B = builder(), w = bays * 8 * FT - 0.1, zf = -0.9, postTop = 5 * FT - 0.12;
  const posts = bays + 1;
  for (let i = 0; i < posts; i++) B.post('M5', -w / 2 + (w * i) / (posts - 1), 0, zf, 0.12);
  const by = postTop + r('M8');
  for (let i = 0; i < bays; i++) B.lie('M8', -w / 2 + (w / bays) * (i + 0.5), by, zf);
  // each post's top lashed to the beam over it (the middle post to the second beam)
  for (let i = 0; i < posts; i++) B.lash(i, posts + Math.min(i, bays - 1));
  // rafters: from just over the beam to the ground behind, each one S8 (2.44 m)
  const ry = by + r('M8') + r('S8'), run = Math.sqrt(logLen('S8') ** 2 - ry ** 2);
  const nr = bays * 3 + 1;
  for (let i = 0; i < nr; i++) { const x = -w / 2 + 0.08 + ((w - 0.16) * i) / (nr - 1); B.span('S8', [x, ry, zf - 0.05], [x, r('S8'), zf - 0.05 + run]); }
  // purlins: four rows of sticks laid across the rafters
  const pitch = Math.atan2(ry - r('S8'), run);
  for (let j = 1; j <= 4; j++) {
    const f = j / 5, y = ry - (ry - r('S8')) * f + r('S8') + r('K8'), z = zf - 0.05 + run * f;
    for (let i = 0; i < bays; i++) B.lie('K8', -w / 2 + (w / bays) * (i + 0.5), y, z);
  }
  const ridgeY = ry + r('S8') + 2 * r('K8'), eave = 0.25;
  for (const [from, to] of [[0.62, 1], [0.3, 0.66], [0, 0.34]]) B.roof({ length: Math.round((w + 0.3) * 20) / 20, run: Math.round((run + eave) * 20) / 20, pitch, thick: 0.12, from, to }, 0, ridgeY, zf - 0.05, PI / 2);
  return B.parts;
}

// The log seats round the fire: four large 4 ft logs on small stone cubes, two seats on each, the
// seat 0.41 m up (4 ft: a large log much longer is rare on these trees, whose large wood is a trunk's
// butt; measured). Small cubes, not large blocks: eight cubes are one quarried block, eight large
// blocks would be eight trips (measured: that delayed the camp enough to starve settlers on 4 seeds).
export const SEAT_R = 2.45;
export const SEAT_TOP = sS + top('L4');
function seats() {
  const B = builder();
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2 + PI / 4, cx = Math.cos(a) * SEAT_R, cz = Math.sin(a) * SEAT_R, tx = -Math.sin(a), tz = Math.cos(a);
    for (const s of [-0.38, 0.38]) B.stone('sS', cx + tx * s, 0, cz + tz * s, a);
    B.lie('L4', cx, sS + r('L4'), cz, a + PI / 2);
  }
  return B.parts;
}
// Where people sit round the fire, in the fire's frame: two places on each seat log, facing the fire
export const SEAT_SPOTS = (() => {
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2 + PI / 4, cx = Math.cos(a) * SEAT_R, cz = Math.sin(a) * SEAT_R, tx = -Math.sin(a), tz = Math.cos(a);
    for (const s of [-0.3, 0.3]) out.push({ x: cx + tx * s, z: cz + tz * s, yaw: Math.atan2(-cz, -cx) });
  }
  return out;
})();

function campfire() {
  const B = builder();
  for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; B.stone('sM', Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62, a); }
  // firewood in a cone: four split lengths and six sticks leaning in
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.3; B.span('S2', [Math.cos(a) * 0.32, r('S2'), Math.sin(a) * 0.32], [Math.cos(a) * 0.02, 0.42, Math.sin(a) * 0.02]); }
  for (let i = 0; i < 6; i++) { const a = i * PI / 3; B.span('K2', [Math.cos(a) * 0.3, r('K2'), Math.sin(a) * 0.3], [Math.cos(a) * 0.04, 0.5, Math.sin(a) * 0.04]); }
  return B.parts;
}

export const DECK_TOP = sL + top('M8') + top('S8');
function storage() {
  const B = builder();
  for (const x of [-1.0, 1.0]) for (const z of [-1.0, 0, 1.0]) B.stone('sL', x, 0, z);
  for (const x of [-1.0, 1.0]) B.lie('M8', x, sL + r('M8'), 0, PI / 2);
  for (let i = 0; i < 10; i++) B.lie('S8', 0, sL + top('M8') + r('S8'), -1.08 + i * 0.24);
  for (const x of [-1.1, 1.1]) B.post('S4', x, 0, 1.3, 0.2);
  B.lie('S8', 0, 4 * FT - 0.2 + r('S8'), 1.3);
  return B.parts;
}

function foodstore() {
  const B = builder(), c = 1.0;
  for (const x of [-c, c]) for (const z of [-c, c]) B.stone('sL', x, 0, z);
  for (const x of [-c, c]) for (const z of [-c, c]) B.post('M3', x, sL, z);
  const fy = sL + logLen('M3');
  for (const x of [-c, c]) B.lie('M8', x, fy + r('M8'), 0, PI / 2);
  const floor = fy + top('M8') + top('S8');
  for (let i = 0; i < 10; i++) B.lie('S8', 0, floor - r('S8'), -1.08 + i * 0.24);
  // wattle walls: stakes round the floor, two courses of sticks woven along each side
  const stake = [[-1.1, -1.1], [0, -1.1], [1.1, -1.1], [-1.1, 1.1], [0, 1.1], [1.1, 1.1], [-1.1, -0.37], [-1.1, 0.37], [1.1, -0.37], [1.1, 0.37], [-0.55, 1.1], [0.55, 1.1]];
  for (const [x, z] of stake) B.post('K4', x, floor, z);
  for (const y of [floor + 0.35, floor + 0.85]) {
    B.lie('K8', 0, y, 1.13); B.lie('K8', 0, y, -1.13);
    B.lie('K8', 1.13, y, 0, PI / 2); B.lie('K8', -1.13, y, 0, PI / 2);
  }
  const wallTop = floor + logLen('K4');
  for (const x of [-1.25, 1.25]) B.post('S6', x, floor, 0);
  const ridge = floor + logLen('S6') + r('S8');
  B.lie('S8', 0, ridge, 0);
  const run = 1.35, pitch = Math.atan2(ridge - wallTop + 0.05, run);
  for (const fall of [PI / 2, -PI / 2]) for (const [from, to] of [[0.5, 1], [0, 0.54]]) B.roof({ length: 2.8, run: Math.round((run + 0.2) * 20) / 20, pitch, thick: 0.12, from, to }, 0, ridge + r('S8'), 0, fall);
  return B.parts;
}

function latrine() {
  const B = builder();
  const stakes = [[-0.7, -0.4], [-0.7, 0.15], [-0.7, 0.7], [0.7, -0.4], [0.7, 0.15], [0.7, 0.7], [-0.35, 0.75], [0, 0.75], [0.35, 0.75], [-0.4, -0.75]];
  for (const [x, z] of stakes) B.post('K6', x, 0, z, 0.2);
  for (const z of [-0.2, 0.25]) B.lie('S4', 0, r('S4'), z);
  return B.parts;
}

export const BENCH_TOP = 0.82;     // zmh-anim tool use's bench top
function toolbench() {
  const B = builder(), cy = BENCH_TOP - r('M8');
  for (const x of [-0.95, 0.95]) for (const z of [-0.2, 0.2]) B.post('M2', x, cy - r('M8') - logLen('M2'), z);
  for (const z of [-0.2, 0, 0.2]) B.lie('M8', 0, cy, z);
  return B.parts;
}

function dryrack() {
  const B = builder();
  for (const x of [-1.1, 1.1]) { B.span('S6', [x, 0, -0.5], [x, 1.7, 0.05]); B.span('S6', [x, 0, 0.5], [x, 1.7, -0.05]); }
  B.lash(0, 1); B.lash(2, 3);   // each A-frame's head
  B.lie('S8', 0, 1.6, 0);
  for (const z of [-0.2, 0.2]) B.lie('K8', 0, 1.15, z);
  return B.parts;
}

// The three shower stalls at the camp by the pond (phase 3, item 8b-i; the CD, 2026-12-08: "three shower
// stalls that have a water reservoir above that is filled via bucket and a wooden hand lever can be used
// to turn off or on the water valve at the top, which when open, let water flow through a piece of wood
// with holes drilled in it"). Each stall is zmh-materials' shower (showerInfo: the deck's height, where
// the tub, its rose and lever and the ladder's rungs are) built of this camp's logs: four small 8 ft
// posts sunk in the ground, a floor of four medium slabs where the bather stands, wattle walls of 6 ft
// stakes and 4 ft sticks round three sides and half the front, two 4 ft beams notched into the posts, a deck
// of four 4 ft poles with a slot down the middle for the pipe, a ladder of two 8 ft rails and 2 ft rungs
// up the back, and the tub, coopered from two planks and a rope (zmh-materials' tubMesh, drawn by
// render.js). Three stalls side by side, SHOWER_GAP apart; the open front faces the sea like every
// building's (structures' frame), the ladders inland. Assumed, not decided: the wattle, the slab floor,
// the gap, the tub's two planks.
export const SHOWER = showerInfo();
export const SHOWER_GAP = 1.4;
export const SHOWER_STALLS = [-SHOWER_GAP, 0, SHOWER_GAP];
// the ladders stand showerInfo's ladder.off (zmh-anim's LADDER.off: toe room for a foot on a rung)
// behind the back posts' and beam's faces (inland): SHOWER_FACE_Z is that face, where zmh-anim's
// fill-tub puts its ladder's wall (TUB_LADDER's x0)
export const SHOWER_FACE_Z = SHOWER.d / 2 + Math.max(logR('S4'), logR('S8'));
export const SHOWER_LADDER_Z = SHOWER_FACE_Z + SHOWER.ladder.off;
function showers() {
  const B = builder(), I = SHOWER, h = I.w / 2, d = I.d / 2;
  const deckY = I.deck - r('S4'), beamY = deckY - r('S4') - r('S4'), postTop = beamY - r('S4');
  const LZ = SHOWER_LADDER_Z;
  // the posts, sunk so their tops meet the beams; then the floor slabs
  for (const cx of SHOWER_STALLS) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.post('S8', cx + sx * h, 0, sz * d, logLen('S8') - postTop);
  for (const cx of SHOWER_STALLS) for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.stone('sM', cx + ox * 0.115, 0, I.tub.z + oz * 0.115);
  // the wattle: two stakes in each wall (one in the half front), three courses of sticks woven through
  for (const cx of SHOWER_STALLS) {
    for (const s of [-1, 1]) for (const z of [-0.17, 0.17]) B.post('K6', cx + s * h, 0, z, 0.1);
    for (const x of [-0.17, 0.17]) B.post('K6', cx + x, 0, d, 0.1);
    B.post('K6', cx + 0.05, 0, -d, 0.1);
  }
  for (const cx of SHOWER_STALLS) [0.45, 0.95, 1.45].forEach((y, j) => {
    const off = (j % 2 ? 1 : -1) * 0.045;
    for (const s of [-1, 1]) B.lie('K4', cx + s * h + off * s, y, 0, PI / 2);
    B.lie('K4', cx, y, d - off);
    B.lie('K2', cx + 0.27, y, -d + off);
  });
  // the beams front and back, sat in notches cut in the posts' tops (not lashed: a joint 2 m up is out of a
  // builder's reach from the ground, zmh-anim's lash being 1.0-1.7 m); the deck poles across them
  for (const cx of SHOWER_STALLS) for (const z of [-d, d]) B.lie('S4', cx, beamY, z);
  for (const cx of SHOWER_STALLS) for (const x of [-0.37, -0.13, 0.13, 0.37]) B.lie('S4', cx + x, deckY, 0, PI / 2);
  // the ladders: rails sunk a little, rungs at zmh-anim's spacing (showerInfo's rungs)
  for (const cx of SHOWER_STALLS) {
    for (const s of [-1, 1]) B.post('S8', cx + s * I.ladder.w / 2, 0, LZ, 0.1);
    for (const y of I.ladder.rungs) B.lie('K2', cx, y, LZ);
  }
  // the tubs, coopered on the spot and set on the decks, last
  for (const cx of SHOWER_STALLS) B.parts.push({ vessel: 'tub', x: cx, y: I.deck, z: I.tub.z, yaw: 0, cost: { plank: 2, rope: 1 } });
  return B.parts;
}

// The cabin at the camp by the pond (phase 3, item 8c-i; the CD's answers, 2026-12-09: "Posts + log infill,
// 4 beds", since the camp's logs are 8 ft at most). zmh-materials' postcabin (postCabinPlan: a 10 x 16 ft
// piece-sur-piece cabin, its members in build order) built of this camp's logs: each log member is the log of
// its class (a medium log for the posts and walls, small for the rafters, sticks for the purlins) and the
// next whole foot up, centred on the member (its extra length goes into the posts' grooves: CABIN_FIT holds
// the members to 8 ft); a post is sunk by its extra, a king post goes down into what it stands on, and a
// gable half is the whole foot under its length, from the king post out (it must stay under the rafters).
// The bottom course rests on medium slabs; the thatch is palm fronds (not counted); a bed is zmh-materials'
// bed drawn whole (render.js) and costing what it is made of (CABIN_BED). Assumed, not decided: the classes.
export const CABIN = postCabinPlan();
const classOfR = (R) => (R >= 0.08 ? 'M' : R >= 0.04 ? 'S' : 'K');
// A bed's cost, from zmh-materials' bed itself: each board slat a plank of its own (a slat is longer than
// half a plank and wider than half of one, so one comes from each), each log of it the log of its class and
// the whole foot over it; its woven mat is palm fronds and not counted, as the thatch is not.
const costOfParts = (parts, what) => {
  const c = {};
  for (const p of parts) {
    const m = p.mesh;
    if (m.type === 'plank') { if (m.material) continue; if (m.length > PLANK.length || m.width > PLANK.width) throw new Error('a ' + what + ' board wider or longer than a plank'); c.plank = (c.plank || 0) + 1; continue; }
    if (m.type !== 'log') throw new Error('a ' + what + ' part of ' + m.type);
    const k = classOfR(m.radius) + Math.max(1, Math.min(MAX_FT, Math.ceil(m.length / FT - 1e-6)));
    c[k] = (c[k] || 0) + 1;
  }
  return Object.freeze(c);
};
export const CABIN_BED = costOfParts(structureParts('bed', { seed: 1 }), 'bed');
// The cabins at the shore (item 9a, W3c; the CD's answers, 2026-12-11: "Every shore cabin is the ventcabin"):
// zmh-materials' ventcabin, the same cabin with a window over each bed (its jambs: logs of the course's class),
// a ridge vent (its posts and ridge pole: logs) and a board shutter outside each window. A shutter is drawn by
// render.js at the angle it is at (zmh-materials' shutterMesh about its hinge: open, shut, or swinging under a
// settler's hand, zmh-anim's shutter-open) and costs what it is made of, as a bed does (VENT_SHUTTER: its boards
// a plank each, its battens and prop logs of their class). VENT.windows: where each window is, its side and sill.
export const VENT_OPTS = Object.freeze({ ...structureOptions('ventcabin') });
export const VENT = postCabinPlan(VENT_OPTS);
// the shore cabins' beds are numbered from here (sim.js cabinBed), past every bed by the pond, so a pond bed keeps its
// number in every save
export const SHORE_BED0 = 100;
// which bed is under each of its windows (VENT.windows' order: an index in VENT.beds), a bed's window reaching
// at least 0.3 m past each end of it
export const VENT_WIN_BED = VENT.windows.map((wn) => VENT.beds.findIndex((b) => Math.sign(b.x) === Math.sign(wn.x) && Math.abs(b.z - wn.z) < b.d / 2 - 0.3));
if (VENT_WIN_BED.some((j) => j < 0) || new Set(VENT_WIN_BED).size !== VENT.windows.length) throw new Error('a ventcabin window with no bed of its own under it');
export const VENT_SHUTTER = costOfParts(shutterParts({ ...VENT.members.find((m) => m.role === 'shutter') }), 'shutter');
function pondcabin(plan = CABIN) {
  const B = builder(), ft = (L, down) => Math.max(1, Math.min(MAX_FT, down ? Math.floor(L / FT + 1e-6) : Math.ceil(L / FT - 1e-6)));
  for (const m of plan.members) {
    if (m.role === 'stone') { B.stone('sM', m.at[0], 0, m.at[2]); continue; }
    if (m.role === 'thatch') { B.roof(m.spec, m.at[0], m.at[1], m.at[2], m.yaw === -Math.PI / 2 ? 0 : Math.PI); continue; }
    if (m.role === 'bed') { B.parts.push({ bed: true, x: m.at[0], y: 0, z: m.at[2], yaw: 0, cost: { ...CABIN_BED } }); continue; }
    // a window's shutter, in the order the cabin is built (after the thatch): which window, and where it hangs
    if (m.role === 'shutter') { B.parts.push({ shutter: plan.windows.findIndex((w) => w.side === m.side && Math.abs(w.z - m.hinge[2]) < 1e-9), x: m.hinge[0], y: m.hinge[1], z: m.hinge[2], yaw: 0, cost: { ...VENT_SHUTTER } }); continue; }
    const c = classOfR(m.r), down = m.role === 'gable', k = c + ft(m.len, down), L = logLen(k);
    if (m.role === 'post') { B.post(k, m.a[0], 0, m.a[2], L - m.len); continue; }
    // a king post goes down into the log it stands on (the lintel, the top course) no further than through
    // it less 5 mm, so none shows under the lintel in the doorway; the rest of its extra runs up into the apex
    if (m.role === 'king') { B.post(k, m.a[0], m.a[1] - Math.min(L - m.len, 2 * m.r - 0.005), m.a[2]); continue; }
    // the log along the member, from its start (a gable half from the king post out) or centred on it
    const u = [(m.b[0] - m.a[0]) / m.len, (m.b[1] - m.a[1]) / m.len, (m.b[2] - m.a[2]) / m.len];
    const o = down ? 0 : (m.len - L) / 2, a = [m.a[0] + u[0] * o, m.a[1] + u[1] * o, m.a[2] + u[2] * o];
    B.span(k, a, [a[0] + u[0] * L, a[1] + u[1] * L, a[2] + u[2] * L]);
  }
  return B.parts;
}

export const STRUCTURES = {
  campfire: campfire(), seats: seats(), leanto: leanto(2), leanto2: leanto(1), leanto3: leanto(1),
  // the camp by the pond's fire (phase 3, item 8a): the same ring of stones and cone of firewood
  pondfire: campfire(),
  // the camp by the pond's three shower stalls (phase 3, item 8b-i)
  showers: showers(),
  // the camp by the pond's cabin (phase 3, item 8c-i)
  pondcabin: pondcabin(),
  // the cabins at the shore (item 9a, W3b-3): the ventcabin since W3c
  shorecabin: pondcabin(VENT),
  storage: storage(), foodstore: foodstore(), latrine: latrine(), toolbench: toolbench(), dryrack: dryrack(),
  // the steps up the scarp: a tread a part, cut and set on the spot and drawn by render.js (steps.js)
  steps: [],
  // the pier: its parts are made for the beach it is built off (pier.js pierParts), kept in its site
  pier: [],
  // a path: its stretches and their stages are made for the way it runs (paths.js), kept in its site
  path: [],
};
// What a building costs: its parts counted by key
export function costOf(type) {
  const m = {};
  for (const p of STRUCTURES[type]) {
    if (p.k) m[p.k] = (m[p.k] || 0) + 1;
    if (p.cost) for (const k in p.cost) m[k] = (m[k] || 0) + p.cost[k];   // a part made on the spot (a tub)
  }
  return m;
}
