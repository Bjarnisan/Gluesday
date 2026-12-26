/**
 * The making-of film of a birthday card with every kind of thing on all four pages, in a real browser. Checks that each
 * layer can be seen in the last picture of its page (the front's is the film's final frame). Start the dev server first:
 *   node tests/film/everyKind.mjs <url> <out folder> [film seconds]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'film-kinds';
const seconds = Number(process.argv[4]) || undefined;
mkdirSync(join(out, 'frames'), { recursive: true });

/** Runs in the page: the card is made one edit at a time, so the undo history is its story. */
async function makeCard() {
  const load = (p) => import(/* @vite-ignore */ p);
  const [factory, pages, craft, sticker, draw, drawTool, glitter, assets] = await Promise.all(
    ['/src/model/factory.ts', '/src/model/pages.ts', '/src/craftbox/model.ts', '/src/model/sticker.ts', '/src/ui/viewport/DrawSurface.tsx', '/src/ui/viewport/drawStore.ts', '/src/glitter/actions.ts', '/src/assets/assetStore.ts'].map((p) => load(p).catch(() => ({}))),
  );
  const store = window.__store;
  const st = () => store.getState();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const blank = factory.createProject({ name: 'Birthday card' });
  blank.background.color = '#f6f1e4';
  store.setState({ project: blank, past: [], future: [] });
  await sleep(600);
  const P = () => st().project;
  const add = async (layer, more = {}, at = {}) => {
    const l = { ...layer, ...more, transform: { ...layer.transform, ...at } };
    st().updateProject((d) => void d.layers.push(structuredClone(l)), { label: `Add ${l.name}` });
    await sleep(700);
    return l;
  };
  const shape = (kind, color, x, y, w, h, name, more = {}) => add(factory.createShapeLayer(P(), kind, color), { width: w, height: h, name, ...more }, { x, y });
  const letters = (text, size, x, y, more = {}) => add(factory.createTextLayer(P(), text, { balance: false }), { sizeMm: size, ...more }, { x, y });
  const written = (text, tool, size, x, y) => letters(text, size, x, y, { written: { v: 1, tool }, palette: ['#23336b'], colorMode: 'single' });
  const thing = (kind, x, y, more = {}) => add(craft.createCraftLayer(kind, x, y, more));
  const stroke = async (tool, color, widthMm, points) => {
    drawTool.useDraw.getState().set({ tool, color, widthMm });
    draw.addStroke(points);
    await sleep(700);
  };
  const wave = (x, y, w, h, n = 24) => Array.from({ length: n + 1 }, (_, i) => [x + (w * i) / n, y + h * Math.sin((i / n) * Math.PI * 4)]);

  // ---- the front --------------------------------------------------------------------------------------------------------
  await shape('rect', '#8a5a3b', 750, 1430, 620, 260, 'Cake');
  await shape('rect', '#f0b7c6', 750, 1270, 660, 90, 'Icing');
  for (const [i, x] of [600, 750, 900].entries()) await shape('rect', ['#2f6db5', '#d5483b', '#3b8f5a'][i], x, 1140, 40, 170, `Candle ${i + 1}`);
  // a photograph (made here): a balloon
  const c = new OffscreenCanvas(300, 400);
  const g = c.getContext('2d');
  g.fillStyle = '#d5483b';
  g.beginPath();
  g.ellipse(150, 200, 145, 195, 0, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(95, 120, 30, 55, 0.5, 0, 7);
  g.fill();
  const meta = await assets.putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', 'balloon.png');
  const mask = new OffscreenCanvas(300, 400);
  const mg = mask.getContext('2d');
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, 300, 400);
  mg.fillStyle = '#fff';
  mg.beginPath();
  mg.ellipse(150, 200, 146, 196, 0, 0, 7);
  mg.fill();
  const cutOut = await assets.putAsset(await mask.convertToBlob({ type: 'image/png' }), 'mask', 'balloon mask.png');
  st().updateProject((d) => void ((d.assets[meta.id] = meta), (d.assets[cutOut.id] = cutOut)), { noHistory: true });
  const balloon = factory.createImageLayer(P(), { sourceAssetId: meta.id, maskAssetId: cutOut.id, crop: { x: 0, y: 0, w: 300, h: 400 }, name: 'Balloon', fitFraction: 0.22 });
  await add(balloon, {}, { x: 260, y: 620 });
  await letters('HAPPY BIRTHDAY', 9, 750, 210);
  await shape('star', '#f2b632', 1180, 560, 280, 280, 'Star sticker', { sticker: { ...sticker.DEFAULT_STICKER } });
  await letters('SIX', 14, 1180, 900, { sticker: { ...sticker.DEFAULT_STICKER }, name: 'Sticker letters' });
  const tape = factory.createTapeLayer(P(), 330, 420, -0.5);
  await add(tape, { tape: 'washi', color: '#7fb6c9', lengthMm: 30, widthMm: 12 });
  await thing('yarn', 300, 1000, { path: Array.from({ length: 30 }, (_, i) => [Math.sin(i / 4) * 40, -200 + i * 13]), color: '#2f6db5' });
  await thing('button', 540, 1430, { color: '#f2b632', sizeMm: 14 });
  await thing('eyes', 850, 1420, { sizeMm: 9 });
  await thing('cotton', 1250, 1300, { sizeMm: 24 });
  const glue = factory.createGlueLayer(P());
  await add(glue, { glue: 'pva', wet: true, strokes: [{ points: wave(470, 620, 520, 40), widthMm: 7 }] });
  await sleep(800);
  const prefs = (await load('/src/ui/panels/toolPrefs.ts')).useToolPrefs.getState();
  prefs.set({ glitterAmount: 1 });
  const perMm = P().canvas.dpi / 25.4;
  // (only half of the smear gets glitter, so the glue itself can still be seen)
  const poured = await glitter.pourGlitter({ path: wave(470, 620, 520, 40).slice(0, 13).map(([x, y]) => [x / perMm, y / perMm]) });
  await sleep(900);
  await written('love from all of us', 'felt', 7, 750, 1900);
  await stroke('crayon', '#3b8f5a', 3, wave(220, 1650, 500, 35));
  await letters('YAY', 9, 1180, 1620);
  // the drawing is taken up again after the other words
  await stroke('crayon', '#d5483b', 3, wave(760, 1760, 420, 30));
  await stroke('crayon', '#f2b632', 3, wave(300, 1740, 300, 25));

  // ---- the other pages ----------------------------------------------------------------------------------------------------
  const turn = async (page) => {
    store.setState({ project: pages.switchPage(P(), page) });
    await sleep(500);
  };
  store.setState({ project: pages.foldCard(P(), 'side') });
  await turn('inside-left');
  await letters('NOW YOU ARE', 9, 750, 500);
  await written('six!', 'crayon', 22, 750, 1000);
  await shape('heart', '#d5483b', 750, 1550, 340, 320, 'Heart');
  await turn('inside-right');
  await written('Come and eat cake\non Saturday at three', 'pencil', 8, 750, 600);
  await shape('star', '#2f6db5', 750, 1200, 340, 340, 'Blue star sticker', { sticker: { ...sticker.DEFAULT_STICKER, backing: 'clear' } });
  await stroke('felt', '#23336b', 2, wave(300, 1650, 900, 60, 40));
  await turn('back');
  await thing('button', 750, 1500, { color: '#2f6db5', sizeMm: 18, name: 'Back button' });
  await letters('MADE BY HAND', 7, 750, 1750);
  await turn('front');
  await sleep(2500);
  return { poured };
}

/** Runs in the page: the film, and per layer whether the last picture of its page shows it. */
async function filmAndCheck(seconds) {
  const load = (p) => import(/* @vite-ignore */ p);
  const { makeFilm } = await load('/src/film/film.ts');
  const { onPage } = await load('/src/film/plan.ts');
  const { captureFor, withCapture } = await load('/src/model/capture.ts');
  const { layoutOf } = await load('/src/render/capture/caps.ts');
  const { engine } = await load('/src/engine/Engine.ts');
  const s = window.__store.getState();
  const history = [...s.past.map((e) => e.project), s.project];
  const frames = [];
  const film = await makeFilm({ history, seconds, onPose: (c, i, label, seen) => frames.push({ i, label, seen, url: c.toDataURL('image/jpeg', 0.86) }) });

  const front = onPage(s.project, 'front');
  const lens = withCapture({ ...front.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' }));
  const { cardPlace, W } = await load('/src/film/camera.ts');
  const { w: cardW, h: cardH } = cardPlace(front.canvas.widthPx, front.canvas.heightPx);
  const k = cardW / front.canvas.widthPx;
  const w = Math.round(cardW / 2), h = Math.round(cardH / 2);
  const pixels = (img, sx, sy, sw, sh) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    // (a little soft: thin bright lines must not count as missing because the camera sits half a pixel off)
    g.filter = 'blur(1.5px)';
    g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  };
  const eng = new engine.constructor({ viewport: false });
  const gl = document.createElement('canvas');
  eng.attach(gl);
  const shot = async (p) => {
    eng.setProject(p);
    const all = await createImageBitmap(await eng.exportPng(k));
    const f = layoutOf(p).frameRect;
    return pixels(all, Math.max(0, Math.round(-f[0] * k)), Math.max(0, Math.round(-f[1] * k)), cardW, cardH);
  };

  const results = [];
  const order = [...new Set(frames.flatMap((f) => (f.label.startsWith('page done ') ? [f.label.slice(10)] : []))), 'front'];
  for (const page of order) {
    const p = { ...onPage(s.project, page), finish: lens };
    const last = page === 'front' ? frames[frames.length - 1] : frames.filter((f) => f.label === `page done ${page}`).pop();
    const img = await createImageBitmap(await (await fetch(last.url)).blob());
    const full = await shot(p);
    // the camera sits a hair differently in every picture: find where the card is
    let best = null;
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        // (where the camera of that picture has the card)
        const { view, card } = last.seen, z = W / (view.x1 - view.x0);
        const got = pixels(img, (card.x0 - view.x0) * z + dx, (card.y0 - view.y0) * z + dy, cardW * z, cardH * z);
        let e = 0;
        for (let i = 0; i < got.length; i += 4) e += Math.abs(got[i] - full[i]) + Math.abs(got[i + 1] - full[i + 1]) + Math.abs(got[i + 2] - full[i + 2]);
        if (!best || e < best.e) best = { e, got };
      }
    for (const layer of p.layers) {
      const without = await shot({ ...p, layers: p.layers.filter((l) => l.id !== layer.id) });
      let n = 0, near = 0, far = 0;
      for (let i = 0; i < full.length; i += 4) {
        const d = Math.abs(full[i] - without[i]) + Math.abs(full[i + 1] - without[i + 1]) + Math.abs(full[i + 2] - without[i + 2]);
        if (d < 12) continue;
        n++;
        for (let ch = 0; ch < 3; ch++) (near += Math.abs(best.got[i + ch] - full[i + ch])), (far += Math.abs(best.got[i + ch] - without[i + ch]));
      }
      results.push({ page, name: layer.name, kind: layer.kind, pixels: n, seen: n >= 8 && near < far * 0.75, near: n ? Math.round(near / n) : 0, far: n ? Math.round(far / n) : 0 });
    }
  }
  eng.releaseGpu();
  eng.detach();
  let bin = '';
  for (let i = 0; i < film.bytes.length; i += 0x8000) bin += String.fromCharCode(...film.bytes.subarray(i, i + 0x8000));
  return { results, frames, bytes: btoa(bin), ext: film.ext, seconds: film.seconds, ms: film.ms, beats: film.beats };
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist'] });
let failed = true;
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.goto(`${url}/?theme=kraft`, { waitUntil: 'load', timeout: 180000 });
  await page.getByText('Show me an example').click({ timeout: 180000 });
  await page.waitForFunction(() => window.__store.getState().project.layers.length > 3, null, { timeout: 120000 });
  await page.waitForTimeout(6000);
  console.log(await page.evaluate(makeCard));
  const r = await page.evaluate(filmAndCheck, seconds);
  writeFileSync(join(out, `every-kind.${r.ext}`), Buffer.from(r.bytes, 'base64'));
  for (const f of r.frames) writeFileSync(join(out, 'frames', `f${String(f.i).padStart(3, '0')}.jpg`), Buffer.from(f.url.split(',')[1], 'base64'));
  writeFileSync(join(out, 'frames', 'labels.json'), JSON.stringify(r.frames.map((f) => f.label)));
  console.log(r.beats.join('\n'));
  console.table(r.results);
  console.log({ frames: r.frames.length, seconds: r.seconds, ms: r.ms });
  failed = r.results.some((x) => !x.seen);
  console.log(failed ? 'FAILED: a layer cannot be seen' : `ok: all ${r.results.length} layers can be seen`);
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
