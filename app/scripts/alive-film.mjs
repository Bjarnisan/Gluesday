// EXPERIMENT (the card comes alive). node scripts/alive-film.mjs <outDir> [card] [--stills 0,3,6]  (dev server on $ALIVE_URL)
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const i = args.indexOf('--stills');
const times = i >= 0 ? args.splice(i, 2)[1].split(',').map(Number) : null;
const [out, card = 'christmas'] = args;
const base = process.env.ALIVE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
const save = (name, url) => writeFileSync(`${out}/${name}`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 920 } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${base}/alive.html?card=${card}`, { timeout: 120000 });
  await page.waitForFunction(() => window.__alive || window.__aliveError, null, { timeout: 240000 });
  const err = await page.evaluate(() => window.__aliveError);
  if (err) throw new Error(err);
  console.log((await page.evaluate(() => window.__alive.roles)).join(' '));
  if (times) {
    const shots = await page.evaluate((t) => window.__alive.stills(t), times);
    shots.forEach((s, k) => save(`${card}-t${String(times[k]).replace('.', '_')}.png`, s));
  } else {
    const r = await page.evaluate(() => window.__alive.film());
    save(`${card}.webm`, r.webm);
    save(`${card}-before-after.png`, r.pair);
    console.log(`${r.frames} frames in ${r.ms} ms`);
  }
} finally {
  await browser.close();
}