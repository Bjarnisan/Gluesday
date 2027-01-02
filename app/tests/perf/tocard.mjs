#!/usr/bin/env node
/**
 * What lies between the program's frame and the card at a start, several builds by turns. Each start gets a copy of a browser profile of its own
 * build: for a second start one that has been started exactly once, and has kept its frame.
 *
 *   node tests/perf/tocard.mjs --base http://127.0.0.1:8791,http://127.0.0.1:8792 [--start second|first|question|restore|open] [--press 5000] [--log] [--reps 5] [--demo] [--click] [--cpu 1]
 *                              [--card ordinary] [--late 120] [--as-card [--busy warm|cold] [--answer 2] [--pace 0]] [--exe <a Chromium in place of Edge>]
 *
 * Builds with the test switches (`npm run build:test`). --press: so many ms after "How do you want to start?" stands there "All the tools" is pressed.
 *
 * restore: a second start with an unsaved card of fourteen pieces; Restore is pressed --press ms after "Unsaved work found!" stands there (0: at once).
 * open: the same with "Open your last card?" and its "Open it" (the saved card comes from this script, nothing is written to the helper).
 * `card` is then the first picture with all of its pieces. --log: what happened from the press to the card, in the last start of each build.
 *
 * --click: the first menu is pressed as soon as it stands there, and closed again.
 *
 * Without a graphics card: --as-card lets the program think there is one (it goes another way without), nothing is drawn, and the card's answers are
 * imitated. --answer: each question about a program takes so many ms, as when the graphics process has other things to do. --pace: the programs are
 * ready one after the other, so many ms apart, in the order they were handed over. --busy: the graphics process as one line in which everything stands
 * (taking a program over, making it ready, painting the page), and every question waits until what was asked before is done: 'warm', the browser has
 * kept the programs; 'cold', it makes them. Rough costs by the length of a program, not measured ones: for which order is better, not for how long.
 * With a real card leave all of these out.
 *
 * --card: which one restore opens (startcards.mjs: ordinary, flat, flat-knife, wrinkled, crowded). One of few pieces shows what a longer card hides behind the cutting of its pieces.
 * --late: a program that is asked for after those of the start (a peel mark's) is ready only so many ms later; `waited` is how long the page stood still at a draw that could not wait for
 * one. On a graphics card 0.12 s of a flat card's start were lost so, and nothing here told of it.
 *
 * Moments in ms from the address, the middle and (least to most): question, press; kept (the first painting), app, link (the first program is handed
 * over), ask (the first question), few (what an empty card is drawn with is there: Renderer's BARE), ready (the engine says so: it may be drawn), card, every (all a start makes); asked: ms the
 * page stood still for answers until the card; stop: its longest stop until all is there; after: from the press to the card.
 */
import { chromium } from 'playwright-core';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cardRecord, SEED } from './startcards.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const BASES = String(opt('base', 'http://127.0.0.1:8766')).split(',').map((b) => b.replace(/\/$/, '')), START = opt('start', 'second'), CARD = START === 'restore' || START === 'open', REPS = +opt('reps', 5), CPU = +opt('cpu', 1), EXE = opt('exe', ''), PRESS = +opt('press', CARD ? 0 : 5000);
const AS = has('as-card') ? { answer: +opt('answer', 0), pace: +opt('pace', 0), busy: opt('busy', '') } : null, sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KIND = opt('card', 'ordinary'), LATE = +opt('late', 0);
const SAVED = START === 'open' ? readFileSync(new URL('../../src/project/__tests__/samples/1.0.0-demo.gluesday', import.meta.url)) : null;
const PROBE = ([as, restore, yes, wait, late]) => {
  const T = (window.__T = { restore, log: [] }), m = (k) => (T[k] ??= performance.now()), G = WebGL2RenderingContext.prototype, READY = 0x91b1, due = new WeakMap();
  let free = 0;
  if (as) {
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) G[k] = () => {};
    const par = G.getParameter, ext = G.getExtension;
    G.getParameter = function (x) { return x === 0x9246 ? 'ANGLE (a graphics card, Direct3D11 vs_5_0 ps_5_0, D3D11)' : par.call(this, x); };
    G.getExtension = function (x) { return /parallel_shader/.test(x) ? { COMPLETION_STATUS_KHR: READY } : ext.call(this, x); };
  }
  // (--late: the same text is ready in every canvas at once when it is, as from the browser's memory)
  if (late) {
    const { shaderSource: source, attachShader: attach, linkProgram: made, getProgramParameter: answer } = G, texts = new WeakMap(), name = new WeakMap(), when = new Map(), until = (p) => when.get(name.get(p)) ?? 0;
    T.waited = 0;
    G.shaderSource = function (s, t) { texts.set(s, t); return source.call(this, s, t); };
    G.attachShader = function (p, s) { name.set(p, (name.get(p) ?? '') + texts.get(s)); return attach.call(this, p, s); };
    G.linkProgram = function (p) { if (T.ask && !when.has(name.get(p))) when.set(name.get(p), performance.now() + late); if (until(p)) due.set(p, until(p)); return made.call(this, p); };
    G.getProgramParameter = function (p, what) { const t = performance.now(); if (what !== READY && t < until(p)) { while (performance.now() < until(p)); T.waited += performance.now() - t; } return answer.call(this, p, what); };
  }
  // (what happens between the press and the card)
  const note = (what, t = performance.now()) => T.log.push([Math.round(t), what]);
  const Was = window.Worker;
  window.Worker = class extends Was { constructor(u, o) { super(u, o); note(`worker ${o?.name ?? String(u).split('/').pop()}`); } };
  const src = G.shaderSource, att = G.attachShader, names = new WeakMap(), len = new WeakMap();
  G.shaderSource = function (s, t) { len.set(s, t.length); return src.call(this, s, t); };
  G.attachShader = function (p, s) { names.set(p, Math.max(names.get(p) ?? 0, len.get(s) ?? 0)); return att.call(this, p, s); };
  const link0 = G.linkProgram;
  G.linkProgram = function (p) { note(`program handed over, ${Math.round((names.get(p) ?? 0) / 1000)} KB`); return link0.call(this, p); };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => /\.(js|css|png|woff2?)(\?|$)/.test(e.name) && note(`file ${e.name.split('/').pop()} until ${Math.round(e.responseEnd)}`, e.startTime))).observe({ type: 'resource', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => note(`stop of ${Math.round(e.duration)}`, e.startTime))).observe({ type: 'longtask', buffered: true });
  const link = G.linkProgram, ask = G.getProgramParameter;
  if (as?.busy) {
    const cold = as.busy === 'cold', now = () => performance.now(), threads = Array(6).fill(0), texts = new WeakMap(), size = new WeakMap(), ends = new WeakMap(), { shaderSource, attachShader, validateProgram, fenceSync, getSyncParameter } = G;
    let end = 0;
    const job = (ms) => (end = Math.max(end, now()) + ms), wait = (until = end) => { const t = now(); while (now() < until); if (!T.card) T.asked = (T.asked ?? 0) + now() - t; };
    G.shaderSource = function (s, t) { texts.set(s, t.length); return shaderSource.call(this, s, t); };
    G.attachShader = function (p, s) { size.set(p, (size.get(p) ?? 0) + (texts.get(s) ?? 0)); return attachShader.call(this, p, s); };
    G.linkProgram = function (p) {
      m('link');
      const kb = (size.get(p) ?? 0) / 1000, from = job(cold ? kb / 4 : 1 + kb / 60), k = threads.indexOf(Math.min(...threads));
      due.set(p, (threads[k] = Math.max(threads[k], from) + (cold ? 60 + kb * 12 : 0)));
      return link.call(this, p);
    };
    G.validateProgram = function (p) { job(cold ? (size.get(p) ?? 0) / 5000 : 0.5); return validateProgram.call(this, p); };
    G.getProgramParameter = function (p, what) { m('ask'); wait(); if (what === READY) return now() >= (due.get(p) ?? 0); wait(due.get(p)); return ask.call(this, p, what); };
    G.fenceSync = function (...a) { const s = fenceSync.apply(this, a); ends.set(s, end); return s; };
    G.getSyncParameter = function (s, w) { return w === this.SYNC_STATUS ? (now() >= ends.get(s) ? this.SIGNALED : this.UNSIGNALED) : getSyncParameter.call(this, s, w); };
    for (const k of ['getUniformLocation', 'getAttribLocation', 'getActiveUniform', 'getShaderParameter', 'checkFramebufferStatus', 'readPixels', 'getError', 'getParameter', 'getShaderInfoLog', 'getProgramInfoLog', 'getSupportedExtensions', 'clientWaitSync', 'finish']) { const was = G[k]; G[k] = function (...a) { wait(); return was.apply(this, a); }; }
    // (a canvas for WebGL is opened there too, and its extensions asked for)
    const open = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (k, ...a) { if (/^webgl/.test(k) && !this.opened) { this.opened = true; job(cold ? 30 : 8); wait(); } return open.call(this, k, ...a); };
    // (the page's own painting stands in the same line: what is seen first, the real page, and that once more when its papers are there. The next
    // screen frame, and the word that something has been painted, come when it is done)
    let painted = 0, seen = null, papers = false, menu = false, told = [];
    const raf = window.requestAnimationFrame.bind(window), Observer = window.PerformanceObserver;
    const paint = (ms) => raf(() => setTimeout(() => { painted = job(ms); setTimeout(() => { T.kept ??= now(); for (const f of told.splice(0)) f(); }, painted - now()); }, 0));
    window.requestAnimationFrame = (f) => raf(function g(t) { now() < painted ? raf(g) : f(t); });
    window.PerformanceObserver = class extends Observer {
      constructor(f) { super(f); this.f = f; }
      observe(o) { if (o.type !== 'paint') return super.observe(o); const tell = () => this.f({ getEntries: () => [{ name: 'first-contentful-paint', startTime: T.kept }] }, this); T.kept ? setTimeout(tell, 0) : told.push(tell); }
    };
    new MutationObserver(() => {
      const a = document.querySelector('.app, .q-ask');
      if (a && a !== seen) paint(cold ? (seen ? 200 : 1500) : seen ? 40 : 60), (seen = a);
      if (!papers && document.documentElement.dataset.textures === 'ready') (papers = true), paint(cold ? 600 : 30);
      if (!menu && document.querySelector('.pk-dropdown')) (menu = true), paint(cold ? 700 : 20);
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-textures'] });
  } else {
  G.linkProgram = function (p) { m('link'); if (as) due.set(p, (free = Math.max(free, performance.now()) + as.pace)); return link.call(this, p); };
  G.getProgramParameter = function (p, what) {
    m('ask');
    const t = performance.now();
    while (as && performance.now() - t < as.answer);
    const r = as && what === READY ? !(due.get(p) > performance.now()) : ask.call(this, p, what);
    if (!T.card) T.asked = (T.asked ?? 0) + performance.now() - t;
    return r;
  };
  }
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (T.stop = Math.max(T.stop ?? 0, e.duration)))).observe({ type: 'longtask', buffered: true });
  (function look() {
    // (the page sees the question and presses by itself: asked from outside, the answer came after whatever the page did next)
    const button = restore && !T.question && [...document.querySelectorAll(yes[0])].find((b) => b.textContent.trim().toLowerCase() === yes[1]);
    if (button) m('question'), setTimeout(() => (m('press'), button.click()), wait);
    const c = document.querySelector('.viewport-canvas');
    if (document.querySelector('.app:not([data-shell]) .toolbar')) m('app');
    const e = window.__engine, s = e?.renderer && e.getStatus();
    if (s && !T.hooked) (T.hooked = 1), e.onFrame(() => { const s = e.getStatus(); T.empty ??= performance.now(); if (T.press && e.project?.layers.length && !s.warming && !s.building) m('card'); });
    if (c && s && !s.warming && (!T.restore || (T.press && e.project?.layers.length))) m('ready');
    if (T.restore && e?.project?.layers.length) m('opened');
    if (T.opened && s && !s.building) m('built');
    if (!T.restore && c && !c.hasAttribute('data-blank')) m('card');
    if (!T.card) setTimeout(look, 4);
  })();
  if (!as?.busy) new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && (T.kept = e.startTime))).observe({ type: 'paint', buffered: true });
  // (which call to the card held the page longest)
  for (const o of [G, HTMLCanvasElement.prototype]) for (const k of Object.getOwnPropertyNames(o)) {
    if (!/^(get|check|link|validate|compile|read|draw|finish|flush|tex|client)/.test(k) || typeof Object.getOwnPropertyDescriptor(o, k).value !== 'function') continue;
    const was = o[k];
    o[k] = function (...a) { const t = performance.now(), v = was.apply(this, a), ms = performance.now() - t; if (ms > (T.held?.[0] ?? 20)) T.held = [ms, `${k} ${Math.round(ms)} at ${Math.round(t)}`]; return v; };
  }
};
const launch = async (dir) => {
  const c = await chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: { width: 1440, height: 900 }, args: [...(AS ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist']), '--no-proxy-server'] }), p = c.pages()[0] ?? (await c.newPage());
  await p.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  if (START === 'open') {
    await p.route('**/api/projects', (r) => r.fulfill({ json: [{ name: 'Measured card', updatedAt: 1.7e12, size: SAVED.length }] }));
    await p.route('**/api/projects/**', (r) => r.fulfill({ body: SAVED, contentType: 'application/octet-stream' }));
  }
  await p.addInitScript(PROBE, [AS, CARD, START === 'open' ? ['.vp-last button', 'open it'] : ['.pp-restore:not(.pp-alive) button', 'restore'], PRESS, LATE]);
  return [c, p];
};

const dirs = new Map(), rows = new Map(BASES.map((b) => [b, []])), gone = (d) => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
try {
  for (const b of BASES) {
    const d = mkdtempSync(path.join(tmpdir(), 'gluesday-tocard-')), [c, p] = (dirs.set(b, d), await launch(d));
    await p.goto(`${b}/api/projects`);
    if (START !== 'question') await p.evaluate(() => localStorage.setItem('gluesday.startView', 'full'));
    if (START === 'second' || CARD) {
      await p.goto(b);
      await p.waitForFunction(() => localStorage.getItem('gluesday.frame') && window.__engine?.renderer?.warmTimes?.idle, null, { timeout: 180000, polling: 200 });
      await sleep(AS ? 8000 : 30000); // (only what is finished is kept for the next start)
    }
    if (START === 'restore') await p.goto(`${b}/api/projects`), await p.evaluate(SEED, cardRecord(KIND));
    if (START === 'open') await p.evaluate(() => localStorage.setItem('gluesday.lastCard', JSON.stringify({ kind: 'saved', name: 'Measured card', at: 1.7e12 })));
    await p.goto('about:blank');
    await sleep(1000);
    await c.close();
  }
  for (let n = 0; n < REPS; n++)
    for (const b of BASES) {
      const copy = `${dirs.get(b)}-copy`;
      gone(copy);
      cpSync(dirs.get(b), copy, { recursive: true, filter: (f) => !/Singleton|lockfile/.test(f) });
      const [c, p] = await launch(copy);
      if (CPU > 1) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
      await p.goto(has('demo') ? `${b}/?view=full&demo=1` : b, { waitUntil: 'commit' });
      if (has('click') && START !== 'question') {
        await p.click('.app:not([data-shell]) .pk-topmenu-btn', { timeout: 60000 });
        await p.waitForSelector('.pk-dropdown', { timeout: 60000 });
        await p.keyboard.press('Escape');
      }
      if (START === 'question') {
        await p.waitForSelector('.q-ask .q-start', { timeout: 60000 });
        await p.evaluate(async (ms) => { window.__T.question = performance.now(); await new Promise((r) => setTimeout(r, ms)); window.__T.press = performance.now(); [...document.querySelectorAll('.q-ask .q-start')].at(-1).click(); }, PRESS);
      }
      await p.waitForFunction(() => window.__T.card && window.__engine?.renderer?.warmTimes?.idle, null, { timeout: 180000, polling: 100 });
      rows.get(b).push(await p.evaluate(() => { const T = window.__T, w = window.__engine.renderer.warmTimes; return { ...T, few: w.bare + T.link, every: w.idle + T.link, after: T.press && T.card - T.press }; }));
      await c.close();
      gone(copy);
    }
} finally {
  for (const d of dirs.values()) gone(d), gone(`${d}-copy`);
}
console.log(`${START} start${has('demo') ? ', the sample card' : CARD ? '' : ', empty card'}${has('click') ? ', a menu pressed' : ''}${CARD ? `, the card '${START === 'open' ? 'ordinary' : KIND}', pressed after ${PRESS} ms` : ''}${AS ? AS.busy ? `, as with a graphics card, ${AS.busy}` : `, as with a graphics card: an answer takes ${AS.answer} ms, the programs are ready ${AS.pace} ms apart` : ''}${CPU > 1 ? `, page ${CPU} x slower` : ''}, ${REPS} by turns`);
for (const [b, all] of rows) console.log(`${b}  ${['question', 'press', 'kept', 'app', 'link', 'ask', 'few', 'empty', 'opened', 'built', 'ready', 'asked', 'card', 'every', 'stop', 'waited', 'after'].map((k) => { const v = all.map((r) => r[k]).filter(Number.isFinite).map(Math.round).sort((x, y) => x - y); return v.length ? `${k} ${v[v.length >> 1]} (${v[0]} to ${v.at(-1)})` : ''; }).filter(Boolean).join('   ')}\n    held longest by: ${all.map((r) => r.held?.[1] ?? '-').join(', ')}`);
if (has('log')) for (const [b, all] of rows) { const r = all.at(-1); console.log(`\n${b}: from the press`); for (const [t, w] of r.log.filter(([t]) => t >= r.press - 5 && t <= r.card + 5).sort((x, y) => x[0] - y[0])) console.log(`  ${String(Math.round(t - r.press)).padStart(5)} ${w}`); }
