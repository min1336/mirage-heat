/**
 * Smoke: the page boots, the canvas renders, there are no console or page
 * errors, and a deterministic run steps without throwing.
 */
import { launch, openGame, shot, writeReport, startDeterministic } from './harness.mjs';

const browser = await launch();
const { page, consoleErrors, pageErrors } = await openGame(browser);
const report = { ok: false, consoleErrors, pageErrors };

try {
  const canvas = await page.evaluate(() => {
    const c = document.getElementById('game');
    return { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight };
  });
  report.canvas = canvas;
  await shot(page, '01-title.png');

  await startDeterministic(page);
  const snap0 = await page.evaluate(() => window.__MIRAGE.snapshot());
  report.snapshot0 = snap0;
  await page.evaluate(() => window.__MIRAGE.step(120, { throttle: 1, steer: 0.1 }));
  const snap1 = await page.evaluate(() => window.__MIRAGE.snapshot());
  report.snapshot1 = snap1;
  await page.evaluate(() => window.__MIRAGE.render());
  await page.waitForTimeout(80);
  await shot(page, '02-run.png');

  // a wild press of every key must not throw
  for (const k of ['KeyW', 'Space', 'ShiftLeft', 'Escape', 'Escape', 'KeyQ', 'KeyC']) {
    await page.keyboard.press(k);
    await page.waitForTimeout(30);
  }

  report.ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    canvas.w > 0 &&
    snap0.player.speed === 0 &&
    snap1.player.speed > 40 &&
    snap1.player.x !== snap0.player.x;
} catch (e) {
  report.error = String(e);
} finally {
  writeReport('smoke.json', report);
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
