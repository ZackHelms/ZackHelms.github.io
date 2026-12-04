# zmh-producer config — ZACKHELMS.GITHUB.IO

## Environment
- Shell: bash
- Working tree: the `ZackHelms.github.io` repo root (remote Claude sessions:
  `/home/user/ZackHelms.github.io`)
- Setup quirks: none for editing — static site, no build system, no
  dependencies. The smoke gate (see § Validation) needs Chromium +
  `playwright-core`; remote sessions have Chromium pre-installed at
  `/opt/pw-browsers/chromium` and can `npm install playwright-core` in the
  session scratchpad (run the gate with `NODE_PATH` pointing at that
  `node_modules`). Usually no install is needed: `.claude/scripts/gates.sh`
  finds a preinstalled `playwright-core` itself, and where it lives varies by
  container image (`/opt/node-tools/node_modules` or
  `/opt/node22/lib/node_modules/playwright/node_modules`; see
  `.claude/scripts/README.md` § smoke-mobile).
- The working tree's path varies by harness (`/home/user/ZackHelms.github.io`,
  or `/home/claude/zackhelms.github.io` on 2026-10-10): use
  `git rev-parse --show-toplevel`, never a remembered path.
- **A container can restart under a long job** (seen once, 2026-10-10: uptime
  read 7 minutes in the middle of a long negative-test sweep). The disk
  survived, repo and scratchpad both; every background job was gone. So a long
  run must be resumable or leave nothing behind (`negtest-copies.py` works on
  copies for exactly this reason), and after any surprise, check the shipping
  files first: `bash .claude/scripts/negtest.sh scan <page>`.
- **An oversee run outlives its worker** (2026-10-20/21, taasgoals: three
  restarts, two of them at a usage limit). Each time:
  - A subagent stopped by the limit keeps its work: its edits sit
    uncommitted in the worktree and `SendMessage` to the same agent after
    the reset resumes it with its context warm. Do not spawn a new agent.
  - Background jobs are gone and the session's cwd is back at `/home/user`.
    `EnterWorktree` with `path` then refuses ("not in a git repository") and
    `ExitWorktree` is a no-op. Work on with absolute paths and `git -C`, and
    at the end remove the worktree by hand from the primary checkout:
    `git worktree remove .claude/worktrees/<name>`, then `git branch -D <branch>`
    once the branch is pushed.
  - Tell implementers to run long jobs (whole break lists) as foreground
    chunks under ~9 minutes (`negtest-copies.py --only a,b,...`), so a
    restart costs one chunk. Push each step's commit to the plan's branch as
    the off-box copy.
  - While a subagent is editing, the stop hook's "uncommitted changes" warning
    is its work in flight; committing it from the overseer would race it.
- **Rows that time things go red when two Chromium suites share the box**
  (2026-11-02, dsstars). With a broken copy running beside the gates (or two
  copies at once), Driving Simulator's sound rows and its perf row failed in
  almost every run and passed alone; the step-1 page failed the same way, so the
  cause predates the change. Hypothesis, not traced: they measure over
  wall-clock time. Run `gates.sh` alone (check `uptime` first), never in parallel
  with scratch copies, and never count a catch that only such a row made. A
  step-2 implementer stopped short of committing over exactly this; the
  overseer's quiet re-run was GREEN.
- **On the CD's Windows box (local Claude Code), the gates run with three exports**
  (2026-11-04, csstyles steps 4-6, a whole oversee run done this way). The machine has no
  `/opt/pw-browsers`; Playwright's browsers sit in `~/AppData/Local/ms-playwright/chromium-<n>/`,
  and the only `playwright-core` was in an npx cache. Run `gates.sh` and break runs in the
  same Bash call as:
  `export PYTHONUTF8=1 NODE_PATH=<an npx-cache node_modules holding playwright-core> SMOKE_CHROMIUM=<.../chromium-<n>/chrome-win64/chrome.exe>`.
  Find the first with `ls ~/AppData/Local/npm-cache/_npx/*/node_modules/playwright-core`.
  `PYTHONUTF8` stops Python reading the pages as cp1252. Without the exports, `gates.sh` prints
  NO-PLAYWRIGHT and goes RED. A suite that hardcodes `/opt/pw-browsers/chromium` needs
  `process.env.SMOKE_CHROMIUM ||` in front of it (the combat suite got this). SwiftShader
  output matched the container's byte for byte (the same frame hash).
  **Two more Windows traps** (2026-11-26, colony-sim): a Python edit in text mode rewrites
  an LF file as CRLF (open with `newline=''`; run `.claude/scripts/eol-guard.sh` before
  landing, which flagged and fixed 17 files that day), and the WebGL screenshot recipe
  needs `--enable-unsafe-swiftshader` beside `--use-angle=swiftshader` on this Chromium.
- **Inside an `EnterWorktree` session, keep each `git` command on a line of its own**
  (2026-11-27, colonysimd). The harness refuses a Bash line that mixes `git` into a compound
  command or pipeline ("too complex to verify that it stays inside the worktree"); plain
  `git log`, `git diff`, `git -C <worktree> ...` lines run. Subagents hit it too, so say so in
  their spawn prompts.
- **Driving Simulator's suite is split in two, and long commands get backgrounded**
  (2026-11-04, dsweather). One Bash call caps at 10 minutes and the main suite already takes
  about 7.5, so the weather's rows live in `drive-driving-simulator-weather.cjs` (`gates.sh`
  finds `drive-<slug>-*.cjs` by itself); give each its own gate call. The harness also moves any
  command running past about 180 s into the background: wait for it in the foreground with a
  short script polling its output file (under 180 s a poll), never by ending the turn.
- **This session cannot delete anything on the remote.** `git push --delete`
  is hung up on by the agent proxy and `gh api -X DELETE` answers 403 ("Write
  access to this GitHub API path is not permitted through this proxy"). A
  branch pushed as an off-box safety copy therefore stays until the CD deletes
  it. Pushing one is still right when hours of uncommitted work are at stake;
  name it so it is recognisable. **Do not ask the CD to delete it**, in a
  report or in `TODO.md`: the CD deletes stale branches when convenient
  (2026-10-16: "No need to ask me to delete remote branches when you can't,
  that is just noise").

## Backlog (TODO.md)
- Buckets, in file order: In progress · Now · Needs Zack · Next · Later ·
  Icebox
- Needs-Zack bucket name(s): `## Needs Zack`
- Icebox bucket: Icebox
- In-progress SOP: no
- Done log: DONE.md
- **Note:** `TODO.md`/`DONE.md` were created 2026-07-31/08-01 for **Phasic**
  and are now shared: every entry carries its game's tag (`[phasic]`,
  `[taas]`, `[cyoa2]`, `[driving-sim]`...), and an entry's detail lives in that
  game's `.claude/<game>.md` (the entry points at the section). Work that has
  not earned a CD-facing entry stays in the game's file only.
- **Exception (CD, 2026-11-26):** a `## Colony Sim` section sits between
  Later and Icebox holding that game's whole roadmap in build order. It is not
  a priority bucket: grooming and plan-gen read it, but never re-bucket or
  flatten it.

## Plans
- Plans dir: `.claude/plans/` (archive: `.claude/plans/DONE/`)
- Plan template: `.claude/templates/plan.md` (present; Phasic's oversee
  plans use it)
- Task-scoping skill: none
- Metrics ledger: none
- **A kit's conventions table is a list of claims to check against the host,
  not to copy** (2026-11-02, dsstars). The plan read zmh-sky's "ENU is
  [east, up, north]" and wrote "the page's x, y, z, no remap" without opening
  the page's `M4.look`, whose world is (east, up, south); the kit's skill had
  said to map a right-handed host explicitly. Step 3 found the mirror on a
  screenshot. When plan-gen or the oversee preflight meets a kit convention
  (handedness, row/column-major, units, epoch), grep the host's code for the
  matching fact and cite the line.
- **An arc's steps each pass the whole gate, so plan the seams** (2026-10-20,
  taasgoals). `gates.sh <page>` runs every drive suite of the game at the end of
  every step. So an engine-only step that changes what the page shows or how a
  player reaches something must carry the minimal UI and the page-suite
  restatements that keep that suite green. Without them the step cannot commit.
  Name those lines in the step itself, not in a later UI step. The pacing eval is
  the exception: it runs only with `--eval`, so an arc may leave it to the step
  that restates it. Say so in the plan.
- **Note:** `.claude/last-refine-sha` is a **single repo-wide pointer**, but this
  repo routinely has two game sessions in flight at once (CLAUDE.md § Git
  workflow). Whichever refines first moves the pointer for both, so
  `git log <sha>..HEAD` can hand a session a scope that is mostly another
  session's already-refined work — and can hide its own earlier commits behind
  the other session's refine commit. Read the commit *subjects* in that range
  and refine only what this session actually did; a `docs(claude): refine …`
  commit in the range is the other session's pass and is skippable. (Hit
  2026-08-22: the star-surge pass set the pointer to `ca7891a`, so the
  neon-clash session's own `9410b86`/`312f002` sat below it, unrefined.)
- **Say what you left behind.** Because moving the pointer hides everything
  below it, a pass that deliberately refines only its own commits should name
  the other session's SHAs in its report *and* leave them listed here, so the
  work is recoverable rather than silently skipped. Currently outstanding: **eight commits from
  three other sessions** (six character-lists, plus `99205d8` and `c28a947`),
  listed below by the 2026-09-17 music-mixer pass and re-confirmed still
  hidden by the 2026-09-18, 2026-09-19 and 2026-09-20 ones. The six
  character-lists commits were CLEARED on 2026-09-19; the two that remain are
  `99205d8` and `c28a947`.

  **2026-11-26, Colony Sim pass** (pointer moved `fc7f66e` -> `75aaca3`, range
  `fc7f66e..75aaca3`, 27 commits). Refined this session's work: `75aaca3` (the
  game, squashed from branch `colony-sim`). **Left behind, the Driving Simulator
  and Combat Simulator sessions':** the 26 commits `fc7f66e..88717ea` (DS-2 sound,
  DS-3 seasons, the radio, DS-8 weather and their plans and backlog passes;
  CS-2 to CS-4 and theirs). `d2b5135` in that range is a refine commit; the rest
  had none. `git log --oneline fc7f66e..88717ea` lists them.

  **2026-11-02, Driving Simulator (dsstars) pass** (pointer moved `15ad39d` ->
  `fc7f66e`, range `15ad39d..fc7f66e`). Refined this session's work: `0f400b3`,
  `51f6e0d`, `d0bff6c`, `47af46c`, `a3c97c4`, `98f6092` and `fc7f66e` (the DS-1
  arc, landed). `97e42d0` is this session's own earlier refine commit and
  `524eb6c` a merge, skippable. **Left behind, the Combat Simulator session's:**
  `d92baba` (the game) and `81ad9d6` (its csstyles plan). Neither had a refine
  pass in range; that session's to confirm.
  **2026-11-01, Driving Simulator pass** (pointer moved `44d949d` -> `15ad39d`,
  range `44d949d..15ad39d`, 5 commits). Refined this session's work: `15ad39d`
  (the game; its zmh-3d road kit landed in zmhstudio as `15bf09a`). `8471f5b` is
  the TAAS session's own refine commit, skippable. **Left behind, the TAAS
  session's:** `e2dd432` (Robot factory v2), `6051cbe` (Robot Factory's own hub
  card) and `f5a0c34` (v2 configurations, goal 4, uniform logs). Each wrote its
  learnings into `.claude/taas.md`, but no refine pass has read them.

  **2026-10-21, TAAS pass** (pointer moved `0e51881` -> `44d949d`, range
  `0e51881..44d949d`, 9 commits, all TAAS). Refined this session's work:
  `9d69a95` (the goals plan) and `44d949d` (the goals arc, an oversee run).
  `7b1c983` is an earlier refine commit, skippable. Not re-mined here: six
  earlier TAAS arcs, `5bcc0e7`, `3558cec`, `f11997e`, `66e14b9`, `f512e3f` and
  `e823c35`. Each wrote its learnings into `.claude/taas.md` through its own
  docs step, but no refine pass has read them.

  **2026-10-14, third TAAS pass** (pointer moved `6da9a05` -> `0e51881`, range
  `6da9a05..0e51881`). Clean: `f47b497` (the factory's fourth brief) and `0e51881` (the
  menu, reload and wall scoreboards) are this session's, and `3889532` is its own earlier
  refine commit, skippable. Nothing left behind.

  **2026-10-14, second TAAS pass** (pointer moved `3bdbd56` -> `6da9a05`, range
  `3bdbd56..6da9a05`). Clean: `6da9a05` (the factory's third brief) is this session's and
  `a60223e` is its own earlier refine commit, skippable. Nothing left behind.

  **2026-10-14, TAAS pass** (pointer moved `3ea55c4` -> this pass's pre-commit HEAD,
  range `3ea55c4..HEAD`, 36 commits). The CD scoped it "for TAAS", so it refined only the
  TAAS commits: `2aef91c` (ship), `6b3f072` (negative tests), `c3e87c0` (robot factory),
  `40e5c95` (customer satisfaction), `222aaa9` (instructions) and their merges `0376852`,
  `fde393d`, `1d50f36`, `3bdbd56`. **Left behind, now buried**: the CYOA2 session's
  `d7cc8a2`, `4b316cd`, `334f14e`, `2b30833`, `ea48684`, `3cdfda2`, `eade9ba`, `f40e802`,
  `298ccea`, `551017a`, `8fd7978`, `6e3f571`, `f669ed2`, `90bdc2b`, `06c082e`, `5157f7b`,
  `1415fb9`, `b280c77`, `f466559`, `926d8db`, `3758f5e`, `1ece523`, `b17e95d`, `f5a765a`
  (checked with `git show --stat`: the feature commits edit `.claude/cyoa2.md` and
  `.claude/tests/README.md` as they land, and the test-only second-pass commits are written
  up in `f5a765a`, so they look refined inline; that session's to confirm), and the
  character-lists `5270aff` + merge `f0a22e2` (one title's data file plus the manifest:
  content under existing rules, nothing to refine). `a6c6876` is the CYOA2 session's own
  refine commit, skippable. `99205d8` and `c28a947` stay buried as before.

  **2026-10-10, CYOA2 pass** (pointer moved `8e62e0f` -> `3ea55c4`, range
  `8e62e0f..3ea55c4`). Clean: `a677485`, `188890f` and `3ea55c4` (CYOA2 steps
  1, 2 and 3) are this session's, and `ddd0c5a` is the animation-rigs
  session's own refine commit, skippable. Nothing left behind. `99205d8` and
  `c28a947` re-checked after `git fetch --deepen=400 origin main` (the clone
  was 64 commits deep): both ancestors of `8e62e0f`, so both stay buried as
  before. One thing outside the range was touched on purpose: Ember Depths'
  suite, because a hole found in CYOA2's pinch row had been copied from it
  (`.claude/tests/README.md`, the 2026-10-10 rules).

  **2026-10-05, third animation-rigs pass** (pointer moved `f30efc2` ->
  `8e62e0f`, range `f30efc2..8e62e0f`). Clean: `8e62e0f` (follow menu, A005
  turns, the shared loop's dt fix) is this session's, and `b5bc466` is its own
  earlier refine commit. Nothing left behind. **`c28a947` re-checked at last:**
  after `git fetch --deepen=400 origin main` (the clone had been 57 commits
  deep), `merge-base --is-ancestor` reports both `99205d8` and `c28a947`
  ancestors of `f30efc2`, so both stay buried, as earlier passes proved, and
  `--deepen=400` is enough here.

  **2026-10-05, second animation-rigs pass** (pointer moved `e679e2e` ->
  `f30efc2`, range `e679e2e..f30efc2`). Clean: every commit in the range was
  this session's own (`0fac577` A004 physics, `c684ecb`, `f30efc2` the
  per-version drawing freeze) plus `2a8d7b8`, its own earlier refine commit.
  Nothing new left behind. `99205d8` re-checked ancestor of `e679e2e`;
  **`c28a947` could not be re-checked** because this container's clone is
  shallow (57 commits, `git rev-parse --is-shallow-repository` says true), so
  `merge-base --is-ancestor` fails with "Not a valid object name" rather than
  answering. Earlier passes proved it buried; nothing here changed that. In a
  shallow clone, `git fetch --deepen=<n> origin main` before trusting an
  ancestor check.

  **2026-10-05, animation-rigs pass** (pointer moved `9cceecb` -> `e679e2e`,
  range `9cceecb..e679e2e`). Refined this session's three commits (`6c9d5ff`,
  `2a58ef2`, `e679e2e`). The range also held `58cdad9` (the Widow's Bay
  session's refine commit, skippable) and two character-lists commits,
  **`bf7c349`** (The Names) and **`29534b5`** (The Boroughs), which now sit
  under the pointer. Both touch only `character-lists/data/<slug>.js` plus
  `manifest.js`: content added under rules that already exist, so there was
  nothing in them to refine (checked with `git show --stat`, not assumed).
  `99205d8` and `c28a947` are still outstanding and still hidden.

  **2026-09-27, character-lists (Widow's Bay) pass** (pointer moved `21c0905`
  -> `9cceecb`, range `21c0905..9cceecb`). Clean: the range held only
  `1349dc1` (the CYOA session's own refine commit, skippable) and this
  session's `9cceecb`. Nothing new left behind; `99205d8` and `c28a947` are
  still outstanding and still hidden.

  **2026-09-26, CYOA pass** (pointer moved `26f201a` -> `21c0905`, range
  `26f201a..21c0905`). The CD scoped this pass to CYOA ("for CYOA"), so it
  refined only this session's nine commits — `061a62e`, `fb344b1`, `ef0c656`,
  `b959e90`, `15a4175`, `ccf248d`, `4f113d6`, `d9ece56`, `21c0905` — and
  **leaves six behind**, now buried by the new pointer:
  - **`4b3e8a6`** — the interlock session's own refine commit, skippable.
  - **`1f666da`** `docs(interlock): close the black-background ambient
    question` — that session's docs-only follow-up after its refine commit
    (touches only `.claude/interlock.md`), so already on disk.
  - **`601291e`** (2026election voter guide) and **`a0b0bbc`**
    (carbon-footprint, the Almanac style) — each ships its own `README.md` /
    `CLAUDE.md` and a root `CLAUDE.md` bullet, so they look self-documented.
  - **`aa8a172`** + **`d0a1b5b`** (music-mixer DRUMS 1 preset) — both edit
    `.claude/music-mixer.md` and its suite alongside the code, i.e. refined
    inline.
  None of them had a `docs(claude): refine` pass of its own; they are those
  sessions' to confirm. `99205d8` and `c28a947` are still outstanding and still
  hidden (both re-checked ancestors of `26f201a`, fifth pass running).

  **2026-09-20, interlock pass** (pointer moved `4b333e0` -> `26f201a`, range
  `4b333e0..26f201a`). Range held this session's own three commits — `6726c4e`
  (the game added), `4218bfc` (the viewport fix) and `26f201a` (the lighting
  rewrite) — plus three that are not this session's:
  - **`9a194fe`** `docs(claude): refine the character-lists pass` — that
    session's own refine commit, skippable by the rule above.
  - **`c6d314a`** and **`3f7fce1`** — the **CD's own** direct pushes (a
    leg-dance share video and a de-interlaced v2, author `Zack Helms`, into
    `35eade27-088a-4688-bd1c-6ff57543ae02/`). Not a Claude session's work, so
    there are no session learnings to recover; they are named here only because
    the new pointer buries them and "buried" should never mean "unaccounted
    for".

  **Still outstanding and still hidden:** `99205d8`
  (verlet-physics-ragdoll) and `c28a947` (fire-clicker mishaps) — carried
  forward unchanged for the fourth pass running. Re-checked this pass with
  `git merge-base --is-ancestor <sha> 4b333e0`: both report ancestor, i.e. both
  were already buried before this pass started and nothing here made it worse.
  They still look self-refined (each has a context file and index rows) but
  that remains their sessions' to confirm.

  **2026-09-19, character-lists pass** (pointer moved `1948aba` -> `4b333e0`,
  range `1948aba..4b333e0`). Range held this session's own
  `3c341ee` and `4b333e0` plus `22c0e7e`, the music-mixer session's refine
  commit — skippable by the rule above. **CLEARED: the six character-lists
  commits** (`538e6c2`, `4d4db10`, `77f184f`, `f2ff9c9`, `f38d581`, `64ac03e`)
  that the 2026-09-17 pass left behind and the two after it carried forward.
  This *is* that session, and the guess those passes recorded was right: all
  six had been refined inline into `character-lists/CLAUDE.md` and its
  `README.md` as they landed, so every rule they established is on disk
  (hub-card shape, per-season blurbs, the manifest-must-stay-dynamic rule, the
  free-licence picture rule, the broken-img fallback). Confirmed rather than
  assumed, and now closed. **Still outstanding and still hidden:** `99205d8`
  (verlet-physics-ragdoll) and `c28a947` (fire-clicker mishaps) — both
  re-checked this pass with `git merge-base --is-ancestor <sha> 1948aba`, both
  report ancestor. They look self-refined (each has a context file and index
  rows) but that remains their sessions' to confirm, not this one's to assume.

  **2026-09-19, music-mixer loop-edges/DORIAN pass** (pointer moved `0effc3d`
  -> `1948aba`, range `0effc3d..1948aba`). **Left nothing new behind.** Every
  commit in the range was this session's own — `c0aa55a`, `b934cc3`,
  `0593ca4`, `3e50847`, `f32cb4e`, `1948aba` — plus `2b97e49`, this same
  session's earlier refine commit, skippable by the rule above. No other
  session pushed during the window, so there was no shared-file merge. The
  **eight commits from three other sessions are still outstanding and still
  hidden** (re-checked this pass with `git merge-base --is-ancestor <sha>
  0effc3d`: all eight report ancestor); they are carried forward unchanged
  below, not cleared.

  **2026-09-18, music-mixer recorder pass** (pointer moved `dcee149` ->
  `0effc3d`, range `dcee149..0effc3d`). **Left nothing new behind.** Every
  commit in the range was this session's own — `2c4b6e7`, `ce256cd`, `a626d59`,
  `7d720a1`, `0effc3d` — plus `64aa651`, this same session's earlier refine
  commit, skippable by the rule above. No other session pushed during the
  window, so there was also no shared-file merge to resolve. The eight commits
  the 2026-09-17 pass left behind are **still outstanding and still hidden**
  under the pointer (re-checked with `git merge-base --is-ancestor <sha>
  dcee149`: all eight report ancestor); they are listed immediately below and
  are carried forward unchanged, not cleared.

  **2026-09-17, music-mixer pass** (pointer moved `aaa0015` -> `dcee149`,
  range `aaa0015..dcee149`). The CD scoped this pass to music-mixer
  explicitly ("for music mixer"), so it refined only its own four commits —
  `eee29cd`, `5988faa`, `30b1b2f`, `dcee149` — and **leaves the rest of the
  range behind**. Nothing was hidden under the old pointer (checked with
  `git merge-base --is-ancestor <sha> aaa0015` for all nine: all visible),
  but writing `dcee149` buries them, so they are recorded here:
  - **character-lists session** — `538e6c2`, `4d4db10`, `77f184f`,
    `f2ff9c9`, `f38d581`, `64ac03e` (five new titles + compact hub cards,
    per-season summaries, a cache-busting refresh, School Spirits, the
    broken-img monogram fallback, the Wikimedia image pipeline). That
    session refines into `character-lists/CLAUDE.md` and its `README.md`,
    both of which it touched, so this is likely already-refined content —
    but it is that session's to confirm, not this one's to assume.
  - **`99205d8`** `feat(games): add verlet-physics-ragdoll starter page` —
    has a context file (`.claude/verlet-physics-ragdoll.md`) and hub/index
    rows, so it looks self-refined; same caveat.
  - **`c28a947`** `feat(fire-clicker): mishaps` — the fire-clicker session's
    own work, landed **after** its refine commit `111042c`. Its content does
    appear in `games/CLAUDE.md` § Random events / disaster layers and in the
    root `CLAUDE.md` fire-clicker row, i.e. refined inline in the feature
    commit rather than in a following `docs(claude):` pass.
  - `111042c` is that session's own refine commit and is skippable by the
    rule above.

  The previously long-running entry was cleared by the 2026-08-27/28
  star-surge scale pass, see below.

  **2026-08-29, fire-clicker stages/prestige pass** (pointer `b013437`, range
  `b013437..aaa0015`). **Left nothing behind.** The range held five of this
  session's own commits plus `905f988` (its own earlier refine commit) and one
  concurrent **Phasic** session's pair — `0a3d729` (`docs(backlog): refine
  backlog — block-8 audition signed off`) and its merge `307caeb`. Both are
  that session's own `/zmh-producer:backlog-refine` output, touching only
  `TODO.md`, `DONE.md`, `.claude/phasic.md` and one plan in `plans/DONE/` —
  already-refined CD-facing content, skippable by the rule above — and nothing
  was hidden under the pointer (`git merge-base --is-ancestor 0a3d729 b013437`
  says no). No shared-file conflict this time: the Phasic session touched the
  backlog files while this one touched `games/CLAUDE.md`,
  `.claude/tests/README.md` and the fire-clicker files, and the single
  `origin/main` merge in range (`e88a1cb`) was clean.

  **CLEARED 2026-08-28: `dd6e9c1` + `60ae87c`** — the two Games-hub commits
  (Star Surge first and every card description trimmed to 24 words; Ember
  Depths second in the grid) that the concurrent hub/star-surge session pushed
  *after* its own refine commit `4d0f869`. The 2026-08-25 ember-depths pass ran alongside it, was
  scoped by the CD to Ember Depths only, and moved the pointer past all three;
  `4d0f869` is that session's own refine commit and is skippable, but those two
  hub commits are not. **Still outstanding after the 2026-08-27 ember-depths
  pass**, which was scoped to Ember Depths again and whose range
  (`a0c8504..fc27bf1`) sat entirely above them: that range held three
  ember-depths feature commits plus `7ff3392` (its own earlier refine commit)
  and `8b6ca0a` (the CD's PR merge of that work) — both skippable, neither
  hiding anything. **Still outstanding after the second 2026-08-27
  ember-depths pass** (the economy/persona one, pointer `8dd459f`, refine
  commit `5f6063b`), which left nothing NEW behind and is worth reading as the
  benign case: a concurrent star-surge session pushed `14fb540` + its merge
  `f66af0b`, and the CD pushed `1d67ef4` (a settings chore), but all three
  landed on `main` *after* the pointer was written and were merged in
  afterwards — so they are still inside `git log 8dd459f..HEAD` rather than
  buried under it. **The pointer only hides what was already an ancestor when
  it was written**, which is checkable in one line and worth checking rather
  than assuming: `git merge-base --is-ancestor <their-sha>
  $(cat .claude/last-refine-sha)`. That pass also hit the shared-file merge
  CLAUDE.md § Git workflow warns about — both sessions edited adjacent rows of
  `.claude/tests/README.md`'s suite table, resolved by taking their
  star-surge row (98 checks) and this session's ember-depths rows, then
  verifying their five files were byte-identical to `origin/main` with
  `git diff --stat origin/main -- <paths>` before reporting done.
  **The 2026-08-27/28 star-surge scale pass** (pointer `bd1fca5`) closed the
  two-day-old hub entry, and the way it closed is the argument for this list
  existing at all: `dd6e9c1`'s rule — every hub card at 24 words or fewer —
  had been applied to all 49 cards and then written down **nowhere**, while
  `check-games-sync.cjs` enforced only a two-sentence cap that two long
  sentences clear easily. Reading the skipped commit's own message was what
  surfaced it; adding the word cap to the gate immediately caught two cards
  (Ember Depths at 28, Block Fit at 25) that had already drifted back over it
  in three days. A skipped commit is not just unrefined work — it can be a
  rule the repo is silently no longer keeping. That pass otherwise ran with
  the concurrent ember-depths session and left nothing new behind: the other
  commits in `8dd459f..bd1fca5` were `5f6063b` (their refine commit),
  `b82f09d`/`c27f126` (their merges of this session's work) and `8a261e7`
  (their own note into this file) — all theirs and all already recorded.
  While that pass was committing, a **neon-clash** session landed `21da535`,
  `e9ae2bd`, `44bbb67` and `bc77f20` (a third graphics style pre-rendered from
  3D — the first outside consumer of the `zmh-3d:sprite-prerender` skill).
  Those are visible in `git log bd1fca5..HEAD`, not hidden: the pointer was
  written before they landed, per the ancestor rule above. They are that
  session's to refine. Two of their pushes conflicted on `games/CLAUDE.md`'s
  Graphics-styles row, both times because they appended to the same row this
  session had edited — resolved by taking their row (which already contained
  this session's edits, merged in) and re-adding this session's separate
  Pre-rendered-art row, then re-running the gates. Their `games/neon-clash/`
  and `.claude/neon-clash.md` were verified byte-identical to `origin/main`
  afterwards.
  Earlier entries, all since cleared:
  turret-builder's `acb50c1` + `e9ea508` were an entry and the
  2026-08-23 turret-builder pass refined them (it also found and fixed a live
  cel-shading defect that had shipped in `acb50c1`, which is the argument for
  keeping this list rather than letting a skipped range disappear). The second
  2026-08-23 turret-builder pass (`6827c5f`, five graphics styles) ran alone in
  the range too — every commit between the pointer and HEAD was that session's
  own, including its own earlier refine commit, so nothing was left behind.
  The 2026-08-23 star-surge station pass (`992a7bd`, `430b647`) likewise left
  nothing behind: the only other commit in its range was `1e8a778`, the
  turret-builder session's own refine commit, already accounted for above.
  The 2026-08-24 star-surge title-screen pass (`21301b6`) ran alone: the only
  other commit between the pointer and HEAD was `cf8ac9d`, its own session's
  earlier refine commit. The 2026-08-25 star-surge 3D-models pass (`2e89f88`,
  `1193863`, `088011f`) ran alone too — the only other commits in range were
  `ba0a205`/`2fe476c`, the same session's earlier refine pass. The 2026-08-25
  star-surge animlight pass (`d38bf1d`, `f2c3cb1`) likewise ran alone: the only
  other commit between the pointer and HEAD was `f367a52`, that same session's
  3D-models refine commit.

## Validation
- Procedure: headless mobile smoke-load of every changed page (the games
  are mobile-first; iPhone 13 viewport is the design target), then compare
  each changed page's `#build-badge` timestamp against what deploys (SOP in
  `games/CLAUDE.md` § Build Timestamp Badge)
- Hard gate command: `node .claude/scripts/smoke-mobile.cjs <page ...>` —
  loads each page in headless Chromium at iPhone 13 viewport and fails on
  any console/page error; prints `SMOKE: GREEN` / `SMOKE: RED` as its final
  line (exit 0/1). Requires Chromium + `playwright-core` (see § Environment);
  when they are unavailable, state so in the report — never skip silently.
- Second hard gate, whenever the games catalog changed (a game added,
  renamed, re-faceted, or removed):
  `node .claude/scripts/check-games-sync.cjs` — proves the hub card, the hub
  `GAMES[]` dataset and the `.claude/games-index.md` row agree, and that the
  index's count line adds up. Prints `GAMES-SYNC: GREEN` / `RED` (exit 0/1).
  Pure node: no Chromium, no dependencies, so there is never a reason to skip
  it.

## Integration (oversee wrap-up)
- Mode: direct-merge-push
- Detail: CLAUDE.md § Git workflow ("It is fine to push directly to the
  `main` branch for this repository. No pull request is required.")
- **But never a merge commit on `main`** (CLAUDE.md section Git workflow), so the
  oversee wrap-up's `merge --no-ff` step does not apply here. Land the run's
  branch as one commit by fast-forward with
  `.claude/scripts/land-on-main.sh <branch> <message-file>` (dry-run first);
  if it reports `behind`, merge `origin/main` into the branch, re-run the
  gates, and land again. Push the branch itself too (as the plan's named
  branch, e.g. `git push origin HEAD:taas-goals`) so the per-step commits
  survive the worktree's removal. First used 2026-10-21 (taasgoals, landed
  by hand as 44d949d before the script existed).
- **Commits made on the primary checkout's `main` before branching are left
  behind by the landing** (2026-11-26, colony-sim). The design docs went onto
  local `main` (`f0cbeed`, `23c8a92`), the worktree branched from there, and
  `land-on-main.sh` put one squashed commit on `origin/main`. The local `main`
  then held two unpushed commits whose content was already upstream, and the
  next pull would have conflicted. After landing, check
  `git log --oneline origin/main..main` in the primary checkout; if every
  commit there is in the landed tree, `git reset --keep origin/main` (it
  refuses rather than touch uncommitted work). Better: branch before the first
  commit.
- **On Windows a worktree folder can outlive `git worktree remove`**: git
  unregisters it, then fails to delete the folder ("Permission denied") while a
  background job started inside it is still running. Delete the folder after
  that job ends.

## Publish
- Step: pushing to `main` **is** the publish — GitHub Pages auto-deploys.
  Verification is mandatory: confirm the "pages build and deployment"
  workflow run for the pushed SHA concludes `success` (remote sessions:
  `mcp__github__actions_list`), because `git push` ≠ live — a failed or
  stuck Pages build silently keeps serving the last-good deploy. Read that
  run's **jobs**, not the run object — and read the stuck job's **log**
  before concluding anything: on 2026-08-23 the run reported `in_progress`
  after all three jobs had concluded `success`, and an hour later the
  deploy *job* reported `in_progress` for nine minutes after its log said
  `Reported success!`. A hung-looking deploy is usually a stale status, not
  a wedge. Spotting the badge on the live page is **not** available from a
  remote session — the agent proxy 403s **both** hostnames on CONNECT
  (`tythos.com`, the site's custom domain per the repo-root `CNAME`, and
  `zackhelms.github.io`; re-verified 2026-08-23) — so the workflow conclusion
  is the whole verification.
  Parse the oversized run listing with
  `node .claude/scripts/pages-status.cjs <saved-result> <sha>`, which prints a
  `PAGES=` verdict and exits non-zero unless it is `success`. Full procedure:
  `.claude/notes/20260817-pages-deploy-wedged-after-503.md`.
- **The oversized result is the DEFAULT page size, not the call** (verified
  2026-09-17 across three deploys). `mcp__github__actions_list` with
  `method: list_workflow_runs`, **`perPage: 1`** and
  `workflow_runs_filter: {branch:'main', event:'dynamic'}` returns one run
  well inside the limit, so the newest deploy can be read inline with no saved
  file and no `pages-status.cjs` round trip. Keep the script for a history
  sweep or when several runs must be compared; make the narrow call first for
  the ordinary "did the SHA I just pushed deploy" check. One gotcha:
  `list_workflow_jobs` needs the **real** run id out of that listing — a
  guessed id returns a bare `404 Not Found`, which reads like a permissions
  problem and is not one.
- **If the `event` filter is refused, narrow by workflow id instead**
  (2026-10-05). In one harness the tool's `event` enum did not include
  `dynamic`, and `{branch:'main'}` on its own listed a **two-month-old** run
  first (`total_count` 223, not the 729 the workflow really had), which looks
  like a deploy that never happened. `resource_id: '266280069'` (the "pages
  build and deployment" workflow) with `perPage: 1` and no filter returned the
  newest run, the pushed SHA, inline. Always match `head_sha` to the push
  before reading `conclusion`.
- **No `mcp__github` tool in the session? `gh` reads the same thing**
  (2026-10-10, CYOA2 step 3's deploy was verified this way; the proxy allows
  GitHub API reads and refuses writes):
  ```
  gh run list --repo ZackHelms/ZackHelms.github.io --workflow "pages-build-deployment" \
      --limit 2 --json headSha,status,conclusion,createdAt,databaseId
  gh run view <databaseId> --repo ZackHelms/ZackHelms.github.io --json jobs
  ```
  Match `headSha` to the push, then read the jobs (build, deploy,
  report-build-status), not only the run.
  Where only `gh api` is served (2026-12-04: porcelain such as `gh run` was
  refused), the REST call for the pushed SHA is one line:
  `gh api "repos/ZackHelms/ZackHelms.github.io/actions/runs?head_sha=<sha>&per_page=10" --jq '.workflow_runs[] | [.name, .status, .conclusion] | @tsv'`
  (poll it in one until-loop rather than chained sleeps).
- **Another way to wait:** `send_later` (claude-code-remote MCP) with
  `delay_minutes: 3` and a message naming the run id and SHA delivers the
  re-check as a fresh turn, so the session reports its push and goes idle
  instead of holding a Monitor open. It is the second of the two checks
  budgeted below.
- **Budget two checks, then report and stop** (2026-09-19). The stale-status
  warning above has a sharper form: a run that had **finished in ~80 seconds**
  reported `in_progress` for ~25 minutes, and so did its jobs *and* the
  `status:'completed'` listing — filtering to completed runs is not a
  workaround. The tell is a **frozen `updated_at`**: a genuinely running job
  advances it every few seconds, so an unchanged one alongside `in_progress`
  is a cached response, not a wedge. Make the narrow check once, re-check once
  a few minutes later, then stop and report the push plus the run URL rather
  than burning wall clock. Detail + the numbers:
  `.claude/notes/20260817-pages-deploy-wedged-after-503.md` § The opposite
  failure.
- **A run left unconfirmed is a debt, and a late failure looks like a missing feature**
  (2026-10-14). TAAS's fourth brief was still `queued` at both checks, then its deploy step
  failed ten minutes later; the CD reported two requested features missing, with a
  screenshot whose badge was the previous build's. Start the next turn by reading that SHA's
  run, and when the CD says something is missing, compare the badge in their screenshot
  with the shipped stamp before opening any code. The next real push recovers it. Detail:
  `.claude/notes/20260817-pages-deploy-wedged-after-503.md` § A deploy that fails late.
- **Waiting for the deploy: foreground `sleep` is blocked in this harness**
  (verified 2026-09-19 — a `sleep 45 && <check>` chain is refused outright).
  Either poll with a `Monitor` whose command exits on the terminal state, or
  run the wait with `run_in_background`. A Monitor that greps only for
  `success` is the wrong shape here for the usual reason — silence then means
  both "still building" and "failed" — so match `completed` and print the
  conclusion, letting the caller judge it.
- Authorization: pushing to `main` is standing authorization (CLAUDE.md §
  Git workflow); no separate publish sign-off needed.

## Reporting
- Handoff convention: default two-line ending, plus the badge SOP — when
  any game file (or `games/index.html`) was edited, state its exact
  `build YYYY-MM-DD HH:MM UTC` badge string in the report so the CD can
  check the live page against it (`games/CLAUDE.md` § Build Timestamp
  Badge).
