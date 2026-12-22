#!/usr/bin/env node
/**
 * Screenshot the droplet prototype with headless Edge (playwright-core from app/node_modules).
 *   node shot.mjs "bg=brown&mode=new" out.png          (canvas only)
 *   node shot.mjs "bg=blue&bench=1" out.png            (prints the cost measurement)
 * Run from anywhere; the page is opened from this folder as a file.
 */
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../../app/package.json'));
const { chromium } = require('playwright-core');
const [query = '', out = 'droplets.png'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
try {
  const page = await browser.newPage({ viewport: { width: 2800, height: 900 }, deviceScaleFactor: 1 });
  page.on('console', (m) => console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(pathToFileURL(path.join(here, 'index.html')).href + '?' + query);
  await page.waitForFunction(() => window.__done === true, null, { timeout: 120000 });
  await page.locator(process.argv.includes('--page') ? '#wrap' : '#c').screenshot({ path: out });
  console.log('saved ' + out);
} finally {
  await browser.close();
}
