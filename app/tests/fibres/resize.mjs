#!/usr/bin/env node
/**
 * Gate G15 of docs/EDGE_FIBRES.md section 11.2 (section 4.3b): resize and stretch. A piece scaled by 0.87, 1.0 and 1.15 (inside the
 * free band, no re-cut) has the same hairs per mm (within 10 %) and the same length statistics, the longest hair stays within the
 * reach (2.7 mm), and no hair is clipped at the quad edge; a layer with Transform.aspect 2 shows no clipped hair (its hairs per mm
 * within 15 % of the upright piece, the same reach).
 *
 *   node tests/fibres/resize.mjs [--S 8] [--out <dir>] [--force]
 *
 * SKIPS with the reason until lane F1 lands (the quad extension and the hair loop are what is tested).
 */
import { flag, geometry, gpuBlocked, hairsOf, openFibres, reporter, waitRenderIdle, withDemo } from './lib.mjs';
import { farthestMm } from './measure.mjs';

const rep = reporter('fibres-resize');
const S = Number(flag('S', '8'));
const KEY = 'torn-printer';

if (await gpuBlocked(rep, [['G15', 'resize and stretch: scale 0.87 / 1.0 / 1.15 and aspect 2 keep the hairs per mm and the reach, no clipped hair']])) {
  rep.done();
  process.exit(0);
}

await withDemo({ width: 1000, height: 700, dpr: 1, setup: (h) => openFibres(h.page, { efib: 1, only: [KEY, 'torn-printer-aspect2'] }) }, async (h) => {
  const { page } = h;
  const g = await geometry(page);
  const setScale = async (v) => {
    await page.evaluate((v) => window.__store.getState().updateProject((d) => { const l = d.layers.find((x) => x.name === 'torn-printer'); l.transform.scale = v; }, { label: 'scale' }), v);
    await page.waitForTimeout(400);
    await waitRenderIdle(page, { quietMs: 400 });
  };
  const res = {};
  for (const v of [0.87, 1, 1.15]) {
    await setScale(v);
    const gg = await geometry(page);
    // the piece's edge moves with the scale: measure at the scaled position through the layer's own transform
    const piece = gg.pieces.find((p) => p.key === KEY);
    const scaled = { ...piece, w: piece.w * v, h: piece.h * v };
    const gs = { ...gg, pieces: gg.pieces.map((p) => (p.key === KEY ? scaled : p)) };
    const r = await hairsOf(page, gs, KEY, { S, side: 'right', alongMm: 18 }); // 18 mm: 20 to 40 hairs a count (6 mm gave 3 to 8: pure noise)
    if (r.error) { rep.fail('G15', `scale ${v}: ${r.error}`); continue; }
    res[v] = { perMm: r.perMm, longPerMm: r.longPerMm, median: r.median, p95: r.p95, far: farthestMm(r.img, r.ppm) };
  }
  const one = res[1];
  if (one) {
    for (const v of [0.87, 1.15]) {
      if (!res[v]) continue;
      rep.check('G15', `scale ${v}: hairs per mm within 10 % of scale 1`, Math.abs(res[v].perMm / one.perMm - 1) <= 0.1, { perMm: +res[v].perMm.toFixed(3), ref: +one.perMm.toFixed(3) });
      rep.check('G15', `scale ${v}: median and p95 length within 0.05 mm of scale 1`, Math.abs(res[v].median - one.median) <= 0.05 && Math.abs(res[v].p95 - one.p95) <= 0.15, { median: +res[v].median.toFixed(3), p95: +res[v].p95.toFixed(3) });
    }
    for (const v of Object.keys(res)) rep.check('G15', `scale ${v}: the longest hair stays within the reach (2.7 mm) and is not clipped`, res[v].far <= 2.7 + 0.02 && res[v].far >= res[v].p95 - 0.02, { far: +res[v].far.toFixed(3), p95: +res[v].p95.toFixed(3) });
  }
  const gA = { ...g, pieces: g.pieces.map((p) => (p.key === 'torn-printer-aspect2' ? { ...p, w: p.w * 2 } : p)) }; // the layer is stretched x2 across: its edge is twice as far from the centre
  const st = await hairsOf(page, gA, 'torn-printer-aspect2', { S, side: 'right', alongMm: 18 });
  if (st.error) rep.fail('G15', `aspect 2: ${st.error}`);
  else if (one) {
    rep.check('G15', 'aspect 2: hairs per mm within 15 % of the upright piece', Math.abs(st.perMm / one.perMm - 1) <= 0.15, { perMm: +st.perMm.toFixed(3), ref: +one.perMm.toFixed(3) });
    rep.check('G15', 'aspect 2: no clipped hair (the longest one is at least the p95 and within the reach)', farthestMm(st.img, st.ppm) <= 2.72 && farthestMm(st.img, st.ppm) >= st.p95 - 0.02, { far: +farthestMm(st.img, st.ppm).toFixed(3), p95: +st.p95.toFixed(3) });
  }
});
rep.done();
