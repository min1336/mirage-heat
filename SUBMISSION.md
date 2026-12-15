# MIRAGE HEAT — submission pack

Everything the Starfield Labs submission form asks for, in the order the form asks for it.
Paste-ready; the values here are the ones in the submitted entry.

**Event:** Starfield Labs — Ultimate AI Game Hackathon (inspired by GTA VI)
**Event page:** https://starfieldlabs.ai/ai-hackathons/ultimate-ai-game-hackathon
**Deadline:** 31 Jan 2027, 23:59 CET = **1 Feb 2027, 07:59 KST** (editable until then)
**Prize:** PS5 Pro + GTA VI for every member of the winning crew (1–6 people)
**Scored by judges 1–5 on:** Gameplay · Use of AI · Technical execution · Architecture and code
**Instant game over:** an unplayable game, or any character/art/map/music/code from GTA or another
game the entrant does not own. This entry uses none.

---

## 1. What the entry contains

| Requirement (event page) | Status | Where |
|---|---|---|
| A playable build, free for judges, nothing to pay | **Live** | https://starfield-ultimate-game.vercel.app (Vercel, static) |
| Runs with no account, no API key, no network | **Yes** | `index.html` + `dist/game.js` (verified offline from `file://`) |
| One public GitHub repository, README explains how to run it | **Public** | https://github.com/min1336/mirage-heat |
| README listing the tools and models used and what each one did | **Yes** | `README.md` § How AI is used |
| Video up to 5 minutes: trailer or real gameplay + build walkthrough | **Ready** | `proof/demo/mirage-heat-submission.mp4` — 3:08, 1920×1080, 106.7 MB, AAC stereo |
| PDF presentation | **Ready** | `MIRAGE-HEAT-deck.pdf` (8 slides, 16:9) |
| Cover image (optional, 16:9) | **Ready** | `assets/cover.png` (1600×900) |
| Original characters, art, maps, music, code | **Yes** | Art drawn by code, audio synthesised at runtime, names and city original — `README.md` § Assets and licences |

---

## 2. Form fields

> The form asks for: team name, project name, project description, PDF presentation, demo video
> (YouTube link **or** upload), playable build link, and the public GitHub repository. Field limits
> come from the shared hackathon rules page (`starfieldlabs.ai/hackathon-rules`, checked 2026-12-15).
> A file upload is used for the video: it keeps the entry self-contained and survives a link going
> private.

| Field | Limit | Our value |
|---|---|---|
| Project title | ≤ 80 characters | MIRAGE HEAT |
| Short description | ≤ 280 characters | §2 "Short description" below (249 characters — verified) |
| Long description | ≥ 100 words | §2 "Long description" below |
| Side quests and technologies | list | **Side quests (the event has no tracks — it lists four side quests):** World design (procedural city, lane graph, weather), Game mechanics (missions, heat, drift scoring), Controls (bicycle handling, gamepad and touch), Characters (four-speaker persona engine). **Technologies:** Claude (Anthropic) coding agent, an image model and a music model in the build environment, TypeScript, Canvas 2D, Web Audio, Playwright + Chromium, Vercel. |
| Video | MP4/WebM upload ≤ 300 MB (or a YouTube link) | `proof/demo/mirage-heat-submission.mp4` — 106.7 MB |
| Slides | PDF ≤ 50 MB | `MIRAGE-HEAT-deck.pdf` — 6.3 MB |
| Code | one public GitHub repo | https://github.com/min1336/mirage-heat |
| Live demo | working URL + platform | https://starfield-ultimate-game.vercel.app (Vercel) |
| Cover image | optional, 16:9 | `assets/cover.png` (1600×900) |

**Team name** (1 person)
> MIRAGE DIVISION (solo — Kim Minhyeok)

**Project name**
> MIRAGE HEAT

**One-line pitch**
> A neon-noir open-city driving game where an AI director reads how you drive and decides how hard
> the night gets — four jobs, one car, no second takes.

**Short description (form limit 280 characters; this is 249)**
> A neon-noir browser driving game: four jobs in one night, one car, no second takes. An AI director
> reads your speed, crashes and the clock every frame and turns seven dials to keep the night tense
> but never unfair. No account, no key, plays offline.

**Long description (form asks for at least 100 words — this is 102)**
> MIRAGE HEAT is a browser driving game set in a rain-slick neon city. You take four jobs in one
> night: a pick-up, a courier run with a hot package, a chase you have to survive, and a three-drop
> finale. Drift, near-miss and nitro feed a multiplier; the police hunt you with line-of-sight
> pursuit, roadblocks and a helicopter. Behind it all, an AI director watches your speed, crashes,
> damage and mission clock every frame and turns seven dials — police pressure, traffic, weather,
> aggression, radio — to keep the night tense but never unfair. Fully playable offline, with no
> account and no key.

**Long description (for the repository / presentation)**
> **The idea.** GTA's best moments are not missions, they are the two minutes after a mission goes
> wrong: a car you did not choose, a city that suddenly cares, and a radio DJ who will not shut up
> about it. MIRAGE HEAT is built around that feeling and around a single question: what if the game
> watched you the way a good game master does?
>
> **The game.** A procedural neon city of ten by ten blocks, with four-lane avenues, alleys, parks,
> a waterfront and a working lane graph of traffic. A hand-tuned arcade handling model (bicycle
> steering, lateral grip, handbrake slip, nitro) that rewards committing to a corner and punishes
> braking too late. Four mission types that escalate: reach, courier, survive, three-drop finale.
> Heat from 0 to 5 stars brings interceptors, roadblocks and a chopper; get out of sight and they
> drive to where they last saw you, which is how you escape.
>
> **The AI.** Three systems, all playable with no key:
> (1) **The Director**, a drama manager with two competing goals — pressure and breathing — that
> reads live telemetry and turns dials, so the same city is a different night for a reckless driver
> and a clean one. Press F3 to watch its state.
> (2) **The persona engine**, a seeded generative dialogue system with four speakers, a mood that
> moves with your driving, memory of its last twelve lines, and lines filled from real telemetry
> (street, district, speed, cash, stars).
> (3) **AI drivers**: lane-graph traffic that yields, and police with predictive interception,
> obstacle probes, stuck recovery and line-of-sight pursuit.
> Optionally, a player can plug in their own OpenAI-compatible endpoint and the radio hands the same
> live brief to a model; if the call fails, the local engine answers. The game is identical without
> it, because judges must be able to play for free.
>
> **The build.** TypeScript, Canvas 2D and Web Audio only — no engine, no runtime dependencies, no
> asset files. Every car, building, palm and note is generated by code. A DOM-free deterministic
> simulation is bundled twice (browser IIFE and ES module), and the tests import the same bundle the
> browser runs. 20 unit tests, a bot that plays the game, real-input Playwright play-tests, and a
> red-team suite (fuzzing, viewports, corrupt saves, long sessions) all pass. 12.9 ms/frame in
> software rendering.

**Playable build URL**
> https://starfield-ultimate-game.vercel.app

**GitHub repository**
> https://github.com/min1336/mirage-heat

**Demo video**
> `proof/demo/mirage-heat-submission.mp4` — 3:08, 1920×1080, 106.7 MB. Real gameplay (four jobs,
> heat 0→4★, police, the F3 director overlay) plus a build walkthrough (architecture, the director,
> test output, the AI-tools table). Soundtrack generated for the video; the game's own audio is
> synthesised at runtime.

**PDF presentation**
> `MIRAGE-HEAT-deck.pdf` — 8 slides: cover, idea, game, AI, engineering, scorecard, architecture,
> AI-disclosure table.

---

## 3. Judging-criteria notes (what to press in the demo)

| Axis | What to show |
|---|---|
| **Gameplay** | Start a NIGHT RUN, take job 1 in under 30 s, drift the next intersection, get to 3★ and escape by breaking line of sight. Then crash on purpose and show the director easing off (F3). |
| **Use of AI** | F3 overlay while driving; the radio reacting to a crash you just caused; the same seed giving a calmer night when you drive badly. Then Settings → BYOK (optional) and the fallback line when the key is wrong. |
| **Technical execution** | 60 fps with 96 traffic cars, 200+ pedestrians and 160 buildings; Playwright play-test output; the pause/retry path; the phone view. |
| **Architecture and code** | `src/` layout, the DOM-free sim, `dist/sim.mjs` shared by tests, `tests/redteam.mjs`, `REVIEW-redteam.md`. |

---

## 4. AI tools disclosure (copy of the README table)

| Tool / model | Role |
|---|---|
| Claude (Anthropic), coding agent | Wrote the TypeScript code, tests and docs; ran browser play-tests; iterated on the red-team findings. |
| Image model (`images` command in the build environment) | Generated `assets/cover.png` / `assets/og.png` key art. Not used in-game. |
| Music model (build environment) | Soundtrack of the submission video only. Not in the game — every in-game note is synthesised by code. |
| Web Audio API (not AI) | All music and sound effects are synthesised at runtime. |
| Canvas 2D (not AI) | All in-game art is drawn by code. |
| Playwright + Chromium | Real-input play-tests, fuzzing, viewport matrix, frame benchmarks. |

No third-party art, audio, code or trademarks are included. The city, cars, characters and story are
original; nothing refers to GTA, Rockstar or a real brand.

---

## 5. Originality statement (paste into the form if asked)

> MIRAGE HEAT was built for this event. All code, art, audio, names and text are original. Art is
> drawn procedurally with the Canvas 2D API; music and sound are synthesised with the Web Audio API;
> the key art was generated with an AI image model for the submission cover only. No assets, code or
> trademarks from GTA, Rockstar Games or any other game are used.
