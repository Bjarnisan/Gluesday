#!/usr/bin/env node
/**
 * The properties far from sight are left out while a hand is at work (ui/panels/outOfSight.ts). Nothing of it may be seen: with every kind of
 * piece picked and the panel rolled to eight places each, the view is begun to be moved, and everything that is in sight in the panel stays where
 * it is, to a hundredth of a px, and so does the panel's own place. Afterwards all of it is back.
 *
 *   node tests/ui/outofsight.mjs --base http://127.0.0.1:5173 [--browser <chromium>]
 */
import { chromium } from 'playwright-core';
import { readyCard } from '../perf/onecard.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, BASE = String(opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, '');
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), pause = (ms) => page.waitForTimeout(ms);
page.setDefaultTimeout(60000);
let bad = 0, places = 0, left = 0;
const fail = (what) => { bad++; console.log(`FAIL ${what}`); };
page.on('pageerror', (e) => fail(`error on the page: ${e.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
await page.goto(`${BASE}/?level=all`);
await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO && (window.__stopsParts || !/assets/.test(document.querySelector('script[src]')?.src ?? '')));
await page.addStyleTag({ content: '.vp-warm { display: none !important; }' });
await page.evaluate(() => void (window.__engine.frame = () => {}));
await readyCard(page);
await page.evaluate(() => window.__card(150));
// (with the hand that moves the view: a press with the arrow may pick another piece)
await page.evaluate(() => window.__store.getState().setUi({ tool: 'pan' }));
await pause(5000);
const ids = await page.evaluate(() => { const by = {}; for (const l of window.__store.getState().project.layers) by[`${l.kind}${l.craft ?? ''}${l.look?.cut?.tool ?? ''}${l.sticker ? 's' : ''}`] ??= l.id; return [...Object.values(by), 'word', 'photo', 'heart']; });
const pick = (id) => page.evaluate((id) => window.__store.getState().select([id]), id);
/** Where everything is that could be seen, the panel's own place, how much is left out. */
const look = (anew) => page.evaluate((anew) => {
  const p = document.querySelector('.rp-props'), b = p.getBoundingClientRect();
  if (anew) window.__seen = [...p.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.height && r.bottom > b.top && r.top < b.bottom; });
  // (what was replaced in between is nowhere)
  return [window.__seen.map((e) => (e.isConnected ? e.getBoundingClientRect().top : null)), p.scrollTop, document.querySelectorAll('[data-away]').length];
}, anew);
for (const id of ids) {
  await pick(id);
  await pause(900);
  const most = await page.evaluate(() => { const p = document.querySelector('.rp-props'); return p.scrollHeight - p.clientHeight; });
  for (let k = 0; k < 8; k++) {
    await page.evaluate((y) => void (document.querySelector('.rp-props').scrollTop = y), (most * k) / 7);
    await pause(120);
    await page.mouse.move(500, 300);
    await page.mouse.down();
    const before = await look(true);
    await page.mouse.move(501, 300);
    await pause(160);
    const now = await look(false), off = Math.max(0, ...before[0].map((v, i) => (now[0][i] === null ? 0 : Math.abs(v - now[0][i]))));
    places++;
    left += now[2];
    if (off > 0.01 || before[1] !== now[1]) fail(`${id}, rolled to ${Math.round((most * k) / 7)}: moved by ${off.toFixed(2)} px, the panel by ${now[1] - before[1]}`);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.waitForFunction(() => !document.querySelector('[data-away]'), null, { timeout: 3000 }).catch(() => fail(`${id}: not all of it came back`));
    await pick(id);
    await pause(120);
  }
}
console.log(bad ? `${bad} failed` : `all well: ${places} places, ${(left / places).toFixed(1)} parts left out at each`);
if (!left) { console.log('FAIL nothing was left out at all'); bad++; }
await browser.close();
process.exit(bad ? 1 : 0);
