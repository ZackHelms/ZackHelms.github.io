# colonysime — follow-up (oversee run 2026-11-28)

## Blocked — needs you

Nothing blocked. The playtest is yours (TODO.md § Colony Sim, "Playtest the zmh-anim settler
motion").

## Decisions made on your behalf — review

- **Preflight (cosmetic drift, 1 correction):** the plan cited `build.mjs` one line late (`claim()`
  is 23-27, `wrap` 28-33, the "survived stripping" throw 38-40); the implementer was given the
  corrected anchors. Everything else in the plan matched the tree (kit commits 0c4cc8b / f45b2a8,
  the plugin cache identical, only `ik2` / `buildPose` colliding).
- **The baseline the gates are set from is task 1's, not the plan's drafting number.** The plan's
  635 per 1000 was over every settler-frame and 600 s; the committed harness counts movement frames
  over 180 s and measured 1062 / 1058 (seeds 1 / 2) at 1x, so T1 is ≤ 318.7 / 317.5 and T2
  ≤ 88.6 / 87.8. Reached: 14.5 / 13.6 and 14.1 / 11.3.
- **Paused passes the real game speed (0), not the old 0.001 floor** (task 2's call). With 0.001 a
  paused walker crept about 1 cm every 2 s; with 0 its legs move exactly nothing and only
  breathing (real-time) moves.
- **Foot yaw follows the body's facing; landing positions follow the travel direction** (task 2).
  The plan said "feet land along the direction of travel"; the positions do, but turning the toe
  to the travel direction flipped it 0.42 m in a frame when a walker doubled back.
- **The blend snapshot's velocity is measured in motion time**, so at 4x a blend does not
  overshoot four times as far.
- **The kit's stride formula was kept** (T4 holds with it: 0.745 / 0.731 m at 1.036 / 1.014
  strides per second).
- **Standing pelvis height left at 0.92 x height.** The kit says ~0.985 standing reads better (less
  crouch); not in this plan's scope. See below.
- **The 4x snap count rose on seed 1 (731 -> 872) while its worst snap fell 5x (1.38 -> 0.27).**
  No target covers 4x snaps. At 4x tempo a swing lasts ~7 frames, so the 60 Hz-tuned counter
  reads every lift-off as an impulse; and the old 4x figure counted a sliding cycle with no
  planted feet, so the numbers do not compare. Recorded in `.claude/colony-sim.md` § Motion.
- **Two of the plan's breaks turned nothing red, and the rows were strengthened or re-broken:**
  - B1 (`sin²` arc back to `sin`) turned no row red: the arc's shape is not what the snap
    counter sees. G1 and G2 are shown red instead by disabling the landing preview in the pelvis
    block (the biggest traced source): 568 / 543 per 1000, legs 142 / 128.
  - B4 (tempo capped at 1) turned no row red: planted feet do not slide, the body outruns them.
    The overseer had G5 extended (commit 02a5d13) to also require natural step length and cadence
    at 2x and 4x; B4 now turns G5 red (4x: 1.1 m steps at 2.6-2.7 strides/s). B2 (stride x1.5)
    now turns G3 and G5 red, which is right: a wrong stride is wrong at every speed.

## Deferred / discovered follow-ups

None of these is self-contained mechanical work, so no follow-up plan was drafted.

- **Standing pelvis height toward the kit's ~0.985 x height** (the 1x screenshot reads a little
  crouched). A look change; wants your eye at the playtest.
- **A tempo-aware snap metric for 2x and 4x.** `createSnapCounter` assumes natural 60 Hz motion;
  at 4x tempo it counts lift-offs. A per-motion-second variant belongs upstream in zmh-anim
  (`lib/snaps.mjs`), then re-vendored.
- The plan's own Follow-ups stand: balance on the segment-mass COM; the A004 trunk physics
  (`physStep`, not in kit v1, upstream first); chop's piecewise swing and whether work tempo should
  time-lapse (your call); the kit's clearance field for the scarp's ramps.
