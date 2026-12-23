#!/usr/bin/env node
/**
 * Capture-look costs on the PRODUCTION build (docs/REQUIREMENTS.md NFR-123 VHS and CRT screen looks, NFR-085 full-card photo piece
 * build). Needs the BUILT app served, e.g. `.\start.ps1 -NoBrowser` (127.0.0.1:8765, serves app\dist). Same page harness as prod.mjs.
 * The demo card from the address and the handles on window are in the TEST build only: `npm run build:test`,
 * `npm run preview:test` (127.0.0.1:8766), then --base http://127.0.0.1:8766.
 *
 *   node tests/budget/looks.mjs [--base http://127.0.0.1:8765] [--runs 3] [--json out.json] [--headed] [--no-proxy]
 *   node tests/budget/looks.mjs --record [--force]   write golden/looks.json   (default: compare, exit 1 when over a limit)
 *
 * Card     the demo card cloned to 30 layers on a 1500x2100 px canvas (as prod.mjs); only finish.capture changes per mode.
 * Modes    normal (the demo card's own capture: camera dslr), clean, vhs, crt, film, phone, scanner (rotated per run so
 *          the GPU power-state order does not favour one mode).
 * Frames   per mode and per kind (static = Engine.frame() of the unchanged card, i.e. present only; capture = capture passes
 *          re-run (Renderer.invalidateCapture); full = Renderer.invalidate() all caches dropped): 15 ramp frames + 40 discarded
 *          warm-up + 100 steady samples, wall time of frame() + 1-px readback (GPU complete) and GPU time from
 *          EXT_disjoint_timer_query_webgl2 around the same frame() (one query per frame, whole frame; Renderer has no
 *          per-pass timers: the VHS / CRT look is one composite inside the present pass, so a static frame's whole-frame GPU time is the upper\n *          bound of the stage, and (mode - clean) of the same kind is its estimate; both printed).
 * VRAM     Renderer.gpuAccounting() steady bytes + nativeBytes() after the mode settled (render target sizes from code).
 * Photo    NFR-085: a single full-card image piece (no mask, crop = whole source, scale so it covers the 1500x2100 canvas);
 *          build time setProject -> engine.whenIdle(), first (cold) and the median of 5 more with fresh layer ids; and the same
 *          piece added to the settled 30-piece card.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
const argv = process.argv.slice(2);
const has = (k) => argv.includes(`--${k}`);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, '');
const RUNS = Number(opt('runs', 3));
const GOLDEN = resolve(String(opt('golden', join(HERE, 'golden', 'looks.json'))));
const MARGIN = 1.25; // golden x 1.25 (generous: shared machine, GPU power states)
const SLACK_MS = 2; // frame times of a few ms are timer-noise dominated: allow 2 ms on top of the ratio
// NFR budgets that hold regardless of the golden (docs/REQUIREMENTS.md NFR-123, NFR-085)
const ABS = { vhsStageGpuMs: 2.5, crtFinalGpuMs: 1.5, photoPieceBuildMs: 400 };
const ARGS = ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader', ...(has('no-proxy') ? ['--no-proxy-server'] : [])];
const r2 = (v) => Math.round(v * 100) / 100;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const q = (a, f) => [...a].sort((x, y) => x - y)[Math.floor(a.length * f)];
const MODES = ['normal', 'clean', 'vhs', 'crt', 'film', 'phone', 'scanner'];

const cardReady = (page) =>
  page.waitForFunction(() => {
    const s = window.__store?.getState();
    return !!(s && window.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
  }, null, { timeout: 120000 });

/** One fresh headless Edge: builds the 30-piece card, measures every mode (rotated), then the photo piece. */
async function oneRun(runIdx) {
  const browser = await chromium.launch({ channel: 'msedge', headless: !has('headed'), args: ARGS });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 300)));
    await page.goto(`${BASE}/?demo=1&ids=fixed&theme=kraft`, { waitUntil: 'load', timeout: 120000 });
    await cardReady(page);
    await page.evaluate(() => window.__engine.whenWarm());
    const order = [...MODES.slice(runIdx % MODES.length), ...MODES.slice(0, runIdx % MODES.length)];
    const res = await page.evaluate(async ({ order }) => {
      const st = window.__store;
      const e = window.__engine;
      const gl = e.gl;
      const px = new Uint8Array(4);
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
      const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const base = structuredClone(st.getState().project);
      const baseCapture = structuredClone(base.finish.capture);
      const glues = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners', 'none'];
      const W = 1500, H = 2100;
      const src = base.layers.filter((l) => ['image', 'text', 'shape'].includes(l.kind));
      const card = structuredClone(base);
      card.canvas = { widthPx: W, heightPx: H, dpi: 300 };
      card.layers = [];
      for (let i = 0; i < 30; i++) {
        const l = structuredClone(src[i % src.length]);
        l.id = `perf${i}`; l.seed = 1000 + i; l.name = `${l.kind} ${i}`;
        l.transform = { ...l.transform, x: W * (0.12 + 0.76 * ((i * 37) % 17) / 17), y: H * (0.08 + 0.84 * ((i * 53) % 11) / 11), rotation: ((i % 7) - 3) * 0.12, scale: l.transform.scale * (l.kind === 'image' ? 0.55 : 0.8) };
        l.look = { ...(l.look ?? {}), glue: { ...(l.look?.glue ?? {}), type: glues[i % glues.length] } };
        l.elevationMm = l.elevationMm ?? 0;
        card.layers.push(l);
      }
      // legacyMirror (model/capture.ts) of the modes used here: the legacy fields must match or resolveCapture re-derives
      const mirror = (c) => {
        switch (c.mode) {
          case 'clean': return { mode: 'clean', vignette: c.clean.vignette, grain: c.clean.grain };
          case 'scanner': return { mode: 'scan', vignette: 0.1, grain: c.scanner.noise };
          case 'camera': return { mode: 'photo', vignette: c.camera.vignette, grain: c.camera.noise / 1.1328125 };
          case 'phone': return { mode: 'photo', vignette: c.phone.vignette, grain: 0.1 + 0.2 * c.phone.lowLight };
          case 'film': return { mode: 'photo', vignette: c.film.vignette, grain: c.film.grain * 0.6 };
          default: return { mode: 'photo', vignette: 0.2, grain: 0.2 };
        }
      };
      const withMode = (p, name) => {
        const c = structuredClone(baseCapture);
        c.mode = name === 'normal' ? 'camera' : name;
        const out = structuredClone(p);
        out.finish = { ...out.finish, ...mirror(c), capture: c };
        return out;
      };
      // build the 30-piece card once
      let t = performance.now();
      st.getState().setProject(card, { resetHistory: true });
      await e.whenIdle();
      const cardBuildMs = performance.now() - t;
      const settle = async () => {
        await e.whenIdle();
        for (let i = 0; i < 4; i++) await raf();
        for (let i = 0; i < 6 && e.renderer.settle(); i++) { e.frame(); sync(); await raf(); }
        for (let i = 0; i < 3; i++) { e.frame(); sync(); }
      };
      /** 15 ramp + 40 warm-up + 100 steady samples of one frame kind; wall ms (readback synced) and GPU ms per frame. */
      const measure = async (prep) => {
        for (let i = 0; i < 55; i++) { prep(); e.frame(); if (i % 11 === 10) sync(); }
        sync();
        const wall = [];
        const qs = [];
        for (let i = 0; i < 100; i++) {
          prep();
          const qy = tq ? gl.createQuery() : null;
          if (qy) gl.beginQuery(tq.TIME_ELAPSED_EXT, qy);
          const t0 = performance.now();
          e.frame();
          if (qy) gl.endQuery(tq.TIME_ELAPSED_EXT);
          sync();
          wall.push(performance.now() - t0);
          if (qy) qs.push(qy);
        }
        const gpu = [];
        let disjoint = false;
        if (tq) {
          for (let k = 0; k < 400 && !gl.getQueryParameter(qs[qs.length - 1], gl.QUERY_RESULT_AVAILABLE); k++) await sleep(5);
          disjoint = !!gl.getParameter(tq.GPU_DISJOINT_EXT);
          if (!disjoint) for (const qy of qs) if (gl.getQueryParameter(qy, gl.QUERY_RESULT_AVAILABLE)) gpu.push(gl.getQueryParameter(qy, gl.QUERY_RESULT) / 1e6);
          for (const qy of qs) gl.deleteQuery(qy);
        }
        return { wall, gpu, disjoint };
      };
      const modes = {};
      for (const name of order) {
        st.getState().setProject(withMode(card, name), { resetHistory: true });
        await settle();
        const acct = e.renderer.gpuAccounting();
        const kinds = {};
        kinds.static = await measure(() => {});
        kinds.capture = await measure(() => e.renderer.invalidateCapture());
        kinds.full = await measure(() => e.renderer.invalidate());
        await settle();
        const acct2 = e.renderer.gpuAccounting();
        modes[name] = { kinds, vram: { steadyBytes: acct2.steadyBytes, peakBytes: acct2.peakBytes, byKind: acct2.byKind, nativeBytes: e.renderer.nativeBytes(), steadyBytesBeforeFrames: acct.steadyBytes } };
      }
      // ---- NFR-085: full-card photo piece, back on the default (normal) look
      st.getState().setProject(withMode(card, 'normal'), { resetHistory: true });
      await settle();
      const img = base.layers.find((l) => l.kind === 'image');
      const asset = base.assets[img.sourceAssetId];
      const mk = (id, seed) => {
        const l = structuredClone(img);
        l.id = id; l.seed = seed; l.name = 'full-card photo';
        l.maskAssetId = null;
        l.crop = { ...l.crop, x: 0, y: 0, w: asset.width, h: asset.height };
        // cover the canvas: the larger side of the source at scale s must reach the 2100 px card height
        const s = H / (asset.width * l.sourceScale);
        l.transform = { ...l.transform, x: W / 2, y: H / 2, rotation: 0, scale: Math.max(s, W / (asset.width * l.sourceScale)) };
        l.look = { ...(l.look ?? {}), glue: { ...(l.look?.glue ?? {}), type: 'none' } };
        l.elevationMm = 0;
        return l;
      };
      const solo = (l) => { const p = withMode(card, 'normal'); p.layers = [l]; return p; };
      const buildMs = [];
      const buildOnce = async (p) => {
        const t0 = performance.now();
        st.getState().setProject(p, { resetHistory: true });
        await e.whenIdle();
        return performance.now() - t0;
      };
      // a blank card first (the previous 30-piece pieces gone), so the timed build is the photo piece alone
      const blank = withMode(card, 'normal'); blank.layers = [];
      await buildOnce(blank); await settle();
      const photoCold = await buildOnce(solo(mk('photo0', 7)));
      for (let i = 1; i <= 5; i++) { await buildOnce(blank); buildMs.push(await buildOnce(solo(mk(`photo${i}`, 7 + i)))); }
      const proj = e.getProject();
      const piecesInPhoto = e.renderInput(proj).layers.reduce((n, l) => n + (l.built?.pieces.length ?? 0), 0);
      // the same piece added to the settled 30-piece card
      const cardWith = withMode(card, 'normal'); cardWith.layers = [...card.layers, mk('photoAdd', 99)];
      await buildOnce(withMode(card, 'normal')); await settle();
      const addMs = await buildOnce(cardWith);
      return { renderer, gpuTimer: !!tq, cardBuildMs, modes, photo: { sourcePx: [asset.width, asset.height], coverScale: mk('x', 1).transform.scale, coldMs: photoCold, repeatMs: buildMs, piecesInPhoto, addToCardMs: addMs } };
    }, { order });
    return res;
  } finally {
    await browser.close();
  }
}

const runs = [];
let browserName = '';
for (let i = 0; i < RUNS; i++) {
  console.log(`run ${i + 1}/${RUNS} ...`);
  runs.push(await oneRun(i));
}
{
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: ARGS });
  browserName = `${b.browserType().name()} ${b.version()}`;
  await b.close();
}

// ---- aggregate: per run the median / p95 of the 100 steady samples; across runs the median of those
const agg = { browser: browserName, measured: new Date().toISOString(), renderer: runs[0].renderer, gpuTimer: runs[0].gpuTimer, runs: RUNS, modes: {}, photo: {}, cardBuildMs: r2(median(runs.map((r) => r.cardBuildMs))) };
for (const mode of MODES) {
  agg.modes[mode] = {};
  for (const kind of ['static', 'capture', 'full']) {
    const per = runs.map((r) => r.modes[mode].kinds[kind]);
    agg.modes[mode][kind] = {
      wallMedianMs: r2(median(per.map((s) => median(s.wall)))),
      wallP95Ms: r2(median(per.map((s) => q(s.wall, 0.95)))),
      wallP95WorstRunMs: r2(Math.max(...per.map((s) => q(s.wall, 0.95)))),
      gpuMedianMs: per.every((s) => s.gpu.length) ? r2(median(per.map((s) => median(s.gpu)))) : null,
      gpuP95Ms: per.every((s) => s.gpu.length) ? r2(median(per.map((s) => q(s.gpu, 0.95)))) : null,
      gpuSamples: per.map((s) => s.gpu.length),
      perRunWallMedianMs: per.map((s) => r2(median(s.wall))),
      perRunGpuMedianMs: per.map((s) => (s.gpu.length ? r2(median(s.gpu)) : null)),
    };
  }
  const v = runs[0].modes[mode].vram;
  agg.modes[mode].vramMB = { steady: r2(v.steadyBytes / 1048576), native: r2(v.nativeBytes / 1048576), byKindMB: Object.fromEntries(Object.entries(v.byKind).map(([k, b]) => [k, r2(b / 1048576)])) };
}
const ph = runs.map((r) => r.photo);
agg.photo = {
  sourcePx: ph[0].sourcePx, coverScale: r2(ph[0].coverScale), pieces: ph[0].piecesInPhoto,
  coldMs: r2(median(ph.map((p) => p.coldMs))), coldMsPerRun: ph.map((p) => r2(p.coldMs)),
  repeatMedianMs: r2(median(ph.flatMap((p) => p.repeatMs))), repeatMaxMs: r2(Math.max(...ph.flatMap((p) => p.repeatMs))),
  addToCardMs: r2(median(ph.map((p) => p.addToCardMs))), addToCardMsPerRun: ph.map((p) => r2(p.addToCardMs)),
};
// stage cost = look mode minus the clean mode of the same frame kind (GPU ms, whole frame; vhs/crt draw like clean plus the look in the present pass).
// The gated numbers are the ABSOLUTE whole-frame GPU time of a static VHS / CRT frame (an upper bound of the stage: it includes the desk and card present).
const d = (m, kind) => (agg.modes[m][kind].gpuMedianMs === null || agg.modes.clean[kind].gpuMedianMs === null ? null : r2(agg.modes[m][kind].gpuMedianMs - agg.modes.clean[kind].gpuMedianMs));
agg.stage = { vhsStageGpuMs: d('vhs', 'static'), crtFinalGpuMs: d('crt', 'static'), vhsStageGpuMsCapture: d('vhs', 'capture'), crtFinalGpuMsCapture: d('crt', 'capture'), vhsStageGpuMsFull: d('vhs', 'full'), crtFinalGpuMsFull: d('crt', 'full') };
agg.vhsStageGpuMs = agg.modes.vhs.static.gpuMedianMs;
agg.crtFinalGpuMs = agg.modes.crt.static.gpuMedianMs;
agg.photoPieceBuildMs = agg.photo.coldMs;

console.log(`\n${agg.renderer}; ${browserName}; ${RUNS} runs; 30-piece card build ${agg.cardBuildMs} ms; GPU timer ${agg.gpuTimer}`);
console.log('mode      kind     wall med  wall p95 | GPU med  GPU p95 | VRAM steady MB (native)');
for (const mode of MODES) {
  for (const kind of ['static', 'capture', 'full']) {
    const k = agg.modes[mode][kind];
    console.log(`${mode.padEnd(9)} ${kind.padEnd(8)} ${String(k.wallMedianMs).padStart(8)} ${String(k.wallP95Ms).padStart(9)} | ${String(k.gpuMedianMs).padStart(7)} ${String(k.gpuP95Ms).padStart(8)} | ${kind === 'static' ? `${agg.modes[mode].vramMB.steady} (${agg.modes[mode].vramMB.native})` : ''}`);
  }
}
console.log(`stage cost (GPU, mode - clean): ${JSON.stringify(agg.stage)}`);
console.log(`photo piece ${JSON.stringify(agg.photo)}`);

let code = 0;
if (opt('json', false) && opt('json', false) !== true) writeFileSync(String(opt('json')), JSON.stringify(agg, null, 2));
if (has('record')) {
  if (existsSync(GOLDEN) && !has('force')) throw new Error(`${GOLDEN} exists: pass --force to overwrite`);
  mkdirSync(dirname(GOLDEN), { recursive: true });
  const measured = { renderer: agg.renderer };
  for (const mode of MODES) for (const kind of ['static', 'capture', 'full']) {
    measured[`${mode}.${kind}.wallMedianMs`] = agg.modes[mode][kind].wallMedianMs;
    measured[`${mode}.${kind}.wallP95Ms`] = agg.modes[mode][kind].wallP95Ms;
    if (agg.modes[mode][kind].gpuMedianMs !== null) measured[`${mode}.${kind}.gpuMedianMs`] = agg.modes[mode][kind].gpuMedianMs;
  }
  for (const mode of MODES) measured[`${mode}.vramSteadyMB`] = agg.modes[mode].vramMB.steady;
  measured.photoColdMs = agg.photo.coldMs;
  measured.photoRepeatMedianMs = agg.photo.repeatMedianMs;
  measured.photoAddToCardMs = agg.photo.addToCardMs;
  measured.cardBuildMs = agg.cardBuildMs;
  writeFileSync(GOLDEN, JSON.stringify({
    schema: 1,
    about: 'Measured headless on this machine (ANGLE/D3D11, production build). Limits = recorded value x margin (+ slack on frame times); tests/budget/looks.mjs exits 1 when over a limit. Stage budgets (absolute) are NFR-123 / NFR-085.',
    recorded: new Date().toISOString(), margin: MARGIN, slackMs: SLACK_MS, absolute: ABS, measured, stage: agg.stage,
  }, null, 2) + '\n');
  console.log(`recorded -> ${GOLDEN}`);
} else if (existsSync(GOLDEN)) {
  const g = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  const flat = { cardBuildMs: agg.cardBuildMs, photoColdMs: agg.photo.coldMs, photoRepeatMedianMs: agg.photo.repeatMedianMs, photoAddToCardMs: agg.photo.addToCardMs };
  for (const mode of MODES) {
    flat[`${mode}.vramSteadyMB`] = agg.modes[mode].vramMB.steady;
    for (const kind of ['static', 'capture', 'full']) {
      flat[`${mode}.${kind}.wallMedianMs`] = agg.modes[mode][kind].wallMedianMs;
      flat[`${mode}.${kind}.wallP95Ms`] = agg.modes[mode][kind].wallP95Ms;
      if (agg.modes[mode][kind].gpuMedianMs !== null) flat[`${mode}.${kind}.gpuMedianMs`] = agg.modes[mode][kind].gpuMedianMs;
    }
  }
  if (g.measured.renderer !== agg.renderer) console.log(`WARNING: golden measured on "${g.measured.renderer}", this run on "${agg.renderer}"`);
  const bad = [];
  for (const [k, v] of Object.entries(flat)) {
    const gv = g.measured[k];
    if (gv === undefined) continue;
    const limit = /Mb$|MB$/.test(k) ? gv * 1.1 : Math.max(gv * g.margin, gv + (/\.full\.(wall|gpu)/.test(k) ? 4 : /\.(wall|gpu)/.test(k) ? g.slackMs : 0));
    if (v > limit) bad.push(`${k} ${v} is over the limit ${r2(limit)} (golden ${gv} x ${g.margin})`);
  }
  for (const [k, v] of Object.entries(g.absolute)) if (agg[k] !== null && agg[k] > v) bad.push(`${k} ${agg[k]} is over the NFR budget ${v}`);
  if (bad.length) { console.log('OVER BUDGET:\n  ' + bad.join('\n  ')); code = 1; } else console.log('looks gate: ok');
} else console.log(`no golden at ${GOLDEN}; run with --record`);
process.exit(code);


