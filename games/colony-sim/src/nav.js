// nav.js — walking routes over the island: A* on a 4 m grid whose cost is the
// slowest ground in each cell, then string-pulled where the straight line is no slower.
import { walkCost } from './island-terrain.js';

export const NAV_CELL = 4;
export const WALK = 1 / 30;            // metres per game second (1.6 m/s real at 1x = 120 m per game hour)

export function makeNav(isl) {
  const NW = Math.floor(isl.W * isl.CELL / NAV_CELL), NH = Math.floor(isl.H * isl.CELL / NAV_CELL), N = NW * NH;
  const cost = new Float32Array(N);
  for (let cz = 0; cz < NH; cz++) for (let cx = 0; cx < NW; cx++) {
    let m = 0;
    for (const [ox, oz] of [[1, 1], [3, 1], [1, 3], [3, 3], [2, 2]]) m = Math.max(m, walkCost(isl, cx * NAV_CELL + ox, cz * NAV_CELL + oz));
    cost[cz * NW + cx] = m;
  }
  // connected regions (4-connectivity, matching A*'s no-corner-cutting rule)
  const comp = new Int32Array(N).fill(-1), stack = new Int32Array(N);
  let nc = 0;
  for (let i = 0; i < N; i++) {
    if (comp[i] >= 0 || !Number.isFinite(cost[i])) continue;
    let sp = 0; stack[sp++] = i; comp[i] = nc;
    while (sp) {
      const c = stack[--sp], cx = c % NW, cz = (c - cx) / NW;
      if (cx > 0 && comp[c - 1] < 0 && Number.isFinite(cost[c - 1])) { comp[c - 1] = nc; stack[sp++] = c - 1; }
      if (cx < NW - 1 && comp[c + 1] < 0 && Number.isFinite(cost[c + 1])) { comp[c + 1] = nc; stack[sp++] = c + 1; }
      if (cz > 0 && comp[c - NW] < 0 && Number.isFinite(cost[c - NW])) { comp[c - NW] = nc; stack[sp++] = c - NW; }
      if (cz < NH - 1 && comp[c + NW] < 0 && Number.isFinite(cost[c + NW])) { comp[c + NW] = nc; stack[sp++] = c + NW; }
    }
    nc++;
  }
  const size = new Int32Array(nc); for (let i = 0; i < N; i++) if (comp[i] >= 0) size[comp[i]]++;
  let main = 0; for (let k = 1; k < nc; k++) if (size[k] > size[main]) main = k;
  const nav = { isl, NW, NH, cost, comp, size, main, g: new Float32Array(N), from: new Int32Array(N), seen: new Uint32Array(N), shut: new Uint32Array(N), gen: 0, heap: new Int32Array(N * 8), hf: new Float32Array(N * 8) };
  nav.cellOf = (x, z) => {
    const cx = Math.floor(x / NAV_CELL), cz = Math.floor(z / NAV_CELL);
    return cx < 0 || cz < 0 || cx >= NW || cz >= NH ? -1 : cz * NW + cx;
  };
  nav.costAt = (x, z) => { const c = nav.cellOf(x, z); return c < 0 ? Infinity : cost[c]; };
  nav.base = Float32Array.from(cost);
  nav.links = []; nav.linkAt = new Map(); nav.via = new Int32Array(N);
  return nav;
}

// Ways the grid does not have (a flight of steps up the scarp, steps.js): each { id, from, to, g }
// taken from the point `from` to the point `to` only, at the cost g (metres at cost 1). A path that
// takes one has `from` as a waypoint marked { link: id } and `to` marked { linkEnd: id }, and is never
// pulled straight across it. Set whenever what is built changes, and after a load.
const LINK_SNAP = 8, GRID_OVER = 1.08;
export function setLinks(nav, links) {
  nav.links = links.slice(); nav.linkAt = new Map();
  // each end joins the walking map at the nearest cell of the main region within LINK_SNAP (an end
  // by a cliff lies in a cell the 4 m map calls impassable); the walk from that cell to the end is
  // straight
  for (const L of nav.links) {
    const cellNear = (p) => { const q = nearestPassable(nav, p); return q && Math.hypot(q.x - p.x, q.z - p.z) <= LINK_SNAP ? nav.cellOf(q.x, q.z) : -1; };
    const a = cellNear(L.from), b = cellNear(L.to);
    if (a < 0 || b < 0) continue;
    // its price: the link itself and the walks between its ends and those cells, times the grid's own
    // overstatement of a straight walk (eight ways round a 4 m grid, about 8% on average), so that a
    // way the router takes for the link is one that is quicker once both are walked straight
    const A = centre(nav, a), Bc = centre(nav, b);
    const g = (L.g + Math.hypot(A.x - L.from.x, A.z - L.from.z) * nav.cost[a] + Math.hypot(Bc.x - L.to.x, Bc.z - L.to.z) * nav.cost[b]) * GRID_OVER;
    if (!nav.linkAt.has(a)) nav.linkAt.set(a, []);
    nav.linkAt.get(a).push({ L, to: b, g });
    L.a = a; L.b = b;
  }
}

// What lies on the ground and has to be climbed over or ducked under (a felled tree's limbs and
// trunk): extra cost on top of the ground's, by cell. The regions do not change: nothing on the
// ground makes a cell impassable. Called whenever what lies there changes, and after a load.
export function setObstacles(nav, extra) {
  nav.cost.set(nav.base);
  for (const [c, v] of extra) if (Number.isFinite(nav.cost[c])) nav.cost[c] += v;
}

// The built paths (paths.js): cells a path's tamped gravel runs through walk at `cost` of grass's time
// where that is quicker than their ground. Called after a load and whenever a stretch is tamped;
// setObstacles must follow (it copies base into cost).
export function setPathCells(nav, cells, cost) {
  if (!nav.ground) nav.ground = Float32Array.from(nav.base);
  nav.base.set(nav.ground);
  for (const c of cells) if (Number.isFinite(nav.base[c])) nav.base[c] = Math.min(nav.base[c], cost);
}

const centre = (nav, c) => ({ x: (c % nav.NW + 0.5) * NAV_CELL, z: (Math.floor(c / nav.NW) + 0.5) * NAV_CELL });

// The nearest walkable point in region `comp` (default: the island's main region).
export function nearestPassable(nav, p, comp) {
  if (comp === undefined) comp = nav.main;
  const c0 = nav.cellOf(p.x, p.z);
  if (c0 >= 0 && nav.comp[c0] === comp) return { x: p.x, z: p.z };
  const cx = Math.floor(p.x / NAV_CELL), cz = Math.floor(p.z / NAV_CELL);
  for (let r = 1; r < 80; r++) {
    let best = null, bd = 1e9;
    for (let oz = -r; oz <= r; oz++) for (let ox = -r; ox <= r; ox++) {
      if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue;
      const x = cx + ox, z = cz + oz; if (x < 0 || z < 0 || x >= nav.NW || z >= nav.NH) continue;
      const c = z * nav.NW + x; if (nav.comp[c] !== comp) continue;
      const q = centre(nav, c), d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) { bd = d; best = q; }
    }
    if (best) return best;
  }
  return null;
}

// Max cost along a straight segment (1 m samples); Infinity if it leaves the walkable ground.
function lineCost(nav, a, b) {
  const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L));
  let m = 0;
  for (let i = 0; i <= n; i++) { const c = nav.costAt(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n); if (c > m) m = c; if (m === Infinity) break; }
  return m;
}

// A walk keeps to the region it starts in, unless that is a scrap of a few cells (under SCRAP_CELLS: every region
// but the main one on seeds 1-60 is 1-18 cells, a sliver of bank or ledge cut off on the 4 m map), when it goes
// by the main region, from its nearest cell as a walk out of the sea does. Without this a settler who waded out
// of the pond onto a two-cell scrap of its bank (Ada, a weak swimmer, washing on the first trip inland: seed 37,
// step E3b) found every walk ended inside the scrap and lived there for 28 days, collapsing.
const SCRAP_CELLS = 64;
export function findPath(nav, from, to) {
  const fc = nav.cellOf(from.x, from.z), own = fc >= 0 ? nav.comp[fc] : -1;
  const home = own >= 0 && (own === nav.main || !nav.size || nav.size[own] >= SCRAP_CELLS) ? own : nav.main;
  const s0 = nearestPassable(nav, from, home), t0 = nearestPassable(nav, to, home);
  if (!s0 || !t0) return null;
  const S = nav.cellOf(s0.x, s0.z), T = nav.cellOf(t0.x, t0.z), NW = nav.NW, cost = nav.cost;
  if (S === T) return [t0];
  const gen = ++nav.gen, g = nav.g, fr = nav.from, seen = nav.seen, shut = nav.shut, heap = nav.heap, hf = nav.hf;
  let hn = 0;
  const tx = T % NW, tz = (T - tx) / NW;
  const hfun = (c) => { const dx = Math.abs(c % NW - tx), dz = Math.abs(Math.floor(c / NW) - tz); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * NAV_CELL; };
  const push = (c, f) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = c; hf[i] = f; };
  const pop = () => {
    const top = heap[0], lc = heap[--hn], lf = hf[hn]; let i = 0;
    for (;;) { let l = 2 * i + 1; if (l >= hn) break; if (l + 1 < hn && hf[l + 1] < hf[l]) l++; if (hf[l] >= lf) break; heap[i] = heap[l]; hf[i] = hf[l]; i = l; }
    heap[i] = lc; hf[i] = lf; return top;
  };
  seen[S] = gen; g[S] = 0; fr[S] = -1; push(S, hfun(S));
  let found = false;
  while (hn > 0) {
    const c = pop();
    if (shut[c] === gen) continue;
    shut[c] = gen;
    if (c === T) { found = true; break; }
    const cx = c % NW, cz = (c - cx) / NW;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      if (!ox && !oz) continue;
      const x = cx + ox, z = cz + oz; if (x < 0 || z < 0 || x >= NW || z >= nav.NH) continue;
      const n = z * NW + x, cn = cost[n]; if (!Number.isFinite(cn) || shut[n] === gen) continue;
      if (ox && oz && (!Number.isFinite(cost[cz * NW + x]) || !Number.isFinite(cost[z * NW + cx]))) continue;   // no corner cutting
      const ng = g[c] + (ox && oz ? 1.4142 : 1) * NAV_CELL * (cn + cost[c]) * 0.5;
      if (seen[n] !== gen || ng < g[n]) { seen[n] = gen; g[n] = ng; fr[n] = c; nav.via[n] = 0; push(n, ng + hfun(n)); }
      if (hn >= heap.length - 8) return null;
    }
    const ways = nav.linkAt.get(c);
    if (ways) for (const { L, to: n, g: lg } of ways) {
      if (shut[n] === gen) continue;
      const ng = g[c] + lg;
      if (seen[n] !== gen || ng < g[n]) { seen[n] = gen; g[n] = ng; fr[n] = c; nav.via[n] = L.id + 1; push(n, ng + hfun(n)); }
    }
  }
  if (!found) return null;
  const cells = []; for (let c = T; c >= 0; c = fr[c]) cells.push(c);
  cells.reverse();
  // the way as runs of points between the links it takes: a link's two ends close one run and open
  // the next, and each run is string-pulled on its own
  const byId = new Map(nav.links.map((L) => [L.id, L]));
  const runs = [[s0]];
  for (let k = 1; k < cells.length; k++) {
    const L = nav.via[cells[k]] ? byId.get(nav.via[cells[k]] - 1) : null;
    if (L) { runs[runs.length - 1].push({ x: L.from.x, z: L.from.z, link: L.id }); runs.push([centre(nav, L.b), { x: L.to.x, z: L.to.z, linkEnd: L.id }].reverse()); }
    else runs[runs.length - 1].push(centre(nav, cells[k]));
  }
  const tail = runs[runs.length - 1];
  if (tail.length > 1 && !tail[tail.length - 1].linkEnd) tail[tail.length - 1] = t0; else tail.push(t0);
  const out = [];
  runs.forEach((pts, r) => { if (r > 0) out.push(pts[0]); out.push(...pull(nav, pts)); });
  return out;
}
// string-pull: skip ahead while the straight line is no slower than the slowest cell it replaces (the
// points after the first). A link's end is reached, and left, only from the cell it joins the map at
// (its own cell may be one the map calls impassable): no line to or from it is pulled
function pull(nav, pts) {
  const out = []; let i = 0;
  const end = (p) => p.link != null || p.linkEnd != null;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    for (; j > i + 1; j--) {
      if (end(pts[i]) || end(pts[j])) continue;
      let mx = 0; for (let k = i; k <= j; k++) mx = Math.max(mx, nav.costAt(pts[k].x, pts[k].z));
      if (lineCost(nav, pts[i], pts[j]) <= mx) break;
    }
    out.push(pts[j]); i = j;
  }
  return out;
}

// Game seconds to walk a polyline at walking pace over its ground.
export function pathTime(nav, pts) {   // (a leg along a link: the link's cost)
  let t = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 2));
    if (b.linkEnd != null) { const W = nav.links.find((k) => k.id === b.linkEnd); if (W) { t += W.g / WALK; continue; } }   // a flight: its pass
    for (let k = 0; k < n; k++) {
      const c = nav.costAt(a.x + (b.x - a.x) * (k + 0.5) / n, a.z + (b.z - a.z) * (k + 0.5) / n);
      t += (L / n) * (Number.isFinite(c) ? c : 3) / WALK;
    }
  }
  return t;
}
