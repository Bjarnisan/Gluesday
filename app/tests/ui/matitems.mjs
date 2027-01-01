#!/usr/bin/env node
/**
 * Several items from one photo ("Keep this, select another"), with real clicks and keys and a pretend AI.
 *
 *   node tests/ui/matitems.mjs [--headed] [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--size 1280x720] [--shot <file.png>]
 *
 * Run it from app/ against the Vite dev server (it saves and reopens the card through window.__projectIO, which only the dev
 * server has). The photo has three round things; a click "finds" the one under it. It checks:
 *   - one selection is still one click and the Cut button ("Cut it out & place on card"), no Keep step in the way;
 *   - Keep (button) and N (key) keep a selection as a piece and start the next one empty; the strip shows the pieces, numbered;
 *   - the Cut button counts them ("Cut out 3 pieces");
 *   - "Change" (another picture) asks before the kept pieces are thrown away; with more than three kept, all of them are in view;
 *   - a piece in the strip can be selected again (keyboard: Tab to it, Enter) and removed (x), each one undo step (Ctrl+Z);
 *   - cutting out makes three image pieces, each with its own mask, sharing ONE stored photo, in the places they have to each
 *     other in the photo, all selected; ONE undo takes all three away, redo brings them back;
 *   - saving and opening keeps the three pieces and the one photo;
 *   - the Keep button, the Cut button and the strip are on screen (not cut off) at this window size.
 * window.__store, window.__projectIO and the mat's canvas handle are only READ (plus save/open). Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { deflateSync, crc32 } from 'node:zlib';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const SIZE = /^(\d+)x(\d+)$/.exec(String(flag('size') || '1280x720'));
const SHOT = flag('shot') && flag('shot') !== true ? String(flag('shot')) : null;
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (name, cond, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${!cond && detail ? `\n       ${String(detail).slice(0, 500)}` : ''}`);
  if (!cond) failures++;
  return !!cond;
};
const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 5 minutes');
  process.exit(1);
}, 5 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ the photo and the pretend AI
const W = 600, H = 400;
const THINGS = [
  { x: 120, y: 200, r: 70 }, // left
  { x: 300, y: 150, r: 50 }, // middle, higher
  { x: 470, y: 260, r: 60 }, // right, lower
];
const inDisc = (d, x, y) => (x - d.x) ** 2 + (y - d.y) ** 2 < d.r ** 2;
function png(pixel) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0, i = 0; y < H; y++) {
    raw[i++] = 0;
    for (let x = 0; x < W; x++) {
      const [r, g, b] = pixel(x, y);
      raw[i++] = r;
      raw[i++] = g;
      raw[i++] = b;
    }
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
const COLOURS = [[200, 60, 40], [40, 90, 200], [220, 190, 40]];
const photo = png((x, y) => {
  const k = THINGS.findIndex((d) => inDisc(d, x, y));
  return k >= 0 ? COLOURS[k] : [240, 238, 230];
});
function segment(req) {
  const pos = (req.points ?? []).filter((_, i) => req.labels[i] === 1);
  const objs = THINGS.filter((d) => pos.some((p) => inDisc(d, p[0], p[1])));
  const mask = png((x, y) => (objs.some((d) => inDisc(d, x, y)) ? [255, 255, 255] : [0, 0, 0]));
  return { masks: [mask.toString('base64')], scores: [0.9], union: false };
}

async function newContext(browser) {
  const ctx = await browser.newContext({ viewport: { width: Number(SIZE[1]), height: Number(SIZE[2]) } });
  const port = new URL(BASE).port;
  if (port) await ctx.routeWebSocket(new RegExp(`:${port}`), () => {});
  const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await ctx.route(/\/api\/health/, (r) =>
    json(r, { ok: true, device: 'cpu', gpu: null, ai: true, warmup: { segment: true, matting: true, done: true }, models: { segment: { available: true, loaded: true, warming: false, text: false }, matting: { available: false } } }),
  );
  await ctx.route(/\/api\/segment\/prepare/, (r) => json(r, { image_id: 'pretend', width: W, height: H }));
  await ctx.route(/\/api\/segment(\?|$)/, (r) => json(r, segment(JSON.parse(r.request().postData() || '{}'))));
  await ctx.route(/\/api\/(matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"not in this test"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  return ctx;
}

// ------------------------------------------------------------------------------------------------ page helpers
const matState = () => {
  const cv = document.querySelector('.cm-mat-canvas');
  const key = cv && Object.keys(cv).find((k) => k.startsWith('__reactFiber'));
  let f = key ? cv[key] : null;
  while (f && !(f.memoizedProps && f.memoizedProps.doc)) f = f.return;
  return f ? { doc: f.memoizedProps.doc, handle: f.ref?.current ?? null } : null;
};
const clickAt = async (page, x, y) => {
  const p = await page.evaluate(([x, y]) => {
    const { doc, handle } = window.__matState();
    const [cx, cy] = handle.workToClient(x * doc.k, y * doc.k);
    return { x: cx, y: cy };
  }, [x, y]);
  await page.mouse.click(p.x, p.y);
};
const idle = (page) => page.waitForFunction(() => !document.querySelector('.cm-chip-busy'), null, { timeout: 20000 });
const selectThing = async (page, k) => {
  await sleep(600); // not a double-click
  await clickAt(page, THINGS[k].x, THINGS[k].y);
  await idle(page);
  await sleep(150);
};
/** Which things are selected now, and which are kept as items (in order). */
const state = (page) =>
  page.evaluate((things) => {
    const { doc } = window.__matState();
    const at = (m, d) => m[Math.floor(d.y * doc.k) * doc.W + Math.floor(d.x * doc.k)] >= 128;
    const which = (m) => things.map((d, i) => (at(m, d) ? i : -1)).filter((i) => i >= 0).join('+');
    return { sel: which(doc.mask.data), items: doc.items.map(which), strip: document.querySelectorAll('.cm-items .cm-item').length, thumbs: [...document.querySelectorAll('.cm-item-thumb')].every((c) => c.width > 0) };
  }, THINGS);
const onScreen = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }, sel);
const project = (page) =>
  page.evaluate(() => {
    const s = window.__store.getState();
    const p = s.project;
    const imgs = p.layers.filter((l) => l.kind === 'image');
    return {
      pieces: imgs.map((l) => ({ id: l.id, src: l.sourceAssetId, mask: l.maskAssetId, x: l.transform.x, y: l.transform.y, scale: l.sourceScale })),
      photos: Object.values(p.assets).filter((a) => a.kind !== 'mask').length,
      masks: Object.values(p.assets).filter((a) => a.kind === 'mask').length,
      selected: [...(s.selection ?? s.ui?.selection ?? [])],
    };
  });

// ------------------------------------------------------------------------------------------------ the run
const browser = await chromium.launch({ ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }), headless: !HEADED });
try {
  const ctx = await newContext(browser);
  await ctx.addInitScript(`window.__matState = ${matState.toString()};`);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?view=full`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store && !!window.__projectIO, null, { timeout: 90000 });
  console.log(`matitems at ${SIZE[1]}x${SIZE[2]}`);

  const openMat = async () => {
    await page.locator('.vp-empty').getByRole('button', { name: /Cut out a photo/ }).click();
    const mat = page.locator('.pk-dialog.cm-dialog');
    await mat.waitFor();
    const chooser = page.waitForEvent('filechooser');
    await mat.getByRole('button', { name: /Import photos/ }).click();
    await (await chooser).setFiles({ name: 'three.png', mimeType: 'image/png', buffer: photo });
    await mat.locator('.cm-cutbar').waitFor();
    await page.waitForFunction(() => !!window.__matState()?.handle, null, { timeout: 20000 });
    await sleep(800);
    return mat;
  };
  const mat = await openMat();
  const cut = mat.getByRole('button', { name: /^Cut / });
  const keep = mat.getByRole('button', { name: /Keep this, select another/ });

  // 1. the simple case: one click, the Cut button as before
  check('before a selection there is no Keep button', (await keep.count()) === 0);
  await selectThing(page, 0);
  check(`one click, then the Cut button says "${await cut.innerText()}"`, /Cut it out & place on card/.test(await cut.innerText()));
  check('the Keep button sits beside it, on screen', (await keep.isVisible()) && (await onScreen(page, '.cm-go-row')));

  // 2. keep: button, then the N key
  await keep.click();
  let s = await state(page);
  check(`Keep: the piece goes to the strip and the next selection starts empty (${JSON.stringify(s)})`, s.sel === '' && s.items.join() === '0' && s.strip === 1 && s.thumbs);
  await selectThing(page, 1);
  await page.keyboard.press('n');
  await sleep(200);
  s = await state(page);
  check(`N keeps the second (${JSON.stringify(s)})`, s.sel === '' && s.items.join() === '0,1' && s.strip === 2);
  await selectThing(page, 2);
  check(`the Cut button counts them: "${await cut.innerText()}"`, /Cut out 3 pieces/.test(await cut.innerText()));
  check('the strip is on screen', await onScreen(page, '.cm-items'));
  if (SHOT) await page.screenshot({ path: SHOT });

  // 2b. another picture: not without asking
  await mat.getByRole('button', { name: /^Change$/ }).click();
  const ask = (await page.locator('.cm-confirm').innerText()).split('\n')[0];
  await page.locator('.cm-confirm').getByRole('button', { name: /Keep cutting/ }).click();
  s = await state(page);
  check(`Change asks first: "${ask}", and Keep cutting keeps all (${JSON.stringify(s)})`, /these 3 pieces/.test(ask) && s.items.join() === '0,1' && s.sel === '2');

  // 2c. five kept (the same things again): none hides below the edge
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('n');
    await selectThing(page, i);
  }
  const hidden = await page.evaluate(() => {
    const box = document.querySelector('.cm-items').getBoundingClientRect(), bar = document.querySelector('.cm-cutbar').getBoundingClientRect();
    return [...document.querySelectorAll('.cm-item-pick')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > Math.min(box.bottom, bar.top) + 1 || r.top < box.top - 1 || r.right > box.right; }).length;
  });
  s = await state(page);
  check(`five kept: all in view (${hidden} hidden, ${JSON.stringify(s)})`, s.strip === 5 && hidden === 0);
  if (SHOT) await page.screenshot({ path: SHOT.replace(/(\.png)?$/, '-five.png') });
  for (let i = 0; i < 6; i++) await page.keyboard.press('Control+z');
  await sleep(300);
  s = await state(page);
  check(`six undos: as before (${JSON.stringify(s)})`, s.items.join() === '0,1' && s.sel === '2');

  // 3. change a piece (keyboard: Tab to it, Enter), remove one, undo each step
  let found = false;
  for (let i = 0; i < 80 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Change piece 1');
  }
  check('Tab reaches "Change piece 1"', found);
  await page.keyboard.press('Enter');
  await sleep(200);
  s = await state(page);
  // (UI-130: the piece taken up keeps its own place, the selection so far is kept as the third, and no number changes)
  const numbers = await page.$$eval('.cm-items .cm-item-n', (e) => e.map((x) => x.textContent).join());
  check(`Enter selects piece 1 again, the selection so far is kept as piece 3, the others keep their numbers (${JSON.stringify(s)}, list ${numbers})`, s.sel === '0' && s.items.join() === '1,2' && numbers === '3,2');
  await page.locator('.cm-dialog [aria-label="Remove piece 2"]').click();
  await sleep(200);
  s = await state(page);
  check(`x removes piece 2 (${JSON.stringify(s)})`, s.items.join() === '2' && s.strip === 1);
  await page.keyboard.press('Control+z');
  await sleep(200);
  s = await state(page);
  check(`Ctrl+Z gives it back (${JSON.stringify(s)})`, s.items.join() === '1,2');
  await page.keyboard.press('Control+z');
  await sleep(200);
  s = await state(page);
  check(`Ctrl+Z again undoes the change (${JSON.stringify(s)})`, s.sel === '2' && s.items.join() === '0,1');

  // 4. cut them all out: three pieces, one photo, one undo
  await cut.click();
  await mat.waitFor({ state: 'detached', timeout: 60000 });
  const p = await project(page);
  check(`three pieces on the card (${p.pieces.length})`, p.pieces.length === 3, JSON.stringify(p));
  check(`each with its own mask, all from ONE stored photo (${p.photos} photo, ${p.masks} masks)`, p.photos === 1 && p.masks === 3 && new Set(p.pieces.map((q) => q.mask)).size === 3 && new Set(p.pieces.map((q) => q.src)).size === 1, JSON.stringify(p));
  const [a, b, c] = p.pieces;
  const k = a.scale;
  const near = (got, want) => Math.abs(got - want) < Math.max(25, Math.abs(want) * 0.15);
  check('they keep their places to each other from the photo (same scale, left / middle-higher / right-lower)',
    p.pieces.every((q) => q.scale === k) && near(b.x - a.x, (THINGS[1].x - THINGS[0].x) * k) && near(c.x - a.x, (THINGS[2].x - THINGS[0].x) * k) && b.y < a.y && c.y > a.y, JSON.stringify(p.pieces));
  check(`all three are selected (${p.selected.length})`, p.selected.length === 3 && p.pieces.every((q) => p.selected.includes(q.id)), JSON.stringify(p.selected));
  await page.evaluate(() => window.__store.getState().undo());
  await sleep(300);
  const u = await project(page);
  check(`ONE undo takes all three away (${u.pieces.length} left)`, u.pieces.length === 0);
  await page.evaluate(() => window.__store.getState().redo());
  await sleep(300);
  const r = await project(page);
  check(`redo brings all three back (${r.pieces.length})`, r.pieces.length === 3);

  // 5. save and open
  const saved = await page.evaluate(async () => {
    const { io, store } = window.__projectIO;
    const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
    return [...bytes];
  });
  await page.evaluate(async (arr) => {
    await window.__projectIO.io.openProjectBytes(new Uint8Array(arr), { savedName: null });
  }, saved);
  await sleep(1000);
  const o = await project(page);
  check(`saved and opened: ${o.pieces.length} pieces, ${o.photos} photo, ${o.masks} masks`, o.pieces.length === 3 && o.photos === 1 && o.masks === 3, JSON.stringify(o));

  check('no page errors', errors.length === 0, errors.join('\n'));
  await ctx.close();
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
