/**
 * Records a 1080p gameplay clip for the submission video.
 *
 *   node tools/record-demo-hd.mjs [--seconds 120] [--width 1920] [--height 1080] [--out proof/demo]
 *
 * Uses Playwright's video recorder on a 1920x1080 viewport and drives the game
 * with a road-following bot that runs inside the page, so the footage is real
 * gameplay (missions, police, drifting) rather than a scripted animation.
 * Audio is not captured by the browser recorder; add the in-game soundtrack
 * over it in an editor, or record the screen with OBS for a live mix.
 */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const seconds = Number(argOf('--seconds', 70)) || 70;
const W = Number(argOf('--width', 1920)) || 1920;
const H = Number(argOf('--height', 1080)) || 1080;
const outDir = path.resolve(ROOT, argOf('--out', 'proof/demo'));
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-gpu'],
});
const context = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  recordVideo: { dir: outDir, size: { width: W, height: H } },
});
const page = await context.newPage();
page.on('pageerror', (e) => console.error('pageerror', String(e)));
await page.goto('file://' + path.join(ROOT, 'index.html') + '?quality=high', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__MIRAGE, null, { timeout: 20000 });
await page.waitForTimeout(2500);

// title, then start a run with a real click
await page.click('#btn-run');
await page.waitForTimeout(400);

// install the in-page driver
await page.evaluate(() => {
  const api = window.__MIRAGE;
  const city = api.city();
  const S = city.spacing;
  const grid = city.grid;
  let route = null;
  let key = '';
  let idx = 0;
  let stuck = 0;
  let reverse = 0;
  let reverseSteer = 0;

  const plan = (from, to) => {
    const si = Math.max(0, Math.min(grid, Math.round(from.x / S)));
    const sj = Math.max(0, Math.min(grid, Math.round(from.y / S)));
    const gi = Math.max(0, Math.min(grid, Math.round(to.x / S)));
    const gj = Math.max(0, Math.min(grid, Math.round(to.y / S)));
    const K = (i, j) => i * 100 + j;
    const prev = new Map();
    const q = [{ i: si, j: sj }];
    prev.set(K(si, sj), null);
    let found = false;
    while (q.length) {
      const c = q.shift();
      if (c.i === gi && c.j === gj) {
        found = true;
        break;
      }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = c.i + di;
        const nj = c.j + dj;
        if (ni < 0 || nj < 0 || ni > grid || nj > grid) continue;
        if (prev.has(K(ni, nj))) continue;
        prev.set(K(ni, nj), c);
        q.push({ i: ni, j: nj });
      }
    }
    if (!found) return [to];
    const nodes = [];
    let cur = { i: gi, j: gj };
    while (cur) {
      nodes.push(cur);
      cur = prev.get(K(cur.i, cur.j));
    }
    nodes.reverse();
    const pts = [];
    for (let n = 1; n < nodes.length; n++) {
      const a = nodes[n - 1];
      const b = nodes[n];
      const ax = a.i * S;
      const ay = a.j * S;
      const bx = b.i * S;
      const by = b.j * S;
      const dx = Math.sign(bx - ax);
      const dy = Math.sign(by - ay);
      pts.push({ x: ax - dy * 22 + dx * 40, y: ay + dx * 22 + dy * 40 });
      pts.push({ x: bx - dy * 22 - dx * 40, y: by + dx * 22 - dy * 40 });
    }
    pts.push({ x: to.x, y: to.y });
    return pts;
  };

  api.autopilot((dt) => {
    const w = api.world();
    const p = w.player;
    const m = w.activeMission;
    const target = m && m.target ? m.target : null;
    if (!target) return { throttle: 0, steer: 0, handbrake: false, boost: false };
    const k = Math.round(target.x) + ',' + Math.round(target.y);
    if (k !== key) {
      key = k;
      route = plan(p.pos, target);
      idx = 0;
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < route.length; i++) {
        const d = Math.hypot(route[i].x - p.pos.x, route[i].y - p.pos.y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      idx = Math.max(0, best - 1);
    }
    while (idx < route.length - 1 && Math.hypot(route[idx].x - p.pos.x, route[idx].y - p.pos.y) < 70) idx++;
    const wp = route[idx];
    const want = Math.atan2(wp.y - p.pos.y, wp.x - p.pos.x);
    let diff = want - p.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const nxt = route[Math.min(idx + 1, route.length - 1)];
    let diff2 = Math.atan2(nxt.y - p.pos.y, nxt.x - p.pos.x) - p.heading;
    while (diff2 > Math.PI) diff2 -= Math.PI * 2;
    while (diff2 < -Math.PI) diff2 += Math.PI * 2;
    const turn = Math.max(Math.abs(diff), Math.abs(diff2) * 0.7);
    let throttle = 1;
    if (turn > 0.55 && p.speed > 300) throttle = 0.25;
    if (turn > 0.95 && p.speed > 210) throttle = -0.4;
    if (p.speed > 430) throttle = Math.min(throttle, 0.5);
    let steer = Math.max(-1, Math.min(1, diff * 2.2));
    const ahead = w.index.raycast(p.pos, { x: Math.cos(p.heading), y: Math.sin(p.heading) }, 120);
    if (ahead < 120) {
      const l = w.index.raycast(p.pos, { x: Math.cos(p.heading - 0.7), y: Math.sin(p.heading - 0.7) }, 170);
      const r = w.index.raycast(p.pos, { x: Math.cos(p.heading + 0.7), y: Math.sin(p.heading + 0.7) }, 170);
      steer = l > r ? -1 : 1;
      if (ahead < 55) throttle = -0.5;
    }
    if (p.speed < 22) stuck += dt;
    else stuck = 0;
    if (stuck > 1) {
      reverse = 1.2;
      reverseSteer = Math.abs(diff) > 0.6 ? Math.sign(diff) : -steer;
      stuck = 0;
    }
    if (reverse > 0) {
      reverse -= dt;
      return { throttle: -1, steer: reverseSteer, handbrake: false, boost: false };
    }
    const handbrake = Math.abs(diff) > 0.55 && p.speed > 240;
    return { throttle, steer, handbrake, boost: Math.abs(diff) < 0.1 && p.speed > 250 && p.nitro > 0.4 };
  });
});

const started = Date.now();
const marks = [
  { at: 15, run: () => page.evaluate(() => window.__MIRAGE.setHeat(2)) },
  { at: 32, run: () => page.evaluate(() => window.__MIRAGE.setHeat(3)) },
  { at: 45, run: () => page.keyboard.press('F3') },
  { at: 58, run: () => page.keyboard.press('F3') },
  { at: 66, run: () => page.evaluate(() => window.__MIRAGE.setHeat(4)) },
  { at: 92, run: () => page.evaluate(() => window.__MIRAGE.setHeat(2)) },
  { at: 104, run: () => page.evaluate(() => window.__MIRAGE.setHeat(0)) },
];
// keep the heat from decaying during the recorded chase so the footage keeps
// showing interceptors, roadblocks and the chopper
const keepHeat = setInterval(() => {
  page
    .evaluate(() => {
      const t = performance.now();
      if (!window.__MIRAGE) return;
      const w = window.__MIRAGE.world();
      if (!w) return;
      const phase = t / 1000;
      if (w.heat >= 2) window.__MIRAGE.setHeat(Math.max(w.heat, 4));
      return phase;
    })
    .catch(() => {});
}, 4000);
let applied = new Set();
while ((Date.now() - started) / 1000 < seconds) {
  const t = (Date.now() - started) / 1000;
  for (const m of marks) {
    if (t >= m.at && !applied.has(m.at)) {
      applied.add(m.at);
      await m.run().catch(() => {});
    }
  }
  await page.waitForTimeout(250);
}

clearInterval(keepHeat);
const video = page.video();
await context.close();
await browser.close();
const file = await video.path();
const target = path.join(outDir, 'mirage-heat-1080.webm');
fs.copyFileSync(file, target);
const size = (fs.statSync(target).size / 1024 / 1024).toFixed(1);
console.log(JSON.stringify({ ok: true, path: target, seconds, sizeMB: Number(size) }, null, 2));
