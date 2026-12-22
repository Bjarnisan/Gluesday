#!/usr/bin/env node
/**
 * Pictures and the film of the sewing experiment (embroidery.html) with headless Edge.
 *   node scripts/embroidery-shots.mjs <outDir> <job>...     (dev server on port 5442)
 * A job is  name=<expression on window.emb>  or  film.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, ...jobs] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('console', (m) => {
    if (m.type() !== 'debug' && !m.text().startsWith('[vite]')) console.log(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto('http://localhost:5442/embroidery.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.emb, null, { timeout: 60000 });
  for (const job of jobs) {
    if (job === 'film') {
      writeFileSync(join(out, 'sewing.webm'), Buffer.from(await page.evaluate(() => window.emb.film()), 'base64'));
    } else if (job === 'speed') {
      console.log('frame ms', await page.evaluate(() => window.emb.speed()));
    } else {
      const eq = job.indexOf('=');
      const url = await page.evaluate(`window.emb.${job.slice(eq + 1)}`);
      writeFileSync(join(out, `${job.slice(0, eq)}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
    console.log('done', job.split('=')[0]);
  }
} finally {
  await browser.close();
}
