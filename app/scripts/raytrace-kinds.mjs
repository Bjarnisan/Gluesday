#!/usr/bin/env node
/**
 * Traces the card with one of every kind of layer (harness/scenes/everyKind.ts) and checks in the picture that each one shows:
 * its place must differ from the same card without it.
 *   node scripts/raytrace-kinds.mjs [--base http://localhost:5184] [--mode raytrace|three|standard] [--out <folder for the pictures>]
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:5184'), out = arg('out', null), mode = arg('mode', 'raytrace');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
  page.on('pageerror', (e) => { bad++; console.log(`[pageerror] ${e.message}`); });
  await page.goto(`${base}/?demo=1&ids=fixed&renderer=${mode}`, { timeout: 120000 });
  await page.waitForFunction(() => window.__store?.getState().project.layers.length > 5, null, { timeout: 90000 });
  const { rows, png, status } = await page.evaluate(async () => {
    const { KINDS, everyKind } = await import('/src/harness/scenes/everyKind.ts');
    const full = await everyKind();
    const e = window.__engine;
    const shot = async (layers) => {
      window.__store.getState().setProject({ ...structuredClone(full), layers: structuredClone(layers) });
      await new Promise((r) => setTimeout(r, 300));
      await e.whenWarm();
      await e.whenIdle();
      const blob = await e.exportPng(0.5), bmp = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
      c.drawImage(bmp, 0, 0);
      return { blob, w: bmp.width, h: bmp.height, d: c.getImageData(0, 0, bmp.width, bmp.height).data };
    };
    const all = await shot(full.layers), none = await shot([]), alone = await shot(full.layers.filter((l) => l.id !== 'drawing-over'));
    const k = all.w / 120;
    const rows = Object.values(KINDS).flat().map(({ id, box }) => {
      const b = id === 'drawing-over' ? alone : none;
      let n = 0, seen = 0;
      for (let y = Math.round(box[1] * k); y < box[3] * k; y++) for (let x = Math.round(box[0] * k); x < box[2] * k; x++) {
        const i = 4 * (y * all.w + x);
        n++;
        if (Math.max(...[0, 1, 2].map((c) => Math.abs(all.d[i + c] - b.d[i + c]))) > 12) seen++;
      }
      return [id, seen / n];
    });
    const a = new Uint8Array(await all.blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768));
    return { rows, png: btoa(s), status: e.getModeStatus().mode };
  });
  if (status !== mode) { bad++; console.log(`BAD  the mode is ${status}`); }
  for (const [id, share] of rows) {
    const ok = share > 0.01;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} ${id}: shows in ${(share * 100).toFixed(1)} % of its place`);
  }
  if (out) writeFileSync(join(out, `kinds-${mode}.png`), Buffer.from(png, 'base64'));
} finally {
  await browser.close();
}
process.exitCode = bad ? 1 : 0;
