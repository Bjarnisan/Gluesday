// EXPERIMENT (time machine): node scripts/timemachine.mjs <outDir> still:fridge:50 lives film:fridge
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [out, ...jobs] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on('console', (m) => console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto('http://localhost:5213/timemachine.html?script', { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.tm || window.tmError, null, { timeout: 300000 });
  const err = await page.evaluate(() => window.tmError);
  if (err) throw new Error(err);
  for (const job of jobs) {
    const [kind, story, year] = job.split(':');
    const t0 = Date.now();
    let data, name;
    if (kind === 'still') [data, name] = [await page.evaluate(([s, y]) => window.tm.still(s, y), [story, +year]), `${story}-${year}.png`];
    else if (kind === 'lives') [data, name] = [await page.evaluate(() => window.tm.lives(['fridge', 'shoebox', 'wallet'], 50)), 'three-lives.jpg'];
    else [data, name] = [await page.evaluate((s) => window.tm.film(s), story), `${story}-50-years.webm`];
    writeFileSync(join(out, name), Buffer.from(data, 'base64'));
    console.log(`saved ${join(out, name)} in ${Date.now() - t0} ms`);
  }
} finally {
  await browser.close();
}
