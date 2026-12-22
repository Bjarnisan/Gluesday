#!/usr/bin/env node
/**
 * Drives raytracelab.html in headless Edge: renders the hand-made scene, times it, measures noise, saves pictures.
 *   node scripts/raytrace-lab.mjs --out <folder> [--base http://localhost:5184] [--w 1500 --h 2100] [--light lamp|raking]
 *        [--marks 1,4,16,64,256,1024] [--opts '{"bounces":6}'] [--name lamp] [--ref 1]
 * Noise = RMS difference to the last mark, in sRGB steps of 255, over a grid of pixels. Prints one JSON line per mark.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', null);
if (!out) throw new Error('--out <folder> is needed');
mkdirSync(out, { recursive: true });
const o = { w: +arg('w', 1500), h: +arg('h', 2100), light: arg('light', 'lamp'), marks: arg('marks', '1,4,16,64,256').split(',').map(Number), opts: JSON.parse(arg('opts', '{}')), patch: JSON.parse(arg('patch', '{}')) };
const name = arg('name', o.light);
o.tooth = arg('tooth', null) === null ? null : +arg('tooth', 0);
o.export = arg('export', '0') === '1';

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${arg('base', 'http://localhost:5184')}/raytracelab.html`);
  await page.waitForFunction(() => window.__rt, null, { timeout: 60000 });
  const info = await page.evaluate(() => ({ error: window.__rt.error, name: window.__rt.tracer?.adapterName, createMs: window.__rt.createMs }));
  console.log(JSON.stringify(info));
  if (info.error) process.exit(1);
  const res = await page.evaluate(async (o) => {
    const { tracer: t, testScene } = window.__rt;
    const scene = testScene(o.light);
    Object.assign(scene, o.patch);
    if (o.tooth !== null) scene.materials.forEach((m) => { m.tooth = o.tooth; });
    const stats = t.setScene(scene, o.w, o.h, o.opts);
    const rows = [], imgs = [];
    const b64 = (b) => {
      let s = '';
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      return btoa(s);
    };
    const png = async (px) => {
      const c = new OffscreenCanvas(o.w, o.h);
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), o.w, o.h), 0, 0);
      return b64(new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
    };
    let ms = 0;
    for (const m of o.marks) {
      const t0 = performance.now();
      while (t.samples < m) await t.step(100, m);
      ms += performance.now() - t0;
      const raw = await t.readPixels(false);
      const d0 = performance.now();
      const den = await t.readPixels(true);
      const denoiseMs = performance.now() - d0;
      rows.push({ spp: t.samples, seconds: +(ms / 1000).toFixed(2), denoiseMs: Math.round(denoiseMs), raw, den });
    }
    const ref = rows[rows.length - 1].raw;
    const rms = (a) => { let s = 0; for (let i = 0; i < a.length; i++) if ((i & 3) !== 3) s += (a[i] - ref[i]) ** 2; return +Math.sqrt(s / (a.length * 0.75)).toFixed(2); };
    for (const r of rows) {
      r.noise = rms(r.raw);
      r.noiseDenoised = rms(r.den);
      imgs.push([r.spp, await png(r.raw), await png(r.den)]);
      delete r.raw;
      delete r.den;
    }
    let grt = null, lin = null;
    if (o.export) {
      grt = b64(window.__rt.exportScene(scene));
      lin = b64(new Uint8Array((await t.readLinear(false)).buffer));
    }
    return { stats, rows, imgs, grt, lin };
  }, o);
  console.log(JSON.stringify(res.stats));
  for (const r of res.rows) console.log(JSON.stringify(r));
  if (res.grt) {
    writeFileSync(join(out, `${name}.grt`), Buffer.from(res.grt, 'base64'));
    writeFileSync(join(out, `${name}.f32`), Buffer.from(res.lin, 'base64'));
  }
  for (const [spp, raw, den] of res.imgs) {
    writeFileSync(join(out, `${name}-${spp}spp.png`), Buffer.from(raw, 'base64'));
    writeFileSync(join(out, `${name}-${spp}spp-denoised.png`), Buffer.from(den, 'base64'));
  }
} finally {
  await browser.close();
}
