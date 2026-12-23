#!/usr/bin/env node
/**
 * Production-build measurements (docs/REQUIREMENTS.md NFR-085, 086, 089, GPU timers). Needs the BUILT app served, e.g.
 * `.\start.ps1 -NoBrowser` (127.0.0.1:8765, serves app\dist). Report only (no golden gate): numbers go into the NFR rows.
 * The demo card from the address and the handles on window are in the TEST build only (the same program with the test
 * switches on): `npm run build:test`, `npm run preview:test` (127.0.0.1:8766, /api goes on to 8765), then --base http://127.0.0.1:8766.
 *
 *   node tests/budget/prod.mjs [--base http://127.0.0.1:8765] [--runs 3] [--json out.json] [--headed] [--no-proxy]
 *
 *   cold start   a FRESH headless Edge (empty profile: no HTTP or shader cache) per run; navigation start -> demo card in the
 *                store, renderer warm-up done, 3 frames drawn (same definition as budget.mjs timeToFirstCardMs).
 *   30 pieces    demo card cloned up to 30 layers (image / text / shape, cycling the glue types) on a 1500x2100 px canvas
 *                (5x7 at 300 dpi) via window.__store.setProject; build time = setProject -> engine.whenIdle(); static redraw
 *                and forced full re-render frame times (1-px readback = GPU complete); heap via performance.memory.
 *   GPU timers   EXT_disjoint_timer_query_webgl2: whole-frame GPU time of a forced full re-render (per-pass times need
 *                timer queries inside Renderer, which does not have them) or 'unavailable'.
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, '');
const RUNS = Number(opt('runs', 3));
// --no-proxy-server: a fresh Chromium profile spends ~0.86 s on proxy auto-detection (WPAD) before its first request, even to 127.0.0.1;
// that is an environment cost, not the app's. Default (without the flag) keeps it in the number, as the NFR rows always did.
const ARGS = ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader', ...(argv.includes('--no-proxy') ? ['--no-proxy-server'] : [])];
const r2 = (v) => Math.round(v * 100) / 100;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 300)));
  return page;
}
const cardReady = (page) =>
  page.waitForFunction(() => {
    const s = window.__store?.getState();
    return !!(s && window.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
  }, null, { timeout: 120000 });
const threeFrames = (page) =>
  page.evaluate(() => new Promise((r) => { let k = 0; const f = () => (++k >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));

const out = { base: BASE, measured: new Date().toISOString() };

// ---- cold start: a new browser (empty profile) per run
const cold = [];
for (let i = 0; i < RUNS; i++) {
  const browser = await chromium.launch({ channel: 'msedge', headless: !argv.includes('--headed'), args: ARGS });
  try {
    const page = await open(browser);
    const t0 = Date.now();
    await page.goto(`${BASE}/?demo=1&ids=fixed&theme=kraft`, { waitUntil: 'load', timeout: 120000 });
    await cardReady(page);
    const tCard = Date.now() - t0;
    await page.evaluate(() => window.__engine.whenWarm());
    const tWarm = Date.now() - t0;
    await threeFrames(page);
    cold.push({ toCardMs: tCard, toWarmMs: tWarm, toFirstCardMs: Date.now() - t0 });
    console.log(`cold run ${i + 1}: card in store ${tCard} ms, warm ${tWarm} ms, first card (3 frames) ${cold[i].toFirstCardMs} ms`);
    if (i === RUNS - 1) out.browser = `${browser.browserType().name()} ${browser.version()}`;
  } finally {
    await browser.close();
  }
}
out.coldStart = { runs: cold, medianFirstCardMs: median(cold.map((c) => c.toFirstCardMs)), maxFirstCardMs: Math.max(...cold.map((c) => c.toFirstCardMs)) };

// ---- 30-piece card + GPU timers, one warm page
const browser = await chromium.launch({ channel: 'msedge', headless: !argv.includes('--headed'), args: ARGS });
try {
  const page = await open(browser);
  await page.goto(`${BASE}/?demo=1&ids=fixed&theme=kraft`, { waitUntil: 'load', timeout: 120000 });
  await cardReady(page);
  await page.evaluate(() => window.__engine.whenWarm());
  await threeFrames(page);
  out.scene = await page.evaluate(async () => {
    const st = window.__store;
    const e = window.__engine;
    const gl = e.gl;
    const mem = () => (performance.memory ? { usedJSHeapMB: performance.memory.usedJSHeapSize / 1048576, totalJSHeapMB: performance.memory.totalJSHeapSize / 1048576 } : null);
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
    const px = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const memBefore = mem();
    // ---- build the 30-piece 5x7 card from the demo card's own layers (image / text / shape), glue types cycling
    const base = structuredClone(st.getState().project);
    const glues = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners', 'none'];
    const W = 1500, H = 2100;
    const p = structuredClone(base);
    p.canvas = { widthPx: W, heightPx: H, dpi: 300 };
    const src = base.layers.filter((l) => ['image', 'text', 'shape'].includes(l.kind));
    const layers = [];
    for (let i = 0; i < 30; i++) {
      const l = structuredClone(src[i % src.length]);
      l.id = `perf${i}`;
      l.seed = 1000 + i;
      l.name = `${l.kind} ${i}`;
      l.transform = { ...l.transform, x: W * (0.12 + 0.76 * ((i * 37) % 17) / 17), y: H * (0.08 + 0.84 * ((i * 53) % 11) / 11), rotation: ((i % 7) - 3) * 0.12, scale: l.transform.scale * (l.kind === 'image' ? 0.55 : 0.8) };
      l.look = { ...(l.look ?? {}), glue: { ...(l.look?.glue ?? {}), type: glues[i % glues.length] } };
      l.elevationMm = l.elevationMm ?? 0;
      layers.push(l);
    }
    p.layers = layers;
    const kinds = layers.reduce((a, l) => ((a[l.kind] = (a[l.kind] ?? 0) + 1), a), {});
    // build time: setProject -> every piece built and the engine idle
    let t = performance.now();
    st.getState().setProject(p, { resetHistory: true });
    await e.whenIdle();
    const buildMs = performance.now() - t;
    t = performance.now();
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    const firstFramesMs = performance.now() - t;
    e.frame();
    sync();
    const memAfter = mem();
    const proj = e.getProject();
    const c = e.canvas;
    const pieces = e.renderInput ? e.renderInput(proj).layers.reduce((n, l) => n + (l.built?.pieces.length ?? 0), 0) : null;
    const stat = [];
    for (let i = 0; i < 5; i++) e.frame();
    sync();
    for (let i = 0; i < 60; i++) { t = performance.now(); e.frame(); sync(); stat.push(performance.now() - t); }
    // forced full re-render (the renderer's own caches dropped): what a content change costs
    // The first ~15 forced frames after idle run 2x slower on a discrete GPU (power-state ramp: CPU submit time is flat at ~4.6 ms
    // while the wall time falls 14 -> 7 ms over ~200 ms), so they are reported on their own ('ramp'); the steady state is the
    // next 100 frames after a 40-frame discarded warm-up (NFR-086: a 20-sample p95 was just the ramp's tail).
    const ramp = [];
    const cpuSubmit = [];
    for (let i = 0; i < 15; i++) { e.renderer.invalidate(); t = performance.now(); e.frame(); sync(); ramp.push(performance.now() - t); }
    for (let i = 0; i < 40; i++) { e.renderer.invalidate(); e.frame(); }
    sync();
    const full = [];
    for (let i = 0; i < 100; i++) {
      e.renderer.invalidate();
      t = performance.now();
      e.frame();
      const tc = performance.now();
      sync();
      full.push(performance.now() - t);
      cpuSubmit.push(tc - t);
    }
    // GPU timer
    const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    let gpu = { available: !!tq };
    if (tq) {
      const times = [];
      let disjoint = 0;
      for (let i = 0; i < 20; i++) {
        e.renderer.invalidate();
        const q = gl.createQuery();
        gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
        e.frame();
        gl.endQuery(tq.TIME_ELAPSED_EXT);
        sync();
        for (let k = 0; k < 200 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r) => setTimeout(r, 5));
        if (gl.getParameter(tq.GPU_DISJOINT_EXT)) disjoint++;
        else if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) times.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
      gpu = { available: true, samples: times.length, disjoint, fullFrameGpuMsMedian: times.length ? median_(times) : null, fullFrameGpuMsMax: times.length ? Math.max(...times) : null };
    }
    function median_(a) { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; }
    return { renderer, canvas: [c.width, c.height], layers: layers.length, kinds, glueTypes: glues.length, pieces, buildMs, firstFramesMs, memBefore, memAfter, memNow: mem(), stat, full, ramp, cpuSubmit, gpu, acct: e.renderer.gpuAccounting() };
  });
  const s = out.scene;
  const q = (a, f) => [...a].sort((x, y) => x - y)[Math.floor(a.length * f)];
  s.static = { medianMs: r2(median(s.stat)), p95Ms: r2(q(s.stat, 0.95)), minMs: r2(Math.min(...s.stat)) };
  s.fullRerender = { medianMs: r2(median(s.full)), p95Ms: r2(q(s.full, 0.95)), maxMs: r2(Math.max(...s.full)) };
  s.rampFirst15 = { medianMs: r2(median(s.ramp)), maxMs: r2(Math.max(...s.ramp)) };
  s.cpuSubmitMs = { medianMs: r2(median(s.cpuSubmit)), p95Ms: r2(q(s.cpuSubmit, 0.95)) };
  delete s.stat;
  delete s.full;
  delete s.ramp;
  delete s.cpuSubmit;
  console.log(`renderer ${s.renderer}; canvas ${s.canvas.join('x')}; ${s.layers} layers ${JSON.stringify(s.kinds)}; ${s.pieces} pieces`);
  console.log(`build time (setProject -> idle) ${r2(s.buildMs)} ms; first 3 frames ${r2(s.firstFramesMs)} ms`);
  console.log(`static redraw median ${s.static.medianMs} ms p95 ${s.static.p95Ms}; forced full re-render median ${s.fullRerender.medianMs} ms p95 ${s.fullRerender.p95Ms} max ${s.fullRerender.maxMs} (steady: 100 frames after a 40-frame warm-up)`);
  console.log(`  first 15 forced frames after idle (GPU power-state ramp): median ${s.rampFirst15.medianMs} ms max ${s.rampFirst15.maxMs}; CPU submit median ${s.cpuSubmitMs.medianMs} ms p95 ${s.cpuSubmitMs.p95Ms}`);
  console.log(`heap before ${JSON.stringify(s.memBefore)} after ${JSON.stringify(s.memAfter)}`);
  console.log(`frame targets steady ${(s.acct.steadyBytes / 1048576).toFixed(1)} MB peak ${(s.acct.peakBytes / 1048576).toFixed(1)} MB`);
  console.log(`GPU timers ${JSON.stringify(s.gpu)}`);
} finally {
  await browser.close();
}
if (opt('json', false) && opt('json', false) !== true) writeFileSync(String(opt('json')), JSON.stringify(out, null, 2));
console.log(`cold start median ${out.coldStart.medianFirstCardMs} ms, max ${out.coldStart.maxFirstCardMs} ms (NFR-089 budget 5000 ms)`);
