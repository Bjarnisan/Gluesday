#!/usr/bin/env node
/**
 * The paper cat's promises, in the real app (src/cat): no click or key is lost, it is in no export, it leaves when the person
 * gets back to work, it stays away when told, and nothing of it loads before it visits.
 *
 *   node tests/ui/cat.mjs [--base http://localhost:5173] [--shots <dir>] [--skip-slow]
 *
 * Run it from app/ with the Vite dev server running. It calls the cat over with the DEV hook window.__gluesdayCat (the same
 * thing View > Call the cat now does). The two slow checks wait out the cat's 45 s stay. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : null);
const BASE = (flag('base') ?? 'http://localhost:5173').replace(/\/$/, '');
const SHOTS = flag('shots');
const SLOW = !args.includes('--skip-slow');

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check('no page error', false, e.message));
  page.asked = [];
  page.on('request', (r) => page.asked.push(r.url()));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.routeWebSocket(/.*/, () => undefined);
  await ready(page);
  return { ctx, page };
}
async function ready(page) {
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.textures === 'ready' && window.__store && window.__gluesdayCat, null, { timeout: 90000 });
  await sleep(2500);
  // (after a reload the app asks about the unsaved card: that box is a dialog, and the cat does not come while it is up)
  const restore = page.locator('.pp-restore').getByRole('button', { name: 'Discard' });
  if (await restore.count()) await restore.click();
}

const cat = (page) => page.locator('[data-testid="paper-cat"]');
const tag = (page) => page.locator('[data-testid="paper-cat-tag"]');
const st = (page, f, arg) => page.evaluate(f, arg);
const sel = (page) => page.evaluate(() => window.__store.getState().selection.join(','));
const gone = async (page, ms = 4000) => cat(page).waitFor({ state: 'detached', timeout: ms }).then(() => true, () => false);

/** Calls the cat and waits until it sits (its tag shows). Returns the middle of the cat in window px. */
/** View > Paper cat > an item. */
async function menu(page, name) {
  await page.click('[data-menu="view"]');
  await page.getByRole('menuitem', { name: /^Paper cat/ }).hover();
  const item = page.getByRole(/Call/.test(String(name)) ? 'menuitem' : 'menuitemcheckbox', { name });
  await item.waitFor({ state: 'visible' });
  return item;
}
async function call(page) {
  const r = await page.evaluate(() => window.__gluesdayCat.callNow());
  if (r !== 'came') throw new Error(`the cat did not come: ${r}`);
  await tag(page).waitFor({ state: 'visible', timeout: 20000 });
  const b = await tag(page).boundingBox();
  const at = { x: b.x + b.width / 2, y: b.y - 40 };
  return at;
}

/** A card with one red circle in the middle; returns where it is on screen. */
async function withPiece(page) {
  await page.evaluate(async () => {
    const { createShapeLayer } = await import('/src/model/factory.ts');
    window.__store.getState().updateProject((d) => {
      const l = createShapeLayer(d, 'circle', '#c22f3d');
      l.width = l.height = d.canvas.widthPx * 0.3;
      l.transform = { ...l.transform, x: d.canvas.widthPx / 2, y: d.canvas.heightPx / 2 };
      d.layers.push(l);
    }, { label: 'Test piece' });
    window.__store.setState({ selection: [] });
    window.__store.getState().setUi({ tool: 'select' });
  });
  await sleep(2000);
  return page.evaluate(async () => {
    const { engine } = await import('/src/engine/Engine.ts');
    const v = engine.getView(), p = window.__store.getState().project;
    const r = document.querySelector('[data-testid="viewport"]').getBoundingClientRect();
    return { x: r.left + v.panX + (p.canvas.widthPx / 2) * v.zoom, y: r.top + v.panY + (p.canvas.heightPx / 2) * v.zoom, id: p.layers.at(-1).id };
  });
}

/** How many opaque pixels of the cat's canvas lie over the card. */
const overCard = (page) =>
  page.evaluate(async () => {
    const { engine } = await import('/src/engine/Engine.ts');
    const v = engine.getView(), p = window.__store.getState().project;
    const c = document.querySelector('[data-testid="paper-cat"]');
    const d = c.getContext('2d').getImageData(Math.ceil(v.panX), Math.ceil(v.panY), Math.floor(p.canvas.widthPx * v.zoom) - 1, Math.floor(p.canvas.heightPx * v.zoom) - 1).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
    return n;
  });

const exported = (page) =>
  page.evaluate(async () => {
    const { engine } = await import('/src/engine/Engine.ts');
    const b = await createImageBitmap(await engine.exportPng(1));
    const c = new OffscreenCanvas(b.width, b.height);
    c.getContext('2d').drawImage(b, 0, 0);
    const d = c.getContext('2d').getImageData(0, 0, b.width, b.height).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;
    return `${b.width}x${b.height}:${h}`;
  });

// ------------------------------------------------------------------------------------------------ on by default
{
  const { ctx, page } = await open();
  check('on by default: a visit is timed, untouched', await st(page, () => window.__gluesdayCat.timed()));
  check('nothing of the cat loads before it visits', !page.asked.some((u) => /\/src\/cat\/(visit|sprites|shapes|rig|ball)\.ts/.test(u)), page.asked.filter((u) => u.includes('/src/cat/')).map((u) => u.split('/src/')[1]).join(' '));
  check('no cat canvas before it visits', (await cat(page).count()) === 0);
  const piece = await withPiece(page);
  const before = await exported(page);

  const t0 = Date.now();
  const at = await call(page);
  console.log(`      (first call to sitting: ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  await sleep(1500);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'app-sitting.png') });
  check('nothing of it is drawn over the card', (await overCard(page)) === 0);
  check('an export with the cat there is the export without it', (await exported(page)) === before);
  check('the card and its history are untouched', (await st(page, () => window.__store.getState().past.at(-1).label)) === 'Test piece');

  // petting: the click is the cat's own, so the selection stays and it stays
  await st(page, (id) => window.__store.setState({ selection: [id] }), piece.id);
  await page.mouse.click(at.x, at.y);
  await sleep(600);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'app-petted.png') });
  check('a click on the cat pets it: it stays', (await cat(page).count()) === 1);
  check('…and that click does nothing to the card', (await sel(page)) === piece.id);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await sleep(400);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'app-tag.png') });
  check('a right click on the cat opens its tag, not the card menu', (await tag(page).locator('input').isVisible()) && (await page.locator('[role="menu"]').count()) === 0);

  // a click on the card: reaches the card, and the cat goes
  await st(page, () => window.__store.setState({ selection: [] }));
  await page.mouse.click(piece.x, piece.y);
  check('a click on a piece selects it (not lost)', (await sel(page)) === piece.id, await sel(page));
  check('…and the cat leaves', await gone(page));

  // a click on bare desk beside it
  const at2 = await call(page);
  await page.mouse.click(at2.x, at2.y - 320);
  check('a click on the desk beside it reaches the desk (deselects)', (await sel(page)) === '', await sel(page));
  check('…and the cat leaves', await gone(page));

  // a click on a control
  await call(page);
  await page.click('[data-menu="edit"]');
  check('a click on a menu opens it', (await page.locator('[role="menu"]').count()) > 0);
  check('…and the cat leaves', await gone(page));
  await page.keyboard.press('Escape');
  await sleep(500);

  // typing: the key does its work, the focus stays where it was, the cat leaves
  await page.click('.pk-projname-tag');
  await call(page);
  const focus = () => st(page, () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
  // (calling it through the hook pressed nothing, so the name field still has the keyboard)
  check('the cat does not take the focus', (await focus()) === 'Card name', await focus());
  await page.keyboard.type('Hello');
  check('typing reaches the field', (await page.inputValue('.pk-projname-input')).includes('Hello'));
  check('…and the cat leaves', await gone(page));
  await page.keyboard.press('Escape');

  // drag and drop of a piece begun while it sits
  await call(page);
  const xy = () => st(page, (id) => Math.round(window.__store.getState().project.layers.find((l) => l.id === id).transform.x), piece.id);
  const x0 = await xy();
  await page.mouse.move(piece.x, piece.y);
  await page.mouse.down();
  await page.mouse.move(piece.x + 60, piece.y, { steps: 6 });
  await page.mouse.up();
  check('a drag of a piece works with the cat there', (await xy()) !== x0, `${x0} -> ${await xy()}`);
  check('…and the cat leaves', await gone(page));

  // a dialog takes it away at once, and it does not come while one is open
  await call(page);
  await st(page, () => window.__store.getState().openDialog('export'));
  check('the export dialog: the cat is gone at once', await gone(page, 1500));
  check('it does not come while a dialog is open', (await st(page, () => window.__gluesdayCat.callNow())) === 'busy');
  await st(page, () => window.__store.getState().closeDialog());
  await sleep(800);
  await call(page);
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, -300);
  check('zooming the desk sends it off', await gone(page));
  await page.keyboard.press('Control+0');
  await sleep(800);

  // told to stay away, from the tag
  await call(page);
  await tag(page).getByRole('button', { name: 'Tell it to stay away' }).click();
  check('"Tell it to stay away": it leaves', await gone(page));
  check('…no further visit is timed', !(await st(page, () => window.__gluesdayCat.timed())));
  await ready(page);
  check('…and that is remembered after a restart', !(await st(page, () => window.__gluesdayCat.timed())) && (await st(page, () => localStorage.getItem('gluesday.cat'))) === '0');
  check('…and it is not in the card', !(await st(page, () => JSON.stringify(window.__store.getState().project))).includes('gluesday.cat'));
  const item = await menu(page, /Paper cat may visit/);
  check('View > Paper cat shows it unticked', (await item.getAttribute('aria-checked')) === 'false');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'app-menu.png') });
  await item.click();
  check('…ticking it invites the cat back', await st(page, () => window.__gluesdayCat.timed()));
  await page.keyboard.press('Escape');
  await page.locator('[role="menu"]').first().waitFor({ state: 'detached' }).catch(() => {});
  // called from the menu itself
  await (await menu(page, /Call the cat now/)).click();
  const came = await tag(page).waitFor({ state: 'visible', timeout: 40000 }).then(() => true, () => false);
  check('View > Call the cat now brings it', came, await st(page, () => `status: ${window.__store.getState().ui.status}; canvas: ${document.querySelectorAll('[data-testid="paper-cat"]').length}; dialog: ${window.__store.getState().ui.dialog}`));
  await page.keyboard.press('a');
  await gone(page);

  await ctx.close();
}

// ------------------------------------------------------------------------------------------------ reduced motion
{
  const { ctx, page } = await open({ reducedMotion: 'reduce' });
  check('reduced motion: it does not come by itself', !(await st(page, () => window.__gluesdayCat.timed())));
  const at = await call(page);
  const shot = () => page.screenshot({ clip: { x: at.x - 110, y: at.y - 160, width: 220, height: 180 } });
  const a = await shot();
  await sleep(1500);
  check('…called from the menu it sits there, still', Buffer.compare(a, await shot()) === 0);
  await page.mouse.click(at.x, at.y - 300);
  check('…and is gone at once when the person clicks', await gone(page, 700));
  check('…still no visit is timed', !(await st(page, () => window.__gluesdayCat.timed())));
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------ paw prints (slow)
if (SLOW) {
  const names = (page) => st(page, () => window.__store.getState().project.layers.map((l) => l.name).join(','));
  for (const on of [false, true]) {
    const { ctx, page } = await open();
    await withPiece(page);
    if (on) {
      const item = await menu(page, /glitter paw prints/);
      check('paw prints are off until turned on', (await item.getAttribute('aria-checked')) === 'false');
      await item.click();
    }
    const n = await st(page, () => window.__store.getState().project.layers.length);
    await call(page);
    let walking = false;
    for (let i = 0; i < 80 && (await cat(page).count()); i++) {
      await sleep(1000);
      if (on && !walking && (await tag(page).count()) && !(await tag(page).isVisible())) {
        walking = true;
        await sleep(1800);
        if (SHOTS) await page.screenshot({ path: join(SHOTS, 'app-prints-walking.png') });
      }
    }
    check('it leaves by itself after its stay', (await cat(page).count()) === 0);
    await sleep(2500);
    const m = await st(page, () => window.__store.getState().project.layers.length);
    if (!on) check('prints off: nothing is put on the card', m === n, await names(page));
    else {
      check('prints on: one layer of paw prints', m === n + 1 && (await names(page)).endsWith('Paw prints'), await names(page));
      if (SHOTS) await page.screenshot({ path: join(SHOTS, 'app-prints.png') });
      await page.keyboard.press('Control+z');
      await sleep(800);
      check('one undo takes them away', (await st(page, () => window.__store.getState().project.layers.length)) === n);
    }
    await ctx.close();
  }
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
