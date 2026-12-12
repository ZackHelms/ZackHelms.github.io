# Games — Shared Context

Each game is a **single self-contained HTML file** (inline CSS + JS, no external
libraries). Work on each game happens in a **dedicated Claude Code session**.
Detailed context for individual games lives in `.claude/<game>.md` at the repo root.

**Documented exception — baked assets.** A game in its own subdirectory may ship
*generated* binary assets beside its HTML when the alternative is worse: Neon
Clash's `sprite` graphics style is a 1.5 MB pre-rendered atlas
(`games/neon-clash/sprites/`, built from 3D source in
`games/neon-clash/models/`), which base64-inlining would bloat the HTML by ~2 MB
for every visitor including the ones who never pick that style. The bar for
doing this: the asset is **generated from source that lives in the repo** by a
committed, dependency-free build script; it loads **lazily**, only when the
feature that needs it is selected; and the game **degrades to a working style**
if it never arrives. Piano Tiles' `.mp3` files are the older, hand-authored
precedent.

---

## Discovery over instruction (CD standing rule, 2026-09-17)

**Build the affordance, not the caption.** If a control looks like something
the player wants to touch, they will touch it, and finding out what it does is
more fun than being told. A game that explains itself before the player has
tried anything has replaced the best thirty seconds it had.

Music Mixer shipped with `HOLD A PAD TO PLAY ITS TRACK` floating over the grid
and the CD cut it on sight: the pads already look like lamps behind plastic, so
the text was answering a question nobody had while covering one of the pads it
was describing. **A timed auto-dismiss does not rescue an unearned hint** — it
is still instruction, and it still sits on top of the thing it points at for as
long as it is up.

The test is one question: **would a player discover this within one touch?**
If yes, delete the text and spend the effort on the affordance and on the
feedback instead — make the touchable thing obviously touchable (depth,
highlight, a pressed state), and make the first touch answer unmistakably
(light, sound, movement, a number moving). That pairing *is* the tutorial.

On-screen text still earns its place in four cases, and the common thread is
that it answers a question the player is **already asking**:

- **A rule the board cannot show, shown while the player is acting on it.**
  Turret-builder scrims every illegal cell and captions the placement rule
  *while a card is held* — contextual, gone when the card is down, and it
  answers "why won't this go here?" at the moment it is asked.
- **A control with no physical affordance.** Sky-lantern's microphone and
  tilt-labyrinth's motion permission cannot be guessed from pixels; say so
  once, on the screen where the player opts in.
- **A refusal or a consequence.** Why the deploy was rejected, what the mishap
  is costing, that the run is over. Never silent.
- **Anything deep, behind an opt-in.** A ⚙ settings panel or an ⓘ overlay can
  be as thorough as it likes — Music Mixer's cogwheel still explains the
  layout, the pulse and the keyboard in full. Opt-in text is reference
  material; uninvited text on the play surface is a lecture.

What this rule is *not*: an argument for hiding a mechanic the player cannot
find by touching anything (see § Assists that delete the system for the mirror
image — an affordance so helpful it deletes the decision). Discoverable means
one touch away, not buried.

---

## Shared Conventions

| Convention | Detail |
|-----------|--------|
| Fonts | `'Black Ops One'` (headings) + `'Share Tech Mono'` (body/mono) via Google Fonts |
| Palette | `--bg:#06060e` `--panel:#0b0b16` `--border:#1a1a30` `--green:#39ff14` `--gold:#ffc300` `--blue:#4488ff` `--red:#ff2244` `--white:#dde3ff` `--dim:#8899bb` `--purple:#b44fff` |
| Rendering | Canvas 2D, `requestAnimationFrame` loop, delta-time **clamped to [0, ~100 ms]**: a frame's timestamp can precede the moment the script started, so the first `dt` can come out negative, and one negative step through Animation Rigs A004's physics made every figure NaN for good (2026-10-05). **Documented exception:** `wayfinder/` renders with hand-written **WebGL2 + GLSL** — real 3D terrain is not achievable in Canvas 2D and Three.js would break the no-external-libraries rule. All its assets are still generated procedurally in-file, it keeps a 2D canvas over the top for the HUD, and it degrades gracefully (simulation, map and compass all still run) when WebGL2 is unavailable. `driving-simulator/` is the second hand-written WebGL2 game (2026-11-01; Interlock renders through Three.js): realistic driving with shadows, headlights, a working rear-view mirror and a cockpit is not reachable in Canvas 2D; it renders camera-relative (every mesh drawn at `anchor - eye`) so precision holds 100 km down the road, keeps a 2D canvas over the top for the wheel, pedals and speed, and shows a plain message where WebGL2 is missing. Its transferable lessons (precision on an endless world, a mirror FBO that is already tonemapped, parts on a lofted body, an unbounded loop that reads as `Target crashed`, a `tick()`/`teleport()` split for checks): `.claude/notes/20261101-a-realistic-webgl2-scene-in-one-file.md`. `colony-sim/` is another (2026-11-26): a 1 km island with thousands of trees and fleshed-out settlers, built from `src/` modules into one page like Interlock but with no third-party renderer. Reach for WebGL only when a game genuinely cannot exist without it. **Second documented exception:** `music-mixer/` renders its play surface in **DOM/CSS** — fifteen buttons whose coloured cap, lamp layer, filament core and specular streak are stacked gradients, with `box-shadow` supplying the bezel, the body depth and the coloured light bleed onto neighbouring pads for free. It is a control surface rather than a rendered scene: a canvas would have to re-implement all of that and would still lose crisp text labels. JS only ever writes two custom properties (`--glow`, `--pulse`); there is no draw loop |
| Input | Touch + mouse events, `user-select:none`, `touch-action:manipulation` |
| No dependencies | Zero external JS libs; Google Fonts is the only external resource. **Documented exception:** `cyoa/` calls the Anthropic Messages API at runtime with the player's own key (raw `fetch`, no SDK), and optionally OpenAI / ElevenLabs — `.claude/cyoa.md`; `cyoa2/` calls the Anthropic Messages API the same way, only where the player has given Claude a part of the table, and optionally OpenAI's speech for the narrator's voice (the player's own key again): its default Game Master is a script and its default narrator the device's own voice, and with those the page calls nothing at all; its other phones at the table connect phone to phone over WebRTC with no server and no STUN, so that calls nothing either — `.claude/cyoa2.md` |
| Responsive | Portrait/landscape via `@media (orientation:landscape)` or `100dvh` layout; a canvas inside a flex column needs `min-height:0` or its intrinsic 300:150 ratio overflows landscape |
| Canvas sizing | A fullscreen canvas needs explicit CSS `width:100%;height:100%` — `position:absolute;inset:0` alone does NOT stretch a replaced element, it renders at its intrinsic (dpr-scaled) attribute size and the page looks 2–3× zoomed. A layout that rescales stored positions by a relative factor (newCell/oldCell) must floor the derived scale above zero AND make repeated calls strict no-ops: a transient degenerate viewport once drove phasic's cell size negative, and a `oldCell>0` guard then silently dropped every healing rescale — the squish became permanent until reload (2026-07-31 rotation bug). **Lay out in the space pointer events resolve in.** Sizing the backing store from `window.innerWidth/innerHeight` while reading taps off `getBoundingClientRect()` uses two coordinate spaces that iOS makes disagree: after rotating into landscape, Safari's chrome can leave the canvas box *shorter* than `innerHeight`, CSS squashes the taller backing store into it, and every sprite is drawn higher than it is hit-tested — by an offset that **grows with y**, so it reads as "the thing low on the screen stopped answering taps" while the top of the scene looks fine (2026-08-28: fire-clicker's campfire answered only taps at the bottom of its drawn circle and below). A game needs exactly one of two cures: **measure the element** — one `viewBox()` helper wrapping `getBoundingClientRect()` that every layout number comes from (fire-clicker) — or **pin the CSS size** to the numbers you sized the backing store with (`cv.style.width = W + 'px'`, turret-builder). What you cannot do is size from `inner*` and leave the box to `width:100%`. Rotation compounds it: iOS can hand every rotation event a stale box and then never fire again, so pair either cure with phasic's `reflow()` (three passes across `resize`/`orientationchange`/`visualViewport`) plus a cheap re-measure in the frame loop — all strict no-ops once the box settles, provided the layout function is idempotent for a given box. **A guard written as `innerWidth !== W` cannot fire**, because both sides of it are the wrong space; that is how fire-clicker shipped the bug twice in one day. Diagnose any page with `.claude/scripts/check-canvas-space.cjs` — but **read its whole line, not the SQUASH number**. That probe EXEMPTS any canvas carrying an inline `style.width`/`style.height` (it prints `pinned=inline-css`), because that is cure #2 and the probe reaches the element through a stylesheet it could otherwise prise apart. A page whose framework sets those for you is therefore never measured at all: interlock reported `CANVAS=ok … SQUASH=1.000` while sitting on a real 0.711 squash, because three.js's `renderer.setSize()` writes them by default (2026-09-20). The probe also shrinks the box with a percentage `max-height`, which resolves to `none` against an auto-height body — so on such a page it could not have moved the box even unexempted. `SQUASH=1.000` next to `pinned=` is an exemption, not evidence; pin the box in **px** from a suite of your own and check what actually matters, which is whether a tap at the pixel a thing is DRAWN on hits that thing |
| Canvas-drawn UI | Buttons/cards drawn on the canvas keep their hitbox arrays (`cardRects`-style) in JS — any branch that hides the widgets MUST clear the arrays too, or invisible stale hitboxes swallow taps (2026-07-24 grid-defense bug). Canvas has **no layout engine**: nothing clips, nothing reflows, nothing reports a collision, so assert what a layout engine would — every button rect inside the viewport, no two overlapping, and every off-button thing a widget points at fully on-screen. Derive the geometry from `W`/`H` in **one** layout function that the renderer and the hit-tester both call; two copies is how a button stops matching what it draws. Assert the layout's own structural invariant too, whatever it is — star-surge's station pairs left-column buttons with left-hand features so no connector line crosses the scene, and re-pairing one still looks "fine" to a screenshot reviewer who does not know the rule (2026-08-23). **Sweep those assertions across viewports, don't run them at one** — with no reflow, a widget sized off a content count and a row sized off a viewport fraction can collide at one aspect ratio and be fine at every other. Six or seven sizes including a landscape and a very narrow one, `page.setViewportSize` between each, **a real `draw()` at every one** (a layout that computes fine still throws in a painter), and collect violations as named strings rather than a boolean so a red tells you which rule broke at which size (2026-08-24) |
| Adding a screen (new state) | Three traps, all from the shared shape (one `state` string, one `update()` that early-returns off `'play'`, one persistent `#overlay`). **(1)** Any *countdown-driven visual* freezes wherever its timer stops ticking: star-surge's `stageBanner` decrements only in update()'s play branch but drew whenever `> 0`, so a gold `STAGE 1 · WAVE 1` sat behind the SHIP DOWN overlay. Scope the draw to the states that tick it — one guard beats auditing the ticker — and assert it by counting pixels **of that element's hue** in its band (a brightness threshold catches the starfield and passes for the wrong reason). **(2)** A handler bound to `#overlay` *inside a screen builder* stacks one listener per time that screen is shown. Bind overlay-level taps **once at init**, scoped by `state === '<screen>'`; the state check doubles as the debounce, since the action moves the state on before the trailing synthetic click. Treat >14 px of finger travel as a scroll, not a tap — `#overlay` scrolls. **(3)** Inserting a new terminal state *orphans the old one*: routing a cleared sector to a report made `endRun(true)` unreachable, dead but maintained-looking. Grep the old terminal for call sites before you finish. Where a screen is also a **save point**, the rule that keeps "resume" from becoming "undo my death" is an asymmetry — write the snapshot wherever the player is idle *and* safe, and clear it on exactly one event, the run ending. **(4)** A screen that bakes something expensive into an offscreen bitmap must key that cache on **everything the bake read** — miss `gfx` and a style switch repaints the whole screen around a logo still in the old style, forever, with no error anywhere; assert the key *differs* between styles, which is two lines and catches the class (2026-08-24). Full write-up incl. what screenshots catch vs. what only driving the flow catches: `.claude/notes/20260823-adding-a-screen-to-a-canvas-game.md` |
| Depth in Canvas 2D (optional) | A top-down sprite can read as flying in **three dimensions** with no second set of art. Project the usual way (`k = FL/z`), then take the screen image of a *direction* — the local Jacobian of the perspective divide, `(d.x - p.x*d.z/p.z) * k` — which is short for a direction pointing away from the camera and full-length for one across it. Build the sprite transform as a **billboard**: long axis along the projected velocity, scaled by that foreshortening, short axis perpendicular, `cos(roll)` banking the wings. A full 3D orthonormal frame is more correct and looks *worse* — a top-down plate's normal is world-up, so a hull crossing the view is exactly edge-on and vanishes. Two degenerate cases must be handled by hand: **floor the foreshortening** (a nose-on plate has zero area, and a sprite that blinks out exactly when it lines up with the camera reads as a bug) and **keep the last good screen direction** rather than resetting (nose-on has no screen direction at all, and resetting snaps the hull to a fixed heading at the one moment you are looking at it). Project once per entity in `update()` and cache it, so the painter stays pure. Give the UI a `z` and paint far → UI → near: that one comparison is the whole reason an entity can pass in front of a logo and drop behind it, with no z-index and no special case. **The upgrade path is real low-poly meshes** (~60 lines: transform, painter-sort faces by mean depth, two-sided normals flipped to face the camera with flipped faces dimmed as undersides, per-face flat shade + a thin panel-gap stroke) — and under meshes the full orthonormal frame IS right, the billboard's degeneracy patches vanish, and hulls genuinely bank (derive bank painter-side from measured motion, state in a WeakMap so the sim objects stay byte-identical). Shade on a HIGH ambient floor (~0.5): over a near-black field a face at 30% of base is invisible on a phone, and the banking it shows goes with it (CD-flagged 2026-08-25). Scenery converts at its shared shape primitives, not per scene — one gradient treatment in the kit relit star-surge's whole station. **Animated lights on a mesh belong in the mesh's own local space**: author them as a rig of points, flatten them into one array at attach time, and transform them in the SAME loop that transforms vertices (appended after them in the scratch arrays) — then a light rides the bank, the spin and the full 3D frame for free and can never drift off its hull. Glow them with three stacked passes under `globalCompositeOperation = 'lighter'` (wide halo, body, hot core), never `shadowBlur`; keep the hot core at the light's OWN hue around 74% lightness, because at near-white the passes stack and every light comes out the same colour. Dim a light by how squarely it faces the camera so one that rotates to the far side of a banking hull does not shine through it. **A small part lying flush on a big flat one sorts by its own centre** (a hole in a board, a decal, a stripe), so whatever sits on the far half of the big part's centre draws underneath it and vanishes: TAAS's plank with holes showed two of its three, a screenshot review passed it, and only a pixel scan that mapped hole-coloured columns back to metres caught it (2026-10-14). Give such parts a sort bias on the primitive itself (TAAS: `{ bias }` in `prim()`, read by `drawParts()`), and check a geometric ask off pixels rather than by eye. The same holds for a part that sits **over** another: TAAS's hair sorted by its own centre, behind the head's, so every person went bald turning to face the camera (2026-10-16); sort such a part with the centre of the part it sits on plus a small bias, and cut away whatever it must not cover (TAAS: `hairOver()` drops the facets in front of the head and below a hairline). Reference: `star-surge/` (`dfDir`, `dfDrawShip`, `DF_ZUI`; meshes: `MESH_SHIP`, `paintMeshFaces`, `dfDrawShipModel`); derivations `.claude/notes/20260824-canvas-pseudo-3d-and-measuring-canvas-cost.md` + `.claude/notes/20260825-low-poly-meshes-in-canvas-2d.md` |
| Editing a large single-file game | These are 600-4000-line single files, so the standard edit is a **span replacement between two anchors** (a python/`sed` block swap, or a large Edit). That silently deletes anything that happened to sit *between* the anchors: on 2026-08-25 a `drawPowerup` defined between `SHIELD_SWEEP` and `drawShip` was swallowed twice by two different rewrites of the code around it, each time surfacing only as a `ReferenceError` from inside `draw()` on the next test run. Before replacing a span, **list what is inside it** (`grep -n '^function\\|^const' <file> | awk` over the line range, or just read the tail of the region), and after any block rewrite parse-check the file (`node .claude/scripts/check-inline-js.cjs <page>`, ~100 ms, line numbers in HTML coordinates) before the smoke gate — never trust the diff to look right. Prefer anchoring on the *start and end of one function* over "from this declaration to that unrelated one" — `.claude/scripts/replace-fn.py` does exactly that by brace-counting, which is safer than any anchor pair you pick by hand. **The sharpest version of the trap is an end anchor that occurs INSIDE the region you meant to keep**: on 2026-09-20 a rewrite of interlock's `geometry()` anchored its end on `function fit(){`, and `fit` sat *inside* the viewport block that had been added just above it — so `viewBox()`, the canvas binding and the reflow wiring were all swallowed, and the page died with `viewBox is not defined`. An anchor pair is only safe if you have looked at what is between them **in the current file**, not in the version you remember. One more trap, hit **twice in one session** (2026-08-29): these files mix **literal Unicode** (`→`, `—`) with **escaped** forms (`\u2192`, `\u2014`), often on adjacent lines, so a text match copied out of your own head fails with a zero-count assertion on a line that looks identical in the terminal. Match on an ASCII-only prefix, `grep` the real bytes first (`cat -A`), or replace by **line range** located with a marker search — and always assert the match count rather than letting a silent no-op through. **That trap has a second stage** (2026-09-18): writing `\uXXXX` inside a shell heredoc can land the *literal character* in the file, and then "fixing" it by substituting ASCII breaks the file outright if the replacement is a quote — `\u2019` arrived as `’`, a tidy-up swapped it for `'` inside a single-quoted JS string, and the game stopped parsing. Escape the apostrophe (`\\'`) or pick the other quote, and **parse-check after any character-level substitution**, not just after a span replacement. **Past ~3,000 lines, work on parts instead** (2026-10-10): `.claude/scripts/page-parts.py split <page> <scratch dir>` cuts the page at its banner comments into one file per section, `join` puts them back byte for byte and parse-checks, and `check` says whether the page was edited behind the parts (`stamp-badge.sh` does exactly that). The shipped page stays the source of truth and the parts stay in the scratchpad |
| Reading pixels back (checks) | `getImageData` returns **unpremultiplied** RGB, so a nearly-transparent fill over a *cleared* canvas reads as its full colour — a 1.6%-alpha shell profiled that way came back flat and bright, and the check that depended on it was meaningless. When a check paints its subject in isolation, **fill the real backdrop first** (`ctx.fillStyle = '#06060e'; fillRect(...)`) so brightness reports what an eye would see. Painting the subject alone is otherwise the right move: star-surge's first shield check measured a box whose radius differed per style, so the sample moved between styles and could land on the hull — it passed with every style's branch collapsed into one. Calling the painter directly onto a blank backdrop removes both confounds at once (2026-08-25) **A drawn number needs its own check**: counting pixels by colour proves the colour and nothing else, so TAAS's wall scoreboard passed every colour row while showing a stale sum in the right red (a break that froze the figures). Compare the masks two different values draw, and step enough frames for any swell or fade to settle first: a bump set after the draw shows on the *next* frame (2026-10-14) |
| Measuring frame cost | **Canvas 2D calls are queued**, so timing a loop of `update()`/`draw()` measures the enqueue and nothing else — it reported 1.43 ms/frame for a scene that was really at 33.3 (2026-08-24), and `getImageData` does not reliably force the flush either. The only honest measurement is **rAF deltas on a live, presenting page**: `.claude/scripts/frame-budget.cjs`. The result is quantized to vsync (16.7 = inside budget, 33.3 = missing every second frame), so it says whether you are over, never how much headroom you have — for that, bisect by stubbing pieces out (`window.drawFoo = () => {}`) and see which removal brings a red page back under. And never copy the screenshot tools' launch flags into a perf tool: `--use-angle=swiftshader` (which they need so WebGL pages render at all) drags the 2D canvas onto software rasterization too, and takes the same page from 16.7 ms to 50.0 ms. **Blit baked sprites on whole device pixels** (`Math.round(x * dpr) / dpr`): a scrolling camera puts every blit at a fractional offset, which forces a resampling copy per sprite, and that alone took TAAS's robot factory from 0 to ~30 of 149 frames over budget (2026-10-13; the same fix plus a 2x canvas cap is in `.claude/taas.md` § Robot factory mode, Measured) |
| Whole songs in WebAudio | Beyond a loop: five ~5-minute arrangements of fifteen independent stems each, synthesized live from pattern-string tables with **no audio asset at all** (music-mixer). The reusable parts are the data model (patterns + an arrangement, never a note list), a **cent**-based scale table so a song can be genuinely non-12-TET where its genre is, five parameterised voice factories rather than per-instrument functions, the Karplus-Strong workaround (a `DelayNode` in a feedback loop cannot go below one render quantum — ~375 Hz at 48 kHz — so bake the string in plain JS and pitch it with `playbackRate`), and the scheduling rule: **schedule every track every step and gate with a per-track `GainNode`**, because gating at schedule time means a pad pressed 50 ms before a beat misses that beat, which is exactly when a player reaches for a drum. Also non-optional: a limiter before the master (fifteen stems is a loud sum) and a per-song level trim, without which the song picker doubles as a volume control (measured 2.6x spread). Full derivation: `.claude/notes/20260917-webaudio-song-engine.md` |
| Audio | WebAudio-synthesized only (no audio files): lazy AudioContext on first gesture (iOS), `sfxGain`/`musicGain` masters, oscillator/noise SFX + lookahead-sequencer music loop, persisted 🔊/🔇 mute top-left, suspend on `visibilitychange`; never hand an `AudioParam` a value you have not checked is finite: `setTargetAtTime(NaN)` throws, and inside the frame loop it stops everything after it, every frame (Colony Sim, 2026-11-26: an off-the-map camera read `seaD[]` out of range, so the clock, panels and autosave froze until the camera came back) (SFX+music standard for **every** game — retrofitted repo-wide 2026-07-24). Shared buffers (noise etc.) are created in `audioInit`, never lazily inside one SFX (another consumer stays silent); overlay/menu tap handlers call `audioInit()` too — the first iOS gesture is usually a DOM button, not the canvas |
| Mixing without ears | Nobody in this container can listen, so **measure a level instead of guessing it**: hang an `AnalyserNode` on each bus (`SND.probe(bus)` in TAAS) and compare RMS over a second or two in headless Chromium. It runs once a tap has resumed the context, and an analyser need not reach the destination to be fed. TAAS's first room tone, set by feel, came out **three times the music's RMS** in the factory; measured and set to about a third of it, the suite now asserts `ambience < 0.6 x music`. Filtered noise is the usual culprit: a low-passed bed keeps far more energy than its quiet sound suggests, and most of it is below what a phone speaker plays, so it is loud on headphones and inaudible on the phone. To assert a cross-fade, read each bed's `gain.value` after about four time constants of `setTargetAtTime`, not straight after the call |
| Back button | Every game has a top-left ← link back to the games hub, left-most control, mute button immediately to its right — see § Hub Back Button |
| Third chrome button | A game adding a **third** top-left control (a ⚙ settings cogwheel, typically) pushes the row out to ~x=140. Any canvas-drawn HUD sitting at x<140 in the top ~42 px is then *behind* it — opaque `var(--panel)` buttons, so the text simply disappears. The two fixes are *beside* the chrome or *below* it, and which one applies is arithmetic, not a rule of thumb. **Beside** works when the left block is genuinely short and the right block is right-aligned with room to spare: Ember Depths draws `DEPTH n` / `◈ gold` from x=148 (~75 px wide at 13 px Black Ops One) against an HP bar whose left edge is at 238 on a 390 px screen. So measure it — `measureText` the left block's widest state against the right block's left edge — and make the right block **shrink itself** (`bw = Math.min(150, W - 250)`) so the gap survives a narrow screen; a fixed-width right block just moves the collision to the small viewport instead of removing it. **Below** is the fallback for when they cannot both fit: Star Surge's stage/score line is ~150 px and right-aligned, so there is no beside to move it to. Star Surge had been drawing "SECTOR" under the mute button since before the cogwheel existed, unnoticed — check the collision when you add the button, not after a report |
| Scrolling overlays | A full-screen `#overlay` that is a **centred flex column and also scrolls** (`justify-content:center` + `overflow-y:auto`) **clips its own overflow at the top**: content taller than the viewport begins *above* the scroll origin and cannot be reached at any scroll position. No scrollbar hint, no error, no console warning — the rows are simply gone, and the ones that go first are the ones at the top (a heading, a character's name, the first row of a list). Nearly every game here uses exactly that shape, so assume it applies until swept. The fix is **structural**, not a class each tall screen opts into — ember-depths shipped the opt-in version first and the screen that was actually clipping turned out to be the **title** screen in landscape, with `EMBER DEPTHS` 9-24 px out of reach on every phone size tested (2026-08-27). Three lines, no opt-in: `#overlay{justify-content:flex-start}` + `#overlay>:first-child{margin-top:auto}` + `#overlay>:last-child{margin-bottom:auto}`. Auto margins absorb the slack, so short content still centres exactly as it did before; once there is no slack they collapse to zero, so tall content pins to the top with every row reachable. Assert it rather than eyeballing it: for each overlay screen, at several viewports **portrait and landscape**, set `overlay.scrollTop = -9999` and require `first.getBoundingClientRect().top - overlay.getBoundingClientRect().top >= 0`. Both orientations, because they clip different screens — the long ones (a camp, a shop, a stats list) overflow in portrait, the short ones only in landscape. Reference: `ember-depths/`, swept by `.claude/tests/drive-ember-depths.cjs` |
| Assists that delete the system | An automatic convenience that also removes the **decision** removes the mechanic it was helping with. Ember Depths' tap-to-move auto-path treated any visible trap as a wall, so every hazard on the board was routed around for free — traps could only ever catch a player who walked onto one on purpose, and six trap types, a status system and a whole skill node were paying rent on a mechanic that cost nothing to ignore (2026-08-27: made blind to traps, and avoiding one is the player's work again). The tell is that the assist fires on the same input as the ordinary action, so the player never chooses it and never knows it happened. Ask of any auto-aim, snap, magnetism or pathing assist: **what decision does this take away, and is that decision the game?** Keep the assist where the removed decision is busywork (a path around a *wall* is not a choice); drop it where the decision was the point. And when you drop one, give the newly-possible failure an interrupt — springing a trap now clears `pathQueue`, because five of the six do no damage and would otherwise not stop the walk at all |
| Simulated agents: role flags | **When an entity's role flag can change at runtime, the state machine must release it from any role-exclusive state.** Fire-clicker's `syncVillagers()` re-flags `v.keeper = i >= popCap()`, so buying a RECRUIT demotes the villager at the old boundary from keeper to worker — and left it standing in `keeperWait`, a state nothing but a keeper can exit. **Every recruit bought after a firekeeper permanently retired one villager** (8 of 13 idle by day 30, 2026-08-28). Nothing on screen showed it: the villagers stood around the fire, which is exactly where a keeper belongs, and no rule test caught it because no rule was broken. The only signal was an aggregate that did not match arithmetic — a measured work cycle 32% longer than the model predicted. Release on the transition (`if (k !== v.keeper) { v.keeper = k; vRelease(v); v.state = 'idle'; }`), and assert the invariant directly rather than trusting that it is obvious |
| Simulated agents: a chance per job, not per try | **A per-attempt probability inside a retry loop is not a per-job probability.** TAAS's seller, told to sell only planks, reaches into the bin until it finds one; rolling its 1-in-20 slip on every reach put the same junk in front of the die again and again, and behind an untold operator about 40% of the junk got sold anyway (customer satisfaction 35%), which is not "rarely slips" (2026-10-14). Decide the slip **once per job** (one sale, held in `r.hunt` until the sale ends) and let each try roll only for what really varies per try (whether this reach finds a plank). Assert the grain with the named dice: a hunt of several reaches must consume exactly one `slip` die. Whenever a loop can revisit the same object, ask what event the probability is per, and roll it at exactly that grain |
| Rewarding skill (idle/incremental) | Whether skilled play actually pays is **measurable, and usually worse than it feels**: fire-clicker's optimal and naive personas arrived within **6% of each other** after thirteen simulated hours, which is the shape of a game where nothing the player does matters and is invisible from inside a single playthrough. Two personas measured against each other are a better instrument than either alone (`.claude/tests/eval-<slug>.cjs`). The fix that generalises: give the active player a bonus **the automation structurally cannot earn** — not a rule that says "no bonus for idlers", but two numbers that cannot both be satisfied. Fire-clicker's ROARING FIRE pays a camp-wide speed bonus above 75% of the fuel bank while the auto-stoker only tops up below 35%, so an auto-tended fire never crosses the line (measured: 100% vs 0.4% of the run). Then **assert the gap** — a balance property nobody asserts regresses silently. But assert it on **what the game is about**, not on a convenient number: fire-clicker measured the gap at POP 15/20 until a cost-curve flattening made recruits cheap for *everyone*, at which point the gap read 1.33x while optimal play still reached every stage twice as fast — and the naive persona reached POP 10 **first**, because the optimal opening buys throughput instead. A proxy that ranks naive play ahead of optimal play is measuring the proxy. When a balance assertion goes red after a curve change, **check whether the metric still discriminates before touching the game** (the first response here was to raise the skill lever's ceiling; it moved 1.33x to 1.40x and proved the lever was not the problem). Related: a skill lever still has to scale with the economy it is a lever on — fire-clicker's BELLOWS ceiling grows with the stage — or effort quietly stops mattering exactly as the numbers get big. Method: `.claude/notes/20260828-pacing-a-real-time-game-in-wall-clock-hours.md` |
| Unlocks that wait on an event | **Content revealed the first time its trigger happens can stay hidden for good under good play**, and that is a feature to assert, not a bug to fix. TAAS's robot factory adds an instruction to the player's list the first time a robot makes the mistake it prevents (the CD's call, 2026-10-14). An operator told early to recycle bad logs means the seller is never handed a dowel, so the seller's "only sell planks" instruction never appears at all. Two consequences. **Never define an eval milestone, achievement or completion check as "everything unlocked"**: TAAS's first eval milestone, "all six instructions in place", never fired for the best persona, and read as a balance failure until the cause was traced. And **assert the masking on purpose, on the mechanism rather than on a persona's luck**: TAAS's eval first checked that the attentive persona never saw that mistake, and a later change (logs that cost $1, so slots came later) made the persona too slow to keep it, which said nothing about the mechanism. The rules suite now plays a day with the operator told everything and slips held off and requires the instruction never to join the list, beside an untold day where it does. The same shape fits any codex, discovery list or tutorial step that keys off an event the player can learn to prevent. **And assert the mirror image: a way out exists.** Wherever the game lets trouble pile up, every kind of trouble must have a remedy that really unlocks in play. TAAS's third brief let a seller's bin fill with junk that no instruction could clear, and the CD watched it fill; the eval now checks the remedies in the data, that each one joins the list in an untold run (which meets everything), and that wherever a bin fills the remedies are already on that persona's list, failing with "NO WAY OUT" otherwise (proved against the third-brief page, 2026-10-14). Reference: `.claude/taas.md` § Robot factory mode |
| Proving an option does nothing | To show that a choice is inert (an instruction on the wrong robot, an instruction whose subject has been removed from the game, a skin, a setting meant to be cosmetic), **play the same seed twice, with and without it, and require the event logs to match roll for roll**. That only works if the simulation **rolls dice only where the option is actually consulted**: TAAS's factory names every roll (`roll(s, 'slip', ...)`) and a robot rolls for a slip only when it holds the instruction the moment asks about, so an instruction about another job consumes no randomness and the two days are byte-identical (`drive-taas-factory.cjs` § 7, "crossed wires"). A sim that draws one random number per tick whatever happens cannot prove this, because any extra branch shifts every later roll. The same naming gives tests a lever: `s.force[name]` is a queue of what the next rolls of that name come up, so a row can stage one exact mistake without touching the odds. Compare turret-builder's one-scenario-per-style check (no gameplay RNG at all) and CYOA2's one counted dice generator per deed |
| Chrome above overlays | The ← and 🔊 buttons must sit at a **higher z-index than any full-screen overlay** (menu / game-over / win). Give the chrome `z-index:80` and overlays `70`. Otherwise the overlay swallows both, and since music is usually playing *behind* a menu or win screen, the player cannot mute exactly when they most want to (2026-07-25: shipped that way in locksport, caught by a drive test that could not tap `#mute-btn` after a reload) |
| Portrait lock (optional) | A game whose layout only works in portrait can lock itself in software rather than reflowing: size the app shell to `innerHeight x innerWidth` and `transform: rotate(-screen.orientation.angle)` when a **touch** device goes landscape (leave a desktop window alone — clamp it to a centred portrait column instead). Two gotchas: `position:fixed` overlays must be nested *inside* the transformed shell or they stay landscape, and every pointer handler must un-rotate `clientX/clientY` about the element centre (a +-90 deg rotation keeps the bounding box centred on it) — `getBoundingClientRect().left` alone is wrong under a transform. `clientWidth/clientHeight` are layout sizes and stay correct. Reference: `neon-clash/` `applyView()` + `localPt()` |
| Native form controls | A `<select>` (or any native picker) must **not** be wired through a `bindTap`-style helper. Those helpers bind `touchend` with `preventDefault()` to stop iOS double-firing, and that stops the native picker ever opening. Listen for `change` and leave the tap helper off it (2026-08-23, neon-clash's style dropdown) |
| Graphics styles (optional) | A game may offer more than one art direction. The invariant is **a skin is paint**: nothing in the sim knows a skin exists, so a mid-match switch cannot change an outcome — assert that directly (same stats, costs, ranges and a real deploy's landing coordinates, byte-identical under both). In a game with no gameplay RNG the strongest form is cheap: run **one deterministic scenario per style, drawing real frames between ticks**, and require every gameplay number to come out byte-identical (turret-builder does this across five styles). Drawing between the ticks is the point — stepping the sim alone cannot see a draw function that writes to an entity, caches onto a tile, or moves the board geometry, which is exactly what a large skin system invites. Keep **identity counters out of the snapshot**: an entity id from a page-lifetime sequence differs between styles for bookkeeping reasons alone, and turret-builder's first version failed on four of five styles for that and nothing else. Two mechanics carry most of it: make `glow()` a **no-op** under a skin with no bloom rather than branching at its thirty-odd call sites (an effect written later in the neon idiom is then automatically right in both), and dispatch at the one shared sprite entry point so cards and drag ghosts can never drift from the thing they deploy. Chrome differs only by palette → a `THEME[skin]` table; the world differs structurally → alternate draw routines. **Past two styles, make the skin a TABLE, not a branch**: `SKINS[id] = {pal, turret?, creep?, module?, ...}`, one base palette that the others override key-by-key, and a live `SK`/palette pair reassigned on switch rather than looked up per call (the cel helper alone runs hundreds of times a frame). **Exception**: a style that only restyles ONE class of thing and deliberately shares an existing style's treatment for everything else needs no table — star-surge's 3D MODELS style changes hulls only, lands on the neon side of every existing binary branch on purpose (weapons fire is emissive whatever the hull is made of), and its whole dispatch is three `paintShip`/`paintEnemy`/`paintBoss` entry points; the table is for styles that restyle everything. When a **second** style joins that family, give the family a predicate (`meshGfx()`) and ask *that* everywhere scenery branches, rather than naming a style — star-surge's fourth style then needed no scenery edits at all. **A style may legitimately resize the art, and that is still paint**: star-surge flies the player at 3x and ordinary enemies at 2x with no hitbox moved, so a ship genuinely overhangs the box it is hit on. Two things follow. Make the scale **context-aware** — pass a `portrait` flag through the sprite dispatchers, because fixed art boxes (a character-select bay, a drydock, a logo baked out of hulls) will overflow or lose their legibility at 3x while the field is exactly where the oversize belongs. And grow the **chrome that rings a hull** (shield bubbles, status halos) by the same factor, or it disappears inside the art. Both are assertable off a painted bounding box — but assert them as **field vs framed within one style**, not style-vs-style: that resize began as one style's trait and the CD then asked for it in all five (2026-08-27), at which point the style-vs-style ratio read 1.00 and would have passed with the scale-up deleted from the file. Sweep every style even so, because one factor arrives by **three different mechanisms** — a geometry/mesh scale where hairline strokes must not thicken, a `ctx.scale` around a hand-drawn painter where the ink outline must, and a re-BAKE at the final size for a pre-rendered style (blitting a small bake bigger just ships a blurry hull, and a baked sheet's bytes go as the square of the scale, so the cache budget moves with it). Note `shadowBlur` ignores the CTM, so a glowing style's measured ratio lands a little under the factor (2.95 for 3) — band accordingly. Each override draws in the **local space its wrapper set up** — origin placed, contact shadow laid, HP bars and other rules readouts still the wrapper's — so a skin can change how a thing looks and cannot change where it is or what it reports. Two things are never a skin's to change: the **type colour** (it is how the board answers "what is that") and the **type silhouette** (hang furniture around the shared path; rotate the furniture to the heading and leave the identity shape unrotated). Turret-builder runs four cel skins that way (`toon`/`mech`/`steampunk`/`stoneage`). Scenery gets baked once from a seeded PRNG, never re-rolled per frame. And **counter-rotate the cel highlight out of the sprite's own frame** (`frameRot()` reads the rotation back off the live transform): a sprite drawn inside `ctx.rotate(...)` otherwise drags its light source round with it and reads as a flat shape, not a lit one. That one has now been missed by **both** independent re-derivations (star-surge's spinner, turret-builder's tracking turret — 90 deg of drift, fixed 2026-08-23), and it is assertable, not a matter of taste: paint the sprite at several rotations, walk a pixel ring inside a solid part, and require the brightest sample's bearing to hold still. Two follow-ups from turret-builder's four-skin pass: that sprite measurement **only bites where the skin swings a large lit body** (a thin cannon past a fixed boiler samples geometry that never rotates and passes whatever `frameRot()` returns), so also expose a hook that paints one **disc** through the cel helper inside a rotated frame — a disc is rotation-invariant, so the bright bearing can only move if the light does, and that tests the mechanism every skin shares; and prove a skin is actually wired by fingerprinting the **silhouette** with a minimum pairwise distance, because a skin whose shape override was never registered still hashes differently on colour alone, and a silhouette hash alone can differ by a single antialiased sample. A style with a **loadable asset** adds one more rule: separate the style that is *selected* from the style being *painted* (`look()`), so it can fall back to a complete style while loading and permanently on failure — and let the fallback style's predicate stay true for everything the new style has not overridden, so a half-ported skin still draws. A **3/4** style also needs depth sorting (back to front by board y) that flat top-down styles must not pay for. Full recipes: `.claude/notes/20260823-canvas-skins-and-cel-shading.md` (cel shading) and `.claude/notes/20260827-offline-prerender-pipeline.md` (baking 3D to sprites) — both deferring to the **`zmh-3d:sprite-prerender`** skill, which owns the runtime half and the rule that a sprite must be baked at the size it is blitted. Reference: `neon-clash/` |
| Pre-rendered art (optional) | When the art a style wants costs more per frame than the game can pay — low-poly meshes, multi-pass glow, heavy `clip()` stacks — but the set of distinct appearances is *enumerable* (N facings × M variants), bake it once into offscreen canvases and blit, the Clash Royale technique. The pipeline is a **loaded skill, not a copy in this repo**: invoke `zmh-3d:sprite-prerender` (zmhstudio plugin, enabled in `.claude/settings.json`) — it carries the cache-key rules, the LRU byte budget, symmetry-aware frame counts, what must stay live, the recorded-transform-track half for flattening a whole animated scene, and the test checks that keep a bake honest. Two headlines worth having before you open it: **the cache key must carry everything the bake read** (a hue-blind key serves last stage's palette forever, with no error anywhere), and **bake at the size you blit** (bytes go as the square of the art scale, so an art-scale change moves the budget too). Reference implementation: `star-surge/`'s SPRITESHEETS style; architecture in `.claude/star-surge.md` § The spritesheet kit. **Two variants now ship here and they are not interchangeable.** Star-surge bakes its own *live 2D painter* into offscreen canvases at load time — no asset, no build step, and the skill's cache/LRU/key rules are the whole story. Neon Clash bakes *actual 3D models* offline into a PNG atlas committed to the repo (`games/neon-clash/models/` → `sprites/`), which is what you want when the art could never be painted live at any price and when the CD wants to re-tune and re-render it later. Choose offline only if you accept its three costs: a shipped binary (so the single-file rule needs the baked-asset exception above), a style that can now *fail to load* (so it needs the `look()` fallback in the row above), and a build script someone must keep runnable. Everything else — bake at the size you blit, budget as the square of art scale, what stays live — is identical, and the skill is the authority. Offline-specific recipe: `.claude/notes/20260827-offline-prerender-pipeline.md`. If the plugin skill will not resolve in a fresh container, see `.claude/notes/20260822-zmh-plugin-bootstrap.md` — an installed plugin is pinned to the marketplace commit it came from, and a directory-source marketplace clone is never fetched at all, so `ls` of its skills is not evidence |
| Placement affordance (optional) | A grid game where the legal cells for the held piece are not obvious should say so **while you hold it** — armed by tap *or* mid-drag, both. Scrim every illegal cell and strike it with a red X, above the tiles (an occupied cell is an illegal cell, and marking only the legal ones answers "can I build on my own tower?" with an absence). Mark the legal cells **only when they are scarce** — turret-builder gates on <=22% of the board: eight legal cells need to glow, a hundred turn the whole map into a highlight and bury the terrain, and there the absence of an X is already the message. Caption the board with the rule in a few words while the piece is held. And where a placement rule and a wiring/adjacency rule both exist, **make them one function** — otherwise the board sells hardware that connects to nothing. Two rules about the art underneath it, both learned the same way: **if the rules are per-cell, every repeating rhythm drawn on the board must be per-cell too.** Turret-builder's road struck its paving joints every 0.72 cell measured *along the path* — a handsome road that silently taught the wrong grid, because a wall occupies one whole cell and the joints never lined up with one. Take the joints off the ordered list of cells the path passes through so each one is a real cell boundary, and delete any second rhythm (centre-line dashes, wear marks) that is spaced by distance rather than by cell. And **where things enter and leave, say so on the board**: an arrow on the first and last path cell, painted from the *path's own* palette so it reads as part of the road rather than as HUD — placed, ideally, on cells the placement rule already refuses, so the marking never competes with the affordance. Reference: `turret-builder/` (`hostFor()`, `placeMask()`, `drawPlaceOverlay()`, `pathOrder`, `drawPathEnds()`) |
| Multi-stage progression | A game with more than two civic/tech tiers must drive them from **one table**, not a chain of booleans. Fire-clicker gated everything on `S.up.village` — fine for two rungs, and the thing a binary cannot express is a third. The failure it invites is a settlement that goes modern in three painters and stays medieval in a fourth, because "is it a village?" gets re-answered independently at every site. One `STAGES[]` row owns everything that changes with scale (house cap, wall material, what the HEARTH is, ground surface, path style, lamp count), `stageIx()` walks the whole table rather than stopping at the first miss (so a save that skipped a rung still reports the truth), and every painter switches on a field rather than testing an id. The test that it worked: **adding a sixth rung should be one row plus one `case` per painter** — if it is more, something has drifted back out of the table. Two things scale together or the illusion breaks: caps GROW while building width SHRINKS (derive width from the column count, so a row always fits), which is what makes a denser grid read as denser rather than just taller. And keep the one prop every rung shares — fire-clicker's flame never changes, only its housing, which is what keeps the lighting anchor, the tap target and the bank ring pinned to one point across all five rungs while the campfire becomes a stove, a furnace, a steam plant and a reactor. Reference: `games/fire-clicker/` (`STAGES`, `stageIx()`, `drawFirePit`) |
| Prestige / reset layers (idle) | When practical upgrades run out, the reset layer is the content. Copy Egg Inc's actual shape, which is the **opposite** of the intuition: a **sub-linear exponent on an exponentially-growing quantity** (soul eggs ≈ `(farmValue/1e6)^0.21`, each a flat +10%) — it only *feels* exponential because the base quantity compounds. Three rules carry most of the value. The reach metric must be **continuous** (total resources gathered, not the stage reached: five discrete values means missing a rung by ten minutes banks the same as stopping an hour earlier). The bonus must be a **pure function of the high-water mark**, never an accumulated total — `embers = f(bestReach)` makes "a second run to the same depth banks nothing" fall out with no special case, makes the count and the mark impossible to drift apart, and lets a curve retune silently re-price every past run; recompute it on load rather than trusting the saved number. And multiply **yield, not speed** — at +900% a speed bonus turns a village of agents into streaking dots. Name exactly what crosses the reset in one object, rebuild the scene from nothing (agents hold references into world state), make the control a **banner rather than a card** (it is the only irreversible action in the game), and assert **both** failure modes: a bonus that changes nothing makes the restart pure loss, one that collapses the ladder deletes the content it was meant to extend. Full method + the Egg Inc research: `.claude/notes/20260829-prestige-layers-and-the-high-water-mark.md` |
| Zoning a scene (agents + buildings) | In a scene where simulated agents walk fixed routes, **derive the layout from named bands and never build on a walking lane**. Canvas has no collision, so a building on a route is not an obstacle — agents stroll straight through it, which reads worse than an obstacle would (fire-clicker's sawbones hut sat squarely on the stockpile→fishing-hole route for a week). Band the ground, author positions in **band-relative space** (`[x of W, y of district]`) so a slot is inside its band by construction and the band can move without re-picking every number, and assert the invariant at a FULL district in **both orientations** — bands are fractions of the ground and landscape's ground can be a third the depth, so an arrangement that fits one can invert in the other. Two numbers must be **derived, not chosen**, and both broke by eye first: a band's top clearance comes from the tallest thing standing in it (a building anchored at its base draws up to a roof peak, so CAMP's big huts pushed through the skyline while VILLAGE's small cabins looked fine), and the **fixed-size element is placed first with the bands measured off it** — fire-clicker's fire ring and seats are sized by a tap-target floor that does not shrink with the viewport, and claim 40% of the ground in landscape, so deriving the other way round put buildings on the log seats. Reference: `games/fire-clicker/` (`G.zone`, `dy()`, `layoutBuildings`) |
| Random events / disaster layers | A layer of accidents that a player taps away, and that the game's *service* buildings answer, is what turns a flat bonus building into insurance — but it has one trap that is easy to ship and hard to see. **A punishment expressed as a share of a stockpile is an unbounded tax on SAVING**, and saving is exactly what an expensive tier purchase demands. Fire-clicker's thief took `cut` of the pile per grab, arriving every couple of minutes; measured against the pre-change build, a hands-off player's TOWN slipped 16% and CITY went from eight hours to **unreachable in thirty-three** — an amplification of roughly 3x over what the analytic model predicted, because the model assumed a pile being spent and the persona was holding one. The cure is a **ceiling in units of production** (`min(share × pile, k × one gather cycle × population)`): the share binds while the pile is small, so the early event still feels dramatic, and the ceiling binds once it is not. Three more rules that generalise. Drive the escalation from **one table with a per-rung row per family**, highest-row-reached wins — the same shape as any other tier table, so a new rung is a row. Give every event the **same shape** — a `work` bar closed at a rate the answering building sets, with a tap closing a fixed fraction — so "tap to help, better buildings help more" is written once and a fourth family is a row plus a painter. And put the layer's **expected drag** in whatever span the balance model reads, as one function of (attentive?, population): a tax the model does not know about silently rots every milestone it reports, and the personas split on it exactly as they split on any other skill lever. Gate the whole layer above the first tier — a starting camp has nothing to steal and no slack to absorb an idle agent, and gating it also leaves the first measured milestone untouched. Reference: `games/fire-clicker/` (`MISHAPS`, `mishapDrag`, `thiefGrabCap`) |
| Hand-authored content data | A game whose content is a big hand-written data table — `HOLES[]`, `MISHAPS[]`, `STAGES[]`, `SIGNALS[]`, music-mixer's ~400 pattern strings — needs a **pure-node gate over that data**, separate from any browser suite. The reason is the failure shape: a mistyped table entry usually **does not throw**. It silently drops a note, shifts a pattern by a step, points at a variant that does not exist, or leaves a control that lights up and does nothing — none of which a diff shows and most of which are invisible until play happens to reach that entry. `eval` the data literal straight out of the page (brace-count the declaration out of the HTML; no browser, no deps, ~100 ms) and assert two layers: the **format contract** (every field present, every enum legal, every cross-reference resolving, every derived length a whole multiple of its unit) and the **design rules** the CD actually asked for (durations in band, nothing resting more than N% of its run, every resolvable value inside a sane range — that last one is how an octave typo gets caught before it ships as a subsonic lead). Music-mixer's found **39 real defects on its first run**, including four patterns one character short of a bar and two the arrangement referenced that no track had. Also refuse a **computed** entry (`'…'.replace()` to dodge a miscount): it evals into a pass and is unreadable in the file. Keep it in `.claude/tests/drive-<slug>.cjs` so `gates.sh` runs it by default — an `eval-` name puts it in the opt-in pacing bucket, which is not what a data gate is |
| Many-finger input | **Use Touch events, not Pointer events, and rebuild the held set from `e.touches` every time.** Safari DERIVES pointer events from touch events, so `preventDefault()` on `pointerdown` never reaches its gesture recognizer — only a **non-passive** `touchstart`/`touchmove` listener does. Leave it unprevented and the recognizer eventually decides a many-finger touch might be a system gesture and fires `pointercancel` **for the fingers already down**: music-mixer took five fingers happily and the sixth wiped all five (CD report, 2026-09-17). The second half of that bug was `addEventListener('blur', releaseEverything)` — Safari can blur the window for an instant while it makes that decision, so a handler that clears touch state on blur takes the grip with it. **Fingers are released by `touchend`/`touchcancel`, which are reliable; blur releases only keys and the mouse.** The architectural half matters most: an incrementally-maintained `Map` of pointerId keyed state **never recovers** from one missed or extra event, whereas `e.touches` is the authoritative list of every finger on the glass on *every* touch event, including `touchend` and `touchcancel` (which carry the fingers that REMAIN) — so rebuilding from it is self-healing, and one cancelled finger costs exactly one finger. Also put `touch-action:none` on whichever element the listeners are bound to, not just the visual one, and preventDefault `gesturestart`/`gesturechange`/`gestureend`. Every other multi-touch game here (air-hockey's 2P mallets, neon-clash's simultaneous trays, pinball's two-thumb flippers, phasic, ember-depths) was already on touch events — music-mixer was the only one that reached for Pointer Events, and the only one with a blur handler. Assert it as a **ladder**: add fingers one at a time and require the held count to climb and never fall (`.claude/tests/drive-music-mixer-runtime.cjs` § 5b), plus a single-finger cancel and a blur that both leave the rest of the grip alone. Full trace, the edges-vs-levels corollary for any latching input, and the CDP recipe for driving eight real fingers headlessly: `.claude/notes/20260917-many-finger-touch-ios.md`. **iPadOS caveat no page can fix:** four- and five-finger swipes and the five-finger pinch are system gestures above the browser, so a grip that large is unreliable on iPad until the CD turns multitasking gestures off |
| Cached hit-test geometry | **Anything that changes the layout must re-measure, not just `resize` and `orientationchange`.** A game that caches `getBoundingClientRect()` for its hit test (music-mixer's contact patch, block-fit's drop targets, any drag-to-a-slot puzzle) is reading where things *were*. Resize and orientation are the obvious triggers and every game already handles them; the one that bites is **your own chrome**. Music-mixer hides the tempo strip when no song is selected, which moves and resizes all fifteen pads — with no re-layout on that switch, every contact-patch check came up exactly **one pad short** (the eight-finger grip held 12 of 15) while the pads still lit normally under a finger. That is the failure mode worth designing against: a stale rect does not throw and does not look broken, it just quietly shrinks every target. **The severe case is a hidden element**: `resize` still fires and still runs your layout while a panel is `display:none`, and a hidden element measures as **zero** — so rotating the phone while music-mixer's key/mode screen was up left every pad rect an empty box, and coming back gave a grid that answered nothing at all. Re-measure on the way *back in*, not only on the way out. Put the `layout()` call in the function that toggles the chrome, not in the caller, so a new call site cannot forget it — and gate it by asserting the *geometry-derived* behaviour (a seam press holds two pads) **after** a mode switch, not only at boot. Make that assertion cross a **resize while hidden**, or it will not bite: the first version of music-mixer's check merely left the panel and passed happily with the re-measure deleted, because the panel's own show/hide did not change the grid's size. A check you cannot make fail is not evidence |
| Tuning a heuristic | **Tune on one set, report the number from another, and design the UI around the failures that remain.** A detector, generator, solver or difficulty curve tuned by hand against the cases you happened to try will fit those cases and nothing else. Build a synthetic set with KNOWN answers, grid-search the weights against it, then score a *separate* set you never tuned on and quote that number — music-mixer's tempo detector read 15/15 on its tuning set and 76% held out, and only the second figure is true. Two things follow. First, put the search in a scratch harness, not the game: the weights ship, the search does not. Second, and more important, **read the residual failures and answer them in the interface**. Tempo detection fails as an octave error (double or half, almost never 7% off), so the edit bar carries one-tap /2 and x2 rather than only a number field — and those refuse out-of-range instead of clamping, because clamping means x2 then /2 does not return where it started. A heuristic you cannot make perfect is not a reason to hide its output; it is a reason to make correcting it cost one tap |
| Adding a mode to a single-mode game | **Every place that assumed the old single mode is now a bug, and none of them throw.** Music-mixer went from one kind of song to three (a built-in, a blank recording kit, a recorded take) and four defects fell out, all the same shape: an `if (!S) return;` guard that silently muted recorded songs while every pad still lit; a `voice(S.tracks[i].v)` reading the voice off the only kind of song that has tracks; an `ensureAudio()` that started "the" transport and so recursed with the new mode's `takePlay()`; and an `applyAudioSong()` that opened all the track gains for the new mode and thereby un-muted the outgoing mode's still-ringing notes. **Grep for the old mode's own variable before writing the new one** (`S`, `level`, `board` — whatever the singular used to be) and make every hit either mode-aware or explicitly mode-guarded. Two traps worth naming: a function that *starts* a subsystem must be split from one that merely *wakes* it, or the two call each other; and anything that opens gates, unpauses or resets on a mode switch has to consider what the mode it is LEAVING still has in flight (WebAudio notes already scheduled, a gong with a six-second tail). Gate it by asserting each mode's contract separately **after switching into it**, never only at boot |
| A check that can skip | **A gate branch that can quietly do nothing is worse than no gate, because it reports GREEN.** Music-mixer's export section ran straight after a page-reload check that leaves nothing selected, so the value it exported was `null`, `JSON.parse('null')` returned `null` without throwing, an `if (J) { …twenty assertions… }` skipped every one of them, and the suite passed having tested nothing. Write the absence as a **failure**, not a skip: `if (!thing) fail(…)` then `else { …assertions… }`. Same rule for a loop that never iterates, a `for (const x of list)` over an empty list, and a `try/catch` that swallows a setup error. The cheap way to catch it is the one this repo uses everywhere — **break the thing on purpose and confirm the gate goes red**; a check you have never seen fail is not evidence. **Do that through `.claude/scripts/negtest.sh save|restore`, not hand-rolled `cp` backups.** The script exists for the one outcome that actually hurts — a break you failed to restore — and `restore` cmp-verifies, so a `cp` that succeeded against the wrong path is caught on the spot instead of shipping. Skipping it cost an interlock session most of an evening on 2026-09-20: four breaks restored by hand, one `cp` ran from a drifted working directory (the identical failure the script's header records from 2026-08-23), and a line that overwrote the night sky with daytime blue stayed live through several gate runs. The sweep that was supposed to catch it checked three of the four markers and missed the fourth, which is the general lesson — **a hand-written sabotage sweep must enumerate every break you applied, not the ones you remember**, and that is exactly the bookkeeping the script does for you. `negtest.sh scan` now also fails on a snapshot that was saved and never restored, so the correct workflow is self-enforcing rather than a matter of memory; the `@negtest` marker only ever protected a break someone remembered to mark. Related hazard in the same suite: a visibility-gated `page.click()` on an element an earlier failed check left closed **times out** and kills the run on a Playwright error instead of reporting the real problem, so dispatch those clicks directly. **Two more shapes of the same failure, both from 2026-09-19.** (1) *A check that quotes a magic number out of prose goes vacuous when the prose changes.* The export gate asserted the readme contained `285` — the song-duration floor; when the CD widened the window to 120 s, that check would have gone on passing against a sentence that no longer existed, testing nothing. Assert the *current* sentence, and when you change a rule, grep the gates for its old number before you change the prose. (2) *A measurement check can be toothless because of how it measures.* Breaking the fix on purpose caught 5 of 7 cases; the two misses were the check's fault, not the code's — one anchored its search on the loudest sample (which for a slow-attack voice sits inside the very artifact it is hunting) and one measured while the previous case was still ringing. **Negative-test every row, not the check as a whole**: a suite that goes red proves *something* fired, not that each case can. **Four more shapes, all from one 2026-09-20 rendering pass** (`.claude/notes/20260920-measuring-a-rendering-change.md` has the trace) — every one of them produced a confident number that was measuring the wrong thing. (1) *Two page loads are two different boards.* A shadow check compared builds with shadow mapping compiled in and out, read "20% of the frame changed", and was really measuring two different procedurally-generated puzzles; toggled at runtime on ONE board the honest figure was 0.4%. Any game here with a seeded or random layout has this trap: **toggle the feature in the live page, never diff two loads**. (2) *Comparing two variants is not a causal test.* "Is the glass transmitting?" was first asked by comparing interior detail across materials, and could not discriminate at all — opaque pine's wood grain scored HIGHER than two of the three glasses. Expose a test-only toggle and measure the same scene with the feature on and off. (3) *Aim where the error is largest, and more than once.* A tap-accuracy row aimed at a target near the screen's centre line, where the coordinate-space error it was hunting is zero by construction; it passed with the bug deliberately reinstated. It now scans for the reachable point furthest off centre and takes three turns, because one lucky board was carrying it. (4) *Wait in rendered frames, never milliseconds.* A suite that passed alone went red inside `gates.sh`, where several Chromium suites run back to back; nothing about the page had changed, the fixed `waitForTimeout(400)` had simply become zero frames under load. On a WebGL page in this container a frame can cost 300-700 ms — wait on `requestAnimationFrame` counts, or better on the property itself **A limit the data never reaches cannot fail** (2026-12-06): Colony Sim's 2 m limb reach never binds on seed 1 (every oak's limbs are under 1.99 m), so deleting the check left its row green; the row now also builds a taller oak that crosses it. Before a negative test, ask whether the data ever exercises the line you are about to break |
| A DOM panel redrawn from a signature | **A list that scrolls by itself goes back to the top every time its HTML is rewritten**, and a page that rewrites itself whenever its signature changes rewrites it as often as anything in the signature moves. TAAS's robot page held the robot's evals in one whole-page signature, so every log the robot finished rebuilt the instruction picker (`max-height` + `overflow-y: auto`) at scrollTop 0 under the player's finger, which also swapped the button the finger was on: the CD reported it as a list that "frequently moves back to the top" and a risk of tapping the wrong instruction (2026-10-16). Split such a page into **parts with their own signatures** (a part rebuilds only when what it shows changes), **carry every scroller's scrollTop across a rebuild**, and **never rebuild a part while a finger is down in it**; on a touch device hold until `touchend`, because the browser fires `pointercancel` the moment a touch starts to scroll. Gate it by stepping the live page while the list is scrolled and requiring the same element at the same scroll, then a change that must rebuild it, then a touch held across one (TAAS: `drive-taas-factory-ui.cjs` section 18). Reference: `taas/` (`part()`, `holdPart`) |
| A window-level key handler and a text field | **The moment a game grows any `<input>`, its global `keydown` is stealing characters.** Music-mixer binds fifteen letters and digits to pads; the recorder added a song-title box and a BPM field, and the CD reported that typing a name dropped most of it — `preventDefault()` on the pad keys ate every letter that happened to be one, so "SAD FROG 12" arrived as " O ". It reads as a flaky text field rather than as a key binding, because the letters that survive are the ones nobody thought about. Ask `document.activeElement` for INPUT / TEXTAREA / SELECT / `isContentEditable` **first**, before the key even resolves to an action. Guard `keydown` only, never `keyup` — a key pressed before the field took focus still has to be able to come back up, or it sticks down forever. Gate it by typing a string made of bound keys and asserting both halves: the field got the text *and* nothing was held. Same rule for any element that scrolls, and for a modal that should be answering Escape |
| Derive it, or it goes stale | **A value computed once at creation and then stored is a lie as soon as the player can change its inputs.** Music-mixer stored a take's length in bars at the tempo detected when it was recorded; correcting the BPM in the edit bar halves every note's position but left `baseBars` where it was, so the loop either grew a silent bar or wrapped notes on top of each other. The fix is not to recompute it in more places — it is to stop storing it: keep only what was actually observed (here, exact tap times in seconds) and derive everything expressed in the *current* interpretation (steps per bar, bar count, duration) on every pass of the function that prepares playback. The test for whether a field belongs in storage is whether it could ever disagree with the others; if it can, it will, and the disagreement will be silent. Storage then also gets smaller and its migration rules get simpler, since a field you never read cannot be corrupt |
| A new world without a reload | **Whatever is kept one-per-page must be reset by whoever makes the new world.** A WebGL page that keeps an expensive set across a restart (meshes, textures, a worker's grown plants) usually rebuilds only the per-world renderer, and the kept set still holds the last world's per-instance state. Colony Sim's new island drew the previous camp's buildings (2026-12-05): the materials kit's meshes are one set a page, the new renderer emptied only the meshes it had drawn itself (none yet), and its "nothing changed" signature started equal to an empty world's. Empty everything the kept set draws when the new world's renderer is made, and gate it by comparing the kit's own instance total with what the new world drew, after a world that had something to leave behind. Trace: `.claude/notes/20261205-materials-kit-in-colony-sim.md` item 10 |
| A look picked by a hash | **Hash something that does not move.** Colony Sim picked a carried rock's mesh variant from a hash of its world position, so a carried rock changed shape as its carrier walked (109 times in 10 s); the CD saw it as morphing. A moving thing's variant comes from what it is (its index in the load, its id), never where it is. **And hash the whole id, never a parse of it**: Colony Sim's fruit patches hashed `+id.slice(1)`, the ids changed from `'b0'` to `'bl0'`, and the NaN it gave as a scale drew every patch plant as nothing, while each check that counted instances passed (2026-12-08). Check the numbers handed to a renderer are finite, not only that they are there. |
| Showing a simulation's event feed | **A UI that forgets what it has shown will show it again.** Colony Sim's speech bubbles came from the sim's ring buffer of the last 30 lines, and the panel deleted a bubble from its only record (`bubbleEls`) when the bubble expired. The next frame found the line still in the buffer, unrecorded, and made it again with a fresh timer. So no line ever expired, and two lines from one settler swapped places at frame rate: 8,400 element creates in 1,200 frames, caught by the final review rather than by screenshots, which only ever showed one bubble (2026-11-26). Keep a **separate set of ids already shown**, pruned only when the sim drops the id, and gate it on churn as well as on expiry: count the elements created over ten seconds with a `MutationObserver` while paused and require one per line (`drive-colony-sim.cjs`). The same shape fits any toast, log line or notification sourced from a bounded buffer |
| A finish line made of meters | **Before tuning anything, prove that the finish condition can be met at all.** Colony Sim's phase 1 asked for every meter at 80% or more for 48 hours. A normal day's energy drain makes that impossible, and so did a 70% cap on sea baths. The first ten headless runs went 0 for 10 with the camp long built, and every later tweak to food or build costs measured the wrong thing. Do the arithmetic first: what each meter loses over a day of ordinary routine, against what the routine can give back. Then make the runner record **what broke the window** (Colony Sim's `sim.breakers`: who, which meter, how often), and **when the rest of the condition was met** (the camp was built by day 4.4 while the window failed for weeks after). Those two numbers found every real cause in minutes. Reference: `.claude/colony-sim.md` § Measured, `.claude/notes/20261126-colony-sim-a-watched-simulation.md` |
| Web Audio automation runs in TIME order | **Not in the order you called the methods.** Every `setValueAtTime` / `linearRampToValueAtTime` / `exponentialRampToValueAtTime` on an `AudioParam` goes into one timeline sorted by its timestamp, so a ramp you scheduled *last* can take effect *first*, and a ramp whose end time lands after a later event's runs after it. Music-mixer's sustaining envelope scheduled attack, decay-to-sustain at `t+atk+dec`, then hold and release at `t+dur` — correct for a long note, and for a note shorter than `atk+dec` it put the decay ramp after the release: the note faded out on the beat and then **swelled back up to the sustain level** with no event after it to stop it, a ghost about half a second late (2026-09-19, CD heard it as "sounds off rhythm"). Clamp every envelope segment to the note's own length and carry the value forward (`p * sus^((dEnd-atk)/dec)`) rather than assuming the segment completed. The general rule: **an envelope's segments must be monotonically increasing in time for every duration the voice can be handed**, and the durations come from data, so they will eventually be shorter than you designed for. It is invisible in a mix and obvious in the envelope, so gate it by firing ONE note into a dry `AnalyserNode` (muted into the graph so it is pulled) and asserting the level never returns after it has fallen — a 15-line check that caught the same defect in seven voices across five songs. Getting that check to have teeth took three tries and all three traps are worth knowing: do not anchor on the peak (for a slow-attack voice the ghost is LOUDER than the note, so the maximum sits inside the artifact — count humps instead), wait out the previous voice (oscillators outlive their envelope and a gong runs 6.8 s, so the next row reads its tail), and do not fire each voice at its shortest note in the data (13% short is too small a margin to detect — fire well inside attack+decay, since what is guarded is the envelope function, not the song). Full derivation, with sparklines: `.claude/notes/20260917-webaudio-song-engine.md` § Envelopes |
| Procedural animation (planted feet, IK) | **Measure the motion, never eyeball a smoothness fix.** Count snaps as **impulses** (a joint's frame-to-frame acceleration > 0.02 m and > 3x its own previous four frames), not as large accelerations, which flag fast-but-smooth running. **And measure the gait itself** (step length and cadence against human norms, ~0.7 m and ~0.9 strides/s walking) whenever you touch one: Animation Rigs A002 cut snaps ~6x and shipped 0.32 m steps at 2.3 strides/s, which the CD saw at once and no smoothness metric could, because it was smooth. The cause was a corrective rule ("a foot out of reach lifts now") whose threshold the rig's own standing pose crossed on every toe-off, so **count how often a corrective rule fires**; in normal motion it should be rare. Balance on a segment-mass model with the target at the **centre of pressure**, not the ankles, and balance a standing figure at the hips with the trunk upright (solving it with trunk lean rocks it +-15 deg). **Physics for a walking figure: simulate the stable parts, impose the unstable one.** Integrate the trunk on the hips and the pelvis height (legs push, never pull), and place the centre of mass by the force law (ahead of the feet by height x a/g) on a plan that only asks for human accelerations and turn rates; a full fall-and-catch stepping simulation needed a balance assist 6-30% of the time and walked off ledges (Animation Rigs A004). **A rate cap is not inertia:** anything derived from a rate that switches on in one frame snaps with it (A004's lean into a turn); limit the acceleration, then plan for the wider turning circle that results (A005). **A suite with `rAF` stubbed never runs the real loop**: also run each version on its own loop and assert finite state (how A004's negative-first-step NaN was found; the clamp rule is in the Rendering row). Shipping versions a CD compares side by side: freeze old code paths, renderer included, and prove them **bit-identical** to a fixture of the shipped page under a seeded `Math.random`, in state and in canvas pixels. Full catalogue (eight causes of procedural snapping and their fixes): `.claude/notes/20261005-procedural-gait-snaps-and-balance.md`; reference `animation-rigs/` |
| On-screen instructions | See **§ Discovery over instruction** above. Short version: if a player would find it within one touch, **delete the text** and put the effort into the affordance and the first-touch feedback. Uninvited helper text on the play surface is a lecture; a ⚙/ⓘ panel can be as thorough as you like. A timed auto-dismiss does not make an unearned hint acceptable |
| Build badge | Every game has a `<div id="build-badge">` right after `<body>` — see below |

---

## Build Timestamp Badge (SOP — required for every game)

**Use `.claude/scripts/stamp-badge.sh <page ...>`, not a hand-written `sed`.**
The obvious one-liner is `sed -i "s/build 2026-09-18 [0-9:]* UTC/$STAMP/"` —
and it hardcodes today's date, so it **silently no-ops the moment the date
rolls over in UTC** or the badge holds a placeholder of a different shape. The
page then ships with a stale badge and the report quotes a timestamp the file
does not contain, which is exactly the failure the badge exists to catch. The
script rewrites the badge div's whole text regardless of what is in it and
exits non-zero if a file did not actually change (2026-09-18: five hand-sed
restamps in one session, each one a date-boundary away from doing nothing).

Every game file (and `games/index.html`, the hub) has a small fixed-position
badge in the top-right corner showing when it was last built, so the page's
live version can be visually checked against what a session just shipped:

```html
<div id="build-badge" style="position:fixed;top:2px;right:6px;z-index:2147483647;font-family:'Courier New',monospace;font-size:9px;color:#888;opacity:0.55;pointer-events:none;letter-spacing:0.5px;user-select:none;">build YYYY-MM-DD HH:MM UTC</div>
```

It goes immediately after the `<body>` tag. `pointer-events:none` and the max
z-index keep it purely a visual watermark — it never intercepts clicks or
sits behind other UI.

**Whenever you create or edit any game file, as the last step before
committing:**
1. Get the current UTC timestamp: `date -u '+%Y-%m-%d %H:%M UTC'`.
2. Update that file's `#build-badge` text to the new timestamp (add the badge
   if the file doesn't have one yet).
3. **Read the badge back out of the file** and quote *that* string in your
   reply, so the user can compare it against what renders live once deployed.
   Read the artifact, never the stamper's own stdout: `stamp-badge.sh` printed
   `STAMPED` for two months while silently doing nothing to any badge whose
   text was not already timestamp-shaped, and Neon Clash shipped twice reading
   `build PENDING` behind that false green (2026-08-22, now fixed and
   self-verifying). A tool that reports success without checking its own effect
   is not evidence.

   ```
   grep -o 'id="build-badge"[^>]*>[^<]*' <file> | sed 's/.*>//'
   ```

   Corollary for **new** games: write the badge with a real timestamp from the
   start rather than a `PENDING`-style placeholder.

Excluded: frozen checkpoint files (e.g. `stick-commander-3d.v001.html`) —
they're intentionally never modified, so they don't get a badge.

**One placement exception:** TAAS's badge sits in the **bottom** right corner
(`bottom:calc(2px + env(safe-area-inset-bottom))`), on the CD's call while
playtesting its factory (2026-10-14); its suite checks it there. Every other
page keeps the top right until the CD says otherwise. TAAS's badge also **shows
the build time in the device's own time zone** (the CD's call, the same night):
the file keeps the UTC stamp that `stamp-badge.sh` writes and a small script
after the badge converts it on load (US Eastern if the device will not name its
zone, the UTC stamp if neither works), so read the stamp back out of the file
as usual and expect the live page to show the same moment in local time.

---

## Hub Back Button (SOP — required for every game)

Every game page has a small left-arrow link back to the games hub as the
**left-most top-left control** (iOS-style back affordance); the 🔊/🔇 mute
button sits immediately to its right:

```html
<a id="back-btn" href="../index.html" aria-label="Back to games">←</a>
```

Root-level `games/<slug>.html` pages use `href="index.html"`; games in their
own subdirectory use `href="../index.html"`. Style it like the game's mute
button — a small fixed/absolute panel button (~38×30,
`background:var(--panel); border:1px solid var(--border); border-radius:8px`),
safe-area-aware offsets, `text-decoration:none`, and it must not overlap the
game's HUD or swallow gameplay input at the iPhone 13 viewport (390×844).

Games that predate this SOP (Basketball/Croissant Clicker, Horse Race, Piano
Tiles) carry a `#back-link` "← GAMES" text link instead — both forms satisfy
the rule; new games use the `#back-btn` form.

Excluded: externally-published games (`zed-shooter/`, `qntmchmst/` — their
source repos own their UI), frozen checkpoint files, and `cyoa/` — by the CD's
call it has no top-left chrome at all: its title page carries an EXIT plaque
back to the hub, mute lives in its Settings, and its reload button sits
top-right at twice the usual size (`.claude/cyoa.md`). `cyoa2/` follows CYOA
in all of this, as its sequel; that was assumed, not asked (`.claude/cyoa2.md`).
`taas/` has neither ← nor 🔊 since 2026-10-14, by the CD's call: a menu button
holds Exit game (back to the hub), the sound switch and volumes for music,
ambience and effects, and Info; a reload button sits top-right at the usual size
(`.claude/taas.md`).

---

## Games Inventory

### STICK WARS (`stick-wars.html`, ~1500 lines)
Wave-based brawler. Player character vs 10 waves of stick enemies. Collect coins,
unlock upgrades between waves. Canvas 2D, side-scrolling combat. ~60 functions.

### TOWN BUILDER (`town-game-1.html`, ~1000 lines)
Isometric town-building sim. Place buildings, grow settlement, manage resources.
Isometric grid projection, click-to-place mechanics. Lighter codebase (~6 functions).
Synth SFX + pastoral music loop.

### HORSE RACE (`horse-race.html`, ~735 lines)
Tap to drop carrots; four horses race to claim them. Tap-driven speed mechanic.
~16 functions; simpler state machine. Synth SFX + galloping shuffle music loop.

### PIANO TILES (`piano-tiles.html`, ~1515 lines)
Falling-tile rhythm game. Two songs (`kpopsong1`, `boss_fight_parade`) with `.md`
notation files and `.mp3` audio. Three difficulty levels. ~33 functions.
Audio files sit alongside the HTML in `games/`.

### SORCERY (`sorcery.html`, ~1200 lines)
Tower-defense with spells. Tap to fire ray spells, hold 1 s to place wall spells.
Wave-based enemy spawning, XP leveling, multiplicative upgrade system.
Detailed context: `.claude/sorcery.md`. Audit slash command: `/sorcery-audit`.

### STICK COMMANDER 3D (`stick-commander-3d.html`, ~2167 lines)
Top-down RTS-lite. Command stick-figure army across 50 waves. Recruit troops,
use abilities, defeat bosses including a Final Overlord. Largest game by line count.
~54 functions. Synth SFX + martial-march music loop. `stick-commander-3d.v001.html`
is a saved checkpoint.

### CROISSANT CLICKER (`croissant-clicker.html`, ~960 lines)
Cookie Clicker-style idle/incremental. Click to bake, buy 20 tiers of
buildings (Rolling Pin through The Eternal Oven), unlock click/building
upgrades and achievements, catch golden
croissants for bonuses. A Boosts tab has 3 independent repeatable purchases
(Money %, Speed %, flat Click Power). A dedicated Medals tab has unlimited
permanent Medals (Bronze through Diamond, then "Medal #6", "#7", ...) each
adding to both money and click power — +30/50/100/500/1000% for the first 5,
doubling forever after — gated by a separately-purchasable Medal Capacity
(starts at 5 slots); medals and capacity never reset, not even by Rebirth.
Rebirth grants Golden Butter (+30% click speed / +30% money each) based on
production since your last rebirth, and genuinely stacks across repeated
rebirths. A much deeper Big Rebirth (requires 10,000+ Golden Butter) converts
it into Chicken Croissants, each worth +900% money, compounding — i.e. each
Chicken Croissant is worth 10x a normal croissant's money contribution.
DOM-driven UI with a canvas overlay for click particles.
Detailed context: `.claude/croissant-clicker.md`.

### BASKETBALL CLICKER (`basketball-clicker.html`, ~2400 lines)
Cookie Clicker-style idle/incremental themed around building a basketball
program. Currency is money; click the ball to earn it. The RECRUITING tab has
a x1/x10/x100 bulk-buy toggle and 30 recruiter buildings (Clicker's auto-click
special item through The Basketball Singularity). 51 one-time upgrades span
Click Upgrades, Player Types, Assistant Coaches, and Mutations (each targets
click power, passive income, or both) plus Facility (building-tier) upgrades.
The UPGRADES tab shows only the single next unpurchased upgrade per
category — visible even when locked, with its unlock requirement shown —
rather than a full list. Mutations are themed as a sequence (Gold, Radiation,
Neon, Plasma, Crystal, Inferno, ...). A Fans tab sells 5 rarity-tiered fan
types capped by Stadium level; a Mascot levels up independently through named
tiers; a Totems tab mirrors Fans but boosts click power, capped by a
separately-levelable Totem Pole. Every 100 taps triggers a "Team Win" bonus.

The game is architected around a `SPORTS` registry so the entire content set
(buildings/upgrades/fans/mascot/totems/achievements) can be re-themed and
re-priced per sport: `applySport(key)` reassigns a set of `let`-bound "active
def" pointers (`BUILDING_DEFS`, `CLICK_UPGRADE_DEFS`, etc.) that every other
function already reads by name, so no other code needs to know which sport is
active. An ASCENSIONS tab (leftmost tab) lets a player who reaches 10
decillion ($1e34) lifetime earned in Basketball ascend into three full
parallel sports — Soccer, Baseball, and Football — all unlocked at that same
threshold. Each is the same mechanics with sport-flavored content, at 5x
basketball's costs/unlock thresholds (`EXTRA_SPORT_COST_MULT`). Every
unlocked, touched sport keeps its own state object in a `sportStates` cache
and earns passive income *simultaneously* and continuously — not just while
its tab is open — via `computeCpsForSport(st, sportKey)` and
`tickBackgroundSports()`, a parallel set of "For"-suffixed functions that
mirror `getCps()`/`getBaseClickPower()` etc. but take an explicit state+sport
pair instead of reading the mutable active-sport globals. `state` is always
an alias for `sportStates[currentSport]`. Switching sports plays a portal
warp transition (`playPortalTransition()`) and swaps in the target sport's
already-ticking cached state (or loads/creates it on first visit) rather than
re-reading localStorage, so in-memory background progress is never lost.
`save()` persists every cached sport, not just the active one. A global team
name (shared across all sports) lives on the Ascensions tab; naming it
"All-Stars" reveals an admin cheat panel (+100 of everything, x100 money,
unlock all upgrades, +10 levels, instant win, +1 decillion). Golden balls,
frenzy, and lucky-bonus text adapt to the active sport's theme. DOM-driven UI
with a canvas overlay for click particles.

### MERGE DROP (`merge-drop/index.html`, ~590 lines)
Suika-style one-thumb physics merge puzzler. Drag to aim, release to drop;
same-tier orbs merge and grow through 11 tiers, chained merges multiply
points, overflow past the danger line ends the run. Fixed-substep circle
physics with per-tier pre-rendered orb sprites. First game in its own
subdirectory. Synth SFX + mellow lo-fi music loop.
Detailed context: `.claude/merge-drop.md`.

### NEON GOLF (`neon-golf/index.html`, ~660 lines)
9-hole drag-back-and-release mini-golf. Holes are data entries in a fixed
100×160 unit space; hazards: walls, over-unity bumpers, sand, water
(+1 stroke), boost pads, oscillating mover walls. Par scoring, scorecard,
best-round persistence. Synth SFX + clubhouse-lounge music loop.
Detailed context: `.claude/neon-golf.md`.

### NEON PINBALL (`neon-pinball/index.html`, ~800 lines)
Portrait pinball. Two-thumb flippers (screen halves), hold-to-charge plunger,
segment/capsule physics at 240 Hz substeps, one-way lane gate, bumpers,
slingshots, 3-target drop bank, rollover lanes, ball save, end-of-ball bonus
with multiplier, multiball. Detailed context: `.claude/neon-pinball.md`.

### GRAVITY RUNNER (`gravity-runner/index.html`, ~600 lines)
One-thumb endless runner: tap to flip gravity between floor and ceiling,
dodge spike/gate/block patterns (procedural, always survivable), collect
orbs, speed ramps forever. Distance+orbs scoring, best persistence.
Detailed context: `.claude/gravity-runner.md`.

### BRICK BREAKER (`brick-breaker/index.html`, ~700 lines)
Arkanoid-style. Drag-anywhere paddle, tap to launch; 8 ASCII-map levels that
loop with rising speed; normal/armored/steel/explosive/power-up bricks;
falling power-ups (wide, multiball, laser, slow-mo, extra life). 3 lives,
best-score persistence. Detailed context: `.claude/brick-breaker.md`.

### NEON SNAKE ARENA (`snake-arena/index.html`, ~600 lines)
Smooth analog snake: hold+drag virtual joystick steering, breadcrumb-path
body, combo-multiplier orb eating, timed gold orbs, telegraphed mine
hazards, wall/self death. Best-score persistence.
Detailed context: `.claude/snake-arena.md`.

### GATE BREAKER (`gate-breaker/index.html`, ~2500 lines)
Dungeon-crawler RPG: character progression, combat, gear systems, boss
battles, six save slots. No dedicated `.claude/` context file yet.

### NEON SLICE (`neon-slice/index.html`, ~730 lines)
Fruit-Ninja-style swipe slicer. Gems arc up in volleys; fast swipes slice
(blade-speed threshold), one-swipe chains bank combo bonuses with slow-mo,
bombs cost a life, dropped gems cost a life (3 hearts), frenzy volleys.
Detailed context: `.claude/neon-slice.md`.

### BUBBLE BLASTER (`bubble-blaster/index.html`, ~870 lines)
Endless hex-grid bubble shooter. Drag-aim with one-bounce dotted guide +
snap-cell ghost, 3+ pops, detached clusters fall for 2x, streak multiplier
x1–x5, board drops a row every 6 shots, color unlocks at score milestones,
colorblind glyphs baked into sprites. Detailed context: `.claude/bubble-blaster.md`.

### BLOCK FIT (`block-fit/index.html`, ~750 lines)
1010!-style drag-and-place puzzle. 9×9 board, 3-slot tray, 19-shape piece
set, dragged piece floats 90 px above the finger with green/red snap ghost,
row+column clears with streak bonuses, no-dead-deal dealing, out-of-moves
game over. Detailed context: `.claude/block-fit.md`.

### SKY HOPPER (`sky-hopper/index.html`, ~790 lines)
Doodle-Jump-style vertical bouncer. Auto-bounce, hold+drag relative
steering with screen wrap, static/moving/crumble platforms + springs,
gold orbs and comets, upward-only camera, reachability-guaranteed
generator, milestone hue shifts. Detailed context: `.claude/sky-hopper.md`.

### NEON STACK (`neon-stack/index.html`, ~715 lines)
Tap-timing tower stacker. A slab slides above the tower; tap to drop,
overhang slices off as debris, perfect drops (±2.5 u window) chain combos
and every 3rd regrows width. Speed ramps to a hard cap; zero overlap ends
the run. Synth SFX + synthwave music loop. Detailed context: `.claude/neon-stack.md`.

### BLADE SPIN (`blade-spin/index.html`, ~950 lines)
Knife-Hit-style timing thrower. Tap to hurl blades into a spinning disc;
hitting stuck blades/spikes ends the run, gems are bonus pickups. Four
deterministic rotation patterns, seeded per-level layouts, boss discs every
5th level; every boss level is a persisted checkpoint (die → restart from
checkpoint or start; start screen offers any reached checkpoint). Synth SFX
+ percussive music loop. Detailed context: `.claude/blade-spin.md`.

### NEON CROSSING (`neon-crossing/index.html`, ~1080 lines)
Crossy-Road-style endless lane hopper. Tap/swipe hops across grass, roads,
log rivers, and rail lines; auto-scroll camera with idle pressure; fairness-
guaranteed row generator (car gaps, log cadence, rail warnings). Synth SFX +
chiptune music loop. Detailed context: `.claude/neon-crossing.md`.

### NEON AIR HOCKEY (`air-hockey/index.html`, ~900 lines)
Vs-AI air hockey on a portrait neon table. Drag mallet, 240 Hz substepped
puck physics with rounded corners + goal posts, three AI difficulties
(speed/reaction/aim-error table), first to 7; per-difficulty W-L record.
Top-HUD toggle for local 2-player mode (multi-touch, second finger owns the
top mallet; AI + records off). Synth SFX + arena music loop. Detailed
context: `.claude/air-hockey.md`.

### TURRET BUILDER (`turret-builder/index.html`, ~4000 lines)
A tower defense in which **the turret is the smallest part**. A turret is a
plain gray triangle — 10 kinetic damage, once a second, 100% hit chance, and
it never changes; it tracks its target continuously and snaps to the next the
instant that one dies or leaves range. Everything dangerous is a tile bolted
around it. **A shot builds one payload and copies it outwards:** AMP
multiplies its kinetic damage, FIRE adds a 5-second burn, ICE adds chill
(movement *and* attack speed, no damage at all), ELEC copies the payload onto
the next enemy, BLAST copies it over a radius. **Damage decays as it is
copied; effects land at full potency** — which is why ICE, dealing nothing
itself, is worth a slot. Stack curves are super-linear, so going all-in on one
type is genuinely stronger and variety buys coverage instead of throughput.
The one structural rule: **a module feeds every turret AND wall it touches**,
so one tile between two turrets pays both. **Diagonal boosters** (TWIN, PRISM,
RELAY, CLOCK) lift a turret from the corners the modules cannot reach. Fill
all four sides in the right pattern and you get a **named combo** — fifteen
of them, rotation-invariant, from INCENDIARY GRENADE LAUNCHER to TESLA COIL —
announced with a banner, marked by a pulsing outline, and kept in a codex that
persists across runs and never lists what you have not built. **Walls** go on
the road; creeps stop and hit them, and a road cell's two free sides take
modules too, plus wall-only ARMOR and REGEN. Counter-play: flat armour eats
kinetic and **scales with the campaign floor**, percentage resist eats
elemental and does not. Two currencies (per-level cash, persistent cores for a
ten-track LAB whose GRID tiers buy turret slots), a three-tab build bar for
thirteen placeable kinds, eight levels of eight waves at ~8 minutes each, then
endless. **No gameplay randomness at all.** A ⚙ in the top-left chrome picks
one of **five graphics styles**: four cel skins — TOON (the default),
MECH (autocannons on tracks, armoured vehicles and walkers), STEAMPUNK (brass
boilers, cog boosters, clanking automata) and STONE AGE (cavemen hurling rocks
dipped in cauldrons of fire, ice and lightning, so the shot carries the colour
of the module the turret carries most of) — plus NEON, the original wireframe
board. The ground is **grass and nothing else**; the only thing on the field
that is not grass is a boulder, which is the only thing you cannot build on.
The road is paved with a **joint on every grid line it crosses**, so one road
cell reads as the one wall slot it is, and an **arrow on its first and last
cell** says which way the creeps come in. **Placement is taught, not guessed**: a
module must sit orthogonally beside a turret or wall and a booster diagonally
beside a turret — the board refuses anything that would feed nothing — and
while a card is armed or dragged, every illegal cell is scrimmed and struck
with a red X under a caption naming the rule. Detailed context:
`.claude/turret-builder.md`. Suites: `.claude/tests/drive-turret-builder.cjs`
(206 rules checks, the spec asserted to the decimal off a damage ledger, all
five renderers driven through real frames, the cel sun measured off pixels
both on a tracking turret and on a bare probe disc, and the road, its arrows
and its grass measured off pixels too) and
`.claude/tests/eval-turret-builder.cjs` (22 balance claims via personas).

### GRID DEFENSE (`grid-defense/index.html`, ~2300 lines)
A **ten-level tower-defense campaign**, then endless. A level is one map and
ten escalating waves ending in a WARDEN — 100 waves in all — and the board
persists across a level's waves, so upgrading a placed tower is worth doing.
**Nothing waits on a tap**: grace → wave → gap → level clear runs on timers,
with transparent canvas toasts for feedback. Turrets place two ways — **drag** a card
onto a tile, or **tap** the card to arm it and tap the tile — with spec'd
silhouettes: green triangle PULSE, red circle NOVA, blue snowflake FROST,
purple spike RAIL, introduced one per wave across waves 1-4. **One of each may
stand on the field to begin with**; every armory tier buys one more slot and
the COMMAND tree buys slots across the board, so which turret and where is the
whole game. ENGINEERING's POWER GRID makes orthogonal neighbours (never
diagonals) boost each other — same type share stats, different types trade
traits. Three currencies:
per-level cash for placing and upgrading, persistent **cores** for the armory
(8 permanent tiers per turret), and persistent **skill points** for three
branching trees (OFFENSE / ENGINEERING / COMMAND, the last granting active
abilities); both open at wave 5 and are reachable from the HUD any time.
Lives refill each level and running out replays the level as often as needed —
but the failed attempt is rolled back whole and banks nothing, so the top-ten
board ranks score and shows retries. Endless has no retries. Wave HP is a sawtooth (steep across a
level, boss spike, next level opens easier on a higher floor) calibrated
against strategy personas — including one per skill tree, since **any single
tree must be able to clear the campaign alone**. Detailed context: `.claude/grid-defense.md`. Suites:
`.claude/tests/drive-grid-defense.cjs` (rules) and
`.claude/tests/eval-grid-defense.cjs` (balance).

### STAR SURGE (`star-surge/index.html`, ~3630 lines)
Vertical shmup with a full build-your-ship progression layer. 3 save-slot
**pilots** (`starSurge.saves`), each with its own XP bank, unlocked
weapon/armor, and sector checkpoint — pick a slot to try a different build.
The **title screen** is canvas, not overlay HTML: the word is spelled in enemy
hulls from a 5×9 bitmap font, a procedural 3D dogfight runs behind (and
sometimes in front of) it, and three bays on the bottom edge are the pilot
slots, each erased by holding the bin beneath it. **Five graphics styles**
behind the ⚙: 3D ANIMLIGHT (**the default** — meshes in a vivid
palette, every hull running a rig of animated lights), 3D MODELS (the same
meshes, worn metal, no lights), SPRITESHEETS (that art pre-rendered to sprite
frames), cel/toon, and neon. **Every** style flies the field hulls oversized —
player 3x, ordinary enemies 2x, dropped crates 1.5x, bosses and framed hulls
untouched, and no hitbox or pickup reach moved with any of it. The shield and the
powerups are skinned per style too, with neon as the baseline the other three
depart from; shields cap at 2 charges. **There is no menu screen**:
picking a pilot opens its station, and UPGRADES / COMBAT / REST all leave from
and return to it
(REST goes back to pilot select and banks the run, which resumes exactly
where it was left; only dying ends a run). A **sector** is 5 stages × 3 waves, each stage ending in a
mini-boss, the whole sector capped by one harder, longer **sector boss**
(2.6× the toughest mini-boss's hp, wider spread, denser rings); 11 sectors,
difficulty-scaled by `campaignDifficulty()`. Dying always restarts the
*current* sector from stage 1 — XP and shipyard purchases are never lost,
only run progress. Clearing a sector does **not** roll straight into the
next: it stops for a **combat report** (grade, kills, accuracy, hits taken,
streak, time, XP, salvage, sector and total score), a tap-to-dock **launch**
animation, and an **allied station** — a canvas scene with four callout
buttons wired by line to the thing they do (UPGRADES→garage, COMBAT→the
hostile sector in the distance, REST→barracks, REPAIR→drydock). The station
is where a new player is first shown the shipyard, and it carries the game's
second currency: **credits** buy hull repair, **XP** buys permanent build. Ship has hp (no more lives, enemy hp/incoming damage both scale with
`campaignDifficulty()`) plus one equipped **armor** (regenerative /
recharging shield / flat damage-reduction plating) and one equipped
**weapon build** — blaster (free), beam, flamethrower, bombs, missiles,
bolas, chain lightning, or EMP, each a genuinely different playstyle
(piercing line, close-range cone, AoE splash, homing, slow-on-hit,
multi-target arcs, anti-bullet pulse) — unlocked and tiered up via XP
earned from kills/bosses in the in-game **Shipyard**. The permanent XP tier
sets a weapon's quality (dmg/dps/radius/turn-agility); the in-run P powerup
is a separate quantity/area axis — more barrels/beams/cones/chain-jumps, or
EMP's blast radius — with fire rate held constant so the player's own
tap-fast-vs-hold-steady cadence stays the only attack-speed knob. Bombs
alternate the pip bonus between an extra bomb and a bigger blast (with a
layered amber/orange/red "molten debris" particle burst that scales with
blast radius); chain lightning starts at zero jumps and gains two more per
pip; missiles have a per-tier minimum turn radius so they can't loop onto
any target regardless of aim. Ship can fly almost to the top of the screen
(not just the lower 65%), so short-range weapons can reach high-holding
enemies. The four styles behind the ⚙ (roster above) each carry the whole
screen, not just the hulls. **CEL / TOON** flat-shades in a base tone, bands
the lit side once and inks an outline, giving each craft a nameable silhouette
— steel interceptor, bladed scout drone, arrowhead gunship, four-blade
rotorcraft, armoured freighter, capital-ship boss under a rotating rim of gun
barrels. **NEON** is the original wireframe look, kept intact, and is the
baseline the other three depart from. The **mesh family** (`meshGfx()` —
3D MODELS and 3D ANIMLIGHT) renders every hull as a real low-poly mesh banking
into its turns (bank derived painter-side from each hull's own motion, stored
in a WeakMap so the sim stays byte-identical), gives the station's shared shape
primitives a lit-metal treatment, and swaps the title dogfight's billboard for
true per-vertex perspective; **ANIMLIGHT** adds a vivid palette and a rig of
animated lights on every hull (it also introduced the 3x/2x field hulls, which
went universal 2026-08-27). The choice persists per browser. Drones/shooters/spinners/tankers, P/S/G powerups (in-run
weapon-tier boost, shield charge, surge bomb), stage-hued enemies.
20-track adaptive soundtrack
(webaudio-score/v1 data + compiler + look-ahead scheduler): one track plays
per whole stage (through its mini-boss), the sector boss gets its own
more-intense track, both pools round-robin across sectors, `NN · TITLE`
now-playing label — see `.claude/scripts/star-surge-music/` to refine a
track. Detailed context: `.claude/star-surge.md`.

### NEON TACTICS (`neon-tactics/index.html`, ~700 lines)
Turn-based squad tactics, 7×9 grid: 2 strikers, sniper (Bresenham LOS,
walls block), tank, medic vs a mirrored squad. Move+act per unit, seeded
mirrored wall layouts, destroy the enemy core (8 HP) or wipe the squad.
Greedy scored AI with exposure penalty; 2P pass-and-play with handoff
screens; vs-AI W-L record. Detailed context: `.claude/neon-tactics.md`.

### WORD CIRCUIT (`word-circuit/index.html`, ~660 lines + 31 KB dictionary)
Drag-connect word hunt on a 5×5 Big-Boggle grid. Seeded DAILY board (same
for everyone, UTC-dated) + free play; 90 s rounds; solver-computed
found/total; backtrack undo; missed-gems reveal. Embedded curated ~5.3k-word
dictionary. Detailed context: `.claude/word-circuit.md`.

### NEON TRIPEAKS (`tri-peaks/index.html`, ~620 lines)
Classic 28-card tri-peaks solitaire. Tap uncovered cards one rank up/down
from the waste (K↔A wraps); streak bonuses, peak-clear bonuses, leftover
stock pays out on a win. Fairness-checked deterministic deals; seeded
DAILY DEAL + free play. Synth SFX + swung lounge music loop. Detailed
context: `.claude/tri-peaks.md`.

### SHADOW CIRCUIT (`shadow-circuit/index.html`, ~700 lines)
Top-down stealth-maze. Tap-to-move BFS pathfinding through procedural
mazes; guards patrol with LOS vision cones (patrol → chase → returning
state machine), shadow tiles hide a still player. Collect all cores, reach
the exit; ghost bonus for alarm-free floors; 3-life runs, endless floors.
Synth SFX + tense pulse music (hats surge while chased). Detailed context:
`.claude/shadow-circuit.md`.

### NEON RECALL (`neon-recall/index.html`, ~640 lines)
Pair-matching memory board. Solo: round campaign on a mistake budget
("scans"), streak scoring, growing grids, one hidden power pair per round
(peek / +2 scans / bomb). Versus: 9-pair pass-and-play hot-seat — match
keeps the turn, odd pair count means no draws. 15 canvas-drawn vector
glyphs. Synth SFX + marimba-ping music loop. Detailed context:
`.claude/neon-recall.md`.

### NEON DRIFT (`neon-drift/index.html`, ~700 lines)
Top-down drift time-trialer. Hold left/right screen halves to steer an
auto-accelerating car through 3 Catmull-Rom circuits (sequential unlocks);
grip-lag drift physics, mud-slow rough, anti-cut lap tracking, per-track
best time + ghost replay, engine-pitch oscillator + synthwave loop.
Detailed context: `.claude/neon-drift.md`.

### ALPINE ASCENT (`alpine-ascent/index.html`, ~900 lines)
Charge-jump mountain platformer (Jump-King-like). Hold to charge, drag to
aim (dotted preview arc), release to leap; one fixed seeded mountain, 6
camp checkpoints to the summit; ice slides, crumble ledges respawn, wind
above the cloud line bends jumps. Falls cost altitude only. Realistic
rendering: altitude-graded skies, parallax ridges, god rays, cloud-band
fog, snow, textured ledges. Camps + summit persisted.
Detailed context: `.claude/alpine-ascent.md`.

### VAULT BREAKER (`vault-breaker/index.html`, ~900 lines)
Pinch-rotate safecracking. Two-finger twist (or one-finger drag-around)
turns the mechanism through three phases per vault: directional tumbler
pins with steady-hold sweet spots and Geiger proximity ticks, ring-gap
alignment to the keyway (later rings drift), then a 270° handle spin —
all against an alarm timer. Seeded deterministic vaults, star ratings,
level unlocks persisted. Realistic rendering: brushed-steel door with
rivets, anisotropic machined dial, sparks, gold-vault door-open payoff.
Detailed context: `.claude/vault-breaker.md`.

### GOLDEN REEL (`golden-reel/index.html`, ~980 lines)
Dusk-lake fishing. Hold-charge cast (line gear caps range), tap-twitch,
0.9 s hook-set window, then a reel/release tension fight (runs take line,
calm reels it back; snap vs land). 8 species in distance zones with
lure-gated rares; coins buy rod/reel/line/lure upgrades; persistent
catch log (count + best weight). Realistic rendering: layered sunset,
sun-glitter water, ripple rings, silhouette fish, rim-lit angler.
Detailed context: `.claude/golden-reel.md`.

### EMBER DEPTHS (`ember-depths/index.html`, ~1030 lines)
Turn-based torchlit roguelike. Tap-to-move BFS pathing on an 11×16 grid,
bump combat, permadeath; drunkard-walk floors, depth-scaled enemies
(slime/bat/archer/brute/wraith), relic-build chests, stairs-down runs.
Realistic rendering: pre-rendered stone textures, half-res light map with
flicker + ember particles, memory fog. Best depth/gold persisted.
Detailed context: `.claude/ember-depths.md`.

### METEOR DEFENSE (`meteor-defense/index.html`, ~1130 lines)
Missile-Command-style tap interceptor. Blast rings chain through meteors
(splitters, comets, UFOs) falling on six neon buildings; per-wave ammo
budgets, intermission bonuses, mercy rebuild every 5th wave. Synth SFX +
tense sequencer music. Detailed context: `.claude/meteor-defense.md`.

### WAYFINDER (`wayfinder/index.html`, ~1150 lines)
First-person 3D orienteering sim, and the repo's first hand-written WebGL page. A 1 km valley
— forest, marsh, a meandering river with a beck, tracks, a stone wall and a
148 m climbable Beacon Hill — under a 24-minute day/night cycle. You navigate
with an ISOM-style map generated from the same heightfield the world is built
from, and **there is no "you are here" dot**: you keep your place by dragging a
thumb marker. Baseplate compass with real magnetic declination, "red in the
shed" alignment, and pace counting. Nine lessons teach real technique in club
order (orient the map → handrail → thumbing → bearing → pacing → aiming off →
contours → attack point → night relocation). **Each lesson requires its
technique** — arriving at the control without following the handrail, holding
the bearing, counting the paces, aiming off or using the attack point is refused
with coaching, so lessons cannot be passed by luck. A coach names a technique
(never your position) when you stall, and you can pencil marks on the map and rub
them out. Then the valley opens for free roam. Terrain and land type
are baked into grids at boot so rendering, collision and the map can never
disagree. Detailed context: `.claude/wayfinder.md`.

### BALLPARK (`ballpark/index.html`, ~640 lines)
Estimation trivia — no multiple choice. Every question has a numeric answer
and a log or linear dial; drag anywhere in the thumb band to move the needle,
LOCK IN, and score by how close you landed (distance along the dial, not
relative error). 100+ questions across 8 categories, 10 per run, streak
multiplier to x3, +500 bullseye. Seeded DAILY TEN (same for everyone, UTC
date) + free play; personal best and daily results persisted. Synth SFX +
game-show shuffle loop. Detailed context: `.claude/ballpark.md`.

### TILT LABYRINTH (`tilt-labyrinth/index.html`, ~640 lines)
The wooden hole-maze. Tip the phone (`deviceorientation`, iOS permission
requested on ROLL, auto-levelled to however you hold it) or drag anywhere as
a fallback — both write one tilt vector. A steel ball rolls on a 100×140 oak
board past holes into a brass cup; slow balls drop in from a rim, fast ones
skim it, dead centre always swallows. 10 hand-authored boards (first roll →
spiral → gauntlet), star ratings by time and falls, sequential unlocks +
board picker. Realistic rendering: grained oak, raised walls with tilt-thrown
shadows, specular steel ball, spirit-level bubble. Detailed context:
`.claude/tilt-labyrinth.md`.

### LOCKSPORT (`locksport/index.html`, ~640 lines)
Realistic side-view single-pin-picking sim. Tension is auto-applied (a
left-thumb tension pad appears from the spool levels on); drag a hook/rake in
the probe zone to feel the binding pin, ratchet it up under friction, and set
it at the shear line — overlift jams it, RESET drops every pin. Spool drivers
false-set with a plug over-rotation you beat by easing tension into a green
band (counter-rotation); serrated drivers give deceptive mini-clicks. 12-lock
practice path (1 pin → 6-pin all-security OLD IRON), zen + 3-star rating,
level-select dropdown, seeded generator with an auto-solver fairness gate.
Realistic rendering: cutaway brass lock on a textured workbench, compressing
springs, steel/brass pins, machined dial, golden open payoff. Detailed
context: `.claude/locksport.md`.

### SKY LANTERN (`sky-lantern/index.html`, ~830 lines)
The repo's first **microphone** game. Blow into the phone to fire a paper
lantern's burner and climb a festival night sky to the wish line; heat lags
breath both ways, so you breathe early and coast. Thumb-drag steers; hold-
anywhere is the automatic fallback when the mic is denied. 6 seeded ascents,
bamboo poles / temple eaves / kites / bird flocks / gust bands, ember refuels,
3 tears and it burns through. Three generator fairness gates: corridors exist,
corridors are *reachable* (solved from the real equation of motion), and moving
hazards never seal the sky. Detailed context: `.claude/sky-lantern.md`.

### PHASIC (`phasic/index.html`, ~2460 lines)
Phase-change block sort, and the repo's first soft-body simulation — also the
web-first prototype of a planned iOS title. Casual-first: most levels are
"bring order to chaos" tidying, with occasional clever ones. Gems are
clusters of beveled squares (8 colors, 1–5 cells, fixed shapes, **no
rotation**); the level clears when every gem rests SOLID in its matching
socket (gems are never locked — anything can be dragged out or re-melted).
**Reversion model: phase = flame count** — flames melt solid→liquid→gas one
latched step at a time, and tapping a gem takes a flame back and cools it
one step (liquid needs room to crystallize or the flame stays); frost is a
thrown quench that removes a flame without being consumed. The gravity well
lives in a middle GRAV bucket — docked means plain down, on the ring it is
a point source (liquid falls toward it and can be LIFTED over walls; gas
flees it along a reachable-height guidance field — how it finds flues).
**Curriculum: one new idea every 8 levels** — drag, flames, gravity+gas,
liquid base state, gas base state, then obstacles (black hole consumes and
forces a retry; bushes stop stone and drink liquid but pass vapor; fans
blow only gas) — 24 authored tutorials/set-pieces, every other level
generated with that block's factor set and a formalized complexity score
on three board templates (drawer, two-shelf, gas attic) with hazards woven
into the solution path in the obstacle blocks,
endless past 64, each generated level beaten by the in-game solver before
it is served. STUCK (settings) replays the solver script as a visible ghost; a WIKI button beside it opens the searchable in-game wiki (games/phasic/wiki.html, 12-tactic registry). 10 seeded generative
songs (titled; dim `NN · Title` now-playing line at the very bottom),
separate music/SFX volume + mutes. Settled puddles get a footprint-scaled
freeze reach (resting-gated, ≤2.6 cells — the flat 1.9 cap structurally
refused every settled 3-tall gem); layout self-heals against
degenerate-viewport squish (CELL≥1 floor + relayout on rotation/
visualViewport events); landscape puts the buckets in a right-side column;
buckets ride half a height above the iOS swipe-up edge. **games/phasic/ is
proprietary** — its own LICENSE (settings-cogwheel link, wiki footer); the
root-LICENSE scope-exception era ended 2026-08-28 when licensing went
per-directory (root CLAUDE.md § Licensing). Drive suite (289 checks
incl. the generated-content replay gate, the in-path weave gates, the
complexity-ramp assert, rotation/landscape geometry checks and the
settled-freeze regressions):
`.claude/tests/drive-phasic.cjs`. Detailed context: `.claude/phasic.md`
(includes the maintained tactics registry).

### FIRE CLICKER (`fire-clicker/index.html`, ~1600 lines)
A snowy-village fire-keeping sim, CD-commissioned 2026-08-28 and explicitly
NOT built on the croissant/basketball shop-list template. One rendered scene:
stylized-cartoon snowfield, two straw houses, an unlit central campfire ringed
by log seats. Tapping the fire raises a mote of light from the tap point and
banks burn seconds (1 s/tap, 5 s cap, both upgradable) that count down from
the moment they land. Pacing is measured rather than guessed — a day is 5 real
minutes, and `.claude/tests/eval-fire-clicker.cjs` plays two scripted personas
through the shipped simulation to price every milestone in hours (village at 20 min
optimal / 55 min naive). Skilled play is deliberately rewarded: a fire held above
75% of its bank makes the whole camp work faster — a bonus the auto-stoker can
never earn — and MICROMANAGEMENT lets a player aim every villager at one
resource, together holding optimal play ~2.2x ahead of naive play. Villagers are simulated agents — while the fire burns
they haul wood/stone/food from work sites to the stockpile; cold, they huddle
on the seats (shivering, breath puffs) or hide indoors (windows glow, chimney
smoke). A 5-minute day/night cycle drives keyframed sky palettes and a
punch-hole darkness layer, so the fire realistically lights its surroundings
at night. Cel-shaded: flat colour bands + ink outlines on every building,
prop and villager. Upgrades (fire pit, tinder, windbreak, tools, recruits,
firekeeper auto-stoker that spends stockpiled wood) are paid in gathered
resources, from a toggleable bottom-right panel with its own scroll
container. The scene is **banded**: a build district across the top for every
house and business, the hearth in the middle, and a work band at the bottom
that is nothing but the three sites and the lanes villagers walk — nothing is
ever built on a lane. **Five stages** (CAMP → VILLAGE → TOWN → CITY →
METROPOLIS) drive one `STAGES` table: house caps 5→32 with buildings shrinking
each rung, straw → timber → brick → stone → glass, footpaths → a surveyed
avenue → a lit street grid, snow → paved plaza, and a **hearth ladder** —
campfire → stove → furnace → steam plant → high-tech core — in which the flame
never changes, only its housing. Civic buildings upgrade in place (sawbones →
doctor, constable → police, marshal → fire station, school → high school →
college). **EVOLUTION** is the prestige loop: reset to a fresh camp and keep
EMBERS earned from a run's total haul on an Egg Inc curve, where the bonus is
a **high-water mark** — evolving twice at the same depth banks nothing, only
going further pays. **MISHAPS** make the civic buildings insurance rather than
multipliers: injuries, blazes and a thief who sneaks between the buildings with
a visibly growing sack, all escalating off the stage ladder, all closed faster
by tapping them and by the rank of building that answers them — and the thief
gets clean away unless you spot him and have the law to back the catch.
The long road from here is a **Kardashev ladder** to a Type III civilization,
scoped in `games/fire-clicker/TODO.md` alongside the remaining ideas. Drive
suite: `.claude/tests/drive-fire-clicker.cjs` (110 checks); pacing/balance eval:
`.claude/tests/eval-fire-clicker.cjs`. **Proprietary — no permissive license
in this directory** (one of the nine protected games). Detailed context:
`.claude/fire-clicker.md`.

### SIGNAL HUNT (`signal-hunt/index.html`, ~790 lines)
The repo's first **async-versus** game. Eight rogue signals hide among ~350
decoys on a 1100×1900 circuit grid; each target is an exact shape+colour pair
and every decoy shares one attribute but never both (a conjunction search).
Drag to pan, pinch to zoom, tap to lock; decoy taps cost 4 s, empty grid is
free. 90-second rounds as DAILY GRID, FREE HUNT, or a duel: an 11-char
checksummed code carries seed + score, so a friend replays your exact grid and
the game reports the head-to-head. LABELS assist stamps a unique letter per
colour for a colour-free hunt. Detailed context: `.claude/signal-hunt.md`.

### NEON CLASH (`neon-clash/index.html`, ~2970 lines + `models/` + `sprites/`)
The repo's first **real-time card battler**, and its first **simultaneous**
local-2p game. One board split into halves; energy refills at 1/sec up to 20
on both sides; drag a tank (4), fighter (3), archer (3) or bunker (8) out of
your tray onto your own half — **or tap the card to arm it and tap the board**
— and it walks at the enemy base on its own. Aiming past the halfway line does
not refuse the card: it lands on your own side of the line at the same x, so a
bad aim costs position and never the card (only a release off the board
cancels). The same principle covers **footprint**: a building aimed where it
cannot stand — over the emplacement, onto another bunker, into an edge — slides
to the nearest legal ground rather than being refused, which matters most for
the 8-cost card in the deck. Each base mounts a **turret**: two archers' damage a shot, on an
archer's clock and at an archer's reach, measured from the base's rim so an
archer sieging it cannot sit outside the answer. A lone unit walked up to a
base now loses to the base — which is the counterweight to the siege lock
below, otherwise purely defender-favourable.
A bunker is a building holding two units — they stop moving, become
untargetable (the building eats the damage), fire through the slits at a
minimum range of 15, and are **ejected alive** when it falls.

A unit that lands its first blow on a **building** commits to it until the
building falls (`u.lock`, shown as a dashed tether) and will not turn on
defenders meanwhile — that siege lock is what makes an arrived push answerable
at all. A unit merely *marching* at a base has committed to nothing and still
diverts.

Cards are **typed** — `unit`, `building`, `spell` — and every rule branches on
the type, never on a card's name, because the deck is meant to grow. **Every spell is lobbed**: it leaves your own base, arcs up out of the screen
and lands **two seconds later** (`SPELL_FLIGHT`, the contract for every spell
added later, which is why it sits in `tryDeploy` and not in `castSpell`). That
delay is a real balance lever — a fighter covers nearly two blast radii in two
seconds, so a spell only lands on a mover if you lead it, and what it reliably
catches is a push the **siege lock** has already frozen in place.

Sudden death is a **ramp**: +1 energy/sec at 3:00 and another +1 every minute
after, topping out at 8/sec, with a 10:00 wall that awards the match on base
HP. A decided match plays a 3-second **finale** — losing base razed, winners
bobbing, fireworks — before the result screen; winner and reported HP are both
snapshotted on entry, so it is safe to skip with a tap. Five music tracks, one
per match, and the tempo scales with the energy rate.

The fifth
card is the first spell: **fireball** (5), an airburst on your own half whose
damage and knockback both halve from centre to rim, so it pays against a massed
push and barely dents a lone unit. It cannot touch a base, cannot hurt your own
line, and cannot reach a garrison through the bunker sheltering it.

The distinctive part is the second player: lay the phone flat on a table and
the far tray is drawn rotated 180° (`trayFlipped()`), so the player opposite
reads their own hand the right way up and deploys **at the same time you do** —
touches are routed by the tray they started in, so both drags run
independently. In vs-AI mode that tray deliberately stays upright, as the
opponent's readable roster. Three AI grades differ in think interval, an idle
chance, how reliably they counter, whether they build and man bunkers, and an
energy reserve they hold back.

It ships **three graphics styles**, picked from a dropdown behind a cogwheel in
the top-left HUD cluster: `neon` (the original glowing wireframe board), the
default `toon` — a cel-shaded cartoon arena of dirt and grass inside a poorly
maintained plank fence, with actual characters (a shield-and-sword knight, a
green-hatted archer, a twin-dagger rogue in dark red, a log-walled fort) — and
`sprite`, the same cast **modelled, textured, normal-mapped, lit and baked
offline** into one atlas by a dependency-free software renderer that lives in
the repo (`games/neon-clash/models/`, `node build.mjs`, ~45 s; output in
`sprites/`, generated, never hand-edited). The rule that
keeps all this cheap is that **a skin is paint**: nothing in `step()` knows one
exists, so switching mid-match cannot change an outcome, and the suite asserts
stats, costs, ranges and a real deploy come out identical under all three. Cel
shading is enforced as two rules — flat colour steps and one ink outline,
via `cel()` — and `glow()` simply becomes a no-op under a skin with no bloom,
which is what stops a stray halo leaking in from untouched code. The sprite
style is the only one with an external asset, so it loads **lazily** and paints
as toon until the atlas arrives (and permanently if it never does); it is also
the only one that **depth-sorts**, back to front by board y, because its
figures stand up off the ground. Under both representational styles a
silhouette no longer says whose it is, so team colour moves to a thin ground
ring under each unit. Scenery is baked once from a seeded PRNG rather than
re-rolled per frame, or the arena boils — and both styles paint the *same*
baked scene, so they can never disagree about where the dirt ends. Opening the
panel pauses the sim.

It is **portrait-locked in software**: on a touch device turned sideways
`applyView()` counter-rotates the whole `#app` shell by `-screen.orientation.angle`
rather than letting the layout reflow, and `localPt()` un-rotates every pointer
so touch still lands correctly (a wide desktop window instead gets a centred
portrait column). The overlays sit *inside* `#app` on purpose — a transformed
ancestor is the containing block for `position:fixed` children, which is the
only reason they turn with the game. Drive suite (132 checks, incl. the garrison
protection invariant, the two-finger duel, the rotated-view touch map, the
skin-is-paint invariant across all three styles, and the atlas guards — inline
manifest matches the generated file, every rect lies inside the image, and an
atlas that never loads falls back to toon instead of an empty board):
`.claude/tests/drive-neon-clash.cjs` (132 checks). Detailed context:
`.claude/neon-clash.md`; the pre-render pipeline has its own manual at
`games/neon-clash/models/README.md`.


### INTERLOCK (`interlock/index.html`, generated from `interlock/src/`)
A 3-D disassembly puzzle, supplied finished by the CD (2026-09-19) and the only
game here that **bundles a third-party renderer** — Three.js r169, pinned and
MIT, a documented carve-out from the no-external-libraries rule rather than a
precedent. A solid cube is subdivided into connected polycube pieces; drag to
rotate, tap a piece to try all six straight exits. A blocked piece jiggles, a
clear one slides out; clear the board and the next puzzle is one piece bigger.
There are no authored levels, so the generator IS the content and an unsolvable
board is silent — `.claude/tests/drive-interlock.cjs` proves 192 seeded boards
across every size 5-20 can each be taken fully apart.

**`index.html` is GENERATED** by `build.mjs` from `src/`; edit the source. The
bundler exists because the repo wants one self-contained file and because
`smoke-mobile.cjs` loads pages over `file://`, where an ES-module import is a
CORS error — so a multi-file page would report RED forever. Three.js stays at
module top level with its export list rewritten into one namespace object while
the game's modules go inside an IIFE, because three's ~450 minified top-level
names (`t`, `e`, `n`, `s`…) collide with the game's own.

Deliberately **not** the neon aesthetic. Lit by the sun and the moon and
nothing else, with ambient baked from the same sky shader the player is looking
at; one shadow-caster at a time, plus per-vertex voxel AO recomputed on every
removal. Its edge lines are **opaque** on purpose — three renders only the
opaque list into the transmission target, so transparent ones are invisible
through the glass materials, which is exactly the bug that made the board show
the background cleanly and none of the other pieces. **Proprietary** (one of
the nine protected games). Detailed context: `.claude/interlock.md`; the
measurement method behind its gates: `.claude/notes/20260920-measuring-a-rendering-change.md`.

### CYOA (`cyoa/index.html`, ~4,000 lines)
A tabletop RPG in the spirit of D&D with **Claude as the Game Master**, commissioned
by the CD on 2026-09-25 and built in the new **Grimoire** style (illuminated
manuscript: vellum, ink, rubrics, gold leaf, woodcut plates) rather than neon. A seed
generates a world bible — region, threat, lair, MacGuffin, factions, 9-11 connected
places, ~10 people and a three-act main quest — and the GM opens the tale in prose
that is revealed in step with the device's narrator voice. Players type or **speak**
(speech recognition) as whichever character is selected; the GM creates characters
by conversation, runs checks, combat and travel, and can change the world **only**
through 23 engine tools that validate before they mutate. Every accepted call is an
event, replaying the events rebuilds the state exactly, and the canon it records is
fed back on later turns, which is what keeps a revisited place the same place.
Autosave + three slots + export/import; a code-drawn woodcut plate per place. Runs
on the **player's own Anthropic key** (Opus 5.5 by default), the repo's only page
that calls an API at runtime; optional OpenAI/ElevenLabs narrator voices and
OpenAI-painted scenes (cached per place) run on the player's own keys too. A **cost
ledger** prices every paid call in US dollars (Claude exactly, from each reply's usage;
voice and pictures estimated), shows it per passage and in the header, travels in the
save, and opens from a $ button on the Load screen; Settings can route the opening,
player turns and the epilogue to different models. The plate turns to a new view after
every reply with an inset of the moment (paintings, when on, change per topic); the clock
moves with every exchange; every line of the party sheet opens a popup; selected story
text goes to a per-tale Notes page. **Proprietary** (one of the nine protected games).
Suite: `.claude/tests/drive-cyoa.cjs` (165 checks, including the real clients against
stubbed network). Detailed context: `.claude/cyoa.md`.


### CYOA2 (`cyoa2/index.html`, ~7,000 lines)
CYOA's sequel, commissioned by the CD on 2026-10-09: the same seeded world, played on a
**board of 5 ft squares**. A seed makes a bible (region, town, inn, a gang and its cave,
seven people who matter, three plot threads); the town's board is charted at once, and
every other place - the inn, the smithy, the shop, the chapel, each house the town
generator made up, the bandit cave - is **charted the first time someone walks in** and
kept in the save from then on, so the world stays the same world. Terrain sits on
squares and **walls and doors sit on the edges between them**, so a long table really is
5 x 10 ft. Rooms are furnished from recipes out of a 73-row **asset library** in which a
thing on a thing is its own object (the table, and the flower pot on it); a furnisher
puts backs to walls, keeps doorways clear and refuses anything that would cut a room in
two. Tap a square to walk there (the path and its length in feet are shown; doors open as
you pass), tap a thing or a person to read it, tap a roof to go in. Drawn as an inked map
on vellum - hatched rock, sepia washes, one accent colour per map - in the **Grimoire**
style with CYOA's chrome. **Step 2** added the grid rules. **Sight and fog of war:**
the map shows only what the party has seen (blank vellum where it has not, faded where it
has been and gone), people show only while in sight, and walls on the edges, shut doors,
rock, roofs and tall things stop the eye while windows and bars do not. **A party of up
to six**, added and named in a Party panel: one leads and is walked, the rest trail,
change places with the leader in a narrow passage and close up when the leader stops.
**Rounds:** ROLL INITIATIVE on the bar at any time, and offered when a bandit first sees
the party; everyone in sight rolls, and takes a turn in order with 30 ft of movement (the
squares still in reach are washed gold). **Step 3 of 5 (first push, 2026-10-10)** put a
table round the board. Every traveller has a **sheet** (six callings, levels 1 to 5,
two ways to strike, two or three abilities); a turn is 30 ft, an action and a bonus
action; **a tap on an enemy in reach is a blow** (those in reach wear a red ring), a tap
on your own piece or a friend's is a card with what else the turn can hold, and the
engine rolls seeded dice, applies half cover and line of sight, and shows the result as a
number rising off the square and a line in the story. Travellers at 0 hit points roll
against death; a party beaten but breathing wakes at the inn next morning, lighter of
purse. **The monsters play themselves** from a script (strike, shoot, close in, dash) and
never strike the fallen; Settings can hand their turns to the Game Master, or back to
whoever holds the table. **There are two Game Masters over the one engine** (CD,
2026-10-10: "default mode is deterministic scripted everything"). **The script is the
default**: no model, no key, no cost, and the page calls nothing. It tells the beats (a
tale's opening, a place first entered, a fight begun and ended, the ending) into a
**story panel** under or beside the board out of tables, each line chosen by a hash of
the seed so the same tale told twice is the same words; people are talked to through
**topic buttons** drawn from the seed's plot (some a skill check, shown on the button
with whose it is), chests and locks offer **verb buttons**, and a quest machine in the
engine carries a **whole adventure**: a job from its giver, two whispers to hear by
asking around and settle (each changes the hill: free beds, keener blades, sleeping
lookouts, the hideout on the map, a name that ends the gang without a blow), a shop, an
inn that charges for its beds, loot fixed by the seed, a locked strongbox, a prisoner to
free, and an ending. With only the script at the table an enemy who sees the party
starts a fight, every time. **Claude, over the player's own API key** (Opus 5.5 by
default; a model can be pinned per task), can be given any of **five areas**: narration,
talking to people, lines typed to the table, the monsters' turns, making characters. It
acts only through **26 engine tools** that name things by the ids of a board digest and
never do geometry, and a telling that fails puts the tale back exactly; what it cost is
in a **ledger** either way. Under each of Claude's passages the page can keep **the
script's version of the same moment**; every passage says who told it and takes a thumb
up or down; and a **Compare** page adds up tellings, words, ratings and cost by area and
teller, with a CSV. **The second push of step 3** (the same day) gave the table a
voice: a **narrator reads every telling aloud**, the script's and Claude's alike, in the
device's own voice or (2026-10-11, the CD finding that one "unbearable") in **OpenAI's
over the player's own OpenAI key**, as CYOA offers; a sentence at a time, so a model's first sentence is being read
while its last is still arriving; an answer to a tap interrupts what was being read and
a beat waits its turn; a tap on the story, or the speaker beside it, is silence. Where a
model reads the line there is a **microphone** in place of SEND while the field is
empty. **Notes** are kept by selecting words in the story or by the pen under a telling,
travel in the save and are never shown to the model. And **every line of a traveller's
sheet is a button** that opens its page of a rule book, with that traveller's own
numbers and the rules as this table plays them. **Step 4 (2026-10-13): other phones at
the table.** The host's phone shows a QR code under Menu > Players; another phone in
the room scans it with its camera, shows a code back, and the host's camera hands that
to the game. They connect phone to phone over WebRTC, with no server and no STUN, so the
page still calls no outside service for it. Each guest sees the same board and story,
makes and plays its own travellers, and sends what it taps to the host, whose engine
judges it; the host keeps the tale, the Game Master, the keys and the voice, and plays
the travellers of anyone who goes quiet or leaves.
**Proprietary** (one of the nine protected games; confirmed by the CD on 2026-10-10).
Suite: `.claude/tests/drive-cyoa2.cjs` (925 checks: generators over 36 worlds, sight
judged by an independent line walker, fights played out by the script against the
suite's own traveller, every tool called with one of each kind of bad input, the real
client against a stand-in for the API, whole scripted tales played start to ending
by the suite's own player, `.claude/tests/cyoa2-player.js`, and the narrator and the
microphone against a synthesizer and a recognizer the suite brings with it, and the paid
voice against a stand-in for OpenAI's speech service, and other phones as browser
contexts joined over real WebRTC). Detailed context:
`.claude/cyoa2.md`.

### TAAS (`taas/index.html`, ~5,200 lines)
The **Team AI Adoption Simulator**, designed with the CD on 2026-10-09 and shipped on
2026-10-12 as the hub's 3rd card (after CYOA2 and CYOA). Not a scene but a **management
sim rendered as a DOM page**: a roadmap tracker of eight quarters across the top, the
quarter's decisions on the left (one scripted big opportunity to fund, ongoing
investments with steppers), a live forecast and the team's L0-L5 ladder and five stats
on the right, then an SVG chart of units per quarter against the traditional 60, a
quarter log that sets what the team *says* AI saved beside what was measured, and the
model's formulas and sources behind a details panel. That makes it the **third
rendering exception** after wayfinder and music-mixer: forms, tables and one SVG, no
canvas and no draw loop. It is also built in its **own planning-board look** (light and
dark themes, Bricolage Grotesque + IBM Plex), not neon, which was assumed rather than
asked. Its chrome (a menu with Info, sound and Exit game in place of ← and 🔊, a reload
button top right) is positioned `absolute`, because the page scrolls and
fixed buttons would cover the text. The whole simulation is one DOM-free
engine block whose `forecast()` is the only place an outcome is computed, so the
preview on screen is exactly what running the quarter does. Every number is a first
draft the CD is still tuning. Since 2026-10-13 that is the **Formal** mode, and the same page
with `?mode=robot-factory` is **Robot factory**: the same story played by hand, a
**Canvas 2D** scene of hand-written low-poly meshes in toon bands and ink outlines, seen
Zelda-style from 50 degrees up. A chibi in a hard hat walks where you tap (an A* over the
floor, a walk cycle driven by distance), presses the planer's glowing red button, carries
planks from its output bin round to a **sales counter** along the back wall and recycles what
will not sell; customers walk in from the left, line up across the counter, pay for a medium
plank at $4 times **customer satisfaction** (which starts at 100%) and cost 0.1% of it a second
each while they wait. Since 2026-10-17 the counter holds **up to four stalls** (three bought for
$50, $100 and $150), each set by a tap to sell one of 13 things, and each customer picks an open
stall at random. Wood has a size and a quality, so sappy logs jam the planer ($5 to scrub)
and gnarled ones make planks with holes; slots 02-04 hold a table saw, a sap extractor and a hand
crafting bench, worked by hand or by a robot. Up to eight robots hired as **AI agents** ($20 to
$160) run the planer, stock a stall each (fetching one thing a trip from the bin its thing comes
out of) or work slots 02-04, and the planer's and the stalls' make mistakes with causes (a small,
large or gnarled plank in the medium plank stall is sold, and satisfaction drops). Money can go
red, and a stall's robot told to stock only its thing has to hunt its bin for it unless it is told
to recycle each kind. Each mistake
you see adds an instruction to a list, and each robot has its own named page: its base prompt, then five instruction slots
bought with cash ($5-$25), which it follows but for a 1-in-20 slip, and its **Evals**: what
it did, red only for a blocker or a hit to customer satisfaction, resettable. One instruction
is on every robot's list from the start (2026-10-16): a **delay between tasks**, set with a
slider from 0 to 60 s under its slot, which ends overproduction when it is tuned. Since the same
day logs are bought ten for $10 into the planer's input bin, a machine run costs $0.10, nothing
sells below what it cost to make, and every bin you put things in gives them back. Since 2026-10-20
(the CD's goals brief) a new game starts with **one stall and slot 01 only**: three goals on the
wall unlock the sap extractor (slot 02: sell 50 medium planks), the hand crafting bench (03: over
$50 and over 90% customer satisfaction for 10 minutes, a countdown that starts over whenever either
fails) and the table saw (04: sell 25 sap, a draft), a locked slot an empty bay that is not drawn,
tapped or walked round. Every input bin, output bin and stall is a put/take bubble like the recycle
bin's, taking anything and doing nothing by itself on arrival; a stall's tap offers **Re-assign**,
**Re-stock** and **Close**, its label wears a green dot per thing in it and reads CLOSED when
closed; a machine run on the wrong thing jams ($5 to scrub, the thing to the recycle bin; the
extractor on a log with no sap runs empty). Robots and stalls cost a flat $1, set under Prices in
the menu (factory only). Static scenery is baked per scale and blitted on
whole device pixels, robots are baked by pose, the canvas is capped at 2x, and the busy scene
(four stalls, eight robots) holds 60 fps.
**Proprietary** (one of the nine protected games). Suites: `.claude/tests/drive-taas.cjs`
(rules, pure node), `drive-taas-ui.cjs` (the page in Chromium) and `eval-taas.cjs` (balance
shape, opt-in) for the formal mode; `drive-taas-factory.cjs`, `drive-taas-factory-ui.cjs`
and `eval-taas-factory.cjs` for the factory (358, 161 and 35 checks). Since
2026-10-26 a second factory, **Robot factory v2**, is a second page, `taas/factory-v2.html` (the CD's
brief, built with no Q&A at the CD's request): the planer and the sap
extractor run by themselves from their hoppers, a dump truck backs up to a raw materials bin and tips
ten logs in for $10 whenever it is empty, robots ride an elevator up from a terminal (bought, or called
up from storage) and back down, and each robot has a **main prompt**, a source and a destination
tapped on the floor, and up to six **instruction lines** built from four word lists, read in order
(the first line about a thing decides it), a line that means nothing only making it slip 5% more
often. Suites `drive-taas-factory2.cjs` (112, pure node) and `drive-taas-factory2-ui.cjs` (46,
Chromium); `gates.sh` maps a game's second page to its slug. **Since 2026-10-27 the two factories
are their own game on the hub** (see ROBOT FACTORY below), and TAAS's card is formal only, with no
mode dropdown on either page. Detailed context: `.claude/taas.md`.

### ROBOT FACTORY (`taas/factory-v2.html`, and v1 at `taas/index.html?mode=robot-factory`)
TAAS's two factories as a game of their own, the hub's first card since 2026-10-27 (the CD's call).
The card opens **v2**, and a **Version** selector, the first row of the factory's menu, goes to v1
and back; each version keeps its own save. The pages stay in `games/taas/`, so they keep TAAS's
proprietary licence, suites and context file: everything about them is in `.claude/taas.md`
(sections Robot factory mode, Robot factory v2, Robot Factory, a card of its own, and Robot factory
v2: configurations, a fourth goal, uniform log sizes). Since 2026-10-27 v2's terminal also keeps
**configurations** of the robots on the floor (save, load, and delete behind a typed "I am sure"; kept
in the browser apart from the save, so they carry into a new game), and v2 has a fourth goal (sap and
small, medium and large planks on sale at once, over 90%, for 10 minutes; no reward yet), logs of
every size alike, a Destroy all in the recycle bin, and Done keeping a half-built line with blanks.

### COLONY SIM (`colony-sim/index.html`, generated from `colony-sim/src/`)
An island colony the CD mostly watches (commission 2026-11-26; first draft of phase 1). Four
founders (a leader, a gatherer, a hunter and an architect, each with D&D-style attributes,
strengths, weaknesses, likes, goals and fears) land on a seeded 1 km island with one set of
tools that wears from 100% to 50%. They keep Sims-like needs above water, chop, gather, forage,
fish, trap, cook and build a camp (fire, log seats, three lean-tos sleeping eight, storage, food
store, latrine, tool bench, drying rack) out of logs in four diameters cut to whole feet and stone in
four sizes, cutting the limbs in reach off real trees (each falls with a puff of dust), then felling and bucking them, carrying logs on the shoulder or in the arms, from a goals board the leader delegates from. They learn from
their mistakes: each lesson is a written belief held with a confidence (since 2026-12-12) that a
mistake's harm raises and a risk that costs nothing lowers, and that sets its number (when to stop
work, when to go to bed, when to wash); a settler sure enough of one refuses an order that repeats
the mistake, in a speech bubble. A settler's plan can be reordered or ordered
"Do now". Phase 1 ends when the camp could take four more; a blinking phone then calls the mainland,
and the rowboat lands four newcomers, rations and a crate of tools. Every trip comes by one rowboat
(zmh-3d's boats kit, zmh-anim's `row`): a new game opens with the founders seated in it at sea, and
they walk up the boat and over its bow onto the beach. Rope is rolled from palm husk fibre at the fire
and lashes the lean-tos' post tops and the drying rack's heads (zmh-materials' lashings, zmh-anim's
`make-rope` and `lash`). The call's crate also holds the pier's and the paths' tools, a brace and bit, a twist tiller, a
rake and a tamper (zmh-3d's hand tools v2, worked with zmh-anim's `drill`, `till`, `rake` and `tamp`). Once it has landed they build a pier off the beach: planks ripped and planed at the tool bench, posts
driven with the sledgehammer, a ladder off the end; the hunter gigs off it and a wash goes down its
ladder and back up (zmh-3d's hand tools v3, zmh-anim's tool use v3 and its `ladder-up` / `ladder-down`). The leader
then puts exploring on the board: the hunters scout unseen ground for the four points of interest (the pond and a patch each
of raspberries, blueberries and bananas, zmh-flora v2's plants), a patch is known once its finder has told the leader at the
fire, and foragers pick the known patches when the bushes near camp are bare. Once the crate's tiller has come the leader puts a path to each known place on the board: 8 ft stretches cleared of limbs and bushes, tilled, raked, gravelled, tamped and edged with small logs, quicker to walk, built while the camp is fed and after every other build. Hand-written WebGL2: the ground (sand, turf, soil, basalt), rocks, logs and
buildings (going up part by part) are zmh-materials meshes and maps; bodies are zmh-anim's skinned mesh v1 over the Animation Rigs skeleton, posed on the GPU
(capsules until each skin is built); trees, berry bushes and grass are zmh-flora plants with levels of
detail and wind, grown in a Web Worker in the first seconds (boxes until then). `index.html` is
**generated** by `build.mjs`; the simulation is DOM-free and seeded, so
`tools/run.mjs` plays dozens of colonies headless to tune it. Suites:
`games/colony-sim/tools/test-sim.mjs` and `.claude/tests/drive-colony-sim.cjs`. Detailed
context: `.claude/colony-sim.md`.

### ANIMATION RIGS (`animation-rigs/index.html`, ~2,000 lines)
A grey-box diorama of eight 21-joint stick-figure rigs (CD commission 2026-10-04,
placed after CYOA on the hub). They walk, run, take the stairs over a platform,
queue for one ladder up a tower, press its button (which folds both flights into
slides: anyone on them falls, slides and gets up) and climb back down. Every limb
is two-bone IK over feet planted in the world. Orbit / zoom / pan / tap-to-follow.
Three native dropdowns top-right: **speed** (4x/2x/1x/half/quarter), **version**
(newest first and default; `?v=A00N` opens an older one, and switching is live)
and **follow** (none, the default, or one of the eight figures: the camera flies
in, zooms to 1.2 m and orbits round it; shared by every version).
**Older versions' code paths are frozen**, drawing included, and the suite proves
A001-A004 are bit-identical to their shipped files, joints and canvas
pixels (only the menus, camera and loop are shared) (`.claude/tests/fixtures/`); **A002** added a
14-segment body-mass model with centre-of-mass balance (trunk lean while walking,
hips back while reaching, a forward lean up stairs), side-to-side sway, pelvis bob,
idle breathing and weight shifts, and a gait rebuilt to stop snapping (~6x fewer
snaps than A001, measured); **A003** fixes A002's short rapid steps on
flat ground, balances standing figures at the hips with the trunk upright and
lets stair shadows glide along the flight instead of jumping a step per tread;
**A004** adds a small physics engine: the trunk is a rigid body on the
hips (integrated, with a torque-limited hip controller), the pelvis height is
integrated (legs push, never pull), and balance is the force law (centre of mass
ahead of the feet by height x a/g) on a plan limited to what feet can deliver, so
climbers stop squatting and runners lean while speeding up, not at speed;
**A005** (default) gives turns rotational inertia (yaw inertia from the segment
masses, a foot's friction torque, the sideways force building over a step), so
an abrupt turn no longer snaps the body into a lean. The first 3D scene here drawn by a hand-written
projection onto Canvas 2D (tiled faces, painter's sort) rather than WebGL. Hub
icon is `animation-rigs/icon.svg` via the same CSS override Phasic uses (the card
keeps 🩻 for the sync check). Suite: `.claude/tests/drive-animation-rigs.cjs`.
Detailed context: `.claude/animation-rigs.md`.

### DRIVING SIMULATOR (`driving-simulator/index.html`, ~4,500 lines)
An endless two-way US road driven in **WebGL2** (CD commission 2026-11-01, placed after
Animation Rigs on the hub; open MIT). Free drive: no score, no fail state. Three views
from the car button top right: **cockpit** (dashboard, an instrument cluster drawn to a
canvas texture, a turning steering wheel and a rear-view mirror that is a second camera),
**chase** and **orbit**. The road runs through four classes from zmh-3d's road kit
(rural 2-lane 55 mph, town 2-lane 35 mph with kerbs and streetlights, arterial 4-lane 45,
highway 6-lane 65), one lane per direction at a time over MUTCD-length tapers, with
speed-limit and lane-ends signs. Traffic both ways on an intelligent driver model, merging
before a lane ends and passing on the left. A 24-hour day takes **2.4 minutes** by
default, set in the cog's settings (24 s to real time, or stopped). Steer by grabbing the
on-screen wheel's rim; accelerator and brake pedals under the other thumb; tap the hub
for the horn; hold the brake a second at 0 mph to back up; a cruise control button above
the accelerator. The settings pause the game and hold a season (spring by default; summer, autumn and
winter selectable since DS-3, each Raleigh as it looks and sounds then), a radio station selector (four stations), a volume slider per sound, and performance stats (pure green FPS at the top and
a block of frame, CPU, GPU, draw-call and triangle numbers, on by default). The car's proportions, the traffic's, the paint mix and every road
dimension come from zmh-3d's `road-spec/v1` kit; houses, shops, offices and trees from
its town kit, spliced in by `build-kits.mjs` (never hand-edit the `KITS` block). The sky is
the real sky over Raleigh, NC (DS-1): a calendar that steps a day each game midnight (Tue
May 5, 2026 on a first visit, saved, on Raleigh's daylight-saving clock), the sun, the
moon, the planets and 1,627 stars to mag 5 from zmh-sky, and the Milky Way faint behind
them. The kit sits in a second generated block, `ZMH-SKY`, right after `KITS`, spliced by
the kit's own CLI (never hand-edit it either; the command is in the context file). One sun
from `skyAt()`; the star matrix is the kit's (J2000 to ENU, precession included,
row-major, uploaded with transpose); the page's world is (east, up, south), so the GPU
gets every body through `enuToWorld`. Choosing a season (DS-3) moves the calendar to its
middle date and rebuilds the road where it stands, the car and the traffic untouched: deeper
green in summer; maples red and orange, oaks russet, birches and street trees yellow in autumn;
bare broadleaf limbs and straw fields and verges in winter, with the town's lawns still fescue green
(DS-11; conifers never change; spring is byte for byte as shipped); cicadas and katydids in summer,
fewer birds and no insects in winter. **Weather** (DS-8, 2026-11-04): a Weather row after Season
offers **Auto** (the default: a pure function of the date and hour on its own seeded stream,
weighted by season, snow only in winter) or a fixed Clear, Rain, Fog or Snow (Snow greyed out
outside winter). Rain greys the sky and hides the sun, moon and stars, darkens and glosses the road,
falls as streaks that slant with the car's motion, beads the windscreen in the cockpit for the
wipers to clear (by rate), and is heard (hiss, roof drumming, wipers, wet tires); fog closes the
view to a few hundred metres; snow falls and settles, two-lane roads whitening with faded markings
and darker tire tracks while four- and six-lane roads stay wet and black with white shoulders.
Wet grip is about 0.7x dry and packed snow 0.3x, the traffic slows to match, and headlights come on
in any weather. Every weather term is a uniform behind its own `if (uX > 0.0)` branch, so under
Clear every frame, car and sound is exactly as shipped. Suites:
`.claude/tests/drive-driving-simulator.cjs` (158 checks) and
`.claude/tests/drive-driving-simulator-weather.cjs` (37 checks, the weather's). Detailed context:
`.claude/driving-simulator.md`.
---

### COMBAT SIMULATOR (`combat-simulator/index.html`, ~1,800 lines)
A third-person katana duel in **WebGL2** (CD commission 2026-11-01, placed after Driving
Simulator on the hub; open MIT): you against one AI swordsman at a time up a ladder of ten
named masters, in a walled stone courtyard lit from mid-morning at rank 1 to a
lantern-lit dusk at rank 10, with a Graphics style selector: realistic, toon and neon. A floating stick at the bottom left; attack, dodge, parry and
power attack buttons at the bottom right, with a **quick** strike (a jab: less damage, half the
telegraph, a 0.12 s parry window) and a **heavy** strike (more damage, twice the telegraph, 0.40 s) on
an outer arc and keys U and O, both mixing into the chain and thrown by the opponent too. Taps chain a **five-cut combo** that starts over
after the fifth; a **parry** inside the attacker's own window (0.24 s for a normal cut) staggers
the attacker, but only before the blade lands: it is judged by the attacker's row of `ATTACKS`, and a
parry pressed while reeling from a hit is dropped, for both fighters (no parry or
dodge for 1.5 s, +10% damage taken); a **dodge** has invincible frames you can dash
through a blade with; slipped cuts, parries and the 3rd and 5th landed cut of a run each
add 1 **energy**, and at 10 the power button's ring closes and flashes: a spinning power
attack that can be dodged, never parried, and that cannot be flinched out of. 20 banks
two. The opponent fills the same meter by the same rules. The fight is a DOM-free
`ENGINE` block (fixed 120 Hz); fighters are instanced tapered capsules posed by hand and
blade keys with two-bone IK for both arms and planted feet. Suite:
`.claude/tests/drive-combat-simulator.cjs` (96 checks, 32 + 24 negative controls). Detailed
context: `.claude/combat-simulator.md`.
---

## Adding a New Game

1. Create `games/<slug>.html` — or `games/<slug>/index.html` (own
   subdirectory; used by Merge Drop and Neon Golf) — as a single
   self-contained file either way
2. Add a card to `games/index.html` (copy an existing card, update
   icon/name/desc/href) — pick an icon emoji **not already used** by another
   card (e.g. Sorcery already owns 🔮), keep the description to **two
   sentences AND 24 words at most** (the hub is a scan-and-pick list;
   `check-games-sync.cjs` fails the build over either, and both apply when a
   game gains a feature worth boasting about — rewrite, don't append. The word
   cap is the one that holds the line: two long sentences clear the sentence
   cap comfortably, which is how cards reached 68 and 40 words before the
   2026-08-25 rewrite, and how two had drifted back over 24 by 2026-08-27,
   caught the hour the check was added) — **and add the
   game's entry to the hub's `GAMES` facet dataset** (same file, § coverage heuristics script;
   it mirrors the games-index row and feeds the 📊 COVERAGE HEURISTICS
   dashboard — a drive test asserts cards ↔ dataset stay in sync)
3. Add the standard hub back button (see § Hub Back Button) — ← top-left,
   mute button to its right — and the WebAudio SFX + music stack per the
   Audio convention row
4. Add the build-timestamp badge (see above) with the current UTC timestamp
5. Create `.claude/<slug>.md` with architecture notes before the session gets long
6. Copy the standard MIT `LICENSE` from any open game directory into the new
   game's directory — unless the CD marks the game protected/proprietary
   (root `CLAUDE.md` § Licensing lists the nine protected games)
7. Add the game's row to `.claude/games-index.md` **and refresh its coverage
   summary** (facet vocabulary: `templates/design/game-facets.md` in the
   zmhstudio repo) — when *choosing* what game to build, read that index's
   coverage summary first
8. Run both gates:
   - `node .claude/scripts/smoke-mobile.cjs <pages...>` — every changed page
   - `node .claude/scripts/check-games-sync.cjs` — proves the hub card, the
     hub `GAMES[]` entry and the games-index row you just wrote actually agree
     (and that the count line adds up). No Chromium needed.
   (see `.claude/scripts/README.md`)
9. Commit and push to `main`, stating the badge timestamp in your reply
10. Verify the "pages build and deployment" workflow for the pushed SHA goes
   green — `git push` ≠ live; a failed Pages build silently keeps serving
   the previous deploy
