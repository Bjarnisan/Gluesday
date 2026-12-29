/**
 * A new look for every piece (Style > Every piece, a skill stop clicked): how long the page stands still, when the card's new pieces are
 * all there, and when the new desk is shown. Optionally a pan with the middle button while that desk is still being made.
 *
 *   node tests/perf/lookchange.mjs --base http://127.0.0.1:8766 [--busy file.gluesday] [--size 1920x1130] [--dpr 1.5]
 *                                  [--stop Kindergarten] [--pan-at 1000] [--no-pile] [--window] [--json out.json]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`). --busy opens that card instead of the demo. --pan-at: ms after
 * the click when the pan begins. --window: in a window that is seen. --no-pile: 'Let scraps pile up' off, to see the card without its desk.
 *
 * Out (ms from the click): stops (gaps between screen frames over 50 ms: [at, long]), longTasks,
 * cardDone (the engine has nothing left to build or finish), deskShown (the new desk put on the screen whole), longest, longestAfterCard (the longest stop that began once the card was done).
 */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : (process.argv[i + 1] ?? true);
};
const BASE = arg('base', 'http://127.0.0.1:8766'), CARD = arg('busy', ''), STOP = arg('stop', 'Kindergarten'), PAN_AT = arg('pan-at', '');
const [W, H] = String(arg('size', '1920x1130')).split('x').map(Number), DPR = +arg('dpr', 1.5);

const browser = await chromium.launch({ channel: 'msedge', headless: !process.argv.includes('--window'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })).newPage();
page.setDefaultTimeout(600000);
page.on('pageerror', (err) => console.log(`page error: ${err.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
if (process.argv.includes('--no-pile')) await page.addInitScript(() => localStorage.setItem('gluesday.deskScraps', '0'));
await page.addInitScript(() => {
  const K = (window.__K = { gaps: [], long: [], desk: [], t0: 0 });
  let p = performance.now();
  const raf = (t) => {
    if (t - p > 50) K.gaps.push([p, t - p]);
    p = t;
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) K.long.push([e.startTime, e.duration]);
  }).observe({ type: 'longtask' });
  // the desk's picture, made out of sight, put on the screen (DeskLayer: show)
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
    if (this.canvas?.dataset?.testid === 'desk-canvas' && typeof OffscreenCanvas !== 'undefined' && src instanceof OffscreenCanvas) K.desk.push(performance.now());
    return draw.call(this, src, ...a);
  };
});
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store && window.__store.getState().project.layers.length >= 7);
const settle = (q = 2000) =>
  page.waitForFunction(
    (q) => {
      const s = window.__engine.getStatus();
      if (s.warming || s.building || s.finishing) {
        window.__q = performance.now();
        return false;
      }
      return performance.now() - (window.__q ?? 0) > q;
    },
    q,
    { polling: 50, timeout: 300000 },
  );
await settle(3000);
if (CARD) {
  const before = await page.evaluate(() => window.__store.getState().project.id);
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, readFileSync(CARD).toString('base64'));
  await page.waitForFunction((id) => window.__store.getState().project.id !== id, before);
  await settle(5000);
}
await page.getByRole('tab', { name: /^Style/ }).first().click();
await page.waitForTimeout(800);
const stop = page.getByRole('button', { name: STOP, exact: true }).first();
await stop.scrollIntoViewIfNeeded();
await settle(3000);
await page.waitForTimeout(3000); // (the desk of the card as opened has been made)
await page.evaluate(() => {
  const K = window.__K, e = window.__engine;
  K.gaps = [];
  K.long = [];
  K.idle = [];
  e.onStatus((s) => !s.building && !s.finishing && !s.warming && K.idle.push(performance.now()));
  K.t0 = performance.now();
});
await stop.click();
if (PAN_AT) {
  await page.waitForTimeout(+PAN_AT);
  const c = await page.locator('.viewport-canvas').first().boundingBox();
  const x = c.x + c.width / 2, y = c.y + c.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'middle' });
  for (let i = 1; i <= 20; i++) {
    await page.mouse.move(x - i * 10, y - i * 4);
    await page.waitForTimeout(16);
  }
  await page.mouse.up({ button: 'middle' });
}
await settle(2500);
await page.waitForFunction(() => window.__K.desk.some((t) => t > window.__K.t0), null, { timeout: 30000, polling: 100 }).catch(() => console.log('no new desk shown in 30 s'));
await page.waitForTimeout(1000);
const out = await page.evaluate(() => {
  const K = window.__K, at = (t) => Math.round(t - K.t0);
  const stops = K.gaps.filter(([t]) => t >= K.t0 - 50).map(([t, d]) => [at(t), Math.round(d)]);
  const cardDone = K.idle.length ? at(K.idle[K.idle.length - 1]) : null;
  return {
    stops,
    longTasks: K.long.filter(([t]) => t >= K.t0).map(([t, d]) => [at(t), Math.round(d)]),
    cardDone,
    deskShown: K.desk.filter((t) => t > K.t0).map(at),
    longest: Math.max(0, ...stops.map((s) => s[1])),
    longestAfterCard: Math.max(0, ...stops.filter((s) => cardDone !== null && s[0] >= cardDone).map((s) => s[1])),
  };
});
console.log(JSON.stringify(out));
const json = arg('json', '');
if (json) writeFileSync(json, JSON.stringify(out, null, 1));
await browser.close();
