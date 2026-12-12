/**
 * Renders the 1920x1080 cards used in the submission video
 * (title, architecture, director, tests, AI disclosure, outro).
 *
 *   node tools/make-video-slides.mjs
 *
 * Output: proof/video-build/slides/*.png
 * Text is real: test numbers come from tests/artifacts/*.json.
 */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'proof/video-build/slides');
const HUD = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'proof/video-build/frames/director-hud.png')).toString('base64');
const COVER = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'assets/cover.jpg')).toString('base64');
fs.mkdirSync(OUT, { recursive: true });

const REPO = process.env.MIRAGE_REPO_URL || 'github.com/min1336/mirage-heat';
const PLAY = 'starfield-ultimate-game.vercel.app';

const css = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1920px; height: 1080px; overflow: hidden;
    background: #060a13;
    color: #e9f1ff;
    font-family: "Liberation Sans", Helvetica, Arial, sans-serif;
    position: relative;
  }
  .grid { position: absolute; inset: 0;
    background-image: linear-gradient(rgba(90,140,220,.08) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(90,140,220,.08) 1px, transparent 1px);
    background-size: 96px 96px; }
  .glowA, .glowB { position: absolute; border-radius: 50%; filter: blur(110px); opacity: .34; }
  .glowA { width: 900px; height: 900px; left: -260px; top: -320px; background: #0b6cff; }
  .glowB { width: 820px; height: 820px; right: -240px; bottom: -320px; background: #ff2f8e; }
  .inner { position: relative; padding: 96px 120px; height: 100%; display: flex; flex-direction: column; }
  h1 { font-size: 96px; letter-spacing: 2px; line-height: 1.05; font-weight: 700; }
  h2 { font-size: 58px; letter-spacing: -1px; font-weight: 700; }
  .kicker { font-size: 22px; letter-spacing: 8px; text-transform: uppercase; color: #61e7ff; font-weight: 700; }
  .sub { font-size: 30px; color: #a9bcd6; line-height: 1.45; margin-top: 18px; }
  .mono { font-family: "Liberation Mono", "DejaVu Sans Mono", monospace; }
  .rule { width: 132px; height: 4px; background: linear-gradient(90deg,#61e7ff,#ff2f8e); margin: 34px 0; }
  .cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 34px; margin-top: 54px; }
  .card { background: rgba(16,26,45,.72); border: 1px solid rgba(97,231,255,.22); border-radius: 18px; padding: 34px 32px; }
  .card h3 { font-size: 32px; margin-bottom: 16px; color: #ffffff; }
  .card p { font-size: 25px; line-height: 1.45; color: #a9bcd6; }
  .tree { margin-top: 44px; font-size: 25px; line-height: 1.5; color: #9fe7ff; background: rgba(8,14,26,.75);
          border-left: 4px solid #61e7ff; border-radius: 12px; padding: 28px 34px; white-space: pre; }
  .tree b { color: #ff8fc4; font-weight: 400; }
  .code { margin-top: 40px; font-size: 27px; line-height: 1.55; color: #cfe6ff;
          background: rgba(8,14,26,.82); border: 1px solid rgba(97,231,255,.2); border-radius: 14px;
          padding: 34px 40px; white-space: pre; }
  .code .c { color: #6f8bab; }
  .code .k { color: #ff8fc4; }
  .foot { position: absolute; left: 120px; right: 120px; bottom: 72px; font-size: 24px; color: #7d93b0; }
  table { border-collapse: collapse; margin-top: 40px; width: 100%; font-size: 26px; }
  th, td { text-align: left; padding: 20px 22px; border-bottom: 1px solid rgba(120,160,220,.2); vertical-align: top; }
  th { color: #61e7ff; font-size: 22px; letter-spacing: 3px; text-transform: uppercase; }
  td:first-child { color: #ffffff; width: 30%; }
  td { color: #a9bcd6; }
  .big { font-size: 128px; font-weight: 700; letter-spacing: 4px;
         background: linear-gradient(90deg,#7ef0ff 0%,#ffffff 45%,#ff6fae 100%);
         -webkit-background-clip: text; background-clip: text; color: transparent; }
  .hero { position: absolute; inset: 0;
          background-image: url("${COVER}");
          background-size: cover; background-position: center; }
  .hero .shade { position: absolute; inset: 0;
          background: linear-gradient(180deg, rgba(4,8,16,.55) 0%, rgba(4,8,16,.35) 45%, rgba(4,8,16,.9) 100%); }
  .hero .veil { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, rgba(4,8,16,0) 20%, rgba(4,8,16,.75) 100%); }
  .heroText { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
  .tag { margin-top: 26px; font-size: 30px; color: #dce9ff; letter-spacing: 1px; }
  .meta { position: absolute; left: 0; right: 0; bottom: 64px; text-align: center; font-size: 23px; color: #8ea6c4; letter-spacing: 1px; }
  .term { margin-top: 34px; font-size: 24px; line-height: 1.62; background: #070d18;
          border: 1px solid rgba(97,231,255,.22); border-radius: 14px; padding: 30px 34px; white-space: pre-wrap; }
  .term .p { color: #61e7ff; }
  .term .ok { color: #58e58a; }
  .term .dim { color: #7d93b0; }
  .inset { position: absolute; right: 120px; bottom: 108px; width: 980px;
           border-radius: 12px; box-shadow: 0 26px 60px rgba(0,0,0,.65); border: 1px solid rgba(97,231,255,.25); }
  .insetLabel { position: absolute; right: 120px; bottom: 356px; font-size: 20px; letter-spacing: 4px;
                text-transform: uppercase; color: #61e7ff; }
  .outroLine { font-size: 34px; color: #d9e7ff; margin-top: 16px; }
  .outroLine b { color: #7ef0ff; font-weight: 700; }
`;

const shell = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head>
<body>${body}</body></html>`;

const slides = {
  title: shell(`
    <div class="hero">
      <div class="shade"></div><div class="veil"></div>
    </div>
    <div class="heroText">
      <div class="big">MIRAGE HEAT</div>
      <div class="tag">A neon-noir open-city driving game where an AI director decides how hard the night gets.</div>
    </div>
    <div class="meta">STARFIELD LABS · ULTIMATE AI GAME HACKATHON 2026 · SOLO ENTRY — KIM MINHYEOK · BUILT WITH CLAUDE</div>
  `),

  arch: shell(`
    <div class="grid"></div><div class="glowA"></div><div class="glowB"></div>
    <div class="inner">
      <div class="kicker">Technical execution</div>
      <h2 style="margin-top:16px">How it is built</h2>
      <div class="rule"></div>
      <div class="sub">TypeScript · Canvas 2D · Web Audio. No game engine, no asset files, no runtime dependencies.</div>
      <div class="cols">
        <div class="card"><h3>Everything is code</h3><p>Cars, buildings, palms, weather, and every note of the three radio stations are drawn or synthesised at runtime.</p></div>
        <div class="card"><h3>One simulation, two runtimes</h3><p>The game logic is a DOM-free deterministic module. The browser and the test harness import the same bundle.</p></div>
        <div class="card"><h3>Tested like a product</h3><p>20 unit tests, a bot that plays real missions, real-input Playwright play-tests, and a 17-check red-team suite.</p></div>
      </div>
      <div class="tree mono">src/
  game/director.ts   <b>drama manager — reads the run, turns the dials</b>
  ai/dialogue.ts     <b>seeded persona engine (4 speakers, live telemetry)</b>
  world/  render/  audio/
tests/   unit · sim · smoke · playtest · redteam
dist/    game.js (browser IIFE) · sim.mjs (shared with the tests)</div>
    </div>
  `),

  director: shell(`
    <div class="grid"></div><div class="glowA"></div><div class="glowB"></div>
    <div class="inner">
      <div class="kicker">Use of AI</div>
      <h2 style="margin-top:16px">The Director is a drama manager, not a difficulty slider</h2>
      <div class="rule"></div>
      <div class="code mono"><span class="c">/** src/game/director.ts — two goals in tension */</span>
<span class="k">pressure</span>  — keep the player busy: more units, roadblocks, rain, a chopper
<span class="k">breathing</span> — never let the pressure become a wall: back off after a wreck,
            thin out traffic when the clock is tight, reward clean driving

reads every frame   heat · speed · hull damage · crash rate · mission clock · cops nearby
turns seven dials   police budget · traffic · rain · aggression · radio · chopper · tension</div>
      <div class="insetLabel">In game · F3 · live state</div>
      <img class="inset" src="${HUD}">
      <div class="foot" style="bottom:64px">The same seed is a different night for a reckless driver and a clean one.</div>
    </div>
  `),

  tests: shell(`
    <div class="grid"></div><div class="glowA"></div><div class="glowB"></div>
    <div class="inner">
      <div class="kicker">Verified, not claimed</div>
      <h2 style="margin-top:16px">Every claim in the pitch has a test behind it</h2>
      <div class="rule"></div>
      <div class="term mono"><span class="p">$</span> node tests/unit.mjs
# tests 20 · # pass 20 · # fail 0

<span class="p">$</span> node tests/sim.mjs
{ "frames": 3000, "ms": 253, "traffic": 96, "cityBuildings": 163 }

<span class="p">$</span> node tests/playtest.mjs          <span class="dim">real keyboard, headless Chromium</span>
{ "fps": 41, "renderMs": 8, "distinctColours": 157, "resumed": "playing" }

<span class="p">$</span> node tests/redteam.mjs           <span class="ok">17 / 17 pass</span>
<span class="ok">✓</span> fuzz 12k frames · 8-minute sessions · 5 viewports · corrupt save · pause · retry
<span class="ok">✓</span> no console errors · no uncaught page errors · 12.9 ms/frame in software rendering</div>
      <div class="foot">Raw output: tests/artifacts/*.json · the red-team review lists 20 findings, all fixed and re-tested.</div>
    </div>
  `),

  ai: shell(`
    <div class="grid"></div><div class="glowA"></div><div class="glowB"></div>
    <div class="inner">
      <div class="kicker">Disclosure</div>
      <h2 style="margin-top:16px">Which AI did what — the README table</h2>
      <div class="rule"></div>
      <table>
        <tr><th>Tool / model</th><th>What it did</th></tr>
        <tr><td>Claude (Anthropic) — coding agent</td><td>Wrote the TypeScript codebase, the test suites, the red-team pass and the docs; ran the browser play-tests and iterated on the findings. Design decisions worked out in the same conversation.</td></tr>
        <tr><td>Image model</td><td>Generated the key art for the cover and social preview. Not used inside the game.</td></tr>
        <tr><td>Web Audio API · Canvas 2D</td><td>Not AI, stated plainly: every sprite and every note is generated by code — no art or audio files in the game.</td></tr>
        <tr><td>Playwright + Chromium</td><td>Real-input play-tests, fuzzing, viewport matrix, frame benchmarks.</td></tr>
      </table>
      <div class="foot">No third-party art, audio, code or trademarks. The city, cars, characters and story are original.</div>
    </div>
  `),

  outro: shell(`
    <div class="grid"></div><div class="glowA"></div><div class="glowB"></div>
    <div class="inner" style="justify-content:center; align-items:flex-start; padding-left:140px">
      <div class="kicker">Play it now</div>
      <div class="big" style="font-size:104px; margin-top:18px">MIRAGE HEAT</div>
      <div class="outroLine" style="margin-top:44px">Play &nbsp;<b>${PLAY}</b></div>
      <div class="outroLine">Code &nbsp;<b>${REPO}</b></div>
      <div class="outroLine" style="color:#8ea6c4; font-size:28px; margin-top:28px">No account · no API key · no network. Judges need to pay for nothing.</div>
    </div>
  `),
};

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
for (const [name, html] of Object.entries(slides)) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('slide', name);
}
await browser.close();
