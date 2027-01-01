#!/usr/bin/env node
/**
 * The order of the pieces kept from one photo, changed before they go on the card, with real mouse, finger and key input.
 *
 *   node tests/ui/matorder.mjs [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--size 1400x850] [--shots <dir>]
 *
 * Run it from app/ against the Vite dev server. The photo has three round things that overlap; each selection is put on the mat
 * with the mat's own functions (no AI helper), so what is under test is the list:
 *   - one kept piece has nothing to reorder: no "On top" words, no grab hand, ] leaves it;
 *   - two or more: the list says which end is on top; the piece kept last is at the top;
 *   - dragging with the mouse and with a finger (touch events) moves a piece; a drag is not a click; Escape puts it back and
 *     leaves the mat open; letting go far away changes nothing; Ctrl+Z undoes a move;
 *   - Alt+Up / Alt+Down and ] / [ move the focused piece, the focus goes with it, and it is said to screen readers;
 *   - a plain click still selects the piece to change; remove, and keeping another after a move, behave;
 *   - the pieces on the card lie in the listed order, one undo takes them all away; closing the mat leaves the card alone;
 *   - Escape, the cross and a click beside the mat ask before kept pieces are thrown away, and the mat stays in sight meanwhile.
 * window.__store and the mat's document are used to put selections in and to read. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { deflateSync, crc32 } from 'node:zlib';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const SIZE = /^(\d+)x(\d+)$/.exec(String(flag('size') || '1400x850'));
const SHOTS = flag('shots') && flag('shots') !== true ? String(flag('shots')) : null;
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const narrow = Number(SIZE[1]) < 700;

let failures = 0;
const check = (name, cond, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${!cond && detail ? `\n       ${String(detail).slice(0, 500)}` : ''}`);
  if (!cond) failures++;
  return !!cond;
};
setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 4 minutes');
  process.exit(1);
}, 4 * 60 * 1000).unref();

// three discs that overlap, so that the order shows on the card
const W = 600, H = 400;
const THINGS = [
  { x: 220, y: 210, r: 100, c: [200, 60, 40] },
  { x: 320, y: 170, r: 90, c: [40, 90, 200] },
  { x: 390, y: 240, r: 95, c: [220, 190, 40] },
];
function png(pixel) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0, i = 0; y < H; y++) {
    raw[i++] = 0;
    for (let x = 0; x < W; x++) for (const v of pixel(x, y)) raw[i++] = v;
  }
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(td.length + 8);
    out.writeUInt32BE(data.length, 0);
    td.copy(out, 4);
    out.writeUInt32BE(crc32(td), td.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const photo = png((x, y) => [...THINGS].reverse().find((d) => (x - d.x) ** 2 + (y - d.y) ** 2 < d.r ** 2)?.c ?? [240, 238, 230]);

const matDoc = () => {
  const root = document.querySelector('.cm-root');
  const key = root && Object.keys(root).find((k) => k.startsWith('__reactFiber'));
  let f = key ? root[key] : null;
  // the document is the first piece of state of the mat that has a mask and items
  while (f) {
    for (let s = f.memoizedState; s; s = s.next) if (s.memoizedState?.mask && Array.isArray(s.memoizedState.items)) return s.memoizedState;
    f = f.return;
  }
  return null;
};

const browser = await chromium.launch(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER });
try {
  const ctx = await browser.newContext({ viewport: { width: Number(SIZE[1]), height: Number(SIZE[2]) }, hasTouch: true });
  const port = new URL(BASE).port;
  if (port) await ctx.routeWebSocket(new RegExp(`:${port}`), () => {});
  await ctx.route(/\/api\//, (r) => (/\/api\/projects/.test(r.request().url()) && r.request().method() === 'GET' ? r.continue() : r.abort()));
  await ctx.addInitScript(`window.__matDoc = ${matDoc.toString()};`);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?view=full`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
  console.log(`matorder at ${SIZE[1]}x${SIZE[2]}`);

  const mat = page.locator('.pk-dialog.cm-dialog');
  const openMat = async () => {
    await page.evaluate(() => window.__store.getState().openDialog('cutting-mat'));
    await mat.waitFor();
    const chooser = page.waitForEvent('filechooser');
    const imp = mat.getByRole('button', { name: /Import photos/ });
    if (await imp.count()) {
      await imp.click();
      await (await chooser).setFiles({ name: 'three.png', mimeType: 'image/png', buffer: photo });
    }
    await mat.locator('.cm-cutbar').waitFor();
    await page.waitForFunction(() => !!window.__matDoc(), null, { timeout: 20000 });
    await sleep(800);
  };
  const select = (k) =>
    page.evaluate((d) => {
      const doc = window.__matDoc();
      const m = new Uint8Array(doc.W * doc.H);
      for (let y = 0; y < doc.H; y++) for (let x = 0; x < doc.W; x++) if ((x / doc.k - d.x) ** 2 + (y / doc.k - d.y) ** 2 < d.r ** 2) m[y * doc.W + x] = 255;
      doc.applySelection(m, 'replace', 'test');
    }, THINGS[k]);
  const keep = async (k) => {
    await select(k);
    await sleep(100);
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('n');
    await sleep(250);
  };
  /** Which thing each kept item is, underneath first. */
  const order = () =>
    page.evaluate((things) => {
      const doc = window.__matDoc();
      return doc.items.map((m) => {
        let n = 0, sx = 0;
        for (let i = 0; i < m.length; i++) if (m[i]) (n++, (sx += i % doc.W));
        const cx = sx / n / doc.k;
        return things.findIndex((t) => Math.abs(t.x - cx) < 20);
      }).join('');
    }, THINGS);
  /** The list from top to bottom, as the numbers on the pieces. */
  const listed = () => page.$$eval('.cm-items .cm-item-n', (e) => e.map((x) => x.textContent).join(''));
  const centre = (at) =>
    page.locator('.cm-items .cm-item-pick').nth(at).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}-${SIZE[1]}.png` });
  // (a card on screen: the first start can still be preparing its shaders)
  const drawn = async () => {
    if (!SHOTS) return;
    await page.waitForFunction(() => !document.querySelector('.vp-warm, .vp-cutting'), null, { timeout: 90000 }).catch(() => {});
    await sleep(2000);
  };
  const said = () => page.locator('.cm-items-said').innerText();
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  const selected = () => page.evaluate(() => window.__matDoc().mask.data.some((v) => v > 0));

  await openMat();

  // one piece: nothing to reorder
  await keep(0);
  check('one piece: no "On top", nothing to drag', !/On top/.test(await page.locator('.cm-items-head').innerText()) && (await page.locator('.cm-items.can-order').count()) === 0);
  await page.locator('.cm-items .cm-item-pick').focus();
  await page.keyboard.press(']');
  await page.keyboard.press('Alt+ArrowUp');
  check('one piece: ] and Alt+Up leave it', (await order()) === '0' && (await said()).trim() === '');

  await keep(1);
  await keep(2);
  check(`defaults: the order is the order they were kept in (${await order()})`, (await order()) === '012');
  check(`the last one kept is at the top of the list (${await listed()})`, (await listed()) === '321');
  const head = await page.locator('.cm-items-head').innerText();
  check(`the top end is named: "${head}"`, head === '▲ On top · drag to reorder');
  const seen = await page.evaluate(() => {
    const b = document.querySelector('.cm-items .cm-item-pick').getBoundingClientRect();
    return !!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('.cm-item-pick');
  });
  check('the list can be reached (nothing lies over it)', seen);
  await shot('order-1-kept');
  if (!seen && narrow) throw new Error('the list is covered at this width');

  // mouse: the bottom one (yellow is on top; red underneath) goes to the top
  let from = await centre(2), to = await centre(0);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  check('while dragging, a drop line shows where it lands', (await page.locator('.cm-item.drop-before').count()) === 1);
  await shot('order-2-dragging');
  await page.mouse.up();
  await sleep(200);
  check(`mouse drag to the top: underneath-first order is now ${await order()}`, (await order()) === '120');
  check('a drag is not a click: nothing got selected', !(await selected()));
  check(`it is said: "${await said()}"`, /Moved up\. It is now piece 3 of 3, on top\./.test(await said()));
  await shot('order-3-moved');
  await page.keyboard.press('Control+z');
  await sleep(200);
  check(`Ctrl+Z puts it back (${await order()})`, (await order()) === '012');

  // Escape while dragging; let go far away
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await sleep(300);
  check('Escape while dragging: nothing moves, the mat stays open, nothing selected', (await order()) === '012' && (await mat.isVisible()) && !(await selected()) && (await page.locator('.cm-confirm').count()) === 0);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(Number(SIZE[1]) - 5, from.y, { steps: 6 });
  await page.mouse.up();
  await sleep(200);
  check('let go far away: nothing moves', (await order()) === '012' && !(await selected()));

  // finger
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  from = await centre(0);
  to = await centre(2);
  await touch('touchStart', from);
  for (let i = 1; i <= 8; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
  await touch('touchEnd');
  await sleep(300);
  check(`finger drag from the top to underneath (${await order()})`, (await order()) === '201' && !(await selected()));
  await page.keyboard.press('Control+z');
  await sleep(200);

  // keys
  await page.locator('.cm-items .cm-item-pick').nth(2).focus(); // piece 1, underneath
  await page.keyboard.press('Alt+ArrowUp');
  await sleep(150);
  check(`Alt+Up moves it one up, the focus goes with it (${await order()}, ${await focused()})`, (await order()) === '102' && (await focused()) === 'Change piece 2');
  await page.keyboard.press(']');
  await sleep(150);
  check(`] moves it up again (${await order()})`, (await order()) === '120' && (await focused()) === 'Change piece 3');
  await page.keyboard.press('Alt+ArrowUp');
  await sleep(150);
  check(`at the top it says so: "${await said()}"`, (await order()) === '120' && /already on top/.test(await said()));
  await page.keyboard.press('[');
  await page.keyboard.press('Alt+ArrowDown');
  await sleep(150);
  check(`[ and Alt+Down take it back down (${await order()})`, (await order()) === '012' && (await focused()) === 'Change piece 1');
  const describe = await page.evaluate(() => document.getElementById(document.activeElement.getAttribute('aria-describedby'))?.textContent);
  check(`the piece tells its place: "${describe}"`, /1 of 3, underneath/.test(describe ?? ''));

  // a selection besides the kept ones lies above them
  await select(1);
  await sleep(200);
  check('with a selection the top end says it goes above', /below the selection/.test(await page.locator('.cm-items-head').innerText()));
  await page.evaluate(() => window.__matDoc().undo());
  await sleep(200);

  // click still changes a piece; remove; keep another after a move
  await page.locator('.cm-items .cm-item-pick').nth(1).click();
  await sleep(200);
  check('a plain click selects the piece to change', (await selected()) && (await order()) === '02');
  check(`the list says where it will be again ("${await page.locator('.cm-items-head').innerText()}"), the others keep their numbers (${await listed()})`, /the selection is piece 2/.test(await page.locator('.cm-items-head').innerText()) && (await listed()) === '31');
  await page.keyboard.press('n');
  await sleep(200);
  check(`changed and kept, it is where it was (${await order()})`, (await order()) === '012' && (await listed()) === '321');
  await page.keyboard.press('Control+z');
  await sleep(200);
  await page.keyboard.press('Control+z');
  await sleep(200);
  await page.locator('.cm-items .cm-item-pick').nth(2).focus();
  await page.keyboard.press('Alt+ArrowUp');
  await page.locator('.cm-dialog [aria-label="Remove piece 3"]').click();
  await sleep(200);
  check(`remove after a move (${await order()}, list ${await listed()})`, (await order()) === '10' && (await listed()) === '21');
  await keep(2);
  check(`keeping another after a move puts it on top (${await order()})`, (await order()) === '102' && (await listed()) === '321');

  // onto the card
  const layers = () =>
    page.evaluate((things) => window.__store.getState().project.layers.filter((l) => l.kind === 'image').map((l) => {
      const cx = l.crop.x + l.crop.w / 2, cy = l.crop.y + l.crop.h / 2;
      return things.reduce((b, t, i) => (Math.hypot(t.x - cx, t.y - cy) < Math.hypot(things[b].x - cx, things[b].y - cy) ? i : b), 0);
    }).join(''), THINGS);
  await mat.getByRole('button', { name: /^Cut / }).click();
  await mat.waitFor({ state: 'detached', timeout: 60000 });
  check(`on the card they lie as listed (${await layers()})`, (await layers()) === '102');
  await page.evaluate(() => window.__store.getState().select([]));
  await drawn();
  await shot('order-4-card');
  await page.evaluate(() => window.__store.getState().undo());
  await sleep(300);
  check('ONE undo takes all three away', (await layers()) === '');

  // cancel after a move: the card is left alone
  await openMat();
  await keep(0);
  await keep(1);
  await page.locator('.cm-items .cm-item-pick').first().focus();
  await page.keyboard.press('Alt+ArrowDown');
  // (the sheet used to leave with the question on it)
  const asks = page.locator('.cm-confirm');
  for (const [how, close] of [
    ['Escape', () => page.keyboard.press('Escape')],
    ['the cross', () => mat.locator('.pk-dialog-close').click()],
    ['a click beside it', () => page.mouse.click(3, Number(SIZE[2]) / 2)],
  ]) {
    await page.evaluate(() => document.activeElement?.blur());
    await close();
    await sleep(900);
    const stays = await page.evaluate(() => {
      const q = document.querySelector('.cm-dialog .cm-confirm button'), r = q?.getBoundingClientRect();
      return !!r && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.cm-confirm');
    });
    check(`${how} with pieces kept: the mat stays and asks`, stays);
    if (!stays) break;
    await page.keyboard.press('Escape');
    await sleep(500);
    check('  and Escape means: keep cutting', !(await asks.count()) && (await mat.count()) === 1 && (await listed()) === '21');
  }
  await mat.getByRole('button', { name: /^Cancel$/ }).click({ timeout: 5000 });
  await page.locator('.cm-confirm').getByRole('button', { name: /Discard/ }).click();
  await mat.waitFor({ state: 'detached' });
  check('Cancel after a move: nothing on the card', (await layers()) === '');

  // not touched: as before this list could be reordered
  await openMat();
  for (const k of [0, 1, 2]) await keep(k);
  await mat.getByRole('button', { name: /^Cut / }).click();
  await mat.waitFor({ state: 'detached', timeout: 60000 });
  check(`not reordered: the card has them in the order kept (${await layers()})`, (await layers()) === '012');
  await page.evaluate(() => window.__store.getState().select([]));
  await drawn();
  await shot('order-0-card-not-reordered');
  check('no page errors', errors.length === 0, errors.join('\n'));
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
