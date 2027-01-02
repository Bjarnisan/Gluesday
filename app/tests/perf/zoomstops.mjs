#!/usr/bin/env node
/**
 * What stops the page while a crowded card is zoomed with the wheel, or a piece of a small one is taken: the page's own long tasks, by cause.
 *
 *   node tests/perf/zoomstops.mjs --base http://127.0.0.1:8766 --why <dist dir> [--what zoom,drag] [--modes standard,three] [--reps 3]
 *                                 [--over 50] [--stops 6] [--functions] [--deep] [--lines 26] [--notches 14] [--every 60] [--size 1440x900] [--dpr 1] [--scraps 40] [--hold 80] [--pieces 80] [--card <file>]
 *                                 [--soft: without a graphics card] [--no-draw: the card is not drawn] [--exe <a Chromium in place of Edge>] [--shot <png>]
 *
 * --base: a build with source maps (`vite build --mode testbuild`), --why its folder. The card is made here (crowdedcard.mjs), the same every time:
 * 80 pieces (--pieces) for the zoom, the sample card for the drag. A zoom goes in by --notches at the middle of the card, rests 1.5 s, goes out again and rests. Per
 * zoom or drag: the longest stop, all of them over --over, then the time in them by kind of work (why.mjs) and the longest ones by themselves.
 * --card: another card for the zoom, as packedcard.mjs writes it.
 * --hold: ms between the press and the first move, as a hand has it.
 * --no-draw leaves out what a graphics card would do, which in software is most of the time: then the page's own part is left. What waits for the
 * graphics card on a real one (a program or a picture not ready when it is asked for) is not seen that way.
 */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { crowdedCard } from './crowdedcard.mjs';
import { watch } from './why.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), WHY = opt('why', ''), EXE = opt('exe', ''), OVER = +opt('over', 50), REPS = +opt('reps', 3), STOPS = +opt('stops', 6), N = +opt('notches', 14), EVERY = +opt('every', 60), SCRAPS = +opt('scraps', 0), HOLD = +opt('hold', 80);
const WHAT = opt('what', 'zoom').split(','), MODES = opt('modes', 'standard,three').split(',');
const SIZE = String(opt('size', '1440x900')).split('x').map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, args: has('soft') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--no-proxy-server'] });

const fromFile = (f) => { const b = readFileSync(f); return { b64: b.toString('base64'), count: JSON.parse(strFromU8(unzipSync(new Uint8Array(b))['project.json'])).layers.length }; };

async function run(what, mode) {
  const { b64, count } = opt('card') && what === 'zoom' ? fromFile(opt('card')) : crowdedCard({ small: what === 'drag', pieces: +opt('pieces', 80) }), page = await (await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, deviceScaleFactor: +opt('dpr', 1) })).newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 200)));
  page.on('console', (m) => m.type() === 'error' && /failed/.test(m.text()) && !/Failed to load resource/.test(m.text()) && console.log('CONSOLE', m.text().slice(0, 200)));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.addInitScript((nodraw) => {
    localStorage.setItem('gluesday.startView', 'full');
    window.__stops = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__stops.push([e.startTime, e.duration]))).observe({ type: 'longtask' });
    if (nodraw) for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const g = WebGL2RenderingContext.prototype, was = g[k]; g[k] = function (...a) { if (window.__whole) return; return was.apply(this, a); }; }
  }, has('no-draw'));
  await page.goto(`${BASE}/?level=all${mode === 'standard' ? '' : `&renderer=${mode}`}`);
  await page.waitForFunction(() => window.__engine && window.__store && !window.__engine.getStatus().warming, null, { timeout: 120000 });
  await page.evaluate((s) => {
    window.__whole = true;
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(s), (q) => q.charCodeAt(0))], 'card.gluesday'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  await page.waitForFunction((n) => window.__store.getState().project.layers.length === n, count, { timeout: 120000 });
  const still = () => page.waitForFunction(() => { const s = window.__engine.getStatus(), S = window.__stops; if (s.warming || s.building > 0 || s.finishing) return void (window.__at = 0); window.__at ||= performance.now(); return performance.now() - window.__at > 1500 && performance.now() - (S.at(-1)?.[0] ?? 0) - (S.at(-1)?.[1] ?? 0) > 800; }, null, { timeout: 240000, polling: 100 });
  await still();
  if (SCRAPS && what === 'zoom') {
    // (pieces thrown away beside the card, as tests/zoom/counts.mjs does it)
    console.log('scraps on the desk:', await page.evaluate(async (n) => {
      const st = () => window.__store.getState(), p = st().project, from = p.layers.filter((l) => l.kind === 'shape'), W = p.canvas.widthPx, H = p.canvas.heightPx, ids = [];
      for (let i = 0; i < n; i++) { const l = from[i % from.length], id = `scrap_${i}`; st().addLayer({ ...structuredClone(l), id, seed: 8100 + i, transform: { ...l.transform, x: W * (0.2 + (0.6 * (i % 12)) / 11), y: H * (0.2 + 0.1 * (Math.floor(i / 12) % 7)), rotation: 0.2 * i } }); ids.push(id); }
      const idle = async () => { for (let k = 0; k < 600 && window.__engine.getStatus().building; k++) await new Promise((ok) => setTimeout(ok, 100)); };
      await new Promise((ok) => setTimeout(ok, 300)); await idle(); await new Promise((ok) => setTimeout(ok, 1500));
      for (const id of ids) st().removeLayers([id]);
      await new Promise((ok) => setTimeout(ok, 4000)); await idle();
      return st().project.desk?.events.length ?? 0;
    }, SCRAPS));
    await still();
  }
  await sleep(2000);
  if (opt('shot')) await page.screenshot({ path: opt('shot') });
  const box = await page.locator('.viewport').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const at = (x, y) => page.evaluate(([x, y]) => { const u = window.__store.getState().ui, r = window.__engine.canvas.getBoundingClientRect(); return [r.x + u.panX + x * u.zoom, r.y + u.panY + y * u.zoom]; }, [x, y]);
  const rows = [];
  for (let i = 0; i < REPS; i++) {
    const parts = [];
    if (what === 'zoom') for (const dir of [-100, 100]) parts.push([dir < 0 ? 'in' : 'out', async () => { await page.mouse.move(cx, cy); for (let n = 0; n < N; n++) { await page.mouse.wheel(0, dir); await sleep(EVERY); } }]);
    else {
      const star = await page.evaluate(() => window.__store.getState().project.layers.find((l) => l.name === 'Gold star').transform), [x, y] = await at(star.x, star.y), to = i % 2 ? -1 : 1;
      parts.push([`drag ${i + 1}`, async () => { await page.mouse.move(x, y); await sleep(100); await page.mouse.down(); await sleep(HOLD); for (let n = 1; n <= 20; n++) { await page.mouse.move(x + 4 * n * to, y + 2 * n * to); await sleep(16); } await page.mouse.up(); }]);
    }
    for (const [name, go] of parts) {
      const w = await watch(page, WHY), from = await page.evaluate(() => (window.__stops.length = 0, performance.now()));
      await go();
      const let_ = await page.evaluate(() => performance.now());
      await still();
      const { table, stops } = await w.end({ from, over: OVER });
      rows.push({ name, stops, table });
      console.log(`${what} ${mode} ${name.padEnd(7)} longest ${Math.round(Math.max(0, ...stops.map((s) => s.d)))} ms, ${stops.length} over ${OVER}; ${stops.map((s) => `${Math.round(s.d)}@${Math.round(s.t - from)}${s.t > let_ ? '*' : ''}`).slice(0, 14).join(' ')}`);
    }
  }
  const sum = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.table)) sum[k] = (sum[k] ?? 0) + v;
  console.log(`   in them, ms a time: ${Object.entries(sum).sort((a, c) => c[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / rows.length)}`).join(', ')}`);
  for (const s of rows.flatMap((r) => r.stops.map((q) => ({ ...q, name: r.name }))).sort((a, c) => c.d - a.d).slice(0, STOPS)) {
    console.log(`      ${Math.round(s.d)} ms (${s.name}): ${Object.entries(s.kinds).filter(([, v]) => v > 1).sort((a, c) => c[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}`);
    if (has('deep')) for (const f of s.whole.slice(0, +opt("lines", 26))) console.log(`         ${f}`);
    if (has('functions')) for (const f of s.self.slice(0, 10)) console.log(`         self ${f}`);
  }
  await page.context().close();
}

console.log(`${BASE}${has('soft') ? ', without a graphics card' : ''}${has('no-draw') ? ', nothing drawn' : ''}. "120@800*": 120 ms long, 800 ms after the first turn of the wheel, * after the last`);
for (const what of WHAT) for (const mode of MODES) await run(what, mode);
await b.close();
