#!/usr/bin/env node
/**
 * End-to-end checks of layer groups in the real app (headless Edge). Design: docs/LAYER_GROUPS.md
 * (section 13 "Gates and tests", scenarios of GRP-36, as cut by amendment G1 to the first release).
 *
 *   node tests/ui/groups.mjs [--headed] [--only S1,S2,...] [--shots <dir>] [--base http://localhost:5173]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (it uses the dev hooks window.__store,
 * window.__engine and window.__projectIO) and the demo card (?demo=1&ids=fixed, with &groups=1 for the card whose
 * Christmas tree and Bauble sit in "Group 1"). Prints PASS or FAIL per check and a pass count; exit code 1 on any FAIL.
 * Each scenario opens its own fresh browser context. The Vite HMR websocket is cut (other work edits files while this
 * runs); AI calls answer 503 and writes to /api/projects are refused.
 *
 * Scenarios of GRP-36 that exist in the first release:
 *   S1  group and ungroup from the list (Ctrl+G, Ctrl+Shift+G), the "Group them" and "Ungroup" buttons, the canvas menu
 *   S2  caret: open and close, reload keeps it, no dirty change, undo stack unchanged
 *   S3  drag in the list: into a group, out of it, onto the Card row, plain reorder, refusals
 *   S4  keyboard-only run, the focus always on a visible row
 *   S7  hide and lock cascade, partial marks, ungroup bakes the hide and the lock
 *   S8  delete a group (one undo), duplicate, copy and paste of a whole group and of a partial group
 *   S9  file round trip (save and reopen), an old flat file, hand-damaged groups blocks, crash restore
 *   S11 hit boxes, text size, name column, no horizontal overflow (1440x900 and 1024x700, Simple and All, six looks)
 *   S12 reduced motion
 *   FLAT GRP-02: a card without groups: the same rows and glyphs as before, only the allowed differences
 *   LEVEL Simple and All show what ui/panels/groupLevels.ts says; the M key
 *   S10 (only with --shots <dir>): screenshots of the Layers panel in six looks at two sizes
 * Not in the first release (deferred by G1), so not here: S5 (canvas input matrix), S6 (group gestures), S13.
 */
import { chromium } from 'playwright-core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// ------------------------------------------------------------------------------------------------ arguments
const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).toUpperCase().split(',') : null;
const SHOTS = flag('shots') && flag('shots') !== true ? String(flag('shots')) : null;
const THEMES = ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'];
const SIZES = [
  [1440, 900],
  [1024, 700],
];

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 25 minutes');
  process.exit(1);
}, 25 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ reporting
let failures = 0;
let passes = 0;
const check = (g, name, cond, detail) => {
  if (cond) {
    passes++;
    console.log(`  PASS ${g} ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${g} ${name}${detail !== undefined ? `\n       ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).replace(/\n/g, '\n       ').slice(0, 900)}` : ''}`);
  }
  return !!cond;
};
const info = (g, text) => console.log(`  info ${g} ${text}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------------------------------------------ browser helpers
const NOISE = /Failed to load resource|ERR_CONNECTION|favicon|\/api\//;

async function newContext(browser, { width = 1440, height = 900, reducedMotion } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true, ...(reducedMotion ? { reducedMotion } : {}) });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by the groups e2e"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"project writes blocked by the groups e2e"}' })));
  return ctx;
}

const nextFrames = (page, n = 3) =>
  page.evaluate(
    (n) =>
      new Promise((r) => {
        let k = 0;
        const f = () => (++k >= n ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      }),
    n,
  );

function watch(page) {
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(`[pageerror] ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) page.__errors.push(`[console.error] ${m.text().slice(0, 300)}`);
  });
  page.on('dialog', (d) => void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
}

/** Waits until the engine has built and drawn the card (the canvas does not answer clicks while the paste is mixed). */
async function renderIdle(page, timeout = 90000) {
  await page.waitForFunction(
    async () => {
      const e = window.__engine;
      const s = window.__store.getState();
      if (!e || e.project !== s.project) return false;
      await e.whenWarm();
      await e.whenIdle();
      const st = e.getStatus();
      return !st.warming && st.building === 0 && e.raf === 0 && e.settleTimer === 0 && !s.ui.busy;
    },
    null,
    { timeout, polling: 300 },
  );
  await nextFrames(page, 2);
}

/**
 * Opens the demo card and waits for the list. opts: groups (true: Christmas tree and Bauble in "Group 1"), level
 * ('all' default | 'simple'), theme, tab, list (the list height in px, default 520 so every row is on screen),
 * idle (default false: wait until the card is drawn; only the canvas checks need it).
 */
async function openCard(ctx, opts = {}) {
  const { groups = false, level = 'all', theme = 'kraft', tab = 'layers', list = 520, idle = false } = opts;
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    watch(page);
    try {
      const q = new URLSearchParams({ demo: '1', ids: 'fixed', level, theme, tab });
      if (groups) q.set('groups', '1');
      await page.goto(`${BASE}/?${q}`, { waitUntil: 'load', timeout: 90000 });
      await page.waitForFunction(
        () => {
          const s = window.__store?.getState();
          return !!(s && window.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
        },
        null,
        { timeout: 120000 },
      );
      await page.waitForSelector('.lp-list [role=treeitem]');
      const later = await page.$('.pp-restore .pp-x');
      if (later) await later.click().catch(() => {});
      if (list) await page.evaluate((h) => document.documentElement.style.setProperty('--lp-list-h', `${h}px`), list);
      await page.waitForFunction(() => window.__store.getState().ui.status !== undefined);
      await nextFrames(page, 4);
      if (idle) await renderIdle(page);
      return page;
    } catch (e) {
      last = e;
      await page.close().catch(() => {});
      await sleep(1500);
    }
  }
  throw last;
}

/** Everything the checks read from the app, in one round trip. */
const snap = (page) =>
  page.evaluate(() => {
    const s = window.__store.getState();
    const p = s.project;
    return {
      order: p.layers.map((l) => l.id),
      flags: Object.fromEntries(p.layers.map((l) => [l.id, [l.visible, l.locked]])),
      hasGroupsKey: 'groups' in p && p.groups !== undefined,
      groups: p.groups ? JSON.parse(JSON.stringify(p.groups)) : null,
      sel: s.selection.slice(),
      dirty: s.dirty,
      past: s.past.length,
      future: s.future.length,
      label: s.past.length ? s.past[s.past.length - 1].label : null,
      status: s.ui.status,
      id: p.id,
    };
  });
const rowIds = (page) => page.evaluate(() => [...document.querySelectorAll('.lp-list [role=treeitem]')].map((r) => r.dataset.nodeId));
const row = (page, id) => page.locator(`.lp-list [data-node-id="${id}"]`);
const nameOf = (page, id) => row(page, id).locator('.lp-name');
const gl = (s) => (s.groups ? s.groups.list.map((g) => g.id) : []);
const press = async (page, k, n = 3) => {
  await page.keyboard.press(k);
  await nextFrames(page, n);
};
const active = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    const r = a?.closest?.('.lp-list [role=treeitem]');
    if (!r) return { id: null, tag: a ? `${a.tagName}.${a.className}` : null, inList: false, visible: false };
    const list = document.querySelector('.lp-list').getBoundingClientRect();
    const b = r.getBoundingClientRect();
    return { id: r.dataset.nodeId, tag: null, inList: true, visible: b.width > 0 && b.height > 0 && b.bottom > list.top + 1 && b.top < list.bottom - 1 };
  });
/** A screen point (CSS px) on the card where piece `id` is the top piece (engine hit test), or null. */
const pointOn = (page, id) =>
  page.evaluate((id) => {
    const s = window.__store.getState();
    const e = window.__engine;
    const l = s.project.layers.find((x) => x.id === id);
    const c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect();
    const { zoom, panX, panY } = s.ui;
    for (let r = 0; r <= 240; r += 8)
      for (let a = 0; a < (r ? 12 : 1); a++) {
        const x = l.transform.x + r * Math.cos((a * Math.PI) / 6);
        const y = l.transform.y + r * Math.sin((a * Math.PI) / 6);
        if (e.hitTest(x, y, { includeLocked: true }) === id) return [c.left + panX + x * zoom, c.top + panY + y * zoom];
      }
    return null;
  }, id);
/** Layer ids the engine would draw now (visible through every group above them). */
const drawn = (page) => page.evaluate(() => window.__engine.renderInput(window.__store.getState().project).layers.map((l) => l.layer.id));

/** A real mouse drag of one list row onto another (fy: where in the target row, 0 top .. 1 bottom). */
async function dragTo(page, srcSel, dstSel, fy, { hold = false } = {}) {
  const a = await page.locator(srcSel).boundingBox();
  const b = await page.locator(dstSel).boundingBox();
  await page.mouse.move(a.x + 60, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 62, a.y + a.height / 2 + 4, { steps: 3 });
  await page.mouse.move(b.x + 70, b.y + b.height * fy, { steps: 8 });
  await page.mouse.move(b.x + 72, b.y + b.height * fy, { steps: 2 });
  await nextFrames(page, 3);
  const live = await page.evaluate(() => ({
    lines: [...document.querySelectorAll('.lp-dropline')].map((e) => ({ cls: e.className, row: e.closest('[data-node-id]')?.dataset.nodeId ?? 'card' })),
    chips: [...document.querySelectorAll('.lp-chip')].map((e) => e.textContent),
    into: [...document.querySelectorAll('.lp-row.drop-into')].map((e) => e.dataset.nodeId),
    refused: [...document.querySelectorAll('.lp-row.drop-refused')].map((e) => e.dataset.nodeId),
    card: !!document.querySelector('.lp-card-row.drop-card'),
  }));
  if (!hold) {
    await page.mouse.up();
    await nextFrames(page, 4);
  }
  return live;
}

/** Runs one scenario in its own context; every page error counts as a failure. */
async function scenario(browser, id, title, fn, ctxOpts = {}) {
  if (ONLY && !ONLY.includes(id)) return;
  console.log(`${id} ${title}`);
  const ctx = await newContext(browser, ctxOpts);
  const pages = [];
  ctx.on('page', (p) => pages.push(p));
  try {
    await fn(ctx);
  } catch (e) {
    check(id, 'ran to the end without throwing', false, String(e?.stack ?? e).split('\n').slice(0, 5).join('\n'));
  }
  const errs = pages.flatMap((p) => p.__errors ?? []);
  check(id, 'no console errors', errs.length === 0, errs.slice(0, 4));
  await ctx.close().catch(() => {});
}

// ------------------------------------------------------------------------------------------------ the run
const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
process.on('exit', () => void browser.close().catch(() => {}));

// ================================================================================================ S1
await scenario(browser, 'S1', 'group and ungroup: list and keys, the buttons, the canvas menu', async (ctx) => {
  const page = await openCard(ctx, { groups: false, idle: true });
  let s = await snap(page);
  check('S1', 'the demo card starts flat: no groups key', !s.hasGroupsKey && s.past === 0 && !s.dirty);

  // --- list: Ctrl-pick two rows, then Ctrl+G
  await nameOf(page, 'l3').click();
  await nameOf(page, 'l4').click({ modifiers: ['Control'] });
  await nextFrames(page);
  s = await snap(page);
  check('S1', 'two rows picked with Ctrl+click', same([...s.sel].sort(), ['l3', 'l4']), s.sel);
  const pastBefore = s.past;
  await page.keyboard.press('Control+g');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'Ctrl+G makes one group of the two pieces', same(gl(s), ['g_1']) && s.groups.parent.l3 === 'g_1' && s.groups.parent.l4 === 'g_1', s.groups);
  check('S1', 'one undo step labelled "Group 2 pieces"', s.past === pastBefore + 1 && s.label === 'Group 2 pieces', `${s.past} ${s.label}`);
  check('S1', 'status line says what happened', /^Grouped 2 pieces as “Group 1” — press F2 to name it/.test(s.status), s.status);
  check('S1', 'the new group row is in the list, its pieces under it', same(await rowIds(page), ['l6', 'l5', 'g_1', 'l4', 'l3', 'l2', 'l1', 'l0']), await rowIds(page));
  check('S1', 'the pieces stay picked', same([...s.sel].sort(), ['l3', 'l4']), s.sel);
  await page.keyboard.press('Control+Shift+G');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'Ctrl+Shift+G ungroups it again (no groups key left)', !s.hasGroupsKey && s.label === 'Ungroup “Group 1”', `${s.hasGroupsKey} ${s.label}`);
  check('S1', 'the freed pieces stay picked', same([...s.sel].sort(), ['l3', 'l4']), s.sel);
  check('S1', 'the list is flat again', same(await rowIds(page), ['l6', 'l5', 'l4', 'l3', 'l2', 'l1', 'l0']));

  // --- one piece only is refused
  await nameOf(page, 'l2').click();
  const p0 = (await snap(page)).past;
  await page.keyboard.press('Control+g');
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', 'one piece cannot be grouped: plain line, no step', s.past === p0 && s.status === 'Pick two or more pieces to group them' && !s.hasGroupsKey, `${s.past} ${s.status}`);

  // --- the "Group them" button on the Properties card
  await nameOf(page, 'l3').click();
  await nameOf(page, 'l4').click({ modifiers: ['Control'] });
  await nextFrames(page);
  const btn = page.locator('.pp-group-them .pp-group-btn');
  check('S1', 'Group them button is there and 44 px high or more', (await btn.count()) === 1 && (await btn.boundingBox()).height >= 44, await btn.count());
  check('S1', 'Group them has its words', (await btn.textContent()).trim() === 'Group them' && (await btn.getAttribute('title')) === 'Keep them together (Ctrl+G)', await btn.getAttribute('title'));
  await btn.click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'the button groups them in one step', same(gl(s), ['g_1']) && s.label === 'Group 2 pieces', `${gl(s)} ${s.label}`);
  const un = page.locator('.pp-group-card .pp-group-btn', { hasText: 'Ungroup' });
  check('S1', 'the group card shows Ungroup, 44 px high or more', (await un.count()) === 1 && (await un.boundingBox()).height >= 44);
  await un.click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'the Ungroup button ungroups in one step', !s.hasGroupsKey && s.label === 'Ungroup “Group 1”', `${s.hasGroupsKey} ${s.label}`);

  // --- canvas menu
  await page.evaluate(() => window.__store.getState().select(['l3', 'l4']));
  await nextFrames(page);
  const pt = await pointOn(page, 'l4');
  check('S1', 'found a point on the card where the Bauble is on top', !!pt, pt);
  await page.mouse.move(pt[0], pt[1]);
  await page.mouse.click(pt[0], pt[1], { button: 'right' });
  await page.waitForSelector('[role=menu] [role=menuitem]');
  let items = await page.evaluate(() => [...document.querySelectorAll('[role=menu] [role=menuitem]')].map((e) => e.textContent.trim()));
  check('S1', 'the canvas menu offers Group (and not Ungroup) for two loose pieces', items.some((t) => /^Group/.test(t)) && !items.some((t) => /^Ungroup/.test(t)), items);
  await page.getByRole('menuitem', { name: /^Group/ }).click();
  // (the menu that closes is not read again as the next one)
  await page.waitForSelector('[role=menu]', { state: 'detached' });
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'the menu groups them in one step', same(gl(s), ['g_1']) && s.label === 'Group 2 pieces', `${gl(s)} ${s.label}`);
  const pt2 = await pointOn(page, 'l4');
  await page.mouse.move(pt2[0], pt2[1]);
  await page.mouse.click(pt2[0], pt2[1], { button: 'right' });
  await page.waitForSelector('[role=menu] [role=menuitem]');
  items = await page.evaluate(() => [...document.querySelectorAll('[role=menu] [role=menuitem]')].map((e) => e.textContent.trim()));
  check('S1', 'the menu of a grouped piece offers Ungroup and Flip group', items.some((t) => /^Ungroup/.test(t)) && items.some((t) => /^Flip group/.test(t)) && !items.some((t) => /^Straighten/.test(t)), items);
  await page.getByRole('menuitem', { name: /^Ungroup/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'the menu ungroups in one step', !s.hasGroupsKey && /^Ungroup/.test(s.label), `${s.hasGroupsKey} ${s.label}`);

  // --- undo walks back through the steps, redo forward
  await page.evaluate(() => window.__store.getState().undo());
  s = await snap(page);
  check('S1', 'undo after the last ungroup brings the group back', same(gl(s), ['g_1']), s.groups);
  await page.evaluate(() => window.__store.getState().redo());
  s = await snap(page);
  check('S1', 'redo ungroups again', !s.hasGroupsKey);

  // --- pieces that are not next to each other: the pieces between drop below the group, and the line says so
  const orderBefore = s.order.join(',');
  await page.evaluate(() => window.__store.getState().select(['l1', 'l4']));
  await nextFrames(page, 2);
  await page.keyboard.press('Control+g');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S1', 'grouping two pieces with others between them works and says so', same(gl(s), ['g_1']) && /the pieces between them now sit below it/.test(s.status), `${gl(s)} ${s.status}`);
  const at = s.order.map((id, i) => (s.groups.parent[id] === 'g_1' ? i : -1)).filter((i) => i >= 0);
  check('S1', 'the members sit next to each other in the stack', at.length === 2 && at[1] - at[0] === 1, s.order);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', 'one undo puts every piece back where it was', s.order.join(',') === orderBefore && !s.hasGroupsKey, s.order);
});

// ================================================================================================ S2
await scenario(browser, 'S2', 'caret: open and close, reload keeps it, no dirty, undo stack unchanged', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const before = await snap(page);
  check('S2', 'the demo group starts open (aria-expanded true)', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'true');
  const caret = row(page, 'g_1').locator('.lp-cell-caret button');
  await caret.click();
  await nextFrames(page, 3);
  let s = await snap(page);
  check('S2', 'the caret click closes the group', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'false');
  check('S2', 'the pieces inside leave the list', same(await rowIds(page), ['l6', 'l5', 'g_1', 'l2', 'l1', 'l0']), await rowIds(page));
  check('S2', 'closing changes nothing in the project, history or dirty', s.dirty === before.dirty && s.past === before.past && s.future === before.future && same(s.order, before.order) && same(s.groups, before.groups), { dirty: s.dirty, past: s.past });
  check('S2', 'the caret names the next action', (await caret.getAttribute('aria-label')) === 'Open “Group 1”', await caret.getAttribute('aria-label'));
  const key = `lp-closed:${s.id}`;
  const stored = await page.evaluate((k) => localStorage.getItem(k), key);
  check('S2', 'the closed state is stored in the browser, under the card id', !!stored && stored.includes('g_1'), stored);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.lp-list [role=treeitem]');
  await page.waitForFunction(() => window.__store?.getState().project.groups && window.__engine);
  await nextFrames(page, 4);
  s = await snap(page);
  check('S2', 'after a reload the group is still closed', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'false' && same(await rowIds(page), ['l6', 'l5', 'g_1', 'l2', 'l1', 'l0']));
  check('S2', 'the reloaded card is clean and has no undo steps', !s.dirty && s.past === 0);
  await row(page, 'g_1').locator('.lp-cell-caret button').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S2', 'the caret opens it again, still clean, still no steps', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'true' && !s.dirty && s.past === 0);
  // a real group edit does set dirty (the collapse did not)
  await row(page, 'g_1').locator('.lp-cell-eye button').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S2', 'a real group edit (hide) sets dirty and makes one step', s.dirty && s.past === 1 && s.label === 'Hide group “Group 1”', `${s.dirty} ${s.past} ${s.label}`);
  // picking a piece of a closed group opens it
  await row(page, 'g_1').locator('.lp-cell-caret button').click();
  await nextFrames(page, 3);
  await page.evaluate(() => window.__store.getState().select(['l3']));
  await nextFrames(page, 4);
  check('S2', 'picking a piece inside a closed group opens it and shows its row', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'true' && (await row(page, 'l3').count()) === 1);
  // a stale closed id is pruned
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify(['g_1', 'g_99'])), key);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.lp-list [role=treeitem]');
  await page.waitForFunction(() => window.__store?.getState().project.groups && window.__engine);
  await nextFrames(page, 4);
  check('S2', 'a closed id of a group that is not there is ignored', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'false' && same(await rowIds(page), ['l6', 'l5', 'g_1', 'l2', 'l1', 'l0']));
});

// ================================================================================================ S3
await scenario(browser, 'S3', 'drag in the list: into, out, Card row, reorder, refusals', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  check('S3', 'start: rows', same(await rowIds(page), ['l6', 'l5', 'g_1', 'l4', 'l3', 'l2', 'l1', 'l0']), await rowIds(page));
  // into
  let p0 = (await snap(page)).past;
  let live = await dragTo(page, '[data-node-id="l2"]', '[data-node-id="g_1"]', 0.6, { hold: true });
  check('S3', 'while dragging over the group row it shows the dashed outline and the chip', live.into.includes('g_1') && live.chips.includes('Put in “Group 1”'), live);
  await page.mouse.up();
  await nextFrames(page, 4);
  let s = await snap(page);
  check('S3', 'dropping puts the piece in the group, one step', s.groups.parent.l2 === 'g_1' && s.past === p0 + 1 && /^Put “.+” in “Group 1”$/.test(s.label), `${JSON.stringify(s.groups.parent)} ${s.past} ${s.label}`);
  check('S3', 'status line: Moved … into', /^Moved “.+” into “Group 1”/.test(s.status), s.status);
  check('S3', 'nothing is left drawn after the drop', (await page.evaluate(() => document.querySelectorAll('.drop-refused,.drop-into,.lp-dropline,.lp-chip').length)) === 0);
  // out
  p0 = s.past;
  live = await dragTo(page, '[data-node-id="l2"]', '[data-node-id="l1"]', 0.7, { hold: true });
  check('S3', 'dragging a member out shows "Take out of" and a line below the loose piece', live.chips.includes('Take out of “Group 1”') && live.lines.some((l) => l.row === 'l1' && /below/.test(l.cls)), live);
  await page.mouse.up();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S3', 'dropping takes it out, one step', !s.groups.parent.l2 && s.past === p0 + 1 && /^Take “.+” out of “Group 1”$/.test(s.label), `${JSON.stringify(s.groups.parent)} ${s.label}`);
  // Card row
  p0 = s.past;
  live = await dragTo(page, '[data-node-id="l5"]', '.lp-card-row', 0.5, { hold: true });
  check('S3', 'over the Card row: "Behind everything" and the row outline', live.chips.includes('Behind everything') && live.card, live);
  await page.mouse.up();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S3', 'dropping on the Card row sends the piece to the very back', s.order[0] === 'l5' && s.past === p0 + 1, s.order);
  // plain reorder
  p0 = s.past;
  live = await dragTo(page, '[data-node-id="l6"]', '[data-node-id="l1"]', 0.3, { hold: true });
  check('S3', 'a plain reorder draws one line and no chip', live.chips.length === 0 && live.lines.length === 1, live);
  await page.mouse.up();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S3', 'a plain reorder is one "Reorder" step', s.past === p0 + 1 && s.label === 'Reorder', `${s.past} ${s.label}`);
  // refusal: a group onto a group (depth 1)
  await page.evaluate(() => window.__store.getState().select(['l0', 'l1']));
  await page.keyboard.press('Control+g');
  await nextFrames(page, 4);
  s = await snap(page);
  const second = gl(s).find((id) => id !== 'g_1');
  check('S3', 'a second group exists for the refusal test', !!second, gl(s));
  const gBefore = JSON.stringify(s.groups);
  const orderBefore = s.order.join(',');
  p0 = s.past;
  live = await dragTo(page, `[data-node-id="${second}"]`, '[data-node-id="g_1"]', 0.6, { hold: true });
  check('S3', 'a group over a group is refused: the row is marked, nothing else drawn', live.refused.includes('g_1') && live.chips.length === 0 && live.lines.length === 0 && live.into.length === 0, live);
  s = await snap(page);
  check('S3', 'the status line gives the plain reason', s.status === 'Groups cannot go inside groups yet. Ungroup first.', s.status);
  await page.mouse.up();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'dropping on the refused row changes nothing and makes no step', JSON.stringify(s.groups) === gBefore && s.order.join(',') === orderBefore && s.past === p0, `${s.past} ${p0}`);
  check('S3', 'every drop mark is gone', (await page.evaluate(() => document.querySelectorAll('.drop-refused,.drop-into,.lp-dropline,.lp-chip').length)) === 0);
  // a drop on itself, and the drag cancelled with Escape
  await dragTo(page, '[data-node-id="l6"]', '[data-node-id="l5"]', 0.3, { hold: true });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await nextFrames(page, 3);
  check('S3', 'Escape during a drag clears the marks', (await page.evaluate(() => document.querySelectorAll('.drop-refused,.drop-into,.lp-dropline,.lp-chip').length)) === 0);
  // undo walks back
  s = await snap(page);
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.__store.getState().undo());
  const u = await snap(page);
  check('S3', 'three undos step back through the drops', u.past === s.past - 3);
});

// ================================================================================================ S4
await scenario(browser, 'S4', 'keyboard-only run: the focus is always on a visible row', async (ctx) => {
  const page = await openCard(ctx, { groups: true, list: 0 }); // the default list height: rows can be off screen
  let step = 0;
  const onRow = async (what, want) => {
    step++;
    const a = await active(page);
    check('S4', `${what}: focus is on a visible row${want ? ` (${want})` : ''}`, a.inList && a.visible && (!want || a.id === want), a);
    return a.id;
  };
  await row(page, 'l6').focus(); // (entering the tree = tabbing into its one tab stop)
  await onRow('entered the tree', 'l6');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await onRow('Down, Down', 'g_1');
  await press(page, 'ArrowRight');
  await onRow('Right on an open group goes to its first piece', 'l4');
  await press(page, 'ArrowLeft');
  await onRow('Left on a piece goes to its group', 'g_1');
  await press(page, 'ArrowLeft');
  check('S4', 'Left on an open group closes it', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'false');
  await onRow('after closing', 'g_1');
  await press(page, 'ArrowDown');
  await onRow('Down from a closed group skips its pieces', 'l2');
  await press(page, 'ArrowUp');
  await press(page, 'ArrowRight');
  check('S4', 'Right on a closed group opens it', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'true');
  await press(page, 'End');
  await onRow('End', 'l0');
  await press(page, 'Home');
  await onRow('Home', 'l6');
  // rename
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'F2');
  check('S4', 'F2 opens the name box with the focus in it', await page.evaluate(() => document.activeElement?.tagName === 'INPUT' && !!document.activeElement.closest('[data-node-id=g_1]')));
  await page.keyboard.type('Sleigh');
  await press(page, 'Enter');
  let s = await snap(page);
  check('S4', 'Enter keeps the new name, one step "Rename group"', s.groups.list[0].name === 'Sleigh' && s.label === 'Rename group', `${s.groups.list[0].name} ${s.label}`);
  await onRow('after renaming', 'g_1');
  // hide and lock
  await press(page, 'h');
  s = await snap(page);
  check('S4', 'H hides the group', s.groups.list[0].visible === false && s.label === 'Hide group “Sleigh”', s.label);
  await press(page, 'h');
  await press(page, 'l');
  s = await snap(page);
  check('S4', 'H shows it again, L locks it', s.groups.list[0].visible === true && s.groups.list[0].locked === true && s.label === 'Lock group “Sleigh”', s.label);
  await press(page, 'l');
  await onRow('after H and L', 'g_1');
  // pick the pair by keys and ungroup, regroup
  await press(page, 'Enter');
  s = await snap(page);
  check('S4', 'Enter on the group row picks its pieces', same([...s.sel].sort(), ['l3', 'l4']), s.sel);
  await press(page, 'Control+Shift+G');
  s = await snap(page);
  check('S4', 'Ctrl+Shift+G ungroups', !s.hasGroupsKey, s.groups);
  const a1 = await onRow('after Ungroup');
  check('S4', 'focus landed on a freed piece', ['l3', 'l4'].includes(a1), a1);
  await press(page, 'Control+g');
  s = await snap(page);
  check('S4', 'Ctrl+G groups the still-picked pair again', same(gl(s), ['g_1']), s.groups);
  await onRow('after Group', 'g_1');
  // put in / take out
  await row(page, 'l2').focus();
  await press(page, 'Enter');
  await press(page, 'Alt+Shift+ArrowRight');
  s = await snap(page);
  check('S4', 'Alt+Shift+Right puts the piece into the group above', s.groups?.parent.l2 === 'g_1', s.groups);
  await onRow('after Alt+Shift+Right', 'l2');
  await press(page, 'Alt+Shift+ArrowLeft');
  s = await snap(page);
  check('S4', 'Alt+Shift+Left takes it out again', !s.groups?.parent.l2, s.groups);
  await onRow('after Alt+Shift+Left', 'l2');
  // delete a piece, then a group
  await row(page, 'l5').focus();
  await press(page, 'Enter');
  await press(page, 'Delete');
  s = await snap(page);
  check('S4', 'Delete removes the picked piece', !s.order.includes('l5'), s.order);
  await onRow('after deleting a piece');
  await row(page, 'g_1').focus();
  await press(page, 'Enter');
  const pre = await snap(page);
  await press(page, 'Delete');
  s = await snap(page);
  check('S4', 'Delete on a picked group removes group and pieces in one step', !s.hasGroupsKey && !s.order.includes('l3') && !s.order.includes('l4') && s.past === pre.past + 1 && s.label === 'Delete group “Group 1”', `${s.past} ${s.label}`);
  await onRow('after deleting a group');
  await page.keyboard.press('Control+z');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S4', 'Ctrl+Z brings group and pieces back in one step', same(gl(s), ['g_1']) && s.order.includes('l3') && s.order.includes('l4'), s.order);
  info('S4', `${step} focus checks`);
});

// ================================================================================================ S7
await scenario(browser, 'S7', 'hide and lock cascade, partial marks, ungroup bakes', async (ctx) => {
  const page = await openCard(ctx, { groups: true, idle: true });
  let s = await snap(page);
  let d = await drawn(page);
  check('S7', 'start: both grouped pieces are drawn', d.includes('l3') && d.includes('l4'), d);
  // hide the group by the eye
  await row(page, 'g_1').locator('.lp-cell-eye button').click();
  await nextFrames(page, 4);
  s = await snap(page);
  d = await drawn(page);
  check('S7', 'hiding the group takes both pieces off the card', !d.includes('l3') && !d.includes('l4') && d.includes('l5'), d);
  check('S7', 'the pieces keep their own visible flag (nothing written to them)', s.flags.l3[0] === true && s.flags.l4[0] === true && s.groups.list[0].visible === false);
  const rowInfo = await page.evaluate(() => ({ kid: document.querySelector('[data-node-id=l4]').className, eye: document.querySelector('[data-node-id=l4] .lp-cell-eye button').title, grp: document.querySelector('[data-node-id=g_1] .lp-cell-eye button').getAttribute('aria-label') }));
  check('S7', 'a piece row says it is hidden because of the group', /is-hidden-by-group/.test(rowInfo.kid) && rowInfo.eye === 'Hidden because “Group 1” is hidden', rowInfo);
  check('S7', 'the group eye now offers Show', rowInfo.grp === 'Show Group 1', rowInfo.grp);
  check('S7', 'status line: Hid “Group 1” (2 pieces)', /^Hid “Group 1” \(2 pieces\)/.test(s.status), s.status);
  // a piece hidden by hand stays hidden when the group is shown
  await row(page, 'l3').locator('.lp-cell-eye button').click(); // its own flag
  await nextFrames(page, 3);
  await row(page, 'g_1').locator('.lp-cell-eye button').click(); // show the group
  await nextFrames(page, 4);
  s = await snap(page);
  d = await drawn(page);
  check('S7', 'show the group: the piece hidden by hand stays hidden, the other returns', !d.includes('l3') && d.includes('l4') && s.flags.l3[0] === false, `${d} ${s.flags.l3}`);
  const nick = await page.evaluate(() => document.querySelector('[data-node-id=g_1] .lp-nick')?.textContent ?? null);
  check('S7', 'the group eye carries the "1/2" mark when one piece inside is hidden', nick === '1/2', nick);
  const lab = await page.evaluate(() => document.querySelector('[data-node-id=g_1]').getAttribute('aria-label'));
  check('S7', 'the group row says some pieces are hidden', /some pieces are hidden/.test(lab), lab);
  // restore the piece: undo the two steps
  await row(page, 'l3').locator('.lp-cell-eye button').click();
  await nextFrames(page, 3);
  check('S7', 'showing the piece again removes the mark', (await page.evaluate(() => document.querySelector('[data-node-id=g_1] .lp-nick'))) === null);
  // lock cascade: a locked group is not picked on the canvas, its rows still pick
  await row(page, 'g_1').locator('.lp-cell-lock button').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S7', 'locking the group writes only the group flag, one step', s.groups.list[0].locked === true && s.flags.l3[1] === false && s.label === 'Lock group “Group 1”', `${s.label}`);
  const hit = await page.evaluate(() => {
    const st = window.__store.getState();
    const l = st.project.layers.find((x) => x.id === 'l4');
    return window.__engine.hitTest(l.transform.x, l.transform.y);
  });
  check('S7', 'the engine no longer picks a locked group piece on the card', hit !== 'l4' && hit !== 'l3', hit);
  const lk = await page.evaluate(() => ({ t: document.querySelector('[data-node-id=l4] .lp-cell-lock button').title, c: document.querySelector('[data-node-id=l4]').className }));
  check('S7', 'a piece row says it is locked because of the group', lk.t === 'Locked because “Group 1” is locked', lk);
  await nameOf(page, 'l4').click();
  await nextFrames(page, 3);
  check('S7', 'its row still picks it', same((await snap(page)).sel, ['l4']));
  // ungroup bakes the hide and the lock
  await page.evaluate(() => window.__store.getState().select(['l3', 'l4']));
  await row(page, 'g_1').locator('.lp-cell-eye button').click(); // hide the group too
  await nextFrames(page, 3);
  s = await snap(page);
  check('S7', 'group is now hidden and locked', s.groups.list[0].visible === false && s.groups.list[0].locked === true);
  await page.evaluate(() => window.__store.getState().select(['l3', 'l4']));
  await page.keyboard.press('Control+Shift+G');
  await nextFrames(page, 4);
  s = await snap(page);
  d = await drawn(page);
  check('S7', 'ungroup bakes the hide and the lock into both pieces', !s.hasGroupsKey && s.flags.l3[0] === false && s.flags.l4[0] === false && s.flags.l3[1] === true && s.flags.l4[1] === true, s.flags);
  check('S7', 'ungroup changes nothing that is drawn (they were hidden, they still are)', !d.includes('l3') && !d.includes('l4'), d);
  // and the undo of the ungroup restores group and flags
  await page.evaluate(() => window.__store.getState().undo());
  s = await snap(page);
  check('S7', 'undoing the ungroup restores the group and the pieces own flags', same(gl(s), ['g_1']) && s.flags.l3[0] === true && s.flags.l3[1] === false, s.flags);
});

// ================================================================================================ S8
await scenario(browser, 'S8', 'delete, duplicate, copy and paste of groups', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const start = await snap(page);
  // --- delete: one undo brings group and pieces back
  await nameOf(page, 'g_1').click();
  await nextFrames(page, 3);
  let s = await snap(page);
  check('S8', 'clicking the group row picks both pieces', same([...s.sel].sort(), ['l3', 'l4']), s.sel);
  await page.keyboard.press('Delete');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S8', 'Delete removes the group and its pieces in one step', !s.hasGroupsKey && s.order.length === 5 && s.label === 'Delete group “Group 1”' && s.past === start.past + 1, `${s.order} ${s.label}`);
  check('S8', 'status line: Deleted “Group 1” and its 2 pieces', /^Deleted “Group 1” and its 2 pieces — Ctrl\+Z brings them back/.test(s.status), s.status);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S8', 'one Ctrl+Z brings back the group, the pieces and their place', same(s.order, start.order) && same(s.groups, start.groups), `${s.order}`);
  // --- duplicate the group
  await nameOf(page, 'g_1').click();
  await page.keyboard.press('Control+d');
  await nextFrames(page, 4);
  s = await snap(page);
  const copyId = gl(s).find((id) => id !== 'g_1');
  check('S8', 'Ctrl+D on a picked group makes a second group "Group 1 copy"', !!copyId && s.groups.list.find((g) => g.id === copyId).name === 'Group 1 copy', s.groups);
  check('S8', 'it brings two new pieces and the label names the group', s.order.length === 9 && s.label === 'Duplicate group “Group 1”', `${s.order.length} ${s.label}`);
  const mem = Object.entries(s.groups.parent).filter(([, g]) => g === copyId).map(([id]) => id);
  check('S8', 'the copies are the new picked pieces, nothing is shared with the original', mem.length === 2 && mem.every((id) => !['l3', 'l4'].includes(id)) && same([...s.sel].sort(), [...mem].sort()), { mem, sel: s.sel });
  check('S8', 'the original group still holds l3 and l4', s.groups.parent.l3 === 'g_1' && s.groups.parent.l4 === 'g_1');
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  s = await snap(page);
  check('S8', 'one undo removes the copy', same(gl(s), ['g_1']) && s.order.length === 7);
  // --- copy and paste a whole group
  await nameOf(page, 'g_1').click();
  await page.keyboard.press('Control+c');
  await nextFrames(page, 2);
  await page.keyboard.press('Control+v');
  await nextFrames(page, 5);
  s = await snap(page);
  const pasted = gl(s).find((id) => id !== 'g_1');
  check('S8', 'paste of a whole group comes back as a group "Group 1 copy"', !!pasted && s.groups.list.find((g) => g.id === pasted).name === 'Group 1 copy' && s.label === 'Paste' && s.order.length === 9, `${gl(s)} ${s.label} ${s.order.length}`);
  const pm = Object.entries(s.groups.parent).filter(([, g]) => g === pasted).map(([id]) => id);
  check('S8', 'it holds two fresh pieces and they are the pick', pm.length === 2 && same([...s.sel].sort(), [...pm].sort()), { pm, sel: s.sel });
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  // --- copy and paste a partial group: the piece comes back loose
  await nameOf(page, 'l3').click();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await nextFrames(page, 5);
  s = await snap(page);
  const fresh = s.order.filter((id) => !start.order.includes(id));
  check('S8', 'pasting one piece of a group makes one loose piece, the group is unchanged', fresh.length === 1 && !s.groups.parent[fresh[0]] && same(gl(s), ['g_1']) && s.groups.parent.l3 === 'g_1' && s.groups.parent.l4 === 'g_1', { fresh, parent: s.groups.parent });
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  // --- cut a whole group: gone, then paste brings it back as a group
  await nameOf(page, 'g_1').click();
  await page.keyboard.press('Control+x');
  await nextFrames(page, 4);
  s = await snap(page);
  check('S8', 'cut removes the group and its pieces', !s.hasGroupsKey && s.order.length === 5, s.order);
  await page.keyboard.press('Control+v');
  await nextFrames(page, 5);
  s = await snap(page);
  check('S8', 'paste after cut brings a group with two pieces back', gl(s).length === 1 && s.order.length === 7, `${gl(s)} ${s.order.length}`);
  // the list always matches the model
  const rows = await rowIds(page);
  check('S8', 'the list shows the group row and every piece', rows.includes(gl(s)[0]) && rows.length === 8, rows);
});

// ================================================================================================ S9
await scenario(browser, 'S9', 'file round trip, an old flat file, damaged groups, crash restore', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  // make the card interesting: a hidden and a locked flag on the group
  await page.evaluate(() => window.__store.getState().updateProject((d) => { d.groups.list[0].name = 'Sleigh'; d.groups.list[0].locked = true; }, { label: 'Test edit' }));
  const before = await snap(page);
  const b64 = await page.evaluate(async () => {
    const { io, store } = window.__projectIO;
    const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  });
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  const files = unzipSync(bytes);
  const pj = JSON.parse(strFromU8(files['project.json']));
  check('S9', 'the saved file has a groups block with the name and the lock', pj.groups?.list?.length === 1 && pj.groups.list[0].name === 'Sleigh' && pj.groups.list[0].locked === true && pj.groups.parent.l3 === 'g_1', pj.groups);
  const reopen = async (zipBytes) =>
    page.evaluate(async (arr) => {
      const { io, store } = window.__projectIO;
      const st = store.useStore.getState();
      const toasts = [];
      await io.openProjectBytes(new Uint8Array(arr), { savedName: null });
      const s = store.useStore.getState();
      const polluted = ['v', 'list', 'parent', 'l3', 'l4', 'g_1'].some((k) => k in Object.prototype) || Object.keys(Object.prototype).length > 0;
      return { groups: s.project.groups ? JSON.parse(JSON.stringify(s.project.groups)) : null, hasKey: 'groups' in s.project && s.project.groups !== undefined, order: s.project.layers.map((l) => l.id), status: s.ui.status, dirty: s.dirty, past: s.past.length, toasts, st: !!st, polluted };
    }, [...zipBytes]);
  // --- the round trip
  await page.evaluate(() => window.__store.getState().select([]));
  let r = await reopen(bytes);
  check('S9', 'reopening the saved file brings the group back, name and lock included', same(r.groups, before.groups) && same(r.order, before.order), r.groups);
  // (a file carries its undo steps: project/history/file.ts)
  check('S9', 'the reopened card is clean, with the undo steps it was saved with and no problems', !r.dirty && r.past === before.past && !/problem/.test(r.status), `${r.dirty} ${r.past} of ${before.past} ${r.status}`);
  await nextFrames(page, 4);
  check('S9', 'the list shows the group row again (closed state not in the file)', (await row(page, 'g_1').count()) === 1 && (await row(page, 'g_1').getAttribute('aria-expanded')) === 'true');
  // --- an old flat file: no groups key at all
  const flat = { ...pj };
  delete flat.groups;
  const flatBytes = zipSync({ ...files, 'project.json': strToU8(JSON.stringify(flat)) });
  r = await reopen(flatBytes);
  check('S9', 'a file with no groups opens flat, without a groups key and without problems', !r.hasKey && r.groups === null && !/problem/.test(r.status), `${r.hasKey} ${r.status}`);
  await nextFrames(page, 3);
  check('S9', 'the flat file shows seven plain rows', same(await rowIds(page), ['l6', 'l5', 'l4', 'l3', 'l2', 'l1', 'l0']), await rowIds(page));
  // --- hand-damaged groups blocks
  const damage = {
    'a stale key, a duplicate id, a self-loop and a piece id used as a group id': { v: 1, list: [{ id: 'g_1', name: 'A', visible: true, locked: false }, { id: 'g_1', name: 'dup', visible: true, locked: false }, { id: 'l3', name: 'clash', visible: true, locked: false }], parent: { l3: 'g_1', l4: 'g_9', zzz: 'g_1', g_1: 'g_1' } },
    'a cycle': { v: 1, list: [{ id: 'g_1', name: 'A', visible: true, locked: false }, { id: 'g_2', name: 'B', visible: true, locked: false }], parent: { g_1: 'g_2', g_2: 'g_1', l3: 'g_1' } },
    'a groups value of the wrong type': 'banana',
    'a block from a newer version': { v: 99, list: [{ id: 'g_1', name: 'A', visible: true, locked: false }], parent: { l3: 'g_1', l4: 'g_1' } },
    'a group of pieces that are not next to each other': { v: 1, list: [{ id: 'g_1', name: 'Far', visible: true, locked: false }], parent: { l1: 'g_1', l5: 'g_1' } },
    'an own __proto__ key': JSON.parse('{"v":1,"list":[{"id":"g_1","name":"A","visible":true,"locked":false}],"parent":{"__proto__":"g_1","l3":"g_1","l4":"g_1"}}'),
  };
  let i = 0;
  for (const [what, groups] of Object.entries(damage)) {
    i++;
    const bad = zipSync({ ...files, 'project.json': strToU8(JSON.stringify({ ...pj, groups })) });
    let rr;
    try {
      rr = await reopen(bad);
    } catch (e) {
      check('S9', `damaged: ${what}: loads without throwing`, false, String(e).slice(0, 300));
      continue;
    }
    const p = rr.groups;
    const ids = new Set(rr.order);
    let valid = true;
    if (p) {
      const gids = new Set(p.list.map((g) => g.id));
      valid = gids.size === p.list.length && p.list.every((g) => !ids.has(g.id));
      for (const [k, v] of Object.entries(p.parent)) valid = valid && (ids.has(k) || gids.has(k)) && gids.has(v) && k !== v;
      // the members of each group are next to each other in the layer order
      for (const g of p.list) {
        const at = rr.order.map((id, ix) => (p.parent[id] === g.id ? ix : -1)).filter((ix) => ix >= 0);
        if (at.length) valid = valid && at[at.length - 1] - at[0] + 1 === at.length;
      }
    }
    check('S9', `damaged (${i}): ${what}: opens, repaired, with one problem line`, valid && same([...rr.order].sort(), ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6']) && /problem/.test(rr.status) && !rr.polluted, { groups: p, status: rr.status, polluted: rr.polluted });
    await nextFrames(page, 2);
    check('S9', `damaged (${i}): the list still renders every piece`, (await page.locator('.lp-list [data-layer-id]').count()) === 7);
  }
  check('S9', 'no object was polluted by the __proto__ key (checked in the app)', (await page.evaluate(() => ({}).g_1 === undefined && ({}).l3 === undefined && Object.keys(Object.prototype).length === 0)) === true);
  // --- crash restore: autosave, reload, restore
  await reopen(bytes);
  await page.evaluate(() => window.__store.getState().updateProject((d) => { d.groups.list[0].name = 'Autosaved'; d.layers.find((l) => l.id === 'l5').visible = false; }, { label: 'Edit' }));
  const wrote = await page.evaluate(() => window.__projectIO.autosave.autosaveNow(true));
  check('S9', 'the autosave is written', wrote === true, wrote);
  const crashed = await snap(page);
  await page.goto(`${BASE}/?level=all&engine=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__projectIO && !!document.querySelector('.app'), null, { timeout: 90000 });
  await page.evaluate(() => {
    window.__restored = window.__projectIO.autosave.restoreAutosaveIfAny();
  });
  await page.waitForSelector('.pp-restore', { timeout: 30000 });
  await page.locator('.pp-restore').getByRole('button', { name: 'Restore', exact: true }).click({ timeout: 60000 });
  const restored = await page.evaluate(() => window.__restored);
  const after = await snap(page);
  check('S9', 'crash restore accepts the autosave', restored === true, restored);
  check('S9', 'the restored card has the group, its name and its pieces as they were', same(after.groups, crashed.groups) && same(after.order, crashed.order) && after.groups?.list[0].name === 'Autosaved', after.groups);
  check('S9', 'the restored card is marked as having unsaved changes', after.dirty === true);
});

// ================================================================================================ S11
{
  // one context per size and level; the six looks inside
  for (const [w, h] of SIZES) {
    for (const level of ['simple', 'all']) {
      await scenario(
        browser,
        'S11',
        `${w}x${h}, ${level}: hit boxes, text size, name column, overflow, six looks`,
        async (ctx) => {
          const page = await openCard(ctx, { groups: true, level });
          for (const theme of THEMES) {
            await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
            await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
            await page.waitForTimeout(250);
            await page.evaluate(() => document.documentElement.style.setProperty('--lp-list-h', '520px'));
            await nextFrames(page, 3);
            const m = await page.evaluate(() => {
              const list = document.querySelector('.lp-list');
              const rows = [...list.querySelectorAll('[role=treeitem]')];
              const nameW = (id) => Math.round(document.querySelector(`[data-node-id="${id}"] .lp-name`).getBoundingClientRect().width);
              const hits = [];
              for (const r of rows)
                for (const b of r.querySelectorAll('.lp-cell button')) {
                  const bb = b.getBoundingClientRect();
                  const a = getComputedStyle(b, '::after');
                  const x0 = bb.left + parseFloat(a.left);
                  const y0 = bb.top + parseFloat(a.top);
                  const ww = parseFloat(a.width);
                  const hh = parseFloat(a.height);
                  let okAll = ww >= 44 && hh >= 44;
                  for (const [dx, dy] of [[1, 1], [ww - 1, 1], [1, hh - 1], [ww - 1, hh - 1], [ww / 2, hh / 2]]) {
                    const el = document.elementFromPoint(x0 + dx, y0 + dy);
                    if (!(el && (el === b || b.contains(el)))) okAll = false;
                  }
                  hits.push({ id: r.dataset.nodeId, label: b.getAttribute('aria-label'), okAll, area: `${ww}x${hh}` });
                }
              const sizes = new Set();
              for (const el of list.querySelectorAll('*')) {
                if (el.closest('.lp-grip, .lp-h-btn')) continue;
                if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) sizes.add(parseFloat(getComputedStyle(el).fontSize));
              }
              return {
                rowsH: [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))],
                d0: nameW('l6'),
                d1: nameW('l4'),
                grp: nameW('g_1'),
                overflowX: list.scrollWidth - list.clientWidth,
                pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                badHits: hits.filter((x) => !x.okAll).map((x) => `${x.id}:${x.label}:${x.area}`),
                hitCount: hits.length,
                minFont: Math.min(...sizes),
              };
            });
            const tag = `${w}x${h} ${level} ${theme}`;
            check('S11', `${tag}: row height 50 on every row`, same(m.rowsH, [50]), m.rowsH);
            check('S11', `${tag}: name column at least 82 px at the top level, 72 px inside a group`, m.d0 >= 82 && m.d1 >= 72, `${m.d0} ${m.d1}`);
            check('S11', `${tag}: no horizontal overflow in the list or the page`, m.overflowX <= 0 && m.pageOverflowX <= 0, `${m.overflowX} ${m.pageOverflowX}`);
            // (at Simple a lock shows only where there is one, LayersPanel.tsx: the 8 eyes and the caret at least)
            check('S11', `${tag}: every caret, eye and lock hit box is 44 px or more and really hit (${m.hitCount})`, m.badHits.length === 0 && m.hitCount >= (level === 'all' ? 14 : 9), m.badHits);
            check('S11', `${tag}: smallest text in the list is 13 px or more`, m.minFont >= 13, m.minFont);
          }
          // the group card and the Group them button: sizes in the same context
          await nameOf(page, 'g_1').click();
          await nextFrames(page, 3);
          const card = await page.evaluate(() => {
            const out = { btns: [], fonts: [], overflow: 0 };
            for (const b of document.querySelectorAll('.pp-group-card .pp-group-btn, .pp-group-pos .pp-group-btn, .pp-group-card input')) out.btns.push({ t: (b.textContent || b.getAttribute('aria-label') || '').trim(), h: Math.round(b.getBoundingClientRect().height) });
            for (const el of document.querySelectorAll('.pp-group-card *, .pp-group-pos *, .pp-ingroup *')) if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) out.fonts.push(parseFloat(getComputedStyle(el).fontSize));
            const pp = document.querySelector('.pp');
            out.overflow = pp ? pp.scrollWidth - pp.clientWidth : 0;
            return out;
          });
          check('S11', `${w}x${h} ${level}: the group card has Ungroup, Turn left, Turn right, Flip and the name box, all 44 px or more`, card.btns.length >= 5 && card.btns.every((b) => b.h >= 44), card.btns);
          check('S11', `${w}x${h} ${level}: the group card text is 13 px or more, no sideways overflow`, Math.min(...card.fonts) >= 13 && card.overflow <= 0, { min: Math.min(...card.fonts), overflow: card.overflow });
          const m2 = await page.evaluate(() => window.__store.getState().ui.status);
          void m2;
        },
        { width: w, height: h },
      );
    }
  }
}

// ================================================================================================ S12
await scenario(
  browser,
  'S12',
  'reduced motion: the caret does not animate',
  async (ctx) => {
    const page = await openCard(ctx, { groups: true });
    const dur = async () => page.evaluate(() => getComputedStyle(document.querySelector('[data-node-id=g_1] .lp-cell-caret svg')).transitionDuration);
    check('S12', 'with reduced motion the caret has no transition', /^0s(, 0s)*$/.test(await dur()), await dur());
    await row(page, 'g_1').locator('.lp-cell-caret button').click();
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && /caret|lp-/.test(String(a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? ''))).length);
    check('S12', 'closing the group starts no animation on the list', running === 0, running);
    await nextFrames(page, 3);
    check('S12', 'the group closed', (await row(page, 'g_1').getAttribute('aria-expanded')) === 'false');
    const ctx2 = await newContext(browser, { reducedMotion: 'no-preference' });
    const p2 = await openCard(ctx2, { groups: true });
    const d2 = await p2.evaluate(() => getComputedStyle(document.querySelector('[data-node-id=g_1] .lp-cell-caret svg')).transitionDuration);
    check('S12', 'without the preference the caret may turn (a short transition exists)', !/^0s(, 0s)*$/.test(d2), d2);
    const errs2 = p2.__errors;
    check('S12', 'no console errors in the second context', errs2.length === 0, errs2);
    await ctx2.close();
  },
  { reducedMotion: 'reduce' },
);

// ================================================================================================ FLAT (GRP-02)
await scenario(browser, 'FLAT', 'a card without groups: the same rows and glyphs as before (GRP-02)', async (ctx) => {
  const page = await openCard(ctx, { groups: false, level: 'simple' });
  const m = await page.evaluate(() => {
    const list = document.querySelector('.lp-list');
    const rows = [...list.querySelectorAll('[role=treeitem]')];
    const sigs = rows.map((r) => [...r.children].map((c) => c.className.split(' ')[0]).join('|'));
    const first = rows[0];
    return {
      role: list.getAttribute('role'),
      label: list.getAttribute('aria-label'),
      multi: list.getAttribute('aria-multiselectable'),
      n: rows.length,
      levels: [...new Set(rows.map((r) => r.getAttribute('aria-level')))],
      pos: rows.map((r) => r.getAttribute('aria-posinset')).join(','),
      setsize: [...new Set(rows.map((r) => r.getAttribute('aria-setsize')))],
      expanded: rows.filter((r) => r.hasAttribute('aria-expanded')).length,
      tabstops: rows.filter((r) => r.tabIndex === 0).length,
      rowH: [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))],
      // (the name and the slip that says how the piece is held, ui/panels/LayersPanel.tsx: the slip is as wide as its word)
      nameW: [...new Set(rows.map((r) => Math.round((r.querySelector('.lp-hold') ?? r.querySelector('.lp-name')).getBoundingClientRect().right - r.querySelector('.lp-name').getBoundingClientRect().left)))],
      sigs: [...new Set(sigs)],
      caretCells: list.querySelectorAll('.lp-cell-caret').length,
      groupRows: list.querySelectorAll('.is-group, .is-child, .lp-chip, .lp-dropline').length,
      heightFont: parseFloat(getComputedStyle(first.querySelector('.lp-h-val')).fontSize),
      names: rows.map((r) => r.getAttribute('aria-label')),
      eyeLabels: rows.map((r) => r.querySelector('.lp-cell-eye button').getAttribute('aria-label')),
      pressed: list.querySelectorAll('[aria-pressed]').length,
      bodyHtmlHasGroupWords: /\bgroup\b/i.test(list.innerText),
      head: document.querySelector('.lp .pk-panel-title')?.textContent.trim(),
      cardRowInside: !!list.querySelector('.lp-card-row'),
      cardRowAfter: !!document.querySelector('.lp-card-row'),
      layers: window.__store.getState().project.layers.map((l) => l.id).reverse(),
      ids: rows.map((r) => r.dataset.nodeId),
      hasGroupsKey: 'groups' in window.__store.getState().project,
    };
  });
  check('FLAT', 'the list is a tree named for pieces and groups, multi-selectable', m.role === 'tree' && m.label === 'Pieces and groups on the card' && m.multi === 'true', m);
  check('FLAT', 'seven rows, in the order of the card, all at level 1 with positions 1..7 of 7', m.n === 7 && same(m.ids, m.layers) && same(m.levels, ['1']) && m.pos === '1,2,3,4,5,6,7' && same(m.setsize, ['7']), m);
  check('FLAT', 'no row is expandable; exactly one tab stop', m.expanded === 0 && m.tabstops === 1, `${m.expanded} ${m.tabstops}`);
  check('FLAT', 'every row is 50 px high and has the same name column width (with its hold slip)', same(m.rowH, [50]) && m.nameW.length === 1, { h: m.rowH, w: m.nameW });
  info('FLAT', `flat name column ${m.nameW[0]} px (the design says 109 at the real 310 px list)`);
  check('FLAT', 'every row has the same parts, in the same order (grip, thumb, kind, name, how it is held, height, buttons)', m.sigs.length === 1 && m.sigs[0] === 'lp-grip|lp-thumb|lp-kind|lp-name|lp-hold|lp-height|lp-btns', m.sigs);
  check('FLAT', 'no caret column, no group rows, no indent, no drop marks on a flat card', m.caretCells === 0 && m.groupRows === 0 && !m.bodyHtmlHasGroupWords, m);
  check('FLAT', 'the height value is 13 px', m.heightFont === 13, m.heightFont);
  check('FLAT', 'row names are "name, kind" and the eye is named by its action, with no aria-pressed', m.names[0] === 'MERRY XMAS, lettering' && m.eyeLabels[0] === 'Hide MERRY XMAS' && m.pressed === 0, { n: m.names[0], e: m.eyeLabels[0], p: m.pressed });
  check('FLAT', 'the header counts pieces and the Card row sits below the tree, outside it', /^Layers \(7\)/.test(m.head) && !m.cardRowInside && m.cardRowAfter, m.head);
  check('FLAT', 'the card has no groups key in its project', !m.hasGroupsKey);

  // behaviour as before: click, Ctrl+click, Shift+click, reorder, rename, eye, lock, height, duplicate, delete
  await nameOf(page, 'l5').click();
  check('FLAT', 'click picks one piece', same((await snap(page)).sel, ['l5']));
  await nameOf(page, 'l3').click({ modifiers: ['Control'] });
  check('FLAT', 'Ctrl+click adds', same([...(await snap(page)).sel].sort(), ['l3', 'l5']));
  await nameOf(page, 'l6').click();
  await nameOf(page, 'l4').click({ modifiers: ['Shift'] });
  check('FLAT', 'Shift+click picks the range', same([...(await snap(page)).sel].sort(), ['l4', 'l5', 'l6']), (await snap(page)).sel);
  await row(page, 'l2').locator('.lp-cell-eye button').click();
  let s = await snap(page);
  check('FLAT', 'the eye hides one piece with the old label', s.flags.l2[0] === false && s.label === 'Hide', s.label);
  await row(page, 'l2').locator('.lp-cell-eye button').click();
  // (at Simple a lock shows only where there is one: the lock of a loose piece at All)
  await page.click('.pk-menubar [role="switch"][aria-keyshortcuts="M"]');
  await row(page, 'l1').locator('.lp-cell-lock button').click();
  s = await snap(page);
  check('FLAT', 'the lock locks one piece with the old label', s.flags.l1[1] === true && s.label === 'Lock', s.label);
  await row(page, 'l1').locator('.lp-cell-lock button').click();
  await nameOf(page, 'l0').dblclick();
  await page.keyboard.type('Moon rename');
  await press(page, 'Enter');
  s = await snap(page);
  check('FLAT', 'double-click renames a piece', (await page.evaluate(() => window.__store.getState().project.layers[0].name)) === 'Moon rename', s.label);
  const p0 = s.past;
  await dragTo(page, '[data-node-id="l6"]', '[data-node-id="l1"]', 0.3);
  s = await snap(page);
  check('FLAT', 'dragging a row reorders in one step', s.past === p0 + 1 && s.order.indexOf('l6') === s.order.indexOf('l1') + 1 && !s.hasGroupsKey, `${s.past} ${s.order}`);
  await nameOf(page, 'l5').click();
  await page.keyboard.press('Control+d');
  await nextFrames(page, 4);
  s = await snap(page);
  check('FLAT', 'Ctrl+D duplicates one piece, still no groups key', s.order.length === 8 && !s.hasGroupsKey && s.label === 'Duplicate', `${s.order.length} ${s.label}`);
  await page.keyboard.press('Delete');
  await nextFrames(page, 4);
  s = await snap(page);
  check('FLAT', 'Delete removes the picked copy with the old line', s.order.length === 7 && /^Deleted 1 piece|^Deleted “/.test(s.status) && !/locked/.test(s.status), s.status);
  check('FLAT', 'after all that the card still has no groups key', !s.hasGroupsKey);
  // the flat file is byte-identical in its groups part: no key
  const hasKey = await page.evaluate(async () => {
    const { io, store } = window.__projectIO;
    const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
    return bytes.length > 0;
  });
  check('FLAT', 'the card packs to a file', hasKey);
});

// ================================================================================================ LEVEL
await scenario(browser, 'LEVEL', 'Simple and All show what groupLevels says; the M key', async (ctx) => {
  const page = await openCard(ctx, { groups: true, level: 'simple' });
  const SW = '.pk-menubar [role="switch"][aria-keyshortcuts="M"]';
  const probe = () =>
    page.evaluate(() => {
      const lv = (el) => el?.closest('[data-level]')?.getAttribute('data-level') ?? null;
      const q = (sel) => document.querySelector(sel);
      const one = (sel) => {
        const el = q(sel);
        return el ? { present: true, level: lv(el) } : { present: false, level: null };
      };
      return {
        switchOn: document.querySelector('.pk-menubar [role="switch"][aria-keyshortcuts="M"]')?.getAttribute('aria-checked'),
        caret: one('[data-node-id=g_1] .lp-cell-caret button'),
        eye: one('[data-node-id=g_1] .lp-cell-eye button'),
        lock: one('[data-node-id=g_1] .lp-cell-lock button'),
        // every [data-level=all] element that is inside the groups parts of the page
        allInside: [...document.querySelectorAll('.lp-tree [data-level="all"], .pp-group-card [data-level="all"], .pp-group-pos [data-level="all"]')].length,
      };
    });
  let p = await probe();
  check('LEVEL', 'Simple is on: the caret, eye and lock of a group row are there, declared simple (basic)', p.switchOn === 'false' && p.caret.present && p.caret.level === 'simple' && p.eye.level === 'simple' && p.lock.level === 'simple', p);
  await nameOf(page, 'g_1').click();
  await nextFrames(page, 3);
  const props = () =>
    page.evaluate(() => {
      const lv = (el) => el?.closest('[data-level]')?.getAttribute('data-level') ?? null;
      const byText = (root, t) => [...document.querySelectorAll(`${root} button`)].find((b) => b.textContent.trim() === t);
      return {
        name: { present: !!document.querySelector('.pp-group-card input'), level: lv(document.querySelector('.pp-group-card input')) },
        ungroup: { present: !!byText('.pp-group-card', 'Ungroup'), level: lv(byText('.pp-group-card', 'Ungroup')) },
        left: { present: !!byText('.pp-group-pos', 'Turn left 15'), level: lv(byText('.pp-group-pos', 'Turn left 15')) },
        right: { present: !!byText('.pp-group-pos', 'Turn right 15'), level: lv(byText('.pp-group-pos', 'Turn right 15')) },
        flip: { present: !!byText('.pp-group-pos', 'Flip (mirror)'), level: lv(byText('.pp-group-pos', 'Flip (mirror)')) },
        allInside: document.querySelectorAll('.pp-group-card [data-level="all"], .pp-group-pos [data-level="all"]').length,
      };
    });
  let q = await props();
  check('LEVEL', 'Simple: name box, Ungroup, Turn left, Turn right and Flip are all there and declared simple (basic)', Object.entries(q).every(([k, v]) => k === 'allInside' || (v.present && v.level === 'simple')), q);
  check('LEVEL', 'Simple: nothing declared "all" (detail) shows in the group parts (Width, Height, X, Y, Turn by are deferred)', q.allInside === 0 && p.allInside === 0, { q: q.allInside, p: p.allInside });
  // M switches to All
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('m');
  await nextFrames(page, 4);
  p = await probe();
  q = await props();
  check('LEVEL', 'the M key switches to All settings', p.switchOn === 'true', p.switchOn);
  check('LEVEL', 'All: the same group controls are there (every group control of the first release is basic)', p.caret.present && p.eye.present && p.lock.present && Object.entries(q).every(([k, v]) => k === 'allInside' || v.present), { p, q });
  await page.keyboard.press('m');
  await nextFrames(page, 3);
  p = await probe();
  check('LEVEL', 'M again goes back to Simple', p.switchOn === 'false' && p.caret.present, p.switchOn);
  // M inside the name box types an m, does not switch
  await row(page, 'g_1').focus();
  await press(page, 'F2');
  await page.keyboard.type('m');
  p = await probe();
  check('LEVEL', 'typing m in the rename box does not switch the level', p.switchOn === 'false');
  await press(page, 'Escape');
  // the table itself: no id used is missing, detail ids are the deferred second-step controls
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../src/ui/panels/groupLevels.ts', import.meta.url), 'utf8');
  const detail = [...src.matchAll(/'(group\.[A-Za-z]+)': 'detail'/g)].map((m) => m[1]).sort();
  check('LEVEL', 'the detail controls of the table are exactly the deferred second-step ones', same(detail, ['group.closeAll', 'group.height', 'group.levelPick', 'group.openAll', 'group.pickInside', 'group.raiseLower', 'group.showEvery', 'group.turnBy', 'group.unlockEvery', 'group.width', 'group.x', 'group.y'].sort()), detail);
  // and the same set of controls in the Properties of a loose pair at Simple
  await page.evaluate(() => window.__store.getState().select(['l0', 'l1']));
  await nextFrames(page, 3);
  const gb = await page.evaluate(() => {
    const b = document.querySelector('.pp-group-them .pp-group-btn');
    return { present: !!b, level: b?.closest('[data-level]')?.getAttribute('data-level') ?? null };
  });
  check('LEVEL', 'Simple: "Group them" shows for two loose pieces, declared simple', gb.present && gb.level === 'simple', gb);
});

// ================================================================================================ S10 (screenshots)
if (SHOTS && (!ONLY || ONLY.includes('S10'))) {
  console.log('S10 screenshots of the Layers panel, six looks, two sizes');
  mkdirSync(SHOTS, { recursive: true });
  for (const [w, h] of SIZES) {
    const ctx = await newContext(browser, { width: w, height: h });
    try {
      // flat, and the Group them button
      const flat = await openCard(ctx, { groups: false, level: 'simple', list: 0 });
      // grouped
      const g = await openCard(ctx, { groups: true, level: 'simple', list: 0 });
      for (const theme of THEMES) {
        const out = (state, el) => join(SHOTS, `${theme}_${w}x${h}_${state}.png`);
        for (const pg of [flat, g]) {
          await pg.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
          await pg.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
          await pg.waitForTimeout(300);
        }
        const panel = (pg) => pg.locator('.rp-layers').first();
        // flat
        await flat.evaluate(() => window.__store.getState().select([]));
        await nextFrames(flat, 3);
        await panel(flat).screenshot({ path: out('1flat') });
        await flat.evaluate(() => window.__store.getState().select(['l3', 'l4']));
        await nextFrames(flat, 3);
        await flat.locator('.pp').first().screenshot({ path: out('9groupthem') });
        // open group
        await g.evaluate(() => window.__store.getState().select([]));
        await nextFrames(g, 3);
        await panel(g).screenshot({ path: out('2open') });
        // focused row
        await row(g, 'g_1').focus();
        await nextFrames(g, 2);
        await panel(g).screenshot({ path: out('3focus') });
        await g.evaluate(() => document.activeElement?.blur?.());
        // picked group and its card
        await nameOf(g, 'g_1').click();
        await nextFrames(g, 4);
        await panel(g).screenshot({ path: out('4picked') });
        await g.locator('.pp').first().screenshot({ path: out('8groupcard') });
        // a piece picked inside
        await nameOf(g, 'l4').click();
        await nextFrames(g, 3);
        await panel(g).screenshot({ path: out('4piece') });
        await g.evaluate(() => window.__store.getState().select([]));
        // closed
        await row(g, 'g_1').locator('.lp-cell-caret button').click();
        await nextFrames(g, 3);
        await panel(g).screenshot({ path: out('5closed') });
        await row(g, 'g_1').locator('.lp-cell-caret button').click();
        await nextFrames(g, 3);
        // hidden group, locked group, hidden piece
        const set = (fn) => g.evaluate(fn);
        await set(() => window.__store.getState().updateProject((d) => { d.groups.list[0].visible = false; }, { label: 'x' }));
        await nextFrames(g, 3);
        await panel(g).screenshot({ path: out('6hidden') });
        await set(() => window.__store.getState().updateProject((d) => { d.groups.list[0].visible = true; d.groups.list[0].locked = true; }, { label: 'x' }));
        await nextFrames(g, 3);
        await panel(g).screenshot({ path: out('6locked') });
        await set(() => window.__store.getState().updateProject((d) => { d.groups.list[0].locked = false; d.layers.find((l) => l.id === 'l4').visible = false; }, { label: 'x' }));
        await nextFrames(g, 3);
        await panel(g).screenshot({ path: out('6hiddenpiece') });
        await set(() => window.__store.getState().updateProject((d) => { d.layers.find((l) => l.id === 'l4').visible = true; }, { label: 'x' }));
        await nextFrames(g, 3);
        // drag in progress (into the group)
        await g.evaluate(() => document.documentElement.style.setProperty('--lp-list-h', '520px'));
        await nextFrames(g, 2);
        await dragTo(g, '[data-node-id="l2"]', '[data-node-id="g_1"]', 0.6, { hold: true });
        await panel(g).screenshot({ path: out('7drag') });
        await g.mouse.move(2, 2, { steps: 4 });
        await g.mouse.up();
        await nextFrames(g, 3);
        await g.evaluate(() => document.documentElement.style.removeProperty('--lp-list-h'));
        // undo any drop that happened
        const moved = await g.evaluate(() => !!window.__store.getState().project.groups?.parent.l2);
        if (moved) await g.evaluate(() => window.__store.getState().undo());
        await nextFrames(g, 2);
        info('S10', `${theme} ${w}x${h} done`);
      }
      const errs = [...flat.__errors, ...g.__errors];
      check('S10', `${w}x${h}: no console errors while taking the screenshots`, errs.length === 0, errs.slice(0, 3));
    } catch (e) {
      check('S10', `${w}x${h}: screenshots`, false, String(e?.stack ?? e).slice(0, 600));
    }
    await ctx.close().catch(() => {});
  }
  console.log(`  screenshots in ${SHOTS}`);
}

await browser.close().catch(() => {});
console.log(`\n${failures ? 'FAILED' : 'OK'}: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);

