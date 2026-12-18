#!/usr/bin/env node
/**
 * Gate G4, edge width (docs/ZOOM_TEXTURES.md): the 10-90 % width of the green E letter edge and of the tree cut line at
 * zoom 8 (dpr 1) must be <= 2.0 and <= 1.7 device px (today 10.7 and 6.5; an export at 8x measures 1.8 and 1.24); at dpr 2,
 * zoom 4 and zoom 8, <= 2.0 device px as well; the analytic card edge <= 1.5 device px at every zoom.
 *
 *   node tests/zoom/edges.mjs [--out <dir>] [--before] [--quick]
 *
 * Method: a straight stretch of the cut line is sampled along its normal on many parallel lines (img.mjs edgeProfile),
 * every line is registered on its own 50 % crossing and the lines are averaged, so the ragged cut does not widen the
 * measured edge; the width is the 10-90 % distance of that registered profile, reported in device px. The lines of the
 * cut are the demo card's (SPOTS: tree, lettering). The export reference is an export tile at scale 8.
 * Not measured here (no analytic mat exists before lane N3 / W1): the mat lines, and "torn tape ends show isolated
 * fibre teeth, not 8 x 8 px blobs", which is a look judgement: crops of the torn tape end at zoom 4 and 8, viewport and
 * export, are written to --out for the eye.
 */
import { join } from 'node:path';
import { SPOTS, alignedView, assertSpots, exportCrop, grab, has, log, outDir, reporter, withDemo } from './lib.mjs';
import { edgeProfile, savePng } from './img.mjs';

const rep = reporter('edges');
const out = outDir('edges');
const CW = 520, CH = 390;
/** The edges: the plateau ranges (canvas px along the outward normal) come from the analyst sweep of the demo card. */
const EDGES = {
  letter: { spot: 'lettering', ch: 0, tc: 0, inR: [-7, -3], outR: [3, 7], search: 3, win: 5, limitZ8: 2.0 },
  treecut: { spot: 'treeedge', ch: 2, tc: -0.8, inR: [-8, -4], outR: [2, 6], search: 3, win: 5, limitZ8: 1.7 },
  treerim: { spot: 'treeedge', ch: 0, tc: -17.4, inR: [-24, -21], outR: [-14, -11], search: 3.5, win: 5, limitZ8: null },
};
const before = { widthsDevicePx: {}, cardEdge: {}, note: 'device px, 10-90 % of the registered edge profile' };

const widthOf = (img, S, e) => edgeProfile(img, S, SPOTS[e.spot].edge, e);

for (const dpr of has('quick') ? [1] : [1, 2]) {
  await withDemo({ width: 1600, height: 1000, dpr }, async (h) => {
    const { page } = h;
    await assertSpots(page, ['lettering', 'treeedge', 'tapeend']);
    const zooms = dpr === 1 ? [1, 2, 4, 8] : [1, 2, 4, 8];
    for (const [name, e] of Object.entries(EDGES)) {
      for (const z of zooms) {
        const S = z * dpr;
        const v = await alignedView(page, S, SPOTS[e.spot].edge.p, CW, CH);
        const vp = await grab(page, v.X0, v.Y0, CW, CH);
        const m = widthOf(vp, S, e);
        const key = `dpr${dpr}-zoom${z}`;
        (before.widthsDevicePx[name] ??= {})[key] = m.w1090Device ?? null;
        if (e.limitZ8 && (z === 8 || (dpr === 2 && z === 4))) {
          const lim = dpr === 1 ? e.limitZ8 : 2.0;
          rep.check('G4', `${name} edge 10-90 % at zoom ${z}, dpr ${dpr} (<= ${lim} device px)`, m.w1090Device != null && m.w1090Device <= lim, { width: m.w1090Device, rough: m.roughCanvas, lines: m.lines });
        } else rep.info('G4', `${name} edge at zoom ${z}, dpr ${dpr}`, { width: m.w1090Device ?? null, rough: m.roughCanvas ?? null, lines: m.lines });
        if (dpr === 1 && z === 8 && name !== 'treerim') {
          const ex = await exportCrop(page, { S, x0: v.x0, y0: v.y0, w: CW, h: CH });
          if (!ex.error) {
            const me = widthOf(ex.img, S, e);
            before.widthsDevicePx[name].export8x = me.w1090Device ?? null;
            rep.info('G4', `${name} edge in an export at 8x (reference: 1.8 letter, 1.24 tree cut)`, { width: me.w1090Device, rough: me.roughCanvas });
            savePng(join(out, `${name}-export-S8.png`), ex.img);
          }
          savePng(join(out, `${name}-viewport-zoom8.png`), vp);
        }
      }
    }
    // the analytic card edge: the frame's left edge at canvas x = 0, a straight vertical line
    const cardEdge = { d: [0, 1], n: [-1, 0], len: 300 };
    for (const z of [0.5, 1, 2, 4, 8]) {
      const S = z * dpr;
      const v = await alignedView(page, S, [0, 1050], CW, CH);
      const vp = await grab(page, v.X0, v.Y0, CW, CH);
      const k = S;
      let best = null;
      for (const ch of [0, 1, 2]) {
        // plateaus 1.4 .. 2.6 device px either side of the edge: the anti-aliased ramp is +-0.5 px wide, the card's drop shadow on the desk is still flat there
        const o = { ch, tc: 0, inR: [-2.6 / k, -1.4 / k], outR: [1.4 / k, 2.6 / k], search: 1.5 / k, win: 2.5 / k };
        const m = edgeProfile(vp, k, { p: [0, 1050], ...cardEdge }, o);
        if (m.w1090Device != null && (!best || Math.abs(m.delta) > Math.abs(best.delta))) best = m;
      }
      before.cardEdge[`dpr${dpr}-zoom${z}`] = best?.w1090Device ?? null;
      rep.check('G4', `analytic card edge at zoom ${z}, dpr ${dpr} (<= 1.5 device px)`, !!best && best.w1090Device <= 1.5, { width: best?.w1090Device ?? null, contrast: best?.delta ?? null });
    }
    // torn tape end: crops for the eye
    if (dpr === 1) {
      for (const z of [4, 8]) {
        const v = await alignedView(page, z, SPOTS.tapeend.c, CW, CH);
        savePng(join(out, `tapeend-viewport-zoom${z}.png`), await grab(page, v.X0, v.Y0, CW, CH));
        const ex = await exportCrop(page, { S: z, x0: v.x0, y0: v.y0, w: CW, h: CH });
        if (!ex.error) savePng(join(out, `tapeend-export-S${z}.png`), ex.img);
      }
      rep.skip('G4', 'torn tape end shows isolated fibre teeth, not 8 x 8 px blobs', 'a look judgement: crops of the torn tape end are in the --out folder');
    }
    log(`dpr ${dpr} done`);
  });
}
rep.skip('G4', 'mat lines <= 1.5 device px at every zoom', 'no analytic mat before lanes N3 / W1');

process.exitCode = rep.done({ crops: out }, { G4: before });
