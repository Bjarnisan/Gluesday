#!/usr/bin/env node
/**
 * Moving the skill of the whole card ("Every piece" in the Style tab) on a card with many pieces: every piece is cut anew.
 *
 *   node tests/perf/wholeskill.mjs --base http://127.0.0.1:8766 [--what skill,level,glue,wrinkle,style,undo,redo,open] [--reps 3] [--steps 60] [--every 40] [--zoom 1]
 *                                  [--exe <a Chromium in place of Edge>] [--soft [--no-draw]] [--json out.json] [--list]
 *                                  [--no-sum: quicker] [--why <the folder that is served> [--over 50] [--stops 5] [--deep] [--functions] [--drag-only]]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`) or the dev server. The card is made here, always the same: the demo
 * card's pieces and more like them, 40 that follow the card's skill (shapes, two photos four times, three texts), fixed ids and seeds.
 * The real slider is dragged with the mouse: --steps moves, one each --every ms, from Weekend crafter down and up again to the end value.
 * level: one click on Kindergarten. glue: one click on White glue, for every piece. wrinkle: all pieces picked, the wrinkles of their paper
 * dragged. style: one click on the
 * style Kindergarten. undo, redo: of a level that was clicked. open: the card dropped on the page. For these `first` and `all` are what counts.
 * --zoom: so many times closer than the whole card, so that some pieces lie outside the view. --soft: without a graphics card; the drawing
 * then costs far more than the cutting. --no-draw leaves out just the graphics card's part (nothing is drawn, the page does all else): the
 * times are those of the cutting. Middle of --reps, ms:
 *   first     from the first change of the value to the first picture that really has a piece in it that was not there before
 *   pictures  pictures with something new while the thumb moved, and `gap`: the longest time without one
 *   along     pieces that changed at all while the thumb moved, and `old`: those that after letting go still showed a value passed by before
 *   stop      the longest task of the page's thread in the drag, and `after`: the same after letting go
 *   over      tasks of more than 50 ms, in the drag and after
 *   all       from letting go until every piece is there at the end value, whole, and drawn
 *   begun     builds begun (`quick`: at half size), `up`: given up before they were through, `waste`: made to the end and never on screen
 *   dup       builds begun a second time for a value they had been begun for already
 *   keys      time the page spent on finding out what has changed, all steps together, ms
 * --why says what the long tasks were made of (why.mjs; that costs some speed itself), --deep with the functions.
 * Then: `undo` steps the drag left (1), and `card`: a sum over every byte of the finished pieces. Two builds of the program that make the
 * same card give the same sum. `anew`: the same card built afresh gives the same sum.
 */
import { chromium } from 'playwright-core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readFileSync, writeFileSync } from 'node:fs';
import { kindsLine, watch } from './why.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), EXE = opt('exe', ''), OUT = opt('json', '');
const REPS = +opt('reps', 3), STEPS = +opt('steps', 60), EVERY = +opt('every', 40), ZOOM = +opt('zoom', 1), WHAT = opt('what', 'skill').split(','), WHY = opt('why', ''), OVER = +opt('over', 50);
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
    // (what the drawing is really given, not what is built: a piece can be built and not be in the picture yet)
    const r = e.renderer;
    for (const k of ['render', 'renderView', 'renderGlide']) {
      const was = r[k];
      if (was) r[k] = function (input, ...a) { P.input = input; return was.call(this, input, ...a); };
    }
    P.seen = new Map();
    P.of = new WeakMap();
    e.onFrame(() => {
      const t = performance.now();
      let anew = 0;
      for (const { layer: l, built } of P.input?.layers ?? []) {
        if (!built || P.seen.get(l.id) === built.version) continue;
        P.seen.set(l.id, built.version);
        if (!P.on) continue;
        anew++;
        const q = P.of.get(built);
        if (q) q.shown ||= t;
        if (!P.let) P.along.add(l.id);
        else if (q && q.key !== b.states.get(l.id)?.target) P.old.add(l.id);
      }
      if (P.on && anew) P.pics.push([t, anew]);
    });
    e.requestRender(); // (what is on screen before it begins)
    window.__store.subscribe((s, was) => { if (P.on && s.project !== was.project) P.steps.push(performance.now()); });
  };
  P.start = () => { Object.assign(P, { on: true, builds: [], pics: [], steps: [], keys: 0, tasks: [], along: new Set(), old: new Set(), let: 0, last: 0, undo: window.__store.getState().past.length }); };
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
  let slider;
  const page = await (await b.newContext({ viewport: { width: 1100, height: 760 } })).newPage(), errors = [];
  const failed = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && /build failed|render failed/.test(m.text()) && failed.push(m.text().slice(0, 120)));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
  await page.addInitScript(PROBE, has('no-draw'));
  await page.goto(`${BASE}/?level=all`);
  await page.waitForFunction(() => window.__engine && window.__store && !window.__engine.getStatus().warming, null, { timeout: 90000 });
  const drop = () => page.evaluate((s) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(s), (q) => q.charCodeAt(0))], 'forty.gluesday'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  let why = null;
  const begin = async () => {
    why = WHY ? await watch(page, WHY) : null;
    await page.evaluate(() => window.__whole.start());
  };
  if (what === 'open') {
    // (the page is at rest, with its empty card)
    await sleep(3000);
    await page.evaluate(() => window.__whole.watch());
    await begin();
    await page.evaluate(() => { window.__whole.let = performance.now(); });
  }
  await drop();
  await page.waitForFunction((n) => window.__store.getState().project.layers.length >= n, follow, { timeout: 60000 });
  if (ZOOM > 1) await page.evaluate((z) => { const s = window.__store.getState(), u = s.ui, r = window.__engine.canvas.getBoundingClientRect(); s.setUi({ zoom: u.zoom * z, panX: r.width / 2 - (r.width / 2 - u.panX) * z, panY: r.height / 2 - (r.height / 2 - u.panY) * z }); }, ZOOM);
  const still = () => page.waitForFunction(() => { const P = window.__whole; if (P.busy()) return void (P.stillAt = 0); const n = P.pics?.length ?? 0; if (n !== P.stillN) (P.stillN = n), (P.stillAt = 0); P.stillAt ||= performance.now(); return performance.now() - P.stillAt > 700; }, null, { timeout: 240000, polling: 50 });
  await still();
  if (what !== 'open') await prepare();
  async function prepare() {
  await page.getByRole('tab', { name: 'Style' }).click();
  slider = page.locator('.sp-every').getByRole('slider', { name: 'Skill', exact: true });
  await slider.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.__whole.watch());
  await sleep(600);
  await still();
  }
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
  if (what === 'undo' || what === 'redo') {
    await page.locator('.sp-every button', { hasText: 'Kindergarten' }).first().click();
    await still();
    if (what === 'redo') (await page.keyboard.press('Control+z'), await still());
  }
  if (what !== 'open') await begin();
  if (what === 'skill') {
    // (down to .25, and up to .85: what a hand does that tries)
    await drag(slider, (q) => (q < 0.5 ? 0.6 - 0.7 * q : 0.25 + 1.2 * (q - 0.5)));
  } else if (what !== 'open') {
    await page.evaluate(() => { window.__whole.let = performance.now(); });
    if (what === 'glue') await page.locator('.sp-every').getByRole('radio', { name: 'White glue' }).or(page.locator('.sp-every button', { hasText: 'White glue' })).first().click();
    else if (what === 'undo' || what === 'redo') await page.keyboard.press(what === 'undo' ? 'Control+z' : 'Control+y');
    else if (what === 'style') await page.locator('.sp-card-kindergarten').click();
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
  const got = await page.evaluate((sum) => {
    const P = window.__whole, s = window.__store.getState(), first = P.steps[0], drag = P.pics.filter(([t]) => t >= first && t <= P.let).map(([t]) => t), any = P.pics.find(([t]) => t >= first);
    P.on = false;
    const gaps = [first, ...drag, P.let].map((t, i, a) => (i ? t - a[i - 1] : 0)), task = (from, to) => Math.max(0, ...P.tasks.filter(([t, d]) => t + d > from && t < to).map(([, d]) => d));
    const lastNew = Math.max(P.let, ...P.pics.map(([t]) => t)), bs = P.builds, ended = (r) => r.ended && !r.up;
    return {
      t0: first, drag: P.let - first, end: lastNew + 600, steps: P.steps.length, over: P.tasks.filter(([t, d]) => t + d > first && d > 50).length, first: any ? any[0] - first : null, pictures: drag.length, gap: Math.max(...gaps), along: P.along.size, old: P.old.size, stop: task(first, P.let), after: task(P.let, Infinity), all: lastNew - P.let,
      begun: bs.length, quick: bs.filter((r) => r.preview).length, up: bs.filter((r) => r.up).length, waste: bs.filter((r) => ended(r) && !r.shown).length, dup: bs.length - new Set(bs.map((r) => `${r.id} ${r.key} ${r.preview}`)).size,
      keys: P.keys, undo: s.past.length - P.undo, value: s.project.pieceDefaults, card: sum ? P.sum(window.__engine.builder) : '-', list: bs.map((r) => [r.id, r.preview ? 'quick' : 'whole', Math.round(r.t - first), Math.round(r.ended - r.t), r.up ? 'up' : r.shown ? 'shown' : 'waste']),
    };
  }, !has('no-sum'));
  if (why) got.why = await why.end({ from: got.t0, to: has('drag-only') ? got.t0 + got.drag : got.end, over: OVER });
  // the same card made afresh: nothing of the drag may be in it
  got.anew = has('no-sum') ? '-' : await page.evaluate(async () => {
    const b = window.__engine.builder, was = window.__whole.sum(b), p = window.__store.getState().project;
    b.clear();
    await Promise.all(p.layers.map((l) => b.ensure(p, l)));
    return window.__whole.sum(b) === was;
  });
  got.errors = [...errors, ...failed];
  if (opt('shot', '')) await page.screenshot({ path: opt('shot', '') });
  await page.context().close();
  return got;
}

const COLS = ['steps', 'first', 'pictures', 'gap', 'along', 'old', 'stop', 'after', 'over', 'all', 'begun', 'quick', 'up', 'waste', 'dup', 'keys', 'undo'], out = {};
console.log(`${BASE}, ${follow} pieces that follow the card, zoom x${ZOOM}, middle of ${REPS}, ms\n${''.padEnd(8)}${COLS.map((c) => c.padStart(9)).join('')}`);
for (const what of WHAT) {
  const rows = [];
  for (let i = 0; i < REPS; i++) rows.push(await run(what));
  out[what] = rows;
  console.log(`${what.padEnd(8)}${COLS.map((c) => String(Math.round(median(rows.map((r) => r[c] ?? -1)))).padStart(9)).join('')}`);
  console.log(`    stop: ${rows.map((r) => Math.round(r.stop)).join(', ')}   after: ${rows.map((r) => Math.round(r.after)).join(', ')}   over: ${rows.map((r) => r.over).join(', ')}   along: ${rows.map((r) => r.along).join(', ')}`);
  console.log(`    first: ${rows.map((r) => Math.round(r.first)).join(', ')}   all: ${rows.map((r) => Math.round(r.all)).join(', ')}   card: ${[...new Set(rows.map((r) => r.card))].join(' / ')}   anew the same: ${rows.map((r) => r.anew).join(' ')}   ${JSON.stringify(rows[0].value)}${rows.some((r) => r.errors.length) ? `   PAGE ERRORS ${rows.flatMap((r) => r.errors).slice(0, 3).join(' | ')}` : ''}`);
  if (WHY) {
    const all = {};
    for (const r of rows) for (const [k, v] of Object.entries(r.why.table)) all[k] = (all[k] ?? 0) + v;
    console.log(`    tasks over ${OVER} ms, all runs together, ms: ${kindsLine(all)}`);
    if (has('functions')) console.log(`    in those of the last run, with what they call:\n      ${rows.at(-1).why.functions.filter((l) => !/react-dom/.test(l)).join('\n      ')}`);
    const longest = rows.flatMap((r) => r.why.stops.map((x) => ({ ...x, at: x.t - r.t0, up: x.t - r.t0 - r.drag }))).sort((a, b) => b.d - a.d);
    for (const x of longest.slice(0, +opt('stops', 5))) console.log(`      ${Math.round(x.d)} ms at ${Math.round(x.at)} (${x.up > 0 ? `${Math.round(x.up)} after letting go` : 'in the drag'}): ${kindsLine(x.kinds)}${has('deep') ? `\n        whole ${x.whole.join('\n              ')}\n        self  ${x.self.join('\n              ')}` : ''}`);
  }
  if (has('list')) for (const l of rows.at(-1).list) console.log(`      ${l.join(' ')}`);
  if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
}
await b.close();
