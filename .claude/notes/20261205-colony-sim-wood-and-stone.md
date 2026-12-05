# Colony Sim: wood, stone, seats and the call (2026-12-05)

The CD's fix list of 2026-12-05 turned "wood" and "stone" from two numbers into materials by size
(`materials.js`, `trees.js`, `structures.js`). Design and every call: `.claude/colony-sim.md`
§ Wood, stone, seats and the call. This note keeps the traces.

## 1. Settlers chopping trees that were not there
Symptom (CD): a settler swinging an axe in open grass. Traced: when a need preempted a task, the
task was put back on the plan at the step it had reached. A task preempted during its walk to the
tree resumed at the *work* step that followed, so the settler chopped wherever they stood when the
need ended. Measured on seed 1 over 3 days: 18% of chop/buck/quarry ticks more than 4 m from their
tree, piece or rock. Fix (`sim.js`, the resume): a work step preceded by a walk resumes at the walk,
with the path reset. 0 of 26,544 ticks far afterwards. Sim § materials row "within 4 m"; breaking
the fix puts 1,149 of 7,719 ticks far.

## 2. The gatherer idle for days on seed 32 (and a wrong first diagnosis)
Symptom: seed 32 never finished phase 1 (19/30 meals); Bram 114 h and Ines 92 h of 'idle'.
Mechanism traced: `nextWork` chose `chop` (large logs wanted: the stock buffer `logBuffer.L` 2 and the
seats' 4 x L4), `makeTask('chop')` returned null, and `think` fell straight to 'Take a breather'.

**First diagnosis, wrong:** "seed 32 has no tree within 400 m that yields a large log". It came from
a script that read `treeYield(...).L`, but the yield's keys are `L5`, `L3`..., so `.L` was always
undefined and every tree looked like it had none. Two seat redesigns (medium logs on large blocks,
then on small cubes) were built on it before a correct count overturned it: 651 of 1,578 trees
within 260 m have large wood, the nearest at 27 m. The actual cause: `treeToFell` only scored the 16
nearest standing trees, and once those held no large wood it returned null. Fix: score the 16
nearest; if none yields any of what is wanted, take the nearest that does, out to 260 m. Kept as well:
`think` now tries the next job when a job's task cannot be made (up to three), and the large-log
buffer is 0. The comments that carried the wrong reason were corrected before commit.
Lesson: a diagnosis script is code too; a check that can never be true (a key that never exists)
reads as a fact about the world.

## 3. Seats on large blocks starved settlers
The second (wrong-premise) seat design stood medium logs on eight large blocks. Eight blocks are
eight quarry trips (eight small cubes are one block, split), and that delay alone took normal-play
collapses from 0-1 to 6 over seeds 1-30 (hunger 0, days 2-3, the camp's food chain still short).
Back on small cubes: 1.

## 4. The lean-to's thatch fell the wrong way
Screenshots showed an A-frame: rafters to the back, thatch to the front. The site frame is x =
right, z = forward, where right = (-fwd.z, fwd.x): a mirror of world space. render.js turned the
roof by `wyaw(F, fall - pi/2)`; under a mirror, turning before converting comes out as turning the
other way. Now `wyaw(F, fall) - pi/2`. The food store's roof falls both ways and hid it.

## 5. Two earlier regressions in the same work
- Removing huts and beds broke the 48-hour window (energy never held): lean-to sleep became
  `[11.5, 96]` (was `[10, 90]`).
- Pooling stone in a single count let slabs stand in for blocks, so the food store never got its
  large blocks (deadlock): the shortfall now splits down only.
- A rewrite of `restore()` dropped `sim.world.wear ??= {}`; the wear suite's old-save row caught it.
