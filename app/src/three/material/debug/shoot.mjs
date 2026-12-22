#!/usr/bin/env node
/**
 * node src/three/material/debug/shoot.mjs <outDir> <referencesDir> [shot ...]     (dev server on --port 5189)
 * One headless Edge run, one page, several pictures.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join, normalize } from 'node:path';

const [outDir, refDir, ...names] = process.argv.slice(2);
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log(`[${m.type()}] ${m.text().slice(0, 1500)}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.route('**/ref/**', (r) => r.fulfill({ path: join(refDir, normalize(decodeURIComponent(new URL(r.request().url()).pathname.slice(5)))) }));
  // (real-* shots draw whole cards with the app's own Engine, on their own page: do not mix them with the others)
  await page.goto(`http://localhost:5189/materialdebug.html${names[0]?.startsWith('real-') ? '?real=1' : ''}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__shots, null, { timeout: 120000 });
  for (const n of names.length ? names : await page.evaluate(() => Object.keys(window.__shots))) {
    const t = Date.now();
    const res = await page.evaluate((k) => window.__shots[k](), n);
    const url = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
    writeFileSync(join(outDir, `${n}.png`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(n, `${Date.now() - t} ms`);
    if (res) for (const [k, v] of Object.entries(res)) console.log(' ', k, JSON.stringify(v));
  }
} finally {
  await browser.close();
}
