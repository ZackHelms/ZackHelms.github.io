---
description: A hardening and cleanup pass over Colony Sim and the zmhstudio blocks it is built from - measure, triage by interest, fix with tests, improve the dev/test process and context, log it, and improve this command from what the run taught
argument-hint: [optional - a focus: "bugs", "perf", "tests", "plugins", "context", "debt"; empty = all, time-boxed]
---

# /colony-harden - a hardening sprint for Colony Sim and its zmhstudio blocks

Arguments: `$ARGUMENTS` - an optional focus (one of the survey areas in Step 3). Empty means the
whole survey, then the best-paying fixes that fit the run.

This is the sprint an agile team takes now and then to pay down technical debt, chase lingering
bugs, speed things up and make its own way of working better. It is **not** feature work: nothing the
CD has not asked for is added, and no design call is changed (a design question found on the way
goes to TODO.md as a Needs-Zack item). It spans two repos, like `/colony-testbed`: this one and
`../zmhstudio`, and the same rule holds (ADR 0001): a fix to a block that comes from a plugin is made
in the plugin first, with its tests, then vendored unchanged.

## Why it is shaped like this (the research behind the first draft, 2026-12-08)

- **A hardening sprint is a fallback, not a dumping ground.** Scrum practice calls a sprint that
  exists to clean up afterwards an anti-pattern when it replaces keeping the debt small as you go:
  it hides the cost of the debt and invites more. So this command does two things: it pays some debt
  down, and it **finds what let the debt in** and changes the everyday process (`/colony-testbed`,
  the gates, the context files) so less comes in next time. Step 7 is where that happens.
- **Pay the debt with the highest interest first.** Debt in code nobody touches costs little; debt
  in a file changed every week is paid again on every change. Rank by **hotspots**: how often a file
  changes (git history, a proxy for the interest rate) times how big or tangled it is (Tornhill's
  method). Bugs the CD would see, and anything that makes a session slower or wrong, also count as
  interest.
- **A test suite is only as good as the bugs it can catch.** Mutation testing measures that; this
  repo's equivalent is the negative test (`negtest.sh`): break the rule, the row must go red. Rows
  never seen to fail, rows that fail by timing (flaky) and rows that skip are debt in the test suite.
- **Measure before and after.** Every perf or speed claim is a number taken the same way twice.

Sources: scrum.org forum on hardening sprints; TechTarget, "Hardening sprint: Scrum anti-pattern or
necessity?"; Atlassian on technical debt; InfoQ on Tornhill's hotspot prioritisation and Software
Design X-Rays; the flaky-test and mutation-testing literature (Shi, Bell and Marinov, ISSTA 2019).

## Step 1 - Both repos present, clean and up to date

Exactly as `/colony-testbed` Step 1 (`.claude/commands/colony-testbed.md`): `git status --short`,
branch, `git fetch`, `pull --ff-only` in this repo and in `../zmhstudio`; stop and ask the CD if
either has uncommitted changes, is on another branch, or will not fast-forward. Never stash, reset or
discard. Print one line per repo.

## Step 2 - Read the context and the last runs

1. `.claude/notes/colony-harden-log.md` - every earlier run: what was found, fixed, deferred and
   measured. Start from its **Carried over** list.
2. This file's § Lessons from earlier runs (at the end) - follow them.
3. `.claude/colony-sim.md` (pipeline, Measured, Known limits, Calls made), ADR 0001 and its gap list,
   TODO.md § Colony Sim, zmhstudio `TODO.md` § Colony Sim as the plugins' testbed.
4. The skills of the plugins Colony Sim vendors (zmh-3d island and boats and hand tools, zmh-anim,
   zmh-materials, zmh-flora, zmh-vfx, zmh-synth, zmh-sky) - only the parts the survey touches.

## Step 3 - Survey: measure, do not guess

Run each area (or only the `$ARGUMENTS` focus) and write every finding as one line: **what, where,
evidence (a number, a log line, a failing row), interest (who pays and how often), rough cost**. Keep
the raw output in the scratchpad. Run the heavy suites **alone** (the timing rows fail under load).

**A. Hotspots** - changes per file over the last 60 days times its size, for `games/colony-sim/src/`
(Colony Sim's own files, not vendored ones) and for the zmhstudio plugin files it vendors:
`git log --since=60.days --name-only --format= -- <dir> | sort | uniq -c | sort -rn`, then the size
in **bytes** (`wc -c`: these files have long lines, so line counts rank them wrong). In the top five,
look for: functions over ~150 lines, the same rule written in two places (one helper, two copies
drifting), comments whose numbers no longer match the constants, private helpers duplicated across
modules. Dead exports: `node games/colony-sim/tools/dead-exports.mjs` (exit 1 if any is unused).

**B. Bugs in the running game** - whole headless games on seeds 1-10 to day 70 with
`node games/colony-sim/tools/soak.mjs --seeds <s> --days 70`, one process a seed in parallel (about
30-50 s each; `run.mjs` stops at phase 1). It reports most of the list below; look at what a watcher
would see as wrong. **Trace a finding before fixing it** (a scratch runner printing the thing every
few game hours): two of run 1's six findings were the measuring, not the game.
- tasks that fail over and over (`events` of type `fail` per task kind per day: a high, steady count
  is a settler trying the same thing all day), settlers idle or resting most of a day with work open;
- a meter, a stock or a store pinned at 0 or growing without bound (seed 2's 1,250 kindling logs in
  phase 2 were a symptom);
- a goal that stalls (progress flat for days) and why;
- `validateSnap` on a snapshot every game day; NaN or non-finite numbers anywhere in state;
- a save taken mid-game restoring to the same `simHash` a day later;
- in the browser: page errors, console warnings, a ten-minute run at 16x, and screenshots of the
  newest features at dusk and at noon (`shot-*.cjs` in the scratchpad).

**C. Performance** - the same numbers every run so the log can compare them:
- headless sim: ms per game day, seeds 1-3, phase 1 and phase 2;
- page: `index.html` size, build time, time until the flora worker is done, triangles and draws in
  the camp view (`R.frame(...).mat`), and frame time on a live page (`.claude/scripts/frame-budget.cjs`,
  without the swiftshader flags, as games/CLAUDE.md § Measuring frame cost says);
- test time: `test-sim.mjs` per section, `drive-colony-sim.cjs`, `gates.sh`.

**D. The tests themselves**
- rows never negative-tested: for each row added since the last run's log, break its rule through
  `negtest.sh save|restore` and confirm it goes red (`negtest.sh scan` at the end);
- flaky rows: run `test-sim.mjs` twice, and once under load; a row whose result changes is flaky -
  make it wait on state, not time, or measure something that does not depend on the machine;
- vacuous rows: a row that can pass because its scene never reaches the rule (an empty list, a
  `||` that excuses the case, a timing accident; this happened three times on 2026-12-08: no snares
  set, the hunter scouting instead, a spear left in another settler's hand);
- slow rows: the five slowest sections, and whether a smaller scene would prove the same rule;
- scratch harnesses from recent sessions (`paths3.mjs`, `food2.mjs` and the like) that were used to
  measure something the docs now quote: promote the useful ones into `games/colony-sim/tools/` with a
  usage line, so the next measurement is one command.

**E. The plugins and the vendoring**
- `node games/colony-sim/tools/vendor-check.mjs`: every copier run against `../zmhstudio`, compared
  with `src/` (the commit stamp left out) and put back. RED means a plugin moved on or a vendored file
  was edited by hand: re-vendor with the copier, run the suites;
- ADR 0001's gap list: blocks still written in Colony Sim that a plugin should own; pick at most one
  small one to move if the run has room (otherwise it goes on the carried-over list);
- each plugin's own tests and library `--check` gates still green in zmhstudio;
- the plugin skills: does what Colony Sim learned about using the block appear in the plugin's
  skill (ADR 0001 rule 4), or only in `.claude/colony-sim.md`?

**F. Context and process** (wider than `/zmh-producer:refine-context`, which folds in one session)
- `.claude/colony-sim.md`: claims that no longer match the code (file names, constants, counts,
  measured numbers), sections that grew past what a session can read (split or compress; the
  always-useful parts first), duplicated text between it, `games/CLAUDE.md`, the ADR and TODO.md;
- `CLAUDE.md` and `games/CLAUDE.md` Colony Sim entries: still true, still short;
- `/colony-testbed` and this command: steps that sessions skip, get wrong or repeat by hand (read the
  recent session notes and commits for the same fix made twice), and gate or tool gaps that cost time
  (a check that should be a script, a script that should be a gate);
- the notes in `.claude/notes/` about Colony Sim: anything a skill or standard should hold instead.

## Step 4 - Triage

Score each finding: **interest** (a bug the CD sees or a wrong result: high; slows every session:
high; slows some sessions: medium; cosmetic or rare: low) against **cost** (an hour, a session, more).
Then pick, in order: bugs the CD would see; anything that makes the suites lie (vacuous, flaky,
untested rows); high-interest hotspots; perf where a number is over budget; process and context. Fit
the pick to the run (time-box: what can be fixed, tested and shipped today); everything else goes to
the log's **Carried over** list with its score, and the costly ones to TODO.md § Colony Sim as items.
Print the scored list and the pick before fixing anything.

## Step 5 - Fix, each with a test

- One finding at a time: reproduce it first (a failing row, a number, a screenshot), fix it, prove the
  row goes green and, broken again through `negtest.sh`, red.
- A fix in a vendored block is made in zmhstudio first (code, tests with negatives, library entry,
  README, skill), pushed, then vendored unchanged (`tools/vendor-*.mjs`). Never hand-edit a vendored
  file or the generated `index.html`.
- Refactors change no behaviour: the whole-game `simHash` over seeds 1-3 to day 30 must be identical
  before and after, unless the refactor is a bug fix and says so. A fix that changes only what is
  saved (not what happens) is proved the same way on a normalised snapshot: hash it with the changed
  field mapped to its new form, before and after (run 1: `face` objects reduced to `{x, z}`).
- A fix that changes behaviour is measured both ways in one tree: break it back through
  `negtest.sh save`, run `run.mjs` on seeds 1-30 and 31-60 and `soak.mjs` on seeds 1-6, restore, run
  them again. Quote both sets.
- A behaviour change (a fixed bug that changes the game) is re-measured on seeds 1-6 and the numbers
  quoted in `.claude/colony-sim.md` § Measured are updated.

## Step 6 - Verify, record and ship

- `node games/colony-sim/build.mjs`; `test-sim.mjs` alone; `drive-colony-sim.cjs`; the plugin suites
  touched; `.claude/scripts/gates.sh` alone; screenshots of anything visual.
- Append a run to `.claude/notes/colony-harden-log.md`: the date, the focus, the scored findings, what
  was fixed (commit per repo), the before/after numbers of Step 3 C, and the new **Carried over** list.
- Update `.claude/colony-sim.md`, the ADR gap list and both TODO.md files where the run changed them.
- Stamp the page (`.claude/scripts/stamp-badge.sh games/colony-sim/index.html`) and read the badge
  back from the file. Push per `CLAUDE.md` § Git workflow (fetch, `HEAD..origin/main` must be 0 right
  before the push, merge into a branch, never on main), zmhstudio first, and check the Pages deploy.

## Step 7 - Improve the process, and this command

A retrospective, kept short and acted on:
1. **What let the debt in?** For each bug fixed, name the step of `/colony-testbed` or the gate that
   should have caught it, and change that step or gate (a check in the command, a row in a suite, a
   rule in a skill). A bug class fixed twice gets a test or a script, not a sentence.
2. **What did this run waste time on, and what found the most?** Edit this file: move the
   high-yield checks up, cut or shorten the ones that found nothing twice in a row (say so in the
   log, so the cut is visible), add a check for any class of problem found by luck. Keep the edits
   small and record each in § Lessons below with its date.
3. **Plugins**: anything learned about hosting a block goes in that plugin's skill (ADR 0001 rule 4).

## Step 8 - Report

Short, for the CD: what was found (counts by area), what was fixed and how it shows in the game,
the before/after numbers, commits in each repo, test and gate lines, the badge, what was carried
over, and what this command changed about itself.

## Lessons from earlier runs

*(Each run adds dated lines here in Step 7. The first draft is from 2026-12-08, shaped from the
phase 2 step 6 session, whose bugs were found the hard way: a path starving the pier of large logs, a
food hold that let seed 2 sit at 0 meals for weeks, three test rows that could not fail.)*

- **2026-12-08, run 1 (whole survey).** Whole games past phase 1 found what no suite did: a restored
  save that drifted (steps held live trees, rocks and the fire, which a save copies), and settlers
  walking out for a tool another had already set off with (half of all failed tasks). So B is
  `soak.mjs` now, and `/colony-testbed` runs it before shipping a step that changes the sim.
- **Same run: measure minima every tick, not on samples.** The docs said food "stays at 33-64 meals
  after day 12". That came from a runner that looked every fourth day; every tick showed dips to
  0-6. Then trace before fixing: the soak's first goal history was indexed from the day a goal joined
  the board, and a path's hours run out long before its edge logs come. Both looked like a path stuck
  at 99%.
- **Same run: scenes keyed to a fixed day go stale when the camp gets faster.** The pier save row
  saved at day 3. After the tool fix the pier was done by then, and the row failed for that reason
  alone. Key a scene to state (a third of the pier up), as the repo's rule on waiting already says.
- **Same run: put scripts in files.** A `node -e` inside the bash tool lost the `` from a regex,
  and the dead-export finder called every export dead. The finder, the soak and the vendor check now
  live in `games/colony-sim/tools/`.
- **Same run: look at `git status` for the whole repo after any tool that writes files.** The copiers
  also write `tools/anim-snaps.mjs`. The first vendor check put back only `src/` and left that file's
  stamp changed, and only `git status` before the commit showed it.
