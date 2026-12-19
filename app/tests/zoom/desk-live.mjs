#!/usr/bin/env node
/**
 * The desk in the LIVE app (lane W1, docs/ZOOM_TEXTURES.md 3.7, gates G7 / G1 composite law). tests/zoom/desk-harness.mjs
 * measures the desk shader in a private context; this script measures what the app really shows: Renderer.present() with
 * the world pass (render-desk) under the card composite, the work surface the Viewport hands the engine, the pan limit of
 * the real mouse. Headless Edge only, the demo card (?demo=1&ids=fixed), the six UI looks.
 *
 *   node tests/zoom/desk-live.mjs [--look kraft,...] [--zooms 0.15,0.334,1,4,8] [--dprs 1,2] [--quick] [--out <dir>]
 *
 * Checks (PASS / FAIL, exit 1 on a FAIL):
 *   states    for every look, zoom and dpr: the view centred on a MAT point (right of the card, in the scrap lane) and on a bare-TABLE
 *             point (40 mm beyond the mat edge, inside the pan limit); workSurface.surfaceAt() says which of the two it is. To make
 *             the answer independent of the look's palette (a dark mat with a pale grid reads like a navy table at zoom 0.15) the
 *             engine is handed the SAME surface with a magenta mat: the median of a window at the centre is magenta on a mat view
 *             and is not on a table view. The real palette is checked by eye on the contact sheet (RENDERED, written to --out).
 *   whole     zoom 0.15, view centred on the mat: the whole mat lies inside the viewport with at least 10 px of table beyond every
 *             side, and the row through the mat centre leaves the (magenta) mat within 3 px of the predicted right mat edge
 *   pan       a middle-button drag of the real mouse far beyond the pan limit: the view centre stops at the limit (mat inflated by
 *             max(100 mm, half the short mat side)) and a drag back moves it again; the wheel zoom at a far corner keeps it inside
 *   fit       zoomToFit is unchanged by the clamp (the pan it sets is inside the limit)
 *   look      the six looks give six different mat or table colour pairs (a picture sheet is written for the eyes: RENDERED)
 */
import { join } from 'node:path';
import { flag, has, launch, nextFrames, openDemo, outDir, reporter, waitRenderIdle, canvasInfo, grab } from './lib.mjs';
import { savePng, sheet, resize } from './img.mjs';

const rep = reporter('desk-live');
const out = outDir('desk-live');
const QUICK = has('quick');
const LOOKS = String(flag('look', 'kraft,construction,newsprint,holiday,midnight,corkboard')).split(',');
const ZOOMS = String(flag('zooms', QUICK ? '0.15,1,8' : '0.15,0.334,1,4,8')).split(',').map(Number);
const DPRS = String(flag('dprs', QUICK ? '1' : '1,2')).split(',').map(Number);

/** Median RGB of a (2r+1)^2 window around (x, y) of a decoded image. */
function medianWindow(img, x, y, r) {
  const ch = [[], [], []];
  for (let j = Math.max(0, Math.round(y) - r); j <= Math.min(img.h - 1, Math.round(y) + r); j++) for (let i = Math.max(0, Math.round(x) - r); i <= Math.min(img.w - 1, Math.round(x) + r); i++) for (let c = 0; c < 3; c++) ch[c].push(img.data[(j * img.w + i) * 4 + c]);
  return ch.map((a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; });
}
const l1 = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** How magenta a colour is: (R + B) / 2 - G (a magenta mat gives about 200, a wood, laminate or painted table under 60). */
const magenta = (m) => (m[0] + m[2]) / 2 - m[1];
const isMat = (m) => magenta(m) > 100;

for (const dpr of DPRS) {
  const h = await launch({ width: 1440, height: 900, dpr });
  const page = h.page;
  const sheetCells = [];
  try {
    for (const look of LOOKS) {
      await openDemo(page, { theme: look });
      const ci = await canvasInfo(page);
      const g = await page.evaluate(async () => {
        const ws = await import('/src/render/workSurface.ts');
        const s = window.__store.getState();
        const spec = ws.workSurfaceForCanvas(s.project.canvas, 'right', s.ui.theme);
        return { spec, k: s.project.canvas.dpi / 25.4, theme: s.ui.theme, ui: { ...s.ui } };
      });
      const { spec, k } = g;
      rep.check('G7', `${look}: the viewport's theme is the look (the surface is the look's)`, g.theme === look && spec.look === look, { theme: g.theme });
      const view = async (zoom, xMm, yMm) => {
        await page.evaluate(({ zoom, cx, cy, vw, vh }) => window.__store.getState().setUi({ zoom, panX: vw / 2 - cx * zoom, panY: vh / 2 - cy * zoom }), { zoom, cx: xMm * k, cy: yMm * k, vw: ci.vw, vh: ci.vh });
        await nextFrames(page, 3);
        await waitRenderIdle(page, { quietMs: 250 });
        return grab(page, 0, 0, ci.cw, ci.ch);
      };
      // a mat point between the printed lines (mat-local x = 3.3 and y = 3.7 mm past a 10 mm line, away from the 5 mm dashes), right of the card
      const matPt = { x: spec.mat.origin.x + Math.round((spec.mat.w - 60) / 10) * 10 + 3.3, y: spec.mat.origin.y - (Math.round(spec.mat.h / 2 / 10) * 10 + 3.7) };
      const tabPt = { x: spec.mat.x + spec.mat.w + 40, y: matPt.y };
      // the real palette, zoom 0.15, the whole mat in view: the contact sheet and a sanity read (RENDERED)
      const whole = await view(0.15, spec.mat.cx, spec.mat.cy);
      sheetCells.push(whole);
      const px = (xMm, yMm) => [(ci.vw / 2 + (xMm - spec.mat.cx) * k * 0.15) * dpr, (ci.vh / 2 + (yMm - spec.mat.cy) * k * 0.15) * dpr];
      const refMat = medianWindow(whole, ...px(matPt.x, matPt.y), Math.max(3, Math.round(6 * dpr)));
      const refTab = medianWindow(whole, ...px(tabPt.x, tabPt.y), Math.max(3, Math.round(6 * dpr)));
      rep.info('G7', `${look}: real palette at zoom 0.15 (median window colours; a dark mat with a pale grid can read like the table)`, { mat: refMat.join(','), table: refTab.join(','), L1: l1(refMat, refTab) });
      // the same surface with a MAGENTA mat, so that mat and table cannot be confused whatever the look's colours
      await page.evaluate((spec) => window.__engine.setView({ workSurface: { ...spec, mat: { ...spec.mat, colour: [1, 0, 1], ink: [1, 0, 1] } } }), spec);
      const magentaWhole = await view(0.15, spec.mat.cx, spec.mat.cy);
      // whole mat in view with a margin of table
      const [mx0, my0] = px(spec.mat.x, spec.mat.y), [mx1, my1] = px(spec.mat.x + spec.mat.w, spec.mat.y + spec.mat.h);
      const margin = Math.min(mx0, my0, ci.cw - mx1, ci.ch - my1);
      rep.check('G7', `${look}: zoom 0.15 shows the whole mat and at least 10 px of table beyond every side`, margin >= 10 * dpr, { marginDevPx: +margin.toFixed(1), dpr });
      // the edge along the centre row, from the inside out: the last magenta window
      let last = null;
      const rowY = px(0, spec.mat.cy)[1];
      for (let x = Math.round(mx1 - 30 * dpr); x < Math.min(ci.cw - 1, Math.round(mx1 + 30 * dpr)); x++) if (isMat(medianWindow(magentaWhole, x, rowY, Math.max(1, Math.round(dpr))))) last = x;
      rep.check('G7', `${look}: the mat edge on the centre row is where the spec puts it (within 3 px)`, last !== null && Math.abs(last - mx1) <= 3 * dpr, { predicted: +mx1.toFixed(1), lastMatPx: last, dpr });
      const [cx0, cy0] = [px(spec.mat.cx, spec.mat.cy)[0], px(spec.mat.cx, spec.mat.cy)[1]];
      rep.check('G7', `${look}: no mat beyond the four sides at zoom 0.15 (corners of the viewport are table)`, [[2, 2], [ci.cw - 3, 2], [2, ci.ch - 3], [ci.cw - 3, ci.ch - 3]].every(([x, y]) => !isMat(medianWindow(magentaWhole, x, y, 1))) && isMat(medianWindow(magentaWhole, cx0 + 120 * dpr, cy0 + 60 * dpr, 2)), { dpr });
      // the two states at every zoom
      for (const zoom of ZOOMS) {
        for (const [state, pt] of [['mat', matPt], ['table', tabPt]]) {
          const spot = await page.evaluate(async ({ pt }) => (await import('/src/render/workSurface.ts')).surfaceAt(window.__engine.getView().workSurface, pt), { pt });
          const img = await view(zoom, pt.x, pt.y);
          const m = medianWindow(img, ci.cw / 2, ci.ch / 2, Math.round(10 * dpr));
          rep.check('G7', `${look} dpr ${dpr} zoom ${zoom}: the centre of a ${state} view is ${state} (surfaceAt agrees)`, spot === state && isMat(m) === (state === 'mat'), { surfaceAt: spot, median: m.join(','), magenta: Math.round(magenta(m)) });
        }
      }
      await page.evaluate((spec) => window.__engine.setView({ workSurface: spec }), spec);
      // the real mouse: a middle-button drag far beyond the limit, then back
      await page.evaluate(() => window.__store.getState().setUi({ zoom: 0.334 }));
      await page.evaluate(() => (window.__zk && 0, import('/src/ui/viewport/viewActions.ts').then((m) => m.zoomToFit())));
      await nextFrames(page, 3);
      const fit = await page.evaluate(async ({ k }) => {
        const s = window.__store.getState().ui, c = document.querySelector('canvas.viewport-canvas');
        return { zoom: s.zoom, cx: (c.clientWidth / 2 - s.panX) / (s.zoom * k), cy: (c.clientHeight / 2 - s.panY) / (s.zoom * k) };
      }, { k });
      const L = spec.panLimit;
      rep.check('G7', `${look}: zoomToFit puts the view centre inside the pan limit (the clamp never traps Fit)`, fit.cx >= L.x && fit.cx <= L.x + L.w && fit.cy >= L.y && fit.cy <= L.y + L.h, { cx: +fit.cx.toFixed(1), cy: +fit.cy.toFixed(1) });
      const centre = () => page.evaluate(({ k }) => {
        const s = window.__store.getState().ui, c = document.querySelector('canvas.viewport-canvas');
        return { x: (c.clientWidth / 2 - s.panX) / (s.zoom * k), y: (c.clientHeight / 2 - s.panY) / (s.zoom * k), zoom: s.zoom };
      }, { k });
      const box = await page.evaluate(() => { const r = document.querySelector('canvas.viewport-canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
      const sx = box.x + box.w * 0.4, sy = box.y + box.h * 0.4;
      await page.mouse.move(sx, sy);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(sx - 3000, sy - 2500, { steps: 6 });
      await nextFrames(page, 2);
      const c1 = await centre();
      await page.mouse.move(sx - 3000, sy - 2500);
      await page.mouse.up({ button: 'middle' });
      rep.check('G7', `${look}: a middle-button drag far past the limit stops the view centre at it (pan limit ${L.w.toFixed(0)} x ${L.h.toFixed(0)} mm around the mat)`, Math.abs(c1.x - (L.x + L.w)) < 0.5 && Math.abs(c1.y - (L.y + L.h)) < 0.5, { centreMm: `${c1.x.toFixed(1)},${c1.y.toFixed(1)}`, limitFar: `${(L.x + L.w).toFixed(1)},${(L.y + L.h).toFixed(1)}` });
      await page.mouse.move(sx, sy);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(sx + 200, sy + 150, { steps: 4 });
      const c2 = await centre();
      await page.mouse.up({ button: 'middle' });
      rep.check('G7', `${look}: a drag back moves the view again (the clamp does not stick)`, Math.hypot(c2.x - c1.x, c2.y - c1.y) > 1, { moveMm: +Math.hypot(c2.x - c1.x, c2.y - c1.y).toFixed(1) });
      // wheel zoom at the far corner keeps the centre inside
      await page.evaluate(() => import('/src/ui/viewport/viewActions.ts').then((m) => m.zoomToFit()));
      await nextFrames(page, 2);
      await page.mouse.move(box.x + box.w - 5, box.y + box.h - 5);
      for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -400);
      await page.waitForTimeout(700);
      for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 500);
      await page.waitForTimeout(900);
      const c3 = await centre();
      rep.check('G7', `${look}: wheel zoom in and out at the far corner keeps the centre inside the pan limit`, c3.x >= L.x - 0.5 && c3.x <= L.x + L.w + 0.5 && c3.y >= L.y - 0.5 && c3.y <= L.y + L.h + 0.5, { centreMm: `${c3.x.toFixed(1)},${c3.y.toFixed(1)}`, zoom: +c3.zoom.toFixed(3) });
    }
  } finally {
    if (h.errors.length) rep.check('G7', `no console or page errors (dpr ${dpr})`, false, { first: h.errors.slice(0, 3).join(' | ') });
    else rep.check('G7', `no console or page errors (dpr ${dpr})`, true);
    await h.close();
  }
  if (sheetCells.length) {
    const tw = 480, th = Math.round((tw * sheetCells[0].h) / sheetCells[0].w);
    savePng(join(out, `desk-live-dpr${dpr}-zoom0.15.png`), sheet(sheetCells.map((im) => resize(im, tw, th)), 3, tw, th));
  }
}
process.exitCode = rep.done({ crops: out });
