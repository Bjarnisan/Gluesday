#!/usr/bin/env node
/**
 * What lies between the program's frame and the card at a start, several builds by turns. Each start gets a copy of a browser profile of its own
 * build: for a second start one that has been started exactly once, and has kept its frame.
 *
 *   node tests/perf/tocard.mjs --base http://127.0.0.1:8791,http://127.0.0.1:8792 [--start second|first|question] [--press 5000] [--reps 5] [--demo] [--cpu 1]
 *                              [--as-card [--answer 2] [--pace 0]] [--exe <a Chromium in place of Edge>]
 *
 * Builds with the test switches (`npm run build:test`). --press: so many ms after "How do you want to start?" stands there "All the tools" is pressed.
 *
 * Without a graphics card: --as-card lets the program think there is one (it goes another way without), nothing is drawn, and the card's answers are
 * imitated. --answer: each question about a program takes so many ms, as when the graphics process has other things to do. --pace: the programs are
 * ready one after the other, so many ms apart, in the order they were handed over. With a real card leave all three out.
 *
 * Moments in ms from the address, the middle and (least to most): question, press; kept (the first painting), app, link (the first program is handed
 * over), ask (the first question), few (what an empty card is drawn with is there: Renderer's BARE), card, every (all a start makes); asked: ms the
 * page stood still for answers until the card; after: from the press to the card.
 */
import { chromium } from 'playwright-core';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const BASES = String(opt('base', 'http://127.0.0.1:8766')).split(',').map((b) => b.replace(/\/$/, '')), START = opt('start', 'second'), REPS = +opt('reps', 5), CPU = +opt('cpu', 1), EXE = opt('exe', ''), PRESS = +opt('press', 5000);
const AS = has('as-card') ? { answer: +opt('answer', 0), pace: +opt('pace', 0) } : null, sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROBE = (as) => {
  const T = (window.__T = {}), m = (k) => (T[k] ??= performance.now()), G = WebGL2RenderingContext.prototype, READY = 0x91b1, due = new WeakMap();
  let free = 0;
  if (as) {
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) G[k] = () => {};
    const par = G.getParameter, ext = G.getExtension;
    G.getParameter = function (x) { return x === 0x9246 ? 'ANGLE (a graphics card, Direct3D11 vs_5_0 ps_5_0, D3D11)' : par.call(this, x); };
    G.getExtension = function (x) { return /parallel_shader/.test(x) ? { COMPLETION_STATUS_KHR: READY } : ext.call(this, x); };
  }
  const link = G.linkProgram, ask = G.getProgramParameter;
  G.linkProgram = function (p) { m('link'); if (as) due.set(p, (free = Math.max(free, performance.now()) + as.pace)); return link.call(this, p); };
  G.getProgramParameter = function (p, what) {
    m('ask');
    const t = performance.now();
    while (as && performance.now() - t < as.answer);
    const r = as && what === READY ? !(due.get(p) > performance.now()) : ask.call(this, p, what);
    if (!T.card) T.asked = (T.asked ?? 0) + performance.now() - t;
    return r;
  };
  (function look() {
    const c = document.querySelector('.viewport-canvas');
    if (document.querySelector('.app:not([data-shell]) .toolbar')) m('app');
    if (c && !c.hasAttribute('data-blank')) m('card');
    if (!T.card) setTimeout(look, 4);
  })();
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && (T.kept = e.startTime))).observe({ type: 'paint', buffered: true });
};
const launch = async (dir) => {
  const c = await chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: { width: 1440, height: 900 }, args: [...(AS ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist']), '--no-proxy-server'] }), p = c.pages()[0] ?? (await c.newPage());
  await p.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await p.addInitScript(PROBE, AS);
  return [c, p];
};

const dirs = new Map(), rows = new Map(BASES.map((b) => [b, []])), gone = (d) => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
try {
  for (const b of BASES) {
    const d = mkdtempSync(path.join(tmpdir(), 'gluesday-tocard-')), [c, p] = (dirs.set(b, d), await launch(d));
    await p.goto(`${b}/api/projects`);
    if (START !== 'question') await p.evaluate(() => localStorage.setItem('gluesday.startView', 'full'));
    if (START === 'second') {
      await p.goto(b);
      await p.waitForFunction(() => localStorage.getItem('gluesday.frame') && window.__engine?.renderer?.warmTimes?.idle, null, { timeout: 180000, polling: 200 });
      await sleep(AS ? 8000 : 30000); // (only what is finished is kept for the next start)
    }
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
console.log(`${START} start${has('demo') ? ', the sample card' : ', empty card'}${AS ? `, as with a graphics card: an answer takes ${AS.answer} ms, the programs are ready ${AS.pace} ms apart` : ''}${CPU > 1 ? `, page ${CPU} x slower` : ''}, ${REPS} by turns`);
for (const [b, all] of rows) console.log(`${b}  ${['question', 'press', 'kept', 'app', 'link', 'ask', 'few', 'asked', 'card', 'every', 'after'].map((k) => { const v = all.map((r) => r[k]).filter(Number.isFinite).map(Math.round).sort((x, y) => x - y); return v.length ? `${k} ${v[v.length >> 1]} (${v[0]} to ${v.at(-1)})` : ''; }).filter(Boolean).join('   ')}`);
