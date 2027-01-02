#!/usr/bin/env node
/**
 * The first letters that are typed into a lettering piece on a crowded card: from the key to the first picture with the letter in it, ms.
 *
 *   node tests/perf/firstletter.mjs --build [--against <address of another build>] [--rounds 8] [--slow 4] [--gap 450] [--warm] [--browser <chromium>]
 *   node tests/perf/firstletter.mjs --base http://127.0.0.1:5173 [the same]
 *
 * onepiece.mjs takes the middle of three letters, which hides the first: that one came two to three times as late as the next. Here each round is a
 * program that has just started (--warm: one program, the piece picked anew each round), three letters are typed into it, each `--gap` ms after
 * the one before is cut, and every one counts by itself. With --against the two builds take turns. Last: whether what was left over of the old word
 * lies on the table in the end, and how long after the first letter it came (it may not come before the letter is there).
 */
import { chromium } from 'playwright-core';
import { built } from './built.mjs';
import { readyCard } from './onecard.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const own = has('build') ? await built() : null, WHO = [['this', String(own?.base ?? opt('base', 'http://127.0.0.1:5173'))], ...(opt('against', '') ? [['against', opt('against')]] : [])], ROUNDS = +opt('rounds', 8), WARM = has('warm');
// (a word that was there before comes back from what is kept for undo: in one program a new letter every time)
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const browsers = [], seen = Object.fromEntries(WHO.map(([n]) => [n, [[], [], [], []]]));

async function open(base) {
  const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
  browsers.push(browser);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
  await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
  await page.goto(`${base.replace(/\/$/, '')}/?level=all`);
  // (a built one brings the card along, from a dev server it is fetched)
  await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO && (window.__stopsParts || document.querySelector('script[src*="@vite"]')));
  await page.addStyleTag({ content: '.vp-warm { display: none !important; }' });
  await page.evaluate(() => void (window.__engine.frame = () => {})); // (the drawing itself, a graphics card's work, is left out)
  await readyCard(page);
  await page.evaluate(() => {
    const T = (window.__T = {}), made = () => window.__engine.builder.latest('word')?.version;
    window.addEventListener('keydown', (e) => { if (e.isTrusted && T.was && !T.key) T.key = e.timeStamp; }, true);
    // (the table is drawn when its canvas is given something: the sum of all that is drawn on it)
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (T.key && this.canvas.dataset.testid === 'desk-canvas') T.table ??= performance.now(); return draw.apply(this, a); };
    const look = () => { if (T.key && !T.first && made() !== T.was) T.first = performance.now(); requestAnimationFrame(look); };
    look();
    window.__go = () => { Object.assign(T, { key: 0, first: 0, was: made() ?? 'none' }); };
  });
  await page.evaluate(() => window.__card(150));
  await page.waitForTimeout(6000);
  await page.waitForFunction(() => !window.__engine.getStatus().building);
  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +opt('slow', 1) });
  return { browser, page };
}
const still = (page) => page.waitForFunction(() => !window.__engine.getStatus().building && !window.__projectIO.autosave.getAutosaveStats().writing, null, { polling: 50 });
const kept = {};
for (let r = 0; r < ROUNDS; r++) for (const [name, base] of r % 2 ? [...WHO].reverse() : WHO) {
  const { browser, page } = WARM ? (kept[name] ??= await open(base)) : await open(base);
  const past = await page.evaluate(() => { const s = window.__store.getState(); document.activeElement?.blur?.(); s.select(['word']); return s.past.length; });
  await page.waitForTimeout(500);
  await page.click('.rp-props textarea');
  await page.keyboard.press('Control+End');
  await page.waitForTimeout(250);
  await still(page);
  await page.evaluate(() => void (window.__T.table = undefined));
  let key = 0, first = 0;
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.__go());
    await page.keyboard.press(LETTERS[(WARM ? r * 3 + i : i) % LETTERS.length]);
    await page.waitForFunction(() => window.__T.first && !window.__engine.getStatus().building, null, { polling: 20 });
    const t = await page.evaluate(() => [window.__T.key, window.__T.first]);
    if (!i) [key, first] = t;
    seen[name][i].push(t[1] - t[0]);
    await page.waitForTimeout(+opt('gap', 450));
  }
  const table = await page.waitForFunction(() => window.__T.table, null, { timeout: 20000 }).then((h) => h.jsonValue(), () => NaN);
  seen[name][3].push(table - key);
  if (name === 'this' && !(table > first)) { console.log(`round ${r + 1}: what was left over came ${Number.isNaN(table) ? 'never' : 'before the letter'}`); process.exitCode = 1; }
  if (!WARM) { await browser.close(); continue; }
  await page.keyboard.press('Escape');
  await page.evaluate((n) => { const s = window.__store; while (s.getState().past.length > n) s.getState().undo(); }, past);
  await page.waitForTimeout(900);
  await still(page);
}
for (const [name] of WHO) for (const [i, what] of ['letter 1', 'letter 2', 'letter 3', 'the table'].entries()) {
  const l = seen[name][i].map(Math.round).sort((a, b) => a - b);
  console.log(`${name.padEnd(8)} ${what.padEnd(10)} middle ${String(l[l.length >> 1]).padStart(5)}   ${l.join(' ')}`);
}
for (const b of browsers) await b.close().catch(() => {});
await own?.end();
process.exit();
