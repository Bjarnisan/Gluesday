#!/usr/bin/env node
/**
 * A file opened in the first seconds of a new browser: when is its card seen? The BUILT program, served by the helper, as in start.mjs; nothing of it is asked,
 * only what is on the screen counts, so any build will do.
 *
 *   node tests/perf/droppedfile.mjs --base http://127.0.0.1:8795[,http://127.0.0.1:8796] [--after 1500,3500] [--card flat] [--reps 3] [--json out.json]
 *                                   [--soft: without a graphics card] [--exe <a Chromium in place of Edge>]
 *
 * Two addresses: one start of each by turns. --card: flat, wrinkled, flat-knife, ordinary, crowded (startcards.mjs), or the path of a file.
 * Every start has a new browser profile. The card is dropped on the window so many ms after the address was opened, or as soon as the program takes it
 * (`dropped`). `seen`: the card is on screen, whole, as it will stay, ms from the opening; `waited`: from the drop. `stop`: the longest stretch from the drop
 * until then in which the page did not answer. Nothing is saved through the helper.
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cardFile } from './startcards.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASES = opt('base', 'http://127.0.0.1:8765').split(',').map((b) => b.replace(/\/$/, '')), AFTER = opt('after', '1500,3500').split(',').map(Number), CARD = opt('card', 'flat');
const REPS = +opt('reps', 3), EXE = opt('exe', ''), SOFT = process.argv.includes('--soft'), OUT = opt('json', '');
const FILE = (existsSync(CARD) ? readFileSync(CARD) : cardFile(CARD)).toString('base64');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const middle = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** In the page: a small copy of the card's drawing whenever something was drawn to the screen, and the stops. */
const PROBE = () => {
  if (location.protocol === 'about:') return; // (the blank page at the end)
  localStorage.setItem('gluesday.startView', 'full');
  const P = (window.__drop = { pics: [], stops: [], busy: 0, drawn: 0, at: null }), now = () => performance.now();
  new PerformanceObserver((l) => l.getEntries().forEach((e) => P.stops.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  const g = WebGL2RenderingContext.prototype, bind = g.bindFramebuffer, toScreen = new WeakMap(), off = new OffscreenCanvas(240, 200).getContext('2d', { willReadFrequently: true });
  g.bindFramebuffer = function (t, f) { if (t !== this.READ_FRAMEBUFFER) toScreen.set(this, !f); return bind.call(this, t, f); };
  let asked = false;
  const copy = (c) => {
    asked = false;
    P.busy++;
    createImageBitmap(c, { resizeWidth: 240, resizeHeight: 200, resizeQuality: 'medium' }).then((b) => {
      const t = now();
      off.drawImage(b, 0, 0); b.close();
      P.pics.push({ t, d: off.getImageData(0, 0, 240, 200).data });
      P.busy--;
    }, () => P.busy--);
  };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'blitFramebuffer']) {
    const was = g[k];
    g[k] = function (...a) {
      const r = was.apply(this, a);
      if ((toScreen.get(this) ?? true) && this.canvas?.className === 'viewport-canvas' && !asked) { asked = true; P.drawn = now(); const c = this.canvas; queueMicrotask(() => copy(c)); }
      return r;
    };
  }
  /** How far two small pictures are apart: the worst 8 x 8 patch, in steps of 255. */
  P.apart = (a, b) => {
    let worst = 0;
    for (let y = 0; y < 200; y += 8) for (let x = 0; x < 240; x += 8) {
      let s = 0;
      for (let j = y; j < y + 8; j++) for (let i = x; i < x + 8; i++) { const k = (j * 240 + i) * 4; s += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]); }
      worst = Math.max(worst, s / 192);
    }
    return worst;
  };
  P.drop = (b64, name) => {
    P.was = P.pics.at(-1)?.d ?? null; // (the empty card, if it was there already)
    P.n = P.pics.length;
    P.at = now();
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  };
  /** Something else than the empty card is drawn, and for a while nothing new was. */
  P.settled = () => P.at !== null && !P.busy && P.pics.length > P.n && now() - P.drawn > 1500 && !document.querySelector('.vp-warm:not(.is-leaving)') && (!P.was || P.apart(P.pics.at(-1).d, P.was) > 6);
  P.seen = () => {
    const list = P.pics.slice(P.n), d = list.map((p) => P.apart(p.d, list.at(-1).d));
    let i = d.length - 1;
    while (i > 0 && d[i - 1] < 10) i--;
    return list[i].t;
  };
};

async function start(base, after) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gluesday-drop-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: { width: 1440, height: 900 },
    args: SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'],
  });
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage()), errors = [];
    page.setDefaultTimeout(180000);
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
    await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
    await page.addInitScript(PROBE);
    await sleep(700);
    await page.goto(base, { waitUntil: 'commit' });
    await page.waitForFunction((ms) => performance.now() >= ms && document.querySelector('.app:not([data-shell]) .toolbar'), after, { polling: 'raf' });
    await page.evaluate(([b, n]) => window.__drop.drop(b, n), [FILE, 'card.gluesday']);
    await page.waitForFunction(() => window.__drop.settled(), null, { polling: 100 });
    const r = await page.evaluate(() => { const P = window.__drop, seen = P.seen(); return { dropped: P.at, seen, stop: Math.max(0, ...P.stops.filter(([s, d]) => s + d > P.at && s < seen).map((x) => x[1])) }; });
    await page.goto('about:blank').catch(() => {});
    return { dropped: Math.round(r.dropped), seen: Math.round(r.seen), waited: Math.round(r.seen - r.dropped), stop: Math.round(r.stop), errors };
  } finally {
    await ctx.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

const rows = [];
for (const after of AFTER) for (let rep = 0; rep < REPS; rep++) for (const base of BASES) {
  const r = { base, after, ...(await start(base, after)) };
  rows.push(r);
  console.log(`${base}  after ${after}: dropped ${r.dropped}, seen ${r.seen}, waited ${r.waited}, longest stop ${r.stop}${r.errors.length ? `  ERRORS ${r.errors.join(' | ')}` : ''}`);
}
console.log('');
for (const after of AFTER) for (const base of BASES) {
  const own = rows.filter((r) => r.base === base && r.after === after);
  console.log(`${base}  ${CARD}, dropped after ${after}: seen ${middle(own.map((r) => r.seen))} (${own.map((r) => r.seen).join(', ')}), waited ${middle(own.map((r) => r.waited))}`);
}
if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
