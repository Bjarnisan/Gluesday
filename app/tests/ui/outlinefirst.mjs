#!/usr/bin/env node
/**
 * A pick shows its outline first and the properties one frame later (src/ui/panels/panelPick.ts): that this never shows, or changes,
 * the wrong piece. Real app, headless Edge, no graphics card needed.
 *
 *   node tests/ui/outlinefirst.mjs --base http://127.0.0.1:5277
 *
 * --base is a test build or the dev server. PASS or FAIL per check; exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';

const i = process.argv.indexOf('--base'), BASE = (i > 0 ? process.argv[i + 1] : 'http://127.0.0.1:5173').replace(/\/$/, '');
let fails = 0;
const check = (name, ok, more = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${more}`}`); };

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
await page.addInitScript(() => {
  // what each picture of the page shows: the kind of piece the properties are about, and the outline
  const T = (window.__t = { on: false, frames: [], kind: () => document.querySelector('.rp-props .pp-kind-note')?.textContent ?? '', outline: () => document.querySelector('.vp-overlay')?.innerHTML.length ?? 0 });
  const tick = () => { requestAnimationFrame(tick); if (T.on) T.frames.push([T.kind(), T.outline()]); };
  requestAnimationFrame(tick);
});
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
const S = (fn, arg) => page.evaluate(fn, arg);
/** Three pictures on (without a graphics card one may take half a second). */
const rest = () => S(() => new Promise((ok) => { let n = 3; const f = () => (n-- ? requestAnimationFrame(f) : setTimeout(ok, 100)); f(); }));

// the properties are made ready in a free moment: nobody sees that
await S(() => { window.__t.on = true; });
await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing; }, null, { timeout: 120000 });
await page.waitForTimeout(4000);
const idle = await S(() => { const f = window.__t.frames.splice(0); return { n: f.length, seen: [...new Set(f.map((x) => x[0]))], focus: document.activeElement?.tagName }; });
check('nothing picked: no picture shows properties of a piece while they are made ready', idle.n > 5 && idle.seen.join() === '' && idle.focus === 'BODY', JSON.stringify(idle));

const pieces = await S(() => { const s = window.__store.getState(), u = s.ui, r = window.__engine.canvas.getBoundingClientRect(); return s.project.layers.map((l) => ({ id: l.id, kind: l.kind, name: l.name, at: l.transform && [r.x + u.panX + l.transform.x * u.zoom, r.y + u.panY + l.transform.y * u.zoom] })); });
const good = [];
for (const p of pieces.filter((p) => p.at && ['shape', 'image', 'text'].includes(p.kind)).reverse()) {
  await S(() => window.__store.getState().select([]));
  await page.mouse.click(...p.at);
  if ((await S(() => window.__store.getState().selection.join())) === p.id) good.push(p);
}
const a = good[0], b = good.find((p) => p.kind !== a.kind), same = good.find((p) => p !== a && p.kind === a.kind) ?? pieces.find((p) => p.kind === a.kind && p.id !== a.id);
const kinds = await S(async ([a, b]) => { const out = []; for (const id of [a, b]) { window.__store.getState().select([id]); await new Promise((r) => setTimeout(r, 300)); out.push(window.__t.kind()); } return out; }, [a.id, b.id]);
const pick = async (id) => { await S((id) => window.__store.getState().select(id ? [id] : []), id); await rest(); };

await pick(a.id);
await page.mouse.move(...b.at);
await rest();
await S(() => { window.__t.frames.length = 0; });
await page.mouse.down(); await rest(); await page.mouse.up();
let f = await S(() => window.__t.frames.splice(0));
const first = f.findIndex((x) => x[1] !== f[0][1]), order = f.map((x) => x[0]).filter((k, n, l) => n === 0 || k !== l[n - 1]);
check('a click on another piece: the properties go from the one to the other, with nothing between', order.join() === kinds.join() || order.join() === kinds[1], order.join(' > '));
check('and never before the outline', f.findIndex((x) => x[0] === kinds[1]) >= Math.max(0, first), JSON.stringify(f.slice(0, 6)));

for (const type of ['pointermove', 'pointerdown', 'focusin', 'keydown']) {
  await pick(a.id);
  const k = await S(([id, type]) => {
    const el = document.querySelector('.rp-props .pp-kind-note'), E = type === 'keydown' ? KeyboardEvent : type === 'focusin' ? FocusEvent : PointerEvent;
    window.__store.getState().select([id]);
    const before = window.__t.kind();
    el.dispatchEvent(new E(type, { bubbles: true, cancelable: true, key: 'a' }));
    return [before, window.__t.kind()];
  }, [b.id, type]);
  check(`${type} in the properties in that very moment: they are those of the piece picked now`, k.join() === kinds.join(), k.join(' > '));
}

if (same) {
  await pick(a.id);
  const r = await S(([a, same]) => {
    const get = (id) => window.__store.getState().project.layers.find((l) => l.id === id), el = document.querySelector('.rp-props input[type=range], .rp-props [role=slider]');
    const was = get(a), other = get(same);
    el.focus();
    window.__store.getState().select([same]);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    return { old: get(a) === was, now: get(same) === other, there: el.isConnected };
  }, [a.id, same.id]);
  check('a key for a slider of the piece before changes nothing of that piece', r.old && !r.there, JSON.stringify(r));
}

// a press that turns into a drag at once: from where it was pressed, to where it is let go
await pick(null);
const place = (id) => S((id) => { const s = window.__store.getState(), t = s.project.layers.find((l) => l.id === id).transform; return [t.x * s.ui.zoom, t.y * s.ui.zoom]; }, id);
const star = pieces.find((p) => p.name === 'Gold star'), p0 = await place(star.id); // (nothing holds it: it slides)
await page.mouse.move(...star.at);
await page.mouse.down();
for (let n = 1; n <= 6; n++) await page.mouse.move(star.at[0] + n * 13, star.at[1] + n * 7);
await page.mouse.up();
await rest();
const p1 = await place(star.id), by = [p1[0] - p0[0], p1[1] - p0[1]];
check('a drag that begins with the pick moves the piece as far as the hand', Math.abs(by[0] - 78) < 9 && Math.abs(by[1] - 42) < 9, by.map((v) => v.toFixed(1)).join());
check('and the properties are of that piece', (await S(() => window.__t.kind())) === 'Paper shape');

const shape = await S(() => { window.__t.frames.length = 0; return window.__t.kind(); });
await page.keyboard.press('Delete');
await rest();
f = await S(() => window.__t.frames.splice(0));
check('deleted: no picture without the outline still has the properties', !f.some((x) => x[0] === shape && x[1] !== f[0][1]), JSON.stringify(f.slice(0, 5)));
await page.keyboard.press('Control+z');
await rest();
const back = await S(() => [window.__store.getState().selection.length ? 1 : 0, window.__t.kind() ? 1 : 0]);
check('undo: the properties are of what is picked then', back[0] === back[1], back.join());

// the list, by mouse and by keyboard
await pick(a.id);
await page.locator(`[data-node-id="${b.id}"]`).click();
await rest();
check('picked in the list', (await S(() => window.__t.kind())) === kinds[1]);
const focus = await S(() => document.activeElement?.closest?.('[data-node-id]')?.getAttribute('data-node-id') ?? '');
// (after a click the arrows belong to the card; reached by Tab they are the list's)
await page.locator(`[data-node-id="${a.id}"]`).focus();
await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
await rest();
const key = await S(() => ({ sel: window.__store.getState().selection.join(), at: document.activeElement?.closest?.('[data-node-id]')?.getAttribute('data-node-id') ?? '' }));
check('by keyboard: the row keeps the focus and is what is picked', focus === b.id && !!key.at && key.sel === key.at && key.at !== a.id, JSON.stringify({ focus, ...key }));

// words: the text box is ready to write in, and what is typed goes into the piece picked
const words = pieces.filter((p) => p.kind === 'text');
if (words.length) {
  await pick(a.id);
  await S((id) => window.__store.getState().select([id]), words[0].id);
  await page.locator('.rp-props textarea').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type('xy');
  await rest();
  check('typed at once: into the words picked', await S((id) => window.__store.getState().project.layers.find((l) => l.id === id).text.includes('xy'), words[0].id));
}
check('no errors in the page', !errors.length, errors.join(' | ').slice(0, 300));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
