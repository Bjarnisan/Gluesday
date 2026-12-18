#!/usr/bin/env node
/**
 * Gate G6 (zoom-out is calm) and gate G13 (pan stability), docs/ZOOM_TEXTURES.md.
 *
 *   node tests/zoom/shimmer.mjs [--dpr 1] [--out <dir>] [--before] [--quick]
 *
 * G6 half-pixel alias index: the picture panned by half a device px (store pan, like a user's drag) against the bilinear
 * prediction 0.5 (A(x) + A(x-1)) made from the picture at the original pan; index = RMS of the residual / std of the
 * picture. <= 0.10 for the card at zoom 0.03 .. 0.5, <= 0.12 for the desk (mat and table) at zoom 0.03 .. 0.25 (today the
 * desk reads 0.43, 0.31, 0.30, 0.155 at 0.03, 0.06, 0.1, 0.25 and the card 0.005 .. 0.06).
 * G6 mean luma of the desk constant within +-2 % across zoom 0.03 .. 0.7 (window 300 x 225 CSS px off the card).
 * G6 bare paper mean RGB over a fixed 100 x 100 canvas px window within +-0.7 levels across 21 zooms 0.03 .. 8.
 * G13 pan stability: a pan of whole device px moves the texture by exactly that: the shift measured by registration
 * (SSD over sub-pixel bilinear shifts of the original picture) equals the pan within 0.01 device px, and the 1-device-px
 * pan leaves a residual of ~0 against the integer-shifted original (noise stuck to the canvas). Today the desk is
 * analytic in screen space (exact) and the card is a magnified bilinear texture (not exact at scale < 1).
 */
import { join } from 'node:path';
import { SPOTS, canvasInfo, flag, grab, has, outDir, reporter, setView, withDemo } from './lib.mjs';
import { bil, luma, meanRgb, savePng } from './img.mjs';

const rep = reporter('shimmer');
const out = outDir('shimmer');
const dpr = Number(flag('dpr', 1));
const CARD = [750, 1050];
const before = { aliasIndex: {}, deskMeanLuma: {}, paperMeanRgb: {}, panShift: {} };
const sd = (a) => { let m = 0; for (const v of a) m += v; m /= a.length; let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / a.length); };

await withDemo({ width: 1600, height: 1000, dpr }, async (h) => {
  const { page } = h;
  const ci = await canvasInfo(page);
  const vw = ci.vw, vh = ci.vh;
  const sx = Math.round(vw / 2), sy = Math.round(vh / 2);
  /** The picture in a W x H device crop at the middle of the canvas after panning by (dx, dy) CSS px from `base`. */
  const frameAt = async (base, dx, dy, W, H) => {
    await page.evaluate(({ base, dx, dy }) => window.__store.getState().setUi({ panX: base.panX + dx, panY: base.panY + dy }), { base, dx, dy });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForTimeout(60);
    const img = await grab(page, Math.round((sx * dpr) - W / 2), Math.round((sy * dpr) - H / 2), W, H);
    return { img, L: luma(img), W, H };
  };
  const basePan = () => page.evaluate(() => { const v = window.__engine.getView(); return { panX: v.panX, panY: v.panY }; });

  // ---------------------------------------------------------------------------------------------- alias index
  const cases = [
    ...(has('quick') ? [0.03, 0.1, 0.5] : [0.03, 0.06, 0.1, 0.25, 0.5]).map((z) => ({ name: 'card', z, limit: 0.10, w: (z) => [Math.max(16, Math.min(240 * dpr, Math.floor(1500 * z * dpr * 0.8))), Math.max(16, Math.min(160 * dpr, Math.floor(2100 * z * dpr * 0.8)))], centre: () => CARD })),
    ...(has('quick') ? [0.03, 0.1, 0.25] : [0.03, 0.06, 0.1, 0.25, 0.5, 1]).map((z) => ({ name: 'desk', z, limit: z <= 0.25 ? 0.12 : null, w: () => [240 * dpr, 160 * dpr], centre: (z) => [-(120 / z) - 100, 1050] })),
  ];
  for (const c of cases) {
    const [W, H] = c.w(c.z).map((v) => v - (v % 2));
    const ctr = c.centre(c.z);
    await setView(page, c.z, ctr[0], ctr[1], sx, sy, { quietMs: 250 });
    const base = await basePan();
    const A = await frameAt(base, 0, 0, W, H);
    const Bd = await frameAt(base, 1 / dpr, 0, W, H); // one device px
    const Cd = await frameAt(base, 0.5 / dpr, 0, W, H); // half a device px
    const m = 4;
    let rInt = 0, rHalf = 0, n = 0;
    for (let y = m; y < H - m; y++) for (let x = m; x < W - m; x++) {
      const i = y * W + x;
      rInt += (Bd.L[i + 1] - A.L[i]) ** 2;
      rHalf += (Cd.L[i] - 0.5 * (A.L[i] + A.L[i - 1])) ** 2;
      n++;
    }
    const std = sd(A.L);
    const alias = Math.sqrt(rHalf / n) / Math.max(1e-6, std);
    const integer = Math.sqrt(rInt / n);
    (before.aliasIndex[c.name] ??= {})[c.z] = { alias: +alias.toFixed(3), std: +std.toFixed(2), residualIntegerShift: +integer.toFixed(3) };
    if (c.limit != null) rep.check('G6', `${c.name} half-pixel alias index at zoom ${c.z} (<= ${c.limit})`, alias <= c.limit, { alias, std, window: `${W}x${H}` });
    else rep.info('G6', `${c.name} half-pixel alias index at zoom ${c.z}`, { alias, std });
    if (!has('quick') && c.z === 0.1) savePng(join(out, `${c.name}-z${c.z}.png`), A.img);
  }

  // ---------------------------------------------------------------------------------------------- mean luma of the desk
  const dz = [0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7];
  const means = [];
  for (const z of has('quick') ? [0.03, 0.1, 0.3, 0.7] : dz) {
    const W = 300 * dpr, H = 225 * dpr;
    await setView(page, z, -(150 / z) - 100, 1050, sx, sy, { quietMs: 250 });
    const img = await grab(page, Math.round(sx * dpr - W / 2), Math.round(sy * dpr - H / 2), W, H);
    const L = luma(img);
    let mean = 0; for (const v of L) mean += v; mean /= L.length;
    means.push([z, mean]);
  }
  const mm = means.map((a) => a[1]).sort((a, b) => a - b)[Math.floor(means.length / 2)];
  const worst = Math.max(...means.map((a) => Math.abs(a[1] / mm - 1)));
  before.deskMeanLuma = { median: +mm.toFixed(2), worstRelative: +worst.toFixed(4), byZoom: Object.fromEntries(means.map(([z, v]) => [z, +v.toFixed(2)])) };
  rep.check('G6', 'desk mean luma constant across zoom 0.03 .. 0.7 (within 2 %)', worst <= 0.02, { worstRelative: worst, median: mm });

  // ---------------------------------------------------------------------------------------------- bare paper mean RGB
  const zs = [0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7, 1, 1.5, 2, 3, 4, 6, 8];
  const rgbs = [];
  const pc = SPOTS.paper.c;
  for (const z of has('quick') ? [0.03, 0.25, 1, 8] : zs) {
    const half = Math.min(Math.max(2, Math.round(50 * z * dpr)), Math.floor(Math.min(ci.cw, ci.ch) / 2) - 4);
    await setView(page, z, pc[0], pc[1], sx, sy, { quietMs: 250 });
    const W = 2 * half;
    const img = await grab(page, Math.round(sx * dpr - half), Math.round(sy * dpr - half), W, W);
    rgbs.push({ z, rgb: meanRgb(img), canvasPx: +(W / (z * dpr)).toFixed(1) });
  }
  const spread = [0, 1, 2].map((c) => (Math.max(...rgbs.map((r) => r.rgb[c])) - Math.min(...rgbs.map((r) => r.rgb[c]))) / 2);
  before.paperMeanRgb = { halfRangeLevels: spread.map((v) => +v.toFixed(2)), byZoom: Object.fromEntries(rgbs.map((r) => [r.z, r.rgb.map((v) => +v.toFixed(1))])), windowCanvasPx: rgbs.map((r) => r.canvasPx) };
  rep.check('G6', 'bare paper mean RGB within +-0.7 levels across zoom 0.03 .. 8', Math.max(...spread) <= 0.7, { halfRange: spread.map((v) => +v.toFixed(2)).join('/'), zooms: rgbs.length });

  // ---------------------------------------------------------------------------------------------- G13 pan stability
  const shiftOf = (A, B, W, H, expect) => {
    // registration: minimise the SSD of B(x) against A(x - t) over t around the expected shift (sub-pixel, bilinear)
    let best = null;
    for (let t = expect - 0.12; t <= expect + 0.12 + 1e-9; t += 0.01) {
      let s = 0;
      for (let y = 8; y < H - 8; y += 2) for (let x = 12; x < W - 12; x++) { const d = B[y * W + x] - bil(A, W, H, x - t, y); s += d * d; }
      if (!best || s < best.s) best = { t, s };
    }
    return best.t;
  };
  for (const [name, z, ctr] of [['card', 0.5, CARD], ['card', 1, SPOTS.paper.c], ['desk', 0.25, [-(120 / 0.25) - 100, 1050]], ['desk', 1, [-(120) - 100, 1050]]]) {
    if (has('quick') && z !== 1) continue;
    const W = 240 * dpr, H = 160 * dpr;
    await setView(page, z, ctr[0], ctr[1], sx, sy, { quietMs: 250 });
    const base = await basePan();
    const A = await frameAt(base, 0, 0, W, H);
    const step = 3 / dpr;
    const B = await frameAt(base, step, 0, W, H); // 3 device px
    const t = shiftOf(A.L, B.L, W, H, 3);
    (before.panShift[name] ??= {})[z] = { measuredShift: +t.toFixed(3), error: +(t - 3).toFixed(3) };
    rep.check('G13', `${name} at zoom ${z}: a 3 device px pan moves the texture by 3 +-0.01 px`, Math.abs(t - 3) <= 0.01, { measured: t, error: t - 3 });
  }
});

process.exitCode = rep.done({ crops: out }, { G6_G13: before });
