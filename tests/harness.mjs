/**
 * Shared Chromium harness. The workspace ships a pinned Playwright build.
 */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GAME_URL = 'file://' + path.join(ROOT, 'index.html');

export async function launch() {
  return chromium.launch({
    args: [
      '--no-sandbox',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-gpu',
      '--font-render-hinting=none',
    ],
  });
}

export async function openGame(browser, viewport = { width: 1440, height: 900 }, extra = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: false, ...extra });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__MIRAGE, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  return { context, page, consoleErrors, pageErrors };
}

export function shot(page, name) {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  return page.screenshot({ path: path.join(dir, name) });
}

export function writeReport(name, data) {
  const dir = path.join(ROOT, 'tests', 'artifacts');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start a deterministic run and stop the rAF stepping so tests drive the sim. */
export async function startDeterministic(page, { mode = 'run', seed = 4242, car = 'stallion' } = {}) {
  await page.evaluate(
    ({ mode, seed, car }) => {
      window.__MIRAGE.start(mode, seed, car);
      window.__MIRAGE.pauseLoop(true);
    },
    { mode, seed, car }
  );
  await page.waitForTimeout(120);
}
