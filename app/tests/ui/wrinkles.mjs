#!/usr/bin/env node
/**
 * The wrinkle picture (raytrace/smoothed.ts) is made in a worker, and on the page where no worker can be made: its texels the same to
 * the byte as the page made them before (createImageBitmap, a canvas, smoothedTexels), and the program's own start uses the worker.
 *
 *   node tests/ui/wrinkles.mjs [--base http://localhost:5173]      (the dev server)
 */
import { chromium } from 'playwright-core';

const i = process.argv.indexOf('--base');
const BASE = (i > 0 ? process.argv[i + 1] : 'http://localhost:5173').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
const page = await browser.newPage();
const workers = [];
page.on('worker', (w) => workers.push(w.url()));
await page.goto(`${BASE}/?demo=1`);
await page.waitForFunction(() => window.__store?.getState().project.layers.length > 0, null, { timeout: 120000 });
const r = await page.evaluate(async (origin) => {
  const M = await import(`${origin}/src/raytrace/smoothed.ts`);
  const file = new URL((await import(`${origin}/src/raytrace/smoothed.png?url`)).default, location.href).href;
  // as the page made it before
  const img = await createImageBitmap(await (await fetch(file)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const g = new OffscreenCanvas(1024, 1024).getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const before = M.smoothedTexels(g.getImageData(0, 0, 1024, 1024).data);
  const worker = await M.smoothedInWorker(() => new Worker(new URL('/src/raytrace/smoothed.worker.ts', origin), { type: 'module' }), file);
  const here = await M.loadSmoothed(() => { throw new Error('no worker'); }, file, async (f) => M.decodeSmoothed(new Uint8Array(await (await fetch(f)).arrayBuffer())));
  await M.smoothedReady();
  const live = M.smoothedPicture();
  const same = (a) => a.length === before.length && a.every((v, k) => v === before[k]);
  let sum = 0;
  for (const v of before) sum = (sum * 31 + v) >>> 0;
  return { n: before.length, sum, worker: same(worker), here: same(here), live: same(live), wrinkled: before.some((v, k) => (k & 3) < 2 && v !== 128) };
}, BASE);
await browser.close();
const checks = [
  ['a whole picture, with wrinkles in it', r.n === 1024 * 1024 * 4 && r.wrinkled],
  ['made in a worker: the same to the byte', r.worker],
  ['made here where no worker can be made: the same to the byte', r.here],
  ['the program\'s own picture: the same to the byte', r.live],
  ['the program\'s start made it in the worker', workers.some((u) => u.includes('smoothed.worker'))],
];
for (const [what, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
console.log(`texels ${r.n}, sum ${r.sum}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
