#!/usr/bin/env node
/**
 * Gate G17 (added by the lane V check of E1): the reach the view plan keeps for the edge shadow ring (Renderer.edgeRingReachMm,
 * docs/ZOOM_TEXTURES.md Z19) is the scene's own: edgeOcclusionSceneReach(tallest step, key softness). No test pinned the
 * Renderer half of that derivation (the tallest step from the pieces' elevation, thickness and lift, and the key's softness):
 * dropping the lift term, the thickness or the softness left every unit test green. This probe reads the reach through the
 * engine for strips that differ in exactly one of those and compares it with the pure function.
 *
 *   node tests/edgeao/reach.mjs [--force]
 *
 * Mutation check (served-text patch, no file edited):
 *   EDGEAO_MUTATION='{"target":"/src/render/Renderer.ts","from":"...","to":"..."}' node tests/edgeao/reach.mjs
 */
import { gpuBlocked, lightInfo, openStrip, reporter, withDemo } from './lib.mjs';

const rep = reporter('edgeao-reach');
if (await gpuBlocked(rep, [['G17', 'the view plan ring reach is the scene derived one']])) {
  rep.done();
  process.exit(0);
}

/** Page side: the ring reach (mm) the renderer derives for the open project, and the pure function for a given step and softness. */
async function reachOf(page) {
  return page.evaluate(() => {
    const e = window.__engine;
    return e.renderer.edgeRingReachMm(e.renderInput(e.project), e.project);
  });
}
const pure = (page, h, soft) => page.evaluate(async ({ h, soft }) => (await import('/src/render/edgeOcclusion.ts')).edgeOcclusionSceneReach(h, soft), { h, soft });
const r3 = (v) => Math.round(v * 1000) / 1000;
// the strip pieces' steps over the card (mm), the same table as profile.mjs HEIGHT (the sheet plus its glue layer)
const T = { printer: 0.1375, cardstock: 0.3375, cardboard: 1.8375 };
const TOL = 0.01;

await withDemo({ width: 1440, height: 900, dpr: 1, setup: (h) => openStrip(h.page, {}) }, async (h) => {
  const { page } = h;
  const got = {};
  for (const key of ['printer', 'cardstock', 'cardboard']) {
    await openStrip(page, { only: [key] });
    const L = await lightInfo(page);
    got[key] = await reachOf(page);
    const want = await pure(page, T[key], L.soft);
    rep.check('G17', `${key} only: reach = edgeOcclusionSceneReach(${T[key]} mm, key softness) within ${TOL} mm`, Math.abs(got[key] - want) <= TOL, { got: r3(got[key]), want: r3(want), soft: r3(L.soft) });
  }
  rep.check('G17', 'a thicker sheet reaches farther (printer < cardstock < cardboard)', got.printer < got.cardstock && got.cardstock < got.cardboard, { printer: r3(got.printer), cardstock: r3(got.cardstock), cardboard: r3(got.cardboard) });
  // the scene takes the tallest piece
  await openStrip(page, { only: ['printer', 'cardboard'] });
  const both = await reachOf(page);
  rep.check('G17', 'printer and cardboard together: the tallest step decides', Math.abs(both - got.cardboard) <= 1e-6, { both: r3(both), cardboard: r3(got.cardboard) });
  // raised on foam pads: the elevation counts
  await openStrip(page, { only: ['foam'] });
  const foam = await reachOf(page);
  rep.check('G17', 'a sheet on foam pads reaches farther than the same sheet flat', foam > got.printer + 0.2, { foam: r3(foam), printer: r3(got.printer) });
  // a lifted corner is a bigger step: the lift term (LIFT_MM x the largest lift field value)
  await openStrip(page, { only: ['printer'] });
  const flat = await reachOf(page);
  const lifted = await page.evaluate(() => {
    const e = window.__engine, r = e.renderer;
    const input = e.renderInput(e.project);
    const rl = input.layers.find((x) => x.built && x.layer.kind !== 'tape' && x.layer.kind !== 'glue');
    const piece = rl.built.pieces[0];
    // (what is known of a lift is kept by the fields: others are looked at anew, build/lift.ts)
    const own = piece.fields, f = new Float32Array(own);
    for (let i = 3; i < f.length; i += 4) f[i] = 0;
    f[3 + 4 * Math.floor(f.length / 8)] = 0.5; // one texel with a half lift
    piece.fields = f;
    const v = r.edgeRingReachMm(input, e.project);
    piece.fields = own;
    return v;
  });
  rep.check('G17', 'a lifted corner (lift field 0.5) widens the reach over the flat sheet', lifted > flat + 0.3, { lifted: r3(lifted), flat: r3(flat) });
  // the key's softness: the same strip under the soft evening preset (soft) and a hard rig reach differently, and each equals the pure function
  const res = [];
  for (const preset of [undefined, 'christmas-evening']) {
    await openStrip(page, { only: ['cardboard'], preset });
    const L = await lightInfo(page);
    const r = await reachOf(page);
    const want = await pure(page, T.cardboard, L.soft);
    res.push({ preset: preset ?? 'default', soft: r3(L.soft), got: r3(r), want: r3(want) });
    rep.check('G17', `cardboard, ${preset ?? 'default'} light: reach follows the key softness ${r3(L.soft)}`, Math.abs(r - want) <= TOL, res[res.length - 1]);
  }
});
const code = rep.done();
process.exitCode = code;
