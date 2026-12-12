# ADR 0002: Colony Sim moves toward the emergent design (utility AI, a colony brain, beliefs)

- **Status:** Accepted (CD, 2026-12-10)
- **Scope:** `games/colony-sim/` (its simulation, `src/sim.js`, `brain.js`, `scrum.js`, `comfort.js`,
  `data.js`, the UI that shows a settler's mind, and the headless tools). ADR 0001 still holds: every
  building block still comes from a zmhstudio plugin, and the simulation is Colony Sim's own.
- **The design:** `.claude/colony-sim-2-design.md` (the CD's document, verbatim).

## Context

Colony Sim's settlers decide by rules: a need under a threshold interrupts work (`brain.js needOf`,
`checkInterrupts`, the lessons' numbers), and work is handed out by role from the goals board
(`nextWork`). The board is filled by **hard-coded offers**: one `offerX` function per building
(steps, pier, buckets, the pond camp, the showers, the cabins, the paths), each with its own trigger and
its own place on the board (most "ahead of the paths"). Since 2026-12-09 the CD has pushed it toward
need: the pond cabin offered from the rough nights counted, wishes that move it up, complaints past a
settler's tolerance, and (W3b-2) votes weighed by the sleep they cost, at a morning scrum.

Planning W3b-3 (the shore cabins built) showed the limit. Votes of 1-2 a night lift the cabins 0-3
places by day 70; the four paths and the pond cabin, offered by rule, sit above them. Asked how the
cabins should rise, the CD answered (2026-12-10, verbatim):

> Everything should be voted on and prioritized based on how it impacts the settlers. For example
> settlers are encouraged to explore and they find berries and can walk to gather the berries, or walk
> to the fresh water without a path being built. There needs to be some motivation to build a path so
> it can be prioritized (probably quite low on the list since not having a nice path is not a big
> deal). Leader recognizes that a path would speed up travel and reduce dirtyness (worn path from grass
> to dirt) so the most highly travelled routes that impact efficiency the most (like freshwater to
> beach path) get a higher priority than any other paths, in fact that maybe the only path that gets
> built. Is ok to start a task like a long path and then reprioritize something like cabin above it if
> needed and settlers will switch focus to the higher priority task then later come back to the path
> once it rises again in priority.

> Lets move away from hard coded goals towards need based prioritized construction.

Then the CD gave the Colony Sim 2 design document and said: "Lets start moving colony-sim towards this.
No need to make a separate colony-sim-2. I understand this is a big pivot, so ask questions and lets get
the course corrections in place for now."

## Decision

Colony Sim itself moves toward the design document, one shippable step at a time, the game playable
after each. There is no separate Colony Sim 2 project; the document's "Colony Sim 1 is the asset
workshop" now means the zmhstudio plugins and this game's renderer, which stay.

The CD's four answers (2026-12-10):

1. **Order: foundations, then utility AI, then the colony brain** (the recommended option):
   - **E1. Foundations.** One random stream per system (world, settlers, decisions, weather, ...) drawn
     from the master seed, so a change in one stops reshuffling the rest (the soaks' chaos: one trip an
     hour longer moved every later number). One **event bus** that every notable thing goes through (the
     log, the bubbles, the chronicle, learning, later a storyteller), and a **nudge** entry on it.
   - **E2. Utility AI for personal needs.** Actions advertise what they give; a decision scores them as
     the document's § 6.2 says (urgency curves per need, expected gain, confidence, traits, schedule,
     travel and risk, seeded noise, a weighted pick among the top few), when an action ends or a need goes
     critical. The settler inspector shows the top five options and their scores. Replaces `needOf` and
     the interrupt thresholds.
   - **E3. The colony brain.** The **leader watches colony statistics** (hours walked to water, sleep lost
     and nights rained on, hunger crises, soreness, the routes walked) and proposes **projects** when one
     crosses a threshold; complaints and the scrum's votes are part of what the leader sees. The
     **architect breaks a project into a plan** from recipes (which shelter, how many logs, where).
     Plans become **jobs on a job board**, scored in every settler's utility (priority x skill fit x
     traits x how well their own needs are met). Priority is **need-based**: a path only for a route
     walked a lot, the pond-to-beach one first and perhaps the only one; a begun build can be passed by a
     higher one and picked up later. Replaces the `offerX` functions, `ensureSites`' two-at-a-time and
     the fixed board order. **The shore cabins (W3b-3) are built here**, as the first project the new
     leader proposes from the wet nights.
   - Then **E4 knowledge** (beliefs, below; unsafe berries and sickness; a chronicle), **E5 needs and
     traits** (below; traits as data; skills by practice), **E6 nudge tools** and later a storyteller.
2. **Needs: add soreness and social.** Soreness (comfort) separate from energy (stated in the document:
   chopping all day makes a settler tired and sore; soreness recovers slower), and Social, whose decay and
   recovery traits set. **Mood becomes derived** from the needs. Warmth builds on the tolerance and felt
   temperature already there (W2-W3a): a night past it costs comfort. Safety (assumed in the document)
   waits. **Supersedes** the call that Mood consolidates The Sims' social, comfort and fun
   (`.claude/colony-sim.md` § Meters).
3. **Lessons become beliefs.** Each written lesson becomes a belief with a confidence ("staying up late
   is worth it" 0.6), updated by expected against actual outcome at an INT-scaled rate, and delayed
   lessons are realized by a WIS and INT chance or never. Refusals stay, when a belief is confident
   enough. New beliefs: which berries are safe, where water is, whether traps work. Beliefs are shared
   in conversation, wrong ones included. **Supersedes** the written catalogue of lessons whose numbers are
   learned (§ Lessons learned), which it absorbs.
4. **Controls stay, as nudges.** The goals board's order, a settler's plan order and "Do now" go
   through the event bus as nudges, so a run records them and replays. Ant farm mode is a run with no
   nudges.

Kept from Colony Sim's own decisions (the document's open questions, already answered by the CD): the
same stack (WebGL2 page from `src/`, headless in Node); one shared colony map of what anyone has found;
immortal founders who collapse and are rescued; four newcomers after phase 1; one set of tools that wears
from 100% to 50%; phases rather than an end; fixed founders and seeded newcomers. **Phase 1 must still
finish on every island** (`run.mjs` 30/30), whatever the decision rules become.

## Progress

- **E1, foundations: done 2026-12-10.** Streams per system and actor from the master seed (`sim.js rnd`;
  `keyed` for a one-off fact about a thing), the event bus (`src/bus.js`: the log, the bubbles, the
  chronicle, `listen` for later readers), the CD's controls as nudges (`sim.js nudge`, `sim.nudges` in the
  save, `replay`). Measured: no shift in phase 1 (seeds 31-60, held out: 29/30 and a median of 15.8 days on
  both builds) or in the soaks beyond chaos (seeds 1-12 against 83186d5). `.claude/colony-sim.md`
  § Foundations.
- **E2, utility AI for personal needs: done 2026-12-11.** The CD's four answers (2026-12-11): the design's
  default curve with each lesson moving its knee; critical below the lesson's line (the bedtime is sleep's);
  the job a scored option at a flat duty; mealtimes and bedtime schedule modifiers. `src/utility.js` (curves,
  `criticalNeeds`, `advertise`, `scoreOptions`, `pickOrder`), `brain.js think`, `checkInterrupts` (critical
  only), `learnedNeed`; `needOf` and the soft interrupts are gone. The settler panel's **Thinking** shows the
  top five. The soaks found two tool faults the new routine met far more often (a path job planned with a
  tool another settler was out with, a paused task resumed with its tool gone), both fixed. Measured against
  845584c: phase 1 30/30 on all four `run.mjs` sets (seeds 1-30, 31-60, and the bad player on each: medians
  11.4, 11.3, 11.8 and 11.8 days; before, 16.7 on 1-30, 15.8 and 29/30 on 31-60, 16.7 for the bad player on
  31-60), no collapses for the good player (7 and 57 before); soaks to day 70, seeds 1-6,
  all GREEN, failed tasks 24-85 a game (115-262), the store never under 10 meals (439 and 54 hours on two
  seeds before). `.claude/colony-sim.md` § Deciding. Next: E3.
- **E3a, the leader's projects: done 2026-12-11.** E3 split in two by the CD's answers (2026-12-11): projects
  first, the job board (E3b) next. Priority is one currency, **settler-hours lost a week** that a project would
  win back, proposed past 4 h; the board after phase 1 is ranked by it and shows each project's hours and
  reason, and the CD's drag pins a goal; phase 1's builds keep their fixed order. `src/colony.js`: the leader's
  statistics (routes walked, climbs of the scarp, walks home from the pond, sleep lost at each camp, wet nights,
  fishing from the shore, washing, trips short of buckets), `PROJECTS` in place of the nine `offerX`
  functions and the scrum's ranking, a daily review. The shore cabins (item 9a W3b-3) are built as the first
  project the shore's lost sleep raises. The soaks found two faults, both fixed: two island measures that
  read the live walking map made a restored save play differently (now kept in the save), and a site high on
  the board took materials it would not use for weeks while a passed one waited a plank short (a carrier now
  serves first the site whose next part it is). Measured against 406f1b1: phase 1 30/30 on seeds 1-30 and
  31-60 (medians 10.3 and 11.0 days); soaks to day 70, seeds 1-6, all GREEN, failed tasks 36-110 (24-85),
  the store under 10 meals 0-2 hours; the first shore cabin 98-99% built on four seeds, waiting on planks for
  its beds. `.claude/colony-sim.md` § The leader's projects. Next: E3b.
- **E3b, the job board: done 2026-12-11.** `nextWork`'s role ladders are replaced by a job board: every open
  job (each build site, carrying, the materials the builds lack, food, water, the chores) is an option of its
  own in each settler's utility decision, scored on the CD's answers (2026-12-11): need x fit x needs met, the
  need the job's hours a week squashed, fit 0.7-1.3 from one attribute; roles a soft x1.3 bonus, so anyone
  may take any job; planks a job at the waiting project's hours. A project's hours are the review's; phase 1's
  builds keep their order (24 h, x0.85 down the board); a pin is at least the first build's. Sites open for
  every build goal at once. The goals board lists each goal's open jobs and who is on it; Thinking shows each
  job's parts. Fixed on the way: the stone count let slabs make up blocks, and a settler on a scrap of the
  walking map cut off from the island was routed inside it (an older bug, `nav.js`). Measured against 978d7de:
  phase 1 30/30 on all four `run.mjs` sets (medians 9.9, 10.0, and the bad player 10.4 and 10.9; 10.3, 11.0,
  11.9 and 12.3 before); soaks to day 70, seeds 1-6, all GREEN, failed tasks 60-93 (36-110), the store never
  under 10 meals. Planks are still slow (seed 3's stall buckets waited 30 days for a large log), left for a
  harden pass as the CD asked. `.claude/colony-sim.md` § The job board. Next: W3c (sleeping in the shore
  cabins).
- **W3c, sleeping in the shore cabins (shipped 2026-12-11)**, item 9a's next step on the new brain: each shore
  bed its sleeper's own, given by the leader's own statistic (the most sleep lost under the lean-tos in the last
  week, now recorded by sleeper), and the windows set by the comfort model for whoever is asleep in the cabin, at
  bedtime and when a sleeper wakes past their tolerance. No hard-coded order was added: who sleeps where and
  which windows are open both come from what the nights cost. `.claude/colony-sim.md` § Sleeping in the shore
  cabins. Next: W3d (the lean-tos taken down).
- **W3d, the lean-tos taken down (shipped 2026-12-12)**, item 9a's last step, and the first building the new brain
  takes away: the CD answered "When the leader proposes it", so taking a lean-to down is one more project, scored
  in the same currency (its logs and rope at what they would cost again) and proposed only once nobody sleeps
  under it, then jobs on the job board like any build. This replaced 9a's hard-coded "only once both cabins are
  up". Who sleeps under which lean-to is no longer fixed by settler number: those with no shore bed fill them,
  the big one first. Measured against 9e28dce: soaks to day 70, seeds 1-6, all GREEN; on the three seeds whose
  first shore cabin was finished both small lean-tos came down the next day, and the other three played exactly
  as before; phase 1 30/30 on seeds 1-30. `.claude/colony-sim.md` § The lean-tos taken down. Next: E4 (knowledge).
- **E4a, the lessons become beliefs: done 2026-12-12.** E4 split by the CD's answers (2026-12-12): the nine written
  lessons first (E4a), then unsafe berries and sickness (E4b), then where water is and beliefs shared in talk (E4c).
  Each lesson is a belief a settler holds with a confidence from 0 to 1, moved **both ways** by the design's rule
  (rate x (outcome - expected), the rate INT's): a harm raises it, a delayed one (a poor day after a late night) only
  on a WIS and INT roll, and a risk taken that cost nothing (heavy work on empty or after dark, dull tools in use, a
  late night slept well) lowers it a little, so a settler can slide back into a mistake and learn it again. Its
  number is the lesson's start moved toward its target by the confidence, and refusals come past 50%. The panel
  shows each belief's words, a bar with the percent, what it makes them do and the last thing that moved it; the
  chronicle keeps each learned and each doubted. **The belief store is Colony Sim's own** (`src/beliefs.js`; the
  CD's answer to this ADR's open question). The soaks found that a wash under way blocked even a critical need (a
  hunter walked nine hours to wash with hunger at 0); a wash or a rest now gives way to a meter past its line.
  Measured against e22b8b9: phase 1 30/30 on all three `run.mjs` sets (medians 10.0, 10 and 11 for the bad player;
  9.9, 10 and 10.4 before); soaks to day 70, seeds 1-6, all GREEN, failed tasks 41-112 (52-115), the store never
  under 10 meals; one hunger collapse (seed 1) from the utility AI pricing walks as the crow flies, an E2 weakness
  left for a harden pass. `.claude/colony-sim.md` § Beliefs. Next: E4b (unsafe berries and sickness).

## Consequences

- W3b-3 (the shore cabins built) waited for E3 and was built in E3a; W3b-2's scrum, guidebook and votes carry into E3 as the
  leader's inputs. W3c (sleeping in the cabins) and W3d (the lean-tos reclaimed) follow it.
- Each step replaces old rules rather than adding a second system beside them: a step that leaves both
  running is not done. The suites' rows for the replaced rules are rewritten to the new behaviour, not
  deleted.
- Rule-based tuning (thresholds, the hold on paths while food is low, the fed builds) is re-measured
  under utility scoring; the soaks (seeds 1-6 to day 70) and `run.mjs` are the yardstick, compared with
  the build before each step.
- Readable minds is a requirement of every step: whatever decides is shown (the inspector's top options,
  the leader's statistics and projects, a belief's confidence).
- The simulation stays Colony Sim's own (ADR 0001 already says so). Whether the utility scorer later becomes a
  zmhstudio plugin is not decided; the belief store stays Colony Sim's own (the CD, 2026-12-12).
