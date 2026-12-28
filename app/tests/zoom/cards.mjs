/**
 * Cards for the gates that count redraws (counts.mjs) and compare a mended picture with a whole one (patch.mjs): the demo card, and
 * the demo card with more on it. `dressCard(page, name)` after withDemo's setup.
 *   demo      as it opens
 *   crowded   thirty more pieces of paper, tape across them, white glue
 *   tape      strips across each other (clear ones too) and over raised pieces, wet glue
 *   strips    a strip of each kind over the pieces, none across another
 *   hot       hot glue strokes with a piece on them, and glitter poured over all
 *   sheer     tissue and vellum over other pieces, a clear strip
 *   torn      a torn card edge with the table around it, torn and burnt pieces
 *   table     the table around the card
 *   glow      a lens glow in the capture (the camera's Glow at half)
 *   clean     no glow at all
 *   creased   a crumpled card
 *   strands   twenty layers, a few of them large: two strands of hot glue with a piece on each, white glue, no tape; p1 lies on hot glue,
 *             p2 touches none, p3 is small
 */
import { waitRenderIdle } from './lib.mjs';

/** In the page. */
async function dress(name) {
  const st = () => window.__store.getState(), F = window.__projectIO.factory;
  const look = (id, part, patch) => st().updateLayer(id, (d) => { d.look = { ...d.look, [part]: { ...(d.look[part] ?? {}), ...patch } }; });
  const add = (l, id, seed) => st().addLayer({ ...l, id, seed });
  const p = st().project, W = p.canvas.widthPx, H = p.canvas.heightPx, k = p.canvas.dpi / 25.4;
  const strip = (x, y, turn, tape, id, seed) => add({ ...F.createTapeLayer(p, W * x, H * y, turn), tape, lengthMm: 40, widthMm: 15 }, id, seed);
  const shape = (kind, colour, x, y, scale, id, seed, more = {}) => add({ ...F.createShapeLayer(p, kind, colour), transform: { x: W * x, y: H * y, rotation: (seed % 7) * 0.31, scale, flipX: false }, ...more }, id, seed);
  const camera = async (patch) => {
    const cm = await import('/src/model/capture.ts');
    st().updateProject((d) => { const c = cm.resolveCapture(d.finish); d.finish = cm.withCapture(d.finish, { ...c, mode: 'camera', camera: { ...c.camera, ...patch } }); });
  };
  if (name === 'crowded') {
    const kinds = ['star', 'heart', 'circle', 'rect'], colours = ['#2f7d4f', '#c9a227', '#b3202a', '#2a4d8f', '#e8dfc8', '#7a3b8f'];
    let s = 7;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 30; i++) shape(kinds[i % 4], colours[i % 6], 0.08 + 0.84 * rnd(), 0.06 + 0.88 * rnd(), 0.35 + 0.5 * rnd(), `c${i}`, 5000 + i);
    strip(0.3, 0.25, 0.4, 'clear', 'c90', 5090);
    strip(0.7, 0.6, -0.5, 'washi', 'c91', 5091);
    strip(0.25, 0.8, 1.2, 'washi', 'c92', 5092);
    add({ ...F.createGlueLayer(p), glue: 'pva', strokes: [{ widthMm: 8, points: [[W * 0.6, H * 0.3], [W * 0.6 + 10 * k, H * 0.3 + 5 * k], [W * 0.6 + 20 * k, H * 0.3]] }] }, 'c93', 5093);
  } else if (name === 'tape') {
    strip(0.35, 0.3, 0.4, 'clear', 'u1', 4101);
    strip(0.4, 0.32, -0.7, 'washi', 'u2', 4102);
    add({ ...F.createGlueLayer(p), glue: 'pva', strokes: [{ widthMm: 8, points: [[W * 0.2, H * 0.4], [W * 0.2 + 10 * k, H * 0.4 + 5 * k], [W * 0.2 + 20 * k, H * 0.4]] }] }, 'u3', 4103);
    strip(0.45, 0.35, 1.1, 'clear', 'u6', 4106);
  } else if (name === 'strips') {
    // (the demo card has one of its own, right of the middle)
    strip(0.3, 0.2, 0.4, 'masking', 'u1', 4101);
    strip(0.25, 0.5, -0.2, 'clear', 'u2', 4102);
    strip(0.72, 0.82, 0.3, 'washi', 'u6', 4106);
    strip(0.25, 0.8, 1.1, 'duct', 'u7', 4107);
  } else if (name === 'hot') {
    add({ ...F.createGlueLayer(p), glue: 'hot-glue', strokes: [{ widthMm: 6, points: [[W * 0.5, H * 0.7], [W * 0.5 + 25 * k, H * 0.7 - 6 * k]] }] }, 'u4', 4104);
    shape('heart', '#2f7d4f', 0.55, 0.7, 1, 'u5', 4105);
    look('l3', 'glue', { type: 'hot-glue', amount: 0.8, mess: 0.6, lift: 0.4 });
    await (await import('/src/glitter/actions.ts')).pourGlitter({ path: null });
  } else if (name === 'sheer') {
    look('l1', 'paper', { type: 'tissue' });
    look('l3', 'paper', { type: 'vellum' });
    shape('circle', '#c9a227', 0.4, 0.35, 1.2, 'u1', 4201, { look: { paper: { type: 'tissue' } } });
    strip(0.45, 0.35, 1.1, 'clear', 'u6', 4106);
  } else if (name === 'torn') {
    st().updateProject((d) => { d.background.edge = 'torn'; d.finish = { ...d.finish, showSurface: true }; });
    look('l1', 'cut', { tool: 'torn' });
    look('l3', 'cut', { tool: 'burned' });
  } else if (name === 'table') {
    st().updateProject((d) => { d.finish = { ...d.finish, showSurface: true }; });
  } else if (name === 'glow') await camera({ glow: 0.5 });
  else if (name === 'clean') await camera({ glow: 0, depthOfField: 0 });
  else if (name === 'strands') {
    st().removeLayers(st().project.layers.filter((l) => l.kind === 'tape' || l.kind === 'glue').map((l) => l.id));
    const glue = (type, x, y, dx, dy, width, id, seed) => add({ ...F.createGlueLayer(p), glue: type, strokes: [{ widthMm: width, points: [[W * x, H * y], [W * x + dx * k, H * y + dy * k]] }] }, id, seed);
    glue('hot-glue', 0.2, 0.72, 22, 4, 5, 'g1', 7201);
    glue('hot-glue', 0.7, 0.3, 14, 8, 5, 'g2', 7202);
    glue('pva', 0.42, 0.9, 20, 3, 6, 'g3', 7203);
    shape('circle', '#e8dfc8', 0.3, 0.73, 0.8, 'p1', 7001);
    shape('heart', '#b3202a', 0.78, 0.62, 0.7, 'p2', 7002);
    shape('star', '#c9a227', 0.76, 0.33, 0.9, 'p4', 7004);
    shape('circle', '#2a4d8f', 0.2, 0.2, 0.5, 'p3', 7003);
    const kinds = ['star', 'heart', 'circle', 'rect'];
    for (let i = 0; st().project.layers.length < 20; i++) shape(kinds[i % 4], ['#c9a227', '#2a4d8f', '#7a3b8f'][i % 3], 0.15 + 0.23 * (i % 4), 0.12 + 0.2 * (i >> 2), 0.4, `s${i}`, 7100 + i);
  } else if (name === 'creased') {
    const { creaseMeta } = await import('/src/crumple/apply.ts'), { storyOf } = await import('/src/crumple/story.ts'), { encodeSheet } = await import('/src/crumple/format.ts');
    const { CREASE_MIME } = await import('/src/crumple/record.ts'), { startBake, creaseMap } = await import('/src/crumple/maps.ts');
    const w = W / k, h = H / k, it = storyOf({ w, h, seed: 5, solid: () => 0, sight: () => 0 }, () => {}, { sheet() {}, pressed() {}, marks() {} }, () => true);
    let r = it.next();
    while (!r.done) r = it.next();
    const { sheet, ...end } = r.value;
    await startBake('cr_test', new Blob([encodeSheet({ w, h, mat: sheet.mat, tris: sheet.tris, bend: sheet.bend, ...end, core: { w: 1, h: 1, data: new Uint8Array(1) } })], { type: CREASE_MIME }));
    for (let i = 0; i < 600 && !creaseMap('cr_test'); i++) await new Promise((ok) => setTimeout(ok, 100));
    st().updateProject((d) => {
      d.assets.cr_test = creaseMeta('cr_test', 1);
      d.crease = { v: 1, sheets: ['cr_test'], relief: 1, at: Object.fromEntries(d.layers.map((l) => [l.id, { ...l.transform }])) };
    });
  }
  await window.__engine.whenIdle();
}

export async function dressCard(page, name) {
  if (name !== 'demo') await page.evaluate(dress, name);
  await waitRenderIdle(page, { quietMs: 500 });
}
