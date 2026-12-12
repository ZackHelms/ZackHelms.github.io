# ADR 0001: Colony Sim is built from zmhstudio plugins, and is their testbed

- **Status:** Accepted (CD, 2026-12-06)
- **Scope:** `games/colony-sim/` and any later colony game (Colony Sim 2), and the zmhstudio
  plugins they use (`zmh-anim`, `zmh-3d`, `zmh-materials`, `zmh-flora`, `zmh-vfx`, `zmh-sky`, later
  `zmh-synth`, `zmh-weather` and others)

## Context

Colony Sim is where the CD works out the mechanical details of a simulated world from the ground
up: models, textures, materials, plants, animation, figures, sky, effects, sound. The goal is to own
those building blocks rather than lean on an engine's ready-made ones (the CD's example: Unreal's
MetaHuman). Since 2026-11-27 Colony Sim has adopted the plugins one kit at a time, vendored
unchanged into `src/` (each file headed with its zmhstudio commit): the sky (`zmh-sky`), the
campfire (`zmh-vfx`), the rig, figures and tool use (`zmh-anim`), the hand tools (`zmh-3d`), the
plants (`zmh-flora`) and the materials (`zmh-materials`). Some of what it draws or animates is still
its own code (listed under Consequences).

The CD, 2026-12-06: "I want Colony Sim to use and be a testbed for all of these assets from the
plug-ins ... Basically anything that we do in colony sim should have a fundamental building block
type of element that comes from the ZMHSTUDIO plug-ins."

## Decision

1. **Every building block comes from a plugin.** A building block is anything another game could
   use as it is: a mesh or its generator, a texture or material, a plant, a figure and how it looks,
   a motion (walking, a work act, a pose, getting past something), a tool, an effect, the sky,
   terrain shading, a sound. Colony Sim vendors these unchanged (re-pointed imports and a header
   naming the commit are the only differences) and never edits a vendored file.
2. **New blocks are built upstream first.** When Colony Sim needs a block that no plugin has, it is
   made in the plugin, with its library entry (a GIF or picture in `zmhstudio/library/`) and its
   tests, then vendored. A block Colony Sim already has of its own is moved upstream the same way
   (the zmh-anim gait and moves both began as Colony Sim code).
3. **Colony Sim keeps only what is Colony Sim:** the simulation (needs, lessons, goals, jobs, the
   brain), the island's seed and layout, which blocks go where, the UI, and the glue that places
   blocks in its world (for example `toolPose` / `anchorOf`, which put a tool-use act on a tree).
4. **Colony Sim is the testbed.** Each plugin's library shows its blocks one at a time, in
   isolation, for inspection and feedback; Colony Sim shows them working together, at scale, on a
   phone. What hosting a block teaches goes back into the plugin's skill (as zmh-anim's "Hosting
   tool use in a game" did) or becomes a plugin change, not a Colony Sim workaround.

## Alternatives considered

- **Build in Colony Sim and extract later** (how the gait and the poses started). Faster for one
  feature, but the block has no isolated library entry or tests until extracted, and the copy in the
  game drifts from the extracted one. Rejected as the default; still fine for a quick experiment
  that is then moved upstream before it is relied on.
- **Use a third-party engine or asset library.** Rejected: owning the blocks is the point.

## Consequences

- A Colony Sim feature that needs a new block costs a plugin change first (library entry, tests,
  re-vendor). Slower per feature, but every block is reusable and inspectable alone.
- Vendored kits are updated by copying again (the `tools/vendor-*.mjs` scripts where they exist).
- **Colony Sim's own blocks still to move upstream** (as of 2026-12-07; source: the files' own
  headers and `.claude/colony-sim.md` § Files): none. The last, the island's terrain generator and
  its water, moved to zmh-3d's island kit on 2026-12-07 (the home assumed, not decided).
  `src/structures.js` (which logs and stones make each building, and in what order) and
  `src/trees.js` (cutting a felled tree into logs) are inferred to be Colony Sim's layout and rules
  over zmh-materials and zmh-flora blocks; revisit if another game wants them. `src/steps.js`
  (2026-12-07: where a flight of steps goes up this island's scarp, and the two links it adds to the
  walking map) is inferred the same way: Colony Sim's placement of zmh-anim's stairs and zmh-materials'
  hewn stone. If another game wants the profile search, it would move to the island kit.
  `src/boat.js` (2026-12-07: where the rowboat beaches on this island, its legs, the seats and the
  passengers' way out over the bow) is the same kind of placement over zmh-3d's boats kit, island v3's
  beach and zmh-anim's `row` and `sit-boat`, all built upstream first. Rope (2026-12-07) is the same:
  zmh-materials' `rope.mjs` and zmh-anim's `make-rope` and `lash` were built upstream first;
  `structures.js` only says which joints are lashed. The pier and path tools (2026-12-07: a brace,
  a tiller, a rake, a tamper, and the acts that work them) went into zmh-3d's hand tools v2 and
  zmh-anim's tool use v2 first; Colony Sim only puts them in the crate. The hand-tool kit now has
  its own copier, `tools/vendor-handtools.mjs`, like the other kits. The pier (2026-12-07) is the
  same: the sledgehammer, rip saw and jack plane (hand tools v3), `drive`, `rip`, `plane` and
  `fish-deck` (tool use v3) and `ladder-up` / `ladder-down` (moves v8) were built upstream first;
  `src/pier.js` is placement (where on this beach, its bents, stringers, planks and ladder as parts
  of logs, rope and zmh-materials' planks, and its deck as a walking surface), inferred like
  `steps.js`. The fruit patches (2026-12-07) likewise: the raspberry, the blueberry and the banana
  plant were added to zmh-flora first (flora v2, zmhstudio 95be0cb, with their KB articles; the
  banana's far levels fixed there too, 4377d9a, once Colony Sim showed them), and vendored unchanged; `src/patches.js` is placement only (which ground each kind grows on, how far
  out, how many plants and how far apart, as portions the sim picks). The wash at the foot of the pier's ladder
  (2026-12-08) likewise: zmh-anim's `bathe` was made for the water's depth upstream first (moves v9);
  `rig.js` only says how deep the sea is where the bather stands. The pond swim (2026-12-08) likewise:
  zmh-anim's swim, tread and the ways in and out were made upstream first (moves v10, zmhstudio
  33d5d9a); `brain.js pondSwim` only says where (the bank toward camp, a lap 9.5 m from the middle) and
  `rig.js swimRig` puts the floor under the pond's surface. Water (2026-12-08) likewise: the cask, the
  pot, the cup and the still went into zmh-materials' `vessels.mjs`, and `drink`, `drink-water`,
  `fill` and `pour` into zmh-anim's moves v11, first; when the still's cup proved a chore no camp could
  keep up with, the change (a still that drips into a cask) was made upstream too (zmhstudio 07ce829),
  not in the game. `data.js WATER_AT` only says where the cask, the pot and the drinker stand. The
  buckets (2026-12-08) likewise: their carry in each hand (zmh-anim moves v12, made to clear the leg
  through the walk) and the bucket raised stave by stave (zmh-materials' `bucketMesh({ made })`) went
  upstream first (zmhstudio 8ba7736); Colony Sim says only when they are made and fetched. The camp by
  the pond (phase 3, 8a, 2026-12-08) needed no new block: its fire is the campfire build and zmh-vfx's
  flame, its sleepers the moves' sleep on the ground, and Colony Sim says only where it goes and who
  sleeps there. The one thing learned about a block, that zmh-vfx's single firelight goes to the fire
  nearest the camera, went into that plugin's skill rather than staying a Colony Sim note (rule 4).
  The shower stalls (8b-i, 2026-12-09) went upstream first (zmhstudio 2ae0570): zmh-materials' tub with
  its valve, lever and drilled rose (`tubMesh`, `tubValve`), and the stall itself as a structure with
  `showerInfo()` saying where the deck, the rose, the lever and the ladder's rungs are. Colony Sim builds
  the stall from its own logs and slabs, reading every height from `showerInfo()`, and says only where
  the three stand and when they are offered.
  Filling and showering (8b-ii, 2026-12-09) went upstream first too (zmhstudio 0e8c777): zmh-anim's
  `fill-tub`, `lever` and `shower` (moves v13), made for zmh-materials' stall and held to it by that
  plugin's test. Measuring the moves moved the stall (its ladder 0.18 m off the posts for toe room) and
  fixed a kit gap (`passPose` now carries a pass's vessel and lever points into the world); both went
  into the plugins, not Colony Sim. Colony Sim says only who showers, when, with which buckets, and holds
  the stall inside the move's range for each settler's height (`tubFor`).
  The cabin by the pond (8c-i, 2026-12-09) went upstream first (zmhstudio 475e35c): zmh-materials'
  `postcabin`, a piece-sur-piece cabin whose `postCabinPlan()` lists every member in build order, each
  log 8 ft at most, with its beds (`structureMesh('bed')`). Colony Sim maps each member to a log of its own
  stock and reads a bed's cost off the kit's bed; it says only when the cabin is wanted (the nights slept
  rough and the wishes said to the leader), where it stands, and who builds it.
  Sleeping in it (8c-ii(a), 2026-12-09) went upstream first (zmhstudio 7ae9f40): zmh-anim's `bed-in`,
  `sleep-bed` and `bed-out` (moves v14), made for zmh-materials' bed (`BED`, held to the kit's bed by
  that plugin's test) and keeping the figure's place in the aisle. Colony Sim says only whose bed it is
  (first come), the bed's place, height and side on its ground, and the way in by the door, since its
  walking map has no walls.
  Another cabin (8c-ii(b), 2026-12-10) needed no plugin change: up to three cabins by the pond, each the
  kit's `postcabin`, offered by need once the last is built. Since buildings are not on the walking map,
  Colony Sim sends every walk round a cabin by its corners, or in by its door; zmh-anim's skill notes that
  this is the host's job.
  Weather and seasons (item 9a W1, 2026-12-10) went upstream first as a new plugin, zmh-weather
  (zmhstudio 2fd7b21, c75bd23): an island's climate at any latitude from nine island stations, a seeded
  daily weather and the hour's temperature, humidity, wind, rain and felt temperature, vendored by
  `tools/vendor-weather.mjs`. Colony Sim says only where its island is (a latitude from its seed, in
  `climate.js`) and what the HUD shows; the bundler's one-claim-per-name rule renamed the kit's
  `describe` to `weatherLine` in the plugin, and the lesson went into the plugin's skill.
  Tolerance and comfort (W2, 2026-12-10) put the general part upstream first, zmh-weather's
  `weather-comfort.mjs` (zmhstudio 122efe1): what a person feels under a shelter, how far past a tolerance,
  and the chance to say so. Colony Sim keeps only its glue in `comfort.js`: its settlers' tolerances, which
  sleeping place is which shelter, what a night past it does to its meters, and the leader's problems.
  The lesson that the apparent temperature sits well above the air on a muggy night, so tolerances are set
  on its own scale, went into the plugin's skill.
  The cabin's ventilation and getting used to a climate (W3a, 2026-12-10) went upstream into two plugins
  in one commit (zmhstudio 36f3d65): zmh-materials' post cabin got windows with top-hinged shutters, a
  ridge vent and open or blocked eaves, and its plan a `room`; zmh-weather got `feltIn`, a night judged by
  a room's air, and the adaptive comfort model (`adaptedTolerance`). Colony Sim's `comfort.js` only says a
  bed is its cabin's room, how many sleep in it, and since when a settler has been on the island. Two
  lessons went into the skills: the kit's cabin always had open eaves (a comfort model treating it as
  sealed walls was wrong about it), and on a hot night only the breeze on a sleeper cools, so no vent
  makes a cabin cooler than a lean-to.
  Wet nights (W3b-1, 2026-12-10) went upstream into zmh-weather (zmhstudio 944ae0b): the wind's direction
  (a belt per latitude, turned day by day on a stream of its own, so no other number moved and
  `WEATHER_VERSION` stayed 1) and `rainInside`, the rain on a sleeping floor through openings that face the
  wind. Colony Sim's `comfort.js` only says which way each lean-to's openings face on its island's compass
  and how high and deep they are (`structures.js leantoShape`, the builder's own numbers), and what a night
  rained on costs and whether it is said. The lesson that a shelter's facing is the host's most important
  input went into the skill.
  The morning scrum, the leader's guidebook and the complaints as votes (W3b-2, 2026-12-10) are Colony
  Sim's own and changed no plugin: they are the colony's decisions (who meets, what a complaint is worth,
  where a task goes on the board), not a building block. Its `src/scrum.js` reads the night's cost from
  the comfort glue and nothing from a kit.
  The foundations of the course correction (E1 of ADR 0002, 2026-12-10: random streams per system and
  actor, the event bus and its chronicle, nudges) are the simulation's own and changed no plugin
  (`src/bus.js`, `sim.js rnd` and `nudge`). So did the utility AI (E2), the leader's projects (E3a) and the
  job board (E3b, 2026-12-11: `brain.js jobBoard`, `utility.js jobOption`); E3b's fix to the walking map's
  stranded scraps is in `src/nav.js`, Colony Sim's own pathfinder, not a vendored kit.
  Sleeping in the shore cabins (item 9a W3c, 2026-12-11) went upstream first into two plugins (zmhstudio
  765628a): zmh-anim's `shutter-open` and `shutter-shut` (moves v15), a settler up on the bed under a
  window propping its shutter out or pulling it in, made for zmh-materials' ventcabin window and held to it
  by that plugin's test, and zmh-materials' `shutterParts`/`shutterMesh`, one shutter about its hinge for a
  host that swings it. A second commit (dc03cd4) added `structureOptions(kind)`, since the bundle cannot
  import the kit's `STRUCTURES` beside Colony Sim's own; its test caught the kit handing back an inherited
  `toString`. Colony Sim says only whose bed is whose (most sleep lost), where each window is on its ground,
  when a window is set and to what (`comfort.js bestWindows`), and which mesh angle to draw. Two lessons went
  into zmh-anim's skill: keep the head out of the hole and raise the arm before it goes through, and never
  `sed` over a whole moves file.
  Taking the lean-tos down (item 9a W3d, 2026-12-12) changed no plugin: the CD chose the build's own moves
  (zmh-anim's `build` and `lash`, the parts coming off from the last up), so it is Colony Sim's own glue (when a
  lean-to is wanted, the project, the job, where the logs go; `sim.js`, `brain.js`, `colony.js`).
  The beliefs (ADR 0002 step E4a, 2026-12-12) changed no plugin either: the CD answered that the belief store is
  Colony Sim's own (`src/beliefs.js`, beside `utility.js`), to become a plugin only if another game wants it.

## Future considerations

- **Colony Sim 2** (a later goal; TODO.md § Colony Sim): the CD designs the environment and the
  settlers' natures, sets no goals, and watches what follows. That calls for simulation building
  blocks (motivations, needs, learning, growth, wear and replenishment over time) that do not exist
  in any plugin yet; this ADR would extend to them when that work starts.
