#!/usr/bin/env bash
# gates.sh — run this repo's validation gates in one command.
#
# Usage:
#   .claude/scripts/gates.sh                    # derive targets from git
#   .claude/scripts/gates.sh <page.html> [...]  # explicit pages
#   .claude/scripts/gates.sh --no-drive [...]   # skip the drive suites
#   .claude/scripts/gates.sh --eval [...]       # ALSO run the pacing evals
#
# With no arguments it reads the working tree + the commits since origin/main
# for changed pages, smokes those, and runs any `.claude/tests/drive-<slug>.cjs`
# whose game those pages belong to. That is the common case mid-session.
#
# A drive suite proves the rules; an `eval-<slug>.cjs` proves the PACING, and
# the two fail on different changes — a cost curve or a walk speed can move a
# milestone by hours while every rule still holds. Evals cost ~a minute, so
# they are opt-in via --eval, but this script always SAYS when one exists and
# was not run: the failure mode worth designing against is a balance change
# shipping with only the rules checked.
#
# Always runs check-games-sync.cjs — it is pure node, costs nothing, and the
# three files it compares drift independently.
#
# A game's second page (`games/<slug>/<page>.html`, such as TAAS's factory-v2.html,
# 2026-10-26) maps to the game's slug, so it runs every one of that game's suites.
#
# Suite discovery takes `drive-<slug>.cjs` AND `drive-<slug>-*.cjs` (same for
# eval-), because a game may keep more than one suite of a class: music-mixer
# splits a pure-node notation gate from a Chromium synth/input gate. It was
# named `eval-music-mixer-runtime.cjs` at first, which matched NOTHING here —
# a whole suite invisible to the default run, found by the 2026-09-17 refine
# pass. Prefix caveat: a slug that is a prefix of another (`adventure` /
# `adventure-icons`, `stick-commander-3d` / `.v001`) would also pick up the
# longer game's suites. Neither pair has any today; if that changes, make the
# match exact for those two rather than dropping the glob.
#
# Prints one parseable line per gate plus a final `GATES: GREEN|RED`; exit 0/1.
# Existing to stop sessions hand-retyping the NODE_PATH incantation, which is
# non-obvious enough that .claude/scripts/README.md documents it twice: remote
# containers have no top-level `playwright-core`, only one nested inside the
# global `playwright`.
set -u
cd "$(git rev-parse --show-toplevel 2>/dev/null || echo .)" || exit 1

DRIVE=1
EVAL=0
PAGES=()
for a in "$@"; do
  case "$a" in
    --no-drive) DRIVE=0 ;;
    --eval)     EVAL=1 ;;
    -*) echo "unknown flag: $a" >&2; exit 1 ;;
    *) PAGES+=("$a") ;;
  esac
done

# --- resolve a NODE_PATH that can see playwright-core -----------------------
if [ -z "${NODE_PATH:-}" ] || ! NODE_PATH="$NODE_PATH" node -e 'require("playwright-core")' 2>/dev/null; then
  # /opt/node-tools: newer containers hoist playwright-core to a top-level
  # package there and leave the nested node22 path empty (2026-10-05).
  for c in /opt/node-tools/node_modules \
           /opt/node22/lib/node_modules/playwright/node_modules \
           "$HOME/node_modules" ./node_modules; do
    if [ -d "$c" ] && NODE_PATH="$c" node -e 'require("playwright-core")' 2>/dev/null; then
      export NODE_PATH="$c"; break
    fi
  done
fi
if ! node -e 'require("playwright-core")' 2>/dev/null; then
  echo "NO-PLAYWRIGHT (set NODE_PATH, or npm install playwright-core)"
  HAVE_PW=0
else
  HAVE_PW=1
fi

# --- work out what changed --------------------------------------------------
if [ ${#PAGES[@]} -eq 0 ]; then
  base=origin/main
  git rev-parse --verify -q "$base" >/dev/null || base=HEAD
  while IFS= read -r f; do
    [ -n "$f" ] && [ -f "$f" ] && PAGES+=("$f")
  done < <( { git diff --name-only; git diff --cached --name-only;
              git diff --name-only "$base"...HEAD 2>/dev/null; } \
            | grep -E '\.html$' | grep -vE '^games/[^/]+/src/' | sort -u )
fi
# A game's src/*.html is the source of a generated page (Colony Sim's src/page.html is the fragment
# build.mjs splices into index.html), never a page itself: smoke loaded it bare and went RED (2026-12-10).
# The generated index.html changes with it, so the page is still gated.
echo "PAGES=${#PAGES[@]}${PAGES[*]+ ${PAGES[*]}}"

rc=0
run() {  # run <label> <cmd...>; echo its final line, surface its failures
  local label=$1; shift
  local out ok=0
  out=$("$@" 2>&1) || ok=1
  printf '%s\n' "$out" | tail -1 | sed "s|^|$label |"
  if [ $ok -ne 0 ]; then
    rc=1
    # leading space allowed: the drive suites print their rows indented ("  FAIL ..."), and an
    # anchored ^FAIL swallowed every one of them, so a red gate never named its row (2026-12-05)
    printf '%s\n' "$out" | grep -E '^[[:space:]]*(FAIL|RED|NO-|PROBLEM|.*Error)' | head -12
  fi
}

# --- gate 1: smoke every changed page ---------------------------------------
if [ ${#PAGES[@]} -eq 0 ]; then
  echo "SMOKE skipped (no changed pages)"
elif [ "$HAVE_PW" = 0 ]; then
  echo "SMOKE skipped (no playwright-core) — state this in the report, never silently"
  rc=1
else
  run SMOKE node .claude/scripts/smoke-mobile.cjs "${PAGES[@]}"
fi

# --- gate 2: the catalog three-way sync (free, always) ----------------------
run SYNC node .claude/scripts/check-games-sync.cjs

# --- gate 3: no deliberate break left behind (free, always) -----------------
# A negative test breaks a shipping file on purpose. The dangerous outcome is
# not a red gate, it is a GREEN one on a stub that never got restored — which
# happened on 2026-08-23. Mark every deliberate break with @negtest and this
# refuses to go green while one is still in a changed file.
run NEGTEST bash .claude/scripts/negtest.sh scan

# --- gate 3: kept drive suites for the games touched ------------------------
if [ "$DRIVE" = 1 ] && [ "$HAVE_PW" = 1 ]; then
  suites=()
  for p in ${PAGES[*]+"${PAGES[@]}"}; do
    case "$p" in
      games/*/index.html) slug=$(basename "$(dirname "$p")") ;;
      games/*/*.html)     slug=$(basename "$(dirname "$p")") ;;   # a game's second page (taas/factory-v2.html)
      games/*.html)       slug=$(basename "$p" .html) ;;
      *) continue ;;
    esac
    for s in ".claude/tests/drive-$slug.cjs" ".claude/tests/drive-$slug"-*.cjs; do
      [ -f "$s" ] || continue
      case " ${suites[*]-} " in *" $s "*) ;; *) suites+=("$s") ;; esac
    done
  done
  if [ ${#suites[@]} -eq 0 ]; then
    echo "DRIVE none (no kept suite for the pages changed)"
  else
    for s in "${suites[@]}"; do run "DRIVE $(basename "$s")" node "$s"; done
  fi
elif [ "$DRIVE" = 1 ]; then
  echo "DRIVE skipped (no playwright-core)"
fi

# --- gate 5: pacing evals for the games touched (opt-in, but never silent) ---
if [ "$HAVE_PW" = 1 ]; then
  evals=()
  for p in ${PAGES[*]+"${PAGES[@]}"}; do
    case "$p" in
      games/*/index.html) slug=$(basename "$(dirname "$p")") ;;
      games/*/*.html)     slug=$(basename "$(dirname "$p")") ;;   # a game's second page (taas/factory-v2.html)
      games/*.html)       slug=$(basename "$p" .html) ;;
      *) continue ;;
    esac
    for e in ".claude/tests/eval-$slug.cjs" ".claude/tests/eval-$slug"-*.cjs; do
      [ -f "$e" ] || continue
      case " ${evals[*]-} " in *" $e "*) ;; *) evals+=("$e") ;; esac
    done
  done
  if [ ${#evals[@]} -eq 0 ]; then
    :
  elif [ "$EVAL" = 1 ]; then
    for e in "${evals[@]}"; do run "EVAL $(basename "$e")" node "$e"; done
  else
    echo "EVAL available, NOT run: ${evals[*]} — re-run with --eval after any change to a cost curve, a yield, a speed or a timer"
  fi
fi

[ $rc -eq 0 ] && echo "GATES: GREEN" || echo "GATES: RED"
exit $rc
