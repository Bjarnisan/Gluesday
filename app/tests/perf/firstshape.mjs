#!/usr/bin/env node
/**
 * The first shape on an empty card, drawn so many seconds after the start: a new browser each time, one drag with the shape tool.
 *
 *   node tests/perf/firstshape.mjs --build [--rest 1500,6000] [--reps 3] [--slow 4] [--browser <chromium>] [--json out.json]
 *   node tests/perf/firstshape.mjs --base http://127.0.0.1:8001,http://127.0.0.1:8002 [the same]       two built programs by turns
 *
 * ms from letting go:
 *   on the card   the card in the store has it (what the page waited for before that: the picture on screen is copied for the coming down)
 *   cut           in the worker
 *   seen          it is built and its picture would be drawn
 * The drawing itself is left out from the first whole picture on (start.mjs has it, and drags the moment the page answers), but not what the
 * page asked of the graphics process before. Without a graphics card that is long: the glare made ahead (Renderer.glowAhead) took 2.3 s.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { built } from './built.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const own = process.argv.includes('--build') ? await built() : null, BASES = String(own?.base ?? opt('base', 'http://127.0.0.1:5173')).split(',').map((b) => b.replace(/\/$/, ''));
const RESTS = opt('rest', '1500,6000').split(',').map(Number), REPS = +opt('reps', 3), SLOW = +opt('slow', 1), rows = [];

async function once(base, rest) {
  const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
    page.setDefaultTimeout(60000);
    await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
    await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
    await page.goto(`${base}/?level=all`);
    await page.waitForFunction(() => window.__store && window.__engine && !window.__engine.getStatus().warming, null, { polling: 30 });
    await page.evaluate(() => {
      const e = window.__engine, S = window.__store, T = (window.__first = { up: 0, store: 0, seen: 0 });
      e.frame = () => void (!T.seen && S.getState().project.layers.some((l) => e.builder.latest(l.id)) && (T.seen = performance.now()));
      addEventListener('pointerup', (q) => void (T.up ||= q.timeStamp), true);
      S.subscribe((s) => void (!T.store && s.project.layers.length && (T.store = performance.now())));
    });
    await page.waitForTimeout(rest);
    if (SLOW > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    const at = await page.evaluate(() => {
      const q = window.__engine.canvas.getBoundingClientRect(), { ui, project: { canvas: c }, setUi } = window.__store.getState();
      setUi({ tool: 'shape' });
      // (above the note that lies on an empty card)
      return { x: q.x + ui.panX + (c.widthPx / 2) * ui.zoom, y: q.y + ui.panY + c.heightPx * 0.22 * ui.zoom };
    });
    await page.waitForFunction(() => document.querySelector('.viewport.tool-shape'));
    await page.mouse.move(at.x - 50, at.y - 40);
    await page.waitForTimeout(150);
    await page.mouse.down();
    for (const k of [0, 1]) await page.mouse.move(at.x + 50 * k, at.y + 40 * k);
    await page.mouse.up();
    await page.waitForFunction(() => window.__first.seen);
    return await page.evaluate(() => { const T = window.__first; return { store: T.store - T.up, cut: window.__engine.builder.timings.at(-1).workerMs, seen: T.seen - T.up }; });
  } finally {
    await browser.close();
  }
}

for (let r = 0; r < REPS; r++) for (const rest of RESTS) for (const base of r % 2 ? [...BASES].reverse() : BASES) rows.push({ base, rest, ...(await once(base, rest)) });
const mid = (a) => Math.round(a.sort((x, y) => x - y)[a.length >> 1]);
console.log('after the start'.padEnd(18), ...['on the card', 'cut', 'seen'].map((h) => h.padStart(13)), '  each seen');
for (const rest of RESTS) for (const base of BASES) {
  const of = rows.filter((q) => q.rest === rest && q.base === base);
  console.log(`${rest / 1000} s`.padEnd(18), ...['store', 'cut', 'seen'].map((k) => String(mid(of.map((q) => q[k]))).padStart(13)), `  ${of.map((q) => Math.round(q.seen)).join(' ')}${BASES.length > 1 ? `   ${base}` : ''}`);
}
if (opt('json', '')) writeFileSync(opt('json'), JSON.stringify(rows, null, 1));
await own?.close?.();
process.exit(0);
