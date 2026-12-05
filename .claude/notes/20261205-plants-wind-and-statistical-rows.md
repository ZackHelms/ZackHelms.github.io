# Plants in the wind, and rows that judge a random process (2026-12-05)

Colony Sim session: zmh-flora plants imported (2026-12-04), then Settings (graphics level, magenta
performance readout), the star-data credit off the info panel, and the CD's wind request. Durable
facts are in `.claude/colony-sim.md` § The plants; this is the why.

## Lockstep sway: the cause (traced)

Symptom (CD): "the tree sway appears to be in near a lockstep for many trees". Cause, traced in
zmh-flora `lib/mesh.mjs` + `lib/wind.mjs`: the sway phases are per-vertex attributes baked into the
mesh (`wind = [flex, phase, flutter, leafPhase]`), and every instance of a plant draws the same mesh,
so every oak shared every phase. The gust field varied amplitude by position but not timing. Fix
(zmh-flora fcf5589): a per-plant clock from a hash of the base position (`plantRand`, rate 0.82-1.18x,
phase, amplitude 0.75-1.25x), mirrored in GLSL with a float32-safe hash (`fract` of a small product,
not `sin(big)`), proven equal in the browser parity check.

General: anything baked into a shared mesh is shared by every instance. Per-instance variety has to
come from the instance (its position, an attribute), never from the mesh.

## Sway is not wind

The CD wanted 10% sway as a baseline AND trees that show where the wind blows from. Those pull
against each other unless split: sway (rock, bob, shiver, flutter) never drops below CALM = 0.1 of a
gale's; the directional terms (lean, downwind push, leaf trail) are zero in a calm and grow with the
wind. A wind that never changes never shows a lull, so the host needs a wind that wanders
(`makeWind`, moved into zmh-flora at the CD's request).

## A row that judges a random process: size the window, sweep the seeds

§ 10b first sampled the wind for one hour: median < 0.25, max > 0.45, swing >= 30 deg. The slice
passed with median 0.089; the full run failed at 0.313. Its strength spells have a 140 s period, so
an hour holds about 25 of them: the hour's median is a small sample. A sweep of 400 seeds found 7
hours over 0.25; over a day, 2000 seeds all sat at 0.12-0.17 with peaks of 0.79+ and swings of 89+
deg. Why the full run's island differed from the slice's was not traced (hypothesis: an earlier
section leaves a different game loaded).

Rule: before setting a threshold on a statistic of a seeded random process, compute it over many
seeds in Node (seconds) and pick a window long enough that the worst seed clears it with margin.
A green slice on one seed proves nothing about the next island.

## Negative tests by suite slice

A 30-minute suite is too slow to negtest each row. A scratch slice runs the suite's setup, the
sections under test and its tail: compute the ranges from the section markers (`// 10b.`,
`// 11.`, `await browser.close();`), never hard-code line numbers (a header line added later shifts
them silently). Break with `.claude/scripts/negtest.sh save`, run the slice, `restore`, then `scan`.

## Small traps

- A screenshot from `dist` 34 m at an oak's height put the camera inside a neighbouring crown: all
  leaves. Pick a view from outside every crown or check the frame before reading it.
- Re-vendoring needs a committed zmhstudio `lib` (the tool refuses otherwise): commit upstream first,
  then vendor, then put the new commit in colony-sim.md's file table.
