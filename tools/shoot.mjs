/**
 * Produces the curated screenshot set used by the README, the deck and the
 * submission. Deterministic where it can be: same seeds, same frames.
 *
 *   node tools/shoot.mjs
 */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.join(ROOT, 'index.html');

const browser = await chromium.launch({
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-gpu'],
});

async function shotFile(page, name) {
  await page.screenshot({ path: path.join(OUT, name) });
  console.log('  ·', name);
}

// --- desktop set -----------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__MIRAGE);
  await page.waitForTimeout(1400);

  await shotFile(page, '01-title.png');

  // garage
  await page.click('#btn-garage');
  await page.waitForTimeout(300);
  await shotFile(page, '02-garage.png');
  await page.click('#title .screen, [data-back]').catch(() => {});
  await page.evaluate(() => document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on')));
  await page.evaluate(() => document.getElementById('title').classList.add('on'));

  // job 1: driving, deterministic frames
  await page.evaluate(() => {
    const api = window.__MIRAGE;
    api.start('run', 4242, 'stallion');
    api.pauseLoop(true);
    api.step(160, { throttle: 1, steer: 0.05 });
    api.render();
  });
  await page.waitForTimeout(120);
  await shotFile(page, '03-drive.png');

  // drift
  await page.evaluate(() => {
    const api = window.__MIRAGE;
    api.teleport(1000, 2240, 0);
    api.step(140, { throttle: 1 });
    api.step(26, { throttle: 0.7, steer: 0.9, handbrake: true });
    api.render();
  });
  await page.waitForTimeout(100);
  await shotFile(page, '04-drift.png');

  // chase at 4 stars with the chopper: lane-keeping driver, run until an
  // interceptor is close behind while we are still moving fast
  await page.evaluate(() => {
    const api = window.__MIRAGE;
    api.start('free', 9091, 'stallion');
    api.pauseLoop(true);
    api.teleport(1500, 2240, 0);
    api.setHeat(4);
    let shot = false;
    for (let i = 0; i < 60 * 30; i++) {
      const w = api.world();
      const p = w.player;
      const roadY = Math.round(p.pos.y / 560) * 560;
      const aim = { x: p.pos.x + 300, y: roadY };
      let d = Math.atan2(aim.y - p.pos.y, aim.x - p.pos.x) - p.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      api.step(1, { throttle: 0.95, steer: Math.max(-0.6, Math.min(0.6, d * 2.4)) });
      api.setHeat(Math.max(4, api.snapshot().heat));
      const f = { x: Math.cos(w.player.heading), y: Math.sin(w.player.heading) };
      for (const c of w.cops) {
        if (c.v.wrecked) continue;
        const dx = c.v.pos.x - w.player.pos.x;
        const dy = c.v.pos.y - w.player.pos.y;
        const dist = Math.hypot(dx, dy);
        const behind = dx * f.x + dy * f.y < 0;
        if (w.player.speed > 240 && dist > 120 && dist < 430 && behind) {
          shot = true;
          break;
        }
      }
      if (shot) break;
    }
    api.render();
  });
  await page.waitForTimeout(120);
  await shotFile(page, '05-chase.png');

  // director overlay
  await page.keyboard.press('F3');
  await page.evaluate(() => {
    const api = window.__MIRAGE;
    api.step(20, { throttle: 0.9, steer: 0.05 });
    api.render();
  });
  await page.waitForTimeout(120);
  await shotFile(page, '06-director.png');
  await page.keyboard.press('F3');

  // result screen: finish a real run by teleporting through the jobs
  await page.evaluate(() => {
    const api = window.__MIRAGE;
    api.start('run', 2024, 'bruiser');
    api.pauseLoop(true);
    for (let i = 0; i < 60 * 240; i++) {
      const m = api.world().activeMission;
      if (m && m.target) api.teleport(m.target.x, m.target.y, 0);
      api.step(1, {});
      if (api.snapshot().state !== 'playing') break;
    }
  });
  await page.waitForTimeout(400);
  await shotFile(page, '07-result.png');

  // settings
  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on'));
    document.getElementById('settings').classList.add('on');
  });
  await page.waitForTimeout(200);
  await shotFile(page, '08-settings.png');

  await ctx.close();
}

// --- phone set -------------------------------------------------------------
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__MIRAGE);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT, '09-mobile-title.png') });
  await page.tap('#btn-run');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const api = window.__MIRAGE;
    api.pauseLoop(true);
    api.step(150, { throttle: 1, steer: 0.1 });
    api.render();
  });
  await page.waitForTimeout(150);
  await shotFile(page, '10-mobile-play.png');
  await ctx.close();
}

await browser.close();
console.log('done');
