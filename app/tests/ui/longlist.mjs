#!/usr/bin/env node
/**
 * The list of pieces on a card of 150 (src/project/__tests__/workedCard.ts), of which it shows four or five: rows far from sight are drawn as
 * no more than their names (ui/panels/listWindow.ts), and nobody may notice. Keys, picks over rows out of sight, dragging far, rolling to a
 * picked piece, folding, searching in the page, what a screen reader is told, the width of the names, the cut of the slips.
 *
 *   node tests/ui/longlist.mjs --base http://127.0.0.1:5173 [--against http://127.0.0.1:5174] [--keep <folder>] [--browser <chromium>]
 *
 * --against: another dev server, with the program as it was; pictures of the list at a dozen places are then compared, pixel by pixel.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), AGAINST = opt('against', '').replace(/\/$/, ''), KEEP = opt('keep', '');
let failed = 0;
const check = (what, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more !== '' && (!ok || typeof more === 'number') ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });

async function open(base) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => check('no error on the page', false, e.message.slice(0, 200)));
  page.on('console', (m) => /flushSync|Maximum update|same key|unique "key"/.test(m.text()) && check('no warning from React', false, m.text().slice(0, 200)));
  await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
  await page.goto(`${base}/?level=all`);
  await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO);
  await page.addStyleTag({ content: '.vp-warm { display: none !important; }' });
  await page.evaluate(async () => {
    window.__engine.frame = () => {};
    // (photos, so that every piece is built and every row has its picture)
    const { layWorkedCard, PHOTOS } = await import('/src/project/__tests__/workedCard.ts'), c = new OffscreenCanvas(400, 300), g = c.getContext('2d');
    for (const [i, id] of PHOTOS.entries()) {
      g.fillStyle = `hsl(${36 * i} 60% 55%)`;
      g.fillRect(0, 0, 400, 300);
      window.__projectIO.assets.registerAsset({ id, kind: 'source', name: id, mime: 'image/png', width: 400, height: 300, createdAt: 0 }, await c.convertToBlob());
    }
    layWorkedCard(window.__store, { mime: 'image/png', width: 400, height: 300 });
  });
  await page.waitForSelector('.lp-tree .lp-row');
  await page.waitForTimeout(3000);
  await page.waitForFunction(() => !window.__engine.getStatus().building, null, { polling: 200, timeout: 120000 });
  await page.waitForTimeout(1500);
  return page;
}
const page = await open(BASE);
const frame = (n = 2) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise((ok) => requestAnimationFrame(() => ok())); }, n);
/** The rows as the card has them, and how the row with the focus and the list stand. */
const rows = () => page.evaluate(async () => { const { visibleRows } = await import('/src/state/groupUi.ts'); const p = window.__store.getState().project; return visibleRows(p).map((r) => ({ id: r.id, depth: r.depth, pos: r.posInSet, of: r.setSize, kind: r.kind, parent: r.parentId })); });
const roll = async (y) => { await page.evaluate((y) => { document.querySelector('.lp-tree').scrollTop = y; }, y); await frame(3); };
const place = () => page.evaluate(() => document.querySelector('.lp-tree').scrollTop);
/** Of a row: is it whole (a picture, a name, buttons), and how much of it is in sight. */
const stands = (id) => page.evaluate((id) => {
  const e = document.querySelector(`.lp-tree [data-node-id="${id}"]`), l = document.querySelector('.lp-tree').getBoundingClientRect();
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { whole: e.classList.contains('lp-row') && !!e.querySelector('.lp-thumb') && !!e.querySelector('.lp-name-text') && !!e.querySelector('.lp-btns'), seen: Math.max(0, Math.min(r.bottom, l.bottom) - Math.max(r.top, l.top)) / r.height, focus: document.activeElement === e };
}, id);
/** Every row in sight is whole. */
const allWhole = () => page.evaluate(() => {
  const l = document.querySelector('.lp-tree').getBoundingClientRect(), k = [];
  for (let y = l.top + 6; y < l.bottom; y += 20) { const e = document.elementFromPoint(l.left + 60, y); if (e?.closest('.lp-block')) k.push(Math.round(y)); }
  return k;
});
const picked = () => page.evaluate(() => [...window.__store.getState().selection]);
const pick = (ids) => page.evaluate((ids) => window.__store.getState().select(ids), ids);
const at = (id) => page.evaluate((id) => { const r = document.querySelector(`.lp-tree [data-node-id="${id}"]`).getBoundingClientRect(); return [r.left + 130, r.top + 14]; }, id);

// ---- the rows, and what a screen reader is told ----
let list = await rows();
const ids = list.map((r) => r.id), told = await page.evaluate(() => [...document.querySelectorAll('.lp-tree [role=treeitem]')].map((e) => [e.dataset.nodeId, +e.getAttribute('aria-level') - 1, +e.getAttribute('aria-posinset'), +e.getAttribute('aria-setsize'), !!e.getAttribute('aria-label')]));
check('every row is on the page, in its order, with its level, place and count', JSON.stringify(told) === JSON.stringify(list.map((r) => [r.id, r.depth, r.pos, r.of, true])), told.length);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Accessibility.enable');
const heard = async () => { const { nodes } = await cdp.send('Accessibility.getFullAXTree'); return nodes.filter((n) => !n.ignored && n.role?.value === 'treeitem').map((n) => n.name?.value); };
const names = await heard();
check('a screen reader finds every row with its name', names.length === list.length && names.every((n) => n && n.length > 3), names.length);
check('of 156 rows few are drawn whole', (await page.locator('.lp-tree .lp-row').count()) <= 24, await page.locator('.lp-tree .lp-row').count());

// ---- keys ----
await page.locator(`.lp-tree [data-node-id="${ids[0]}"]`).evaluate((e) => e.focus());
let lost = 0, bare = 0, unseen = 0;
for (let i = 1; i <= 60; i++) {
  await page.keyboard.press('ArrowDown');
  const s = await stands(ids[i]);
  if (!s?.focus) lost++;
  if (!s?.whole) bare++;
  if (!(s?.seen > 0.95)) unseen++;
}
check('Down sixty times: the focus is on the next row each time, whole and in sight', !lost && !bare && !unseen, { lost, bare, unseen });
await page.keyboard.press('End');
let s = await stands(ids.at(-1));
check('End: the last row has the focus, whole and in sight, at once', s.focus && s.whole && s.seen > 0.95 && !(await allWhole()).length, s);
await page.keyboard.press('Home');
s = await stands(ids[0]);
check('Home: the first row', s.focus && s.whole && s.seen > 0.95 && !(await allWhole()).length, s);
const child = list.findLast((r) => r.parent), g = child.parent;
await page.locator(`.lp-tree [data-node-id="${child.id}"]`).evaluate((e) => e.scrollIntoView({ block: 'center' }));
// (the list flew there: its rows are whole two pictures after it has landed, and only a whole one takes the focus)
await page.waitForSelector(`.lp-tree .lp-row[data-node-id="${child.id}"]`);
await page.locator(`.lp-tree [data-node-id="${child.id}"]`).evaluate((e) => e.focus());
await page.keyboard.press('ArrowLeft');
s = await stands(g);
check('Left in a group: to the row of the group, far above', s.focus && s.whole && s.seen > 0.95, s);
// (the row with the focus is rolled out of sight: a key still finds it)
const kept = await place();
await roll(kept > 4000 ? 0 : 7000);
check('the row with the focus keeps it when it is rolled out of sight', (await stands(g)).focus);
await page.keyboard.press('ArrowDown');
s = await stands(ids[ids.indexOf(g) + 1]);
check('and Down goes on from there', s.focus && s.whole && s.seen > 0.95, s);
await page.keyboard.press('Shift+ArrowDown');
await page.keyboard.press('Shift+ArrowDown');
check('Shift with Down picks more', (await picked()).length >= 2);

// ---- picks across rows out of sight ----
await pick([]);
await roll(0);
const a = ids[2], z = ids[128];
await page.mouse.click(...(await at(a)));
await roll(128 * 53 - 60);
await page.keyboard.down('Shift');
await page.mouse.click(...(await at(z)));
await page.keyboard.up('Shift');
/** What the rule says (a group's row stands for all that is in the group, also below the last row clicked). */
const rule = (from, sel, id, mods) => page.evaluate(async ([from, sel, id, mods]) => { const { pickFromRow } = await import('/src/ui/panels/treeKeys.ts'), { visibleRows } = await import('/src/state/groupUi.ts'), p = window.__store.getState().project; return pickFromRow(p, visibleRows(p), sel, from, id, mods).selection; }, [from, sel, id, mods]);
const same = (x, y) => JSON.stringify([...x].sort()) === JSON.stringify([...y].sort());
const many = await picked();
check('Shift picks everything between, most of it out of sight', many.length > 100 && same(many, await rule(a, [a], z, { shift: true, ctrl: false })), many.length);
check('and the list stays where it was clicked', Math.abs((await place()) - (128 * 53 - 60)) < 2, await place());
const one = ids[130]; // (still in sight: below the list lies the row of the card)
await page.keyboard.down('Control');
await page.mouse.click(...(await at(one)));
await page.keyboard.up('Control');
check('Ctrl adds one, or takes it off', (await picked()).length !== many.length && same(await picked(), await rule(a, many, one, { shift: false, ctrl: true })), (await picked()).length);

// ---- rolling to the row of a picked piece ----
let still = true;
await page.waitForTimeout(300); // (a pick made in the list itself never rolls it)
for (const id of ['s149', 's7', 's80', 's140', 's25', 's0']) {
  await pick([id]);
  await page.waitForTimeout(100);
  s = await stands(id);
  if (!s.whole || s.seen < 0.95 || (await allWhole()).length) (still = false), console.log('    ', id, s, await allWhole());
}
check('the row of a piece picked on the card comes into sight, whole with its neighbours', still);

// ---- groups ----
await pick([]);
await roll(0);
await page.locator(`.lp-tree [data-node-id="${g}"]`).evaluate((e) => e.scrollIntoView({ block: 'center' }));
await frame(3);
const before = await place(), high = await page.evaluate(() => document.querySelector('.lp-tree').scrollHeight);
await page.locator(`.lp-tree [data-node-id="${g}"] .lp-cell-caret button`).click();
await page.waitForTimeout(500);
let now = await rows();
check('a group folds: its rows go, those below come up', now.length === list.length - list.filter((r) => r.parent === g).length && (await page.locator('.lp-tree [role=treeitem]').count()) === now.length && !(await allWhole()).length, now.length);
await page.locator(`.lp-tree [data-node-id="${g}"] .lp-cell-caret button`).click();
await page.waitForTimeout(500);
now = await rows();
check('and opens again, the list as high as before and at the same place', now.length === list.length && (await page.evaluate(() => document.querySelector('.lp-tree').scrollHeight)) === high && Math.abs((await place()) - before) < 2 && !(await allWhole()).length);

// ---- searching in the page ----
// (the browser's own Ctrl+F needs a window, and rolls the list to what it finds; here: that the words are on the page, where their row is)
await roll(0);
const lines = await page.evaluate(() => [...document.querySelectorAll('.lp-tree [role=treeitem]')].map((e) => {
  const t = e.querySelector('.lp-name-text') ?? e, r = document.createRange();
  r.selectNodeContents(t);
  return [t.textContent.trim(), r.getBoundingClientRect().top - e.getBoundingClientRect().top, e.getBoundingClientRect().height];
}));
check('the name of every row is on the page as text, where the row is', lines.length === list.length && lines.every(([t, y, h]) => t.length > 0 && y > 0 && y < 20 && h === 50), lines.length);

// ---- dragging a piece to a far place ----
await page.evaluate(() => getSelection()?.removeAllRanges());
await roll(0);
const drag = ids[1], was = ids.indexOf(drag), l = await page.evaluate(() => { const r = document.querySelector('.lp-tree').getBoundingClientRect(); return { x: r.left + 130, top: r.top, bottom: r.bottom }; });
await page.mouse.move(...(await at(drag)));
await page.mouse.down();
await page.mouse.move(l.x, l.top + 90, { steps: 5 });
let lowest = 0, line = 0, blocked = 0;
for (let i = 0; i < 300 && lowest < 2600; i++) {
  await page.mouse.move(l.x + (i % 2), l.bottom - 5 - (i % 3));
  await page.waitForTimeout(16);
  lowest = Math.max(lowest, await place());
  if (await page.locator('.lp-tree .lp-dropline').count()) line++;
  blocked += (await allWhole()).length ? 1 : 0;
}
check('a piece held at the lower edge: the list rolls by itself, and shows where it would land', lowest > 1000 && line > 10, { lowest, line, blocked });
await page.mouse.move(l.x, l.top + 90, { steps: 4 });
await page.waitForTimeout(80);
await page.mouse.up();
await page.waitForTimeout(400);
now = await rows();
const landed = now.findIndex((r) => r.id === drag);
check('and it lands there', landed > was + 15, landed);
await page.evaluate(() => window.__store.getState().undo());

// ---- names ----
await pick([]);
await page.waitForTimeout(400);
const narrow = await page.evaluate(async () => {
  const l = document.querySelector('.lp-tree'), out = {};
  for (let y = 0; y < l.scrollHeight; y += 150) {
    l.scrollTop = y;
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    for (const e of l.querySelectorAll('.lp-row:not(.is-group)')) { const d = +e.dataset.depth, w = e.querySelector('.lp-name').getBoundingClientRect().width; out[d] = Math.min(out[d] ?? 999, w); }
  }
  // (the bar of the list, which only a browser with a window shows, takes its width from the names)
  const bar = l.getBoundingClientRect().width - l.clientWidth;
  return Object.values(out).map((w) => w + bar);
});
check('the names keep their room: 82 px, 72 in a group', narrow[0] >= 82 && narrow[1] >= 72, narrow);

// ---- many pieces at once: the list comes one picture after the card (ui/panels/listLater.ts) ----
await pick(ids.slice(0, 1));
await roll(0);
{
  const was = (await rows()).length;
  await pick((await rows()).map((r) => r.id).filter((id) => /^s\d+$/.test(id)).slice(0, 20));
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const n = (window.__n = []), look = () => { const p = window.__store.getState().project.layers.length, l = document.querySelectorAll('.lp-tree [role=treeitem]').length, m = document.querySelectorAll('.lp-tree [aria-selected=true]').length; n.push([p, l, m]); if (n.length < 90) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await page.keyboard.press('Control+v');
  await page.waitForFunction(() => window.__n.length >= 90);
  const seen = await page.evaluate(() => window.__n), now = seen.at(-1), from = seen.findIndex((x) => x[0] === now[0]), till = seen.findIndex((x) => x[1] === now[1]);
  check('twenty pasted pieces: each picture has the whole old list or the whole new one', now[1] === was + 20 && now[2] === 20 && seen.every((x) => x[1] === was ? x[2] === 20 : x[1] === was + 20 && x[2] === 20), JSON.stringify([...new Set(seen.map(String))]));
  // (one picture after it in the program as it is shipped; a development server is slower, and more pictures pass while React draws)
  // (0: both came between two pictures that this script saw; the one before says that no picture had half of each)
check('... the new one a few pictures after the card at most', till >= from && from >= 0 && till - from <= 5, till - from);
  const top = (await rows())[0].id;
  // (to the row of the piece that is first in the pick, as ever)
  const lead = await stands((await picked())[0]);
  check('... and the list has rolled to them, every row in sight whole', lead?.whole && lead.seen > 0.9 && (await allWhole()).length === 0, JSON.stringify(lead));
  // (a key that goes to a row that came in this very moment)
  await page.evaluate(() => window.__store.getState().undo());
  await page.waitForTimeout(500);
  const first = (await rows())[0].id;
  await page.evaluate((id) => document.querySelector(`.lp-tree [data-node-id="${id}"]`).focus(), first);
  const went = await page.evaluate(async () => {
    const k = (type, key) => document.activeElement.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    window.__store.getState().redo();
    await null; // (React has drawn the card's new state by then, the list waits)
    const waits = document.querySelectorAll('.lp-tree [role=treeitem]').length;
    k('keydown', 'Home');
    if (document.querySelectorAll('.lp-tree [role=treeitem]').length !== waits + 20) return 'the list did not wait, or did not catch up';
    return document.activeElement?.dataset?.nodeId;
  });
  check('... a key in the same moment gets to a row that has just come', went === top, `${went}, not ${top}`);
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__store.getState().undo());
  await page.waitForTimeout(600);
}

// ---- at rest ----
let moved = 0;
for (const y of [0, 1000, 3333, 5210, 99999]) {
  await roll(y);
  await page.waitForTimeout(150);
  moved += await page.evaluate(async () => { const l = document.querySelector('.lp-tree'); let n = 0; const f = () => n++, w = new MutationObserver((m) => (n += m.length)); l.addEventListener('scroll', f); w.observe(l, { childList: true, subtree: true }); await new Promise((ok) => setTimeout(ok, 400)); l.removeEventListener('scroll', f); w.disconnect(); return n; });
}
check('a list that is left alone stays still', moved === 0, moved);

// ---- the same picture as before ----
if (AGAINST) {
  // (the page above has been worked on)
  await page.close();
  const fresh = await open(BASE), other = await open(AGAINST);
  if (KEEP) mkdirSync(KEEP, { recursive: true });
  const shoot = async (p) => {
    await p.mouse.move(400, 500);
    const out = [];
    for (const [sel, y] of [[[], 0], [[], 700], [[], 1501], [[], 2650], [[], 4000], [[], 5555], [[], 7000], [[], 99999], [['s149'], 0], [['s80'], 'its'], [['s21', 's22', 's23'], 'its'], ['all', 3000]]) {
      await p.evaluate((sel) => { const s = window.__store.getState(); document.activeElement?.blur?.(); s.select(sel === 'all' ? s.project.layers.map((l) => l.id) : sel); }, sel);
      await p.waitForTimeout(300);
      if (y !== 'its') await p.evaluate((y) => { document.querySelector('.lp-tree').scrollTop = y; }, y);
      await p.waitForTimeout(700);
      out.push({ what: `${sel === 'all' ? 'all' : sel.join(' ') || 'nothing'} picked, at ${await p.evaluate(() => Math.round(document.querySelector('.lp-tree').scrollTop))}`, png: await p.locator('.lp-tree').screenshot() });
    }
    return out;
  };
  const [is, had] = [await shoot(fresh), await shoot(other)], judge = await (await browser.newContext()).newPage();
  for (let i = 0; i < is.length; i++) {
    const d = await judge.evaluate(async ([a, b]) => {
      const px = async (s) => { const m = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d'); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height); };
      const x = await px(a), y = await px(b);
      if (x.width !== y.width || x.height !== y.height) return -1;
      let n = 0;
      for (let k = 0; k < x.data.length; k += 4) if (Math.max(Math.abs(x.data[k] - y.data[k]), Math.abs(x.data[k + 1] - y.data[k + 1]), Math.abs(x.data[k + 2] - y.data[k + 2])) > 8) n++;
      return n;
    }, [is[i].png.toString('base64'), had[i].png.toString('base64')]);
    // (a slanted edge is smoothed a little differently on either side of the browser's own tiles, 256 px wide, and those lie elsewhere now)
    check(`the same picture: ${is[i].what}`, is[i].what === had[i].what && d >= 0 && d <= 12, `${d} pixels differ; before: ${had[i].what}`);
    if (KEEP && d) for (const [n, p] of [['new', is], ['old', had]]) writeFileSync(join(KEEP, `${i}-${n}.png`), p[i].png);
  }
}
console.log(failed ? `\n${failed} failed` : '\nall well');
await browser.close();
process.exit(failed ? 1 : 0);
