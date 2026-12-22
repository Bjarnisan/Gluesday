#!/usr/bin/env node
/**
 * How far is each render mode from an independent reference? Renders two real cards in headless Edge (Standard, 3D paper, Ray
 * traced), hands the ray traced mode's own scene to Mitsuba 3, and compares (raytrace/compare.py). One command:
 *
 *   node scripts/raytrace-ref.mjs --out <folder outside the repo> --python <python with mitsuba, numpy, pillow>
 *        [--base http://localhost:5203] [--cards demo,side] [--spp 1024] [--only app|mitsuba|compare]
 *
 * The app must be running (npx vite --port 5203). Everything goes to <out>/<card>/; the tables to <out>/report.md.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', null), python = arg('python', null), only = arg('only', null);
if (!out || (!python && only !== 'app')) throw new Error('--out <folder> and --python <python.exe> are needed');
const base = arg('base', 'http://localhost:5203'), spp = +arg('spp', 1024);
const cards = arg('cards', 'demo,side').split(',');
const here = join(dirname(fileURLToPath(import.meta.url)), 'raytrace');
/** sinkMm values traced besides the app's 0.015, for the light leak check. */
const SINKS = [0, 0.004, 0.05];

/** Both cards without vignette, grain and camera look, which a reference render has not got. */
const setup = async (page, card) => page.evaluate(async (card) => {
  const s = window.__store.getState();
  s.updateProject((d) => {
    d.finish.vignette = 0; d.finish.grain = 0; d.finish.mode = 'photo'; delete d.finish.capture;
    if (card !== 'side') return;
    // low side light, pieces glued loosely, tissue laid over a drawing
    Object.assign(d.lighting, { elevationDeg: 24, azimuthDeg: 150, softness: 0.25, intensity: 1.2, ambient: 0.35 }); delete d.lighting.rig;
    for (const l of d.layers) if (l.look) l.look.glue = { ...l.look.glue, lift: 0.8 };
    const star = d.layers.find((l) => l.kind === 'shape');
    if (star) { star.look.paper = { ...star.look.paper, type: 'tissue', tint: '#f2d648' }; star.transform.x += 230; star.transform.y += 560; star.transform.scale *= 1.9; }
  });
  await new Promise((r) => setTimeout(r, 600));
  await window.__engine.whenWarm();
  await window.__engine.whenIdle();
}, card);

const settle = (page) => page.evaluate(async () => {
  const e = window.__engine;
  for (let idle = 0, t0 = performance.now(); idle < 8 && performance.now() - t0 < 120000;) {
    const s = e.getModeStatus();
    idle = !s.pending && (!s.progress || s.progress.value >= 1) ? idle + 1 : 0;
    await new Promise((r) => setTimeout(r, 100));
  }
});

/** In the page: the traced scene of the whole card, the glue/tape mask, and the tracer's own pictures of that scene. */
const trace = (page, o) => page.evaluate(async ({ spp, SINKS }) => {
  const r = window.__engine.renderer;
  const [{ RayTracer }, { exportScene }, caps] = await Promise.all([import('/src/raytrace/tracer.ts'), import('/src/raytrace/export.ts'), import('/src/render/capture/caps.ts')]);
  const P = window.__store.getState().project, job = r.job, dpmm = P.canvas.dpi / 25.4;
  const fr = caps.layoutOf(P).frameRect, size = caps.exportSize(P, 1);
  const view = { x: fr[0] / dpmm, y: fr[1] / dpmm, width: (fr[2] - fr[0]) / dpmm, height: (fr[3] - fr[1]) / dpmm };
  const scene = { ...r.tracer.scene, view, camera: undefined };
  const plain = { ...scene, materials: scene.materials.map((m) => ({ ...m, paper: undefined })) };
  const b64 = (b) => {
    let s = '';
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    return btoa(s);
  };
  const canvasPng = async (c) => b64(new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  const files = { 'scene.grt': b64(exportScene(plain)) };
  // glue, glitter and tape: what lies there is drawn differently (or not at all) by the three modes
  const card = r.builder.build(job.input, { light: job.light });
  const mask = new OffscreenCanvas(size.w, size.h), x = mask.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, size.w, size.h);
  x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 8; x.lineJoin = 'round';
  const k = size.w / view.width;
  // (by the layer's kind: every piece also carries an unseen film of its own as wide as the piece)
  const kinds = new Map(job.input.layers.map(({ layer }) => [layer.id, layer.kind]));
  const sticky = (s) => ['tape', 'glue', 'glitter'].includes(kinds.get(s.layerId));
  const parts = [...card.sheets.filter(sticky), ...card.solids.filter((s) => s.kind !== 'foam' && sticky(s))];
  const what = [...card.sheets, ...card.solids].reduce((a, s) => { const n = `${s.kind}/${kinds.get(s.layerId)}`; a[n] = (a[n] ?? 0) + 1; return a; }, {});
  for (const s of parts) {
    const p = s.mesh.position, ix = s.mesh.index;
    x.beginPath();
    for (let i = 0; i < ix.length; i += 3) {
      for (let j = 0; j < 3; j++) x[j ? 'lineTo' : 'moveTo']((p[ix[i + j] * 3] - view.x) * k, (-p[ix[i + j] * 3 + 1] - view.y) * k);
      x.closePath();
    }
    x.fill(); x.stroke();
  }
  files['mask.png'] = await canvasPng(mask);
  // the tracer by itself (no finishing passes), without paper detail as the reference has none
  const t = await RayTracer.create(), times = {};
  const shoot = async (name, sc, opts, samples, filtered) => {
    t.setScene(sc, size.w, size.h, opts);
    const t0 = performance.now();
    while (t.samples < samples) await t.step(100, samples);
    times[name] = { spp: t.samples, seconds: +((performance.now() - t0) / 1000).toFixed(1) };
    const px = await t.readPixels(filtered);
    const c = new OffscreenCanvas(size.w, size.h);
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), size.w, size.h), 0, 0);
    files[`${name}.png`] = await canvasPng(c);
  };
  await shoot('tracer-plain', plain, {}, spp, false);
  for (const s of SINKS) await shoot(`tracer-sink${s}`, plain, { sinkMm: s }, spp, false);
  // evidence for one difference: the underside of every see-through sheet given the face's own material
  const oneFace = plain.meshes.map((m, i) => { const f = plain.meshes[i - 1]; // (after the ground every sheet is three meshes: front, back, wall)
    return f && (i - 1) % 3 === 1 && plain.materials[f.material].transmit > 0 && m.positions === f.positions ? { ...m, material: f.material } : m; });
  await shoot('tracer-oneface', { ...plain, meshes: oneFace }, {}, spp, false);
  await shoot('tracer-paper', scene, {}, 256, true);
  t.dispose();
  return { files, times, info: { adapter: t.adapterName, size, view, triangles: r.infoRt.triangles, lamps: scene.rigLights.length, parts: parts.length, what } };
}, o);

if (!only || only === 'app') {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
  try {
    for (const card of cards) {
      const dir = join(out, card);
      mkdirSync(dir, { recursive: true });
      const info = { modes: {} };
      for (const mode of ['standard', 'three', 'raytrace']) {
        const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
        page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
        await page.goto(`${base}/?demo=1&ids=fixed&renderer=${mode}`, { timeout: 180000 });
        await page.waitForFunction(() => window.__store?.getState().project.layers.length > 5, null, { timeout: 120000 });
        await setup(page, card);
        await settle(page);
        const r = await page.evaluate(async () => {
          const t0 = performance.now();
          const b = new Uint8Array(await (await window.__engine.exportPng(1)).arrayBuffer());
          const ms = Math.round(performance.now() - t0);
          let s = '';
          for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
          return { ms, png: btoa(s), status: window.__engine.getModeStatus() };
        });
        if (r.status.mode !== mode || r.status.error) throw new Error(`${card}/${mode}: ${JSON.stringify(r.status)}`);
        writeFileSync(join(dir, `${mode}.png`), Buffer.from(r.png, 'base64'));
        info.modes[mode] = { exportSeconds: r.ms / 1000 };
        console.log(card, mode, 'export', r.ms, 'ms');
        if (mode === 'raytrace') {
          await settle(page);
          const t = await trace(page, { spp, SINKS });
          for (const [name, data] of Object.entries(t.files)) writeFileSync(join(dir, name), Buffer.from(data, 'base64'));
          Object.assign(info, t.info, { traced: t.times });
          console.log(card, JSON.stringify(t.info), JSON.stringify(t.times));
        }
        await page.close();
      }
      writeFileSync(join(dir, 'app.json'), JSON.stringify(info, null, 1));
    }
  } finally {
    await browser.close();
  }
}

const py = (args) => execFileSync(python, args, { stdio: 'inherit', cwd: here });
if (!only || only === 'mitsuba') {
  for (const card of cards) {
    const dir = join(out, card), grt = join(dir, 'scene.grt');
    const size = ['--w', '1500', '--h', '2100', '--bounces', '12'];
    py(['mitsuba_render.py', grt, join(dir, 'check'), '--check', '--w', '150', '--h', '210']);
    py(['mitsuba_render.py', grt, join(dir, 'ref'), ...size, '--spp', `${spp}`, '--shadow-mask']);
    // the same with the browser tracer's lamp formula: separates that one formula from everything else
    py(['mitsuba_render.py', grt, join(dir, 'ref-tracerlamp'), ...size, '--spp', `${spp}`, '--lamp-norm', 'off']);
    // and with its way of colouring light that crosses a sheet: what is left is the tracer itself
    py(['mitsuba_render.py', grt, join(dir, 'ref-entered'), ...size, '--spp', `${spp}`, '--lamp-norm', 'off', '--through', 'entered']);
  }
}
if (!only || only === 'compare') py(['compare.py', out, `${spp}`, ...cards]);
