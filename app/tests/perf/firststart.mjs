/**
 * How long a first start takes until the card is there, and until all drawing programs are.
 *
 *   node tests/perf/firststart.mjs --base http://127.0.0.1:8765 [--rounds 3] [--kinds ABCDM] [--channel msedge|chrome]
 *                                  [--stand-in] [--exe <a Chromium in place of Edge>]
 *
 * For the built program, served by the helper. A browser profile of its own, the browser is ended before every start:
 *   A  a new profile (the first start ever)            B  the same profile again
 *   C  again, with the text of the piece program changed (as after an update)
 *   D  a new profile, 5 s in "How do you want to start?", then the full view (counted from the press)
 *   M  a new profile, and a hand that presses at once: the first menu as soon as it stands there (ms from the opening of the page until it is on the
 *      screen), then from 2 s on a tool, a tab, the menu and its New card (ms from each press until it is on the screen). The page has to answer
 *      while the drawing programs are made: once it did not, for 2.5 s, and no other kind told of it
 * --stand-in: where there is no graphics card. The slow parts of one are stood in for (slowcard.mjs), by turns with another version good for which is
 * quicker, not for how long it takes.
 * One line per start, in ms from the opening of the page: the empty card on screen, all programs there; the stops of the page of 100 ms and
 * more until then; how busy the processor was (all of the computer). `--click`: the first menu of the menu bar is clicked as soon as it is
 * there, and `click` says how long from the press until the menu was on the screen (and when the press came).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ARGS, STAND_IN } from './slowcard.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, ''), ROUNDS = +opt('rounds', 3), KINDS = opt('kinds', 'ABCDM'), CHANNEL = opt('channel', 'msedge'), CLICK = process.argv.includes('--click'), STAND = process.argv.includes('--stand-in'), EXE = opt('exe', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cpu = () => os.cpus().reduce((m, { times: t }) => { const busy = t.user + t.sys + t.irq; return [m[0] + busy, m[1] + busy + t.idle]; }, [0, 0]);
const fresh = () => mkdtempSync(path.join(os.tmpdir(), 'gluesday-first-'));
const gone = (dir) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { console.log('left behind:', dir); } };

async function start(dir, { ask = false, mark = '', stay = 2, hand = false } = {}) {
  const c = await chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: CHANNEL }), headless: true, viewport: { width: 1440, height: 900 }, args: STAND ? ARGS : ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
  const p = c.pages()[0] ?? (await c.newPage());
  p.setDefaultTimeout(300000);
  await p.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  if (STAND) await p.addInitScript(STAND_IN);
  await p.addInitScript(([ask, mark]) => {
    if (!ask && !localStorage.getItem('gluesday.startView')) localStorage.setItem('gluesday.startView', 'full');
    const F = (window.__F = { stops: [], changed: 0 }), now = () => Math.round(performance.now());
    new PerformanceObserver((l) => l.getEntries().forEach((e) => F.stops.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
    const g = WebGL2RenderingContext.prototype, src = g.shaderSource;
    g.shaderSource = function (s, t) { if (mark && t.includes(mark)) { t += '\n// changed\n'; F.changed++; } return src.call(this, s, t); };
    const info = console.info;
    console.info = (...a) => { if (String(a[0]).startsWith('[renderer] shaders ready')) F.all ??= now(); return info.apply(console, a); };
    const look = () => { const v = document.querySelector('.viewport-canvas'); if (v && !v.hasAttribute('data-blank')) F.card ??= now(); setTimeout(look, 10); };
    document.addEventListener('DOMContentLoaded', look);
    // what the next press is for, and when it is on the screen: one screen frame after it is on the page
    F.hand = [];
    F.expect = [];
    addEventListener('pointerdown', (e) => {
      const at = e.timeStamp, [name, seen] = F.expect.shift() ?? [], wait = () => requestAnimationFrame(() => (document.querySelector(seen) ? requestAnimationFrame(() => F.hand.push([name, Math.round(at), Math.round(performance.now())])) : wait()));
      if (name) wait();
    }, true);
    // the press, and the next screen frame once the menu is there
    addEventListener('pointerdown', (e) => {
      if (F.click || !e.target.closest?.('.pk-topmenu-btn')) return;
      const at = e.timeStamp;
      F.click = [Math.round(at)];
      const wait = () => (document.querySelector('.pk-dropdown') ? requestAnimationFrame(() => F.click.push(Math.round(performance.now() - at))) : requestAnimationFrame(wait));
      wait();
    }, true);
  }, [ask, mark]);
  const a = cpu();
  await p.goto(`${BASE}/`, { waitUntil: 'commit' });
  let pressed = 0;
  if (ask) {
    await p.waitForSelector('.q-ask .q-start');
    await sleep(5000);
    pressed = await p.evaluate(() => { const t = Math.round(performance.now()); [...document.querySelectorAll('.q-ask .q-start')].at(-1).click(); return t; });
  }
  if (CLICK) {
    await p.click('.pk-topmenu-btn', { timeout: 60000 });
    await p.waitForFunction(() => window.__F.click?.length === 2, null, { polling: 20 });
    await p.keyboard.press('Escape');
  }
  if (hand) await hands(p);
  await p.waitForFunction(() => window.__F.all && window.__F.card, null, { polling: 100 });
  const b = cpu(), F = await p.evaluate(() => window.__F);
  await sleep(stay * 1000); // (only what is finished is kept for the next start)
  await p.goto('about:blank');
  await sleep(1500);
  await c.close();
  const stops = F.stops.filter(([at, ms]) => ms >= 100 && at < F.all).map(([at, ms]) => `${ms} at ${at}`).join(', ') || 'none';
  const longest = Math.max(0, ...F.stops.filter(([at]) => at < F.all).map(([, ms]) => ms));
  if (hand) {
    const [menu, ...rest] = F.hand;
    return `first menu on the screen at ${String(menu[2]).padStart(5)} (pressed at ${menu[1]})   then, ms from the press: ${rest.map(([n, at, seen]) => `${n} ${seen - at} (at ${at})`).join(', ')}   card ${F.card}   stops: ${stops}`;
  }
  return `card ${String(F.card - pressed).padStart(6)}   all ${String(F.all - pressed).padStart(6)}${pressed ? ' (after the press)' : ''}   longest stop ${String(longest).padStart(5)}${F.click ? `   click ${F.click[1]} (pressed at ${F.click[0]})` : ''}   stops: ${stops}   processor ${Math.round((100 * (b[0] - a[0])) / (b[1] - a[1]))} %${mark ? `   texts changed ${F.changed}` : ''}`;
}

/**
 * Kind M. With the mouse alone and by the clock, whatever the page does just then: asking it first would wait until it listens again, and that is the
 * very thing looked for. (A press it cannot take yet waits, as a real one does.)
 */
async function hands(p) {
  const at = (q, text = '') => p.waitForFunction(([q, text]) => { const e = [...document.querySelectorAll(q)].find((x) => x.textContent.trim().startsWith(text) && x.getBoundingClientRect().width); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [q, text], { polling: 20 }).then((h) => h.jsonValue());
  const seen = (n) => p.waitForFunction((n) => window.__F.hand.length >= n, n, { polling: 20 });
  const file = await at('.pk-topmenu-btn'), tool = await at('.toolbar [aria-label^="Cut a paper shape"]'), tab = await at('.rightpanel [role="tab"]', 'Style');
  const began = await p.evaluate(() => {
    window.__F.expect.push(['first menu', '.pk-dropdown'], ['tool', '.viewport.tool-shape'], ['tab', '.rp-body[data-tab="style"] button'], ['menu', '.pk-dropdown'], ['New card', '[role="dialog"]']);
    return performance.timeOrigin;
  });
  const until = (ms) => sleep(Math.max(0, began + ms - Date.now()));
  await p.mouse.click(...file);
  await seen(1);
  const card = await at('.pk-dropdown [role="menuitem"]', 'New');
  await p.keyboard.press('Escape');
  for (const [ms, place] of [[2000, tool], [2600, tab], [3200, file]]) await until(ms), await p.mouse.click(...place);
  await seen(4);
  await p.mouse.click(...card);
  await seen(5);
  await p.keyboard.press('Escape');
}

for (let n = 1; n <= ROUNDS; n++) {
  const dir = fresh();
  if (/[ABC]/.test(KINDS)) console.log(`${n} A new       ${await start(dir, { stay: 30 })}`);
  if (KINDS.includes('B')) console.log(`${n} B again     ${await start(dir)}`);
  if (KINDS.includes('C')) console.log(`${n} C changed   ${await start(dir, { mark: 'u_efRip' })}`);
  gone(dir);
  if (KINDS.includes('M')) { const d = fresh(); console.log(`${n} M hand      ${await start(d, { hand: true })}`); gone(d); }
  if (KINDS.includes('D')) { const d = fresh(); console.log(`${n} D question  ${await start(d, { ask: true })}`); gone(d); }
}
