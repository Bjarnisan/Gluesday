#!/usr/bin/env node
/**
 * A photo of the app's card (raytrace/photo), without the dialog: for looking at one change after the other.
 *   node scripts/raytrace-photo.mjs --out <folder> [--angle table] [--w 1000] [--h 1333] [--spp 64] [--name try] [--base http://localhost:5461]
 *        [--set '{"yaw":-20}' (changes the angle)] [--take 0 (as the card is photographed in the program: held by hand; 1, 2… = "Another shot")] [--light '{"high":1,"loss":0.2,"room":0.4,"turn":0}' (photo/light.ts ShotLight)] [--query "demo=1"] [--edit "<js changing p, the project; may await import('/src/...')>"]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', null);
if (!out) throw new Error('--out <folder> is needed');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/502|GL_INVALID_VALUE: glGetProgramiv/.test(m.text())) console.log(`[${m.type()}] ${m.text().slice(0, 600)}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${arg('base', 'http://localhost:5461')}/?${arg('query', 'demo=1')}`);
  await page.waitForFunction(() => window.__engine && window.__engine.getProject(), null, { timeout: 90000 });
  await page.waitForFunction(() => window.__engine.getProject().layers.length > 0, null, { timeout: 30000 }).catch(() => console.log('(an empty card)'));
  await page.evaluate(() => window.__engine.whenIdle());
  for (const angle of arg('angle', 'table').split(',')) {
    const r = await page.evaluate(async ({ angle, w, h, spp, edit, set, take, light }) => {
      const [{ openStudio }, { ANGLES }] = await Promise.all([import('/src/raytrace/photo/session.ts'), import('/src/raytrace/photo/camera.ts')]);
      const p = structuredClone(window.__engine.getProject());
      if (edit) await new (async () => {}).constructor('p', edit)(p);
      const t0 = performance.now();
      window.__studio?.close();
      const s = (window.__studio = await openStudio(p));
      const t1 = performance.now();
      const img = await s.take({ ...ANGLES.find((a) => a.id === angle), ...set }, { width: w, height: h, samples: spp, light, take: take < 0 ? undefined : { n: take, words: (await import('/src/raytrace/photo/job.ts')).wordsOn(p) } });
      const t2 = performance.now();
      const c = new OffscreenCanvas(img.width, img.height);
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let str = '';
      for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768));
      return { open: Math.round(t1 - t0), take: Math.round(t2 - t1), layers: p.layers.length, table: p.background.surface, png: btoa(str) };
    }, { angle, w: +arg('w', 900), h: +arg('h', 1200), spp: +arg('spp', 64), edit: arg('edit', ''), take: +arg('take', -1), light: JSON.parse(arg('light', '{}')), set: JSON.parse(arg('set', '{}')) });
    const file = join(out, `${arg('name', 'try')}-${angle}.png`);
    writeFileSync(file, Buffer.from(r.png, 'base64'));
    console.log(file, JSON.stringify({ ...r, png: createHash('sha1').update(r.png).digest('hex').slice(0, 12) }));
  }
} finally {
  await browser.close();
}
