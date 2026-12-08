# /colony-harden run log

One entry a run of `/colony-harden` (`.claude/commands/colony-harden.md`), newest last: the focus,
the scored findings, what was fixed (commits in each repo), the numbers of its Step 3 C taken the same
way each time, and the **Carried over** list the next run starts from.

## Carried over (the next run starts here)

Seeded on 2026-12-08, before the first run, from what the phase 2 step 6 session (paths) saw but did
not fix:

- **Bugs: repeated task failures.** Seed 2 logged about 190 `fail` events in 18 game days of phase 2
  (days 26-44). Which tasks, and is a settler retrying the same impossible thing? (interest: high,
  a watcher sees settlers dithering; cost: a session)
- **Bugs: a plank log lost when its task breaks off.** `FX.ripLog` drops the large log off the
  carry as it goes on the sawhorses, so a plank task broken off after that step (a need, the end of
  the day) loses the log without planks (`sim.js takePlankLog` / `ripLog` / `makePlanks`); seen on
  seed 1 in the pier scene, where planks tasks often ended at step 5 of 6. (interest: medium;
  cost: an hour)
- **Debt: stock without bounds.** Kindling (`K*`) logs reach 1,000-1,250 on seed 2 by day 36:
  limbs are cut up whatever the stack holds. A buffer cap, or limbs left where they fall once the
  stack is full? (interest: medium, perf and the storage pile drawing; cost: an hour)
- **Tests: promote the scratch runners.** `paths3.mjs` (whole games, per-day path stages, food and
  hours by task) and `food2.mjs` (events and per-settler hours over a window) measured what
  `.claude/colony-sim.md` § Paths quotes; neither is in `games/colony-sim/tools/`. (interest: high
  for every tuning session; cost: an hour)
- **Tests: the whole-game food measurement is not a gate.** The rule "the food store stays above
  about 30 meals after day 12 on seeds 1-6 with paths" is measured by hand (about 20 minutes);
  decide whether a cheaper proxy belongs in `test-sim.mjs`. (interest: medium; cost: a session)

## Runs

*(none yet)*
