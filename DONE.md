# DONE — done log

- 2026-12-06 [colony-sim] **Limbing, carrying, and the morphing rocks** (CD's playtest: "when
  carrying sticks or logs back from a tree, they appear to be impaling the settler through the
  chest"; limbs in reach cut off one at a time, seen falling with a puff of dust, cut up on the
  ground and carried home; "rocks ... morph between two different shapes ... Debug and fix"). Traced:
  the morph was a mesh variant hashed from the world position (109 changes in 10 s of walking), now
  the piece's index in the load; the impaling was every log laid along the walk at the hands'
  midpoint, now `carryStyle` / `carryLayout` (shoulder, arms, drag). Limbs under 2 m come off a
  standing oak lowest first (`treeLimbs`, `limbPieces`, effects `limbCut` / `limbBuck` / `limbTake`,
  `treeJob`), drawn falling as zmh-flora plants regrown without them (`pruneTree`, `removePlant`,
  upstream in zmhstudio) with a dust puff on landing. Also traced and fixed: a site stopped under
  0.05 h short was never offered again (seeds 28 and 44 stuck at 99% of a lean-to), and build.mjs
  declared only the first name of a multi-name `export const` (the page threw `SH_U is not
  defined`; the build now refuses one). 120/120 runs finish (median 12.4-14.4). Sim § carry 4 rows,
  § limbing 6, the buildable row, all negative-tested; 3 drive rows.
- 2026-12-05 [colony-sim] **Wood, stone, seats and the call** (the CD's fix list: chairs that were
  not there, piles sinking into each other, chopping trees that were not there, logs by diameter and
  whole feet, stone by size, log-built camp, a phone call for four more). Logs in four diameters cut
  to 1-8 ft and stone in four sizes (`materials.js`); a tree yields the pieces of the very skeleton
  the page draws, felled then bucked over trips, its pieces lying to be stepped over (`trees.js`,
  `surfaceAt`); stone quarried as blocks and split down; buildings as ordered parts of logs, stones
  and thatch (`structures.js`), three lean-tos for eight, huts and beds moved to phase 2; settlers sit
  on the ground until the groundSit lesson puts Log seats second; pyramids of logs on the deck; a
  blinking phone after phase 1 and a boat of four with rations and a tool crate. Traced: chopping thin
  air was a resumed task starting at its work step; an idle gatherer was a tree search limited to the
  16 nearest trees; the lean-to roof fell the wrong way (the site frame is a mirror). 120/120 headless
  runs finish phase 1 (median day 12.3-12.6). Sim § materials 17 rows, all negative-tested.
- 2026-12-05 [colony-sim] **Speeds 10x, 100x, 1000x; start over asks; a new island shows nothing of
  the old** (CD: "Change 2x, 4x, 8x, 16x speed up to 10x, 100x, 1000x ... affects everything
  appropriately"; "'Start a new island' should double check"; "some of the structures from the
  previous game were left over. Debug and fix"). Speeds pause/1x/10x/100x/1000x (keys 1-5), the frame's
  tick cap 400 -> 600 so 1000x runs at its full rate; work poses now play at the gait's tempo (capped
  at 4x) and stop when paused; the sky already ran on the sim's clock. "Start over?" confirm with Yes
  away from where the button was. The leftover buildings: the kit's meshes are shared across islands
  and a new renderer never emptied them (traced); now it does. The phone top bar wraps to two rows so
  all five speeds and the settings fit. Sim § tools +1 row, drive +6 rows, all negative-tested.
- 2026-12-05 [colony-sim] **Trodden ground** (CD: "the worn dirt ground around camp should happen
  naturally based on where the settlers travel/walk around"). The sim records wear on each 2 m cell
  a settler walks across (`world.wear`, in the save; about 25 crossings wear a cell bare, 10% grows
  back a day); the renderer turns worn turf to soil and thins the grass there, updating only the
  changed cells. The fixed 14 m ring of soil round the camp is gone. Sim § wear (5 rows) and a drive
  suite row, negative-tested.
- 2026-12-05 [colony-sim] **Graphics levels own every quality choice; Low made light** (CD: "No loose
  stones on "low" graphics setting. Don't automatically do anything different based on device auto
  detection ... Update "low" graphics setting to improve performance which on my phone i can get as
  low as 13 fps"). One table, `GFX` in `render.js`: canvas pixel cap, plant LOD distances, a nearest
  LOD, grass, ground map size, detail read, textured distance, filtering, boulder detail and loose
  stones, all applied live; Auto and the phone check are gone (Medium by default, assumed). Low: 1x
  pixels, no full-leaf trees (new zmh-flora `minLod`), LOD at 0.35 of the distance, grass 10 m at
  0.3, 128 px ground with no second read and 60 m of texture, no anisotropic filtering (new
  zmh-materials `aniso`), lighter boulders, no loose stones. About 8x cheaper than the shipped Low in
  software GL at a phone viewport; not measured on a phone. Drive suite rows (negative-tested).
- 2026-12-05 [colony-sim] **Ground, rocks, lumber and buildings from zmh-materials** (CD: "improve
  appearance of materials like lumber, rocks (various sizes), sandy beaches, and buildings ... add to
  library, then update colony sim"). New zmhstudio kit `zmh-materials` (e4706bd, basalt and bark lifted
  in 1bddc15 after its mean measured below its cited albedo; the ground's far band and two-layer read
  in 31f9b44 after it made the software-GL frame 13x slower): maps drawn in code at real size, logs,
  stumps, rocks in four size classes, nine camp buildings as ordered parts, a six-layer splat ground
  and a WebGL2 renderer, with library GIFs. Colony Sim vendors it (`src/mat-*.js`): splatted smooth
  terrain, boulders, stumps, loose stones near the camera, buildings by progress, logs and stones as
  meshes. Drive suite rows for no static boxes, a half-built hut and textured sand (negative-tested);
  `build 2026-12-05 07:24 UTC`.
- 2026-12-05 [colony-sim] **Trees sway on their own clocks in a wind that wanders** (CD: the sway
  "in near a lockstep for many trees"; "reduce the sway to about 10%", "randomize it", "a random
  windspeed and wind direction" the trees show). Cause: zmh-flora baked its sway phases into each
  mesh, so every copy of a plant shared them. zmh-flora `fcf5589` gives each plant its own rate,
  phase and amplitude, a calm floor of 0.1 of a gale's sway, and a downwind lean and leaf trail that
  grow with the wind; `makeWind` (zmh-flora `b9ab606`, written here first and moved into the kit at the
  CD's request) makes the island's wind wander in strength and direction, shown in the performance
  readout. zmhstudio tests and drive suite § 10b
  (negative-tested); `build 2026-12-05 03:16 UTC`.
- 2026-12-05 [colony-sim] **Settings: Graphics level and Show performance; the star-data credit off
  the info panel** (CD: "Give me option in settings dialog to change graphics level ... i want to try
  high on mobile", "display performance metrics like fps on screen in magenta", and the "(c) Olaf
  Frohn" line "looks like it is claiming this colony sim is under that copyright"). Auto / High /
  Medium / Low, kept in the browser; a magenta readout of fps, frame time, triangles, levels of
  detail and grass; the panel names the sky's sources with no copyright line while the data's
  notice stays in the page and `LICENSE-d3-celestial.txt` beside it. Drive suite § 6 and § 11
  (negative-tested); `build 2026-12-05 01:49 UTC`.
- 2026-12-04 [colony-sim] **Plants from zmh-flora** (CD: "improve foliage... starting with zmhstudio
  plugin and library review (then import into colony sim)"). zmhstudio's new zmh-flora kit (`1a4c070`)
  is vendored as `src/flora-*.js` by `tools/vendor-flora.mjs`; `build.mjs` keeps those modules in one
  function, `FLORA_KIT`, whose source is also the Web Worker that grows the plants
  (`src/flora-host.js`: oak, pine and palm twice each, the currant full, half-picked and bare; all
  nine in about 10-12 s, old boxes until then). Every standing tree and bush is a plant with four
  levels of detail and dithered hand-overs, lit by the scene's own `light()` plus leaf translucency;
  meadow grass round the camera's target fades in below 65 m, coloured from the terrain, thinned at
  the edge of the cover, clear of sites; a trade wind sways it all. Desktop high, phones low,
  `?flora=` to pick. Drive suite § 10 (five rows). Context: `.claude/colony-sim.md` § The plants.
- 2026-11-28 [colony-sim] **Settler motion on the zmh-anim kit** (the CD installed zmhstudio's
  zmh-anim plugin "so that you can use it to update the settler movement animations"; live at
  `build 2026-11-28 18:44 UTC`). The kit's IK and pose builder are vendored byte for byte as
  `src/anim-rig.js` (zmhstudio `0c4cc8b`, proven pose-identical to the old copy) and its snap
  counter as `tools/anim-snaps.mjs`; the walk, run, settle steps and turns are rebuilt on its
  rules (swings as events, lift-off from the drawn ankle, a gliding landing, `sin²` arcs, springs
  for the pelvis and lean, `turnStep` turns, extrapolated blends, a sprung drawn root). The gait
  follows the settler's 1x pace and plays in time-lapse up to 4x tempo. Measured by the new
  `tools/gait.mjs` on the real sim: at 1x, snaps 1062 -> 14.5 per 1000 movement frames, worst
  0.74 -> 0.044 m/frame², yaw acceleration 420 -> 17.5 rad/s²; at 2x and 4x no walker plays the
  run cycle (was 89-100 %) and no foot slides (was 49 % of 4x frames). Six test-sim rows G1-G6,
  each shown red by a deliberate break; test-sim 70 -> 76. Plan:
  `.claude/plans/DONE/colonysime.zmh-anim-motion.md`.

- 2026-11-27 [colony-sim] **Campfire from zmh-vfx** (the CD's pick from the library,
  `campfire.particles.embers`; live at `build 2026-11-28 04:25 UTC`). A built campfire now burns
  with zmh-vfx's particle fire: 120 additive camera-facing flame sprites and 24 drifting embers,
  vendored byte for byte as `src/campfire-particles.js` (zmhstudio `c5a193a`) and drawn with the
  module's own shaders after the disc pass. The three emissive box flames are gone; the hearth
  and firelight stay Colony Sim's own (the numbers zmh-vfx's boxes module was ported from).
  Three drive rows (144 sprites and no box flames, the glow at night built vs unbuilt, nothing
  before it is built), each shown red by a deliberate break; suite 28 -> 31. `zmh-vfx@zmhstudio`
  enabled in `.claude/settings.json`. Plan: `.claude/plans/DONE/colonysimd.zmh-vfx-campfire.md`.

- 2026-11-27 [colony-sim] **A real sky from zmh-sky** (CD feedback on the phase 1 draft, live at
  `build 2026-11-27 13:21 UTC`). The hand-made sky and its sun arc are gone; zmh-sky's drop-in
  (`createSky`, generated into `src/sky.js`) draws the real sun, the moon with its phase and
  earthshine, stars, planets and the Milky Way over an island at 15°S 150°W, from 5 July 2027
  with each game day the next date, and its sun, moon and ambient light the scene. The sky no
  longer moves when the camera does; fog is coloured from the disc-free sky radiance; the ⓘ
  panel credits the star data and the page ships `LICENSE-d3-celestial.txt`. Six drive rows
  (frame, sunrise side, camera-independence, stars, the moon over the calendar, the credit),
  each shown red by a deliberate break; suite 21 -> 27. Plan:
  `.claude/plans/DONE/colonysimc.zmh-sky.md`.

- 2026-11-26 [colony-sim] **Horizontal drag rotation inverted** (CD feedback on the phase 1 draft,
  live at `build 2026-11-27 01:32 UTC`). `orbit()` now turns yaw up for a rightward drag, with the
  mouse and one finger; Q / E keep their direction (the CD named the drag only). Three drive rows
  (mouse, one finger, Q / E), each shown red by a deliberate break; suite 18 -> 21. Also fixed
  `negtest.sh` for git worktrees. Plan: `.claude/plans/DONE/colonysimb.invert-drag-rotation.md`.

- 2026-11-26 [colony-sim] **Colony Sim, phase 1 first draft** (new game, CD commission; live at
  `build 2026-11-26 23:39 UTC`). Designed with the CD in a brainstorm (design:
  `.claude/colony-sim.md`), then built on "use your best judgment". Four founders (Ada,
  leader; Bram, gatherer; Kit, hunter; Ines, architect) land on a seeded 1 km island with a
  cliff band, a waterfall pond and a river. Sims-like needs on the CD's 0/50/80/100 scale,
  accidents, collapses and perseverance. Jobs from chopping to snares to cooking. Eleven goals
  on a board the leader delegates from. One set of tools wearing to 50% and a tool bench.
  Lessons learned by trial and error at an INT/WIS rate, and refusals in speech bubbles.
  "Do now", ▲ and "Later" on each settler's plan; follow menu, orbit camera, 1x-16x, autosave.
  Hand-written blocky WebGL2 with capsule bodies on the Animation Rigs skeleton, built from
  `src/` by `build.mjs`. Measured on held-out seeds: phase 1 finishes 30/30, median day 12.9.
  Suites: `games/colony-sim/tools/test-sim.mjs` (70) and `.claude/tests/drive-colony-sim.cjs`
  (18). Plan: `.claude/plans/DONE/colonysim.phase1-draft.md`.

- 2026-11-05 [driving-sim] **Weather: rain, fog and snow, Auto or picked, and green winter lawns**
  (DS-8 + DS-11, live at `build 2026-11-05 13:22 UTC`). A Weather row in settings (Auto, a pure
  function of the date and hour weighted by season, or a fixed Clear / Rain / Fog / Snow, Snow in
  winter only). Overcast skies that hide the sun, moon and stars; fog by visibility (400 m down to
  150 m); headlights in any weather; rain streaks that slant with the car's motion; wet, glossy
  roads; drops on the windscreen that refract the scene and wipers that sweep them at the rain's
  rate; snow that settles on grass, roofs and pines, whitening two-lane roads (markings fading,
  darker tire tracks) while four- and six-lane roads stay wet and scraped; real-world grip (wet
  stops 1.41x dry, snow on a two-lane road 3.1x) and traffic that slows; rain, roof drumming,
  wipers and wet-tire sound on a new "Rain and wipers" slider; "Tire" on the labels. DS-11: town
  lawns stay fescue green in winter. Clear is byte-identical. Suites 158 + a new weather suite of
  37; break list 79 -> 117, all caught; frame cost 1.15-1.26x Clear. Landed by the dsweather run.
  Plan: `.claude/plans/DONE/dsweather.rain-fog-snow.md`.

- 2026-11-04 [combat-sim] **The neon graphics style, with a bloom** (CS-2; the CD, 2026-11-01, "All
  three with selector in settings menu"): `neon` is the third option in the `Graphics style` select,
  after realistic and toon. The site's Neon Arcade palette in 3D, drawn in display space: near-black
  bodies, glowing blue flagstone joints, emissive purple and gold edges on the walls, torii and lanterns,
  a purple-ridged night sky with a few stars, you green and the opponent red as rims, edges and a ground
  glow instead of shadows, a white-hot blade, stronger trails and sparks, and a quarter-resolution bloom
  (bright-pass, one blur each way, added back) drawn in neon only. A style is paint: the engine block is
  byte-identical and a fixed-seed duel steps the same under all three. Realistic and toon frames are
  pixel-identical to before. Suite 89 -> 96 checks; the style break list 14 -> 24 (all caught), the game's
  own list 32. Landed by the csstyles run. Plan: `.claude/plans/DONE/csstyles.selector-toon-neon.md`.

- 2026-11-04 [driving-sim] **Handling signed off; the first build's open questions and the
  DS-3 follow-ups decided** (backlog refinement). The CD passed the car's feel as built (0-60 in
  about 7 s, about 39 m from 60, steering that narrows with speed), which closes open question 1.
  Decided: **weather** is next (rain, fog and snow, Auto plus a manual pick: DS-8, `TODO.md` §
  Now); **car and colour** become the player's choice (DS-9); the 6-lane road gets a **median**
  (DS-10); winter **lawns stay fescue green** (DS-11); the trees get the tree-expert's
  **structure pass**, items 1-3 only (DS-12); the in-season **calendar look** goes to Later
  (DS-13). Junctions, a destination and tree items 4-6 were not chosen. Three playtests (DS-2,
  DS-3, DS-4 + DS-6) are not yet played and wait in § Needs Zack. Detail:
  `.claude/driving-simulator.md` § Open questions and § Backlog (refinement, 2026-11-04).

- 2026-11-04 [combat-sim] **The parry fix and quick/heavy strikes signed off; contact decided**
  (backlog refinement). The CD playtested CS-3 (a parry only counts before the blade lands) and
  CS-4 (quick and heavy strikes) and passed both as built. That closes the playtest left in the
  csparry follow-up. Its two open questions were decided: the three cuts that deal damage
  with the blade still clear of the body will **land on the blade** (new item CS-5, `TODO.md`
  § Next, behind CS-2), and rank 10's low quick share (0.10 against `quickP` 0.30, because its
  stagger punish stays normal cuts) is **left as built**. Detail: `.claude/combat-simulator.md`
  § Assumed, the ladder, and CS-5.

- 2026-11-04 [driving-sim] **The radio's test rows no longer depend on the frame rate** (dsradio; the
  CD, 2026-11-03: the radio "sounds fine to me", so a test-only fix). Section 9's sound windows and the
  stations row now hold the frame loop and step the sound scheduler on a 50 ms timer with `Math.random`
  seeded (`lvT`), and a new row proves every window really ran that way. On a copy of the page slowed to
  about 1 s a frame the old sampler failed the radio row (0.083x the engine) and `lvT` passed five runs of
  five. The squared-taper row now compares two windows of whole engine beats (the engine's two
  oscillators beat about every 5.4 s, traced), with its band unchanged. Three new radio breaks, all
  caught on the page and on the slow copy. The page is not edited, so no badge. Suite 157 -> 158, break
  list 76 -> 79. Detail: `.claude/driving-simulator.md` (the dsradio rows); plan
  `.claude/plans/DONE/dsradio.frame-rate-free-sound-rows.md`.

- 2026-11-04 [driving-sim] **Summer, autumn and winter, each as Raleigh looks and sounds** (DS-3; the
  CD, 2026-11-01: "other seasons are visible but not selectable (yet)"). All four seasons are selectable and saved; choosing
  one puts the calendar on its middle date (the sky follows) and rebuilds the road around the car in its look, with the car
  and the traffic untouched. Spring is byte for byte as shipped, proven against GPU read-backs recorded before any edit.
  Summer is a deeper green, autumn colours each tree from its position (maples red to orange, oaks russet, birches and
  street trees yellow), and winter shows bare trunks and limbs with grey bark; conifers never change. The grass goes to
  straw, and the bushes and distant treeline follow. Summer adds cicadas by day and katydids at night, autumn has fewer
  birds, and winter has a few birds and no insects. The tree-expert agent reviewed the trees and its tuning was adopted.
  Suite 141 -> 157, break list 57 -> 76, all 19 new breaks caught. build 2026-11-04 04:01 UTC. Detail:
  `.claude/driving-simulator.md` DS-3; plan `.claude/plans/DONE/dsseasons.summer-autumn-winter.md`.

- 2026-11-03 [combat-sim] **Quick and heavy strikes** (CS-4; the CD: "a quick strike ... like a jab in
  boxing" and a heavy strike with a longer telegraph, as buttons, for testing the parry). Three kinds of
  strike now share one attack table: the normal five-cut chain, a quick strike (0.6x damage, half the
  wind-up, a 0.12 s parry window) and a heavy strike (1.6x, twice the wind-up, a 0.40 s window), each on
  its own button (an outer arc round attack) and key (U, O), each usable as any cut of the chain, with its
  own backswing, icon and tell, and thrown by the opponent too (quick more often at high ranks, heavy at
  low). The CD's three answers built as given. Suite 81 -> 89, eight new breaks (32 in all, every one run
  and caught); the ladder line is unchanged. build 2026-11-04 06:25 UTC. Detail:
  `.claude/combat-simulator.md` CS-4.

- 2026-11-03 [combat-sim] **A parry only counts before the blade lands** (CS-3; the CD: "I can
  parry successfully during a small time Window after opponent Sword makes contact and deals
  damage"). Traced: the cut that hurt you was never parried, but a parry pressed while flinching
  was buffered, fired when the flinch ended and caught the next chained cut. Now one attack table
  (`ATTACKS`) holds every strike's timing and parry rule, the parry is judged against the
  attacker's own row, and a parry pressed while flinching or staggered is dropped, for you and the
  opponent alike; the help says so. Suite 74 -> 81, five new breaks (24 in all); the counter
  persona's rank-10 rate went 0.875 -> 1. Left for the CD: three of ten cuts deal damage with the
  blade over 0.25 m from the body. build 2026-11-03 20:43 UTC. CS-4 (quick and heavy strikes) stays open.
  Detail: `.claude/combat-simulator.md` CS-3.

- 2026-11-03 [combat-sim] **Toon signed off; the four open questions answered** (backlog
  refinement). The CD playtested CS-1 and passed the toon look as built (band levels, 1.5 px ink,
  star sparks), and passed the ladder's pace. Decided: keep the one five-cut chain, keep the
  opponent's mirrored power meter, and no other weapons, fighters or second player for now. No
  new work; CS-2 (neon) stays in Now. Detail: `.claude/combat-simulator.md` § Open questions.

- 2026-11-03 [driving-sim] **Other cars make sound, in stereo, with real Doppler** (DS-2; the
  CD, 2026-11-01: "if i pass a car and it is on my right i hear it in right speaker mostly (a little
  in left too is realistic), also doppler effect should be realistically simulated"). The six
  nearest traffic cars within 150 m each have a voice (an engine pitched by speed and kind, and tyre
  roar), built once and never grown: panned by bearing from where the camera looks (right =
  cross(fwd, up); abeam right plays 0.99 right, 0.16 left), thinned by air and quieter with
  distance, muffled in the cockpit, and pitched by Doppler worked by hand every frame (an oncoming
  car at 25 m/s each way drops about five semitones as it passes). An "Other cars" slider in SOUND;
  old saves read 100. Level set by measurement: a car passing 4 m away sits at about 0.67x the
  player's engine from the chase view and 0.46x in the cockpit (`TRAFFIC_GAIN` 0.75). Suite 129 ->
  141, break list 47 -> 57, all 10 new breaks caught by their named rows. The gate runs in this
  container were red only on the frame-rate rows already recorded in `TODO.md` § Later (the radio
  rows; the perf block's fps). Badge `build 2026-11-03 13:38 UTC`. Plan:
  `.claude/plans/DONE/dssound.traffic-stereo-doppler.md`.

- 2026-11-03 [driving-sim] **The sun and the moon as they really look, and a slider for each
  thing in the sky** (DS-4, DS-6; the CD, 2026-11-01: "Moon realism: yes, add this (and sun
  position) to the backlog for driving sim", and 2026-11-02: "sliders in the settings menu for each
  celestial object"). DS-4: both discs refracted (Saemundsson) and at their real sizes (sun 0.53
  deg, moon 0.49-0.56); the moon drawn with the kit's lit-sphere disc, so its phase, terminator and
  bright limb follow the one sun; earthshine on the dark part by night; four soft maria; the moon by
  day as a pale disc; moonlight and the night's ambient by phase (a full moon at least 1.5x a
  moonless night on the land); a bright moon dims the stars and the Milky Way (0.47 under the full
  moon). DS-6: a SKY section after TIME with Stars, Planets, Milky Way, Sun, Moonlight and
  Earthshine, 0-200%, saved in the same settings key (old saves read 100%); at 100% the frame is
  byte-identical to before. Suite 112 -> 129, break list 25 -> 47, all 47 caught. The step-7
  gate runs in this container were red only on the timed radio-level rows, which `main`'s own
  page fails the same way here (traced: the radio is scheduled 0.4 s ahead from the frame loop,
  and SwiftShader frames took about 1 s); landed on the CD's call. Badge `build 2026-11-03 10:01 UTC`. Plan:
  `.claude/plans/DONE/dssky.horizon-stars-moon-sliders.md`.

- 2026-11-02 [combat-sim] **A Graphics style selector and the toon style** (CS-1; the CD, 2026-11-01,
  "All three with selector in settings menu. Default to realistic webgl"): a `Graphics style`
  select at the top of PICTURE (realistic, the default, and toon), saved, applied on the next
  frame with no reload and no new duel. Toon is lit in three bands with a hard terminator, a
  saturated flat palette, a two-colour sky with flat clouds, a solid white blade crescent and
  star-burst sparks, with ink outlines (inverted hulls drawn by discarding by normal, a screen-
  constant 1.5 px) round the fighters and the courtyard. One program set per style under a
  `#define STYLE`, compiled on first use; realistic's frame is pixel-identical (same sha256
  before and after). A style is paint: a fixed-seed duel steps to byte-identical fighters under
  both. Suite 61 -> 74, new break list 14/14 (`combat-simulator-styles.json`). Neon is CS-2,
  still open. Badge `build 2026-11-02 22:04 UTC`. Plan: `.claude/plans/DONE/csstyles.selector-toon-neon.md`.

- 2026-11-02 [driving-sim] **No column under a low sun or moon; brighter stars** (DS-7, DS-5;
  the CD, 2026-11-02: "Sun rise, sun set, moon rise, and moon set all show a vertical smearing at
  the horizon" and "in game the stars are too dim, increase brightness"). DS-7: the fog, the
  distant hills and paint reflections sampled a sky that held the sun and moon discs at a clamped
  1.15 deg, so a body near that height drew a column down everything at its azimuth (measured
  1.96x the ground beside it at sunset, 11.2x at moonrise; now 0.99x and 1.13x). The discs are
  now on the real view ray only, and the sky above the hills is bit-identical. DS-5: measured at
  the phone's render scale (1.7) before changing anything; a faint star on a pixel corner kept
  37% of its brightness (Polaris adding 86 there, 230 on a pixel centre). The star's spread is
  now floored at half a CSS pixel and `STAR_GAIN` is 4.0 (was 3.2): Polaris adds at least 207 at
  every sub-pixel phase, a mag-4 star at least 88. Suite 108 -> 112. Badge
  `build 2026-11-02 17:17 UTC`. Plan (steps 1-2 of 7):
  `.claude/plans/DONE/dssky.horizon-stars-moon-sliders.md`.

- 2026-11-02 [driving-sim] **The real sky over Raleigh, and a calendar** (DS-1; the CD,
  2026-11-01, "fix the star field rotation ... Should look like star field looks to me in the sky
  from perspective of raleigh north Carolina in the spring", revised 2026-11-02 for zmh-sky): a date
  that steps a day per game day (Tue May 5, 2026 on a first visit, wraps Jun 20 to Mar 20, saved,
  on Raleigh's daylight-saving clock); the sun, the moon in its real place, the five naked-eye
  planets and the J2000 star matrix (precession included) from one `ZMH_SKY.skyAt()` call; 1,627
  real stars to mag 5 in one `gl.POINTS` pass with the planets, hidden behind the hills; the Milky
  Way band, faint; the hash stars and the zenith spin gone. The sky had been drawn mirrored since
  the game shipped (the page's world is east, up, south); fixed with `enuToWorld`. Star data
  XHIP via d3-celestial (BSD-3), licence beside the page. Suite 78 -> 108, break list 25/25.
  Badge `build 2026-11-02 12:27 UTC`. Plan: `.claude/plans/DONE/dsstars.real-sky-and-calendar.md`.

- 2026-10-27 [taas] **Robot factory v2 updates** (the CD): configurations at the terminal (save,
  load and delete the robots on the floor with their names, prompts, lines and cuts; kept in the
  browser apart from the save; loading casts parts by name, buys what it is short of at the flat
  price and sends the rest to storage; delete behind a typed "I am sure" and Proceed); a fourth goal
  (sap and small, medium and large planks on sale at once, over 90%, for 10 minutes, no reward);
  log sizes uniform; Destroy all in the recycle bin; Done keeping a half-built line with blanks (a
  blank size means any). Measured: the CD's eight robots meet goal 4 inside an hour on 6 of 6 seeds;
  goal 1 now takes about 30 minutes with three plank stalls (open question 9). Suites 158 / 74, break lists 65/65 and 39/39.

- 2026-10-27 [taas] **Robot Factory, a card of its own** (the CD): first on the games list (🤖),
  opening v2, with a Version selector (v2 / v1) first in the factory's menu on both pages; TAAS's
  card is formal only and the mode dropdown is gone from both pages (no `?mode=` is always formal,
  nothing remembered; an old `?mode=robot-factory-v2` link still lands on v2). The files stay in
  `games/taas/` under its licence. Suites 40 / 161 / 46, nine new breaks all caught.

- 2026-10-26 [taas] **Robot factory v2** (the CD's brief, no Q&A by request), a page of its own on
  the same mode dropdown in both pages: the planer and the sap extractor run by themselves from
  hoppers into their output bins; a raw materials bin that a dump truck (its tail end in the yard)
  fills ten for $10 whenever it is empty; a terminal and an elevator for buying robots, calling them
  up from storage and sending them down; each robot's main prompt chosen by tapping a source then a
  destination on the floor, and up to six instruction lines from a four-list sentence builder, read
  first-match from the top, a nonsense line adding 5% to its slips. Measured: two haulers and a
  stocker with good lines meet goal 1 in about 10 minutes at 93-98% satisfaction. Suites 112 / 45,
  break lists 28/28 and 14/14; `gates.sh` now maps a game's second page to its slug.

- 2026-10-21 [taas] **Goals that unlock slots 02-04, bins and stalls filled by hand, flat $1
  prices** (the CD, 2026-10-20, with four answers): a new factory starts with one stall and slot 01;
  "Sell 50 medium planks" unlocks the sap extractor (02), over $50 and over 90% for 10 minutes on a
  countdown that starts over unlocks the bench (03), "Sell 25 sap" (a draft) the table saw (04);
  every bin and stall is a put/take bubble, a stall's Re-assign / Re-stock / Close with a green dot
  per thing, a machine run on the wrong thing jams; robots and stalls a flat $1 set under Prices in
  the menu. The goals persona meets all three on 12 of 12 seeds inside the hour; five eval claims
  changed substance at $1 (open question 19). Suites 358 / 159 / 35, break lists 216/214, 148/147,
  14/14; plan `.claude/plans/DONE/taasgoals.goals-arc.md`.

- 2026-10-17 [taas] **Four stalls and eight robots in the robot factory** (the CD,
  2026-10-16): stalls 2-4 bought for $50 / $100 / $150 and set by tapping to one of
  13 things (unsold stock to your arms), customers picking a stall at random, one
  stocking robot per stall with an "Only stock X" per thing, robots for the saw,
  the extractor and the bench that make no mistakes yet, robots $20 to $160. Two
  new Tips and open questions 12-15 from the eval's growing personas; the delay
  Tip corrected over twelve seeds. Suites 260 / 129 / 32; plan
  `.claude/plans/DONE/taasstalls.stalls-arc.md`.

- 2026-10-13 [cyoa2] **The second negative-test pass, finished**: 688 breaks
  at the last three pushes and step 4 (voice 122, script 190, table 129, book
  154, step 4 93), every one caught by a named row or written up as having no
  effect; 925 checks. It found a defect as well as holes: a name such as
  "constructor" passed every table lookup made by truthiness, so a guest could
  make the host's engine throw and a hostile save could reach a built-in
  function. Fixed with `own()` at every lookup a file, a guest or a tool can
  name (`90bdc2b`), with rows and 18 breaks at the new sites.

- 2026-10-13 [cyoa2] **Step 4: other phones at the table.** One phone hosts
  the tale, the Game Master, the keys and the voice; others in the same room
  join by QR code, phone to phone over WebRTC with no server and no STUN, see
  the same board and story, and play their own travellers by acts the host's
  engine judges. The CD's four answers (QR in the room, all on the host, each
  plays their own, the host takes over). A hand-written QR encoder checked
  against segno. Also: the Compare table fits a phone once the real font loads
  (`eade9ba`), and the voice list of the second negative-test pass (122 breaks,
  14 holes closed with rows, the rest caught or of no observable effect).

- 2026-10-11 [cyoa2] The narrator's **paid voice**: OpenAI's speech on the
  player's own key, as CYOA has it, with the device's voice as fallback and
  its cost estimated in the ledger (`334f14e`); the Game Master dropdown in
  the CD's words, "Scripted (free)" / "AI (Claude api key)", and the five
  under it shortened (`ea48684`). The CD asked for both after playing the
  scripted table. Suite 807 checks; what is still to be heard on a phone is
  in TODO § Needs Zack.

- 2026-10-10 [cyoa2] Step 3 complete: two Game Masters over one engine, a
  script by default and Claude per area with a twin, tags, ratings and a
  Compare page (`d7cc8a2`); then the narrator's voice, a microphone, notes
  and a rule book (`4b316cd`). Design record: `.claude/cyoa2.md`.

- 2026-08-29 [phasic] Launch-block audition PASSED — the CD signed off on
  the block-8 playtest and the `Launch` / `The Flue` name+hint wording
  (backlog-refine interview). Closes phasacro's "Blocked — needs you"
  items; its deferred endless-launch-weighting question is unblocked and
  now sits in TODO `## Next`.

- 2026-08-02 [phasic] phasport oversee run: the Phasic iOS app —
  imported into `rn-ios-flightdeck` as a GameShell WKWebView app
  (`games/phasic`: 5-file www payload incl. wiki + license, 8 flattened
  app icons from the 1024 master, sourceRepo fixed) with
  `PREFLIGHT=pass`, `IOS-PRIVACY: GREEN`, jest green; site side gained
  the file://-outside-test shell-chrome guard (hides `#back-btn` +
  `#build-badge` in the shell; drive suite 399→400) and the
  downstream-consumer note in `.claude/phasic.md`. TestFlight build
  stays CD-authorized — Apple per-game checklist handed over in the
  follow-up. Site commits `5e7befa..ebe7ef5`; flightdeck `7436db7`
  (pushed, `6889eee..7436db7`). Plan archived to `.claude/plans/DONE/`.

- 2026-08-02 [phasic] phasacro oversee run: the Launch block — 9th
  curriculum block (levels 65–72, indices 64–71), orb-less boards where
  launch-and-freeze (ram a settled puddle with a stone, frost it
  mid-flight) is provably the only way home. `CURRICULUM_END=72`,
  `blockOf` caps 8, `BLOCK_WORD` +'Launch'; endless now 73+ with a
  one-way save migration (acroV flag, 8 slots spliced at 64). Tutorial
  `The Flue` (AUTH[64]): socket in a roofed pillar fed by a 1-wide flue —
  stone-drag, pour, and resting-freeze all proven impossible (23-proof
  harness), the double-jab launch proven in-harness first (task-1 spike,
  deterministic byte-identical). Generated 65–71 via a `buildLaunch`
  template with three geometry rejects (stone-unreachable,
  pour-closure-dry, snap-excluded), mirrored sides, decoy ramp; solver
  launch leg uses `{t:}` — traced: `applySource('cold')` returns false on
  flame-heated commits. 139/140 salt wins, all serve salt 0; blocks 0–7 +
  endless byte-identical (pinned hashes held). Block-8 curriculum excluded
  from gravmazes/weaves; endless keeps everything. Suite 374→399; wiki
  tactic #11 now names the block. CD audition passed 2026-08-29
  (name/hint + block-8 playtest signed off at backlog-refine). (2878020..cd2cdb9 + wrap-up docs; plan archived to
  .claude/plans/DONE/)

- 2026-08-01 [phasic] phasmazes oversee run: obstacle-era gravmazes — the
  generated maze template now carries one hazard in blocks 5–7 and endless
  (newest idea first: fan b≥7 / bush b≥6 / void b≥5 when the maze gem is
  2-wide; width-decline falls back to walls-only). Eligibility is
  index-seeded (~0.20 of obstacle-era indices, ceiling 0.30) — a measured
  correction to the plan's per-salt odds: getLevel's wanted-scan hunts
  across all 20 salts, so 0.15/salt shipped mazes on 22/25 indices and
  crowded out every weave. Void = sealed floor recess behind a moved
  mouth; bush = full-height hedge one past the mouth (heat:2, revert-tap
  re-condense); fan = obstruction beam over the climb gate. mazeRouteOk
  build-time BFS rejects; scriptMaze hazard legs; 84/84 corpus
  solver-beaten. Block-2 byte-identity proven (1080-def zero-diff) and
  PINNED in the suite (SHA-256 + block-3 control canary; re-pin only on a
  CD-approved block-2 redesign). Suite 351→374. (dbe322b..618cee0 +
  wrap-up docs; plan archived to .claude/plans/DONE/)

- 2026-08-01 [phasic] phasdaily oversee run: daily challenge — a menu DAILY
  button serves one shared solver-proven generated level per UTC date
  (index = `DAILY_BASE` 100000 + UTC day number; `dateKey` YYYY-MM-DD).
  Results go to `save.daily[date]={t:seconds}`, never `save.done`, and
  `buildLvlSel` skips its rebuild in daily mode — both ~100k-index
  poison-traps guarded (sparse save array; 100k-option level list, which
  fires at LOAD, not just clear). Display `DAILY <date> · <name>` at all
  three sites (hint bar, clear screen, ghost hint); NEXT-from-daily returns
  to the menu; retry/replay/STUCK preserve daily mode; TEST `setDay(n)`
  day-pin keeps the suite clock-free. Catalog re-faceted (+`daily-challenge`,
  sync gate green). Suite 338→351. (ba26051..07113a1 + wrap-up docs; plan
  archived to .claude/plans/DONE/)

- 2026-08-01 [phasic] phasnames oversee run: block-lesson naming — every
  curriculum level (indices 0–63) displays as `Word · Name` via
  `BLOCK_WORD=['Drag','Flame','Gravity','Frost','Vapor','Void','Hedge',
  'Wind']` + `lvlName(i,def)`, at four display sites (level-select
  `N · Word · Name`, hint bar, ghost-replay hint, clear screen; the
  ghost-hint site was a preflight addition — the plan listed three).
  Display-layer only — defs, `genName`, `AUTH`, saves untouched; endless
  (64+) unprefixed by design. Suite 335→338 (per-block menu scan,
  `L1 · Drag ·` hintbar, endless-unprefixed). Curriculum-table block-2
  row relabeled to level numbers in passing. (b9994a7..f1fd53b + wrap-up
  docs; plan archived to .claude/plans/DONE/)

- 2026-08-01 [phasic] phasgrav oversee run: the gravity block (L17–24) is
  now genuinely orb-mandatory. New opener 'The Side Pocket' (index 16,
  one 2x2 gem + flame + orb, walled side alcove); Spring Cleaning left
  the block (def kept, unused). The CD's shove exploit proved broader —
  four maps were solvable by dragging the gem home AS STONE (no melt);
  all hardened by geometry (1-cell mouths, solid-unreachable pockets),
  The Kettle already proof, Master Facet's real shove killed (divide +
  far cellar). 'gravmaze' template for generated block-2 boards (sealed
  3-row tunnel + baffles; the literal 1-row serpentine is unsolvable for
  the soft-body pour, 0/24 vs 40/40 — lesson recorded); determinism
  byte-diff proven (only index 23's sub-0.60 salts changed). Suite
  317→335 (BFS impassability, docked-well negatives, per-map anti-cheese
  drags). save.done 16–18 shifted meaning. (2c759e6..c105ae4 + wrap-up
  docs; plan archived to .claude/plans/DONE/) *CD playtest verdict:
  PASSED, 2026-08-01 — block 2 signed off; the gravmazes follow-on was
  un-gated and planned the same day (phasmazes).*

- 2026-08-01 [phasic] phasaudio oversee run: obstacle SFX + per-block
  music — the void gulps (300→40 Hz sine + thump + swallowed noise), the
  hedge slurps (bandpass sweep + two blips), fan levels hum (one shared
  ~185 Hz loop, LFO, ≤0.05, loadLevel lifecycle, silent during solving/
  validation); sfxError back to genuine rejects only. Songs: blocks 0–7
  own songs 0–7 (`i<64?blockOf(i):i%10`), endless keeps the 10-song
  rotation. TEST-only `__SFXLOG` proves wiring; bush/fan check levels
  runtime-derived. Suite 300→317. (8ce92e4..5f730af + wrap-up docs; plan
  archived to .claude/plans/DONE/)

- 2026-08-01 [phasic] phasbrand oversee run: the brand round — hand-
  authored 2x2 phase-gem icon (`games/phasic/icon.svg`, 512 viewBox,
  ruby+bush game palettes, phase thirds: solid/liquid/gas bottom-to-top)
  + 1024x1024 RGBA master (`icon-1024.png`, transparency kept — iOS
  flatten happens in the future iOS pipeline) + favicon/apple-touch head
  links; PHASIC card moved to FIRST on the hub wearing the icon via a
  pure-CSS rule (card markup untouched — the sync gate's card regex is
  text-only-icon, so `💠` stays the div text). Suite 289→300.
  (da1997e..de567c6 + wrap-up docs; plan archived to .claude/plans/DONE/)

- 2026-07-31 [phasic] phaslicense oversee run: games/phasic/ is now
  proprietary — folder LICENSE (all rights reserved, play-only, reviewed
  against the 8-item requirement list), root LICENSE.txt scope-exception
  preamble (Apache body byte-identical), settings-cogwheel LICENSE
  button, © footer on every wiki route. Forward-only: pre-2026-07-31
  Apache copies stay Apache; the PHASIC name was never trademark-
  licensed (Apache §6). Suite 284→289. (42fd23e..1f96ce5 + wrap-up docs;
  plan archived to .claude/plans/DONE/)

- 2026-07-31 [phasic] phaschrome oversee run: mobile chrome/layout round —
  rotation squish TRACED (degenerate viewport drove CELL negative; the
  oldCell>0 guard then dropped every healing rescale — permanent until
  reload) and fixed with CELL≥1 + degrading BZ clamp + strict no-op
  relayout + post-layout self-check + resize/orientationchange/
  visualViewport lifecycle (iOS trigger sequence stays a labeled
  hypothesis; invariant pinned instead); buckets raised bh/2 in portrait
  (toast follows); landscape gets a right-side bucket column (field 68%→
  91% of canvas height, portrait bit-identical); 10 songs titled + dim
  "NN · Title" now-playing line at the very bottom. Suite 252→284.
  (0a52e1d..c3b3208 + wrap-up docs; plan archived to .claude/plans/DONE/)

- 2026-07-31 [phasic] phasfreeze oversee run: the freeze-refusal fairness
  bug traced and fixed — a settled 1-row puddle must reach h−0.9 cells to
  build an h-tall shape, so the flat 1.9 jump cap structurally refused
  EVERY settled 3-tall gem (13/13); fix = resting-gated footprint-scaled
  cap (≤2.6) + surface-row anchor seeding. 0 regressions over a
  314-puddle sweep; mid-air/mid-pour refusals byte-identical; the CD's
  L27 I4 case proved a mid-pour sighting, not a second bug. Suite
  246→252 checks. (16c4a28..23b13e8 + wrap-up docs; plan archived to
  .claude/plans/DONE/)

- 2026-07-31 [phasic] phasweave oversee run: generated levels gain two new
  board templates (two-shelf, gas attic — drawer determinism proven by
  byte-diff) and in-path obstacle weaving in blocks 5-7 (void under the
  pour line with a guaranteed plug stone, mid-field hedge vapor crossing,
  ridden fan lane with the well docked) — solver-validated throughout, no
  rescue fallthrough below 65. Suite 236→246 checks incl. scanning weave
  gates. (6bc1f9a..76a0fd6; plan archived to .claude/plans/DONE/)

- 2026-07-31 [phasic] phaswiki oversee run: in-game wiki shipped
  (cogwheel → WIKI, 7 hash-routed pages, live search under the reload
  button) with the tactics registry grown to 12 (push the puddle, launch
  and freeze, fence with stone) and a liquid-shove suite guard. Suite
  228→236 checks. (6711ad9..21929a2; plan archived to .claude/plans/DONE/)

- 2026-07-31 [phasic] phaspolish oversee run: STUCK now plays the solver
  script as a visible 4x ghost (staggered fly-home fallback for authored
  levels), frost buckets stripped below L25 (frost debuts at Standing
  Water), complexity score shown on the level-clear screen. Suite 195→228
  checks. (3824b99..a0c917d; plan archived to .claude/plans/DONE/)

- 2026-07-31 [phasic] CD playtest of the 8-block curriculum: **passed,
  signed off** (with two new requests recorded to the backlog: tactic #10
  "push the puddle", and the in-game wiki → `phaswiki` plan).
- 2026-07-31 [phasic] v4: curriculum blocks of 8 (drag → flames → grav+gas
  → liquid base → gas base → void → bush → fan), formalized complexity
  metric, symmetric base-state reversion, three obstacles with fail/retry,
  tactics registry, 195-check drive suite. (ffaf9f0)
- 2026-07-31 [phasic] v3: flame reversion, live sockets, solver-validated
  endless generation, STUCK auto-solve. (d7aaab9)
- 2026-07-31 [phasic] v2: rename gemflow→phasic, gravity-well bucket,
  casual 16-level campaign. (e17acf9)
- 2026-07-31 [phasic] v1: soft-body phase-change block sort shipped as
  gemflow. (e14e404)

Pre-backlog history lives in `.claude/games-index.md` and each game's
context file.
