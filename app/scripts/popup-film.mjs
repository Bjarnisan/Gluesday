/**
 * EXPERIMENT (pop-up): records from a running dev server with headless Edge.
 *   node scripts/popup-film.mjs <outDir> <port> <query> [name]     e.g. "film=1", "t=5,10.8&w=640", "print=1"
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [dir, port = '5231', query = 'film=1', name = 'still'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`http://localhost:${port}/popup.html?${query}`, { timeout: 180000 });
  await page.waitForFunction(() => window.__done === true, null, { timeout: 1500000 });
  console.log(await page.evaluate(() => window.__info));
  const r = await page.evaluate(() => ({ film: window.__film, stills: window.__stills }));
  if (r.film) writeFileSync(join(dir, 'popup.webm'), Buffer.from(r.film, 'base64'));
  (r.stills ?? []).forEach((s, i) => writeFileSync(join(dir, `${name}-${i}.png`), Buffer.from(s.split(',')[1], 'base64')));
} finally {
  await browser.close();
}
