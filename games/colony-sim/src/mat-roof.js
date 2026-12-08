/*
 * VENDORED from zmhstudio plugins/zmh-materials/lib/roof.mjs at commit 07ce829 (the zmh-materials kit, skill zmh-materials:materials).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.
 */
// roof.mjs - thatch: one side of a roof as a thick slab of thatch, at real thickness.
//
//   roofMesh({ length, run, pitch, thick, from, to, material, seed })
//     One side of a roof, its ridge along x (centred, `length` long) at the origin's top, falling
//     toward +z at `pitch` radians for `run` metres measured level (eave overhang included). `from`
//     and `to` (0 = ridge .. 1 = eave) cut a band of it: a roof is thatched from the eave up, a
//     course at a time, so a host can show it part done. The far side is the same mesh turned
//     round (yaw = pi). Its underside is the thatch seen from inside, darker (ao).
//   material: 'thatch' (straw or reed, a coat ~30 cm thick) or 'palmthatch' (coconut fronds, ~15 cm).
import { MeshBuilder } from './mat-mesh.js';
import { MATERIALS } from './mat-textures.js';

export const THATCH = Object.freeze({
  thatch: { thick: 0.3, pitch: 50 * Math.PI / 180, source: 'long straw and water reed: a coat 25-40 cm thick, pitched 45-55 deg so it sheds rain' },
  palmthatch: { thick: 0.15, pitch: 45 * Math.PI / 180, source: 'palm-frond thatch in the Pacific: thinner coats, pitched ~40-50 deg (assumed)' },
});

export function roofMesh(o = {}) {
  const mat = o.material ?? 'palmthatch', T = THATCH[mat];
  const len = o.length ?? 4, run = o.run ?? 2, pitch = o.pitch ?? T.pitch, thick = o.thick ?? T.thick;
  const from = o.from ?? 0, to = o.to ?? 1, S = run / Math.cos(pitch);          // slope length
  const sz = MATERIALS[mat].size, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const n = [0, cp, sp];                                                           // up and out
  const P = (x, s, d) => [x, -s * sp - d * cp, s * cp - d * sp];                    // s down the slope, d into the coat
  const B = new MeshBuilder(), segs = Math.max(1, Math.round(len / 0.5));
  const s0 = from * S, s1 = to * S, x0 = -len / 2;
  // the eave: thatch thins to its butt ends; the ridge rides a little proud
  const dAt = (s) => thick * (0.55 + 0.45 * Math.min(1, (S - s) / 0.4));
  for (let i = 0; i < segs; i++) {
    const xa = x0 + (len * i) / segs, xb = x0 + (len * (i + 1)) / segs;
    // top
    B.quad(mat, [P(xa, s0, 0), P(xb, s0, 0), P(xb, s1, 0), P(xa, s1, 0)], [[xa / sz[0], s0 / sz[1]], [xb / sz[0], s0 / sz[1]], [xb / sz[0], s1 / sz[1]], [xa / sz[0], s1 / sz[1]]], [1, 1, 1, 1], null, n);
    // underside (darker: inside the roof)
    B.quad(mat, [P(xa, s0, dAt(s0)), P(xb, s0, dAt(s0)), P(xb, s1, dAt(s1)), P(xa, s1, dAt(s1))], [[xa / sz[0] + 0.3, s0 / sz[1]], [xb / sz[0] + 0.3, s0 / sz[1]], [xb / sz[0] + 0.3, s1 / sz[1]], [xa / sz[0] + 0.3, s1 / sz[1]]], [0.45, 0.45, 0.45, 0.45], null, n.map((q) => -q));
    // the eave's butt ends (only on the band that reaches the eave)
    if (to >= 1) {
      const d = dAt(S), v0 = 0.8 / (MATERIALS[mat].size[1]) , v1 = v0 + d / sz[1];
      B.quad(mat, [P(xa, S, 0), P(xb, S, 0), P(xb, S, d), P(xa, S, d)], [[xa / sz[0], v0], [xb / sz[0], v0], [xb / sz[0], v1], [xa / sz[0], v1]], [0.9, 0.9, 0.7, 0.7], null, [0, -sp, cp]);
    }
  }
  // the gable edges (the coat's thickness seen end-on), in strips down the slope
  const ss = Math.max(1, Math.round((s1 - s0) / 0.4));
  for (const side of [-1, 1]) {
    const x = side * len / 2;
    for (let j = 0; j < ss; j++) {
      const a = s0 + ((s1 - s0) * j) / ss, b = s0 + ((s1 - s0) * (j + 1)) / ss;
      B.quad(mat, [P(x, a, 0), P(x, b, 0), P(x, b, dAt(b)), P(x, a, dAt(a))], [[a / sz[0], 0], [b / sz[0], 0], [b / sz[0], dAt(b) / sz[1]], [a / sz[0], dAt(a) / sz[1]]], [0.85, 0.85, 0.6, 0.6], null, [side, 0, 0]);
    }
  }
  const M = B.build();
  M.info = { kind: 'roof', material: mat, length: len, run, pitch, thick, slope: S, rise: run * Math.tan(pitch) };
  return M;
}
