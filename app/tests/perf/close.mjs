#!/usr/bin/env node
/**
 * How long a page takes to close some seconds after the start, and what the graphics process still had to make then: drawn in software
 * every drawing program is made on the processor, and a page is only gone when the ones it has handed over are made.
 *
 *   node tests/perf/close.mjs --base http://127.0.0.1:8795 [--card empty,demo] [--at 3,8,12,20] [--how leave,close,reload] [--reps 3]
 *                             [--exe <chromium>] [--list] [--json out.json]
 *
 * Always a new browser profile, headless, software WebGL (SwiftShader). `at`: seconds from the moment the address is opened. how:
 *   leave      another address is opened in the same tab: only done when the page has answered, so this is the whole wait
 *   reload     the same page again
 *   close      the tab is closed. The browser waits 0.5 s for a page that does not answer and then ends it: about 510 says that it did
 *              not, and then no `pagehide` came either
 * Measured, ms:
 *   gone       until the browser says that the page is gone
 *   quit       until the browser itself has ended after that
 *   handed     programs handed over by then, and how many letters of them. `late` = handed over after the card was on the screen
 *   answered   those the page knew to be ready
 * --list names every program with its time (by its size and what it reads, a program has no name in the browser), and every call into
 * the graphics process that held the page for 0.1 s and more.
 */
import { chromium } from 'playwright-core';
import { readFileSync, rmSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, ''), EXE = opt('exe', ''), OUT = opt('json', '');
const CARDS = opt('card', 'empty,demo').split(','), HOW = opt('how', 'leave,close').split(','), AT = opt('at', '3,8,12,20').split(',').map(Number), REPS = +opt('reps', 3);
const DEMO = readFileSync(path.join(HERE, '../../src/project/__tests__/samples/1.0.0-demo.gluesday')).toString('base64');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];

const PROBE = (demo) => {
  if (!localStorage.getItem('gluesday.startView')) localStorage.setItem('gluesday.startView', 'full');
  const P = { links: [], shown: 0, waits: [] }, g = WebGL2RenderingContext.prototype, text = new WeakMap(), of = new WeakMap(), made = new WeakMap();
  // (told as it happens: a page that is asked at the end would answer only when it is free, and that wait is what is measured)
  const tell = () => window.__tell(JSON.stringify(P));
  const wrap = (k, f) => { const was = g[k]; g[k] = function (...a) { const t = performance.now(), r = was.apply(this, a), took = performance.now() - t; if (took > 100) P.waits.push([Math.round(t), Math.round(took), k]); f?.call(this, a, r); if (took > 100) tell(); return r; }; };
  for (const k of ['getSyncParameter', 'readPixels', 'getError', 'checkFramebufferStatus', 'getProgramInfoLog', 'getUniformLocation', 'getActiveUniform', 'getExtension', 'texImage2D', 'bufferData', 'drawArrays', 'drawElements', 'flush', 'finish', 'validateProgram', 'getParameter', 'fenceSync', 'texSubImage2D', 'getAttribLocation']) wrap(k);
  wrap('shaderSource', (a) => text.set(a[0], a[1]));
  wrap('attachShader', (a) => of.set(a[0], [...(of.get(a[0]) ?? []), text.get(a[1])]));
  wrap('linkProgram', function (a) {
    const src = of.get(a[0]) ?? [];
    const l = { t: Math.round(performance.now()), card: this.canvas?.className === 'viewport-canvas', letters: src.join('').length, reads: [...(src[1] ?? '').matchAll(/uniform \w+ (\w+)/g)].slice(0, 4).map((m) => m[1]).join(' '), ready: 0 };
    made.set(a[0], l); P.links.push(l); tell();
  });
  wrap('getProgramParameter', (a, r) => { const l = made.get(a[0]); if (l && r && !l.ready) l.ready = Math.round(performance.now()), tell(); });
  let warm = false;
  const look = () => {
    const w = !!document.querySelector('.vp-warm:not(.is-leaving)');
    warm ||= w;
    if (warm && !w) P.shown = Math.round(performance.now()), tell(); else requestAnimationFrame(look);
  };
  document.addEventListener('DOMContentLoaded', look);
  if (demo) addEventListener('load', () => {
    const drop = () => {
      if (!document.querySelector('.app:not([data-shell]) .toolbar')) return setTimeout(drop, 50);
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(demo), (q) => q.charCodeAt(0))], 'card.gluesday'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    };
    drop();
  });
};

async function once(card, at, how) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gluesday-close-'));
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'];
  const ctx = await chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: { width: 1440, height: 900 }, args });
  try {
    let P = { links: [], waits: [], shown: 0 };
    await ctx.exposeBinding('__tell', (_, s) => { P = JSON.parse(s); });
    await ctx.addInitScript(PROBE, card === 'demo' ? DEMO : '');
    const other = ctx.pages()[0], page = await ctx.newPage(), t0 = performance.now();
    await page.goto(BASE, { waitUntil: 'commit' });
    await sleep(Math.max(0, at * 1000 - (performance.now() - t0)));
    const t1 = performance.now();
    if (how === 'leave') await page.goto('about:blank', { timeout: 120000 });
    else if (how === 'reload') await page.reload({ waitUntil: 'commit', timeout: 120000 });
    else await page.close();
    const t2 = performance.now();
    await other.close().catch(() => {});
    await ctx.close();
    const late = P.links.filter((l) => P.shown && l.t > P.shown);
    return { gone: Math.round(t2 - t1), quit: Math.round(performance.now() - t2), shown: P.shown, handed: P.links.length, letters: P.links.reduce((m, l) => m + l.letters, 0), late: late.length, answered: P.links.filter((l) => l.ready).length, links: P.links, waits: P.waits };
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

const COLS = ['gone', 'quit', 'shown', 'handed', 'letters', 'late', 'answered'], out = {};
console.log(`${BASE}, middle of ${REPS}, ms\n${'gone after'.padEnd(18)}${COLS.map((c) => c.padStart(10)).join('')}`);
for (const how of HOW) for (const card of CARDS) for (const at of AT) {
  const rows = [];
  for (let i = 0; i < REPS; i++) rows.push(await once(card, at, how));
  out[`${how} ${card} ${at}`] = rows;
  console.log(`${`${how} ${card} ${at} s`.padEnd(18)}${COLS.map((c) => String(median(rows.map((r) => r[c]))).padStart(10)).join('')}   each: ${rows.map((r) => r.gone).join(', ')}`);
  if (has('list')) for (const l of rows.at(-1).links) console.log(`    ${String(l.t).padStart(6)} ${l.ready ? `ready ${l.ready}` : 'not known ready'} ${l.card ? 'card' : 'second'} ${l.letters} letters: ${l.reads}`);
  if (has('list')) for (const w of rows.at(-1).waits) console.log(`    the page stood still at ${w[0]} for ${w[1]} ms in ${w[2]}`);
  if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
}
