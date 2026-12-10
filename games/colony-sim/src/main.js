// main.js — boot, the frame loop, camera input, follow, save/load.
import { createSim, step, applyInput, snapshot, restore, TICK, clockOf, pathOf, updatePiers } from './sim.js';
import { makeTask } from './brain.js';
import { BOAT, SEATS, ROWER_SEAT, CRATE, boatPose, rowing, seatFrame, oarGrips, toWorld, swell } from './boat.js';
import { ROW } from './anim-moves.js';
import { ROWER } from './data.js';
import { heightAt, COVER } from './island-terrain.js';
import { makeRig, updateRig, rigCapsules, viewOf } from './rig.js';
import { makeRenderer } from './render.js';
import { skinOf, buildNextSkin } from './bodies.js';
import { makeUI, SPEEDS } from './ui.js';
import { makeAudio } from './audio.js';
import { treeLimbs } from './trees.js';
import { scarpStairs } from './steps.js';
import { STRUCTURES } from './structures.js';
import { pierPlan, partsOf } from './pier.js';
import { pathPlan, pathCost, pathHours, pathJobs, ST, DONE, STAGES } from './paths.js';
import { patchesOf, PATCH } from './patches.js';

const SAVE = 'colonySim.v1';
const canvas = document.getElementById('view');
const G = { sim: null, R: null, rigs: [], views: [], prev: [], colors: [], skinsPending: true, frames: 0, capsules: false, speedIdx: 1, selected: null, following: false, acc: 0, overlay: false, lastSave: 0, loadedAt: 0, shownP1: false, nightSkip: false };
const audio = makeAudio();

function boot(sim) {
  G.sim = sim; G.loadedAt = sim.t; G.shownP1 = !!sim.phase1;
  if (!G.R) {
    try { G.R = makeRenderer(canvas, sim.isl, sim.place); } catch (e) { console.error(e); G.R = null; }
    if (!G.R) { document.getElementById('overlay-card').innerHTML = '<h1>Colony Sim</h1><p>This page needs WebGL2, which this browser does not offer.</p>'; document.getElementById('overlay').classList.remove('hidden'); return false; }
  } else G.R = makeRenderer(canvas, sim.isl, sim.place);
  G.prev = sim.settlers.map((s) => ({ x: s.x, z: s.z }));
  G.views = sim.settlers.map((s, i) => viewOf(s, G.prev[i] || s, 1, 1, sim));
  G.rigs = sim.settlers.map((s, i) => makeRig(G.views[i], sim.isl));
  G.colors = sim.settlers.map((s) => G.R.colorsFor(s.look));
  G.skinsPending = true;
  G.R.cam.tx = sim.isl.camp.x; G.R.cam.tz = sim.isl.camp.z; G.R.cam.ty = heightAt(sim.isl, sim.isl.camp.x, sim.isl.camp.z);
  G.R.cam.dist = 70; G.R.cam.pitch = 0.6;
  // a boat coming in: look at the landing it is making for
  if (sim.boat) { const b = pathOf(sim).beached; G.R.cam.tx = b.x; G.R.cam.tz = b.z; G.R.cam.ty = 0; G.R.cam.dist = 55; }
  G.rower = null; G.prevBoat = boatNow(sim);
  G.acc = 0; G.selected = null; G.following = false; G.lastSave = sim.t;
  return true;
}
function save() {
  try { localStorage.setItem(SAVE, JSON.stringify({ v: 1, snap: snapshot(G.sim) })); } catch (e) { /* storage full: keep playing */ }
}
function load() {
  const raw = localStorage.getItem(SAVE); if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (!o || o.v !== 1 || !o.snap || typeof o.snap.seed !== 'number') throw new Error('unknown save');
    const probe = restore(JSON.parse(JSON.stringify(o.snap)));   // one step on a copy: a save that cannot run is not loaded
    step(probe);
    return restore(o.snap);
  } catch (e) { localStorage.setItem('colonySim.bad', raw); localStorage.removeItem(SAVE); return null; }
}

const api = {
  sim: () => G.sim, selected: () => G.selected, speedIdx: () => G.speedIdx, nightSkip: () => G.nightSkip, loadedAt: () => G.loadedAt,
  setSpeed(i) { G.speedIdx = i; audio.init(); },
  follow(id) {
    G.selected = id; G.following = id != null;
    if (id != null) { const r = G.rigs[id], p = r.J[0]; G.R.flyTo(p.x, p.y, p.z, Math.min(G.R.cam.dist, 9)); }
  },
  input(rec) { const out = applyInput(G.sim, rec); ui.parts = {}; return out; },
  overlayOpen(v) { G.overlay = v; },
  newGame(seed) { localStorage.removeItem(SAVE); boot(createSim(seed)); ui.refreshAll(); save(); },
  graphics: () => (G.R ? G.R.graphics() : { choice: 'medium', level: 'none', url: null, preset: null, dpr: 1 }), setGraphics(v) { if (G.R) G.R.setGraphics(v); },
  perf: () => PERF.on, setPerf(v) { PERF.on = !!v; try { localStorage.setItem('colonySim.perf', PERF.on ? '1' : '0'); } catch (e) { /* no storage */ } perfEl.hidden = !PERF.on; },
};

/* ------------------------- performance readout ------------------------- */
// Settings > Show performance: frames a second and frame time over the last half second, and what
// the last frame drew. In magenta (the CD's call), over the scene, never in the way of a tap.
const PERF = { on: false, n: 0, t: 0, worst: 0, fps: 0, ms: 0, max: 0 };
try { PERF.on = localStorage.getItem('colonySim.perf') === '1'; } catch (e) { /* no storage */ }
const perfEl = document.createElement('div');
perfEl.id = 'perf'; perfEl.hidden = !PERF.on;
document.body.appendChild(perfEl);
// where the wind blows FROM, on the island's compass: x is east and z south (the sky's frame)
const compass = (x, z) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(((Math.atan2(x, -z) * 180 / Math.PI + 360) % 360) / 22.5) % 16];
function perfTick(rawDt, out) {
  if (!PERF.on) return;
  PERF.n++; PERF.t += rawDt; PERF.worst = Math.max(PERF.worst, rawDt);
  if (PERF.t < 0.5) return;
  PERF.fps = PERF.n / PERF.t; PERF.ms = PERF.t / PERF.n * 1000; PERF.max = PERF.worst * 1000;
  PERF.n = 0; PERF.t = 0; PERF.worst = 0;
  const f = out.flora || {}, L = f.instances || [0, 0, 0, 0], M = (v) => (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : String(Math.round(v)));
  const dpr = G.R.graphics().dpr;
  perfEl.textContent = `${PERF.fps.toFixed(0)} fps · ${PERF.ms.toFixed(1)} ms (worst ${PERF.max.toFixed(0)})\n` +
    `plants ${M(f.triangles || 0)} tris · LOD ${L.join('/')} · grass ${M(f.grassBlades || 0)}\n` +
    `graphics ${G.R.graphics().level} · ${canvas.width}x${canvas.height} @${dpr}x` +
    (out.wind ? `\nwind ${out.wind.strength.toFixed(2)} from ${compass(-out.wind.dir[0], -out.wind.dir[1])}` : '');
}
let ui = null;

/* ------------------------------ input ------------------------------ */
let drag = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => { audio.init(); drag = { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey, moved: 0 }; canvas.classList.add('drag'); });
window.addEventListener('mousemove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.b === 2 || drag.shift) { G.R.pan(dx, dy); G.following = false; } else G.R.orbit(dx, dy);
});
window.addEventListener('mouseup', (e) => {
  canvas.classList.remove('drag');
  if (drag && drag.moved < 5 && drag.b === 0) clickAt(e.clientX, e.clientY);
  drag = null;
});
canvas.addEventListener('wheel', (e) => { e.preventDefault(); G.R.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
function clickAt(x, y) {
  const r = canvas.getBoundingClientRect(); x -= r.left; y -= r.top;
  let best = null, bd = 46;
  G.rigs.forEach((rig, i) => {
    for (const j of [0, 2, 4]) { const p = G.R.project(rig.J[j].x, rig.J[j].y, rig.J[j].z); if (!p) continue; const d = Math.hypot(p.sx - x, p.sy - y); if (d < bd) { bd = d; best = i; } }
  });
  if (best != null) api.follow(best); else { G.selected = null; G.following = false; }
}
// touch: one finger orbits, two pan and pinch (phones still work, PC is the target)
let touch = null;
canvas.addEventListener('touchstart', (e) => { e.preventDefault(); audio.init(); touch = tsnap(e); touch.moved = 0; touch.t0 = performance.now(); }, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault(); if (!touch) return; const n = tsnap(e);
  if (n.n === 1 && touch.n === 1) { G.R.orbit(n.x - touch.x, n.y - touch.y); touch.moved += Math.abs(n.x - touch.x) + Math.abs(n.y - touch.y); }
  if (n.n === 2 && touch.n === 2) { G.R.pan(n.x - touch.x, n.y - touch.y); G.R.zoom(touch.d / n.d); touch.moved += 99; G.following = false; }
  Object.assign(touch, n);
}, { passive: false });
canvas.addEventListener('touchend', (e) => { e.preventDefault(); if (touch && touch.moved < 8 && e.touches.length === 0 && performance.now() - touch.t0 < 400) clickAt(touch.x, touch.y); touch = e.touches.length ? Object.assign(tsnap(e), { moved: 99 }) : null; }, { passive: false });
function tsnap(e) { const t = e.touches, n = t.length; if (!n) return { n: 0, x: 0, y: 0, d: 1 }; let x = 0, y = 0; for (const p of t) { x += p.clientX; y += p.clientY; } return { n, x: x / n, y: y / n, d: n > 1 ? Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 : 1 }; }
const keys = new Set();
window.addEventListener('keydown', (e) => {
  const a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA')) return;
  if (e.code === 'Space') { e.preventDefault(); G.speedIdx = G.speedIdx ? 0 : (G.lastSpeed || 1); if (G.speedIdx) G.lastSpeed = G.speedIdx; }
  if (/^Digit[1-5]$/.test(e.code)) G.speedIdx = +e.code.slice(5) - 1;
  keys.add(e.code); audio.init();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
document.getElementById('mute-btn').addEventListener('click', (e) => { audio.init(); audio.setMuted(!audio.muted); e.currentTarget.textContent = audio.muted ? '🔇' : '🔊'; });
document.getElementById('mute-btn').textContent = audio.muted ? '🔇' : '🔊';

/* ------------------------------ the rowboat ------------------------------ */
// The boat as the last tick left it ({ x, z, yaw, row }), so a frame can draw it between ticks.
function boatNow(sim) { if (!sim.boat) return null; const P = boatPose(sim.boat, pathOf(sim)); return { ...P, row: sim.boat.row, beached: pathOf(sim).beached }; }
// The boat as drawn this frame: between the last two ticks (a), riding the water's swell away from
// the beach (time t, the water shader's); the rower at the oars (zmh-anim's row on the distance
// rowed) or resting with the oars shipped while it is beached; the passengers on their seats.
function boatScene(sim, a, t, mult, dt) {
  const B = sim.boat; if (!B) { G.rower = null; return null; }
  const n = boatNow(sim), p = G.prevBoat || n;
  let dy = n.yaw - p.yaw; dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
  const P = { x: p.x + (n.x - p.x) * a, z: p.z + (n.z - p.z) * a, yaw: p.yaw + dy * a }, row = p.row + (n.row - p.row) * a;
  const y0 = swell(P.x, P.z, t) * Math.min(1, Math.hypot(P.x - n.beached.x, P.z - n.beached.z) / 3);
  const pull = rowing(B), f = seatFrame(P, ROWER_SEAT, y0);
  const rv = { x: f.o[0], z: f.o[2], yaw: f.yaw, speed: 0, mult, act: 'idle', look: ROWER.look, carry: null, face: null, bare: false, anchor: null, seat: null, pass: null,
    boat: { move: pull ? 'row' : 'sit-boat', o: f.o, yaw: f.yaw, t: pull ? (row / BOAT.stroke) * ROW.rate : null } };
  if (!G.rower) { G.rower = makeRig(rv, sim.isl); G.rowerColors = G.R.colorsFor(ROWER.look); G.skinsPending = true; }
  updateRig(G.rower, rv, dt, sim.isl);
  const seats = {};
  for (const id of B.aboard) { const s = sim.settlers.find((x) => x.id === id); if (s.aboard.m == null) seats[sim.settlers.indexOf(s)] = { move: 'sit-boat', ...seatFrame(P, SEATS[s.aboard.seat], y0) }; }
  const crate = B.cargo.crate && !B.cargo.ashore ? toWorld(P, CRATE.x, CRATE.y - CRATE.half[1], 0, y0) : null;
  return { P: { ...P, y0 }, oars: oarGrips(P, pull ? row / BOAT.stroke : null, 1, y0), crate, crateYaw: P.yaw, seats, rowerView: rv };
}

/* ------------------------------ the loop ------------------------------ */
let last = null, uiT = 0, chopT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!G.sim || !G.R) return;
  const rawDt = last == null ? 0 : Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.1, rawDt); last = now;
  const sim = G.sim;
  // keyboard camera
  const kp = 300 * dt;
  if (keys.has('KeyW') || keys.has('ArrowUp')) { G.R.pan(0, kp); G.following = false; }
  if (keys.has('KeyS') || keys.has('ArrowDown')) { G.R.pan(0, -kp); G.following = false; }
  if (keys.has('KeyA') || keys.has('ArrowLeft')) { G.R.pan(kp, 0); G.following = false; }
  if (keys.has('KeyD') || keys.has('ArrowRight')) { G.R.pan(-kp, 0); G.following = false; }
  if (keys.has('KeyQ')) G.R.orbit(200 * dt, 0); if (keys.has('KeyE')) G.R.orbit(-200 * dt, 0); // Q / E keep their direction after the drag was inverted (CD, 2026-11-26)
  // time
  let mult = SPEEDS[G.speedIdx];
  G.nightSkip = mult > 0 && mult < 16 && sim.settlers.every((s) => s.act === 'sleep' || s.act === 'collapsed');
  if (G.nightSkip) mult = 16;
  if (G.overlay && document.querySelector('#ov-go, #ov-yes')) mult = 0;   // the load screen and "start over?" hold the clock
  G.acc += dt * 48 * mult;
  let n = 0;
  // 1000x is 4,800 ticks a real second: 480 in a frame at the 0.1 s step cap (a tick costs ~6 us in
  // node); a backlog past 600 (a hidden tab) is dropped
  while (G.acc >= TICK && n < 600) {
    if (G.acc < 2 * TICK) { G.prev = sim.settlers.map((s) => ({ x: s.x, z: s.z })); G.prevBoat = boatNow(sim); }
    step(sim); G.acc -= TICK; n++;
  }
  if (n >= 600) { G.acc = 0; G.prev = sim.settlers.map((s) => ({ x: s.x, z: s.z })); G.prevBoat = boatNow(sim); }
  const a = Math.min(1, G.acc / TICK);
  // the boat landed: bodies for the newcomers
  for (let i = G.rigs.length; i < sim.settlers.length; i++) {
    const s = sim.settlers[i]; G.prev[i] = { x: s.x, z: s.z }; G.views[i] = viewOf(s, G.prev[i], 1, mult, sim);
    G.rigs[i] = makeRig(G.views[i], sim.isl); G.colors[i] = G.R.colorsFor(s.look); G.skinsPending = true;
  }
  // bodies
  // the view carries the game speed: the rig plays its gait and its work at min(mult, 4) tempo, and freezes at 0
  const boat = G.boat = boatScene(sim, a, now / 1000, mult, dt);
  sim.settlers.forEach((s, i) => {
    const v = viewOf(s, G.prev[i] || s, a, mult, sim), q = boat && boat.seats[i];
    if (q) { v.boat = q; v.x = q.o[0]; v.z = q.o[2]; }   // seated in the boat: the move on its seat
    G.views[i] = v; updateRig(G.rigs[i], v, dt, sim.isl);
  });
  if (G.following && G.selected != null && !G.R.cam.fly) {
    const p = G.rigs[G.selected].J[0], k = 1 - Math.exp(-dt * 6);
    G.R.cam.tx += (p.x - G.R.cam.tx) * k; G.R.cam.ty += (p.y - G.R.cam.ty) * k; G.R.cam.tz += (p.z - G.R.cam.tz) * k;
  }
  // skinned bodies: one built per frame once the scene is up; capsules stand in until then
  const looks = sim.settlers.map((s) => s.look); if (G.rower) looks.push(ROWER.look);
  if (G.skinsPending && ++G.frames > 2) G.skinsPending = buildNextSkin(looks);
  const skins = looks.map((l) => (G.capsules ? null : skinOf(l)));   // G.capsules: the old bodies, for checks
  // the rower is drawn as one more figure after the settlers (not one: never followed or picked)
  const rigs = G.rower ? [...G.rigs, G.rower] : G.rigs, views = G.rower ? [...G.views, boat.rowerView] : G.views;
  const inBoat = new Set(boat ? Object.keys(boat.seats).map(Number) : []); if (G.rower) inBoat.add(G.rigs.length);
  const out = G.R.frame(sim, rigs, (i) => rigCapsules(rigs[i], views[i]), now / 1000, { colors: G.rower ? [...G.colors, G.rowerColors] : G.colors, selected: G.selected, skins, boat, inBoat });
  // sound: the shore is loud when the camera is near the sea
  const c = G.R.cam, cx = Math.floor(c.tx / 2), cz = Math.floor(c.tz / 2);
  const sd = cx >= 0 && cz >= 0 && cx < sim.isl.W && cz < sim.isl.H ? sim.isl.seaD[cz * sim.isl.W + cx] : 0;   // off the map is open sea
  const shore = Math.max(0, 1 - (sd * 2) / 120) * Math.max(0, 1 - c.dist / 400);
  audio.tick(out.night, shore, dt);
  perfTick(rawDt, out);
  chopT += dt;
  if (chopT > 0.7 && mult > 0) { chopT = 0; for (const s of sim.settlers) if ((s.act === 'chop' || s.act === 'mine' || s.act === 'build') && Math.hypot(s.x - c.tx, s.z - c.tz) < 40 && c.dist < 80) audio.thunk(0.25 * (1 - c.dist / 80)); }
  // the panels
  uiT += dt;
  const proj = (sid) => { const h = G.rigs[sid].J[4]; return G.R.project(h.x, h.y + 0.35, h.z); };
  ui.update(proj, now / 1000, uiT > 0.25);
  if (uiT > 0.25) uiT = 0;
  if (sim.t - G.lastSave > 3600) { G.lastSave = sim.t; save(); }
}
window.addEventListener('beforeunload', () => { if (G.sim) save(); });
window.addEventListener('pagehide', () => { if (G.sim) save(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.sim) save(); });

const loaded = load();
let booted = false;
if (loaded) { try { booted = boot(loaded); } catch (e) { console.warn('saved island would not start; starting fresh', e); localStorage.setItem('colonySim.bad', localStorage.getItem(SAVE) || ''); localStorage.removeItem(SAVE); } }
if (loaded && booted) {
  ui = makeUI(api);
  ui.showLoad(clockOf(loaded).day, () => {}, () => api.newGame(Math.floor(Math.random() * 99999) + 1));
} else { boot(createSim(Math.floor(Math.random() * 99999) + 1)); ui = makeUI(api); }
window.__CS = { G, api, step, applyInput, audio, skinOf, rigCapsules, treeLimbs, scarpStairs, boatNow, pathOf, ROWER, STRUCTURES, heightAt, pierPlan, partsOf, updatePiers, makeTask, patchesOf, PATCH, pathPlan, pathCost, pathHours, pathJobs, PATH_ST: ST, PATH_DONE: DONE, PATH_STAGES: STAGES };
requestAnimationFrame(frame);
