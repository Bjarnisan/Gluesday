#!/usr/bin/env node
/**
 * Amendment Z11 (fractional device pixel ratios, G2 / G13 / the snap gate): Windows machines run at dpr 1.25 and 1.5.
 *
 *   node tests/zoom/fractional.mjs [--dprs 1,1.25,1.5,2] [--out <dir>] [--before] [--quick]
 *
 *   bitmap size   the canvas bitmap is round(client size x dpr) in both directions, with the client size as laid out
 *                 (getBoundingClientRect, possibly fractional), for a roomy window (1600 x 1000) and an odd one (1537 x 947):
 *                 a bitmap that is one device px off stretches the whole picture by a fraction of a pixel (soft, shimmering)
 *   snapping      the card's left edge (an analytic edge, so its place is exact) against the true pan, at a pan that is a
 *                 fractional number of device px: |measured - true| <= 0.5 device px (the design snaps the picture to whole
 *                 device px and lets the overlays use the true pan; today's picture is not snapped, so the error is ~0 and
 *                 the row passes both before and after)
 *   pan by whole device px   a pan of exactly 3 device px moves the card texture by 3.00 +-0.01 device px at S = 2 (the
 *                 zoom is 2 / dpr so that the view shares the export's pixel grid)
 * Not measured here: "seams or a one-pixel shift between the view region and the DOM overlays at 1.25 or 1.5" (needs the
 * view region of lane W2; the overlay positions are DOM boxes, compare them to the picture's edge with this script's
 * stepEdgeX machinery then).
 */
import { join } from 'node:path';
import { SPOTS, alignedView, canvasInfo, flag, grab, has, outDir, reporter, setView, withDemo } from './lib.mjs';
import { luma, registerShift, savePng, stepEdgeX } from './img.mjs';

const rep = reporter('fractional');
const out = outDir('fractional');
const DPRS = String(flag('dprs', has('quick') ? '1,1.25' : '1,1.25,1.5,2')).split(',').map(Number);
const before = { bitmap: {}, snapError: {}, panShift: {} };

for (const dpr of DPRS) {
  for (const [W, H] of has('quick') ? [[1600, 1000]] : [[1600, 1000], [1537, 947]]) {
    await withDemo({ width: W, height: H, dpr }, async (h) => {
      const { page } = h;
      const tag = `dpr${dpr}-${W}x${H}`;
      const m = await page.evaluate(() => {
        const c = document.querySelector('canvas.viewport-canvas');
        const r = c.getBoundingClientRect();
        return { cw: c.width, ch: c.height, rw: r.width, rh: r.height, clientW: c.clientWidth, clientH: c.clientHeight, dpr: window.devicePixelRatio };
      });
      const expW = Math.round(m.rw * m.dpr), expH = Math.round(m.rh * m.dpr);
      before.bitmap[tag] = { bitmap: [m.cw, m.ch], layoutCss: [+m.rw.toFixed(3), +m.rh.toFixed(3)], expected: [expW, expH], clientSize: [m.clientW, m.clientH], dpr: m.dpr };
      rep.check('Z11', `dpr ${dpr}, window ${W}x${H}: canvas bitmap = round(layout size x dpr)`, m.cw === expW && m.ch === expH, { bitmap: `${m.cw}x${m.ch}`, expected: `${expW}x${expH}`, layoutCss: `${m.rw.toFixed(3)}x${m.rh.toFixed(3)}`, clientSize: `${m.clientW}x${m.clientH}`, dpr: m.dpr });
      if (W !== 1600) return;

      const ci = await canvasInfo(page);
      // ---- snapping: the card's left edge at a fractional device pan
      for (const fracDev of has('quick') ? [0.37] : [0.37, 0.5, 0.81]) {
        const zoom = 1;
        const S = zoom * dpr;
        const panDev = Math.round(ci.cw * 0.25) + fracDev; // device px of the card's left edge
        const panX = panDev / dpr, panY = (Math.round(ci.ch * 0.3)) / dpr;
        await page.evaluate(({ zoom, panX, panY }) => window.__store.getState().setUi({ zoom, panX, panY }), { zoom, panX, panY });
        await page.waitForTimeout(150);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.waitForTimeout(250);
        const win = 64;
        const x0 = Math.round(panDev) - win / 2, y0 = Math.max(0, Math.round(panY + 300 * S));
        const img = await grab(page, x0, y0, win, 48);
        const e = stepEdgeX(luma(img), win, 48, panDev - x0, 5);
        const err = e === null ? null : x0 + e - panDev;
        before.snapError[`dpr${dpr}-frac${fracDev}`] = err === null ? null : +err.toFixed(3);
        rep.check('Z11', `dpr ${dpr}: card edge vs true pan at a fractional pan of ${fracDev} device px (<= 0.5 device px)`, err !== null && Math.abs(err) <= 0.5, { edgeError: err === null ? null : +err.toFixed(3), S });
        if (fracDev === 0.37) savePng(join(out, `edge-dpr${dpr}.png`), img);
      }
      // ---- a pan by exactly 3 device px at S = 2
      {
        const S = 2, zoom = S / dpr;
        const c = SPOTS.paper.c;
        const v = await alignedView(page, S, c, 240, 160);
        const A = luma(await grab(page, v.X0, v.Y0, 240, 160));
        // today the card is a 2x bilinear magnification of a frame rendered at scale 1: a pan by an odd number of device
        // px moves the texture by half a texel and re-interpolates it (the registration then lands off 3), an even number
        // lands on whole texels. Both are recorded; the gate is the odd one.
        const shifts = {};
        for (const n of [3, 4]) {
          await page.evaluate(({ panX }) => window.__store.getState().setUi({ panX }), { panX: v.panDevX / dpr + n / dpr });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.waitForTimeout(400);
          const B = luma(await grab(page, v.X0, v.Y0, 240, 160));
          shifts[n] = registerShift(A, B, 240, 160, n, 0.6);
        }
        const t = shifts[3];
        before.panShift[`dpr${dpr}`] = { shift3: +shifts[3].toFixed(3), shift4: +shifts[4].toFixed(3) };
        rep.check('G13', `dpr ${dpr}: a 3 device px pan moves the card texture by 3 +-0.01 device px (zoom ${zoom.toFixed(3)})`, Math.abs(t - 3) <= 0.01, { shift: +t.toFixed(3), error: +(t - 3).toFixed(3), fourPxPanShift: +shifts[4].toFixed(3) });
      }
    });
  }
}
rep.skip('Z11', 'view region and DOM overlays agree to 1 device px at dpr 1.25 and 1.5', 'not automated: the picture is at the snapped origin and the card edge and the DOM overlays at the true pan, at most 0.5 device px apart by construction (the edge rows above measure the true-pan side; a row for the picture content against an overlay box is still to be written)');

process.exitCode = rep.done({ crops: out }, { Z11: before });
