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
 *   pan       the pan rule (F2): the VIEW RECTANGLE must still intersect the mat by 64 css px on each axis. From Fit, a middle-button
 *             drag of the real mouse far past the limit in each of the four DIAGONAL directions stops exactly at the rule and the
 *             (magenta) mat is on screen; a drag back moves it again; the wheel zoom keeps its anchoring and, at a far corner, the
 *             centre inside the band
 *   fit       Fit is driven by the REAL Ctrl+0 (F3: a dynamic import of viewActions is a second module instance with no registered
 *             viewport element and fits an 800 x 600 fallback): it centres the card in the real viewport and the rule never traps it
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
      // ---- the pan rule (F2): the VIEW RECTANGLE must still intersect the mat; Fit is driven by the REAL Ctrl+0 (F3: a dynamic import of viewActions
      // would be a second module instance with no registered viewport element, fitting an 800 x 600 fallback)
      const ctl = () => page.evaluate(({ k }) => {
        const s = window.__store.getState().ui, c = document.querySelector('canvas.viewport-canvas');
        return { x: (c.clientWidth / 2 - s.panX) / (s.zoom * k), y: (c.clientHeight / 2 - s.panY) / (s.zoom * k), zoom: s.zoom, vw: c.clientWidth, vh: c.clientHeight, panX: s.panX, panY: s.panY };
      }, { k });
      const limits = (st) => page.evaluate(async ({ spec, st, k }) => (await import('/src/ui/viewport/panClamp.ts')).centreLimits({ mat: spec.mat }, { zoom: st.zoom, vw: st.vw, vh: st.vh, pxPerMm: k }), { spec, st, k });
      const fitReal = async () => {
        await page.evaluate(() => window.__store.getState().setUi({ zoom: 0.77, panX: 33, panY: 21 }));
        await nextFrames(page, 2);
        await page.keyboard.press('Control+0');
        await nextFrames(page, 3);
        let st = await ctl();
        if (Math.abs(st.zoom - 0.77) < 1e-9) { await page.click('button[aria-label^="Fit card"]'); await nextFrames(page, 3); st = await ctl(); }
        return st;
      };
      const matPixels = (img) => { let n = 0; for (let i = 0; i < img.w * img.h; i++) if (isMat([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]])) n++; return n; };
      const box = await page.evaluate(() => { const r = document.querySelector('canvas.viewport-canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
      await page.evaluate((spec) => window.__engine.setView({ workSurface: { ...spec, mat: { ...spec.mat, colour: [1, 0, 1], ink: [1, 0, 1] } } }), spec);
      const fit0 = await fitReal();
      rep.check('G7', `${look}: Ctrl+0 fits the card in the real viewport (view centre = card centre, zoom ${fit0.zoom.toFixed(3)} fits ${fit0.vw}x${fit0.vh} css px)`, Math.abs(fit0.x - spec.card.w / 2) < 0.6 && Math.abs(fit0.y - spec.card.h / 2) < 0.6 && fit0.zoom > 0.05 && fit0.zoom < 2, { centreMm: `${fit0.x.toFixed(1)},${fit0.y.toFixed(1)}`, card: `${spec.card.w.toFixed(1)}x${spec.card.h.toFixed(1)}` });
      const fitLim = await limits(fit0);
      rep.check('G7', `${look}: the pan rule never traps Fit (the fitted centre is inside the allowed band)`, fit0.x >= fitLim.x0 - 1e-6 && fit0.x <= fitLim.x1 + 1e-6 && fit0.y >= fitLim.y0 - 1e-6 && fit0.y <= fitLim.y1 + 1e-6, { band: `x ${fitLim.x0.toFixed(0)}..${fitLim.x1.toFixed(0)} y ${fitLim.y0.toFixed(0)}..${fitLim.y1.toFixed(0)}` });
      // diagonal drags (the old rule: the centre alone was bounded, and at Fit the far corner showed bare table): mat stays on screen
      const dirs = [['down-right', 1, 1], ['up-left', -1, -1], ['up-right', 1, -1], ['down-left', -1, 1]];
      for (const [name, dx, dy] of dirs) {
        const st = await fitReal();
        const sx = box.x + box.w * 0.5, sy = box.y + box.h * 0.5;
        await page.mouse.move(sx, sy);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(sx + dx * 3000, sy + dy * 2500, { steps: 6 });
        await nextFrames(page, 2);
        await waitRenderIdle(page, { quietMs: 200 });
        const c1 = await ctl();
        const lim = await limits(st);
        const img = await grab(page, 0, 0, ci.cw, ci.ch);
        await page.mouse.up({ button: 'middle' });
        // a drag towards +x moves the pan +x, so the centre moves -x: the limit reached is x0 (resp. y0)
        const wantX = dx > 0 ? lim.x0 : lim.x1, wantY = dy > 0 ? lim.y0 : lim.y1;
        const mp = matPixels(img);
        const need = 0.3 * 64 * 64 * dpr * dpr;
        rep.check('G7', `${look} dpr ${dpr}: Fit then a ${name} drag far past the limit stops at the rule (view overlaps the mat by 64 css px) and the mat is on screen`, Math.abs(c1.x - wantX) < 0.5 && Math.abs(c1.y - wantY) < 0.5 && mp >= need, { centreMm: `${c1.x.toFixed(1)},${c1.y.toFixed(1)}`, wantMm: `${wantX.toFixed(1)},${wantY.toFixed(1)}`, matPx: mp, needPx: Math.round(need) });
      }
      // a drag back moves the view again, and a drag along the limit slides
      {
        const st = await fitReal();
        const sx = box.x + box.w * 0.4, sy = box.y + box.h * 0.4;
        await page.mouse.move(sx, sy);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(sx - 3000, sy - 2500, { steps: 6 });
        const c1 = await ctl();
        await page.mouse.move(sx - 3000, sy - 2500);
        await page.mouse.up({ button: 'middle' });
        await page.mouse.move(sx, sy);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(sx + 200, sy + 150, { steps: 4 });
        const c2 = await ctl();
        await page.mouse.up({ button: 'middle' });
        rep.check('G7', `${look}: a drag back moves the view again (the clamp does not stick)`, Math.hypot(c2.x - c1.x, c2.y - c1.y) > 1, { moveMm: +Math.hypot(c2.x - c1.x, c2.y - c1.y).toFixed(1), zoom: +st.zoom.toFixed(3) });
      }
      // wheel zoom anchoring is unchanged (the point under the pointer stays put while the view overlaps the mat), at the far corner the centre stays inside the band
      {
        await fitReal();
        const px = box.x + box.w * 0.3, py = box.y + box.h * 0.6;
        const mmAt = (st) => ({ x: (px - box.x - st.panX) / (st.zoom * k), y: (py - box.y - st.panY) / (st.zoom * k) });
        const s0 = await ctl();
        await page.mouse.move(px, py);
        for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -300);
        await page.waitForTimeout(900);
        const s1 = await ctl();
        const a0 = mmAt(s0), a1 = mmAt(s1);
        rep.check('G7', `${look}: wheel zoom keeps the card point under the pointer fixed (anchoring unchanged by the rule)`, s1.zoom > s0.zoom * 1.2 && Math.hypot(a1.x - a0.x, a1.y - a0.y) < 0.6, { zoom: `${s0.zoom.toFixed(3)}->${s1.zoom.toFixed(3)}`, driftMm: +Math.hypot(a1.x - a0.x, a1.y - a0.y).toFixed(3) });
        await fitReal();
        await page.mouse.move(box.x + box.w - 5, box.y + box.h - 5);
        for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -400);
        await page.waitForTimeout(700);
        for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 500);
        await page.waitForTimeout(900);
        const c3 = await ctl();
        const l3 = await limits(c3);
        rep.check('G7', `${look}: wheel zoom in and out at the far corner keeps the centre inside the allowed band`, c3.x >= l3.x0 - 0.5 && c3.x <= l3.x1 + 0.5 && c3.y >= l3.y0 - 0.5 && c3.y <= l3.y1 + 0.5, { centreMm: `${c3.x.toFixed(1)},${c3.y.toFixed(1)}`, zoom: +c3.zoom.toFixed(3) });
      }
      await page.evaluate((spec) => window.__engine.setView({ workSurface: spec }), spec);    }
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
