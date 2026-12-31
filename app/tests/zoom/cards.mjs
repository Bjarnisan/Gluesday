/**
 * Cards for the gates that count redraws (counts.mjs) and compare a mended picture with a whole one (patch.mjs): the demo card, and
 * the demo card with more on it. `dressCard(page, name)` after withDemo's setup.
 *   demo      as it opens
 *   crowded   thirty more pieces of paper, tape across them, white glue
 *   packed    a card as full as people make them: the five sample photos cut out with a soft mask, 30 cut-outs of them, 90 pieces of
 *             paper in every paper and edge, 12 strips of tape, white and hot glue, words, glitter over all (about 145 layers)
 *   packed-solid  the packed card with its tissue and vellum (16 shapes) in cardstock: nothing lets light through (held-piece trial)
 *   tape      strips across each other (clear ones too) and over raised pieces, wet glue
 *   strips    a strip of each kind over the pieces, none across another
 *   hot       hot glue strokes with a piece on them, and glitter poured over all
 *   sheer     tissue and vellum over other pieces, a clear strip
 *   torn      a torn card edge with the table around it, torn and burnt pieces
 *   table     the table around the card
 *   over      pieces and tape over the card's edge, sticking out (nothing round the card)
 *   glow      a lens glow in the capture (the camera's Glow at half)
 *   clean     no glow at all
 *   creased   a crumpled card
 *   strands   twenty layers, a few of them large: two strands of hot glue with a piece on each, white glue, no tape; p1 lies on hot glue,
 *             p2 touches none, p3 is small
 *   photo-card  as "Make a card from a photo" leaves it and a person goes on: a photo over the whole card, nine pieces ripped from it (one a
 *             sticker), hot and white glue, white glue with glitter on it twice (once on the top shape: a drag there takes it along), a
 *             loop of yarn round most of the card and a button, lettering and three shapes. The sample photos of the program
 */
import { waitRenderIdle } from './lib.mjs';

/** In the page. */
export async function dress(name) {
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
  if (name === 'photo-card') {
    const file = new File([await (await fetch('/samples/christmas-tree-presents.jpg')).blob()], 'tree.jpg', { type: 'image/jpeg' });
    const { startNewCard } = await import('/src/ui/dialogs/NewProjectDialog.tsx'), { placedAsInPhoto, asideOf, START_LOOSE } = await import('/src/parts/makeCard.ts');
    const { putAsset, imageSize } = await import('/src/assets/assetStore.ts'), { placeByHand } = await import('/src/state/placeByHand.ts');
    const { createCraftLayer } = await import('/src/craftbox/model.ts'), { DEFAULT_STICKER } = await import('/src/model/sticker.ts'), { pourGlitter } = await import('/src/glitter/actions.ts');
    const { width: iw, height: ih } = await imageSize(file);
    window.__store.setState({ dirty: false });
    await startNewCard({ name: 'Photo card', styleId: 'cutglue', presetId: '5x7-portrait', themeId: null, paperId: 'matte-photo', photo: { file, imgW: iw, imgH: ih, crop: { x: 0, y: 0, w: 1, h: 1 }, longSideMm: 177.8 } });
    st().updateProject((d) => { d.pieceDefaults = { ...d.pieceDefaults, dryStart: undefined, skill: 0.5 }; d.editMode = 'dry-fit'; d.background.paper.printMode = 'photo'; });
    const c = st().project, photo = c.assets[c.background.imageAssetId], w = c.canvas.widthPx, h = c.canvas.heightPx, mm = c.canvas.dpi / 25.4;
    // (as parts of a photo are: two large ones, the rest smaller, edges that wander)
    const parts = [[0.5, 0.36, 0.3, 0.3], [0.3, 0.76, 0.2, 0.14], [0.72, 0.74, 0.17, 0.15], [0.14, 0.4, 0.1, 0.16], [0.86, 0.36, 0.1, 0.14], [0.5, 0.86, 0.13, 0.09], [0.2, 0.14, 0.12, 0.09], [0.82, 0.13, 0.1, 0.08], [0.55, 0.6, 0.11, 0.08]];
    for (const [i, [x, y, rx, ry]] of parts.entries()) {
      const cut = new OffscreenCanvas(iw, ih), g = cut.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, iw, ih); g.fillStyle = '#fff'; g.beginPath();
      for (let a = 0; a < 120; a++) {
        const t = (a / 120) * 2 * Math.PI, r = 1 + 0.14 * Math.sin(3 * t + i) + 0.08 * Math.sin(7 * t + 2 * i) + 0.03 * Math.sin(17 * t);
        g.lineTo(iw * (x + rx * r * Math.cos(t)), ih * (y + ry * r * Math.sin(t)));
      }
      g.fill();
      const mask = await putAsset(await cut.convertToBlob({ type: 'image/png' }), 'mask', `part ${i}.png`, { parentId: photo.id });
      const box = { x0: Math.max(0, Math.floor(iw * (x - 1.25 * rx))), y0: Math.max(0, Math.floor(ih * (y - 1.25 * ry))), x1: Math.min(iw, Math.ceil(iw * (x + 1.25 * rx))), y1: Math.min(ih, Math.ceil(ih * (y + 1.25 * ry))) };
      const l = { ...placedAsInPhoto(c, photo, mask.id, box, `part ${i}`, 'torn', START_LOOSE.marginMm), id: `f${i}`, seed: 8000 + i }, aside = asideOf(i, START_LOOSE.asideMm);
      l.transform = { ...l.transform, x: l.transform.x + aside.x * mm, y: l.transform.y + aside.y * mm };
      st().updateProject((d) => { d.assets[mask.id] = mask; });
      st().addLayer(placeByHand(i === 8 ? { ...l, sticker: { ...DEFAULT_STICKER } } : l, c));
    }
    const line = (glue, width, points, id, seed) => add({ ...F.createGlueLayer(c), glue, strokes: [{ widthMm: width, points: points.map(([x, y]) => [w * x, h * y]) }] }, id, seed);
    const pour = (points) => pourGlitter({ path: points.map(([x, y]) => [(w * x) / mm, (h * y) / mm]) });
    line('hot-glue', 5, [[0.24, 0.58], [0.4, 0.6]], 'g1', 8101);
    line('pva', 9, [[0.66, 0.67], [0.76, 0.7], [0.84, 0.67]], 'g3', 8103);
    await window.__engine.whenIdle();
    await pour([[0.62, 0.65], [0.88, 0.7]]);
    line('hot-glue', 5, [[0.7, 0.9], [0.86, 0.87]], 'g2', 8102);
    const loop = Array.from({ length: 61 }, (_, i) => [w * 0.41 * Math.cos((i / 60) * 6.1), h * 0.42 * Math.sin((i / 60) * 6.1)]);
    add({ ...createCraftLayer('yarn', w / 2, h / 2, { path: loop, color: '#b3262c' }) }, 'y1', 8201);
    add({ ...createCraftLayer('button', w * 0.5, h * 0.075) }, 'y2', 8202);
    add({ ...F.createTextLayer(c, 'Merry'), transform: { x: w * 0.5, y: h * 0.22, rotation: 0, scale: 1, flipX: false } }, 't1', 8301);
    [['heart', '#b3202a', 0.24, 0.3, 0.45], ['circle', '#2f7d4f', 0.78, 0.6, 0.4], ['star', '#c9a227', 0.5, 0.5, 0.5]].forEach(([kind, colour, x, y, size], i) => add({ ...F.createShapeLayer(c, kind, colour), transform: { x: w * x, y: h * y, rotation: 0.3 * i, scale: size, flipX: false } }, `s${i}`, 8400 + i));
    // (a drag at the middle of the top shape takes this glue, and its glitter goes with it; the other pair stays)
    line('pva', 9, [[0.45, 0.5], [0.5, 0.505], [0.55, 0.495]], 'g4', 8104);
    await window.__engine.whenIdle();
    await pour([[0.44, 0.5], [0.56, 0.5]]);
  }
  if (name === 'packed' || name === 'packed-solid') {
    const kinds = ['star', 'heart', 'circle', 'rect'], colours = ['#2f7d4f', '#c9a227', '#b3202a', '#2a4d8f', '#e8dfc8', '#7a3b8f', '#d9822b', '#3c8d93'];
    const papers = ['cardstock', 'construction', 'kraft', 'tissue', 'vellum', 'foil', 'newspaper', 'magazine', 'watercolor', 'glitter', 'wrapping', 'crepe'].map((q) => (name === 'packed-solid' && (q === 'tissue' || q === 'vellum') ? 'cardstock' : q));
    const cuts = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];
    let s = 11;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const { putAsset } = window.__projectIO.assets;
    // the sample photos, each with a soft mask as a cut-out made by AI has (an oval, a few px of soft edge)
    const photos = [];
    for (const [n, f] of ['christmas-tree-presents.jpg', 'dog-corgi.jpg', 'cat-tabby.jpg', 'portrait-man-outdoors.jpg', 'portrait-man-studio.jpg'].entries()) {
      const image = await putAsset(await (await fetch(`/samples/${f}`)).blob(), 'source', f, {}, `a_packed_photo${n}`);
      const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d');
      g.fillStyle = '#000';
      g.fillRect(0, 0, c.width, c.height);
      g.filter = `blur(${Math.round(c.width / 300)}px)`;
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(c.width / 2, c.height / 2, c.width * 0.42, c.height * 0.44, 0, 0, 2 * Math.PI);
      g.fill();
      const mask = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'mask', f.replace(/\.\w+$/, '') + ' mask.png', { parentId: image.id }, `a_packed_mask${n}`);
      st().updateProject((d) => { d.assets[image.id] = image; d.assets[mask.id] = mask; }, { noHistory: true });
      photos.push({ image, mask });
    }
    for (let i = 0; i < 30; i++) {
      const { image, mask } = photos[i % photos.length], w = image.width * (0.25 + 0.5 * rnd()), h = image.height * (0.25 + 0.5 * rnd());
      const crop = { x: Math.round((image.width - w) * rnd()), y: Math.round((image.height - h) * rnd()), w: Math.round(w), h: Math.round(h) };
      const l = F.createImageLayer(p, { sourceAssetId: image.id, maskAssetId: i % 3 ? mask.id : null, crop, fitFraction: 0.12 + 0.25 * rnd() });
      add({ ...l, transform: { ...l.transform, x: W * (0.06 + 0.88 * rnd()), y: H * (0.06 + 0.88 * rnd()), rotation: (rnd() - 0.5) * 0.6 } }, `k${i}`, 8000 + i);
      look(`k${i}`, 'cut', { tool: cuts[i % cuts.length] });
    }
    for (let i = 0; i < 90; i++) {
      shape(kinds[i % 4], colours[i % 8], 0.05 + 0.9 * rnd(), 0.05 + 0.9 * rnd(), 0.2 + 0.5 * rnd(), `q${i}`, 8100 + i);
      look(`q${i}`, 'paper', { type: papers[i % papers.length] });
      look(`q${i}`, 'cut', { tool: cuts[(i >> 1) % cuts.length] });
    }
    const tapes = ['clear', 'masking', 'washi', 'duct', 'electrical'];
    for (let i = 0; i < 12; i++) strip(0.1 + 0.8 * rnd(), 0.1 + 0.8 * rnd(), (rnd() - 0.5) * 3, tapes[i % tapes.length], `t${i}`, 8300 + i);
    for (let i = 0; i < 6; i++) {
      const x = 0.1 + 0.8 * rnd(), y = 0.1 + 0.8 * rnd();
      add({ ...F.createGlueLayer(p), glue: i % 2 ? 'hot-glue' : 'pva', strokes: [{ widthMm: 5 + (i % 3), points: [[W * x, H * y], [W * x + 12 * k, H * y + 6 * k], [W * x + 24 * k, H * y]] }] }, `g${i}`, 8400 + i);
    }
    for (let i = 0; i < 3; i++) {
      const t = F.createTextLayer(p, ['Merry', 'and a happy', 'new year'][i]);
      add({ ...t, transform: { ...t.transform, x: W * (0.2 + 0.3 * i), y: H * (0.15 + 0.35 * i) } }, `w${i}`, 8500 + i);
    }
    await (await import('/src/glitter/actions.ts')).pourGlitter({ path: null });
  } else if (name === 'crowded') {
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
  } else if (name === 'over') {
    st().updateProject((d) => {
      d.background.overEdge = 'out';
      const to = (id, x, y) => { const l = d.layers.find((q) => q.id === id); l.transform.x = W * x; l.transform.y = H * y; };
      to('l1', 1, 0.3);
    });
    shape('heart', '#b3202a', 0.0, 0.55, 0.9, 'u1', 4301);
    shape('circle', '#2a4d8f', 0.6, 1.0, 0.8, 'u2', 4302);
    strip(0.99, 0.7, 0.2, 'masking', 'u6', 4106);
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
