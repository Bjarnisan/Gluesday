#!/usr/bin/env node
/**
 * The quick first look at a photo, followed by the better one (step B), with real clicks and a pretend AI.
 *
 *   node tests/ui/matrefine.mjs [--headed] [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--size 1280x720]
 *
 * The pretend backend says "refining" when the photo is studied, answers a click with half of the thing (or a quarter as
 * the second outline), and after REFINE_MS (GET /api/segment/refined) with the whole thing. It checks:
 *   - a click answers at once with the quick look (half);
 *   - when the better look is there, the selection becomes the whole thing by itself: no busy note, no error, and no undo
 *     step of its own (one Ctrl+Z still takes the click back);
 *   - an outline the user picked before then (the quarter) stays;
 *   - a selection finished with "Keep this, select another" is not touched;
 *   - hover preview: nothing is asked before the better look; then resting on a thing shows the outline a click would give,
 *     none over the selection, a click clears it; when the AI takes over 150 ms per preview it switches itself off.
 * Exit code 1 on any FAIL.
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
/** Before the "better look": a click finds the left half of the thing (best) or a quarter; after it, the whole thing. */
let refined = false;
/** Hover previews asked for, and how long the pretend AI takes for one. */
let previews = 0, previewDelay = 10;
function segment(req) {
  const pos = (req.points ?? []).filter((_, i) => req.labels[i] === 1);
  const objs = THINGS.filter((d) => pos.some((p) => inDisc(d, p[0], p[1])));
  const m = (f) => png((x, y) => (objs.some((d) => inDisc(d, x, y) && f(d, x, y)) ? [255, 255, 255] : [0, 0, 0])).toString('base64');
  if (refined) return { masks: [m(() => true)], scores: [0.95], union: false };
  return { masks: [m((d, x) => x < d.x), m((d, x, y) => x < d.x && y < d.y)], scores: [0.9, 0.8], union: false };
}
async function newContext(browser) {
  const ctx = await browser.newContext({ viewport: { width: Number(SIZE[1]), height: Number(SIZE[2]) } });
  const port = new URL(BASE).port;
  if (port) await ctx.routeWebSocket(new RegExp(`:${port}`), () => {});
  const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await ctx.route(/\/api\/health/, (r) =>
    json(r, { ok: true, device: 'cpu', gpu: null, ai: true, warmup: { segment: true, matting: true, done: true }, models: { segment: { available: true, loaded: true, warming: false, text: false }, matting: { available: false } } }),
  );
  await ctx.route(/\/api\/segment\/prepare/, (r) => {
    refined = false;
    json(r, { image_id: 'pretend', width: W, height: H, refining: true });
  });
  // the better look comes REFINE_MS after the photo was studied
  await ctx.route(/\/api\/segment\/refined/, (r) =>
    setTimeout(() => {
      refined = true;
      json(r, { image_id: 'pretend', refined: true }).catch(() => {});
    }, REFINE_MS),
  );
  await ctx.route(/\/api\/segment(\?|$)/, (r) => {
    const req = JSON.parse(r.request().postData() || '{}');
    if (!req.preview) return json(r, segment(req));
    previews++;
    setTimeout(() => json(r, segment(req)).catch(() => {}), previewDelay);
  });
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
const REFINE_MS = 2500;
const browser = await chromium.launch({ ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }), headless: !HEADED });
const runCase = async (title, fn) => {
  const ctx = await newContext(browser);
  await ctx.addInitScript(`window.__matState = ${matState.toString()};`);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?view=full`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
  await page.locator('.vp-empty').getByRole('button', { name: /Cut out a photo/ }).click();
  const mat = page.locator('.pk-dialog.cm-dialog');
  await mat.waitFor();
  const chooser = page.waitForEvent('filechooser');
  await mat.getByRole('button', { name: /Import photos/ }).click();
  await (await chooser).setFiles({ name: 'three.png', mimeType: 'image/png', buffer: photo });
  await mat.locator('.cm-cutbar').waitFor();
  await page.waitForFunction(() => !!window.__matState()?.handle, null, { timeout: 20000 });
  const t0 = Date.now();
  console.log(title);
  await fn(page, mat, t0);
  check('no page errors and no error note', errors.length === 0 && (await mat.locator('.cm-error, [role="alert"]').count()) === 0, errors.join('\n'));
  await ctx.close();
};
/** How much of thing k is selected now (0..1), and the undo depth. */
const cover = (page, k) =>
  page.evaluate(([d]) => {
    const { doc } = window.__matState();
    let n = 0, sel = 0;
    for (let y = d.y - d.r; y < d.y + d.r; y++)
      for (let x = d.x - d.r; x < d.x + d.r; x++)
        if ((x - d.x) ** 2 + (y - d.y) ** 2 < d.r ** 2 * 0.8) {
          n++;
          if (doc.mask.data[Math.floor(y * doc.k) * doc.W + Math.floor(x * doc.k)] >= 128) sel++;
        }
    return { part: +(sel / n).toFixed(2), undo: doc.canUndo ? doc.undoLabel : null, chosen: doc.session?.chosen ?? null };
  }, [THINGS[k]]);
try {
  await runCase('a click, then the better look', async (page, mat, t0) => {
    await selectThing(page, 0);
    const q = await cover(page, 0);
    check(`the click answers at once with the quick look (${q.part} of the thing, ${Date.now() - t0} ms after opening)`, q.part > 0.4 && q.part < 0.6 && Date.now() - t0 < REFINE_MS, JSON.stringify(q));
    await page.waitForFunction(([d]) => {
      const { doc } = window.__matState();
      return doc.mask.data[Math.floor(d.y * doc.k) * doc.W + Math.floor((d.x + d.r * 0.6) * doc.k)] >= 128;
    }, [THINGS[0]], { timeout: REFINE_MS + 8000 });
    const r = await cover(page, 0);
    check(`with the better look the whole thing is selected by itself (${r.part})`, r.part > 0.95, JSON.stringify(r));
    check(`no busy note`, (await mat.locator('.cm-chip-busy').count()) === 0);
    await page.keyboard.press('Control+z');
    await sleep(200);
    const u = await cover(page, 0);
    check(`one Ctrl+Z takes the click back (no undo step of its own) (${u.part})`, u.part === 0, JSON.stringify(u));
  });
  await runCase('an outline the user picked stays', async (page, mat) => {
    await selectThing(page, 0);
    await mat.locator('.cm-cand-row button').nth(1).click();
    const p = await cover(page, 0);
    check(`the user picks the quarter (${p.part}, outline ${p.chosen})`, p.chosen === 1 && p.part > 0.15 && p.part < 0.35, JSON.stringify(p));
    await sleep(REFINE_MS + 2500);
    const r = await cover(page, 0);
    check(`after the better look it is still the quarter (${r.part})`, r.chosen === 1 && Math.abs(r.part - p.part) < 0.02, JSON.stringify(r));
  });
  await runCase('a kept selection is not touched', async (page, mat) => {
    await selectThing(page, 0);
    await page.keyboard.press('n');
    await sleep(REFINE_MS + 2500);
    const s = await page.evaluate(() => {
      const { doc } = window.__matState();
      return { items: doc.items.length, empty: doc.isEmpty() };
    });
    check(`the kept piece and the empty next selection stay as they are (${JSON.stringify(s)})`, s.items === 1 && s.empty);
  });
  await runCase('hover preview', async (page) => {
    const mouseTo = async (k, dx = 0) => {
      const p = await page.evaluate(([x, y]) => {
        const { doc, handle } = window.__matState();
        const [cx, cy] = handle.workToClient(x * doc.k, y * doc.k);
        return { x: cx, y: cy };
      }, [THINGS[k].x + dx, THINGS[k].y]);
      await page.mouse.move(p.x - 3, p.y, { steps: 2 });
      await page.mouse.move(p.x, p.y);
    };
    const hover = () => page.evaluate(() => {
      const n = document.querySelector('.cm-mat')?.getAttribute('data-hover-px');
      return n ? { n: Number(n) } : null;
    });
    previews = 0;
    await mouseTo(1);
    await sleep(600);
    check(`before the better look nothing is asked (${previews} previews)`, previews === 0 && !(await hover()));
    await sleep(REFINE_MS);
    await mouseTo(1, 5);
    await page.waitForFunction(() => !!document.querySelector('.cm-mat')?.getAttribute('data-hover-px'), null, { timeout: 5000 }).catch(() => {});
    const h1 = await hover();
    const want = Math.round(Math.PI * THINGS[1].r ** 2);
    check(`resting on a thing shows what a click would select (${h1 && h1.n} px, the thing is ~${want})`, !!h1 && Math.abs(h1.n - want) < want * 0.1, JSON.stringify(h1));
    await selectThing(page, 0);
    check('a click clears it', !(await hover()));
    const before = previews;
    await mouseTo(0);
    await sleep(500);
    check(`over the selection there is no outline and nothing is asked (${previews - before})`, !(await hover()) && previews === before);
    // slow AI: switches itself off
    previewDelay = 220;
    for (const k of [1, 2, 1]) {
      await mouseTo(k, k * 3);
      await sleep(700);
    }
    const asked = previews;
    await mouseTo(2, 10);
    await sleep(700);
    check(`when a preview takes over 150 ms, it switches itself off (${asked} asked, then ${previews - asked} more)`, previews === asked && !(await hover()));
    previewDelay = 10;
  });
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
