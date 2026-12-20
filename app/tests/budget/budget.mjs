#!/usr/bin/env node
/**
 * Headless budget measurements for the demo card (docs/REQUIREMENTS.md NFR-085, 086, 089, 118, 120, 121, 123).
 *
 *   node tests/budget/budget.mjs              measure and compare with golden/budget.json (exit 1 when over budget)
 *   node tests/budget/budget.mjs --record     measure and write golden/budget.json (--force to overwrite)
 *   node tests/budget/budget.mjs --no-compile skip the shader compile bench (it takes about a minute)
 *   node tests/budget/budget.mjs --base URL   dev server (default http://localhost:5173; it must already run)
 *   node tests/budget/budget.mjs --headed     show the browser
 *
 * What is measured, in the demo card (/?demo=1, window.__engine, window.__store):
 *   - timeToFirstCardMs   page navigation start -> the demo project is in the store, the renderer warm-up is done
 *                         and one frame was drawn (NFR-089, budget 5 s). The dev server transpiles on the fly, so this
 *                         is slower than a production build; the dev server's module cache is warm after a first run.
 *   - staticFrame*        Engine.frame() called back to back with an unchanged project and view, each followed by
 *                         gl.finish() so the GPU work is inside the time (NFR-085 budget 50 ms, NFR-086 16.7 ms).
 *   - gpu*                Renderer.gpuAccounting(): bytes held by frame targets (the engine's own VRAM estimate; it
 *                         does not count piece textures, so it is a lower bound) (NFR-118, 120, 123 VRAM rows).
 *   - compile*            tests/zoom/compilebench.mjs medians (cold compile + link of render-piece / table / present),
 *                         and the table / piece ratio (NFR-093, 118, 120, 123).
 * Headless Edge here picked ANGLE/D3D11 on the machine's GPU (the renderer string is recorded in the golden). Numbers
 * from another machine or a software renderer are not comparable.
 * The golden file records the renderer string; a different renderer only warns. Limits = golden x margin, and
 * the absolute budgets of the NFR rows where they can be judged on this renderer.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const require = createRequire(join(APP, 'package.json'));
const { chromium } = require('playwright-core');

const argv = process.argv.slice(2);
const has = (k) => argv.includes(`--${k}`);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const GOLDEN = resolve(String(opt('golden', join(HERE, 'golden', 'budget.json'))));
const FRAMES = 60;
/** Margin over the recorded golden before a regression is flagged (software GL on a shared machine is noisy). */
const MARGIN = 2.0;
/** Absolute budgets from the NFR rows; null = cannot be judged headless. */
// timeToFirstCardMs is NOT an absolute gate: on the Vite dev server it includes on-the-fly transpiling (budget 5 s is for a
// production build); it is only held to golden x margin.
const ABS = { staticFrameMedianMs: 50, dirtyFrameMedianMs: 50 };

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const r2 = (v) => Math.round(v * 100) / 100;

async function measurePage() {
  const browser = await chromium.launch({ channel: 'msedge', headless: !has('headed'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await ctx.routeWebSocket(/:5173/, () => {});
    await ctx.route(/\/api\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 300)));
    const t0 = Date.now();
    await page.goto(`${BASE}/?demo=1&ids=fixed&theme=kraft`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => {
      const s = window.__store?.getState();
      return !!(s && window.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
    }, null, { timeout: 120000 });
    await page.evaluate(() => window.__engine.whenWarm());
    // one frame drawn and finished
    await page.evaluate(
      () =>
        new Promise((r) => {
          let k = 0;
          const f = () => (++k >= 3 ? r() : requestAnimationFrame(f));
          requestAnimationFrame(f);
        }),
    );
    const timeToFirstCardMs = Date.now() - t0;
    await page.evaluate(() => window.__engine.whenIdle?.());
    const out = await page.evaluate((FRAMES) => {
      const e = window.__engine;
      const gl = e.gl;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
      const proj = e.getProject();
      const c = e.canvas;
      // gl.finish() does not wait on ANGLE/D3D11: a 1 px readback forces the GPU to complete the frame
      const px = new Uint8Array(4);
      const sync = (g) => g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
      const frameMs = [];
      for (let i = 0; i < 5; i++) e.frame(); // warm
      sync(gl);
      for (let i = 0; i < FRAMES; i++) {
        const t = performance.now();
        e.frame();
        sync(gl);
        frameMs.push(performance.now() - t);
      }
      // dirty redraws: the view is nudged by a pixel each time, so the renderer cannot reuse the last result
      const v0 = e.getView();
      const dirtyMs = [];
      for (let i = 0; i < 5; i++) {
        e.view = { ...v0, panX: v0.panX + i };
        e.frame();
      }
      sync(gl);
      for (let i = 0; i < FRAMES; i++) {
        e.view = { ...v0, panX: v0.panX + (i % 2 ? 3 : 7) + i };
        const t = performance.now();
        e.frame();
        sync(gl);
        dirtyMs.push(performance.now() - t);
      }
      e.view = v0;
      e.frame();
      const acct = e.renderer.gpuAccounting();
      return { renderer, layers: proj.layers.length, canvas: [c.width, c.height], frameMs, dirtyMs, acct };
    }, FRAMES);
    const sorted = [...out.frameMs].sort((a, b) => a - b);
    return {
      renderer: out.renderer,
      browser: `${browser.browserType().name()} ${browser.version()}`,
      layers: out.layers,
      canvas: out.canvas,
      timeToFirstCardMs,
      staticFrameMedianMs: r2(median(out.frameMs)),
      staticFrameP95Ms: r2(sorted[Math.floor(sorted.length * 0.95)]),
      staticFrameMinMs: r2(sorted[0]),
      dirtyFrameMedianMs: r2(median(out.dirtyMs)),
      dirtyFrameP95Ms: r2([...out.dirtyMs].sort((a, b) => a - b)[Math.floor(out.dirtyMs.length * 0.95)]),
      gpuSteadyBytes: out.acct.steadyBytes,
      gpuPeakBytes: out.acct.peakBytes,
      gpuByKind: out.acct.byKind,
    };
  } finally {
    await browser.close();
  }
}

function measureCompile() {
  const tmp = join(tmpdir(), `gluesday-budget-compile-${process.pid}.json`);
  const r = spawnSync(process.execPath, [join(APP, 'tests', 'zoom', 'compilebench.mjs'), '--runs', '5', '--json', tmp, '--base', BASE], { encoding: 'utf8', cwd: APP });
  if (r.status !== 0 || !existsSync(tmp)) throw new Error('compilebench failed: ' + (r.stdout + r.stderr).slice(-600));
  const j = JSON.parse(readFileSync(tmp, 'utf8'));
  const res = j.results;
  return {
    compileRenderPieceMs: res['render-piece'].median,
    compileRenderTableMs: res['render-table'].median,
    compileRenderPresentMs: res['render-present'].median,
    compileTableOverPiece: r2(res['render-table'].median / res['render-piece'].median),
    compileHlslFsPiece: res['render-piece'].hlslFs,
    compileRenderer: j.env.renderer,
  };
}

const fmtB = (b) => `${(b / 1048576).toFixed(1)} MB`;
let code = 0;
try {
  console.log(`budget: demo card at ${BASE}, ${FRAMES} static redraws`);
  const m = await measurePage();
  console.log(`renderer ${m.renderer}; ${m.browser}; canvas ${m.canvas.join('x')}; ${m.layers} layers`);
  if (!has('no-compile')) Object.assign(m, measureCompile());
  console.log(`time to first card   ${m.timeToFirstCardMs} ms (NFR-089 budget 5000 ms is for a production build; this is the dev server)`);
  console.log(`static redraw        median ${m.staticFrameMedianMs} ms, p95 ${m.staticFrameP95Ms}, min ${m.staticFrameMinMs} (budgets 50 / 16.7)`);
  console.log(`dirty redraw (pan)  median ${m.dirtyFrameMedianMs} ms, p95 ${m.dirtyFrameP95Ms}`);
  console.log(`frame-target memory  steady ${fmtB(m.gpuSteadyBytes)}, peak ${fmtB(m.gpuPeakBytes)} ${JSON.stringify(m.gpuByKind)}`);
  if (m.compileRenderPieceMs !== undefined) console.log(`cold compile         piece ${m.compileRenderPieceMs} ms, table ${m.compileRenderTableMs} ms, present ${m.compileRenderPresentMs} ms, table/piece ${m.compileTableOverPiece}`);

  if (has('record')) {
    if (existsSync(GOLDEN) && !has('force')) throw new Error(`${GOLDEN} exists: pass --force to overwrite`);
    const doc = {
      schema: 1,
      about: 'Measured headless on this machine (software/ANGLE GL, NOT an RTX 3080). Limits are the recorded value x margin; tests/budget/budget.mjs exits 1 when a measurement is over its limit.',
      recorded: new Date().toISOString(),
      margin: MARGIN,
      absolute: ABS,
      measured: m,
    };
    mkdirSync(dirname(GOLDEN), { recursive: true });
    writeFileSync(GOLDEN, JSON.stringify(doc, null, 2) + '\n');
    console.log(`recorded -> ${GOLDEN}`);
  } else {
    if (!existsSync(GOLDEN)) throw new Error(`no golden at ${GOLDEN}; run with --record`);
    const g = JSON.parse(readFileSync(GOLDEN, 'utf8'));
    if (g.measured.renderer !== m.renderer) console.log(`WARNING: golden measured on "${g.measured.renderer}", this run on "${m.renderer}"`);
    const bad = [];
    const lim = (key, ratio = g.margin) => {
      if (m[key] === undefined || g.measured[key] === undefined) return;
      // frame times of ~1 ms are timer-noise dominated: allow 3 ms of slack on top of the ratio
      const limit = Math.max(g.measured[key] * ratio, /^(static|dirty)Frame/.test(key) ? g.measured[key] + 3 : 0);
      if (m[key] > limit) bad.push(`${key} ${m[key]} is over the limit ${r2(limit)} (golden ${g.measured[key]} x ${ratio})`);
    };
    for (const k of ['timeToFirstCardMs', 'staticFrameMedianMs', 'staticFrameP95Ms', 'dirtyFrameMedianMs', 'dirtyFrameP95Ms', 'compileRenderPieceMs', 'compileRenderTableMs', 'compileRenderPresentMs']) lim(k);
    lim('gpuSteadyBytes', 1.1);
    lim('gpuPeakBytes', 1.1);
    lim('compileTableOverPiece', 1.25);
    for (const [k, v] of Object.entries(g.absolute)) if (m[k] > v) bad.push(`${k} ${m[k]} is over the NFR budget ${v}`);
    if (bad.length) {
      console.log('OVER BUDGET:\n  ' + bad.join('\n  '));
      code = 1;
    } else console.log('budget gate: ok');
  }
} catch (e) {
  console.error(String(e?.stack ?? e));
  code = 2;
}
process.exit(code);

