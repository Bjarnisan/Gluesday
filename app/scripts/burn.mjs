#!/usr/bin/env node
/**
 * EXPERIMENT exp/burn: film and stills of /burn.html in headless Edge. Needs a Vite dev server of this folder.
 *   node scripts/burn.mjs <base url> <out folder> stills 2.5,5,9.3 [plain]
 *   node scripts/burn.mjs <base url> <out folder> film
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const [base, dir, what, times, plain] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${base}/burn.html?film=1`, { timeout: 180000 });
  await page.waitForFunction(() => window.__ready === true || /Error/.test(document.getElementById('log').textContent), null, { timeout: 180000 });
  if (!(await page.evaluate(() => window.__ready))) throw new Error('page failed');
  const t0 = Date.now();
  if (what === 'film') {
    writeFileSync(`${dir}/burn.webm`, Buffer.from(await page.evaluate(() => window.__film()), 'base64'));
  } else {
    const list = times.split(',').map(Number);
    const shots = await page.evaluate(([l, p]) => window.__stills(l, p), [list, plain === 'plain']);
    shots.forEach((u, i) => writeFileSync(`${dir}/still-${plain === 'plain' ? 'card-' : ''}${list[i]}.png`, Buffer.from(u.split(',')[1], 'base64')));
  }
  console.log(`done in ${Date.now() - t0} ms`);
} finally {
  await browser.close();
}
