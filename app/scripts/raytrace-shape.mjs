#!/usr/bin/env node
/**
 * Close-ups of the app's own card as the ray tracer sees it, for judging shapes: loads the app, puts the lamp where it is asked, builds the
 * traced scene in one of the two qualities and traces small windows of it.
 *   node scripts/raytrace-shape.mjs --out <folder> [--quality photo] [--base http://localhost:5463] [--query demo=1]
 *        [--crops "tape:86,52,24,24;letters:10,140,40,24"] (mm: x, y, width, height) [--ppm 24] [--spp 48] [--name a]
 *        [--light low|as-is] [--eval "<js with d = the project, run in updateProject>"] [--list 1] [--white 1]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', null);
if (!out) throw new Error('--out <folder> is needed');
mkdirSync(out, { recursive: true });
const o = {
  quality: arg('quality', 'photo'), ppm: +arg('ppm', 24), spp: +arg('spp', 48), light: arg('light', 'low'), change: arg('eval', ''), list: arg('list', '0') === '1', white: arg('white', '0') === '1',
  crops: arg('crops', '').split(';').filter(Boolean).map((s) => { const [n, r] = s.split(':'); return [n, r.split(',').map(Number)]; }),
};
const name = arg('name', o.quality);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 700, height: 700 } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[${m.type()}] ${m.text().slice(0, 600)}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${arg('base', 'http://localhost:5463')}/?${arg('query', 'demo=1')}&renderer=raytrace`);
  await page.waitForFunction(() => window.__engine && window.__engine.getProject(), null, { timeout: 90000 });
  await page.evaluate(() => window.__engine.whenWarm());
  await page.waitForFunction(() => window.__store?.getState().project?.layers.length > 0, null, { timeout: 60000 });
  await page.evaluate(() => window.__engine.whenIdle());
  await page.evaluate(async (o) => {
    window.__store.getState().updateProject((d) => {
      d.finish.vignette = 0; d.finish.grain = 0;
      if (o.light === 'low') { Object.assign(d.lighting, { elevationDeg: 24, azimuthDeg: 160, softness: 0.25, intensity: 1.2, ambient: 0.4 }); delete d.lighting.rig; }
      if (o.change) new Function('d', o.change)(d);
    });
    await new Promise((r) => setTimeout(r, 600));
    await window.__engine.whenWarm();
    await window.__engine.whenIdle();
  }, o);
  await page.waitForFunction(() => { const r = window.__engine.renderer; return r && r.tracer && r.job && r.traced?.job === r.job; }, null, { timeout: 90000 });
  const res = await page.evaluate(async (o) => {
    const r = window.__engine.renderer, t = r.tracer;
    r.exporting = true; // (the view's own work rests)
    await new Promise((q) => setTimeout(q, 200));
    const P = window.__store.getState().project, dpmm = P.canvas.dpi / 25.4;
    const pics = {}, notes = [];
    if (o.list) notes.push(JSON.stringify({ card: [P.canvas.widthPx / dpmm, P.canvas.heightPx / dpmm], paper: P.background.paper, layers: P.layers.map((l) => [l.kind, l.name, l.id, Math.round(l.transform.x / dpmm), Math.round(l.transform.y / dpmm), l.look?.paper?.type, l.look?.cut?.tool, l.look?.cut?.skill, l.look?.glue?.type, l.look?.glue?.lift, l.tape ?? l.glue]) }));
    if (o.list) notes.push(JSON.stringify({ lighting: P.lighting, rig: r.held.sheets.lights, sh: [...r.held.sheets.ambientSh].slice(0, 9), looks: r.job.input.layers.flatMap((q) => (q.built?.pieces ?? []).slice(0, 2).map((p) => [q.layer.kind, p.paper.id, p.look.cut.tool, p.look.cut.skill, p.look.glue, p.look.paper.thicknessMm])) }));
    for (const [n, [x, y, w, h]] of o.crops) {
      const job = { ...r.job, quality: o.quality, rect: [x * dpmm, y * dpmm, (x + w) * dpmm, (y + h) * dpmm], w: Math.round(w * o.ppm), h: Math.round(h * o.ppm) };
      const t0 = performance.now();
      await r.load(job, { rect: job.rect, w: job.w, h: job.h });
      const t1 = performance.now();
      if (o.white) { t.opts = { ...t.opts, white: true }; t.restart(); }
      while (t.samples < o.spp) await t.step(28, o.spp);
      const px = await t.readPixels(true);
      const c = new OffscreenCanvas(job.w, job.h);
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), job.w, job.h), 0, 0);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      pics[n] = btoa(s);
      notes.push(`${n}: load ${Math.round(t1 - t0)} ms, trace ${Math.round(performance.now() - t1)} ms, ${JSON.stringify({ ...t.stats, ...r.infoRt })}`);
    }
    return { pics, notes };
  }, o);
  for (const n of res.notes) console.log(n);
  for (const [n, b] of Object.entries(res.pics)) writeFileSync(join(out, `${name}-${n}.png`), Buffer.from(b, 'base64'));
} finally {
  await browser.close();
}
