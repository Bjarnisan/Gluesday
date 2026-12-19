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
 *   overlay agreement (W2b D6, dpr 1.25 and 1.5)   the view picture (at the snapped device origin) against the DOM selection
 *                 outline of a piece (at the true pan): the offset between the outline's box centre and the centroid of the
 *                 piece's pixels must not move by more than 1 device px between a whole-device-px pan and fractional ones.
 *                 NEGATIVE CONTROL: Renderer.debugFlags.viewSnapOffset = 1.5 (a broken snap) turns the row red.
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
      // ---- W2b D6: the picture (at the SNAPPED origin) against a DOM overlay (at the true pan) at fractional dpr
      // The selection outline of the gold star (an SVG path in the overlay, placed with the true pan) against the star's pixels in
      // the view frame (placed at devOrigin = round(true pan)): the centre of the outline's DOM box against the centroid of the
      // pixels that differ from the paper. Their offset is a constant of the shape (the box centre is not the centroid); what the
      // row measures is that it does not move with the pan: the offset at fractional pans minus the offset at a whole-device-px pan
      // must stay <= 1 device px (analytically <= 0.5 for the snap, plus the 1 px quantum of the centroid of a hard mask).
      // The NEGATIVE CONTROL shifts the picture by 1.5 device px (Renderer.debugFlags.viewSnapOffset: a broken snap) and must be red.
      if (dpr === 1.25 || dpr === 1.5) {
        const S = 2, zoom = S / dpr;
        await page.evaluate(() => window.__store.getState().select(['l1']));
        const measure = async (panDevX, panDevY, snapOffset) => {
          await page.evaluate(({ zoom, panX, panY, snapOffset }) => {
            window.__engine.renderer.constructor.debugFlags.viewSnapOffset = snapOffset;
            window.__store.getState().setUi({ zoom, panX, panY });
          }, { zoom, panX: panDevX / dpr, panY: panDevY / dpr, snapOffset });
          await page.waitForTimeout(450);
          const ov = await page.evaluate(() => {
            const e = document.querySelector('svg.vp-overlay .vp-sel-line');
            const b = e.getBoundingClientRect(), c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect(), d = window.devicePixelRatio;
            return { l: (b.left - c.left) * d, t: (b.top - c.top) * d, r: (b.right - c.left) * d, b: (b.bottom - c.top) * d, dev: window.__engine.lastResult.devOrigin, mode: window.__engine.lastResult.mode };
          });
          const x0 = Math.floor(ov.l - 40), y0 = Math.floor(ov.t - 40), w = Math.ceil(ov.r - ov.l + 80), hh = Math.ceil(ov.b - ov.t + 80);
          const L = luma(await grab(page, x0, y0, w, hh));
          const edge = []; for (let x = 0; x < w; x++) edge.push(L[x], L[(hh - 1) * w + x]);
          edge.sort((a, b) => a - b);
          const bg = edge[edge.length >> 1];
          let sw = 0, sx = 0, sy = 0;
          for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const m = Math.abs(L[y * w + x] - bg) > 25 ? 1 : 0; sw += m; sx += m * (x + 0.5); sy += m * (y + 0.5); }
          return { dx: x0 + sx / sw - (ov.l + ov.r) / 2, dy: y0 + sy / sw - (ov.t + ov.b) / 2, area: sw, mode: ov.mode, dev: ov.dev };
        };
        const px = Math.round(ci.cw / 2 - 1110 * S), py = Math.round(ci.ch / 2 - 357 * S);
        const base = await measure(px, py, 0);
        const rows = {};
        let worst = 0, worstControl = 0;
        for (const f of [0.37, 0.5, 0.81, 7.37]) {
          const m = await measure(px + f, py + f * 0.7, 0);
          const e = Math.max(Math.abs(m.dx - base.dx), Math.abs(m.dy - base.dy));
          worst = Math.max(worst, e);
          rows[`frac${f}`] = +e.toFixed(2);
          if (m.mode !== 'view') worst = 99;
        }
        for (const f of [0.37, 0.81]) {
          const m = await measure(px + f, py + f * 0.7, 1.5);
          worstControl = Math.max(worstControl, Math.max(Math.abs(m.dx - base.dx), Math.abs(m.dy - base.dy)));
        }
        await page.evaluate(() => { window.__engine.renderer.constructor.debugFlags.viewSnapOffset = 0; });
        before.overlay = before.overlay ?? {};
        before.overlay[`dpr${dpr}`] = { base: [+base.dx.toFixed(2), +base.dy.toFixed(2)], rows, control: +worstControl.toFixed(2) };
        rep.check('Z11', `dpr ${dpr}: the picture (snapped origin) and the DOM overlay (true pan) agree to 1 device px at fractional pans (S ${S})`, worst <= 1 && base.area > 1000, { worst: +worst.toFixed(2), ...rows, picture: base.mode });
        rep.check('Z11', `dpr ${dpr}: NEGATIVE CONTROL a broken snap (picture +1.5 device px) turns the overlay row red`, worstControl > 1, { worstControl: +worstControl.toFixed(2) });
      }    });
  }
}

process.exitCode = rep.done({ crops: out }, { Z11: before });
