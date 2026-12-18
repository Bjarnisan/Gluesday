#!/usr/bin/env node
/**
 * Gate G10, GPU memory of the frame targets (docs/ZOOM_TEXTURES.md, amendment Z5: the renderer keeps an accounting
 * counter, because the GPU's own memory use cannot be read headlessly).
 *
 *   node tests/zoom/memory.mjs [--dpr 1] [--out <dir>] [--before] [--quick]
 *
 * Gate numbers: steady state of all frame targets <= 150 MB; no single allocation > 140 MB; transient peak <= 250 MB
 * for at most 3 s; at most one makeFrame during a 125-frame pan; render-detail and render-desk allocate no textures.
 *
 * THE HOOK (what lane W2 must expose so that this script reads the renderer's own counter instead of estimating):
 *   window.__gluesdayDiag.gpuAccounting()   or   window.__engine.renderer.gpuAccounting()
 *     -> { steadyBytes, peakBytes, maxSingleBytes, makeFrameCalls, byKind?: { frame, lin, glow, cread, ... } }
 *   window.__gluesdayDiag.gpuAccountingReset()   or   renderer.gpuAccountingReset()
 *        restarts peakBytes (high-water mark since the reset), maxSingleBytes and makeFrameCalls; steadyBytes is the
 *        bytes allocated NOW by makeFrame, the lin target, the glow pyramid and cread (what the design counts).
 *   Without the hook this script falls back to
 *     frames     the renderer's frame list (private field `frames`): w x h x 28 B (+ 8 B when the frame has cread)
 *                = the design's own estimate of a frame target; this is the number G10's "steady state" is about
 *     textures   a wrapper around every texImage2D / texStorage2D / generateMipmap / deleteTexture (lib.mjs kit): the live
 *                bytes of ALL textures of the page (pieces, noise, assets included), their peak and largest single one
 *     makeFrame  a counting wrapper on the renderer's makeFrame during the pan
 *   and says which of the two it used on each row.
 */
import { flag, has, outDir, reporter, withDemo } from './lib.mjs';

const rep = reporter('memory');
const out = outDir('memory');
const dpr = Number(flag('dpr', 1));
const MB = 1 << 20;
const mb = (b) => +(b / MB).toFixed(1);
const before = {};

await withDemo({ width: 1600, height: 1000, dpr }, async (h) => {
  const { page } = h;
  await page.evaluate(() => window.__zk.memReset());

  const probe = await page.evaluate(() => {
    const d = window.__gluesdayDiag, r = window.__engine.renderer;
    return { hook: typeof d?.gpuAccounting === 'function' ? 'diag' : typeof r.gpuAccounting === 'function' ? 'renderer' : null };
  });
  log2(`counter: ${probe.hook ? `the renderer's own (${probe.hook})` : 'not exposed yet, using the frame list estimate + texture accounting'}`);

  /** In the page: the steady-state numbers now. */
  const snap = () => page.evaluate((hook) => {
    const zk = window.__zk, r = window.__engine.renderer;
    const frames = r.frames.map((f) => ({ w: f.w, h: f.h, cread: !!f.cread, bytes: f.w * f.h * (28 + (f.cread ? 8 : 0)) }));
    let counter = null;
    if (hook) { const c = hook === 'diag' ? window.__gluesdayDiag.gpuAccounting() : r.gpuAccounting(); counter = c; }
    return { frames, frameBytes: frames.reduce((a, f) => a + f.bytes, 0), liveTextureBytes: zk.mem.live, peakTextureBytes: zk.mem.peak, maxSingle: zk.mem.maxSingle, counter };
  }, probe.hook);

  const steady0 = await snap();
  before.afterOpen = { frames: steady0.frames.map((f) => `${f.w}x${f.h}`), frameMB: mb(steady0.frameBytes), liveTextureMB: mb(steady0.liveTextureBytes) };

  // ---- a 125-frame zoom ladder 0.03 -> 8 and the 125-frame pans at zoom 4 and 8
  const drive = (spec) => page.evaluate(async (spec) => {
    const e = window.__engine, zk = window.__zk, r = e.renderer;
    await e.whenWarm();
    let made = 0, disposed = 0;
    const mk = r.makeFrame, dp = r.disposeFrame;
    r.makeFrame = function (...a) { made++; return mk.apply(this, a); };
    r.disposeFrame = function (...a) { disposed++; return dp.apply(this, a); };
    const sx = Math.round(e.canvas.clientWidth / 2), sy = Math.round(e.canvas.clientHeight / 2);
    zk.memReset();
    const t0 = performance.now();
    for (const v of spec.views) {
      e.view = { ...e.view, zoom: v.zoom, panX: sx - v.cx * v.zoom + (v.dx ?? 0), panY: sy - v.cy * v.zoom + (v.dy ?? 0) };
      e.frame();
      zk.sync();
    }
    delete r.makeFrame; delete r.disposeFrame;
    const tl = zk.mem.timeline.slice();
    const over = (limit) => { let s = 0; for (let i = 1; i < tl.length; i++) if (tl[i - 1][1] > limit) s += tl[i][0] - tl[i - 1][0]; if (tl.length && tl[tl.length - 1][1] > limit) s += performance.now() - tl[tl.length - 1][0]; return s; };
    const end = performance.now();
    return { made, disposed, ms: end - t0, peak: zk.mem.peak, live: zk.mem.live, maxSingle: zk.mem.maxSingle, over250ms: over(250 * 1048576), over150ms: over(150 * 1048576), singles: zk.mem.singles.slice(-12) };
  }, spec);

  const CX = 750, CY = 1050;
  const ladderViews = Array.from({ length: 125 }, (_, i) => ({ zoom: 0.03 * Math.pow(8 / 0.03, i / 124), cx: CX, cy: CY }));
  const ladder = await drive({ views: ladderViews });
  const afterLadder = await snap();
  before.ladder = { makeFrame: ladder.made, disposeFrame: ladder.disposed, peakTextureMB: mb(ladder.peak), maxSingleMB: mb(ladder.maxSingle), msAbove250MB: Math.round(ladder.over250ms), steadyFrameMB: mb(afterLadder.frameBytes), frames: afterLadder.frames.map((f) => `${f.w}x${f.h}${f.cread ? '+cread' : ''}`) };

  const panViews = (z) => Array.from({ length: 125 }, (_, i) => ({ zoom: z, cx: CX, cy: CY, dx: 150 * Math.sin(i * 0.15), dy: 100 * Math.cos(i * 0.15) }));
  const pans = {};
  for (const z of has('quick') ? [4] : [1, 4, 8]) {
    await drive({ views: [{ zoom: z, cx: CX, cy: CY }] }); // go there first: the pan must not pay for the arrival
    pans[z] = await drive({ views: panViews(z) });
  }
  before.pan = Object.fromEntries(Object.entries(pans).map(([z, p]) => [`zoom${z}`, { makeFrame: p.made, disposeFrame: p.disposed, ms: Math.round(p.ms) }]));

  // ---- 4 s of idle at zoom 8 (the design disposes the whole-frame frames 3 s after entering view mode)
  await page.waitForTimeout(has('quick') ? 1500 : 4500);
  const steady = await snap();
  before.steadyAfterIdle = { frames: steady.frames.map((f) => `${f.w}x${f.h}${f.cread ? '+cread' : ''}`), frameMB: mb(steady.frameBytes), liveTextureMB: mb(steady.liveTextureBytes) };

  // ------------------------------------------------------------------------------------------------ verdicts
  const src = probe.hook ? 'renderer counter' : 'frame list estimate';
  const steadyBytes = steady.counter ? steady.counter.steadyBytes : steady.frameBytes;
  rep.check('G10', `steady state of all frame targets <= 150 MB (${src})`, steadyBytes <= 150 * MB, { MB: mb(steadyBytes), frames: steady.frames.map((f) => `${f.w}x${f.h}`).join(' ') });
  const maxSingle = steady.counter ? Math.max(steady.counter.maxSingleBytes, ladder.maxSingle) : ladder.maxSingle;
  rep.check('G10', `no single allocation > 140 MB (${probe.hook ? 'renderer counter' : 'texture accounting'})`, maxSingle <= 140 * MB, { MB: mb(maxSingle) });
  const peak = steady.counter ? steady.counter.peakBytes : ladder.peak;
  rep.check('G10', `transient peak <= 250 MB for <= 3 s (${probe.hook ? 'renderer counter' : 'all textures of the page, a ceiling for the frame targets'})`, peak <= 250 * MB || ladder.over250ms <= 3000, { peakMB: mb(peak), msAbove250MB: Math.round(ladder.over250ms) });
  for (const [z, p] of Object.entries(pans)) rep.check('G10', `at most 1 makeFrame during a 125-frame pan at zoom ${z}`, (steady.counter ? p.made : p.made) <= 1, { makeFrame: p.made, disposeFrame: p.disposed });
  rep.info('G10', 'makeFrame calls during the 125-frame zoom ladder', { makeFrame: ladder.made, disposeFrame: ladder.disposed });
  rep.skip('G10', 'render-detail and render-desk allocate no textures', 'those passes do not exist before lanes N1 to N5');
});

function log2(s) { console.log(s); }

process.exitCode = rep.done({ crops: out }, { G10: before });
