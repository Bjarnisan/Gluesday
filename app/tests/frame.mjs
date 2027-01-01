// The frame kept for the next start (src/ui/startFrame.ts), tried in a real browser on the BUILT program served by the helper:
//   node tests/frame.mjs --base http://127.0.0.1:<port>
// It is kept after an untouched empty start; shown at the next; replaced by the same frame; not shown for another size or choice; an
// opened or changed card is never kept; a full storage takes it away; clicks made meanwhile do nothing wrong.
import { readFileSync } from 'node:fs';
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
await p.goto(BASE);
await real(p);
await p.evaluate(() => document.querySelector('.vp-empty-actions button:last-of-type').click()); // (as a program would: no press that counts as a hand)
await p.waitForFunction(() => /layers \([1-9]/i.test(document.querySelector('.rightpanel').textContent), null, { timeout: 60000 });
const early = await kept(p);
await p.waitForTimeout(12000);
check('an example card is not kept', !early && !(await kept(p)));
await p.goto(BASE);
await real(p);
await p.keyboard.press('v');
await p.waitForTimeout(12000);
check('a start somebody worked in is not kept', !(await kept(p)));

// a card opened at once from the question: the frame is taken just before, and is the same as after an untouched start
const TRIAL = 'Frame trial card';
const demo = readFileSync(new URL('../src/project/__tests__/samples/1.0.0-demo.gluesday', import.meta.url));
await fetch(`${BASE}/api/projects/${encodeURIComponent(TRIAL)}`, { method: 'PUT', body: demo, headers: { 'content-type': 'application/zip' } });
await p.evaluate(([k, name]) => { localStorage.removeItem(k); localStorage.setItem('gluesday.lastCard', JSON.stringify({ kind: 'saved', name, at: 5 })); }, [KEY, TRIAL]);
await p.goto(BASE);
await p.waitForSelector('.vp-last', { timeout: 30000 });
await p.evaluate(() => document.fonts.ready);
await p.keyboard.press('Enter');
await p.waitForFunction((k) => localStorage.getItem(k), KEY, { timeout: 30000 }).catch(() => {});
const opened = await kept(p), plain = (v) => { const f = JSON.parse(v); return JSON.stringify([f.html, f.theme, f.style]); };
check('"Open it" at once: the empty frame is kept all the same', !!opened && plain(opened) === plain(first) && !opened.includes(TRIAL));
if (opened && plain(opened) !== plain(first)) { const [a, b] = [JSON.parse(plain(first)).join(' '), JSON.parse(plain(opened)).join(' ')]; let i = 0; while (a[i] === b[i]) i++; console.log(`     first difference: ${a.slice(i - 60, i + 60)}  <>  ${b.slice(i - 60, i + 60)}`); }
await p.evaluate(() => localStorage.removeItem('gluesday.lastCard'));
await fetch(`${BASE}/api/projects/${encodeURIComponent(TRIAL)}`, { method: 'DELETE' });

// a message in the way at first: taken when it is gone
await p.evaluate((k) => localStorage.removeItem(k), KEY);
await p.goto(BASE);
await real(p);
await p.evaluate(() => { const d = document.createElement('div'); d.className = 'test-note'; d.textContent = 'a message'; document.querySelector('#root > .app').append(d); });
await p.waitForTimeout(9000);
const during = await kept(p);
await p.evaluate(() => document.querySelector('.test-note').remove());
await p.waitForFunction((k) => localStorage.getItem(k), KEY, { timeout: 20000 }).catch(() => {});
check('a message in the way: kept once it is gone, not before', !during && !!(await kept(p)));

// nothing of the owner's is in it: cards they saved, opened and have in the list of recent ones
const NAME = 'Zebrakort7';
await p.evaluate(([k, name]) => {
  localStorage.removeItem(k);
  localStorage.setItem('gluesday.recentTest', JSON.stringify([{ name, path: `${name}.gluesday` }]));
}, [KEY, NAME]);
// (an unsaved card of that name: the next start says "Unsaved work found!" with its name)
await p.goto(BASE);
await real(p);
await p.getByRole('button', { name: 'Christmas example' }).click();
await p.waitForFunction(() => /layers \([1-9]/i.test(document.querySelector('.rightpanel').textContent), null, { timeout: 60000 });
await p.waitForTimeout(3000);
const field = p.locator('.menubar').getByText(/christmas|card/i).first();
await field.click().catch(() => {});
await p.keyboard.press('Control+A');
await p.keyboard.type(NAME);
await p.keyboard.press('Enter');
await p.waitForTimeout(6000);
check('(the card has that name now)', await p.evaluate((n) => document.querySelector('.menubar').outerHTML.includes(n), NAME));
await p.goto(BASE);
await real(p);
await p.waitForFunction((k) => localStorage.getItem(k), KEY, { timeout: 30000 }).catch(() => {});
const mine = await kept(p);
check('(the next start speaks of that unsaved card)', await p.evaluate((n) => document.body.textContent.includes(n), NAME));
check('no name of a card or file in it', !!mine && !mine.includes(NAME) && !/\.gluesday"|\.xmascard/i.test(mine) && !/Christmas (example|card)</.test(JSON.parse(mine).html));
if (mine) console.log(`     what can be read in it: ${await p.evaluate((k) => {
  const d = new DOMParser().parseFromString(JSON.parse(localStorage.getItem(k)).html, 'text/html');
  const words = new Set();
  const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (w.currentNode.data.trim()) words.add(w.currentNode.data.trim());
  for (const e of d.querySelectorAll('input, textarea')) if (e.getAttribute('value')) words.add(`[field: ${e.getAttribute('value')}]`);
  return [...words].filter((x) => x.length > 1).join(' | ');
}, KEY)}`);

// the second lock: thrown away, never shown, when something in it could run or load from elsewhere
for (const [what, x] of [['a script', '<script>window.__ran=1</script>'], ['an on... attribute', '<img src="/x" onerror="window.__ran=1">'], ['a picture from elsewhere', '<img src="https://example.invalid/a.png">'], ['a style from elsewhere', '<i style="background:url(https://example.invalid/a.png)"></i>'], ['an address that runs', '<svg><a href="javascript:window.__ran=1">x</a></svg>']]) {
  const asked = [];
  const listen = (r) => { if (r.url().includes('example.invalid')) asked.push(r.url()); };
  p.on('request', listen);
  await p.evaluate(([k, v, x]) => { const f = JSON.parse(v); f.html = f.html.replace(/<\/div>$/, `${x}</div>`); localStorage.setItem(k, JSON.stringify(f)); }, [KEY, mine, x]);
  await p.goto(BASE);
  await real(p);
  const after = await kept(p);
  check(`${what} in it: not shown and thrown away`, !(await p.evaluate(() => window.__seen || window.__ran)) && !asked.length && (!after || !after.includes('__ran') && !after.includes('example.invalid')));
  p.off('request', listen);
}
await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, mine]);
await p.goto(BASE);
await real(p);
check('the untouched one is still shown after that', await p.evaluate(() => window.__seen));

// a tab pressed before the card has been drawn opens at once; the closed ones are made only after the picture
// (a browser of its own, in which the graphics card says "not ready" until it is let go: the first picture comes sooner than 2.5 s in a new
// browser since the small programs, NFR-199, and the moment looked for would be over)
{
  const b2 = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11-warp', '--ignore-gpu-blocklist'] });
  const q = await b2.newPage({ viewport: { width: 1440, height: 900 } });
  await q.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype, ask = G.getProgramParameter;
    G.getProgramParameter = function (program, what) { return what === 0x91b1 && !window.__letGo ? false : ask.call(this, program, what); };
  });
  await q.goto(BASE + '/api/projects');
  await q.evaluate(() => localStorage.setItem('gluesday.startView', 'full'));
  await q.goto(BASE);
  await real(q);
  await q.waitForTimeout(2500);
  const look = () => q.evaluate(() => ({ parts: document.querySelector('.rp-body').children.length, tabs: document.querySelectorAll('.rp-tabs [role="tab"]').length, drawn: !document.querySelector('.viewport-canvas').hasAttribute('data-blank') }));
  const early = await look();
  const took = await q.evaluate(async () => {
    const tab = [...document.querySelectorAll('.rightpanel [role="tab"]')].find((e) => /style/i.test(e.textContent)), t = performance.now();
    tab.click();
    while (!(document.querySelector('.rp-body').dataset.tab === 'style' && document.querySelector('.rp-body').innerText.length > 80)) { if (performance.now() - t > 5000) return -1; await new Promise((r) => requestAnimationFrame(r)); }
    return Math.round(performance.now() - t);
  });
  const then = await look();
  check('2.5 s after the start the closed tabs are not made yet', !early.drawn && early.parts <= 3, `${early.parts} parts, card drawn: ${early.drawn}`);
  check('a tab pressed before the first picture opens at once', took >= 0 && took < 1500 && !then.drawn, `${took} ms`);
  await q.evaluate(() => { window.__letGo = true; });
  await q.waitForFunction(() => !document.querySelector('.viewport-canvas').hasAttribute('data-blank'), null, { timeout: 90000 }).catch(() => {});
  await q.waitForTimeout(6000);
  const last = await look();
  check('the other tabs are made after the picture', last.drawn && last.tabs > 1 && last.parts === early.parts + last.tabs - 1, `${last.parts} parts, ${last.tabs} tabs`);
  await b2.close();
}
// no room left: the cards come first
await p.evaluate(([k]) => {
  localStorage.setItem(k, '{"build":"old"}'); // (one that has to grow)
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
