#!/usr/bin/env node
/**
 * Photo colour: the time of one slider step, before and after the speed-up, in the browser. Needs the DEV server (it imports
 * the sources): `npm run dev` (http://localhost:5173), then
 *
 *   node tests/budget/photoColour.mjs [--base http://localhost:5173] [--rounds 5] [--channel msedge|chrome|chromium] [--exe <browser>] [--check]
 *
 * A step is what build/imageSources.ts adjustedSourceBitmap does for a new value: drawImage of the decoded photo onto an
 * OffscreenCanvas, getImageData, applyAdjust, putImageData, createImageBitmap. "old" is color/__tests__/adjustReference.ts
 * (the code before: the whole colour cube, then every pixel), "new" is color/adjust.ts. A drag = 40 steps of Brightness, +1 each,
 * with Colour +20 and Warmth +10 already set, on glossy photo paper (crpc7), on the sample photos of public/samples. Old and new
 * take turns per photo, so a busy machine slows both alike. Printed: the median and 90th percentile of the steps after the
 * first (and their adjust / canvas parts), and the first step of each drag (a new picture: the new code builds its palette).
 * Every step's bytes are compared between old and new.
 *
 * --check: exit 1 when a byte differs or a new median step is 30 ms or more. Report only otherwise (no golden).
 */
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1];
};
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const ROUNDS = Number(opt('rounds', 5));
const CHANNEL = opt('channel', process.platform === 'win32' ? 'msedge' : 'chromium');
const EXE = opt('exe', null); // a browser binary of its own, when playwright-core's does not match
const LIMIT_MS = 30;

const browser = await chromium.launch(EXE ? { executablePath: EXE } : CHANNEL === 'chromium' ? {} : { channel: CHANNEL });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 300)));
  await page.goto(`${BASE}/harness.html`, { waitUntil: 'load', timeout: 120000 });
  const res = await page.evaluate(async (ROUNDS) => {
    const now = await import('/src/color/adjust.ts');
    const old = await import('/src/color/__tests__/adjustReference.ts');
    const q = (a, f) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))];
    const photos = [];
    for (const f of ['cat-tabby', 'christmas-tree-presents', 'portrait-man-outdoors']) photos.push([f, await createImageBitmap(await (await fetch(`/samples/${f}.jpg`)).blob())]);
    async function step(bmp, apply, a) {
      const t0 = performance.now();
      const cv = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
      const t1 = performance.now();
      apply(img.data, a, 'crpc7');
      const t2 = performance.now();
      ctx.putImageData(img, 0, 0);
      const out = await createImageBitmap(cv);
      const t3 = performance.now();
      out.close();
      return { whole: t3 - t0, adjust: t2 - t1, canvas: t3 - t2 + (t1 - t0), data: img.data };
    }
    const R = {};
    let differ = 0;
    for (let round = 0; round < ROUNDS; round++)
      for (const [name, bmp] of photos) {
        const got = {};
        for (const [impl, apply] of [['old', old.applyAdjustReference], ['new', now.applyAdjust]]) {
          const r = (R[`${name} ${bmp.width}x${bmp.height} ${impl}`] ??= { first: [], whole: [], adjust: [], canvas: [] });
          const hashes = [];
          for (let s = 0; s < 40; s++) {
            const t = await step(bmp, apply, { brightness: 10 + s + round * 41, colour: 20, warmth: 10 });
            // a cheap fingerprint of every step's bytes, compared below
            const u = new Uint32Array(t.data.buffer);
            let h = 0;
            for (let i = 0; i < u.length; i++) h = (Math.imul(h, 31) + u[i]) | 0;
            hashes.push(h);
            if (s === 0) r.first.push(t.whole);
            else {
              r.whole.push(t.whole);
              r.adjust.push(t.adjust);
              r.canvas.push(t.canvas);
            }
          }
          got[impl] = hashes;
        }
        differ += got.old.filter((h, i) => h !== got.new[i]).length;
      }
    const rows = Object.entries(R).map(([k, r]) => ({
      k,
      median: q(r.whole, 0.5),
      line: `step median ${q(r.whole, 0.5).toFixed(1)} ms (p90 ${q(r.whole, 0.9).toFixed(1)}; adjust ${q(r.adjust, 0.5).toFixed(1)}, canvas ${q(r.canvas, 0.5).toFixed(1)}); first step median ${q(r.first, 0.5).toFixed(1)} (max ${Math.max(...r.first).toFixed(1)})`,
    }));
    return { rows, differ, steps: ROUNDS * photos.length * 40 };
  }, ROUNDS);
  for (const r of res.rows) console.log(r.k.padEnd(42), r.line);
  console.log(`bytes: ${res.differ ? `${res.differ} of ${res.steps} steps DIFFER` : `the same in all ${res.steps} steps`}`);
  const slow = res.rows.filter((r) => r.k.endsWith(' new') && r.median >= LIMIT_MS);
  if (argv.includes('--check') && (res.differ || slow.length)) {
    for (const r of slow) console.error(`FAIL ${r.k}: median step ${r.median.toFixed(1)} ms >= ${LIMIT_MS} ms`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
