#!/usr/bin/env node
/**
 * Moving a piece draws only that piece and what lies over it; what lies under it is kept as a picture and put back
 * (src/render/under.ts). This gate: a long row of edits, each picture against the same card drawn from nothing. Every pixel of the
 * scene (colour and height, as the floats they are) and of the finished picture has to be the same.
 *
 *   node tests/zoom/under.mjs [--base <url>] [--card] [--steps 24] [--only demo,tape,edges,sheer]
 *
 * With a control: one kept picture is put back wrong on purpose, and the comparison has to see it.
 *
 * Since 27 Dec 2026 a small change draws only its own part of the picture (tests/zoom/patch.mjs); this is what is left for the changes
 * and cards where that cannot be. So that way is switched off here (debugFlags.noPatch); the limits are the same as before.
 */
// Drawn in software: a graphics driver now and then rounds the last bit another way (settleGpu in lib.mjs), software gives one answer.
// --card draws on the graphics card instead; differences there are listed beside what the driver does by itself.
const CARD = process.argv.includes('--card');
if (!CARD) process.env.GLUESDAY_ANGLE ||= 'swiftshader';
const { flag, num, reporter, withDemo } = await import('./lib.mjs');

const rep = reporter('under');
const ALL = ['demo', 'tape', 'edges', 'sheer'];
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : ALL;
const STEPS = num('steps', 24);

/** In the page: the demo card with more of what takes notice of its neighbours. */
function dress(name) {
  const st = () => window.__store.getState(), F = window.__projectIO.factory;
  const look = (id, part, patch) => st().updateLayer(id, (d) => { d.look = { ...d.look, [part]: { ...(d.look[part] ?? {}), ...patch } }; });
  const add = (l, id, seed) => st().addLayer({ ...l, id, seed });
  const p = st().project, W = p.canvas.widthPx, H = p.canvas.heightPx, k = p.canvas.dpi / 25.4;
  const strip = (x, y, turn, tape, id, seed) => add({ ...F.createTapeLayer(p, W * x, H * y, turn), tape, lengthMm: 40, widthMm: 15 }, id, seed);
  if (name === 'tape') {
    // strips across each other and over pieces, wet glue, a hot glue stroke in the middle of the stack, a piece on hot glue
    strip(0.35, 0.3, 0.4, 'clear', 'u1', 4101);
    strip(0.4, 0.32, -0.7, 'washi', 'u2', 4102);
    add({ ...F.createGlueLayer(p), glue: 'pva', strokes: [{ widthMm: 8, points: [[W * 0.2, H * 0.4], [W * 0.2 + 10 * k, H * 0.4 + 5 * k], [W * 0.2 + 20 * k, H * 0.4]] }] }, 'u3', 4103);
    add({ ...F.createGlueLayer(p), glue: 'hot-glue', strokes: [{ widthMm: 6, points: [[W * 0.5, H * 0.7], [W * 0.5 + 25 * k, H * 0.7 - 6 * k]] }] }, 'u4', 4104);
    add({ ...F.createShapeLayer(p, 'heart', '#2f7d4f'), transform: { x: W * 0.55, y: H * 0.7, rotation: 0.2, scale: 1, flipX: false } }, 'u5', 4105);
    strip(0.45, 0.35, 1.1, 'clear', 'u6', 4106);
    look('l3', 'glue', { type: 'hot-glue', amount: 0.8, mess: 0.6, lift: 0.4 });
  } else if (name === 'edges') {
    st().updateProject((d) => { d.background.edge = 'torn'; d.finish = { ...d.finish, showSurface: true }; });
    look('l1', 'cut', { tool: 'torn' });
    look('l3', 'cut', { tool: 'burned' });
  } else if (name === 'sheer') {
    // paper one sees through reads what lies under it
    look('l1', 'paper', { type: 'tissue' });
    look('l3', 'paper', { type: 'vellum' });
    add({ ...F.createShapeLayer(p, 'circle', '#c9a227'), look: { paper: { type: 'tissue' } }, transform: { x: W * 0.4, y: H * 0.35, rotation: 0, scale: 1.2, flipX: false } }, 'u1', 4201);
  }
}

/** In the page: the row of edits, drawn as the program draws them, then each of the same cards from nothing. */
async function compare({ steps, seed, zoom }) {
  const st = () => window.__store.getState(), e = window.__engine, r = e.renderer, gl = r.kit.gl, flags = r.constructor.debugFlags;
  flags.noPatch = true;
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  if (zoom) st().setUi({ zoom, panX: e.canvas.clientWidth / 2 - 640 * zoom, panY: e.canvas.clientHeight / 2 - 800 * zoom });
  const settled = async () => { await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); await e.whenIdle(); };
  await settled();
  const fbo = gl.createFramebuffer(), same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  // how far apart two pictures are: how many values, and the largest difference of one
  const apart = (a, b) => { let n = 0, d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { n++; d = Math.max(d, Math.abs(a[i] - b[i])); } return n ? `${n} by ${d.toPrecision(2)}` : ''; };
  const frame = () => [...r.liveFrames].find((x) => x.out.textures[0] === e.lastResult.texture);
  const diff = [], noise = [];
  const shot = () => {
    const f = frame();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const out = [];
    for (const [tex, type, A] of [[f.acc.textures[0], gl.FLOAT, Float32Array], [f.acc.textures[1], gl.FLOAT, Float32Array], [f.out.textures[0], gl.UNSIGNED_BYTE, Uint8Array]]) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      const px = new A(f.w * f.h * 4);
      gl.readPixels(0, 0, f.w, f.h, gl.RGBA, type, px);
      out.push(px);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (gl.getError()) throw new Error('GL error while reading');
    return out;
  };
  // the row: mostly the same piece again (a drag), now and then another one, something added, removed, reordered, faded
  let used = 0;
  const put = r.restoreUnder;
  r.restoreUnder = function (...a) { used++; return put.apply(this, a); };
  let at = 0, P = e.getProject();
  const set = (id, d) => (P = { ...P, layers: P.layers.map((l) => (l.id === id ? { ...l, ...d(l) } : l)) });
  const shift = (l, dx, dy, turn) => ({ transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy, rotation: l.transform.rotation + turn } });
  for (let i = 0; i < steps; i++) {
    // (on the card itself, past the store: a piece that is taped down may move here too)
    const L = P.layers, dice = rnd();
    if (i % 6 === 0) at = Math.floor(rnd() * L.length);
    const l = L[Math.min(at, L.length - 1)];
    if (i > 3 && dice < 0.06) P = { ...P, layers: [...L, { ...window.__projectIO.factory.createShapeLayer(P, 'star', '#b3202a'), id: `n${i}`, seed: 77 + i, transform: { x: 300 + 900 * rnd(), y: 300 + 1300 * rnd(), rotation: rnd(), scale: 0.7, flipX: false } }] };
    else if (i > 3 && dice < 0.1 && L.length > 5) P = { ...P, layers: L.filter((x) => x !== l) };
    else if (dice < 0.16) set(l.id, () => ({ opacity: 0.5 + 0.5 * rnd() }));
    else set(l.id, (x) => shift(x, 40 * (rnd() - 0.5), 40 * (rnd() - 0.5), 0.05 * (rnd() - 0.5)));
    e.setProject(P);
    if (dice < 0.1) await settled();
    e.frame();
    // the same card at once from nothing, twice (the second says what the driver itself does); then as it was, so that the row goes on
    const f = frame(), mine = shot(), before = { drawn: f.drawn, sceneKey: f.sceneKey, capKey: f.capKey };
    const fresh = [0, 1].map(() => { flags.drawAll = true; const u = f.under; f.under = undefined; f.sceneKey = f.capKey = null; r.viewGlowCache = null; e.frame(); f.under = u; flags.drawAll = false; return shot(); });
    Object.assign(f, before);
    ['colour', 'height', 'picture'].forEach((w, j) => {
      if (!same(fresh[0][j], fresh[1][j])) noise.push(`${i}: ${w} ${apart(fresh[0][j], fresh[1][j])}`);
      else if (!same(mine[j], fresh[0][j])) diff.push(`${i}: ${w} ${apart(mine[j], fresh[0][j])}`);
    });
  }
  delete r.restoreUnder;
  // the control: what is put back is the height of nothing
  const top = P.layers.at(-1).id;
  const nudge = () => { set(top, (x) => shift(x, 3, 0, 0)); e.setProject(P); e.frame(); };
  nudge(); nudge();
  r.restoreUnder = function (kept, ctx, f, ...at) { put.call(this, kept, ctx, f, ...at); gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw); gl.clearBufferfv(gl.COLOR, 0, [0, 1, 1, 1]); };
  nudge();
  const bad = shot();
  delete r.restoreUnder;
  flags.drawAll = true; r.invalidate(); e.frame();
  const good = shot();
  flags.drawAll = false; r.invalidate(); e.frame();
  gl.deleteFramebuffer(fbo);
  return { size: [e.lastResult.width, e.lastResult.height], mode: e.lastResult.mode ?? 'whole', steps, used, diff, noise, seen: !same(bad[1], good[1]) };
}

for (const name of ALL.filter((n) => ONLY.includes(n)))
  for (const zoom of [0, 1.4])
    await withDemo({ width: CARD ? 1100 : 520, height: CARD ? 800 : 400, dpr: 1, settle: CARD, setup: ({ page }) => page.evaluate(dress, name) }, async ({ page }) => {
      const r = await page.evaluate(compare, { steps: STEPS, seed: 5 + 7 * ALL.indexOf(name) + (zoom ? 100 : 0), zoom });
      const where = `${name}, ${r.mode === 'view' ? 'close up' : 'whole card'}`;
      rep.check('NFR-086', `${where}: ${r.steps} edits, every picture as if drawn from nothing`, r.diff.length === 0, { differs: r.diff.slice(0, 6), of: r.size.join('x') });
      rep.info('NFR-086', `${where}: drawn twice from nothing and not the same (the driver)`, { times: r.noise.length, first: r.noise.slice(0, 3) });
      rep.check('NFR-086', `${where}: what lies under is really kept`, r.used >= r.steps * 0.4, { times: r.used });
      rep.check('NFR-086', `${where}: control, a wrong one is seen`, r.seen);
    });
rep.done();
