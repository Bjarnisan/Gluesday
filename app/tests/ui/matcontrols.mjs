#!/usr/bin/env node
/**
 * The cutting mat as somebody meets it who has never seen it: choose a thing in a photo, take a part away, keep two pieces, change their
 * order, put them on the card. Three times: with the mouse, with a finger, with the keyboard only.
 *
 *   node tests/ui/matcontrols.mjs [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--size 1024x640] [--zoom 1] [--shots <dir>]
 *
 * Run it from app/ against the Vite dev server; no AI helper is needed (the photo has a plain background, and a pretend one answers
 * clicks). --zoom 1.5 is a browser at 150 %: the window is that much smaller and everything that much larger. On the way it checks:
 *   - every button of the mat is a paper of the kit, has a name, is at least 28 px high, and shows stitches when the keyboard is on it;
 *   - the eight ways to cut can be read, and no message lies over a button or is cut off;
 *   - Escape with something selected asks first, in sight; Escape again, or "Keep cutting", leaves all as it was.
 * Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { deflateSync, crc32 } from 'node:zlib';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const SIZE = /^(\d+)x(\d+)$/.exec(String(flag('size') || '1024x640')).slice(1).map(Number);
const ZOOM = Number(flag('zoom') || 1);
const SHOTS = flag('shots') && flag('shots') !== true ? String(flag('shots')) : null;
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (name, cond, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${!cond && detail ? `\n       ${String(detail).slice(0, 700)}` : ''}`);
  if (!cond) failures++;
};
setTimeout(() => { console.log('  FAIL watchdog: the run took longer than 6 minutes'); process.exit(1); }, 6 * 60 * 1000).unref();

// two things on a plain ground; the left one has a handle (the part that is taken away)
const W = 600, H = 400;
const disc = (x, y, r) => (px, py) => (px - x) ** 2 + (py - y) ** 2 < r * r;
const body = disc(170, 220, 95), handle = disc(285, 130, 38), ball = disc(440, 230, 85);
const neck = (x, y) => x > 220 && x < 285 && Math.abs(y - (220 - (x - 200) * 1.0)) < 14;
const mug = (x, y) => body(x, y) || handle(x, y) || neck(x, y);
function png(pixel) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0, i = 0; y < H; y++) { raw[i++] = 0; for (let x = 0; x < W; x++) for (const v of pixel(x, y)) raw[i++] = v; }
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(td.length + 8);
    out.writeUInt32BE(data.length, 0); td.copy(out, 4); out.writeUInt32BE(crc32(td), td.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const photo = png((x, y) => (mug(x, y) ? [200, 60, 40] : ball(x, y) ? [40, 90, 200] : [240, 238, 230]));
const maskOf = (f) => png((x, y) => (f(x, y) ? [255, 255, 255] : [0, 0, 0])).toString('base64');
/** A click finds the whole thing; a click on the handle alone (asked when a part is to go) finds the handle. */
const segment = (q) => {
  const pos = (q.points ?? []).filter((_, i) => q.labels[i] === 1), whole = (x, y) => (pos.some((p) => mug(...p)) && mug(x, y)) || (pos.some((p) => ball(...p)) && ball(x, y));
  const part = pos.length === 1 && handle(...pos[0]);
  return { masks: part ? [maskOf(whole), maskOf(handle)] : [maskOf(whole)], scores: part ? [0.9, 0.85] : [0.9], union: false };
};

const matState = () => {
  const cv = document.querySelector('.cm-mat-canvas'), key = cv && Object.keys(cv).find((k) => k.startsWith('__reactFiber'));
  let f = key ? cv[key] : null;
  while (f && !(f.memoizedProps && f.memoizedProps.doc)) f = f.return;
  return f ? { doc: f.memoizedProps.doc, handle: f.ref?.current ?? null } : null;
};

const browser = await chromium.launch(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER });
async function start(level = 'simple') {
  const ctx = await browser.newContext({ viewport: { width: Math.round(SIZE[0] / ZOOM), height: Math.round(SIZE[1] / ZOOM) }, deviceScaleFactor: ZOOM, hasTouch: true });
  const port = new URL(BASE).port;
  if (port) await ctx.routeWebSocket(new RegExp(`:${port}`), () => {});
  const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  await ctx.route(/\/api\//, (r) => (/\/api\/projects/.test(r.request().url()) && r.request().method() === 'GET' ? r.continue() : r.abort()));
  await ctx.route(/\/api\/health/, (r) => json(r, { ok: true, device: 'cpu', gpu: null, ai: true, warmup: { segment: true, matting: true, done: true }, models: { segment: { available: true, loaded: true, warming: false, text: false }, matting: { available: false } } }));
  await ctx.route(/\/api\/segment\/prepare/, (r) => json(r, { image_id: 'pretend', width: W, height: H }));
  await ctx.route(/\/api\/segment(\?|$)/, (r) => json(r, segment(JSON.parse(r.request().postData() || '{}'))));
  await ctx.addInitScript(`window.__matState = ${matState.toString()};`);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`${BASE}/?view=full&level=${level}`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
  await page.evaluate(() => window.__store.getState().openDialog('cutting-mat'));
  const mat = page.locator('.cm-dialog');
  await mat.waitFor();
  const chooser = page.waitForEvent('filechooser');
  await mat.getByRole('button', { name: /Import photos/ }).click();
  await (await chooser).setFiles({ name: 'mug.png', mimeType: 'image/png', buffer: photo });
  await page.waitForFunction(() => !!window.__matState()?.handle, null, { timeout: 30000 });
  await sleep(1200);
  return { ctx, page, mat };
}
const at = (page, x, y) => page.evaluate(([x, y]) => { const { doc, handle } = window.__matState(), [cx, cy] = handle.workToClient(x * doc.k, y * doc.k); return { x: cx, y: cy }; }, [x, y]);
const idle = (page) => page.waitForFunction(() => !document.querySelector('.cm-chip-busy'), null, { timeout: 20000 });
/** What is selected at the middle of each part, and how many pieces are kept. */
const state = (page) => page.evaluate((pts) => { const { doc } = window.__matState(), on = ([x, y], m) => m[Math.floor(y * doc.k) * doc.W + Math.floor(x * doc.k)] >= 128; return { body: on(pts[0], doc.mask.data), handle: on(pts[1], doc.mask.data), ball: on(pts[2], doc.mask.data), kept: doc.items.map((m) => (on(pts[0], m) ? 'mug' : on(pts[2], m) ? 'ball' : '?')).join(' ') }; }, [[170, 220], [285, 130], [440, 230]]);
const layers = (page) => page.evaluate(() => window.__store.getState().project.layers.filter((l) => l.kind === 'image').map((l) => (l.crop.x + l.crop.w / 2 < 300 ? 'mug' : 'ball')).join(' '));
const shot = async (page, n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });

/** What is wrong with the look of the controls that are on screen now. */
const look = (page) =>
  page.evaluate(() => {
    const bad = [], root = document.querySelector('.cm-dialog');
    const seen = [...root.querySelectorAll('button, input, select, a')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0);
    for (const e of seen) {
      const r = e.getBoundingClientRect(), name = e.getAttribute('aria-label') || e.textContent.trim() || e.title || e.getAttribute('data-pk-title');
      if (e.tagName === 'BUTTON' && !/\bpk-/.test(e.className)) bad.push(`not of the kit: ${name || e.className}`);
      if (!name && !e.closest('label')) bad.push(`no name: ${e.className}`);
      if (e.tagName === 'BUTTON' && (r.height < 27.5 || r.width < 27.5)) bad.push(`small (${Math.round(r.width)} x ${Math.round(r.height)}): ${name}`);
    }
    for (const e of root.querySelectorAll('.cm-cutbar .pk-chip-label')) if (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().width < 18) bad.push(`cannot be read: ${e.textContent}`);
    const box = (e) => e.getBoundingClientRect(), hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
    const note = root.querySelector('.cm-note:not(.cm-note-inline) > *'), mat = box(root.querySelector('.cm-root'));
    if (note) {
      const n = box(note);
      if (n.left < mat.left || n.right > mat.right) bad.push('the message is cut off');
      for (const e of seen) if (!note.contains(e) && !e.closest('.cm-side') && hit(n, box(e))) bad.push(`the message lies over: ${e.getAttribute('aria-label') || e.textContent}`);
      if (root.querySelector('.cm-side') && hit(n, box(root.querySelector('.cm-side')))) bad.push('the message lies over the paper notes');
    }
    for (const e of root.querySelectorAll('.cm-cutbar button')) if (box(e).right > mat.right + 1 || box(e).bottom > mat.bottom + 1) bad.push(`off the mat: ${e.textContent}`);
    return bad;
  });
const good = async (page, when) => { const bad = await look(page); check(`${when}: every control is a paper of the kit, named, large enough, and nothing lies over it`, bad.length === 0, bad.join('\n       ')); };

try {
  console.log(`matcontrols at ${SIZE.join('x')}${ZOOM !== 1 ? ` and ${ZOOM * 100} %` : ''}`);
  for (const how of ['mouse', 'finger']) {
    const { ctx, page, mat } = await start();
    const go = (p) => (how === 'mouse' ? page.mouse.click(p.x, p.y) : page.touchscreen.tap(p.x, p.y));
    const press = (l) => (how === 'mouse' ? l.click() : l.tap());
    const pick = async (x, y) => { await sleep(650); await go(await at(page, x, y)); await sleep(80); await idle(page); await sleep(250); };
    await good(page, `${how}, photo on the mat`);
    await pick(170, 220);
    let s = await state(page);
    check(`${how}: a ${how === 'mouse' ? 'click' : 'tap'} chooses the thing (${JSON.stringify(s)})`, s.body && s.handle && !s.ball);
    await pick(285, 130);
    s = await state(page);
    check(`${how}: on a part of it takes that part away (${JSON.stringify(s)})`, s.body && !s.handle);
    await good(page, `${how}, with the message about it`);
    await shot(page, `${how}-1-part-away`);
    await press(mat.getByRole('button', { name: /Keep this, select another/ }));
    await pick(440, 230);
    await press(mat.getByRole('button', { name: /Keep this, select another/ }));
    await sleep(300);
    s = await state(page);
    check(`${how}: two pieces kept (${s.kept})`, s.kept === 'mug ball');
    await good(page, `${how}, two kept`);
    await shot(page, `${how}-2-two-kept`);
    // the lower one is dragged up
    const c = await page.locator('.cm-item-pick').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2 - 6, y: r.top + r.height / 2 + 6 }; }));
    if (how === 'mouse') {
      await page.mouse.move(c[1].x, c[1].y); await page.mouse.down(); await page.mouse.move(c[0].x, c[0].y, { steps: 6 }); await page.mouse.up();
    } else {
      const cdp = await ctx.newCDPSession(page), t = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
      await t('touchStart', c[1]);
      for (let i = 1; i <= 6; i++) await t('touchMove', { x: c[1].x + ((c[0].x - c[1].x) * i) / 6, y: c[1].y + ((c[0].y - c[1].y) * i) / 6 });
      await t('touchEnd');
    }
    await sleep(300);
    s = await state(page);
    check(`${how}: dragged, they have changed places (${s.kept})`, s.kept === 'ball mug');
    await press(mat.getByRole('button', { name: /^Cut out 2 pieces/ }));
    await mat.waitFor({ state: 'detached', timeout: 60000 });
    check(`${how}: both lie on the card in that order (${await layers(page)})`, (await layers(page)) === 'ball mug');
    check(`${how}: no page errors`, page.errors.length === 0, page.errors.join('\n'));
    await ctx.close();
  }

  // the keyboard only, from the photo on
  const { ctx, page, mat } = await start('all');
  const on = () => page.evaluate(() => { const e = document.activeElement; return e.getAttribute('aria-label') || e.textContent.trim(); });
  const tabTo = async (re, back = false) => { for (let i = 0; i < 90; i++) { if (re.test(await on())) return true; await page.keyboard.press(back ? 'Shift+Tab' : 'Tab'); } return false; };
  // once round the sheet: each stop can be seen to have the keyboard
  await page.evaluate(() => document.querySelector('.cm-dialog').focus());
  const unseen = [], stops = new Set();
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e), k = e.matches('.pk-range input') ? e.parentElement.querySelector('.pk-knob-ring') : e.matches('.pk-toggle input') ? e.nextElementSibling : e, q = getComputedStyle(k); return { in: !!e.closest('.cm-dialog'), name: e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label')?.textContent.trim() || e.className, ring: s.outlineStyle !== 'none' || q.outlineStyle !== 'none' || q.boxShadow !== 'none' || q.opacity === '1' && k !== e }; });
    if (stops.has(r.name) && i > 20 && stops.size > 15 && r.name === [...stops][0]) break;
    stops.add(r.name);
    if (!r.in) unseen.push(`outside the mat: ${r.name}`);
    else if (!r.ring) unseen.push(`no ring: ${r.name}`);
  }
  check(`keyboard: Tab goes round the mat (${stops.size} stops), each one marked when it is there`, unseen.length === 0 && stops.size > 15, unseen.join('\n       '));
  await page.evaluate(() => document.querySelector('.cm-dialog').focus());
  check('keyboard: Tab reaches "Find the subject"', await tabTo(/^Find the subject/));
  await page.keyboard.press('Enter');
  await sleep(400);
  let s = await state(page);
  check(`keyboard: it chooses what stands out from the plain ground (${JSON.stringify(s)})`, s.body && s.ball);
  await page.keyboard.press('n');
  await page.keyboard.press('Control+i');
  await sleep(250);
  await page.keyboard.press('n');
  await sleep(300);
  check(`keyboard: N keeps it, and a second one`, (await page.locator('.cm-item').count()) === 2);
  check('keyboard: Tab reaches a kept piece', await tabTo(/^Change piece 1/));
  await page.keyboard.press(']');
  await sleep(200);
  check(`keyboard: ] puts it on top, and says so: "${(await page.locator('.cm-items-said').innerText()).trim()}"`, /on top/.test(await page.locator('.cm-items-said').innerText()) && /^Change piece 2/.test(await on()));
  // take one away: the keyboard goes on from the other
  await page.keyboard.press('Tab');
  check(`keyboard: Tab goes from the piece to its cross (${await on()})`, /^Remove piece 2/.test(await on()));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.cm-item').length === 1, null, { timeout: 5000 }).catch(() => {});
  await sleep(100);
  check(`keyboard: after the cross the keyboard is on the piece that is left (${await on()}, ${await page.locator('.cm-item').count()} left)`, (await page.locator('.cm-item').count()) === 1 && /^Change piece 1/.test(await on()));
  await page.keyboard.press('Control+z');
  await sleep(200);
  // Escape: the question is asked where it can be seen
  const asked = () => page.evaluate(() => { const c = document.querySelector('.cm-confirm'), d = document.querySelector('.cm-dialog'); return !!c && !!d && d.checkVisibility({ opacityProperty: true }) && !d.closest('[inert]') && Number(getComputedStyle(d.closest('.pk-dialog-backdrop')).opacity) > 0.9; });
  await page.keyboard.press('Escape');
  await sleep(700);
  check(`Escape with pieces kept: "${await page.locator('.cm-confirm').innerText().catch(() => '')}" is asked in sight, the keyboard on ${await on()}`, (await asked()) && (await on()) === 'Keep cutting');
  await shot(page, 'keyboard-question');
  await page.keyboard.press('Escape');
  await sleep(500);
  check(`Escape again: no, all is as it was, the keyboard on ${await on()}`, (await page.locator('.cm-confirm').count()) === 0 && (await mat.isVisible()) && (await page.locator('.cm-item').count()) === 2 && (await on()) === 'Cancel');
  await mat.getByRole('button', { name: 'Close', exact: true }).focus();
  await page.keyboard.press('Enter');
  await sleep(700);
  check('the cross of the mat asks the same', await asked());
  await page.keyboard.press('Enter');
  await sleep(300);
  check('Enter keeps cutting', (await page.locator('.cm-confirm').count()) === 0 && (await mat.isVisible()));
  check('keyboard: Tab reaches "Cut out 2 pieces"', await tabTo(/^Cut out 2 pieces/, true));
  await page.keyboard.press('Enter');
  await mat.waitFor({ state: 'detached', timeout: 60000 });
  check('keyboard: both are on the card', (await layers(page)).split(' ').length === 2);
  check('keyboard: no page errors', page.errors.length === 0, page.errors.join('\n'));
  await ctx.close();
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
