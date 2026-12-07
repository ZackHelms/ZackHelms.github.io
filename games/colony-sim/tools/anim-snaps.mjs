/*
 * VENDORED from zmhstudio plugins/zmh-anim/lib/snaps.mjs at commit 6db96b4 (the zmh-anim kit, skill zmh-anim:procedural-animation).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.
 */
// Snap counter: the drive suite's impulse detector (second difference of each joint
// against a short running mean of its own recent second differences).
//
// Provenance: ZackHelms/ZackHelms.github.io, .claude/tests/drive-animation-rigs.cjs,
// snaps(), commit 95d1f97. MIT, Copyright (c) 2026 Zack Helms.
// The arithmetic order is the source's, verbatim: Math.hypot(d - 2*b + a ...) and the
// mean as a sum, then a divide.
//
// push(id, key, points): one figure-frame. History is per id and resets when key (the
// figure's motion state) changes, so a state change is never counted as a snap.
// points: [{x,y,z}] or [[x,y,z]]; every point passed is checked (the caller decides
// how many, the source passes 21 joints without the nose).
// A joint snaps when cur > minAcc && cur > ratio * mean + floor.

export function createSnapCounter({ legs = [], minAcc = 0.02, ratio = 3, floor = 0.006, window = 4 } = {}) {
  const H = new Map();
  const LEG = new Set(legs);
  let tot = 0, legCount = 0, frames = 0, max = 0;

  function push(id, key, points) {
    let h = H.get(id);
    if (!h || h.key !== key) { h = { key, P: [], acc: [] }; H.set(id, h); }
    h.P.push(points.map(p => (Array.isArray(p) ? [p[0], p[1], p[2]] : [p.x, p.y, p.z])));
    if (h.P.length > 3) h.P.shift();
    if (h.P.length < 3) return;
    frames++;
    const [a, b, d] = h.P, cur = [];
    const n = d.length;
    for (let j = 0; j < n; j++) cur.push(Math.hypot(d[j][0] - 2 * b[j][0] + a[j][0], d[j][1] - 2 * b[j][1] + a[j][1], d[j][2] - 2 * b[j][2] + a[j][2]));
    if (h.acc.length >= window) for (let j = 0; j < n; j++) {
      let m = 0; for (const q of h.acc) m += q[j]; m /= h.acc.length;
      if (cur[j] > minAcc && cur[j] > ratio * m + floor) { tot++; if (LEG.has(j)) legCount++; max = Math.max(max, cur[j]); }
    }
    h.acc.push(cur); if (h.acc.length > window) h.acc.shift();
  }

  function result() {
    return { tot, legs: legCount, frames, max, per1000: 1000 * tot / frames };
  }

  return { push, result };
}
