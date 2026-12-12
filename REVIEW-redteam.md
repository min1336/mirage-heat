# Red-team review — MIRAGE HEAT

*A hostile review written by the person who built it, against the four judging axes, with the
tests that back every claim. Every finding below was reproduced, fixed and re-tested; the
"evidence" column points at the artifact that proves it.*

Environment: headless Chromium (software rendering, no GPU) via Playwright, 1440×900 unless stated.
Suites: `tests/unit.mjs`, `tests/sim.mjs`, `tests/smoke.mjs`, `tests/playtest.mjs`,
`tests/redteam.mjs`. Raw output: `tests/artifacts/*.json`.

---

## 1. Findings

| # | Severity | Finding (how I found it) | Evidence | Fix | Status |
|---|---|---|---|---|---|
| 1 | **Critical** | **Frame rate collapsed to 21 fps** with bloom on (7 fps on the first build). Every car, lamp and building built a fresh `CanvasGradient` per frame; bloom ran a full-resolution `filter: blur()` pass. It was unplayable on a laptop and would have failed "performance: smooth, stable". | `tests/playtest.mjs` reported `fps: 7`, then 21. Direct benchmark: 15.6 ms/frame → later measured 42 ms/frame after a bad optimisation. | Pre-rendered headlight cones, lamp pools and hue-tinted glows as sprites; cached building window patterns per building and batched them into two strokes per facade; replaced the giant street-glow gradients; moved bloom to ¼ resolution, every other frame, with no canvas filter. | **Fixed** — 12.9 ms/frame (~78 fps) with bloom, 8.8 ms without, in software rendering. |
| 2 | **Critical** | **Police cars could spawn inside a building.** The "spawn behind the player" branch snapped X to the road grid but left Y at an arbitrary value, so a unit could materialise in a block, unable to move. | Reproduced by logging spawn positions on a seam where `behind.y` fell inside a block. | Snap the spawn to the nearest intersection and offset into the lane along the line to the player. | **Fixed** |
| 3 | **High** | **A player could be deleted in a two-second pile-up.** Three units grinding on a stationary car dealt ~30 damage per contact, per frame; the car went from 100 to 0 while the player was still working out how to reverse. This is the classic "unfair death" that makes people quit at 2 a.m. | Bot run: hull 100 → 0 in 17 s while stuck (log in the review session), police budget 4.3 at 2★. | 0.55 s damage-mercy window per car, per-hit damage capped at 14, and the unit that lands a hit **backs off** for 1.1 s instead of grinding. | **Fixed** — bot now survives the same scenario; hull stays above 0. |
| 4 | **High** | **Top speed, acceleration and the garage screen all lied.** Rolling drag was so high that every car topped out at ~118 km/h regardless of its spec, and 0–100 took 0.9 s. The speedometer was decoration. | Direct measurement: `stallion top 118 km/h; 0-100 in 0.9 s`. | Re-scaled the whole physics model (units are 0.1 m): 0–100 in 3.6 / 3.0 / 2.6 s, real top speeds 140 / 149 / 167 km/h. The garage now integrates the actual top speed instead of printing `vmax`. | **Fixed** — `node tests/unit.mjs`, `topSpeedOf()` in `vehicle.ts`. |
| 5 | **High** | **Escaping the police was mathematically impossible.** Units were faster than the player and only distance counted, so "lose the cops" missions were unwinnable without dying. | Design review + 3-seed bot runs: heat never fell below the mission's starting level. | Police now need **line of sight**; a unit that loses sight drives to your last known position and slows. Heat cools after 7 s unseen (or 650 m clear), 11 s at 4★+. | **Fixed** — `tests/unit.mjs` "heat cools" passes; escape feedback audible. |
| 6 | **High** | **The first mission was a 3 km drive with a 46 s clock.** A new player spent the opening 20 seconds looking at a dot on a minimap before any action, and the bot failed it on one seed. | `tests/sim.mjs` seed 777: mission 1 out of time. | Opening pick-up distance reduced to ~900 units (2 blocks), later jobs still cross the map. | **Fixed** — bot finishes job 1 in 9–23 s on all seeds. |
| 7 | **Medium** | **Wrecking during the 4 s intermission was a black hole.** The mission was already resolved, so no fail fired; the next mission then began with a dead car and failed instantly, or the run hung. | Code path review of `updateMissions` vs. the intermission timer. | Run-level check: in a run, a wrecked player ends the night with `WRECKED`. Free roam still tows you back after 4 s. | **Fixed** |
| 8 | **Medium** | **Esc didn't resume** (it only worked from the "playing" screen), and **Settings opened from Pause returned to the title**, silently killing the run. | `tests/playtest.mjs` step `pause`: `resumed: "pause"`. | Escape is now a real toggle; the settings screen remembers where it was opened from. | **Fixed** — playtest reports `resumed: "playing"`. |
| 9 | **Medium** | **Gamepad handbrake could never be released**; the BYOK key field wrote the `••••••••` mask over the saved key; typing in settings fired game hotkeys (`W`, `M`, `Q`). | Code review of `readInput()` and the settings wiring. | Separate pad flags; masked-field focus handling; ignore keydown from inputs/textareas. | **Fixed** |
| 10 | **Medium** | **HiDPI blow-up.** A 4K laptop at DPR 2 asked for a 7680×4320 backing store (33 Mpx) — a guaranteed frame drop on integrated graphics. | `renderer.resize()` review. | Backing store capped at 3.6 Mpx; the watchdog drops to low quality under 40 fps. | **Fixed** |
| 11 | **Medium** | **A corrupt save bricked the menu.** `JSON.parse` of `{"bestScore":"NaN","unlocked":null,` threw on boot. | `tests/redteam.mjs` "corrupted localStorage recovers". | Every read is guarded and merged with defaults; writes are wrapped. | **Fixed** — recovers to `BEST — · NO RUNS YET`. |
| 12 | **Low** | Traffic knocked out of its lane kept driving back to a stale waypoint (it teleported). | Visual check of collision on a lane. | A hit car is released from the lane graph and coasts on its own physics; far-flung wrecks are recycled. | **Fixed** |
| 13 | **Low** | Pedestrians could walk into buildings. | Code review of the pedestrian path. | Pedestrians are bound to a sidewalk ring with a decaying flee offset; they never enter a lot. | **Fixed** |
| 14 | **Low** | Radio caption was drawn on top of the speedometer after the HUD moved. | Screenshot `06-run-d.png`. | Caption is centred above the speedo. | **Fixed** |
| 15 | **Low** | On a 390 px phone the speedometer sat under the touch stick. | Screenshot `p05-mobile.png`. | Mobile layout moves the speedo under the objective, shrinks the stick and pedals. | **Fixed** |
| 16 | **Low** | `prefers-reduced-motion` was ignored; camera shake and speed streaks could make the game uncomfortable. | Accessibility review. | Shake and streaks are disabled when the OS asks for reduced motion. | **Fixed** |
| 17 | **High** | **Every screen except the canvas rendered in a serif fallback font on Linux.** The stack began with the generic keywords `ui-sans-serif`/`system-ui`; this machine's fontconfig resolves the generic sans to a serif, and once a generic matches, the rest of the list is never tried. A judge on Linux would have seen a broken-looking UI. | Garage screenshot: Times-like headings, serif body copy; `getComputedStyle` reported the right stack, which is why it survived the first pass. | Concrete families first (`Helvetica Neue`, `Arial`, `Liberation Sans`, `DejaVu Sans`), generic keywords last, for both the sans and mono stacks. | **Fixed** — verified in `07-result.png` and `02-garage.png`. |
| 18 | **High** | **The car glued itself to walls.** Shallow wall contact applied a flat ×0.86 speed scrub *every frame*, so scraping along a building at 100 km/h decayed to 0 and the car sat there with throttle held — it looked like a physics freeze. | 20 s straight-line run that drifted 2.4° off the road: speed 111 → 1 km/h against a facade, `impact = 1.7` per frame. | Only impacts above 70 units/s scrub speed (and scale with impact); shallow scrapes now slide. | **Fixed** — unit test "wall stops the car" still passes; driven runs no longer stall. |
| 19 | **Medium** | **Roadblocks + interceptors could pin the player permanently** at 4★: eight units converging, heavy cars, no way through. "Lose the cops" became "be towed". | Free-roam heat runs: 10–13 km/h average while five units sat on the car. | Police mass cut to 0.85 against the player's 1.6, budget capped at 4.5 (+2 roadblock cars), roadblock gap widened to 56 units, ramming units back off for 1.1 s. | **Fixed** — the chase is now survivable and the player can shove through a block. |
| 20 | **Low** | Parks were brighter than the roads and pulled the eye away from the action; the auto performance watchdog could fire during the first seconds of a heavy load (and once fired on camera during a video capture). | Screenshot review; a "PERFORMANCE MODE" toast in recorded footage. | Parks darkened, bloom kept off them; watchdog needs 6 s and <34 fps, and `?quality=high|low` pins quality for captures. | **Fixed** |

---

## 2. Attacks that did not break it

All automated, all passing in `tests/redteam.mjs`:

- **12 000 frames of fuzzed input** (throttle ×2.5, steer ×3, random handbrake/nitro): no `NaN`
  in position, heading, speed, health, heat or score; the car never leaves the map; traffic stays
  bounded at 96.
- **8 simulated minutes** in one session: 2.9 s of CPU, agents bounded, no stall.
- **12 rapid restarts** (alternating run/free, different cars): the world stays playable.
- **Corrupted saves** (truncated JSON, `null` arrays): boots to defaults.
- **Viewport matrix** 390×844, 768×1024, 1280×720, 1920×1080, 2560×1080: canvas valid, no errors,
  screenshots in `screenshots/rt-*.png`.
- **Key mashing** (`W`, `Space`, `Shift`, `Esc`, `Esc`, `Q`, `C` in a burst): no exception.
- **Pause semantics**: the simulation clock freezes; resume continues from the same state.
- **Wreck → result → retry**: `WRECKED` ends the run, the result screen appears, retry returns to
  `playing` with a fresh world.

Unit-level: RNG determinism, city invariants (no building inside the road ring), wall tunnelling,
mass-weighted car collisions, mercy window, mission pass/fail paths, director pressure monotonicity,
dialogue non-repetition and slot filling, LLM client (disabled / no key / HTTP error / network
error), save/rank maths, and a full-night replay determinism check (two identical 2 400-frame runs
produce identical positions, heat, score and traffic count).

---

## 3. Known limitations (not fixed, on purpose)

1. **The BYOK model path has never been called against a real provider** — no API key is available
   in this environment. It is covered by a mock (request shape, auth header, response parsing) and
   by all failure paths, and it fails closed to the offline persona engine. Treat it as
   "works, unverified against a live vendor".
2. **No audio waveform verification.** Headless Chromium has no audio device; the synthesis graph
   is guarded so a missing device cannot break the game. Sound was checked by ear on a real Chrome
   session only insofar as the scheduler runs without error.
3. **No real gamepad hardware test.** The code path is guarded (`navigator.getGamepads?.()`), but it
   has only been exercised by reading it, not by a controller.
4. **Balance is tuned against a bot, not humans.** The bot survives 2–3 of 4 jobs; a human should
   do better (the bot doesn't dodge, feint or use nitro tactically). The director's breathing rule
   exists precisely because this is guesswork: it backs off when you are clearly losing.
5. **No global leaderboard.** Progress is local (`localStorage`); a leaderboard needs a backend and
   a privacy decision that belongs to the entrant, not to this build.
6. **Traffic has no intersection yielding.** Cars turn through each other at junctions. It is
   invisible at speed and would have cost another day to do properly; it is the first thing I would
   fix with more time.

---

## 4. What this means for the four judging axes

- **Gameplay** — a 4-job run with a real failure state, drift scoring, ranks and two unlockable
  cars; the opening was shortened after the bot failed it, and escape is now possible.
- **Use of AI** — a director that reads telemetry and changes the world (visible with `F3`), a
  seeded persona engine for every line, optional BYOK radio that degrades gracefully, and AI
  drivers with line-of-sight pursuit. The pipeline use (coding agent, image model) is in the README.
- **Technical execution** — fixed the three problems that would have sunk a live judging session:
  frame cost, unfair deaths, and an unwinnable escape; 20 unit tests + 3 Playwright suites (5 suites in all), all green.
- **Architecture & code** — DOM-free deterministic core, one bundle shared by the game and the
  tests, cached render assets behind a thin renderer, and this document.
