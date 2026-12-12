# TODO — ZackHelms.github.io backlog

Buckets in order: In progress · Now · Needs Zack · Next · Later · Icebox.
Done log: `DONE.md`. Created 2026-07-31 scoped to **Phasic**; since then other
games' entries have joined, each tagged with its game (`[taas]`, `[cyoa2]`,
`[driving-sim]`...). Work that has not earned an entry here is tracked per game
in `.claude/<game>.md`. **Exception:** Colony Sim keeps its whole roadmap in its own
`## Colony Sim` section before Icebox (CD, 2026-11-26); grooming leaves it in place.

## In progress

## Now

- [colony-sim] **E4b: unsafe berries and sickness** (`/colony-testbed`; § Colony Sim, the course correction, ADR
  0002). E4a shipped 2026-12-12 (the nine lessons are beliefs with a confidence that moves both ways,
  `.claude/colony-sim.md` § Beliefs). Next, the design's § 5.6 and § 6.3: berries of more than one kind, some unsafe;
  eating them can make a settler sick; a belief per kind ("red berries are safe", a confidence) that the risk and
  confidence terms of the utility score read (both 1 and 0 today), so desperation tries an unknown berry and a
  sickness lowers it sharply; starting beliefs by background, some wrong. Ask the CD before code: which berry kinds
  and how many unsafe (the island has generic bushes and raspberry, blueberry and banana patches), what sickness does
  (which meters, how long, can it collapse a settler), whether the founders start knowing some kinds, and how the
  panel shows a belief about a thing rather than a habit. Then E4c: where water is, beliefs shared in talk (wrong
  ones too). Phase 1 must still finish on 30 of 30 (`run.mjs`); soak seeds 1-6 against the E4a build. Also open,
  for a harden pass or later: **the utility AI prices every walk as the crow flies** (`utility.js travelOf`, since
  E2): E4a's soak of seed 1 saw a gatherer take a berry bush four hours round the scarp at night and collapse from
  hunger with 41 meals in the store (`.claude/notes/colony-harden-log.md`); the big lean-to waits on the second shore
  cabin, which stalls at 96-98% on planks (the E3b planks item); item 9's salt and the village have open questions
  for phase 3.

## Needs Zack

- [driving-sim] **Play the weather** (DS-8 + DS-11, live at `build 2026-11-05 13:22 UTC`).
  Settings, Weather: Auto by default; Clear, Rain and Fog pickable; Snow greyed out until the
  season is winter. **Rain**: a grey sky with no sun, a dark shiny road that shows the
  streetlights at night, streaks that slant as you speed up, headlights on by day, longer stops;
  in the cockpit, drops on the glass, the wipers clearing them (slow in light rain, fast in
  heavy), rain drumming on the roof and wet tires hissing. **Fog**: the road and the hills gone
  within a few hundred metres. **Winter, Snow**: flakes falling; grass, roofs and pines white;
  two-lane roads white with the lines fading and darker tire tracks; four- and six-lane roads
  black and wet with snow on the shoulders; the car sliding and stopping long on the white
  roads; the town's lawns still green under Clear. **Clear**: exactly as before. Three calls to
  judge: the snowfall looks **sparse** (4,000 flakes; raise it?), Auto snows on **~19% of winter
  days** (real Raleigh ~5%), and the **wiper rates** (6 s intermittent, 45 and 65 a minute).
  Numbers the run moved off the plan: `.claude/plans/DONE/dsweather.rain-fog-snow.follow-up.md`.

- [driving-sim] **Play the three things shipped since the real sky** (asked at refinement
  2026-11-04: not yet played). The page is live at `build 2026-11-04 04:01 UTC`. **DS-3
  seasons**: pick summer, autumn and winter from Season (trees, grass, bushes and treeline, the
  calendar jumps to the season's middle date, cicadas and katydids in summer, few birds in
  winter). **DS-2 traffic sound**: a car passing on your right is mostly in the right speaker and
  drops in pitch as it goes by; "Other cars" slider in SOUND. **DS-4 + DS-6 sun and moon**: the
  moon's real phase, earthshine on its dark part, the moon by day, both discs at real size, and
  the SKY section's six 0-200% sliders. Say passed, or what is off.

- [taas] **Play the v2 updates** (2026-10-27): Configs at the terminal (save the robots on the floor,
  load them back in a new game, delete behind "I am sure"), goal 4 on the wall once the first three
  are met, logs of every size alike, Destroy all in the recycle bin, and Done keeping a half-built
  line. Then answer open questions 9-12 in `.claude/taas.md` section Robot factory v2:
  configurations, a fourth goal, uniform log sizes, most of all **9: goal 1 now takes about 30
  minutes** with a healthy shop (about 10 before), since medium planks fell from 65% to a third of
  the output: keep it, lower it, or make it 50 planks of any size? Overrule anything in its 15-row
  assumed table.

- [taas] **Play Robot factory v2** (shipped 2026-10-26; since 2026-10-27 the games list's first card,
  Robot Factory, which opens v2, with v1 under Version in its menu; built with no Q&A, as asked). Check: the planer running by itself
  from its hopper; the dump truck's tail tipping ten logs into the raw materials bin when it is empty;
  buying a robot at the terminal and watching it ride the elevator up, and sending one down; a
  robot's page: tap the main prompt, then a source and a destination on the floor; build lines in
  the sentence builder and reorder them (try "Recycle any sap logs" above and below "Only take medium
  logs"); a nonsense line and the slip figure. Then answer the eight open questions in `.claude/taas.md`
  section Robot factory v2, most of all **1: the word lists** (your prompt stopped before them; the
  four lists are a guess), **2: the long haul** from the raw materials bin to the planer's hopper
  (one robot carrying one log a trip cannot keep a stall stocked; two carrying six can), and
  **3: the truck only comes for an empty bin**, so an "Only take" robot that leaves logs behind stops
  the deliveries. Overrule anything in its 27-row assumed table.

- [taas] **Play the goals arc** (shipped 2026-10-21, `build 2026-10-21 12:04 UTC`; start over or a new
  save for a new factory, an old save counts as all goals met). Check: one stall and only slot 01 at
  the start; "Sell 50 medium planks" counting down and the sap extractor arriving in slot 02; goal 2's
  countdown, and starting over when satisfaction dips; the bench in 03; "Sell 25 sap" and the saw in
  04; a stall's Re-assign / Re-stock / Close and the zzz; the green dots; putting things in output bins
  for the robots; a plank in the planer's input bin jamming it under a robot; Prices in the menu. Then
  answer open questions 16-19 in `.claude/taas.md` (most of all **19: is $1 the default you want**? At
  $1 five of the eval's lessons change, operator-first is no longer a trap, and Tip 3 is no longer
  shown), and overrule what is wrong among the 31 new assumed rows (the ones most worth a look are
  listed in `.claude/plans/DONE/taasgoals.goals-arc.follow-up.md`).

- [cyoa2] **Try step 4 on two phones.** Host: Menu > Players > Invite a player.
  Guest: point the camera at the code, open the link, type a name, and show the
  code that appears to the host's camera; on the host, go back to the game's tab.
  It has only ever met two browsers on one machine. What only phones can answer:
  does Safari take the connection at all (inferred: yes, it is standard WebRTC);
  do two iPhones on one Wi-Fi find each other with no server (inferred: yes, by
  their .local names, not checked); does the camera's link open as a second tab
  that hands the code to the game's tab; and does a guest that locks its screen
  come back on the same line. Also overrule what is wrong in the new "assumed"
  table for step 4 in `.claude/cyoa2.md` (most worth a look: any guest may roll
  initiative, only the host rests or stands down; guests read the notes and
  ratings but cannot change them; a model's words reach a guest when the telling
  is done, not as they stream).

- [taas] **Play the robot factory** (Robot Factory's card, Version v1 in its menu, or `games/taas/?mode=robot-factory`)
  and overrule anything in its "assumed, not decided" table (`.claude/taas.md` § Robot factory
  mode); then say what comes after prompt engineering (its four open questions suggest the
  next rungs: context binders, an in-feed filter, a maintenance robot) and what the bays hold.
- [taas] **Answer the four open questions** in `.claude/taas.md` § Open questions:
  should a well-played year 1 be able to hit 240 (today only "stance + workshop,
  nothing else" does), one aggregate team level or a champions-to-skeptics spread,
  random events on top of the scripted story, and keep the planning-board look or
  restyle in Neon Arcade. Then overrule anything wrong in its "assumed, not decided"
  table; every number in the engine is a first-draft guess.
- [cyoa2] **Play a tale with only the script** (the default now: no key, no
  cost), then give Claude one area at a time in Settings and play on. That is
  the experiment you asked for. Rate passages with the thumbs as you go, open
  "Script's version" under Claude's, and read Menu > Compare at the end
  (there is a CSV). What I most need to hear: where the script is good enough,
  and where it is not.
- [cyoa2] **Every line the script speaks is mine and you have not read any of
  it**: the four jobs, six whispers, the greetings, small talk, place
  descriptions and the ending (tables `MAIN`, `WHISPERS`, `GREET`, `GANG`,
  `ABOUT`, `IDLE`, `ENTER` in the page's THE SCRIPT section). Rewrite freely;
  the suite checks shape, not wording.
- [cyoa2] Overrule what is wrong in the two new "assumed, not decided" tables
  in `.claude/cyoa2.md` (who runs the table; the script's adventure). The ones
  most worth a look: with only the script at the table **being seen is always
  a fight**; a night is slept **at the inn for a coin a head or in an emptied
  hideout**, nowhere else; **only things in the hideout can be searched**;
  what each whisper does once settled; and the pay (60 gold and 150 experience
  for the job, 75 for a whisper).
- [cyoa2] **Turn on the OpenAI voice and listen.** Settings > Voice > Narrator >
  "OpenAI voice (GPT api key)". If CYOA has your OpenAI key on this device a
  button offers to take it; otherwise paste it, then "Hear it". It has only
  ever met a stand-in here: **no request has gone to OpenAI**. What only your
  key on your phone can answer: does it sound like CYOA's (Cedar, the same
  direction); how long before the first sentence; does Pace change it; does
  the phone's silent switch mute it (inferred: yes, as it would CYOA's). The
  cost (the Costs button beside "Hear it") is an estimate on CYOA's figures,
  never set against an invoice.
- [cyoa2] Overrule what is wrong in the new "assumed" table for the paid voice
  (`.claude/cyoa2.md`, "The paid voice"). Most worth a look: the device's
  voice is **still the default**; **one sentence that fails is read by the
  device's voice** and only a refusal or three failures running hand it the
  rest (CYOA gives up at the first); **OpenAI only**, no ElevenLabs; the
  narrator dropdown's wording, which copies yours; and the words on the five
  dropdowns you asked to have shortened, which are mine: "Scripted" / "AI",
  "Off" for typed lines, "By hand" for the monsters.
- [cyoa2] **Hear it on your phone.** The narrator and the microphone have only
  ever met stand-ins: a headless browser has no voice and cannot listen. Four
  things only a device can answer. Does the opening speak on the first new
  tale after a fresh load in Safari? Which voice did it pick (Settings > Voice
  lists them best first; on an iPhone "Whatever this device is set to" may
  sound better than anything Safari lists)? Does a tap on the story silence it
  at once? Does the microphone work at all in your browser (it shows only
  where Claude reads the line)?
- [cyoa2] Say if the narrator should be **off** until asked for. It is on by
  default because CYOA's is; one tap on the speaker beside the story turns it
  off for good. Other calls in the same table that are yours to overrule
  (`.claude/cyoa2.md`, the second push's "assumed" table): it reads tellings
  but not dice lines; an answer interrupts, a beat waits; the words do not
  wait for the voice; no microphone at the script's table.
- [cyoa2] First play with a real key. Step 3's Game Master has only ever
  answered a stand-in server: no request has been sent to the live API, and
  nothing has been tried on a real iPhone. While there, read the older
  "assumed, not decided" tables in `.claude/cyoa2.md` (no reactions, half
  cover, the script never strikes the fallen, a beaten party wakes at the inn)
  and overrule any that are wrong.
- [cyoa] Say yes or no to a two-line fix in CYOA's client: a reply with no
  words after a tool round is echoed back as an empty turn, which is expected
  to fail that turn (rolled back, nothing lost) where one nudge would have
  saved it. CYOA2 already carries the fix. Not reproduced live.
  `.claude/cyoa.md` § Known, not fixed.

- [phasic·IP] USPTO clearance search for "PHASIC" before filing:
  https://www.uspto.gov/trademarks/search — check live + dead marks in
  Class 9 (downloadable game software) and Class 41 (online game
  services; the web version is arguably 41). Also search the Apple App
  Store for "Phasic" directly. Known name-adjacent actors to clear
  against (found 2026-07-31): **Phasic Labs** (UK indie game developer,
  made "Guide The Light"), **phasicfun.com** (web games portal),
  Mattel's **PHASE 10** family (huge mark, different word but same
  aisle). Gameplay mechanics are not trademark territory — the name/
  logo/slogan are.
- [phasic·IP] Decide: self-file via USPTO TEAS ($350/class base fee, +$200/class
  for a custom goods description; ~4.4 months to first action, ~10-18
  months to registration) vs engage an IP attorney (typ. $500-2000 +
  fees — recommended for the clearance opinion given Phasic Labs).
  Decide filing entity (you personally vs an LLC). Consider filing the
  logo mark too once the 2x2-gem icon ships (phasbrand). File
  intent-to-use (1(b)) now if the App Store launch is months out.
- [phasic·IP] US copyright registration of the game (copyright.gov eCO,
  ~$45-65) — protection is automatic without it, but registration
  before/soon after publication unlocks statutory damages + fees in
  infringement suits.
- [phasic·IP] Reserve the app name "Phasic" in App Store Connect as early
  as possible (name reservations are first-come within Apple's rules; the
  name is unique across the entire App Store — have a backup like "Phasic
  Gems"). *Amended 2026-08-01: the enrollment half is already DONE — the
  account is active (Team `TT479XD8ZL`, distribution cert to 2027-05-10)
  and has shipped TestFlight builds via rn-ios-flightdeck. The reservation
  is step 3 of flightdeck's `apple-app-setup` per-game checklist, handed
  to you in full (with the build + playtest steps) in
  `.claude/plans/DONE/phasport.rn-flightdeck-ios-app.follow-up.md` — the
  app itself imported preflight-green 2026-08-02.*
- [phasic·IP] Source visibility. *Decided 2026-08-01: keep Phasic's source
  public until the App Store submission nears — Pages keeps serving the
  web version, the license carve-out stands, and the iOS copy lives in the
  already-private rn-ios-flightdeck repo. Revisit at submission time
  (going private then = its own plan: Pages restructure / built-output
  only).*

### AGENT-OPP: break-writer (proposed 2026-10-10, not built)

- **What:** an agent that reads a page (or a diff) and writes a negative-test
  break list for it, one-line changes that each delete a rule the page is
  supposed to keep, in `negtest-batch.py`'s JSON format, **without being shown
  the suite**. Then `negtest-copies.py` runs the list and the session writes
  rows for what came back MISSED.
- **Why:** CYOA2 step 3's suite was written by the same hand as the code, in
  the same hour, and was green at 390 checks while 129 of 335 first-pass breaks
  passed it. The breaks were also written by that hand, which bounds what they
  can find. A reader with no stake in the suite is the cheap independent check.
- **Tools:** Read, Grep, Bash (to validate that each `old` anchor is found
  exactly once). No write access to the page or the suite.
- **Draws on:** `.claude/tests/README.md` § Rules a check has to clear,
  `.claude/scripts/README.md` (negtest-batch, negtest-copies), the game's
  context file.
- **Decision for Zack:** worth a `.claude/agents/` home in this repo (it has
  none today), or keep it as a prompt in the tests README?

## Next

- [combat-sim] **A cut lands when the blade reaches the body** (CS-5; *Decided 2026-11-04,
  backlog refinement: "land on the blade"*). Today `tryHit()` deals damage on the first in-reach
  tick of the active window, so three of ten cuts land with the blade 0.26-0.33 m clear of the
  body (shomen's tip still overhead). Every attack row, both fighters; the parry and the AI's
  parry lead follow the new contact; re-measure the signed-off ladder and report any change. Open
  design question for the plan: a contact moment per `ATTACKS` row (lean) vs blade maths in the
  engine. **CS-2 has landed**: re-derive counts from 96 checks and 32 + 24 breaks. Spec and checks:
  `.claude/combat-simulator.md` § Backlog (blade at contact), CS-5. Plan-shaped: draft via
  `/zmh-producer:backlog-plan-gen`.

- [driving-sim] **The player picks their car and its colour** (DS-9; *Decided 2026-11-04*:
  "car + colour"). Car and Colour rows in settings, saved, over the six kit bodies and twelve
  kit paints the page already carries; the default stays the blue sedan so old saves look the
  same. Open for the plan: whether each body brings its own physics (handling was signed off on
  the sedan) and its own cockpit eye point. DS-8 (weather) has landed, so this is ready for
  `/zmh-producer:backlog-plan-gen driving-sim`. Spec: `.claude/driving-simulator.md` DS-9.

- [driving-sim] **A median on the 6-lane road** (DS-10; *Decided 2026-11-04*: "add a median",
  overruling the first build's undivided `highway6`). A grass median (rural 65 mph class, no
  kerbs), opening and closing over the class change. Open for the plan: its width, and a
  page-side constant vs a zmh-3d road-kit field. Weather's snow reads the road class in the
  shader; DS-8 has landed, so this is ready for `/zmh-producer:backlog-plan-gen driving-sim`. Spec: `.claude/driving-simulator.md` DS-10.

- [driving-sim] **Trees: the structure pass** (DS-12; *Decided 2026-11-04*: tree-expert items
  1-3 only). A twig shell on winter crowns, more limbs at staggered heights, and a tapered leader
  on street trees. Spring stays byte-identical, and the tree-expert agent re-reviews the
  after-shots. Weather's snow settles on the limbs (a shader term); DS-8 has landed, so this is
  ready for `/zmh-producer:backlog-plan-gen driving-sim`. Spec: `.claude/driving-simulator.md` DS-12.

- [phasic] Endless launch-board weighting: endless (73+) never draws the
  launch template (block-8 curriculum only, by construction). Decide a
  weighting and wire it in — unblocked 2026-08-29 by the block-8 audition
  passing. Plan-shaped: draft via `/zmh-producer:backlog-plan-gen`.
  Source: `.claude/plans/DONE/phasacro.acrobatics-block.follow-up.md`.

## Later

- [taas] **Demand in the robot factory** (the CD, 2026-10-16: "Will deal w
  this later"). Customers come one every 8-16 s whatever happens. Should fewer
  come when customer satisfaction is low, and more when it is high? That would
  also break the slide where a long line drops satisfaction, prices fall with
  it and the money for instructions never comes. Needs the CD's design first.
  Source: `.claude/taas.md` § Open questions for the CD (factory), 3.

- [cyoa2] Trace why section T's **Continue row loses its key** across the
  reload when three whole suites run at once (16 times in the 2026-10-13
  negative-test pass; it passes on a quiet machine). Until then a break
  "caught" only by that row, or by section 2's pairing under the same load, is
  noise, not a catch (`.claude/cyoa2.md` § Tests, the second pass).

- [driving-sim] **The look follows the calendar within a season** (DS-13; *Decided 2026-11-04*:
  backlog it, Later). Leaves come out in late March and April, colour peaks in late October,
  and trees are bare by December, instead of one look per season. After DS-8 and DS-9. Spec:
  `.claude/driving-simulator.md` DS-13.

## Colony Sim

A dedicated section by the CD's request (2026-11-26): the whole roadmap of the new
**Colony Sim** game (`games/colony-sim/`, phase 1 first draft shipped 2026-11-26) lives here as one list, in
build order, instead of being spread over the buckets. Each step ends in a page the CD
plays; from CS-2 on, also a headless report over many seeds. Design, the CD's decisions
and every call made for them: `.claude/colony-sim.md`.

- [colony-sim] **Play the phase 1 first draft** (Needs Zack; built 2026-11-26 on the CD's
  "use your best judgment"). Live at tythos.com/games/colony-sim/. Watch a colony from landing to
  the phase 1 screen (about 13 game days, 1.5 h at 4x); follow each founder; try the goals board
  and "Do now" / "Later" on someone tired, then again after they learn their lesson. The calls
  made for you are listed in `.claude/colony-sim.md` § Calls made while building; the known
  limits (people walk through walls, no animals you can see) are in § Known limits. Say what
  is off, and what phase 2 should be when you are ready. Design:
  `.claude/colony-sim.md`: four immortal
  founders (leader, gatherer, hunter, architect) with perseverance; Sims-like meters on the
  CD's 0 / 50 / 80 / 100% scale; lessons learned by trial and error at an INT/WIS rate;
  refusals; goals board (A) and list reordering (B), direct orders (C) unlocked later; a
  1 km x 0.7 km island, 30-minute days at 1x-16x; separate source files built into one page,
  hand-written WebGL2; seeded, replayable, measured headless (30/30 seeds finish phase 1,
  median day 13).
- *The CD's first feedback on the draft (2026-11-26), to be planned with
  `/zmh-producer:backlog-plan-gen colony-sim`. The CD's answers to the questions asked
  that day are written into each entry.*
- [colony-sim] **Playtest the real sky** (shipped 2026-11-27, see `DONE.md`). Watch day 1 from
  landing into night at 4x-16x: the sun rises on the right of the default view, a little north
  of east, and orbiting never moves it against the land; at night, stars, the Milky Way, the
  thin crescent after sunset and the planets; jump ahead to the full moon around day 14; the
  fire still glows and the settlers stay readable on a moonless night; the ⓘ Sky section and
  its licence link; on the phone, whether the stars read. Calls to overrule (all in
  `.claude/colony-sim.md` § Calls made while building): 15°S 150°W, day 1 = 5 July 2027,
  frame +x east / −z north, no constellation lines, the night ambient floor and the two
  gains. Known: at nautical twilight the glow ends in a hard edge away from the sun; that is
  the zmh-sky kit (single scattering), not this page. Review:
  `.claude/plans/DONE/colonysimc.zmh-sky.follow-up.md`.
- [colony-sim] **Playtest the zmh-vfx campfire** (shipped 2026-11-27, see `DONE.md`; live at
  `build 2026-11-28 04:25 UTC`). At night, zoom in on the built fire and orbit it: a soft rising
  flame that narrows and cools to red, sparks drifting up and twinkling, the stones and logs
  showing through its base, the ground and settlers lit as before. By day, whether the additive
  flame still reads over sunlit grass (it is paler than the old boxes; the knob is the module's
  `flames.alpha`). At 16x the flame keeps its own pace; on the phone, the frame rate near the
  fire. Review: `.claude/plans/DONE/colonysimd.zmh-vfx-campfire.follow-up.md`.
- [colony-sim] **Playtest the zmh-anim settler motion** (shipped 2026-11-28, see `DONE.md`; live
  at `build 2026-11-28 18:44 UTC`). At 1x follow a walker: feet stay put while on the ground, no
  knee pops, a turn eases in over a step. Starting off and stopping lean the body a little; a
  standing turn to face a job is a few shuffled steps. At 2x walkers walk briskly (only a hurrying
  settler runs); at 4x feet still plant, like sped-up film; at 8x-16x the sliding cycle as before;
  paused, a walker freezes mid-stride. Into and out of chop, sit, eat and sleep without a jolt; on
  the phone, the frame rate. Calls to overrule: the time-lapse cap at 4x, work poses on real-time
  tempo, the standing pelvis height left at 0.92 (the kit suggests ~0.985, less crouch). Review:
  `.claude/plans/DONE/colonysime.zmh-anim-motion.follow-up.md`.
- [colony-sim] **Playtest the skinned-mesh settlers** (shipped 2026-12-04 on the CD's call, "Use mesh
  for colony sim"; `build 2026-12-04 00:55 UTC`). The four founders are zmh-anim's skinned mesh v1 (the library's
  tunic, workwear, ranger and castaway looks in Colony Sim's colours), posed on the GPU; capsules
  stand in for the first second or so while the skins build. Follow each settler close in: the
  body bends cleanly at elbows, knees and hips through walking, chopping, sitting and sleeping;
  Ada's tunic hem follows her thighs; the axe, pick, hammer and spear still sit in the hands.
  Zoomed out, whether 4 x ~35,000 vertices costs frame rate on the phone. Calls to overrule: which
  preset each founder wears (Ines barefoot in knee-length trousers), the capsule stand-in while
  building. Context: `.claude/colony-sim.md` § The bodies.
- [colony-sim] **Playtest the hand tools** (shipped 2026-12-04, "Incorporate into colony sim";
  `build 2026-12-04 19:36 UTC`). The settlers' tools are zmh-3d's modern steel axe, pick, hammer, knife, spear and
  sharpening puck at real size, and every job with one (chop, mine, pick stones, build, fish,
  forage, set a snare, cook, sharpen) is zmh-anim's tool use v1, with hands closed on the grips
  and a bare-handed version where the tool was taken. Follow a settler close in at each job: the
  axe bites the trunk, the pick lands on the rock, the sharpener stands at the bench's long side
  with the axe on it, the builder nails at a board on trestles, the cook sits on a log. Calls to
  overrule: the board-on-trestles and log-seat props, the bench lowered to 0.82 m, the fisher striking
  at a water line 12 cm below the feet whatever the shore's height. Context: `.claude/colony-sim.md`
  § Tools in hand.
- [colony-sim] **Playtest wood, stone, seats and the call** (shipped 2026-12-05, Needs Zack; the CD's
  fix list of that day, three answers: the boat lands and play goes on, lean-tos only, the seats are
  learned). Watch a settler fell a tree and come back for its pieces over later trips; walk the camera
  along the storage deck (8 ft logs stacked by size); look at the lean-to (one slope to the ground
  behind), the log seats and who sits on the ground before them; finish phase 1 and press the
  blinking phone. Every size and rate is assumed: list in `.claude/colony-sim.md` § Calls made while
  building. Not done: no duck pose under a raised limb; nothing uses the crate's tools yet.
- [colony-sim] **Playtest limbing and carrying** (shipped 2026-12-06, Needs Zack; the CD's playtest:
  logs impaling the carrier, limbs cut off in reach and seen falling with dust, rocks morphing). Follow
  a gatherer to an oak: the limbs under 2 m come off one at a time (each drops with a puff of dust),
  are cut into pieces where they lie and carried home on the right shoulder (long logs) or in the
  arms (short ones and stone); then the tree is felled. Calls to overrule (all in `.claude/colony-sim.md`
  § Calls made while building): the 2 m reach, the 60 m search for another oak with low limbs before
  felling, the straight drop, shoulder logs over 1 m on the right. Known: every oak on seed 1 has all
  its limbs under 2 m, pines none, so it is "limb every oak, fell every pine"; the stack fills with
  sticks; phase 1 now takes 0.1-1.8 days longer (median).
- [colony-sim] **Try the new speeds** (shipped 2026-12-05, Needs Zack). 1x, 10x, 100x, 1000x (keys 1-5):
  at 1000x a game day passes in about 2 real seconds and the stars wheel. Calls to overrule: legs and
  work swings play at most 4x as fast, so above that settlers glide and finish jobs in fewer swings;
  wind, waves and the flame stay on real time; the night skip still lifts only 1x (to 16x).
  Context: `.claude/colony-sim.md` § Architecture notes, Game speed.
- [colony-sim] **Look at the trodden ground** (shipped 2026-12-05, Needs Zack). Run a few days and
  look at the camp: the yard between the huts, storage and food store wears to soil where the
  settlers walk, faint lines run out to work, and unused ground grows back. Calls to overrule: the
  rates (`TUNE.wearPerM`, `wearRegrowDay`) and whether walking should prefer worn ground so tracks
  reinforce into single paths (not done; it would change routes). Context: `.claude/colony-sim.md`
  § The materials, Trodden ground.
- [colony-sim] **Try Low on the phone** (shipped 2026-12-05, Needs Zack; "on my phone i can get as low
  as 13 fps"). Settings > Graphics is now High / Medium / Low only, nothing read from the device, a
  new player on Medium (assumed). Low: 1x pixels, no full-leaf trees near the camera, plants simpler
  sooner, thin near grass, plainer ground, no loose stones; about 8x cheaper than the old Low in
  software GL, not measured on a phone. Turn on Settings > Show performance and report the fps. To
  overrule: Medium as the default, Low's 1x canvas (soft on a 3x screen; 1.5 is the next step), and
  every number in `.claude/colony-sim.md` § Graphics levels.
- [colony-sim] **Review the materials** (shipped 2026-12-05, Needs Zack; "improve appearance of
  materials like lumber, rocks (various sizes), sandy beaches, and buildings ... I will review it all
  in the morning"). zmhstudio's new zmh-materials kit (library: `library/materials/README.md` in
  zmhstudio) in Colony Sim: a textured ground (dry and wet sand, turf, soil, gravel, basalt), basalt
  boulders, stumps, loose stones, logs, and every building going up part by part. Every call was
  assumed: the list is in `.claude/colony-sim.md` § The materials and zmhstudio
  `.claude/plans/zmhmat.materials-kit.md`. Open: the far meadow reads flat and bright; ~300 draw
  calls for the camp, not tried on a phone (in software GL near views are 1.5-6x the old frame);
  both huts the same cabin.
- [colony-sim] **Playtest the zmh-flora plants** (shipped 2026-12-04, "improve foliage... then import
  into colony sim"; `build 2026-12-05 00:43 UTC`). The trees are zmh-flora's oak, Scots pine and coconut palm (two of
  each, scaled to each tree), the berry bushes red currants that lose their berries as they are
  picked (full, half, bare), and meadow grass blades grow round the camera's target once it comes
  within about 65 m; everything sways in a trade wind from the east-south-east. They grow in the
  first 10 seconds or so (boxes until then). Look from the default camera, zoom down to a settler at
  work in the oak wood, orbit a bush before and after it is picked, and watch the wood at dusk; on
  the phone (the low preset), the frame rate in the wood. Calls to overrule: the grass coloured from
  the terrain rather than the meadow's own green, no grass blades from the default 70 m camera, the
  wind direction, desktop on the high preset. Known: a settler in the wood can be lost under the
  crowns from above (no canopy fade). Context: `.claude/colony-sim.md` § The plants. The kit and its
  library: zmhstudio `plugins/zmh-flora/`, `library/flora/`.
- [colony-sim] **Build from zmhstudio plugins: move Colony Sim's own blocks upstream** (CD,
  2026-12-06; ADR `.claude/adr/0001-colony-sim-built-from-zmhstudio-plugins.md`). Every building
  block (mesh, texture, plant, figure, motion, tool, effect, sky, sound) comes from a zmhstudio
  plugin, vendored unchanged; a new one is built in the plugin first, with its library entry and
  tests. Colony Sim is the plugins' testbed. Still Colony Sim's own, in order of readiness:
  1. **zmh-anim moves.** *Done 2026-12-06 for the stationary acts* (sleep, collapsed, squat, talk,
     look, bathe, eat and sit on the ground or a log, cross-legged by habit): vendored by
     `tools/vendor-anim.mjs`, `.claude/colony-sim.md` § Motion. *Done 2026-12-06 for setting a
     load down and the carrying arms*: zmh-anim's `carryArms` and `setDownArms` (moves version 3),
     worn on the gait. *Done 2026-12-06 for fallen logs and low limbs*: a walk across a piece lying on the ground or held up off it plays zmh-anim's pass for its height, and a standing tree's limb at head height is ducked under (`.claude/colony-sim.md` § Crossings). *2026-12-07*: trunks and loose rocks are walked round (§ Walking round trunks and rocks; a boulder is walked round, not stepped onto: assumed, not decided). *2026-12-07*: rock ledges on new islands (the island kit's version 2), stepped up, climbed up and down or walked round (§ Rock ledges). *2026-12-07*: steps up the scarp, a goals-board job the leader adds after phase 1, built from the scarp's own rock, climbed with zmh-anim's stairs made for the flight (moves version 5) and taken by the router where quicker; the hunter goes up them to look out (§ Steps up the scarp). The shore steps were dropped (the CD, 2026-12-07): the settlers bathe and fish from the landing beach. **The CD's answers (2026-12-06):**
     - **Obstacles, all four kinds:** fallen logs (step over a thin one, vault a waist-high one),
       low branches across a path (duck at head or chest height, crawl at knee height), rocks and
       ledges (step up, mantle a high one) and steps the settlers build themselves (stairs; a
       building job on the goals board, for example up to a lookout or down to the shore).
     - **Routing: shortest with a cost.** Each obstacle adds the time its move takes plus a little
       for effort, and a settler takes whichever way is quicker overall (a duck is cheap, a mantle
       dear).
     - [x] **Bathing: wade into the sea.** *Done 2026-12-06*: each bather wades to where the sea is
       0.55 m times their height deep and washes in zmh-anim's version 2 `bathe` (`.claude/colony-sim.md`
       § Motion).
     - **Chairs: not yet.** Log seats and the ground serve phase 1; `sit-chair` waits for furniture.
     - [x] **Washing at the pier's depth.** *Done 2026-12-08*: zmh-anim's moves version 9 makes `bathe`
       for the water's depth (0.55-1.4 m of a figure 1 tall), so a settler down the pier's ladder, in
       0.9-1.3 m of sea, washes at the surface rather than under it (`.claude/colony-sim.md` § Motion, A
       wash at any depth). Next upstream: a swim, for the pond, which is too deep to stand in.
     - [x] **A swim in the pond.** *Done 2026-12-08* (the CD's four answers: a head-up breaststroke and
       treading water; in by wading to the chest and pushing off, out by swimming until the feet touch
       and standing; a lap round the pond, a tread and back; a weak swimmer stays where she can stand):
       zmh-anim's moves version 10 (`swim`, `tread`, `swim-off`, `swim-stand`), played by the explore
       trip's "swim in the pond" (`brain.js pondSwim`, about 1.5 game hours in the water); Ada wades in
       to the chest and washes there (`.claude/colony-sim.md` § Motion, A swim in the pond).
  2. [x] **Vendor zmh-anim `lib/gait.mjs`** in place of the locomotion in `src/rig.js` it was
     extracted from. *Done 2026-12-06*: the kit reproduced Colony Sim's locomotion bit for bit before
     two deliberate changes (tool work and moves hold the gait; the lean and the 10x sliding feet keep
     the bare ground under fallen logs, the kit's new `terrain`). `.claude/colony-sim.md` § Motion.
  3. [x] **Rough-hewn stones** (`src/stones.js`) into zmh-materials. *Done 2026-12-06*: zmh-materials'
     `lib/hewn.mjs`, vendored as `mat-hewn.js`; its hash fix makes every stone its stated size.
  4. [x] **Firelight** into zmh-vfx beside the campfire it lights. *Done 2026-12-06*: zmh-vfx's
     `campfire-boxes.mjs` (vendored by `tools/vendor-vfx.mjs`) gives the light and its GLSL, term for term
     the code it replaced; a drive row checks the ground it lights.
  5. [x] **The island** (`src/island.js` terrain generator; water, sea floor and far water in
     `src/render.js`). *Done 2026-12-07*: zmh-3d's island kit (`island/lib/terrain.mjs`,
     `water.mjs`, `rng.mjs`), vendored as `src/island-*.js` by `tools/vendor-island.mjs`; the same
     islands bit for bit and the same water shaders. **Assumed, not decided** (the CD's "use your best
     judgement"): the home is zmh-3d, and the water goes with the island, not to zmh-materials.
  6. [x] **Ambient sound** (`src/audio.js`) once zmh-synth is built. *Done 2026-12-06*: zmh-synth's
     first runtime module, `lib/ambient.mjs` (the same sounds baked to samples, a seeded scheduler, a
     small WebAudio player), vendored as `src/synth-ambient.js` by `tools/vendor-synth.mjs`; `audio.js`
     keeps the context, the mute and the master. A drive row checks the page hands it numbers.
- [colony-sim] **Phases 2 and 3: the rowboat, the pier, exploring, paths and a camp by fresh water**
  (the CD's brief, 2026-12-07; not started; plan and open questions below). The brief, verbatim:
  > I think it's realistic enough to have settlers initially bathe and fish directly in the ocean near
  > where they initially land. Let's add a row boat that brings them (any settlers and their equipment)
  > in from ocean to base camp landing area. This beach must always be suitable as a place where the
  > boat can easily park from the water onto the land, which means it's also necessarily a suitable
  > spot spot for them to enter the water for fishing or bathing as needed. There can be one person
  > always on the boat rowing, and that person can take the boat away when they are done unloading.
  >
  > In phase two, one of the things they can build with logs and planks is a simple pier with a ladder
  > that facilitates things like fishing in slightly deeper water with spear or in later phases with a
  > net (which they will be able to create with rope from plant fibers, rope can be used in phase one
  > also to bind logs together when basic stacking/tension/pressure methods are not sufficient for
  > holding a log structure together.
  >
  > In phase two, let's add a goal of exploring the island to see if they can find freshwater, like a
  > pond or stream with running freshwater that would provide A place to swim for recreation which
  > could increase fun and comfort and sanity or whatever, also, they could bathe here and and get
  > cleaner than bathing in the ocean, but one of their goals in the beginning of phase three will be
  > to create three shower stalls. that have a water reservoir above that is filled via bucket and a
  > wooden hand lever can be used to turn off or on the water valve at the top, which when open, let
  > water flow through a piece of wood with holes drilled in it using the hand drill (that should come
  > in the phase two boat).
  >
  > Face two should focus on exploring in order to identify points of interest, like freshwater pond,
  > waterfall, cave, clusters of harvestable food sources (lets have a few varieties: raspberry
  > bushes, blueberries, bananas), etc. Once one of these POIs has been identified, it is made known
  > to the leader and they begin working on clearing a nicer path from base camp to P.O.I, in order to
  > make travel to and from easier. Clearing the past might involve removing low-hanging branches from
  > trees or clearing away other foliage like bushes. Then the path can be hardened to prevent grass
  > from growing there by using tools like a hand tiller and rake to dislodge grasses from the dirt and
  > cleared them away, leaving only dirt, then spread gravel and compact it with a tamper. Any tools
  > that I mentioned that they don't already have should naturally arrive on the boat for the phase
  > where they are intended to be used, and retroactively include this in games that have already
  > started. The final step for the pathways can be to put logs along the left and right edges of the
  > gravel path.
  >
  > So with phase two, they can start by building a small pier/dock area, and others can explore for 5
  > POIs (fresh water area, & 4 harvestable flora areas), and build pathways to different POIs. Once
  > they find freshwater source, they will build gets using planks and rope in order to carry potable
  > water back to camp
  >
  > Phase 3 can begin with creation of a main camp near the freshwater source with a campfire,
  > showers, & cabins. They can choose to sleep on the ground near this freshwater source, instead of
  > having to travel back-and-forth to the original base camp in order to save travel time at the
  > expense of discomfort.

  The CD's addition (2026-12-07), verbatim:
  > Phase 3 should also include upgrading the sleep lean-tos into cabins at the shore (build 2 cabins
  > first and then deconstruct/ reclaim materials from the lean-tos). The beach camp will still be used
  > as a main camp site focused on fishing and ocean related activities (gathering salt water for use in
  > certain things, first will be to extract salt for food improvements, preserving meat, and more
  > (later)). Also it makes sense to have a nice camp or small village or something near the shore. to
  > welcome and train new settlers with lessons on the ways of the island.

  Where it meets the game as it is (2026-12-07): the founders start on the beach (no boat yet); phase 1
  ends with the call, and a boat (unmodelled) lands four newcomers, rations and the phase 2 tool crate
  3 hours later; the hunter already explores for the pond in phase 1 and the settlers swim there, and
  the steps up the scarp wait on it; huts and beds were moved to phase 2 (2026-12-05); berry bushes
  exist (one kind). **The CD's answers (2026-12-07):** one rowboat for every trip (the founders on
  day 1, the call's newcomers, rations and tools, every later delivery), its rower taking it away once
  unloaded; **phase 1 exploring stays** (the hunter may find the pond in phase 1, as now; phase 2's
  exploring goal finds what is still unfound); **four points of interest**, fresh water and one patch
  each of raspberries, blueberries and bananas ("I miscounted... 4 pois is fine"); **huts and beds
  become phase 3's cabins** (no separate huts). Proposed steps, each one shippable, every new block
  plugin-first (ADR 0001):
  1. **The rowboat and its rower** (*done 2026-12-07*): zmh-3d's boats kit and island v3's beach,
     zmh-anim's `row` and `sit-boat`; the founders row in on day 1 and the call's newcomers the same
     way, walking up the boat and over its bow; the crate is set on the sand; the boatman rows off.
  2. **Rope from plant fibres** (phase 1) (*done 2026-12-07*): sennit rolled from palm husk fibre at
     the fire (zmh-anim's `make-rope`, on a log or cross-legged), three lengths a sitting, by the leader
     and the architect; a builder lashes each lean-to's post tops and the drying rack's A-frame heads
     standing at the joint (`lash`); zmh-materials' `lashMesh` draws them, coils in storage.
  3. **The phase 2 boat's tools**, retroactive for started games (*done 2026-12-07*): a brace and bit
     (the hand drill), a twist tiller, a bow rake and a hand tamper as zmh-3d hand tools v2, with
     zmh-anim's tool use v2 acts `drill`, `till`, `rake` and `tamp`; in the call's crate, and in an
     older save's crate that had already landed. The buckets' makings (planks and rope) are step 7's.
  4. **The pier with a ladder** (logs, planks, rope): spear fishing in deeper water from it; the net
     later (*done 2026-12-07*: zmh-3d hand tools v3 and zmh-anim tool use v3 and moves v8 first; planks
     ripped and planed at the tool bench from large logs; the leader puts it on the board once the
     crate has landed; posts driven wading, the deck laid from the beach out, a ladder off the end;
     the hunter gigs off its end (`fish-deck`, a better catch) and a wash goes down its ladder and up;
     `.claude/colony-sim.md` § The pier).
  5. **Exploring for the four points of interest**: fresh water and a patch each of raspberries,
     blueberries and bananas (zmh-flora); the waterfall and the cave too, outside the four; each one
     found goes to the leader (*done 2026-12-07*: zmh-flora v2's raspberry, blueberry and banana
     first; three patches placed on every island; the hunters scout unseen ground once the crate has
     landed and the leader has put exploring on the board; a patch found is known once its finder
     has told the leader at the fire; foragers pick known patches when the bushes near camp are bare;
     the waterfall counts with the pond, and the cave is left to CS-6, where caves are;
     `.claude/colony-sim.md` § Exploring).
  6. **Paths to them**: clear limbs and bushes, till, rake, gravel, tamp, logs along both edges
     (*done 2026-12-08*: once the crate's tiller has come the leader puts a path to each known place on
     the board; 8 ft stretches from the yard's edge, each cleared of the limbs over it and the bushes
     on it, tilled, raked, a slab broken into gravel, raked out, tamped and edged with two small logs;
     a tamped path walks quicker; the paths wait while the food store is low and come after every
     other build, which the pier showed they must; `.claude/colony-sim.md` § Paths).
  7. **Water** (the CD's answers, 2026-12-08: a thirst meter; coopered buckets, one in each hand, the
     architect makes them and anyone fetches; the founders bring some water, then desalinate sea water
     by boiling it and catching the steam on an angled leaf that drips into a container; collapse at 0,
     as hunger; full to empty in 2 days), in two steps:
     - 7a. **Thirst, the cask and the still** (*done 2026-12-08*: zmh-materials' vessels first, a
       coopered bucket and cask, an iron pot, a cup and the still, whose leaf drips into a cup, bucket
       or cask; zmh-anim moves v11's `drink`, `drink-water`, `fill` and `pour`; a thirst meter on the
       CD's scale with its lesson "drink before going out"; 30 L landed in a 50 L cask by the fire; the
       still's pot filled at the sea and set on its hearth at the fire's edge, boiling into the cask, and
       a second still once the call's crate has landed, both pots carried down in one trip;
       drinking from the hands at the pond for whoever is near it; `.claude/colony-sim.md` § Water).
     - 7b. **Buckets** (*done 2026-12-08*: zmh-anim moves v12's bucket carries and zmh-materials'
       bucket being made, zmhstudio 8ba7736; the leader puts a pair on the board once the pond is known,
       the architect coopers them from a plank and rope each, and pond water is fetched only when the
       camp's state calls for it, a dry cask or no fire, so in an ordinary game it never is (the CD's
       expectation); another pair when two go to the pond with none to carry; `.claude/colony-sim.md`
       § Buckets). **Still to do, by the CD's call:** the leader takes the stills down once he sees
       buckets doing better (carried to item 8).
  8. **Phase 3, the main camp by the fresh water**: a campfire, three shower stalls (a bucket-filled
     reservoir, a wooden lever on the valve, a drilled rose), cabins, and sleeping rough there to save
     the walk. **The CD's answers (2026-12-08):** begun once the pond is known and the first pair of
     buckets is made, the leader putting it on the board; whoever works out there sleeps at the camp
     nearer their day's work, on the ground by the pond fire until it has cabins; cabins at both camps
     (the pond camp's here, the shore's two in item 9); the fire and sleeping rough first. In three steps:
     - 8a. **The fire and sleeping rough** (*done 2026-12-08*, no plugin change: the campfire build, the
       zmh-vfx flame, the moves' sleep on the ground): a place for it found on every island, the leader's
       goal "A camp by the pond" ahead of the paths, a settler nearer the pond fire at night sleeps rough
       by it (going home to bed after a rough night under 55%, unless too tired for the walk), rests and
       heads back there, and a daytime exhaustion sleep is a nap; `.claude/colony-sim.md` § The camp by
       the pond.
     - 8b. **The three shower stalls**. **The CD's answers (2026-12-08):** the bather fills it (whoever
       wants a shower carries a pair of buckets from the pond, climbs and tips them into the tub; one fill
       is one shower); a shower cleans to 100% in about 15 minutes, +5 mood, the swim staying the fun one;
       everyone uses them by choice (once built, a settler due a wash walks there from anywhere if they
       think it worth the walk, a lesson they can learn); two runs:
       - 8b-i. **The stalls designed, put on the board and built part by part** (*done 2026-12-09*,
         zmhstudio 2ae0570: zmh-materials' `tubMesh`, `tubValve`, `showerInfo`, the `shower` structure):
         three stalls 7-14 m from the pond fire on every island, the leader's goal "Three shower stalls"
         once the pond fire is built, ahead of the paths, built by the architect from this camp's logs and
         slabs with the tubs coopered of two planks and a rope each; `.claude/colony-sim.md` § The shower
         stalls.
       - 8b-ii. **Filling them and showering** (*done 2026-12-09*, zmhstudio 0e8c777: zmh-anim moves
         v13, `fill-tub`, `lever`, `shower`; the stall's ladder moved 0.18 m off its posts for toe room).
         The leader asks for a pair of buckets for the stalls once they are built and a settler carries a
         pair out; a settler due a wash within the walk they think a shower worth (the lesson
         "A shower is worth the walk", 120 m learning toward 450 m from the showers taken) takes the pair to
         the pond, fills them, climbs the ladder a bucket at a time and tips each into a tub, opens the
         valve, showers 15 minutes (clean to 100%, +5 mood), shuts it and leaves the buckets by the stalls;
         the tubs' water and valves are in the save and the valve is drawn open while the water runs;
         `.claude/colony-sim.md` § The shower stalls.
     - 8c. **The cabins at the pond camp**. **The CD's answers (2026-12-09):** how many is **by need**
       ("Demand based, like how many settlers are working near enough to there regularly, leader observes
       and identifies the need for new lodgings and adds it to the task board. Also other settlers might
       wish they had a cabin there and mention it to the leader which either gets it on the leaders radar
       (if not already there) or increases the perceived priority for it. Ultimately i want this sim to be
       driven in this kind of way so things unfold naturally based on the situation."); a bed goes to
       whoever is nearer the pond at bedtime, first come, the rest sleeping rough; the kit's beds with a
       bed's rest; built of **posts and log infill** (piece-sur-piece: grooved posts every 8 ft, 8 ft logs
       slid down between them; 16 x 12 ft asked, 16 x 10 built, four beds), since the camp's logs are 8 ft at most. Two runs:
       - 8c-i. **The need, the offer and the cabin built** (*done 2026-12-09*, zmhstudio 475e35c:
         zmh-materials' `postcabin`, 10 x 16 ft, the 12 ft width assumed down so no rafter is over 8 ft):
         the leader counts the nights slept rough at the pond and offers a cabin at 8 in 7 days, a
         settler after a rough night wishes aloud to the leader (a night more toward it, or the cabin up
         the board past a goal not begun), and the cabin is built part by part of the camp's logs, its
         four beds costing what the kit's bed is made of; `.claude/colony-sim.md` § The cabin by the pond.
       - 8c-i½. **Set a load down when a need takes over** (*done 2026-12-09*, the CD's call: "fix next";
         Colony Sim only): a haul interrupted by a need, the walk home at dusk or a "Do now" sets its logs or
         stone down where the settler stands, held for the haul, and the haul resumes by walking back and
         picking them up; a last leg of 15 game minutes or less is finished first; food and buckets stay in
         hand. Hours carrying a load through a need went from 731-1,139 a game to 0 and the lowest thirst
         meter from 0-43 to 18-48 (seeds 1-12); `.claude/colony-sim.md` § Setting a load down. Its soak
         found more tool-held failures on paused tasks (a paused task claims no tool), left for
         `/colony-harden`.
       - 8c-ii. **Sleeping in it**, in two runs:
         - 8c-ii(a). **The bed moves and the beds** (*done 2026-12-09*, zmhstudio 7ae9f40, moves v14:
           `bed-in`, `sleep-bed`, `bed-out`, keeping the figure's place in the aisle): a settler sleeping
           at the pond camp takes a free bed, first come, walks in by the door (`cabinRoute`; buildings are
           not on the walking map), gets in, sleeps with a bed's rest and gets out where it got in, and gets
           out first when called away. Soaks to day 70 unchanged (no cabin by then); with the cabin
           finished, 16-31 nights in a bed in 20 days a seed and rough nights out there 0-3;
           `.claude/colony-sim.md` § Sleeping in the cabin.
         - 8c-ii(b). **Another cabin** (*done 2026-12-10*, Colony Sim only): once the last cabin is built,
           the leader offers the next on the same need and wish rules, counting only the nights slept rough
           out there (its beds full) and the wishes since it was finished; up to three, each at its own place
           by the pond, 2 m apart and off each other's door lanes (a second place on 36 of 40 islands); beds
           numbered across cabins, the oldest's first; every walk now goes round a cabin by its corners or in
           by its door, which closed a gap since 8c-i (walks passing the cabin went through its walls). With
           one cabin the need for a second seldom arises (no offer in 30 days on seeds 1-6), and offered, it
           took about 40 days to build; `.claude/colony-sim.md` § Another cabin.
     **Still to do, by the CD's call (from 7b):** the leader takes the stills down once he sees buckets
     doing better; the camp by the pond has no cask, so this waits on whatever brings water to camp by
     bucket in quantity.
  9. **Phase 3, the beach camp grows** (the CD's addition): two cabins at the shore first, then the
     lean-tos taken down and their logs and stone reclaimed; the beach camp stays a main camp for
     fishing and the sea, where salt water is gathered and salt is made from it (first use: better
     food and preserved meat; more later); and a small village by the shore that welcomes newcomers and
     teaches them the island's ways (their lessons).
     - 9a. **The shore's two cabins, and the weather they answer.** The CD's answers (2026-12-10): the
       lean-tos come down only once both cabins are up (*superseded 2026-12-12 at W3d: the leader proposes taking
       down each lean-to nobody sleeps under*; the brief of 2026-12-07: "build 2 cabins first and
       then deconstruct/ reclaim materials from the lean-tos"), and the cabins are wanted from settlers'
       wishes after lean-to nights, with no pond cabin needed. Asked what would make them wish, the CD,
       verbatim:
       > Each settler has a temperature tolerance. Some prefer it warmer, some prefer it colder, some
       > tolerate very hot or very cold, some are very sensitive to temp extremes.The percent chance that a
       > settler will "wish" or mention this issue to the leader increases proportionally as the temperature
       > at night exceeds each individual's tolerance (for hot or cold). This also corresponds to a less
       > restful night of sleep which impacts the settler's needs like energy level, comfort, etc. A cabin
       > with walls protects against weather like cold, rain, wind, etc.This kind of mechanism can be
       > leveraged to influence emergent behavior related to other comfort things too; if someone is too hot
       > while fishing they may complain about this to the leader and the leader must think up solutions
       > for problems (like creating straw hats to provide shade for folks sensitive to heat and/or folks
       > working in the sun for long periods of time). So, lets solidify this type of mechanism in the code
       > base and be on the lookout for other mechanisms that we can add to move us closer to realistic
       > human simulation and emergent behavior.I want the weather, temperature, humidity, etc to be
       > realistic, including seasons (spring, summer, fall, winter). This likely deserve its own plugin
       > module(s) unless we already have one that is suitable to piggyback on.The scientific study of
       > weather is called meteorology, while long-term seasonal and climate patterns fall under
       > climatology, and the study of how living things (our settlers & the flora & fauna on the island)
       > respond to seasonal cycles is called phenology. [...] So there is some relationship to the zmh-sky
       > plugin which should contain guidance for things like moon phases and possible earth tilt & orbit?

       Then (the same day): **a random latitude** per island sets its weather, climate, seasons and sky
       ("Random latitude affects the weather, climate, seasons, sky, etc."); **a real 365-day year** from
       the game's start date; **a new zmh-weather plugin** (zmh-sky stays astronomy; Driving Simulator's
       weather is visual spells for Raleigh, no temperature, so nothing to piggyback on); and this order,
       one `/colony-testbed` run each:
       - [x] W1. **Weather and seasons** (shipped 2026-12-10; zmhstudio 2fd7b21 and c75bd23): zmh-weather (climate normals for any latitude, a seeded day-by-day
         weather, the hour's temperature, humidity and felt temperature, a library page), vendored in; a
         random latitude per island for the sky and the weather; the sim knows the date; the HUD shows the
         weather. No behaviour change.
       - [x] W2. **Temperature tolerance and comfort** (shipped 2026-12-10; zmhstudio 122efe1): each settler's
         tolerance of heat and cold (the CD's answers: the founders' hand-set, the newcomers' from the seed; a
         shelter shifts the felt temperature; complaints told to the leader and listed on the goals board; a
         night past it costs energy and mood); a night beyond it rests less; a comfort-complaint mechanism (a
         chance to say so that grows with how far past it was), which the leader keeps as problems.
         `.claude/colony-sim.md` § Comfort: tolerance and complaints. Found: near the equator the
         complaints are of heat, which walls make worse (the W3 question above).
       - W3. **The shore cabins** from those complaints. The CD's brief (2026-12-10): no tasks or goals
         handed out, building emergent from what the settlers feel; the leader comes up with ideas from
         an internal guidebook and consults the settler whose role fits (the architect: "the cabins are
         too hot, what could we do?"), which takes talking; the architect knows real techniques (windows
         that open and close, a ridge vent, vented soffits under the eaves); heat complaints lead to
         cooling fixes, not to plain closed cabins. The CD's answers: settlers acclimatize too, and kits
         first, in four steps:
         - [x] W3a. **The techniques in the kits** (shipped 2026-12-10; zmhstudio 36f3d65): zmh-materials'
           cabin with windows, top-hinged shutters, a ridge vent and open or blocked eaves, and its room;
           zmh-weather's `feltIn` (a night in a room) and `adaptedTolerance` (acclimatization). A bed is
           now judged as its cabin's room, and every tolerance moves with the weather lived through.
           `.claude/colony-sim.md` § The cabin as a room, and getting used to it. Found: no vent makes a
           cabin cooler than a lean-to, and acclimatized settlers stop complaining of hot nights.
         - W3b. **The leader's guidebook, consulting the architect, the shore cabins designed from the
           complaints and built.** The CD's answers (2026-12-10), asked what moves the leader to build them
           now that settlers acclimatize and no cabin sleeps cooler than a lean-to: **wet, windy nights** and
           **better beds**. How many complaints: "Leader should prioritize the task list appropriately. The
           first complaint that can be solved via cabin is like one vote in favor of that as a task at the
           bottom of the list if it is just a comfort increase. If the issue is harming the settler the vote
           carries more weight (ie cabin is potentially a "need" not just a "want"). The tasks must be
           prioritized and potentially adjusted (like adding windows to a cabin) based on colony status
           overall." Consulting: "Talk when they next meet, plus a daily scrum meeting for the island
           leadership (original 4 and any other specialists not covered by orig 4) where issues are discussed
           and plans/tasks are ironed out (similar to an agile dev team scrum). Meet in the morning after
           sunrise or after standard "wake up/eat/bathroom" routine." The CD is open to longer days (up to 24 h)
           if travel and needs run into logistics. Then: three steps; the scrum is the four founders and any
           newcomer whose trade they do not cover; a need or a want: "Both. The more sleep it costs them the
           more weight the complaint holds. Each night this happens they complain on those mornings too."
           - [x] W3b-1. **Wet nights** (shipped 2026-12-10; zmhstudio 944ae0b): zmh-weather's wind direction
             and rain blown in under a roof; in Colony Sim the rain that reaches a sleeper (the lean-tos'
             open front and ends, on the island's compass), resting less for it, and a night rained on always
             complained of. `.claude/colony-sim.md` § Wet nights.
           - [x] W3b-2. **The morning scrum, the guidebook and the votes** (shipped 2026-12-10, Colony Sim
             only): the leadership meets at the shore fire after breakfast for 15 minutes; the guidebook
             turns a lean-to complaint into a vote for two shore cabins (wet and cold nights) or for their
             windows and vent (hot nights); votes weigh the sleep the night cost, twice past a need; the
             goal goes on the board at the bottom and climbs one place per 3 of weight; the architect is
             consulted at the scrum or when next met. `.claude/colony-sim.md` § The morning scrum.
           - [x] W3b-3. **The shore cabins designed at the scrum and built** (*done 2026-12-11 in step E3a*:
             the leader's review proposes them on the shore's sleep lost, one site at a time; the first is
             98-99% built by day 70 on four of six soaks, waiting on planks for its beds;
             `.claude/colony-sim.md` § The leader's projects). It had waited for the course correction's
             step E3 (below; ADR 0002). Planned 2026-12-10 and stopped before code: votes of 1-2 a night lift
             the cabins only 0-3 places by day 70 behind the hard-coded offers (four paths, the pond cabin), and
             the CD answered "Lets move away from hard coded goals towards need based prioritized
             construction" (verbatim in ADR 0002). Built in E3 as the first project the new leader proposes
             from the wet nights; one cabin, then the second when its own need says so.
         - [x] W3c. **Sleeping in them**, with the windows opened and shut as needed (shipped 2026-12-11;
           zmhstudio 765628a, dc03cd4: zmh-anim's `shutter-open`/`-shut`, moves v15, and zmh-materials'
           `shutterMesh` and `structureOptions`). The CD's answers: beds to those who lost the most sleep under
           the lean-tos, re-sorted when a second cabin is finished; the windows set to whatever sleeps better for
           those in the cabin, at bedtime and when a sleeper wakes past their tolerance; every shore cabin the
           ventcabin; a new move plugin first. `.claude/colony-sim.md` § Sleeping in the shore cabins.
         - [x] W3d. **The lean-tos taken down** and their logs and rope reclaimed (shipped 2026-12-12; Colony Sim
           only, no plugin change; the lean-tos have no stone). The CD's answers: **the leader proposes it** (a
           project ranked by the logs and rope it gives back, once nobody sleeps under it; this replaces 9a's
           "only once both cabins are up" above), anyone takes it down from the job board, the logs and rope go
           to a pile the tidying carries to the stack, and the build's own moves with its parts off from the last
           up. Who sleeps where: those with no shore bed fill the lean-tos, the big one first, so the first
           cabin's beds leave the two small ones empty and they come down the next day.
           `.claude/colony-sim.md` § The lean-tos taken down.
       - Later: straw hats against the sun (the CD's example), rain on the island, days shaped by daylight
         at the island's latitude (the sim's hours are fixed today), phenology (flora and fauna by season;
         the island's palms and bananas do not follow its climate yet).
  **Open questions for phase 3, to ask before it is built** (not blocking phases 1-2):
  - ~~Are there cabins at both camps?~~ Answered 2026-12-08: both (the pond camp's in 8c, the shore's two
    in item 9).
  - "Welcome and train new settlers": do newcomers arrive knowing no lessons and learn them faster at
    the village (from a teacher, from the lessons the camp already knows), or something else?
  - Salt: boiling sea water over a fire, or evaporation pans in the sun (or both, by phase)?
  - More newcomers in phase 3: how many, and on what call?
- *The CD's additions of 2026-12-08 (verbatim intent kept; the order is the CD's to set, and each is
  asked about before it is built where the brief leaves a choice open).*
- [colony-sim] **`/colony-harden`, a hardening and cleanup pass** (CD 2026-12-08, the next thing to
  work on after phase 2 step 6 ships). A slash command the CD runs now and then, like a sprint spent
  on technical debt: find and fix lingering bugs, improve performance, and make the dev and test
  processes more effective and efficient, including the context files and how the zmhstudio plugins
  are used (a wider, whole-project version of `/zmh-producer:refine-context`), across Colony Sim and
  the zmhstudio blocks it is built from. Named after `/colony-testbed`; it should improve itself
  from the lessons each run leaves. Research how teams run such sprints to shape the first draft.
  *First draft written 2026-12-08* (`.claude/commands/colony-harden.md`; runs logged in
  `.claude/notes/colony-harden-log.md`, which starts with five carried-over findings from the paths
  session). **Run 1 done 2026-12-08** (the whole survey): saves that restore exactly, tools claimed
  for the trip (failed tasks halved), a sawhorse log no longer lost, three tools
  (`soak.mjs`, `vendor-check.mjs`, `dead-exports.mjs`), the docs' food claim corrected, and the
  command reshaped from it. Its carried-over list (the context file's size first) is in the log.
- [colony-sim] **Torches (phase 2 addition)**. For exploring, and for the odd trip after dark when
  someone pushes on past dinner to explore further away; they should look good carried along the
  forest paths at dusk. A torch is lit at a campfire, carried from one place to another, then put
  out dry by smothering it (cutting off its air) in a purpose-built stone enclosure by each
  campfire, so it lasts longer; whoever needs one takes one from there and lights it. The campfire
  stays lit all the time, and someone must keep feeding it logs. **No fire spread** for now: torches
  and campfires never set the island alight.
- [colony-sim] **Night owls**. A trait about 20% of settlers have: they prefer to keep busy at night
  and sleep in through the day, which also gives the camp someone awake at night to keep a lookout
  or patrol for predators or other trouble.
- [colony-sim] **Ore, smelting and metalwork** (a phase before phase 5, or the island's end goal).
  Mine copper and tin (each with its own uses) and alloy them into bronze (more uses); later iron,
  then steel. A smelter for the ore and a forge for working the metal. Or this becomes what the
  whole island builds toward: camps and infrastructure set up to harvest the island's natural
  resources, and perhaps the surrounding ocean's.
- [colony-sim] **Phase 5, hydroelectric power from the waterfall**. Research first: what can be
  made on the island from basic materials and what must be shipped, AC or DC, and how the parts fit
  (the CD is rusty here and relies on the research).
  - Starts with a **call for a boat** bringing the electrical kit: basic tools (wire, pliers and
    cutters to cut and strip wire, and the like), the **generator** that turns the wheel's rotation
    into electricity, a **voltage regulator** (steady power, no damaging surges), **battery storage**
    as the buffer most things draw from, and a DC/AC converter if one is needed.
  - **One water wheel** in phase 5. Later (after phase 5) more wheels down the falls, each taking more
    of the water's potential energy as it drops from one wheel to the next.
  - Getting up and down the falls easier and safer: **stone steps hewn in the rock**, wooden steps and
    railings where needed, **scaffolding** to work on the wheel, and a **rope and wooden pulley hoist**
    to raise and lower materials (less effort for more work).
  - **Power lines** from the station's batteries to both camps' central hubs, and from each hub to
    every cabin.
  - **Finish line:** a switch and a light bulb in each cabin; whoever enters a cabin turns the light
    on, unless someone is asleep there.
  - **Learn from it:** tap any structure the settlers built to see what it does technically (the
    CD wants to learn from this).
  - Lays the ground for **phase 6**: shipped power tools (a table saw, an electric planer, a drill
    press, more to be decided). Supersedes the CS-7 placeholder below. Phase 4 is not yet defined.
- *CS-1 to CS-3 were built together as the first draft (2026-11-26); they stay listed as the
  shape of what exists, to be revisited after the CD plays it.*
- [colony-sim] **CS-1 Landing**: first playable. Build pipeline; island v1 (shores, rocky
  stretches, cliffs, forest, loose rock, the waterfall and pond unexplored); sky and
  day/night; four fleshed-out settlers on the Animation Rigs skeleton walking on terrain;
  camera, follow dropdown, settler panel; all meters, sleep, eat, bathroom, ocean bath,
  forage, chop, gather rock, campfire, lean-to; the leader cooking and tidying; speed and
  pause; determinism and the headless runner's first report.
- [colony-sim] **CS-2 Minds and control**: attributes, preferences, fears, goals; lessons
  and refusals with speech bubbles; relationships; leader delegation from the goals board
  (A); reordering a settler's list (B).
- [colony-sim] **CS-3 Building and tools**: the architect's staged builds (hut, beds, food
  store, storage, latrine, drying rack, tool maintenance bench); tool wear 100% to 50%; the
  phase 1 finish line; first tuning pass (phase 1 always succeeds, days vary).
- *CS-4 onward is on the back burner (CD, 2026-11-26): settler counts, unlocks, tech and
  buildings after phase 1 are undecided. The steps below are placeholders only.*
- [colony-sim] **CS-4 The wild island**: hunting, trapping, fishing, fauna that can hurt;
  difficult rocky terrain; exploration and discovery (the waterfall pond); temporary camps.
- [colony-sim] **CS-5 Phase 2, newcomers**: unlocks, invites and the supply boat, ordered
  gear; mortal newcomers, noticing the missing, rescue by two or by one with aid, death;
  teaching lessons; food pressure and hunting parties.
- [colony-sim] **CS-6 Caves and special buildings**: special materials and the buildings and
  equipment that need them; the leader's micromanage skill unlocks direct orders (C).
- [colony-sim] **CS-7 Power**: hydro / solar / thermal generation, then ordered power tools.
- **Course correction toward the emergent design (CD, 2026-12-10; ADR 0002).** The "Colony Sim 2" goal
  of 2026-12-06 (the CD designs the island and the settlers' natures and watches, no goals board) is no
  longer a separate game: "Lets start moving colony-sim towards this. No need to make a separate
  colony-sim-2." The design: `.claude/colony-sim-2-design.md`. Steps, one `/colony-testbed` run or more
  each, the game playable and phase 1 finishing on 30 of 30 islands after every one; each replaces the old
  rules it covers rather than running beside them:
  - [x] E1. **Foundations** (*done 2026-12-10*): a random stream per system and actor from the master seed
    (`sim.js rnd`, keyed draws for one-off facts), one event bus (`src/bus.js`: the log, the bubbles and a
    chronicle the page lists under 📜), and the CD's controls as nudges through it (`sim.js nudge`, kept in
    the save as `sim.nudges`; `replay` plays a save again from its seed and nudges). `.claude/colony-sim.md`
    § Foundations.
  - [x] E2. **Utility AI for personal needs** (*done 2026-12-11*; the CD's four answers: the design's curve
    with each lesson moving its knee, critical below the lesson's line, the job a scored option, mealtimes and
    bedtime as schedule modifiers): `src/utility.js`, `brain.js think`/`checkInterrupts`/`learnedNeed`; the
    settler panel's Thinking shows the top five. Phase 1 30/30 on every set, medians about 11.5 days (16-17
    before). `.claude/colony-sim.md` § Deciding.
  - [x] E3a. **The leader's projects** (*done 2026-12-11*; the CD's four answers: split E3 with projects first,
    priority in settler-hours lost a week proposed past 4 h, the board showing each project's hours and reason
    with the CD's drag pinning, phase 1's builds in their fixed order): `src/colony.js` (the leader's
    statistics, `PROJECTS` in place of the nine `offerX` functions, the daily review, the board ranked after
    phase 1), the shore cabins built (W3b-3), delivery to the site whose next part it is.
    `.claude/colony-sim.md` § The leader's projects.
  - [x] E3b. **The job board** (*done 2026-12-11*; the CD's four answers: a job scored need x fit x needs
    met with the need squashed, roles a soft x1.3 bonus, the board and Thinking showing the jobs, planks a job
    at the waiting project's hours): `brain.js jobBoard` in place of `nextWork`'s role ladders, every build
    goal's site open at once, `utility.js jobOption`; the walking map's stranded scraps fixed (`nav.js`).
    Phase 1 30/30 on every set, medians 9.9-10.9 days. `.claude/colony-sim.md` § The job board. Next: W3c.
    The rest of E3 as first written: the leader watches statistics (hours walked to water, routes walked, sleep
    lost, nights rained on, hunger crises, soreness) and the scrum's complaints and votes, and proposes
    projects; the architect plans them from recipes; jobs on a job board scored in each settler's utility.
    Need-based priority (a path only for a route walked a lot, the pond-to-beach one first; a begun build
    passed by a higher one and resumed later). Replaces the `offerX` functions, the two-at-a-time sites and
    the fixed board order after phase 1. The shore cabins built here (item 9a W3b-3), then W3c and W3d.
  - E4. **Knowledge**: lessons become beliefs with confidence (expected vs actual outcome, INT-scaled;
    delayed lessons realized by chance; refusals when confident); unsafe berries and sickness; where water
    is; beliefs shared in talk, wrong ones too; a chronicle. Split by the CD's answer (2026-12-12):
    - [x] E4a, the lessons become beliefs (2026-12-12): each held with a confidence that moves both ways at INT's
      rate, a delayed harm realized at WIS and INT's chance, refusals past 50%, shown as words, a bar, what it
      makes them do and the last cause; Colony Sim's own `src/beliefs.js`. `.claude/colony-sim.md` § Beliefs.
    - E4b, unsafe berries and sickness (the Now entry).
    - E4c, where water is; beliefs shared in talk, wrong ones too.
  - E5. **Needs and traits**: soreness (comfort) separate from energy, social with trait rates, mood derived
    from the needs (supersedes Mood as social + comfort + fun); a night past a tolerance costs comfort;
    traits as data (afraid of water, loves staying active, nocturnal, social or loner); skills by practice.
  - E6. **Nudge tools**, then a storyteller.
  - Open, not blocking E1: whether the utility scorer becomes a zmhstudio plugin (the belief store is Colony Sim's
    own: the CD, 2026-12-12); Safety
    as a need (assumed in the design, waits); phase 1's builds keep their fixed order (the CD,
    2026-12-11, answered for E3a).

## Icebox

- [phasic] Seed browser / level-code entry for the endless space.
