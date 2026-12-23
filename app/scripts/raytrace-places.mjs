#!/usr/bin/env node
/**
 * A photo of a card with its surroundings (raytrace/photo/places): one picture as the camera gives it, and with --alone one more with all but
 * the card black, as the comparisons with real photos want it (a card that lies only).
 *   node scripts/raytrace-places.mjs --out <folder> --name <file> [--around '{"room":true}'] [--angle table] [--set '{"yaw":-20}'] [--w 900] [--h 1200] [--spp 120]
 *        [--edit <file.js changing p, the project>] [--shot '{"pose":"standing"}'] [--things] [--take <number of the shot>] [--alone] [--raw (no noise filter)] [--turn <degrees the lamps go round the card>] [--base http://localhost:5473]
 * Prints where the card's corners are (0..1 of the picture), the lamps, and a hash of the picture.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const json = (n, d) => { const v = arg(n, null); return v ? JSON.parse(v.startsWith('{') ? v : readFileSync(v, 'utf8')) : d; };
const out = arg('out', null), name = arg('name', 'place');
if (!out) throw new Error('--out <folder> is needed');
mkdirSync(out, { recursive: true });
const edit = arg('edit', ''), browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/502|GL_INVALID_VALUE: glGetProgramiv/.test(m.text())) console.log(`[${m.type()}] ${m.text().slice(0, 900)}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.addInitScript(() => performance.setResourceTimingBufferSize(20000));
  page.setDefaultTimeout(300000); // (a busy computer, a server that has just started)
  await page.goto(`${arg('base', 'http://localhost:5473')}/?${arg('query', 'demo=1')}`);
  await page.waitForFunction(() => window.__engine && window.__engine.getProject(), null, { timeout: 120000 });
  await page.waitForFunction(() => window.__engine.getProject().layers.length > 0, null, { timeout: 60000 }).catch(() => console.log('(an empty card)'));
  await page.evaluate(() => window.__engine.whenIdle());
  const r = await page.evaluate(async ({ angle, w, h, spp, edit, set, around, shot, things, alone, turn, raw, take }) => {
    // (the dev server gives a file that was changed another address: the copy that the page itself has is meant)
    const pageCopy = (path) => import(performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes(path)).pop() ?? path);
    const { openStudio } = await pageCopy('/src/raytrace/photo/session.ts'), cam = await pageCopy('/src/raytrace/photo/camera.ts'), { RayTracer } = await pageCopy('/src/raytrace/tracer.ts');
    const p = structuredClone(window.__engine.getProject());
    if (edit) await new (async () => {}).constructor('p', edit)(p);
    if (raw) { const read = RayTracer.prototype.readPixels; RayTracer.prototype.readPixels = function () { return read.call(this, false); }; }
    // (what the tracer is given, for measuring)
    let seen = null;
    const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const own = RayTracer.prototype.setScene;
    RayTracer.prototype.setScene = function (rt, ...more) {
      const mine = around?.room ? rt.lights.slice(0, -1) : rt.lights, near = (l, m) => { // (a window's bars go round with it; the second light and the photographer stay)
        const n = m.positions.length / 3, c = [0, 1, 2].map((k) => m.positions.reduce((s, v, i) => (i % 3 === k ? s + v : s), 0) / n - l.center[k]);
        return l.shape === 1 && Math.abs(dot(c, l.dir)) < 70 && Math.abs(dot(c, l.u)) < 1.2 * dot(l.u, l.u) && Math.abs(dot(c, l.v)) < 1.2 * dot(l.v, l.v);
      };
      if (turn) for (const l of mine) {
        const [x, y] = [p.canvas.widthPx, p.canvas.heightPx].map((v) => (v * 25.4) / p.canvas.dpi / 2), k = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180), round = ([a, b, z], x = 0, y = 0) => [x + k * (a - x) - s * (b - y), y + s * (a - x) + k * (b - y), z];
        for (const m of rt.meshes.filter((o) => near(l, o))) for (let i = 0; i < m.positions.length; i += 3) {
          m.positions.set(round(Array.from(m.positions.slice(i, i + 3)), x, y), i);
          m.normals.set(round(Array.from(m.normals.slice(i, i + 3))), i);
        }
        Object.assign(l, { center: round(l.center, x, y), u: round(l.u), v: round(l.v), dir: round(l.dir) });
      }
      seen = rt;
      return own.call(this, rt, ...more);
    };
    const a = { ...cam.anglesOf(shot).find((x) => x.id === angle), ...set }, s = await openStudio(p, undefined, undefined, shot), t0 = performance.now();
    const img = await s.take(a, { width: w, height: h, samples: spp, things, around, take });
    const took = Math.round(performance.now() - t0), mm = 25.4 / p.canvas.dpi, W = p.canvas.widthPx * mm, H = p.canvas.heightPx * mm, c = seen.camera;
    const at = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => { const d = [x - c.eye[0], y - c.eye[1], 0.3 - c.eye[2]], f = dot(d, c.forward); return [0.5 + dot(d, c.right) / dot(c.right, c.right) / f / 2, 0.5 + dot(d, c.down) / dot(c.down, c.down) / f / 2]; });
    const png = async (mask) => {
      const k = new OffscreenCanvas(w, h), g = k.getContext('2d');
      g.putImageData(new ImageData(new Uint8ClampedArray(img.data), w, h), 0, 0);
      if (mask) { g.globalCompositeOperation = 'destination-in'; g.beginPath(); mask.forEach(([x, y]) => g.lineTo(x * w, y * h)); g.fill(); g.globalCompositeOperation = 'destination-over'; g.fillRect(0, 0, w, h); }
      const b = new Uint8Array(await (await k.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let str = '';
      for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768));
      return btoa(str);
    };
    return { took, at, card: [W, H], eye: c.eye, lamps: seen.lights, png: await png(), alone: alone && !shot ? await png(at) : null };
  }, { take: arg('take', null) === null ? undefined : { n: +arg('take', 0) }, raw: process.argv.includes('--raw'), turn: +arg('turn', 0), angle: arg('angle', 'table'), w: +arg('w', 900), h: +arg('h', 1200), spp: +arg('spp', 120), edit: edit && readFileSync(edit, 'utf8'), set: json('set', {}), around: json('around', undefined), shot: json('shot', null), things: process.argv.includes('--things'), alone: process.argv.includes('--alone') });
  const file = join(out, `${name}.png`), bytes = Buffer.from(r.png, 'base64'), short = (k, v) => (typeof v === 'number' ? +v.toPrecision(4) : v);
  writeFileSync(file, bytes);
  if (r.alone) writeFileSync(join(out, `${name}-alone.png`), Buffer.from(r.alone, 'base64'));
  writeFileSync(join(out, `${name}.json`), JSON.stringify([{ name, file, quads: [r.at] }]));
  console.log(file, JSON.stringify({ took: r.took, hash: createHash('sha1').update(bytes).digest('hex').slice(0, 12), card: r.card, eye: r.eye, at: r.at }, short));
  for (const l of r.lamps) console.log('  lamp', JSON.stringify(l, short));
} finally {
  await browser.close();
}