#!/usr/bin/env node
/**
 * Fixing an AI selection on the cutting mat with plain clicks (the clicks a person makes, with a pretend AI).
 *
 *   node tests/ui/matclicks.mjs [--headed] [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--size 1280x720] [--shot <file.png>]
 *
 * Run it from app/, against the Vite dev server or the test build (npm run build:test && npm run preview:test, then
 * --base http://127.0.0.1:8766). The AI helper is answered by this script: the photo has a big ball and a small ball, and a
 * click "finds" the ball under it (the first one also brings a loose speck along, like a stray present under a tree). It checks:
 *   - one selection is still one click on the photo, then the Cut button (no new step or question);
 *   - a click on a selected loose bit removes it at once, without asking the AI, and the note offers Undo (it works);
 *   - Ctrl+Z (keyboard) brings it back, Ctrl+Shift+Z takes it away again;
 *   - a click outside the selection, far away (the other ball), adds it;
 *   - a click on a part of the selection asks the AI about that click alone and takes away only the part under it (the AI's
 *     smaller outline), not the whole ball; a click that adds afterwards does not bring it back;
 *   - the second click of a double-click on what was just selected does not take it away again;
 *   - the help line under the photo is not cut off.
 * --shot keeps a picture of the mat after the first click (for a usability check by someone who has not seen it).
 * window.__store and the mat's own canvas handle are only READ. Exit code 1 on any FAIL.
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
  console.log('  FAIL watchdog: the run took longer than 4 minutes');
  process.exit(1);
}, 4 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ the photo and the pretend AI
const W = 480, H = 360;
const BIG = { x: 170, y: 170, r: 110 };
const SMALL = { x: 390, y: 150, r: 45 };
const SPECK = { x: 400, y: 310, r: 12 };
const inDisc = (d, x, y, grow = 0) => (x - d.x) ** 2 + (y - d.y) ** 2 < (d.r + grow) ** 2;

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
const photo = png((x, y) => (inDisc(BIG, x, y) ? [200, 60, 40] : inDisc(SMALL, x, y) ? [40, 90, 200] : inDisc(SPECK, x, y) ? [220, 200, 40] : [240, 238, 230]));

/**
 * The pretend AI: the balls under the "this" points, without a round bite at each "not this" point. A lone click also gets a
 * second, smaller outline (a round part around the click), as the real one offers a part and the whole.
 */
const segRequests = [];
function segment(req) {
  segRequests.push(req);
  const pts = (req.points ?? []).map((p, i) => ({ x: p[0], y: p[1], label: req.labels[i] }));
  const pos = pts.filter((p) => p.label === 1), neg = pts.filter((p) => p.label === 0);
  const objs = [BIG, SMALL].filter((d) => pos.some((p) => inDisc(d, p.x, p.y)));
  const speck = objs.includes(BIG);
  const mask = png((x, y) => {
    const on = (objs.some((d) => inDisc(d, x, y)) || (speck && inDisc(SPECK, x, y))) && !neg.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < 30 ** 2);
    return on ? [255, 255, 255] : [0, 0, 0];
  });
  if (!req.multimask || pos.length !== 1) return { masks: [mask.toString('base64')], scores: [0.9], union: false };
  const c = pos[0];
  const part = png((x, y) => ((x - c.x) ** 2 + (y - c.y) ** 2 < 30 ** 2 ? [255, 255, 255] : [0, 0, 0]));
  return { masks: [mask.toString('base64'), part.toString('base64')], scores: [0.9, 0.8], union: false };
}

async function newContext(browser) {
  const ctx = await browser.newContext({ viewport: { width: Number(SIZE[1]), height: Number(SIZE[2]) } });
  await ctx.routeWebSocket(/:5173/, () => {});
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
/** The mat's document and canvas handle (read only), found from the canvas element. */
const matState = () => {
  const cv = document.querySelector('.cm-mat-canvas');
  const key = cv && Object.keys(cv).find((k) => k.startsWith('__reactFiber'));
  let f = key ? cv[key] : null;
  while (f && !(f.memoizedProps && f.memoizedProps.doc)) f = f.return;
  return f ? { doc: f.memoizedProps.doc, handle: f.ref?.current ?? null } : null;
};
const pageFns = `window.__matState = ${matState.toString()};`;
/** Photo px → screen px. */
const toScreen = (page, x, y) =>
  page.evaluate(([x, y]) => {
    const { doc, handle } = window.__matState();
    const [cx, cy] = handle.workToClient(x * doc.k, y * doc.k);
    return { x: cx, y: cy };
  }, [x, y]);
/** Whether photo px (x, y) is selected. */
const selectedAt = (page, x, y) => page.evaluate(([x, y]) => {
  const { doc } = window.__matState();
  return doc.mask.data[Math.floor(y * doc.k) * doc.W + Math.floor(x * doc.k)] >= 128;
}, [x, y]);
const counts = (page) => page.evaluate(() => document.querySelector('.cm-dialog')?.innerText.match(/\d+ in · \d+ out/)?.[0] ?? null);
const note = (page) => page.evaluate(() => document.querySelector('.cm-note')?.innerText.split('\n')[0] ?? null);
const idle = (page) => page.waitForFunction(() => !document.querySelector('.cm-chip-busy'), null, { timeout: 20000 });
const clickAt = async (page, x, y) => {
  const p = await toScreen(page, x, y);
  await page.mouse.click(p.x, p.y);
};

// ------------------------------------------------------------------------------------------------ the run
const browser = await chromium.launch({ ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }), headless: !HEADED });
try {
  const ctx = await newContext(browser);
  await ctx.addInitScript(pageFns);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?view=full`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
  console.log(`matclicks at ${SIZE[1]}x${SIZE[2]}`);

  await page.locator('.vp-empty').getByRole('button', { name: /Cut out a photo/ }).click();
  const mat = page.locator('.pk-dialog.cm-dialog');
  await mat.waitFor();
  const chooser = page.waitForEvent('filechooser');
  await mat.getByRole('button', { name: /Import photos/ }).click();
  await (await chooser).setFiles({ name: 'balls.png', mimeType: 'image/png', buffer: photo });
  await mat.locator('.cm-cutbar').waitFor();
  await page.waitForFunction(() => !!window.__matState()?.handle, null, { timeout: 20000 });
  await sleep(800);

  const hint = await page.evaluate(() => {
    const h = document.querySelector('.cm-hint');
    return h ? { text: h.textContent, cut: h.scrollWidth > h.clientWidth + 1 } : null;
  });
  check(`the help line fits: "${hint?.text}"`, hint && !hint.cut, JSON.stringify(hint));

  // 1. one selection = one click, then the Cut button
  await clickAt(page, BIG.x, BIG.y);
  await idle(page);
  const cut = mat.getByRole('button', { name: /^Cut / });
  check('one click selects the big ball, and the Cut button is ready', (await selectedAt(page, BIG.x, BIG.y)) && (await cut.isEnabled()), await counts(page));
  check('the first answer brought a loose speck along (the stray bit to remove)', await selectedAt(page, SPECK.x, SPECK.y));
  if (SHOT) await page.screenshot({ path: SHOT });

  // 1b. inside, on a part of the selection going on: the AI is asked about that click alone, and only that part goes
  await sleep(600);
  let n = segRequests.length;
  const bite0 = { x: BIG.x + 60, y: BIG.y };
  await clickAt(page, bite0.x, bite0.y);
  await idle(page);
  await sleep(150);
  let last = segRequests[segRequests.length - 1];
  check('a click on the ball takes the part under the click away, not the whole ball', !(await selectedAt(page, bite0.x, bite0.y)) && (await selectedAt(page, BIG.x - 40, BIG.y)) && (await selectedAt(page, SPECK.x, SPECK.y)));
  check('…by asking the AI about that one click alone', segRequests.length === n + 1 && last.labels?.join(',') === '1', JSON.stringify(last?.labels));
  check(`…and the note offers Undo: "${await note(page)}"`, await mat.locator('.cm-note').getByRole('button', { name: /^Undo/ }).isVisible());
  await sleep(600);
  await clickAt(page, SMALL.x, SMALL.y);
  await idle(page);
  await sleep(150);
  check('a click that adds afterwards adds on top: the part taken away stays away', (await selectedAt(page, SMALL.x, SMALL.y)) && !(await selectedAt(page, bite0.x, bite0.y)));
  await page.keyboard.press('Control+z');
  await sleep(200);
  await page.keyboard.press('Control+z');
  await sleep(200);
  check('Ctrl+Z twice gives the part back', (await selectedAt(page, bite0.x, bite0.y)) && !(await selectedAt(page, SMALL.x, SMALL.y)) && (await selectedAt(page, SPECK.x, SPECK.y)));

  // 2. a click on the loose bit drops it at once, no AI
  n = segRequests.length;
  await clickAt(page, SPECK.x, SPECK.y);
  await sleep(300);
  check('a click on the selected loose speck removes it', !(await selectedAt(page, SPECK.x, SPECK.y)) && (await selectedAt(page, BIG.x, BIG.y)));
  check('…without asking the AI', segRequests.length === n, `${segRequests.length - n} requests`);
  check(`…and the note says so with an Undo button: "${await note(page)}"`, await mat.locator('.cm-note').getByRole('button', { name: /^Undo/ }).isVisible());
  await mat.locator('.cm-note').getByRole('button', { name: /^Undo/ }).click();
  await sleep(200);
  check('the note\'s Undo brings the speck back, and the note goes', (await selectedAt(page, SPECK.x, SPECK.y)) && (await note(page)) === null);
  await clickAt(page, SPECK.x, SPECK.y);
  await sleep(200);
  await page.keyboard.press('Control+z');
  await sleep(200);
  const back = await selectedAt(page, SPECK.x, SPECK.y);
  await page.keyboard.press('Control+Shift+z');
  await sleep(200);
  check('Ctrl+Z brings it back, Ctrl+Shift+Z takes it away again', back && !(await selectedAt(page, SPECK.x, SPECK.y)));

  // 3. outside, far: the other ball joins the same selection; the second click of a double-click keeps it
  n = segRequests.length;
  const t0 = Date.now();
  await clickAt(page, SMALL.x, SMALL.y);
  await page.waitForFunction(([x, y]) => {
    const { doc } = window.__matState();
    return doc.mask.data[Math.floor(y * doc.k) * doc.W + Math.floor(x * doc.k)] >= 128;
  }, [SMALL.x, SMALL.y], { timeout: 20000, polling: 10 });
  const fast = Date.now() - t0 < 400;
  if (fast) await clickAt(page, SMALL.x + 3, SMALL.y + 3);
  await idle(page);
  await sleep(150);
  check('a click outside, on the other ball, adds it to the selection', (await selectedAt(page, SMALL.x, SMALL.y)) && (await selectedAt(page, BIG.x, BIG.y)));
  if (fast) check('the second click of a double-click does not take it away again', (await selectedAt(page, SMALL.x, SMALL.y)) && segRequests.length === n + 1, `${segRequests.length - n} requests`);
  else console.log('  SKIP double-click: the pretend AI answered too slowly to land a second click inside the new selection');

  // 5. inside, on a part an earlier selection found: the part under the click goes, not the whole ball
  n = segRequests.length;
  const bite = { x: BIG.x - 60, y: BIG.y };
  await clickAt(page, bite.x, bite.y);
  await idle(page);
  await sleep(150);
  last = segRequests[segRequests.length - 1];
  check('a click on the big ball takes the part under the click away, not the whole ball', !(await selectedAt(page, bite.x, bite.y)) && (await selectedAt(page, BIG.x + 40, BIG.y)) && (await selectedAt(page, SMALL.x, SMALL.y)), JSON.stringify(last?.labels));
  check('…with one request to the AI', segRequests.length === n + 1);
  await page.keyboard.press('Control+z');
  await sleep(200);
  check('Ctrl+Z gives the part back', await selectedAt(page, bite.x, bite.y));

  check('no page errors', errors.length === 0, errors.join('\n'));
  await ctx.close();
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
