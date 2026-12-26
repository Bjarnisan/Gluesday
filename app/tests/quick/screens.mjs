#!/usr/bin/env node
/**
 * The quick card's screens in a real browser: the way through with the mouse, all of it again with the keyboard only, and
 * small windows. Takes pictures and checks what they should show.
 *
 *   node tests/quick/screens.mjs --out <folder> [--base http://localhost:5203] [--only mouse,keys,photo,long,small]
 *
 * The program's server is played here (a list of saved cards in memory), so nothing reaches a projects folder.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const BASE = flag('base', 'http://localhost:5203'), OUT = flag('out', '.');
const ONLY = flag('only', 'mouse,keys,photo,long,small').split(',');
const SAMPLES = join(dirname(fileURLToPath(import.meta.url)), '../../public/samples');
mkdirSync(OUT, { recursive: true });
let bad = 0;
if (ONLY.some((k) => !['mouse', 'keys', 'photo', 'long', 'small'].includes(k))) throw new Error(`--only ${ONLY}: not known`);
const check = (ok, what) => { console.log(`${ok ? 'ok ' : 'BAD'} ${what}`); if (!ok) bad++; };

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
const saved = new Map();

async function open(size, query = '', opts = {}) {
  const context = await browser.newContext({ viewport: size, acceptDownloads: true, locale: 'en-GB', ...opts });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  await page.routeWebSocket(/localhost:[0-9]+/, () => {});
  await page.route(/\/api\//, (r) => {
    const url = new URL(r.request().url()), name = decodeURIComponent(url.pathname.split('/').pop());
    if (/\/projects\/[^/]+$/.test(url.pathname) && r.request().method() === 'PUT') { saved.set(name, r.request().postDataBuffer()?.length ?? 0); return r.fulfill({ json: { ok: true, name } }); }
    if (/\/projects$/.test(url.pathname)) return r.fulfill({ json: { projects: [...saved.keys()].map((n) => ({ name: n, size: 1, modified: 1 })) } });
    if (/\/health$/.test(url.pathname) && opts.server) return r.fulfill({ json: { ok: true, status: 'ok', models: {} } });
    return r.fulfill({ status: 503, json: { detail: 'no backend' } });
  });
  page.on('pageerror', (e) => check(false, `page error: ${e.message.slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) console.log('  [console]', m.text().slice(0, 300)); });
  await page.goto(`${BASE}/${query}`, { waitUntil: 'load' });
  return page;
}
const shot = async (page, name) => { await page.waitForTimeout(250); await page.screenshot({ path: join(OUT, `${name}.png`) }); };
const ready = async (page) => { await page.waitForTimeout(80); await page.waitForSelector('.q-card[data-ready]'); };
const card = (page) => page.evaluate(() => {
  const p = window.__projectIO.store.useStore.getState().project;
  return { quick: p.quick, words: p.layers.filter((l) => l.kind === 'text').map((l) => l.text).join(' ').replace(/\s+/g, ' '), layers: p.layers.length, bg: p.background.color, pasts: window.__projectIO.store.useStore.getState().past.length };
});
const box = (page, role) => page.evaluate((role) => {
  const p = window.__projectIO.store.useStore.getState().project, part = p.quick.parts.find((x) => x.role === role), E = window.__projectIO.engine;
  if (!part) return null;
  const pts = part.ids.flatMap((id) => E.outlines(id).flat()), r = document.querySelector('.q-card').getBoundingClientRect(), z = r.width / p.canvas.widthPx;
  const xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]);
  return { x: r.left + Math.min(...xs) * z, y: r.top + Math.min(...ys) * z, w: (Math.max(...xs) - Math.min(...xs)) * z, h: (Math.max(...ys) - Math.min(...ys)) * z };
}, role);
/** Nothing of the screen is cut off sideways, no button text overflows, and the card shows what the picture will be. */
const tidy = async (page, name) => {
  const r = await page.evaluate(() => {
    const out = [], W = innerWidth;
    for (const el of document.querySelectorAll('.quick button, .quick textarea, .quick h1, .quick h2, .quick label')) {
      if (el.closest('.q-parts, .q-spoken') || el.classList.contains('q-spoken')) continue;
      const b = el.getBoundingClientRect();
      if (!b.width) continue;
      if (b.left < -1 || b.right > W + 1) out.push(`${el.textContent.slice(0, 20)} runs off the side`);
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') out.push(`${el.textContent.slice(0, 20)} is cut`);
      if (el.tagName === 'BUTTON' && (b.height < 24 || b.width < 24)) out.push(`${el.textContent.slice(0, 20)} is ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    if (document.documentElement.scrollWidth > W + 1) out.push('the page scrolls sideways');
    return out;
  });
  check(!r.length, `${name}: nothing is cut off or too small${r.length ? ` (${[...new Set(r)].join('; ')})` : ''}`);
};

try {
  if (ONLY.includes('mouse')) {
    const page = await open({ width: 1440, height: 900 }, '?view=ask', { server: true });
    await page.waitForSelector('.q-start');
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    await page.waitForTimeout(1200);
    await shot(page, '0-first-start');
    await tidy(page, 'first start');
    await page.getByRole('button', { name: /Make a card quickly/ }).click();
    check(await page.evaluate(() => localStorage.getItem('gluesday.startView')) === 'quick', 'the choice is remembered');
    await page.waitForSelector('.q-tile img');
    await page.waitForTimeout(500);
    await shot(page, '1-occasion');
    await tidy(page, 'occasions');
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Birthday' }).click();
    await page.waitForSelector('.q-card img.q-cover, .q-card[data-ready]');
    console.log(`    a card is on screen after ${Date.now() - t0} ms`);
    check(await page.evaluate(() => document.activeElement?.id) === 'q-words', 'the words have the keyboard, ready to be replaced');
    await ready(page);
    console.log(`    it is the real one after ${Date.now() - t0} ms`);
    await shot(page, '2-card-is-ready');
    await tidy(page, 'card');
    await page.keyboard.type('Happy birthday Ella', { delay: 25 });
    await page.waitForTimeout(700);
    await ready(page);
    check((await card(page)).words === 'HAPPY BIRTHDAY ELLA', 'typing replaces the greeting');
    await page.setInputFiles('input[type=file]', join(SAMPLES, 'cat-tabby.jpg'));
    await page.waitForFunction(() => !!window.__projectIO.store.useStore.getState().project.quick?.photos);
    await ready(page);
    await shot(page, '3-own-photo-and-words');
    await tidy(page, 'photo');
    await page.getByRole('radio', { name: 'Daycare' }).click();
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.skill === 'daycare');
    await ready(page);
    await shot(page, '4-other-skill');
    await page.getByRole('radio', { name: 'Weekend crafter' }).click();
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.skill === 'weekend');
    await ready(page);
    await page.getByRole('button', { name: 'No photo' }).click();
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.quick.photos);
    await ready(page);
    // pick, move, pull, and the few actions
    let b = await box(page, 'hero');
    await page.mouse.click(b.x + b.w / 2, b.y + b.h * 0.7);
    await page.waitForSelector('.q-frame');
    await shot(page, '5-fix-one-thing');
    await page.mouse.move(b.x + b.w / 2, b.y + b.h * 0.7);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w / 2 + 30, b.y + b.h * 0.7 - 12, { steps: 4 });
    await page.mouse.move(b.x + b.w / 2 + 60, b.y + b.h * 0.7 - 24, { steps: 4 });
    await page.mouse.up();
    await ready(page);
    let c = await box(page, 'hero');
    check(Math.abs(c.x - b.x - 60) < 3 && Math.abs(c.y - b.y + 24) < 3, `dragging moves it (${Math.round(c.x - b.x)}, ${Math.round(c.y - b.y)})`);
    const corner = await page.locator('.q-corner.is-se').boundingBox();
    await page.mouse.move(corner.x + 9, corner.y + 9);
    await page.mouse.down();
    await page.mouse.move(corner.x - 20, corner.y - 20, { steps: 5 });
    await page.mouse.up();
    await ready(page);
    const e = await box(page, 'hero');
    check(e.w < c.w * 0.95 && Math.abs(e.x + e.w / 2 - c.x - c.w / 2) < 4, `a corner makes it smaller about its middle (${Math.round(c.w)} -> ${Math.round(e.w)} px)`);
    await page.getByRole('button', { name: 'Another shape' }).click();
    await ready(page);
    await page.getByRole('button', { name: 'Another colour' }).click();
    await ready(page);
    b = await box(page, 'words0');
    await page.mouse.click(b.x + b.w * 0.12, b.y + b.h * 0.12);
    for (let i = 0; i < 6 && !(await page.getByRole('button', { name: 'Other letters' }).count()); i++) await page.mouse.click(b.x + b.w * (0.2 + i * 0.1), b.y + b.h * 0.15);
    await page.getByRole('button', { name: 'Other letters' }).click();
    await ready(page);
    await shot(page, '5b-words-other-letters');
    // the empty card: its three colours
    const paper = await page.locator('.q-card').boundingBox();
    await page.mouse.click(paper.x + 5, paper.y + 5);
    await page.getByRole('button', { name: 'Card colour 3' }).click();
    await ready(page);
    await shot(page, '5c-card-colour');
    await tidy(page, 'actions');
    for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: 'Another one' }).click(); await page.waitForFunction((n) => window.__projectIO.store.useStore.getState().project.quick.take === n, i + 1); await ready(page); }
    await shot(page, '6-another-one');
    check(await page.locator('.q-kept button').count() === 3, 'the earlier cards are kept at the left');
    const third = (await card(page)).quick.recipe;
    await page.getByRole('button', { name: 'Earlier card 1' }).click();
    await ready(page);
    check((await card(page)).quick.recipe !== third && (await page.locator('.q-kept button').count()) === 3, 'a click brings one back, and keeps the other');
    const depth = (await card(page)).pasts;
    await page.getByRole('button', { name: 'Undo' }).click();
    await ready(page);
    check((await card(page)).pasts === depth - 1 && (await card(page)).quick.recipe === third, 'Undo takes that back');
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save picture' }).click()]);
    const file = join(OUT, 'saved-card.png');
    await d.saveAs(file);
    await page.waitForSelector('.q-saved');
    const png = readFileSync(file);
    check(d.suggestedFilename() === 'Happy birthday Ella.png' && png.readUInt32BE(16) === 1500 && png.readUInt32BE(20) === 2100, `Save picture gives ${d.suggestedFilename()}, ${png.readUInt32BE(16)} x ${png.readUInt32BE(20)}, ${Math.round(statSync(file).size / 1024)} kB`);
    check([...saved.keys()].join() === 'Happy birthday Ella', `and the card is kept among the saved ones (${[...saved.keys()]})`);
    await shot(page, '7-saved');
    await tidy(page, 'saved');
    // print: the browser's own window is stood in for
    const printed = page.evaluate(() => new Promise((r) => { const id = setInterval(() => { const f = document.querySelector('iframe[aria-hidden]'); if (f?.contentWindow && !f.contentWindow.__s) { f.contentWindow.__s = 1; f.contentWindow.print = () => { clearInterval(id); const i = f.contentDocument.images[0]; f.style.width = '190mm'; f.style.height = '277mm'; /* (as printing does: the page is as wide as the paper, here A4 without its margins; on the screen the frame is 0 wide) */ r([i.style.cssText, getComputedStyle(i).width, i.naturalWidth]); }; } }, 1); }));
    await page.getByRole('button', { name: 'Print' }).click();
    const size = await printed;
    check(size[2] === 1500 && Math.abs(parseFloat(size[1]) - 480) < 1, `Print: a picture of ${size[2]} px, ${size[1]} wide on paper (127 mm = 480 px)`);
    // the same card in the full app and back
    const before = await page.evaluate(() => JSON.stringify(window.__projectIO.store.useStore.getState().project.layers));
    await page.getByRole('button', { name: 'Keep working in full Gluesday' }).click();
    await page.waitForSelector('.menubar');
    await page.evaluate(() => window.__projectIO.engine.whenWarm());
    await page.evaluate(() => window.__projectIO.engine.whenIdle());
    await page.waitForTimeout(1500);
    await shot(page, '8-in-full-gluesday');
    check(await page.evaluate(() => JSON.stringify(window.__projectIO.store.useStore.getState().project.layers)) === before, 'the full app has the very same pieces');
    check(await page.getByText('This is your card with every tool').count() === 1, 'one note says what this is');
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.evaluate(() => { const s = window.__projectIO.store.useStore.getState(); s.updateProject((d) => { d.layers.at(-1).transform.y += 60; }, { label: 'Move' }); });
    await page.getByRole('button', { name: 'Back to the quick view' }).click();
    await page.waitForSelector('.q-card');
    await ready(page);
    await page.getByRole('button', { name: 'Another one' }).click();
    await page.getByText('Make a new card?').waitFor();
    await page.waitForTimeout(500);
    await shot(page, '9-changed-elsewhere');
    await page.getByRole('button', { name: 'Keep this one' }).click();
    await page.context().close();

    // a second visit opens where the first one ended
    const again = await open({ width: 1440, height: 900 }, '?view=quick', { locale: 'nb-NO' });
    await again.waitForSelector('.q-tile');
    await again.getByRole('button', { name: 'Birthday' }).click();
    await ready(again);
    check((await card(again)).words === 'GRATULERER MED DAGEN', `a Norwegian computer greets in Norwegian (${(await card(again)).words})`);
    await shot(again, '2n-norwegian');
    await again.getByRole('button', { name: 'English' }).click();
    await again.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.lang === 'en');
    check((await card(again)).words === 'HAPPY BIRTHDAY', 'and English is one click away');
    await again.context().close();
  }

  if (ONLY.includes('keys')) {
    console.log('--- keyboard only');
    const page = await open({ width: 1280, height: 800 }, '?view=ask');
    await page.waitForSelector('.q-start');
    const now = () => page.evaluate(() => { const a = document.activeElement; return (a?.getAttribute('aria-label') || a?.textContent || a?.tagName || '').slice(0, 60); });
    const press = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(k); };
    /** Tab until the thing with this name has the focus. */
    const tabTo = async (name, back = false) => { for (let i = 0; i < 25; i++) { if ((await now()).startsWith(name)) return i; await press(back ? 'Shift+Tab' : 'Tab'); } check(false, `Tab reaches ${name} (stopped at ${await now()})`); return -1; };
    await tabTo('Make a card quickly');
    await press('Enter');
    await page.waitForSelector('.q-tile');
    await page.locator('.q-tile').first().focus();
    await press('ArrowRight');
    const under = await page.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); const mid = (b) => b.left + b.width / 2; return [...document.querySelectorAll('.q-tile')].filter((t) => t.getBoundingClientRect().top > a.bottom - 6).sort((s, t) => Math.abs(mid(s.getBoundingClientRect()) - mid(a)) - Math.abs(mid(t.getBoundingClientRect()) - mid(a)))[0]?.textContent; });
    await press('ArrowDown');
    check(!!under && await now() === under, `arrow keys walk over the tiles as they lie (${await now()})`);
    await page.getByRole('button', { name: 'Get well' }).focus();
    await shot(page, 'k1-tiles');
    await press('Enter');
    await ready(page);
    check(await page.evaluate(() => document.activeElement?.id) === 'q-words', 'Enter makes the card and goes to the words');
    await page.keyboard.type('Get well soon Bo');
    await page.waitForTimeout(700);
    await ready(page);
    await tabTo('Weekend crafter');
    await press('ArrowRight');
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.skill === 'master');
    await ready(page);
    check((await now()).startsWith('Master'), 'arrow keys choose who made it');
    // pieces
    await tabTo('Card', true);
    await press('ArrowRight');
    const first = await now();
    await press('Enter');
    await page.waitForSelector('.q-frame');
    await shot(page, 'k2-piece-picked');
    const role = await page.evaluate(() => window.__projectIO.store.useStore.getState().project.quick.parts[0]?.role && document.querySelector('.q-part[aria-pressed=true]') && 'hero');
    const b0 = await box(page, role);
    await press('ArrowRight', 3);
    await press('Shift+ArrowUp');
    await ready(page);
    const b1 = await box(page, role), px = (await page.locator('.q-card').boundingBox()).width / 127;
    check(Math.abs((b1.x - b0.x) / px - 3) < 0.4 && Math.abs((b0.y - b1.y) / px - 5) < 0.4, `arrow keys move "${first}" 3 mm right and 5 mm up (${((b1.x - b0.x) / px).toFixed(1)}, ${((b0.y - b1.y) / px).toFixed(1)})`);
    await press('-', 2);
    await ready(page);
    check((await box(page, role)).w < b1.w * 0.9, 'minus makes it smaller');
    await press('Tab');
    check(await now() === 'Another shape', `Tab goes from the thing to its actions (${await now()})`);
    await tabTo('Another shape');
    await press('Enter');
    await ready(page);
    check((await now()) === 'Another shape', 'the focus stays on the action');
    await tabTo('Take off');
    await press('Enter');
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.quick.parts.some((p) => p.role === 'hero'));
    check(await now() === 'Card', `after Take off the keyboard is back on the card (${await now()})`);
    await press('Control+z');
    await ready(page);
    check((await card(page)).quick.parts.some((p) => p.role === 'hero'), 'Ctrl+Z puts it back');
    await tabTo('Another one');
    await press('Enter');
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.take === 1);
    await ready(page);
    await tabTo('Save picture');
    const [d] = await Promise.all([page.waitForEvent('download'), press('Enter')]);
    await page.waitForSelector('.q-saved');
    check(await now() === 'Your card is saved', `${d.suggestedFilename()} is saved, and the keyboard is on "${await now()}"`);
    // names and roles
    const names = await page.evaluate(() => [...document.querySelectorAll('.quick button, .quick input:not([hidden]), .quick textarea')].filter((b) => !(b.getAttribute('aria-label') || b.textContent.trim() || b.labels?.length)).length);
    check(names === 0, 'everything that can be used has a spoken name');
    await page.context().close();
  }

  if (ONLY.includes('photo')) {
    console.log('--- photos');
    const page = await open({ width: 1280, height: 800 }, '?view=quick');
    await page.waitForSelector('.q-tile');
    // a pear on a plain wall, with the shade a real wall has
    const pear = Buffer.from((await page.evaluate(async () => {
      const c = new OffscreenCanvas(900, 1200), g = c.getContext('2d');
      const wall = g.createLinearGradient(0, 0, 900, 1200); wall.addColorStop(0, '#e9e6df'); wall.addColorStop(1, '#e2dfd7'); g.fillStyle = wall; g.fillRect(0, 0, 900, 1200);
      g.fillStyle = '#7d9a2c'; g.beginPath(); g.ellipse(450, 760, 250, 280, 0, 0, 7); g.ellipse(450, 480, 140, 200, 0, 0, 7); g.fill();
      g.fillStyle = '#5a3a1c'; g.fillRect(435, 210, 28, 110);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      return btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
    })), 'base64');
    /** Drops a file on the middle of the window, as a hand does. */
    const drop = (name, type, data) => page.evaluate(({ name, type, data }) => {
      const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], name, { type }));
      const el = document.querySelector('.quick');
      for (const k of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, { name, type, data: data.toString('base64') });
    await drop('pear.png', 'image/png', pear);
    await page.getByText('Your photo is ready').waitFor();
    check(!(await page.evaluate(() => window.__projectIO.store.useStore.getState().ui.dialog)), 'a photo dropped on the first page waits there; no other window opens');
    await page.getByRole('button', { name: 'Thank you' }).click();
    await ready(page);
    let p = (await card(page)).quick.photos?.[0];
    check(!!p?.mask, 'a thing on a plain wall is cut out');
    await shot(page, 'p1-cut-out');
    let b = await box(page, 'photo');
    await page.mouse.click(b.x + b.w / 2, b.y + b.h * 0.6);
    await page.getByRole('button', { name: 'Whole photo' }).click();
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.photos[0].whole);
    await ready(page);
    await shot(page, 'p2-whole-photo');
    b = await box(page, 'photo');
    await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w / 2 + 25, b.y + b.h / 2 + 5, { steps: 5 });
    await page.mouse.up();
    await ready(page);
    const c = await box(page, 'photo');
    check(Math.abs(c.x - b.x - 25) < 2 && Math.abs(c.w - b.w) < 2, 'the photo moves with the paper it lies on');
    await page.getByRole('button', { name: 'Cut out', exact: true }).click();
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.quick.photos[0].whole);
    await ready(page);
    await drop('letter.txt', 'text/plain', Buffer.from('hello'));
    await page.getByText('That file is not a picture').waitFor();
    check(!!(await card(page)).quick.photos, 'a file that is not a picture changes nothing, and is said so');
    // the photo is taken off the card: the occasion's own shape comes back
    await page.getByRole('button', { name: 'No photo' }).click();
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.quick.photos);
    // no words at all
    await page.locator('#q-words').fill('');
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.layers.some((l) => l.kind === 'text'));
    await ready(page);
    await shot(page, 'p3-no-words');
    // quick typing while cards are being made: the last words win, and no letter is lost
    await page.locator('#q-words').focus();
    for (const part of ['Tusen', ' takk', ' for', ' hjelpen,', ' kjære', ' Bjørg']) { await page.keyboard.type(part, { delay: 30 }); await page.waitForTimeout(650); }
    await page.waitForTimeout(700);
    await ready(page);
    check((await card(page)).words === 'TUSEN TAKK FOR HJELPEN, KJÆRE BJØRG' && (await page.locator('#q-words').inputValue()) === 'Tusen takk for hjelpen, kjære Bjørg', `typing goes on while the card is made (${(await card(page)).words})`);
    await shot(page, 'p4-long-words');
    // two photos in one drop, while another occasion is being chosen: the card gets them
    await page.getByRole('button', { name: 'Other occasion' }).click();
    await page.waitForSelector('.q-tile');
    await page.evaluate((data) => {
      const dt = new DataTransfer(); for (const name of ['one.png', 'two.png']) dt.items.add(new File([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], name, { type: 'image/png' }));
      for (const k of ['dragover', 'drop']) document.querySelector('.quick').dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, pear.toString('base64'));
    await page.getByText('Your photos are ready').waitFor();
    await page.getByRole('button', { name: 'Wedding' }).click();
    await ready(page);
    let two = (await card(page)).quick;
    check(two.theme === 'wedding' && two.photos?.length === 2 && two.parts.filter((x) => x.role.startsWith('photo')).length === 2, 'two photos dropped while an occasion is chosen are both on the card');
    check(await page.evaluate(() => [...document.querySelectorAll('.q-kept img')].every((i) => i.naturalWidth > 20)), 'the card from before is kept, with its picture');
    const other = await box(page, 'photo1');
    await page.mouse.click(other.x + other.w / 2, other.y + other.h * 0.6);
    const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Another photo' }).click()]);
    await pick.setFiles(join(SAMPLES, 'cat-tabby.jpg'));
    await page.waitForFunction((old) => window.__projectIO.store.useStore.getState().project.quick.photos[1].asset !== old, two.photos[1].asset);
    await ready(page);
    const now = (await card(page)).quick;
    check(now.photos.length === 2 && now.photos[0].asset === two.photos[0].asset, 'Another photo takes the place of the one that was picked');
    await shot(page, 'p5-two-photos');
    await page.context().close();
  }

  if (ONLY.includes('long')) {
    console.log('--- long words, small photo, 17 May');
    const page = await open({ width: 1280, height: 800 }, '?view=quick');
    await page.waitForSelector('.q-tile');
    check((await page.locator('.q-tile').count()) === 11, 'eleven occasions');
    await page.getByRole('button', { name: '17 May' }).click();
    await ready(page);
    await shot(page, 'l1-may-17');
    const flag = await page.evaluate(() => window.__projectIO.store.useStore.getState().project.quick.parts.find((p) => p.shape === 'flag')?.role);
    const f = await box(page, flag);
    await page.mouse.click(f.x + f.w * 0.6, f.y + f.h * 0.4);
    await page.getByRole('button', { name: 'Another shape' }).waitFor();
    check((await page.getByRole('button', { name: 'Another colour' }).count()) === 0, 'a flag has no other colours');
    await page.keyboard.press('Escape');
    const said = 'Kjære bestemor! Tusen takk for de fine vottene du strikket til meg. De er varme og passer akkurat, og jeg bruker dem hver dag på vei til skolen. Vi gleder oss til å se deg i påsken. Klem fra Bjørg og Åse';
    await page.locator('#q-words').fill(said);
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.parts.some((p) => p.role === 'note'));
    await ready(page);
    check(await page.getByText('the rest is printed on a note').isVisible(), 'long words: the hint says what happens to them');
    const n = await box(page, 'note');
    await page.mouse.click(n.x + n.w / 2, n.y + n.h / 2);
    await page.getByRole('button', { name: 'Write' }).waitFor();
    await tidy(page, 'note');
    await shot(page, 'l2-printed-note');
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.quick.parts.some((p) => p.role === 'note'));
    check((await page.locator('#q-words').inputValue()) === 'Kjære bestemor!', 'the note taken off: the first line stays');
    await page.getByRole('button', { name: 'Undo' }).click();
    await ready(page);
    check((await page.locator('#q-words').inputValue()) === said && !!(await box(page, 'note')), 'Undo brings the note back');
    await page.getByRole('button', { name: 'Save picture' }).click();
    await page.getByText('Your card is saved').waitFor();
    check(true, 'a card with a note is saved');
    await page.getByRole('button', { name: 'Back to the card' }).click();
    // a tiny photo
    const tiny = await page.evaluate(async () => {
      const bmp = await createImageBitmap(await (await fetch('/samples/cat-tabby.jpg')).blob());
      const c = new OffscreenCanvas(150, Math.round((150 * bmp.height) / bmp.width));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
      return btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
    });
    await page.locator('input[type=file]').setInputFiles({ name: 'tiny-cat.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(tiny, 'base64') });
    await page.getByText('On paper it will look').waitFor();
    await ready(page);
    await tidy(page, 'small photo');
    const fits = () => page.evaluate(() => { const s = document.querySelector('.q-sheet'), b = document.querySelector('.q-makers').getBoundingClientRect(), r = s.getBoundingClientRect(); return { over: s.scrollHeight - s.clientHeight, below: Math.round(b.bottom - r.bottom), names: [...document.querySelectorAll('.q-makers span')].every((e) => e.getBoundingClientRect().bottom <= r.bottom) }; });
    let f1 = await fits();
    check(f1.over <= 0 && f1.names, `long words, a small photo and its line: the whole sheet fits, with all five names (${JSON.stringify(f1)})`);
    await shot(page, 'l3-small-photo');
    const p = await box(page, 'photo');
    await page.mouse.click(p.x + p.w / 2, p.y + p.h / 2);
    for (let i = 0; i < 60 && (await page.getByText('On paper it will look').count()); i++) await page.keyboard.press('Minus');
    check((await page.getByText('On paper it will look').count()) === 0, 'made smaller on the card, the warning goes away');
    // two more in one go: three photos
    await page.locator('input[type=file]').setInputFiles([join(SAMPLES, 'dog-corgi.jpg'), join(SAMPLES, 'cat-tabby.jpg')]);
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.photos?.length === 3);
    await ready(page);
    f1 = await fits();
    check(f1.over <= 0 && f1.names, `the same with three photos (${JSON.stringify(f1)})`);
    check((await page.getByRole('button', { name: 'One more' }).count()) === 0, 'three photos: no room for more, and none is offered');
    await tidy(page, 'three photos');
    await shot(page, 'l4-three-photos');
    const second = await box(page, 'photo1');
    await page.mouse.click(second.x + second.w / 2, second.y + second.h / 2);
    await page.getByRole('button', { name: 'Take off' }).click();
    await page.waitForFunction(() => window.__projectIO.store.useStore.getState().project.quick.photos.length === 2);
    await ready(page);
    check((await card(page)).quick.parts.filter((x) => x.role.startsWith('photo')).length === 2, 'one photo taken off: the other two get the room');
    await page.locator('#q-words').fill('Happy birthday Ella');
    await page.waitForFunction(() => !window.__projectIO.store.useStore.getState().project.quick.parts.some((x) => x.role === 'note'));
    await ready(page);
    await shot(page, 'l5-two-photos');
    await page.context().close();
  }

  if (ONLY.includes('small')) {
    console.log('--- small windows');
    for (const [name, width, height, touch] of [['s1-laptop', 1280, 640, false], ['s2-tablet', 900, 1100, true], ['s3-half-screen', 720, 860, false], ['s4-phone', 390, 780, true]]) {
      const page = await open({ width, height }, '?view=quick', touch ? { hasTouch: true, isMobile: name === 's4-phone' } : {});
      await page.waitForSelector('.q-tile');
      await page.waitForTimeout(700);
      await shot(page, `${name}-occasions`);
      await tidy(page, `${name} occasions`);
      const last = await page.evaluate(() => { const t = [...document.querySelectorAll('.q-tile')].map((e) => e.getBoundingClientRect()), y = Math.max(...t.map((r) => r.top)), row = t.filter((r) => r.top === y), all = document.querySelector('.q-tiles').getBoundingClientRect(); return { n: row.length, off: Math.round((row[0].left + row.at(-1).right) / 2 - (all.left + all.right) / 2) }; });
      check(last.n > 1 && Math.abs(last.off) < 3, `${name}: no occasion stands alone in the last row, and the row is in the middle (${last.n} tiles, ${last.off} px off)`);
      await page.getByRole('button', { name: 'Thank you' }).click();
      await ready(page);
      await shot(page, `${name}-card`);
      await tidy(page, `${name} card`);
      const v = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), c = r('.q-card'), o = r('.q-out .pk-btn'); return { card: [c.width, c.height], inView: c.top >= 0 && c.bottom <= innerHeight, save: o.top >= 0 && o.bottom <= innerHeight }; });
      check(v.save, `${name}: Save picture is in view without scrolling`);
      check(v.inView && v.card[1] > 260, `${name}: the whole card is in view (${v.card.map(Math.round).join(' x ')})`);
      const b = await box(page, 'hero');
      if (touch) await page.touchscreen.tap(b.x + b.w / 2, b.y + b.h / 2); else await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
      await page.waitForSelector('.q-actions');
      await shot(page, `${name}-piece`);
      await tidy(page, `${name} piece`);
      const act = await page.evaluate(() => { const o = document.querySelector('.q-out').getBoundingClientRect(); return [...document.querySelectorAll('.q-actions .pk-btn')].every((b) => { const r = b.getBoundingClientRect(); return r.bottom <= innerHeight && (r.bottom <= o.top || r.right <= o.left); }); });
      check(act, `${name}: the actions for a thing are in view`);
      await page.context().close();
    }
  }
} finally {
  await browser.close();
}
console.log(bad ? `${bad} problems` : 'all good');
process.exitCode = bad ? 1 : 0;
