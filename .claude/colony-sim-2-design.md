<!-- The CD's design document, given 2026-12-10 during Colony Sim item 9a (W3b-3), kept verbatim below this note.
The CD's call the same day: "Lets start moving colony-sim towards this. No need to make a separate colony-sim-2."
So where the document says Colony Sim 2 is a separate project and Colony Sim 1 only an asset workshop, read: Colony Sim itself
moves toward this design, step by step, keeping the game playable. The plan, the CD's answers and what each step
replaces: ADR 0002 (.claude/adr/0002-colony-sim-moves-toward-the-emergent-design.md) and TODO.md § Colony Sim. -->

# Colony Sim 2 - Design Document and Build Prompt

## How to use this document (for Claude Code)

You are starting Colony Sim 2, a new project. Read this whole document first. Then:

1. Inspect the Colony Sim 1 project (in the arcades repo) to learn what assets exist: models, rigs, animations, textures, and the engine/tech stack they target. Do not modify Colony Sim 1. Copy or reference assets only.
2. Propose an implementation plan that follows the milestones below. List any assets that are missing for each milestone.
3. Ask me about anything in "Open questions" that blocks the first milestone before writing code.
4. Build in small, testable steps. Every system should be observable through debug overlays or logs.

Labels used below: "stated:" means the designer said it directly. "assumed:" means a reasonable default that can be changed. "inferred:" means derived from the stated goals.

---

## 1. Vision

Colony Sim 2 is an emergent survival simulation. Four settlers arrive on an island with basic hand tools. They must find food and fresh water, sleep, stay comfortable, socialize, bathe, and build a base (campfire, shelters, and more over time).

The goal is not a scripted game. The goal is to set initial conditions and constraints, then watch the colony unfold, the way Dwarf Fortress or The Sims produce stories nobody wrote. (stated)

Two modes are wanted (stated):
- **Ant farm mode**: pure observation. Set the seed and conditions, press play, watch.
- **Nudge mode**: the player (or later, an automated storyteller like RimWorld's) occasionally intervenes - weather events, an injury, a resource discovery, an order to a settler.

Build ant farm mode first. Design every system so nudges can be injected later through a single event interface.

## 2. Design pillars

1. **Emergence over scripting.** Behavior comes from needs, traits, knowledge, and simple rules interacting. No hand-written story sequences.
2. **Deterministic from a seed.** One master seed drives world generation, settler generation, and all simulation randomness. Same seed + same inputs = same run. This allows replaying an interesting run. (inferred: needed for replay and study)
3. **No LLM in the loop.** Settler intelligence is classic game AI: utility scoring, planning, and lightweight learning. (stated: "doesn't need to be AI")
4. **Readable minds.** At any moment you can inspect a settler and see what they want, what they are doing, why, and what they believe.
5. **Data-driven.** Attributes, traits, needs, actions, recipes, and resources live in data files (JSON or similar), not hard-coded, so constraints can be tuned without code changes.

## 3. Relationship to Colony Sim 1

- stated: Colony Sim 1 is the asset workshop: models, wireframes, bone rigs, animations (swim, cook, chop trees, etc.), appearance improvements.
- stated: Colony Sim 2 is the simulation. Keep the two separate.
- assumed: Colony Sim 2 uses the same engine/stack as Colony Sim 1 so assets load directly. Verify this first.
- Build the simulation so it can run headless (no rendering) at high speed, with the renderer as a separate view layer reading sim state. This lets you fast-forward days, run batch experiments, and test logic without assets.
- Where an animation does not exist yet, use a placeholder (colored capsule + floating action label).

## 4. The world

### 4.1 Island generation (seeded)
- Terrain: beach ring, inland forest, open clearings, at least one river or spring with fresh water, ocean with salt water. (stated: salt water in ocean, fresh water in rivers)
- Resources: trees (wood), berry bushes (some safe, some unsafe), small game (for traps), fish (assumed), stones, fiber/grass (assumed, for rope).
- Resource nodes regrow over time at data-defined rates.
- Constraints file defines which entity types, resource types, and densities are allowed. (stated: constraints on what entities are allowed)

### 4.2 Time and weather
- Day/night cycle. Night is darker and colder.
- Weather: clear, rain, storm (assumed). Rain makes unsheltered sleep poor and lowers comfort. (stated example: "we got rained on, so let's build a shelter")
- Temperature affects warmth need.

### 4.3 Water
- Salt water: usable for bathing/swimming, not for drinking (drinking it should hurt hydration or health).
- Fresh water: found at rivers/springs. Later can be carried in buckets and stored in a basin near camp. (stated)

## 5. The settler model

Each settler is a data record with these parts.

### 5.1 Attributes (D&D-inspired, stated)
Range 1-20, typical 8-14.
- **Strength**: carry capacity, chopping/building speed.
- **Dexterity**: crafting quality, trap success, swimming.
- **Constitution**: need decay rates for energy and comfort, injury resistance. (assumed: added for soreness/fatigue)
- **Intelligence**: learning rate (how fast beliefs update), crafting recipes known.
- **Wisdom**: perception - noticing hazards, danger, safe vs unsafe food, colony-level problems.
- **Charisma**: social need recovery for others, persuasion when proposing projects.

### 5.2 Traits (stated examples plus assumed extras)
Traits are modifiers in data. Each trait can modify need decay, action scores, attributes, or schedule.
- **Afraid of water** (stated): large penalty to swim/bathe-in-ocean actions; stress when near deep water.
- **Loves staying active** (stated): idle time reduces mood; physical work gives a small fun/purpose boost.
- **Nocturnal** (stated): sleep preference shifted to daytime; night work has no penalty.
- **Social butterfly / Loner** (inferred from "social needs replenish faster or slower depending on traits"): changes social need decay and recovery.
- **Night owl who overworks** (assumed): tends to ignore energy until late - good for the "stayed up too late" lesson.
- **Leader** (stated): see section 7.
- **Architect / Builder** (stated): see section 7.

### 5.3 Needs (stated, Sims-like)
Each need is a value 0-100 where 100 = fully satisfied. It decays over time at a base rate, modified by activity, traits, attributes, and environment.

| Need | Decays faster when | Restored by |
|---|---|---|
| Hunger (food) | heavy labor | eating |
| Thirst (hydration) | heat, labor, drinking salt water | drinking fresh water |
| Energy | being awake, labor | sleeping (quality depends on shelter, weather, bed) |
| Comfort / Soreness | repetitive heavy labor (e.g. chopping all day) | rest, sitting by fire, sleeping well, bathing |
| Hygiene | labor, time | bathing/swimming |
| Social | time alone (rate by trait) | talking, eating together, working near others |
| Warmth | night, rain, wind | fire, shelter, clothing (later) |
| Safety (assumed) | night without shelter, danger | shelter, fire, company |

stated: soreness is separate from tiredness. Chopping trees all day makes a settler both tired (energy) and sore (comfort). Soreness should recover slower than energy and be reduced by good sleep and rest.

**Mood** (inferred): a derived value from all needs. Sustained low mood (for example, from low social) leads to a "depressed" state: slower work, lower action scores for chores, more time idle. (stated: "otherwise they might get depressed")

### 5.4 Urgency curves
Each need converts its value into an urgency score through a curve (data-defined). Default shape:
- 100-70: urgency near 0
- 70-30: urgency rises gradually
- 30-10: urgency rises steeply
- below 10: urgency is overriding (critical)

Critical needs can interrupt current actions. Non-critical needs only influence the next decision.

### 5.5 Skills (assumed)
Skills improve with practice: woodcutting, foraging, trapping, building, cooking, swimming. Higher skill = faster, better output, fewer failures. This gives settlers diverging specialties over time.

### 5.6 Knowledge and beliefs (stated: they need basic knowledge and can learn)
Each settler has a belief store. A belief is a fact with a confidence from 0 to 1.

Examples:
- "Red berries are safe to eat" - confidence 0.3
- "Blue berries are safe to eat" - confidence 0.8
- "Fresh water at river location X" - confidence 1.0 once seen
- "Staying awake past midnight is worth it" - confidence 0.6
- "Traps near the stream catch rabbits" - confidence 0.5

Starting knowledge (stated: "setting up some knowledge"):
- All settlers know basic needs and basic actions (eat, drink, sleep, chop, carry, build campfire).
- Each settler gets some starting beliefs based on background. Some beliefs can be wrong.
- Locations are not known until discovered (fog of war per settler, or shared colony map - see open questions).

### 5.7 Memory (assumed)
A short log of recent notable events per settler (ate bad berries, got rained on, slept poorly, had a good talk). Used by the learning system and for the chronicle.

## 6. Individual decision making - utility AI

This is the core loop, inspired by The Sims. (inferred: the bridge between needs and behavior)

### 6.1 Actions advertise
Each available action (eat berries at bush B, drink at river, sleep in shelter, chop tree T, chat with settler S, take job J from the job board) advertises the needs it satisfies and by how much.

### 6.2 Scoring
On each decision (not every frame - for example, when the current action ends or a need goes critical):

```
score(action) =
    sum over needs of [ urgency(need) * expected_gain(action, need) ]
  * belief_confidence(action works / is safe)
  * trait_modifiers(action)
  * schedule_modifier(time of day, trait)
  - travel_cost(distance, terrain, fear of water, etc.)
  - risk_cost(belief of harm)
  + small random noise (seeded)
```

Pick the top score. Use weighted random among the top few (seeded) so settlers are not perfectly robotic.

### 6.3 Worked example: hunger
- Hunger decays a little each tick, faster during heavy labor.
- At hunger 65, urgency is low; chopping wood still scores higher.
- At hunger 35, urgency is high. Options:
  - Red berries, 20 m away, gain 25, safe-confidence 0.3 -> moderate score.
  - Blue berries, 120 m away, gain 20, safe-confidence 0.8 -> higher score despite distance.
  - Check trap set yesterday, 80 m away, gain 40 if caught, belief trap-success 0.5 -> competitive.
  - Set a new trap: no hunger gain now, but planner-type settlers (Wisdom, Leader trait) value future food -> chosen when hunger is not yet urgent.
- At hunger 8 (critical), risky close food wins - desperation makes settlers try unknown berries. This is how discovery happens.

### 6.4 Multi-step actions (GOAP-lite)
Some goals need a chain. Use goal-oriented action planning: work backward from a goal to available actions.

Example: goal = drink water, settler is at camp, has no bucket.
- Option A: walk to river, drink, walk back.
- Option B (if bucket and basin exist): drink from basin.

Example: goal = good sleep, it is raining, no shelter -> no plan possible individually -> this creates pressure that the Leader notices (section 7).

## 7. Colony-level decision making - Leader and Architect

stated: individual utility AI only sees personal needs. Nobody notices colony-wide inefficiency. Add two higher tiers.

### 7.1 Tier 1: Leader (project manager)
The Leader settler periodically reviews colony statistics (for example, once per day at the campfire, or when Wisdom-based perception triggers):
- Total hours spent walking to water
- Average sleep quality and how often people were rained on
- Hunger crises per day
- Time lost to illness from bad food
- Injuries, soreness levels

When a statistic crosses a threshold, the Leader proposes a **project** with a goal.

Stated example: settlers waste hours walking to fresh water -> Leader proposes "fresh water near camp" -> project created.

The Leader's perception is not perfect: higher Wisdom = earlier and more accurate detection. Charisma affects how quickly others accept and prioritize the project.

### 7.2 Tier 2: Architect / Builder
The Architect takes a project goal and breaks it into a concrete plan using recipes and knowledge (hierarchical task network style).

Stated example: "fresh water near camp" ->
1. Craft bucket (needs wood + tool)
2. Build water basin near camp (needs wood/stone)
3. Create recurring daily task: fill basin from river

Stated example: "we got rained on, we need better sleep" ->
1. Choose shelter type based on known recipes and resources (lean-to first)
2. Gather N logs, M fiber/leaves
3. Build at chosen site near campfire

Without an Architect, plans are worse: slower to form, simpler structures, more mistakes. (inferred)

### 7.3 Tier 3: Job board
Plans become **jobs** on a shared job board. Jobs are just more actions in every settler's utility scoring:
- Job score = job priority * settler skill fit * trait modifiers * how satisfied the settler's own needs are
- Hungry or exhausted settlers take care of themselves first. Rested, fed settlers pick up jobs.
- Recurring jobs (daily basin fill) can be assigned to one settler or open to all.

This keeps individuals autonomous while still letting colony goals emerge.

## 8. Learning - "lessons learned" (stated)

### 8.1 Expectation vs outcome
When a settler picks an action, store what they expected (score inputs). When it ends, compare to what actually happened. Update beliefs:

```
new_confidence = old_confidence + learning_rate * (outcome - expected)
learning_rate scales with Intelligence and how surprising/severe the outcome was
```

Example: ate red berries, got sick -> "red berries are safe" drops sharply. Severe outcomes cause big updates.

### 8.2 Delayed consequences (stated: staying up too late)
Some lessons connect an action to a later effect. Approach:
- When a settler works past their normal sleep window, tag that night.
- Next day, track productivity and mood.
- If the next day was poor, there is a chance (Wisdom + Intelligence based, seeded) that the settler "realizes" the connection and lowers the belief "staying up late is worth it". If they do not realize it, no lesson is learned. (stated: "random chance that they realize")
- Some settlers will learn this fast, some never. That divergence is emergence.

### 8.3 Social learning (inferred)
During social actions, settlers can share beliefs. The listener's belief moves toward the speaker's, weighted by the speaker's Charisma and the relationship. Lessons spread through the colony, and so can misinformation.

### 8.4 Habits (assumed)
Actions repeatedly chosen with good outcomes get a small habit bonus, so settlers develop routines.

## 9. Relationships (assumed, light version)
- Each pair of settlers has an affinity value.
- Working, eating, and talking together raise it. Conflicts (taking someone's food, failing a shared job) lower it.
- Affinity affects who they socialize with and how much they trust shared beliefs.

## 10. The starting four (stated: chosen to be good initial settlers)

- **Leader / project manager** (stated): high Wisdom and Charisma. Spots colony-level problems and proposes projects.
- **Architect / builder** (stated): high Intelligence and Dexterity. Turns projects into plans, best builder.
- **Settler 3** (assumed): forager/hunter type - high Wisdom and Dexterity, knows more about food, good at traps.
- **Settler 4** (assumed): laborer/swimmer type - high Strength and Constitution, loves staying active, good at chopping and fishing.

Give each one or two personal traits that create tension (for example, the strongest swimmer is not afraid of water, but someone else is; one is nocturnal).

## 11. Simulation architecture (inferred)

- Fixed-step simulation tick (for example, 1 tick = 1 in-game minute), decoupled from render frame rate.
- Speed controls: pause, 1x, 4x, 16x, and headless max speed.
- One seeded RNG per system (world gen, settler gen, decisions, weather) derived from the master seed, so changing one system does not reshuffle the others.
- Single event bus: all notable things (ate, slept, built, got sick, learned, proposed project) are events. The chronicle, UI, learning system, and future storyteller all read from it.
- Nudge interface: external events (from the player or a storyteller) enter through the same bus. Ant farm mode simply has no nudge source.
- Save/load full sim state. Replay = load seed + replay recorded nudges.

## 12. Observation tools (stated goal: watch it unfold)

- **Settler inspector**: needs bars, mood, current action, top 5 scored options with their scores, active beliefs and confidences, recent memories.
- **Colony panel**: active projects, job board, colony statistics the Leader watches.
- **Chronicle**: human-readable log of notable events ("Day 3: Mara ate red berries and fell ill. She no longer trusts red berries.").
- **Overlays**: resource locations, known vs unknown areas, paths walked (heatmap shows inefficiency like the water trips).
- **Graphs**: needs and mood over time per settler.
- **Batch runs** (later): run many seeds headless and summarize outcomes (survival days, structures built, lessons learned).

## 13. Milestones

1. **Skeleton**: seeded island, day/night, four placeholder settlers, needs decaying, debug inspector. Headless mode works.
2. **Survive**: utility AI with eat, drink, sleep, rest, bathe, socialize. Settlers survive several days on fresh water and safe berries.
3. **Knowledge**: beliefs with confidence, unknown/unsafe berries, getting sick, belief updates. Chronicle.
4. **Labor and soreness**: chopping, carrying, campfire building, soreness separate from energy, weather and rain.
5. **Colony brain**: Leader statistics and project proposals, Architect plans, job board. Demonstrate the water basin and shelter stories emerging without scripting.
6. **Learning depth**: delayed lessons (staying up late), social belief sharing, habits, skills.
7. **Asset integration**: swap placeholders for Colony Sim 1 models and animations (walk, chop, cook, swim, sleep).
8. **Nudges**: manual nudge tools, then an optional storyteller that injects events based on colony state.

Each milestone ends with a short run from a fixed seed whose chronicle is saved for comparison.

## 14. Open questions

1. Engine/stack: same as Colony Sim 1? (assumed yes - verify)
2. Map knowledge: per-settler fog of war, or a shared colony map once someone discovers a place?
3. Can settlers die, or only become incapacitated? What happens to the colony then?
4. Should new settlers ever arrive (births, shipwrecks), or is it always four?
5. How deep should crafting go in version 1 (tools fixed as given, or tools wear out and must be made)?
6. Is there any end state, or does the sim run indefinitely?
7. How much randomness in starting settlers: fixed four characters, or generated from the seed within role constraints?

## 15. References for design inspiration

- The Sims: needs and advertising-based utility AI.
- Dwarf Fortress: deep emergent simulation and generated history.
- RimWorld: storyteller that paces events based on colony state.
- Conway's Game of Life: simple local rules producing complex results.
- GOAP (F.E.A.R.) and HTN planning: multi-step goal planning for game agents.
