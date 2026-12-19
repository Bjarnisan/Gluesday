#!/usr/bin/env node
/**
 * Gate G14, zoom glide and settle (docs/ZOOM_TEXTURES.md, lane W2: the view frame).
 *
 *   node tests/zoom/glide.mjs [--dprs 1,2] [--out <dir>] [--quick]
 *
 *   glide          the zoom grows by 1/13 octave every second frame for 24 steps (off the 1/8-octave grid) (anchored on the paper spot), as a fast wheel
 *                  does: every frame's region scale against the exact S = zoom x dpr: the stale region is never more than
 *                  1.09x away from S (1/8 octave; minified while gliding, magnified only by the budget's S_eff)
 *   settle         the exact render (region scale = S, not a draft) lands within 150 + 14 ms (+ one frame of rAF
 *                  latency) of the last zoom step
 *   1:1 after      after the settle the picture on the canvas IS the region's pixels (texelFetch 1:1, no resampling):
 *                  a 96 x 96 device px crop of the canvas equals the region at the snapped origin to 0 LSB
 *   drag           with `interacting` set at zoom 4 and 8 the region stays at S while the GPU keeps up (a fence per frame
 *                  decides; headless it always keeps up at these sizes)
 * Hooks: engine.onFrame, engine.lastResult (mode, region, exact, draft, devOrigin), engine.readViewRegion().
 */
import { SPOTS, alignedView, flag, grab, has, nextFrames, outDir, reporter, waitRenderIdle, withDemo } from './lib.mjs';

const rep = reporter('glide');
outDir('glide');
const DPRS = String(flag('dprs', has('quick') ? '1' : '1,2')).split(',').map(Number);
const STEP = 2 ** (1 / 8);
const numbers = {};

for (const dpr of DPRS) {
  // W2b D3 / W2c D3: at dpr 2 a 1204 x 889 css canvas (2408 x 1778 device px) does not fit the 4.5 Mpx budget with the reach kept (the tape tent and the edge-shadow ring: about 730 px per side at S = 16), so its S_eff is
  // below S by design (Z18 table); this gate is about the glide, the settle and the drag at full S, so it uses a device canvas that fits at S = 16 (408 x 578 at dpr 2)
  await withDemo({ width: dpr >= 2 ? 600 : 1600, height: dpr >= 2 ? 400 : 1000, dpr }, async (h) => {
    const { page } = h;
    const S0 = 1.5;
    await alignedView(page, S0, SPOTS.paper.c, 64, 64);
    // ---- the glide: 24 frames, x 2^(1/16) each, the view centre fixed
    const g = await page.evaluate(async ({ dpr }) => {
      const e = window.__engine, store = window.__store;
      const rec = [];
      const off = e.onFrame(() => {
        const r = e.lastResult, z = e.view.zoom;
        rec.push({ t: performance.now(), S: z * dpr, mode: r?.mode ?? null, scale: r?.region?.scale ?? null, exact: !!r?.exact, draft: !!r?.draft });
      });
      const c = document.querySelector('canvas.viewport-canvas');
      const cx = c.clientWidth / 2, cy = c.clientHeight / 2;
      let lastEvent = 0;
      for (let i = 0; i < 24; i++) {
        const u = store.getState().ui;
        const z1 = u.zoom * 2 ** (1 / 13);
        const px = (cx - u.panX) / u.zoom, py = (cy - u.panY) / u.zoom; // canvas point under the centre
        store.getState().setUi({ zoom: z1, panX: cx - px * z1, panY: cy - py * z1 });
        lastEvent = performance.now();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      }
      // wait for the settle (up to 1 s)
      const t0 = performance.now();
      while (performance.now() - t0 < 1000) {
        const last = rec[rec.length - 1];
        if (last && last.t > lastEvent && last.exact && !last.draft) break;
        await new Promise((r) => setTimeout(r, 5));
      }
      off?.();
      return { rec, lastEvent };
    }, { dpr });
    const glide = g.rec.filter((f) => f.t <= g.lastEvent + 20 && f.mode === 'view');
    let worst = 1, worstAt = null;
    for (const f of glide) {
      const k = Math.max(f.scale / f.S, f.S / f.scale);
      if (k > worst) { worst = k; worstAt = f; }
    }
    const renders = new Set(glide.map((f) => f.scale)).size;
    rep.check('G14', `dpr ${dpr}: glide 24 steps x 2^(1/13): stale region never more than 1.09x from S`, glide.length > 0 && worst <= STEP + 1e-9, { worst: +worst.toFixed(4), frames: glide.length, scales: renders, at: worstAt ? `S ${worstAt.S.toFixed(3)} region ${worstAt.scale?.toFixed(3)}` : null });
    const exactF = g.rec.find((f) => f.t > g.lastEvent && f.exact && !f.draft);
    const lag = exactF ? exactF.t - g.lastEvent : null;
    rep.check('G14', `dpr ${dpr}: the exact render lands within 150 + 14 ms (+ one 16.7 ms frame) of the last zoom step`, lag !== null && lag <= 150 + 14 + 16.7, { ms: lag === null ? null : +lag.toFixed(1) });
    numbers[`dpr${dpr}`] = { worst: +worst.toFixed(4), glideFrames: glide.length, distinctScales: renders, settleMs: lag === null ? null : +lag.toFixed(1) };

    // ---- 1:1 after the settle: the canvas shows the region's pixels
    await waitRenderIdle(page, { quietMs: 300 });
    const W = 96;
    const reg = await page.evaluate(({ W }) => {
      const e = window.__engine, r = e.lastResult, v = e.readViewRegion();
      if (!r || r.mode !== 'view' || !v) return null;
      const c = document.querySelector('canvas.viewport-canvas');
      const X0 = Math.round(c.width / 2) - W / 2, Y0 = Math.round(c.height / 2) - W / 2;
      const ox = X0 - r.devOrigin[0] - v.tileX, oy = Y0 - r.devOrigin[1] - v.tileY;
      const out = new Array(W * W * 4);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) out[(y * W + x) * 4 + k] = v.data[((oy + y) * v.width + ox + x) * 4 + k];
      return { X0, Y0, data: out, exact: r.exact, draft: r.draft, scale: r.region.scale, S: e.view.zoom * window.devicePixelRatio };
    }, { W });
    if (!reg) rep.check('G14', `dpr ${dpr}: after the settle the canvas is the region 1:1`, false, { why: 'no view region' });
    else {
      const img = await grab(page, reg.X0, reg.Y0, W, W);
      let max = 0;
      for (let i = 0; i < W * W * 4; i += 4) for (let k = 0; k < 3; k++) max = Math.max(max, Math.abs(img.data[i + k] - reg.data[i + k]));
      rep.check('G14', `dpr ${dpr}: after the settle the canvas is the region 1:1 (texelFetch, 0 LSB, region scale = S)`, max === 0 && reg.exact && !reg.draft, { maxLsb: max, regionScale: +reg.scale.toFixed(4), S: +reg.S.toFixed(4) });
    }

    // ---- drag at zoom 4 and 8: full resolution while the GPU keeps up
    for (const z of [4, 8]) {
      await alignedView(page, z * dpr, SPOTS.paper.c, 64, 64);
      const d = await page.evaluate(async () => {
        const e = window.__engine, store = window.__store;
        e.setInteracting(true);
        const got = [];
        for (let i = 0; i < 12; i++) {
          const u = store.getState().ui;
          store.getState().setUi({ panX: u.panX + 3 });
          await new Promise((r) => requestAnimationFrame(() => r()));
          await new Promise((r) => requestAnimationFrame(() => r()));
          const r = e.lastResult;
          got.push({ scale: r?.region?.scale ?? null, S: e.view.zoom * window.devicePixelRatio, slow: e.gpuBusy });
        }
        e.setInteracting(false);
        return got;
      });
      const full = d.filter((f) => f.scale !== null && Math.abs(f.scale - f.S) < 1e-9).length;
      rep.check('G14', `dpr ${dpr}: a drag at zoom ${z} keeps the region at full S while the GPU keeps up`, full === d.length, { fullFrames: `${full}/${d.length}`, gpuBusy: +Math.max(...d.map((f) => f.slow)).toFixed(3) });
      await nextFrames(page, 2);
    }
  });
}

process.exitCode = rep.done({}, { G14: numbers });
