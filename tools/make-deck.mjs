/**
 * Renders tools/deck.html to MIRAGE-HEAT-deck.pdf (one PDF page per slide, 16:9).
 *
 *   node tools/make-deck.mjs
 *
 * The slides are plain HTML so the deck and the README cannot drift apart: edit the HTML,
 * re-run this, and the PDF is the same content the repo shows.
 */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'tools', 'deck.html');
const OUT = path.join(ROOT, 'MIRAGE-HEAT-deck.pdf');

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage({ viewport: { width: 1123, height: 631 }, deviceScaleFactor: 2 });
await page.goto('file://' + SRC, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);

// sanity: every image the slides reference actually decoded
const broken = await page.evaluate(() =>
  [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
);
if (broken.length) {
  console.error('broken images:', broken);
  await browser.close();
  process.exit(1);
}

// sanity: no slide's content overflows its fixed height
const overflow = await page.evaluate(() => {
  const out = [];
  [...document.querySelectorAll('.slide')].forEach((s, i) => {
    if (s.scrollHeight > s.clientHeight + 2) out.push({ slide: i + 1, kind: 'overflow' });
    const band = s.querySelector('.band');
    const pad = s.querySelector('.pad');
    if (band && pad) {
      const bt = band.getBoundingClientRect().top;
      const last = [...pad.querySelectorAll('p, table, .shot, .cap, .tree, .stat')].pop();
      if (last) {
        const lb = last.getBoundingClientRect().bottom;
        if (lb > bt - 2) out.push({ slide: i + 1, kind: 'collides with band', by: Math.round(lb - bt) });
      }
    }
  });
  return out;
});

const slides = await page.evaluate(() => document.querySelectorAll('.slide').length);
await page.pdf({ path: OUT, preferCSSPageSize: true, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
await browser.close();

const kb = (fs.statSync(OUT).size / 1048576).toFixed(1);
console.log(`slides: ${slides}`);
console.log(overflow.length ? `OVERFLOW: ${JSON.stringify(overflow)}` : 'overflow: none');
console.log(`wrote ${path.relative(ROOT, OUT)} (${kb} MB)`);
