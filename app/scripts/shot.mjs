#!/usr/bin/env node
/**
 * Screenshot a harness scene (or any app URL) with headless Microsoft Edge (no browser download needed).
 *
 *   node scripts/shot.mjs "scene=smoke&scale=0.4" out.png
 *   node scripts/shot.mjs --url "http://localhost:5173/?demo=1" out.png --width 1600 --height 1000
 *
 * Requires the Vite dev server running on http://localhost:5173 (npm run dev).
 * Prints page console errors. Exit code 1 if the scene reported an error.
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0) {
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  }
  return def;
};
const url0 = opt('url', null);
const width = parseInt(opt('width', '1600'), 10);
const height = parseInt(opt('height', '1200'), 10);
const timeout = parseInt(opt('timeout', '180000'), 10);
const base = opt('base', 'http://localhost:5173');
const fullPage = opt('full', '1') === '1';
const waitMs = parseInt(opt('wait', '3000'), 10);
// Positionals: "<query> <out>" for harness scenes, or "<out>" with --url (a dummy query before
// the output path is still accepted for older scripts: --url <u> x out.png).
const pos = args.filter((a) => !a.startsWith('--'));
const query = url0 ? null : pos[0];
const out = (url0 ? pos[pos.length - 1] : pos[1]) ?? 'shot.png';
const url = url0 ?? `${base}/harness.html?${query ?? ''}`;

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => {
    console.log(`[pageerror] ${e.message}`);
  });
  await page.goto(url, { waitUntil: 'load', timeout });
  if (!url0 || url.includes('harness.html')) {
    await page.waitForFunction(() => window.__harnessDone === true, null, { timeout });
    const err = await page.evaluate(() => window.__harnessError);
    if (err) {
      console.log('SCENE ERROR:\n' + err);
      failed = true;
    }
  } else {
    await page.waitForTimeout(waitMs);
  }
  await page.screenshot({ path: out, fullPage });
  console.log(`saved ${out}`);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
