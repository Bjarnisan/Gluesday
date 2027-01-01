#!/usr/bin/env node
/**
 * How long hot glue stops the page where a card is made whole at once: a folded card (glue on all its pages), a pop-up card, and the
 * sheets of a photo and of the ray traced view one works in (20 lines of glue), up to the first ray. No graphics card is asked for: what the renderer would be given is made as it
 * asks for it, in a real browser with real workers, and every mesh of it is hashed: the same card must give the same bits by any road.
 *
 *   npm run dev      then      node tests/perf/gluestops.mjs --base http://localhost:5173 [--only folded,popup,photo,traced] [--reps 3] [--lines 20] [--json out.json]
 *
 * stop: the longest stretch in which the page did not answer, `first`: until the card can be drawn, `all`: until its glue is as it stays.
 * paper: the same card without its glue, so what the glue costs is the difference.
 */
import { chromium } from 'playwright-core';
import { existsSync, writeFileSync } from 'node:fs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, ''), ONLY = opt('only', 'folded,popup,photo,traced').split(','), REPS = +opt('reps', 3), LINES = +opt('lines', 20), OUT = opt('json', '');
const own = '/opt/pw-browsers/chromium';
const browser = await chromium.launch(existsSync(own) ? { executablePath: own } : { channel: 'chrome' });

/** An empty page (what the development server's React files want to find is there). */
const PAGE = `<!doctype html><title>glue</title><script type="module">import R from '/@react-refresh'; R.injectIntoGlobalHook(window); window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => (t) => t; window.__vite_plugin_react_preamble_installed__ = true; window.set = true;</script>`;

/** In the page: makes one card and says how the page fared. */
const RUN = async ({ what, glued, lines }) => {
  const get = (p) => import(/* @vite-ignore */ `/src/${p}`);
  const [{ engine }, F, M, S, C, G] = await Promise.all([get('engine/Engine.ts'), get('model/factory.ts'), get('model/newMarks.ts'), get('three/scene3d/index.ts'), get('glue/hotSim/cache.ts'), get('three/scene3d/glue.ts')]);
  const { computeLight } = await get('render/light.ts'), R = await get('util/random.ts');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  R.setSeededRandom(7);
  const p = F.createProject({ dpi: 150 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = `stops-${what}`;
  let n = 0;
  const piece = (x, y, w, h, rotation = 0) => { const l = F.createShapeLayer(p, 'rect', '#c03028'); return { ...l, id: `piece${++n}`, seed: n, width: w * W, height: h * H, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation } }; };
  const line = (...pts) => { const l = F.createGlueLayer(p); return { ...l, id: `glue${++n}`, seed: n, glue: 'hot-glue', laid: M.glueLaid('hot-glue', 0.5), strokes: [{ widthMm: 4, points: pts.map(([x, y]) => [x * W, y * H]) }] }; };
  /** A sheet, glue over its edge, a piece on that glue, and a line on bare card. */
  const page = () => [piece(0.4, 0.35, 0.4, 0.2, 0.1), line([0.15, 0.3], [0.45, 0.38], [0.8, 0.34]), piece(0.6, 0.36, 0.25, 0.12, 0.3), line([0.2, 0.7], [0.5, 0.74], [0.8, 0.68])];
  const shown = (list) => list.filter((l) => glued || l.kind !== 'glue');
  let project = { ...p, layers: shown(page()) };
  if (what === 'folded') project = { ...project, opening: { v: 1, fold: 'side', open: 'front', parked: Object.fromEntries(['inside-left', 'inside-right', 'back'].map((q) => [q, { face: { color: '#ffffff', imageAssetId: null }, layers: shown(page()) }])) } };
  if (what === 'photo' || what === 'traced') {
    const layers = [];
    for (let i = 0; i < lines; i++) {
      const x = 0.05 + 0.5 * (i % 2), y = 0.06 + 0.09 * Math.floor(i / 2), kind = i % 3;
      if (kind === 1) layers.push(piece(x + 0.15, y, 0.2, 0.05, 0.05 * i));
      layers.push(line([x, y], [x + 0.2, y + 0.02], [x + 0.36, y - 0.01]));
      if (kind) layers.push(piece(x + 0.24, y, 0.12, 0.05, 0.1 * i));
    }
    project = { ...p, layers: shown(layers) };
  }
  R.setSeededRandom(null);
  const light = computeLight(project);
  const inputOf = async (q) => { for (const l of q.layers) await engine.builder.ensure(q, l); return engine.renderInput(q); };

  // the page's own clock: the longest time between two answers
  let last = 0, stop = 0, on = false;
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { const t = performance.now(); stop = Math.max(stop, t - last); last = t; if (on) ch.port2.postMessage(0); };
  const start = () => { on = true; stop = 0; last = performance.now(); ch.port2.postMessage(0); };
  const bits = async (scene) => {
    const parts = [];
    for (const s of [...scene.sheets, ...scene.solids]) {
      let h = 0x811c9dc5;
      const g = s.mesh.glue;
      for (const a of [s.mesh.position, s.mesh.normal, s.mesh.index, ...(g ? [g] : [])]) { const b = new Uint32Array(a.buffer, a.byteOffset, a.length); for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0; }
      h = Math.imul(h ^ C_hash(JSON.stringify([s.mesh.strands, s.mesh.bubbles])), 0x01000193) >>> 0;
      parts.push(`${s.id}:${h.toString(36)}`);
    }
    return parts;
  };
  const C_hash = (t = '') => { let h = 5381; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) + t.charCodeAt(i)) >>> 0; return h; };
  /** Asked again whenever more has come, as the renderer is, until nothing is on its way. */
  const settled = async (ask, own) => {
    let gen = -1, scene = null, first = 0;
    const t0 = performance.now();
    for (let quiet = 0; quiet < 12; ) {
      const now = C.hotSimGeneration();
      if (gen !== now || ask.behind?.()) { gen = now; scene = ask(); first ||= performance.now() - t0; quiet = 0; } else quiet++;
      await wait(60);
      if (C.slowShapePending([...ids])) quiet = 0;
    }
    // (a card whose glue goes by a name of its own says itself when it has settled)
    if (own) { await own(); scene = ask(); return { scene, first, all: performance.now() - t0 }; }
    return { scene, first, all: performance.now() - t0 - 12 * 60 };
  };
  const ids = new Set(project.layers.map((l) => l.id));
  let out;
  if (what === 'folded') {
    const { useStore } = await get('state/store.ts'), view = await get('ui/pages/card3d/cardView.ts'), P = await get('model/pages.ts'), { finish } = await get('util/steps.ts');
    for (const l of P.allLayers(project)) ids.add(l.id);
    useStore.setState({ project });
    let pose = null, drawn = '';
    const { useRenderMode } = await get('state/renderMode.ts');
    const three = () => useRenderMode.setState((q) => ({ status: { ...q.status, mode: 'three' } }));
    three();
    engine.setScenePose = (q) => { pose = q; };
    engine.setInteracting = engine.requestRender = () => {};
    engine.whenIdle = async () => {};
    await view.showCard('open');
    const input = await inputOf(P.pageProject(project, 'front')), builder = new S.SceneBuilder();
    let behind = null;
    start();
    const ask = () => { behind = null; drawn = pose.key; const open = builder.build(input, { light, ...(S.follow ? { later: (u) => (behind = u) } : {}) }); return pose.apply(open, input, light); };
    // (the card opens meanwhile: every place it passes is drawn)
    ask.behind = () => pose.key !== drawn;
    out = await settled(ask);
    // (shown once more, now that all is settled: the end by any road)
    on = false;
    view.leaveCardView();
    await wait(100);
    three();
    await view.showCard('open');
    out.scene = (await settled(ask)).scene;
  } else if (what === 'popup') {
    const { popupScenes } = await get('popup/scene.ts'), { solve } = await get('popup/solver.ts'), { unitsOf } = await get('popup/units.ts'), { layerMatrix } = await get('engine/Engine.ts'), { mat3Apply } = await get('render/glkit.ts');
    const input = await inputOf(project), ppm = p.canvas.dpi / 25.4, w = W / ppm, h = H / ppm;
    const members = project.layers.flatMap((l, z) => { const b = engine.builder.latest(l.id); if (l.kind !== 'shape' || !b) return []; const m = layerMatrix(l, b); return [{ layerId: l.id, z, rings: b.pieces.flatMap((q) => q.rings.map((r) => r.map(([x, y]) => mat3Apply(m, x, y).map((v) => v / ppm)))) }]; });
    // (the piece on the glue stands; the sheet under it stays on the wall)
    const units = unitsOf(members, w * h).slice(-1), solution = solve(units.map((u) => u.piece), w, h);
    const plan = { solution, units, moved: new Map(), art: { colors: new Map() } }, make = popupScenes(() => (more = true));
    let more = false;
    start();
    // (every picture of the engine has an input of its own)
    const ask = () => ((more = false), make({ ...input }, light, plan, Math.PI / 2, 'v'));
    ask.behind = () => more;
    out = await settled(ask, make.settled);
    on = false;
    make.stop?.();
    const anew = popupScenes(() => (more = true)), again = () => ((more = false), anew({ ...input }, light, plan, Math.PI / 2, 'v'));
    again.behind = () => more;
    out.scene = (await settled(again, anew.settled)).scene;
  } else if (what === 'traced') {
    // (as RayRenderer.ts load, asked again whenever more glue has come)
    const { breathe } = await get('raytrace/photo/heavy.ts'), input = await inputOf(project), builder = new S.SceneBuilder(), whole = await get('three/scene3d/whole.ts').catch(() => null);
    const t0 = performance.now(), load = async (b, i) => (whole ? whole.builtWhole(b, i, { light }, breathe, () => false) : b.build(i, { light }));
    start();
    let gen = -1, first = 0, scene = null;
    for (let quiet = 0; quiet < 12; ) {
      const now = C.hotSimGeneration();
      if (gen !== now) { gen = now; await wait(220); scene = await load(builder, input); first ||= performance.now() - t0; quiet = 0; } else quiet++;
      await wait(60);
      if (C.slowShapePending([...ids])) quiet = 0;
    }
    out = { scene, first, all: performance.now() - t0 - 12 * 60 };
  } else {
    const { LIFE } = await get('raytrace/shape/life.ts'), { breathe } = await get('raytrace/photo/heavy.ts');
    const input = await inputOf(project), builder = new S.SceneBuilder(), sheets = await get('three/scene3d/photoGlue.ts').catch(() => null);
    const gently = async (steps) => { for (;;) { const r = steps.next(); if (r.done) return r.value; await breathe(); } };
    start();
    const t0 = performance.now();
    // (as RayRenderer.ts photoSheets: before, the sheets were made twice, once to learn which strokes are to be laid)
    let scene = null, first = 0;
    if (sheets) {
      await C.laySlow(sheets.photoStrokes([input]));
      first = performance.now() - t0;
      await sheets.photoGlue([input]);
      scene = await gently(builder.buildSteps(input, { light, photo: LIFE }));
    } else {
      scene = await gently(builder.buildSteps(input, { light, photo: LIFE }));
      first = performance.now() - t0;
      const toLay = C.takeWantedSlow();
      if (toLay.length) { await C.laySlow(toLay); scene = await gently(builder.buildSteps(input, { light, photo: LIFE })); }
    }
    out = { scene, first, all: performance.now() - t0 };
  }
  on = false;
  return { stop: Math.round(stop), first: Math.round(out.first), all: Math.round(out.all), bits: await bits(out.scene) };
};

const rows = [], mid = (v) => v.sort((a, b) => a - b)[v.length >> 1];
for (const what of ONLY)
  for (const glued of [false, true]) {
    const got = [];
    for (let r = 0; r < REPS; r++) {
      const page = await browser.newPage();
      await page.route('**/blank.html', (q) => q.fulfill({ contentType: 'text/html', body: PAGE }));
      page.on('pageerror', (e) => console.error('page:', e.message));
      await page.goto(`${BASE}/blank.html`);
      await page.waitForFunction('window.set');
      got.push(await page.evaluate(RUN, { what, glued, lines: LINES }));
      await page.close();
    }
    const row = { what, glued, stop: mid(got.map((g) => g.stop)), first: mid(got.map((g) => g.first)), all: mid(got.map((g) => g.all)), bits: got[0].bits, same: got.every((g) => g.bits.join() === got[0].bits.join()) };
    rows.push(row);
    console.log(`${what.padEnd(7)} ${glued ? 'glue ' : 'paper'}  longest stop ${String(row.stop).padStart(6)} ms   first ${String(row.first).padStart(6)} ms   all ${String(row.all).padStart(6)} ms   ${row.bits.length} meshes${row.same ? '' : ', NOT the same every time'}`);
  }
if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
await browser.close();
