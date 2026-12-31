#!/usr/bin/env node
/**
 * Moving the skill of the whole card ("Every piece" in the Style tab) on a card with many pieces: every piece is cut anew.
 *
 *   node tests/perf/wholeskill.mjs --base http://127.0.0.1:8766 [--what skill,level,glue,wrinkle] [--reps 3] [--steps 60] [--every 40] [--zoom 1]
 *                                  [--exe <a Chromium in place of Edge>] [--soft [--no-draw]] [--json out.json] [--list]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`) or the dev server. The card is made here, always the same: the demo
 * card's pieces and more like them, 40 that follow the card's skill (shapes, two photos four times, three texts), fixed ids and seeds.
 * The real slider is dragged with the mouse: --steps moves, one each --every ms, from Weekend crafter down and up again to the end value.
 * level: one click on Kindergarten. glue: one click on White glue, for every piece. wrinkle: all pieces picked, the wrinkles of their paper
 * dragged. For these `first` and `all` are what counts.
 * --zoom: so many times closer than the whole card, so that some pieces lie outside the view. --soft: without a graphics card; the drawing
 * then costs far more than the cutting. --no-draw leaves out just the graphics card's part (nothing is drawn, the page does all else): the
 * times are those of the cutting. Middle of --reps, ms:
 *   first     from the first change of the value to the first picture with a piece cut for a value of this drag
 *   pictures  pictures with something new while the thumb moved, and `gap`: the longest time without one
 *   along     pieces that changed at all while the thumb moved, and `old`: those that after letting go still showed a value passed by before
 *   stop      the longest task of the page's thread in the drag, and `after`: the same after letting go
 *   all       from letting go until every piece is there at the end value, whole, and drawn
 *   begun     builds begun (`quick`: at half size), `up`: given up before they were through, `waste`: made to the end and never on screen
 *   dup       builds begun a second time for a value they had been begun for already
 *   keys      time the page spent on finding out what has changed, all steps together, ms
 * Then: `undo` steps the drag left (1), and `card`: a sum over every byte of the finished pieces. Two builds of the program that make the
 * same card give the same sum. `anew`: the same card built afresh gives the same sum.
 */
import { chromium } from 'playwright-core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readFileSync, writeFileSync } from 'node:fs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), EXE = opt('exe', ''), OUT = opt('json', '');
const REPS = +opt('reps', 3), STEPS = +opt('steps', 60), EVERY = +opt('every', 40), ZOOM = +opt('zoom', 1), WHAT = opt('what', 'skill').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** 40 pieces that follow the card's skill. */
function card() {
  const z = unzipSync(new Uint8Array(readFileSync(new URL('../../src/project/__tests__/samples/1.0.0-demo.gluesday', import.meta.url))));
  const file = JSON.parse(strFromU8(z['project.json'])), { widthPx: W, heightPx: H } = file.canvas;
  delete z['history.json'];
  for (const l of file.layers) if (l.look?.cut) delete l.look.cut.skill;
  const of = (kind) => file.layers.filter((l) => l.kind === kind), shapes = of('shape'), images = of('image'), texts = of('text');
  const kinds = ['star', 'heart', 'circle', 'moon', 'rect', 'tree'];
  const add = (from, i, scale, more = {}) => file.layers.push({
    ...structuredClone(from), id: `many_${i}`, name: `Piece ${i}`, seed: (from.seed + 7919 * (i + 1)) >>> 0, ...more,
    transform: { ...from.transform, x: Math.round(W * (0.1 + 0.16 * (i % 6))), y: Math.round(H * (0.07 + 0.15 * Math.floor(i / 6))), rotation: ((i * 37) % 11) * 0.05 - 0.25, scale },
  });
  for (let i = 0; i < 35; i++) {
    if (i % 6 === 5) add(images[i % images.length], i, 0.35);
    else if (i % 12 === 4) add(texts[0], i, 0.3);
    else add(shapes[i % shapes.length], i, 0.3 + 0.05 * (i % 5), { shape: kinds[i % kinds.length] });
  }
  file.name = 'Forty pieces';
  z['project.json'] = strToU8(JSON.stringify(file));
  return { b64: Buffer.from(zipSync(z, { level: 0 })).toString('base64'), follow: file.layers.filter((l) => ['shape', 'image', 'text'].includes(l.kind)).length };
}

const PROBE = (nodraw) => {
  const P = (window.__whole = { on: false, tasks: [] });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => P.tasks.push([e.startTime, e.duration]))).observe({ type: 'longtask' });
  if (nodraw) for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const g = WebGL2RenderingContext.prototype, was = g[k]; g[k] = function (...a) { if (this.canvas?.className !== 'viewport-canvas') return was.apply(this, a); }; }
  P.watch = () => {
    const e = window.__engine, b = e.builder, build = b.build, set = e.setProject;
    // (every build and what became of it)
    b.build = function (id, p, l, key, preview, signal) {
      const r = { id, key, preview, t: performance.now(), ended: 0, up: false, shown: 0 };
      if (P.on) P.builds.push(r);
      return build.call(this, id, p, l, key, preview, signal).then((v) => (P.of.set(v, r), (r.ended = performance.now()), (r.up = signal.aborted), v), (err) => { r.ended = performance.now(); r.up = true; throw err; });
    };
    e.setProject = function (p) { const t = performance.now(), r = set.call(this, p); if (P.on) P.keys += performance.now() - t; return r; };
    // (what lies in the picture now has been on screen)
    e.onFrame(() => {
      if (!P.on) return;
      const t = performance.now();
      let anew = 0;
      for (const l of window.__store.getState().project.layers) { const r = P.of.get(b.latest(l.id)); if (r && !r.shown) { r.shown = t; anew++; if (P.let) { if (r.key !== b.states.get(l.id)?.target) P.old.add(l.id); } else P.along.add(l.id); } }
      if (anew) P.pics.push([t, anew]);
      P.last = t;
    });
    window.__store.subscribe((s, was) => { if (P.on && s.project !== was.project) P.steps.push(performance.now()); });
  };
  P.start = () => { Object.assign(P, { on: true, builds: [], of: new WeakMap(), pics: [], steps: [], keys: 0, tasks: [], along: new Set(), old: new Set(), let: 0, last: 0, undo: window.__store.getState().past.length }); };
  P.busy = () => { const s = window.__engine.getStatus(); return !!(s.warming || s.building > 0 || s.finishing); };
  /** Every byte of the pieces as they are now. */
  P.sum = (builder) => {
    let h = 2166136261, n = 0;
    const put = (x) => { h = Math.imul(h ^ x, 16777619); n++; };
    const walk = (v, k = '') => {
      if (v === null || v === undefined) return put(1);
      if (ArrayBuffer.isView(v)) { const u = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619); n += u.length; return; }
      if (typeof v === 'number') { const u = new Uint8Array(new Float64Array([v]).buffer); for (const x of u) put(x); return; }
      if (typeof v === 'string') { for (let i = 0; i < v.length; i++) put(v.charCodeAt(i)); return; }
      if (typeof v === 'boolean') return put(v ? 3 : 2);
      if (Array.isArray(v)) return v.forEach((x) => walk(x));
      if (typeof v === 'object') { if (v instanceof ImageBitmap) return; for (const q of Object.keys(v).sort()) { if (typeof v[q] === 'function') continue; walk(q); walk(v[q], q); } }
    };
    for (const l of window.__store.getState().project.layers) { const d = builder.latest(l.id); if (d) { if (d.preview) throw new Error('a quick look was left'); walk(l.id); walk(d); } }
    return `${(h >>> 0).toString(16)} (${Math.round(n / 1e6)} MB)`;
  };
};

const { b64, follow } = card();
const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, args: has('soft') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--no-proxy-server'] });

async function run(what) {
  const page = await (await b.newContext({ viewport: { width: 1100, height: 760 } })).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
  await page.addInitScript(PROBE, has('no-draw'));
  await page.goto(`${BASE}/?level=all`);
  await page.waitForFunction(() => window.__engine && window.__store && !window.__engine.getStatus().warming, null, { timeout: 90000 });
  await page.evaluate((s) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(s), (q) => q.charCodeAt(0))], 'forty.gluesday'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  await page.waitForFunction((n) => window.__store.getState().project.layers.length >= n, follow, { timeout: 60000 });
  if (ZOOM > 1) await page.evaluate((z) => { const s = window.__store.getState(), u = s.ui, r = window.__engine.canvas.getBoundingClientRect(); s.setUi({ zoom: u.zoom * z, panX: r.width / 2 - (r.width / 2 - u.panX) * z, panY: r.height / 2 - (r.height / 2 - u.panY) * z }); }, ZOOM);
  const still = () => page.waitForFunction(() => { const P = window.__whole; if (P.busy()) return void (P.stillAt = 0); P.stillAt ||= performance.now(); return performance.now() - P.stillAt > 700; }, null, { timeout: 240000, polling: 50 });
  await still();
  await page.getByRole('tab', { name: 'Style' }).click();
  const slider = page.locator('.sp-every').getByRole('slider', { name: 'Skill', exact: true });
  await slider.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.__whole.watch());
  await sleep(600);
  await still();
  /** The thumb pressed and dragged, `to` a part of the way along (0..1) for each part of the time. */
  const drag = async (slider, to) => {
    const r = await slider.boundingBox(), y = r.y + r.height / 2, at = (v) => r.x + 10 + (r.width - 20) * v, moves = [];
    await page.mouse.move(at(to(0)), y);
    await page.mouse.down();
    let t = performance.now();
    for (let i = 1; i <= STEPS; i++) {
      // (not waited for: a hand does not wait for the page either)
      moves.push(page.mouse.move(at(to(i / STEPS)), y));
      t += EVERY;
      await sleep(Math.max(0, t - performance.now()));
    }
    await Promise.all(moves);
    await page.evaluate(() => { window.__whole.let = performance.now(); });
    await page.mouse.up();
  };
  await page.evaluate(() => window.__whole.start());
  if (what === 'skill') {
    // (down to .25, and up to .85: what a hand does that tries)
    await drag(slider, (q) => (q < 0.5 ? 0.6 - 0.7 * q : 0.25 + 1.2 * (q - 0.5)));
  } else {
    await page.evaluate(() => { window.__whole.let = performance.now(); });
    if (what === 'glue') await page.locator('.sp-every').getByRole('radio', { name: 'White glue' }).or(page.locator('.sp-every button', { hasText: 'White glue' })).first().click();
    else if (what === 'level') await page.locator('.sp-every button', { hasText: 'Kindergarten' }).first().click();
    else {
      // every piece picked, and the wrinkles of their paper dragged in the properties
      await page.keyboard.press('Control+a');
      await page.getByRole('tab', { name: 'Layers' }).click();
      const w = page.locator('.rp-props').getByRole('slider', { name: /wrinkle/i }).first();
      await w.scrollIntoViewIfNeeded();
      await still();
      await page.evaluate(() => window.__whole.start());
      await drag(w, (q) => 0.2 + 0.5 * q);
    }
  }
  await still();
  const got = await page.evaluate(() => {
    const P = window.__whole, s = window.__store.getState(), first = P.steps[0], drag = P.pics.filter(([t]) => t >= first && t <= P.let).map(([t]) => t), any = P.pics.find(([t]) => t >= first);
    P.on = false;
    const gaps = [first, ...drag, P.let].map((t, i, a) => (i ? t - a[i - 1] : 0)), task = (from, to) => Math.max(0, ...P.tasks.filter(([t, d]) => t + d > from && t < to).map(([, d]) => d));
    const lastNew = Math.max(P.let, ...P.pics.map(([t]) => t)), bs = P.builds, ended = (r) => r.ended && !r.up;
    return {
      steps: P.steps.length, first: any ? any[0] - first : null, pictures: drag.length, gap: Math.max(...gaps), along: P.along.size, old: P.old.size, stop: task(first, P.let), after: task(P.let, Infinity), all: lastNew - P.let,
      begun: bs.length, quick: bs.filter((r) => r.preview).length, up: bs.filter((r) => r.up).length, waste: bs.filter((r) => ended(r) && !r.shown).length, dup: bs.length - new Set(bs.map((r) => `${r.id} ${r.key} ${r.preview}`)).size,
      keys: P.keys, undo: s.past.length - P.undo, value: s.project.pieceDefaults, card: P.sum(window.__engine.builder), list: bs.map((r) => [r.id, r.preview ? 'quick' : 'whole', Math.round(r.t - first), Math.round(r.ended - r.t), r.up ? 'up' : r.shown ? 'shown' : 'waste']),
    };
  });
  // the same card made afresh: nothing of the drag may be in it
  got.anew = await page.evaluate(async () => {
    const b = window.__engine.builder, was = window.__whole.sum(b), p = window.__store.getState().project;
    b.clear();
    await Promise.all(p.layers.map((l) => b.ensure(p, l)));
    return window.__whole.sum(b) === was;
  });
  got.errors = errors;
  if (opt('shot', '')) await page.screenshot({ path: opt('shot', '') });
  await page.context().close();
  return got;
}

const COLS = ['steps', 'first', 'pictures', 'gap', 'along', 'old', 'stop', 'after', 'all', 'begun', 'quick', 'up', 'waste', 'dup', 'keys', 'undo'], out = {};
console.log(`${BASE}, ${follow} pieces that follow the card, zoom x${ZOOM}, middle of ${REPS}, ms\n${''.padEnd(8)}${COLS.map((c) => c.padStart(9)).join('')}`);
for (const what of WHAT) {
  const rows = [];
  for (let i = 0; i < REPS; i++) rows.push(await run(what));
  out[what] = rows;
  console.log(`${what.padEnd(8)}${COLS.map((c) => String(Math.round(median(rows.map((r) => r[c] ?? -1)))).padStart(9)).join('')}`);
  console.log(`    first: ${rows.map((r) => Math.round(r.first)).join(', ')}   all: ${rows.map((r) => Math.round(r.all)).join(', ')}   card: ${[...new Set(rows.map((r) => r.card))].join(' / ')}   anew the same: ${rows.every((r) => r.anew)}   ${JSON.stringify(rows[0].value)}${rows.some((r) => r.errors.length) ? `   PAGE ERRORS ${rows.flatMap((r) => r.errors).slice(0, 3).join(' | ')}` : ''}`);
  if (has('list')) for (const l of rows.at(-1).list) console.log(`      ${l.join(' ')}`);
  if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
}
await b.close();
