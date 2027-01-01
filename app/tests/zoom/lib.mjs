/**
 * Shared harness for the zoom gate scripts (docs/ZOOM_TEXTURES.md, lane N6): headless Edge through playwright-core
 * against the running Vite dev server, a page-side kit (window.__zk) for the things the app does not expose, the
 * argument parser, the PASS / FAIL / SKIP reporter and the golden-file helpers.
 *
 * Needs the dev server on http://localhost:5173 (--base to change). NEVER drives the desktop app's browser pane: every
 * script starts its own headless browser. The Vite HMR websocket is cut (other work edits source files live and a
 * full reload would wipe the page mid-measurement); pass --hmr to keep it.
 *
 * The page-side kit window.__zk is installed by an init script, so it survives reloads:
 *   mem            live / peak texture bytes and the largest single allocation (every texImage2D / texStorage2D /
 *                  generateMipmap / deleteTexture of the page is counted; GPU memory cannot be read headlessly, so
 *                  this is the allocation accounting gate G10 uses until the renderer exposes its own counter)
 *   sync()         waits for the GPU (1-pixel readback)
 *   exportRegion(o) renders ONE export tile exactly like Renderer.renderToPixels does (same planCapture, same apron,
 *                  same aligned origin, same global glow prepass) for any scale, and returns the crop as PNG base64.
 *                  This is the "export side" of the view-equals-export gates (a whole-frame export at 8x would be
 *                  12000 x 16800 px).
 *   canvasPng(x,y,w,h) a device-px rectangle of the viewport canvas as PNG base64
 */
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { decodePng } from './img.mjs';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const APP_DIR = resolve(HERE, '..', '..');
export const GOLDEN_DIR = join(HERE, 'golden');

// ------------------------------------------------------------------------------------------------ arguments
const argv = process.argv.slice(2);
export const flag = (k, d = null) => {
  const i = argv.indexOf(`--${k}`);
  if (i < 0) return d;
  const v = argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
export const has = (k) => argv.includes(`--${k}`);
export const num = (k, d) => {
  const v = flag(k, null);
  return v === null || v === true ? d : Number(v);
};
export const BASE = String(flag('base', 'http://localhost:5173')).replace(/\/$/, '');
export const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Folder for crops and per-script JSON: --out <dir> (default <tmp>/gluesday-zoom). */
export function outDir(script) {
  const d = resolve(String(flag('out', join(tmpdir(), 'gluesday-zoom'))), script);
  mkdirSync(d, { recursive: true });
  return d;
}

// ------------------------------------------------------------------------------------------------ small maths
export const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
export const quantile = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN;
};
export const stat = (a, d = 2) => {
  const f = (v) => +v.toFixed(d);
  return { n: a.length, median: f(median(a)), p95: f(quantile(a, 0.95)), max: f(Math.max(...a)), mean: f(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)) };
};
export const r3 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);
export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ------------------------------------------------------------------------------------------------ reporter
/** An error that must not be retried (a wrong assumption, not a flaky page). */
export class GateError extends Error {}

/**
 * One script's PASS / FAIL / SKIP lines. `done()` prints the totals, writes <out>/<script>.json, merges the numbers into
 * golden/before-numbers.json when --before is given, and sets the exit code (1 on any FAIL).
 */
export function reporter(script) {
  const rows = [];
  const fmt = (n) => (n == null ? '' : '  ' + Object.entries(n).map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(4) : JSON.stringify(v)}`).join(' '));
  const add = (status, gate, name, numbers) => {
    rows.push({ status, gate, name, numbers: numbers ?? null });
    console.log(`${status.padEnd(4)} ${gate} ${name}${fmt(numbers)}`);
  };
  const rep = {
    rows,
    pass: (gate, name, numbers) => add('PASS', gate, name, numbers),
    fail: (gate, name, numbers) => add('FAIL', gate, name, numbers),
    skip: (gate, name, why) => add('SKIP', gate, `${name}: ${why} (SKIP)`),
    info: (gate, name, numbers) => add('info', gate, name, numbers),
    check: (gate, name, ok, numbers) => add(ok ? 'PASS' : 'FAIL', gate, name, numbers),
    /** @param {object} [extra] written to the json; @param {Record<string, unknown>} [before] merged into before-numbers.json under its gate key */
    done(extra = {}, before = null) {
      const fails = rows.filter((r) => r.status === 'FAIL').length;
      const passes = rows.filter((r) => r.status === 'PASS').length;
      const skips = rows.filter((r) => r.status === 'SKIP').length;
      console.log(`${script}: ${passes} PASS, ${fails} FAIL, ${skips} SKIP`);
      const dir = outDir(script);
      writeFileSync(join(dir, `${script}.json`), JSON.stringify({ script, passes, fails, skips, rows, ...extra }, null, 1));
      if (before && has('before')) recordBefore(before);
      process.exitCode = fails ? 1 : 0;
      return fails ? 1 : 0;
    },
  };
  return rep;
}

/** Merges { Gxx: {...numbers} } into golden/before-numbers.json (the baseline the build lanes must beat). */
export function recordBefore(obj) {
  mkdirSync(GOLDEN_DIR, { recursive: true });
  const f = join(GOLDEN_DIR, 'before-numbers.json');
  const cur = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  for (const [k, v] of Object.entries(obj)) cur[k] = v;
  cur._meta = { ...(cur._meta ?? {}), note: 'BEFORE numbers of the zoom gates (docs/ZOOM_TEXTURES.md), measured against the tree before any zoom-texture lane landed. Written by the scripts with --before.', updated: new Date().toISOString().slice(0, 10) };
  writeFileSync(f, JSON.stringify(cur, null, 1) + '\n');
  log(`before-numbers.json updated: ${Object.keys(obj).join(', ')}`);
}
export function readGolden(name) {
  const f = join(GOLDEN_DIR, name);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

// ------------------------------------------------------------------------------------------------ page kit
/** Runs in the page before any app script (init script). Must not reference anything outside itself. */
function installKit() {
  if (window.__zk) return;
  const zk = (window.__zk = {});
  // ---- texture accounting -------------------------------------------------------------------------------------
  const G = WebGL2RenderingContext;
  const bpp = new Map([
    [G.RGBA8, 4], [G.RGBA, 4], [G.RGB8, 3], [G.RGB, 3], [G.RG8, 2], [G.R8, 1], [G.RGBA16F, 8], [G.RGB16F, 6], [G.RG16F, 4], [G.R16F, 2],
    [G.RGBA32F, 16], [G.RGB32F, 12], [G.RG32F, 8], [G.R32F, 4], [G.SRGB8_ALPHA8, 4], [G.SRGB8, 3], [G.R11F_G11F_B10F, 4], [G.RGB10_A2, 4],
    [G.RGBA32UI, 16], [G.RGBA16UI, 8], [G.RGBA8UI, 4], [G.R32UI, 4], [G.RG32UI, 8], [G.DEPTH_COMPONENT24, 4], [G.DEPTH_COMPONENT16, 2], [G.DEPTH24_STENCIL8, 4],
    [G.LUMINANCE, 1], [G.LUMINANCE_ALPHA, 2], [G.ALPHA, 1],
  ]);
  const mem = (zk.mem = { live: 0, peak: 0, maxSingle: 0, count: 0, timeline: [], singles: [] });
  const tex = new WeakMap(); // WebGLTexture -> { bytes, w, h, fmt, mip }
  const bound = new WeakMap(); // context -> { unit, map }
  const st = (gl) => { let s = bound.get(gl); if (!s) bound.set(gl, (s = { unit: 0, map: new Map() })); return s; };
  const stamp = () => { if (mem.timeline.length < 20000) mem.timeline.push([performance.now(), mem.live]); };
  const setBytes = (t, w, h, fmt, levels) => {
    const prev = tex.get(t);
    if (prev) mem.live -= prev.bytes;
    const b = (bpp.get(fmt) ?? 4) * w * h;
    const bytes = levels > 1 ? Math.round((b * 4) / 3) : b;
    tex.set(t, { bytes, w, h, fmt, mip: levels > 1 });
    mem.live += bytes;
    mem.count++;
    if (mem.live > mem.peak) mem.peak = mem.live;
    if (bytes > mem.maxSingle) mem.maxSingle = bytes;
    if (bytes >= 4 << 20 && mem.singles.length < 400) mem.singles.push({ t: Math.round(performance.now()), w, h, fmt, bytes });
    stamp();
  };
  const wrap = (name, fn) => { const o = G.prototype[name]; G.prototype[name] = function () { try { fn(this, arguments); } catch {} return o.apply(this, arguments); }; };
  wrap('activeTexture', (gl, a) => { st(gl).unit = a[0]; });
  wrap('bindTexture', (gl, a) => { st(gl).map.set(`${st(gl).unit}:${a[0]}`, a[1]); });
  const cur = (gl, target) => st(gl).map.get(`${st(gl).unit}:${target}`);
  wrap('texImage2D', (gl, a) => {
    const t = cur(gl, a[0]);
    if (!t || a[1] !== 0) return;
    if (a.length >= 9) setBytes(t, a[3], a[4], a[2], 1);
    else if (a.length >= 6 && a[5] && a[5].width) setBytes(t, a[5].width, a[5].height, a[2], 1);
  });
  wrap('texStorage2D', (gl, a) => { const t = cur(gl, a[0]); if (t) setBytes(t, a[3], a[4], a[2], a[1]); });
  wrap('generateMipmap', (gl, a) => {
    const t = cur(gl, a[0]);
    const r = t && tex.get(t);
    if (r && !r.mip) { mem.live -= r.bytes; r.bytes = Math.round((r.bytes * 4) / 3); r.mip = true; mem.live += r.bytes; if (mem.live > mem.peak) mem.peak = mem.live; stamp(); }
  });
  wrap('deleteTexture', (gl, a) => { const r = a[0] && tex.get(a[0]); if (r) { mem.live -= r.bytes; tex.delete(a[0]); stamp(); } });
  zk.memReset = () => { mem.peak = mem.live; mem.maxSingle = 0; mem.count = 0; mem.timeline.length = 0; mem.singles.length = 0; stamp(); };

  // ---- small helpers --------------------------------------------------------------------------------------------
  const eng = () => window.__engine;
  zk.sync = () => { const gl = eng().renderer.kit.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };
  const b64 = (u) => { let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); };
  zk.b64 = b64;
  zk.pngB64 = async (data, w, h) => {
    const off = new OffscreenCanvas(w, h);
    const id = new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, w * h * 4), w, h);
    off.getContext('2d').putImageData(id, 0, 0);
    return b64(new Uint8Array(await (await off.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  };
  zk.canvasPng = async (x, y, w, h) => {
    const c = document.querySelector('canvas.viewport-canvas');
    const off = new OffscreenCanvas(w, h);
    const g = off.getContext('2d');
    g.fillStyle = '#f0f'; g.fillRect(0, 0, w, h);
    g.drawImage(c, x, y, w, h, 0, 0, w, h);
    return b64(new Uint8Array(await (await off.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  };
  zk.env = () => {
    const e = eng(), gl = e.renderer.kit.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null, maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE), floatTargets: !!e.renderer.floatTargets, canvas: [e.canvas.width, e.canvas.height], client: [e.canvas.clientWidth, e.canvas.clientHeight], dpr: window.devicePixelRatio };
  };
  zk.frames = () => eng().renderer.frames.map((f) => ({ w: f.w, h: f.h, cread: !!f.cread }));
  zk.layout = async () => { const caps = await import('/src/render/capture/caps.ts'); const l = caps.layoutOf(eng().project); return { frameRect: [...l.frameRect], sceneRect: [...l.sceneRect], imageRect: l.imageRect ? [...l.imageRect] : null, presentAs: l.presentAs, surround: l.surround }; };

  /**
   * ONE export tile, exactly like Renderer.renderToPixels: planCapture, apronFor, 64-aligned rendered origin, the
   * whole-frame glow prepass, then the crop (x0, y0, w, h in frame px at scale S) read back as PNG.
   *   o = { S, x0, y0, w, h, capture?: CaptureSettings (overrides the project's), shift?: px added to the rendered origin
   *         (an origin that is NOT a multiple of the alignment), apron?: override, wholeRegion?: return the region too }
   * S must make frameW * S an integer (S = 1, 2, 4, 8, 16 for the 1500 px demo card) so that the export and the region
   * share one pixel grid. Returns { png, rx, ry, rw, rh, apron, fullW, fullH } or { error }.
   */
  zk.exportRegion = async (o) => {
    const e = eng(), r = e.renderer, gl = r.kit.gl;
    const caps = await import('/src/render/capture/caps.ts');
    const plan = await import('/src/render/capture/plan.ts');
    let project = e.project;
    if (o.capture) {
      const cm = await import('/src/model/capture.ts');
      project = { ...project, finish: cm.withCapture(project.finish, o.capture) };
    }
    const input = e.renderInput(project);
    const layout = caps.layoutOf(project);
    const fr = layout.frameRect;
    const full = caps.exportSize(project, o.S);
    const fullW = full.w, fullH = full.h;
    const sx = fullW / (fr[2] - fr[0]), sy = fullH / (fr[3] - fr[1]);
    const pl = plan.planCapture(project, caps.renderedCapture(project), sx, sx, { export: true, tiled: true });
    if (pl.raster) return { error: 'native raster capture: no region path' };
    const pxPerMm = project.canvas.dpi / 25.4;
    const align = pl.alignPx;
    const SCENE_REACH_MM = 3.5; // Renderer.ts SCENE_REACH_MM = FROST_MAX_MM
    const apron = o.apron ?? plan.apronFor(SCENE_REACH_MM + pl.reachMm, pxPerMm, sx, Math.max(pl.glowLevels, plan.gatherLevel(pl.reachMm * pxPerMm * sx)), align);
    const rx = Math.floor((o.x0 - apron) / align) * align + (o.shift ?? 0);
    const ry = Math.floor((o.y0 - apron) / align) * align + (o.shift ?? 0);
    const rw = Math.ceil((o.x0 + o.w + apron - rx) / align) * align;
    const rh = Math.ceil((o.y0 + o.h + apron - ry) / align) * align;
    const frames = new Map();
    const frameOf = (w, h) => { const k = `${w}x${h}`; let f = frames.get(k); if (!f) frames.set(k, (f = r.makeFrame(w, h))); return f; };
    try {
      const glow = pl.globalGlow ? r.glowPrepass(input, fr, pl.globalGlow.scale, fullW, fullH, frameOf) : null;
      const reg = { cx0: fr[0] + rx / sx, cy0: fr[1] + ry / sy, cx1: fr[0] + (rx + rw) / sx, cy1: fr[1] + (ry + rh) / sy, w: rw, h: rh, scale: sx, tileX: rx, tileY: ry, fullW, fullH };
      const f = frameOf(rw, rh);
      const info = r.drawScene(input, reg, f);
      r.runCapture(input, reg, f, info, glow);
      const marks = r.marksFor(input);
      if (marks.data.length > 0) {
        const mx = rw / (reg.cx1 - reg.cx0), my = rh / (reg.cy1 - reg.cy0);
        r.optical().marks(f.out, marks.data, marks.key, [mx, my, -reg.cx0 * mx, -reg.cy0 * my]);
      }
      f.out.bind();
      const buf = new Uint8Array(o.w * o.h * 4);
      gl.readPixels(o.x0 - rx, o.y0 - ry, o.w, o.h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      for (let i = 3; i < buf.length; i += 4) buf[i] = 255;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      zk.lastRaw = { buf, w: o.w, h: o.h };
      return { png: await zk.pngB64(buf, o.w, o.h), rx, ry, rw, rh, apron, fullW, fullH, sx, planReachMm: pl.reachMm, align, tiles: null };
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const f of frames.values()) r.disposeFrame(f);
    }
  };
}

// ------------------------------------------------------------------------------------------------ browser
export const LEVEL_KEY = 'gluesday.ui.level';
/** GLUESDAY_ANGLE=<backend> (d3d11 is the default; swiftshader, d3d11on12, gl, vulkan...) is for tests/diag only: the gates are recorded on d3d11. */
// (GLUESDAY_BROWSER = the path of another Chromium, where there is no Edge)
const BROWSER_ARGS = ['--ignore-gpu-blocklist', `--use-angle=${process.env.GLUESDAY_ANGLE || 'd3d11'}`, '--enable-unsafe-swiftshader'];

/**
 * Fresh headless Edge + context + page. o = { width, height, dpr, hmr }. Returns { browser, context, page, errors,
 * close }. `errors` collects console errors and page errors. The "All settings" interface level is stored so the UI
 * is the full one (the level never affects pixels; it only keeps panel layouts the same from run to run).
 */
export async function launch(o = {}) {
  const width = o.width ?? 1600, height = o.height ?? 1000;
  const browser = await chromium.launch({ ...(process.env.GLUESDAY_BROWSER ? { executablePath: process.env.GLUESDAY_BROWSER } : { channel: 'msedge' }), headless: true, args: BROWSER_ARGS });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: o.dpr ?? 1, acceptDownloads: false });
  if (!o.hmr && !has('hmr')) await context.routeWebSocket(new RegExp(`:${new URL(BASE).port || 80}`), () => {});
  await context.addInitScript(({ key, text }) => { try { if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, text); } catch { /* blocked storage */ } }, { key: LEVEL_KEY, text: JSON.stringify({ v: 1, level: 'all' }) });
  await context.addInitScript(installKit);
  await context.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by the zoom gates"}' }));
  await context.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"project writes blocked by the zoom gates"}' })));
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  const t0 = Date.now();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${((Date.now() - t0) / 1000).toFixed(1)}s [console.error] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => errors.push(`${((Date.now() - t0) / 1000).toFixed(1)}s [pageerror] ${e.message.slice(0, 300)}`));
  return { browser, context, page, errors, close: () => browser.close().catch(() => {}) };
}

export async function nextFrames(page, n = 2) {
  await page.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
}

/**
 * Waits until the engine has nothing left to do: every layer built, no frame queued, the settle timer run, no idle
 * program compiling, for `quietMs` with no new frame. Returns { ok, ms, frames }.
 */
export async function waitRenderIdle(page, o = {}) {
  const quietMs = o.quietMs ?? 350, timeout = o.timeout ?? 90000;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const r = await page.evaluate(async ({ quietMs, timeout }) => {
    const e = window.__engine, store = window.__store;
    if (!e || !store) throw new Error('window.__engine / __store missing (dev server? ?demo=1?)');
    if (!e.__zkHooked) { e.__zkHooked = true; e.__zkFrames = 0; e.__zkLast = 0; e.onFrame(() => { e.__zkFrames++; e.__zkLast = performance.now(); }); }
    const t0 = performance.now(), f0 = e.__zkFrames;
    const busy = () => {
      const s = e.getStatus(), rd = e.renderer;
      return e.project !== store.getState().project || s.warming || s.building > 0 || e.raf !== 0 || e.settleTimer !== 0 || !!(rd && rd.idlePending && rd.idlePending.size) || !!store.getState().ui.busy;
    };
    await e.whenWarm();
    let quiet = performance.now();
    while (performance.now() - t0 < timeout) {
      await e.whenIdle();
      if (busy()) quiet = performance.now();
      else if (performance.now() - Math.max(quiet, e.__zkLast) >= quietMs) return { ok: true, ms: Math.round(performance.now() - t0), frames: e.__zkFrames - f0 };
      await new Promise((r) => setTimeout(r, 40));
    }
    return { ok: false, ms: Math.round(performance.now() - t0), frames: e.__zkFrames - f0 };
  }, { quietMs, timeout });
  if (!r.ok) throw new Error(`waitRenderIdle timed out after ${r.ms} ms`);
  return r;
}

/** Loads the demo card (?demo=1&ids=fixed: deterministic ids, seeds and placement) and waits for the first full render. */
export async function openDemo(page, o = {}) {
  const q = new URLSearchParams({ demo: '1', ids: 'fixed' });
  if (o.theme) q.set('theme', o.theme);
  if (o.style) q.set('style', o.style);
  await page.goto(`${BASE}/?${q}${o.extra ? `&${o.extra}` : ''}`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => {
    const s = window.__store?.getState();
    return !!(s && window.__engine && window.__projectIO?.factory && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
  }, null, { timeout: o.openTimeout ?? 75000 }); // a good load takes about 10 s; a stale optimised-deps load (HMR is cut) never finishes: retry sooner
  const later = await page.$('.pp-restore .pp-x');
  if (later) await later.click().catch(() => {});
  return waitRenderIdle(page, { timeout: o.timeout ?? 120000 });
}

/**
 * Brings the GPU driver to its steady state before a gate that compares BYTES (identity, bare card). On the NVIDIA D3D11 driver
 * of the gate machine the capture programs ('render-capture-util', 'render-capture') run in three code variants over a page's
 * first seconds of use: the variant of the first draws (A), a transient variant that arrives at a random moment (~2 to ~30 renders
 * after the first full-size use) and lasts for a few seconds of work (B), and the steady variant after enough work (A again,
 * bit-identical to the first). The variants differ in the last bit of float32 maths (about 0.2 % of the half-float texels of the
 * 'lin' target differ by one ulp, 885 isolated 1-LSB pixels in the 8-bit output of a bare card). Nothing in the app state differs
 * between them (same GL commands, same input bytes; tests/diag/lin-state.mjs, render-state.mjs, gpu-phase.mjs; SwiftShader gives
 * ONE answer), so a gate that measures inside the transient window is a coin flip. This runs the real pipeline (whole frames at
 * scale 1, then exports) until the steady variant is reached, lets the GPU drain, and waits. Measured: 24 renders + 1 export + 1.5 s
 * gave the steady variant on 14 of 14 fresh pages (tests/diag/render-state.mjs --warm), 3 renders + export gave it on 12 of 12 only
 * after 3 repeats. o = { renders = 24, exports = 1, pauseMs = 1500, scale = 1 }: scale is the one the gate then measures at (the drivers variant is per program and use, so a gate that exports at 0.25 settles at 0.25).
 */
export async function settleGpu(page, o = {}) {
  await page.evaluate(async ({ renders, exports, pauseMs, scale }) => {
    const e = window.__engine, r = e.renderer;
    await e.whenWarm();
    await e.whenIdle();
    const input = e.renderInput(e.project);
    // (the finished picture first: a program that comes later, the full piece shader of a halftone, would be measured unsettled)
    const { drawWhole } = await import('/src/render/onItsWay.ts');
    await drawWhole(() => r, () => { r.invalidate(); r.render(input, scale); }, { again: 5, limitMs: 120000 });
    for (let i = 0; i < renders; i++) { r.invalidate(); r.render(input, scale); }
    for (let i = 0; i < exports; i++) r.renderToPixels(input, scale);
    await r.kit.gpuIdle();
    await new Promise((res) => setTimeout(res, pauseMs));
    e.requestRender();
  }, { renders: o.renders ?? 24, exports: o.exports ?? 1, pauseMs: o.pauseMs ?? 1500, scale: o.scale ?? 1 });
  await waitRenderIdle(page, { quietMs: 500 });
}

const RETRYABLE = /Execution context was destroyed|Target page, context or browser has been closed|Target closed|navigation|Cannot find context|timed out|Timeout|net::|__engine|__store|__zk|browser has been closed|Protocol error|Page crashed|ECONNREFUSED/i;

/**
 * Launches, opens the demo and runs fn(h); retries the whole thing (fresh browser) when the page was lost to a reload,
 * a timeout or a launch failure. A GateError is never retried. o = { width, height, dpr, theme, attempts, setup }.
 * o.setup(h) runs after the demo is idle (probe projects) and before fn. o.settle (true or the options of settleGpu) then
 * runs the settle burn-in: byte-comparing gates pass it.
 */
export async function withDemo(o, fn) {
  const attempts = o.attempts ?? 4;
  for (let a = 1; ; a++) {
    let h = null;
    try {
      h = await launch(o);
      await openDemo(h.page, o);
      if (o.setup) await o.setup(h);
      if (o.settle) await settleGpu(h.page, o.settle === true ? {} : o.settle);
      return await fn(h);
    } catch (err) {
      if (err instanceof GateError || a >= attempts || !RETRYABLE.test(String(err?.message ?? err))) throw err;
      log(`attempt ${a} failed (${String(err.message).split('\n')[0].slice(0, 140)}): retrying with a fresh browser`);
      await sleep(2000);
    } finally {
      if (h) await h.close();
    }
  }
}

// ------------------------------------------------------------------------------------------------ driving the view
/**
 * Sets zoom and pan so that canvas point (cx, cy) sits at CSS (sx, sy) of the viewport canvas, then waits until the engine
 * is idle. (The view comes from the store, like a user's wheel and drag; the Viewport hands it to the engine.)
 */
export async function setView(page, zoom, cx, cy, sx, sy, o = {}) {
  await page.evaluate(({ zoom, cx, cy, sx, sy }) => window.__store.getState().setUi({ zoom, panX: sx - cx * zoom, panY: sy - cy * zoom }), { zoom, cx, cy, sx, sy });
  await nextFrames(page, 3);
  if (o.fast) { await page.waitForTimeout(o.fast); return; }
  await waitRenderIdle(page, { quietMs: o.quietMs ?? 300, timeout: 90000 });
}

/**
 * Puts canvas point c (snapped so that (c - frame origin) x S is a whole number of frame pixels) under an INTEGER device
 * pixel at the middle of the canvas, at S = zoom x dpr, and waits until idle. A viewport crop of cw x ch device px at
 * (X0, Y0) then shows exactly the frame pixels (x0.., y0..) of an export at scale S: viewport and export share one pixel
 * grid, so they can be compared pixel by pixel. cw and ch must be even. Returns { z, ci, cx, cy, X0, Y0, x0, y0, panDevX, panDevY }.
 */
export async function alignedView(page, S, c, cw, ch, o = {}) {
  const ci = await canvasInfo(page);
  const dpr = ci.dpr;
  const fr = (await page.evaluate(() => window.__zk.layout())).frameRect;
  const z = S / dpr;
  const cx = fr[0] + Math.round((c[0] - fr[0]) * S) / S, cy = fr[1] + Math.round((c[1] - fr[1]) * S) / S;
  const sxDev = Math.round(ci.cw / 2), syDev = Math.round(ci.ch / 2);
  const panX = (sxDev - cx * S) / dpr, panY = (syDev - cy * S) / dpr;
  await page.evaluate(({ z, panX, panY }) => window.__store.getState().setUi({ zoom: z, panX, panY }), { z, panX, panY });
  await nextFrames(page, 3);
  if (o.fast) await page.waitForTimeout(o.fast);
  else await waitRenderIdle(page, { quietMs: o.quietMs ?? 300 });
  const X0 = sxDev - cw / 2, Y0 = syDev - ch / 2;
  return { z, ci, cx, cy, X0, Y0, x0: Math.round((cx - fr[0]) * S) + (X0 - sxDev), y0: Math.round((cy - fr[1]) * S) + (Y0 - syDev), panDevX: sxDev - cx * S, panDevY: syDev - cy * S, frameRect: fr };
}

/** Viewport canvas geometry: { vw, vh (CSS), dpr, cw, ch (device) }. */
export async function canvasInfo(page) {
  return page.evaluate(() => { const c = document.querySelector('canvas.viewport-canvas'); return { vw: c.clientWidth, vh: c.clientHeight, cw: c.width, ch: c.height, dpr: window.devicePixelRatio }; });
}

/** A device-px rectangle of the viewport canvas as a decoded RGBA image. */
export async function grab(page, x, y, w, h) {
  const b64 = await page.evaluate(({ x, y, w, h }) => window.__zk.canvasPng(x, y, w, h), { x, y, w, h });
  return decodePng(Buffer.from(b64, 'base64'));
}

/** A crop of the export at scale S (see __zk.exportRegion): decoded RGBA plus the region info. */
export async function exportCrop(page, o) {
  const r = await page.evaluate((o) => window.__zk.exportRegion(o), o);
  if (r.error) return { error: r.error };
  const { png, ...info } = r;
  return { img: decodePng(Buffer.from(png, 'base64')), info };
}

// ------------------------------------------------------------------------------------------------ demo spots
/**
 * Sample spots on the demo card (canvas px at 300 dpi, card 1500 x 2100, ?demo=1&ids=fixed). c = crop centre, m = the
 * metrics-window centre (inside the surface), id = what hitTest must return there (null = bare card paper), clear =
 * radius (canvas px) around m that lies fully inside the surface. edge: a straight stretch of the cut line (p point,
 * d tangent, n outward normal, len, all canvas px). Checked against hitTest at the start of every script that uses them
 * (assertSpots), so a changed demo layout fails loudly instead of measuring the wrong thing.
 */
export const SPOTS = {
  paper:    { label: 'bare card paper', c: [1200, 760], m: [1200, 760], id: null, clear: 160 },
  felt:     { label: 'green felt tree interior', c: [660, 1204], m: [660, 1204], id: 'l3', clear: 222 },
  tape:     { label: 'masking tape film', c: [1080, 1071], m: [1080, 1071], id: 'l5', clear: 94 },
  star:     { label: 'gold star', c: [1107, 369], m: [1107, 369], id: 'l1', clear: 57 },
  glue:     { label: 'glue smear', c: [418, 1602], m: [418, 1602], id: 'l2', clear: 58 },
  lettering: { label: 'lettering (stem of the E)', c: [292.9, 1830.1], m: [308, 1829.8], id: 'l6', clear: 14, edge: { p: [292.9, 1830.1], d: [-0.0296, -0.9996], n: [-0.9996, 0.0296], len: 123 } },
  treeedge: { label: 'tree cut edge (outline + rim)', c: [417.2, 991.7], m: [417.2, 991.7], id: 'l3', clear: 0, edge: { p: [417.22, 991.72], d: [0.7312, -0.6821], n: [-0.6821, -0.7312], len: 233 } },
  tapeend:  { label: 'masking tape torn end', c: [891.4, 1139.8], m: [891.4, 1139.8], id: 'l5', clear: 0, edge: { p: [891.4, 1139.8], d: [0.343, 0.939], n: [-0.939, 0.343], len: 189 } },
};
export async function assertSpots(page, keys = Object.keys(SPOTS)) {
  const got = await page.evaluate((spots) => Object.fromEntries(Object.entries(spots).map(([k, p]) => [k, window.__engine.hitTest(p[0], p[1], { includeLocked: true })])), Object.fromEntries(keys.map((k) => [k, SPOTS[k].m])));
  const bad = keys.filter((k) => (got[k] ?? null) !== SPOTS[k].id);
  if (bad.length) throw new GateError(`the demo card no longer matches the spot table: ${bad.map((k) => `${k} hits ${got[k]} (expected ${SPOTS[k].id})`).join('; ')}`);
}
