// The frame kept for the next start (src/ui/startFrame.ts), tried in a real browser on the BUILT program served by the helper:
//   node tests/frame.mjs --base http://127.0.0.1:<port>
// It is kept after an untouched empty start; shown at the next; replaced by the same frame; not shown for another size or choice; an
// opened or changed card is never kept; a full storage takes it away; clicks made meanwhile do nothing wrong.
import { chromium } from 'playwright-core';

const at = process.argv.indexOf('--base');
const BASE = at > 0 ? process.argv[at + 1] : 'http://127.0.0.1:8795';
const KEY = 'gluesday.frame';
let bad = 0;
const check = (what, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${what}${more ? `: ${more}` : ''}`);
};

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11-warp', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  window.__seen = false;
  new MutationObserver(() => { if (document.querySelector('[data-shell]')) window.__seen = true; }).observe(document, { childList: true, subtree: true, attributes: true });
});
const real = (p) => p.waitForSelector('.app:not([data-shell]) .toolbar', { timeout: 30000 });
const kept = (p) => p.evaluate((k) => localStorage.getItem(k), KEY);
const errors = [];
const page = async () => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /Content Security|frame/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return p;
};
/** Where every button and tab that can be seen stands, to the tenth of a pixel. */
const places = () => [...document.querySelectorAll('.app :is(button, [role="tab"], .rightpanel h2, .statusbar > *)')].filter((e) => !e.closest('.viewport') && !e.closest('.pk-ai') && e.getBoundingClientRect().width > 0).map((e) => {
  const r = e.getBoundingClientRect();
  return `${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)} ${[r.x, r.y, r.width, r.height].map((v) => v.toFixed(1)).join(' ')}`;
});

let p = await page();
await p.goto(BASE + '/api/projects');
await p.evaluate(() => localStorage.setItem('gluesday.startView', 'full'));
await p.goto(BASE);
await real(p);
check('the first start shows none', !(await p.evaluate(() => window.__seen)));
await p.waitForFunction((k) => localStorage.getItem(k), KEY, { timeout: 30000 }).catch(() => {});
const first = await kept(p);
check('an untouched empty start is kept', !!first, first ? `${first.length} characters` : '');

// the second start, with the program's script held back so that the frame can be looked at
let let_go;
const held = new Promise((r) => { let_go = r; });
await p.route(/\/assets\/.*\.js/, async (r) => { await held; await r.continue(); });
// (the tag of the AI helper takes another width when its answer comes, and moves what is beside it: at every start, frame or not)
let answer;
const asked = new Promise((r) => { answer = r; });
await p.route(/\/api\/health/, async (r) => { await asked; await r.continue(); });
await p.goto(BASE, { waitUntil: 'commit' });
await p.waitForSelector('[data-shell]', { timeout: 10000 }).catch(() => {});
check('the second start shows it', await p.evaluate(() => window.__seen));
await p.evaluate(() => document.fonts.ready);
const before = await p.evaluate(places);
await p.mouse.click(24, 150).catch(() => {});
await p.mouse.click(120, 30).catch(() => {});
check('a press on it does nothing, and the pointer says wait', await p.evaluate(() => {
  const s = document.querySelector('[data-shell]');
  return s.inert && getComputedStyle(document.getElementById('root')).cursor.endsWith('progress') && !document.querySelector('[role="menu"]');
}));
let_go();
await real(p);
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(500);
const after = await p.evaluate(places);
const moved = before.filter((b, i) => b !== after[i]);
check('the real one stands in the same places', before.length > 20 && before.length === after.length && !moved.length, `${before.length} and ${after.length} parts, ${moved.length} moved ${moved.slice(0, 3).join(' | ')}`);
check('only one frame is left', await p.evaluate(() => document.querySelectorAll('.app').length === 1 && !document.querySelector('[data-shell]')));
answer();
await p.unroute(/\/assets\/.*\.js/);
await p.unroute(/\/api\/health/);

// another size, another choice
await p.setViewportSize({ width: 1200, height: 800 });
await p.goto(BASE);
await real(p);
check('another window size: not shown', !(await p.evaluate(() => window.__seen)));
await p.setViewportSize({ width: 1440, height: 900 });
await p.evaluate(([k, v]) => { localStorage.setItem(k, v); localStorage.setItem('gluesday.somethingNew', '1'); }, [KEY, first]);
await p.goto(BASE);
await real(p);
check('another remembered choice: not shown', !(await p.evaluate(() => window.__seen)));

// a card that is somebody's own is never kept
await p.evaluate((k) => localStorage.removeItem(k), KEY);
await p.goto(BASE + '/?demo');
await real(p);
await p.waitForTimeout(12000);
check('an example card is not kept', !(await kept(p)));
await p.goto(BASE);
await real(p);
await p.keyboard.press('v');
await p.waitForTimeout(12000);
check('a start somebody worked in is not kept', !(await kept(p)));

// no room left: the cards come first
await p.evaluate(([k, v]) => {
  localStorage.setItem(k, v.replace('"build":"', '"build":"old'));
  let n = 2 ** 20;
  while (n > 8) { try { localStorage.setItem(`fill${n}${Math.random()}`, 'x'.repeat(n)); } catch { n >>= 1; } }
}, [KEY, first]);
await p.goto(BASE);
await real(p);
await p.waitForFunction((k) => !localStorage.getItem(k), KEY, { timeout: 30000 }).catch(() => {});
check('full storage: the kept frame goes away', !(await kept(p)));

check('no errors on the page', !errors.length, [...new Set(errors)].join(' | '));
await browser.close();
console.log(bad ? `${bad} FAILED` : 'all right');
process.exit(bad ? 1 : 0);
