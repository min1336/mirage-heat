# MIRAGE HEAT

**A neon-noir open-city driving game with an AI director. One night, four jobs, no second takes.**

Built for the **Starfield Labs — Ultimate AI Game Hackathon** (theme: *inspired by GTA VI*).
Playable in any modern browser, on desktop or phone, **fully offline, with no account and no API key**.

- **Play:** https://starfield-ultimate-game.vercel.app
- **Submission video (3:08, 1920×1080, with soundtrack):** `proof/demo/mirage-heat-submission.mp4`
  — 106 MB, so it is uploaded with the submission form rather than committed here. The scripts that
  record and assemble it are in `tools/` (`record-demo-hd.mjs`, `make-video-slides.mjs`, `make-video.sh`).
- **Submission deck:** `MIRAGE-HEAT-deck.pdf`
- **Repo:** this repository — https://github.com/min1336/mirage-heat (public, MIT)
- **Engine:** TypeScript + Canvas 2D + Web Audio. No game engine, no runtime dependencies, no asset files.

![MIRAGE HEAT cover](assets/cover.png)

---

## Judges: the 60-second path

You can score this build without reading the rest of the file.

1. **Open it.** https://starfield-ultimate-game.vercel.app — a static page, about a second to load,
   no account, no API key, no network calls. `index.html` in this repo runs from `file://` too.
2. **Press `START NIGHT RUN`.** Job one is a pick-up at least 900 units out with a 46-second clock;
   the road-following bot finishes it in 16–23 s on the three tested seeds, so there is real driving,
   and real drifting, from the first corner.
3. **Crash into a wall on purpose, then press `F3`.** Watch the director's pressure dial fall and the
   radio stop pushing. That dial, and the fact that it reacts to how you are actually driving, is the
   whole idea of the game.
4. **Get to 3★ and then break line of sight** (turn a corner, leave the avenue). The units drive to
   where they last saw you and heat cools after 7 s unseen — the escape is real, not scripted.
5. **Check the cost of it.** `Esc` pauses, `M` mutes, `?quality=low` pins the cheap renderer. Frame
   cost is ~12.9 ms in headless software rendering (no GPU), ~8.8 ms with bloom off.

### Where each judging axis lives

| Axis | Open this |
|---|---|
| **Gameplay** | A 4-job night with a real fail state, D→S ranks, three cars (two unlockable, the Wraith X needs an A or S), runs of 4–7 minutes. `tests/bot.mjs` is a road-following bot that plays it; `tests/sim.mjs` runs it across seeds. |
| **Use of AI** | `src/game/director.ts` — a drama manager with two competing goals turning seven dials every frame; `src/ai/dialogue.ts` — a seeded persona engine with four speakers, live telemetry slots and a twelve-line memory; `src/ai/llm.ts` — optional BYOK radio that fails closed; `src/game/police.ts` + `src/world/traffic.ts` — AI drivers with predictive pursuit and line-of-sight escape. In game: press `F3`. |
| **Technical execution** | `tests/unit.mjs` (20), `tests/smoke.mjs`, `tests/playtest.mjs` (real keyboard/touch), `tests/redteam.mjs` (fuzzing, viewports, corrupt saves, restarts), `tests/sim.mjs` (bot + determinism + frame budget). `REVIEW-redteam.md` lists the 20 defects those suites found and the fix for each. |
| **Architecture and code** | `src/` — a DOM-free deterministic simulation (`core/`, `world/`, `game/`, `ai/`) behind a thin shell (`main.ts`, `render/`, `audio/`). `dist/sim.mjs` is the same module the tests import, so what is tested is what ships. |

### Verify the claims yourself

```bash
npm test                                  # 20 unit tests + the bot / determinism / frame-budget suite
node tests/sim.mjs                        # the same sim suite on its own, verbose JSON
npx playwright install chromium           # once
node tests/smoke.mjs && node tests/playtest.mjs && node tests/redteam.mjs
```

Everything in this README, the deck and the video comes from those runs and from the artifacts in
`tests/artifacts/`. Nothing is estimated.

---

## Play

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Drive | `W` `A` `S` `D` / arrows | left stick + triggers | left stick |
| Handbrake (drift) | `Space` | A | DRIFT |
| Nitro | `Shift` | X | NITRO |
| Radio station | `Q` / `E` | — | — |
| Camera rotate / north-up | `C` | — | — |
| Pause | `Esc` | — | — |
| Mute | `M` | — | — |
| AI director telemetry | `F3` | — | — |

**The loop.** Take four jobs across one night: a pick-up, a courier run with the package in the
boot, a 50-second chase you have to survive, and a three-drop finale. Each job pays cash and
raises your score; drifts and near-misses build a multiplier. If the clock runs out or the car
dies, the night is over — your rank (D→S) and the cars you unlocked are kept.

**Why "one more run":** runs are 4–7 minutes, ranks are visible, and the AI director changes the
pressure every night. Two cars unlock through play; the third — the Wraith X — only comes from an
A or S rank.

---

## How AI is used

The rule of the hackathon is to say, in the README, which tools and models were used and what each
one did. Here is the whole list.

### In the build pipeline

| Tool / model | What it did |
|---|---|
| **Claude (Anthropic)** — coding agent | Wrote the TypeScript codebase (simulation, renderer, audio, UI), the test suites, the red-team pass and this documentation; ran the browser play-tests and iterated on the findings. Design decisions (city layout, handling numbers, director model) were worked out with the same agent in conversation. |
| **Image model via the build environment's `images` command** | Generated `assets/cover.png`, the key art used for the submission cover and social preview. It is *not* used inside the game. |
| **Web Audio API** | Not an AI tool, but worth stating plainly: every note of the three radio stations and every sound effect is synthesised at runtime by code. There is no sampled or generated audio file in the game. |
| **Canvas 2D** | Every pixel in the game is drawn by code — cars, buildings, palms, weather, UI art. No sprite sheets, no third-party art. |
| **Playwright + Chromium** | Headless real-input play-tests, viewport matrix, fuzzing, frame-cost benchmarks. Also drives the scripts that record the gameplay footage and render the video cards (`tools/record-demo-hd.mjs`, `tools/make-video-slides.mjs`). |
| **Music model (the build environment's `music` command)** | Generated the instrumental soundtrack of the submission video only (`proof/video-build/score.mp3`). It is not in the game — the game's own radio stations are synthesised at runtime. |

### Inside the game (what ships to the player)

**1. The Director — a drama manager, not a difficulty slider.**
`src/game/director.ts` reads live telemetry (wanted level, speed, drift, hull damage, crash rate
over the last minute, mission clock, how well the player is doing) and outputs seven dials every
frame: police budget, traffic density, rain, cop aggression, radio timing, helicopter, and the
pressure/tension pair that drives the rest. Its two goals fight each other:

- **pressure** — keep the night busy (more units, roadblocks, weather, a chopper at 4★);
- **breathing** — never turn the pressure into a wall. Crash five times in a minute, or run the
  tank dry at 30 %, and it backs off; drive clean and it leans in.

The result is a sawtooth of tension instead of a linear ramp, and a reason for two runs to feel
different even with the same seed. Press `F3` in game to watch its state.

**2. A local persona engine for every line of dialogue.**
`src/ai/dialogue.ts` is a seeded generative system: four personas (a dry fixer, a hype radio DJ,
a police dispatcher, and callers), each with setups, observations filled from live telemetry
(street name, district, speed, cash, wanted level, mission), and optional kickers. It carries a
mood that moves with what you just did, remembers its last twelve lines so it does not repeat
itself, and produces thousands of distinct combinations from a few hundred fragments. It runs in
the browser, offline, deterministically.

**3. Bring-your-own-model radio (optional).**
`src/ai/llm.ts` can hand the same live context — the compact `kind=… street=… wanted_stars=…`
brief — to any OpenAI-compatible endpoint the player configures in Settings. The key stays in
their browser and is sent only to the endpoint they typed. If the call fails, times out, or no key
is set, the local persona engine answers instead. **The game is identical without it**, which
matters: judges must be able to play for free, and the AI must never be a paywall or a live cost.

**4. AI driving.** Traffic plans on the road graph, yields to whatever is in front of it and to the
player; police use pure-pursuit interception with predictive lead, a three-ray obstacle probe,
stuck detection, back-off after contact, and **line-of-sight pursuit** — a unit that loses sight
drives to your last known position, which is how you actually escape.

---

## Architecture

```
src/
├── main.ts                 app shell, input, screens, HUD, loop, test API
├── sim.ts                  public surface of the simulation (used by tests)
├── types.ts                shared types, no DOM
├── core/
│   ├── rng.ts              seeded mulberry32 + weighted picks (every random call)
│   └── math.ts             vectors, angle wrapping, AABB/circle/segment tests
├── world/
│   ├── city.ts             procedural grid city, blocks, districts, street names
│   ├── collision.ts        uniform-grid static index, circle resolve, raycast
│   └── traffic.ts          lane-graph traffic with filleted corners, pedestrians
├── game/
│   ├── vehicle.ts          arcade bicycle model, damage, drift, nitro, car-vs-car
│   ├── police.ts           pursuit AI, roadblocks, PITs, line of sight
│   ├── missions.ts         4 mission types, state machine, run plan
│   ├── director.ts         the AI drama manager
│   ├── world.ts            the simulation orchestrator
│   └── progress.ts         local save, ranks
├── ai/
│   ├── dialogue.ts         persona engine (offline, seeded)
│   └── llm.ts              optional BYOK OpenAI-compatible client
├── render/
│   ├── renderer.ts         camera, world drawing, bloom, weather, HUD overlays
│   ├── sprites.ts          procedural cars, buildings, palms, lamps, lights
│   └── minimap.ts          cached city layer + live blips
└── audio/
    └── audio.ts            generative radio stations, engine, skid, siren, SFX, TTS
```

**The rule that keeps it honest:** `src/game`, `src/world`, `src/ai` and `src/core` are DOM-free
and deterministic for a given seed and input stream. `dist/sim.mjs` is built from `src/sim.ts`, and
the unit tests import *that same bundle* — so the code under test is the code in the browser.
Rendering, audio and input live behind a small API (`World.snapshot()`, `World.drainEvents()`).

**Determinism.** One seeded RNG drives the city, traffic, pedestrians, mission targets and
dialogue. The simulation steps at a fixed 1/60 s with an accumulator; tests can pause the
rAF loop and step it exactly.

**Performance.** Cars, lamps, cones and glow are pre-rendered once and blitted; building window
patterns are cached per building; bloom runs at ¼ resolution every other frame; a watchdog drops
to the cheap renderer if a device can't hold 40 fps. Frame cost in headless software rendering at
1440×900: **~12.9 ms** (≈78 fps), ~8.8 ms with bloom off.

---

## Run it

No build step is needed to play — `index.html` loads `dist/game.js`.

```bash
# play locally (any static server; file:// works too)
npm run serve                    # zero-dependency static server on :8080
python3 -m http.server 8080      # or this, then open http://localhost:8080
# ?quality=high|low pins the renderer (handy for recording or for a slow laptop)

# rebuild the bundles (esbuild + tsc) — needs the dev dependencies once
npm install
npm run build

# typecheck
npm run typecheck

# tests (unit + integration; no browser needed)
npm test
```

Browser test suites need Playwright's Chromium; the workspace ships one:

```bash
npx playwright install chromium   # once, then the suites run headless

node tests/smoke.mjs       # boots, renders, drives, no console errors
node tests/playtest.mjs    # real keyboard/touch input, pause, radio, fps
node tests/redteam.mjs     # fuzz, viewports, bad saves, restarts, long sessions
node tests/sim.mjs         # bot-driven missions + determinism + perf
```

---

## Tests and QA

| Suite | What it proves |
|---|---|
| `tests/unit.mjs` (20 tests) | RNG determinism, city invariants (no building on asphalt), vehicle physics, collisions, damage mercy window, missions (pass/fail paths), director behaviour, dialogue variety/determinism, LLM client (mock, failure paths), ranks, world determinism, heat/police lifecycle. |
| `tests/sim.mjs` | A road-following bot completes missions on multiple seeds; same seed + inputs replay identically; 1 000 frames of simulation stay under budget. |
| `tests/smoke.mjs` | The page boots, the canvas is real, the car moves, key mashing doesn't throw. |
| `tests/playtest.mjs` | Real clicks and key presses: 0→225 km/h, steering delta, handbrake yields `drifting`, pause freezes and resumes, radio changes, ≥40 fps, touch controls on a 390 px phone, zero console errors. |
| `tests/redteam.mjs` | 12 000 frames of fuzzed input (no NaN, never leaves the map), 8 simulated minutes, 12 rapid restarts, corrupted localStorage, 5 viewports (360→2560 px), pause semantics, result/retry, no page errors. |

Artifacts land in `tests/artifacts/` (JSON) and `screenshots/`.

## Rebuild the submission video

The footage is real gameplay, captured through Playwright and assembled with ffmpeg:

```bash
npx playwright install chromium
node tools/record-demo-hd.mjs --seconds 120   # 1080p capture, silent
node tools/make-video-slides.mjs               # title / architecture / director / tests / AI cards
bash tools/make-video.sh                       # cut, caption, score -> proof/demo/mirage-heat-submission.mp4
```

The deck (`MIRAGE-HEAT-deck.pdf`) is generated from `tools/deck.html`, so the PDF and the repo cannot
drift apart:

```bash
node tools/make-deck.mjs   # 8 slides, 16:9; fails if an image is missing or a slide overflows
```

---

## Assets and licences

- **Code:** MIT (`LICENSE`).
- **Art:** 100 % procedural — drawn by `src/render/sprites.ts`. `assets/cover.png` is AI-generated
  key art, used only for the submission cover/preview.
- **Audio:** 100 % synthesised at runtime; no third-party samples.
- **Names, cars, city and story:** original. No GTA, Rockstar, or real-brand material is used or
  referenced — the event disqualifies entries that use them.

## Credits

Design, code, tests and docs by **김민혁 (Kim Minhyeok)** with **Claude (Anthropic)** as the coding
agent, for the Starfield Labs Ultimate AI Game Hackathon, 2026.
