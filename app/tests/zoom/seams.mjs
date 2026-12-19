#!/usr/bin/env node
/**
 * Gate G5, no seams or pops (docs/ZOOM_TEXTURES.md).
 *
 *   node tests/zoom/seams.mjs [--s4] [--out <dir>] [--before] [--quick]
 *
 * Measured against today's code:
 *   export tile seams   renderToPixels at S = 2 (--s4: also 4) twice, once in a few tiles (the engine's usual max tile)
 *                       and once with the max tile forced small (Renderer.debugFlags.maxTile, 1024 / 1536 px): the two
 *                       images must agree (mean <= 0.01, max <= 2 LSB) and the mean brightness across every tile
 *                       boundary of the small-tile image must not step by more than 3 % of the mean luma beyond the
 *                       median step of the neighbouring lines (the "step at region and tile boundaries within 3 %" of G5)
 *   release after drag  the tree-edge crop rendered while interacting (today the scale is capped at 0.5) against the
 *                       settled render of the same view: RMS of the luma difference <= 1.0 level at zoom 1, 2, 4, 8
 *                       (today 2.8 to 3.25)
 *   paper repeat        informational: the highest normalised autocorrelation of the high-passed bare paper at lags
 *                       24 .. 400 device px at zoom 1 and 8 (a repeating noise tile shows as a ridge near 1)
 *   view recentre       (lane W2) a pan past the view frame's margin at zoom 4 dpr 1 re-renders the region elsewhere: where
 *                       the old and new regions overlap they agree to 1 LSB; the same at S = 16 (zoom 8, dpr 2) is the
 *                       region seam row (engine.readViewRegion())
 * SKIP with a reason: the table-on frame margin (W7), the glide residual (no reference definition; glide.mjs measures
 * the glide and the settle).
 */
import { join } from 'node:path';
import { SPOTS, alignedView, assertSpots, grab, has, log, outDir, reporter, waitRenderIdle, nextFrames, withDemo } from './lib.mjs';
import { diffStats, gauss, luma, savePng, diffImage } from './img.mjs';

const rep = reporter('seams');
const out = outDir('seams');
const before = { tileSeams: {}, releasePop: {}, paperRepeat: {} };

/** In the page: the export twice, with big and small tiles, the boundary steps of the small-tile image. */
async function tileExport(spec) {
  const e = window.__engine, r = e.renderer, RC = r.constructor;
  await e.whenWarm();
  const input = e.renderInput(e.project);
  const keep = RC.debugFlags.maxTile;
  const run = (mt) => {
    RC.debugFlags.maxTile = mt;
    try { const px = r.renderToPixels(input, spec.S); return { px, tiles: r.lastExport.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h })), apron: r.lastExport.apronPx }; }
    finally { RC.debugFlags.maxTile = keep; }
  };
  const A = run(4096), B = run(spec.small);
  const W = A.px.width, H = A.px.height;
  const a = A.px.data, b = B.px.data;
  let sum = 0, max = 0, over2 = 0, n = 0, worstAt = null;
  const xs = new Set(), ys = new Set();
  for (const t of B.tiles) { if (t.x > 0) xs.add(t.x); if (t.y > 0) ys.add(t.y); }
  const nearest = (v, set) => { let d = 1e9; for (const s of set) d = Math.min(d, Math.abs(v - s)); return d; };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      sum += d; n++;
      if (d > 2) over2++;
      if (d > max) { max = d; worstAt = [x, y]; }
    }
  }
  // boundary steps of the small-tile image: mean luma of the 4 px strip behind the line against the 4 px strip before it
  const lumaAt = (i) => 0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2];
  const colMean = new Float64Array(W), rowMean = new Float64Array(H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const l = lumaAt((y * W + x) * 4); colMean[x] += l / H; rowMean[y] += l / W; }
  let meanLuma = 0; for (let x = 0; x < W; x++) meanLuma += colMean[x] / W;
  const step = (m, c) => { let p = 0, q = 0; for (let k = 0; k < 4; k++) { p += m[c + k]; q += m[c - 1 - k]; } return (p - q) / 4; };
  const stepsFor = (m, set, len) => {
    const res = [];
    for (const bpos of set) {
      if (bpos < 6 || bpos > len - 6) continue;
      const own = Math.abs(step(m, bpos));
      const nb = [];
      for (let o = 8; o <= 200; o += 4) for (const sgn of [-1, 1]) { const c = bpos + sgn * o; if (c >= 6 && c <= len - 6 && !set.has(c)) nb.push(Math.abs(step(m, c))); }
      nb.sort((p, q) => p - q);
      const med = nb.length ? nb[nb.length >> 1] : 0;
      res.push({ at: bpos, step: own, median: med, excessPct: (100 * (own - med)) / meanLuma });
    }
    return res;
  };
  return { W, H, tilesBig: A.tiles.length, tilesSmall: B.tiles.length, apron: B.apron, mean: sum / n, max, over2, worstAt, worstDistToBoundary: worstAt ? Math.min(nearest(worstAt[0], xs), nearest(worstAt[1], ys)) : null, meanLuma, vertical: stepsFor(colMean, xs, W), horizontal: stepsFor(rowMean, ys, H) };
}

// ------------------------------------------------------------------------------------------------ export tile seams
await withDemo({ width: 1600, height: 1000, dpr: 1 }, async (h) => {
  const { page } = h;
  for (const [S, small] of has('s4') ? [[2, 1024], [4, 1536]] : [[2, 1024]]) {
    const res = await page.evaluate(tileExport, { S, small });
    const worstExcess = Math.max(0, ...[...res.vertical, ...res.horizontal].map((s) => s.excessPct));
    before.tileSeams[`S${S}`] = { size: `${res.W}x${res.H}`, tilesBig: res.tilesBig, tilesSmall: res.tilesSmall, apron: res.apron, mean: +res.mean.toFixed(4), max: res.max, over2: res.over2, worstStepExcessPct: +worstExcess.toFixed(3), boundaries: res.vertical.length + res.horizontal.length };
    rep.check('G5', `export S=${S}: ${res.tilesSmall} small tiles vs ${res.tilesBig} big tiles agree (mean <= 0.01, max <= 2 LSB)`, res.mean <= 0.01 && res.max <= 2, { mean: +res.mean.toFixed(4), max: res.max, over2: res.over2, worstAt: res.worstAt?.join(','), toBoundary: res.worstDistToBoundary, apron: res.apron });
    rep.check('G5', `export S=${S}: brightness step at the ${res.vertical.length + res.horizontal.length} tile boundaries within 3 % of the neighbouring median`, worstExcess <= 3, { worstExcessPct: +worstExcess.toFixed(3), meanLuma: +res.meanLuma.toFixed(1) });
  }
});

// ------------------------------------------------------------------------------------------------ release after drag
await withDemo({ width: 1600, height: 1000, dpr: 1 }, async (h) => {
  const { page } = h;
  await assertSpots(page, ['treeedge', 'paper']);
  const CW = 400, CH = 300;
  for (const z of has('quick') ? [1, 4] : [1, 2, 4, 8]) {
    const v = await alignedView(page, z, SPOTS.treeedge.edge.p, CW, CH);
    const settled = await grab(page, v.X0, v.Y0, CW, CH);
    await page.evaluate(() => { const e = window.__engine; e.setInteracting(true); e.requestRender(); });
    await nextFrames(page, 3);
    const during = await grab(page, v.X0, v.Y0, CW, CH);
    await page.evaluate(() => { const e = window.__engine; e.setInteracting(false); });
    await waitRenderIdle(page, { quietMs: 300 });
    const after = await grab(page, v.X0, v.Y0, CW, CH);
    const Ls = luma(settled), Ld = luma(during), La = luma(after);
    let ssd = 0, ssdAfter = 0;
    for (let i = 0; i < Ls.length; i++) { ssd += (Ld[i] - La[i]) ** 2; ssdAfter += (Ls[i] - La[i]) ** 2; }
    const rms = Math.sqrt(ssd / Ls.length);
    before.releasePop[`zoom${z}`] = { rmsLevels: +rms.toFixed(3), settledVsAfterRms: +Math.sqrt(ssdAfter / Ls.length).toFixed(3) };
    rep.check('G5', `release after drag at zoom ${z}: tree-edge crop RMS interacting vs settled <= 1.0 level (today 2.8 to 3.25)`, rms <= 1.0, { rms: +rms.toFixed(3), settledVsAfter: before.releasePop[`zoom${z}`].settledVsAfterRms });
    if (z === 4) { savePng(join(out, 'release-z4-interacting.png'), during); savePng(join(out, 'release-z4-settled.png'), after); savePng(join(out, 'release-z4-diffx16.png'), diffImage(during, after, 16)); }
  }

  // ---- paper repeat (informational)
  for (const z of [1, 8]) {
    // the window stays on the bare paper (clear radius 160 canvas px), so at zoom 1 it is small and only short lags are tested
    const W = Math.min(768, 2 * Math.floor((SPOTS.paper.clear * z - 8) / 2)), H = Math.min(512, W);
    const v = await alignedView(page, z, SPOTS.paper.c, W, H);
    const img = await grab(page, v.X0, v.Y0, W, H);
    const L = luma(img);
    const g = gauss(L, W, H, 4);
    const hp = new Float64Array(L.length);
    let m = 0; for (let i = 0; i < L.length; i++) { hp[i] = L[i] - g[i]; m += hp[i]; }
    m /= hp.length; for (let i = 0; i < hp.length; i++) hp[i] -= m;
    const x0 = 16, x1 = W - 16, y0 = 16, y1 = H - 16;
    let var0 = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) var0 += hp[y * W + x] ** 2;
    let best = { r: -1, lag: 0, axis: '' };
    const ac = (dx, dy) => { let s = 0, v1 = 0, v2 = 0; for (let y = y0; y < y1 - dy; y += 2) for (let x = x0; x < x1 - dx; x += 2) { const a = hp[y * W + x], b = hp[(y + dy) * W + x + dx]; s += a * b; v1 += a * a; v2 += b * b; } return s / Math.sqrt(v1 * v2 + 1e-9); };
    for (let lag = 24; lag <= Math.min(400, W / 2); lag += 4) { const rx = ac(lag, 0); if (rx > best.r) best = { r: rx, lag, axis: 'x' }; }
    for (let lag = 24; lag <= Math.min(240, H / 2); lag += 4) { const ry = ac(0, lag); if (ry > best.r) best = { r: ry, lag, axis: 'y' }; }
    before.paperRepeat[`zoom${z}`] = { maxAutocorrelation: +best.r.toFixed(3), atLagDevicePx: best.lag, axis: best.axis, lagCanvasPx: +(best.lag / z).toFixed(1) };
    rep.info('G5', `paper repeat index at zoom ${z} (highest high-pass autocorrelation over lags 24 .. 400 px)`, { r: +best.r.toFixed(3), lag: best.lag, axis: best.axis });
  }
});

// ------------------------------------------------------------------------------------------------ view region recentre
// Lane W2: a pan past the view frame's margin renders a new region; where the old and new regions overlap (same frame
// px, same S) the pixels must agree to 1 LSB (the region is the export's tile, so its content does not depend on where
// the region starts). Also the region seam row: the view region at S = 16 (zoom 8, dpr 2) is one tile, so its seams are
// export tile seams, checked against the export by equiv.mjs --s16; here the overlap of two S = 16 regions.
/** In the page: the overlap of the stored region (window.__zkRegionA) and the current one. */
function regionOverlap() {
  const A = window.__zkRegionA, B = window.__engine.readViewRegion();
  if (!A || !B) return { ok: false, why: 'no view region' };
  const x0 = Math.max(A.tileX, B.tileX), y0 = Math.max(A.tileY, B.tileY);
  const x1 = Math.min(A.tileX + A.width, B.tileX + B.width), y1 = Math.min(A.tileY + A.height, B.tileY + B.height);
  if (x1 <= x0 || y1 <= y0) return { ok: false, why: 'no overlap' };
  let max = 0, sum = 0, n = 0, over1 = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = ((y - A.tileY) * A.width + (x - A.tileX)) * 4, j = ((y - B.tileY) * B.width + (x - B.tileX)) * 4;
      for (let c = 0; c < 3; c++) { const d = Math.abs(A.data[i + c] - B.data[j + c]); if (d > max) max = d; sum += d; n++; if (d > 1) over1++; }
    }
  }
  return { ok: true, max, mean: sum / n, over1, overlap: `${x1 - x0}x${y1 - y0}`, moved: `${B.tileX - A.tileX},${B.tileY - A.tileY}`, S: [A.S, B.S] };
}
for (const [dpr, z] of has('quick') ? [[1, 4]] : [[1, 4], [2, 8]]) {
  await withDemo({ width: 1600, height: 1000, dpr }, async (h) => {
    const { page } = h;
    const S = z * dpr;
    const v = await alignedView(page, S, SPOTS.paper.c, 64, 64);
    await page.evaluate(() => { window.__zkRegionA = window.__engine.readViewRegion(); });
    // a pan of 700 device px right and 300 down (whole device px, so the view keeps the export grid), past any margin
    await page.evaluate(({ dx, dy }) => { const u = window.__store.getState().ui; window.__store.getState().setUi({ panX: u.panX - dx, panY: u.panY - dy }); }, { dx: 700 / dpr, dy: 300 / dpr });
    await nextFrames(page, 3);
    await waitRenderIdle(page, { quietMs: 300 });
    const r = await page.evaluate(regionOverlap);
    const label = dpr === 2 ? `region seams at S = ${S}: two view regions agree where they overlap (<= 1 LSB)` : `a pan recentre changes overlapping pixels by <= 1 LSB (zoom ${z}, dpr ${dpr})`;
    rep.check('G5', label, r.ok && r.max <= 1, { ...r, viewS: v.z * dpr });
    await page.evaluate(() => { window.__zkRegionA = null; });
  });
}
rep.skip('G5', 'no brightness step > 2 % along the table-on frame margin', 'measured after lane W7');
rep.skip('G5', 'zoom glide frame-to-frame residual never above +45 %', 'the design gives no reference definition; tests/zoom/glide.mjs measures the glide and the settle (G14)');

process.exitCode = rep.done({ crops: out }, { G5: before });
