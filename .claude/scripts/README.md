# .claude/scripts

Deterministic helpers for working on this repo.

- `pages-status.cjs` — read the Pages deploy verdict out of an oversized
  `mcp__github__actions_list` result. That call always blows the tool-result
  limit, and the file the harness saves it to has lines too long for `Read`'s
  chunking, so the mandatory publish check (`.claude/zmh/producer.md`
  § Publish) ends in a hand-written parse every time. With a SHA it prints a
  `PAGES=success|pending|failed|absent` verdict and exits non-zero unless the
  deploy actually succeeded — `pending` and `absent` are not evidence the site
  is live, so neither exits 0.

  ```
  node .claude/scripts/pages-status.cjs <saved-result.txt>          # newest 5 runs
  node .claude/scripts/pages-status.cjs <saved-result.txt> 430b647  # verdict + exit code
  ```

  Written after the parse was re-derived four times in one session (2026-08-23)
  and the first attempt threw `KeyError: 'conclusion'` — a run still in flight
  has no `conclusion` key at all, which is exactly the case the check exists for.

  **You often do not need it.** The result only overflows at the DEFAULT page
  size: `mcp__github__actions_list` with `method: list_workflow_runs`,
  `perPage: 1` and `workflow_runs_filter: {branch:'main', event:'dynamic'}`
  returns the newest deploy inline (verified across three deploys,
  2026-09-17). Use this script for a history sweep or to compare several runs;
  for the ordinary "did the SHA I just pushed go green" check, make the narrow
  call and read `conclusion` straight off it. If you then need the per-job
  detail the § Publish SOP asks for, take the run **id** from that same
  listing — a guessed id returns a bare `404 Not Found` that reads like a
  permissions failure and is not one.

- `check-inline-js.cjs` — parse-check the inline `<script>` of a single-file
  game, with line numbers in **HTML** coordinates. These games keep thousands of
  lines of JS inside one `<script>`, so a syntax error is invisible to every
  text tool and otherwise only surfaces when a browser refuses the page. The
  smoke gate catches it, but costs a Chromium launch per page and reports it as
  a page error rather than a line. This is ~100 ms and points at the line, so it
  is the **inner loop after every block edit**; the smoke gate stays the hard
  gate before committing (a page can parse fine and still throw on load).

  ```
  node .claude/scripts/check-inline-js.cjs games/fire-clicker/index.html
  # OK=games/fire-clicker/index.html blocks=1
  # INLINE-JS: GREEN
  ```

  Written 2026-08-29 after the same extract-and-`node --check` heredoc was
  retyped eight times in one session. Parses only — nothing is executed.

- `pdf-text.py` — pull the text out of a PDF the CD attached. The agent proxy
  403s most of the open web from a remote session, so when a reference page is
  needed the working intake is: the CD prints it to PDF and attaches the file.
  That arrives as a print rendering, i.e. content interleaved with nav and
  repeated ad strips, which is what `--split` and `--strip` are for.

  ```
  python3 .claude/scripts/pdf-text.py doc.pdf --out raw.txt
  python3 .claude/scripts/pdf-text.py doc.pdf --split '^Chapter [0-9]+ \|' \
      --strip 'Quote Q&A Quiz' --section 12
  # sections=21
  # PDF-TEXT: GREEN pages=38 chars=64562
  ```

  Written 2026-09-19 after a 38-page print needed parsing. It carries two
  gotchas so they are not re-derived: `import pypdf` dies with a
  `pyo3_runtime.PanicException` from cryptography's rust bindings unless the
  module is stubbed first (pypdf only wants it for encrypted files), and
  boilerplate must be stripped **after** splitting — strip first and the
  boilerplate sharing a line with a section marker joins the lines, so the
  `^` anchor stops matching. That silently returned 19 sections for a
  21-chapter document. Full intake note:
  `.claude/notes/20260919-blocked-pages-and-pdf-intake.md`.

- `negtest-batch.py` — run a LIST of negative tests against a suite, one break
  at a time, through `negtest.sh` (save, break, run, restore-and-verify, next).
  Every anchor must occur exactly once and every replacement must carry the
  `@negtest` marker — both checked for the whole list before anything runs — and
  it refuses to start while a break is already live. A break the suite does not
  turn red is reported `MISSED`: that is a hole in the suite, so write the row
  that can see it and re-run that one break.

  ```
  NODE_PATH=... python3 .claude/scripts/negtest-batch.py breaks.json -- node .claude/tests/drive-cyoa.cjs
  # NEG=clock never moves VERDICT=caught EXIT=1 CHECKS=165 PASSED=162 FAILED=3
  #     FAIL an exchange of talk moves the clock a few minutes (0 min, ...)
  # NEGBATCH: GREEN caught=15/15
  ```

  `breaks.json` = `[{"name", "file", "old", "new"}]`. Exit 1 = a break missed or
  the list is invalid; exit 2 = a restore could not be verified (stop and look).
  `NEGBATCH_TIMEOUT` (seconds, default 900) bounds each run. Written 2026-09-26
  after the CYOA session hand-rolled this loop in the scratchpad four times (29
  breaks); three came back MISSED and each was a real blind spot in the suite.

- `negtest-copies.py` — the same list, run against **copies** of the page, two
  (or `--jobs N`) at a time. Each break is applied to a fresh copy in a scratch
  directory and the suite is pointed at the copy through an environment variable
  the suite itself reads (`--page-env CYOA2_PAGE`), so **the shipping file is
  never touched**: an interrupted run leaves nothing live, and with
  `--freeze <suite file>` the suite can be edited while a run is going. Use it
  when a list is long (it was written for 343 breaks; the in-place runner left a
  break live in the shipping file twice that afternoon when a run was cut short).
  For a dozen breaks `negtest-batch.py` is still the simpler tool, and it needs
  nothing from the suite. `--freeze` protects the **suite**, not the page: every
  break is applied to a fresh copy of the page as it stands when that break starts,
  so leave the page alone until the run ends (docs and suites are fine). And start a
  long run with the harness's own background option, never `( ... ) &` inside a
  backgrounded command: the harness then reports "completed" at once while the run
  goes on orphaned, and nothing tells you when it really ends (2026-10-14).

  ```
  CYOA2_ONLY=QS NODE_PATH=... python3 .claude/scripts/negtest-copies.py breaks.json \
      --page-env CYOA2_PAGE --jobs 2 --freeze .claude/tests/drive-cyoa2.cjs --log out.log \
      -- node .claude/tests/drive-cyoa2.cjs
  # NEG=nat1-hits VERDICT=caught EXIT=1 fails=1
  #     FAIL a natural 1 misses even when its total beats the armour: ...
  # NEGCOPIES: RED caught=117/118 missed=nobonus-ignored
  ```

  A suite supports it with one line (read the page's path from the variable when
  it is set) and one rule (**never print GREEN when pointed at a copy**).
  Verdicts: `caught`, `MISSED`, and `CAUGHT-BY-CRASH` for a break whose only
  failure was a timeout or an exception in the suite, not a named row: usually
  real, but read it. Two cautions: more jobs than cores makes timing rows flaky,
  and **a row that "catches" breaks it has nothing to do with is a flaky row**
  (one such row was found that way: it reloaded the page before an autosave had
  landed). `--only a,b` re-runs the ones that were missed.

  **Size a Chromium sweep before starting it** (2026-10-14): TAAS's 48 page breaks
  against a ~45 s suite took about 45 minutes at `--jobs 3` on 4 cores (roughly a
  break a minute), against under three minutes for 84 breaks of its pure-node suite.
  Run it in the background and leave the page alone until it ends (the runner reads
  the page once at the start and prints `NEGCOPIES=changed` if it moved); write the
  docs and poses meanwhile, then stamp the badge and run the gates.

  **Every break on an .html page is parse-checked first** (2026-10-14,
  `check-inline-js.cjs` on each copy, before any suite runs): a break whose `new`
  does not parse kills its script block, and every row then "catches" it for the
  wrong reason. It is refused as `NEGCOPIES=invalid <name>: the broken copy does not
  parse` (`NEGCOPIES_NO_PARSE=1` skips the check). And a MISSED break is not always an
  equivalent change: it can expose **dead code**. TAAS's `follows()` checked that an
  instruction was about the robot's job, every caller already asked only about its
  own job's instructions, so deleting the check changed nothing: the check went, and
  the break moved to where the property could really fail.

- `probe-cdp-touch.cjs` — **what does a synthetic touch mean in this Chromium?**
  Three suites drive real multi-touch through CDP's `Input.dispatchTouchEvent`,
  and two notes here described its `touchPoints` wrongly (one said a `touchEnd`
  lists the fingers that *stay*, the other that the list is diffed against the
  previous call). A pinch row built on the first belief checked the ground under
  the wrong finger and stayed green with its rule removed, in two suites. The
  probe logs what a page really sees (`touches`, `changedTouches`) for seven
  short sequences and compares them with what the suites rely on: start and move
  act on the points **listed** and the rest stay down, **`touchEnd` lifts the
  points listed**, an empty `touchEnd` lifts everyone, points are matched by
  `id`. Run it before writing a multi-touch row and whenever a container ships a
  new Chromium; `CHANGED` means the gesture rows need reading again.

  ```
  NODE_PATH=/opt/node-tools/node_modules node .claude/scripts/probe-cdp-touch.cjs [--quiet]
  # same    A: two down, touchEnd lists finger 0: finger 0 lifts, finger 1 stays
  #     touchend touches[1@250] changed[0@102]
  # CDP-TOUCH: AS-DOCUMENTED chromium=141.0.7390.37        (exit 0; CHANGED ... exits 1)
  ```

- `page-parts.py` — **split a big single-file page into parts at its section
  banners, and join them back byte for byte.** For a page past a few thousand
  lines (CYOA2 is 5,492) a dozen files are easier on every tool than one, but
  parts kept in a scratchpad die with the container and go stale without a word
  when anything edits the shipped page directly (`stamp-badge.sh` does). So the
  page stays the source of truth and the parts are a view of it: `split` cuts at
  every banner line (default `^/\* ={20,}`; `--at REGEX` for a page with other
  banners) and proves the round trip before reporting, `join` concatenates and
  runs `check-inline-js.cjs`, and `check` says whether the two still agree and
  where they first differ. Keep the parts directory in the scratchpad, never in
  the repo.

  ```
  python3 .claude/scripts/page-parts.py split games/cyoa2/index.html $SCRATCH/parts
  # SPLIT=games/cyoa2/index.html PARTS=24 DIR=... ROUNDTRIP=identical
  python3 .claude/scripts/page-parts.py join $SCRATCH/parts
  # JOINED=games/cyoa2/index.html PARTS=24 BYTES=422567
  # INLINE-JS: GREEN
  python3 .claude/scripts/page-parts.py check $SCRATCH/parts
  # PARTS=in-sync PAGE=games/cyoa2/index.html        (or PARTS=DRIFTED ... FIRST=06-map.js:357, exit 1)
  ```

- `replace-fn.py` — replace ONE whole JS function in a single-file game, located
  by **name** and bounded by **brace counting**. `games/CLAUDE.md` § Editing a
  large single-file game records why: a span replacement between two hand-picked
  anchors silently deletes whatever sits between them, which has swallowed a
  whole painter twice. This cannot include a neighbour, and addressing a
  function by name also sidesteps the other trap in these files — they mix
  literal Unicode (`→`, `—`) with escaped forms (`\u2192`, `\u2014`) on
  adjacent lines, so a text match typed from memory fails on a line that looks
  identical in the terminal.

  ```
  python3 .claude/scripts/replace-fn.py --show games/x/index.html drawHouse   # read it first
  python3 .claude/scripts/replace-fn.py games/x/index.html drawHouse new.js
  # REPLACED=drawHouse FILE=games/x/index.html OLD_LINES=75 NEW_LINES=160
  ```

  Refuses and writes nothing if the function is missing, defined more than once,
  has unbalanced braces, or the replacement would rename it (which would leave
  every call site pointing at nothing). It guarantees the *span* is right, not
  that the new body parses — chase it with `check-inline-js.cjs`. Importable as
  well as a CLI; the docstring shows both.

- `smoke-mobile.cjs` — headless mobile smoke gate. Loads each given page in
  Chromium at an iPhone 13 viewport and fails on any console/page error
  (external-font/network noise ignored). Final line `SMOKE: GREEN`/`SMOKE:
  RED`, exit 0/1. This is the hard gate named in `.claude/zmh/producer.md`
  § Validation; run it on every changed page before committing.
  Needs `playwright-core` resolvable (NODE_PATH works) and a Chromium binary
  (`$SMOKE_CHROMIUM`, `/opt/pw-browsers/chromium`, or PATH).

  ```
  npm install playwright-core            # once, any directory
  NODE_PATH=<that dir>/node_modules \
    node .claude/scripts/smoke-mobile.cjs games/index.html games/neon-golf/index.html
  ```

  **Remote sessions need no install.** `playwright-core` ships nested inside
  the globally-installed `playwright`, so point `NODE_PATH` at that and go
  (verified 2026-07-27). A top-level `playwright-core` does not exist there,
  which is why a bare `NODE_PATH=/opt/node22/lib/node_modules` still fails:

  ```
  NODE_PATH=/opt/node22/lib/node_modules/playwright/node_modules \
    node .claude/scripts/smoke-mobile.cjs signals/index.html
  ```

  **That path is container-dependent** (2026-10-05): a newer image left
  `/opt/node22/.../playwright/node_modules` empty and hoisted `playwright-core`
  to a top-level package in `/opt/node-tools/node_modules`, so every
  hand-written `NODE_PATH` in this repo's headers silently stopped resolving
  and `gates.sh` reported `NO-PLAYWRIGHT` -> `GATES: RED`. `gates.sh` now tries
  both; by hand, use whichever of these makes
  `node -e 'require("playwright-core")'` succeed:
  `/opt/node-tools/node_modules` or `/opt/node22/lib/node_modules/playwright/node_modules`.

  A `#route` suffix is loaded as a client-side hash route (the file is checked
  without it), so a hash-routed app's inner page can be gated directly:

    node .claude/scripts/smoke-mobile.cjs 'character-lists/index.html#/widows-bay'

  The gate is not games-only — it is an error-free-load check for any page in
  the repo, `signals/index.html` included.

  For deeper gameplay-driving tests (touch drags, deterministic physics
  scenarios), see `.claude/notes/20260724-headless-mobile-game-testing.md`.
  Drive suites worth keeping across sessions live in `.claude/tests/` — see
  that folder's README for when a suite earns a place there.

- `marketplace-status.sh` — **is the plugin marketplace clone current, and does
  a skill actually exist?** Fetches the directory-source marketplace this repo
  declares and reads its skill list off `origin/main`, never off the working
  tree. Prints `MARKETPLACE=` `LOCAL=` `REMOTE=` `BEHIND=` and either
  `SKILLS=<all>` or, given a name, `SKILL_FOUND=<plugin:skill>`; exits 1 when
  the clone is behind or the named skill is absent from the remote.

  ```bash
  .claude/scripts/marketplace-status.sh                    # freshness + full list
  .claude/scripts/marketplace-status.sh sprite-prerender   # does this one exist?
  ```

  Exists because the clone at `/home/user/zmhstudio` is made when the container
  is built and **never fetched by anything**, so `ls` of its skills directory
  says only what existed that day. Reported-missing-but-actually-present cost a
  session on 2026-08-27/28 (`.claude/notes/20260822-zmh-plugin-bootstrap.md`).
  Run it before telling the CD a skill does not exist.

- `shot-page.cjs` — headless screenshot of any repo page for **visual
  iteration** (WebGL2 renders via SwiftShader). Same Chromium/`NODE_PATH`
  requirements as the smoke gate. Options: `w=/h=/dpr=` viewport,
  `wait=` ms, `click=x,y` (dismiss a splash), repeatable `select=#id:value`
  (drive pickers), repeatable `eval=<js>`. Exits 1 on any PAGEERROR — a parse
  error kills a page's whole script while the canvas still "renders", so check
  this even when the PNG looks plausible (added 2026-08-15 after exactly that
  bit twice).

  **`<out.png>` is positional, and the options are a closed set.** Writing it
  opt-style (`out=shot.png`) used to be taken verbatim as the path, so the shot
  landed in a junk directory literally named `out=` while the script printed a
  cheerful `SHOT=` line — and a typo'd key (`widht=390`) fell through to
  `NaN` and was ignored. Both exit 1 with a usage message now (2026-08-23).

  `select=` sets the value directly and dispatches `input`/`change` rather than
  going through `page.selectOption`. A settings picker normally lives in a panel
  that starts `display:none`, and selectOption's actionability check waits for a
  visibility that never arrives — so `select=` silently did nothing on exactly
  the pickers it was added for. A failed `select=`/`eval=` now **exits 1**: a
  shot of the wrong scene is worse than no shot, and reporting it while exiting
  0 is the same class of bug `stamp-badge.sh` already had (both fixed 2026-08-24).

  `eval=` runs JS in the page before the wait, so a scene can be **arranged**
  through the game's own test hook rather than screenshotting whatever the game
  happened to be doing. Added 2026-08-23, after a session hand-rolled four
  throwaway screenshot drivers to pose Neon Clash scenes — a spell mid-arc, the
  finale mid-explosion — that no combination of `click=`/`select=` could reach.
  Reach for it whenever the interesting frame is a *transient* one.

  ```
  NODE_PATH=/opt/node22/lib/node_modules/playwright/node_modules \
    node .claude/scripts/shot-page.cjs experiments/lone-tree/index.html /tmp/t.png \
    w=900 h=700 wait=2500 select=#species:pine

  node .claude/scripts/shot-page.cjs games/neon-clash/index.html /tmp/a.png \
    wait=950 eval="__NC.setSkin('toon'); __NC.start('2p'); __NC.setEnergy(0,20); __NC.deploy(0,'fireball',50,104)"
  ```

- `shot-strip.cjs` — **contact sheet**: N frames of a page, spaced in time,
  tiled into one PNG. Same options as `shot-page.cjs` plus `frames=`/`gap=`.

  `shot-page.cjs` answers "does this look right?"; it cannot answer "does this
  *scene* look right?" when the scene moves on its own — a procedural
  background, a physics sim, an AI that is only interesting when it does
  something. One frame of an animation is a sample of size one, and the frame
  you catch is routinely the boring one: on 2026-08-24 a title-screen dogfight
  read as "completely broken, no ships visible" from a single shot, and the
  ships were fine — the shot had landed in a lull. It also costs one image to
  review instead of N, which matters when the whole point is comparing frames
  against each other.

  ```
  node .claude/scripts/shot-strip.cjs games/star-surge/index.html /tmp/s.png \
    frames=4 gap=1000 select=#gfx-select:neon
  ```

- `frame-budget.cjs` — **is this page holding 60fps?** Measures rAF deltas on a
  live, presenting page and prints `FRAME median= p95= max= over=` plus
  `BUDGET=ok|over`; exits 1 if the median is over budget (default 16.9 ms).
  Same `w=/h=/dpr=/select=/eval=` options as the shot tools, plus `frames=`,
  `budget=` and `swiftshader=1`.

  It exists because **Canvas 2D calls are queued**, so the obvious measurement
  is wrong: timing a loop of `update()`/`draw()` reported 1.43 ms/frame for a
  scene that was really at 33.3, and adding a `getImageData` to "force a flush"
  produced a different confident wrong number (the empty-loop baseline came
  back at 0.01 ms, which is the tell). Three measurement rounds went that way
  on 2026-08-24 before rAF deltas found the real regression.

  Two things about the output. It is **quantized to vsync** — 16.7 means inside
  budget, 33.3 means missing every second frame — so it says whether you are
  over, never how much headroom you have; bisect by stubbing pieces out
  (`eval="window.drawFoo = () => {}"`) to find what costs. And it deliberately
  does **not** pass the screenshot tools' `--use-angle=swiftshader` flags:
  those let a WebGL page render at all, and they also drag the 2D canvas onto
  software rasterization, which took the same page from 16.7 ms to 50.0 ms.
  Use `swiftshader=1` for a WebGL page, and do not compare that number against
  a run without it.

  ```
  node .claude/scripts/frame-budget.cjs games/star-surge/index.html
  node .claude/scripts/frame-budget.cjs games/star-surge/index.html select=#gfx-select:neon
  node .claude/scripts/frame-budget.cjs games/star-surge/index.html \
    select=#gfx-select:sprite evalFile=.claude/scripts/poses/star-surge-field.js
  ```

  **`poses/` — the scene a number was measured on.** A frame-cost figure is
  only comparable against the scene that produced it, and a scene described in
  prose ("a 16-enemy + boss + 60-bullet field") is re-typed differently by the
  next session — which is exactly what happened on 2026-08-27. So a pose worth
  re-measuring goes in `.claude/scripts/poses/<game>-<scene>.js` and is passed
  with `evalFile=` (repeatable, and it fails loudly if the file is missing).
  Cite the pose file, not the prose, wherever a perf number is recorded.

- `gates.sh` — runs the whole validation set in one command: the smoke gate on
  each changed page, `check-games-sync.cjs` (always — it is free),
  `negtest.sh scan` (also always, also free), and any kept
  `.claude/tests/drive-<slug>.cjs` for the games those pages belong to. Resolves
  `NODE_PATH` itself, so there is nothing to remember. One parseable line per
  gate, final `GATES: GREEN`/`RED`, exit 0/1.

  ```
  .claude/scripts/gates.sh                     # derive pages from git
  .claude/scripts/gates.sh games/<slug>/index.html   # explicit
  .claude/scripts/gates.sh --no-drive          # smoke + sync only
  .claude/scripts/gates.sh --eval              # ALSO run the pacing evals
  ```

  **`--eval` is the one you have to remember.** A drive suite proves the rules;
  an `eval-<slug>.cjs` proves the **pacing**, and the two fail on different
  changes — a cost curve, a yield, a walk speed or a work timer can move a
  milestone by hours while every rule still holds, which is exactly what a
  rules-only gate is blind to. Evals cost ~a minute, so they are opt-in, but the
  script never stays quiet about one it did not run: when a changed game has an
  eval it prints `EVAL available, NOT run: <file>`. Added 2026-08-28, after a
  fire-clicker balance pass that had to be re-run by hand every time.

  With no arguments it takes the changed `.html` from the working tree, the
  index, and `origin/main...HEAD` — the common mid-session case. It reports
  `SMOKE skipped (no playwright-core)` **and fails**, rather than passing
  quietly, because a silently-skipped gate is the failure mode
  `.claude/zmh/producer.md` § Validation explicitly forbids.

- `short-notes.cjs` — music-mixer survey: which tracks play notes **shorter
  than their voice's own attack+decay**. That ratio is what broke on
  2026-09-19 (a sustaining envelope handed a short note scheduled its decay
  ramp later on the timeline than its own release, so the note swelled back up
  after it had stopped). `sEnv()` clamps the decay now, so this is not a defect
  report — it is the maintenance question behind the runtime gate's `SHAPES`
  list, which fires one note of each such voice and watches its envelope.
  **Run it after adding a song or retuning a voice**: any voice it names that
  `SHAPES` does not is a voice whose envelope nothing is watching. It found
  `sawPad` and `strings` missing from the first hand-picked list.

      node .claude/scripts/short-notes.cjs

  One `TRACK=` line per affected track, worst ratio first, then a
  `SHORT-NOTES=` summary. Exit 0 always — it is a survey, not a gate; exit 1
  only if the voice table or `SONGS[]` moved, which means the parse is stale.

- `check-games-sync.cjs` — three-way catalog gate. A new game has to land in
  the hub card, the hub's `GAMES[]` facet dataset, **and** the
  `.claude/games-index.md` row, and those drift independently. Checks card ↔
  dataset ↔ index-row parity by href, icon uniqueness, card/dataset/index name
  agreement, facet-column agreement on all five axes, that every row points at
  a game that exists on disk with the context file it claims, that the
  "N games (M in-repo + K external)" line adds up, and that the dashboard's
  `AXES` still covers every facet axis. Since 2026-08-23 it also gates **card
  copy**: every hub card carries a description and none runs past **two
  sentences** (the CD's rule — the hub is a scan-and-pick list, and card text
  grows a clause at a time as a game gains features; three cards had reached
  five sentences and one seven before anyone noticed). Pure node — no Chromium,
  no deps, so it costs nothing to run. Final line `GAMES-SYNC: GREEN`/`RED`,
  exit 0/1.

  ```
  node .claude/scripts/check-games-sync.cjs     # from the repo root
  ```

  Batches kept hand-rolling a throwaway Playwright script that covered only
  card ↔ dataset; nothing ever checked the index rows, which is the file every
  session is told to read *first* when choosing a game to build.

- `negtest.sh` — scaffolding for **negative tests**, the practice of breaking a
  shipping file on purpose to prove a check discriminates. The hazard is not a
  red gate; it is a **green** one on a stub that never got restored, which is
  how a stubbed renderer reaches production (2026-08-23: a restoring `cp` ran
  from a drifted working directory, succeeded against the wrong path, and left
  a stubbed `frameRot()` in the tree).

  ```
  .claude/scripts/negtest.sh save    games/<slug>/index.html   # BEFORE breaking it
  #   … break it — marking the break with @negtest — run the suite, confirm
  #     the RIGHT check went red …
  .claude/scripts/negtest.sh restore games/<slug>/index.html   # cmp-verified
  .claude/scripts/negtest.sh scan                              # anything left behind?
  ```

  Paths are read from the directory you run it in (since 2026-12-06; before
  that from the repo root, so `save src/x.js` from a game's folder saved nothing
  and said so only in a `NEGTEST=missing` line, which a `>/dev/null` hid).


  `scan` fails on two things now: an `@negtest` marker left in a changed file,
  and **a snapshot that was `save`d and never `restore`d** — an outstanding
  snapshot means a negative test is still in flight, so `gates.sh` will not go
  green until it is restored (or `.git/negtest/` is cleared, if the break was
  already reverted by hand). That second check exists because the marker
  convention only ever protected a break someone remembered to mark: on
  2026-09-20 an interlock session skipped this script entirely, hand-rolled
  `cp` backups, and left an unmarked line live in `world.js` that overwrote the
  night sky with daytime blue — `NEGTEST-SCAN` reported GREEN through several
  gate runs, and the failing restore was the same drifted-working-directory
  `cp` this script was written for in the first place. Nothing can protect a
  break made without the script; the point of the new check is to make the
  correct workflow the self-enforcing one.
  `save` snapshots into `.git/negtest/`, which cannot be committed and never
  shows up in `git status`. In a git worktree the store is that worktree's own
  git dir (`git rev-parse --git-dir`), since `.git` there is a file; before
  2026-11-26 the script failed in every oversee worktree with "Not a directory". `restore` copies back and then `cmp`s the result,
  because `cp` reports success against a path that is not the one you meant.
  `scan` greps the changed **shipping** files for the `@negtest` marker and
  exits 1 if one survives — `gates.sh` runs it on every invocation. It skips
  all of `.claude/`: the first version did not, and `gates.sh` flagged its own
  explanatory comment. Prints `SAVED=`/`RESTORED=`/`NEGTEST-SCAN: GREEN|RED`.

- `stamp-badge.sh` — sets each given page's `#build-badge` to the current
  UTC time (badge SOP: `games/CLAUDE.md` § Build Timestamp Badge). Replaces
  whatever the badge holds — timestamp or placeholder of any shape — because
  it rewrites the div's whole text, then **greps the file back** to confirm the
  substitution landed. One invocation = one identical timestamp across all
  files. Prints `STAMPED <file> <ts>` per file; exits 1
  (`NO-BADGE`/`NO-FILE`/`NO-STAMP`) so gates fail loudly. Run it as the last
  step before commit on every changed page:

  ```
  .claude/scripts/stamp-badge.sh games/index.html games/<slug>/index.html
  ```

  **The self-check is the point** (added 2026-08-22 after it bit). The sed used
  to match only `build [0-9]{4}-…-…  ..:.. UTC`, so on a badge reading
  `build PENDING` it matched nothing, changed nothing — and still printed
  `STAMPED`. Neon Clash shipped twice with an unstamped badge, and two session
  reports quoted timestamps that had never been written. Root cause was not the
  regex, it was a tool asserting an outcome it had not verified; the class to
  watch for is any helper whose success line is computed from *intent* rather
  than from re-reading the artifact.

- **`eol-guard.sh`** - flags files whose line endings changed against a base
  (default `origin/main`): a file must keep its base's LF or CRLF, a new file must
  be LF. `--fix` rewrites each flagged file to its base's style. Prints
  `EOL: GREEN|FIXED|RED files=<n>`. Run it before `land-on-main.sh` on the CD's
  Windows box, where any Python edit that writes in text mode turns an LF file
  into CRLF and the diff shows every line changed (2026-11-26, colony-sim: four
  docs files, 2,501 changed lines in `games/CLAUDE.md` for a 15-line edit).

  ```
  .claude/scripts/eol-guard.sh            # check against origin/main
  .claude/scripts/eol-guard.sh --fix      # put each flagged file back to its base's endings
  ```

- **`land-on-main.sh`** - lands a branch on `main` as **one** commit by
  fast-forward: a new commit whose tree is the branch's last and whose parent
  is `origin/main`, pushed as `<sha>:refs/heads/main`. The branch keeps its
  per-step commits; `main` never gets a merge commit (CLAUDE.md section Git
  workflow). It moves no local branch and touches no working tree, so it runs
  from an oversee worktree as well as the primary checkout. It refuses unless
  `origin/main` is an ancestor of the branch (another session pushed: merge
  `origin/main` into the branch, re-run the gates, land again), and fetches a
  second time right before the push. Prints `LAND: GREEN|DRY|NOTHING|RED`.

  ```
  .claude/scripts/land-on-main.sh <branch> <message-file> --dry-run   # build and check, no push
  .claude/scripts/land-on-main.sh <branch> <message-file>             # push
  ```

  Written 2026-10-21 after the taasgoals oversee run, whose wrap-up template
  says `merge --no-ff` on `main` (the one thing CLAUDE.md forbids); that arc
  landed by hand with `git commit-tree`, and this is the same sequence with
  its checks made unskippable.

- **`check-canvas-space.cjs`** — diagnostic: does a page lay out in the same
  coordinate space its taps arrive in? Simulates the iOS rotation quirk (the
  canvas box ends up shorter than `window.innerHeight`), then compares each
  visible canvas's backing-store aspect against its CSS box aspect.
  `SQUASH=1.000` means they agree. Written 2026-08-28 after fire-clicker
  shipped the mismatch — the scene was drawn higher than it was hit-tested, so
  the campfire only answered taps at the bottom of its drawn circle and below.

  ```
  NODE_PATH=<playwright-core dir>/node_modules \
    node .claude/scripts/check-canvas-space.cjs games/<slug>/index.html
  ```

  **A diagnostic, not a gate** — deliberately not wired into `smoke-mobile`.
  A squash on a canvas the page never hit-tests is a stretched picture, not a
  dead tap, and the caller has to know which. It exempts three cases that each
  false-positived on the first run (`pinned=inline-css`, `uninit`,
  `skip-rotated`) — see the script header. Current standing result: every game
  clean except `wayfinder`'s `gl`/`ui` canvases (render-only; its one
  hit-tested canvas already measures its own rect).

## Editing from a heredoc: assert the anchor, and mind `&&`

Two failure modes hit while editing `character-lists/index.html` on 2026-09-19,
both of which produce a **silent no-op that reads as success**:

* **`&&` short-circuits the edit away.** A command written as
  `grep -n 'something' file && python3 - <<'PY' … PY` never runs the Python if
  the grep matches nothing — and a *separate* command on the next line (the
  syntax gate) still ran and still printed GREEN, so the whole block looked
  like it had worked. The next twenty minutes were spent testing an unmodified
  file and believing its old behaviour was the new one. Never put a file edit
  downstream of `&&` from a probe whose exit code you do not control; give the
  edit its own command, or use `;`.

* **A `str.replace` that matches nothing changes nothing, quietly.** Wrap every
  anchor in an assertion so a missed match is loud:

  ```python
  def sub(a, b):
      global s
      assert s.count(a) == 1, ('anchor count %d for %r' % (s.count(a), a[:70]))
      s = s.replace(a, b, 1)
  ```

  On Windows, open the file with **`newline=''`** for both the read and the
  write (`open(p, encoding='utf-8', newline='')`). Text mode reads CRLF as LF
  and writes every LF back as CRLF, so a one-line edit to an LF file comes out
  as a whole-file rewrite; `eol-guard.sh` catches it after the fact.

  This is the same hazard `replace-fn.py` exists for, one level down: that
  script guards the *span*, this guards the *match*. Together with a final
  `assert s != orig` before writing, an edit that did nothing cannot be
  mistaken for one that worked.
