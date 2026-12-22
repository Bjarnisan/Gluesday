#!/usr/bin/env node
/**
 * Makes the pictures the quick card shows before a card is drawn: every occasion by a Weekend crafter (the tiles, in
 * English and Norwegian) and small ones by the other levels. Run it again when composeCard changes how cards look:
 *
 *   node tests/quick/tiles.mjs [--base http://localhost:5203] [--themes birthday] [--levels weekend]
 *
 * Every /api call is answered here; nothing reaches a projects folder.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const BASE = flag('base', 'http://localhost:5203');
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../src/quick/tiles');
const LEVELS = flag('levels', 'daycare,kindergarten,weekend,master,god').split(',');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
let bytes = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(180000);
  await page.routeWebSocket(/localhost:[0-9]+/, () => {});
  await page.route(/\/api\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"tiles: no backend"}' }));
  await page.goto(`${BASE}/?view=full`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__projectIO?.engine);
  await page.evaluate(() => window.__projectIO.engine.whenWarm());
  const themes = flag('themes') ? flag('themes').split(',') : await page.evaluate(async () => (await import('/src/quick/themes.ts')).QUICK_THEMES.map((t) => t.occasion.id));
  for (const theme of themes) for (const skill of LEVELS) for (const lang of skill === 'weekend' ? ['en', 'nb'] : ['en']) {
    const url = await page.evaluate(async ({ theme, skill, lang, width }) => {
      const E = window.__projectIO.engine;
      const { composeCard } = await import('/src/quick/composeCard.ts');
      const { ensureNote } = await import('/src/quick/note.ts');
      const project = composeCard({ theme, skill, lang });
      await ensureNote(project);
      E.setProject(project);
      await E.whenIdle();
      // drawn larger, then made small: finer than a small drawing
      const bmp = await createImageBitmap(await E.exportPng(0.6));
      const height = Math.round((width * bmp.height) / bmp.width);
      const small = await createImageBitmap(bmp, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
      const c = new OffscreenCanvas(width, height);
      c.getContext('2d').drawImage(small, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.84 });
      return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
    }, { theme, skill, lang, width: skill === 'weekend' ? 440 : 200 });
    const data = Buffer.from(url.split(',')[1], 'base64');
    bytes += data.length;
    writeFileSync(join(OUT, `${theme}-${skill}${lang === 'nb' ? '-nb' : ''}.webp`), data);
  }
} finally {
  await browser.close();
}
console.log(`${Math.round(bytes / 1024)} kB in ${OUT}`);
