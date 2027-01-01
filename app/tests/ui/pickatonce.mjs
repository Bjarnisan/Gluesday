#!/usr/bin/env node
/**
 * A piece that was just laid down is picked at once, before the worker has cut it: by a click, by a marquee and in the list of pieces, and
 * the line round it becomes the cut line when that is there (src/engine/planned.ts). The cutting is held back here for as long as needed.
 *
 *   node tests/ui/pickatonce.mjs --base http://127.0.0.1:5277 [--shots <folder>]
 *
 * --base is a test build or the dev server. No graphics card needed. PASS or FAIL per check; exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://127.0.0.1:5173').replace(/\/$/, ''), SHOTS = arg('--shots', null);
let fails = 0;
const check = (name, ok, more = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${more}`}`); };

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
const S = (fn, a) => page.evaluate(fn, a);
const ready = () => page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.building && !s.warming; }, null, { timeout: 120000 });
await ready();
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };

// two of the card's own pieces laid down once more, a photo and a shape, with the cutting held back
const made = await S(() => {
  const b = window.__engine.builder, build = b.build.bind(b), st = window.__store.getState(), p = st.project, k = p.canvas.dpi / 25.4;
  let go; const gate = new Promise((ok) => (go = ok));
  window.__go = go;
  b.build = async (...a) => { await gate; return build(...a); };
  const photo = p.layers.find((l) => l.kind === 'image' && l.maskAssetId), big = p.layers.find((l) => l.kind === 'image'), shape = p.layers.find((l) => l.kind === 'shape');
  const lay = (l, id, x, y, scale) => ({ ...structuredClone(l), id, name: id, seed: 77, locked: false, transform: { ...l.transform, x, y, scale, rotation: 0.2 } });
  // (both on top of the largest photo: what is under them must not be picked)
  const on = big.transform, news = [lay(photo, 'new photo', on.x, on.y, photo.transform.scale), lay({ ...shape, shape: 'heart', width: 25 * k, height: 25 * k }, 'new heart', p.canvas.widthPx - 20 * k, p.canvas.heightPx - 20 * k, 1)];
  st.updateProject((d) => void d.layers.push(...news), { label: 'Two more' });
  st.select([]);
  const u = st.ui, r = window.__engine.canvas.getBoundingClientRect();
  return news.map((l) => ({ id: l.id, at: [r.x + u.panX + l.transform.x * u.zoom, r.y + u.panY + l.transform.y * u.zoom], mm: k * u.zoom }));
});
await page.waitForTimeout(400);
const held = () => S((ids) => ids.every((id) => !window.__engine.builder.latest(id)), made.map((m) => m.id));
const picked = () => S(() => window.__store.getState().selection.join());
const line = () => S(() => document.querySelector('.vp-sel path')?.getAttribute('d') ?? '');
const lines = {};
for (const m of made) {
  await S(() => window.__store.getState().select([]));
  await page.mouse.click(...m.at);
  await page.waitForTimeout(150);
  check(`a click on the ${m.id} picks it before it is cut`, (await picked()) === m.id && (await held()), await picked());
  lines[m.id] = await line();
  check(`and draws a line round it`, lines[m.id].length > 200, `${lines[m.id].length} letters`);
  await shot(`${m.id} held`);
}
// a marquee from the empty table over the heart's corner of the card
await S(() => window.__store.getState().select([]));
const h = made[1], from = [h.at[0] + 30 * h.mm, h.at[1] + 30 * h.mm];
await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(h.at[0] + 5 * h.mm, h.at[1] + 5 * h.mm, { steps: 4 }); await page.mouse.up();
check('a marquee picks it before it is cut', (await picked()).split(',').includes('new heart') && (await held()), await picked());
// the list of pieces
await S(() => window.__store.getState().select([]));
await page.getByText('new heart', { exact: true }).first().click();
await page.waitForTimeout(150);
check('the list of pieces picks it before it is cut, with its line on the card', (await picked()) === 'new heart' && (await line()).length > 200 && (await held()), await picked());
// it can be moved at once
await page.mouse.move(...h.at); await page.mouse.down(); await page.mouse.move(h.at[0] - 40, h.at[1] - 40, { steps: 5 }); await page.mouse.up();
const moved = await S(() => { const s = window.__store.getState(), l = s.project.layers.find((x) => x.id === 'new heart'); return [l.transform.x, l.transform.y]; });
await S(() => window.__go());
await page.waitForFunction((ids) => ids.every((id) => window.__engine.builder.latest(id)), made.map((m) => m.id), { timeout: 60000 });
await page.waitForTimeout(500);
check('it is dragged before it is cut, and stays there', await S(([x, y]) => { const s = window.__store.getState(), l = s.project.layers.find((q) => q.id === 'new heart'), k = s.ui.zoom; return l.transform.x === x && x * k < s.project.canvas.widthPx * k - 30; }, moved));
check('cut: the line is the cut line', (await line()).length > 200 && (await line()) !== lines['new heart']);
await shot('new heart cut');
check('no errors on the page', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
