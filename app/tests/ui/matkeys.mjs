#!/usr/bin/env node
/**
 * Pointing at a thing in the photo on the cutting mat with the keyboard alone: the arrow keys move a mark, Enter does what a click there would.
 *
 *   node tests/ui/matkeys.mjs [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--size 1280x720] [--shot <file.png>]
 *
 * Run it from app/ against the Vite dev server, with a pretend AI. From the photo on no mouse is used: an arrow key on any button brings a mark onto the photo;
 * it is moved onto a mug, Enter selects the mug; onto its handle, Enter takes only the handle away; N keeps it; onto the ball, Enter, and both are cut
 * out. Also: where the mark is, is said; zoomed in it stays in view; the brush and the eraser dab where it is; a click and Tab put it away, and the
 * mouse works as before. window.__store and the mat's canvas handle are only read. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { deflateSync, crc32 } from 'node:zlib';

const args = process.argv.slice(2);
const flag = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true; };
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const SIZE = /^(\d+)x(\d+)$/.exec(String(flag('size') || '1280x720')).slice(1).map(Number);
const SHOT = flag('shot') && flag('shot') !== true ? String(flag('shot')) : null;
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (name, cond, detail) => { console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${!cond && detail ? `\n       ${String(detail).slice(0, 500)}` : ''}`); if (!cond) failures++; };
setTimeout(() => { console.log('  FAIL watchdog: the run took longer than 4 minutes'); process.exit(1); }, 4 * 60 * 1000).unref();

const W = 600, H = 400, BODY = [170, 220], HANDLE = [285, 130], BALL = [440, 230];
const disc = (x, y, r) => (px, py) => (px - x) ** 2 + (py - y) ** 2 < r * r;
const body = disc(...BODY, 95), handle = disc(...HANDLE, 38), ball = disc(...BALL, 85), neck = (x, y) => x > 220 && x < 285 && Math.abs(y - (420 - x)) < 14;
const mug = (x, y) => body(x, y) || handle(x, y) || neck(x, y);
function png(pixel) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0, i = 0; y < H; y++) { raw[i++] = 0; for (let x = 0; x < W; x++) for (const v of pixel(x, y)) raw[i++] = v; }
  const chunk = (type, data) => { const td = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(td.length + 8); out.writeUInt32BE(data.length, 0); td.copy(out, 4); out.writeUInt32BE(crc32(td), td.length + 4); return out; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const photo = png((x, y) => (mug(x, y) ? [200, 60, 40] : ball(x, y) ? [40, 90, 200] : [240, 238, 230]));
const maskOf = (f) => png((x, y) => (f(x, y) ? [255, 255, 255] : [0, 0, 0])).toString('base64');
const segment = (q) => {
  const pos = (q.points ?? []).filter((_, i) => q.labels[i] === 1), whole = (x, y) => (pos.some((p) => mug(...p)) && mug(x, y)) || (pos.some((p) => ball(...p)) && ball(x, y)), part = pos.length === 1 && handle(...pos[0]);
  return { masks: part ? [maskOf(whole), maskOf(handle)] : [maskOf(whole)], scores: part ? [0.9, 0.85] : [0.9], union: false };
};
const matState = () => {
  const cv = document.querySelector('.cm-mat-canvas'), key = cv && Object.keys(cv).find((k) => k.startsWith('__reactFiber'));
  let f = key ? cv[key] : null;
  while (f && !(f.memoizedProps && f.memoizedProps.doc)) f = f.return;
  return f ? { doc: f.memoizedProps.doc, handle: f.ref?.current ?? null } : null;
};

const browser = await chromium.launch(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER });
try {
  const ctx = await browser.newContext({ viewport: { width: SIZE[0], height: SIZE[1] } }), port = new URL(BASE).port;
  if (port) await ctx.routeWebSocket(new RegExp(`:${port}`), () => {});
  const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  await ctx.route(/\/api\//, (r) => (/\/api\/projects/.test(r.request().url()) && r.request().method() === 'GET' ? r.continue() : r.abort()));
  await ctx.route(/\/api\/health/, (r) => json(r, { ok: true, device: 'cpu', gpu: null, ai: true, warmup: { segment: true, matting: true, done: true }, models: { segment: { available: true, loaded: true, warming: false, text: false }, matting: { available: false } } }));
  await ctx.route(/\/api\/segment\/prepare/, (r) => json(r, { image_id: 'pretend', width: W, height: H }));
  await ctx.route(/\/api\/segment(\?|$)/, (r) => json(r, segment(JSON.parse(r.request().postData() || '{}'))));
  await ctx.addInitScript(`window.__matState = ${matState.toString()};`);
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?view=full&level=simple`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
  await page.evaluate(() => window.__store.getState().openDialog('cutting-mat'));
  const mat = page.locator('.cm-dialog');
  await mat.waitFor();
  const chooser = page.waitForEvent('filechooser');
  await mat.getByRole('button', { name: /Import photos/ }).click();
  await (await chooser).setFiles({ name: 'mug.png', mimeType: 'image/png', buffer: photo });
  await page.waitForFunction(() => !!window.__matState()?.handle, null, { timeout: 30000 });
  await sleep(1200);
  console.log(`matkeys at ${SIZE.join('x')}`);

  const on = () => page.evaluate(() => document.activeElement?.className ?? '');
  const idle = () => page.waitForFunction(() => !document.querySelector('.cm-chip-busy'), null, { timeout: 20000 });
  const at = ([x, y]) => page.evaluate(([x, y]) => { const { doc } = window.__matState(); return doc.mask.data[Math.floor(y * doc.k) * doc.W + Math.floor(x * doc.k)] >= 128; }, [x, y]);
  const said = async () => { await sleep(500); return (await page.locator('.cm-mark-said').innerText()).trim(); };
  /** Where the mark is, photo px: by what is said of it. */
  const where = async () => { const m = /^(\d+) percent from the left, (\d+) percent/.exec(await said()); return m ? [(m[1] * W) / 100, (m[2] * H) / 100] : null; };
  /** With the arrow keys alone to a spot of the photo. */
  const go = async ([x, y]) => {
    for (let n = 0; n < 6; n++) {
      const p = await where(), k = await page.evaluate(() => { const { doc, handle } = window.__matState(), a = handle.workToClient(0, 0), b = handle.workToClient(100 * doc.k, 0); return (b[0] - a[0]) / 100; });
      let far = 0;
      for (const [d, less, more] of [[(x - p[0]) * k, 'ArrowLeft', 'ArrowRight'], [(y - p[1]) * k, 'ArrowUp', 'ArrowDown']]) {
        const key = d < 0 ? less : more, leaps = Math.floor(Math.abs(d) / 48), steps = Math.round((Math.abs(d) - 48 * leaps) / 8);
        for (let i = 0; i < leaps; i++) await page.keyboard.press(`Shift+${key}`);
        for (let i = 0; i < steps; i++) await page.keyboard.press(key);
        far = Math.max(far, leaps + steps);
      }
      if (far <= 1) return;
    }
  };
  const enter = async () => { await sleep(600); await page.keyboard.press('Enter'); await sleep(100); await idle(); await sleep(250); };

  check('no mark and nothing said before the keyboard is there', (await said()) === '' && /^Click to select/.test(await page.locator('.cm-hint').innerText()));
  await page.evaluate(() => document.querySelector('.cm-dialog').focus());
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  check(`with Tab the line under the photo says how to get there: "${await page.locator('.cm-hint').innerText()}"`, /^Arrow keys point at something in the photo/.test(await page.locator('.cm-hint').innerText()));
  await page.keyboard.press('ArrowRight');
  check('an arrow key on a button of the mat goes to the photo', /cm-mat-canvas/.test(await on()));
  await page.waitForFunction(() => document.querySelector('.cm-mark-said').textContent.trim(), null, { timeout: 5000 }).catch(() => {});
  const first = await said();
  check(`the mark is in the middle, and that is said: "${first}"`, first === '50 percent from the left, 50 percent from the top, not selected');
  check(`the line under the photo tells the keys: "${await page.locator('.cm-hint').innerText()}"`, /^Arrow keys move the mark/.test(await page.locator('.cm-hint').innerText()));
  await go(BODY);
  await enter();
  check('Enter on the mug selects all of it, and not the ball', (await at(BODY)) && (await at(HANDLE)) && !(await at(BALL)));
  check(`…and it is said: "${await said()}"`, /, selected$/.test(await said()));
  await go(HANDLE);
  check(`over what is selected that is said: "${await said()}"`, /, selected$/.test(await said()));
  await enter();
  check('Enter on its handle takes only that away', (await at(BODY)) && !(await at(HANDLE)));
  if (SHOT) await page.screenshot({ path: SHOT });
  await page.keyboard.press('n');
  await sleep(300);
  check('N keeps it, the mark stays where it was', (await page.locator('.cm-item').count()) === 1 && /cm-mat-canvas/.test(await on()) && (await where()) !== null);
  await go(BALL);
  await enter();
  check('Enter on the ball selects the ball', (await at(BALL)) && !(await at(BODY)));

  // the card behind is not moved by the arrows, and the tools work where the mark is
  await page.keyboard.press('e');
  await enter();
  check('with the eraser Enter rubs out where the mark is', !(await at(BALL)));
  await page.keyboard.press('b');
  await enter();
  check('with the brush it paints there', await at(BALL));
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await sleep(200);
  check('each was one undo step', await at(BALL));
  await page.keyboard.press('a');

  // zoomed in, the mark stays in the free part of the mat
  await page.evaluate(() => window.__matState().handle.zoomBy(5));
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowLeft');
  const spot = await where(), box = await page.evaluate(([x, y]) => { const { doc, handle } = window.__matState(), [cx, cy] = handle.workToClient(x * doc.k, y * doc.k), m = document.querySelector('.cm-root').getBoundingClientRect(), s = document.querySelector('.cm-side').getBoundingClientRect(), b = document.querySelector('.cm-cutbar').getBoundingClientRect(); return { cx, cy, left: m.left + 60, right: s.left, top: m.top, bottom: b.top }; }, spot);
  check('zoomed in, the mat moves along: the mark is never under a panel', box.cx > box.left - 8 && box.cx < box.right + 8 && box.cy > box.top && box.cy < box.bottom, JSON.stringify(box));
  await page.keyboard.press('f');

  // Tab goes on, and the mark is put away; a slider keeps its arrow keys; the mouse works as it did
  await page.keyboard.press('Tab');
  await sleep(200);
  check('Tab goes on to the tools, the mark is gone', !/cm-mat-canvas/.test(await on()) && (await said()) === '');
  const skill = mat.getByRole('slider', { name: 'Skill' }), was = await skill.inputValue();
  await skill.focus();
  await page.keyboard.press('ArrowRight');
  check('on a slider the arrow keys move the slider', (await skill.inputValue()) !== was && !/cm-mat-canvas/.test(await on()));
  await mat.getByRole('radio', { name: 'Scissors' }).focus();
  await page.keyboard.press('ArrowRight');
  check('in the row of ways to cut they choose one', (await mat.getByRole('radio', { name: 'Knife' }).getAttribute('aria-checked')) === 'true' && !/cm-mat-canvas/.test(await on()));
  await page.locator('.cm-tools').getByRole('button').first().click();
  const c = await page.evaluate(([x, y]) => { const { doc, handle } = window.__matState(), [cx, cy] = handle.workToClient(x * doc.k, y * doc.k); return { x: cx, y: cy }; }, [60, 60]);
  await page.mouse.click(c.x, c.y);
  await idle();
  await sleep(300);
  check('a click on the photo brings no mark', (await said()) === '' && /^Click/.test(await page.locator('.cm-hint').innerText()));
  await page.keyboard.press('Control+z');
  await sleep(200);
  const cut = mat.getByRole('button', { name: /^Cut out 2 pieces/ });
  check('both are ready to be cut out', (await cut.count()) === 1);
  await cut.focus();
  await page.keyboard.press('Enter');
  await mat.waitFor({ state: 'detached', timeout: 60000 });
  check('and lie on the card', (await page.evaluate(() => window.__store.getState().project.layers.filter((l) => l.kind === 'image').length)) === 2);
  check('no page errors', errors.length === 0, errors.join('\n'));
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
