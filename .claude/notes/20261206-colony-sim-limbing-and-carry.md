# Colony Sim: limbing, carrying, and four traced bugs (2026-12-06)

The CD's playtest asked for three things: carried logs that do not impale the carrier, limbs
cut off a standing tree in reach (seen falling, with dust, cut up on the ground, carried home),
and a fix for carried rocks that "morph between two different shapes". Design and the rules
as built: `.claude/colony-sim.md` § Limbing and carrying. These are the traces.

## 1. The morph (traced)
`render.js` `emit()` chose a carried piece's mesh variant (`hewnId` 3 variants, `klogId` 2)
from a hash of its world x/z. A walking carrier moves the piece, so the hash, and the mesh,
flipped: 109 changes in 10 s of walking on the Node rig probe. Fix: a carried piece carries
its own variant (`v`, its index in the load, from `carryLayout`). The drive suite checks the
dynamic ids do not change over 6 frames of a moving load.

Not traced: why the CD saw a steady 0.5-1 s period rather than flicker. A hypothesis only:
the hash's flips aliasing against the phone's frame rate.

## 2. The impaling (traced)
Every carried log was placed at the midpoint of the hands, laid along the walk direction. The
hands sit in front of the pelvis, so a log longer than about 0.4 m ran back through the
chest. Fix: `rig.js` `carryStyle` / `carryLayout`; long logs across the right shoulder, short
ones across the forearms, stone in front (or in the left hand with a shoulder load). Sim §
carry tests 12 loads against trunk, neck and head capsules, and the old layout as a negative.

## 3. The lean-to stuck at 99% (traced, existing bug exposed by the new timings)
Seeds 28 and 44 never finished phase 1 after limbing. Seed 44: the founders' lean-to sat at
prog 4.9616 of 5 h for 20 days with every material delivered. `brain.js` `buildable` offered
a site only while `readyFrac * hours > prog + 0.05`; 0.038 h short is under the margin, so
nobody was ever sent back. Fix: a site with all its parts there is always buildable until done.

## 4. The page threw `SH_U is not defined` while every Node suite passed (traced)
`build.mjs` rewrites `export const NAME` to `NAME`, declaring that one name in the bundle's
outer scope. `export const SHOULDER_LEN = 1.0, SH_U = 0.427, ...` therefore declared only
`SHOULDER_LEN`; the others became assignments to undeclared names and threw in strict mode.
Node imports the ES modules directly, so only the page broke. Fix: one name per export
statement, and `build.mjs` now refuses a multi-name export (break-tested: it names the line).

## Things learned on the way
- **A limit that never binds cannot be negative-tested on the data.** On seed 1 every oak's
  nine limbs are under 1.99 m and no pine has a lowest limb with wood, so deleting the
  `REACH` check changed nothing. The row now also grows a taller oak (the first scale that
  puts some limbs out of reach) so the check is exercised.
- **A stick's cut is under a minute** (`cutMins` 0.3 + 10 (d/0.3)^2), so "pieces whose cut is
  under a minute are free when the limb drops" freed every stick and nothing was left to cut
  on the ground. `freedByCut` now frees only a one-piece limb.
- **negtest.sh read relative paths from the repo root** (traced in the script: it `cd`s to the
  root first). `save src/trees.js` run from `games/colony-sim/` printed `NEGTEST=missing` into a
  `>/dev/null` and saved nothing, so the break had no snapshot to come back from (restored by
  hand; `scan` stayed green because nothing was saved). Fixed the same day: paths are now read
  from the caller's directory and kept repo-relative, checked from a subdirectory, the root and
  an absolute path. Still: never send `save`'s output to /dev/null.
- **Browser probes that drive the clock must cut and draw in one evaluate.** The page's own
  rAF loop drew a frame between two `page.evaluate` calls, saw the new limb at the old clock
  and had it landed before the probe's first frame.
