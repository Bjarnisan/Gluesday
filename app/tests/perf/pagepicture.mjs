#!/usr/bin/env node
/**
 * What one picture of the PAGE costs (not of the card: its drawing is left out), and what that is made of, while a hand types, pulls a slider or
 * drags a piece on a crowded card. The browser works the whole interface out again for every picture, whatever changed: this counts it.
 *
 *   node tests/perf/pagepicture.mjs --build [--pieces 150] [--slow 4] [--reps 3] [--only type,slider,drag] [--layers] [--browser <chromium>] [--json out.json]
 *   node tests/perf/pagepicture.mjs --base http://127.0.0.1:5173 [the same]
 *
 * ms of the page's thread, for one picture on which something was painted or moved, the mean of a row (40 keys, 60 moves):
 *   a step    all pictures that one key or one move brings, together with `hit`: what the hand pays
 *   new, idle how many pictures that are, with something new on them and with nothing
 *   all       one whole picture: from its beginning to the hand-over
 *   whole     how often the browser put the whole page together again (1: for every picture), and not only the layers that were painted
 *   ours      our own functions that wait for a picture (requestAnimationFrame, observers)
 *   style, layout, prepaint, paint    what the browser has to look at again
 *   layerize  the painted parts put together into layers: goes by how many parts there are on the whole page
 *   commit    handed over to the compositor
 *   hit       what is under the pointer, asked again after every change (most of it beside the picture, in tasks of its own)
 *   event     the key or the move itself (the program's own work; for comparison)
 * In a container without a graphics card `commit` is 4 ms too much (at --slow 4): every canvas is copied for every picture there, which a card does not.
 * And, not slowed down by --slow: `comp` the compositor's thread, `raster` the painting of tiles (both per picture, ms).
 * --layers: how many layers the page has, the largest, and why each is one.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { built } from './built.mjs';
import { readyCard } from './onecard.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const REPS = +opt('reps', 1), ONLY = opt('only', '') ? opt('only').toLowerCase().split(',') : null, N = +opt('pieces', 150);
const own = has('build') ? await built() : null, BASE = String(own?.base ?? opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, '');
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), pause = (ms) => page.waitForTimeout(ms);
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
await page.goto(`${BASE}/?level=all`);
await page.waitForFunction((b) => window.__store && window.__engine && window.__projectIO && (!b || window.__stopsParts), !!own);
await page.addStyleTag({ content: `.vp-warm { display: none !important; }${opt('css', '')}` });
await page.evaluate(() => void (window.__engine.frame = () => {}));
await readyCard(page);
await page.evaluate((n) => window.__card(n), N);
const still = () => page.waitForFunction(() => !window.__engine.getStatus().building && !window.__projectIO.autosave.getAutosaveStats().writing, null, { polling: 50, timeout: 120000 });
await pause(6000);
await still();
const cdp = await page.context().newCDPSession(page);
if (opt('slow', '')) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +opt('slow') });

/** name; the piece; made ready (not counted); one step; how many, every so many ms; the end. */
const box = (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); e.scrollIntoViewIfNeeded?.(); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const JOBS = [
  ['type', 'word', { ready: async () => { await page.click('.rp-props textarea'); await page.keyboard.press('Control+End'); }, step: (k) => page.keyboard.press('abcdehn'[k % 7]), rows: 40, every: 110 }],
  ['slider', 'photo', { ready: async () => { const sel = '.rp-props input[type=range][aria-label="Size"]', b = (job.b = await box(sel)), v = await page.evaluate((s) => { const e = document.querySelector(s); return (e.value - e.min) / (e.max - e.min); }, sel); await page.mouse.move(b.x + 8 + v * (b.w - 16), b.y + b.h / 2); await page.mouse.down(); }, step: (k) => page.mouse.move(job.b.x + 8 + (0.1 + 0.003 * k) * (job.b.w - 16), job.b.y + job.b.h / 2), rows: 60, every: 50, done: () => page.mouse.up() }],
  ['drag', 'photo', { ready: async () => { const b = (job.b = await box('.vp-frame')); await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2); await page.mouse.down(); await page.mouse.move(b.x + b.w / 2 + 6, b.y + b.h / 2); }, step: (k) => page.mouse.move(job.b.x + job.b.w / 2 + 6 + 2 * k, job.b.y + job.b.h / 2 - k), rows: 60, every: 50, done: () => page.mouse.up() }],
].filter(([n]) => !ONLY || ONLY.includes(n));
let job;

const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;
const PARTS = { ours: /^(FireAnimationFrame|PageAnimator::serviceScriptedAnimations)$/, style: /^UpdateLayoutTree$/, layout: /^Layout$/, prepaint: /^PrePaint$/, paint: /^Paint$/, layerize: /^Layerize$/, commit: /^Commit$/ };
/** One row's trace: the middle picture. */
function read(trace, rows) {
  const ev = JSON.parse(trace.toString()).traceEvents, name = (n) => ev.filter((e) => e.name === 'thread_name' && e.args.name === n);
  const main = ev.find((e) => e.name === 'EventDispatch' && /^(keydown|pointermove)$/.test(e.args?.data?.type)), here = ev.filter((e) => e.pid === main.pid && e.tid === main.tid && e.dur !== undefined);
  const tasks = here.filter((e) => /RunTask$/.test(e.name)).sort((a, b) => a.ts - b.ts), inside = (t, e) => e.ts >= t.ts && e.ts < t.ts + t.dur;
  const at = (e) => { let lo = 0, hi = tasks.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tasks[m].ts <= e.ts) lo = m; else hi = m - 1; } return inside(tasks[lo], e) ? tasks[lo] : null; }, of = new Map();
  for (const e of here) { const t = at(e); if (t) (of.get(t) ?? of.set(t, []).get(t)).push(e); }
  // (a picture: the task with a Commit in it)
  const pictures = [...of].filter(([, l]) => l.some((e) => e.name === 'Commit')).map(([t, l]) => {
    const o = { all: t.dur / 1000, whole: l.some((e) => e.name === 'PaintArtifactCompositor::Update') ? 1 : 0 };
    for (const [k, r] of Object.entries(PARTS)) { let till = 0; o[k] = l.filter((e) => r.test(e.name)).sort((a, b) => a.ts - b.ts).reduce((a, e) => (e.ts < till ? a : ((till = e.ts + e.dur), a + e.dur / 1000)), 0); } // (one inside another is not counted twice)
    return o;
  }), shown = pictures.filter((o) => o.whole || o.paint > 0.3 || o.layerize > 0.3), mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  const out = Object.fromEntries(['all', 'whole', ...Object.keys(PARTS)].map((k) => [k, mean(shown.map((o) => o[k]))]));
  Object.assign(out, { new: shown.length / rows, idle: (pictures.length - shown.length) / rows });
  const sum = (l) => l.reduce((a, e) => a + (e.dur ?? 0), 0) / 1000, tid = (r) => new Set(ev.filter((e) => e.name === 'thread_name' && r.test(e.args.name)).map((e) => `${e.pid}:${e.tid}`)), on = (set) => ev.filter((e) => set.has(`${e.pid}:${e.tid}`) && /RunTask$/.test(e.name));
  out.hit = sum(here.filter((e) => e.name === 'HitTest')) / rows;
const hands = here.filter((e) => e.name === 'EventDispatch' && /^(keydown|keypress|textInput|input|pointermove|mousemove)$/.test(e.args?.data?.type)).sort((a, b) => a.ts - b.ts);
  let till = 0;
  out.event = hands.reduce((a, e) => (e.ts < till ? a : ((till = e.ts + e.dur), a + e.dur / 1000)), 0) / rows; // (an event inside another is not counted twice)
  out.step = (pictures.reduce((a, o) => a + o.all, 0) + sum(here.filter((e) => e.name === 'HitTest'))) / rows;
  out.comp = sum(on(tid(/^Compositor$/)).filter((e) => e.pid === main.pid)) / pictures.length;
  out.raster = sum(ev.filter((e) => e.name === 'RasterTask')) / pictures.length;
  return out;
}

const seen = {}, KEYS = ['step', 'new', 'idle', 'all', 'whole', 'ours', 'style', 'layout', 'prepaint', 'paint', 'layerize', 'commit', 'hit', 'event', 'comp', 'raster'];
for (let r = 0; r < REPS; r++)
  for (const [name, id, j] of JOBS) {
    job = j;
    const steps = await page.evaluate((id) => { const s = window.__store.getState(); document.activeElement?.blur?.(); s.select([id]); return s.past.length; }, id);
    await pause(600);
    await j.ready();
    await pause(400);
    await still();
    for (let k = 0; k < 4; k++) { await j.step(k); await pause(j.every); } // (the first ones make things)
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'blink', 'cc'] });
    for (let k = 4; k < j.rows + 4; k++) { const t = Date.now(); await j.step(k); await pause(Math.max(0, j.every - (Date.now() - t))); }
    const trace = await browser.stopTracing();
    if (opt('trace', '')) writeFileSync(`${opt('trace')}-${name}.json`, trace);
    (seen[name] ??= []).push(read(trace, j.rows));
    await j.done?.();
    await page.keyboard.press('Escape');
    await page.evaluate((steps) => { const s = window.__store; while (s.getState().past.length > steps) s.getState().undo(); }, steps);
    await pause(300);
    await still();
  }
console.log(`${N} pieces${opt('slow', '') ? `, ${opt('slow')} times slower` : ''}, the middle of ${REPS}, ms for one picture of the page\n${''.padEnd(8)}${KEYS.map((k) => (k === 'step' ? 'a step' : k).padStart(9)).join('')}`);
const out = JOBS.map(([name]) => ({ name, ...Object.fromEntries(KEYS.map((k) => [k, +mid(seen[name].map((o) => o[k])).toFixed(k === 'new' || k === 'idle' || k === 'whole' ? 2 : 1)])) }));
for (const o of out) console.log(o.name.padEnd(8) + KEYS.map((k) => String(o[k]).padStart(9)).join(''));
if (has('layers')) {
  await page.evaluate(() => window.__store.getState().select(['word']));
  await pause(500);
  const got = new Promise((ok) => cdp.on('LayerTree.layerTreeDidChange', (e) => e.layers && ok(e.layers)));
  await cdp.send('DOM.enable');
  await cdp.send('LayerTree.enable');
  await page.evaluate(() => document.querySelector('.rp').scrollBy(0, 1));
  const layers = await got;
  console.log(`\n${layers.length} layers, ${(layers.reduce((a, l) => a + l.width * l.height, 0) / (1440 * 900)).toFixed(1)} times the window`);
  for (const l of layers.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, +opt('layers', 30) || 30)) {
    const why = await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId }).catch(() => ({})), node = l.backendNodeId ? await cdp.send('DOM.describeNode', { backendNodeId: l.backendNodeId }).then((d) => `${d.node.nodeName.toLowerCase()}.${(d.node.attributes ?? []).join(' ').slice(0, 60)}`).catch(() => '') : '';
    console.log(`${String(l.width).padStart(6)} x ${String(l.height).padEnd(6)} ${l.drawsContent ? '' : '(empty) '}${(why.compositingReasonIds ?? []).join(', ')}  ${node}`);
  }
}
if (opt('json', '')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
await browser.close();
await own?.end();
process.exit(0);
