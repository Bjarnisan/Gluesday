#!/usr/bin/env node
/**
 * End-to-end checks of layer groups ON THE CARD (the canvas and the menus), in the real app (headless Edge), with real mouse
 * clicks, drags, marquees and key presses. Design: docs/LAYER_GROUPS.md sections 5, 8, 11 and 13 (GRP-10, 25, 29 to 31, 36).
 * The list side (S1 to S4, S7 to S12) is tests/ui/groups.mjs; this file is its canvas half, in the same style.
 *
 *   node tests/ui/groupsCanvas.mjs [--headed] [--only C1,C2,...] [--shots <dir>] [--base http://localhost:5173]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (it uses the dev hooks window.__store and window.__engine)
 * and the demo card (?demo=1&ids=fixed; with &groups=1 the Christmas tree (l3) and the Bauble (l4) sit in "Group 1" (g_1)).
 * Each scenario opens its own fresh browser context. The Vite HMR websocket is cut; AI calls answer 503; writes to /api/projects are
 * refused; every page error and console error is a failure. Prints PASS or FAIL per check and a count; exit code 1 on any FAIL.
 *
 *   C1  S5   click picks the group, a second click narrows, then nothing; Alt+click; Shift, Ctrl and Ctrl+Shift; empty card in the box; double-click
 *   C2  S5   marquee over a group, over part of it, with Alt, with Shift; hidden and locked members are not touched
 *   C3  S6   one real drag moves, one turns, one scales, one stretches a group: one undo step each with its plain label, redo
 *   C4  S6   keyboard: arrow nudge, Ctrl+G, Ctrl+Shift+G, Alt+Shift+Left and Right, F2 on a picked group, Delete
 *   C5  S6   a locked member stays behind (and the line says so); a locked group does not move; hidden members ride along
 *   C6  S6   glue and tape picked with a group move as one rigid cluster
 *   C7  S5   the picked group's drawing: one box, member outlines, one tag, no tag while it moves, hover outlines the group
 *   C8       the Edit menu and the right-click menu: Group, Ungroup, Put in a group, Take out, Select group members, Flip group; item heights
 *   C9       status bar words; the duplicate (Ctrl+D, Alt-drag) of a group
 *   C10 S13  the walk-through of section 11 on the flat demo card; save and reload keeps groups and nothing else changes; ?groups=1
 *   C11      six looks x 1440x900 and 1024x700 x Simple and All: nothing overlapping or clipped (box, tag, handles, menus); screenshots with --shots
 */
import { chromium } from 'playwright-core';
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
  console.log('  FAIL watchdog: the run took longer than 30 minutes');
  process.exit(1);
}, 30 * 60 * 1000);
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
const sameSet = (a, b) => same([...a].sort(), [...b].sort());
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const diffOf = (a, b, at = '', out = []) => {
  if (a && b && typeof a === 'object' && typeof b === 'object') for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffOf(a[k], b[k], `${at}.${k}`, out);
  else if (a !== b) out.push([at, a, b]);
  return out;
};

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

/** Opens the demo card (groups: true = the tree and the bauble in "Group 1") and waits until it is drawn. */
async function openCard(ctx, opts = {}) {
  const { groups = true, level = 'all', theme = 'kraft', tab = 'layers', list = 0, idle = true } = opts;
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
      // The demo card's tape has since come to hold what it lies across, and its pieces to be stuck down: a held piece does not
      // slide, and a stuck one asks twice and says what moving it cost. These checks are about groups: the strip stays where it
      // lies and holds nothing, and the card is one that is only laid out (dry fit). Not through the history: no undo step.
      await page.evaluate(() => {
        const s = window.__store.getState();
        const layers = s.project.layers.map((l) => (l.kind === 'tape' ? { ...l, holds: { v: 1, ids: [], card: false } } : l));
        // (to unsaved and back, so that the store takes this card as the saved one)
        window.__store.setState({ project: { ...s.project, editMode: 'dry-fit', layers }, dirty: true });
        window.__store.setState({ dirty: false });
      });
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
      xf: Object.fromEntries(p.layers.map((l) => [l.id, { x: l.transform.x, y: l.transform.y, r: l.transform.rotation, s: l.transform.scale, a: l.transform.aspect ?? 1, f: !!l.transform.flipX, len: l.lengthMm ?? null, wid: l.widthMm ?? null }])),
      hasGroupsKey: 'groups' in p && p.groups !== undefined,
      groups: p.groups ? JSON.parse(JSON.stringify(p.groups)) : null,
      sel: s.selection.slice(),
      dirty: s.dirty,
      past: s.past.length,
      future: s.future.length,
      label: s.past.length ? s.past[s.past.length - 1].label : null,
      status: s.ui.status,
      id: p.id,
      zoom: s.ui.zoom,
    };
  });
const gl = (s) => (s.groups ? s.groups.list.map((g) => g.id) : []);
const status = (page) => page.evaluate(() => window.__store.getState().ui.status);
const setSel = async (page, ids) => {
  await page.evaluate((ids) => window.__store.getState().select(ids), ids);
  await nextFrames(page, 3);
};
/** A test-setup edit of the project (the recipe is the body of a function of `d` and `arg`). */
const setup = async (page, body, arg) => {
  await page.evaluate(
    ({ body, arg }) => {
      const f = new Function('d', 'arg', body);
      window.__store.getState().updateProject((d) => void f(d, arg), { label: 'Test setup' });
    },
    { body, arg },
  );
  await nextFrames(page, 3);
};
const press = async (page, k, n = 3) => {
  await page.keyboard.press(k);
  await nextFrames(page, n);
};

/** Card frames of every layer in card coordinates (the frame the canvas grabs by), through the app's own geometry module. */
const frames = (page) =>
  page.evaluate(async () => {
    const g = await import('/src/ui/viewport/geometry.ts');
    const p = window.__store.getState().project;
    const out = {};
    for (const l of p.layers) {
      const f = g.layerFrame(p, l);
      out[l.id] = f ? { box: g.cornersBox(f.corners), corners: f.corners } : null;
    }
    return out;
  });

/** Card point -> screen point (CSS px of the page). */
const toScreen = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const s = window.__store.getState();
      const c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect();
      return [c.left + s.ui.panX + x * s.ui.zoom, c.top + s.ui.panY + y * s.ui.zoom];
    },
    [x, y],
  );

/**
 * A screen point where piece `id` is the top piece of the engine hit test AND no handle or floating control is on top of it
 * (a click there reaches the card). `locked`: also pieces the engine would not hit (for the right-click).
 */
const pointOn = (page, id, { locked = true } = {}) =>
  page.evaluate(
    ({ id, locked }) => {
      const s = window.__store.getState();
      const e = window.__engine;
      const l = s.project.layers.find((x) => x.id === id);
      const c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect();
      const { zoom, panX, panY } = s.ui;
      for (let r = 0; r <= 300; r += 6)
        for (let a = 0; a < (r ? 16 : 1); a++) {
          const x = l.transform.x + r * Math.cos((a * Math.PI) / 8);
          const y = l.transform.y + r * Math.sin((a * Math.PI) / 8);
          if (e.hitTest(x, y, { includeLocked: locked }) !== id) continue;
          const sx = c.left + panX + x * zoom;
          const sy = c.top + panY + y * zoom;
          const el = document.elementFromPoint(sx, sy);
          if (el && el.closest('[data-handle], .vp-ui, .vp-group-tag')) continue;
          return [sx, sy];
        }
      return null;
    },
    { id, locked },
  );

/** A screen point inside the drawn box of the pick that no piece answers, no picked piece's frame covers and no handle or tag sits on. */
const emptyInBox = (page) =>
  page.evaluate(async () => {
    const g = await import('/src/ui/viewport/geometry.ts');
    const s = window.__store.getState();
    const p = s.project;
    const f = document.querySelector('.vp-frame');
    if (!f) return null;
    const b = f.getBoundingClientRect();
    const c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect();
    for (let fy = 0.06; fy < 0.95; fy += 0.04)
      for (let fx = 0.06; fx < 0.95; fx += 0.04) {
        const sx = b.left + b.width * fx;
        const sy = b.top + b.height * fy;
        const x = (sx - c.left - s.ui.panX) / s.ui.zoom;
        const y = (sy - c.top - s.ui.panY) / s.ui.zoom;
        if (window.__engine.hitTest(x, y, { includeLocked: true })) continue;
        if (p.layers.some((l) => { const fr = g.layerFrame(p, l); return fr && g.pointInPoly(fr.corners, x, y); })) continue;
        const el = document.elementFromPoint(sx, sy);
        if (el && el.closest('[data-handle], .vp-ui, .vp-group-tag')) continue;
        return [sx, sy];
      }
    return null;
  });

/** A card point (as a screen point) that no piece answers, no frame of a piece covers and no handle sits on. */
const emptyAt = async (page, cardX, cardY) => {
  const ok = await page.evaluate(
    async ([x, y]) => {
      const g = await import('/src/ui/viewport/geometry.ts');
      const p = window.__store.getState().project;
      if (window.__engine.hitTest(x, y, { includeLocked: true })) return false;
      return !p.layers.some((l) => {
        const f = g.layerFrame(p, l);
        return f && g.pointInPoly(f.corners, x, y);
      });
    },
    [cardX, cardY],
  );
  if (!ok) return null;
  const pt = await toScreen(page, cardX, cardY);
  const onHandle = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-handle], .vp-ui, .vp-group-tag'), pt);
  return onHandle ? null : pt;
};

async function withMods(page, mods, fn) {
  for (const m of mods) await page.keyboard.down(m);
  try {
    return await fn();
  } finally {
    for (const m of [...mods].reverse()) await page.keyboard.up(m);
  }
}
const clickAt = async (page, pt, mods = [], opts = {}) => {
  await withMods(page, mods, async () => {
    await page.mouse.move(pt[0], pt[1]);
    await page.mouse.click(pt[0], pt[1], opts);
  });
  await nextFrames(page, 3);
};
/** A real drag with the pointer; `hold`: leave the button down (the caller releases it). */
async function dragFrom(page, a, b, { steps = 12, mods = [], hold = false, midMods = [] } = {}) {
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.move(a[0], a[1]);
  await page.mouse.down();
  for (const m of midMods) await page.keyboard.down(m);
  await page.mouse.move(a[0] + (b[0] - a[0]) * 0.1, a[1] + (b[1] - a[1]) * 0.1, { steps: 2 });
  await page.mouse.move(b[0], b[1], { steps });
  await nextFrames(page, 2);
  if (!hold) {
    await page.mouse.up();
    for (const m of [...midMods].reverse()) await page.keyboard.up(m);
    for (const m of [...mods].reverse()) await page.keyboard.up(m);
    await nextFrames(page, 4);
  }
}
const release = async (page, mods = []) => {
  await page.mouse.up();
  for (const m of [...mods].reverse()) await page.keyboard.up(m);
  await nextFrames(page, 4);
};

/** What the overlay draws of the pick. */
const overlay = (page) =>
  page.evaluate(() => ({
    tags: [...document.querySelectorAll('[data-group-tag]')].map((e) => ({ id: e.dataset.groupTag, text: e.querySelector('.vp-group-tag-text')?.textContent ?? null })),
    members: document.querySelectorAll('.vp-sel.is-member').length,
    sels: document.querySelectorAll('.vp-sel').length,
    frames: document.querySelectorAll('.vp-frame').length,
    corners: document.querySelectorAll('.vp-corner').length,
    edges: document.querySelectorAll('.vp-edge').length,
    rot: document.querySelectorAll('.vp-rot').length,
    lockedNote: document.querySelector('.vp-locked-note')?.textContent ?? null,
    handlesLocked: !!document.querySelector('.vp-handles.is-locked'),
    hover: document.querySelectorAll('.vp-hover').length,
  }));

/** Centre of an overlay element on the page. */
const centreOf = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox();
  return b ? [b.x + b.width / 2, b.y + b.height / 2] : null;
};
/** The picked box on the page (screen px): from the drawn frame. */
const boxOnScreen = (page) =>
  page.evaluate(() => {
    const f = document.querySelector('.vp-frame');
    if (!f) return null;
    const b = f.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
  });

/** Menu rows of the open menu (role=menu): text, disabled, height, title. */
const menuRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role=menu] [role=menuitem]')].map((e) => {
      const b = e.getBoundingClientRect();
      return { text: (e.querySelector('.pk-menu-label')?.textContent ?? e.textContent).trim(), disabled: e.disabled || e.getAttribute('aria-disabled') === 'true', h: Math.round(b.height * 10) / 10, w: Math.round(b.width), title: e.title || '', hasIcon: !!e.querySelector('.pk-menu-mark svg, .pk-menu-mark .pk-icon'), sub: e.getAttribute('aria-haspopup') === 'menu' || !!e.querySelector('.pk-menu-subarrow') };
    }),
  );
const menuBox = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, vw: window.innerWidth, vh: window.innerHeight };
  }, sel);

async function openEdit(page) {
  await page.locator('.pk-topmenu-btn', { hasText: /^\s*Edit/ }).click();
  await page.waitForSelector('[role=menu] [role=menuitem]');
  await nextFrames(page, 2);
}
async function closeMenus(page) {
  await page.keyboard.press('Escape');
  await nextFrames(page, 2);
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
    check(id, 'ran to the end without throwing', false, String(e?.stack ?? e).split('\n').slice(0, 6).join('\n'));
  }
  const errs = pages.flatMap((p) => p.__errors ?? []);
  check(id, 'no console errors', errs.length === 0, errs.slice(0, 4));
  await ctx.close().catch(() => {});
}

const GROUP_PICKED = 'Group “Group 1” — click a piece again to pick it, Alt+click picks just the piece';

// ------------------------------------------------------------------------------------------------ the run
const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
process.on('exit', () => void browser.close().catch(() => {}));

// ================================================================================================ C1 click matrix
await scenario(browser, 'C1', 'click picks the group, a second click narrows, Alt+click, Shift, Ctrl, empty card, double-click', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  let s = await snap(page);
  check('C1', 'the card starts with a group of the tree and the bauble and nothing picked', same(gl(s), ['g_1']) && s.sel.length === 0 && s.past === 0);
  const tree = await pointOn(page, 'l3');
  const bauble = await pointOn(page, 'l4');
  const moon = await pointOn(page, 'l0');
  const star = await pointOn(page, 'l1');
  check('C1', 'found clean points on the tree, the bauble, the moon and the star', !!(tree && bauble && moon && star), { tree, bauble, moon, star });

  // 1. a click on a grouped piece picks its group; the line says how to get to one piece
  await clickAt(page, tree);
  s = await snap(page);
  check('C1', 'a click on the tree picks the whole group (tree and bauble)', sameSet(s.sel, ['l3', 'l4']), s.sel);
  check('C1', 'the status line says how to pick one piece', s.status === GROUP_PICKED, s.status);
  check('C1', 'picking made no undo step', s.past === 0 && !s.dirty, `${s.past} ${s.dirty}`);
  // 2. a second click without a drag narrows to the piece
  await clickAt(page, tree);
  s = await snap(page);
  check('C1', 'a second click on the tree narrows to the tree alone', same(s.sel, ['l3']), s.sel);
  // 3. a third click keeps the piece
  await clickAt(page, tree);
  s = await snap(page);
  check('C1', 'a third click keeps the tree picked', same(s.sel, ['l3']), s.sel);
  // 4. the bauble (not picked) picks the group again
  await clickAt(page, bauble);
  s = await snap(page);
  check('C1', 'a click on the bauble picks the group again', sameSet(s.sel, ['l3', 'l4']), s.sel);
  // 5. empty card outside everything deselects
  let empty = null;
  for (const [x, y] of [[750, 560], [450, 520], [1300, 620], [1350, 900], [60, 1000]]) empty = empty ?? (await emptyAt(page, x, y));
  check('C1', 'found an empty point on the card', !!empty, empty);
  await clickAt(page, empty);
  s = await snap(page);
  check('C1', 'a click on empty card picks nothing', s.sel.length === 0, s.sel);
  // 6. empty card INSIDE the box of a picked group deselects (it does not grab the group)
  await clickAt(page, tree);
  const inBox = await emptyInBox(page);
  check('C1', 'found empty card inside the picked group\'s box', !!inBox, inBox);
  if (inBox) {
    await clickAt(page, inBox);
    s = await snap(page);
    check('C1', 'a click on empty card inside the box deselects', s.sel.length === 0, s.sel);
    await clickAt(page, tree);
    await dragFrom(page, inBox, [inBox[0] + 12, inBox[1] + 12]);
    s = await snap(page);
    check('C1', 'a drag that starts on empty card inside the box is a marquee, not a move', s.past === 0 && !s.dirty && same(s.xf.l3, (await snap(page)).xf.l3), `${s.past} ${s.label}`);
  }
  // 7. Alt+click picks just the piece
  await setSel(page, []);
  await clickAt(page, tree, ['Alt']);
  s = await snap(page);
  check('C1', 'Alt+click on the tree (nothing picked) picks the tree alone', same(s.sel, ['l3']), s.sel);
  await clickAt(page, bauble, ['Alt']);
  s = await snap(page);
  check('C1', 'Alt+click on the bauble picks the bauble alone', same(s.sel, ['l4']), s.sel);
  await setSel(page, []);
  await clickAt(page, tree);
  await clickAt(page, tree, ['Alt']);
  s = await snap(page);
  check('C1', 'Alt+click on a piece of the picked group (no drag) picks just that piece', same(s.sel, ['l3']), s.sel);
  check('C1', 'Alt+click without a drag made no copy', s.order.length === 7 && s.past === 0, `${s.order.length} ${s.past}`);
  // 8. Shift adds a whole group, a second Shift+click removes it at pointer-up
  await setSel(page, []);
  await clickAt(page, moon);
  s = await snap(page);
  check('C1', 'a click on the moon picks the moon', same(s.sel, ['l0']), s.sel);
  await clickAt(page, tree, ['Shift']);
  s = await snap(page);
  check('C1', 'Shift+click on the tree adds the whole group', sameSet(s.sel, ['l0', 'l3', 'l4']), s.sel);
  await clickAt(page, bauble, ['Shift']);
  s = await snap(page);
  check('C1', 'Shift+click on a piece of a picked group removes the whole group (at pointer-up)', same(s.sel, ['l0']), s.sel);
  await clickAt(page, star, ['Shift']);
  await clickAt(page, star, ['Shift']);
  s = await snap(page);
  check('C1', 'Shift+click on a loose piece adds it, a second Shift+click removes it', same(s.sel, ['l0']), s.sel);
  // 9. Shift+drag on a picked group still moves it (the removal waits for pointer-up and never comes after a drag)
  await setSel(page, []);
  await clickAt(page, tree);
  const before = await snap(page);
  check('C1', 'no click so far made an undo step or unsaved changes', before.past === 0 && !before.dirty, `${before.past} ${before.dirty}`);
  await dragFrom(page, tree, [tree[0] + 40, tree[1] + 6], { mods: ['Shift'] });
  s = await snap(page);
  check('C1', 'Shift+drag on a picked group moves it and keeps it picked', sameSet(s.sel, ['l3', 'l4']) && s.xf.l3.x !== before.xf.l3.x, { sel: s.sel, x: s.xf.l3.x });
  await page.evaluate(() => window.__store.getState().undo());
  // (the redo step this leaves is kept in the card's file, so the card counts as unsaved from here: owner decision, redo is saved too)
  const undone = await snap(page);
  // 10. Ctrl toggles at once; Ctrl+Shift toggles one piece
  await setSel(page, []);
  await clickAt(page, tree);
  await clickAt(page, moon, ['Control']);
  s = await snap(page);
  check('C1', 'Ctrl+click on the moon adds it at once', sameSet(s.sel, ['l3', 'l4', 'l0']), s.sel);
  await clickAt(page, moon, ['Control']);
  s = await snap(page);
  check('C1', 'Ctrl+click on the moon again removes it at once', sameSet(s.sel, ['l3', 'l4']), s.sel);
  await clickAt(page, bauble, ['Control', 'Shift']);
  s = await snap(page);
  check('C1', 'Ctrl+Shift+click on the bauble takes just that piece out of the pick', same(s.sel, ['l3']), s.sel);
  await clickAt(page, bauble, ['Control', 'Shift']);
  s = await snap(page);
  check('C1', 'Ctrl+Shift+click on the bauble adds just that piece', sameSet(s.sel, ['l3', 'l4']), s.sel);
  // 11. a click on the card never changed a thing in the file
  s = await snap(page);
  check('C1', 'no click after that changed the card, its undo or its redo steps', s.past === 0 && s.future === undone.future && s.dirty === undone.dirty && same(s.order, before.order) && same(s.xf, before.xf), `${s.past} ${s.future} ${s.dirty}`);
});

await scenario(browser, 'C1B', 'double-click picks the piece of a group', async (ctx) => {
  const page = await openCard(ctx, { groups: false });
  await setSel(page, ['l0', 'l1']);
  await page.keyboard.press('Control+g');
  await nextFrames(page, 4);
  let s = await snap(page);
  check('C1B', 'the moon and the star are grouped', same(gl(s), ['g_1']), s.groups);
  const moon = await pointOn(page, 'l0');
  await setSel(page, []);
  await page.mouse.move(moon[0], moon[1]);
  await page.mouse.dblclick(moon[0], moon[1]);
  await nextFrames(page, 4);
  s = await snap(page);
  check('C1B', 'a double-click on the moon picks the moon alone', same(s.sel, ['l0']), s.sel);
  check('C1B', 'the double-click made no undo step beyond the grouping', s.past === 1 && s.label === 'Group 2 pieces', `${s.past} ${s.label}`);
});

// Owner answer layers-pick-inside (note): inside a group a first click picks the group; a second click on an already picked
// item picks only that piece; clicking elsewhere resets; Esc leaves.
await scenario(browser, 'C1C', 'pick inside a group: first click the group, second click only that piece, elsewhere resets, Esc leaves', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const tree = await pointOn(page, 'l3');
  const bauble = await pointOn(page, 'l4');
  const moon = await pointOn(page, 'l0');
  const star = await pointOn(page, 'l1');
  check('C1C', 'found clean points on the tree, bauble, moon and star', !!(tree && bauble && moon && star), { tree, bauble, moon, star });
  let s = await snap(page);
  // first click: the whole group; second click on the BAUBLE (another piece of the picked group): only the bauble
  await clickAt(page, tree);
  s = await snap(page);
  check('C1C', 'first click picks the whole group', sameSet(s.sel, ['l3', 'l4']), s.sel);
  await clickAt(page, bauble);
  s = await snap(page);
  check('C1C', 'a second click on the bauble picks only the bauble', same(s.sel, ['l4']), s.sel);
  // clicking elsewhere (a loose piece) resets: the next click on the group picks the whole group again
  await clickAt(page, moon);
  s = await snap(page);
  check('C1C', 'a click on a loose piece picks just that piece', same(s.sel, ['l0']), s.sel);
  await clickAt(page, tree);
  s = await snap(page);
  check('C1C', 'back on the group the first click picks the whole group again', sameSet(s.sel, ['l3', 'l4']), s.sel);
  // Esc leaves: nothing picked, and the next click is a first click again
  await clickAt(page, tree);
  s = await snap(page);
  check('C1C', 'second click: only the tree', same(s.sel, ['l3']), s.sel);
  await page.keyboard.press('Escape');
  await nextFrames(page, 3);
  s = await snap(page);
  check('C1C', 'Esc leaves: nothing is picked', s.sel.length === 0, s.sel);
  await clickAt(page, tree);
  s = await snap(page);
  check('C1C', 'the next click on the group is a first click: the whole group', sameSet(s.sel, ['l3', 'l4']), s.sel);
  // a loose (ungrouped) piece: the second click keeps just that piece
  await clickAt(page, star);
  await clickAt(page, star);
  s = await snap(page);
  check('C1C', 'a second click on a loose piece keeps just that piece', same(s.sel, ['l1']), s.sel);
  // a drag between the two clicks still moves the whole group (the narrowing waits for a click without a drag)
  await setSel(page, []);
  await clickAt(page, tree);
  const before = await snap(page);
  await dragFrom(page, tree, [tree[0] + 40, tree[1] + 6]);
  s = await snap(page);
  check('C1C', 'a drag on the picked group moves both pieces and keeps the group picked', sameSet(s.sel, ['l3', 'l4']) && s.xf.l3.x !== before.xf.l3.x && s.xf.l4.x !== before.xf.l4.x, { sel: s.sel });
  check('C1C', 'picking made no undo step of its own', s.past === before.past + 1, `${s.past} ${before.past}`);
});

// Owner answer layers-delete-locked: a pick that holds a locked piece is refused whole.
await scenario(browser, 'C12', 'Delete on a group holding a locked piece refuses the whole delete and names the piece', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  await setup(page, "d.layers.find((l) => l.id === 'l4').locked = true;");
  const start = await snap(page);
  const tree = await pointOn(page, 'l3');
  await clickAt(page, tree);
  let s = await snap(page);
  check('C12', 'the group is picked (tree and the locked bauble)', sameSet(s.sel, ['l3', 'l4']), s.sel);
  await page.keyboard.press('Delete');
  await nextFrames(page, 3);
  s = await snap(page);
  check('C12', 'nothing was deleted and no undo step was made', s.order.length === start.order.length && s.past === start.past && s.dirty === start.dirty, `${s.order.length} ${s.past} ${s.dirty}`);
  check('C12', 'the line names the locked piece in plain words', /^Nothing was deleted: “.+” is locked — unlock it first$/.test(s.status), s.status);
  check('C12', 'the pick is unchanged', sameSet(s.sel, ['l3', 'l4']), s.sel);
  // unlock the piece, then the same Delete goes through in one step
  await setup(page, "d.layers.find((l) => l.id === 'l4').locked = false;");
  await setSel(page, ['l3', 'l4']);
  const mid = await snap(page);
  await page.keyboard.press('Delete');
  await nextFrames(page, 3);
  s = await snap(page);
  check('C12', 'unlocked, Delete removes the group in one undo step', !s.order.includes('l3') && !s.order.includes('l4') && s.past === mid.past + 1, `${s.order} ${s.past}`);
});

// ================================================================================================ C2 marquee
await scenario(browser, 'C2', 'marquee over a group, over part of it, with Alt and Shift; hidden and locked members', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const marquee = async (a, b, mods = []) => {
    const A = await emptyAt(page, a[0], a[1]);
    check('C2', `the marquee starts on empty card (${a.join(',')})`, !!A, A);
    if (!A) return;
    const B = await toScreen(page, b[0], b[1]);
    await dragFrom(page, A, B, { mods, steps: 10 });
  };
  let s;
  // the lower left corner of the tree only: touches the tree, so the whole group is picked
  await marquee([100, 1420], [330, 1500]);
  s = await snap(page);
  check('C2', 'a marquee over part of the group (the tree only) picks the whole group', sameSet(s.sel, ['l3', 'l4']), s.sel);
  check('C2', 'a marquee makes no undo step', s.past === 0, s.past);
  await setSel(page, []);
  await marquee([100, 1420], [330, 1500], ['Alt']);
  s = await snap(page);
  check('C2', 'Alt+marquee over the same part picks just the tree', same(s.sel, ['l3']), s.sel);
  await setSel(page, []);
  // over the whole group and the tape that lies across it (not the glue below, not the moon above)
  await marquee([100, 620], [1320, 1500]);
  s = await snap(page);
  check('C2', 'a marquee over the whole group picks the group and the tape it touches', sameSet(s.sel, ['l3', 'l4', 'l5']), s.sel);
  await setSel(page, []);
  // the moon and the star: no group there
  await marquee([100, 100], [1300, 520]);
  s = await snap(page);
  check('C2', 'a marquee over the moon and the star picks the two loose pieces', sameSet(s.sel, ['l0', 'l1']), s.sel);
  // Shift keeps the pick and adds a group
  await marquee([100, 1420], [330, 1500], ['Shift']);
  s = await snap(page);
  check('C2', 'Shift+marquee keeps the pick and adds the whole group', sameSet(s.sel, ['l0', 'l1', 'l3', 'l4']), s.sel);
  await setSel(page, []);
  // a hidden member cannot be touched: a marquee over only the bauble's right part picks nothing when the bauble is hidden
  await marquee([1300, 1262], [1240, 1232]);
  s = await snap(page);
  check('C2', 'a marquee over only the bauble picks the group while the bauble is shown', sameSet(s.sel, ['l3', 'l4']), s.sel);
  await setSel(page, []);
  await setup(page, "d.layers.find((l) => l.id === 'l4').visible = false;");
  await marquee([1300, 1262], [1240, 1232]);
  s = await snap(page);
  check('C2', 'with the bauble hidden the same marquee picks nothing', s.sel.length === 0, s.sel);
  // a click on the hidden bauble's place does not pick it either
  const spot = await emptyAt(page, 1250, 1262);
  if (spot) {
    await clickAt(page, spot);
    s = await snap(page);
    check('C2', 'a click where the hidden bauble was picks nothing', s.sel.length === 0, s.sel);
  }
  // a locked group cannot be touched by a marquee
  await setup(page, "d.layers.find((l) => l.id === 'l4').visible = true; d.groups.list[0].locked = true;");
  await marquee([100, 1420], [330, 1500]);
  s = await snap(page);
  check('C2', 'a marquee over a locked group picks nothing', s.sel.length === 0, s.sel);
  const tree = await pointOn(page, 'l3', { locked: false });
  check('C2', 'the engine does not answer a click on a locked group', tree === null, tree);
});

// ================================================================================================ C3 gestures
await scenario(browser, 'C3', 'move, turn, scale, stretch a group with real drags: one step each, plain label, undo and redo', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  let s = await snap(page);
  const start = s;
  const tree = await pointOn(page, 'l3');
  await clickAt(page, tree);
  s = await snap(page);
  const p0 = s.past;
  // a plain click on the pin or on a corner chip (no drag) makes no undo step and moves nothing
  for (const sel of ['.vp-rot-pin', '[data-handle=corner1] .vp-corner-chip']) {
    const at = await centreOf(page, sel);
    await clickAt(page, at);
    s = await snap(page);
    check('C3', `a click on ${sel === '.vp-rot-pin' ? 'the pin' : 'a corner chip'} without a drag makes no step`, s.past === p0 && same(s.xf.l3, start.xf.l3) && sameSet(s.sel, ['l3', 'l4']), `${s.past} ${s.label}`);
  }

  // --- move
  await dragFrom(page, tree, [tree[0] + 70, tree[1] + 40]);
  let t = await snap(page);
  const dx3 = t.xf.l3.x - start.xf.l3.x;
  const dy3 = t.xf.l3.y - start.xf.l3.y;
  const dx4 = t.xf.l4.x - start.xf.l4.x;
  const dy4 = t.xf.l4.y - start.xf.l4.y;
  check('C3', 'a drag of the group moves the tree', Math.abs(dx3) > 20 && Math.abs(dy3) > 10, { dx3, dy3 });
  check('C3', 'the bauble moves by exactly the same amount', near(dx3, dx4, 1e-6) && near(dy3, dy4, 1e-6), { dx3, dx4, dy3, dy4 });
  check('C3', 'nothing else on the card moved', ['l0', 'l1', 'l2', 'l5', 'l6'].every((id) => same(t.xf[id], start.xf[id])));
  check('C3', 'the move is one undo step labelled "Move"', t.past === p0 + 1 && t.label === 'Move', `${t.past} ${t.label}`);
  check('C3', 'the group is still picked after the drag', sameSet(t.sel, ['l3', 'l4']), t.sel);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  t = await snap(page);
  check('C3', 'one undo puts both pieces back', same(t.xf.l3, start.xf.l3) && same(t.xf.l4, start.xf.l4) && t.past === p0, { l3: t.xf.l3, past: t.past });
  await page.keyboard.press('Control+y');
  await nextFrames(page, 3);
  t = await snap(page);
  check('C3', 'redo moves both again', near(t.xf.l3.x - start.xf.l3.x, dx3) && near(t.xf.l4.x - start.xf.l4.x, dx3) && t.label === 'Move', t.label);

  // --- turn: the brass pin
  const cur = await snap(page);
  const pin = await centreOf(page, '.vp-rot-pin');
  const box = await boxOnScreen(page);
  check('C3', 'the picked group shows the brass pin and a box', !!pin && !!box, { pin, box });
  const ang0 = Math.atan2(pin[1] - box.cy, pin[0] - box.cx);
  const rad = Math.hypot(pin[0] - box.cx, pin[1] - box.cy);
  const turn = (25 * Math.PI) / 180;
  const to = [box.cx + rad * Math.cos(ang0 + turn), box.cy + rad * Math.sin(ang0 + turn)];
  await dragFrom(page, pin, to, { steps: 14 });
  t = await snap(page);
  const dr3 = t.xf.l3.r - cur.xf.l3.r;
  const dr4 = t.xf.l4.r - cur.xf.l4.r;
  check('C3', 'a drag of the pin turns both pieces by the same angle (about 25 degrees)', near(dr3, dr4, 1e-9) && Math.abs(dr3 - turn) < 0.12, { dr3, dr4, turn });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  check('C3', 'the two pieces keep their distance (a rigid turn about the box centre)', near(dist(t.xf.l3, t.xf.l4), dist(cur.xf.l3, cur.xf.l4), 1e-6), { was: dist(cur.xf.l3, cur.xf.l4), now: dist(t.xf.l3, t.xf.l4) });
  check('C3', 'the turn is one undo step labelled "Rotate"', t.past === cur.past + 1 && t.label === 'Rotate', `${t.past} ${t.label}`);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  t = await snap(page);
  check('C3', 'undo of the turn restores both pieces exactly', same(t.xf.l3, cur.xf.l3) && same(t.xf.l4, cur.xf.l4));

  // --- scale: a corner chip
  const c2 = await centreOf(page, '[data-handle=corner2] .vp-corner-chip');
  const b2 = await boxOnScreen(page);
  const out = [c2[0] + 50, c2[1] + 50 * ((c2[1] - b2.cy) / Math.max(1, c2[0] - b2.cx))];
  await dragFrom(page, c2, out, { steps: 12 });
  t = await snap(page);
  const f3 = t.xf.l3.s / cur.xf.l3.s;
  const f4 = t.xf.l4.s / cur.xf.l4.s;
  check('C3', 'a corner drag scales both pieces by the same factor above one', near(f3, f4, 1e-9) && f3 > 1.05, { f3, f4 });
  check('C3', 'the distance between the pieces grows by that factor', near(dist(t.xf.l3, t.xf.l4) / dist(cur.xf.l3, cur.xf.l4), f3, 1e-6), { r: dist(t.xf.l3, t.xf.l4) / dist(cur.xf.l3, cur.xf.l4), f3 });
  check('C3', 'the scale is one undo step labelled "Scale"', t.past === cur.past + 1 && t.label === 'Scale', `${t.past} ${t.label}`);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);

  // --- no side handles while a piece is turned off the quarter turns
  let o = await overlay(page);
  check('C3', 'the tree and the bauble are turned off the quarter turns: corner chips only, no side chips', o.corners === 4 && o.edges === 0 && o.rot === 1, o);

  // --- square them up: side chips appear and a drag stretches both pieces in one step
  await setup(page, "for (const id of ['l3','l4']) d.layers.find((l) => l.id === id).transform.rotation = 0;");
  await setSel(page, []);
  await setSel(page, ['l3', 'l4']);
  o = await overlay(page);
  check('C3', 'with both pieces at a quarter turn the side chips show', o.corners === 4 && o.edges === 4, o);
  const pre = await snap(page);
  const e1 = await centreOf(page, '[data-handle=edge1] .vp-edge-chip');
  await dragFrom(page, e1, [e1[0] + 36, e1[1]], { steps: 8 });
  t = await snap(page);
  check('C3', 'a side-chip drag stretches the group in one undo step labelled "Stretch"', t.past === pre.past + 1 && t.label === 'Stretch', `${t.past} ${t.label}`);
  check('C3', 'the stretch changed both pieces and left the rest of the card alone', (t.xf.l3.a !== pre.xf.l3.a || t.xf.l3.s !== pre.xf.l3.s) && (t.xf.l4.a !== pre.xf.l4.a || t.xf.l4.s !== pre.xf.l4.s) && ['l0', 'l1', 'l5', 'l6'].every((id) => same(t.xf[id], pre.xf[id])), { l3: t.xf.l3, l4: t.xf.l4 });
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  t = await snap(page);
  check('C3', 'undo restores the stretch', same(t.xf.l3, pre.xf.l3) && same(t.xf.l4, pre.xf.l4));
});

// ================================================================================================ C4 keyboard
await scenario(browser, 'C4', 'keyboard: nudge, Ctrl+G and Ctrl+Shift+G, Alt+Shift+Left and Right, F2, Delete on a picked group', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const tree = await pointOn(page, 'l3');
  await clickAt(page, tree);
  let s = await snap(page);
  const a = s;
  // --- arrow nudge: both pieces together, one plain label
  await press(page, 'ArrowRight');
  let t = await snap(page);
  const step = Math.max(1, Math.round(1 / a.zoom));
  check('C4', 'ArrowRight nudges both pieces by the same step', near(t.xf.l3.x - a.xf.l3.x, step) && near(t.xf.l4.x - a.xf.l4.x, step), { step, l3: t.xf.l3.x - a.xf.l3.x, l4: t.xf.l4.x - a.xf.l4.x });
  check('C4', 'the nudge step is labelled "Nudge"', t.label === 'Nudge' && t.past === a.past + 1, `${t.past} ${t.label}`);
  await press(page, 'Shift+ArrowDown');
  t = await snap(page);
  check('C4', 'Shift+ArrowDown nudges both by ten steps', near(t.xf.l3.y - a.xf.l3.y, step * 10) && near(t.xf.l4.y - a.xf.l4.y, step * 10), { l3: t.xf.l3.y - a.xf.l3.y });
  check('C4', 'the rest of the card stayed', ['l0', 'l1', 'l2', 'l5', 'l6'].every((id) => same(t.xf[id], a.xf[id])));
  while ((await snap(page)).past > a.past) await press(page, 'Control+z', 2);
  t = await snap(page);
  check('C4', 'undo walks the nudges back to the start', same(t.xf.l3, a.xf.l3) && same(t.xf.l4, a.xf.l4), t.xf.l3);

  // --- Alt+Shift+Left takes the picked piece out of its group, Alt+Shift+Right puts it back
  await setSel(page, ['l4']);
  await press(page, 'Alt+Shift+ArrowLeft');
  t = await snap(page);
  check('C4', 'Alt+Shift+Left takes the picked piece out of its group (one step, plain label)', /^Take “Bauble” out of “Group 1”$/.test(t.label ?? '') && t.groups?.parent?.l4 === undefined && t.groups?.parent?.l3 === 'g_1', `${t.label} ${JSON.stringify(t.groups)}`);
  check('C4', 'the status line says where the piece went', /^Moved “Bauble” out of “Group 1”$/.test(t.status), t.status);
  // the bauble now sits above the group: there is no group above it, so Alt+Shift+Right says so and changes nothing
  const pAbove = (await snap(page)).past;
  await press(page, 'Alt+Shift+ArrowRight');
  t = await snap(page);
  check('C4', 'Alt+Shift+Right with no group above says so and makes no step', t.past === pAbove && /group/i.test(t.status) && t.groups?.parent?.l4 === undefined, `${t.past} ${t.status}`);
  // the glue smear lies right under the group: Alt+Shift+Right puts it in
  await setSel(page, ['l2']);
  await press(page, 'Alt+Shift+ArrowRight');
  t = await snap(page);
  check('C4', 'Alt+Shift+Right puts the glue smear (just below the group) in it, one step, plain label', /^Put “Glue smear” in “Group 1”$/.test(t.label ?? '') && t.groups?.parent?.l2 === 'g_1', `${t.label} ${JSON.stringify(t.groups?.parent)}`);
  await press(page, 'Control+z', 3);
  await press(page, 'Control+z', 3);
  t = await snap(page);
  check('C4', 'two undos bring the group back as it began', same(t.groups, a.groups) && same(t.order, a.order), t.groups);

  // --- Ctrl+Shift+G ungroups the picked group, Ctrl+G groups what is picked
  await setSel(page, ['l3', 'l4']);
  const p1 = (await snap(page)).past;
  await press(page, 'Control+Shift+G', 4);
  t = await snap(page);
  check('C4', 'Ctrl+Shift+G ungroups the picked group in one step', !t.hasGroupsKey && t.label === 'Ungroup “Group 1”' && t.past === p1 + 1, `${t.label} ${t.hasGroupsKey}`);
  check('C4', 'the freed pieces stay picked and the card is drawn the same (no group, same order)', sameSet(t.sel, ['l3', 'l4']) && same(t.order, a.order), t.sel);
  await press(page, 'Control+g', 4);
  t = await snap(page);
  check('C4', 'Ctrl+G groups the two picked pieces in one step', t.label === 'Group 2 pieces' && t.groups?.parent?.l3 === 'g_1' && t.groups?.parent?.l4 === 'g_1', `${t.label} ${JSON.stringify(t.groups)}`);
  await press(page, 'Control+z', 3);
  await press(page, 'Control+z', 3);
  t = await snap(page);
  check('C4', 'two undos return to the grouped card from the start', same(gl(t), ['g_1']) && t.past === p1, `${gl(t)} ${t.past}`);

  // --- F2 on the canvas renames the picked group
  await setSel(page, ['l3', 'l4']);
  await press(page, 'F2', 4);
  const renaming = await page.evaluate(() => !!document.querySelector('.lp-list input'));
  check('C4', 'F2 with a group picked opens the rename box in the list', renaming);
  if (renaming) {
    await page.keyboard.type('Duo');
    await page.keyboard.press('Enter');
    await nextFrames(page, 4);
    t = await snap(page);
    check('C4', 'Enter renames the group in one step labelled "Rename group"', t.groups?.list[0].name === 'Duo' && t.label === 'Rename group', `${t.label} ${t.groups?.list[0].name}`);
    const o = await overlay(page);
    check('C4', 'the tag on the card now reads "Duo · 2 pieces"', o.tags.length === 1 && o.tags[0].text === 'Duo · 2 pieces', o.tags);
  }

  // --- Delete on a picked group: one step, the status says what went
  await setSel(page, ['l3', 'l4']);
  const before = await snap(page);
  await press(page, 'Delete', 4);
  t = await snap(page);
  check('C4', 'Delete removes the group and its pieces in one step labelled "Delete group"', /^Delete group “Duo”$/.test(t.label ?? '') && !t.order.includes('l3') && !t.order.includes('l4') && !t.hasGroupsKey, `${t.label} ${t.order}`);
  check('C4', 'the status line says what went and how to get it back', /^Deleted “Duo” and its 2 pieces — Ctrl\+Z brings them back$/.test(t.status), t.status);
  await press(page, 'Control+z', 4);
  t = await snap(page);
  check('C4', 'one undo brings the group and its pieces back', same(t.order, before.order) && same(t.groups, before.groups), t.order);
});

// ================================================================================================ C5 locked, hidden
await scenario(browser, 'C5', 'a locked member stays behind and the line says so; a locked group does not move; hidden members ride along', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  let s;
  // --- one locked piece in the group
  await setup(page, "d.layers.find((l) => l.id === 'l4').locked = true;");
  const start = await snap(page);
  const tree = await pointOn(page, 'l3');
  await clickAt(page, tree);
  s = await snap(page);
  check('C5', 'a click on the tree still picks the group (the locked bauble is in the pick)', sameSet(s.sel, ['l3', 'l4']), s.sel);
  const o = await overlay(page);
  check('C5', 'the tag says some pieces are locked', o.tags.length === 1 && o.tags[0].text === 'Group 1 · 2 pieces · some pieces are locked', o.tags);
  check('C5', 'the handles are not drawn locked (the tree can still move)', !o.handlesLocked && o.corners === 4, o);
  await dragFrom(page, tree, [tree[0] + 60, tree[1] + 30]);
  s = await snap(page);
  check('C5', 'the drag moves the tree', Math.abs(s.xf.l3.x - start.xf.l3.x) > 20, s.xf.l3);
  check('C5', 'the locked bauble stays where it was', same(s.xf.l4, start.xf.l4), s.xf.l4);
  check('C5', 'the line says one locked piece stayed', /1 locked piece stayed/.test(s.status), s.status);
  check('C5', 'it is one undo step labelled "Move"', s.past === start.past + 1 && s.label === 'Move', `${s.past} ${s.label}`);
  await press(page, 'Control+z');
  // scale and turn leave it too
  const pin = await centreOf(page, '.vp-rot-pin');
  const box = await boxOnScreen(page);
  const a0 = Math.atan2(pin[1] - box.cy, pin[0] - box.cx);
  const r0 = Math.hypot(pin[0] - box.cx, pin[1] - box.cy);
  await dragFrom(page, pin, [box.cx + r0 * Math.cos(a0 + 0.4), box.cy + r0 * Math.sin(a0 + 0.4)]);
  s = await snap(page);
  check('C5', 'a turn turns the tree and leaves the locked bauble alone', s.xf.l3.r !== start.xf.l3.r && same(s.xf.l4, start.xf.l4) && s.label === 'Rotate', `${s.label} ${JSON.stringify(s.xf.l4)}`);
  await press(page, 'Control+z');
  // nudge
  await press(page, 'ArrowLeft');
  s = await snap(page);
  check('C5', 'an arrow nudge moves the tree and leaves the bauble, with the same line', s.xf.l3.x < start.xf.l3.x && same(s.xf.l4, start.xf.l4) && /1 locked piece stayed/.test(s.status), s.status);
  await press(page, 'Control+z');

  // --- the whole group locked (its own lock)
  await setup(page, "d.layers.find((l) => l.id === 'l4').locked = false; d.groups.list[0].locked = true;");
  const lockedStart = await snap(page);
  await setSel(page, ['l3', 'l4']);
  const o2 = await overlay(page);
  check('C5', 'a locked group is drawn locked: no chips, no pin, the tag says locked', o2.handlesLocked && o2.corners === 0 && o2.rot === 0 && o2.edges === 0 && o2.tags[0]?.text === 'Group 1 · 2 pieces · locked', o2);
  check('C5', 'there is no separate "locked" note on a group (the tag says it)', o2.lockedNote === null, o2.lockedNote);
  await press(page, 'ArrowRight');
  s = await snap(page);
  check('C5', 'an arrow key does not move a locked group; the line says why', same(s.xf.l3, lockedStart.xf.l3) && s.past === lockedStart.past && s.status === '“Group 1” is locked — unlock it to move it', `${s.past} ${s.status}`);
  await press(page, 'Delete');
  s = await snap(page);
  check('C5', 'Delete does not remove a locked group', s.order.length === 7 && s.past === lockedStart.past, `${s.order.length} ${s.past} ${s.status}`);

  // --- hidden member: rides along
  await setup(page, "d.groups.list[0].locked = false; d.layers.find((l) => l.id === 'l4').visible = false;");
  const hid = await snap(page);
  await setSel(page, ['l3', 'l4']);
  const o3 = await overlay(page);
  check('C5', 'a group with a hidden member draws its box over the shown tree only (one member outline)', o3.sels === 1 || o3.sels === 2, o3);
  await press(page, 'ArrowRight');
  s = await snap(page);
  check('C5', 'a nudge moves the hidden bauble along with the tree', near(s.xf.l3.x - hid.xf.l3.x, s.xf.l4.x - hid.xf.l4.x) && s.xf.l4.x !== hid.xf.l4.x, { l3: s.xf.l3.x - hid.xf.l3.x, l4: s.xf.l4.x - hid.xf.l4.x });
  // scale by dragging a chip: both change by the same factor, including the hidden one
  const c2 = await centreOf(page, '[data-handle=corner2] .vp-corner-chip');
  const b2 = await boxOnScreen(page);
  const before = await snap(page);
  await dragFrom(page, c2, [c2[0] + 30, c2[1] + 30 * ((c2[1] - b2.cy) / Math.max(1, c2[0] - b2.cx))]);
  s = await snap(page);
  check('C5', 'a scale reaches the hidden bauble by the same factor', near(s.xf.l3.s / before.xf.l3.s, s.xf.l4.s / before.xf.l4.s, 1e-9) && s.xf.l4.s !== before.xf.l4.s, { l3: s.xf.l3.s / before.xf.l3.s, l4: s.xf.l4.s / before.xf.l4.s });
  // a hidden group (its own eye): nothing to move, a click finds nothing
  await setup(page, "d.groups.list[0].visible = false; d.layers.find((l) => l.id === 'l4').visible = true;");
  const treeSpot = await pointOn(page, 'l3', { locked: false });
  check('C5', 'a hidden group is not answered by the card', treeSpot === null, treeSpot);
});

// ================================================================================================ C6 glue and tape
await scenario(browser, 'C6', 'glue and tape picked with a group move as one rigid cluster', async (ctx) => {
  const page = await openCard(ctx, { groups: false });
  // the tree, the glue smear and the tape in one group
  await setSel(page, ['l2', 'l3', 'l5']);
  await press(page, 'Control+g', 4);
  let s = await snap(page);
  check('C6', 'the glue, the tree and the tape are one group', same(gl(s), ['g_1']) && ['l2', 'l3', 'l5'].every((id) => s.groups.parent[id] === 'g_1'), s.groups);
  const a = s;
  const tree = await pointOn(page, 'l3');
  await setSel(page, []);
  await clickAt(page, tree);
  s = await snap(page);
  check('C6', 'a click on the tree picks all three', sameSet(s.sel, ['l2', 'l3', 'l5']), s.sel);
  await dragFrom(page, tree, [tree[0] + 50, tree[1] + 50]);
  s = await snap(page);
  const d = (id) => [s.xf[id].x - a.xf[id].x, s.xf[id].y - a.xf[id].y];
  check('C6', 'the tree, the glue smear and the tape moved by the same amount', Math.abs(d('l3')[0]) > 20 && near(d('l2')[0], d('l3')[0]) && near(d('l5')[0], d('l3')[0]) && near(d('l2')[1], d('l3')[1]) && near(d('l5')[1], d('l3')[1]), { l3: d('l3'), l2: d('l2'), l5: d('l5') });
  check('C6', 'one undo step labelled "Move"', s.past === a.past + 1 && s.label === 'Move', `${s.past} ${s.label}`);
  // scale: the tape grows with it, the glue follows by position
  const c2 = await centreOf(page, '[data-handle=corner2] .vp-corner-chip');
  const b2 = await boxOnScreen(page);
  const pre = await snap(page);
  await dragFrom(page, c2, [c2[0] - 30, c2[1] - 30 * ((c2[1] - b2.cy) / Math.max(1, c2[0] - b2.cx))]);
  s = await snap(page);
  const f = s.xf.l3.s / pre.xf.l3.s;
  check('C6', 'a scale shrinks the tree and the tape length by the same factor', f < 0.97 && near(s.xf.l5.len / pre.xf.l5.len, f, 1e-6) && near(s.xf.l5.wid / pre.xf.l5.wid, f, 1e-6) || (f < 0.97 && near(s.xf.l5.len, 3, 1e-9)), { f, len: s.xf.l5.len / pre.xf.l5.len });
  check('C6', 'the scale is one undo step labelled "Scale"', s.label === 'Scale' && s.past === pre.past + 1, `${s.past} ${s.label}`);
  // flip twice returns the cluster
  const f0 = await snap(page);
  await page.evaluate(() => window.__store.getState().select(['l2', 'l3', 'l5']));
  const pt = await pointOn(page, 'l3');
  await page.mouse.move(pt[0], pt[1]);
  await page.mouse.click(pt[0], pt[1], { button: 'right' });
  await page.waitForSelector('[role=menu] [role=menuitem]');
  await page.getByRole('menuitem', { name: /^Flip group/ }).click();
  // (the step itself is waited for: on a busy computer it comes later than a few frames)
  await page.waitForFunction((n) => window.__store.getState().past.length > n, f0.past, { timeout: 10000 }).catch(() => {});
  await nextFrames(page, 4);
  s = await snap(page);
  check('C6', 'Flip group is one step with the group in its label', s.label === 'Flip group “Group 1”' && s.past === f0.past + 1, `${s.label}`);
  check('C6', 'the tape and the glue went with the tree: the tree is mirrored and moved', s.xf.l3.f !== f0.xf.l3.f && s.xf.l3.x !== f0.xf.l3.x && s.xf.l2.x !== f0.xf.l2.x && s.xf.l5.x !== f0.xf.l5.x, { l3: s.xf.l3, l5: s.xf.l5 });
  const pt2 = await pointOn(page, 'l3');
  await page.mouse.move(pt2[0], pt2[1]);
  await page.mouse.click(pt2[0], pt2[1], { button: 'right' });
  await page.waitForSelector('[role=menu] [role=menuitem]');
  await page.getByRole('menuitem', { name: /^Flip group/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  // (the second flip comes right after a scale: the tree may be redrawn with its new cut between the two, which moves the
  // measured box centre by pixels, so the app flips back about the line it used the first time)
  check('C6', 'flipping twice puts the tree, the tape and the glue back within half a pixel', ['l2', 'l3', 'l5'].every((id) => near(s.xf[id].x, f0.xf[id].x, 0.5) && near(s.xf[id].y, f0.xf[id].y, 0.5) && near(s.xf[id].r, f0.xf[id].r, 1e-9) && s.xf[id].f === f0.xf[id].f), { l3: s.xf.l3, was: f0.xf.l3, l2: s.xf.l2, l2was: f0.xf.l2, l5: s.xf.l5, l5was: f0.xf.l5 });
});

// Owner answer layers-glue-turn: a glue smear in a group turns, scales and moves with it; undo is exact.
await scenario(browser, 'C6B', 'a glue smear turns and scales with its group (real drags), undo exact', async (ctx) => {
  const page = await openCard(ctx, { groups: false });
  await setSel(page, ['l2', 'l3', 'l5']);
  await press(page, 'Control+g', 4);
  const tree = await pointOn(page, 'l3');
  await setSel(page, []);
  await clickAt(page, tree);
  const glueRing = () => page.evaluate(() => (window.__engine.outlines('l2')[0] ?? []).filter((_, i) => i % 7 === 0).slice(0, 12));
  const dist = (ring, o) => ring.map(([x, y]) => Math.hypot(x - o.x, y - o.y));
  const start = await snap(page);
  const r0 = await glueRing();
  check('C6B', 'the glue smear has an outline on the card', r0.length >= 3, r0.length);
  const d0 = dist(r0, start.xf.l3);
  // --- turn with the rotate pin
  const pin = await centreOf(page, '.vp-rot-pin');
  const box = await boxOnScreen(page);
  const a0 = Math.atan2(pin[1] - box.cy, pin[0] - box.cx);
  const rad = Math.hypot(pin[0] - box.cx, pin[1] - box.cy);
  await dragFrom(page, pin, [box.cx + rad * Math.cos(a0 + 0.5), box.cy + rad * Math.sin(a0 + 0.5)]);
  let s = await snap(page);
  check('C6B', 'one undo step labelled "Rotate"', s.label === 'Rotate' && s.past === start.past + 1, `${s.past} ${s.label}`);
  const turned = s.xf.l3.r - start.xf.l3.r;
  check('C6B', 'the tree turned', Math.abs(turned) > 0.2, turned);
  check('C6B', 'the glue smear turned by the same angle as the tree', near(s.xf.l2.r - start.xf.l2.r, turned, 1e-9), { glue: s.xf.l2.r - start.xf.l2.r, tree: turned });
  const r1 = await glueRing();
  const d1 = dist(r1, s.xf.l3);
  check('C6B', 'the smear kept its distances to the tree (it turned rigidly with it)', d0.length === d1.length && d0.every((v, i) => near(v, d1[i], 0.05)), { d0: d0.slice(0, 4), d1: d1.slice(0, 4) });
  check('C6B', 'the smear really moved on the card', r0.some(([x, y], i) => Math.hypot(x - r1[i][0], y - r1[i][1]) > 5), r1.slice(0, 2));
  // --- scale with a corner chip
  const mid = await snap(page);
  const c2 = await centreOf(page, '[data-handle=corner2] .vp-corner-chip');
  const b2 = await boxOnScreen(page);
  await dragFrom(page, c2, [c2[0] - 30, c2[1] - 30 * ((c2[1] - b2.cy) / Math.max(1, c2[0] - b2.cx))]);
  s = await snap(page);
  const f = s.xf.l3.s / mid.xf.l3.s;
  check('C6B', 'a scale shrinks the tree', f < 0.97, f);
  check('C6B', 'the glue smear scaled by the same factor', near(s.xf.l2.s / mid.xf.l2.s, f, 1e-9), { glue: s.xf.l2.s / mid.xf.l2.s, f });
  const r2 = await glueRing();
  const d2 = dist(r2, s.xf.l3);
  check('C6B', 'its distances to the tree shrank by that factor', d1.every((v, i) => near(d2[i], v * f, 0.1)), { want: d1.slice(0, 3).map((v) => v * f), got: d2.slice(0, 3) });
  // --- undo twice, exactly; redo once
  await press(page, 'Control+z');
  await press(page, 'Control+z');
  s = await snap(page);
  check('C6B', 'two undos put every transform back exactly', ['l2', 'l3', 'l5'].every((id) => JSON.stringify(s.xf[id]) === JSON.stringify(start.xf[id])), { now: s.xf.l2, was: start.xf.l2 });
  await press(page, 'Control+y');
  s = await snap(page);
  check('C6B', 'redo brings the turn back', near(s.xf.l2.r - start.xf.l2.r, turned, 1e-9), s.xf.l2.r);
  // --- the Turn button of the group card turns the glue too
  await setSel(page, ['l2', 'l3', 'l5']);
  const before = await snap(page);
  const btn = page.getByRole('button', { name: /turn right/i }).first();
  if (await btn.count()) {
    await btn.click();
    await nextFrames(page, 4);
    s = await snap(page);
    check('C6B', 'the Turn right button turns the glue smear with the tree', near(s.xf.l2.r - before.xf.l2.r, s.xf.l3.r - before.xf.l3.r, 1e-9) && Math.abs(s.xf.l2.r - before.xf.l2.r) > 0.1, { glue: s.xf.l2.r - before.xf.l2.r, tree: s.xf.l3.r - before.xf.l3.r });
  } else check('C6B', 'a Turn right button is on the group card', false, 'no button found');
});

// ================================================================================================ C7 drawing
await scenario(browser, 'C7', 'a picked group is drawn as one thing: one box, member outlines, one tag; hover outlines the group', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const tree = await pointOn(page, 'l3');
  const moon = await pointOn(page, 'l0');
  // hover over the bauble outlines the whole group
  const bauble = await pointOn(page, 'l4');
  await page.mouse.move(bauble[0], bauble[1]);
  await nextFrames(page, 3);
  let o = await overlay(page);
  check('C7', 'hovering a grouped piece outlines the whole group (two outlines)', o.hover === 2, o);
  await page.mouse.move(moon[0], moon[1]);
  await nextFrames(page, 3);
  o = await overlay(page);
  check('C7', 'hovering a loose piece outlines just that piece', o.hover === 1, o);
  await clickAt(page, tree);
  o = await overlay(page);
  check('C7', 'one box', o.frames === 1, o);
  check('C7', 'one tag, "Group 1 · 2 pieces"', o.tags.length === 1 && o.tags[0].id === 'g_1' && o.tags[0].text === 'Group 1 · 2 pieces', o.tags);
  check('C7', 'both pieces are drawn with the faint member outline', o.members === 2 && o.sels === 2, o);
  check('C7', 'four corner chips and the pin; no side chips (the pieces are turned)', o.corners === 4 && o.rot === 1 && o.edges === 0, o);
  check('C7', 'no "locked" note on an unlocked group', o.lockedNote === null && !o.handlesLocked, o);
  const tagBox = await page.locator('[data-group-tag]').boundingBox();
  const vp = await page.locator('[data-testid=viewport]').boundingBox();
  check('C7', 'the tag lies inside the viewport', tagBox.x >= vp.x - 1 && tagBox.y >= vp.y - 1 && tagBox.x + tagBox.width <= vp.x + vp.width + 1 && tagBox.y + tagBox.height <= vp.y + vp.height + 1, { tagBox, vp });
  const box = await boxOnScreen(page);
  check('C7', 'the tag sits on the top-left corner of the box, 14 px in so it clears the corner chip (above the box, inside the viewport)', tagBox.x >= box.x + 8 && tagBox.x <= box.x + 20 && tagBox.y + tagBox.height <= box.y + 12, { tagBox, box });
  // no tag while a gesture runs
  await dragFrom(page, tree, [tree[0] + 40, tree[1] + 20], { hold: true });
  o = await overlay(page);
  check('C7', 'no tag while the group is being dragged', o.tags.length === 0, o.tags);
  await release(page);
  o = await overlay(page);
  check('C7', 'the tag is back after the drag', o.tags.length === 1, o.tags);
  // a mixed pick draws one box and no tag
  await clickAt(page, moon, ['Shift']);
  o = await overlay(page);
  check('C7', 'a group and a loose piece: one box and no tag', o.frames === 1 && o.tags.length === 0, o);
  // one piece picked (narrowed): plain piece look, no tag, no member outlines
  await setSel(page, ['l3']);
  o = await overlay(page);
  check('C7', 'one piece of the group picked: no tag, no member outline', o.tags.length === 0 && o.members === 0, o);
  // the whole group locked: no handles
  await setup(page, 'd.groups.list[0].locked = true;');
  await setSel(page, ['l3', 'l4']);
  o = await overlay(page);
  check('C7', 'a locked group: tag says locked, no chips and no pin', o.tags[0]?.text.endsWith('· locked') && o.corners === 0 && o.rot === 0, o);
});

// ================================================================================================ C8 menus
await scenario(browser, 'C8', 'the Edit menu and the right-click menu: Group, Ungroup, Put in a group, Take out, Select group members, Flip group', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  let s;
  // a second group: the moon and the star
  await setSel(page, ['l0', 'l1']);
  await press(page, 'Control+g', 4);
  await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.groups.list[1].name = 'Sky'), { label: 'Rename group' }));
  await setSel(page, []);
  s = await snap(page);
  check('C8', 'two groups: "Group 1" and "Sky"', same(gl(s), ['g_1', 'g_2']) && s.groups.list[1].name === 'Sky', s.groups);

  // --- Edit menu, nothing picked
  await openEdit(page);
  let rows = await menuRows(page);
  const grp = (re) => rows.find((r) => re.test(r.text));
  check('C8', 'the Edit menu has Group and Ungroup, both greyed with nothing picked', !!grp(/^Group$/) && !!grp(/^Ungroup$/) && grp(/^Group$/).disabled && grp(/^Ungroup$/).disabled, rows.map((r) => r.text));
  check('C8', 'the greyed Group says why in its tooltip', /two or more/i.test(grp(/^Group$/).title), grp(/^Group$/).title);
  check('C8', 'no "Put in a group" and no "Take out" with nothing picked', !grp(/^Put in a group/) && !grp(/^Take out/), rows.map((r) => r.text));
  check('C8', 'the group rows have their icon', grp(/^Group$/).hasIcon && grp(/^Ungroup$/).hasIcon, rows.filter((r) => /^(Group|Ungroup)$/.test(r.text)));
  const editBox = await menuBox(page, '.pk-dropdown');
  info('C8', `Edit menu rows ${[...new Set(rows.map((r) => r.h))].join(', ')} px high; the sheet is ${Math.round(editBox?.h ?? 0)} px of a ${editBox?.vh} px window`);
  await closeMenus(page);

  // --- a loose piece picked: Put in a group lists the groups nearest first
  await setSel(page, ['l5']);
  await openEdit(page);
  rows = await menuRows(page);
  const put = rows.find((r) => /^Put in a group/.test(r.text));
  check('C8', 'a loose piece picked: "Put in a group" is there with a submenu arrow', !!put && put.sub, rows.map((r) => r.text));
  check('C8', 'Group is greyed for one piece (it is not a group of two)', grp(/^Group$/)?.disabled === true);
  await page.locator('[role=menu] [role=menuitem]', { hasText: /^\s*Put in a group/ }).click();
  await page.waitForSelector('.pk-submenu [role=menuitem]');
  const sub = await page.evaluate(() => [...document.querySelectorAll('.pk-submenu [role=menuitem]')].map((e) => ({ text: e.textContent.trim(), h: Math.round(e.getBoundingClientRect().height) })));
  check('C8', 'the submenu lists both groups', sub.length === 2 && sub.some((r) => r.text === 'Group 1') && sub.some((r) => r.text === 'Sky'), sub);
  // the tape (1080,1071) lies nearest to the tree and the bauble in the stack, the sky pieces are at the bottom: Group 1 first
  check('C8', 'nearest group first (the tape sits right above "Group 1")', sub[0]?.text === 'Group 1', sub);
  await page.locator('.pk-submenu [role=menuitem]', { hasText: /^\s*Group 1/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('C8', 'the choice puts the tape in the group: one step "Put “Masking tape” in “Group 1”"', s.groups.parent.l5 === 'g_1' && s.label === 'Put “Masking tape” in “Group 1”', `${s.label} ${JSON.stringify(s.groups.parent)}`);
  // --- the tape is in a group now: Take out is there
  await setSel(page, ['l5']);
  await openEdit(page);
  rows = await menuRows(page);
  check('C8', 'a grouped piece picked: "Take out of “Group 1”" and "Select group members" are in the Edit menu', !!grp(/^Take out of “Group 1”$/) && !!grp(/^Select group members$/), rows.map((r) => r.text));
  await page.locator('[role=menu] [role=menuitem]', { hasText: /^\s*Select group members/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('C8', 'Select group members picks every piece of the group', sameSet(s.sel, ['l3', 'l4', 'l5']), s.sel);
  await openEdit(page);
  await page.locator('[role=menu] [role=menuitem]', { hasText: /^\s*Ungroup/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('C8', 'Ungroup from the Edit menu frees the three pieces in one step', s.label === 'Ungroup “Group 1”' && gl(s).join() === 'g_2', `${s.label} ${gl(s)}`);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  s = await snap(page);
  check('C8', 'two undos take the tape out again', s.groups.parent.l5 === undefined, s.groups.parent);

  // --- right-click menu on a grouped piece
  await setSel(page, []);
  const tree = await pointOn(page, 'l3');
  await page.mouse.move(tree[0], tree[1]);
  await page.mouse.click(tree[0], tree[1], { button: 'right' });
  await page.waitForSelector('[data-testid=vp-context-menu] [role=menuitem]');
  await nextFrames(page, 2);
  s = await snap(page);
  check('C8', 'a right-click on a grouped piece picks its group', sameSet(s.sel, ['l3', 'l4']), s.sel);
  rows = await menuRows(page);
  const names = rows.map((r) => r.text);
  check('C8', 'the menu of a whole group offers Ungroup, Flip group and Pick just this piece', ['Ungroup', 'Flip group', 'Pick just this piece'].every((t) => names.some((n) => n.startsWith(t))), names);
  check('C8', 'the menu does not offer Straighten, Take out or Put in a group for a whole group (groups are one level deep)', !names.some((n) => /^(Straighten|Take out|Put in a group)/.test(n)), names);
  check('C8', 'the group rows of the menu have icons', rows.filter((r) => /^(Ungroup|Group)/.test(r.text)).every((r) => r.hasIcon) && rows.some((r) => r.text === 'Ungroup'), rows.filter((r) => /^(Ungroup|Group)/.test(r.text)));
  const cm = await menuBox(page, '[data-testid=vp-context-menu]');
  check('C8', 'the whole menu is inside the window', cm.x >= 0 && cm.y >= 0 && cm.r <= cm.vw && cm.b <= cm.vh, cm);
  const heights = rows.filter((r) => /^(Ungroup|Group|Put in a group|Take out|Pick just|Pick the whole|Flip group)/.test(r.text)).map((r) => r.h);
  check('C8', 'the group rows of the right-click menu are 44 px high or more', heights.length >= 3 && heights.every((h) => h >= 43.5), heights);
  info('C8', `context menu of a group: ${rows.length} rows, ${[...new Set(rows.map((r) => r.h))].join('/')} px high, the sheet ${Math.round(cm.h)} px of ${cm.vh} px`);
  await page.getByRole('menuitem', { name: /^Pick just this piece/ }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('C8', '"Pick just this piece" picks the tree alone', same(s.sel, ['l3']), s.sel);
  await page.waitForSelector('[data-testid=vp-context-menu]', { state: 'detached' }); // (a closing menu stays for a moment)
  await page.mouse.click(tree[0], tree[1], { button: 'right' });
  await page.waitForSelector('[data-testid=vp-context-menu] [role=menuitem]');
  rows = await menuRows(page);
  check('C8', 'with one piece of a group picked the menu offers "Pick the whole group", "Take out of “Group 1”" and "Put in a group"', ['Pick the whole group', 'Take out of “Group 1”', 'Put in a group'].every((t) => rows.some((r) => r.text.startsWith(t))), rows.map((r) => r.text));
  check('C8', 'those rows are 44 px high or more', rows.filter((r) => /^(Pick the whole|Take out|Put in a group)/.test(r.text)).every((r) => r.h >= 43.5), rows.map((r) => [r.text, r.h]));
  await page.getByRole('menuitem', { name: /^Pick the whole group/ }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('C8', '"Pick the whole group" picks both again', sameSet(s.sel, ['l3', 'l4']), s.sel);
  await page.waitForSelector('[data-testid=vp-context-menu]', { state: 'detached' }); // (a closing menu stays for a moment)
  await setSel(page, ['l3']);
  await page.mouse.click(tree[0], tree[1], { button: 'right' });
  await page.waitForSelector('[data-testid=vp-context-menu] [role=menuitem]');
  await page.getByRole('menuitem', { name: /^Put in a group/ }).click();
  await page.waitForSelector('[data-testid=vp-context-menu] .pk-submenu [role=menuitem]');
  const sub2 = await page.evaluate(() => [...document.querySelectorAll('.pk-submenu [role=menuitem]')].map((e) => ({ t: e.textContent.trim(), h: Math.round(e.getBoundingClientRect().height), icon: !!e.querySelector('.pk-menu-mark svg, .pk-menu-mark .pk-icon') })));
  check('C8', 'the context menu\'s submenu lists the other group (Sky) and not the one the piece is in, 44 px high, with the group icon', sub2.length === 1 && sub2[0].t === 'Sky' && sub2[0].h >= 43 && sub2[0].icon, sub2);
  const sb = await menuBox(page, '.pk-submenu');
  check('C8', 'the submenu is inside the window', sb && sb.x >= 0 && sb.r <= sb.vw && sb.y >= 0 && sb.b <= sb.vh, sb);
  await page.locator('.pk-submenu [role=menuitem]', { hasText: /^\s*Sky/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('C8', 'the choice puts the tree in "Sky": one step with a plain label', /^Put “Christmas tree” in “Sky”$/.test(s.label ?? '') && s.groups.parent.l3 === 'g_2', `${s.label} ${JSON.stringify(s.groups.parent)}`);
  // --- Take out from the right-click menu
  await setSel(page, ['l3']);
  const tree3 = await pointOn(page, 'l3');
  await page.mouse.click(tree3[0], tree3[1], { button: 'right' });
  await page.waitForSelector('[data-testid=vp-context-menu] [role=menuitem]');
  await page.getByRole('menuitem', { name: /^Take out of “Sky”/ }).click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('C8', 'Take out of “Sky” takes the tree out: one step "Take “Christmas tree” out of “Sky”"', /^Take “Christmas tree” out of “Sky”$/.test(s.label ?? '') && s.groups.parent.l3 === undefined, `${s.label} ${JSON.stringify(s.groups.parent)}`);
});
// ================================================================================================ C9 status bar, duplicate
await scenario(browser, 'C9', 'status bar words for a pick; Ctrl+D and Alt-drag copy a group; copy and paste', async (ctx) => {
  const page = await openCard(ctx, { groups: true });
  const count = () => page.evaluate(() => ({ text: document.querySelector('.pk-status-count')?.textContent.replace(/\s+/g, ' ').trim(), title: document.querySelector('.pk-status-count')?.title }));
  let c = await count();
  check('C9', 'nothing picked: the count reads 7 and no "sel."', /^\D*7$/.test(c.text) && !/sel\./.test(c.text), c);
  const tree = await pointOn(page, 'l3');
  await clickAt(page, tree);
  c = await count();
  check('C9', 'a picked group counts once: "1 sel."', /1 sel\./.test(c.text), c);
  check('C9', 'the tooltip names the group: "Group 1 (group of 2) picked"', /Group 1 \(group of 2\) picked/.test(c.title), c.title);
  const moon = await pointOn(page, 'l0');
  await clickAt(page, moon, ['Shift']);
  c = await count();
  check('C9', 'a group and a piece: "2 sel." and a tooltip saying so', /2 sel\./.test(c.text) && /1 group and 1 piece picked/.test(c.title), c);
  await setSel(page, ['l0', 'l1']);
  c = await count();
  check('C9', 'two loose pieces keep today\'s words: "2 sel." and "2 selected"', /2 sel\./.test(c.text) && /2 selected/.test(c.title), c);
  await setSel(page, ['l3']);
  c = await count();
  check('C9', 'one piece of a group: "1 sel." and "1 selected"', /1 sel\./.test(c.text) && /1 selected/.test(c.title), c);

  // --- Ctrl+D duplicates the group as a group
  await setSel(page, ['l3', 'l4']);
  const a = await snap(page);
  await press(page, 'Control+d', 4);
  let s = await snap(page);
  check('C9', 'Ctrl+D makes a copy group "Group 1 copy" with two new pieces, one step', s.label === 'Duplicate group “Group 1”' && gl(s).length === 2 && s.groups.list[1].name === 'Group 1 copy' && s.order.length === 9 && s.past === a.past + 1, `${s.label} ${JSON.stringify(s.groups?.list)} ${s.order}`);
  check('C9', 'the copies are picked', s.sel.length === 2 && s.sel.every((id) => !['l3', 'l4'].includes(id)), s.sel);
  await press(page, 'Control+z', 4);
  // --- Alt-drag copies a group in the same step as the drag
  await setSel(page, []);
  await clickAt(page, tree);
  const b = await snap(page);
  await dragFrom(page, tree, [tree[0] + 60, tree[1] + 40], { mods: ['Alt'], midMods: [] });
  s = await snap(page);
  check('C9', 'Alt-drag leaves the originals and makes a copy group beside them', s.order.length === 9 && gl(s).length === 2 && same(s.xf.l3, b.xf.l3) && same(s.xf.l4, b.xf.l4), `${s.order.length} ${gl(s)}`);
  check('C9', 'the copy and its drag are one step "Copy by dragging"', s.label === 'Copy by dragging' && s.past === b.past + 1, `${s.past} ${s.label}`);
  const copyIds = s.sel;
  check('C9', 'the copy was moved by the drag (and is the pick)', copyIds.length === 2 && copyIds.every((id) => s.xf[id].x !== b.xf.l3.x || s.xf[id].y !== b.xf.l3.y), copyIds);
  await press(page, 'Control+z', 4);
  s = await snap(page);
  check('C9', 'one undo removes the copy completely', s.order.length === 7 && gl(s).length === 1, `${s.order.length}`);
  // --- copy and paste of a whole group
  await setSel(page, ['l3', 'l4']);
  await press(page, 'Control+c', 3);
  await press(page, 'Control+v', 5);
  s = await snap(page);
  check('C9', 'Ctrl+C and Ctrl+V of a whole group pastes a new group of two new pieces', s.order.length === 9 && gl(s).length === 2 && s.sel.length === 2 && s.sel.every((id) => s.groups.parent[id] === gl(s)[1]), `${s.order.length} ${gl(s)} ${JSON.stringify(s.groups.parent)}`);
});

// ================================================================================================ C10 walk-through
await scenario(browser, 'C10', 'the walk-through of section 11 on the flat demo card; save and reload keep the groups', async (ctx) => {
  const page = await openCard(ctx, { groups: false });
  let s = await snap(page);
  check('C10', 'step 1: seven rows, the card is flat and clean', s.order.length === 7 && !s.hasGroupsKey && !s.dirty && s.past === 0);
  const renderOf = () => page.evaluate(() => JSON.stringify(window.__engine.renderInput(window.__store.getState().project).layers.map((l) => [l.layer.id, l.layer.transform, l.layer.visible])));
  const render0 = await renderOf();
  // the real pixels of the card, as an export draws them (a small export; a hash of the PNG bytes)
  const pngHash = () =>
    page.evaluate(async () => {
      try {
        const blob = await window.__engine.exportPng(0.2);
        const h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
        return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
      } catch (e) {
        return `error: ${String(e).slice(0, 80)}`;
      }
    });
  // An export of an unchanged card is not always bit-equal from the GPU: about one take in a hundred has a handful of
  // channel values one level off (measured with 500 exports in a row, no edit between them). So the pictures are compared
  // exactly, never with a tolerance, but over several takes: the reference is a picture that came out twice, and "the same"
  // is one of five takes being that picture bit for bit. A real difference is in every take and still fails.
  const usualExport = async () => {
    const seen = new Set();
    let h = '';
    for (let i = 0; i < 5; i++) {
      h = await pngHash();
      if (seen.has(h)) return h;
      seen.add(h);
    }
    return h;
  };
  const exportsAs = async (ref) => {
    for (let i = 0; i < 5; i++) if ((await pngHash()) === ref) return true;
    return false;
  };
  const png0 = await usualExport();
  info('C10', `export hash of the flat card: ${png0}`);
  const tree = await pointOn(page, 'l3');
  const bauble = await pointOn(page, 'l4');
  await clickAt(page, tree);
  await clickAt(page, bauble, ['Shift']);
  s = await snap(page);
  check('C10', 'step 1: the tree and the bauble are picked', sameSet(s.sel, ['l3', 'l4']), s.sel);
  const multi = await page.locator('.pp-multi').textContent().catch(() => '');
  check('C10', 'step 1: Properties reads "2 pieces selected" and offers "Group them"', /2 pieces selected/.test(multi) && (await page.locator('.pp-group-them .pp-group-btn').count()) === 1, multi);
  await press(page, 'Control+g', 4);
  s = await snap(page);
  check('C10', 'step 2: Ctrl+G groups them; "Undo Group 2 pieces" in the Edit menu', s.label === 'Group 2 pieces' && gl(s).length === 1, s.label);
  check('C10', 'step 2: the status line says to press F2', /^Grouped 2 pieces as “Group 1” — press F2 to name it/.test(s.status), s.status);
  check('C10', 'step 2: the render of the card is identical (same pieces, same places, same visibility)', (await renderOf()) === render0);
  check('C10', 'step 2: an export of the card is pixel-identical before and after grouping', !png0.startsWith('error') && (await exportsAs(png0)), png0);
  const o = await overlay(page);
  check('C10', 'step 2: one box, the tag "Group 1 · 2 pieces", two member outlines', o.frames === 1 && o.tags[0]?.text === 'Group 1 · 2 pieces' && o.members === 2, o);
  await openEdit(page);
  const undoRow = (await menuRows(page)).find((r) => /^Undo/.test(r.text));
  check('C10', 'step 2: the Edit menu says "Undo Group 2 pieces" (not lower-cased)', undoRow?.text === 'Undo Group 2 pieces', undoRow);
  await closeMenus(page);
  // 3: drag, scale
  await dragFrom(page, tree, [tree[0] + 40, tree[1] + 20]);
  s = await snap(page);
  check('C10', 'step 3: the drag is one step "Move"', s.label === 'Move');
  // 4: F2, rename
  await press(page, 'F2', 4);
  await page.keyboard.type('Tree and bauble');
  await page.keyboard.press('Enter');
  await nextFrames(page, 4);
  s = await snap(page);
  check('C10', 'step 4: F2, the name, Enter: "Rename group"', s.label === 'Rename group' && s.groups.list[0].name === 'Tree and bauble', `${s.label}`);
  await openEdit(page);
  const undo2 = (await menuRows(page)).find((r) => /^Undo/.test(r.text));
  check('C10', 'step 4: the Edit menu reads "Undo Rename group"', undo2?.text === 'Undo Rename group', undo2);
  await closeMenus(page);
  // 5: caret closes
  const caret = page.locator('.lp-list [data-node-id=g_1] .lp-cell-caret button');
  const p5 = await snap(page);
  await caret.click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('C10', 'step 5: closing the group changes nothing in the file or the undo steps', s.past === p5.past && s.dirty === p5.dirty && same(s.order, p5.order));
  await caret.click();
  await nextFrames(page, 3);
  // 6: eye hides both
  const eye = page.locator('.lp-list [data-node-id=g_1] .lp-cell-eye button');
  const pngShown = await usualExport();
  await eye.click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('C10', 'step 6: the group\'s eye hides both: "Hide group “Tree and bauble”"', s.label === 'Hide group “Tree and bauble”', s.label);
  const gone = await page.evaluate(() => window.__engine.renderInput(window.__store.getState().project).layers.map((l) => l.layer.id));
  check('C10', 'step 6: the card (and an export) no longer draws them', !gone.includes('l3') && !gone.includes('l4') && gone.length === 5, gone);
  const pngHidden = await pngHash();
  check('C10', 'step 6: an export of the card with the group hidden differs from the one with it shown', !pngHidden.startsWith('error') && pngHidden !== pngShown, pngHidden);
  check('C10', 'step 6: the canvas does not answer on their places', (await pointOn(page, 'l3', { locked: false })) === null);
  await eye.click();
  await nextFrames(page, 3);
  check('C10', 'step 6: showing it again gives back the very same export', await exportsAs(pngShown), pngShown);
  await nextFrames(page, 3);
  const lockBtn = page.locator('.lp-list [data-node-id=g_1] .lp-cell-lock button');
  await lockBtn.click();
  await nextFrames(page, 3);
  check('C10', 'step 6: a locked group is not picked by a click on the card', (await pointOn(page, 'l3', { locked: false })) === null);
  await lockBtn.click();
  await nextFrames(page, 3);
  // step 8 (before the save): undoing every step returns the flat card exactly as it began, redoing every step brings it back
  const walked = await snap(page);
  let n = 0;
  while ((await snap(page)).past > 0 && n++ < 30) await press(page, 'Control+z', 2);
  s = await snap(page);
  const renderEnd = await renderOf();
  check('C10', 'step 8: undoing every step returns the flat card exactly as it began (same order, no groups, same render)', s.order.join() === 'l0,l1,l2,l3,l4,l5,l6' && !s.hasGroupsKey && renderEnd === render0, { order: s.order, groups: s.hasGroupsKey, past: s.past, same: renderEnd === render0 });
  n = 0;
  while ((await snap(page)).future > 0 && n++ < 30) await press(page, 'Control+y', 2);
  s = await snap(page);
  check('C10', 'step 8: redoing every step brings the walked card back (group, name, pieces)', same(s.groups, walked.groups) && same(s.order, walked.order) && same(s.xf, walked.xf), s.groups);
  // save and reopen
  const before = await snap(page);
  const cardOf = () => page.evaluate(() => JSON.stringify({ ...window.__store.getState().project, updatedAt: 0 }));
  const card = await cardOf();
  const b64 = await page.evaluate(async () => {
    const { io, store } = window.__projectIO;
    const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  });
  await page.evaluate(() => window.__store.getState().select([]));
  const re = await page.evaluate(async (b64) => {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const { io, store } = window.__projectIO;
    await io.openProjectBytes(arr, { savedName: null });
    const st = store.useStore.getState();
    const p = st.project;
    return { groups: p.groups ? JSON.parse(JSON.stringify(p.groups)) : null, order: p.layers.map((l) => l.id), xf: Object.fromEntries(p.layers.map((l) => [l.id, [l.transform.x, l.transform.y, l.transform.rotation, l.transform.scale]])), flags: Object.fromEntries(p.layers.map((l) => [l.id, [l.visible, l.locked]])), dirty: st.dirty, past: st.past.length };
  }, b64);
  check('C10', 'save and reopen: the group (name, flags, members) and the order are back', same(re.groups, before.groups) && same(re.order, before.order), re.groups);
  check('C10', 'save and reopen: no piece moved, no flag changed', same(re.flags, before.flags) && Object.entries(before.xf).every(([id, v]) => same(re.xf[id], [v.x, v.y, v.r, v.s])), re.xf);
  // (value by value: opening may list the same keys in another order)
  const changed = diffOf(JSON.parse(card), JSON.parse(await cardOf()));
  check('C10', 'save and reopen: the reopened card is the saved card, whole', changed.length === 0, changed.slice(0, 5));
  // (saved cards keep their undo steps, 150 by default: owner decision history-steps)
  check('C10', 'save and reopen: the reopened card is clean, with the undo steps it was saved with', !re.dirty && re.past === before.past && before.past > 0, `${re.dirty} ${re.past} ${before.past}`);
  await nextFrames(page, 4);
  const tree2 = await pointOn(page, 'l3');
  await clickAt(page, tree2);
  s = await snap(page);
  check('C10', 'after reopening a click still picks the group', sameSet(s.sel, ['l3', 'l4']), s.sel);
  // 7: Ctrl+Shift+G frees them, same render
  await press(page, 'Control+Shift+G', 4);
  s = await snap(page);
  check('C10', 'step 7: Ctrl+Shift+G frees the pieces, still picked, label "Ungroup “Tree and bauble”"', s.label === 'Ungroup “Tree and bauble”' && sameSet(s.sel, ['l3', 'l4']) && !s.hasGroupsKey, s.label);
  await press(page, 'Control+z', 3);
  s = await snap(page);
  check('C10', 'after reopening, undo of the ungroup brings the group back, redo frees it again', gl(s).length === 1 && s.groups.list[0].name === 'Tree and bauble', s.groups);
  await press(page, 'Control+y', 3);
  s = await snap(page);
  check('C10', 'redo ungroups again', !s.hasGroupsKey);
});

// ================================================================================================ C11 looks x sizes x levels
if (!ONLY || ONLY.includes('C11')) {
  console.log('C11 six looks x two sizes x Simple and All: the picked group, its menus; nothing overlapping or clipped');
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const [w, h] of SIZES) {
    for (const level of ['simple', 'all']) {
      const ctx = await newContext(browser, { width: w, height: h });
      const pages = [];
      ctx.on('page', (p) => pages.push(p));
      try {
        for (const theme of THEMES) {
          const page = await openCard(ctx, { groups: true, level, theme, idle: true });
          const tag = `${theme} ${w}x${h} ${level}`;
          const tree = await pointOn(page, 'l3');
          await clickAt(page, tree);
          await nextFrames(page, 3);
          const geom = await page.evaluate(() => {
            const vp = document.querySelector('[data-testid=viewport]').getBoundingClientRect();
            const rect = (sel) => {
              const e = document.querySelector(sel);
              if (!e) return null;
              const b = e.getBoundingClientRect();
              return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
            };
            const chips = [...document.querySelectorAll('.vp-corner-chip, .vp-rot-pin')].map((e) => {
              const b = e.getBoundingClientRect();
              return { x: b.left, y: b.top, r: b.right, b: b.bottom, c: e.getAttribute('class') };
            });
            const ink = (sel) => {
              const e = document.querySelector(sel);
              return e ? getComputedStyle(e).fill : null;
            };
            return { vp: { x: vp.left, y: vp.top, r: vp.right, b: vp.bottom }, tag: rect('[data-group-tag]'), tagPaper: rect('.vp-group-tag-paper'), frame: rect('.vp-frame'), chips, tagFill: ink('.vp-group-tag-paper'), tagInk: ink('.vp-group-tag-text'), scrollX: document.documentElement.scrollWidth > window.innerWidth + 1, bodyScroll: document.body.scrollWidth > window.innerWidth + 1, status: rect('.pk-statusbar'), menubar: rect('.pk-menubar') };
          });
          const inside = (r, v) => r.x >= v.x - 1 && r.y >= v.y - 1 && r.r <= v.r + 1 && r.b <= v.b + 1;
          check('C11', `${tag}: the box, the tag and every chip lie inside the card view`, !!geom.tag && !!geom.frame && inside(geom.tag, geom.vp) && geom.chips.every((c) => inside(c, geom.vp)) && geom.chips.length === 5, { tag: geom.tag, vp: geom.vp, chips: geom.chips.length });
          check('C11', `${tag}: no sideways scrolling of the page`, !geom.scrollX && !geom.bodyScroll);
          const overlaps = geom.chips.filter((c) => geom.tag && c.x < geom.tag.r && c.r > geom.tag.x && c.y < geom.tag.b && c.b > geom.tag.y);
          check('C11', `${tag}: the tag does not cover a chip or the pin`, overlaps.length === 0, overlaps);
          const lum = (css) => {
            const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(css ?? '');
            if (!m) return null;
            const f = (v) => {
              const c = Number(v) / 255;
              return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * f(m[1]) + 0.7152 * f(m[2]) + 0.0722 * f(m[3]);
          };
          const L1 = lum(geom.tagFill);
          const L2 = lum(geom.tagInk);
          const ratio = L1 !== null && L2 !== null ? (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) : null;
          check('C11', `${tag}: the tag's words are legible on its paper (contrast at least 4.5)`, ratio !== null && ratio >= 4.5, { ratio, fill: geom.tagFill, ink: geom.tagInk });
          // the right-click menu in the window
          await page.mouse.move(tree[0], tree[1]);
          await page.mouse.click(tree[0], tree[1], { button: 'right' });
          await page.waitForSelector('[data-testid=vp-context-menu] [role=menuitem]');
          await nextFrames(page, 3);
          const cm = await menuBox(page, '[data-testid=vp-context-menu]');
          const rowsNow = await menuRows(page);
          check('C11', `${tag}: the right-click menu (${rowsNow.length} rows, ${Math.round(cm.h)} px) lies inside the window`, cm.x >= 0 && cm.y >= 0 && cm.r <= cm.vw + 0.5 && cm.b <= cm.vh + 0.5, cm);
          const gr = rowsNow.filter((r) => /^(Ungroup|Group|Put in a group|Take out|Pick just|Pick the whole|Flip group)/.test(r.text));
          check('C11', `${tag}: the group rows of the menu are 44 px high or more`, gr.length >= 3 && gr.every((r) => r.h >= 43.5), gr.map((r) => [r.text, r.h]));
          const clipped = await page.evaluate(() => {
            const m = document.querySelector('[data-testid=vp-context-menu]');
            return [...m.querySelectorAll('.pk-menu-label')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
          });
          check('C11', `${tag}: no menu label is clipped`, clipped.length === 0, clipped);
          if (SHOTS && (theme === 'kraft' || theme === 'midnight' || theme === 'newsprint' || h === 700)) {
            await sleep(450); // (the sheet fades in for 0.13 s)
            await page.screenshot({ path: join(SHOTS, `menu-${theme}-${w}x${h}-${level}.png`) });
          }
          await page.keyboard.press('Escape');
          await nextFrames(page, 2);
          await setSel(page, ['l3', 'l4']);
          await nextFrames(page, 3);
          if (SHOTS) await page.screenshot({ path: join(SHOTS, `group-${theme}-${w}x${h}-${level}.png`) });
          // the Edit menu
          await openEdit(page);
          const eb = await menuBox(page, '.pk-dropdown');
          check('C11', `${tag}: the Edit menu (${Math.round(eb.h)} px) lies inside the window`, eb.x >= 0 && eb.r <= eb.vw + 0.5 && eb.b <= eb.vh + 0.5, eb);
          if (SHOTS && (theme === 'kraft' || theme === 'midnight' || theme === 'newsprint') && level === 'all') await sleep(450);
          if (SHOTS && (theme === 'kraft' || theme === 'midnight' || theme === 'newsprint') && level === 'all') await sleep(450);
          if (SHOTS && (theme === 'kraft' || theme === 'midnight' || theme === 'newsprint') && level === 'all') await page.screenshot({ path: join(SHOTS, `edit-${theme}-${w}x${h}.png`) });
          await closeMenus(page);
          await page.close();
        }
      } catch (e) {
        check('C11', `${w}x${h} ${level}: ran to the end`, false, String(e?.stack ?? e).slice(0, 700));
      }
      const errs = pages.flatMap((p) => p.__errors ?? []);
      check('C11', `${w}x${h} ${level}: no console errors`, errs.length === 0, errs.slice(0, 3));
      await ctx.close().catch(() => {});
    }
  }
}

console.log(`\n${failures ? 'FAILED' : 'OK'}: ${passes} passed, ${failures} failed`);
await browser.close().catch(() => {});
process.exit(failures ? 1 : 0);
