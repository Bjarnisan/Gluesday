#!/usr/bin/env node
/**
 * Taking a part away with the REAL AI: the five sample photos, a click on the subject, then a click inside the selection at
 * three places (middle, low, edge). Needs the backend with the AI (it serves the built app):
 *
 *   node tests/ui/matreal.mjs [--base http://127.0.0.1:8765] [--no-matting] [--only dog-corgi,cat-tabby] [--browser msedge] [--headed]
 *
 * Run it from app/ after `npm run build`. --no-matting hides the subject finder (as on a computer without it). For each inside
 * click it checks: at least a fifth of the selection is left, nothing was added, and something under the click went (or the
 * mat said that nothing or almost nothing did). It prints how far from the click the farthest removed pixel lies, as a share of the
 * selection's diagonal. Each inside click is undone (and that is checked) before the next. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://127.0.0.1:8765').replace(/\/$/, '');
const NO_MATTING = !!flag('no-matting');
/** --late-wait <ms>: also wait this long after the first click (the subject hint and the better look can come later). */
const LATE_MS = Number(flag('late-wait') || 0);
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the subject clicks of backend/tests/smoke.py (photo px)
const SAMPLES = {
  'christmas-tree-presents': [500, 1000],
  'portrait-man-outdoors': [800, 730],
  'portrait-man-studio': [660, 700],
  'dog-corgi': [670, 1190],
  'cat-tabby': [600, 900],
};

let failures = 0;
const fails = [];
const check = (name, cond, detail = '') => {
  if (!cond) {
    failures++;
    fails.push(`${name} ${detail}`);
  }
  return !!cond;
};

const matState = () => {
  const cv = document.querySelector('.cm-mat-canvas');
  const key = cv && Object.keys(cv).find((k) => k.startsWith('__reactFiber'));
  let f = key ? cv[key] : null;
  while (f && !(f.memoizedProps && f.memoizedProps.doc)) f = f.return;
  return f ? { doc: f.memoizedProps.doc, handle: f.ref?.current ?? null } : null;
};
const busy = (page) => page.waitForFunction(() => !document.querySelector('.cm-chip-busy'), null, { timeout: 180000 });
const clickWork = async (page, x, y) => {
  const p = await page.evaluate(([x, y]) => {
    const [cx, cy] = window.__matState().handle.workToClient(x, y);
    return { x: cx, y: cy };
  }, [x, y]);
  await page.mouse.click(p.x, p.y);
};
/** Selected share of the photo, and the three inside places (working px). */
const places = () => {
  const { doc } = window.__matState();
  const { W, H } = doc, m = doc.mask.data;
  let n = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (m[y * W + x] >= 128) {
        n++;
        sx += x;
        sy += y;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (!n) return { share: 0, pts: [] };
  // a spot well inside (its 7x7 square all selected), nearest to (tx, ty)
  const inside = (tx, ty) => {
    let best = null;
    for (let y = Math.max(3, y0); y <= Math.min(H - 4, y1); y += 2)
      for (let x = Math.max(3, x0); x <= Math.min(W - 4, x1); x += 2) {
        let ok = true;
        for (let dy = -3; dy <= 3 && ok; dy++) for (let dx = -3; dx <= 3; dx++) if (m[(y + dy) * W + x + dx] < 128) { ok = false; break; }
        if (!ok) continue;
        const d = (x - tx) ** 2 + (y - ty) ** 2;
        if (!best || d < best[2]) best = [x, y, d];
      }
    return best ? [best[0], best[1]] : null;
  };
  const cx = sx / n, cy = sy / n;
  let left = x1;
  for (let x = x0; x <= x1; x++) if (m[Math.round(cy) * W + x] >= 128) { left = x; break; }
  return {
    share: n / (W * H),
    pts: [
      ['middle', inside(cx, cy)],
      ['low', inside(cx, y0 + 0.85 * (y1 - y0))],
      ['edge', inside(left + 0.04 * (x1 - x0), cy)],
    ].filter((p) => p[1]),
  };
};
const keep = () => {
  window.__before = window.__matState().doc.mask.data.slice();
};
const compare = ([x, y]) => {
  const { doc } = window.__matState();
  const { W, H } = doc, a = window.__before, b = doc.mask.data;
  let before = 0, after = 0, removed = 0, added = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, far = 0;
  for (let i = 0; i < a.length; i++) {
    const on0 = a[i] >= 128, on1 = b[i] >= 128;
    if (on0) {
      before++;
      const px = i % W, py = (i / W) | 0;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
    if (on1) after++;
    if (on0 && !on1) {
      removed++;
      far = Math.max(far, Math.hypot((i % W) - x, ((i / W) | 0) - y));
    }
    if (!on0 && on1) added++;
  }
  return {
    left: after / before,
    removed,
    added,
    underClick: b[Math.floor(y) * W + Math.floor(x)] < 128,
    far: far / Math.hypot(x1 - x0, y1 - y0),
    note: document.querySelector('.cm-note')?.innerText.split('\n')[0] ?? '',
  };
};
const same = () => {
  const a = window.__before, b = window.__matState().doc.mask.data;
  for (let i = 0; i < a.length; i++) if ((a[i] >= 128) !== (b[i] >= 128)) return false;
  return true;
};

const browser = await chromium.launch({ ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }), headless: !flag('headed') });
const rows = [];
try {
  for (const [name, click] of Object.entries(SAMPLES)) {
    if (ONLY && !ONLY.includes(name)) continue;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(`window.__matState = ${matState.toString()};`);
    if (NO_MATTING) {
      await ctx.route(/\/api\/health/, async (r) => {
        const res = await r.fetch();
        const j = await res.json();
        if (j.models?.matting) j.models.matting.available = false;
        await r.fulfill({ response: res, json: j });
      });
      await ctx.route(/\/api\/matting/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"hidden by matreal.mjs"}' }));
    }
    await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
    const page = await ctx.newPage();
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?view=full`, { waitUntil: 'load', timeout: 90000 });
    await page.locator('.vp-empty').getByRole('button', { name: /Cut out a photo/ }).click();
    const mat = page.locator('.pk-dialog.cm-dialog');
    await mat.waitFor();
    const chooser = page.waitForEvent('filechooser');
    await mat.getByRole('button', { name: /Import photos/ }).click();
    await (await chooser).setFiles({ name: `${name}.jpg`, mimeType: 'image/jpeg', buffer: readFileSync(new URL(`../../public/samples/${name}.jpg`, import.meta.url)) });
    await page.waitForFunction(() => !!window.__matState()?.handle, null, { timeout: 30000 });
    await page.waitForFunction(() => /AI ready/.test(document.querySelector('.cm-chip.cm-ai')?.textContent ?? ''), null, { timeout: 240000 }).catch(async (e) => {
      console.log('chip:', await page.evaluate(() => document.querySelector('.cm-chip.cm-ai')?.textContent), '| note:', await page.evaluate(() => document.querySelector('.cm-note')?.textContent));
      throw e;
    });
    const k = await page.evaluate(() => window.__matState().doc.k);
    await clickWork(page, click[0] * k, click[1] * k);
    await sleep(300);
    await busy(page);
    await sleep(300);
    if (LATE_MS) {
      const early = await page.evaluate(places);
      const chip = () => page.evaluate(() => document.querySelector('.cm-chip.cm-ai')?.textContent ?? '');
      const chip0 = await chip();
      await sleep(LATE_MS);
      console.log(`  ${name}: ${(early.share * 100).toFixed(1)} % right after the click ("${chip0}"), ${((await page.evaluate(places)).share * 100).toFixed(1)} % ${LATE_MS} ms later ("${await chip()}")`);
    }
    const first = await page.evaluate(places);
    check(`${name}: the first click selects something`, first.share > 0.01, `${(first.share * 100).toFixed(1)} %`);
    for (const [where, pt] of first.pts) {
      await page.evaluate(keep);
      await sleep(700); // not a double-click
      await clickWork(page, pt[0], pt[1]);
      await sleep(300);
      await busy(page);
      await sleep(300);
      const c = await page.evaluate(compare, pt);
      const nothing = /[Nn]othing (came|was)/.test(c.note);
      const tag = `${name} ${where}`;
      check(`${tag}: at least a fifth is left`, c.left >= 0.2, `${(c.left * 100).toFixed(1)} %`);
      check(`${tag}: nothing added`, c.added === 0, `${c.added} px`);
      check(`${tag}: something under the click went, or the mat said almost nothing did`, (c.removed > 0 && c.underClick) || (nothing && c.removed === 0), JSON.stringify(c));
      rows.push([name, `(${(click[0] * k) | 0}, ${(click[1] * k) | 0}) ${(first.share * 100).toFixed(1)} %`, `${where} (${pt[0]}, ${pt[1]})`, `${(c.left * 100).toFixed(1)} %`, `${c.removed}`, c.underClick ? 'yes' : 'no', `${(c.far * 100).toFixed(0)} %`, c.note]);
      if (c.removed) {
        await page.keyboard.press('Control+z');
        await sleep(300);
        check(`${tag}: Ctrl+Z gives it all back`, await page.evaluate(same));
      }
    }
    check(`${name}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`matreal, subject finder ${NO_MATTING ? 'hidden' : 'on (if the backend has it)'}`);
console.log('| Photo | First click (px), selected | Inside click (px) | Left of the selection | Removed px | Under the click went | Farthest change (of the diagonal) | Note |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
for (const f of fails) console.log(`  FAIL ${f}`);
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
