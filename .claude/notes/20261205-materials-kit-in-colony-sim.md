# 2026-12-05: zmh-materials in Colony Sim

The CD asked for better lumber, rocks of various sizes, sandy beaches and buildings, from the
zmhstudio plugins, into the library, then into Colony Sim. zmhstudio grew a new kit,
`zmh-materials` (plan `zmhmat`); Colony Sim vendors it as `src/mat-*.js`. Design and every
assumed call: `.claude/colony-sim.md` section The materials.

## What bit, and why

1. **The ground came out one flat colour.** Colony Sim's `prog()` stored each uniform under the
   name `getActiveUniform` reports, and an array is reported as `uGroundTile[0]`. `bindGround`
   looks up `U.uGroundTile`, found nothing, never set the tile sizes, and every uv was
   `x / 0`. Fix: store arrays under their bare name, as both kits' own programs already did.
2. **That fix broke two things the suite caught.** `render.js` had looked up
   `U['uSkinBones[0]']` and `U['uRing[0]']` by the old name, so the bones were never sent (the
   skinned bodies vanished: the body-placement row read an empty bounding box) and the horizon
   ring was unset (near-black pixels at 17:30 in the sea-meets-sky row). Rule: when a uniform
   table's key convention changes, grep for every `U['...[0]']` lookup in the same commit.
3. **Rocks and logs read black.** Traced: basalt's mean albedo measured 0.044 linear, below the
   0.1-0.15 its own source line cites. Lifted in the kit (1bddc15) with bark, library re-rendered.
   A material's mean albedo is cheap to measure; measure it against its cited figure before
   blaming the host's light.
4. **The stockpile sat inside the storage deck.** The old boxes were drawn from the ground; the
   kit's platform has boards whose top measures 0.40 m. Measure a part's height from the kit
   (`placeMesh(partMesh(p.mesh), p).bounds`), never guess it.

## Frames and mapping

The kit's structure frame (z forward, door at -z, x = up x forward) maps onto a site's `fwd`
with `X = (fwd.z, 0, -fwd.x)`, which is `-right` in Colony Sim's layout. A right-handed mapping
keeps the kit's winding, so back-face culling still works; mapping kit x to `+right` would have
mirrored every building and turned it inside out.

## Software GL found the cost

5. **The suite's 16x row timed out on a click** (62 s against 5.6 s), with no check failing. It
   reproduced alone, so it was not contention. Timing frames with a 1 px `readPixels` after each
   (software GL, 1400x860): the ground shader was the cost (5.4 s a frame at 400 m against 0.42 s
   shipped), its anisotropic filtering about half of it; cutting the layer loop to two layers saved
   little. A far band that takes each layer's mean colour (zmh-materials `bindGround({ far, eye })`)
   brought 400 m back to 0.42 s. A software renderer exaggerates texture cost, but it points at the
   same pixels a phone pays for.

## Graphics levels (same day, later)

The CD: no loose stones on Low, nothing chosen by device detection, and Low faster (13 fps on their
phone). Design and table: `.claude/colony-sim.md` section Graphics levels.

6. **The quality knobs were scattered.** `gfxLevel() === 'low'` checks in four places, two of them
   read only when a resource was first made (ground map size, boulder detail), so a level change
   did not fully apply. Now one table (`GFX`), every field applied live in `setGraphics()`; a mesh
   whose shape depends on the level is keyed by that field (`rock<v>:<detail>`) and buildStatic
   empties every mesh of the family, not only the current level's ids.
7. **A negative test stayed green: the stat was too broad.** "Low has lighter boulders" compared the
   materials pass's whole triangle count, which also drops with Low's missing loose stones, so
   breaking the boulder rebuild still passed. Count the thing the row names (`mat.rockTris`).
8. **Never rebuild `index.html` while the drive suite runs.** Its reload row loaded a deliberately
   broken build mid-run and the suite crashed on a row that had nothing to do with it. Run negative
   tests against a scratch harness or after the suite ends.
9. **Pixels are the phone's cost.** At a 412x915 viewport in software GL, Low with a 1x canvas and
   the cuts above is about 8x cheaper than the old Low (which drew 2x); most of it is the quarter
   of the pixels. Software GL is not a phone: the CD's own fps on Low is the real measure.

## Speeds, start over, and a new island (same day, later)

The CD: speeds 10x/100x/1000x that reach everything, a confirm before starting over, and "some of
the structures from the previous game were left over". Design: `.claude/colony-sim.md`
Architecture notes (Game speed, Start over asks first, A new island empties the kit's meshes).

10. **A page-wide cache outlives the renderer that filled it.** The plants and the materials are
    one set a page (`floraFor`, `matsFor`) so a new island does not grow or draw them again, but a
    mesh in that set keeps its instances until someone sets them. `buildParts` empties only the
    meshes in its own `MI.parts` (empty in a new renderer) and returns early when the signature is
    unchanged (a new island's `''` is the initial value), so nothing ever cleared the old camp.
    Measured, not seen: `mat.instances` 567 against 291 drawn by the new island. Rule: whatever
    survives a world reset is reset by whoever makes the new world, all of it, and a row compares
    the kit's total against what the new world itself drew.
11. **1000x hit the tick cap before anything else.** 1000x is 4,800 ticks a real second, 480 in a
    frame at the 0.1 s step cap, over the old 400 a frame; the clock would have run at about 830x
    and no row would have said so. The rate row now compares one frame's ticks with
    `dt x 48 x 1000 / TICK` from the rAF timestamps. A tick costs about 6 us in node, so the cap
    is about a hidden tab, not cost.
12. **Two test traps in one row.** Settings redraws its seed box with a fresh random seed every
    time it opens, so a row that types a seed, goes to "Start over?", comes back with Keep and
    starts again must type it again. And a `page.click()` on a button a break has removed waits
    30 s and crashes the suite rather than failing its row: dispatch such clicks in
    `page.evaluate` (games/CLAUDE.md, A check that can skip).
13. **`gates.sh` hid which row was red.** Its failure filter wanted `FAIL` at the start of a line;
    the drive suites indent theirs, so a red gate printed only `DRIVE: RED (53 passed, 1 failed)`
    and the suite had to be run again alone (10 minutes). The filter now allows leading space.
