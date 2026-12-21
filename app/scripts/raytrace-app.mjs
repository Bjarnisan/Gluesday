#!/usr/bin/env node
/**
 * The real app in headless Edge with one render mode: waits for the finished picture, takes a screenshot, exports a PNG and
 * prints the times.
 *   node scripts/raytrace-app.mjs --out <folder> [--mode raytrace] [--base http://localhost:5184] [--query "demo=1"]
 *        [--scale 1] [--name demo] [--eval "<js run before measuring>"] [--tilt 45]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', null);
if (!out) throw new Error('--out <folder> is needed');
mkdirSync(out, { recursive: true });
const mode = arg('mode', 'raytrace'), name = arg('name', 'demo');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[${m.type()}] ${m.text().slice(0, 400)}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${arg('base', 'http://localhost:5184')}/?${arg('query', 'demo=1')}&renderer=${mode}`);
  await page.waitForFunction(() => window.__engine && window.__engine.getProject(), null, { timeout: 90000 });
  await page.evaluate(() => window.__engine.whenWarm());
  await page.evaluate(() => window.__engine.whenIdle());
  if (arg('eval', null)) await page.evaluate(arg('eval', ''));
  if (arg('tilt', null)) await page.evaluate((t) => window.__engine.setView({ orbit: { yawDeg: 20, tiltDeg: t, zoom: 1 } }), +arg('tilt', 0));
  const done = async () => page.evaluate(async () => {
    const e = window.__engine, t0 = performance.now();
    let idle = 0;
    while (performance.now() - t0 < 60000 && idle < 5) {
      const s = e.getModeStatus();
      idle = !s.pending && (!s.progress || s.progress.value >= 1) ? idle + 1 : 0;
      await new Promise((r) => setTimeout(r, 100));
    }
    return { ms: Math.round(performance.now() - t0), status: e.getModeStatus(), info: e.renderer?.infoRt ?? e.renderer?.info3 };
  });
  console.log('settled', JSON.stringify(await done()));
  await page.screenshot({ path: join(out, `${name}-${mode}-screen.png`) });
  if (arg('scale', null)) {
    const r = await page.evaluate(async (k) => {
      const t0 = performance.now();
      const b = new Uint8Array(await (await window.__engine.exportPng(k)).arrayBuffer());
      const ms = Math.round(performance.now() - t0);
      let s = '';
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      return { ms, png: btoa(s) };
    }, +arg('scale', 1));
    writeFileSync(join(out, `${name}-${mode}-export.png`), Buffer.from(r.png, 'base64'));
    console.log('export ms', r.ms);
    console.log('after export', JSON.stringify(await done()));
  }
} finally {
  await browser.close();
}
