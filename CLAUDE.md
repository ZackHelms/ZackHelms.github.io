# ZackHelms.github.io — Claude Instructions

## Git workflow

It is fine to push directly to the `main` branch for this repository. No pull request is required.

**Concurrent sessions are normal here** — the CD often has two games in flight
in the same repo at once, and each one pushes to `main`. So never push a merge
you have not just re-checked:

1. `git fetch origin main` and re-check `git rev-list --count HEAD..origin/main`
   **immediately before** every push. It can go non-zero between your gate run
   and your push.
2. If it is non-zero, merge `origin/main` **into your branch**, resolve there,
   re-run the gates, and only then fast-forward `main`. Never author a merge
   commit on `main` itself — a fast-forward cannot silently drop the other
   session's work.
3. Sanity-check the other session's files survived (`git show`/`ls` the paths
   its commits touched) before reporting done. Shared files that both sessions
   append to — `.claude/tests/README.md`, `.claude/games-index.md`,
   `games/index.html`'s `GAMES[]` — are where a bad merge actually bites.

The one file that is genuinely single-writer is `.claude/last-refine-sha`; see
`.claude/zmh/producer.md` § Plans for what that means for `/zmh-producer:refine-context`.

**Published at [tythos.com](https://tythos.com)** — a custom domain, set by the
repo-root `CNAME`. GitHub Pages deploy logs and environment URLs therefore say
`tythos.com`, not `zackhelms.github.io`; both resolve to this repo, and the
agent proxy 403s both from remote sessions (so a live-page check is never
available there — verify the Pages run instead, per `.claude/zmh/producer.md`
§ Publish).

## Project structure

- `games/` — self-contained single-file HTML games (CSS + JS inline, no shared libs)
- `games/index.html` — games hub; add a card here for every new game
- `2026election/` — **not a game.** Cary, NC 27513 voter guide for the Nov 3, 2026
  general election (contests, candidates, color-coded AI / data-center stances,
  sources). Data-driven: edit `2026election/data.js`, then run
  `node 2026election/build.mjs` (checks the data, regenerates the `candidates.csv` /
  `candidates.json` downloads). See `2026election/README.md`
- `signals/` — **not a game.** Single-file reference app cataloguing every signal a web
  app can monitor, feature-detected and probed live in the visitor's own browser, with
  per-signal iOS Safari status and native-bridge notes. Data-table-driven: to add a
  signal, append one object to `SIGNALS[]` (or `NATIVE_ONLY[]`). See `signals/README.md`
- `carbon-footprint/` — **not a game.** Household energy / carbon / water footprint page
  plus a compare-anything tool (AI sessions, appliances, driving, outside benchmarks), with
  a reference page at `baseline/`. Published at tythos.com/carbon-footprint. Built in the
  **Almanac** style, not neon. **No PII:** the household is "two adults and a child" only -
  never names, family roles, the child's gender, school, trip purposes, town or routes. Rules in
  `carbon-footprint/CLAUDE.md`; data, verification checklist in its `README.md`
- `character-lists/` — **not a game.** Personal reference app for remembering who's who
  in a book/show/film: a hub of titles, each with name-only lists of **characters**,
  **places** and (where useful) **chapters**, a tap-for-detail dialog on every entry,
  and optional `notes` reference blocks for whole-title context. Data-driven — to add a
  title, write `character-lists/data/<slug>.js` (one `CL.add({...})` call) and add the
  slug to `data/manifest.js`; **never edit `index.html` to add content.** Spoilers go in
  each entry's `spoiler` field so `role`/`detail` stay safe to read mid-book. Standing
  rules (incl. the free-licence-only picture rule) in `character-lists/CLAUDE.md`; full
  field contract in `character-lists/README.md`
- `experiments/` — **not games.** Interactive dioramas probing web rendering/sensor tech
  (WebGL2, DeviceOrientation, instancing…), one self-contained single-file page per
  experiment in its own subdirectory, listed on `experiments/index.html` (add a card there
  for every new experiment). Each diorama has an ⓘ info button whose overlay documents how
  the scene works — rendering passes, simulation model, approximations and limitations —
  keep that panel accurate when changing a scene. Realism is the design goal; the neon
  games aesthetic does not apply inside dioramas (the hub page keeps site styling).
  Shared conventions + Dragon Vase notes: `.claude/experiments.md`; the two big apps have
  dedicated context files — **Tree Simulator** (`experiments/lone-tree/`, saw tool +
  species presets mirroring zmhstudio's tree KB): `.claude/tree-simulator.md`;
  **ARViewport** (`experiments/rain-on-glass/`, scenes × times × weather × beings +
  wipeable glass): `.claude/arviewport.md`. Directory names are historical; titles renamed
  2026-08-15.
- `games/cyoa/` — AI Game Master tabletop RPG (CD commission 2026-09-25). Claude
  narrates over the **player's own API key** (with its sequel, one of the two pages
  that call an API at runtime); a deterministic engine owns the world. Built in the **Grimoire** style,
  with no top-left chrome and a 2x reload button by the CD's call. Protected. See
  `.claude/cyoa.md`
- `games/cyoa2/` — CYOA's sequel on a **board of 5 ft squares** (CD commission
  2026-10-09): a seeded town, its buildings and a bandit cave, each board charted the
  first time someone walks in and kept in the save. Step 4 of 5. **Two Game Masters
  over one engine** (CD, 2026-10-10: "default mode is deterministic scripted
  everything"): the **script** is the default and needs no key and calls nothing: it
  tells the beats out of seeded tables, people answer from topic buttons, things offer
  verb buttons, and a quest machine in the engine carries a whole adventure to an
  ending. **Claude**, over the **player's own API key** (sent only to
  `api.anthropic.com`), can be given any of five areas (narration, talk, typed lines, the
  monsters, making characters) and acts through 26 engine tools; under each of its
  passages the page can keep the script's version of the same moment, every passage is
  tagged and can be rated, and a Compare page adds it up. Character sheets, attacks,
  hit points and rests; a cost ledger. Whoever tells it, a **narrator reads it aloud**:
  in the device's own voice (free; the page calls nothing for it) or, where the player
  chooses it, in **OpenAI's voice over the player's own OpenAI key** (CD, 2026-10-11:
  the free one "is unbearable"; `api.openai.com` is the only other host the page may
  call, the device's voice is its fallback, its cost is estimated in the ledger). A line can be
  **spoken** where a model reads it, there is a **notes** page, and every line of a
  traveller's sheet opens its page of a **rule book**. **Other phones join the table**
  (step 4, 2026-10-13): one phone hosts the tale, the Game Master, the keys and the
  voice; others in the same room scan its QR code and connect phone to phone over
  WebRTC, with no server and no STUN, see the same board and story, and play their own
  travellers by acts the host's engine judges. Table mode is next. Grimoire style and
  CYOA's chrome. Protected. See `.claude/cyoa2.md`
- `games/taas/` — **TAAS, the Team AI Adoption Simulator** (designed with the CD
  2026-10-09, shipped 2026-10-12, 3rd on the hub after CYOA2 and CYOA). A management sim:
  eight quarters, 60 story points and 9,000 AI credits a quarter, one scripted big
  opportunity per quarter and ongoing investments that unlock up an L0-L5 adoption
  ladder; beat the traditional 480 units. A DOM page in its own planning-board look (not
  neon; assumed, not decided), its whole simulation in one DOM-free engine block that the
  suites lift out. A first draft the CD is still designing. Since 2026-10-13 the page has a second
  mode beside that **Formal** one, **Robot factory** (`?mode=robot-factory`): the same story as a
  Canvas 2D toon scene (a chibi who walks where you tap, the planer and its output bin, a sales
  counter of up to four stalls, each set to what it sells, that sells by itself to customers who
  walk in and pick a stall, four numbered slots, up to eight robots hired as AI agents (the planer,
  a stall each, slots 02-04) who make mistakes, each robot given its own instructions as you see them
  and graded in its own evals, logs ten for $10), with its own DOM-free engine block (`FACTORY`).
  Since 2026-10-20 (the CD's goals brief) a new game starts with **one stall and slot 01 only**:
  three goals on the wall (sell 50 medium planks; over $50 and over 90% customer satisfaction for
  10 minutes on a countdown that starts over; sell 25 sap, a draft) unlock the sap extractor
  (slot 02), the hand crafting bench (03) and the table saw (04), a locked slot not drawn, tapped
  or walked round; every input bin, output bin and stall is a put/take bubble like the recycle
  bin's with nothing done on arrival, a stall's tap offering **Re-assign**, **Re-stock** and
  **Close**, its label wearing a green dot per thing and reading CLOSED when closed; a machine run
  on the wrong thing jams ($5 to scrub, the thing to the recycle bin; the extractor on a log with
  no sap runs empty); robots and stalls cost a flat **$1**, set under Prices in the menu. Since 2026-10-26 a second factory, **Robot factory v2**, is a page of its
  own, `games/taas/factory-v2.html`: the planer and the sap
  extractor run by themselves from their hoppers, logs come from a raw materials bin a dump truck fills
  ten for $10 whenever it is empty, robots arrive and leave by an elevator at a terminal, and each
  robot has a main prompt (tap its source, then its destination, on the floor) and up to six
  instruction lines built from four word lists, read in order, a nonsense line adding 5% to its
  slips. **Since 2026-10-27 the two factories are their own game on the hub, Robot Factory** (first
  card, opening v2; a **Version** selector first in its menu goes to v1 and back), and TAAS's card
  is formal only, with no mode dropdown on either page; the files stay in `games/taas/` under its
  licence. Also since 2026-10-27 v2's terminal saves, loads and deletes **configurations** of the robots
  on the floor (delete behind a typed "I am sure"), and v2 has a fourth goal, uniform log sizes, a
  Destroy all in the recycle bin and blanks in a half-built line. Protected. See `.claude/taas.md`
- `games/interlock/` — 3-D disassembly puzzle supplied by the CD. `src/` is the
  source (four ES modules + a vendored Three.js r169); `index.html` is
  **generated, do NOT edit by hand** — `cd games/interlock && node build.mjs`.
  Deliberately not the neon aesthetic, and the only game bundling a
  third-party renderer; both are documented exceptions, not precedents. See
  `.claude/interlock.md`
- `games/colony-sim/` — **Colony Sim** (CD commission 2026-11-26; phase 1 built, phase 2 under way).
  Four founders on a seeded island, watched more than played: needs on the CD's 0/50/80/100
  scale, lessons learned by trial and error and held as beliefs with a confidence that moves both ways, a goals board the leader delegates from and
  reorderable plans. `src/` is the source (ES modules; the simulation is DOM-free and runs in
  Node); `index.html` is **generated, do NOT edit by hand** — `node games/colony-sim/build.mjs`.
  Hand-written WebGL2 on zmh-3d's island kit (the seeded terrain and its water; vendored `src/island-*.js`): the ground, rocks, lumber and buildings zmh-materials (textured splat ground, buildings going up part by part; vendored `src/mat-*.js`), the settlers zmh-anim skinned
  meshes working with zmh-3d's hand tools and walking on zmh-anim's gait and sitting, sleeping, talking and swimming in its moves (vendored `src/anim-*.js` by `tools/vendor-anim.mjs`, `src/handtools*.js`), the trees,
  bushes and grass zmh-flora plants grown in a Web Worker (vendored `src/flora-*.js`), the island's latitude, climate and weather zmh-weather (vendored `src/weather*.js`, glue `src/climate.js`), and how a night feels to each settler (a bed judged as its cabin's room, every tolerance moving as they get used to the island, rain blown into the lean-tos on the wind), past whose tolerance it costs rest and mood and may be complained of to the leader, zmh-weather's comfort module (glue `src/comfort.js`). Each morning the island's leadership meets at the fire for a scrum, where complaints become votes, weighted by the sleep they cost, that put the leader's guidebook ideas (two shore cabins) on the goals board and move them up, and the architect is asked to design them (`src/scrum.js`). The shore cabins are slept in, each bed given to whoever lost the most sleep under the lean-tos, and the one awake props or shuts the windows for the sleepers' comfort (zmh-anim's shutter moves); a lean-to nobody sleeps under any more is a project the leader proposes, taken down part by part for its logs and rope. Tune with `node games/colony-sim/tools/run.mjs`.
  **Since 2026-12-10 it is moving toward the CD's emergent design** (utility AI, a colony brain of statistics, projects and a job board in place of hard-coded offers, beliefs in place of the lesson catalogue, controls as nudges; no separate Colony Sim 2): `.claude/colony-sim-2-design.md`, ADR `.claude/adr/0002-colony-sim-moves-toward-the-emergent-design.md`, steps E1-E6 in TODO.md § Colony Sim.
  **Every building block comes from a zmhstudio plugin, and Colony Sim is their testbed** (ADR
  `.claude/adr/0001-colony-sim-built-from-zmhstudio-plugins.md`). Open (MIT). See `.claude/colony-sim.md`; its roadmap is TODO.md § Colony Sim
- `games/neon-clash/models/` — **3D source** for Neon Clash's pre-rendered `sprite`
  graphics style: a dependency-free software renderer (rasteriser, PBR shading,
  procedural materials, PNG encoder) plus the six models it bakes. Edit here,
  then `cd games/neon-clash/models && node build.mjs` (~45 s)
- `games/neon-clash/sprites/` — **generated, do NOT edit by hand.** Written by
  that build script, which also re-inlines the atlas manifest into the game
- `town-game-isometric/` — standalone isometric town-game project
- `FFL1/` — **generated/published, do NOT edit by hand.** This directory is overwritten
  by `publish.sh` in the separate [`ZackHelms/FFL1`](https://github.com/ZackHelms/FFL1)
  repo, which replaces it with the contents of that repo's `webapp/` folder. Make FFL1
  web app changes in the FFL1 repo's `webapp/`, then run its `publish.sh` to deploy here.
- `games/zed-shooter/` — **generated/published, do NOT edit by hand.** Overwritten by
  `50-publish.sh` in the separate [`ZackHelms/zed-fps`](https://github.com/ZackHelms/zed-fps)
  repo with that repo's Vite build output (the script also maintains this game's card in
  `games/index.html`). Make changes in zed-fps, then publish from there.

- `games/qntmchmst/` — **generated/published, do NOT edit by hand.** Overwritten by
  `50-publish.sh` in the separate [`ZackHelms/qntmchmst`](https://github.com/ZackHelms/qntmchmst)
  repo with that repo's Vite build output (the script also maintains this game's card in
  `games/index.html`). Make changes in qntmchmst, then publish from there.
## Licensing (per-directory since 2026-08-28)

There is **no repo-root license file** — do not recreate one, and do not link
one from the root `index.html`. Licensing is per-directory:

- **Open games** carry a standard MIT `LICENSE` (Copyright (c) 2026 Zack
  Helms) in their own `games/<slug>/` directory. The root-level single-file
  games (plus `games/adventure-icons/`) are covered by `games/LICENSE.txt`,
  whose scope preamble explicitly stops at subdirectories.
- **Protected games — NEVER add a permissive license to these nine:**
  `games/fire-clicker/`, `games/phasic/`, `games/mitochondria/`,
  `games/qntmchmst/`, `games/turret-builder/`, `games/interlock/`,
  `games/cyoa/`, `games/cyoa2/`, `games/taas/`. The CD may
  develop these into real apps; all except qntmchmst carry an explicit
  proprietary LICENSE (all rights reserved, play-only). qntmchmst has no
  license file here because its directory is overwritten by its source repo's
  publish script — default copyright protects it; a license file for it
  belongs in the `ZackHelms/qntmchmst` repo. `games/interlock/` was protected
  on the CD's call the day it shipped (2026-09-19) and never carried a
  permissive licence; its proprietary LICENSE carves out the bundled Three.js,
  which stays MIT on its own terms. `games/cyoa/` was protected on the CD's
  call before it was built (2026-09-25). `games/cyoa2/` shipped protected on
  2026-10-09 as CYOA's sequel without the CD being asked; the CD **confirmed it
  on 2026-10-10** ("Yes. Proprietary license."), so it is their call like the
  other seven. `games/taas/` was protected on the CD's call the day it shipped
  (2026-10-12: "Attach the more restrictive license to it").
- `games/zed-shooter/`'s MIT LICENSE will be wiped whenever zed-fps
  republishes — its publish script should carry the license from that repo.
- **New game default:** copy the MIT `LICENSE` from any open game directory
  into the new game's directory, unless the CD marks the game protected.

## Adding a new game

`/create-new-games <N>` runs the whole batch commission (concept picks from
coverage gaps → build → test → ship → report). Manual steps:

0. Choose the concept from the coverage gaps in `.claude/games-index.md`
   (the games catalog + facet coverage map)
1. Create `games/<slug>.html` (or `games/<slug>/index.html` in its own
   subdirectory) as a single self-contained file
2. Add a card to `games/index.html` (plus an entry in that file's `GAMES`
   facet dataset — it feeds the hub's 📊 coverage dashboard) and a row to
   `.claude/games-index.md`
3. Commit and push to `main` (full checklist: `games/CLAUDE.md` § Adding a New Game)

## Code style

The rules below are the **Neon Arcade** style, the default for every page. Other named
styles (currently **Almanac**, used by `carbon-footprint/`) are specced in
`.claude/styles/`; build a page in one only when the CD names it.

- Google Fonts: `Black Ops One` (headings) + `Share Tech Mono` (body)
- Color palette via `:root` CSS vars; dark background (`#06060e`), neon accents
- Canvas 2D for all game rendering; `requestAnimationFrame` game loop
- No external JS libraries

## Game-specific context files

Each game with significant design complexity has a dedicated context file in `.claude/`:

| Game | Context file | When to use |
|---|---|---|
| CYOA2 (`games/cyoa2/`) | `.claude/cyoa2.md` | Any work on the map-table sequel — what the CD asked for (a board of 5 ft squares, procedural maps from asset libraries where a thing on a thing is its own object, generation in tiers with on-the-fly places documented in the save, all-digital first, multiplayer and a physical table later) and, for step 3, the four answers that shaped it (play first and voice after, **a scripted engine plays the monsters by default** with the Game Master or a pinned cheaper model as options, tap the board and talk when you like, narration at the beats; the proprietary licence confirmed), the tables of things that were **assumed, not decided** (Grimoire, CYOA's chrome, doors that open on a walk; and step 3's rules: no reactions, half cover, the script never strikes the fallen, a beaten party wakes at the inn), the five-step roadmap (step 4 complete; table mode next), the **map model** (terrain on squares, walls and doors on the EDGES between them), the **furnisher** and its three rules, the three site generators, **`chart()` as the one place a board comes into being**, the intent engine (**`turnOf()` says who may act**, `route()` is the one planner, `look()` runs after anything that moves, `strike()` and `useAbility()` are one deed each, **one counted dice generator per deed** so a test can force a die), the **monsters' script** asked one intent at a time, the **26 Game Master tools** that validate before they mutate and `exec()` that puts the tale back if one throws, the **cached prompt prefix** (tools, instructions, world bible) that must stay byte-stable and the turn context that follows it (the board in words, fog marked honestly), the raw-fetch SSE client (fresh conversation each turn, never an empty message, a field a model refuses dropped once), the **cost ledger** priced on the model that served, **`Session`** (beats, live tool calls with whole-turn rollback, the `G.st !== st` guards, never a save mid-telling), the **never-innerHTML** rule that protects the key, the inked-map renderer, how to add an asset, an ability or a monster; **the two kinds of Game Master** (the CD's four answers: choice buttons, a whole adventure, the script twin with tags and ratings, device voice only; **`Mode` as the one place that says who does what**; the script as tables whose words are a pure function of the tale, `varyOf` and never a counter, so the twin can be asked before the model is called; the plot **derived, not stored** behind `plotCheck()`; `st.flags` as all the script remembers; topic and verb buttons as intents the engine can refuse; being seen as `threatOf()`; the bed rule; what each whisper does to the hill; the suite's own player and how to add a matter at hand or a whisper); **the second push** (the narrator: a queue of sentences on the device's own voice, where an answer interrupts and a beat waits, and `Narrator.stop()` never waits for the device to report anything; **the paid voice**, `Premium`: OpenAI's speech on the player's own key, a sentence a request asked for as it joins the queue, the device's voice as its fallback, the CD's reversal of "device voice only" and the two dropdown labels that are the CD's own words; the microphone, only where a model reads the line; notes that are the players' own and survive a telling taken back; the rule book, which prints no number it did not get from the engine's own helper; and why the suite brings its own synthesizer and recognizer), and the negative-test traces: six passes, each of which found rows that could not fail; and **step 4, other phones at the table** (the CD's four answers: QR in the same room, all on the host, each plays their own, the host takes over; `Brief`, the connection in a hundred characters; `Net`, whose clock is a **timer, not the board's frames**, with a guest that keeps the host's packed tale and rebuilds it through `unpackState()` and **never runs the engine**; acts that go through **the host's own buttons** with `Net.remote` set; `st.seats`; a quiet phone is **away, never hung up on**; and a hand-written QR encoder checked against segno) |
| TAAS (`games/taas/`) | `.claude/taas.md` | Any work on the Team AI Adoption Simulator — **the CD's brief** (eight quarters Y1Q1-Y2Q4, 60 SP + 9,000 AIC a quarter, 240 units a year, a team starting from nothing, the traditional run as the baseline, one big opportunity a quarter, ongoing investments that open up as skills grow) and **the CD's own L0-L5 adoption ladder** with L3 split into 3a/3b and L5 kept on the horizon, the four Q&A answers (a tool for himself first and for teaching management next, aggregate stats, a scripted story, score vs baseline), **the research it borrows** (DORA's AI capabilities and J-curve, Eledath's eight levels, loop vs graph engineering, the DX framework, METR's felt-vs-measured gap), the **assumed, not decided** table (no slack in year 1, the year-1 budget cut, the AIC rules, the score's exit-rate credit, its own planning-board look rather than neon), the **four open questions**, the engine block and the rule that **`forecast()` is the one place an outcome is computed** (so the preview is the result), the formulas and every tuning table, the measured balance table and how to re-run it, and how to add an opportunity, an investment, a level or a stat; and the **robot factory mode** (2026-10-13): the CD's brief and the four answers given before the build (Canvas 2D meshes, prompt engineering in, trust lowers prices, 25/35/40), what each robot outcome does, **customer satisfaction** (the CD's rename of the factory's trust: how much customers trust the company, starting at 100%, not formal's Trust in the AI tool) and its rules (including the healing the eval showed was needed), the CD's call to **develop the factory separately from formal** for now, **the CD's second brief (2026-10-14): instructions instead of prompt levels** (each robot's own named page with its base prompt, five slots at $5-$25, the CD's six instructions joining the list as their mistakes are seen, mistakes that come from causes - gnarled and small logs, sap, a recycle bin - a 1-in-20 slip, an instruction about another job never consulted), **the CD's third brief (2026-10-14, after playtesting)**: sap logs on the rack instead of a sap barrel (with the old sap instruction kept as a look-alike that prevents nothing), $1 a log at machine01 with money allowed below zero in red, a seller that only sells what is in the bin and, told to sell only planks, hunts it at planks / everything in the bin and counts "looking for plank", and a gnarled log's holes in the same places on its plank; **the fourth brief (2026-10-14) and its four answers**: logs in sizes with large logs and large planks, 1"x4"x4' renamed "medium", the size instructions and the seller's recycle instructions as data (`rejects` / `recycles`), each robot's record renamed **Evals** (red only for blockers and hits to customer satisfaction, a slip a line of its own, a Reset evals button), the eval rebuilt to prove **a valid optimal path** exists (the check that would have caught the third brief's dead-end sale bin), and this page's build badge at the bottom right; **the menu, reload button and wall
scoreboards (2026-10-14, night) and three answers**: a menu in place of the back, mute and i
buttons (Info, a sound switch and volumes for music, ambience and effects, Exit game), a reload
button top right, the badge in the device's own time zone, an ambience per mode, money and
customer satisfaction painted on the back wall either side of a window over machine01, and the
traced reason the fourth brief did not show (its Pages deploy failed); **the storefront brief (2026-10-15) and its two answers**: wood in size by quality (every sappy log jams), machine01 renamed the planer in slot 01 with its own output bin, a sales counter along the back wall that sells by itself to customers who walk in from the left, line up across it (six in the room at most) and pay $4 times customer satisfaction, 0.1% a second for each one waiting, your arms (pick up, stock the counter, recycle bin in and out), the seller become the stocker, $5 to fix a jam, the goal on the wall, slots 02-04 (table saw, sap extractor, hand crafting bench) worked by hand, and the trap the eval found (hiring the operator first, kept as a lesson by the CD's call of 2026-10-16); its own assumed-not-decided table and open questions (overproduction, answered 2026-10-16 with a delay instruction; fixed demand, deferred to the backlog; what sells next, robots on slots 02-04, how instructions grow more nuanced, who writes the evals, what the delay starts at); **the delay between tasks (2026-10-16) and its four answers** (every robot, on the list from the start, slips 1 in 20, an operator's iteration is every log it handles): a slider 0-60 s under its slot, the `pause` state, the eval's paced persona that proves it ends overproduction, and the 5 s start that starves the line; people keep their hair facing the camera (`hairOver()`); **the bins brief (2026-10-16) and its answers**: the robot's page in three parts so the instruction list stops jumping to the top (`part()`, `holdPart`), every input bin and the recycle bin giving things back through a bubble in two halves whose line never moves (`binHalves()`), the planer's input bin of logs bought 10 for $10 (10 free to start, restocked only when the planer needs a log), $0.10 a machine run, money and prices to the cent, and a price floor at what a thing cost to make (`CFG.floor`); **four stalls and eight robots (2026-10-17) and the CD's four answers** (customers pick a stall at random, the slot robots make no mistakes yet, robots +$20 each to $160, an "Only stock X" per thing): stalls bought for $50 / $100 / $150 and set by tapping to one of 13 things, the unsold stock into your arms, one line along the back wall, a stall's robot fetching one thing a trip from the bin its thing comes out of, robots for the table saw (its cut on its page), the extractor and the bench, a dock of eight, robots baked by pose, taps to the front-most painted thing, and the eval's growing personas (a second stall of the same thing never pays, a saw line selling 2x4s does, a stall nobody can keep stocked takes the shop with it), with the delay's claims restated over twelve seeds (plan arc `.claude/plans/DONE/taasstalls.stalls-arc.md`); **Tips** (both modes): the lessons the game teaches, found by the eval (a first agent rarely pays for itself until it has its guardrails, an agent faster than demand makes waste so pace it starting short, give an agent the next best task, more agents do not make more demand, an agent is only as good as what feeds it), listed in the factory's Info and in `.claude/taas.md` section Tips (rechecked at the flat $1: Tips 3 and 5 are not shown there), to add to as new ones turn up; **the goals brief (2026-10-20) and its four answers** (slot 04 and "Sell 25 sap" as goal 3, a wrong input jams, goal 2's countdown resets, bins and stalls with no automatic action): a new game of one stall and slot 01, slots 02-04 unlocked in the order extractor / bench / table saw by three goals (sell 50 medium planks; over $50 and over 90% satisfaction for 10 minutes on a countdown that resets; sell 25 sap, a draft) derived from `s.goal`, every bin and stall a put/take bubble with nothing done on arrival, a stall's Re-assign / Re-stock / Close with green dots and CLOSED, a machine run on the wrong thing jams (`RIGHT`, `runOf()`, `unjam()`, the extractor's empty run, your toss), flat $1 robots and stalls under Prices in the menu, old saves all goals met, open question 13 answered "later" and questions 16-19 added (goal 3, an instruction for non-logs, a dot for a wrong thing, whether $1 is the default the CD wants), the goals persona (every goal on 12 of 12 seeds) and five eval claims restated in substance at $1, and how to add a goal or a fifth slot (plan arc `.claude/plans/DONE/taasgoals.goals-arc.md`); the `FACTORY` engine (named dice with test queues, an instruction as a `RULES` row plus a `follows()` and a `see()`, the shop's line in `stepShop()`) / `SND`+`MODE` / UI split, the 3D kit (convex primitives with silhouette-edge ink and one path per colour band, baked static sprites, items and waiting customers blitted on whole device pixels), the measured pacing and frame cost, and how to add a thing, an instruction, a kind of wood, a stall, a slot, a goal or a job; and **Robot factory v2** (2026-10-26, `games/taas/factory-v2.html`, its own page, built with no Q&A at the CD's request; since 2026-10-27 both factories are the hub's own **Robot Factory** card, opening v2, with a Version selector first in the menu and no mode dropdown anywhere, TAAS's card formal only): the CD's brief verbatim (it stops before the sentence builder's word list), what was built (auto planer and extractor from hoppers, the raw materials bin and the dump truck's tail, the terminal and the elevator with the store and storage unseen, the main prompt chosen by tapping a source then a destination, instruction lines of four words read first-match from the top with Only take deciding everything, one slip die a trip at 5% plus 5% a nonsense line), its 27-row assumed table, eight open questions (the word list, the long haul, the truck that only comes for an empty bin), the `FACTORY2` architecture, the measured setups (two haulers and a stocker meet goal 1 in about 10 minutes at 93-98%) and how to add a word or a place; and **the v2 updates of 2026-10-27**: configurations at the terminal (kept in the browser apart from the save, `loadConfig()` casting parts by name then floor then storage then buying, a robot riding down turned round, the "I am sure" dialog), goal 4 (four things on sale at once, over 90%, no reward), uniform log sizes and their measured cost (goal 1 about three times slower; open question 9), Destroy all, and Done keeping blanks (a blank size means any) |
| Colony Sim (`games/colony-sim/`) | `.claude/colony-sim.md` | Any work on the island colony — the CD's design and every call made for it (four immortal founders with perseverance, the meter scale and what happens at 0, lessons as a written catalogue whose numbers are learned at an INT/WIS rate, refusals, controls A/B now and C later, 30-minute days on a 1 km island, phase 1's finish line), the `src/` → `build.mjs` → generated `index.html` pipeline (each module its own block), the sim/brain split, the rig on the vendored zmh-anim kit (skinned bodies, tool use and the hand blend), the WebGL2 renderer, the headless runner and the measured tuning table, and how to add a job, a lesson, a building or a goal |
| CYOA (`games/cyoa/`) | `.claude/cyoa.md` | Any work on the AI Game Master game — the CD's standing decisions (bring-your-own key, Opus 5.5 default, conversational character creation, a three-act main quest in an open world, no top-left chrome, the 2x reload button), the seeded **world bible** and the rule that it travels inside every save, the **engine as the only door** (23 tools that validate before they mutate, an event log that replays to the exact state, turn atomicity on a deep copy), the **cached prompt prefix** that must stay byte-stable, each turn as a fresh conversation so no thinking block is ever replayed across turns, the raw-fetch SSE client and its per-model request shapes, the narrator's sentence queue, the woodcut plates keyed by place (a new view and a moment inset after every reply, paintings per topic), the clock that moves with every exchange as logged events, the party-sheet popups and the Notes page, the **cost ledger** (Claude priced exactly from usage and the served model, voice and pictures estimated, saved per game, a $ history on the Load screen, per-task model routing), the **never-innerHTML** rule that protects the key, and the Grimoire style |
| Animation Rigs (`games/animation-rigs/`) | `.claude/animation-rigs.md` | Any work on the grey-box rig sandbox — how the CD's spec was read (the always-staffed one-ladder queue, the button that only works while the flights are stairs, slides that never fold under a rider), the pose-as-parameter-block + two-bone IK architecture, the **version dropdown** and the rule that an older version's code path is **frozen** (A001-A004 are proven bit-identical to their shipped fixtures in joints and canvas pixels, since each version must keep its look; only the menus, the camera and the loop are shared; a new version adds functions or `VER>=n` branches; the info panel lists versions only), the shared **follow menu** (fly in, close zoom, orbit round a figure), **A005's turns with rotational inertia** (a rate cap is not inertia; plan for the wider turning circle), **A004's physics engine** (trunk as a rigid body on the hips, integrated pelvis height whose legs push but never pull, balance as the force law on a plan limited to what feet can deliver, and why a full fall-and-catch stepping simulation was tried and dropped), A003's gait fix (an early-lift safety valve that had become the gait: measure step length and cadence, not only smoothness) and hip-strategy standing balance, the stair-shadow projection, A002's **body-mass / centre-of-mass balance** (target is the centre of pressure, not the ankles) and its catalogue of **why procedural gaits snap** and the fixes (own swing clocks, soft IK + sagittal poles, springs not lags, step-over-step stairs, clearance cone), planted-feet locomotion, the keyed ladder transitions, and the hand-written Canvas 2D projection with tiled painter's sorting |
| Driving Simulator (`games/driving-simulator/`) | `.claude/driving-simulator.md` | Any work on the WebGL2 driving game — the CD's brief and four answers (free drive, on-screen wheel + pedals, US right-hand two-way roads, MIT), the assumed-not-decided table, the **kits** (zmh-3d `road-spec/v1` + town kit, spliced by `build-kits.mjs`, never hand-edited), **the real sky** (DS-1: a calendar of a day per game day on Raleigh's DST clock; the **zmh-sky block** `ZMH-SKY`, spliced by the kit's CLI, never hand-edited; **one sun from `skyAt()`**; the star matrix as the kit gives it, J2000 to ENU with precession, row-major, transpose on upload, det -1; and **the world flip**: the page's world is (east, up, south), so the GPU gets `SKY.sunW/moonW/starW` through `enuToWorld`, never the kit's ENU raw; the star pass, the planets' vertices and the Milky Way in `FS_SKY` only), the road as a pure function of s (curvature plan that never turns back, sections and MUTCD tapers, `at()`/`groundAt()`/`project()`, u > 0 right of +s), chunks and the global lot grid, camera-relative rendering, the one material-switched world shader (markings computed from s/u/lanes), lofted vehicles and the cabin, the bicycle-model car, IDM traffic with merges, input roles, sound probes, and `__DS.tick/teleport` for checks |
| Combat Simulator (`games/combat-simulator/`) | `.claude/combat-simulator.md` | Any work on the WebGL2 katana duel — the CD's brief and four answers (a 1v1 duel ladder, one five-cut chain, a Graphics style selector: realistic, toon and neon (CS-1 toon shipped 2026-11-02; CS-2 neon and its bloom 2026-11-04), two power attacks from a bank of 20), the assumed-not-decided table (the opponent's mirrored meter, flinch, power-attack armour, the timings), the DOM-free `ENGINE` block and **`tryHit()` as the one place a blade meets a body**, the input buffer and chain queue, the opponent that reads each swing once and answers no sooner than its reaction time, the attack table (`ATTACKS`, a row per strike kind) and the parry judged by the attacker's own row, the rig (hand + blade keys, two-bone IK, planted feet; right = forward x up), instanced capsules, the measured ladder, and `__CS.tick/hud/APP.frames` for checks |
| Interlock (`games/interlock/`) | `.claude/interlock.md` | Any work on the 3-D disassembly puzzle — the `src/` → `build.mjs` → generated `index.html` pipeline and the scope trick that makes the bundle possible, the polycube generator and its solvability gate, the standard chrome row painted in the game's own glass rather than the neon palette, the **lighting model** (sun and moon and nothing else, ambient baked from the sky shader itself, one shadow-caster at a time, voxel AO recomputed on every removal) and the **opaque edge lines** that are the only reason the other pieces are visible through the glass — three renders just the opaque list into the transmission target — plus the Three.js carve-out and its **proprietary-license** status (one of the nine protected games) |
| Adventure (`games/adventure.html`) | `.claude/adventure.md` | Any work on the adventure RPG — character systems, combat, RP encounters, save system, progression |
| Sorcery (`games/sorcery.html`) | `.claude/sorcery.md` | Any work on the sorcery tower-defense game |
| Merge Drop (`games/merge-drop/`) | `.claude/merge-drop.md` | Any work on the orb-merge physics puzzler |
| Neon Golf (`games/neon-golf/`) | `.claude/neon-golf.md` | Any work on the mini-golf game — hole design lives in its `HOLES[]` data |
| Neon Pinball (`games/neon-pinball/`) | `.claude/neon-pinball.md` | Any work on the pinball game — table geometry, flipper/segment physics |
| Gravity Runner (`games/gravity-runner/`) | `.claude/gravity-runner.md` | Any work on the gravity-flip endless runner — pattern spawning, fairness |
| Brick Breaker (`games/brick-breaker/`) | `.claude/brick-breaker.md` | Any work on the brick breaker — level maps, brick types, power-ups |
| Neon Snake Arena (`games/snake-arena/`) | `.claude/snake-arena.md` | Any work on the analog snake — body path, combo, mine pacing |
| Neon Slice (`games/neon-slice/`) | `.claude/neon-slice.md` | Any work on the swipe slicer — volley fairness, blade hit test, combo/slow-mo |
| Bubble Blaster (`games/bubble-blaster/`) | `.claude/bubble-blaster.md` | Any work on the bubble shooter — hex-grid math, snap/match/drop, row pressure |
| Block Fit (`games/block-fit/`) | `.claude/block-fit.md` | Any work on the drag puzzle — piece set, drag-lift UX, clears, dead-deal guard |
| Sky Hopper (`games/sky-hopper/`) | `.claude/sky-hopper.md` | Any work on the vertical bouncer — physics, generator reachability, platform mix |
| Neon Stack (`games/neon-stack/`) | `.claude/neon-stack.md` | Any work on the tower stacker — slide/trim math, perfect window, regrow rules |
| Blade Spin (`games/blade-spin/`) | `.claude/blade-spin.md` | Any work on the blade thrower — disc rotation patterns, level generator, collision arcs |
| Neon Crossing (`games/neon-crossing/`) | `.claude/neon-crossing.md` | Any work on the lane hopper — row generator fairness, log riding, camera pressure |
| Neon Air Hockey (`games/air-hockey/`) | `.claude/air-hockey.md` | Any work on the air hockey — puck/mallet physics, AI difficulty table |
| Meteor Defense (`games/meteor-defense/`) | `.claude/meteor-defense.md` | Any work on the meteor interceptor — wave/ammo budgets, chain blasts, mercy rebuild |
| Word Circuit (`games/word-circuit/`) | `.claude/word-circuit.md` | Any work on the word hunt — embedded dictionary, board gen/solver, drag path rules |
| Neon Tactics (`games/neon-tactics/`) | `.claude/neon-tactics.md` | Any work on the squad tactics — rules engine, LOS, AI scoring, pass-and-play flow |
| Star Surge (`games/star-surge/`) | `.claude/star-surge.md` | Any work on the shmup — the canvas title screen (a logo spelled in enemy hulls over a procedural 3D dogfight), the five graphics styles (cel, neon, the 3D-models mesh kit with painter-derived banking, 3D animlight — the default, those meshes in a vivid palette under animated per-hull light rigs — and SPRITESHEETS, that art pre-rendered to sprite frames with the title dogfight flattened into a recorded loop; the shield and powerups are skinned per style too, and EVERY style flies the field hulls oversized, 3x/2x/1.5x, with no hitbox or pickup reach moved), the station hub and routing, wave director, boss phases, powerups, bullet caps |
| Grid Defense (`games/grid-defense/`) | `.claude/grid-defense.md` | Any work on the tower-defense campaign — the three-currency economy (cash/cores/skill points), armory tiers, the three skill trees, the ten-level/100-wave difficulty curve, continuous flow + retries, maps/waypoints, wave composition, drag-place UX, save/scoreboard |
| Neon Tripeaks (`games/tri-peaks/`) | `.claude/tri-peaks.md` | Any work on the tripeaks solitaire — board geometry/exposure, deal fairness, streak scoring, daily seed |
| Shadow Circuit (`games/shadow-circuit/`) | `.claude/shadow-circuit.md` | Any work on the stealth maze — maze/patrol generation, vision-cone detection, chase state machine |
| Neon Recall (`games/neon-recall/`) | `.claude/neon-recall.md` | Any work on the memory board — flip rules, scan budget, power pairs, versus turn logic |
| Neon Drift (`games/neon-drift/`) | `.claude/neon-drift.md` | Any work on the drift racer — track splines, drift physics, lap/anti-cut tracking, ghost replay |
| Ember Depths (`games/ember-depths/`) | `.claude/ember-depths.md` | Any work on the roguelike — turn engine, floor generation, vision/light map, **stacking** relics (every effect site reads `relicCount()`, never `relics.includes()`), the board camera (`applyView`, the `camFree` free-look latch and the ⌖ button that is the only way back, `canPan()` rather than `zoom > MIN_ZOOM`), the gesture latch that keeps a pinch from firing a tap, the tap-the-relic-row detail panel (a read, never a turn), the settings panel, and the **meta layer** — three character slots under one `emberDepths.slots.v1` blob that `migrate()` never trusts field-by-field, the camp's gear/skills/supplies tabs, the rule that the kit is folded into `player` exactly once in `startRun()`, the **one-DAG skill tree** (two roots, `skillOpen()` needs EVERY input node, capstones under both sides) with points earned one per five depths on first completion, the **backpack** (using a supply is what spends it, not dying with it), traps and the `statuses` they leave — and the auto-path is **blind to them on purpose**, so do not "fix" it — plus the two tuned tables, the unbounded `CURVE` and the geometric `GEAR` ladder, both set against `.claude/tests/eval-ember-depths.cjs` (`--depth` for the curve, `--campaign` for the economy) and never guessed |
| Alpine Ascent (`games/alpine-ascent/`) | `.claude/alpine-ascent.md` | Any work on the charge-jump climber — jump envelope, mountain generator, ground types, wind, altitude-graded rendering |
| Golden Reel (`games/golden-reel/`) | `.claude/golden-reel.md` | Any work on the fishing game — cast/bite/fight state machine, species zones, gear effects, dusk-water rendering |
| Vault Breaker (`games/vault-breaker/`) | `.claude/vault-breaker.md` | Any work on the safecracker — rotation input, pin/ring/handle phases, vault generator, brushed-metal rendering |
| Locksport (`games/locksport/`) | `.claude/locksport.md` | Any work on the lock-picking sim — binding/shear pin physics, spool/serrated drivers, tension pad, level path, cutaway rendering |
| Ballpark (`games/ballpark/`) | `.claude/ballpark.md` | Any work on the estimation trivia — question bank + range rules, log/linear dial math, proximity scoring, daily seeding |
| Tilt Labyrinth (`games/tilt-labyrinth/`) | `.claude/tilt-labyrinth.md` | Any work on the tilt maze — motion/drag input, ball physics, hole capture rules, board authoring + BFS fairness gate |
| Wayfinder (`games/wayfinder/`) | `.claude/wayfinder.md` | Any work on the orienteering sim — WebGL2 terrain/sky/water renderer, heightfield + land grids, ISOM map generation, compass/bearing/pace maths, the 9-lesson engine |
| Sky Lantern (`games/sky-lantern/`) | `.claude/sky-lantern.md` | Any work on the breath-flight game — mic RMS→breath mapping, burner/heat model, level generator + its three fairness gates |
| Signal Hunt (`games/signal-hunt/`) | `.claude/signal-hunt.md` | Any work on the hidden-object hunt — world/decoy generation, pan-pinch input, share codes and duel flow, colourblind labels |
| Turret Builder (`games/turret-builder/`) | `.claude/turret-builder.md` | Any work on the module-grid tower defense — the payload model and the CD's worked example (asserted to the decimal), the damage-decays/effects-don't rule, super-linear stack curves, diagonal boosters, the fifteen named combos and the discoveries codex, orthogonal sharing between turrets and walls, the **placement rules** (a module must touch a turret or wall, a booster a turret diagonal — `hostFor()` is the same walk that wires the grid) and the red-X overlay that teaches them, kinetic-vs-elemental typing and the scaling-armour rule, the narrow HP_LEVEL band, the **five graphics styles** behind the ⚙ dropdown (four cel skins — `toon` by default, plus `mech`, `steampunk` and `stoneage` — and the original `neon`), where a skin supplies a palette plus optional per-part shape overrides, the type colour and the creep silhouette are never a skin's to change, terrain is decided per MAP rather than per cell, and scatter comes from a stable hash rather than the seeded RNG; the **grid-aligned road** (a paving joint on every road-cell boundary, so a road cell reads as the one wall slot it is) with **entrance/exit arrows** on its two end cells; and the two test suites |
| Neon Clash (`games/neon-clash/`) | `.claude/neon-clash.md` | Any work on the real-time card skirmish — the rotated two-player tray, the unit/building/**spell** card-type contract every rule branches on, the deploy contract (drag **or** tap-to-arm, and the border rule that clamps a cross-line aim onto your own side), bunker/garrison rules, the fireball falloff, the siege lock, the base turret and its rim-measured envelope, the **two-second spell lob** that is the contract for every future spell, the **sudden-death energy ramp** to a 10:00 wall, the 3-second **finale**, the five music tracks and their tempo scaling, unit stats, the AI ladder, and the **three graphics styles** (`neon` / cel-shaded `toon` / pre-rendered 3D `sprite`) behind the settings cogwheel — where "a skin is paint" is the invariant, `glow()` goes no-op instead of branching, arena scenery is seeded once and shared between styles, and the sprite atlas loads lazily with a toon fallback (its 3D source and build script live in `games/neon-clash/models/`) |
| Phasic (`games/phasic/`) | `.claude/phasic.md` | Any work on the phase-change block sort — soft-body particle physics, symmetric phase/base rules, gas guidance field, gravity-well bucket, curriculum blocks + complexity metric, generator/solver (three board templates, in-path obstacle weaving), STUCK ghost-replay, in-game wiki + tactics registry, resting-freeze fairness rule, chrome/layout (landscape column, rotation self-heal), proprietary-license carve-out, iOS-port notes |

| Fire Clicker (`games/fire-clicker/`) | `.claude/fire-clicker.md` | Any work on the snowy-village fire-keeping sim — tap-banked burn seconds, the villager state machine (huddle/hide when cold, gather wood/stone/food when warm), the 5-minute day/night cycle and its punch-hole lighting, upgrades incl. the firekeeper auto-stoker, the **banded scene layout** (a build district for every building, a work band that is nothing but the sites and the lanes villagers walk, and the rule that nothing is ever built on a lane), the **five-stage ladder** off one `STAGES` table (CAMP→VILLAGE→TOWN→CITY→METROPOLIS: house caps 5→32 with buildings shrinking each rung, straw→timber→brick→stone→glass, footpaths→avenue→lit street grid, and the **hearth ladder** campfire→stove→furnace→steam plant→core in which the flame never changes, only its housing), civic buildings that upgrade in place, the **EVOLUTION** prestige loop (embers as a pure function of a **high-water mark**, so a second run to the same depth banks nothing), the **MISHAP layer** (injury/theft/blaze off one `MISHAPS` table, escalating per rung, closed by tapping and by the rank of civic building that answers — plus the thief who sneaks between the buildings with a growing sack, and the **grab ceiling** that stops a share-of-the-stockpile theft becoming an unbounded tax on saving), the `LADDER-SPEC` markers the pacing eval slices its model out of (`mishapDrag` included), the long-term **Kardashev roadmap** in `games/fire-clicker/TODO.md`, and its **proprietary-license** status (one of the nine protected games) |

| Music Mixer (`games/music-mixer/`) | `.claude/music-mixer.md` | Any work on the 15-pad stem mixer **or the song recorder built on it** — the **three selections** the song dropdown offers (nothing, RECORD NEW SONG, a song) and the **two pad behaviours** under them (a song GATES a running transport, the recording kit TRIGGERS notes; separate paths, because triggers stack and a live note joins past the song gate so an outgoing song's tails stay damped), the **two pad modes** (hold, and the tap-to-lock toggle whose locks deliberately outlive a switch back to hold — suspended, never cleared, while TAP PAD is active), the **contact-patch** hit test that makes one fingertip on a seam hold two pads and eight fingers hold fifteen (and why fingers go through **touch** events, never pointer events), the pad layout contract (hue climbs each column in turn, red bottom-left to magenta top-right, percussion the right column), the **notation contract** for ~450 pattern strings plus the arrangement, the five voice factories, the Karplus-Strong bake and the **envelope rule** that every segment must be clamped to the note's own length (Web Audio runs automation in time order, so a note shorter than its attack+decay otherwise rings a second time after it has stopped), the **cent**-based scales that make gamelan really slendro and raga really just-intonation and that let a recording be **transposed** (pads store scale degrees, never pitches), per-song level trims, the schedule-everything/gate-with-gain scheduler, the rule that it renders in **DOM/CSS rather than Canvas 2D**, and the recording half — the countdown, the **tempo and metre detection** from tap times alone and how far to trust it (`.claude/notes/20260918-tempo-and-metre-from-taps.md`), the **loop edges** (a take is trimmed back to whole bars and shifted so bar one lands at t=0, both derived rather than stored), non-destructive snap and intro padding, overdub as a transaction, the moving-window erase handle, the **export** that renders a take into this game's own SONGS[] notation as a seed rather than a drop-in (DORIAN, the sixth song, is one of the CD's takes grown into a full arrangement, and is the worked example of that path), and DELETE, whose confirm deliberately opens at the far end of the screen from the menu row that asked for it |

**Standing rule for all games and game updates:** If the design spec is unclear or internally inconsistent, ask clarifying questions before writing code.

**Standing rule — discovery over instruction (CD, 2026-09-17):** Build the
affordance, not the caption. If a control looks like something the player wants
to touch, they will touch it, and discovering what it does beats being told. No
uninvited helper text on the play surface: if a player would find it within one
touch, delete the text and spend the effort on making the thing obviously
touchable and the first touch unmistakable. A timed auto-dismiss does not
rescue an unearned hint. Deep explanation belongs behind an opt-in (a ⚙ or ⓘ
panel), where it can be as thorough as it likes. Full rule, including the four
cases where on-screen text does earn its place: `games/CLAUDE.md` § Discovery
over instruction.

## Shared game conventions

See `games/CLAUDE.md` for the full shared conventions table (fonts, palette, input, etc.).

## zmh-producer

This repo carries a zmh-producer config at `.claude/zmh/producer.md`
(environment, backlog layout, validation gate, integration/publish rules for
the `/zmh-producer:*` commands). The gates it names live in `.claude/scripts/`;
gameplay drive suites worth keeping live in `.claude/tests/`; session learnings
go to `.claude/notes/`.

**Plugin bootstrap.** Remote containers never fetch the marketplace a repo
declares, so the plugin arrives via `.claude/hooks/session-start.sh`
(registered under `hooks.SessionStart` in `.claude/settings.json`, which also
names the marketplace and `enabledPlugins`). It is a no-op locally. If
`/zmh-producer:*` still fails to resolve — always the case in **multi-repo**
sessions, where the harness never fires a repo-local hook — run
`/load-plugins` once per fresh container.

`.claude/hooks/session-start.sh` (above its `repo-specific` marker) and
`.claude/commands/load-plugins.md` are **verbatim copies** from
`zmhstudio/plugins/zmh-producer/templates/`. Update them by re-copying, never
by hand-editing this repo's copy; only the section below the hook's marker is
this repo's to edit (currently a deliberate no-op — nothing to install).
Adopting another plugin needs no hook change, just another
`"<plugin>@zmhstudio": true` in `enabledPlugins`. Gotchas and the four
verified bootstrap paths: `.claude/notes/20260822-zmh-plugin-bootstrap.md`.
