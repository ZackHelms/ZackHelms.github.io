# Colony Sim — design and context

`games/colony-sim/`. CD commission 2026-11-26, designed in a brainstorm the same
day. **Status (2026-12-09): phase 1 built (first draft 2026-11-26, see § As built); phase 2 built (the
rowboat, rope, the crate's tools, the pier, exploring, paths, water and buckets); phase 3 under way (the
pond camp's fire, shower stalls and cabin, and loads set down when a need takes over; TODO.md § Colony
Sim); 8c-ii, sleeping in the cabin, next.**

**Course correction (CD, 2026-12-10): Colony Sim moves toward the CD's emergent design**
(`.claude/colony-sim-2-design.md`, verbatim; ADR `.claude/adr/0002-colony-sim-moves-toward-the-emergent-design.md`):
utility AI for each settler's needs, a colony brain (the leader's statistics -> projects -> the architect's
plans -> a job board, need-based priority in place of hard-coded offers), beliefs with confidence in place of
the lesson catalogue, soreness and social as needs with mood derived, and the CD's controls as nudges through
one event bus. "No need to make a separate colony-sim-2." Steps E1-E6 in TODO.md § Colony Sim (E1, the
foundations, done 2026-12-10: § Foundations); each replaces
the rules it covers, so sections below that describe those rules (§ Meters' mood, § Lessons learned) are the
current build until their step lands, not the direction. Since E3a (§ The leader's projects) the build sections'
`offerX` triggers are gone: each of those goals is now a project the leader's review proposes on its hours a week.

**Commands:** `/colony-testbed` moves a building block into a zmhstudio plugin or builds the next
roadmap step plugin-first; `/colony-harden` is the now-and-then hardening and cleanup pass over
Colony Sim and its plugins (its runs and carried-over findings: `.claude/notes/colony-harden-log.md`).

**The CD's go-ahead (2026-11-26), verbatim in substance:** "Use your best judgment to
proceed with a first draft of the game. Make any decisions on your own without
consulting me. Figure out something for phase one that works, and I will review it
later." Also:
- **Graphics can be rudimentary, "like Minecraft for now".** Blocky terrain and
  props are fine; realism is a later pass.
- **Bodies: Combat Simulator's capsule body parts are fine for now**; vary clothing
  colours so people are easy to tell apart. **Superseded 2026-12-04 (CD: "Use mesh for
  colony sim")**: settlers are zmh-anim's skinned mesh v1, posed on the GPU (§ The bodies).
- **Tuning is Claude's job for now** (through data files and the headless runner).
  The CD may later want in-game controls for tuning specific things.
- **Everything after phase 1 is on the back burner** and undecided: how many
  settlers, which technology and buildings unlock and why (bigger settlements,
  faster travel across the island, safer hunting of dangerous animals, a tech tree).
  Steps CS-4 to CS-7 below are placeholders, not decisions. Do not build toward a
  particular phase 2 beyond keeping the code open to it.
- Phase 2 settler count is undecided; build the rig and sim so ~10 settlers are
  cheap, and do not pay for 100 now.

**Standing rule: built from zmhstudio plugins (CD, 2026-12-06; ADR
`.claude/adr/0001-colony-sim-built-from-zmhstudio-plugins.md`).** Every building block - mesh,
texture, material, plant, figure, motion, tool, effect, sky, sound - comes from a zmhstudio plugin,
vendored unchanged; a block Colony Sim needs and no plugin has is built in the plugin first (with
its library entry and tests), then vendored. Colony Sim keeps the simulation, the UI and the glue
that places blocks in its world, and is the plugins' testbed. What is still its own, and the order
it moves upstream: TODO.md § Colony Sim. **Colony Sim 2** (the CD designs the island and the settlers'
natures and watches) is no longer a separate game: since 2026-12-10 Colony Sim itself moves toward it
(above).

Everything below marked **CD** is the CD's own decision, in or near their words.
Everything marked **call** is a proposal made during the brainstorm that the CD did
not object to, or a builder's call made while writing this up; the CD can overrule
any of them.

## What it is, and why

An island colony the CD mostly **watches**. Four settlers, picked by the group
funding their expedition for a well-rounded set of skills, land on an island and
work together to survive and then thrive: a camp, buildings, tools, food, and later
new settlers, special materials from caves, electricity and power tools.

**The point (CD):** "primarily a simulation where we fine tune the behaviors,
attributes, equipment, etc of the settlers in order to meet their objectives with
some struggle (not too easy and not too hard for phase 1 so it is actually
interesting)." The fun is watching emergent, believable behaviour; the work is the
CD and Claude tuning it. So the simulation must be **measurable**: it runs headless,
many seeds at a time, and reports numbers (see § Testing and tuning).

### Goals
- Watchable, believable settlers: real-looking people on the Animation Rigs
  skeleton, doing visible work (chopping, carrying, cooking, building, sleeping).
- Settlers with individual minds: preferences, goals, fears, strengths,
  weaknesses, D&D-style attributes, and **lessons learned from experience** that
  change what they do next.
- Observability: free camera, follow-a-settler, and a settler panel listing their
  traits, meters, current task with subtasks, and what they plan next.
- Light control that can help or hurt: colony goals, task reordering, and later
  direct orders.
- A long arc in phases (below), each a struggle that is tunable and measured.

### Non-goals (for now)
- Not a city builder: no free-form building placement by the player; the
  architect settler decides where things go (the CD may later get control C over
  this, see § Controls).
- No combat game: attacks exist (fauna later) but the player never fights.
- No multiplayer, no phone-first layout (CD: "Build for pc view").

### Anti-goals (would make it a failure even if it works)
- Settlers that teleport, slide, or snap: the Animation Rigs motion quality is the
  reason to zoom in.
- Phase 1 that can fail on its own, or that is a foregone stroll (CD: always
  succeeds, with struggle; number of days varies).
- A run that cannot be replayed: same seed, no input, must play out identically.
- Helper text on the play surface (repo rule, `games/CLAUDE.md` § Discovery over
  instruction): explanation lives behind ⓘ / ⚙ panels.

## The settlers

### The first four (CD)
1. **The leader.** Project manager; sees the big picture and keeps everyone on the
   critical path. Stays in the safety of camp: cooking and cleaning up after meals,
   moving loose items to storage, cleaning, discussing issues with others, cheering
   people up, resting to keep their own mood at its peak so they can support
   others, and **assigning and adjusting everyone's tasks** as things progress. Owns
   the colony goals (§ Controls A).
2. **The gatherer.** Strong, high endurance: chops trees, mines rock and ore,
   hauls materials.
3. **The hunter.** Hunting, trapping, fishing, foraging: the food supply.
4. **The architect.** Designs, plans and builds.

They are **immortal** (CD) and carry a **perseverance** skill: at 0% in any meter
they walk themselves, slowly, back to camp. They have above-average INT and WIS
(CD), accumulate the most lessons, and later **teach** them to newcomers (CD).

**call:** names, appearance, and each one's preferences, goals, fears, strengths
and weaknesses are proposed by the builder in step 1 and shown to the CD at that
step's playtest. Draft direction: fears that matter on this island (deep water,
heights, the dark, being alone), preferences that tug against the plan (a
favourite job, a favourite food, a sleeping spot), and a weakness each that makes
one task slower or riskier.

### Attributes (CD: "d&d style")
STR, DEX, CON, INT, WIS, CHA on a 3-18 scale (**call**: 10 is average; the four
start 12-16 in their role's stats). **INT and WIS set how fast a settler learns
lessons** (CD). **call:** STR drives carry load and chop/mine speed, DEX craft and
trap speed, CON endurance (how fast energy drains under work) and injury
resistance, CHA how much the leader's cheering and teaching lifts others.

### Meters (CD)
Health (physical injury), energy, hunger, thirst (2026-12-08, shown as "Water"), mood, bladder/bowel,
cleanliness. **Mood** consolidates The Sims' social, comfort and fun (CD). **Superseded 2026-12-10 (ADR
0002, step E5):** soreness (comfort) and social become needs of their own and mood is derived from all of
them; until E5 lands the game still works as described here.

**Thirst (CD, 2026-12-08):** full to empty in about two days, faster at heavy work; at 0 a collapse,
as hunger (see § Water).

| Level | Meaning (CD) |
|---|---|
| 0% | non-functioning; needs rescue (see § Collapse, rescue and death) |
| below 50% | effectiveness in related activities drops |
| 50-80% | normal range, standard effectiveness; achievable with standard things |
| 100% | +20% productivity; needs special items, skills or circumstances |

Mood 10% reads "depressed", 80% normal, 100% very happy (CD). Default for every
meter (CD: "lets make this the default for now").

**call:** effectiveness is linear within each band: 0% at 0, 100% at 50 (so 25%
gives about half speed), flat 100% from 50 to 80, rising linearly to 120% at 100.
Each activity reads the meters related to it (chopping: energy, health, hunger;
teaching: mood, energy) and takes the product or the minimum (builder's call,
measured).

**Bathroom (CD):** two pees and one poo a day (kept since step E2 by slower bladder and bowel rates: § Deciding). **call:** before a latrine exists
they go off into the bushes out of view, at a small mood cost; the latrine is an
early architect project. At 0% bladder/bowel they **have an accident**: a big
cleanliness and mood drop, the meter resets; never a collapse (CD agreed).

**Cleanliness (CD):** at least one bath every 3 days; bathing in the ocean reaches
at most 70%. **call:** higher needs the waterfall pond (once discovered) or later a
bathhouse. At 0% cleanliness mood falls faster and illness becomes more likely;
never a collapse (CD agreed).

**Energy (CD):** recovers with a good night's sleep, caffeine, rest/relaxing or a
nap. A settler who collapses from exhaustion **sleeps where they are** and wakes at
no more than 50% (CD: "not a great night's sleep, but better than nothing").

### Lessons learned (CD)
Settlers learn what is optimal **by trial and error**. CD's example: pushing too
hard costs sleep, which spoils the next day, and eventually they learn not to.
Another: the hunter ranges too far as food near camp thins, comes back injured,
learns from it, and next time forms a **hunting party** with several settlers and
the gear they now know they need.

- **Superseded 2026-12-12 (ADR 0002, step E4a, § Beliefs below):** each lesson is now a belief held with a
  confidence, updated by expected against actual outcome both ways; its number is the start moved toward the
  target by the confidence, and refusals come past 50%. The catalogue below (the nine types, their numbers, the
  refusals) stays as the beliefs' data; "learned" now means confident enough to refuse.
- **Since step E2 (2026-12-11)** a lesson's number is the **line** of the need it covers in the utility AI's
  urgency curve (§ Deciding): learning moves the whole curve, so the settler acts earlier, and the line is
  where the need turns critical and interrupts work.
- **call, the data model:** a **written catalogue of lesson types** (trigger,
  remembered cause, effect on planning), as the CD's examples suggest, with the
  **numbers inside each lesson learned from the settler's own outcomes** (how late is
  too late to keep working, how far is too far to hunt alone, how much food a trip
  needs). So what can be learned is authored and tunable, while what each settler
  concludes, and when, comes from their own run. Lessons nobody wrote are out of
  scope.
- A lesson is a remembered cause and effect ("I worked past exhaustion and got
  hurt"; "hunting boar alone near the cliffs went badly"). Once learned, it changes
  how the settler plans and what they will accept.
- **Learning speed comes from INT and WIS** (CD). **call:** each relevant bad
  outcome is a chance to learn, with a probability set by INT/WIS; a lesson may
  need the same mistake two or three times for a low scorer.
- **Refusal (CD):** a settler who has learned a lesson refuses an order that
  repeats the mistake: a **speech bubble / chat box** shares how they feel, and
  they reorder their own list to put the need (sleep, food, mood, bathroom...) at
  the top. Before they have learned it, they obey, and that is how they learn.
- **Teaching (CD):** the four accumulate the most lessons and can share them with
  newcomers. **call:** teaching is a job the leader assigns; CHA of the teacher and
  INT/WIS of the learner set how long it takes.
- Lessons are listed in the settler panel.

### Relationships (call, implied by the CD's rescue rule)
"If they have more friends they are more likely to be found faster" (CD) means a
friendship graph: pairs that work, eat and talk together grow closer; it feeds
mood and how soon and how hard others search for a missing settler. Shown in the
settler panel.

## Collapse, rescue and death (CD)

- **Settler 5 and later** at 0% in a non-functioning meter sit where they are and
  wait for help for **up to one game day**, then die (they disappear) and **every
  remaining settler's mood drops 20%** (never below 10%).
- Someone usually **notices they are missing** at meal time or bed time; more
  friends means they are found faster.
- Health to 0% from an attacker: the attacker leaves them alone, but later in the
  sim it may be dangerous to go and rescue them.
- Someone far from camp may die because others noticed too late to go out, patch
  them up or cheer them up or fix their issue, and bring them back.
- **Carrying** a 0% settler back to camp takes **two** settlers; with a way of
  helping them (a lesson or an item; **call:** first aid learned, later a stretcher
  or crutch the architect builds) **one** settler can patch them up and walk them
  back. May require lessons (CD).
- The **first four** never die: perseverance walks them home (above).
- Exhaustion is the exception: they sleep where they fall (above).

## Controls (CD)

- **A. Goals board** (colony level): you add and reorder high-level goals ("Shelter
  for all", "3 days of food", "Tool bench"). **The leader** turns them into tasks
  and delegates them, adjusting as things progress.
- **B. A settler's list**: their current task with subtasks and progress, then what
  they plan next. You can reorder it ("do this now"); a settler who has learned a
  lesson may refuse (above).
- **C. Direct orders** (select a settler, tap a thing: chop this, go here):
  **unlocked later**, when the leader gains a **micromanage** skill (CD).
- A and B are enabled from the start of phase 1 (CD).
- **The CD's own role:** inviting new settlers and requesting special gear that
  cannot be made on the island. Both are **unlocked by goals** (CD's example:
  complete the phase 1 goals, including 5 beds, and you can invite settler 5).
  **call:** ordered gear and new settlers arrive by **supply boat** at the landing
  beach a few days after the order, an event to watch.

```
A. Goals board (colony)        B. Settler's list
┌──────────────────────┐   ┌──────────────────────┐
│ GOALS          [+]   │   │ <name> · Architect   │
│ 1 Shelter for all ≡  │   │ now  Frame hut  ▓▓░  │
│ 2 3 days of food  ≡  │   │  └ carry logs (2/6)  │
│ 3 Tool bench      ≡  │   │ next Fetch stone  ≡  │
│                      │   │ then Eat          ≡  │
└──────────────────────┘   │ [Do this now]        │
                           └──────────────────────┘
```

## Observability (CD)

- Move the camera anywhere on the island: orbit, zoom, pan, as in Animation Rigs.
- **Follow a settler** from a dropdown in the control panel: flies the camera to
  them and selects them (the Animation Rigs follow menu, `.claude/animation-rigs.md`).
- **Settler panel** when one is selected: strengths, weaknesses, preferences,
  goals, fears, attributes, meters, lessons, friendships, current task and
  subtasks, then what they plan next (reorderable, control B).
- **call:** a game clock and a **speed control, 1x to 16x** (CD chose this pacing,
  option B), plus a pause. **Since 2026-12-05 the speeds are 1x, 10x, 100x and 1000x** (CD:
  "Change 2x, 4x, 8x, 16x speed up to 10x, 100x, 1000x"); see § Game speed. While everyone is asleep the clock runs ahead fast so
  nights don't drag (call).

## Time and space (CD handed the scale to Claude: "Scale Island size and day length appropriately")

The constraint: real-looking walking (about 1.4 m per real second) against a
compressed clock means distance costs a lot of game time. Every colony game picks
a side of this; the CD's resolution is **temporary camps** for long journeys,
learned as the colony progresses (CD: "realistic enough").

- **call (corrected at the builder check):** a game day is **30 real minutes at 1x**
  (one game hour = 75 s). The first draft said 15 minutes and ~130 m per game hour;
  that arithmetic was wrong (1.4 m/s x 37.5 s = 52 m), which would have made the
  waterfall a 10-hour walk each way. Walking pace is a natural brisk **1.6 m/s**, so
  a walk covers **~120 m per game hour**; running (3.5 m/s) is for hurry and danger.
- **call:** the island is about **1 km x 0.7 km**.
  - trees and loose rock within ~60 m of the landing site (about half an hour);
  - the waterfall about 450 m inland (~4 hours each way: a full day trip);
  - the far coast and the caves are expeditions that need temporary camps.
- **call:** phase 1 lasts about 10-15 game days: 5-7.5 hours at 1x, about 1.5 hours
  at 4x. The speed control (1x to 1000x since 2026-12-05) and the night skip are how it is watched.

## The island (CD)

- Fairly large (scaled as above), with realistic terrain, flora and fauna.
- Shores: sandy; sometimes with rocks; sometimes lots of rocks, which is
  **difficult terrain** where settlers move slowly and carefully.
- Steep rock **cliffs** that are impassable.
- At least one **tall waterfall falling into a pond** where it is safe to swim,
  which they have to **discover**, and which may need them to be secure enough
  first to explore that far out.
- The **landing site** is a nice flat area for the first camp, with plenty of
  trees nearby to cut and plenty of loose rocks to pick up.
- Caves with special materials (phase 2).

**call:** the island is generated from a seed (heightfield + land-cover grid, the
Wayfinder approach, `.claude/wayfinder.md` § Terrain), with fixed constraints the
generator must satisfy (a flat landing site on a sandy beach, trees and loose rock
near it, a waterfall and pond inland behind a reachable route, cliffs, rocky shore
stretches, cave mouths). **call:** a warm-temperate island: palms and scrub at the
shore, broadleaf and conifer forest inland, berries, roots and mushrooms to
forage; rabbits, birds, crabs and fish early; goats on the cliffs and wild boar
(the first animal that can hurt a hunter) further out. **call:** what a settler has
not seen is unexplored (fogged on any map / overview), and discovery is a
simulated event.

## Tools, buildings and power (CD)

- They bring **one set of indestructible tools** whose effectiveness **degrades
  from 100% to 50%** over use, so eventually they need a **hand tool maintenance
  bench**.
- Buildings benefit survival and growth; phase 1 includes shelter and **beds (5
  for settler 5's unlock)**. *Superseded 2026-12-05 (CD): phase 1 sleeps eight in three lean-tos,
  huts and beds are phase 2, and finishing it rings the mainland for four more (§ Wood, stone,
  seats and the call).*
- Later, once far enough along, they can **order electric tools** (table saw, chop
  saw, other power tools), but first they must build **electricity generation**:
  hydroelectric, thermal, solar...
- **call:** the phase 1 building set: campfire, lean-to then hut(s), beds, food
  store, storage area for materials, latrine, tool maintenance bench, drying rack.
  The architect places them (control C may later let the CD direct this).

## Phases of the game (CD)

- **Phase 1, settlement.** Easy-ish: hunger, damage, tiredness are a manageable
  threat the four handle unless the CD micromanages and messes things up. **Always
  succeeds; the number of days varies.**
  - **call, the finish line:** the camp is self-sufficient enough to invite
    settler 5: shelter and a bed for 5, fire, a food store holding about 3 days of
    food, the tool maintenance bench, and **no settler below 50% (the bottom of the
    CD's normal range) on health, energy, hunger, mood or cleanliness at any point
    for 2 days running**. Bladder and bowel are left out because they cycle. *(2026-12-05, CD:
    shelter for eight in three lean-tos rather than beds for five; finishing rings the mainland.)* (The
    first draft said "everyone at or above 80% for 2 days", which daily drain makes
    impossible.)
  - **call, what "always succeeds" covers:** a run with **no player input** always
    reaches the finish line (tested on every seed). With input, the CD can make it
    slow and miserable but not stall it for good: the founders can't die,
    perseverance brings them home, and lessons make them refuse the orders that
    hurt them. The headless runner includes **bad-player scenarios** (skip sleep,
    starve the food job, reorder everyone onto one task) and they must still finish,
    later.
- **Phase 2, growth.** The CD invites new settlers to keep expanding and help with
  maintenance. Difficulty rises naturally: they venture further out and into caves
  for special materials needed to build and maintain special buildings and
  equipment; food near camp is small, so more settlers means the hunter ranges
  further, gets hurt, learns, and forms hunting parties with specific gear. New
  settlers can die.
- **Later:** electricity, ordered power tools, and whatever the CD adds.

## How it is built

### Approaches considered
1. **One hand-written single file** (house pattern, like Wayfinder / Combat
   Simulator / Driving Simulator): fits convention and reuses their WebGL2 code,
   but would pass 10,000 lines by phase 2 across simulation, island, bodies,
   rendering, UI and test hooks.
2. **Source modules built into one page, hand-written WebGL2** (the Interlock
   pattern, `.claude/interlock.md`): `src/` modules, `build.mjs` generates the
   published single-file `index.html`. **Chosen (CD, 2026-11-26).**
3. **As 2, with vendored Three.js**: faster shadows/instancing/terrain early, but a
   second third-party exception and none of the repo's own 3D work reused.

Why 2: tuning is the main activity, and a simulation that is its own module can be
loaded directly by Node and run headless across many seeds; each phase adds
modules instead of growing one file.

### Architecture (call, unless marked CD)
- **`src/` modules, `build.mjs` → `games/colony-sim/index.html`** (generated, never
  hand-edited; document it in CLAUDE.md's project structure like Interlock).
- **The simulation is DOM-free and render-free** (`sim/` modules): world state,
  settlers, needs, jobs, lessons, relationships, goals. Fixed tick (e.g. 10 per
  game minute or a fixed real-time step; builder's call, measured), **seeded RNG**
  with named streams so a test can force an outcome. It knows positions, speeds and
  what each settler is doing; it does **not** know joints.
- **Determinism (CD):** same seed, no player input, replays identically. Player
  actions are recorded with the tick they happened on, so a run with input also
  replays (call). The render loop never feeds back into the sim.
- **Bodies are presentation.** The skeleton's IK and pose come from the vendored
  zmh-anim kit (`src/anim-rig.js`), and so does the locomotion (`src/anim-gait.js`, which
  began as Colony Sim's own), walking on the island and over fallen logs (see § Motion); the rig reads the sim's position, speed and activity and
  animates. Work animations are new: chop, mine, pick up, carry, set down, build,
  cook, eat, sit, sleep, crouch (bathroom, out of view), bathe/swim, forage, aim and
  throw (hunt), talk (gesture), stumble/collapse, walk-carried-by-two.
- **Flesh (CD: legs, torso, arms, head, hair, varied clothing and colours, "more
  realistic similar to a human"):** call: Combat Simulator's instanced tapered
  capsules over the bones (`.claude/combat-simulator.md`), with clothing as
  per-segment colour/material (shirt, trousers, shorts, boots, hat), hair as its
  own shapes, skin tones and builds varied per settler.
- **Island and sky:** the Wayfinder terrain/water/vegetation approach; sun, moon
  and day/night from the zmh-sky kit (call; latitude and date a builder's call).
- **Rendering:** hand-written WebGL2 (the repo's three 3D games are the
  precedent for setting aside "Canvas 2D for all game rendering"); PC screen first
  (CD).
- **UI:** DOM panels over the canvas (control panel with follow dropdown, speed,
  goals board, settler panel). Style: **call**, a look of its own fitting a
  realistic island (not Neon Arcade inside the 3D view, as with the experiments'
  dioramas); the hub card keeps site styling.
- **Save/load** in localStorage, versioned (call).
- **Licence:** open, MIT `LICENSE` in `games/colony-sim/` (call: the repo default;
  the CD can mark it protected).
- Hub card in `games/index.html` + `GAMES[]` entry, row in `.claude/games-index.md`.

### Testing and tuning (CD: "Phase 1 always succeeds, number of days varies")
- A headless runner (`node games/colony-sim/tools/run.mjs --seeds 50 --days 30`,
  call) loads the sim modules and reports per seed and in aggregate: days to the
  phase 1 finish line, the lowest point of each meter and who hit it, collapses,
  lessons learned and when, refusals, idle time, critical-path stalls.
- **Phase 1 targets (call, to be confirmed with the CD on the first numbers):** 50
  of 50 seeds finish; median about 12 days, range about 9-16; at least one
  "struggle" moment per run (a settler under 30% on some meter) and at least two
  lessons learned.
- A determinism check: the same seed run twice gives identical state hashes every
  game hour.
- A browser drive suite in `.claude/tests/` for the rendered page (camera, follow,
  panel, reorder, speed), following the repo's test conventions.
- **Whole games past phase 1** (2026-12-08, `/colony-harden`): `node games/colony-sim/tools/soak.mjs
  --seeds 1 --days 70`, one process a seed (30-50 s each). It reports failed and abandoned tasks by
  what was being done, hours by task, the food store's low after phase 1 (checked every tick, with
  when it came and the hours under 10 meals), the stock's largest entries, each goal's progress and
  goals flat for 8 days. Every game day it checks for non-finite numbers and runs `validateSnap`.
  Every tenth day it restores a save and plays it a day beside the original; the two must match.
  `/colony-testbed` runs it before shipping a step that changes the sim.
- **Vendoring and dead code**: `tools/vendor-check.mjs` (every copier against `../zmhstudio`,
  compared with `src/` and put back) and `tools/dead-exports.mjs` (exports nothing else names).
  Hardening runs and what they carry over: `.claude/notes/colony-harden-log.md`.

## Build steps (the roadmap; mirrored in TODO.md § Colony Sim)

Each step ends with a playable page the CD plays, and (from step 2) a headless
report. Steps are drafts: the CD reorders them.

1. **CS-1 Landing (first playable).** The build pipeline; island v1 (terrain,
   sandy/rocky shores, cliffs, forest, loose rock, the waterfall and pond present
   but unexplored); sky and day/night; four fleshed-out settlers walking on
   terrain; camera orbit/zoom/pan, follow dropdown, settler panel (read-only list);
   the sim with all meters, sleep, eat, bathroom, ocean bath, forage, chop, gather
   rock, campfire and lean-to; the leader cooking and tidying; speed control and
   pause; seeded determinism and the headless runner's first report.
2. **CS-2 Minds and control.** Attributes, preferences, fears, goals; lessons
   learned by trial and error with INT/WIS learning speed; refusals with speech
   bubbles; relationships; leader delegation from the **goals board (A)**;
   **reordering (B)**.
3. **CS-3 Building and tools.** The architect: designs, sites and builds in stages
   (hut, beds, food store, storage, latrine, drying rack, tool maintenance bench);
   tool wear 100% → 50% and maintenance; the **phase 1 finish line**, and the first
   tuning pass to the targets above.
4. **CS-4 The wild island.** Hunting, trapping, fishing; fauna including the first
   animal that can hurt; difficult rocky terrain; exploration and discovery (the
   waterfall pond for swimming and bathing); temporary camps for long journeys.
5. **CS-5 Phase 2: newcomers.** Unlocks; inviting settlers and the supply boat;
   ordering gear; mortal newcomers; noticing missing settlers, rescue by two, by
   one with aid; death and its mood cost; teaching lessons; food pressure and
   hunting parties.
6. **CS-6 Caves and special buildings.** Cave exploration, special materials,
   special buildings and equipment and their maintenance; the leader's micromanage
   skill unlocks **direct orders (C)**.
7. **CS-7 Power.** Electricity generation (hydro at the waterfall, solar, thermal),
   ordering power tools, what they change.

## Left to the builder
Tick rate and sim step; the effectiveness combination rule per activity; the
lesson data model; job/task planner design (utility scoring, GOAP or hand-written
planners); exact terrain generator; capsule counts and clothing shapes; UI layout;
save format; numbers in every tuning table (set by headless measurement, never
guessed). Each is recorded in this file when decided.

## As built (first draft, 2026-11-26)

Plan: `.claude/plans/colonysim.phase1-draft.md`. Everything the plan or this file left open was
decided by Claude on the CD's instruction ("Make any decisions on your own"); the calls are
listed under § Calls made while building.

### Files
| File | What it holds |
|---|---|
| `src/rng.js` | sfc32 named streams with saveable state; `keyedDraw` (one draw from a seed and a name, kept nowhere); `hashState` |
| `src/bus.js` | (E1) the event bus: `emit` (every line for the log, bubble and nudge goes through it), its readers (the log, the bubbles, the chronicle of `CHRONICLE` types) and `listen` for more; § Foundations |
| `src/island-terrain.js` | **vendored, do not edit**: zmh-3d's island kit `island/lib/terrain.mjs` (skill `zmh-3d:island`, library `library/3d/island.md`): `genIsland(seed)`: heightfield + cover grid (2 m cells, 500 x 350), the camp flattened on the south shore, a 20 m scarp ~420 m inland with two 80 m ramps, the pond and falls at its foot, a river to the west coast, rocky shores and scree; trees, loose rocks, berry bushes. `heightAt`, `coverAt`, `slopeAt`, `walkCost`. Colony Sim's own `src/island.js` until 2026-12-07, moved unchanged (the kit's tests pin seeds 1, 2, 3 and 19051 bit for bit) |
| `src/island-water.js` | **vendored, do not edit**: the island kit's `water.mjs`: `waterMesh` (the sea plane, pond and river cells, the falls), `seaDepthTexels` (the sea-floor depth map), and the water and far-sea shaders, which render.js builds with its own lighting (`waterFS(LIGHT)`, `farSeaFS(LIGHT)`); moved out of render.js unchanged (the page compiles the same shader sources) |
| `src/island-rng.js` | **vendored, do not edit**: the island kit's `rng.mjs`, `seededRng` (the same sfc32 generator as `src/rng.js`, which the sim keeps for its own streams) |
| `tools/vendor-island.mjs` | copies the island kit's three modules into `src/island-*.js` |
| `src/nav.js` | 4 m A* grid (cost = slowest ground in the cell), connected regions (`comp`/`main`; a walk from a scrap under `SCRAP_CELLS` routes as from the main one, E3b), string-pulling, `pathTime`; `WALK` = 1/30 m per game second |
| `src/boat.js` | the rowboat in the island's world (§ The rowboat): where trips go and beach (`boatPath`), the boat's pose on each leg (`boatPose`), the seats, the passengers' way out, the boat's deck for a walker (`deckAt`), the frames the rower, passengers and oars are drawn in, the swell |
| `src/boat-rowboat.js` | **vendored, do not edit**: zmh-3d's boats kit `boats/lib/rowboat.mjs` (skill `zmh-3d:boats`, library `library/3d/rowboat.md`): the 14 ft rowboat and its oars as meshes, `ROWBOAT` (seats, oarlocks, oar), `hullAt`, `oarFrame`. Its one import is the hand tools' mesh builder (`handtools-mesh.js`) |
| `tools/vendor-boats.mjs` | copies the boats kit into `src/boat-rowboat.js` |
| `src/patches.js` | the fruit patches, phase 2's points of interest: where on this island a raspberry, a blueberry and a banana patch grow (`patchesOf`, seeded and cached per island) and their plants (`patchPlant`), with `PATCH` (how many plants, how far apart, portions and regrowth) and `POIS` (the four the exploring goal counts) (§ Exploring) |
| `src/pier.js` | the pier off the landing beach: where it goes on this island (`pierPlan`), its parts in the order they go up (`pierParts`, `partsOf` and `shownOf` for every site), its deck as far as the planks are laid (`deckEnd`, `deckTop`) and its ladder as zmh-anim's passes see it (`ladderOf`) (§ The pier) |
| `src/steps.js` | the steps up the scarp: where the flight goes on this island (`scarpStairs`), its treads, and its two links in the walking map (§ Steps up the scarp) |
| `src/data.js` | every number (`TUNE`), the founders, buildings (cost, hours, slot), goals, lessons, refusal and learned lines |
| `src/utility.js` | (E2) the utility AI: the urgency curve (`CURVE`, `urgency`, a need's line `lineOf`), the needs it weighs (`NEEDS`), what makes one critical (`criticalNeeds`), what each personal action gives (`advertise`), the schedule (`scheduleOf`), the walk (`travelOf`), the score (`scoreOptions`) and the pick (`pickOrder`); since E3b a job's score (`jobOption`, `fitOf`, `metOf`); § Deciding, § The job board |
| `src/beliefs.js` | (E4a) the beliefs: a written lesson held with a confidence (`confidence`, `lessonParam`, `learned`), moved by what tests it (`evidence`, both ways, INT's rate, a delayed harm realized at WIS and INT's chance), the day's risks weighed each evening (`risked`, `calmDay`), and an old save's lessons as beliefs (`beliefsFromLessons`) |
| `src/colony.js` | (E3a) the leader's projects: the statistics a day (`noteLeg`, `noteNight`, `noteTask`, `noteShort`, read a week at a time by `weekly`), the island's measures kept in the save (`stepsSave`, `pondWalk`), the projects table (`PROJECTS`, `PROJECT_OF`: when each is possible and its hours a week), the daily review (`review`, `propose`, `rankBoard`, `moreBuckets`), the board's line (`projectLine`), the save (`checkColony`, `oldColony`). § The leader's projects |
| `src/brain.js` | decisions: `think` (the scored pick; `planTask` for what the plan holds ahead of the board), `checkInterrupts` (critical needs only), `learnedNeed` (refusals), the leader (`ensureSites`), the job board (E3b: `jobBoard`, `goalHours`, `JOB_ATTR`, `JOB_ROLES`, `openJobs`; § The job board), `makeTask` (every job as steps), lessons (`learnEvent`, `learnChance`), the player's inputs (`applyPlayerInput`) |
| `src/sim.js` | the engine: clock, `drain` (needs, accidents, collapse, perseverance), movement, step execution and effects (`FX`), food batches and spoilage, buildings, tools, nightly review, discovery, the phase 1 check, `step`/`runFor`/`replay`, `snapshot`/`restore` |
| `src/rig.js` | the glue around the vendored zmh-anim kit: the pose builder (`anim-rig.js`) and the locomotion (`anim-gait.js`; the rig is the kit's gait object with Colony Sim's fields beside it, and the act picks its mode; see § Motion); `viewOf`, the one view of a settler the page and the harness share; work with hand tools through zmh-anim's tool use (`toolPose`, `anchorOf`, the hand blend; see § Tools in hand) and `workTools` / `workBoxes` for the renderer; the stationary acts (sleep, collapsed, squat, talk, look, bathe, eat and sit on the ground or a log, cross-legged by habit) through zmh-anim's moves (`moveOf`, `movePose`, `groundFrame`; see § Motion); swimming and treading water in the pond (`swimRig`, § Motion, A swim in the pond); the carry's arms and setting an armful down are zmh-anim's `carryArms` / `setDownArms` worn on the gait (§ Limbing and carrying); Colony Sim's own poses are left only for work while carrying; `rigCapsules` (body, hair styles, beard, hat) |
| `src/anim-rig.js` | **vendored, do not edit**: the zmh-anim kit's `rig.mjs` (IK, pose, segment masses, spring, turn inertia). Every `src/anim-*.js` and `tools/anim-snaps.mjs` is copied by `node games/colony-sim/tools/vendor-anim.mjs <zmhstudio checkout>` (since 2026-12-06; at 386cc26, moves version 2), which writes the header (the commit and the `./x.mjs` -> `./anim-x.js` import rename) and refuses a checkout with uncommitted `lib` changes. To update: run it, rebuild, run the suites |
| `src/weather.js`, `src/weather-stations.js`, `src/weather-comfort.js` | **vendored, do not edit**: zmh-weather's kit (skill `zmh-weather:weather`, library `library/weather/` in zmhstudio). An island's climate by latitude, its seeded daily weather and the hour's temperature, humidity, wind, rain and felt temperature; and (W2) what a person feels under a shelter, how far past a tolerance, the chance to say so; (W3a) a night in a room (`feltIn`) and getting used to a climate (`adaptedTolerance`); (W3b-1) the wind's direction (`windFromDeg`) and rain blown in under a roof (`rainInside`). Copied by `tools/vendor-weather.mjs` (2026-12-10) |
| `src/climate.js` | the island's place on the globe (`placeOf`: a latitude within 30 degrees from a hash of the seed; `oldPlace` for saves from before) and its weather (`weatherOf`, `weatherNow`, `weatherAtTime`), read by the HUD, the sky and `comfort.js`; `seedDraw`, a draw from the seed that moves no random stream; § Weather and seasons |
| `src/comfort.js` | a settler's tolerance of heat and cold as written (`baseTolerance`) and as they are used to the island (`toleranceOf`, from `trmOf`, the running mean since they landed), what their sleeping place's shelter makes of the night (`sleepPast`), the rest it costs (`restPast`), the night's average (`nightOf`), the complaint (`complaintOf`: a wet night always, heat or cold once it cost `gripeLost` of rest), the rain on a sleeper (`rainOn`, through a lean-to's openings `leantoOpenings` on the island's compass `bearingOf`) and what it costs (`wetDeg`), the next day's mood (`badNightMood`) and the leader's problems (`problemsOf`); the mechanism for any discomfort (`COMFORT`); a bed judged as its cabin's room (`feltBed`, `cabinSleepers`); § Comfort: tolerance and complaints, § The cabin as a room, and getting used to it, § Wet nights |
| `src/scrum.js` | (W3b-2) the morning scrum and the leader's guidebook: who sits in it (`leadershipOf`), calling and holding it (`scrumTick`, `scrumFor`, `scrumSit`, `scrumOver`, `holdScrum`), a complaint as a weighted vote (`voteWeight`, `heardVote`, `ideaWeight`), the review called at the scrum (E3a: the leader's projects, `colony.js`, now place and rank the idea), the architect consulted (`consult`, `adjust`, `meetTrade`), the board's text (`ideaStatus`, `ideaFor`) and the save's checks (`checkScrum`); § The morning scrum, the guidebook and the votes |
| `src/sky.js` | **generated, do not edit**: zmh-sky's drop-in as an ES module (`emit --format esm --mag 5 --parts stars,planets,glsl,webgl`; the command is its first line). Regenerate from the zmhstudio checkout or the plugin cache, then rebuild |
| `src/campfire-particles.js` | **vendored, do not edit**: zmh-vfx's particle fire (`campfire.particles.embers`), byte for byte from zmhstudio `plugins/zmh-vfx/lib/campfire-particles.mjs` with a header naming the commit. To update: `node games/colony-sim/tools/vendor-vfx.mjs ../zmhstudio`, rebuild |
| `src/campfire-boxes.js` | **vendored, do not edit**: zmh-vfx's `campfire-boxes.mjs`, of which only the firelight is used (`campfireBoxesLight`, `CAMPFIRE_BOXES_GLSL.fireLight`); copied by the same tool |
| `src/anim-prims.js`, `src/anim-figure.js`, `src/anim-shapes.js`, `src/anim-skinned.js`, `src/anim-skin-gpu.js` | **vendored, do not edit**: the zmh-anim kit's appearance modules (`prims.mjs`, `figure.mjs`, `body-shapes.mjs`, `body-skinned.mjs`, `skin-gpu.mjs`), each with a header naming the zmhstudio commit (ace70e4). Same update rule as `anim-rig.js`; they must stay after it in `build.mjs`'s ORDER, because they destructure its `vec` when they load |
| `src/anim-tooluse.js` | **vendored, do not edit**: zmh-anim's `tooluse.mjs` (v2: drill, till, rake and tamp added), a figure using hand tools (`toolUse(act, t, s, { bare })`, `ACTS`, `TOOL_GRIPS`). Same update rule; after `anim-rig.js` in ORDER |
| `src/anim-gait.js` | **vendored, do not edit**: zmh-anim's `gait.mjs` (59c5b96), the locomotion (`createGait`, `advanceGait`, `gaitPose`, `teleportGait`, `plantFoot`): the drawn root, facing, gait clock, feet, pelvis and lean, in motion time with the sliding cycle above 4x. Transcribed from this game's own `rig.js` at f99d1b6 and put back 2026-12-06. Same update rule; after `anim-moves.js` in ORDER |
| `src/anim-moves.js` | **vendored, do not edit**: zmh-anim's `moves.mjs` (version 12, 8ba7736), whole-body moves (`move(name, t, s)`, `MOVES`): the stationary acts' poses, and the arms a gait can wear (`carryArms`, `setDownArms`). After `anim-tooluse.js` in ORDER (it imports `track` from it) |
| `src/handtools.js`, `src/handtools-mesh.js` | **vendored, do not edit**: zmh-3d's hand-tool kit (`handtools/lib/handtools.mjs`, `mesh.mjs`; v2): the axe, pick, hammer, knife, spear and puck, and the brace, tiller, rake and tamper, as meshes at real size (`toolMesh`, `TOOL_MATERIALS`, `toolInfo`). Copied by `tools/vendor-handtools.mjs` (the header names the commit); `handtools-mesh.js` before `handtools.js` in ORDER |
| `src/flora-*.js` (16 files) | **vendored, do not edit**: zmh-flora's `lib/*.mjs` (9eaa9e1), the foliage kit: trees, the currant and grass grown at real size, their maps, wind, the LOD ladder and impostor bakes, and `createFloraGL`. Copied by `node games/colony-sim/tools/vendor-flora.mjs <zmhstudio checkout>`, which writes the header (commit and the `./x.mjs` -> `./flora-x.js` import rename) and refuses a checkout with uncommitted `lib` changes. `build.mjs` keeps them together in `FLORA_KIT` (see § The plants) in the order of its `FLORA` list |
| `src/mat-*.js` (14 files) | **vendored, do not edit**: zmh-materials' `lib/*.mjs` (8ba7736), the materials kit: texture maps drawn in code at real size, logs, stumps, rocks by size class, rough-hewn building stone (`hewnMesh`), camp buildings as ordered parts, rope (`mat-rope.js`: `ropeMesh`, `lashPath`/`lashMesh`, `coilMesh`), vessels and the still (`mat-vessels.js`, 2026-12-08: `caskMesh`, `potMesh`, `cupMesh`, `bucketMesh`, `stillMesh`, `stillFaults`; 2026-12-08 for 7b: `bucketMesh({ made })`, `BUCKET_MAKING`, `waterLevel`), the ground's six-layer splat (`groundMaps`, `GROUND_GLSL`) and `createMaterialsGL`. Copied by `node games/colony-sim/tools/vendor-materials.mjs <zmhstudio checkout>` (same header and refusal as the flora tool). `build.mjs` scopes them in `MAT_KIT` (their names collide with the flora kit's) in the order of its `MAT` list and hoists only what render.js imports |
| `src/flora-host.js` | Colony Sim's own: `FLORA_JOBS` (which plants the island grows), `floraBuild(job)` (one plant down its ladder, as plain data), `startFlora` (grow them in a Web Worker made from the bundle, or on the main thread where none can be made) |
| `src/bodies.js` | a founder's look -> the kit's look (`look.body` names a library preset; colours and height from Colony Sim's look), built skins cached per look, `buildNextSkin` (one per call) and `skinOf` |
| `src/render.js` | WebGL2: terrain mesh splatted with zmh-materials' ground (`FS_TERRAIN` over `GROUND_GLSL`), sea/pond/river/falls, zmh-materials meshes (rocks, stumps, loose stones, buildings by progress, logs and stones waiting, stacked, dropped or carried; `matsFor`, `buildParts`), instanced boxes (what is left: food baskets, traps, the bench's tools, workBoxes, carried food, the boxes before the plants are grown), skinned bodies (`VS_SKIN` over the kit's `SKIN_GLSL`, one VAO per skin), instanced capsules (until a skin is built), the hand tools (`VS_TOOL`: zmh-3d's mesh placed by its frame, one VAO per tool), zmh-sky's sky pass (`createSky`) lighting the scene from its sun, moon and ambient, the plants (zmh-flora's `createFloraGL` under `FLORA_LIGHT`; `floraFor`, `grassCells`), firelight, blob shadows and the selection ring; orbit/pan/zoom/flyTo, `project`, `pickGround` |
| `src/ui.js` | top bar, goals board (A), settler panel with Now/Next (B), speech bubbles, info/settings/phase 1/continue overlays; panels rebuilt by part from signatures |
| `src/audio.js` | the glue round zmh-synth's ambient kit: a lazy AudioContext on the first gesture, the master gain and its persisted mute, suspend while hidden; `tick(night 0..1, shore 0..1, dt)` and `thunk(vol)` go to the kit |
| `src/synth-ambient.js` | **vendored, do not edit**: zmh-synth's `lib/ambient.mjs` (surf, birds by day, crickets at night, axe thunks, baked to samples by plain JS and played by its small WebAudio player; library `library/synth/` in zmhstudio). Copied by `tools/vendor-synth.mjs` (since 2026-12-06; before then these sounds were built live here from oscillators) |
| `tools/vendor-synth.mjs` | copies zmh-synth's `lib/ambient.mjs` into `src/synth-ambient.js` |
| `src/main.js` | boot, fixed-step accumulator (48 game seconds per real second at 1x, at most 600 ticks a frame), interpolation, input, follow, autosave every game hour |
| `build.mjs` | each module becomes its own `{ }` block (`export class` too); exported names are declared once outside (the build fails if two modules export one name); imports are dropped; a line `export { a, b };` is dropped and its names stay local to the block; the build fails if a module imports a name no module exports; an `export const a = 1, b = 2;` becomes one assignment per name, each declared (`splitExports`; zmh-anim's moves writes them so) |
| `tools/test-sim.mjs` | 451 headless checks by section (rng, island, nav, sim, minds, review fixes, economy, rig, tools, gait, and one section per feature since, the last `beliefs`); name sections as arguments to run only those |
| `tools/anim-snaps.mjs` | **vendored, do not edit**: the zmh-anim kit's `snaps.mjs` (f45b2a8), the snap counter; test-only, same update rule as `anim-rig.js` |
| `tools/gait.mjs` | `measureGait({ seed, mult, secs })` on the real sim at 60 Hz, mirroring `main.js`'s loop, and `--trace <settler> <from> <to>`; the harness behind test-sim's `gait` rows. `node games/colony-sim/tools/gait.mjs --seed 1 --mult 1 --secs 180` |
| `tools/vendor-flora.mjs` | copies zmh-flora's `lib` into `src/flora-*.js` (above) |
| `tools/vendor-materials.mjs` | copies zmh-materials' `lib` into `src/mat-*.js` (above) |
| `tools/vendor-vfx.mjs` | copies zmh-vfx's `campfire-particles.mjs` and `campfire-boxes.mjs` into `src/` (above) |
| `tools/vendor-anim.mjs` | copies zmh-anim's `lib` into `src/anim-*.js` and `tools/anim-snaps.mjs` (above); a new module is a row in its `FILES` and a name in `build.mjs`'s ORDER |
| `tools/run.mjs` | the tuning runner: `--seeds N --from S --days D [--bad]` |

### Architecture notes
- **A tick is 10 game seconds.** The page runs `48 x speed` game seconds per real second
  (a 30-minute day at 1x) and interpolates positions between ticks; at 1000x a 60 fps frame runs
  80 ticks and a frame at the 0.1 s step cap 480, and any backlog over 600 ticks in one frame is
  dropped (a hidden tab never bursts). A tick costs about 6 us in node (16 at worst, day 1), so 1000x
  is a few ms a frame.
- **Game speed (CD, 2026-12-05).** Speeds `SPEEDS = [0, 1, 10, 100, 1000]` in `ui.js`, keys 1-5,
  Space pauses. What follows the game clock: everything the sim does (walking, work, building,
  needs, wear) and the sky, sun, moon and the turning stars (`render.js` draws them from `sim.t`, so
  1000x is a game day every 1.8 real seconds). Legs and arms: the gait and, since this change, the
  work poses play at `min(mult, 4)` tempo (`rig.wt`), so above 4x settlers glide (the sliding cycle)
  and a job finishes before as many swings as it took at 1x (§ Motion). **Assumed, not decided:** the
  4x cap on work as well as the gait (4 swings a real second is about the readable limit); the
  night skip still lifts 1x to 16x while everyone sleeps (10x and up are left alone); on real
  seconds, as before: wind, waves, the campfire's flame, breathing, the blend between acts, speech
  bubbles (8 s), the ground-wear repaint (twice a second) and the chop sound.
- **Start over asks first (CD, 2026-12-05).** Settings > Start a new island, and New island on the
  load screen, open "Start over?" ("Are you sure you want to discard this island and start
  over?"): "No, keep this island" sits where the asking button was (left) and goes back,
  "Yes, start over" sits at the far right of a row lower down, so a double tap keeps the island. The
  clock is held while it is open (as on the load screen).
- **A new island empties the kit's meshes (bug, 2026-12-05; traced).** The CD saw a previous game's
  structures on a new island. zmh-materials' renderer and meshes are one set a page (`matsFor`), and
  each mesh keeps its instances until told otherwise; `buildParts` empties only the meshes it drew
  itself (`MI.parts`, which a new renderer starts empty) and returns early on an unchanged signature
  (a new island's `''` is the initial one). So the old camp's 276 part instances stayed drawn
  (`mat.instances` 567 against 291 the new island drew). `makeRenderer` now sets every kit mesh's
  instances to none on creation; the drive suite checks `instances` equals what the new island drew.
- **Needs: urgent vs soft.** Urgent ones (bladder, bowel, energy below the learned stop point,
  hunger below the learned eat point) interrupt work every 5 game minutes. Soft ones
  (bedtime, mealtimes, washing, rest) wait for the current task to end, except that mealtimes
  and bedtime also interrupt a long job.
- **A player's order is "pinned"**: it suppresses every need until done (that is how the CD
  can make things worse: accidents, collapses), unless the settler has learned a lesson
  that covers any of their current needs (`learnedNeed`, which looks past a more urgent
  need and past a "Later" still running), in which case they refuse with a bubble and put the need first; the
  order then waits behind it.
- **The plan list** keeps the player's items and any paused task, and refills the leader's
  forecast (two items) every time the settler picks a new task. "Later" puts off sleep, a
  meal or a wash by an hour.
- **Lessons**: a lesson's number moves 60% of the way to its target each time it is learned;
  the chance to learn is `0.15 + 0.04 x ((INT + WIS)/2 - 10)` (0.1-0.6), multiplied by
  `1 + 0.3 x (times the mistake was made - 1)`, at most 0.9. Triggers: a collapse, an injury
  while exhausted or in the dark, a bad night after a late one, and a **nightly review** at
  21:00 in which any of energy, hunger, cleanliness or health that fell below 50 that day is
  a chance to learn its habit (lateNight, skipMeal, hygiene, overwork). When the leader learns
  "keep tools sharp" they move the tool bench to the top of the goals board.
- **Food**: batches with expiry (meals 2 days, 5 in the food store; dried 10-14). Three
  mealtimes; someone heading out after breakfast packs a lunch if the store can spare it; a
  forager or fisher far from camp eats from the basket. An empty larder sends a hungry
  settler to a berry bush.
- **One set of tools**: a job that needs the axe or the spear waits for it; the hammer and
  knife are optional (without them the work is 0.6x).
- **Determinism**: every random draw comes from a stream of its system and actor in `sim.R` (`rnd`, since
  E1) or a keyed draw; the CD's controls are nudges stored with the tick they came on (`sim.nudges`);
  `replay(seed, nudges, tick)` reproduces a game, and the save is a `snapshot` (streams included). See
  § Foundations.

### The sky

- `src/sky.js` is zmh-sky's drop-in, generated: `node <zmhstudio>/plugins/zmh-sky/cli/zmh-sky.mjs emit --format esm --mag 5 --parts stars,planets,glsl,webgl --out games/colony-sim/src/sky.js` (or the newest plugin cache's `cli/zmh-sky.mjs`), then `node games/colony-sim/build.mjs`. Never `--keep-comments`; after regenerating, check it has exactly four `export const`, no `import` and no `</script`. `LICENSE-d3-celestial.txt` ships beside the page (stored LF) and the data's notice stays in the page (sky.js's header and `SKY_DATA`'s). **The ⓘ panel names the sources with no copyright line** (CD, 2026-12-05: "(c) 2015 Olaf Frohn" there read as a claim on the whole game; drive suite § 6 checks the panel has none and the page and the licence file still carry it).
- `render.js` is the only place a date exists (`SKY_START`, `SKY_OBSERVER`, `SKY_FRAME`). The sim, the saves and `test-sim.mjs` never see it: `frame()` turns `sim.t` into a day index and an hour and asks `ZMH_SKY.gameClockToJd` for the instant.
- `frame()` calls `sky.update(jdUT)` first, so this frame's sun and moon light the opaque pass, then draws: clear to black, terrain, boxes and settlers, then `sky.draw`, then the water, then the discs. The sky goes **before** the water because the water writes no depth: drawn after it, the sky would paint over open sea.
- The sky pass is scissored to the rows where sky can show (`skyRows()`): SwiftShader shades a full-screen pass in full even where depth rejects it, and unscissored it nearly doubled the frame (210 to 400 ms) and starved the 16x clock. `sky.draw` is still called every frame, so the kit's handedness check runs even when no sky is in view.
- Fog is never sampled from the sky pass (the kit's "discs in the fog" trap): it is the mean of `ZMH_SKY.skyRadiance` over 8 azimuths at 2° altitude, display-mapped like the pass, plus the night airglow, recomputed once per game minute.
- `night` keeps its old meaning (from the sun's altitude), so the fire, the shadows and the crickets behave as before. `frame()` returns `{ night, light }`.
- Known kit trait: at nautical twilight (sun about −8°) the glow ends in a hard edge on the side away from the sun, because zmh-sky's `skyRadiance` is single scattering with a geometric Earth shadow. It is in the kit, not this page; logged upstream.
- **The far sea** (CD report, 2026-11-27: "a black gap between the sky and the earth as if the sky is just a hemisphere dome"). zmh-sky shades every direction below the horizon black, because to the kit that is ground, and the sea mesh ends a few km out. So a black band showed between the far water and the horizon, a sliver from the beach and several degrees wide from high up. `VS_FAR`/`FS_FAR` is one full-screen triangle at the far plane, drawn with `LEQUAL` after the sky and before the water, so it only touches background pixels. Where the ray points down, it meets y = 0 there, lights that point as the water is lit, and from 4.5 to 40 km blends it into the sky's own horizon colour at that compass bearing (`horRing`: 16 bearings at 0.5°, computed beside the fog once per game minute). The sea now meets the sky with no seam. It is deliberately not scissored: the rows below the sky's cut are exactly where it is needed. Any sky kit that treats below the horizon as ground needs the same thing on an island.
- The drive suite's seven sky rows (frame, sunrise in the east north of east, camera-independence, stars, the moon's phase over the calendar, the sea reaching the sky, the ⓘ credit) were each shown red under a deliberate break. The sea row counts near-black pixels from 900 m out at noon and 17:30; with the far sea off it read about 76,000 and 87,000.

### The bodies

- The CD picked zmh-anim's **skinned mesh v1** (technique B) for the settlers on 2026-12-04, after
  reviewing shapes v1 and skinned mesh v1 in the library. Each founder's look in `data.js` names
  the library preset it is dressed from (`look.body`: Ada `tunic`, Bram `workwear`, Kit `ranger`,
  Ines `castaway`; the presets were drawn from the founders in the first place); its colours and
  height still come from the rest of Colony Sim's look, which the panels and the capsules read.
- A skin is built once per look (`buildSkin`, about 0.5 s in Node, about 2.2 s for all four in
  headless Chromium) and cached by the look. `main.js` builds one per frame from the third frame
  on, and a settler without a skin yet is drawn as capsules (`rigCapsules`), so the island shows at
  once and the bodies swap in. `G.capsules = true` draws the old capsules instead (for checks).
- Posed on the GPU: the rest mesh (positions, normals, 4 bones and weights, the hem share, a colour
  per vertex from `lookColors`, linearised like `hex()`) is uploaded once per skin; each frame and
  settler `packSkinBones` packs the 35 bone transforms (17 body and, since ace70e4, 18 finger and
  thumb bones: 175 vec4s) into `uSkinBones` and `VS_SKIN` calls the kit's `zmhSkin` (dual
  quaternions, hems mixed linear). The CPU cost per settler is 35 bone transforms; the GPU draws about 30,000-42,000 vertices per settler. Lit by the
  same `light()` and rim term as the capsules (`FS_CAP`).
- What a rig carries is zmh-materials' logs and stones (food is still a box). The tool in hand is zmh-3d's mesh (§ Tools
  in hand), so a skinned settler draws no capsules at all. `frame()` returns `skinned`, `capsules`
  (instances drawn) and `tools` (meshes drawn) for the drive suite's body rows: all four built
  within a minute, four skinned and no capsules, and
  each body's drawn height and centre against the capsule figure on the same rig (within 20% and
  15%; measured 0.95-1.0 and a few pixels).

### Tools in hand

The CD's call (2026-12-04): realistic modern steel tools from zmh-3d's hand-tool kit, the motions
from zmh-anim's tool use v1, every act and the bare-handed fallback, landed in zmhstudio first
(ace70e4; library pages `library/3d/README.md` and `library/anim/tool-use.md`), then here.

- **Which acts.** Every act in the vendored `ACTS` (chop, mine, pick, build, fish, forage, trap,
  cook, maintain) is drawn by `toolUse`, unless the settler carries a load (then the old work pose
  with carrying arms). Squat, eat/sit, lie, bathe, look and talk are zmh-anim's moves (§ Motion); setting an armful down (drop) is zmh-anim's `setDownArms` on the standing gait (§ Limbing and carrying); a drop with nothing in the arms, or a shoulder or dragged load, keeps the crouch it had.
- **The pier and path tools** (step 3 of the phase 2 brief, 2026-12-07): zmh-3d's hand tools v2 (a
  brace and bit, a twist tiller, a bow rake, a hand tamper) and zmh-anim's tool use v2 (`drill`,
  `till`, `rake`, `tamp`), vendored with `tools/vendor-handtools.mjs` and `tools/vendor-anim.mjs`.
  They come in the call's crate with the sledgehammer, planer and saws (`CRATE_TOOLS`, `CRATE_LIST`);
  a save whose crate had already landed finds them in it (`restore`; assumed, not decided: no second
  trip). The pier (step 4, § The pier) bores its ladder with the brace, drives its posts with the
  sledgehammer (`drive`) and has its planks ripped (`rip`) and planed (`plane`) from zmh-anim's tool use
  v3; the paths (step 6) will till, rake and tamp. The rig poses them already, and the tools suite checks each
  through the rig with its tool in closed hands like every other act.
- **Bare hands.** `viewOf(s, prev, a, mult, sim)` reads the settler's current work step: `bare` is a
  step with no tool, which only matters for the acts whose tool is optional (build, forage, trap,
  cook: the hammer or knife was taken). Chop, mine and fish never run bare (their step fails).
- **Into the world.** The kit's figure stands at the origin facing +x, right +z. `toolPose` maps a
  point (x, y, z) to `root + fw x + up y + rt z` on the ground under the root (the act's feet stand
  on a flat floor: on a slope one foot floats or sinks a few centimetres; measured 95th percentile
  under 4 cm). Joints, hands (`J.hands`), the tool's frame and the items all go through it.
- **Standing at the thing (anchorOf).** For acts whose thing the world draws, the view carries
  `anchor = { x, z, r[, yaw] }` and the figure is slid, presentation only, so the act's target lands
  on the thing's near side: a trunk (`r` half the trunk box: oak 0.225, pine 0.175, palm 0.14), a
  rock (the pick lands 0.26 m up: into the face of a rock taller than that, `r` 0.7 x its scale, or
  onto the top of a low one, 0.3 x), a bush (0.55 m in) and the tool bench (at its long side nearer
  the worker, facing across it: the sim walks the worker to the bench's centre, and a forager to
  the bush's, so those keep the yaw they arrived with). No slide when the worker is more than 1.6 m
  beyond the thing's near side (a step that has not reached it). Measured: an axe and a pick land
  within 1 cm of the surface.
- **The bench** top is 0.82 m (it was 0.92), zmh-anim's `BENCH_Y`, where the sharpening lays the axe.
- **The hands across a blend.** The 0.35 s blend between acts carries `J.hands`: each hand is a slerp
  of the two ends' hand frames (direction and thumb), the far end's quaternion sign kept frame to
  frame, and the hand point put back on the blended direction. A side with no hand at one end uses
  the hand its arm gives it. A straight lerp of the points or thumbs flipped the hand mid-blend
  (3.1 rad in a frame, found walking in at 12 points of each swing); the slerp holds 0.4, which is
  the kit's own fastest swing. Taking the tool away, or picking up a load, is a new blend group.
  While a blend runs, the tool rides the hand nearest its butt.
- **Drawing.** `workTools(rig)` lists `{ tool, frame }` (the one in hand, and the axe lying on the
  bench while sharpening); `render.js` draws each with `VS_TOOL` + `FS_CAP`, colours from
  `TOOL_MATERIALS` linearised. `workBoxes(rig)` adds boxes: the props the world has nothing for
  (a board on trestles to nail, a log seat and a chopping board by the fire) and the loose items
  (stones being picked up, a snare's stick). A nail and a snare loop are too small to see and are
  not drawn.
- **Assumed, not decided:** the fisher strikes at a water line 0.12 m below the feet, whatever the shore's
  height over the sea; the axe on the bench is drawn even if someone is chopping with it; work
  keeps real seconds at any game speed (as before).
- **Checks.** test-sim's `tools` section: the right tool in closed hands per act (bare only for the
  optional ones, none while carrying), strikes within 1 cm of the near side, the bench stance, no
  slide far away, no thumb turning more than 0.5 rad a frame walking in and out at 12 phases, and a
  negative row. The drive suite: a settler set to chop holds the axe (one tool mesh per tool in use,
  no capsules) and drawing it changes 300+ pixels round its head. Negative-tested: a straight lerp
  fails the hand row (3.06), no anchoring fails the landing row, an undrawn tool fails the pixel row.

### The campfire

- The flame is zmh-vfx's `campfire.particles.embers` (the CD's pick from the library, 2026-11-27):
  120 additive camera-facing sprites that rise, narrow and cool from white-yellow to red, plus 24
  drifting embers, from the vendored `src/campfire-particles.js`. `render.js` draws them after the
  disc pass with the module's own reference shaders, unmodified: additive
  (`blendFuncSeparate(SRC_ALPHA, ONE, ZERO, ONE)`), no depth writes, depth test on, no sort, no
  fog, no gamma encode. Camera right and up are rows of the view matrix (`V[0], V[4], V[8]` and
  `V[1], V[5], V[9]`).
- One particle fire per built campfire, 144 sprites each, at the site's ground point; the clock
  is the frame's real seconds, so the flame keeps its pace at any game speed and while paused.
- **The firelight is zmh-vfx's** (2026-12-06, ADR 0001 item 4): `src/campfire-boxes.js`, vendored by
  `tools/vendor-vfx.mjs`, gives `campfireBoxesLight(t, { night, lit })` (0.8 m over the fire,
  intensity 0.3 + 2.2 x night) and `CAMPFIRE_BOXES_GLSL.fireLight`, the GLSL `zmhVfxFireLight()` that
  `LIGHT`'s `light()` adds (flicker 0.85 + 0.15 sin 13t sin 7.3t, falloff 1 / (1 + 0.09 d^2), colour
  (1, 0.55, 0.22)). The module was ported from this game's own firelight, so the numbers and the
  expression are the ones it replaced, term for term: the swap changes no pixel. Only the light is
  used from that module; the hearth (a ring of ten hewn slabs and a cone of split logs) is Colony
  Sim's campfire structure (`src/structures.js`), drawn in zmh-materials. The drive suite's row
  "the firelight lights the ground in front of a built fire" sums the ground 1.6-2.6 m in front of
  the hearth at 23:00, built against unbuilt.
- `frame()` also returns `flames` (sprites drawn) and `emissiveBoxes` (box instances with the
  emissive flag) for the drive suite's three campfire rows.

### The plants

- **What** (CD, 2026-12-04: "improve foliage... then import into colony sim"; realistic, LOD to fit,
  desktop first, phones a low preset): every standing tree is a zmh-flora plant (oak, Scots pine,
  coconut palm, two grown variants each, a tree's own height by instance scale), every bush the
  red currant in its state of picking (4-6 portions left, 1-3, none: three plants grown with the
  kit's `makeShrub(..., { fruit })`, 1 / 0.5 / 0), and meadow grass blades round the camera's
  target. Felled stumps, rocks, buildings and loads are zmh-materials meshes (§ The materials).
- **Grown off the main thread.** A plant takes about a second (oak 1.3 s, currant 0.4 s; all nine
  about 10-12 s in headless Chromium). `build.mjs` wraps the 16 vendored modules in one function,
  `FLORA_KIT`, run once where it stands and given `FLORA_KIT.names`; `startFlora` makes a Web Worker
  from a Blob of `let <names>; (FLORA_KIT)(); floraBuild; floraTransfers` and posts every job. The
  worker sends back typed arrays (mesh buffers and atlases transferred, the species' maps copied,
  since it keeps them cached for the next plant). A blob worker works from `file://` in Chromium
  (the drive suite runs that way). Where none can be made (src/ served as modules, where
  `FLORA_KIT` does not exist) the jobs run on the main thread one per timer tick, stalling about a
  second each. Until a kind's first plant arrives, its old boxes are drawn (`buildStatic`).
- **One set a page.** A new island makes a new renderer on the same canvas, so `floraFor(gl)` keeps
  the plants in a module-level `FLORA` keyed on the context: they are grown once and kept.
- **Variants.** Tree `t` uses variant `t.id % 2` of its kind, or the first grown until its own
  arrives (so a tree swaps at most once); yaw and tint from the tree's hash.
- **Light.** `FLORA_LIGHT` gives the kit its `floraLight(W, N, V, alb, m)`: the scene's own
  `light()` (sun, moon, sky, fire, fog) on the albedo darkened by crown occlusion (`m.z`), plus
  sunlight through a leaf seen against the sun (`m.y`, faded by the same fog), gamma 2.2 like every
  program here. The kit's camera uniform is `uFloraEye`, since `light()` declares `uEye`; the host's
  uniforms are set by `setCommon` from the kit's `uniforms(prog, U)` hook.
- **Grass.** One 2 m patch (the terrain's cell) drawn instanced per grass-cover cell within the
  radius of the target, laid on its terrain quad's first triangle (corner plus slope), skipped on
  cells within 3.2 m of a site, half height on cells next to other cover (so it thins onto sand
  rather than standing as a wall). Blade colours come from the terrain's own grass colour, darker
  at the root and paler at the tip: the meadow's KB colours made a dark disc on the flat cells.
  Blades fade in as the camera comes down (none past 65 m, all by 30 m): at the default 70 m a
  blade is under a pixel and cost about 2.7M triangles for nothing.
- **Levels**: the plants' distances, `minLod`, grass radius and density are fields of the graphics
  level (§ Graphics levels). **Settings > Graphics** (CD, 2026-12-05: "i want to try high on mobile")
  picks High, Medium or Low, kept in the browser (`colonySim.graphics`) and applied at once
  (`R.setGraphics()`); `?flora=high|medium|low` in the address still wins while it is there. **Settings > Show performance** puts a magenta readout
  (`#perf`, the CD's colour) under the top bar: fps and frame time over half a second (and the worst
  frame), the plants' triangles, instances per level and grass blades, the level and canvas size;
  kept as `colonySim.perf`, `pointer-events: none`. Drive suite § 11. Measured triangles
  (headless, noon, 1200 x 760):

  | View | high | medium | low |
  |---|---|---|---|
  | Default camera (70 m) | 0.40M | 0.36M | 0.02M |
  | 40 m | 3.45M | 2.06M | 0.44M |
  | Following a settler (9 m) | 1.67M | 0.96M | 0.17M |
  | Eye level in the oak wood | 5.55M | 3.60M | 2.56M |

- **Wind** (CD, 2026-12-05: trees swayed "in near a lockstep"; "reduce the sway to about 10% ... as a
  baseline", "a random windspeed and wind direction" that trees and leaves give "a slight indication"
  of). Two halves. In the kit, every plant sways on its own clock (`plantRand` of its base: rate,
  phase, amplitude), never below `CALM` = 0.1 of a gale's sway, while the lean, downwind push and leaf
  trail are zero in a calm and grow with strength. The wind itself is the kit's `makeWind` too (it
  began here and was moved into zmh-flora at the CD's request, b9ab606); render.js gives it the
  island's seed and `TRADE_WIND` (assumed, not decided): value noise on the frame's real seconds (so it does not race at 16x), the direction a
  trade wind from about east-south-east turned up to 35 degrees by the island's seed and wandering up
  to 45 more over tens of minutes, the strength 0.03 + 0.72 L^3 + 0.18 g L (L a lull/breeze level over
  minutes, g gusts over seconds): mostly light (median about 0.14 over a day, 0.12-0.17 by seed), spells up to about 0.8.
  `R.windAt(t)` exposes it, `frame()` returns `wind`, and Show performance prints it ("wind 0.42
  from ESE").
- **Checks**: `frame()` returns `flora` (ready, pending, mode, failed, instances per level, grass
  blades, triangles) and `staticBoxes`; `R.flora` is the set, `R.flora.inst` which plant each tree
  and bush was drawn as. The drive suite's § 10 has five rows and § 10b the wind's, each negative-tested.
- **What the plants changed in older rows** (found by the first full run, 2026-12-04):
  - *The static scene's signature* (`frame()`, `sig`) summed the bushes' portions, so a bush first
    picked bare (an entry of 0 added, the sum unchanged) kept its full plant. It now carries the whole
    of `felled`'s count, `rocks` and `bushes` (the rocks' JSON length had the same hole: 5 to 4 is
    the same length).
  - *§ 9's axe row* drew with the plants on: on some islands the camera, 2.2 m from the settler,
    stood inside the next oak's crown and the axe changed no pixels. It now leaves the plants out of
    its two frames, and waits for the swing to be raised (its clock runs on frames, so where it was
    after 45 of them depended on how slow a frame was).
  - *"16x advances the clock"*: a frame's step is capped at 0.1 s, so in software GL, where a frame
    with the plants takes longer than that, the game day runs slow; the row waits up to 180 s. And
    since the second run it views from 400 m and puts the camera back: § 11 had left it on a grass
    close-up, which is the slowest frame there is.
  - *§ 10b's wind row* first judged an hour; the full run's island had an hour with a median of
    0.31 (7 seeds in 400 do) while the slice's had 0.09. It judges a day (every seed 0.12-0.17).
- **To update the plants**: change zmh-flora upstream, commit, `node games/colony-sim/tools/vendor-flora.mjs
  <zmhstudio>`, rebuild. To add a kind: a row in `FLORA_JOBS` and a branch in `buildStatic`.
- **Plant code that is not about this island goes into the kit** (CD, 2026-12-05: "ensure this gets
  baked back into the ZMHSTUDIO flora plug-in", of the wandering wind first written in render.js).
  Write it in zmh-flora, test it there, re-vendor; render.js keeps only what is Colony Sim's own
  (here `TRADE_WIND` and the island's seed). Assumed: the same holds for the other vendored kits
  (anim, sky, vfx, hand tools).

### The materials (2026-12-05)
- **The CD's ask** (2026-12-05): "improve appearance of materials like lumber, rocks (various
  sizes), sandy beaches, and buildings ... add or update plugins/assets as appropriate, make sure to
  add to library, then update colony sim." No questions were asked; every call is assumed. The kit
  is zmhstudio's new `zmh-materials` (plan `zmhmat`, library `library/materials/`).
- **Ground.** The terrain is now smooth-shaded (shared corner normals) and each corner carries four
  splat weights (sand, turf, soil, gravel; basalt takes the rest) from its four cells' cover
  (`TERRAIN_SPLAT`), steep corners turning to basalt, and trodden ground (below) worn from turf
  toward soil. `FS_TERRAIN` calls the kit's `groundShade` (height blending, wet sand below
  0.8 m, anti-tiling) and this scene's `light()`. The six layers are drawn once a page
  (`matsFor`, the level's `groundPx`; ~0.35 s at 256 px measured headless) and bound with
  `bindGround` (the level's `groundDetail`: 0 skips the anti-tiling second read). Only the two
  strongest layers at a pixel are read, and beyond the level's `groundFar` (160 m on High) the ground
  is each layer's mean colour under the kit's mottling, with no texture read.
- **Trodden ground** (CD, 2026-12-05: "the worn dirt ground around camp should happen naturally
  based on where the settlers travel/walk around"). The sim keeps `world.wear` { 2 m cell index:
  0..1 }, in the save: `tread()` in `moveAlong` lays `TUNE.wearPerM` (0.02) on each cell a walked
  segment crosses, sampled each half metre (about 25 crossings wear a cell bare), and `worldHourly`
  takes back `TUNE.wearRegrowDay` (10%) a day, dropping a cell under 2%. A save from before it
  loads with none. The renderer (`wearGround`, twice a second) gives a corner the mean wear of its
  four cells and moves up to 85% of its turf and soil into soil, rewriting only changed cells' row
  runs with `bufferSubData`; grass blades thin with wear and stop above 0.6. The fixed 14 m ring of
  soil round the camp is gone. Measured (seed 1): 1,489 worn cells after 3 days, 83 over half,
  23 KB of save; 2,760 and 162 after 8. The yard between the huts, the storage and the food store
  wears bare; the ways out to work are faint straight lines (the nav mesh's paths are straight and
  each trip goes somewhere new, so they do not converge into one track). Sim § wear (5 rows) and
  the drive suite's trodden-ground row, all negative-tested.
- **Rocks and stumps.** Each quarry rock is one of six basalt boulders (1.2 m long at scale 1),
  scaled so its long side is 1.6 x the rock's size, as the old box's was, shrinking as it is
  quarried; each felled tree leaves one of three stumps scaled by the tree's height. The boulders'
  subdivision is the level's `rockDetail` (2 on Low; one mesh per detail, keyed `rock<v>:<detail>`).
  Loose cobbles and pebbles lie on rocky ground and the beach within the level's `scatterR` of the
  camera's target (chosen once per island, re-laid when the target moves 10 m; none on Low).
- **Buildings by progress** (*superseded the same day: see § Wood, stone, seats and the call*). `STRUCT` maps each site to a kit structure (campfire: fire pit,
  lean-to, storage: platform, food store: granary, latrine: privy, huts: cabins, bed, tool bench:
  bench, drying rack: rack) at Colony Sim's sizes, seed 1 for all, so the two huts are the same
  cabin. A part shows once the site's progress reaches its `k`, so a site goes up stone, sill, floor,
  wall course by course, roof. The kit's z is the site's `fwd` (door at -fwd, as before), its x is
  up x fwd, which is **-right**: `buildParts` turns a part at (px, pz) to `site + X px + fwd pz`
  with instance yaw `p.yaw + atan2(-fwd.x, fwd.z)`. Parts are re-laid only when a site's progress
  moves 1/400 (`partsSig`). The tool bench's finished tools stay boxes on its top (0.82 m).
- **Loads** (*superseded the same day by § Wood, stone, seats and the call: logs by size in
  pyramids, buildings from `structures.js`*). Logs waiting at a site, in the stockpile (on the storage deck once it is built: its
  boards' top measures 0.40 m), dropped or carried are one 2 m log scaled to the length the old box
  had (radius follows: 1.4 m comes out 0.08 m); stones are a 0.32 m cobble scaled. Rebuilt each frame.
- **Light.** `MAT_LIGHT` gives the kit its `matLight`: this scene's `light()` with the map's
  occlusion and a small sun sheen, gamma as everywhere else.
- **Checks.** `frame()` returns `mat`: rocks, stumps, scatter, parts, loose, the kit's draw stats,
  ms, `groundMs`, `failed`. The drive suite requires no static boxes once the plants are grown, a rock
  mesh per rock left and a stump per felled tree, a hut drawn at half progress with fewer parts
  than built, and sand seen from above that is not one flat colour.
- **The bug that showed first.** The terrain came out one flat colour: Colony Sim's uniform table
  kept `uGroundTile[0]` under that name, so `bindGround` never set the tile sizes and every uv was
  infinite. render.js now strips `[0]` like the kits do, so an array uniform is `U.uSkinBones`,
  `U.uRing`, never `U['uSkinBones[0]']` (the two old lookups broke the bodies and the horizon ring
  until the suite caught them). Trace: `.claude/notes/20261205-materials-kit-in-colony-sim.md`.
- **Why the far ground reads no texture.** In software GL (the suite's Chromium) the first build's
  frame at 400 m cost 5.4 s against the shipped build's 0.42 s, so the 16x row's click timed out
  (62 s against 5.6 s). Measured: the mesh pass cost almost nothing, the ground's anisotropic
  filtering about half, the layer loop little; the far band brought 400 m back to 0.42 s. Near views
  are still slower in software GL (70 m: 2.5 s against 1.6 s; 12 m: 4.8 s against 0.8 s), which is a
  real GPU's texture work done on the CPU; not measured on a phone.
- **Cost.** At day 4 with the camp half built: ~180 meshes, ~300 draw calls, ~0.4 M triangles for
  the kit pass (the 208-238 boulders are most of the triangles). Not measured on a phone.
- **To update the materials**: change zmh-materials upstream, commit, `node
  games/colony-sim/tools/vendor-materials.mjs <zmhstudio checkout>`, rebuild.

### Wood, stone, seats and the call (2026-12-05)
- **The CD's list** (2026-12-05, verbatim in the session; three answers asked first): settlers sat on
  chairs that were not there; log piles sank into each other; settlers chopped trees that were not
  there; a tree should yield what it looks like, felled then cut up over time, with its limbs to climb
  over or under; logs in four diameters (large, medium, small, stick) cut to whole feet, 1-8 ft, so
  the stack is mostly 8 ft logs; any log can be pulled from a pile; no planks yet, so everything is
  built of logs; stone in four sizes (a large rough block chipped off a boulder with the pick, split
  into two medium slabs, a slab into four small cubes, cubes smashed to gravel, not needed yet); and
  after phase 1 a blinking button to phone the mainland for four more settlers and a crate of tools
  (sledgehammer, hand planer, large saws), which means phase 1 must sleep eight. **The answers:**
  the boat lands and play goes on with eight; lean-tos only (the founders' for four plus two for two
  each), huts and beds move to phase 2; and the seats are *learned*: settlers sit on the ground
  until a lesson (sore and dirty) makes the leader put "Log seats" second on the goals board.
- **`materials.js`** keys every material: `M8` a medium log 8 ft long, `sL` a large stone block;
  stock, a site's need and have, a pile and a load are all `{ key: count }`. Diameters (assumed) are
  classed by the small end: large 0.30 m (from 0.25), medium 0.20 (0.16), small 0.12 (0.09), stick
  0.05 (0.035). Stone (assumed, basalt): a 22 cm block (31 kg), a 22 x 22 x 11 slab, an 11 cm cube.
  What a settler can carry is by weight: `capKg` = 30 + 3 (STR - 10) kg; one log too heavy to lift is
  dragged at `DRAG_PACE` 0.55; sticks go in bundles of up to 12. Sites, the stack and loads all count
  with `addTo` / `addAll` / `countOf`, never a total of "wood".
- **A tree is its own skeleton** (`trees.js`): `treePieces` grows the same zmh-flora skeleton the page
  draws (per kind and variant, scaled to the tree) and cuts its trunk and every limb thick enough,
  from the butt, into the longest whole-foot piece whose small end still makes a class (8 ft at
  most), so 8 ft is the commonest length by far (seed 1, within 260 m of camp: 10,985 8 ft logs
  against at most 448 of any other length; a big oak yields about 100 pieces). Stubs under 2 ft (4 ft
  for sticks) are brush, left lying. A cut takes `cutMins` (a 30 cm cut about 10 minutes). The gatherer
  **fells** (`fell`: the tree falls away from the fire, `world.fallen[id] = { dir, taken }`), then
  **bucks** it over later trips (`buck`: one piece per work step, crown limbs first, trunk last, a
  load at a time to the stack). `fallenPieces` lays the pieces as they fell: the trunk on the ground,
  limbs that faced the fall pressed flat, the far ones sticking up.
- **Climbing.** Untaken pieces thicker than a stick make the 2 m nav cells they cross one dearer
  (`updateObstacles` → `setObstacles`), and `trees.js` keeps them in a grid (`setFallen`) so
  `surfaceAt` is the ground or the top of a log lying there; the walking gait plants its feet and
  carries its hips on it, so a settler steps up onto a trunk and off it (a 30 cm trunk: a foot
  planted 0.20 m up, the hips 0.13 m higher). Limbs held more than 0.75 m up are walked under,
  with no duck pose yet.
- **Stone.** `takeRock` chips one large block off a boulder (a boulder holds `rockBlocks(s)` of
  them and shrinks as they go) or lifts two slabs off a rock under `SMALL_ROCK` (0.3). Splitting is
  a step of the delivery (`split`: a block into two slabs, a slab into four cubes) and only goes
  down; the shortfall counts what is missing in large blocks (a slab half of one, a cube an eighth).
- **Buildings are parts** (`structures.js`): each is an ordered list of logs, stones and thatch, and
  its cost (`costOf`) is counted off the same list the renderer draws, so the bill and the look
  cannot disagree. Lean-to (2 bays, sleeps 4): M5 posts, an M8 beam, S8 rafters to the ground behind,
  K8 purlins, palm thatch; the newcomers' two are 1 bay, sleep 2 each. Seats: four large 4 ft logs on
  eight small cubes round the fire (seat 0.41 m). Campfire: 10 slabs, four small splits and six
  sticks. Storage: a deck of small logs on two medium sleepers on six blocks. Food store: a raised
  floor, wattle walls of sticks, a ridge and thatch. Latrine, tool bench, drying rack likewise. Huts
  and beds are gone (phase 2). A site's progress can only reach the share of parts whose materials
  are there (`readyParts`), and the renderer draws `shownOf(x)` (`src/pier.js`) of them.
- **Seats and the lesson.** Before the seats, a settler eating or resting sits on the ground
  (`st.ground`): dirt (`groundDirty` 2.5 an hour), soreness (mood falls past 30, fades 40 an hour up),
  and minutes counted; an hour in a day without seats is the `groundSit` lesson at the nightly
  review, which also shortens how long they sit there; the first one learned moves Log seats to
  second on the board (the leader's say). Seated settlers sit on the logs' top (`SEAT_TOP`); the rig
  has a ground pose (legs out, leaning back on the hands).
- **The stack and the loads.** Logs stack as pyramids of one size per bay (as many across as fill
  0.62 m), on the storage deck once it stands and behind it when full; stones in courses of six;
  site materials stack at the site, dropped loads where they fell. A carried log rides the shoulder,
  a dragged one trails from the hands, sticks are a bundle, stone is held in front. Stones are a
  rough-hewn box (zmh-materials' `hewnMesh`, `mat-hewn.js`, moved there from `stones.js` on 2026-12-06; a fix there made every stone its stated size, 2.6 cm a side bigger than before) in the kit's basalt. Pulling any log from a pile is fine (the CD).
- **The call.** Once phase 1 is done a gold phone blinks first in the top bar; it opens the status
  report (what is built, logs in storage, each founder's lessons and lowest meter) with **Not yet**
  and **Make the call** (input `call`, replayable). The boat lands `ARRIVAL_HOURS` (3) later, shown
  as "boat due" in the bar: Dov, Esme, Fenn and Gus (`NEWCOMERS`), `ARRIVAL_RATIONS` (24) dried
  meals and the crate (`CRATE_TOOLS`: sledge, planer, saw, at 100%). Nothing uses the crate yet.
  Play goes on with eight (measured on 4 seeds: no collapses in the 10 days after, food holding).
- **Saves.** `SAVE_V` 2: a save from before logs and stones by size is refused whole (the page sets
  it aside), not half-loaded.
- **Checks.** Sim § materials (17 rows: yields, felling at the tree, split stone, the 16-tree search,
  the job fallback, the lesson and its negative, the seats, the call, eight-settler saves, the old
  save refused, the climb and its flat negative), each break-tested with `negtest.sh`; the drive
  suite's building row now draws a lean-to half and fully built.
- **What the bugs were** (traces in `.claude/notes/20261205-colony-sim-wood-and-stone.md`): chopping
  thin air was a preempted task resuming at its work step, not its walk (18% of chop ticks more than
  4 m from the tree; 0 now); an idle gatherer on seed 32 was the tree search looking only at the 16
  nearest standing trees; the lean-to's thatch fell the wrong way because the site frame is a mirror
  of the world's.

### Limbing and carrying (2026-12-06)
- **The CD's playtest** (2026-12-06, verbatim in the session): carried sticks and logs looked like
  they impaled the settler through the chest; limbs in reach should be cut off a standing tree one at
  a time, seen falling to the ground with a puff of dust, cut into pieces left on the ground, and the
  pieces carried home on the shoulder or in the arms; once the limbs in reach are off, go to another
  tree with low limbs or fell this one and keep working on it. And: carried rocks morphed between two
  shapes about once a second.
- **The morph** (traced): `emit()` chose a carried piece's mesh variant from a hash of its world
  position, so a load changed shape as it moved (109 changes in 10 s of walking). A carried piece now
  has its own variant, its index in the load (`v`). Why the CD saw a 0.5-1 s period is not traced
  (a hypothesis: the hash's flips aliasing at the frame rate).
- **The impaling** (traced): every log was laid along the walk direction at the hands' midpoint,
  which is inside the chest. `rig.js` `carryStyle(load)` now picks one of four: `drag` (one log too
  heavy), `shoulder` (any log longer than `SHOULDER_LEN` 1.0 m: across the right shoulder, logs side
  by side and stacked, the right hand on top, the left arm free), `arms` (short logs across the
  forearms in front, stone in front of them) or none. `carryLayout(load)` gives each item its anchor
  (`sh` the right shoulder, `arms`, `handL`), offsets in the body frame, a yaw and its variant;
  render.js only places them. Stone with a shoulder load hangs from the left hand. Sim § carry checks
  that nothing passes through the trunk, neck or head capsules for 12 loads while walking (and that
  the old layout fails it).
- **The arms are zmh-anim's** (2026-12-06, moves version 3 at e57ad85): `rig.js` `carryArms` is glue
  round the kit's `carryArms(P, style, { fw, rt, s, load })`, worn after `gaitPose` (walking) or the
  work pose (standing). Its only Colony Sim part is `load` for a shoulder carry: the pile lies 0.12 m
  forward and 0.03 m right of the shoulder joint with its top at the highest item (capped at 0.12 m),
  so the right hand rests on what `carryLayout` draws. The kit puts the elbows down and out under an
  armful and leans the trunk back 0.06; a **dragged log** now hangs from a straight right arm behind
  the hip with the body leaning into it (before, it was held at the armful's grips in front), and
  render.js lays it from the right hand (`J[12]`) to the ground behind. **Setting an armful down**
  (the `drop` act with an `arms` load) is the kit's `setDownArms`: its own group `drop:set`, so the
  drop's crouch (0.3 m) does not stack on the kit's own 0.56 m, with `k` a smoothstep over 0.8 s of
  work time from the act's start (`rig.actWt`), then held until the sim takes the load (a drop lasts a
  game minute, 1.25 s at 1x). A shoulder or dragged load keeps its carry through the drop (**assumed,
  not decided**: the kit has no shoulder set-down), and so does a drop with nothing in the arms
  (picking up the pieces of a limb).
- **Limbs in reach** (`trees.js`): `treeLimbs(isl, t)` is a tree's order-1 limbs whose cut, where the
  limb meets the trunk, is at `REACH` (2.0 m, assumed) or lower, a run from the lowest (a limb above
  one with no wood waits its turn), each with its cut, diameter, `cutMins`, lowest point and pieces.
  On seed 1 only oaks have any, and every oak's nine limbs are all under 2 m (the highest cut 1.99 m),
  so the limit does not bind there (sim § limbing proves it on a taller oak); a pine's lowest limb
  yields no wood, so the run stops before it starts, and pines and palms are felled as before. `limbPieces(isl, t, j)` lays a cut limb's pieces where it falls:
  straight down from where they grew, 0.35 m out from the trunk, the higher wood heaped up to 0.45 m
  on the lower. `freedByCut` is what the cut off the trunk frees by itself: only a one-piece limb;
  every other piece, sticks too, is cut free on the ground.
- **The sim** (`sim.js`): `world.limbs[id] = { n, down: [{ j, t, bucked, taken }] }`. Effects
  `limbStanding` (each tick: the tree still stands, the limb is the next, the tree is ours),
  `limbCut` (n++, the limb down, event `limb`), `limbBuck`, `limbTake` (up to a load of the pieces cut
  free). `fell` starts `taken` with the cut limbs' pieces, so no wood is counted twice; lying limbs
  are obstacles to walk over like fallen trees. Saves keep `world.limbs`; an older save loads with none.
- **The brain** (`brain.js` `treeJob`): a gatherer first finishes wood already on the ground (a fallen
  tree, then a cut limb), then a tree already started (its next limb, else fell it if its wood is
  wanted), else the nearest free tree within 60 m whose next limb has wood wanted (assumed rule),
  else fells the started tree, else picks a new tree (`treeToFell`) and limbs it if it can. A limb
  job: stand beside the trunk 0.9 rad off the limb (not under it), chop for its `mins`, then step to
  each piece and cut it free (`buck`), gather the pieces (`limbTake`) and carry them to the stack.
- **The look** (`render.js`, zmh-flora `pruneTree` / `removePlant`, upstream in zmhstudio): a limbed
  tree is drawn as its plant regrown without its n lowest limbs (`extraPlant(kind, variant, 'c', n)`,
  grown in the worker, about 1.9 s for an oak); the falling limb is the plant of that limb alone
  (`'l'`, about 0.45 s), drawn at the tree's place dropping under gravity (`T = sqrt(2 drop / g)`,
  drop = the limb's lowest point + 0.1 m), in real time whatever the game speed. While someone is at a
  tree both next plants are grown ahead; until they arrive the tree keeps its last plant and the limb
  falls as its logs. On landing: a puff of 26 dust sprites over 1.8 s along the limb (the campfire's
  particle program, normal blending, darker at night), then it lies as its logs (`klog` meshes, a
  piece cut free nudged off the line). Plants nothing draws any more are removed from the GPU. The
  frame returns `dust` and `falling` for checks.
- **Bugs found on the way** (traced): a site stopped under 0.05 h short of done was never offered
  again (`buildable`'s margin), so seeds 28 and 44 sat at 99% of a lean-to for 20 days and never
  finished phase 1; a site with all its parts there is now always buildable. And `build.mjs` turns
  `export const a = 1, b = 2` into a declaration of `a` only, so the page threw `SH_U is not defined`
  while the Node suites passed; the build now refuses a multi-name export statement. The same shape bit again on 2026-12-06: `import { carryArms as wearCarry }` left `wearCarry` bound to nothing in the page (imports are removed, so a renamed one has no binding), so the build now refuses an import renamed with `as` too.
- **Checks.** Sim § carry (6 rows: the last two that the arms are the kit's, an armful at its grips and a drag from a straight arm behind the hip, and that setting an armful down brings the hands to the ground) and § limbing (6 rows: reach and order with a taller oak, pieces
  on the ground, the effects in turn, the fell keeping none of a cut limb's wood, 3 days of seed 7,
  saves), § materials' buildable row; each negative-tested through `negtest.sh`. Drive suite: a
  carried load keeps its meshes as it moves; a limb falls leafy, then dust, gone within 2.5 s; the
  tree drawn as its pruned plant.

### Graphics levels (2026-12-05)

The CD, on a phone at as low as 13 fps on Low: "No loose stones on "low" graphics setting. Don't
automatically do anything different based on device auto detection, bake these things into the
graphics setting levels." So every difference is a field of `GFX` in `render.js`, nothing reads the
device (the drive suite greps the page for `matchMedia`, `userAgent`, `screen.width` and the like),
and Auto is gone: a new player starts on **Medium** (assumed, not decided), and an `auto` kept by an
older build reads as Medium. Every field applies live (`R.setGraphics()` re-lays the grass, the
rocks and the stones, remakes the ground maps at a new size and sets filtering on the maps).

| Field | High | Medium | Low | What it buys |
|---|---|---|---|---|
| `dpr` (cap) | 2 | 1.5 | 1 | pixels: a phone at 3x drew 2x before; 1x is a quarter of the fragments |
| `lodScale` | 1 | 0.7 | 0.35 | plants hand to cheaper levels nearer |
| `minLod` | 0 | 0 | 1 | Low never draws the full-leaf mesh: 1 leaf in 6 (oak 319k to 52k triangles) |
| `grassRadius` / `grassDensity` | 20 / 1 | 16 / 0.7 | 10 / 0.3 | blades |
| `groundPx` / `groundDetail` | 256 / 1 | 256 / 1 | 128 / 0 | ground maps and their second read |
| `groundFar` | 160 | 120 | 60 | metres of textured ground |
| `aniso` | 4 | 2 | 1 | texture filtering at grazing angles |
| `rockDetail` | kit | kit | 2 | boulder triangles (398k to 100k on the suite's island) |
| `scatterR` | 140 | 80 | 0 | loose stones; none on Low |

`minLod` and `aniso` are kit options added for this (zmh-flora `draw({ minLod })` / `pickLod()`,
zmh-materials `{ aniso }`, `setAniso()`, `groundAniso()`, 9eaa9e1). Measured in software GL at a
412x915 phone viewport (deviceScaleFactor 2.625), best of three frames: Low 154 ms at 70 m, 274 ms
at 12 m, 181 ms at 400 m, against the shipped Low's 1285 / 2126 / 562 ms (about 8x); Medium 1169 /
1824 / 341, High 2709 / 4092 / 552. Software GL is not a phone: the ratio, mostly the quarter of the
pixels, is the evidence; the phone's own frame rate is not measured. Drive suite § 11.

### Motion

Settlers walk on the zmh-anim kit's rules (plan colonysime, 2026-11-28). IK and the pose come from
`anim-rig.js` and the locomotion from `anim-gait.js` (below). Work with tools is zmh-anim's tool use (§ Tools in hand); the stationary acts are zmh-anim's moves (below); carrying and setting an armful down are zmh-anim's `carryArms` and `setDownArms` worn on the gait (§ Limbing and carrying); only the work poses while carrying (a standing act with a load) are still Colony Sim's own.

**The locomotion is zmh-anim's gait** (2026-12-06, ADR 0001 item 2; `anim-gait.js`, vendored by
`tools/vendor-anim.mjs`). The kit's `gait.mjs` was transcribed from this file at f99d1b6; putting it
back replaced `motion`, `lift`, `stanceAnkle`, `heelNeed`, `footPose`, `reachFix` and `loco` with three
calls. `makeRig` makes the rig the kit's gait object (`createGait`) with Colony Sim's fields beside
it, so `toolPose`, `movePose` and `tools/gait.mjs` read and write the same fields as before.
`updateRig` picks the gait's mode from the act: walk and run `'move'`; a move, or tool work with the
arms free, `'held'` (the pose writes the drawn ankles back with `plantFoot` and sets `py`); anything
else `'stand'` with its `CROUCH` drop. `advanceGait` plays the frame (tempo `min(mult, 4)`,
substeps, the sliding cycle), then `pose` asks `gaitPose` for the feet, pelvis, lean and arm swing.
The feet stand on `surfaceAt` (the ground or a fallen log); the lean and the sliding feet keep the
bare heightfield (`terrain`, which the kit gained for this: with one ground the 10x sliding feet
jumped onto logs, worst snap 0.22 to 0.52 m/frame^2).
- **Proved, then changed.** Every joint of every settler, every frame (seed 1, 240 s at 1x and 10x),
  was recorded from the old code; the new glue run with the old code's act-to-mode mapping matched it
  exactly (0 of 14,400 frames differ at either speed). Two things then changed on purpose: tool work
  and every move are `'held'` (the old code ran them as a standing gait whose settle steps the pose
  overwrote, so its clock ran on under the work and the first step after it was not a set-off), and
  the lean and sliding feet read `terrain`. Measured on `tools/gait.mjs` (180 s), before and after:
  seed 1 1x 15.8 / 16.6 snaps per 1000 (legs 14.5 / 14.4), worst 0.066 / 0.068; 4x 841 / 839;
  10x 107 / 107, worst 0.21 / 0.22; seed 3 1x 18.4 / 18.2, worst 0.062 / 0.047; step length,
  cadence, foot slide and yaw acceleration unchanged to three figures.

**The stationary acts are zmh-anim's moves** (2026-12-06, ADR 0001 item 1; `anim-moves.js`, vendored
by `tools/vendor-anim.mjs`). `moveOf(rig, act)` picks the move: sleep, collapsed, squat, talk, look
and bathe by name; eat on a log seat `eat-log`, anywhere else `eat-ground`; sit on a log seat
`sit-log`, on the ground `sit-cross` or `sit-ground` by the settler's habit (`rig.cross`, half the
settlers each, from a hash of their look). `movePose` carries the kit's figure (origin, facing +x,
right +z, flat floor) onto the rig's root and facing as `toolPose` does, plays it at work time plus a
per-settler phase (`rig.vary`), writes the drawn ankles back as the feet's plants (the gait's settle
steps are off meanwhile) and sets the pelvis height. The moves that lie or sit on the ground are laid
on the ground's plane (`groundFrame`: slopes along the facing over 0.8 m and across it over 0.3 m,
each held to 0.6). The hands blend in and out through the same `blendHands` as the tools.
- **No chairs** (the CD's earlier report, "settlers sat on chairs that were not there"): eating away
  from a log seat (the basket in the field, the packed lunch, the meal after a collapse) was the
  old pose's chair-height fallback, 0.47 m up on nothing; it is the ground now. `sit-chair` waits for
  something at chair height to sit on.
- **The CD's call (2026-12-06):** no chairs yet; log seats and the ground serve phase 1.
- **Washing wades into the sea** (the CD's call, 2026-12-06). The layout's beach spot (`lay.bath`,
  the last point toward the sea 0.3 m or more above it) is where a bather walks to; `lay.wadeFor(depth)`
  goes on along the same line to where the sea floor is `depth` under the surface (quarter-metre
  steps, then halved to a centimetre: a beach drops 1-1.7 m in 2-3 m), and each bather washes where it
  is `BATH_DEPTH` (data.js, zmh-anim's `WATER_Y`, 0.55 m) times their height, since the kit's figure
  scales with them. The sea is not walkable, so `go(..., { wade: true })` steps leave the walking map:
  straight from the water or the beach spot, by the map to the beach spot first from anywhere else
  (`moveAlong`). Wading in and out runs at the off-map pace (`WALK / 2.5`). The scoop is zmh-anim's
  version 2 `bathe`, whose fingers go in the water (version 1's stopped 7 cm over it).
- **A wash at any depth** (2026-12-08, moves version 9): zmh-anim's `bathe` is made for the water's
  depth (`BATHE_FIT`, 0.55-1.4 m of a figure 1 tall). `rig.js movePose` gives it the sea's surface
  (y = 0) over the ground the figure stands on, over its scale: on the beach wade that is `BATH_DEPTH`
  as before; at the foot of the pier's ladder 0.83-1.32 (0.88-1.27 m of sea on seeds 1-30), where
  version 8's wash scooped under the surface. On dry ground (the pond's bank, a beach with no water
  deep enough) it is below the fit and the wash is version 2's. `brain.js` sends a wash off the pier
  only where the ladder's foot fits the bather (none of seeds 1-30 is too deep); otherwise to the
  beach. Until 2026-12-08 the pond's "swim" was version 2's wash on dry ground 10-12 m from the water.
- **A swim in the pond** (2026-12-08, moves version 10 at zmhstudio 33d5d9a; the CD's four answers: a
  head-up breaststroke and treading water; wade in to the chest and push off, swim until the feet
  touch and stand; a lap, a tread and back; a weak swimmer stays where she can stand). The explore
  trip's "swim in the pond" is `brain.js pondSwim`: from the look spot, straight down the bank to the
  water's edge on the camp side, a straight wade to where the water is 1.25 times the swimmer's height
  deep (inside the kit's `SWIM.from`), zmh-anim's `swim-off` there (a `{ do: 'pass' }` step: the
  brain places it, `at.y` the pond's bed and `h` the depth, and `sim.js execStep` plays it like the
  ladder's), a lap of 24 waypoints 9.5 m from the pond's middle (`SWIM_LAP`; 1.7 m deep on every seed,
  past `SWIM.deep` for every body), ten minutes treading water (the wash: `fx: 'bathe'`, `pond`), back
  along the same line to `SWIM.stand` short of the place it went in, `swim-stand` made for that depth,
  and a wade out. A swim leg is `{ do: 'swim' }` (`sim.js`: its own mover at `SWIM.speed` times the
  swimmer's scale in real metres a second, no path worn); every step in the water is `wet`, and
  `checkInterrupts` leaves a wet step alone, so no need pulls a swimmer out across the pond. The rig
  (`viewOf` `swim`, `rig.js swimRig`) poses `swim` or `tread` with the floor `SWIM.water` times the
  scale under the surface, the stroke from phase 0 as it begins (where the push-off ends, exactly), the
  facing turning at most 1.2 rad/s so the lap's corners round off. About 1.5 game hours in the water
  (seeds 1-3). Ada, a weak swimmer (`FOUNDERS` weaknesses), wades in to the chest and washes there
  (`bathe` given the pond's surface, `work.water` -> `rig.water`). Rows: `test-sim.mjs` § swimming.
  Assumed, not decided: the camp side of the pond is where they go in; the lap is the whole way round
  once; a newcomer swims like a founder.
- **Assumed, not decided:** which settlers sit cross-legged (half, by look); a sit on a slope tips
  with it; the log seat's top (0.41 m) is within a centimetre of the kit's `LOG_H` (0.40), so the
  move is not adjusted to it.
- **Checks** (sim § bathing, 3 rows: each body's spot is its depth within 1 cm on 10 islands; a bath wades in, washes there and wades out by the beach; every body's fingers go in the water. Negative-tested.) (sim § moves, 7 rows, each negative-tested through `negtest.sh`): the move each act plays
  matches the kit's carried onto the root; no chair (pelvis under 0.2 m off a log, on its top on one);
  a sleeper on a slope 0.14 along and 0.25 across rests its head and both ankles within 2 cm (flat, it
  misses by 16 cm; with no roll, 3.6 cm); plants follow the drawn ankles and habits differ; no thumb
  turns more than 0.5 rad a frame walking in and out at 12 phases; paused, a move holds still.

**Time-lapse policy.**
- The gait runs at tempo `min(mult, 4)`, in substeps of at most 1/60 motion-second; the pose is built
  once a frame. `rig.mdt` is the motion seconds that frame.
- Above 4x (8x, 16x) the gait plays at 4x tempo and the sliding cycle takes over (`rig.skate`).
- Paused, the walker moves exactly 0: only breathing moves. Breathing and the blend between acts run
  on real seconds. Work poses run on `rig.wt`, the same motion time (since 2026-12-05: the CD asked
  that speed reach "how fast the workers work"); before that they kept real seconds at any speed.

**Gait from the natural pace.** `viewOf` hands the rig `speed: s.speed * 48` (the pace at 1x) and
`mult`. Walk or run is chosen from that pace, never from the on-screen speed, so a walker at 4x still
walks. The kit's stride (0.84 + 0.44 v/s, 1.05-2.6, x s) is kept.

**Catalogue fixes applied.** The three biggest snap sources in the old rig, traced with
`gait.mjs --trace` (seed 1, 1x) and classified by the nearest gait event:
1. **Touch-down, 794 per 1000 movement frames.** The landing foot joined the pelvis reach clamp and
   `rig.py = Math.min(rig.py, maxPel)` dropped the pelvis 3 cm in one frame, so every joint above
   the hips snapped; the toe flipped from the swing's tilt to flat at the same frame. Fixed with a
   sprung pelvis height brought down to what the planted feet reach and to where a swinging foot
   will land, phased in over the swing (a landing preview, the A004 idea), so touch-down finds the
   pelvis already there. The toe's pitch runs continuously and blends to flat over 0.12 s.
2. **Lift-off, 195 per 1000.** The swing started from the flat plant while the drawn ankle had its
   heel up 0.09 m, so the ankle dropped 9 cm in a frame. Now a swing starts from the drawn ankle and
   the heel offset decays over the first 35 %.
3. **Walk start, 71 per 1000, worst 0.24 m/frame².** Neither foot lifted until its phase wrapped, so
   the body walked 0.7 m off both planted feet and the clamp folded it down. Now the rear foot lifts
   at once and the gait clock is re-timed to it; arms, twist and bob follow the clock plus a sprung
   offset, so a re-timed clock never jumps them.

Also applied: swings are events on their own clock with a length fixed at lift-off; a landing target
that glides (tau 0.06 s), is committed at 85 % and is exact at touch-down; a `sin²` arc; the heel as
a spring; sprung `runAmt` and movement amount; the blend snapshot extrapolated at its own velocity
(in motion time). Standing, a misplaced or mis-turned foot takes a settle step through the same
swing event, one foot at a time.

**Turns.** `turnStep` for the facing (the travel direction while moving, else the settler's own
yaw). Its contract: `yawRate = 0` on a teleport and on leaving lie or sit. Yaw acceleration peaks at
17.5 rad/s² (the old 7 rad/s cap switched on in one frame, 420 rad/s²).

**The sprung drawn root.** The drawn root follows the interpolated sim point through a spring
(omega 12 per motion-second, capped 0.5 m); more than 6 m away it resets and bumps `rig.epoch`, as a
teleport does. Feet land along the drawn root's direction of travel.

**Lean, hip roll, side lean.** Lean into acceleration (a/g, braking 0.025 a, spring omega 10); hip
roll about 4 degrees on the swing side; side lean 0.02 toward the stance side.

**Corrective rules (should be rare, counted).** Over 180 s at 1x, an early lift (a stance foot out of
reach lifts early and re-times the clock) fires on 0.22 % of steps on seed 1 (2 of 910) and 0.34 %
on seed 2 (3 of 874); the reach fix on 0.55 % and 1.5 % (5 and 13 frames). At 2x: 0.12 % / 0.19 %
early, 0.35 % / 0.38 % reach. At 4x: 0.32 % / 0.28 % early, 0.21 % / 0.28 % reach.

**Before and after** (`tools/gait.mjs`, 180 s from landing). The old figure is the baseline taken at
e0dbfb6, before the locomotion changed; the new is 5b0e0b4. Each cell reads old -> new.

| Run | snaps/1000 | legs/1000 | worst (m/frame²) | walkers playing run (frames) | slide cm/s; slide-mode frames | yaw accel max (rad/s²) | step length (m); cadence (strides/s), new |
|---|---|---|---|---|---|---|---|
| seed 1, 1x | 1062.3 -> 14.5 | 442.8 -> 14.1 | 0.742 -> 0.044 | 0 -> 0 | 1.00 -> 0.23; 0 -> 0 | 420 -> 17.5 | 0.745; 1.036 |
| seed 2, 1x | 1058.4 -> 13.6 | 439.2 -> 11.3 | 0.971 -> 0.043 | 0 -> 0 | 1.10 -> 0.23; 0 -> 0 | 420 -> 17.5 | 0.731; 1.014 |
| seed 1, 2x | 516.9 -> 303.8 | 358.0 -> 276.0 | 0.743 -> 0.105 | 23612 -> 0 | 13.8 -> 0.14; 0 -> 0 | 420 -> 17.5 | 0.754; 1.013 |
| seed 2, 2x | 738.2 -> 257.7 | 401.3 -> 253.1 | 0.803 -> 0.111 | 17092 -> 0 | 13.5 -> 0.14; 0 -> 0 | 420 -> 17.5 | 0.735; 0.984 |
| seed 1, 4x | 730.6 -> 872.1 | 302.7 -> 828.1 | 1.382 -> 0.265 | 23928 -> 0 | 21.3 -> 0.08; 16181 -> 0 | 420 -> 17.5 | 0.750; 1.006 |
| seed 2, 4x | 1055.4 -> 812.0 | 420.6 -> 776.2 | 0.872 -> 0.255 | 22764 -> 0 | 16.4 -> 0.08; 11156 -> 0 | 420 -> 17.5 | 0.737; 0.984 |

Old step length and cadence at 1x: 0.723 / 0.724 m and 1.077 / 1.032 (old 2x: 0.832 / 0.755 m and
1.55 / 1.70; at 4x the old rig played no walk frames, so none). Seeds 3-5 over 600 s: every 1x
target holds (snaps/1000 10-15, worst <= 0.048).

**Caveat: the 4x snap count rose.** Seed 1 went 731 -> 872 while the worst fell about 5x (1.38 ->
0.27). At 4x a swing lasts about 7 frames, so a counter tuned for 60 Hz at natural tempo reads each
lift-off as an impulse (legs carry 95 % of it, at lift-off). The old 4x figure counted a sliding
cycle with no planted feet, so the two are not comparable. Read the worst and the slide columns at 4x.

**As built, differing from the plan.**
- `main.js` passes the real game speed, 0 when paused (no 0.001 floor), so a paused walker moves
  exactly 0.
- Foot yaw follows the body's facing (landing positions follow the travel direction) to stop a toe
  flip when doubling back (a 0.42 toe snap found this).
- The blend snapshot's velocity is in motion time.
- The standing pelvis height stays 0.92·s; the kit suggests about 0.985. A follow-up.

**Tests (`gait` section, G1-G6).** One 180 s run per seed x speed, shared by the rows. Negative tests:
- G1 and G2: the sin² to sin break turned nothing red (the arc's shape is not what the counter sees);
  disabling the landing preview turns both red.
- G3: stride x1.5 reds it. G4: gait from `speed * mult` again reds G4 and G5. G6: the old 7 rad/s yaw
  cap reds it.
- G5 also requires natural step length and cadence at 2x and 4x: capping the tempo at 1 does not slide
  planted feet, it makes the body outrun them, which the slide rows alone cannot see. With that, the
  cap at 1 reds G5 (2x step 0.986 / 0.961 m); so does making the sliding cycle play from 2x.

### Crossings: getting past a fallen log (2026-12-06)

The CD's answers (2026-12-06): fallen logs, low branches, rocks and ledges, and steps the settlers
build, all four; the router takes the quicker way, each obstacle costing its move's time plus a little
effort. **This step does the first two as far as they exist on the island today**: the pieces of a
fallen tree and of limbs cut off standing trees, lying on the ground or held up off it by a limb, and
the low limbs still on standing trees. Ledges followed on 2026-12-07 (§ Rock ledges), then the steps up the scarp (§ Steps up the scarp). The shore steps were dropped (the CD, 2026-12-07: the settlers bathe and fish from the landing beach).

- **The kit's contract** (zmh-anim 7c23281, `passFor` / `passPlace` / `passPose` / `passCost`; the
  procedural-animation skill, "Hosting a pass: the placement contract"). sim.js asks `passFor` which
  pass a piece calls for from its underside and top over the ground where the walk crosses it
  (step-over to 0.45 m, climb-over to 1.05 m; a bar held up: duck at head height from 1.42 m, at chest
  from 1.0 m, crawl from 0.42 m; nothing over 1.8 m), `passPlace` where it starts and ends, and rig.js
  draws `passPose` there.
- **sim.js** `crossingAhead` looks 8 m along the leg a settler is walking for the crossings on it,
  nearest first: the pieces lying (`setAcross`, from `updateObstacles`, in a grid of nav cells and kept
  beside the sim, not on it: a snapshot copies the sim's own fields) and the low limbs of standing trees
  near the leg (`overheadOf`, worked out lazily per tree and cached by how many limbs are cut: the whole
  island is 17,777 pieces and 2.8 s on seed 1). It looks again when the leg changes or every 3 m
  (`step.look`, **in the save**: a throttle kept beside the sim made a restored run look sooner than
  the unbroken one and diverge, which the replay row caught once passes were frequent). It inserts the pass's start into the path as a waypoint
  (`cross: true`, with `step.cross`), and at the waypoint sets `s.pass` (`name`, `at`, `yaw`, `start`,
  `end`, `period`, `t`; in the save, checked by `validateSnap`). `execStep` plays a pass before
  anything else (`advancePass`): its clock in real seconds at 1x (48 game seconds each), the settler
  moved from start to end with it, `act` `'pass'`; at the end the walk goes on, dropping waypoints
  behind the line crossed. A task changed mid-pass waits for the pass to end.
- **Assumed, not decided:** under a standing tree's limb a settler ducks only at head height
  (`duck-head`); a lower limb is part of the tree, walked through as before, and standing limbs cost the
  router nothing. Taking chest-high ducks and crawls under standing limbs too broke the day's rhythm
  (12 suite rows red, 10 game days in 11 s): a settler going to a tree passes under its lowest limbs.
  A leg more than 50 degrees off square to the piece, a piece no pass gets
  past, a settler already inside the start, or one carrying a load for anything but a step-over, a duck
  at head height or a step up, walks over as before (the gait climbs onto the log). A pass is played on
  flat ground at the crossing's height (slopes are not tipped). A settler walks to the start, stops,
  turns square and goes, as the passes start and end standing.
- **The router** pays each cell a piece lies in the pass's time (`passCost` at its middle, times
  `PASS_COST_UNIT`, the nav cost of a second lost), in place of the flat 1 it paid before; a piece no
  pass suits still costs 1.
- **rig.js** `viewOf` hands the pass over (`passOf`, its clock carried between ticks); `updateRig`
  makes it its own group (`pass:<name>`, blended in and out like an act) in the gait's `held` mode;
  `passRig` writes the ankles back as plants and follows the pelvis with the rig's place and facing.
- **Checks.** Sim § crossings (6 rows; the sixth: under a standing tree's limb at head height a settler
  ducks, under one at chest height walks through): the walk across seed 3's first fallen log plays the pass
  `passFor` names and goes on beyond; the feet stay out of the log; a save taken half way over loads
  still in the pass and ends where the unbroken run did; the router pays the pass's time; over a thick
  log empty hands climb and an armful does not. Each negative-tested through `negtest.sh`.
- **Measured** (run.mjs, 30 days): seeds 1-30 finished 30/30, median day 14.3 (range 10-20.3),
  against 12.4 (10-19) with crossings switched off on the same build; seeds 31-60 30/30, median 12.8
  (9-20.3) against 13 (8.3-18). Seed 1 over two days: about 9 head-height ducks a settler a day and a few
  step-overs and climbs. The suite's stone-splitting row now waits for the seats (up to 12 days) rather
  than looking at day 6, since seed 1 finishes them later.

### Walking round trunks and rocks (2026-12-07)

The walking map's 4 m cells cannot see a trunk or a boulder, so settlers walked through them (about
0.25% of walking ticks on seeds 1-3). `detourAhead` (sim.js), asked with the same look as the crossings,
finds the nearest trunk, stump or loose rock (`solidsNear`: radius from `treePieces().baseDia`, a rock's
as render.js draws it, shrinking as it is quarried) that the leg would pass within 0.3 m of and puts a
waypoint 0.45 m clear of it on the side the leg already passes; a leg that ends at the thing (a tree to
fell, a rock to quarry) or starts beside it goes straight. Measured: 0.05% of walking ticks still inside
one (the leg starts beside it, or the look is up to 3 m old). The waypoint is in the step's path, so in
the save. Sim row: a walk aimed through a trunk goes round it a body breadth clear (negative-tested).

- **Assumed, not decided:** a boulder is walked round, not stepped up onto. The island's are at most
  0.47 m high and 1.3 m long, and zmh-anim's `step-up` is made for a ledge 3 m deep (it ends 1.5 m past
  the edge, which would be past the far side of a boulder). Step-up and climb-up are played on the
  island's rock ledges (§ Rock ledges).
- Measured with it (run.mjs, 30 days): seeds 1-30 30/30, median day 13 (9-20); seeds 31-60 30/30,
  median 13 (9-24).

### Rock ledges (2026-12-07)

The CD's answers (2026-12-07): ledges on **new islands only** (a saved game keeps the island it was
started on), and built steps, both the scarp staircase and the shore steps, after them.

- **The island is the kit's version 2** (zmh-3d 6db96b4, `genIsland(seed, { version })`): about 10 rock
  ledges at the scarp's foot and 12 on the rocky shore, flat-topped boxes 4-9 m by 3-5 m, each a **step**
  (every face 0.18-0.3 m), a **climb** (0.96-1.01 m) or **high** (1.2 m and more), four of each on the
  shore and all high at the foot (never level enough there for the others). Everything else is version
  1's bit for bit. `createSim(seed, { islandV })` makes the island (a new game `ISLAND_VERSION`); the save
  keeps `islandV`, and `restore()` reads a save without it as version 1, so a game begun before the
  ledges has none. Sim row: a version 1 save keeps no ledges, on the same ground and trees.
- **Passes made for the height** (zmh-anim d9e0dec, moves v4): `step-up` 0.12-0.32 m, `climb-up` and
  the new `climb-down` (the climb-up backwards, facing the face) 0.95-1.02 m, measured clean across those
  ranges in the kit. Colony Sim passes `h` (the face's height over the scale) to `passPlace` and keeps it
  in `s.pass.h`, so a reload plays the same pass.
- **`ledgeAhead`** (sim.js), asked with the same 3 m look as the crossings and taking whichever is
  nearer: the nearest side the leg crosses (`ledgeCrossings`), its pass from `passFor({ rise })` going up
  or `passFor({ drop })` coming down, placed square to the side. A rise to 0.12 m and a drop to 0.45 m
  are walked (the gait steps onto `surfaceAt`, which now includes a ledge's top). **Assumed, not
  decided:** a ledge is gone up only where the way off it on that leg is passable too, never within 0.6
  m of a corner, and with a load only by a step; otherwise, and where no pass fits, the walker goes
  round by the corner (0.8 m out) that makes the way shortest. Coming down with no pass that fits, it
  walks off.
- **Turning round before a climb down.** A walker reaches the far edge facing the drop and the
  climb-down starts facing the ledge, so every ledge pass starts with its clock below zero
  (`TURN_S` 1.2 s for a half turn, less for less): the sim holds the settler at the start, and the rig
  plays no pass until the clock reaches 0, so zmh-anim's gait turns the standing figure in place
  (heading inertia, feet restepped). Sim row: a save taken mid-turn ends where the unbroken run did.
- **The router** pays, in the nav cells under a ledge, the cheaper way across its depth (up one long
  side and down the other, each pass's `passCost` at that height, a walked step free), or its depth at
  1.6 m/s where no pass fits. Computed once per ledge list (`LEDGE_COST`, keyed on `isl.ledges`).
- **Found on the way:** the walking pace read the router's cost (`nav.cost`) rather than the ground's
  (`nav.base`), so every cell a fallen log or a ledge added its pass time to was walked several times
  slower (0.05 m a tick past a ledge's edge against 0.33). The pace now comes from `nav.base`; the
  surcharge is the router's price, paid in the pass. And after a pass the waypoints behind it were
  skipped along the pass's facing, which is backwards for a climb down; now along its travel.
- **Drawn** as zmh-materials' hewn basalt (`hewnMesh([len, H, depth], id + 101, rough)`, its corners
  within 4 cm so the top stays flat), from the top down to 0.25 m into the lowest ground under it; one
  mesh a ledge. The static upload names its meshes by key, and the ledges were at first counted but
  never sent (`ledgesUp` now counts what is). The settler's shadow disc sits on `standAt`.
- Rows (sim, `ledges`): version and save; a 0.22 m ledge stepped up and walked off; a 0.985 m ledge
  climbed up, turned on, climbed down, standing on the top between with the ankles out of the rock; a
  1.3 m ledge and a climbable one with a load walked round; the router's price; the mid-turn save.
  Page: every ledge drawn as a mesh and sent to the GPU. Each negative-tested.
- Measured with it (run.mjs, 30 days, version 2 islands and the pace fix): seeds 1-30 30/30, median
  day 13 (9-19.8); seeds 31-60 30/30, median 12.4 (10-17.5).

### Steps up the scarp (2026-12-07)

The CD's answer (2026-12-07): built steps, **both**, the scarp staircase first and the shore steps after
it; a goals-board job, climbed with zmh-anim's stairs, taken by the router where it is quicker. The
shore steps were then **dropped** (the CD, later the same day): the camp's beach already runs down to
the sea (measured on seeds 1, 3 and 5: about 48 m of walkable sand from camp to the waterline; the only
drops at the sea are banks of 1.2-1.8 m straight into the water), and the CD chose to have the
settlers bathe and fish from the landing beach, with a pier for deeper water in phase 2 (TODO.md).

- **zmh-anim moves version 5** (zmhstudio 76225ed): `stairs` is made for a **flight**, `{ rises, tread }`,
  each rise 0.1-0.2 m or 0 for a landing inside it, treads 0.25-0.32 m, up to 400; and `stairs-down`
  walks down the same flight facing down, placed with the same `at` (the foot of riser 0) and `yaw` (up
  the flight). Colony Sim passes the flight in place of a height (`s.pass.h`, kept in the save).
- **Where (`src/steps.js`, `scarpStairs`; assumed, not decided).** The scarp is 17-26 m of near-vertical
  rock on 2 m cells, so a flight laid straight up it would stand 9-13 m off the face. It runs **across
  the face** instead: a straight line in plan through a point of the face within 90 m of the falls, at
  30-88 degrees off the slope, its treads 0.28 m, each a step of 0.12-0.18 m or a landing where the
  ground runs level, as low as it can be and never under the ground across the walker's width. Of those
  lines, the one with the least fill (how far a tread stands over the ground beside it), a little for
  length and distance from the pond, that climbs at least 80% of the falls' drop, keeps 8 m clear of the
  falls' sheet of water (a flight drawn behind it was the first screenshot's), has no water on or by it,
  joins the main walking region at both ends and saves a walk at least three times its own length.
  About 0.3 s an island, once (`FOUND`, keyed on the island). Seeds 1-10: 109-157 treads, 18-26 m of
  rise, 2-13 landings; foot to top 3.0-4.5 game hours round by the ramps, 1.3-2.7 by the steps.
- **The goal.** `steps`, "Steps up the scarp", is not on the board at first: the leader adds it once,
  when phase 1 is done and the pond has been seen (`offerSteps`, latched by `sim.stepsOffered`, so taken
  off it stays off; the CD can add it from the board sooner). Its site keeps the flight (`x.stair`), costs
  **labour only** (cut and set on the spot: `wanted()` is empty, `readyParts()` every tread,
  `partCount()` the treads), 0.08 working hours a tread (`TUNE.stepHours`), built from the foot. Seeds
  1-4: built 0.3-4 days after phase 1.
- **The router** (`nav.js`): `setLinks()` adds ways the grid does not have, a link from the stairs pass's
  start to its end (and one back down), each end joined to the walking map at the nearest main-region
  cell within 8 m (an end by the cliff lies in a 4 m cell the map calls impassable). A link costs its
  pass's time and effort plus the walks to those cells, times 1.08, the 4 m grid's own overstatement of
  a straight walk (without it the router took the steps on seed 4 where walking round was quicker).
  `findPath` marks the link's two ends (`{ link }`, `{ linkEnd }`) and string-pulls the runs between
  links on their own, never pulling a line to or from a link's end (it cut down the scarp when it did).
  `updateLinks(sim)` sets them from the built flights on completion and on load; a waypoint for a link
  no longer there makes the walker plan again.
- **The climb** (`stairAhead`, sim.js): within the 8 m look of a link's start, the walker's own start
  for the pass (the flight scaled to the walker: the kit's flight is at scale 1), then zmh-anim's
  `stairs` or `stairs-down`, turning first to face the way it goes (`facing()`: down the flight for
  stairs-down). Both are in `CARRY_PASSES`.
- **The lookout** (brain.js, assumed, not decided): once the steps are built the hunter goes up them
  every 3 days in the morning with food in hand, looks out over the island from above the falls (+8
  mood) and comes home the quickest way. Seeds 1-4: the flight climbed 4-7 times in 10 days.
- **Drawn** (render.js) as zmh-materials' hewn basalt, a block a tread from its top down into the lowest
  ground under the flight's width, in 0.25 m bands (one mesh a band, instanced), laid from the foot up as
  the work goes on; boxes when the kit is not up.
- Rows (sim, `steps`, 16): the flight on seeds 1-10; found in under 3 s; offered after phase 1 and the
  pond (neither alone) and only once; labour only; the router takes it built and quicker, never unbuilt,
  and down by stairs-down; every leg but the flight on walkable ground on seeds 1-10 both ways; a walk up
  and down with a walker 1.06 tall, feet never in a tread and the lower one on a tread, facing the way it
  goes; a save half way up; a save without its flight refused. Page: the treads laid half at half the
  work, all when done, none once gone. Each negative-tested (an unscaled flight, pulled link ends, links
  not rebuilt on load, facing up on the way down, materials asked for, offered before phase 1, no
  time-saved rule, no falls clearance).
- **Found on the way:** the drive suite's reload row read the clock three frames after Continue, by
  when the restored clock had run on at 1x (frames of 1.7 s under SwiftShader moved it 300 game
  seconds), so it went red on frame speed alone while the restore was exact. It now reads the clock in
  the same task as the click. And a frame's stats object (`mat`, `flora`) is the renderer's own,
  reused by every frame: a row that keeps one and draws again reads the later frame's numbers, so the
  steps row draws in its own evaluate.
- Measured with it (run.mjs, 30 days; the steps come after phase 1, so unchanged): seeds 1-30 30/30,
  median day 13 (9-19.8); seeds 31-60 30/30, median 12.4 (10-17.5).

### The rowboat (2026-12-07)

- **The CD's brief:** "a row boat that brings them (any settlers and their equipment) in from ocean to
  base camp landing area. This beach must always be suitable as a place where the boat can easily park
  from the water onto the land ... There can be one person always on the boat rowing, and that person
  can take the boat away when they are done unloading." Asked, the CD chose **one rowboat for every
  trip**: the founders on day 1, the call's newcomers, and every later delivery.
- **Plugin first (ADR 0001):** the beach is the island kit's version 3 (zmhstudio 9d4a8d2: sand at 1
  in 12 at the landing), the boat zmh-3d's boats kit v1 (b495d2d: a 14 ft rowboat and its oars), the
  rowing and the passengers' seat zmh-anim's moves v6 (84d6730: `row`, whose numbers are the boat's
  rowing seen from the thwart, and `sit-boat`). All three vendored at 5d604e4. New games are on island
  version 3; a save keeps the version it began on.
- **The trip (`sim.js` § the rowboat, `boat.js`).** `sim.boat` is `{ trip, leg, d, row, aboard, cargo,
  next }`, saved. Legs: `in` (70 m from the sea at 1.3 m/s, 43 game minutes), `ashore` (beached; a
  passenger stands every 30 game seconds, bow seats first, walks up the boat on their own side, past the
  rower, and over the bow 0.6 m past the stem; then the crate is set on the sand; a minute later)
  `back` (8 m stern first), `turn` (150 game seconds) and `out` (70 m), then `sim.boat` is null.
  `row` is the distance rowed (backwards while backing), so the rower's stroke phase is the boat's own
  and the oars bite as fast as it goes. A passenger is `s.aboard = { seat, m }` (`m` null seated, else
  metres along the way out) and does nothing else: `runSettler` returns at once.
- **Where it beaches (`boatPath`).** Along the beach's own direction (island v3), or on an older island
  straight out from the landing away from camp; the boat comes in from 60 m out a quarter metre at a time
  until its keel (sampled every 10 cm stem to stern, its line rising to the stem) would come within 2 cm
  of the ground. On v3 that is the water's edge (1.5 m out); on v1 and v2 the foot of the old landing's
  bank, where the stem's top is about level with the bank.
- **The deck.** While a boat is in, `surfaceAt` (trees.js) asks `deckAt`: inside the hull a walker stands
  on the floorboards, a thwart's top where they cross it, and the stem's top over the bow, so a passenger
  steps up onto the bow and down onto the sand as onto a log. `setDeck` is one per page, like
  `setFallen`, and is set by the sim from the boat's pose each tick and by `restore`.
- **Founders day 1.** A new game opens with them seated at sea at 06:00; they are ashore by about 06:45
  and the boat gone by about 07:45. `createSim(seed, { ashore: true })` starts them on the landing with
  no boat (the scenario tests use it). The call's boat sets out `ARRIVAL_HOURS` after the call (and once
  no other boat is in); `call.landed` is when it beaches; the rations and the phase 2 tools come when its
  crate is set on the sand.
- **Drawing (`main.js` `boatScene`, `render.js`).** The boat between ticks like a settler, riding the
  water shader's own swell (`swell`, faded out within 3 m of the beach). It floats 16 cm high
  (`BOAT.lift`), so its floorboards stay above the waves and no water is drawn inside it. The hull and
  oars are drawn by the tool program (`toolVAO('boat:hull' | 'boat:oar')`), the crate a box. The rower
  (`ROWER` in data.js) is one more rig drawn after the settlers, never followed or picked; seated
  passengers play `sit-boat` on their seat (`rig.js` `boatRig`), the rower `row` on the distance rowed,
  or `sit-boat` with the oars shipped along the gunwales while beached. Figures in the boat cast no
  ground disc.
- **Assumed, not decided:** 1.3 m/s; 70 m out; two passengers on the bow thwart facing aft and two on
  the stern sheets facing forward; a boatman from the mainland as the rower, with his own look; the boat
  riding light (16 cm high); the crate staying on the sand at the landing; the founders landing at about
  06:45 rather than 06:00; the newcomers' rations and tools arriving with the crate.
- **Rows.** Sim (`boat`, 6): the founders' trip on seven seeds (seated and idle, the keel never
  through the ground and under 8 cm clear when beached, walking on the deck, ashore on open ground within
  72 minutes, the crate on dry sand, gone within 132); the same on a version 2 island; a save on each
  leg plays on the same; a save from before the boat has none; the deck; the oars on the right hands. The
  call's row (`materials`) now waits for the boat and its crate. Page: a new game opens on the boat
  (founders seated, the rower's hands on the handles, the boat drawn), and the trip runs out. Each
  negative-tested (beaching into the sand, passengers working, no deck, an old save given a boat,
  nobody stepping out, no tools in the crate).
- **Found on the way:** a new game did not set the router's obstacles (`updateObstacles`) until the
  first tree fell, so the ledges' costs (2026-12-07) were missing until then while a restored game had
  them at once, and a save taken before the first fall walked differently when loaded. `createSim` now
  calls it; the mid-trip save row found it.
- Measured with it (run.mjs, 30 days): seeds 1-30 30/30, median day 13 (10.3-25.3); seeds 31-60 30/30,
  median 12.7 (9-19.9).

### Rope and lashings (2026-12-07)
The CD's brief: rope "from plant fibers ... can be used in phase one also to bind logs together when
basic stacking/tension/pressure methods are not sufficient for holding a log structure together".
Built plugin first (zmhstudio 1a66820): zmh-materials' `lib/rope.mjs` (sennit 12 mm thick, a
`rope` material, a diagonal lashing round any two poles with frapping turns where they stand apart,
a coil) and zmh-anim's moves v7 (`make-rope` seated on a log, `make-rope-ground` cross-legged,
`lash` standing at a joint made for 1.0-1.7 m).
- **Rope in the stock**: the key `rope`, a length of about 5 m (0.5 kg), carried like anything else
  (alone it is a coil over the shoulder, not drawn: the arms swing free), delivered by `deliver`,
  listed "N lengths of rope". `validateSnap` accepts it.
- **Lashing parts** (`structures.js`, `B.lash(i, j)`): a part `{ k: 'rope', lash: [i, j], a, b, x, y,
  z, h }` after the two logs it binds, its centre zmh-materials' `lashPath` centre, so `costOf` counts
  it as rope. Each lean-to's post tops to the beam over them (3, 2, 2) and the drying rack's two A-frame
  heads (2): nine lengths in phase 1. Because `structures.js` calls `lashPath` as it loads,
  `build.mjs` puts the materials kit before it.
- **Making rope** (`makeTask` `rope`): walk to the nearest standing palm, 15 minutes gathering fallen
  husks (`pick`), back to the fire seat, 80 minutes rolling (`rope`: `make-rope` on a log seat,
  `make-rope-ground` without; on the ground it counts as sitting on the ground, dirty and sore, so it can
  teach `groundSit` and bring the seats up the goals), three lengths into the stock (`makeRope`).
  `shortfall` counts rope (`sh.rope`); the architect makes it after delivering, the leader after
  foraging.
- **Lashing** (`makeTask` `build`): when the part a site puts up next (`nextPart`) is a lashing and
  its rope has come, the builder walks to the joint, stands a lash's reach from it (`LASH.ahead`
  scaled by their height) on the side toward the fire, faces it, and works `lash` with `h` the
  joint's height over where they stand, until that part is up (`UNTIL.buildStep` with `part`). The
  ordinary build step stops when the next part is a lashing. `lash` is light work. The rig passes the
  height to the move in the figure's own units (`h / s`; a move is made for a figure 1 tall), held
  to the move's range.
- **Drawing**: `buildParts` draws each lashing as a `lashMesh` built in world directions about the
  joint (the site frame mirrors the world's, so it cannot be turned into place), one mesh per
  building, part and camp facing; `stack()` lays rope as coils beside the stone, four to a row, up
  to 12; the frame's `mat` stats count `lashings` and `coils`.
- **Old saves**: a site under way gets the rope its building now costs added to its `need`; a site
  already finished is drawn with its lashings.
- **Assumed, not decided**: which joints are lashed (where a log rests on another with nothing but its
  weight and a lean to hold it); palm husks never run out; three 5 m lengths in 80 minutes (two left
  phase 1 two days slower, three put it back); the leader and the architect make it; the builder
  stands on the joint's side toward the fire; rope carried is not drawn.
- **Tests**: `test-sim.mjs` section `rope` (8 rows: the lashings on their logs and costed; rope
  rolled at the fire; the first lean-to built with its three; each lashing tied at its joint, facing
  it, at its height; each founder sent to stand at their own reach; the hand round the joint for every
  founder at three heights; the pelvis on a log or the ground; an old save), each negative-tested; the
  drive's rope row (none drawn before the build reaches them, three after, pixels round a joint, four
  coils for four lengths).
- Measured with it (run.mjs, 30 days): seeds 1-30 30/30, median day 13.3 (8.5-19); seeds 31-60 30/30,
  median 12.5 (8.4-17); seeds 31-60 bad player 30/30, median 14 (8.9-22.8).

### The pier (2026-12-07)
Step 4 of the CD's phase 2 brief: "a simple pier with a ladder", of logs, planks and rope, "for
spear fishing in deeper water". Built plugin first: zmh-3d's hand tools v3 (a sledgehammer, a rip saw,
a jack plane: zmhstudio f6c6416), zmh-anim's tool use v3 (`drive`, `rip`, `plane`, and `fish-deck`,
gigging down from a deck) and moves v8 (`ladder-up`, `ladder-down`, made for a ladder 1.2-2.6 m high:
db7140f).
- **Where** (`pierPlan`): straight out to sea, parallel to the camp's line down to the beach, 9, 13, 17
  or 22 m to one side of it (the first that works, clear of the rowboat's lane), from where the sand is
  low enough for the sill to lie under the stringers to the first row of posts standing in water 1 m
  deep (`PIER.depth`), in 2.4 m bays (an 8 ft stringer), at most 8. Rejected where the floor comes back
  up under the deck, where there is no beach behind the root, or where the ladder would be out of
  zmh-anim's fit or need a rail longer than 8 ft. Seeds 1-10 all have one, 2-6 bays.
- **What** (`pierParts`, in the site's frame like every building, so `render.js buildParts` draws it):
  medium posts in pairs driven 0.45 m into the floor (whole feet, so deeper where the foot is
  rounded up), a small 4 ft log across each pair (on the sand, the sill), each post lashed to its cap
  with a length of rope, two medium 8 ft stringers a bay, and planks (`materials.js PLANK`, a 4 ft board
  25 x 4 cm, zmh-materials' `plankMesh`) across them 0.3 m apart, the deck's top 0.45 m over the sea
  (what `fish-deck` is made for). The ladder hangs off the seaward end: two small logs for rails from
  0.1 m under the lowest rung to 0.9 m over the deck (`LADDER.rail`, the handholds), and 2 ft sticks for
  rungs at zmh-anim's `rungsOf` heights. Seed 1: 3 bays, 52 parts, 24 planks, 6 lengths of rope. Its
  cost is counted off its parts (`pierCost`) and kept in the site with the plan (`x.pier`), which
  `validateSnap` checks.
- **Planks** (`makeTask` `planks`): a stock key `plank` (8.5 kg; carried flat on the shoulder, stacked
  two wide beside the stone in storage). `shortfall` turns planks the stack lacks into large 4 ft logs
  (`TUNE.planksPerLog`, 3 a log), so the woodcutters fell for them; the architect, with a tool bench and
  the crate's saw and planer free, fetches a large log from storage (carried, dragged when heavy),
  rips it on sawhorses off the bench's end (`rip`, zmh-anim's own sawhorses and board drawn as props)
  and planes the boards on the bench (`plane`, standing with the bench at their right), and three
  planks go on the stack (`makePlanks`).
- **The goal**: once the crate has landed (the sledgehammer is in the tools) and the tool bench stands,
  the leader puts "Pier with a ladder" on the goals board, once (`offerPier`, like the steps).
- **The work** (`pierWork`): one part a task, in order: every post first, wading, the builder a stride
  (their own height) landward of it with the sledgehammer (`drive`); then the sill and caps and the
  lashings (`lash` at the joint's height over the floor) and the stringers, still wading, under where
  the deck will be; then the planks from the beach outward, each nailed (`build`, its bench and nail
  left out: `props: false`) standing on the deck already laid; then the ladder, bored with the brace
  (`drill`) from the deck's end. 0.2 working hours a part (`TUNE.pierPartHours`). Seed 1: offered day
  20, done day 31, the planks the slow part.
- **Walking on it**: `trees.js setPiers` (one set a page, reset by a new game, set from `sim.js
  updatePiers` whenever a plank goes down, the pier is finished or a game is loaded) puts the deck in
  `surfaceAt` as far as its planks go, with a 0.8 m ramp up from the sand at the root; a figure at work
  stands on it too (`rig.js toolPose` asks `workGround`). The sea is not on the walking map, so a
  `go` with `pier: id` walks to the beach behind the root and then straight out along the pier
  (`pierRoute`), and anyone out on a pier (`onPier`, wading beside it included) leaves by its root
  first, never off its side.
- **Using it**: the hunter fishes off its end with `fish-deck`, facing out to the side, the catch
  `TUNE.pierFish` (1.6) times the shore's; and a wash goes out along it and down the ladder
  (`{ do: 'climb', site, down }`, zmh-anim's `ladder-down` made for its height and scaled to the
  climber), washes at its foot, swims back to the ladder (`straight`) and climbs up (`ladder-up`).
- **Assumed, not decided**: where it goes and how long (1 m of water at its end, 9-22 m to the side of
  the boat's lane); its make (bents of two posts and a cap, lashed; stringers; planks 0.3 m apart; a
  ladder hung from the end); 3 planks a large log; the architect makes them; 0.2 h a part; everyone
  washes off it once it is built; the catch 1.6 times the shore's; a ramp onto it from the sand drawn
  as nothing; a builder wading under the deck before the deck is laid. Known: a task broken off
  mid-rip loses its log. The bather at the ladder's foot washes with zmh-anim's `bathe` made for the
  depth there (§ Motion, A wash at any depth; until 2026-12-08 the hands washed under the surface).
- **Tests**: `test-sim.mjs` section `pier` (12 rows: a pier on seeds 1-10 in the ladder's fit; every
  part resting on the one under it, the rails and rungs where the ladder has them, the lashings on
  their logs, the order and the cost; the deck and its ramp as the walking surface; a phase 2 camp puts
  it on the board and builds it in order; planks ripped and planed at the bench; posts driven wading a
  stride landward; planks and ladder worked from the deck; fishing off its end; a wash down the ladder
  and up, and drawn at its foot every body's fingers in the water with the wrists out; off it by its root; a save mid-build restored and played on identically), negative-tested
  (no deck, stringers sunk, never down the ladder, no root, a shallow catch, a driver standing too
  far); the drive's pier row (none of its parts at the start, half at half, all done with lashings, the
  beach's picture changed; planks in storage drawn one a plank).

### Exploring: the four points of interest (2026-12-07)
Step 5 of the CD's phase 2 brief: explore "to identify points of interest, like freshwater pond,
waterfall, cave, clusters of harvestable food sources (lets have a few varieties: raspberry bushes,
blueberries, bananas)"; "Once one of these POIs has been identified, it is made known to the leader".
Built plugin first: zmh-flora v2 (zmhstudio 95be0cb) added the raspberry, the blueberry and the banana
plant, each from a KB article, and 4377d9a their far levels; vendored unchanged (`src/flora-banana.js`
is new).
- **The four** (`patches.js POIS`): fresh water (the pond under the waterfall, found as before, phase
  1's exploring left as it was) and a patch each of raspberries, blueberries and bananas. The cave is
  not on the island yet; it is backlog CS-6's.
- **Where** (`patchesOf`, seeded from the island, cached per island): raspberries on open grass within
  8 m of the forest edge 110-320 m from camp, blueberries on the highest open grass 180-450 m out, bananas on
  grass or forest 6-30 m from the river or the pond 120-450 m out; every patch 80 m from the others and
  the pond; 8, 6 and 5 plants (`PATCH`), each on walkable land, apart, off the trunks. Seeds 1-10 all
  have all three. Seed 1: raspberries 152 m from the fire, bananas 387, blueberries 420.
- **Found and told** (`sim.js discover`): whoever comes within `SEE_PATCH` (35 m) of a patch finds it,
  or a scout who looks over the cell it is in; an event and a line ("Wild raspberries! Loads of
  them!"). It is **known** to the camp (`sim.known`, which the goal counts) once the finder is back
  within 25 m of the fire and tells the leader ("X told Ada where the raspberries are"); the leader
  knows at once. The pond still counts as known when found.
- **The goal**: once the call's crate has landed, the leader puts "Explore the island" on the goals
  board, once (`offerExplore`); the board shows "N / 4 found" and what. Done when all four are known.
- **Scouting** (`makeTask` `scout`, `scoutPlan`): the hunters (two at a time at most) set out between
  6 and 9 with food in hand, to up to three points 90 m apart on a 24 m lattice 70-480 m out, each
  the one with the most unseen 16 m cells within 40 m (counting what the earlier legs will show as
  seen), first in a sector that turns by the golden angle every trip (the second hunter's opposite),
  a round trip of at most 1.3 km as the crow flies, never where the other scout is bound; a look
  round at each and back to the fire to tell the leader. A scout marks the cells 32 m round them as
  seen as they go (`markSeen`; others only the cell they are in).
- **Picking** (`makeTask` `forage`, FX `pickPatch`): with no bush within 260 m of the fire left to
  pick, a forager goes to the nearest known patch with fruit and picks three of its plants (up to 4
  portions each, carried as berries); a plant picked bare regrows in `regrowDays` (4, 4, 10 for
  bananas). Kept in `world.patch` (portions left, and a regrowing plant's time as `'~' + id`).
- **Drawn** (`render.js`): zmh-flora's plants grown in the worker full, half picked and bare
  (`flora-host.js FLORA_JOBS`, 9 more jobs), each plant drawn as its state of picking, a box where a
  plant has not grown yet; its yaw, size and tint hashed from its whole id. Two things found looking
  at it in the game: the first hash read the plant's number as `+id.slice(1)`, which went NaN when
  the ids became two letters, and a NaN scale draws nothing (every patch was invisible while every
  check that counted instances passed; the drive row now requires finite instances); and the
  banana's far levels were scattered squares, zmh-flora's LOD1 keeping one strip in six, fixed
  upstream (zmhstudio 4377d9a: a species may keep every leaf and card LOD2 blade by blade) and
  vendored.
- **Assumed, not decided**: which ground each kind grows on, how far out, and how many plants; the
  waterfall counted with the pond; the cave left to CS-6; the hunters scout (two at most, in the
  morning); a patch known only once told at the fire; three plants a trip; raspberries, blueberries
  and bananas all stored as berries (a hand of bananas a portion); regrowth times.
- **Measured** (whole games, seeds 1-6, the scratch runner `explseeds.mjs` of 2026-12-07): the
  leader offers the goal on day 11-19 (when the crate lands) and all four are known 4.7-16 days later
  (seed 1: day 19.1 to 23.9, 8 trips; seed 4, the slowest: 12.5 to 28.6, 17 trips). The raspberries,
  nearest, are often found by chance in phase 1 (seed 1: day 7, by the hunter on a food run). Before a
  scout's look counted for finding, seed 4 saw its bananas 40 m off a scout's way and never found them
  in 60 days.
- **Tests**: `test-sim.mjs` section `explore` (9 rows: three patches on seeds 1-10 on their ground;
  found within SEE_PATCH and known once told at the fire, not from further off, a scout finding one
  in a cell they look over; the goal offered once after the crate and done with all four; a phase 2
  camp's hunters scout and learn all four within 30 days, no two bound for the same ground; foraging
  three plants of a known patch, and a bare plant regrowing; a save mid-scout and one from before the
  patches), negative-tested (told at once, seen from further off, offered before the crate, the
  goal short of the pond, scouts heading anywhere, looking at only their own cell, nothing picked, one
  plant a trip, no regrowth, no restore defaults, the spacing rule; a scout's look ignored); the
  drive's plant rows (all 18 plants grown; every patch plant drawn as its kind with finite numbers,
  one picked bare as the bare plant).

### Paths to the points of interest (2026-12-08)
Step 6 of the CD's phase 2 brief: "Paths to them: clear limbs and bushes, till, rake, gravel, tamp,
logs along both edges." Colony Sim glue only (`src/paths.js`); no new plugin block: the logs and
slabs are zmh-materials' meshes already vendored, the acts zmh-anim's.
- **The offer** (`brain.js offerPaths`): once the crate's tiller has come, the leader puts "A path to
  the …" on the goals board for each place the camp knows, in the order it learned of them, once each
  (a place whose plan fails is tried again a day later). The add-a-goal list offers a path only to a
  place the camp knows.
- **The plan** (`pathPlan`, made once when the site opens and kept in it): the walk from the fire to
  the place (`findPath`; for the pond, its shore toward the fire, for a patch 4 m short of it), split
  at the steps and other links, cut by length along it into 8 ft stretches (`PATH.seg`), skipping the
  12 m yard round the fire and the last 3 m. A stretch is moved up to 1 m aside off a trunk, and left
  out on water, cliff or ground under 0.4 m, on a building's ground, alongside another path, or within
  1.4 m of a patch plant. Each records the trees whose limbs reach over it (within 2.2 m) and the
  bushes on it (1.2 m). Plans run 40-197 stretches (100-480 m).
- **The stages** (`STAGES`, `STAGE`), a stretch at a time, in order: clear (the limbs in reach cut
  from a woodcutter's stance in their order, `FX.limbCut`; each bush grubbed out with the pick, 12
  min, `world.bushes['g' + id]`), till (tiller, 0.3 h), rake (rake, 0.15), break a medium slab into
  gravel (pick, 0.25), rake the gravel out (0.1), tamp (tamper, 0.2), set a small 8 ft log along each
  edge (0.15). About 1.15 h a stretch past the clearing, at full rate for an architect and 0.6 for
  anyone else. Materials: one slab (`sM`) and two small 8 ft logs (`S8`) a stretch (`pathCost`),
  carried out and set down beside the stretch they are for (`pathDrop`: the slab on the right of the
  way out, the logs on the left) and given to the stretches in order (`pathWaiting`). The slab is 15
  kg of basalt: a dressing a few millimetres deep, not a bed (a 5 cm bed would be ten times the stone).
- **Walking on it**: a tamped stretch's cells walk at `PATH.cost` (0.85 of open ground,
  `nav.js setPathCells` on `nav.base`, re-applied in `restore`).
- **The paths come last** (assumed, not decided; each rule found by a measured failure):
  - paths are held while the food store is under 80% of its target, until it is back at 95%
    (`pathsOn`): held, nobody cuts wood or quarries for them or carries out to them, and the
    gatherers put food ahead of everything but the other builds' shortfall;
  - the architects go on with what is already there while the store is at 70% or more (`archOn`), and
    under it forage, after their other work;
  - the shortfall counts a path's wood and stone only once the other builds lack nothing
    (`shortfall` / `shortOf`), the architect builds, delivers, makes planks and rope, and quarries and
    chops for the other builds before a path, and a build or delivery picks a non-path site first
    (`notPathFirst`). Found when the pier stalled for a week: both architects were clearing paths
    while the pier waited on large logs that, without paths, they fell themselves;
  - the snares are checked by one settler at a time (`foodJob`): seed 2 had three or four going round
    the same snares while the store was empty.
- **Drawn** (`render.js pathGround`): a ribbon 0.5 m a side over every tilled stretch, laid on the
  terrain mesh's own triangles 3 cm up with a polygon offset and drawn with the terrain's shader and
  ground layers (tilled turf and soil, raked soil, gravel spread, tamped packed gravel); grass taken
  out of a cell whose centre is within 0.7 m of a tilled stretch and trodden short within 2.2 m (taking
  whole 2 m cells out wherever one touched a path left a saw-toothed strip three cells wide); the edge
  logs half sunk and the waiting slab and logs through `MI.parts`; a grubbed bush not drawn. The goals
  board reads "N / M stretches" and ", waits for food" while held.
- **Measured** (whole games to day 70, seeds 1-6, scratch runner `paths3.mjs` of 2026-12-08): the
  first path is done by day 40-68 (seed 1's raspberries by day 40; seeds 4 and 5's pond by 56-68) and
  the second is 40-88% done by day 68. With no hold the camp went hungry for good (seed 1: 0 meals from
  day 24 to 60); with a hold at 50/70% seed 2 sat at 0 for weeks. **Corrected by /colony-harden the
  same day:** this paragraph said the store "stays at 33-64 meals after day 12". That runner looked
  every fourth day. Checked every tick (`tools/soak.mjs`, seeds 1-10, after phase 1, with that run's
  fixes), the store dips to 0-31 meals at its lowest and is under 10 meals for 0-96 hours a game. The
  lowest hunger meter of anyone is 7-30, against 0-14 before the fixes: the camp eats what it brings
  in while the paths wait. Paths go a stretch at a time; on most seeds the pond's is half to all done
  by day 70. The last stage waits on 8 ft small logs for the edges, so a path's hours run out long
  before its stretches do.
- **Tests**: `test-sim.mjs` section `paths` (9 rows: 24 plans on seeds 1-6 on their ground; the offer
  in order once the tiller has come; a whole path built stage by stage with its tools, the brush
  grubbed and limbs cut, every slab and log used, quicker ground and a save that keeps it; the hold,
  the gatherer's food and the architect's work either side of 70%; another build served before a path;
  one snare round at a time; an old save), each row negative-tested; the drive's path row (no ribbon
  before tilling, a ribbon after, the edge and waiting parts counted exactly, a grubbed bush gone, no
  grass through it).

### Water (2026-12-08)
Step 7a of the CD's phase 2 brief. The CD's answers (2026-12-08): "A thirst meter"; coopered
buckets, "a bucket in each hand", the architect makes them and anyone fetches (step 7b, next); "They
bring some water with them, but then they need to desalinate by boiling and collecting the steam as
condensation. For example steam can rise up to hit a large leaf angled so it drips into a container
for fresh water"; at 0, a collapse (the default); "full to empty in 2 days".
- **Upstream first** (ADR 0001): zmh-materials' `vessels.mjs` (zmhstudio d02b91b, then 07ce829: the
  still drips into a cup, a bucket or a cask), vendored as `src/mat-vessels.js`; zmh-anim moves v11
  (470c536): `drink` (a cup), `drink-water` (from the hands at a water's edge), `fill` (a vessel at a
  water's edge) and `pour` (into a cask), vendored as `src/anim-moves.js`.
- **The meter** (`sim.js drain`): 2.4 points an hour awake (x1.3 at heavy work), 1.2 asleep, so full
  to empty in about 2.1 days (`TUNE.thirstAwake`, `thirstSleep`, `thirstHeavy`). Under 25 it costs
  mood; under 20 (with hunger) health heals at a fifth the rate. At 0 a collapse that drags them back
  to camp and drinks there (`persevere`), "So dry... Water. Back to camp.", and the lesson "drink
  before going out" (`LESSONS.thirst`, `drinkAt` 12 to 45; refusal and learned lines in `data.js`).
- **Drinking** (since step E2, `utility.js`; § Deciding): critical under the learned `drinkAt`; otherwise
  when the drink outscores the job, about 55% beside the cask and lower the further the water (the old
  rule: under 58, or 75 with water near). At meals a settler drinks too
  (`FX.eat`). `drinkFrom` drinks up to a full meter as far as the cask goes, at 0.05 L a point (about
  2.4 L a day). The cask (`waterFor`) unless the pond is known and nearer, and either within 150 m or
  the cask dry; at the pond a settler kneels on the bank where the water is at `EDGE_FIT` against the
  feet (`pondEdge`) and drinks from the hands (`drink-water`) to a full meter.
- **The cask** (`sim.water`): 50 L by the fire (`WATER_AT.cask`, in the gap between the log seats to
  the fire's left), 30 L landed with the founders (`TUNE.startWater`), filled to the brim by the call's
  boat. Drunk from standing on its far side from the stills (`WATER_AT.drink`).
- **The stills** (`sim.js stillTick`, `brain.js potsOf` and `stillWanted`, task `still`): one to begin
  with, a second once the call's crate has landed (derived from its tools, not stored: one still kept
  four in water, and eight ran the cask dry for 774-1,246 of the hours after phase 1). Their pots stand
  on hearth stones at the fire's edge (rim 0.45 m, `STILL_RIM`), 0.72 m from the cask and 0.4 rad
  either side of the line to the fire (`WATER_AT.pots`), so both leaves drip into the one cask. By day
  (06:00 to `stillUntil`, 20:00), with the campfire built, anyone but the hunter takes every dry pot
  down to the sea in one trip, a pot in each hand, wades in, fills each (`fill`, 5.75 L), carries them
  up and sets each on (`potOn`). They go only once all their water will fit in the cask with what is
  still to come (the pots on the fire and any on their way up), so the cask never runs over. A pot
  boils by itself at 1.5 L of fresh water an hour from 1.25 L of sea water a litre, dripping straight
  into the cask until it is dry, about 3 h 50 min. A trip is about 50 minutes on this map (the walk is
  120 m a game hour). `sim.stilled` counts what they made; `sim.still.sea` keeps both pots' sea water.
- **Drawn** (`render.js water`): zmh-materials' cask; each still (`stillMesh({ rim: STILL_RIM, into:
  'cask' })`) from its pot's hearth to the cask, two hewn hearth stones under each, the pot on them
  unless someone has it away (`potAway`: until the step that sets it on); pots carried by the bail in
  the right hand and the left; while one is filled the other stands in the shallows beside them; and
  what a move holds (a cup, the pot at the water), turned to the item's `up`.
- **First tries that failed** (measured with `run.mjs`, 30 seeds, which finish 30/30 without water):
  - a cup under the drip that someone carried to the cask (the still as the CD described it, "a
    container"): 0-5 of 30 finished, a settler's whole day spent emptying it, and the camp starved.
    zmh-materials' still now drips into a cask (its skill notes the lesson);
  - the pond as the camp's water: about 207 minutes' walk each way before paths, 0 of 30;
  - with the still into the cask at 1 L an hour, 28 of 30 (seeds 1 and 28 ran the cask dry for good
    by day 13); at 1.5 L an hour and fills until 20:00, 30 of 30;
  - one still for the camp of eight (the soak, seeds 1-6 to day 70): the cask dry for 774-1,246 hours
    after phase 1 and the food store at 0 on every seed (thirst collapses through meals). Two stills
    with a trip a pot and a fill whenever the cask was under 46 L: never dry, but 410-500 hours of
    trips, seeds 2 and 3 under 10 meals for 294 and 163 hours, and the cask running over. Both pots in
    one trip, and only when their water fits: as above.
- **Assumed, not decided** (the CD's to overrule): the cask's 50 L and the 30 L landed; the cask
  filled by the call's boat; the still's rates and its hearth at the fire's edge; the second pot in the
  call's crate; one trip for both pots; where the cask stands
  and where a settler drinks; the meter labelled "Water"; drinking at the pond only for those near
  it until 7b's buckets; the river not drunk from; the hunter never sent to the still; the still's
  pot filled from the sea by the beach, and only by day.
- **Tests**: `test-sim.mjs` section `water` (21 rows: the meter's two days and an hour's drain; a
  collapse at 0 with its line and lesson, and a drink at camp after it; a drink's litres and a cask
  that never goes below 0; nobody setting out with no water to be had; who goes to the still and
  when, and when not; the pot filled in the sea and set on; the boil's rate, none with no fire, a
  full cask that runs over; zmh-materials' still fault-free at both pots, apart and at the fire; one
  pot before the call's crate and two after, both in one trip and nobody else going; a fill only when
  it fits, counting a pot on the fire and one on its way up; both pots on the fire after two fills; an
  old save, a bad one refused, a save mid-boil that plays on identically), each row negative-tested.

### Buckets (2026-12-08)
Step 7b. The CD's answers (2026-12-08), verbatim where they set a rule:
- Fetching: "something that I would prefer to be emergent or based on lessons learned or based on
  whatever the current state is ... if they have discovered the pond and for some reason don't have
  any firewood, but they desperately need freshwater, then they might choose to go to the pond to get
  freshwater directly for drinking, and they might each carry buckets to bring freshwater back to the
  beach camp ... My expectation is that it should be easy enough in general to distill their own water
  from the beach, so they won't really be fetching fresh water and hauling it back to the beach camp,
  unless they discover some more efficient way of making this happen later".
- How many: "One pair of buckets initially, but if they learn of any reasons they might need more
  buckets, then the leader might identify this high-level need and add the task".
- The stills: "Based on how things are going, and how the leader observes things going in terms of
  efficiency, then the leader might create a task to deconstruct the distilling stations. Until that
  observation has been made by the leader, then it makes sense that the leader would just leave them".
- Earlier: coopered, "A bucket in each hand", the architect makes them and anyone fetches.

What was built:
- **Upstream first** (ADR 0001, zmhstudio 8ba7736): zmh-anim moves v12's `carry-buckets` and
  `carry-bucket` (`BUCKET_HANG`, `bucketHang`; the bucket hangs from the bail in the palm, 0.35 m out
  so it clears the leg through the walk), and zmh-materials' `bucketMesh({ made })` (`BUCKET_MAKING`:
  staves, base, hoops, bail) and `waterLevel(kind, litres)`.
- **The goal** (`GOALS.buckets`, `brain.js offerBuckets`): not on the board at first. The leader puts
  a pair there once the pond is known, the tool bench is built and the crate's planer has landed
  (`sim.bucketsOffered`, `sim.bucketsWanted`; `sim.js bucketsWant` gives a first pair to a goal put on
  the board by hand). Done when the camp has as many as are wanted. It does not hold back the
  late-game foraging the other goals do (`allBuilt` skips it).
- **Coopering** (task `cooper`, the architect's pick after rope): one bucket a sitting, about an hour
  and a half: a plank and a length of rope from the stack (`takeMakings`; `T.makings`), ripped into
  staves on the sawhorses (saw), shaved and hollowed on the bench (planer), raised and hooped (hammer),
  the ears bored (brace), `makeBucket`. Broken off, its plank and rope go back on the stack
  (`releaseTask`). The shortfall counts the buckets still to make, a plank and a rope each.
- **Fetching** (`brain.js § buckets`, task `fetch`; `fetchSteps`): the buckets taken where they stand
  (`bucketsFor`: not carried, not claimed by another's run, nearest two), carried by the bails
  (`s.carry.buckets`, `T.buckets`, `T.keepCarry`), a drink at the pond if wanted, each filled with
  `fill` (10 L, `TUNE.bucketL`; 12.7 to the rim), carried home, each poured into the cask with `pour`
  (only what fits; the rest stays in the bucket), and set down by the cask (`WATER_AT.bucket(k)`). When:
  - a thirsty settler at camp whose cask is dry (`waterFor` now sends anyone to the pond then) takes
    the buckets along (`drink` task);
  - as work (`fetchWanted`), by day, when the stills cannot keep the cask: dry, or no fire to boil on
    (the campfire not built; a fire that goes out, once fuel comes) and less in the cask than the camp
    drinks during a round trip, half again.
  A run put off by a need keeps the buckets in hand and goes on afterwards; a run given up puts them
  down where the carrier stands, and the next run goes out for them.
- **The leader's observation** (`sim.bucketShort`): each time someone at camp goes to the pond for a
  dry-cask drink with no bucket free, it is noted; two within `TUNE.bucketShortDays` (3) and the leader
  asks for another pair (to `TUNE.bucketsMax`, 8) and says so.
- **The stills stay.** Taking them down waits for the leader to see buckets doing better, which this
  camp, a three-hour walk from the pond, cannot show; it belongs with phase 3's camp by the pond
  (TODO.md § Colony Sim).
- **Drawn** (`render.js buckets`): two by the cask's pour spot, one either side; hanging from the hands
  of a carrier walking, standing, picking up or setting down (`bucketHang` on the rig's joints, the
  `buckets`/`bucket` carry in `rig.js carryStyle`); on the ground beside one who sits, lies or works;
  the one being filled or poured held by the move (`st.vessel === 'bucket'`); one being coopered raised
  on the work top in front of its maker in twentieths of `made` (first placed by the camp's frame at
  the bench, where the screenshot showed it hidden: the bench's own frame is not the camp's). A
  carry of buckets draws no food box (the screenshot caught that too: `buildDynamic`'s carried-thing
  pass drew a box for any carry it did not know). No water surface yet: the materials kit has no water material
  (zmhstudio TODO).
- **Measured** (soak, seeds 1-6 to day 70, against 0783277): every seed makes its pair; phase 1 ends
  on the same day; failed tasks 164-223 against 163-217 (chaos, as the harden log says), none of them
  coopering or fetching; the cask never dry and never under 23 L, so **no water run happens in an
  ordinary game**, which is what the CD expected. `run.mjs` 30/30.
- **Assumed, not decided**: a bucket of one plank and one rope; about an hour and a half a bucket;
  filled to 10 L; a pair more at a time, to 8; two short trips in 3 days as the observation; fetching
  only by day; the run's trigger (dry, or no fire and less than a round trip's drinking, half again);
  the buckets kept by the cask; the bucket's 0.35 m hang out from the hip.
- **Tests**: `test-sim.mjs` section `buckets` (19 rows: the offer and when not; coopering, its stock,
  a bucket broken off half made, none with no plank, none past the pair; when to fetch and when not;
  a whole run with both hands, one bucket with one hand, a near-full cask, a run put off and one
  given up, claimed buckets; a dry-cask drink that brings water home; the leader's another pair, and
  not a week apart or past 8; an old save, bad saves, a save mid-run), each rule negative-tested
  (`negtest.sh`); a dead restore default the break could not fail was removed.

### The camp by the pond (2026-12-08)
Phase 3, item 8, step 8a. The CD's answers (2026-12-08), all four the recommended option: begun "once the
pond is known and the first pair of buckets is made", the leader putting it on the board; "Whoever works
there": each evening a settler sleeps at the camp nearer their day's work, on the ground by the pond fire
until it has cabins, the beach camp staying home for fishing, the sea and the stills; cabins at both camps
(the pond camp's in 8c, the shore's two in item 9); the fire and sleeping rough first, then the showers
(8b), then the cabins (8c). From the brief: "They can choose to sleep on the ground near this freshwater
source, instead of having to travel back-and-forth to the original base camp in order to save travel time
at the expense of discomfort."

What was built (no plugin change: see the last bullet):
- **Where** (`sim.js pondCampOf`, kept in `sim.lay.pondCamp`, derived and never saved): on the camp's side
  of the pond, within 0.8 rad of the way back to camp, 7 to 18 m past the water (`PONDCAMP`), dry land
  (grass, forest or rocky ground; no sand, pond, river or cliff) over a 5 m circle at 2.5 and 5 m, no
  trunk or rock within 2.5 m of the fire; the most level such place, fewest trees round it, nearest the
  water and the straight way home breaking ties. Eight sleeping places 4.2 m round the fire, each moved
  in or out where a trunk, a rock or water is in the way; eight places to sit 1.9 m round it. Found on
  every island tried (seeds 1-30), 361 to 394 m from the beach fire.
- **The goal** (`GOALS.pondcamp`, `brain.js offerPondCamp`): offered once, when the pond is known and the
  first pair of buckets is made, and put on the board **ahead of the paths**: the leader opens two builds
  at a time in board order, and behind four paths that never finish it was never begun (0% on seeds 1-6,
  the first soak). Its one build is `pondfire`, the campfire's own parts (`STRUCTURES.pondfire`: ten hewn
  stones and a cone of firewood), carried out from the beach stack by the usual deliveries and built by
  the architect in about an hour and a half; built 1 to 3 days after the offer on seeds 1-6.
- **Sleeping rough** (`brain.js nearCamp`, `nightCamp`, `sleepSpot`): at bedtime a settler nearer the
  pond fire than the beach fire sleeps on the ground by it (`slot: 'pond'`, `place: 'ground'`, the
  ground's rest: 8 an hour to 72), and the dusk check that sends far-out settlers home measures from the
  nearer camp, so out there they stay. After a night sleeping rough, under `TUNE.roughE` (55%) energy they
  go home to bed at the beach instead, unless under `TUNE.roughWalkE` (25%), too tired for the walk. Both
  numbers came from the soak: with neither, two rough nights running wore Fenn and Ines down to collapse
  (seeds 1 and 3); with no floor, Fenn set off home at 22:00 at 10% and walked until 2 in the morning at 1%.
  A rest or a breather out there is taken sitting on the ground by the pond fire (`rest`, `idle`); a
  collapse still drags them back to the beach, where the food is.
- **Naps** (a fix the camp exposed): a sleep for exhaustion between 09:00 and 18:00 is a nap
  (`until: 'napped'`, two hours or 70% energy). `rested` wakes anyone in those hours at once, so such a
  sleep ended the tick it began and the next began: 354 sleeps in one afternoon (seed 3). `napped` had been
  written and never used. Nobody at the beach is ever that tired by day, which is why no soak saw it.
- **Drawn** (`render.js`): the pond fire's parts as any site's, its flame as the beach's (zmh-vfx's
  particles, one per built fire). The firelight is zmh-vfx's single point light, given to the built fire
  nearest where the camera looks; the other is 370 m off, where its light is nothing. That is recorded
  in the zmh-vfx skill's several-fires note (it used to say Colony Sim lit the first fire built).
- **What it does not do yet**: no food out there (a meal falls to berries off a bush or a packed lunch,
  as anywhere far from camp); no cask (they drink at the pond); no showers (8b) or cabins (8c); the
  leader's taking down the stills (7b) still waits, as the pond camp brings no water to the beach.
- **Measured** (soak, seeds 1-6 to day 70, against 1017d5b): no FAIL; the pond camp built on all six, 1
  to 3 days after the offer (days 19.5 to 32.4); phase 1 ends on the same day; failed tasks 181-191
  against 164-223, none of them the pond fire; 20 to 40 nights slept rough a game, spread over five to
  eight settlers; the lowest energy after day 18 is 5-22 against 18-40 (the brief's "expense of
  discomfort"); no collapse the old build does not also have (seed 4's on day 19.9, before the camp);
  food under 10 meals for 0-105 hours a game against 0-81 (chaos both ways: seed 4 up from 0 to 105,
  seeds 1 and 6 down from 81 and 59 to 0 and 19). `run.mjs` 30/30.
- **Assumed, not decided**: where the camp goes (every rule in the first bullet); offered once and
  ahead of the paths; its fire's stones and wood carried from the beach rather than gathered at the
  pond; the nearer camp by straight distance; 55% and 25% for going home after a rough night; the nap's
  two hours; no food or cask at the pond camp yet.
- **Tests**: `test-sim.mjs` section `pondcamp` (15 rows: the place on twelve islands and, with a stream
  laid across it, a dry one found instead; the offer, its two conditions, ahead of the paths, staying off
  once taken off, its site and cost; built by the architect, the beach's fire still the camp's; sleeping
  rough by the pond and not before its fire, the beach for one nearer it; the three energy cases after a
  rough night and the one after a bed; home, rest and a breather at the pond camp; dusk near the pond with
  and without its fire; the afternoon nap and the night's sleep; a save mid-sleep that plays on
  identically and an old save that gets the offer), each rule negative-tested (`negtest.sh`). A check of
  the fire's own spot for dry land, which the ring round it makes redundant, could not fail and was removed.

### The shower stalls (2026-12-09)
Phase 3, item 8, step 8b-i. The CD's answers (2026-12-08): the bather fills it (whoever wants a shower
carries a pair of buckets from the pond, climbs and tips them into the tub; one fill is one shower); a
shower cleans to 100% in about 15 minutes, +5 mood, the swim staying the fun one; everyone uses them by
choice (a settler due a wash walks there from anywhere if they think it worth the walk, a lesson); and two
runs: this one the stalls designed, put on the board and built part by part, 8b-ii the filling and the
showering with their moves. From the brief: "three shower stalls that have a water reservoir above that
is filled via bucket and a wooden hand lever can be used to turn off or on the water valve at the top,
which when open, let water flow through a piece of wood with holes drilled in it".

What was built:
- **Upstream first** (zmhstudio 2ae0570, vendored unchanged): zmh-materials' tub (`tubMesh`, 28.6 L,
  two buckets' worth), its gate valve worked by a wooden lever under the deck (`tubValve`: shut, open,
  how much flows), the drilled rose (`roseHoles`, 19 holes), and the stall as a structure whose
  `showerInfo()` says where the deck (2.25 m), the tub, the rose (2.09 m), the lever and the ladder's
  rungs are (the fill rung is the one nearest the middle of a filler's chest range, so a bucket tips
  in over the rim). The plugin's tests prove a 1.9 m bather stands under the rose, the lever is in a
  2.2 m reach, and the tub sits on a pole each side of the pipe's slot.
- **Colony Sim builds it from its own logs** (`structures.js showers()`, `SHOWER = showerInfo()`): three
  stalls 1.4 m apart, each four small 8 ft posts sunk so their tops meet the beams, four medium slabs to
  stand on, wattle of 6 ft stakes and 4 ft and 2 ft sticks round three sides and half the front, two
  4 ft beams **notched into the posts, not lashed** (a lashing 2 m up is out of zmh-anim's 1.0-1.7 m
  lash, which the rope suite caught), four 4 ft poles for a deck with a slot for the pipe, a ladder of
  two 8 ft rails and 2 ft rungs behind the back beam at `showerInfo`'s rungs, and the tub last, a part
  of its own (`{ vessel: 'tub', cost: { plank: 2, rope: 1 } }`). Every height is read from
  `showerInfo()`, never copied. A part made on the spot costs what its `cost` says: `costOf` adds it,
  and `sim.js partNeeds` makes `readyParts` and `wanted` wait for it (a tub's two planks and rope).
  The whole: 18 S8, 12 sM, 21 K6, 27 K4, 30 K2, 18 S4, 6 planks and 3 rope, 12 hours.
- **Where** (`sim.js showersOf`, `sim.lay.showers`, derived, never saved): in the camp's frame like
  every building (fronts toward the sea, ladders inland), 7 to 14 m from the pond fire (`SHOWERS`),
  which keeps them off its sleeping ring; every point of the three stalls and the ground behind their
  ladders dry (grass, forest or rocky), within 0.45 m of level, and the whole footprint 0.6 m clear of
  every rock's edge and of every trunk by 0.6 m plus 0.1 m a metre of tree (`SHOWERS.trunk`: measured
  against sample points, a 10 m oak's trunk stood 0.5 m in front of a stall on seed 1 and showed in the
  first screenshot); the most level first, then the fire in front rather than behind, then the nearest.
  Found on seeds 1-30; each stall's standing spot and ladder foot are kept for 8b-ii
  (`stalls[i].stand`, `.ladder`).
- **The goal** (`GOALS.showers`, `brain.js offerShowers`): offered once the pond fire is built, ahead of
  the paths as the pond camp was; taken off, it stays off.
- **Work for a fed camp** (`BUILDINGS.showers.fed`, `brain.js waitsFed`): the first soak sent all six
  seeds' food to nothing (150 things carried 370 m out, 148-727 hours under 10 meals against 0-105),
  so the stalls are held with the paths while the store is low (`pathsOn`). Three more things the soak
  found, each now a rule with a row:
  - **The shortfall in three tiers** (`shortfall`): the builds that do not wait, then the fed builds that
    are not paths, then the paths. Counted with the paths, the tubs' one large log was lost among the
    paths' hundreds of small ones and never felled; the stalls sat at 99% for weeks.
  - **A large log fells a trunk** (`treeJob`): with a half-limbed tree always at hand the woodcutters
    went from limb to limb and never felled a tree whose trunk had a large log. Now, wanted and not in
    the tree in hand, a tree that has one is felled. (This touches every build that wants large logs.)
  - **The leader stays at camp** (`awayFed`): the leader cooks at fixed mealtimes, and out at the pond
    carrying or building the stalls missed them; the catch spoiled (seed 3: 54 meals to nothing in a
    day). The others carry and the architect builds.
- **Drawn** (`render.js`): the logs and slabs as any site's parts; the tub is `tubMesh` with the lever
  shut, turned with yaw `atan2(-fwd.x, fwd.z)` so its front (where the lever opens to) faces the stall's
  open front (the site frame is a mirror of the world's, so it is not `wyaw`).
- **What it does not do yet** (8b-ii): nobody fills or uses them; no water in the tubs; the valve is
  always drawn shut.
- **Measured** (soak, seeds 1-6 to day 70, against c007e78): no FAIL; the stalls offered on days 23.8
  to 34.6 and built on all six, 9 to 29 days later (days 39.3 to 52.7), 7 to 10 m from the pond fire;
  phase 1 ends on the same day; failed tasks 136-195 against 181-191; food under 10 meals 0-105 hours
  against 0-105 (seed 4 identical; seeds 3 and 6 27 and 29 against 8 and 19; the rest 0); the lowest
  hunger meter the same or higher but on seed 3 (0 on day 66, against 28: a chaotic late dip, not the
  build, which was done on day 45); the first path 37-56% against 48-84% (the stalls' labour).
  `run.mjs` 30/30, median day 13.5 (collapses 4 against 3).
- **Assumed, not decided**: where they go (every rule above); the wattle, slab floor and 1.4 m spacing;
  the beams notched, not lashed; two planks and a rope a tub; 12 hours; offered once the pond fire is
  built; held with the paths; the leader not working on them.
- **Tests**: `test-sim.mjs` section `showers` (18 rows: the place on thirty islands, its footprint walked
  every 10 cm for trunks and rocks, and the fire in front on most; a stream, a boulder and a tighter level
  cap laid on seed 1's spot, the three limits no island reaches; the stall's parts against `showerInfo`; the offer, its condition, its order, staying off,
  its site and cost; the tubs waiting for their planks and rope; held while food is low; the shortfall's
  tiers; the leader at camp; a large log felling a trunk; built by the architect; a save mid-build and
  an old save), each rule negative-tested (`negtest.sh`, 25 breaks; a check of the sleeping ring that
  the distance from the fire made redundant could not fail and was removed).

### Showering (2026-12-09)
Phase 3, item 8, step 8b-ii, on the CD's 8b answers above. Plugin first (zmhstudio 0e8c777): zmh-anim's
moves v13, `fill-tub` (up a stall's ladder with a bucket hanging from the right hand, tipped into the tub
from the fill rung, down again backwards; made for the stall over `TUB_FIT`), `lever` (a step toward the
valve's lever and a push round open; played backwards to shut) and `shower` (washing under the rose).
- **The stall moved** (`structures.js`): its ladder stands `SHOWER.ladder.off` (0.18 m, zmh-anim's
  `LADDER.off`) behind the back posts' face (`SHOWER_FACE_Z`), not 5 cm: a toe on a rung went into a post.
  The footprint `showersOf` checks grew with it.
- **Buckets kept at the stalls** (`brain.js offerStallBuckets`, `stallBucketsWanted`, task `stallBuckets`):
  once the stalls are built the leader asks for one more pair (`bucketsWanted` + 2); once every bucket
  wanted is made, anyone but the leader and the hunter takes a pair out and sets them down by the middle
  stall's ladder (`leaveBuckets`: where they stand, not home). A bucket within `TUNE.stallNear` (30 m) of
  the stalls is the stalls' (`atStalls`); the camp's runs (`bucketsFor`) never take them, and a bather's
  are still counted while carried (`keptAtStalls`), so nobody brings a third pair.
- **Who showers** (`showerPlan`): a settler due a wash (the hygiene need, as ever) within the walk they
  think a shower worth (`LESSONS.showerWalk`, 120 m to begin with, 60% of the way to 450 m each time it
  sticks, learned from showers taken: `FX.showered` calls `learnEvent`), at a stall nobody else has
  (`T.tub`; the fullest tub first), with the pair there and the pond's bank found. Otherwise the wash as
  before (the pier, the sea).
- **The steps** (`showerSteps`): the pair taken up, filled at the bank (`fill`), carried to the ladder's
  foot and set down; for each bucket, taken up, the `fill-tub` pass (`FX.pourTub` at its end: the
  bucket's 10 litres into the tub, `TUNE.tubL` 20) and set down; round to the open front, in under the
  rose on the slabs (the step's `floor`: the rig stands the figure on it, not on the ground under the
  slabs), `lever` (3 min, `FX.valve` opens it), `shower` (`TUNE.showerMins`, 15; `FX.showered`: clean
  100, mood + `TUNE.showerMood`, the tub emptied), `lever` backwards (`back`; shuts it), out. A full tub
  skips the filling. A shower left part way shuts its valve (`releaseTask`).
- **Each settler's height** (`tubFor`): the move scales with the figure, so the stall is given to it in the
  figure's units, the fill the nearest of the move's own rungs and the rim and tub held inside `TUB_FIT`
  (a settler 0.96 tall is just outside it; under 1.5 cm out).
- **The save**: `sim.tubs` (`{ water, open }` a stall), checked by `validateSnap`; a fill-tub pass's `h`
  is the tub object. An old save has them empty and shut.
- **Drawn**: the pass's bucket from zmh-anim's item (`passRig` sets `rig.work.items`, as `movePose` does),
  the lever's from its `pivot` and `grip`; each tub's mesh with its valve open while `sim.tubs[i].open`
  (a variant `tub:1`, in `buildParts`' signature). The lever plays once from the act's start (`once`,
  `rig.actWt`), backwards for `back`. `viewOf` keeps reading the step just done for the tick its act
  outlives it: the figure had dropped 11 cm off the slabs for that tick, and test-sim's lever row
  caught it as a 20 cm miss.
- **Measured** (2026-12-09): soak seeds 1-6 to day 70 all GREEN against 9b61eec (failed tasks
  135-192 a game, was 136-195; lowest hunger meter unchanged on every seed; the store's low after phase
  1 4-24 meals, was 0-22). The stalls go up on days 37-53 and 4-9 showers are taken by day 70, the first
  1-18 days after; the walk is learned to 318-442 m by those who shower. `run.mjs` 30/30, median day
  13.5, as before (phase 1 never reaches the showers).
- **Assumed, not decided**: a pair kept at the stalls; 20 litres a tub; the walk's 120-450 m; the lesson
  learned from showers taken; 3 minutes a lever; the valve shut on a shower left part way.
- **Tests**: `test-sim.mjs` section `showers`, 9 more rows (the pair asked for and carried out; a shower's
  steps; the tub filling, running with its valve open and emptied and shut; clean, happier, the pair left
  there and the lesson tried; each bucket tipped over the tub as drawn; the palm on the lever as drawn,
  5.1 cm; a settler too far washing as before where one close by would shower; the save; every settler's
  height fitting), each negative-tested (10 breaks; the walk row first passed for want of buckets, and was
  given a pair).

### The cabin by the pond (2026-12-09)
Phase 3, item 8c, run 8c-i. The CD's answers (2026-12-09): how many is **by need** ("Demand based, like
how many settlers are working near enough to there regularly, leader observes and identifies the need for
new lodgings and adds it to the task board. Also other settlers might wish they had a cabin there and
mention it to the leader which either gets it on the leaders radar (if not already there) or increases the
perceived priority for it. Ultimately i want this sim to be driven in this kind of way so things unfold
naturally based on the situation."); a bed to whoever is nearer the pond at bedtime, first come; the kit's
beds with a bed's rest; built of **posts and log infill** (piece-sur-piece), four beds, since the camp's
logs are 8 ft at most. This run: the need, the offer and the cabin built. 8c-ii: sleeping in it (§ Sleeping in the cabin). 8c-ii(b): another cabin (§ Another cabin).

What was built:
- **Upstream first** (zmhstudio 475e35c, vendored unchanged): zmh-materials' `postcabin`, a 10 x 16 ft
  piece-sur-piece cabin whose `postCabinPlan()` lists its members in build order (16 stones, 9 posts, 64
  courses of 8, 5 and 3 ft between grooved posts, 4 plates, the lintel, 2 king posts, 20 gable halves, 14
  rafters in couples with no ridge pole, 18 purlins, 6 runs of palm thatch, 4 beds), every log 8 ft at
  most (`CABIN_FIT`), the door in the front gable, 1.9 m clear. The kit's tests hold each log to 8 ft and
  ending in a groove, the doorway clear and nothing above the roof's underside.
- **Colony Sim builds it from its own logs** (`structures.js pondcabin()`, `CABIN = postCabinPlan()`): each
  log member the log of its class (posts and walls medium, rafters small, purlins sticks) and the whole foot
  over it, centred (the extra, at most 12 cm, inside the posts' grooves); a post sunk by its extra; a king
  post down into the log it stands on no further than through it (sunk by its whole extra it showed 3 cm
  under the lintel in the doorway) with the rest up into the apex; a gable half the whole foot **under** its
  length, from the king post out (5-29 cm short of the eaves, so none goes through the roof). Stones are
  medium slabs, the thatch palm fronds (not counted). A bed is `{ bed: true, cost: CABIN_BED }`, drawn
  whole (`render.js`, `structureMesh('bed')`), costing what zmh-materials' bed is made of (`CABIN_BED`,
  derived from `structureParts('bed')`): its eight slats a plank each (a slat is longer and wider than half
  a plank), two 7 ft rails, two 3 ft end bars and four 1 ft legs of small logs; the woven mat not counted.
  The whole: 132 medium, 14 small and 18 stick logs for the shell, 16 slabs, 32 planks and 32 small logs
  for the beds, 20 hours (`BUILDINGS.pondcabin`, fed: held with the paths while food is low).
- **Where** (`sim.js cabinOf`, `sim.lay.pondCabin`, derived, never saved): in the camp's frame like every
  building (its door toward the sea), 8 to 30 m from the pond fire (`CABINS`); its footprint, eaves and
  1.5 m before the door dry and within 0.6 m of level, clear of trunks and rocks as the stalls are, 1.5 m
  clear of the stalls, and 1 m clear of the fire and every sleeping place round it; scored on level, then
  the fire in front of its door rather than behind it, then nearness. Found on 37 of 40 islands (none on
  seeds 24, 26, 31: trees and slope fill the reach), the door toward the fire on 27 of them. Each bed's
  place is kept for 8c-ii (`beds`), and the door's (`door`).
- **The need** (`sim.js FX.wake`, `brain.js offerCabin`, `cabinNeed`): a whole night slept rough by the pond
  fire (not a nap) is counted when the sleeper wakes (`sim.roughNights`), the leader's own included; the
  leader puts a cabin on the board, ahead of the paths, once the count over the last `TUNE.cabinDays` (7)
  days, plus `TUNE.cabinWish` (1) for each wish said to him, reaches `TUNE.cabinNeed` (8), and says why.
  Once (8c-ii: another when the beds are full); taken off, it stays off.
- **The wish** (`FX.wake`, `sim.js social`, `brain.js tellLeader`): a settler other than the leader waking
  from a rough night out there wishes for a cabin (`s.wish`), at most once a week (`s.wished`); within
  `TUNE.wishR` (6 m) of the leader, both awake, they say so (a bubble). It counts toward the need
  (`sim.cabinWishes`), and once the cabin is on the board it moves up a place, past the next goal not done,
  **but never past a food goal or a goal already going up** (moved past the shower stalls while they went
  up, it took every delivery and no stalls were built by day 70 on any of six seeds). A wish not said
  within 7 days is forgotten; once the cabin is built nobody wishes. Only a wish that moves the board is
  an event (said every rough night, the first trial logged about 50 a game).
- **The save**: `roughNights`, `cabinWishes`, `cabinOffered`, each settler's `wish` and `wished`, checked by
  `validateSnap`; an old save has none.
- **Measured** (cabin-trial, seeds 1-6): offered on days 27-38 (4-5 rough nights and 3-4 wishes); the
  shower stalls still built first on five seeds (days 37-44); the cabin built on days 88-105 on four seeds
  and 99% by day 120 on the other two, waiting for weeks on its last few medium logs (seed 1, day 80: 5 M8,
  3 M5, 2 M4 short, none in stock: the woodcutters' supply, not a fault). On seed 4 a wish moved the cabin
  past the stalls before they were begun, and neither was finished by day 70. Soak seeds 1-6 to day 70 all
  GREEN against e60fa87: failed tasks 117-150 a game (were 135-192), food under 10 meals the same, the
  lowest hunger meter 0-22 (was 0-22), the first path further behind (its labour is the cabin's), and the
  lowest thirst meter 12-34 (was 33-49): someone under 30 on five seeds, none before. **Traced, and left to
  its own item by the CD's call (2026-12-09)**: a haul interrupted by a need keeps its load in hand
  (`sim.js preempt`, `keepCarry`) through whatever comes next, a shower, a meal, a night's sleep, and a
  dragged medium log goes at `DRAG_PACE` (0.55) of a walk, about 55 m a game hour, so each of the cabin's
  medium logs is about 7 hours' drag from the stack. Hours dragging a log on a task that is not its haul went
  from 48-137 a game to 124-510 (all loads, 757-960 to 744-1139, most of it asleep, in both builds). On
  seed 2 the architect, interrupted on a delivery, dragged an M6 230 m to the stalls for a shower and drank
  at 20; on seed 5 the leader collapsed walking home at night (the old tidy-up-far-out pattern) and reached
  the cask at 11. Fixed by item 8c-i½ (below, § Setting a load down).
- **Assumed, not decided**: all four numbers (8 nights, 7 days, a wish worth a night, 6 m); the leader's
  nights counted with no wish of his own; a wish once a week; never moved past a food goal or one going up;
  where it goes (every rule above); the 10 ft width (a 12 ft cabin needs rafters over 8 ft); the log
  classes; a bed's slat a plank; 20 hours.
- **Tests**: `test-sim.mjs` section `cabin` (21 rows: the place on forty islands walked every 25 cm for
  water and slope and round its edge every 10 cm for trunks and rocks, the stalls, fire and sleeping places
  clear, the door toward the fire on most; a boulder, a tighter level cap, a wood all round and no pond
  camp, the limits no island reaches; every part against its member and the doorway clear; the bed's cost
  counted independently from the kit's bed; the nights counted and not the naps; the offer at and below
  the threshold, with a wish, before the fire, with old nights, taken off, its site; the wish near and far,
  asleep, moving the board, not past a goal begun or a food goal, once a week, forgotten, none once built;
  built by the architect; the save mid-build, a bad save, an old save), each rule negative-tested
  (`negtest.sh`, 38 breaks; the food-goal row first passed with the guard removed, because the test camp's
  full store had already met the food goal, and was given an empty one).

### Setting a load down (2026-12-09)
Item 8c-i½, the CD's call after 8c-i's soak ("fix next"). Colony Sim only, no kit.
- **The rule** (`sim.js preempt`, `setLoadDown`): when a need (or the walk home at dusk, or the player's
  "Do now") takes over a haul (`T.keepCarry`) with logs or stone in hand, the load is set down where the
  settler stands as a pile **held for that haul** (`pile.by`, `pile.task`), and the haul goes first in the
  plan with two steps in front of the one it stopped at: walk back to the pile, pick it up (`pickPile`).
  Then it carries on as before. Food and buckets stay in hand (food is eaten from the hand; buckets are
  light).
- **A short haul is finished first** (`shortHaulLeft`, called first in `brain.js checkInterrupts`): on the
  last leg (a walk whose next step stacks the load or sets it down at a site, or that step itself) with
  `TUNE.haulFinish` (15 game minutes) or less to go, as the crow flies at the carrying pace (a drag 0.55
  of a walk, a load in the arms 0.85), the haul ends first and the need comes after. About 16 m dragging,
  25 m carrying.
- **A held pile is nobody else's** (`heldPile`, `brain.js freePile`): no one tidies it to storage while
  its settler still has the haul in hand or in their plan; a haul given up (taken off the plan, failed)
  leaves an ordinary loose pile anyone may tidy. The tidy task's filter had looked for `'f' + id` while
  reserving `'p' + id`, so two settlers could set off for one pile; it now asks `freePile` like `anyPile`.
- **The save**: a pile's `by` and `task`, both integers or both missing (`validateSnap`); the inserted
  steps are ordinary steps in the saved plan; an old save has no held piles.
- **Measured** (seeds 1-12, 70 days, against eff1803; `soak.mjs` and a scratch measure of hours by
  task): hours carrying a load during a need went from **731-1,139 a game to 0**; hours dragging a log
  from 318-937 to 101-368; the lowest thirst meter after phase 1 from 0-43 (eight seeds under 30, seed 7
  at 0) to 18-48 (one, seed 1 at 18). All 12 soaks GREEN. Failed or abandoned tasks 72-161 a game before
  and 91-241 after; per task started, 2.7-4.9% before and 3.1-7.4% after (median 4.15% and 4.3%), higher
  on seeds 5-8, 10 and 11 and the same or lower on the rest. Traced on seeds 6 and 7: the extra failures are a tool taken while
  its task was paused ("tool held" on a resumed chop, path or fishing task: seed 7's tiller 45 against
  14, seed 6's axe 73 against 24), the same failure the old build has, met more often now that settlers
  spend the hours they dragged logs on work (chopping after phase 1 up 9% over the twelve). A paused task
  claims no tool (`brain.js claimed` reads only the task in hand), left for `/colony-harden`
  (`.claude/notes/colony-harden-log.md`). The food store under 10 meals on three seeds (15-157 h) against
  one (105 h); the cabin's progress by day 70 the same on average (46% before, 45% after).
- **Assumed, not decided**: 15 minutes for a short haul; the crow-flies distance; food and buckets kept in
  hand; the pile set down right where the settler stands.
- **Tests**: `test-sim.mjs` section `haul` (7 rows: the set-down, held and its steps; nobody tidies it,
  across a save, anyone may once it is given up; the drink with empty hands, then back for it and on to
  storage; a bad save; short and long last legs, dragged and carried, at 0.7x and 1.4x the reach; food
  kept; thirty days on seeds 1-2 with no load carried through a need and every load set down picked up
  again), each rule negative-tested through `negtest.sh` (set-down off, held forever, held ignored by the
  tidy, no short-haul finish, the reach tripled, the save check off; the whole-game row read 1,235 samples
  carrying through a need with the set-down off).

### Sleeping in the cabin (2026-12-09)
Phase 3, item 8c, run 8c-ii(a): the bed moves and sleeping in the cabin's four beds. 8c-ii(b), another
cabin once the beds are full and settlers still sleep rough out there, followed (§ Another cabin).
- **Upstream first** (zmhstudio 7ae9f40, moves v14, vendored unchanged): zmh-anim's `bed-in` (4.3 s:
  back to the bed, sit on the edge, lie back as the legs swing up), `sleep-bed` (its last frame,
  breathing, 8 s loop) and `bed-out` (`bed-in` backwards), all taking `{ h, side }` and **keeping the
  figure's place** in the aisle; `BED` (0.9 x 2.0 m, top 0.42 m, the near edge 0.2 m from where the
  figure stands, `fit` 0.36-0.6 m) is zmh-materials' bed, held to it by a test in zmh-materials. The
  same version uncrossed version 0's `sleep` and `collapsed` legs (each ankle had been on the other
  side for weeks) and added a check that holds every move's legs to their own sides.
- **The beds' places** (`sim.js cabinOf`, `lay.pondCabin.beds`, derived): each bed stands on the highest
  ground under its four legs (`gy`, so none sinks into a slope; the renderer draws it there too), its top
  `gy + BED.h`; where to stand (`stand`, in the aisle beside it), the facing toward its head (`yaw`) and the
  side worked out in the world (the site frame is a mirror of the plan's, so the plan's side is not the
  world's). Measured on 148 beds over 40 islands: the top 0.39-0.56 m over the aisle floor, in every
  settler's fit.
- **A bed** (`brain.js freeBed`, `sleepSpot`): a settler sleeping at the pond camp with the cabin built
  takes a free bed, first come, its own (the one it is in or already going to) first; not one someone lies in, nor one
  a sleep in hand or in anyone's plan goes to; the bed's height over the aisle, at the settler's scale,
  must be in `BED.fit`. With no bed free it sleeps rough as before.
- **The sleep** (`brain.js` sleep task): walk to `stand` ("walk to bed in the cabin"), `bed-in`, sleep
  with a bed's rest (`T.sleep.bed`, above the lean-to's), `bed-out`; labelled "Sleep in the cabin" /
  "Nap in the cabin".
- **In by the door** (`sim.js cabinRoute`, before `pierRoute` in `moveAlong`): buildings are not obstacles
  on the walking map, so a walk with an end inside the cabin goes by its door: from behind round a back
  corner and then a front one, from beside a front one, from in front straight; `CABIN_WAY` (corners
  0.9 m out, 0.35 m inside the door, 0.6 m before it). A walk with both ends inside goes straight.
- **In bed** (`s.bed = { i, at, yaw, h }`, saved): set when `bed-in` begins and kept until `bed-out` ends.
  A settler in bed called to anything else (a need, the player's "Do now") plays `bed-out` first
  (`execStep`, `bedOut`), from where it got in.
- **Drawn** (`rig.js`): `passRig` keeps the root at the aisle (`P.at`) for the bed moves, not on the
  pelvis, so it holds still while the body goes into the bed and the walk goes on from where it started;
  the sleep plays `sleep-bed` with the bed's `{ h, side }` (`viewOf` -> `rig.bed`).
- **Measured**: the 70-day soaks for seeds 1-6 identical to 9304228's line for line (no cabin is finished
  by day 70 on any of them, so nothing moves) and GREEN. With the cabin finished at day 70 and 20 days
  played (a scratch measure): 16-31 nights in a bed a seed, the nights sleeping rough out there down to
  0-3 (every bed full: 8c-ii(b)), no stretch in bed over 7 h, every settler called away got out first,
  nothing non-finite, a restored save played the same. In the page (screenshot): all four asleep face up
  one to a bed, no joint past 1.28 m from the cabin's centre line.
- **Assumed, not decided**: own bed first; the fit's ends; the route's corners and distances; a nap
  takes a bed too; the kit's bed given `T.sleep.bed`.
- **Tests**: `test-sim.mjs` section `beds` (9 rows: every bed's place on 40 islands, its ground, stand,
  side and fit; `freeBed` first come, taken, planned and too high; the sleep task's steps and rough when
  the beds are full; `cabinRoute` in and out from 84 points never through a wall; a night played through
  by the door with no wall crossed, a bed's rest and out where it got in; the drawn sleeper on the mat
  with no root glide; a save in a bed getting out of it; called away gets out first; bad saves refused),
  each rule negative-tested through `negtest.sh` (17 breaks: no door route, no corners, no `bed-out` when
  called away, the bed never cleared, the root following the pelvis, the ground pose, plans not counted,
  someone in bed not counted, no fit check, never a bed, a bed on its centre's ground, the side flipped
  in the world and in the task, both save checks; two breaks first passed because the break itself was
  wrong, and were redone).

### Another cabin (2026-12-10)
Phase 3, item 8c, run 8c-ii(b), Colony Sim only: once the cabin's beds are full and settlers still sleep
rough out there, the leader offers another, on the same need and wish rules, at its own place by the pond.
- **The places** (`sim.js cabinOf`, `lay.pondCabins`, derived; `lay.pondCabin` is still `pondCabins[0]`, so
  the first place is the same as before): up to `CABINS.max` (3), found in order, each after the first
  `CABINS.apart` (2.0 m) eave to eave from the others, and none on the walk from another's door to the fire
  (`CABINS.lane`, 0.4 m, sampled every 0.25 m). Measured on 40 islands: a second place on 36, a third on 36;
  seed 3 has room for one. Placing them takes about 82 ms an island (33 ms for one).
- **The goals** (`data.js`): `pondcabin` (cabin 0), `pondcabin2` "Another cabin by the pond" (1),
  `pondcabin3` "A third cabin by the pond" (2); `brain.js CABIN_GOALS` lists them by `cabin`. Each site
  carries `cabin: k` (a save without it is cabin 0) and stands at `pondCabins[k]`.
- **The offer** (`brain.js offerCabin`): the next cabin is offered only once the one before it is built, at
  the same `TUNE.cabinNeed`, counting only the nights slept rough out there and the wishes said **since the
  last cabin was finished** (`cabinSince`): a rough night with a cabin built means its beds were full. The
  first offer's time stays in `sim.cabinOffered`, the later ones in `sim.cabinMore` (saved). The leader says
  "... with the beds full. We build another cabin out there." Taken off the board, it stays off, and so do
  the ones after it.
- **Wishes** (`tellLeader`, `FX.wake`): made while a place is left (`cabinsLeft`); with a cabin built the
  settler says "Another night on the ground by the pond, the cabin full. Another one out there would be
  something.", and the wish moves the first unfinished cabin goal up the board by the old rules.
- **Beds** across cabins (`sim.js cabinBed`): a bed id is `k * 4 + i`, so `s.bed.i` runs to 11 and an old
  save's ids are unchanged. `freeBed` looks through the built cabins in order, the oldest first, so a second
  cabin is slept in only while the first is full.
- **Walking round cabins** (`sim.js cabinWay`, `roundAll`, `roundCabins`, `straightPath`). Buildings are not
  on the walking map, so before this run a walk that only passed the cabin went through its walls, and a
  straight step taken inside one ("kneel at the water") left through the back wall: a gap since 8c-i that
  the soak's wall count found. Now `cabinRoute` takes a walk in and out by each built cabin's door and from
  one cabin to another; every map path (`findPath`, `pierRoute`) goes through `roundCabins`, which drops the
  points inside a cabin's box and sends each leg that crosses one round its corner ring (the shorter way that
  crosses no wall); a straight step from inside goes out by the door first. The private spot
  (`bathroomSpot`) turns until it is clear of every cabin (`inCabin`).
- **Measured**:
  - The 70-day soaks for seeds 1-6 match acfc019's line for line and are GREEN: no cabin is finished by day 70.
    One run of seed 4, made beside the full test suite, came out different (122 failed tasks against 135).
    Sixteen more runs, ten on this build and six on acfc019, some of them in parallel, all gave 135.
    `diverge.mjs` stepped both builds side by side to day 70 and found no difference. Not traced
    (`.claude/notes/colony-harden-log.md`).
  - Scratch runs, with cabin 0 finished at day 70 and 30 more days played, seeds 1-6:
    - In natural play no second cabin was offered (1-2 rough nights out there in 30 days, need 0-1). With one
      cabin the need for a second seldom arises.
    - With the second offered at day 70, it had half to nearly all of its materials delivered by day 100 (104-189 of 212);
      run on, it was finished on day 107.7 (seed 4) and 115.7 (seed 5), about 40 days.
    - Walls crossed 0 on every run, nothing non-finite, a restored save played the same, no stretch in bed
      over 7 h.
    - Nobody slept in the second cabin while the first still had a free bed.
  - In the page (screenshot, seed 1, the cabins 21.8 m apart): three asleep in the first cabin and the fourth
    in the second's first bed (id 4), no page errors.
- **Assumed, not decided**: three at most; the 2 m apart and the 0.4 m lane; counting from the last finished;
  the next offered only once the last is built; the oldest cabin's beds first; going round by the corners.
- **Tests**: `test-sim.mjs` section `cabins` (15 rows):
  - the places;
  - the offer, and the nights before the last cabin not counted;
  - the wish, unbuilt, and on a one-place island;
  - the site at its own place; taken off, it stays off; the third cabin;
  - the wish moving the goal up;
  - the beds numbered across cabins;
  - the routes with two cabins; a walk past by the map or straight (348 walks, 118 sent round);
  - a played walk home three ways (by the map, straight, from inside);
  - the private spot;
  - a night in the second cabin, and a save made asleep there;
  - the save rules.

  The rows in `cabin` and `beds` were updated for the new rules. Every rule was negative-tested through
  `negtest.sh` (23 breaks). Each turned a row red; the straight step's second break did so only once the
  played straight row was added. Scan GREEN.

### Weather and seasons (2026-12-10; item 9a, step W1)

**Why it exists.** The CD was asked what would make a settler wish for a cabin at the shore, where
nobody sleeps rough. The answer (verbatim in TODO.md section Colony Sim, item 9a):
- each settler has a tolerance of heat and cold;
- a night past it rests less;
- the chance they say so to the leader grows with how far past it the night was;
- the leader thinks up solutions (cabins against the cold, rain and wind; straw hats against the sun);
- the weather, temperature, humidity and seasons are realistic, likely in a plugin of their own.

Then three more calls:
- a **random latitude** per island "affects the weather, climate, seasons, sky, etc.";
- a **real 365-day year**;
- a **new zmh-weather plugin**.

The order is three runs: W1, weather and seasons (this one); W2, the tolerance and the complaints;
W3, the shore cabins.

**What W1 built:**
- **The plugin.** zmhstudio `plugins/zmh-weather/` (skill `zmh-weather:weather`, library
  `library/weather/`), vendored by `tools/vendor-weather.mjs` as `src/weather.js` and
  `src/weather-stations.js`. It provides:
  - the climate of an island at any latitude up to 38 degrees, from nine oceanic island stations'
    monthly normals smoothed across latitude;
  - a seeded day-by-day weather: wet spells, rain, highs and lows, cloud, wind and humidity;
  - the hour's temperature, humidity, wind, rain and felt temperature, on the real calendar.
- **Its glue, `src/climate.js`.**
  - `placeOf(seed)` gives a new game `sim.place = { latDeg, start, v }`. The latitude is drawn
    area-uniform within 30 degrees of the equator from a hash of the seed. It never comes from the
    sim's random streams, so a game plays exactly as before.
  - A save from before the place is at 15 degrees south (`oldPlace`), where its sky was.
  - `weatherOf(sim)` makes the island's weather once and keeps it; it is derived, never saved.
  - `weatherNow(sim)`: game day 1 is the kit's day 0, and the hour is local solar time, as the sky's.
- **The sky.** `makeRenderer(canvas, isl, place)` sets the sky's observer to `place.latDeg` (at 150 W)
  and day 1 to `place.start`. The sun's path, the day's length and the stars follow the island's
  latitude.
- **The HUD.**
  - A chip by the clock shows the hour's temperature and sky (☀ ⛅ ☁ 🌧 ☾).
  - A tap opens a card under the bar (wherever the bar ends; it wraps on a phone) with:
    - the date and the season (and the wet or dry season where the rain says so);
    - how it feels;
    - the humidity and the wind;
    - the day's lowest and highest and its rain;
    - the island's latitude.
  - Settings shows the latitude beside the seed.

**Nothing on the island felt it in W1.** No settler read the weather (W2 made the nights felt: § Comfort:
tolerance and complaints), and no rain or cloud is drawn.
The 70-day soaks on seeds 1-6 came out line for line the same as the previous commit's (W1 changes no
behaviour).

**Assumed, not decided:**
- Latitudes within 30 degrees, so the coconut palms and bananas stay plausible until the island's plants
  follow its climate.
- The start date stays 5 July 2027 (a northern island starts in summer, a southern one in winter).
- Longitude stays 150 W.
- The chip's glyphs and the card's wording.
- Every number of the model is the plugin's (its skill lists them).

**Known limits, for later:**
- The sim's hours are fixed (`isDark` is 05:54-19:36, bedtime is a learned hour), so at 30 degrees in
  winter settlers work after sunset. The day shaped by daylight is in TODO.md item 9a's "Later".
- Rain and cloud are not drawn.
- Islands near 30 degrees differ by ocean, by up to 4 deg C in summer, so the climate is a typical
  island, not any one station.
- Seven of the nine stations' numbers came from a model-made summary of their pages: spot-check them.

**Tests and checks:**
- **`test-sim.mjs` section `climate`.** Six rows:
  - 400 seeds within 30 degrees, both sides, spread;
  - a new game's place;
  - asking the weather every hour changes nothing;
  - day 1's date and season;
  - the weather is the kit's;
  - saves, old and new.
  - Each row was negative-tested through `negtest.sh` (five breaks, each red).
- **The drive suite's weather row.** Chip, card under the bar, inside the screen, closes; at the
  suite's size and at 390 x 844.
- **The plugin's own 11 tests.**

**Hosting lessons:**
- The kit's first export name, `describe`, clashed with `materials.js` in the bundle. The kit renamed it
  `weatherLine` and its skill now says to name a kit's exports for the kit.
- `negtest.sh scan <directory>` passed GREEN with a live break in it; it now walks directories.

### Comfort: tolerance and complaints (2026-12-10; item 9a, step W2)

**The CD's answers (2026-12-10)**, after the brief in TODO.md item 9a:
- the founders' tolerances are **hand-set**, the newcomers' drawn from the seed;
- a sleeping place's **shelter shifts what the sleeper feels** (open, a lean-to, walls);
- a complaint is **told to the leader and listed on the goals board**;
- a night past the tolerance means **less energy and a lower mood**.

**What was built:**
- **Upstream first** (zmhstudio 122efe1, vendored unchanged as `src/weather-comfort.js`): zmh-weather's
  `weather-comfort.mjs`.
  - `feltUnder(at, shelter)` gives the felt temperature under `open`, `leanto` or `walls`, judged for the
    cold and for the heat. A shelter cuts the wind (lean-to half, walls all), keeps rain off (rain chills
    whoever it reaches by 3 deg; a lean-to lets 20% through) and holds warmth (+2 and +4 for the cold;
    walls +1 for the heat too).
  - `pastTolerance` gives the degrees past a `{ cold, hot }` tolerance.
  - `complaintChance` is 10% a degree, at most certain.
  - Library: a year of nights under each shelter, and the nights past a typical tolerance at five
    latitudes.
- **Tolerances** (`data.js`, `comfort.js toleranceOf`; derived, never saved). They are felt temperatures
  on the apparent-temperature scale, where a muggy equatorial night feels about 28 deg in the open and 30
  under a lean-to:

  | Founder | Comfortable from-to | Note |
  |---|---|---|
  | Ada, the leader | 18-29 | sensitive to both |
  | Bram, the gatherer | 13-34 | hardy |
  | Kit, the hunter | 15-29 | likes it cool |
  | Ines, the architect | 20-32 | feels the cold |

  A newcomer's tolerance is drawn from the seed (`seedDraw`, which moves no random stream) in half
  degrees, cold edge 15-20 and hot edge 29-33 (`TOL_RANGE`).
- **The night** (`sim.js drain`, `comfort.js sleepPast`, `restPast`).
  - The shelter: a bed or a hut is walls, a lean-to a lean-to, the ground and a collapse the open
    (`SHELTER_OF`).
  - The felt temperature is read every 10 game minutes, at the step's own start (`feltNow`).
  - Each degree past the tolerance takes `restCapPerDeg` (2.5) off the energy the place lets them sleep
    up to, and `restRatePerDeg` (4%) off how fast they get it, never below 40% of the rate.
  - The sleep keeps the degree-hours on each side and the hours slept (`s.sleep.cold`, `.hot`, `.hrs`).
- **Waking** (`FX.wake`; a night, not a nap):
  - The night's average is kept (`s.night`). For `badNightHours` (12) the next day's mood aims 1.5 lower
    a degree, at most 10 (`badNightMood`).
  - The settler complains with a chance in proportion to the degrees (`complains`, drawn from the seed,
    the settler and the minute they woke). **Replaced in W3b-2** by the CD's rule: every night past a
    tolerance that cost at least `gripeLost` of rest is complained of (§ The morning scrum).
  - The leader notes her own complaint at once ("noted a night too hot in the lean-tos").
  - Anyone else keeps the complaint (`s.gripe`) until they are within `wishR` (6 m) of the leader, both
    awake (`social`): a bubble ("Too hot to sleep in the lean-tos last night.") and a line in the log.
    One not said in `gripeDays` (7) is forgotten.
- **The leader's problems** (`sim.gripes`, kept `gripeKeepDays` (30); `problemsOf`): this week's
  complaints by what, side and place, the most said first. The goals panel lists them under "Problems"
  ("Nights too hot in the lean-tos · 3 this week · Ada, Kit · up to 3° past"). A settler's card gives
  their comfortable nights and how last night went.
- **The mechanism, for more than nights** (the CD: "solidify this type of mechanism", straw hats against
  the sun next):
  1. A `COMFORT` row names the discomfort and its words.
  2. While it lasts, `pastTolerance` gives the degrees, and the effect follows from them.
  3. When it is over, `complaintChance(degrees)` decides whether it is said.
  4. Said, it joins `sim.gripes`, which `problemsOf` reads.

  A solution (W3's cabins) answers a problem.
- **The save**: `sim.gripes`, each settler's `gripe` and `night`, and the sleep's sums, checked by
  `checkComfort`. An old save has none.

**Measured:**
- **What the islands do.** On seeds 1-6, 30 days each:
  - Seeds 1, 3 and 5 (10 S, 7 S, 8 N) had 9-10 complaints, nearly all "too hot in the lean-tos", from Ada
    and Kit (past their 29 on 20-28 nights of 29, by up to 5 deg).
  - Seed 2 (21 S, in winter) had none.
  - Bram never minded a night, and Ines only a few warm ones.
  - Cold complaints come at higher latitudes in winter and from the ground by the pond.
- **On most islands the complaints are of heat, which walls make worse** (the kit's table: under walls
  at 1 N, 346 nights a year too hot for a 17-31 sleeper). W3's cabins answer cold, wind and rain; see
  TODO.md item 9a.
- **Soaks**, seeds 1-6 to day 70, against 4db2770: all GREEN, no FAIL line. Failed tasks 102-203 a game
  (were 121-241); no hours under 10 meals (seed 6 had 157); the lowest hunger meter 1-20 (was 0-20), the
  lowest thirst 15-45 (was 18-48).
- **`run.mjs`**: 30/30, median day 13.6 (was 15), range 10.4-25.8 (was 8.8-21), collapses 5 (was 1).
  - The day each seed reaches phase 1 moved both ways, with no pattern by latitude. The seeds near the
    equator moved by -7 to +8.
  - The four new collapses are hunger collapses on days 4-8, before the skipped-meal lesson is learned.
  - Seeds 31-60 measured 5 collapses on 2026-12-06.
- **The wear row's floor** went from 80% to 75%. It had measured 80.5% on seed 1 before this run and
  80.0% after it (82-84% on seeds 2-4 in both builds, 0% with wear off).

**Assumed, not decided:**
- Every number: the tolerances, the newcomers' range, the shelters', the rest's, the mood's, the 7 and
  30 days, the 10-minute step.
- The leader noting her own complaint.
- A nap never complained of.
- The night's average, not its worst hour, deciding the complaint.
- A complaint's words.

**Tests:**
- **`test-sim.mjs` section `comfort`**, 14 rows: the tolerances; the shelter on a cold night at 21 S; the
  felt temperature's step; the rest; a played night; the complaint's chance; kept and the night; the
  leader's own; said in passing and forgotten; kept 30 days; the problems; the next day's mood; 20 days
  on a hot island; saves.
- **Every rule negative-tested** through `negtest.sh` (29 breaks).
  - 28 turned their own row red.
  - A new game without `gripes` went red by throwing at an earlier row.
  - Two rows could not fail at first, and were fixed:
    - the felt temperature's step: it read a sim whose step was already kept;
    - the problems' order: its complaints went in already in the sorted order.
- The `climate` section's old-save row now asks a restored save to play as its original. An old save at
  15 S need no longer play as the game would at its own latitude.
- **The drive suite's problems row**: the list under the goals, the settler card's nights, no list when
  there are no complaints. Negative-tested: with the list never drawn, it went red.
- **The drive suite's sunrise row now looks when the sun is 7 deg up on the island it is given.** It drew
  06:30 and asked for a sun in the east, bright against the sky. Since W1 each island has its own latitude,
  and the suite plays a random seed, so at 06:30 the sun stands about 15 deg up at 30 N and has not risen
  at 30 S. A run on a far-north island went red (the sky round a high sun was too bright for the contrast
  floor). Day 1 is 5 July everywhere, so the sun rises north of east at every latitude the game picks.

### The cabin as a room, and getting used to it (2026-12-10; item 9a, step W3a)

**The CD's brief (2026-12-10)** for the shore cabins, in their words:
- No tasks or goals handed to the settlers. Building should be emergent, driven by what they feel.
- A night too far past a tolerance is complained of to the leader, as now.
- The leader is special and comes up with ideas from something like an internal guidebook. The leader
  can also consult a settler whose role fits, such as the architect: "the cabins are too hot, what could
  we do?" That takes talking. If not the architect, then whoever has the skills.
- The architect's techniques for hot cabins:
  - windows that open and close as needed;
  - a ridge vent, so warm air escapes at the top while rain stays out;
  - vented soffits, so air flows in under the eaves.
- "Cabins can still serve cold, wind and rain, but heat complaints should lead to cooling fixes like
  these, not to plain closed cabins."

**The CD's two answers:**
- **"Settlers acclimatize too."** A settler's tolerance follows the weather they have lived through.
- **Kits first.** W3 is split into four steps:
  - **W3a** (this step): the techniques in the kits;
  - **W3b**: the leader's guidebook, consulting the architect, and the shore cabins designed from the
    complaints and built;
  - **W3c**: sleeping in them, with the windows opened and shut as needed;
  - **W3d**: the lean-tos taken down and reclaimed (shipped 2026-12-12: § The lean-tos taken down).

**What was built (zmhstudio 36f3d65, vendored unchanged):**
- **zmh-materials** (`src/mat-structures.js`):
  - The post cabin takes `windows`, `ridgeVent`, `eaves` (`'open'` or `'blocked'`) and `shutters` (the
    angle they are propped open at). Its defaults are unchanged: the default cabin's plan and parts are
    byte-identical.
  - A new kind, `ventcabin`: four windows, two each side over the beds, top-hinged plank shutters propped
    at 60 deg, and a ridge vent (a capped slot along the ridge on struts).
  - Every plan returns a `room`: floor, volume, side-wall area, sleeping height, envelope, and every
    opening with its side, area and height.
  - The kit's cabin always had **open eaves**: a 15 cm gap between each pair of rafters on the wall
    plate, 0.64 m2 a side. Blocking them is the kit's option now.
- **zmh-weather** (`src/weather-comfort.js`):
  - `feltIn(at, room, { people })`: the night inside a room, from its heat balance.
    - The heat in: the sleepers (73 W each) and the day's heat given back (5 W a m2 of floor).
    - The heat out: through the envelope, and with the air through the openings, driven by the wind
      across the two sides and by the warm air rising from the low openings to the high ones, plus a
      leak.
    - The breeze on a sleeper is only there with windows open on both sides.
  - `adaptedTolerance(tolerance, trm)`: the adaptive comfort model. Both edges move by `ADAPT.slope`
    (0.33) a degree of the running mean of the daily means (`runningMean`, alpha 0.8) away from
    `ADAPT.home` (20 deg), with the mean held to 10-33.5.
- **Colony Sim's glue** (`comfort.js`):
  - **A bed is its cabin's room** (`SHELTER_OF.bed = 'cabin'`, `feltBed`): the cabin by the pond is
    judged with `feltIn(CABIN.room)`, with as many people as sleep in that cabin's beds
    (`cabinSleepers`). A hut is still walls.
  - **Acclimatization** (`toleranceOf` = `adaptedTolerance(baseTolerance, trmOf)`):
    - The running mean is folded over the island's daily weather from the day the settler landed:
      day 0 for a founder, the boat's beaching for a newcomer, today for one still to land.
    - It is derived, never saved, and cached a sim and landing day at a time.
  - The settler's card shows the range rounded to a tenth, and by how much they are used to the place
    ("used to the warmth here: +2.6°").

**Measured:**
- **No window or vent makes a cabin cooler than a lean-to.** On a hot night only the breeze on a
  sleeper cools. A lean-to keeps half of it; the best vented cabin lets about a quarter of it reach the
  beds.
  - At 1 N, for a 17-31 sleeper, nights too hot a year: lean-to 32; vented cabin with windows open 135,
    shut 283; the default cabin (open eaves) 283; eaves blocked 364.
  - So the cooling fixes matter against a plain cabin, not against the lean-to.
- **Acclimatized, heat complaints stop.** On seeds 1, 3 and 5 every settler's tolerance moves 2-3 deg
  warmer within two weeks. Seed 5 (8 N) has one hot-night complaint in the first days and none after day
  5 (it was 9-10 a month). Across a year at 1 N and 15 S, an acclimatized sleeper in a lean-to has no hot
  nights. Cold nights fall too (at 29 S, 93 to 68; at 37 N, 176 to 143), since the both-edges model also
  moves the cold edge.
- **Soaks**, seeds 1-6 to day 70, against 70b8ca8 soaked the same way: all GREEN, no FAIL line.
  - Failed tasks: 107-231 a game (were 102-203).
  - Lowest hunger meter: 0-21 (was 1-20).
  - Lowest thirst meter: 39-48 (was 15-45).
  - Seed 6 is back on 4db2770's course, with 157 hours under 10 meals around day 45 (0 in 70b8ca8).
  - Before the ledge fix below, seed 5's lowest thirst was 0. The fix changes only the games where the
    stall happens: seeds 3, 4 and 6 played byte-identically with and without it.
- **`run.mjs`**: 30/30, median day 13.4 (was 13.6), range 8.9-22.3 (was 10.4-25.8), collapses 5 (was 5).

**Found by the soak and fixed: a waypoint on top of a ledge no one can climb.** On seed 5, Kit's walk to a
berry bush stalled for 12 game hours by a ledge 1.44 m high above the falls. Its hunger and then its
thirst ran down to 0 with 47 L in the cask.
- The router prices the cells under a ledge with no way up as the time to walk round it, so its path
  can run over the ledge and put a waypoint on top.
- `ledgeAhead` sent the walker round by the ledge's nearest corner. From each corner the waypoint on
  top was still across the ledge, so each corner sent the walker to the other, adding a waypoint a
  look (7 waypoints became 81) until "too long" gave the task up.
- Now `ledgeAhead` says when the point ahead is on the top (the leg goes up and never comes down), and
  the walk drops it and looks again toward the next one. A walk that ends on the top ends at the
  corner instead.
- Test: `test-sim.mjs` section `ledges`, a test ledge 1.3 m high, a waypoint on it and one beyond, and
  a walk that ends on it. Three negative tests, each red.

**Assumed, not decided:**
- **Both edges move.** The CD's option spoke of the heat tolerance rising. The adaptive comfort model
  moves the whole band, so a settler used to a hot island also minds a cool night sooner, and the
  reverse. One line to change if the CD wants only the hot edge to move.
- Every number in `ADAPT` (from the adaptive comfort standards, EN 16798 and ASHRAE 55) and in `ROOM`.
- A newcomer arriving as used to 20 deg, wherever they came from.
- The pond cabin judged with its windows as the kit's default cabin has them (none, eaves open).
  W3c opens and shuts them.

**Tests:**
- zmhstudio: two zmh-materials tests (the ventilation geometry, and the cabin through zmh-weather's
  `feltIn`) and five zmh-weather tests (the room's heat balance, the shut room's flow, the stack and the
  breeze, the breeze on a sleeper, acclimatization). 27 negative tests, every one red on its own test.
- **`test-sim.mjs` section `comfort`**, 16 rows now:
  - the written tolerances read `baseTolerance`;
  - the shelter row has a bed judged as the cabin's room;
  - 20 days at 8 N: complaints only in the first days, then the tolerances 2-3.3 deg warmer;
  - acclimatization (the fold from the landing, founders and newcomers, the slope, day 0 as written,
    nothing saved);
  - a bed is its cabin's room (counted per cabin, warmer with more sleepers).
- **Eight negative tests** through `negtest.sh`, each red on its own row; scan GREEN.
- **The drive suite's problems row** reads the card's range as 13-34 moved by the shift it states.

### Wet nights (2026-12-10; item 9a, step W3b-1)

**The CD's answers (2026-12-10)**, asked what moves the leader to build the shore cabins now that settlers
get used to the heat and no cabin sleeps cooler than a lean-to (verbatim in TODO.md item 9a, W3b):
- **wet, windy nights** and **better beds** (W3b-2's guidebook);
- complaints are **votes**: the first one a cabin could solve puts it at the bottom of the task list as a
  want; a complaint that harms the settler weighs more (a need); the leader prioritizes and adjusts tasks
  (windows added to a cabin) by the colony's state;
- the leader asks the role-holder **when they next meet**, and at a **daily morning scrum** of the island's
  leadership (the four founders and any newcomer whose trade they do not cover), after waking, eating and
  the bathroom (W3b-2);
- "The more sleep it costs them the more weight the complaint holds. Each night this happens they complain
  on those mornings too."
- W3b in three steps: **W3b-1** (this one) wet nights; **W3b-2** the scrum, the guidebook and the votes;
  **W3b-3** the shore cabins designed at the scrum and built. The CD is open to longer days (up to 24 h) if
  travel and needs run into logistics.

**What was built:**
- **Upstream first** (zmhstudio 944ae0b, vendored unchanged):
  - zmh-weather's **wind direction** (`windFromDeg` on each day and hour): the latitude's belt (the trades
    from 60 / 120, through due east at the equator; the westerlies from 240 / 300 beyond 35; blended across
    the ridge), turned day by day. It draws from a stream of its own, so every other number of the weather
    is as before (54,000 hours compared) and `WEATHER_VERSION` stays 1.
  - **Rain blown in** (`rainInside(at, openings)`): a drop slants in past an opening's top edge by
    `h x wind across / fall speed` (Best's drop size, Atlas's fall speed, the wind at 0.6 of the 10 m wind
    near the ground); the floor gets the rain times the share the strips cover. `feltUnder(at, shelter,
    { rain })` takes that share for the rain's chill.
- **Colony Sim's glue** (`comfort.js`, `structures.js leantoShape`):
  - **A lean-to's openings** (`leantoOpenings`): its open front faces back down the camp's frame (`-fwd`;
    the builder's front is at local -z) and its two ends face either side, on the island's compass
    (`bearingOf`: +x east, -z north, as render.js's `SKY_FRAME`). Heights and depth are the builder's own
    (`leantoShape`: under the beam 1.40 m, rafters meeting the ground 1.78 m behind, 4.78 m or 2.34 m
    wide), over a sleeper `TUNE.matH` (0.25 m) up; an end's height is its triangle's mean.
  - **The rain on a sleeper** (`rainOn`): all of it on the ground (the camp or the pond before any shelter,
    and a collapse), `rainInside` through a lean-to, none in a bed or a hut. Kept with the felt temperature
    for the 10-minute step.
  - **What it costs** (`wetDeg`, `sim.js drain`): while it rains on them at `RAIN_WETS` (0.2 mm/h) or
    more, the night rests as if `TUNE.wetDegPerMm` (2) degrees past their tolerance a millimetre an hour,
    at most `TUNE.wetDegMax` (6). The sleep keeps `wet` (degree-hours) and `wetH` (hours rained on). The
    rain's chill in a lean-to is now by the same share (it was the kit's fixed 20%). The next day's mood
    counts it like degrees.
  - **The complaint** (`complaintOf`, a `COMFORT.wet` row): a night rained on for `TUNE.wetNightH` (0.5 h)
    or more is always complained of (the CD's rule), with the hours; otherwise heat and cold as in W2
    (a chance of 10% a degree). Said: "Rain blew into the lean-to all night. Soaked through." (on the
    ground: "Rained on all night on the ground at camp."); the log: "told Ada the nights are wet in the
    lean-tos"; the problems: "Nights wet in the lean-tos · 8 this week · … · rained on up to 4.3 h". The
    settler card's Nights line adds "rained on 2.5 h".
  - **The save**: the night's `wet` and `wetH` and the sleep's sums, checked; a `wet` complaint's side must
    be `wet`. An old save has none.

**Measured:**
- **Every lean-to faces about south** (171-194 deg on seeds 1-6): the camp is on each island's south shore,
  so its lean-tos open to the sea. In the trades (60 / 120) the wind comes over the front's left or right
  shoulder and over an end; the floor gets wet on most nights it rains.
- **30 days, seeds 1-6** (`wet.mjs` in the session's scratchpad):

  | Seed | Latitude | Wet nights a settler | Complaints kept |
  |---|---|---:|---|
  | 1 | 10.3 S | 2 | 8 wet in the lean-tos, 1 hot on the ground |
  | 2 | 21.3 S (winter, dry) | 0 | none |
  | 3 | 7.1 S | 5 | 19 wet in the lean-tos |
  | 4 | 16.3 N | 2 | 8 wet in the lean-tos |
  | 5 | 8.4 N | 6 | 16 wet in the lean-tos, 4 wet on the ground, 1 hot |
  | 6 | 11.2 N | 2 | 8 wet in the lean-tos |

  So the shore cabins now have a steady, physical reason on most islands. A dry island (seed 2's winter)
  has none until its wet season or better beds (W3b-2).
- **Soaks**, seeds 1-6 to day 70, against f932bdd: all GREEN, no FAIL line.
  - Failed tasks 112-244 a game (were 107-231). Lowest hunger 0-10 (0-21), lowest thirst 38-49 (39-48).
  - Hours under 10 meals: seed 5 38 (was 0), seed 6 41 (was 157), the rest 0. The usual reshuffle of a
    game whose nights now rest differently (the skill's warning: one trip an hour longer moves everything).
- `run.mjs`: 30/30, median day 14.5 (was 13.4), range 9.8-19.8 (was 8.9-22.3), collapses 6 (was 5).

**Assumed, not decided:**
- Every number: `wetDegPerMm`, `wetDegMax`, `wetNightH`, `matH`; the kit's `NEAR_GROUND`, the wind's belts,
  turn and memory.
- A night rained on is always complained of, and before a temperature complaint (one complaint a night).
- Rain on the ground at camp is all of it (no tree cover, no fire's shelter).
- The lean-to's ends as triangles of their mean height; no wall or bush beside a lean-to shelters it.
- The leader noting her own wet night, as she does a hot one.

**Tests** (`test-sim.mjs` section `comfort`, 21 rows now):
- the openings on the compass, from the builder's shape;
- the rain on a sleeper by place (and none with the wind at the back), its chill by the same share, `wetDeg`;
- a played two hours in a rained-in lean-to resting less than with the rain costing nothing;
- a wet night always complained of, a short wetting not, the night kept for the mood;
- said in passing, the leader's own noted, the problems' label and hours;
- the save row's wet complaint and three new refusals;
- the 20-day hot-island row now counts only heat-and-cold complaints.
- **The drive suite's sky row now looks in the late afternoon when the sun is 15 deg up on the island it is
  given, not at 17:30.** The suite plays a random island; south of about 20 S on day 1 (5 July, winter) the
  sun sets before 17:30, so the dark sky failed the "no near-black pixels" check (a run at 24.9 S went red).
  The same cause the sunrise row met in W2.

**Negative tests:**
- zmhstudio: 12 breaks of the wind and the rain blown in, each red. The smooth-turn test first passed a wind
  turning the long way round (340 deg over a day is only 3.5 deg a quarter hour); it now also checks the
  turn from noon to noon is the short one, at 30 S where the wind crosses north.
- Colony Sim: 21 breaks through `negtest.sh`, each red on its own row. Two rows could not fail at first:
  - the rain's chill: on a warm rainy night no one is past their cold edge, so the comparison read 0 either
    way (the row now gives the settler a cold edge far above the night);
  - the hours rained on: the row only asked for more than half an hour (it now counts the steps itself).

### The morning scrum, the guidebook and the votes (2026-12-10; item 9a, step W3b-2)

**Since E3a** (§ The leader's projects) the votes no longer put the cabins on the board or move them: the
leader's review proposes them on the shore's sleep lost and ranks them by it. `placeIdea`, `rankIdea` and the
leader's own vote below are gone; the rest of the scrum is as built here.

**The CD's answers** are in § Wet nights and TODO.md item 9a, W3b. For this step: the scrum is the **four
founders and any newcomer whose trade none of them covers** (Woodcutter, Forager, Carpenter, Mason), at the
shore's fire after waking, eating and the bathroom, about 15 game minutes; anyone away (exploring, at the
pond camp) misses it. A complaint is **both** a want and a need: "The more sleep it costs them the more
weight the complaint holds. Each night this happens they complain on those mornings too." No zmhstudio
change: everything here is Colony Sim's own (`src/scrum.js`, new).

**What was built:**
- **What a night cost** (`sim.js drain`): the sleep sums `lost`, the rest the night fell short of its
  place's ideal (`(TUNE.sleep[place][0] - rate) x hours`), from heat, cold and rain alike; kept in
  `s.night.lost` and in each complaint. (Two first tries measured it wrong: energy against an ideal track
  read near 0 after wet nights because the rest catches up, and re-counting the cap's gap every step made a
  0.43 deg hot night cost 50.)
- **The complaint, the CD's rule** (`complaintOf`, replacing W2's 10%-a-degree chance): a wet night is
  always complained of; a night past a tolerance is complained of once it cost `gripeLost` (1) of rest; an
  old save's night with no `lost` still is.
- **The guidebook** (`data.js GUIDE`, `GUIDE_WHY`): an idea (`shorecabins`, "Two cabins at the shore", a goal
  with `idea` that is never done and never a site until W3b-3), the complaints it answers (`wet|wet|leanto`,
  `night|cold|leanto`), the ones that only adjust its design (`night|hot|leanto` -> windows and a ridge vent,
  since walls alone sleep hotter than a lean-to: W3a), the trade to ask (architect), and its own reason,
  **better beds**: "Beds in walls sleep better than mats under a lean-to." Rain on the ground at camp is not
  mapped: the lean-tos, on the board from the start, answer it (mapping it put the cabins on the board on
  day 1).
- **A vote** (`heardVote`, from `heardGripe` whether told in passing or at the scrum): weight
  `(1 + lost / voteLost) x (needMult if lost >= needLost)`, so 1 for a night that cost nothing, 1.5 for one
  that cost 5, and twice from `needLost` (15) as a need. A vote for the idea puts it **at the bottom of the
  board, once** ("Cabins at the shore go on the list, at the bottom for now."); taken off by the CD it stays
  off. A design vote (hot) puts nothing on the board. Votes older than `voteDays` (14) weigh nothing. The
  leader's own reason counts `ownVote` (1), once the camp is **settled** (phase 1 done, food at its target).
- **The board** (`rankIdea`, at each scrum, only when the weight has changed): the idea climbs one
  unfinished goal for each `voteStep` (3) of weight from the bottom, and sinks again as votes fade. It never
  passes a goal that holds (`holds`: a food goal, a build begun, or one of phase 1's builds before phase 1 is
  done), never rises while food is short (under `scrumFoodHold`, 0.6 of the target), and rests just above the
  last unfinished goal it passed, never up among finished ones for nothing. The leader says so in the log:
  "At the morning scrum Ada moved two cabins at the shore up 2 places, to 18 (votes weighing 6.5)."
- **The scrum** (`scrumTick` every game minute; the task `scrum` in `brain.js`):
  - called from `scrumFrom` (6:00) when the leader is awake within `scrumR` (120 m) of the shore fire; the
    leadership within that reach is called, awake or not; none after `scrumEnd` (10.5);
  - each comes once they have eaten this morning (`ateAt` since 4:00) or from `scrumLatest` (8.5), never
    with anything in hand (a job keeping its load through a need, the buckets to the showers, is finished
    first; otherwise the scrum, cut short by a need of its own, dropped the load the job came back for:
    a crash on seed 1's soak);
  - the task walks to a seat and sits until the scrum is over (`scrumSit`, `scrumOver`); it goes ahead of a
    job of their own a need cut short, never ahead of the CD's orders or a pinned one;
  - it starts when everyone called is sitting, or `scrumWait` (0.5 h) after the leader sat with at least two;
    it is held after `scrumMins` (15) with those sitting (`holdScrum`); it is called off after 4 hours;
  - held: each there tells the complaint they kept ("told Ada at the morning scrum ..."), each sets `met`;
    the leader brings up better beds once settled, re-ranks the idea, and asks the architect if there
    (`consult`: "Rain keeps blowing into the lean-tos. Ines, what could we build here at the shore?" /
    "Two cabins, walls and a roof ... I will draw them up."), or adds the windows and vent to a design
    already drawn after hot nights since (`adjust`).
- **"Talk when they next meet"** (`meetTrade`, from `social`): the architect is also asked when the leader
  meets them within `wishR` (6 m), both awake, with the idea on the board.
- **The board's text** (`ideaStatus`): "2 votes, weighing 6.5 · to ask Ines", then "· designed by Ines,
  windows and a ridge vent"; each problem names what it votes for (" · for two cabins at the shore", or
  "windows and a vent in ...").
- **Hunters scout until 10:00**, not 9:00 (`brain.js`): the scrum takes their morning, and the phase 2
  exploring row (all four points of interest within 30 days) failed with only two reports.
- **The save**: `sim.ideas`, `sim.scrum`, each settler's `met`, the sleep's and the night's `lost`, a
  complaint's `lost`; all checked (`checkScrum`); a save from before plays on and calls its scrum.

**Measured:**
- **Attendance**, seed 5 days 2-11: a scrum held on 8 of 10 mornings, 2.9 of the 4 there on average, each
  15 minutes, nobody sitting in it before breakfast. (Before the fixes: called after the leader's breakfast,
  by when the rest had gone; a cut-short forage resumed ahead of it; those off to pee at the end not counted.)
- **After phase 1**, seeds 1-6, days 13-70: a scrum held on 41-49 of 58 mornings (71-84%); 5-17 "too few
  came", 0-4 none called before 10:30. Seed 1's misses come from the hour's cap on the scrum task: those who
  ate early sit for their hour and leave before the leader (cooking the camp's breakfast or still at work) sits. A
  candidate for W3b-3 (TODO.md). (The event log keeps only the latest lines; count scrums from `sim.scrum`
  each morning, not from it.)
- **Vote weights**, seed 5: wet nights 1.0-1.3 (light blown-in rain), hot nights 1.2-1.8. None reached a
  need.
- **The board by day 70**, seeds 1-6: the cabins are on every board, 0-3 places up from the bottom, still
  among the unbuilt path goals; the architect designed them on every seed.
- **Soaks**, seeds 1-6 to day 70, against 44771e7: all GREEN, no FAIL line.
  - Failed tasks 110-222 (were 112-244). Hours under 10 meals: 0 on every seed (seed 5 was 38, seed 6 41).
    Lowest hunger 0-12 (0-10).
  - Lowest thirst 14-50 (38-49): seed 3's 14 is one 3.5-hour walk from the pond camp to the water on day
    64 (Ines, not called to the scrum there); thirsty settler-hours otherwise as before (under 25: 4.5 h on
    seed 3, 0 elsewhere). The skill's chaotic reshuffle; not chased.
- `run.mjs`: 30/30, median day 14.8 (was 14.5), range 10.7-26.9 (was 9.8-19.8), collapses 5 (was 6).

**Assumed, not decided:**
- Every number: `gripeLost`, `voteLost`, `needLost`, `needMult`, `voteDays`, `voteStep`, `ownVote`,
  `scrumFoodHold`, `scrumFrom`, `scrumLatest`, `scrumEnd`, `scrumR`, `scrumWait`, `scrumMins`.
- The guidebook's mapping (which complaints the cabins answer, hot nights as design only, the ground at camp
  answered by the lean-tos) and its lines.
- What holds the idea below a goal, and that it moves only at the scrum.
- The scrum at the shore fire only (the pond camp has none); called off after 4 hours; a scout's morning
  window to 10:00.
- The day stays 24 h of 30-minute real days; no longer days were needed.

**Tests** (`test-sim.mjs` section `scrum`, 12 rows; `comfort` 21): the leadership; a vote's weight; the
guidebook's votes and placing; the board's climb, holds and fall; a held scrum (told, consulted, designed,
adjusted); the architect met in passing; better beds once settled; calling it; ten played mornings; the
scrum before a resumed job but not before an order or with a load in hand; the board's text; the save
(round trip, 10 refusals, an old save).

**Negative tests** (51 breaks through `negtest.sh`): every break of the scrum, the votes, the guidebook, the
board, the complaint rule and their saves is red. Four could not fail at first and now can: holding the scrum
with those sitting at its end rather than those who sat in it, re-ranking when the weight had not changed
(a place the CD gave it by hand would be undone), a negative `night.lost` in a save, and a restore line that
set `ideas` and `scrum` on an old save, which was dead (`createSim` already sets them; removed). The scout
window going back to 9:00 stays green: after the carry fix the explore row passes either way, so that change
is a margin, not something a row can see.

### Foundations: streams, the event bus and nudges (2026-12-10; step E1 of the course correction)

The first step of ADR 0002 (the CD's emergent design, its § 11). No behaviour change was meant beyond the
reshuffle new dice make; measured below.

- **A stream per system and actor** (`sim.js rnd(sim, name)`). Before E1 five streams were shared by
  everyone (`life`, `work`, `learn`, `food`, `social`), so one settler's longer trip moved the next
  settler's accident, the next catch and the next lesson. Now each is `<system>/<actor>`, made from the
  master seed and its name alone the first time it is asked for, and saved: `settlers` (the landing's
  relationships), `life/<sid>` (accidents), `learn/<sid>` (a lesson sticking), `fish/<sid>`, `trap/<id>`,
  and `decide/<sid>` kept for E2's noise. A one-off fact about a thing is a **keyed draw**
  (`keyed(sim, 'fell/<tree id>')`, which way a felled tree lands): the seed and the name, kept nowhere, the
  same in any order. The island, the plants, the patches and the weather were already their own (the kits
  from the seed, `patches.js`'s stream, `climate.js seedDraw`). This does not end the soaks' chaos: most of
  it is the simulation's own (a trip an hour longer moves every later decision, with no dice at all). It
  ends the dice adding to it, and gives E2 a place for its noise.
- **The event bus** (`src/bus.js`). `event()` and `say()`, which every module calls, are now `emit()`
  messages; its readers are the log (`sim.events`, a settler's `log`), the bubbles and the **chronicle**
  (`sim.chronicle`, the last 3,000 lines of the `CHRONICLE` types: arrivals, buildings finished,
  discoveries, lessons and refusals, hurts, collapses, bad nights, the board's changes, designs,
  complaints, nudges). `listen(type, fn)` adds a reader; the design's learning and storyteller will be
  listeners. **Assumed, not decided:** which types are notable (`CHRONICLE`), and that the leader's daily
  "scrum held" lines are left out while the board moves it makes are kept.
- **Nudges** (`sim.js nudge(sim, input, by)`, in place of `applyInput`). Every control of the CD's (the
  board's order, a goal added or removed, a plan reordered, Do now, Later, the call) is a `nudge` message,
  whose listener records it with its tick and sender (`by: 'player'`; later `'storyteller'`) in
  `sim.nudges` and carries it out (`brain.js applyPlayerInput`). It is told in the chronicle in the
  second person ("You moved ... to place 1 on the goals board."). `replay(seed, nudges, tick, { islandV })`
  plays a save again; a game with no nudges is the design's ant farm.
- **The page**: a 📜 button in the top bar lists the chronicle a day at a time, the latest day first, your
  own nudges in italics (`ui.js showChronicle`); the ⓘ panel says what it is.
- **Saves from before**: `inputs` becomes `nudges`, the five shared streams are dropped (the new ones start
  from the seed), and a chronicle starts empty. `SAVE_V` is unchanged.
- **Tests** (`test-sim.mjs` § foundations, 7 rows, each negative-tested through `negtest.sh`): a settler's
  draws untouched by others', keyed draws, the streams a game makes, the bus's readers, the chronicle in
  play, nudges replayed from a save and from a restored game nudged again, old saves and bad ones refused.
  The scrum row "held on at least 8 of 10 mornings, seed 5" was restated as an average over seeds 1-3 (at
  least 6): one seed's count is chaotic, 3-10 of 10 over seeds 1-16 on both builds (means 7.5 before and
  7.25 after), and seed 5 had passed on luck.
- **Measured against 83186d5** (the build before): `run.mjs` 30/30 (median 16.7 days, range 8.2-28.8,
  against 14.8 and 10.7-26.9); on held-out seeds 31-60 both 29/30 with a median of 15.8 (seed 37 fails on
  both: harden log), so the seeds 1-30 gap is chaos. Soaks to day 70, seeds 1-12: all GREEN on both; the
  store reached 0 meals on 4 of 12 seeds (1, 5, 11, 12) against 2 of 12 (11, 12) before, each such game with
  170-190 failed meals, the same shape on both builds. Phase 1 days 12.8-28.7 against 11.8-26.9. Building it
  found an old failure storm on 83186d5's seed 11 (13,714 failures of a settler with no task): harden log.

### Deciding: the utility AI (2026-12-11; step E2 of the course correction)

The second step of ADR 0002: the design's § 6 for personal needs. `src/utility.js` is new; `brain.js needOf`,
the soft mealtime and bedtime interrupts and the old order in `think()` (needs by a fixed list, then the
scrum, the plan, the leader's work) are gone. Nothing of zmhstudio changed.

**The CD's four answers (2026-12-11),** each the recommended option:
1. **Curves: the design's default, a lesson moving its knee.** One shape for every need (`CURVE`: about 0 from
   100 to 70, gradual to 30, steep to 10, overriding below), read through the need's **line**: the lesson's
   number where a lesson covers the need (`lineOf`: hunger `skipMeal`, thirst `thirst`, energy `overwork`,
   cleanliness `hygiene`), a fixed number where none does (bladder `peeAt`, bowel `pooAt`, mood and health
   `TUNE.u.restMood/restHealth`). `urgency(v, c)` lays the meter from c to 100 over the curve's 10 to 100 and
   0 to c over 0 to 10, so the curve keeps its shape and turns overriding exactly at the line; with c at 10
   it is the design's curve unchanged. A learned lesson moves the line, so the whole curve moves with it.
2. **Critical: below the lesson's line.** `criticalNeeds` lists the needs past their line (hunger, thirst
   with water to be had, energy, bladder, bowel) and **the bedtime past the "Bed at a sane hour" lesson's
   hour** (or before 04:30), that lesson's line. Only these interrupt work (`checkInterrupts`, every 5 game
   minutes), and which of them goes first is scored among them. Cleanliness, mood and health are never
   critical (they never end in a collapse); **since E4a** a wash or a rest under way gives way to a need that is
   (`YIELDS`; the other needs' own tasks still run on). A bedtime does not cut an exploring trip short, nor a task the
   CD pinned (as before); a Later holds a need back unless a meter is past its line.
3. **Work is a scored option.** "Their job" is one more option at a flat duty (`TUNE.u.duty`, 0.15); when
   it is picked, `jobTask` does what `think()` used to after the needs: the morning scrum, a paused task
   resumed, an order of the CD's, or the leader's `nextWork` (three tries). Idling scores 0.02. The CD's Do
   now and pinned orders stay overrides (nudges). **Since E3b** every job on the board is an option of its
   own (§ The job board); the flat duty is left only as the floor of what the plan holds ahead of the board.
4. **The schedule modifies, it does not force.** Eating at the fire scores x3 at a mealtime and x1.3 while
   another settler eats there; sleep x4 past bedtime, rising from x1 over the hour before it, and x0.25 by
   day (a nap only when worn out: a critical need's schedule is never under `critFloor`, 0.25); washing
   only by day (x0 otherwise, as the old rule had it). A well-fed settler may skip a meal.

**The score** (`scoreOptions`): for each action `advertise` offers (pee, poo, sleep or a nap, eat from what
they carry, a packed lunch, the store at the fire or a bush, drink at the cask or the pond, wash in a shower
or the sea, rest by the nearer fire), the sum over the needs it fills of urgency x gain, where a gain counts
in quarter-meters (`gainUnit` 25 points is a full answer, at most 1); x confidence x traits (both 1 until E4
and E5) x the schedule; less the walk (`travel` 0.03 a game hour of walking, at `nav.js WALK`); less risk (0
until E4); plus noise (+/- 0.02 from the settler's own `decide/<sid>` stream). A critical need's own action
counts its urgency as at least 1 and its gain as 1 (a bedtime's sleep, whatever the energy meter reads).
**The pick** (`pickOrder`): a draw weighted by score among the top three within 80% of the best, from the
same stream; the rest follow by score, in case the pick's task cannot be made (no bush in reach, the cask
dry). Over two days of seed 8, 39 of 197 decisions took an option other than the best.

**Where the needs now act** (no Later, no lesson, the job at 0.15, beside the water or the fire): thirst
from about 55% (72% learned; the old rule drank at 58%); hunger about 55% off a mealtime and 70% at one
(learned 75% and 84%; the old rule ate at a mealtime under 80%); a wash about 56% (64% learned; the old 42%
and 62%); a rest under about 43% mood (the old 32%); a pee about 69% bladder, so the bladder and bowel were
slowed by a third to keep the CD's **two pees and one poo a day** (`TUNE.bladderAwake` 6.2 to 4.1, its
sleep rate 1.6 to 1.05, `bowelAwake` 3.3 to 2.0, 1.2 to 0.72). These are where the curve and the numbers
put them, not targets: a walk, a mealtime or the noise moves each.

**Refusals** (`learnedNeed`): a learned need past its line (a meter's, or the bedtime's), judged with no
Later (a refusal is judged on the need itself), or, without `urgentOnly`, eating or washing once learned
whenever its action now outscores the job (no noise). Do now and Later refuse on these as before.

**The settler panel** shows **Thinking**: the last decision's time and its top five options, the one taken
marked, each with its score, each need's urgency x gain, the schedule's multiplier and the walk's cost
(`s.mind`, kept in the save). The ⓘ panel says how a settler chooses.

**Two tool fixes the soaks asked for.** With the camp fed, the paths stay on, and path hours after phase 1
went from 225 to 1,197 on seed 1. The old "a paused task claims no tool" failures came with them: build/chop
and build/till "tool held" 4 and 9 times on seed 1 before, 96 and 59 now. Two causes, both fixed:
`pathWork` planned a job whatever its tool (`pathJobs` skips a tool someone *holds*, not one another
settler's task will need: it now takes the first job whose tool is `toolFree`), and a paused task resumed
whatever had become of its tool (`jobTask`: it now **gives way**, dropped with a `giveway` message on the
bus, if a tool a later step needs is held by another settler or out with one; its site, tree or log keeps
what was done). Failures on seeds 1/2/3 by day 70: 262 / 118 / 115 before E2 (2.56 / 1.12 / 1.12% of tasks
started), 85 / 41 / 78 after (1.02 / 0.48 / 0.93%), with 25 / 18 / 31 give-ways.

**Tests** (`test-sim.mjs` § utility, 10 rows, and § paths, 2 rows; each negative-tested through
`negtest.sh`): the curve is the design's with the line at 10 and keeps its shape moved; a hungry settler
works on above the line and stops under it, and earlier once learned; the bedtime is sleep's line; the job
wins with every need met and a drink beats it thirsty by the cask, the panel's five with what made them;
the schedule's three effects; the walk's cost; Later in and out of the decision; the same seed decides the
same and the pick is live and near the best; the path tool and the give-way. Rows rewritten: the nap row
asks `criticalNeeds` in place of `needOf`; the whole-game row for loads set down makes one hauler a day
thirsty past every line (only a critical need interrupts now, and none caught a hauler in 30 days).

**Assumed, not decided** (the CD's to overrule; all in `TUNE.u` but the shapes):
| What | Value |
|---|---|
| The job's duty, idling's score | 0.15, 0.02 |
| A full answer to a need | 25 points (`gainUnit`) |
| The walk | 0.03 off a score a game hour of walking |
| Mealtime, company at the fire | x3, x1.3 |
| Sleep past bedtime, the hour before, by day | x4, x1 rising to x4, x0.25 |
| The least a critical need's schedule can be | 0.25 |
| Washing at night | never (x0) |
| Noise, the pick | +/- 0.02; the top 3 within 80% of the best |
| Mood's and health's lines (never critical) | 32, 35 |
| What each action advertises | a meal 36, a bush's berries 20, rest mood 8 and health 4, a sea wash to 70% and mood 3, a shower to 100% and mood 6, a night's sleep to the place's cap and health 10 |
| Bladder and bowel rates | slowed a third (above) |
| A paused task whose tool is taken | gives way |

**Measured against 845584c** (the E1 build; `run.mjs`, and the soaks to day 70): see § Measured below.

### The leader's projects (2026-12-11; step E3a of the course correction)

The first half of ADR 0002's step E3 (the colony brain, the design's § 7). `src/colony.js` is new; the nine
hard-coded offers in `brain.js` (`offerExplore`, `offerSteps`, `offerPier`, `offerBuckets`, `offerPondCamp`,
`offerShowers`, `offerCabin`, `offerPaths`, `offerStallBuckets`) and the scrum's placing and ranking of the
guidebook's idea (`placeIdea`, `rankIdea`, the leader's own vote) are gone. Nothing of zmhstudio changed.

**The CD's four answers (2026-12-11),** each the recommended option:
1. **Split E3, projects first.** E3a (this): the leader's statistics, a projects table in place of the offers,
   the board after phase 1 ranked by need, and the shore cabins (item 9a W3b-3) built as the first project the
   wet nights raise. E3b (next): the job board scored in each settler's utility in place of `nextWork`'s role
   ladders and the two-at-a-time sites.
2. **Priority in one currency: settler-hours lost a week** that a project would win back. Proposed past a
   threshold (`TUNE.c.propose`, 4 h a week, assumed); the board sorted by it; a begun build passed by a higher
   one pauses and is resumed later.
3. **The board shows each project's score and the statistic behind it, and the CD's drag pins it** there
   until unpinned (📌 on the row).
4. **Phase 1's builds keep their fixed order** (the leader's starting list); the ranking takes over after.

**The statistics** (`colony.js`, kept in `sim.colony.days`, a record a game day, the last 8 kept; read as the
completed days of the last 7, scaled to a week):
- `walk`: hours walked between two named places (`placeAt`: the camp within `campR` 30 m of its fire, the pond
  within its edge + `poiR` 30 m, a fruit patch within `poiR`), from each leg a settler walks (`noteLeg`, called
  by `sim.js` at the end of a walk); one route either way.
- `climb`: hours walked between the foot of the scarp and the land above it (`sideOf`, a quarter of the drop
  from either end); `home`: a walk home to the camp to sleep from by the pond; `sleep.shore`/`sleep.pond`:
  rest a night fell short of its place's ideal (W3b-2's `lost`); `wet`: nights under a lean-to rained on for
  `wetNightH` or more (as a complaint counts them), named in the shore cabins' reason; `fish`: hours fishing
  from the shore; `wash`: hours washing; `short`: trips cut short for want of buckets (`noteShort`).
- Two **measures** of the island (`colony.measure`): how much of a climb the steps would save (`stepsSave`,
  the flight's own time against the way round from its foot to its top, 55-74% on seeds 1-6) and the walk to
  the pond (`pondWalk`, 3.5-3.9 h). Measured the first time they are asked for and **kept in the save**: the
  walking map changes as paths and buildings go up, and a value measured again after a load made a restored
  game play differently (every soak seed RED until it was saved).

**The projects** (`PROJECTS`; each `can` say when it is possible, `score` its hours a week and why):
| Project | Possible when | Hours a week |
|---|---|---|
| explore | the sledgehammer has come | 6 (the leader's own) |
| steps | the pond has been seen, a flight fits | 4 (own) + climbing a week x the share saved |
| pier | the sledgehammer and the bench | fishing from the shore x (1 - 1/the pier's catch) |
| buckets | the pond known, the bench and the planer | 5 (own) |
| pondcamp | the first pair of buckets made | 4 (own) + 2 x the walks home from by the pond |
| showers | the pond fire | washing x `showerSave` (0.5) |
| pondcabin, 2, 3 | the pond fire, each after the one before | sleep lost by the pond since the last was built + 2 a wish |
| shorecabins | phase 1, the cabins' places found | sleep lost at the shore since the last was built |
| path-x (4) | the tiller | the walking on its route x (1 - `PATH.cost`) |
The steps and the pond camp start from the leader's own idea (`stepsOwn`, `pondCampOwn`), because the
measured part is small until they exist: crossings of the scarp were 0-2 a week before the steps (the pond is
at the scarp's **foot**, where the falls drop into it, so the steps do not shorten the camp-to-pond walk; they
only help the climbs onto the plateau), and nobody walks home from the pond before there is a camp there.

**The review** (`review`, once a day after phase 1: at the morning scrum if one is held, else at `reviewAt`
11:00): every project scored (`colony.scores`), each possible one at or past 4 h proposed once (`propose`: on
the board, the leader's line with the hours and the reason, an event in the chronicle; `colony.proposed`
latches it, so one the CD takes off stays off, and one the CD put up and took down is not proposed again),
then the board ranked (`rankBoard`): the projects sorted by hours in the places projects hold, anything else
(phase 1's builds, the food goals, a goal the CD added) left where it is, a tie keeping its order, a pinned
goal kept at its place. **Buckets** stay a once-made project with a follow-up: another pair is asked for
(`moreBuckets`) when the trips cut short for want of them reach 4 h a week, and the stalls' own pair once the
stalls are built (`colonyTick`).

**The board** (`ui.js`): each project's row reads "7.5 h a week: 20 h fishing from the shore, where the fish
are smaller" (`projectLine`); a goal the CD drags is pinned (`colony.pins`) and shows 📌, which unpins it.

**The shore cabins** (W3b-3, `structures.js shorecabin`, `sim.js shoreCabinsOf`): two cabins at the shore,
one site at a time (`ensureSites`), proposed by the review on the shore's sleep lost; the scrum still hears the
complaints and asks the architect to design them (§ The morning scrum, which no longer places or ranks them:
its votes only show on the board's text, "2 complaints at the scrum · designed by Ines, windows and a ridge
vent"). Slept in since W3c (§ Sleeping in the shore cabins).

**Two fixes the soaks asked for.**
- The measures above, kept in the save.
- **Delivery to the site that can use it** (`brain.js deliverable`): a carrier takes what the stack has first to
  the first site, in board order, whose **next** missing part it is, and only then to the first that wants it
  at all. Before, a pond cabin ranked above the showers took the planks it would not use until its hundred logs
  were up, and the showers sat a plank short of done (98-99%) for 8 days or more on three of six seeds.

**Measured** (soaks to day 70, seeds 1-6, against 406f1b1, the E2 build; all GREEN on both):
- **The board.** Proposed on every seed: the pier and the shore cabins by day 21 (7.6-16.6 h a week), the
  steps, buckets and exploring with them, then the pond camp, the showers (22-34 h), the pond cabin (20-49 h)
  and the path to the pond (5-36 h). On E2 the shore cabins were never begun (0% on every seed) and two or three
  more paths sat on most boards unbuilt.
- **By day 70**: the showers built on all six (all six on E2 too); the first shore cabin 98-99% on four seeds,
  29-41% on two (none on E2); the pond cabin 22-44% (97-100% on five of six on E2); the path to the pond
  26-57% (16-47%). The cabins wait on **planks** for their beds: planks made by day 70 are 45-63 on this build
  and 27-54 on E2's, about half a plank a day, and a cabin takes 32. The same wait held the pond cabin at
  97% on E2's seed 1.
- **Failed tasks** 36-110 a game (E2 24-85), mostly `deliver/pick` (two carriers planned from the same last
  pieces) and `eat/eat`, as on E2. The food store under 10 meals 0-2 hours; the lowest hunger 0-26 (1-33);
  the lowest thirst 18-29 (20-33).
- `run.mjs` (phase 1, where only the delivery rule acts): seeds 1-30 30/30, median day 10.3 (7.6-18.7), 0
  collapses (E2 11.4, 6.5-16.8); held out 31-60 30/30, 11.0 (7.3-16.5), 0 (E2 11.3, 6.9-14.9).

**Tests** (`test-sim.mjs` § colony, 16 rows; 20 breaks of the statistics, the review, the ranking, pins, the
latch, the delivery rule and the saves through `negtest.sh`, every one red): the places; the
statistics and a week of them; the records kept; when each project is possible; the threshold; proposed once;
a shore cabin's hours and its reason; the ranking; a pin and an unpin; a begun build passed and still worked; what the stack has delivered first to
the site whose next part it is; when the review runs; the board's line; the saves (round trip with the
measures kept, 10 refusals, an old save). Rows rewritten in § steps, pier, explore, paths, buckets, pondcamp,
showers, cabin, cabins and scrum: each project now goes on the board through the review or `propose` (and
`ahead()` where a row needs it to be the next build). One break stayed green at first, the count of wet
nights, which only the reason read; a row now reads it, and the count follows the complaint rule
(`wetNightH`), not any rain at all.

**Saves from before E3a** (`oldColony`): the projects on the board, or offered and taken off by the CD (the
old `*Offered` flags), count as proposed, so none is proposed again; the statistics start empty.

**Assumed, not decided** (all in `TUNE.c`):
| What | Value |
|---|---|
| Proposed at | 4 h a week |
| A week | the completed days of the last 7, scaled to 7 (a single day is noisy) |
| The leader's own reasons | explore 6, buckets 5, steps 4, the pond camp 4 h a week |
| A wish for a pond cabin | 2 h |
| What showers save of washing time | half |
| A trip cut short for want of buckets | 1.5 h |
| Places | the camp 30 m from its fire, a patch 30 m, the pond its edge + 30 m |
| The review | the scrum, else 11:00, after phase 1 only |

**Known limits** (until E3b or W3c; W3c answered the first two: § Sleeping in the shore cabins): nobody sleeps in the shore cabins; walkers pass through them, and a path
may be laid across one; the scrum's votes no longer move the board (the shore's sleep lost does); sites still
open two at a time, so a passed build waits (E3b opens them all); one completed day is scaled to a week, so the first week's
scores are noisy; planks are slow enough that a cabin's beds wait weeks.

### The job board (2026-12-11; step E3b of the course correction)
`nextWork`'s role ladders are gone. Every open job is an option of its own in the settler's utility decision
(`utility.js`), beside eating, sleeping and the rest, and a settler takes one of the best few. The board is
`brain.js` § the job board: `jobBoard(sim, s)` lists the jobs open to s now as `{ key, kind, h, label, goal,
opts, why }`, each a task `makeTask` can make; `think` scores them with `scoreOptions(..., { jobs })`.

**The CD's four answers (2026-12-11), all the recommended option:**
1. **A job's score is the design's product**: need x fit x how well their own needs are met (`jobOption`).
   The need is the job's hours a week squashed, `h / (h + TUNE.j.half)`, so a 40 h project is x2.8 a 4 h one,
   not x10. Fit runs 0.7-1.3 from one attribute a kind of job (`JOB_ATTR`: STR to chop, gather, carry, tidy and
   fill the still; INT for planks and building; DEX for rope, buckets and tool upkeep; WIS for food and
   looking over the island; CHA to cheer someone up), `1 + 0.05 a point over 13`.
2. **Roles are a soft bonus**: anyone may take any job, and a role's own kind of work scores x1.3
   (`JOB_ROLES`). The leader keeps cooking and the scrum, and the hunter keeps scouting, as recurring jobs.
3. **What the CD sees**: the goals board lists each goal's open jobs (`openJobs`, as the settlers last saw
   them) and who is on it (a task whose goal or site is the goal's). The settler panel's Thinking shows the
   jobs among its top five, each with its hours, need, fit, role and needs met (`s.mind.top[i].job`).
4. **Planks are a job** at the waiting project's hours (`materialHours`). Rates stay unchanged: measured
   below, to be tuned in a harden pass if still slow.

**How a job gets its hours** (`goalHours`, `materialHours`, `foodHours`):
- A project: its own hours a week from the leader's review (§ The leader's projects), at least 1 h.
- Phase 1's builds, and any other goal that is not a project, in the board's order: 24 h for the first
  unfinished, x0.85 for each after it (so phase 1 keeps its order).
- A pinned goal (the CD's drag): at least the camp's first build (24 h), and x1.1 the most needed goal under
  it, so a pin means "this, now" (assumed, not decided).
- A build job is its goal's hours, x0.6 for each settler already building that site. Carrying is the goal's
  hours of the site `deliverable` picks.
- Materials (chop, gather, planks, rope): the hours of the most needed site, in the shortfall's tier, that the
  stack, the piles and the loads being carried will not cover. Stone splits down only (a block into slabs,
  never slabs into a block: seed 52's food store sat at 2% for want of that). Logs for planks take the planks'
  hours. With no build short of wood, chopping keeps the stack at its buffer at 3 h.
- Food (checktraps, trap x0.97, fish x0.94, forage x0.91): `40 x (1 - store / target)` within 2-40 h. The
  first curve (1.2 at the top, 4 h over target) sent the builders out foraging off their role at three
  quarters and seed 42 never got its food back (day 20, 1 meal in store, three builds unstarted). With 2 h
  at the target it finished.
- Chores at flat hours: water 40, cooking 30 at a mealtime (one cook at a time), maintaining tools 10,
  exploring for water 30, cheering 8, the stalls' buckets 8, drying 6, tidying 5, the lookout 3.

**What else changed with it:**
- `ensureSites` opens a site for every open build goal (no longer two at a time), so a passed build keeps its
  site and the board decides what is worked.
- `planTask` keeps what comes ahead of the board: the scrum, a paused task resumed (with the give-way rule),
  and the CD's orders. While the plan holds one, it is one option at the best job's score.
- The stalls' own pair of buckets: once the stalls are built and want them, the buckets project scores the
  washing they would save (`colony.js`), not the leader's flat 5 h. At 5 h two of six soaks never made the pair.
- **The walking map** (`nav.js`, a bug older than E3b): a settler standing on a scrap of ground cut off
  from the island's main region (1-18 cells on the seeds checked, against about 23,000) was routed inside the
  scrap, so every walk ended where it began. On seed 37 Ada waded out of the pond onto a 2-cell scrap and
  collapsed 17 times in 28 days. `findPath` now routes from any region under `SCRAP_CELLS` (64) as if from
  the main one.

**Measured** against 978d7de (E3a), both on 2026-12-11:
| Set | E3b: finished, median day (range), collapses | 978d7de |
|---|---|---|
| seeds 1-30 | 30/30, 9.9 (8.3-12.5), 0 | 30/30, 10.3 (7.6-18.7), 0 |
| seeds 31-60 (held out) | 30/30, 10.0 (7.8-15.0), 0 | 30/30, 11.0 (7.3-16.5), 0 |
| seeds 1-30, bad player | 30/30, 10.4 (8.5-19.4), 2 | 30/30, 11.9 (7.0-17.9), 6 |
| seeds 31-60, bad player | 30/30, 10.9 (8.0-22.5), 2 | 30/30, 12.3 (7.8-24.5), 4 |

Soaks to day 70 (`soak.mjs`, seeds 1-6, all GREEN on both): phase 1 on days 8.4-12.5 (10.0-18.7); failed
tasks 60-93 a game (36-110), nearly all `deliver/pick` as before; the store never under 10 meals (0-2 hours
before); the lowest hunger 1-25 (0-26), the lowest thirst 7-34 (18-29). Seed 2's 1 is Gus, a newcomer, who
went to bed at 29% hunger and woke at 3% (sleep scores far over a meal at that hour; the same shape gave E3a's
0 on seed 4). The projects got further on some seeds and less far on others: the shower stalls' buckets made on
all six, but seed 3's took days 20-50, waiting for a 4 ft large log to rip the planks from while eight
settlers chopped about 250 hours in ten days and filled the stack with small logs.

**Tests** (`test-sim.mjs` § jobs, 9 rows; 14 breaks through `negtest.sh`, every one red on its own row): fit
from the attribute within 0.7-1.3; the same jobs for every role and x1.3 for a role's own; need x fit x role x
needs met, and the squashed need; the goals' hours (projects, phase 1's order, pins over what is under them);
crowding; planks at the project's hours; the stalls' buckets worth the washing they save; the goals board's open jobs. Rows rewritten: § utility (a job off
the board wins, its parts shown), § rope (the save from before rope gets 9 days, since the drying rack, last,
is done about day 8), § explore (a scout may be anyone, the hunter most; each patch reported once, the
leader's own find included), § paths (the path pinned, nobody having walked to the raspberries yet; under
70% the architect goes for food, not only foraging), § water (the still is work for the hunter too),
§ showers (`ahead()` pins; at a mealtime the leader cooks while the others work for the stalls; between meals
the leader may carry like anyone) and § colony (an old save counts what was on its board as proposed, which
the day before it moves). `nextWork` stays as a helper the suites call: the best job by score, no noise.

**Assumed, not decided** (all in `TUNE.j`):
| What | Value |
|---|---|
| A job's weight in the decision | 0.2 x need x fit x role x met |
| The need's half point | 10 h a week |
| Fit | 1 + 0.05 a point over 13, within 0.7-1.3 |
| A role's own work | x1.3 |
| Needs met | 1 - 0.5 x the worst urgency |
| Phase 1's builds | 24 h, x0.85 each down the board |
| A pin | at least 24 h, and x1.1 the most needed under it |
| A project's floor | 1 h |
| Each settler already on a build | x0.6 |
| Food | 40 x (1 - store / target), 2-40 h |
| Chores | water 40, cooking 30, exploring for water 30, tools 10, cheer 8, the stalls' buckets 8, drying 6, tidying 5, the lookout 3, chopping for the buffer 3 |
| A scrap of the walking map | under 64 cells |

**Known limits** (for a harden pass, or W3c): planks are still slow, and nothing on the board says that a
large log is what the planks wait for; idle hours go to chopping and foraging, so the small-log stack grows to
600-800 of each length by day 70 (as on E3a) and food runs over its target (73-165 meals); sleep can outscore a
meal for a hungry settler at bedtime. (The shore cabins are slept in since W3c, below.)

### Sleeping in the shore cabins (2026-12-11; item 9a, step W3c)
The shore cabins (built since E3a) are slept in. **The CD's four answers (2026-12-11)**, each the recommended
option: (1) **who moves in: most sleep lost**: each bed becomes its sleeper's own, given to whoever lost the most
rest under the lean-tos over the last week, re-sorted when a second cabin is finished; (2) **windows: the
sleepers' comfort**: at bedtime, and whenever a sleeper wakes past their tolerance, the one awake sets the
windows to whatever the comfort model says sleeps better for those in the cabin (open on hot nights, shut on
cold ones, shut on the windward side when rain blows in); (3) **every shore cabin is the ventcabin**, windows
and a ridge vent from the start; (4) **a new move in zmh-anim, plugin first**: a short "prop the shutter" move.
- **Upstream first** (zmhstudio 765628a, moves v15, and dc03cd4; vendored unchanged): zmh-anim's
  `shutter-open` and `shutter-shut` (12 s: turn to the window, up onto the bed under it, kneel against the
  wall, only the arm through the window, the palm on the shutter as it swings, back down; `SHUTTER`,
  `windowOf(W)` for `{ h, side, out, sill }`, fitting settlers 0.96-1.06 tall in the ventcabin, measured on 80
  cabins); zmh-materials' `shutterParts`/`shutterMesh` (one shutter about its hinge) and `structureOptions(kind)`
  (the bundle cannot import the kit's `STRUCTURES`, a name the game has too).
- **The cabins** (`structures.js`): `VENT = postCabinPlan(structureOptions('ventcabin'))`; the cabin builder takes
  a plan (the pond's `CABIN` or `VENT`), its jambs, vent posts and ridge logs as logs, and each shutter a part
  `{ shutter: window index }` after the thatch, costed as what it is made of (`VENT_SHUTTER`: 4 planks and 3
  small logs). `VENT_WIN_BED`: the bed under each window. The pond cabins are unchanged.
- **Windows in the world** (`sim.js ventWindows`, `lay.shoreCabins[k].windows`, derived): where a settler stands
  in the aisle beside each window, facing the back of the cabin as for bed-in, the window's side for the move,
  the bed under it, the move's `W` in metres (bed top, wall and sill over the aisle floor; scaled by the
  settler's height when played) and the hinge. `sim.windows[k]` (saved) is each window open (1) or shut (0); a
  new cabin's are open, as the plan's shutters are propped.
- **Beds** (`sim.js assignShoreBeds`, `shoreBedOf`): shore beds are numbered from `SHORE_BED0` (100) so a pond bed
  keeps its number in every save. When a shore cabin is finished, every shore cabin's beds are given again, most
  sleep lost first (`colony.js sleepLostBy`: each night's loss under the lean-tos recorded by sleeper in the
  day's `by`, the last 7 days and today), only to settlers the bed is made for (`BED.fit`); a chronicle line
  names them. `sim.shoreBeds` (saved): bed number to settler id. `freeBed` stays the pond cabins' first come.
- **The sleep** (`brain.js sleepSpot`, `makeTask` 'sleep'): at the shore camp an owner sleeps in their own bed
  (slot `shorecabin`): go to the bed's stand, a `windows` step, bed-in, sleep (with `each: 'sleepEach'`),
  bed-out. The `windows` step (`sim.js windowSteps`) asks `comfort.js bestWindows` for the cabin's sleepers (those
  in its beds and the one getting in) and splices in, for each window to change, nearest first, a walk to its
  stand and `shutter-open`/`-shut` whose end sets it (`FX.setWindow`), then a walk back. A window whose move is
  not made for the settler is set by hand (a half-minute work step; never seen on the island).
- **Asleep** (`FX.sleepEach`, once a weather step): a sleeper past their tolerance (or rained on) whose cabin
  would sleep better by `TUNE.windowGain` (0.5 degrees summed) gets up (bed-out, as anything that takes them out
  of bed), sees to the windows and gets back in, the same night slept on; at most once in `TUNE.windowGap` (2 h)
  of their night, and not while someone else is at that cabin's windows. A chronicle line says so.
- **Comfort** (`comfort.js`): a shore bed is judged as the ventcabin's room with only its open windows open
  (`feltShore`, cached by sleepers and mask; the eaves and ridge vent always open); rain comes in through an open
  window onto the bed under it (`windowRain`: zmh-weather's `rainInside` through the gap under the propped
  shutter, facing the window's way out on the island). `bestWindows` tries the 16 masks for the summed degrees
  past each sleeper's tolerance plus the rain as degrees; the windows as they are win a tie. A night in a shore
  bed records no lean-to loss; its complaints are `at: 'shore'` ("in the cabins at the shore").
- **Walls and paths**: shore cabins are walked into by the door and round the corners like the pond's
  (`cabinsBuilt` lists both, with `shore` and each cabin's first bed number); a path is never laid within any
  cabin's place, built or not (`paths.js`: the places are the island's, so one could otherwise go up on a path).
- **Drawn** (`render.js`): each shutter at its window's state (`shutterMesh` at 12 steps of its swing; the site
  frame is a mirror of the world's, so a shutter on the site's side sg uses the mesh made for side -sg), and one
  being swung at the angle the move's item gives (`swungShutters`, per frame); the rig holds a window move's root
  at the aisle, as the bed's (`rig.js passRig`).
- **Measured** (a year of nights, seed 1, all four beds slept in): every window open on 995 of 1,095 hours (a hot
  island); rain blows in on the windward side only, and the best shuts those windows on 100 of 106 rained-on hours;
  shutting is never cooler for the heat nor colder for the cold. Seed 1 played: the first shore cabin on day 41,
  its beds to the four who lost the most, 11 shutters moved by day 70, twice by a sleeper up in the night.
- **Tests**: `test-sim.mjs` section `shorecabins` (13 rows: the ventcabin and its costed shutters; every window on
  80 cabins worked from the aisle with the move made for it, doctored windows caught; beds by sleep lost, refused
  to a non-sleeper and to one no bed fits, given again on the second cabin; each night's loss recorded by sleeper;
  an owner's sleep steps; a year of nights; rain on the bed under an open window only; bedtime in the rain played
  through, the shutter drawn swinging and the root held; nothing to do when already best; up in the night once in
  2 h; saves and refusals and an old save; no path within a cabin's place). Ten negative breaks, each caught.
  The explore section's scouts row checked only the first scout's walks home; a walk home to tell the leader
  read as a clash once W3c's timing put one 126 m from a far leg, so it now skips both (as `scoutPlan` does).
- **Assumed, not decided**: shore cabins walked like the pond's and paths kept off every cabin's place (both
  stated to the CD); `windowGain` 0.5 and `windowGap` 2 h; the rain's opening top at the propped shutter's lower
  edge and the bed's width behind it; the scrum's "windows and a ridge vent" in the design line still follows the
  hot-night votes, though every shore cabin now has them.

**Known limits** (for a harden pass; W3d answered the first: § The lean-tos taken down): the lean-tos still stood
and were slept in by anyone without a shore bed; beds are given only when a cabin is finished, so a settler who
starts sleeping at the shore later waits for the next cabin; nobody sees to the windows while the cabin is empty.

### The lean-tos taken down (2026-12-12; item 9a, step W3d)
A lean-to nobody sleeps under any more is taken down and its logs and rope go back to the stack. Colony Sim's own
(`sim.js`, `brain.js`, `colony.js`, `pier.js`, `data.js`, `ui.js`); no plugin changed. **The CD's four answers
(2026-12-12)**: (1) **when: the leader proposes it** (as a project in the E3 way, ranked by what it wins back,
and only once a lean-to sleeps nobody; this replaces 9a's first answer of 2026-12-10, "only once both cabins are
up": the question showed that option and its measured cost, the second cabin finished on 1 seed in 6 by day 107);
(2) **who: anyone, from the job board**, the architect's builder role the usual soft bonus; (3) **where: back to
the log stack**, through a pile beside the lean-to that the tidying carries in, the thatch thrown away; (4) **how
it looks: the build's own moves**, its parts off from the last up.
- **Who sleeps where** (`sim.js leantoPlace`): the settlers with no shore bed fill the lean-tos in `SLEEP_ORDER`,
  in settler order, the big one first, skipping one taken down or coming down (one not yet built keeps its places,
  as before). Before any shore bed is given this is every settler's old place exactly (a test compares the two);
  with the first cabin's four beds given the four without fill the big lean-to and the newcomers' two sleep nobody.
- **Who needs a lean-to** (`sim.js leantoSleepers`): those places, and the newcomers phase 1 built for who are not
  on the roster yet (they join it as the call's boat sets out). The first build counted only the roster, and the
  leader proposed both small lean-tos the day phase 1 ended, with four founders ashore: seed 1 took one down on day
  12 and two newcomers slept on the ground for 35 days.
- **The projects** (`colony.js leantoDown`, goals `leantodown`, `leantodown2`, `leantodown3` with `down: type`):
  after phase 1, a lean-to's score is nothing while anyone needs it, else its logs and rope at what they would cost
  again, `TUNE.c.logH` 0.5 h a log cut and carried and `ropeH` 0.5 h a length (a small lean-to's 11 logs and 2
  lengths 6.5 h, the big one's 20 and 3 11.5 h), won once and counted as a week's like the leader's own reasons;
  past `TUNE.c.propose` (4 h) it goes on the board with "Nobody sleeps under the ... now. We take it down and put
  its logs on the stack." `goalDone` for such a goal: its lean-to's site is `gone`.
- **The job** (`brain.js downable`, `jobBoard` kind `unbuild`, INT, the architect's): each lean-to standing whose
  take-down goal is open on the board, nobody with a place under it and nobody asleep in it, at its goal's hours,
  less for each already on it (as a build). The task (`makeTask` 'unbuild'): the next part to come off a lashing,
  walk to its joint and untie it (zmh-anim's `lash`, as it was tied, 30 min a step); else at the site with the
  hammer, the build's own `build` move (60 min a step); `until: 'unbuildStep'` ends a step at the next lashing.
- **The work** (`FX.unbuildEach`): the hours go into `x.down` ({ prog, hours }: `TUNE.downFrac` 0.4 of the build's,
  at a builder's rates, the architect 1, others 0.6), and `pier.js shownOf` stands the parts less the share done,
  from the last up: thatch, purlins, rafters, the lashings, beams, posts. Each part off goes onto the site's pile
  (`reclaim`: a log as itself, a lashing as its length of rope, the thatch nothing; the pile 1.8 m out past the
  building's outer side, made again if the tidying has taken it all). At the end the site is `gone` (kept, so the
  lean-to's own build goal stays done and is never built again), with a chronicle line and a word from the worker.
- **Gone** (`built`, `sleepPlaces` skip a gone site; `shownOf` is 0): not drawn, not slept in, its places off the
  camp's count. The pile is any loose pile: the job board's `tidy` carries it to the stack.
- **Saved**: `x.down`, `x.gone`, `x.goneT`, `x.pile` on the site; `validateSnap` refuses them on anything but a
  finished lean-to, a gone one with no hours, hours past their end, or no hours to take it down.
- **The board** (`ui.js`): a take-down goal reads "taking down N%", "waits: N sleep under it" or "not started".
- **Measured** (soaks to day 70, against 9e28dce, all GREEN): the first shore cabin finished on seeds 1, 5 and 6, and
  on each both small lean-tos were proposed the next morning's review and taken down within hours (seed 1 on day
  41.6, 1.2 h each at an architect's rate), the big one left with the four still without a bed; seeds 2, 3 and 4
  (no cabin finished) played exactly as before. Phase 1 30/30 on seeds 1-30 (medians 9.3-11 days a set of five).
- **Tests**: `test-sim.mjs` section `leantos` (8 rows: places before and after beds and with one coming down, the
  newcomers counted before they land; the proposal, its hours, and none before phase 1, with only the founders
  ashore or under a lean-to anyone needs; the job and when it is not offered; taken down part by part with every
  log and length of rope onto the pile and the lashings untied with `lash`; then gone and never rebuilt; the pile
  tidied to the stack; saves and refusals; seed 1 played to day 44). Thirteen negative breaks, all caught (one by
  the section throwing rather than by its row). Found by them: the proposal had two guards on one rule (`can` and a
  zero score), so breaking either alone changed nothing; `can` no longer repeats it.
- **The screenshot's lesson**: `G.frames` in `main.js` counts frames only while settler skins are still being
  built, so a Playwright wait on it stalls for good; wait on `G.sim.t` (or the thing itself) instead.
- **Assumed, not decided**: `logH` and `ropeH` 0.5 h; `downFrac` 0.4; the lashing untied in 30 minutes a step and
  the rest in 60; the pile's place; the thatch thrown away; a lean-to anyone might need counted for everyone with
  no shore bed, including those sleeping at the pond that night; a take-down goal the CD adds by hand still waits
  until nobody needs the lean-to.

**Known limits**: the big lean-to waits for the second shore cabin, which stalls at 96-98% on planks on most seeds
(the E3b planks item), so it is seldom taken down by day 70; a newcomer arriving after the lean-tos are down would
sleep on the ground at camp (no arrivals come after the call today); if the CD takes a take-down goal off the board
part way, the lean-to stays part down and nobody sleeps under it.

### Beliefs (2026-12-12; step E4a of the course correction)
The first step of E4 (ADR 0002, decision 3): each of the nine written lessons is now a **belief** a settler holds
with a **confidence** from 0 to 1, in place of a number that only ever moved toward its target. Colony Sim's own
`src/beliefs.js`; no plugin changed. **The CD's four answers (2026-12-12)**, each the recommended option: (1)
**E4a first: the lessons become beliefs**, then E4b (unsafe berries and sickness) and E4c (where water is, beliefs
shared in talk); (2) **confidence moves both ways**, the design's rule; (3) **shown as words, a bar with the
percent, what it makes them do and the last thing that moved it**, with a chronicle line when it crosses into or
out of refusing; (4) **the belief store is Colony Sim's own**, a plugin later only if another game wants it.
- **The belief** (`data.js LESSONS[k].belief`, its words: "late nights spoil the next day", "working on empty gets
  me hurt", ...). `s.beliefs[k] = { c, n, day, why, since }`: the confidence, the tests lived through, the day and
  words of the last, the day it last crossed the line. `lessonParam` (now in `beliefs.js`) is the lesson's `start`
  moved toward its `target` by `c`, so the utility AI's lines (§ Deciding) move with it; `learned` is `c` at least
  `TUNE.b.refuse` (0.5), which is where refusals (`learnedNeed`, Do now, Later) begin.
- **The update** (`evidence`, the design's § 8.1): a test whose outcome bears the belief out moves it by
  `rate x sev x (1 - c)`; a risk taken that cost nothing by `-rate x calm x c` (`calm` 0.15). The rate is INT's
  (`learnRate`: 0.5 at INT 12, 0.04 a point, 0.25-0.7), so one realized harm takes a settler of INT 12 or more from
  nothing to the line, as one lesson learned did. A **delayed** harm (a poor day after a late night, a day a meter
  fell under 50, a sore back from the bare ground, the collapse after a late night) is tied to its cause only on a
  WIS and INT roll (`realizeChance`, the old learning chance, stream `learn/<sid>`), or never; an immediate one (a
  collapse, a hurt at work, a shower taken) always. A calm test teaches nothing to one who never believed it.
- **What tests each** (sim.js): overwork, a collapse from exhaustion or injury and a hurt working under 30% energy
  (against: heavy work under 30% with no hurt that day); lateNight, a bad night or a collapse after a late start
  (delayed; against: a late night slept well) and a day short of sleep; skipMeal, thirst and hygiene, a collapse
  and a day under 50 (delayed; nothing against: a day within the CD's normal range is not a risk taken); farAtDusk,
  a hurt at heavy work after dark (against: such work with no hurt); dullTools, the leader's, a hurt with a tool
  under 65% (against: dull tools in use and nobody hurt); groundSit, an hour on the bare ground before the seats
  (delayed); showerWalk, each shower taken. The risks of a day are noted as they are taken (`risked`) and weighed
  each evening at 21:00 (`calmDay`), unless the same belief was borne out that day (`dayHarm`).
- **What it says**: crossing the line up, the chronicle's "X learned: ..." (or "believes again") with the
  percent and the number, and the first time the lesson's old bubble; crossing it down, "X doubts: ..." in the
  chronicle (a new type, `doubt`) and a line of `DOUBTED`; a move that crosses nothing, a `belief` event in the
  settler's log. The goal moves the lessons made stay: the log seats second the first time anyone learns the bare
  ground; the tool bench first whenever the leader is borne out on dull tools.
- **The panel** (`ui.js`): **Beliefs** in place of Lessons learned, most sure first: the words, "refuses" past the
  line, a bar with the percent and a tick at the line, then what it makes them do and "day N: why". The ⓘ panel's
  settler section says how a belief moves. The colony summary counts the lessons believed.
- **Saved**: `s.beliefs`, `s.dayRisk`, `s.dayHarm`; `validateSnap` refuses a settler with neither beliefs nor the
  old lessons, a confidence outside 0-1 or a belief no lesson has. A save from before has `lessons` and `exp`:
  `restore` makes each lesson a belief as sure as its number was far from start to target (`beliefsFromLessons`)
  and drops both fields.
- **Measured against e22b8b9** (the W3d build): phase 1 30/30 on seeds 1-30 (median 10.0 days, 9.9 before; range
  7.7-17.4, 8.3-12.5 before: seed 1's first lean-to went up two days later, 5.5 against 3.7, a reshuffle, its window
  unbroken), 30/30 on 31-60 (median 10, 10 before; 8.5-16.4, 7.8-15) and 30/30 for the bad player (11 against
  10.4; 8.7-12.3, 8.5-19.4). Lessons believed at phase 1 on seeds 1-30: 251 in all (289 learned before): lateNight
  90 (116), groundSit 88 (107), skipMeal 38 (46), farAtDusk 15 (14), overwork 8 (1), dullTools 7 (3), thirst 3
  (2), hygiene 2 (0); injuries 85 (71). Soaks to day 70, seeds 1-6, all GREEN, no FAIL line: failed tasks 41-112
  (52-115), nearly all deliveries given up as before; the store never under 10 meals; the first shore cabin
  finished on five seeds (three before) and the second on seed 5 (none). The lowest hunger meter 6-25 on five
  seeds (10-30 before) and **0 on seed 1**: at 21:50 on day 59 a gatherer chose a berry bush near as the crow
  flies and four hours' walk round the scarp, found it all but bare, went to bed hungry and collapsed on the
  walk to the pond fire with 41 meals in the store. The utility AI prices every walk as the crow flies (`utility.js
  travelOf`, since E2); left for a harden pass (TODO.md).
- **Found by the soaks and fixed**: a wash (or a rest) under way was never interrupted, even by a critical need
  (`NEED_KINDS`, since E2): on the first build's seed 5 a hunter walked nine hours to wash at the pier end and
  their hunger reached 0 with 105 meals in the store. A wash or a rest now gives way to a meter past its line
  (`YIELDS`), not to a bedtime, and the walk home at dusk does not cut it short (§ Deciding). The first build also
  counted a day within the normal range (a meter's low between 50 and 65) as a meal, a drink or a wash skipped at
  no cost, which wore skipMeal down to 3 lessons on 30 seeds; it was dropped (the CD's scale calls 50-80 normal).
- **Tests**: `test-sim.mjs` section `beliefs` (10 rows: both ways, a doubt said aloud and kept in the chronicle,
  nothing to doubt for one who never believed; the step is the rate times the surprise and a second learning says
  "believes again"; a delayed harm realized about as often as WIS and INT say; the evening weighs the day's risks
  and skips a belief borne out that day; a late night slept well counts against, one slept badly does not; heavy
  work on empty is a risk; an old save's lessons load as beliefs; a wash gives way to a critical hunger and not to a
  bedtime, a sleep to neither; seed 1 to day 40 learns and doubts); the `minds`, `utility` and `review` rows that
  set a lesson now set a confidence, the water and showers rows count a belief's tests where they counted mistakes,
  the bad-save row refuses three broken beliefs, the pier's wash row holds thirst and the bowel too (it wrote
  `bowels`, and a wash now gives way to them), and the seed 1 lean-to row plays until both small lean-tos are down
  (the shower stalls, 55 h a week, came first this time). Sixteen negative breaks through `negtest.sh`, all caught;
  the late night slept well only once its own row was added (the whole-game row did not see it).
- **Assumed, not decided** (all in `TUNE.b`): the rate 0.5 at INT 12 and 0.04 a point; calm 0.15 of a harm's step;
  the line at 0.5; every harm's severity 1; which outcomes count against which belief (above), and that a meter
  within the normal range counts against none; a delayed harm realized at the old lessons' WIS and INT chance;
  everyone starting with no beliefs (the design's starting beliefs by background, some wrong, wait for E4b).

**Known limits**: skipMeal, thirst, hygiene, groundSit and showerWalk have nothing that counts against them, so
they only rise; a settler who sees another hurt learns nothing from it (sharing waits for E4c); the confidence is
shown, not the evidence behind it (only the last test's words).

## Measured (2026-12-06, `node games/colony-sim/tools/run.mjs`)
**Step E2, the utility AI (2026-12-11)**, against 845584c (E1), both measured the same day:
| Set | E2: finished, median day (range), collapses, median lessons | 845584c |
|---|---|---|
| seeds 1-30 | 30/30, 11.4 (6.5-16.8), 0, 11 | 30/30, 16.7 (8.2-28.8), 7, 16 |
| seeds 31-60 (held out) | 30/30, 11.3 (6.9-14.9), 0, 10 | 29/30, 15.8 (9.9-22.3), 57, 16 |
| seeds 31-60, bad player | 30/30, 11.8 (8.5-25.8), 1, 10 | 30/30, 16.7 (10.9-22.5), 17, 16 |
| seeds 1-30, bad player | 30/30, 11.8 (6.8-17.9), 3, 12 | not run |

Soaks to day 70 (`soak.mjs`, seeds 1-6, all GREEN on both): phase 1 on days 10.3-16.8 (12.8-28.7 before);
failed tasks 24-85 a game (115-262), now mostly `deliver/pick` (two deliveries planned from the same last
pieces in the stack; 20-52, 7-23 before) and `eat/eat`; the food store never under 10 meals (439 and 54 hours
on seeds 1 and 5 before); the lowest hunger meter 1-33 (0-9), the lowest thirst meter 20-33 (32-45: the
unlearned drink at about 55% now, and nothing drinks "in passing" under 75%). The camp does more work: on seed
1, chop 1,493 and build 1,197 hours after phase 1 (191 and 225), forage 709 (1,779). Faster and gentler: a
settler looks after a need between jobs as soon as it outscores the job, rather than at fixed lines, so the
finish window (every meter over 50 for two days) holds sooner, and with fewer mistakes they learn fewer lessons.

| Set | Finished | Median day | Range | A struggle (< 30 on a meter) | Median lessons | Collapses |
|---|---|---|---|---|---|---|
| seeds 1-30 (tuned on) | 30/30 | 12.4 | 9.4-23 | 30/30 | 15 | 1 |
| seeds 31-60 (held out) | 30/30 | 13.3 | 9-17 | 30/30 | 15 | 5 |
| seeds 31-60, bad player (`--bad`) | 30/30 | 13.9 | 10-27 | 30/30 | 16 | 23 |
| seeds 1-30, bad player | 30/30 | 14.4 | 10-24 | 30/30 | 16 | 6 |

Limbing (2026-12-06) made the wood slower: the medians rose 0.1-1.8 days against the table below,
and before the `buildable` fix seeds 28 and 44 never finished (a lean-to stuck at 99%; see § Limbing
and carrying). Every oak is limbed before it is felled and every piece of a limb is cut on the
ground, so a gatherer brings back many more sticks than before (seed 44, day 9: 300+ sticks in the
stack). Earlier table (2026-12-05):
| Set | Finished | Median day | Range | A struggle (< 30 on a meter) | Median lessons | Collapses |
|---|---|---|---|---|---|---|
| seeds 1-30 (tuned on) | 30/30 | 12.3 | 8.6-22.3 | 30/30 | 14 | 1 |
| seeds 31-60 (held out) | 30/30 | 12.4 | 9-16 | 30/30 | 14 | 1 |
| seeds 31-60, bad player (`--bad`) | 30/30 | 12.3 | 8.8-17.3 | 30/30 | 15 | 19 |
| seeds 1-30, bad player | 30/30 | 12.6 | 8.3-24 | 30/30 | 15 | 5 |

Against the 2026-11-26 build (12.4 / 12.9 / 12.4 median; 21, 24 and 30 of 30 struggling; 0, 0
and 7 collapses): the medians hold, the slowest run is slower (22.3 and 24 days), every run now
struggles, and the bad player collapses more. The extra struggle is the bare ground (dirt and
soreness until the seats) and the camp's longer wood chain (fell, then buck over several trips). Phase 1
now sleeps eight in three lean-tos. Earlier table (2026-11-26):
| seeds 1-30 | 30/30 | 12.4 | 9-19.7 | 21/30 | 11 |
| seeds 31-60 | 30/30 | 12.9 | 9-16.4 | 24/30 | 11 |
| seeds 31-60, `--bad` | 30/30 | 12.4 | 10-15.3 | 30/30 | 11 |

The bad player orders everyone to keep working at 22:30 and puts off sleep for three nights,
and moves the tool bench to last. It makes runs more miserable (7 collapses and 2 accidents
over 30 runs, a struggle in every run) without slowing them: the median and range barely
move, and earlier tuning runs put it anywhere from a day slower to a day faster. A bad player
hurts the founders more than the schedule. It doesn't stall them. Typical
shape: the camp is built by day 6-9; the rest is the founders learning to keep every meter
above 50 for two days (washing and bedtime are the usual last lessons).

## How to add
- **A job**: a `case` in `makeTask` (`brain.js`) made of `go`/`work` steps; any effect as an
  `FX` entry in `sim.js`; a label in `LABEL`; a pose in `workPose` (`rig.js`) if it needs one;
  then put it on the board in `jobBoard` (`brain.js` § the job board) with its hours a week and goal, its
  attribute in `JOB_ATTR` and the roles it suits in `JOB_ROLES` (since E3b; any flat number in `TUNE.j`).
- **A need or a personal action** (since E2): a row in `utility.js NEEDS` (its lesson or fixed line, and
  whether it is critical) and the meter in the settler's `m`; an action as an entry in `advertise` (the meter
  points it gives and where it is done, mirroring the choice its `makeTask` case makes), a word in
  `optionLabel`, and a schedule in `scheduleOf` if the hour matters. A new number goes in `TUNE.u`.
- **A lesson**: a row in `LESSONS` (param, start, target, fmt) plus lines in `REFUSALS` and
  `LEARNED`; read it with `lessonParam(s, key)` where it matters; call
  `learnEvent(sim, s, key)` where the mistake shows (or map a meter to it in `REVIEW`).
- **A building**: its parts in `structures.js` (logs with `span` / `lie` / `post`, stones, thatch
  last; the cost is counted off them), a row in `BUILDINGS` (`cost: costOf(type)`, hours, f/r slot,
  size, sleeps), a goal in `GOALS` (+ `DEFAULT_GOALS` if it should be on the board). Add it to
  `PHASE1_BUILDS` only if the finish line needs it. A part's angles are in the site frame, which is a
  mirror of the world's: convert a direction with `wyaw` first, then turn (render.js does).
- After any balance change: `node games/colony-sim/tools/run.mjs --seeds 30 --from 31` and
  the `--bad` run; update the table above.

## Calls made while building (the CD's to overrule)
- 30-minute days (the 15 first proposed would have made the waterfall a 10-hour walk).
- Phase 1's finish line excludes bladder and bowel; the drying rack is on the board but not
  required.
- The nightly review and the experience-weighted learning chance (without them the
  48-hour window almost never closed).
- Three mealtimes, packed lunches, eating from the basket.
- Building costs and hours (x1.5 and x1.6 over the first numbers, so the camp is the main arc).
- The hunter scouts inland once two days of food are stored; finding the pond gives a swim and
  a mood lift. The pond is about four hours away, so it is not a regular bath yet.
- Buildings do not block walking. Their walls have door gaps drawn, but the nav grid ignores them.
- The sky (plan colonysimc, 2026-11-26): 15°S 150°W, day 1 = 5 July 2027 (two days after a new moon, so full around day 14-16), local mean solar time, frame +x east / +y up / −z north (the island's own compass), no constellation lines, a night ambient floor so settlers stay readable on a moonless night (tuned SUN_GAIN 1.8, AMB_GAIN 1.4, NIGHT_FLOOR [0.035, 0.042, 0.075] in render.js, against screenshots of the old build), fog coloured from the disc-free sky radiance at the horizon.
- The plants (2026-12-04): two variants per tree kind grown at 10 m (oak, pine) and 7.5 m (palm),
  scaled to each tree; the bush in three states of picking; grass coloured from the terrain, not
  the meadow's KB colours; the wind's base direction (`TRADE_WIND`) and range (the kit's `makeWind` defaults). See § The plants.
- Trodden ground (2026-12-05): the rates (25 crossings to bare, 10% a day back, 85% to soil, grass
  gone above 0.6) are assumed; that the wear follows where the settlers walk is the CD's. Walking
  does not yet prefer worn ground, so tracks do not reinforce themselves into single paths.
- Graphics levels (2026-12-05): every number in § Graphics levels' table, and Medium as the
  default, are assumed; that nothing reads the device and Low has no loose stones are the CD's.
- The materials (2026-12-05): see § The materials; all assumed. Basalt as the island's stone,
  coral sand, palm thatch; both huts the same cabin (seed 1); loose stones only near the camera; logs and stones in the stockpile on the
  storage deck once built.
- Wood, stone, seats and the call (2026-12-05): every size, weight and rate in § Wood, stone, seats
  and the call is assumed; so are the newcomers' names, roles and looks, 24 rations, a 3-hour boat,
  the stick and log minimum lengths, splitting with the pick, an hour a day on the ground as the
  lesson, and the fallen tree's cells costing one more to walk. The CD's: four diameters, 1-8 ft,
  four stone sizes, lean-tos for eight, the learned seats, the boat and play going on.
- Limbing and carrying (2026-12-06): `REACH` 2.0 m, the 60 m search for another tree with low limbs
  before felling, a limb dropping straight down 0.35 m out from the trunk, `SHOULDER_LEN` 1.0 m,
  shoulder logs on the right, the dust's count and length, and every piece of a limb cut free on the
  ground are assumed. The CD's: limbs in reach first, seen falling with dust, cut up where they lie,
  carried home on the shoulder or in the arms, then another tree or fell.
- Speech bubbles last 8 real seconds, one per settler, four at most.
- Horizontal drag rotation was inverted at the CD's request (2026-11-26, mouse and one
  finger); Q / E keep the direction they had (the CD named the drag only).
- The campfire (plan colonysimd, 2026-11-27): zmh-vfx's particle fire with embers, as the library ships it (no parameter changes, no fog); Colony Sim keeps its own hearth and firelight. By day the additive flame reads paler than the old boxes did; the knob is the module's `flames.alpha`.
- Motion (plan colonysime, 2026-11-28): the gait plays in time-lapse up to 4x tempo (feet planted at 1x-4x, a sliding cycle at 8x-16x, frozen when paused); walk or run is chosen from the settler's pace at 1x, never from the on-screen speed; work poses keep real-time tempo (since 2026-12-05 they play at the gait's tempo, `rig.wt`).

## Known limits of the draft
- Graphics: Low's frame rate on the CD's phone is not measured here (software GL only); Low's 1x
  canvas is soft on a 3x screen; the camp is still ~300 draw calls on every level.
- Materials: the far meadow reads as flat, bright turf (the turf map's mean); both huts are the same cabin; buildings still do not block walking.
- Plants: a settler working in the oak wood can be lost under the crowns from the default camera
  (real crowns are wider than the old boxes; no canopy fade yet). Low never draws the full-leaf
  mesh (`minLod` 1); High and Medium in the wood at eye level still draw oaks at full detail.
  Until the worker has grown a kind (about 10 s for all), that kind is its old boxes.
- Settlers walk through buildings and each other.
- No weather, seasons, visible animals (rabbits are a number in a snare) or animals that hurt
  (CS-4).
- Settlers do not duck under a raised limb (they walk through it), and a fallen tree's limbs are only
  slower to walk, never a wall. (Corrected 2026-12-08 by /colony-harden: this line also said phase 2 had
  nothing to build and nobody used the crate's tools, untrue since the pier and the paths.)
- Wood: the stack overflows behind the deck as more pyramids; it is never sorted or tidied.
- Above 4x (10x, 100x, 1000x) the gait and the work play at 4x tempo and stance feet slide (4 strides a real second is the readable limit at 60 fps).
- Left from the final review, as minors: starting a new island does not free the old
  island's GPU buffers (it no longer draws them: see Architecture notes, A new island empties the kit's meshes); the camera's fly-to runs per frame, not per second, so it is faster
  at 120 Hz; a followed settler under forest canopy can be hidden (no canopy fade).
- How this draft was tuned, and every bug the final review found with its root cause:
  `.claude/notes/20261126-colony-sim-a-watched-simulation.md`.
- Saves are kept in this browser only. A save is checked whole (`validateSnap`) and run one
  step on a copy before it is loaded; one that fails is set aside under `colonySim.bad`.
- Removing a goal removes its unfinished sites and returns their materials to storage.
