# /colony-harden run log

One entry a run of `/colony-harden` (`.claude/commands/colony-harden.md`), newest last: the focus,
the scored findings, what was fixed (commits in each repo), the numbers of its Step 3 C taken the same
way each time, and the **Carried over** list the next run starts from.

## Carried over (the next run starts here)

From run 1 (2026-12-08). Interest is who pays and how often; cost is a rough guess.

- **Context: `.claude/colony-sim.md` is 153 KB (1,747 lines)**, more than a session reads in one go,
  and the As built sections grow by one a step. Split it: the design and calls first, the as-built
  sections per feature in their own file. (interest: high, every Colony Sim session; cost: a session)
- **Bugs: someone gets very hungry once a game.** After phase 1, the lowest hunger meter of anyone is
  7-30 on seeds 1-10 (0-14 before run 1), even while the store holds food. Who, where, doing what?
  Perhaps a scout far out, or work that puts off a meal. (interest: medium, a watcher may see a
  collapse; cost: an hour to trace)
  - One cause found and fixed 2026-12-10 (testbed W3a's soak, seed 5): a walk with a waypoint on top of a
    ledge no one can climb. Each corner of the ledge sent the walker to the other for 12 game hours,
    with hunger and then thirst run down to 0 (`sim.js ledgeAhead`, `onTop`; `test-sim.mjs` ledges).
    There may be others: trace the next one the soak shows.
  - Two more found 2026-12-12 (testbed E4a's soaks): a wash under way never gave way to a critical need (fixed:
    `brain.js YIELDS`), and the utility AI prices a walk as the crow flies, so a bush across the scarp looks near
    and is four hours away (open: `utility.js travelOf`; the E4a entry below).
- **Tests: the firelight row is flaky inside `gates.sh`** (found 2026-12-08, two testbed runs in a
  row). `drive-colony-sim.cjs` asks the lit ground in front of the fire for 2x the unlit ground + 20;
  inside the full gate it read 155.3 and 148.8 (need 157-160), alone 185.7. It samples nine points
  on a live page where settlers walk through them and the camera's yaw is left by earlier rows.
  Pin the camera's yaw and clear the ring of settlers, or measure the same pixels with the light on
  and off. (interest: medium, a red gate every other ship; cost: an hour)
- **From E3b (the job board, 2026-12-11), measured and left for a harden pass as the CD asked:**
  - *Planks are still slow, and the board cannot say why.* Seed 3's shower-stall buckets waited days 20-50
    for two planks: the stack held large 3 ft logs and no 4 ft one to rip, while eight settlers chopped about
    250 hours in ten days. Chopping for planks should fell (or buck) for a 4 ft large log, and the board
    could show "planks wait for a large log". (interest: high, every project's beds; cost: an hour or two)
  - *Idle hours go to chopping and foraging.* The small-log stack reaches 600-800 of each length by day 70
    (it did on E3a too) and food runs to 73-165 meals against a target of 30-40. A job with nothing to serve
    should score under idling, or the buffer should cap by length. (interest: medium; cost: an hour)
  - *Sleep outscores a meal for a hungry settler at bedtime.* Seed 2's Gus (a newcomer) went to bed at
    29% hunger and woke at 3%; E3a's 0 on seed 4 had the same shape. (interest: medium; cost: an hour)
  - *The lowest thirst on seed 3 fell to 7* (18-29 on E3a). Not traced. (interest: medium; cost: an hour)
- **From E4a (the lessons become beliefs, 2026-12-12), soaked to day 70 on seeds 1-6 against e22b8b9 (W3d), all
  GREEN:** failed tasks 41 / 61 / 75 / 112 / 95 / 80 (W3d 92 / 54 / 52 / 115 / 67 / 82), still nearly all
  `deliver/pick`; the store never under 10 meals; the first shore cabin finished on five seeds (W3d three) and the
  second on seed 5 (W3d none); lowest hunger 0 / 17 / 20 / 10 / 6 / 25 (W3d 12 / 10 / 10 / 17 / 16 / 30). Seed 1's 0:
  at 21:50 on day 59 a gatherer at camp chose a berry bush near as the crow flies and four game hours round the scarp
  (`utility.js travelOf` prices a walk by straight-line distance, since E2), found it all but bare, went to bed with
  hunger at 8 and collapsed on the two-hour walk to the pond fire, 41 meals in the store. Not fixed: pricing options
  by their real route touches every decision (a cached route length per option, or the nav's own path time). Found
  and fixed on the way: a wash under way ignored a critical need (`NEED_KINDS`), and the first build's seed 5 walked a
  hunter nine hours to the pier end to wash, hunger to 0 with 105 meals in the store; a wash or a rest now gives way to
  a meter past its line (`brain.js YIELDS`). Both answer the carried-over "someone gets very hungry once a game".
  Lesson: a step that changes no route or meal can still find these, because it reshuffles every seed's game; trace
  each 0 the soak shows to its cause before calling it chaos.
- **From W3d (the lean-tos taken down, 2026-12-12), soaked to day 70 on seeds 1-6 against 9e28dce (W3c), all
  GREEN:** failed tasks 92 / 54 / 52 / 115 / 67 / 82 (W3c 92 / 54 / 52 / 115 / 70 / 79), still nearly all
  `deliver/pick`; food after phase 1 21-198 meals, never under 10; lowest hunger 10-30 (W3c 10-26), lowest thirst
  13-46. Seeds 2, 3 and 4 (no shore cabin finished) played exactly as W3c. On 1, 5 and 6 both small lean-tos came
  down the day after the first cabin's beds; seed 5 then spent its building on the shower stalls (100%, W3c 14%)
  and left the second cabin at 7% (W3c 73%), a reshuffle of the board, not a fault (616 h of building after phase 1, 574 before).
  - *The big lean-to waits on the second shore cabin*, which stalls at 96-98% on planks on most seeds, so it is
    seldom taken down by day 70. (interest: with the planks item; cost: none of its own)
  - *A lesson from the negative tests*: two guards on one rule (a project's `can` and a zero score) hide each other
    from a break of either; keep one, or break both. (interest: process; cost: none)
- **From W3c (sleeping in the shore cabins, 2026-12-11), soaked to day 70 on seeds 1-6 against f1a360a (E3b),
  all GREEN:** failed tasks 92 / 54 / 52 / 115 / 70 / 79 (E3b 84 / 60 / 90 / 93 / 78 / 89), still nearly all
  `deliver/pick`; food after phase 1 21-198 meals, never under 10; lowest hunger 3-26 (E3b 1-25), lowest thirst
  13-23; the first shore cabin done on four seeds (E3b three), the second 63-98% on three. Seed 1 played: beds
  given on day 41, 11 shutters moved by day 70, twice by a sleeper up in the night. The explore section's scouts
  row was fixed (it counted the second scout's walk home as a clash; `scoutPlan` never did).
  - *A settler who starts sleeping at the shore after a cabin is finished waits for the next cabin for a bed*
    (beds are given only then). (interest: low until W3d; cost: half an hour)
  - *Seed 4's 115 failed tasks* are 108 `deliver/pick`, the shape E3b left (planks slow, deliveries given up).
    (interest: with the planks item above)
- **Bugs: the hunger low also moves with timing.** The pond swim (one trip an hour longer) put the
  lowest hunger meter at 3-29 on seeds 1-10, and a control with only a longer pond wash at 4-15:
  any trace of the hunger low has to follow one seed's game, not compare runs.
- **Bugs: the failures left.** 183-290 failed or abandoned tasks a game after run 1's fix, about 3-4 a
  day. The largest kinds: `deliver/pick` 14-64, `fish/fish-deck` 23-40, `build/mine`, `gather/mine`,
  `build/till`, `chop/buck`. Trace each with a failure tracer (run 1's scratch `failwhy.mjs` prints
  the step, its tool and who held it). (interest: medium; cost: a session)
- **Done 2026-12-11 (step E2), the next item kept for its history:** a paused task whose tool another settler
  holds or is out with now gives way when it would resume (`brain.js jobTask`, a `giveway` message: 18-31 a
  game), and a path job is planned only with a free tool (`pathWork`, `toolFree`). Tool-held failures are
  gone from seeds 1-6 by day 70; failed tasks 24-85 a game (115-262 on 845584c). Not measured: whether
  claiming the tool from the plan would do better.
- **Done 2026-12-11 (step E2), a check that counted too little:** `drive-colony-sim.cjs`'s "every standing
  tree is a plant" counted only the base plants, so a standing tree with limbs cut off (drawn as its extra
  plant grown without them, tag `kind:v:cK`) read as missing (4,635 of 4,636) once E2's faster start had one
  at the moment of the check. The row now counts those too and reports them as `cut`.
- **Bugs: two deliveries race for the last pieces in the stack** (found by step E2's soaks, 2026-12-11).
  `deliver/pick` is now the largest failure (20-52 a game, seeds 1-6; 7-23 before, with less building): two
  settlers plan a delivery to the same site from what the stack holds, and the second finds it taken at the
  stack (`FX.takeStock` returns false). Count what is on its way in the plan (`deliver`'s `est`), or let the
  second take what is left for another wanted thing. (interest: medium, the largest failure left; cost: an
  hour)
- **Bugs: a paused task claims no tool** (found by `/colony-testbed` 8c-i½'s soak, 2026-12-09). `brain.js
  claimed()` reads only the task in hand, so while a chop, path or fishing task waits in its settler's plan
  (a meal, a night, a load set down) another settler takes its axe, tiller or spear, and the task fails
  "tool held" on resuming. Most of the "tool held" failures in both builds are on resumed tasks (seed 7:
  the tiller 23 of 45, the spear 26 of 26). 8c-i½ freed the hours settlers spent dragging logs, so they
  meet it more (failure rate median 4.15% to 4.3%, 7.4% on seed 6). Claiming the tool from the plan too
  might starve the others overnight; or the resumed task could swap its tool step for one still free, or
  give way. Measure both. (interest: medium-high, the largest kind of failure left; cost: a session)
- **Debt: kindling without bounds.** K4-K8 logs reach 1,800-2,700 a game by day 70 (seeds 1-10):
  limbs are cut up whatever the stack holds. Measure the frame time on a day-70 save before deciding
  on a cap. (interest: medium; cost: an hour)
- **Pace: paths wait on 8 ft small logs.** The pond's path is gravelled far ahead of its edging. Its
  last stage needs two S8 logs a stretch (308 on seed 3's), and they come slowly. A tuning question
  for the CD's eye, not a bug. (interest: low-medium; cost: an hour)
- **Tests: a cheap food gate.** The soak measures food and hunger in about 50 s for ten seeds, run in
  parallel. Decide whether a short version (seeds 1-3 to day 40) belongs in `gates.sh`, or stays in
  `/colony-testbed` Step 5. (interest: medium; cost: an hour)
- **Debt: the giant closures.** `render.js makeRenderer` is 994 lines (73 KB); `brain.js makeTask` is
  a 313-line switch. They are the hottest files (27 and 10 changes in 60 days). Split them only with a
  reason in hand, such as a feature that needs a seam. (interest: medium; cost: more than a session)
- **Tests: one soak run that did not repeat** (found by `/colony-testbed` 8c-ii(b), 2026-12-10). Seed 4's 70-day
  soak, run beside the full test suite, gave 122 failed tasks against the 135 that 16 other runs gave on that
  build and on acfc019. Some of those runs were in parallel. A side-by-side `step()` of the two builds to day
  70 found no difference, and no sim module reads a clock or `Math.random`. Is something in the soak harness
  or a cache keyed by object lifetime (the WeakMaps in `sim.js`, `pier.js`, `patches.js`) order- or
  load-dependent? If the soak is not deterministic, its restore check could report a drift that is not
  there. (interest: medium-high, the soak is the ship gate's judge; cost: an hour, running the same seed
  many times)
- **Pace: cabins are slow and seldom wanted.** With one cabin by the pond, a second was never offered in
  30 days (seeds 1-6, 1-2 rough nights a month), and offered by hand it took about 40 days to build (212
  materials, 20 hours). A tuning question for the CD's eye. (interest: low-medium; cost: an hour)
- **Debt: buildings are not on the walking map.** Cabins are walked round by `sim.js roundCabins` /
  `cabinRoute` (corners and the door), a patch over every path; the lean-tos, stalls and stores are still
  walked through. Putting buildings on the nav grid would serve all of them, but it costs re-pathing when
  one goes up. (interest: medium; cost: a session)
- **Bugs: a settler failing a task they do not have, thousands of times** (found by `/colony-testbed` E1's
  baseline soak, 2026-12-10, on the build before E1, 83186d5, seed 11): 14,047 failed tasks to day 70, 13,714
  of them with no task in hand when the step ran (`?` in the soak's "by what"), 5,600 on day 53 alone, and
  114 `chop/?`. The E1 build's seed 11 did not hit it (its game plays out differently), so it is latent, not
  gone. Replay 83186d5 seed 11 to day 51 in a scratch worktree and see which settler fails what each tick.
  The soak stayed GREEN through it: a failure storm is not one of its FAILs. (interest: high, a stuck
  settler a watcher would see; cost: an hour)
- **Tests: the pier drive row fails on 3% of islands** (found by `/colony-testbed` E1, 2026-12-10).
  `drive-colony-sim.cjs` plays whatever island the page's `Math.random` picks, and 9 of islands 1-300 (22,
  71, 75, 83, 92, 115, 208, 280, 285) have no pier site (`pier.js pierPlan` returns null), so "the pier is
  drawn as it is built" reads `{"none":true}` and goes red about one gate in 33. Pin the suite's island to a
  seed (a `?seed=` the page honours, or `api.newGame(seed)` before the pier rows), or build the row's own
  island. (interest: medium, a red gate now and then; cost: an hour)
- **Pace: seed 37 never finishes phase 1** (found by E1's held-out check, 2026-12-10; the same on 83186d5):
  `run.mjs --from 31` finishes 29 of 30, with Ada at energy 0 and 51-97 collapses. Phase 1 is meant to
  finish on every island (ADR 0002 keeps that), and `run.mjs` 30/30 checks only seeds 1-30. (interest:
  medium-high; cost: an hour to trace)
- **Debt, small: copiers stamp zmhstudio's HEAD**, not the commit the file came from, so
  re-vendoring an unchanged kit rewrites its headers (31 files on run 1). A copier could keep the old
  stamp when the body is the same. That is a change to the 8 `tools/vendor-*.mjs`. (interest: low;
  cost: an hour)

## Runs

### Run 1 - 2026-12-08, whole survey (no focus)

**Found** (A hotspots, B running game, C perf, D tests, E vendoring, F context):
- A: `render.js`, `sim.js` and `brain.js` are the hotspots, 96, 90 and 68 KB with 27, 15 and 10
  changes. Two dead exports (`sim.js acrossOf`, `structures.js partsAt`); a doc line still credited
  `partsAt` with drawing the buildings.
- B1 (high): **a loaded save drifted from the game it saved.** Work steps held the live tree, rock,
  bush, fire or settler they faced. A save copies them, so after loading the copies went stale (seed 1,
  day 20, a day on). It also bloated every save with tree and rock records.
- B2: a path "stuck at 99%" was the soak's own mistake twice over. Goal history was indexed from the
  day the goal joined, and a path's hours run out before its stretches.
- B3 (high): **settlers set off for a tool another had already set off with**: 97-143 failed pier
  fishing trips a game, and many failed chops and bucks. Failed or abandoned tasks were 353-597 a game.
- B4 (high, docs): the paths section claimed the store "stays at 33-64 meals after day 12". It came
  from samples every fourth day; every tick showed 0-31.
- B5: a plank log on the sawhorses was lost if its task broke off before planing. Real but rare: 0
  lost in seeds 1-3 to day 45; the code's own comment said otherwise.
- B6: kindling without bounds (above).
- C: no number over budget (below).
- D: no test was flaky over the run's repeats. One row went stale (the pier save scene, saved at a
  fixed day that the faster camp had passed). No suite played whole games past phase 1.
- E: all 48 vendored files match zmhstudio 4377d9a byte for byte (bar the commit stamp). No copier
  had a check mode.
- F: three stale status lines (root `CLAUDE.md`, the context file's status, a known limit saying phase
  2 had nothing to build); the context file's size (above).

**Fixed** (site repo, commit "fix(colony-sim): saves that restore exactly, tools claimed for the
trip, ... (/colony-harden run 1)"; zmhstudio untouched):
- B1: a step keeps only the `{x, z}` it faces (a settler to face goes by id). Behaviour is the same:
  a normalised-snapshot hash over seeds 1-3 at day 30 is identical before and after. Seed 1's save
  now plays a whole day identically. Row: *a work step faces a point {x, z}, never a live object*.
- B3: `toolFree` counts a tool as taken while another settler's current task still has a step that
  needs it. Failed or abandoned tasks went from 353-597 to 183-290 a game (seeds 1-10), pier fishing
  failures from 97-143 to 23-40. Phase 1 medians: 12.5 days (was 12.8) on seeds 1-30 and 12.0 (was
  13.5) on held-out seeds 31-60. Row: *a settler walking out to fish holds the spear for the trip*.
- B5: the log on the sawhorses stays with the task (`T.horses`) and is left as a pile if the task
  breaks off. Row: *a plank task broken off with the log on the sawhorses leaves it lying by the
  bench*.
- B4 and F: the docs corrected. The two dead exports deleted. The pier save row saves once a third
  is up, not at day 3.
- Tools: `tools/soak.mjs` (whole games with invariants, food, hunger, failures and goals),
  `tools/vendor-check.mjs`, `tools/dead-exports.mjs`. `/colony-testbed` Step 5 now runs the soak and
  the vendor check.
- Every new row was negative-tested through `negtest.sh` (scan green). So were the soak's restore
  check (it found B1) and the vendor check (RED on a hand-edited `anim-rig.js`).

**Measured** (Step 3 C, each taken alone on the CD's PC):
| | before (6da3196) | after |
|---|---|---|
| headless ms a game day, seeds 1/2/3, days 0-10 | 154 / 102 / 91 | 146 / 99 / 147 (seed 3 plays out differently) |
| headless ms a game day, seeds 1/2/3, days 30-40 | 231 / 228 / 242 | 228 / 223 / 260 |
| `build.mjs` | - | 247 ms, `index.html` 1,293,378 bytes |
| live page frame time (frame-budget.cjs, camp view, real GPU) | - | median 16.7 ms, p95 16.8, 0/149 over |
| `test-sim.mjs` alone | 200 rows | 203 rows, 76 s |
| `drive-colony-sim.cjs` | 66 | 66 |
| soak, seeds 1-10, one process a seed in parallel | - | 44-49 s a seed |
| failed or abandoned tasks a game (seeds 1-10) | 353-597 | 183-290 |
| food after phase 1, store's low / lowest hunger meter | 4-30 meals / 0-14 | 0-31 meals / 7-30 |
