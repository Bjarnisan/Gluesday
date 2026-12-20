#!/usr/bin/env node
/**
 * End-to-end checks of the Simple / All settings option in the real app (headless Edge).
 * Design: docs/SIMPLE_INTERFACE.md (section 12 "Tests and gates", amendments A6, A7, A8, A15).
 *
 *   node tests/ui/level.mjs [--headed] [--only G1,G7,G10,G11,G12,G15] [--shots <dir>] [--base http://localhost:5173]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (it uses the dev hooks window.__store,
 * window.__engine and window.__projectIO). Every check prints PASS, FAIL or SKIP; the exit code is 1 on any FAIL.
 * Each gate opens its own fresh browser context, so a gate that fails never leaks state into the next one. The Vite HMR
 * websocket is cut (other work edits files while this runs and a full reload would wipe the page mid-test); AI calls
 * answer 503 and writes to /api/projects are refused (nothing reaches the GPU or the card library).
 *
 * Gates that run here (they need only the switch, the M key and the View menu item, which exist):
 *   G1  first run is Simple: the switch is on screen (role=switch, aria-checked=false, name contains "All settings",
 *       aria-keyshortcuts=M, 44 px high), the choice survives a reload, garbage in storage means Simple, and storage that
 *       throws still loads Simple and toggles for the session.
 *   G7  no document side effects: the undo stack, its labels, dirty, the selection and the project stay exactly as they
 *       were after toggling by click, key and menu (and the card's pixels too); the saved card file and the autosave
 *       contain no level text; only gluesday.ui.level is written (besides the app's own diagnostics keys).
 *   G10 the menu bar stays one row without overlap at 900, 1024, 1179 and 1440 px in all six themes, with a short and a
 *       very long card name; the switch costs no height and is never squeezed.
 *   G11 accessibility: sizes, focus ring, Tab / Space / Enter, the focus is never the page body after a toggle, M is
 *       ignored while typing, with Ctrl / Alt / Shift / Meta, while a modal dialog or the AI server dialog is open, the
 *       live region says what happened, names contain the visible words.
 *   G12 looks: one screenshot per theme of the switch off and on (the folder is printed), label text contrast >= 4.5:1
 *       measured on the real pixels behind the label.
 *   G15 seams: ?level=all and ?level=simple work and are session-only (never stored); ?ids=fixed does not imply All
 *       (amendment A6: product code never looks at it, the audit kit passes the level explicitly).
 *
 * Gates that need the panels to declare levels (G2, G3, G4, G6, G8, G9, G13, G14, G17, G18, G19, and the panel parts of
 * G10, G11 and G12) are written below as clearly named functions that are SKIPPED with a printed reason. Each one lists
 * what it must assert; the lane that lands the surfaces turns its function into a real check. Nothing in them is half
 * working: they only print the skip.
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// ------------------------------------------------------------------------------------------------ arguments
const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).toUpperCase().split(',') : null;
const SHOTS = String(flag('shots') && flag('shots') !== true ? flag('shots') : join(tmpdir(), `gluesday-level-e2e-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`));

const KEY = 'gluesday.ui.level';
const SWITCH = '.pk-menubar [role="switch"][aria-keyshortcuts="M"]';
const THEMES = ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'];
const TEXT_ALL = 'All settings: showing every setting.';
const TEXT_SIMPLE = 'Simple: showing the main settings.';
/** Text that must never reach a card file or an autosave. */
const LEVEL_TEXT = /gluesday\.ui\.level|interfaceLevel|InterfaceLevel|"level"\s*:\s*"(simple|all)"/;
/** What the app writes to storage by itself in the background (diagnostics: session beat and log), not because of a toggle. */
const BACKGROUND_KEYS = /^gluesday\.(probe|sessions|log\..+)$/;

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 12 minutes');
  process.exit(1);
}, 12 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ reporting
let failures = 0;
let passes = 0;
let skips = 0;
const pass = (g, name) => {
  passes++;
  console.log(`  PASS ${g} ${name}`);
};
const fail = (g, name, detail) => {
  failures++;
  console.log(`  FAIL ${g} ${name}${detail ? `\n       ${String(detail).replace(/\n/g, '\n       ').slice(0, 900)}` : ''}`);
};
/** One check: prints PASS or FAIL. Returns the condition. */
const check = (g, name, cond, detail) => {
  if (cond) pass(g, name);
  else fail(g, name, detail);
  return !!cond;
};
const info = (g, text) => console.log(`  info ${g} ${text}`);
const warn = (g, text) => console.log(`  WARN ${g} ${text}`);
const skip = (g, name, why) => {
  skips++;
  console.log(`  SKIP ${g} ${name}\n       ${why}`);
};

// ------------------------------------------------------------------------------------------------ page scripts
// (init scripts run before the app in every page; they take no outside variables)

/** Records every storage write: window.__lsw = [{ store, op, k, v }]. */
function spyStorage() {
  window.__lsw = [];
  const which = (s) => (s === window.localStorage ? 'local' : s === window.sessionStorage ? 'session' : 'other');
  const set = Storage.prototype.setItem;
  const rem = Storage.prototype.removeItem;
  const clr = Storage.prototype.clear;
  Storage.prototype.setItem = function (k, v) {
    try {
      window.__lsw.push({ store: which(this), op: 'set', k: String(k), v: String(v).slice(0, 4000) });
    } catch {
      /* never break the app for a spy */
    }
    return set.apply(this, arguments);
  };
  Storage.prototype.removeItem = function (k) {
    try {
      window.__lsw.push({ store: which(this), op: 'remove', k: String(k), v: '' });
    } catch {
      /* ignore */
    }
    return rem.apply(this, arguments);
  };
  Storage.prototype.clear = function () {
    try {
      window.__lsw.push({ store: which(this), op: 'clear', k: '', v: '' });
    } catch {
      /* ignore */
    }
    return clr.apply(this, arguments);
  };
}

/** Storage that refuses the level key (like blocked cookies): reads and writes of that one key throw. */
function blockLevelKey() {
  const k = 'gluesday.ui.level';
  for (const m of ['getItem', 'setItem', 'removeItem']) {
    const orig = Storage.prototype[m];
    Storage.prototype[m] = function (key) {
      if (String(key) === k) throw new DOMException('The operation is insecure.', 'SecurityError');
      return orig.apply(this, arguments);
    };
  }
}

// ------------------------------------------------------------------------------------------------ browser helpers
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NOISE = /Failed to load resource|ERR_CONNECTION|favicon|\/api\//;

/** A fresh context: HMR cut, AI and library writes refused. init: functions run before the app in every page. */
async function newContext(browser, { width = 1440, height = 900, dpr = 1, init = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, acceptDownloads: true });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'blocked by the level e2e' }) }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ detail: 'project writes blocked by the level e2e' }) })));
  for (const f of init) await ctx.addInitScript(f);
  return ctx;
}

/** Opens the app with a query and waits until the menu bar switch is there. demo: waits for the demo card. */
async function openApp(ctx, query, { demo = false } = {}) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(60000);
    page.__errors = [];
    page.on('pageerror', (e) => page.__errors.push(`[pageerror] ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !NOISE.test(m.text())) page.__errors.push(`[console.error] ${m.text().slice(0, 300)}`);
    });
    page.on('dialog', (d) => void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
    try {
      await page.goto(`${BASE}/${query ? `?${query}` : ''}`, { waitUntil: 'load', timeout: 90000 });
      await page.waitForSelector(SWITCH, { timeout: 90000 });
      await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
      if (demo) {
        await page.waitForFunction(
          () => {
            const s = window.__store.getState();
            return s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy;
          },
          null,
          { timeout: 120000 },
        );
        const later = await page.$('.pp-restore .pp-x');
        if (later) await later.click().catch(() => {});
      }
      return page;
    } catch (e) {
      last = e;
      await page.close().catch(() => {});
      await sleep(2000);
    }
  }
  throw last;
}

/** Reloads and waits for the switch again. */
async function reload(page) {
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector(SWITCH, { timeout: 90000 });
  await page.waitForFunction(() => !!window.__store, null, { timeout: 90000 });
}

const levelOf = async (page) => ((await page.locator(SWITCH).first().getAttribute('aria-checked')) === 'true' ? 'all' : 'simple');
const stored = (page) =>
  page.evaluate((k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return 'THROWS';
    }
  }, KEY);
const waitLevel = (page, want) => page.waitForFunction(([sel, w]) => document.querySelector(sel)?.getAttribute('aria-checked') === (w === 'all' ? 'true' : 'false'), [SWITCH, want], { timeout: 6000 }).then(() => true, () => false);
const spyLog = (page) => page.evaluate(() => window.__lsw ?? []);
const levelWrites = (log) => log.filter((w) => w.k === KEY);
const frames = (page, n = 3) =>
  page.evaluate(
    (n) =>
      new Promise((r) => {
        let k = 0;
        const f = () => (++k >= n ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      }),
    n,
  );
const statusText = (page) => page.locator('.pk-status-msg .pk-status-text').innerText();
const activeInfo = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return { tag: a?.tagName ?? null, isBody: !a || a === document.body || a === document.documentElement, role: a?.getAttribute?.('role') ?? null, typing: !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit', 'color', 'file'].includes(a.type))) };
  });

/** The state a toggle must not touch. */
const docState = (page) =>
  page.evaluate(() => {
    const s = window.__store.getState();
    return { past: s.past.length, pastLabels: s.past.map((p) => p.label), future: s.future.length, futureLabels: s.future.map((p) => p.label), dirty: s.dirty, savedName: s.savedName, selection: [...s.selection], theme: s.ui.theme, projectJson: JSON.stringify(s.project) };
  });

// ------------------------------------------------------------------------------------------------ gate G1
async function gateG1(browser) {
  const G = 'G1';
  const ctx = await newContext(browser, { init: [spyStorage] });
  try {
    const page = await openApp(ctx, '');
    const sw = page.locator(SWITCH);
    check(G, 'first run: the "All settings" switch is on screen, once', (await sw.count()) === 1 && (await sw.isVisible()));
    check(G, 'it is a role=switch and starts off (aria-checked=false): Simple', (await sw.getAttribute('role')) === 'switch' && (await sw.getAttribute('aria-checked')) === 'false', await sw.getAttribute('aria-checked'));
    check(G, 'its accessible name contains "All settings"', (await page.getByRole('switch', { name: /All settings/ }).count()) === 1);
    check(G, 'aria-keyshortcuts is M', (await sw.getAttribute('aria-keyshortcuts')) === 'M');
    const box = await sw.boundingBox();
    check(G, `it is 44 px high and at least 44 px wide (${box?.width.toFixed(1)} x ${box?.height.toFixed(1)})`, !!box && box.height >= 43.99 && box.height <= 48 && box.width >= 44, JSON.stringify(box));
    const first = await spyLog(page);
    check(G, 'a first run writes nothing under gluesday.ui.level', levelWrites(first).length === 0 && (await stored(page)) === null, JSON.stringify(levelWrites(first)));

    await sw.click();
    check(G, 'a click turns it on (All settings)', await waitLevel(page, 'all'));
    check(G, 'the choice is stored as {"v":1,"level":"all"}', (await stored(page)) === '{"v":1,"level":"all"}', await stored(page));
    check(G, 'one click wrote the key once', levelWrites(await spyLog(page)).length === 1, JSON.stringify(levelWrites(await spyLog(page))));
    await reload(page);
    check(G, 'All settings survives a reload', (await levelOf(page)) === 'all');
    await page.locator(SWITCH).click();
    check(G, 'a second click turns it off again', await waitLevel(page, 'simple'));
    check(G, 'the choice is stored as {"v":1,"level":"simple"}', (await stored(page)) === '{"v":1,"level":"simple"}', await stored(page));
    await reload(page);
    check(G, 'Simple survives a reload', (await levelOf(page)) === 'simple');

    // the stored value is read through one normalizing entry point (the migration seam)
    const seeded = async (text) => {
      await page.evaluate(([k, t]) => localStorage.setItem(k, t), [KEY, text]);
      await reload(page);
      return levelOf(page);
    };
    check(G, 'a stored {"v":1,"level":"all"} opens All settings', (await seeded('{"v":1,"level":"all"}')) === 'all');
    check(G, 'garbage in storage opens Simple', (await seeded('not json {{')) === 'simple');
    check(G, 'a stored value of an unknown version opens Simple', (await seeded('{"v":2,"level":"all"}')) === 'simple');
    check(G, 'a stored value with a missing level opens Simple', (await seeded('{"v":1}')) === 'simple');
    check(G, 'no page errors on the way', page.__errors.length === 0, page.__errors.join('\n'));
  } finally {
    await ctx.close();
  }

  // storage that refuses our key: the level still loads (Simple) and toggles for the session
  const ctx2 = await newContext(browser, { init: [blockLevelKey] });
  try {
    const page = await openApp(ctx2, '');
    check(G, 'storage that throws: the app still loads Simple', (await levelOf(page)) === 'simple');
    await page.locator(SWITCH).click();
    check(G, 'storage that throws: a click still turns All settings on for the session', await waitLevel(page, 'all'));
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('m');
    check(G, 'storage that throws: M still turns it off', await waitLevel(page, 'simple'));
    await reload(page);
    check(G, 'storage that throws: nothing was kept, a reload is Simple', (await levelOf(page)) === 'simple');
    check(G, 'storage that throws: no page errors', page.__errors.length === 0, page.__errors.join('\n'));
  } finally {
    await ctx2.close();
  }
}

// ------------------------------------------------------------------------------------------------ gate G7
const IDLE = async ({ quietMs, timeout }) => {
  const e = window.__engine;
  const store = window.__store;
  await e.whenWarm();
  let last = performance.now();
  const off = e.onFrame(() => {
    last = performance.now();
  });
  const t0 = performance.now();
  try {
    for (;;) {
      await e.whenIdle();
      const s = e.getStatus();
      const busy = e.project !== store.getState().project || s.warming || s.building > 0 || e.raf !== 0 || e.settleTimer !== 0 || !!store.getState().ui.busy;
      if (busy) last = performance.now();
      else if (performance.now() - last >= quietMs) return true;
      if (performance.now() - t0 > timeout) return false;
      await new Promise((r) => setTimeout(r, 40));
    }
  } finally {
    off?.();
  }
};
const GRAB = (tag) => {
  const c = document.querySelector('canvas.viewport-canvas');
  if (!c) return null;
  const s = window.__store.getState();
  const dpr = c.width / Math.max(1, c.clientWidth);
  const { zoom, panX, panY } = s.ui;
  const { widthPx, heightPx } = s.project.canvas;
  const x = Math.max(0, Math.round(panX * dpr));
  const y = Math.max(0, Math.round(panY * dpr));
  const w = Math.min(c.width - x, Math.round(widthPx * zoom * dpr));
  const h = Math.min(c.height - y, Math.round(heightPx * zoom * dpr));
  const off = new OffscreenCanvas(w, h);
  const g = off.getContext('2d', { willReadFrequently: true });
  g.drawImage(c, x, y, w, h, 0, 0, w, h);
  (window.__px ??= {})[tag] = g.getImageData(0, 0, w, h).data;
  return { w, h };
};
const PXDIFF = ([a, b]) => {
  const A = window.__px?.[a];
  const B = window.__px?.[b];
  if (!A || !B || A.length !== B.length) return null;
  let sum = 0;
  let changed = 0;
  for (let i = 0; i < A.length; i += 4) {
    const d0 = Math.abs(A[i] - B[i]);
    const d1 = Math.abs(A[i + 1] - B[i + 1]);
    const d2 = Math.abs(A[i + 2] - B[i + 2]);
    sum += d0 + d1 + d2;
    if (Math.max(d0, d1, d2) > 8) changed++;
  }
  return { mean: sum / ((A.length / 4) * 3), changed: changed / (A.length / 4) };
};
const ZIP_B64 = async () => {
  const { io, store } = window.__projectIO;
  const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const IDB_DUMP = async () => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('cut-paste-christmas');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const names = [...db.objectStoreNames].filter((n) => n === 'records');
  const out = [];
  for (const n of names) {
    const st = db.transaction(n, 'readonly').objectStore(n);
    const get = (rq) => new Promise((res, rej) => ((rq.onsuccess = () => res(rq.result)), (rq.onerror = () => rej(rq.error))));
    const keys = await get(st.getAllKeys());
    const vals = await get(st.getAll());
    keys.forEach((k, i) => out.push({ key: String(k), json: JSON.stringify(vals[i], (kk, v) => (v instanceof Blob ? '[blob]' : v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? '[bytes]' : v)) ?? '' }));
  }
  db.close();
  return out;
};
const zipText = (b64) => {
  const files = unzipSync(new Uint8Array(Buffer.from(b64, 'base64')));
  const text = {};
  for (const [name, bytes] of Object.entries(files)) if (/\.(json|txt|md)$/i.test(name)) text[name] = strFromU8(bytes);
  return text;
};

async function gateG7(browser) {
  const G = 'G7';
  const ctx = await newContext(browser, { init: [spyStorage] });
  try {
    // ?ids=fixed is only the audit kit's way to a deterministic demo card: it must neither write anything nor change the level (A6)
    const page = await openApp(ctx, 'demo=1&ids=fixed', { demo: true });
    check(G, '?demo=1&ids=fixed opens in Simple and writes nothing (amendment A6: product code ignores ids=fixed)', (await levelOf(page)) === 'simple' && levelWrites(await spyLog(page)).length === 0 && (await stored(page)) === null);
    // two real edits first, so "the undo stack is unchanged" compares a stack that has something in it
    await page.evaluate(() => {
      const s = window.__store.getState();
      s.select(['l3']);
      s.updateProject((d) => void (d.layers.find((l) => l.id === 'l3').transform.x += 2), { label: 'Nudge one' });
      s.updateProject((d) => void (d.layers.find((l) => l.id === 'l3').transform.x -= 2), { label: 'Nudge two' });
    });
    await page.locator('.pk-menubar').hover();
    await page.evaluate(IDLE, { quietMs: 500, timeout: 90000 }).catch(() => false);

    const cookiesBefore = await page.evaluate(() => document.cookie);
    const before = await docState(page);
    await page.evaluate(() => {
      window.__g7project = window.__store.getState().project;
    });
    const zipBefore = zipText(await page.evaluate(ZIP_B64));
    const logBefore = (await spyLog(page)).length;
    await page.evaluate(GRAB, 'a0');
    await sleep(600);
    await page.evaluate(GRAB, 'a1');
    const noise = await page.evaluate(PXDIFF, ['a0', 'a1']);

    // seven toggles by every door: switch click, M, the View menu item
    const steps = [];
    const toggle = async (how, want) => {
      if (how === 'click') await page.locator(SWITCH).click();
      else if (how === 'key') {
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.keyboard.press('m');
      } else {
        await page.locator('.pk-topmenu-btn[data-menu="view"]').click();
        await page.getByRole('menuitemcheckbox', { name: /All settings/ }).click();
      }
      const ok = await waitLevel(page, want);
      steps.push(`${how}->${want}${ok ? '' : ' (NOT REACHED)'}`);
      return ok;
    };
    const reached = [await toggle('click', 'all'), await toggle('key', 'simple'), await toggle('menu', 'all'), await toggle('click', 'simple'), await toggle('key', 'all'), await toggle('menu', 'simple'), await toggle('key', 'all')];
    check(G, `seven toggles by click, M and the View menu all took effect (${steps.join(', ')})`, reached.every(Boolean), steps.join(', '));
    await frames(page, 4);
    await page.evaluate(IDLE, { quietMs: 500, timeout: 90000 }).catch(() => false);

    const after = await docState(page);
    check(G, `the undo stack is unchanged (${before.past} steps: ${before.pastLabels.join(', ')}), and so are its labels and the redo stack`, before.past === 2 && after.past === before.past && JSON.stringify(after.pastLabels) === JSON.stringify(before.pastLabels) && after.future === before.future && JSON.stringify(after.futureLabels) === JSON.stringify(before.futureLabels), JSON.stringify({ before: before.pastLabels, after: after.pastLabels }));
    check(G, `the History entries (undo labels) gained nothing, "dirty" stayed ${before.dirty}, the selection stayed`, before.dirty === true && after.dirty === before.dirty && JSON.stringify(after.selection) === JSON.stringify(before.selection), JSON.stringify({ before: before.dirty, dirty: after.dirty, selection: after.selection }));
    check(G, 'the card (project) is exactly the same object and the same JSON', after.projectJson === before.projectJson && (await page.evaluate(() => window.__g7project === window.__store.getState().project)), 'the project changed');
    check(G, 'the app theme and the saved name did not change', after.theme === before.theme && after.savedName === before.savedName);
    check(G, 'no cookie was set', (await page.evaluate(() => document.cookie)) === cookiesBefore);

    const log = (await spyLog(page)).slice(logBefore);
    const lv = levelWrites(log);
    const others = log.filter((w) => w.k !== KEY);
    check(G, `the level key was written once per change (7 writes, each {"v":1,"level":...}); got ${lv.length}`, lv.length === 7 && lv.every((w) => w.op === 'set' && /^\{"v":1,"level":"(simple|all)"\}$/.test(w.v)) && lv.map((w) => JSON.parse(w.v).level).join() === 'all,simple,all,simple,all,simple,all', JSON.stringify(lv.map((w) => w.v)));
    const strangers = others.filter((w) => !(w.store === 'local' && BACKGROUND_KEYS.test(w.k)));
    check(G, 'nothing else is stored because of a toggle (only the app\'s own gluesday.sessions and gluesday.log.* diagnostics keep ticking)', strangers.length === 0, JSON.stringify(strangers.map((w) => `${w.store}:${w.op}:${w.k}`)));
    check(G, 'the diagnostics keys carry no level text', others.every((w) => !LEVEL_TEXT.test(w.v)), JSON.stringify(others.filter((w) => LEVEL_TEXT.test(w.v)).map((w) => w.k)));
    check(G, 'sessionStorage was never written', log.every((w) => w.store !== 'session'));

    // the card's pixels
    const rendered = await page.evaluate(GRAB, 'b');
    const d = await page.evaluate(PXDIFF, ['a1', 'b']);
    check(G, `the card pixels are the same after the toggles (mean difference ${d ? d.mean.toFixed(3) : '?'}, still-render noise ${noise ? noise.mean.toFixed(3) : '?'})`, !!rendered && !!d && d.mean <= Math.max(noise?.mean ?? 0, 0) + 0.01 && d.changed < 0.001, JSON.stringify({ d, noise }));

    // the saved card file
    const zipAfter = zipText(await page.evaluate(ZIP_B64));
    const names = Object.keys(zipAfter);
    check(G, `the card file (${names.join(', ') || 'no text files'}) has no level text, built at Simple and at All settings`, names.length > 0 && [zipBefore, zipAfter].every((z) => Object.values(z).every((t) => !LEVEL_TEXT.test(t))), JSON.stringify(names));
    check(G, 'project.json is the same card at both levels', !!zipBefore['project.json'] && zipBefore['project.json'] === zipAfter['project.json'], 'project.json differs between the Simple and the All settings export');

    // the autosave (made at All settings, after one real edit so something is written)
    await page.evaluate(() => window.__projectIO.store.useStore.getState().updateProject((d) => void (d.name = 'Level test card'), { label: 'Rename card' }));
    const wrote = await page.evaluate(() => window.__projectIO.autosave.autosaveNow(true));
    const records = await page.evaluate(IDB_DUMP);
    const mine = records.filter((r) => r.json.includes('Level test card'));
    check(G, `an autosave was written at All settings (${records.length} records, ${mine.length} with the card)`, wrote === true || mine.length > 0, JSON.stringify({ wrote, keys: records.map((r) => r.key) }));
    check(G, 'the autosave records contain no level text', records.length > 0 && records.every((r) => !LEVEL_TEXT.test(r.json) && !LEVEL_TEXT.test(r.key)), JSON.stringify(records.filter((r) => LEVEL_TEXT.test(r.json)).map((r) => r.key)));
    // ?level= is a session-only override: it writes nothing (G15 holds the whole matrix)
    const other = await openApp(ctx, 'level=simple');
    check(G, '?level=simple shows Simple although All settings is stored, and writes nothing to storage', (await stored(other)) === '{"v":1,"level":"all"}' && (await levelOf(other)) === 'simple' && levelWrites(await spyLog(other)).length === 0, `${await stored(other)} ${await levelOf(other)}`);
    check(G, 'no page errors on the way', page.__errors.length === 0 && other.__errors.length === 0, [...page.__errors, ...other.__errors].join('\n'));
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ gate G10
const MEASURE = () => {
  const bar = document.querySelector('.pk-menubar');
  const sw = bar.querySelector('.lv-switch');
  const R = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height };
  };
  const name = (el) => (typeof el.className === 'string' ? el.className.split(/\s+/)[0] : '') || el.tagName.toLowerCase();
  const inFlow = (c) => {
    const cs = getComputedStyle(c);
    return cs.position !== 'absolute' && cs.position !== 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden' && !c.classList.contains('pk-menubar-spacer') && c.getBoundingClientRect().width > 0;
  };
  // the things a person sees side by side: the logo, each menu title, the card name tag and its marker, the switch and the quick buttons.
  // (Not only the bar's children: content that overflows its own box, e.g. a card name tag wider than its slot, would hide there.)
  const kids = [...bar.querySelectorAll('.pk-logo, .pk-topmenu, .pk-projname > *, .pk-quick > *')].filter(inFlow).map((c) => ({ n: name(c) + (c.classList.contains('pk-topmenu') ? `:${c.textContent.trim()}` : ''), ...R(c) }));
  const quick = [...bar.querySelectorAll('.pk-quick > *')].map((c) => ({ n: name(c) + (c.getAttribute('aria-label') ? `:${c.getAttribute('aria-label')}` : ''), ...R(c) }));
  const br = R(bar);
  const withH = br.h;
  // the bar without the switch: the switch must not cost any height
  sw.style.display = 'none';
  const withoutH = bar.getBoundingClientRect().height;
  sw.style.display = '';
  return {
    bar: br,
    barHeightWith: withH,
    barHeightWithout: withoutH,
    flexWrap: getComputedStyle(bar).flexWrap,
    kids,
    quick,
    sw: R(sw),
    barScroll: { sw: bar.scrollWidth, cw: bar.clientWidth, sh: bar.scrollHeight, ch: bar.clientHeight },
    pageScrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  };
};

async function gateG10(browser) {
  const G = 'G10';
  const WIDTHS = [900, 1024, 1179, 1440];
  const LONG = 'A very long card name written for a wedding invitation, mum and dad, 2026 edition';
  const ctx = await newContext(browser, { width: 1440, height: 800 });
  try {
    const page = await openApp(ctx, 'demo=1&ids=fixed', { demo: true });
    const bad = [];
    const reference = {}; // widths at 1440 per theme and name: the switch and the quick buttons must keep them
    let combos = 0;
    let worstBar = 0;
    const names = [
      ['short', null],
      ['long', LONG],
    ];
    for (const theme of THEMES) {
      await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
      await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
      await page.waitForFunction(() => document.documentElement.dataset.textures === 'ready', null, { timeout: 20000 }).catch(() => {});
      await sleep(300);
      for (const [label, longName] of names) {
        if (longName) await page.evaluate((n) => window.__store.getState().updateProject((d) => void (d.name = n), { label: 'Rename card' }), longName);
        // 1440 first: the reference widths
        for (const w of [...WIDTHS].reverse()) {
          await page.setViewportSize({ width: w, height: 800 });
          await frames(page, 3);
          await sleep(120);
          const m = await page.evaluate(MEASURE);
          combos++;
          worstBar = Math.max(worstBar, m.barHeightWith);
          const tag = `${theme} ${w}px ${label} name`;
          const refKey = `${theme}/${label}`;
          if (w === 1440) reference[refKey] = Object.fromEntries([['sw', m.sw.w], ...m.quick.map((q) => [q.n, q.w])]);
          const problems = [];
          if (m.flexWrap !== 'nowrap') problems.push(`flex-wrap ${m.flexWrap}`);
          if (Math.abs(m.barHeightWith - m.barHeightWithout) > 0.5) problems.push(`the switch costs height: ${m.barHeightWithout} -> ${m.barHeightWith}`);
          if (m.barHeightWith > 80) problems.push(`bar ${m.barHeightWith.toFixed(0)} px high (two rows?)`);
          if (m.barScroll.sh > m.barScroll.ch + 1) problems.push(`bar content taller than the bar (${m.barScroll.sh} > ${m.barScroll.ch})`);
          const ks = [...m.kids].sort((a, b) => a.l - b.l);
          for (let i = 1; i < ks.length; i++) if (ks[i].l < ks[i - 1].r - 0.5) problems.push(`${ks[i - 1].n} overlaps ${ks[i].n} by ${(ks[i - 1].r - ks[i].l).toFixed(1)} px`);
          const qs = [...m.quick].sort((a, b) => a.l - b.l);
          for (let i = 1; i < qs.length; i++) if (qs[i].l < qs[i - 1].r - 0.5) problems.push(`quick ${qs[i - 1].n} overlaps ${qs[i].n}`);
          for (const k of [...m.kids, ...m.quick, { n: 'switch', ...m.sw }]) {
            if (k.t < m.bar.t - 1 || k.b > m.bar.b + 1) problems.push(`${k.n} sticks out of the bar vertically`);
            if (k.r > m.bar.r + 0.5 || k.l < m.bar.l - 0.5) problems.push(`${k.n} sticks out of the bar sideways`);
          }
          const tops = ks.map((k) => k.t);
          if (Math.max(...tops) - Math.min(...tops) > 30) problems.push(`menu bar parts not on one row (tops ${Math.min(...tops).toFixed(0)}..${Math.max(...tops).toFixed(0)})`);
          if (m.pageScrollW > m.innerW + 1) problems.push(`page scrolls sideways (${m.pageScrollW} > ${m.innerW})`);
          if (m.sw.h < 43.99) problems.push(`switch ${m.sw.h.toFixed(1)} px high`);
          const ref = reference[refKey];
          if (ref && w !== 1440) {
            if (m.sw.w < ref.sw - 0.5) problems.push(`switch squeezed ${ref.sw.toFixed(0)} -> ${m.sw.w.toFixed(0)} px`);
            for (const q of m.quick) if (ref[q.n] !== undefined && q.w < ref[q.n] - 0.5) problems.push(`${q.n} squeezed ${ref[q.n].toFixed(0)} -> ${q.w.toFixed(0)} px`);
          }
          if (problems.length) bad.push(`${tag}: ${problems.join('; ')}`);
        }
      }
      // back to the short name for the next theme
      await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.name = 'Demo card'), { label: 'Rename card' }));
    }
    check(G, `the menu bar is one row, never overlaps and keeps the switch and quick buttons whole at ${WIDTHS.join(', ')} px in six themes, short and long card name (${combos} measurements, bar at most ${worstBar.toFixed(0)} px high)`, bad.length === 0, bad.slice(0, 8).join('\n'));
    check(G, 'no page errors on the way', page.__errors.length === 0, page.__errors.join('\n'));
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ gate G11
async function gateG11(browser) {
  const G = 'G11';
  const ctx = await newContext(browser, { width: 1440, height: 900 });
  try {
    const page = await openApp(ctx, 'demo=1&ids=fixed', { demo: true });
    const sw = page.locator(SWITCH);
    await page.mouse.move(5, 5);

    // sizes and the look of the keyboard focus
    const box = await sw.boundingBox();
    check(G, `the switch target is at least 44 x 44 (${box.width.toFixed(1)} x ${box.height.toFixed(1)})`, box.height >= 43.99 && box.width >= 43.99);
    const fs = await page.locator(`${SWITCH} .pk-switch-label`).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    check(G, `its text is at least 13 px (${fs}px)`, fs >= 13);
    // Tab to it like a keyboard user
    await page.evaluate(() => document.activeElement?.blur?.());
    let reached = false;
    for (let i = 0; i < 40 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await sw.evaluate((e) => e === document.activeElement);
    }
    check(G, 'Tab reaches the switch', reached);
    const ring = await sw.evaluate((e) => {
      const cs = getComputedStyle(e);
      return { focusVisible: e.matches(':focus-visible'), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), color: cs.outlineColor };
    });
    check(G, `the focus ring is visible when focused with Tab (${ring.width}px ${ring.style})`, ring.focusVisible && ring.style !== 'none' && ring.width >= 2 && !/rgba?\(\s*0,\s*0,\s*0,\s*0\s*\)|transparent/.test(ring.color), JSON.stringify(ring));
    await page.mouse.move(5, 5);
    await page.keyboard.press('Enter');
    check(G, 'Enter on the focused switch toggles it', await waitLevel(page, 'all'));
    check(G, 'it keeps the focus after the toggle', (await activeInfo(page)).role === 'switch');
    await page.keyboard.press('Space');
    check(G, 'Space on the focused switch toggles it (pointer off the card)', await waitLevel(page, 'simple'));

    // M: focus is never the page body afterwards
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('m');
    check(G, 'M from the page body turns All settings on', await waitLevel(page, 'all'));
    await frames(page, 4);
    check(G, 'after M the focus is not the page body (it goes to the switch)', !(await activeInfo(page)).isBody, JSON.stringify(await activeInfo(page)));
    await page.keyboard.press('M');
    check(G, 'a capital M works as well and turns it off', await waitLevel(page, 'simple'));

    // the live region
    const region = page.locator('.pk-status-msg');
    check(G, 'the status line is a polite live region (role=status, aria-live=polite), once', (await region.count()) === 1 && (await region.getAttribute('role')) === 'status' && (await region.getAttribute('aria-live')) === 'polite');
    await page.evaluate(() => window.__store.getState().setUi({ status: 'baseline text' }));
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('m');
    await waitLevel(page, 'all');
    await page.waitForFunction((t) => document.querySelector('.pk-status-msg .pk-status-text')?.textContent === t, TEXT_ALL, { timeout: 4000 }).catch(() => {});
    check(G, `M says "${TEXT_ALL}" in the live region`, (await statusText(page)) === TEXT_ALL, await statusText(page));
    await page.keyboard.press('m');
    await waitLevel(page, 'simple');
    await page.waitForFunction((t) => document.querySelector('.pk-status-msg .pk-status-text')?.textContent === t, TEXT_SIMPLE, { timeout: 4000 }).catch(() => {});
    check(G, `M says "${TEXT_SIMPLE}" in the live region`, (await statusText(page)) === TEXT_SIMPLE, await statusText(page));
    await page.evaluate(() => window.__store.getState().setUi({ status: 'baseline text' }));
    await sw.click();
    await waitLevel(page, 'all');
    await frames(page, 3);
    check(G, 'a click on the switch leaves the status line alone (the switch announces itself as a switch)', (await statusText(page)) === 'baseline text', await statusText(page));
    await sw.click();
    await waitLevel(page, 'simple');

    // the View menu door: name contains the visible words, checked follows the level, focus is not lost
    await page.locator('.pk-topmenu-btn[data-menu="view"]').click();
    const item = page.getByRole('menuitemcheckbox', { name: /All settings/ });
    check(G, 'the View menu has one "All settings" item whose name contains the visible words', (await item.count()) === 1);
    check(G, 'it shows M as its key and is unchecked in Simple', (await item.locator('.pk-menu-accel').innerText()) === 'M' && (await item.getAttribute('aria-checked')) === 'false');
    await page.evaluate(() => window.__store.getState().setUi({ status: 'baseline text' }));
    await item.click();
    await waitLevel(page, 'all');
    await page.waitForFunction((t) => document.querySelector('.pk-status-msg .pk-status-text')?.textContent === t, TEXT_ALL, { timeout: 4000 }).catch(() => {});
    check(G, 'choosing it turns All settings on and says so in the live region', (await statusText(page)) === TEXT_ALL, await statusText(page));
    await sleep(300);
    await frames(page, 4);
    check(G, 'after the menu door the focus is not the page body', !(await activeInfo(page)).isBody, JSON.stringify(await activeInfo(page)));
    await page.locator('.pk-topmenu-btn[data-menu="view"]').click();
    check(G, 'its check mark follows the level (checked in All settings)', (await page.getByRole('menuitemcheckbox', { name: /All settings/ }).getAttribute('aria-checked')) === 'true');
    await page.keyboard.press('Escape');
    await frames(page, 2);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('m'); // back to Simple for the next checks
    await waitLevel(page, 'simple');

    // M is ignored in every situation where a single key must not act
    const held = async (name, press, openFirst) => {
      const was = await levelOf(page);
      if (openFirst) await openFirst();
      const who = await activeInfo(page);
      await press();
      await sleep(250);
      return { same: (await levelOf(page)) === was, who };
    };
    for (const combo of ['Control+m', 'Alt+m', 'Shift+m', 'Meta+m']) {
      const r = await held(combo, () => page.keyboard.press(combo), () => page.evaluate(() => document.activeElement?.blur?.()));
      check(G, `${combo} does not switch the interface`, r.same);
      await page.keyboard.press('Escape'); // closes anything Alt may have opened
      await page.evaluate(() => document.activeElement?.blur?.());
    }
    // typing in the card name
    await page.locator('.pk-projname-tag').click();
    await page.waitForSelector('.pk-projname-input');
    const typed = await held('typing', () => page.keyboard.press('m'));
    const inputValue = await page.locator('.pk-projname-input').inputValue();
    check(G, 'M typed into the card name is a letter, not a switch', typed.same && typed.who.typing && inputValue.toLowerCase().includes('m'), JSON.stringify({ same: typed.same, who: typed.who, inputValue }));
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pk-projname-input', { state: 'detached' });

    // a store dialog (About): focus is on its box or its buttons, not in a text field
    await page.evaluate(() => window.__store.getState().openDialog('about'));
    await page.waitForSelector('.pk-dialog');
    await page.evaluate(() => document.querySelector('.pk-dialog')?.focus?.());
    const modal = await held('about', () => page.keyboard.press('m'));
    check(G, 'M is ignored while a dialog (About) is open', modal.same && !modal.who.typing && (await page.locator('.pk-dialog').count()) === 1, JSON.stringify(modal));
    await page.evaluate(() => window.__store.getState().closeDialog());
    await page.waitForSelector('.pk-dialog', { state: 'detached' });

    // the AI server dialog (menu-owned): M ignored, and Esc closes it without deselecting the piece behind it
    await page.evaluate(() => window.__store.getState().select(['l3']));
    await page.locator('.pk-status-chip.pk-ai').click();
    await page.waitForSelector('.pk-dialog');
    const ai = await held('ai-status', () => page.keyboard.press('m'));
    check(G, 'M is ignored while the AI server dialog is open', ai.same && !ai.who.typing && (await page.locator('.pk-dialog').count()) === 1, JSON.stringify(ai));
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pk-dialog', { state: 'detached', timeout: 5000 }).catch(() => {});
    check(G, 'Esc closes the AI server dialog and the piece behind it stays selected', (await page.locator('.pk-dialog').count()) === 0 && JSON.stringify(await page.evaluate(() => window.__store.getState().selection)) === '["l3"]', JSON.stringify({ dialogs: await page.locator('.pk-dialog').count(), selection: await page.evaluate(() => window.__store.getState().selection) }));
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('m');
    check(G, 'with the dialog closed M works again', await waitLevel(page, 'all'));
    check(G, 'no page errors on the way', page.__errors.length === 0, page.__errors.join('\n'));
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ gate G12
/** The worst contrast of `ink` against every pixel of a PNG (a screenshot of the label's box with its letters made clear). */
const CONTRAST = async ({ b64, ink }) => {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
  const Li = lum(ink[0], ink[1], ink[2]);
  const ratios = [];
  for (let i = 0; i < d.length; i += 4) {
    const L = lum(d[i], d[i + 1], d[i + 2]);
    ratios.push((Math.max(L, Li) + 0.05) / (Math.min(L, Li) + 0.05));
  }
  ratios.sort((a, b) => a - b);
  // paper has fibres and specks: a single dark pixel is not "the background", so the gate reads the 5th percentile
  return { min: ratios[0], p5: ratios[Math.floor(ratios.length * 0.05)], median: ratios[Math.floor(ratios.length / 2)], px: ratios.length };
};
/** The colour the browser really paints for a CSS colour string, as [r, g, b]. */
const RGB_OF = (css) => {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  g.fillStyle = css;
  g.fillRect(0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
};
const PIXEL_PAIR = async ({ b64, a, b }) => {
  // median colour of two small boxes of a screenshot; returns the contrast between them
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = (r, g, bl) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const med = (box) => {
    const d = g.getImageData(Math.max(0, Math.round(box.x)), Math.max(0, Math.round(box.y)), Math.max(1, Math.round(box.w)), Math.max(1, Math.round(box.h))).data;
    const ch = [[], [], []];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) ch[k].push(d[i + k]);
    return ch.map((v) => v.sort((x, y) => x - y)[Math.floor(v.length / 2)]);
  };
  const A = med(a);
  const B = med(b);
  const La = lum(...A);
  const Lb = lum(...B);
  return { ratio: (Math.max(La, Lb) + 0.05) / (Math.min(La, Lb) + 0.05), a: A, b: B };
};

async function gateG12(browser) {
  const G = 'G12';
  mkdirSync(SHOTS, { recursive: true });
  const DPR = 2;
  const ctx = await newContext(browser, { width: 1440, height: 900, dpr: DPR });
  try {
    const page = await openApp(ctx, 'demo=1&ids=fixed', { demo: true });
    const rows = [];
    const lowContrast = [];
    const slotNotes = [];
    for (const theme of THEMES) {
      await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
      await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
      await page.waitForFunction(() => document.documentElement.dataset.textures === 'ready', null, { timeout: 20000 }).catch(() => {});
      await sleep(350);
      for (const want of ['simple', 'all']) {
        if ((await levelOf(page)) !== want) await page.locator(SWITCH).click();
        await waitLevel(page, want);
        await page.mouse.move(700, 450);
        await page.evaluate(() => document.activeElement?.blur?.());
        await sleep(400); // the tab slides for 0.16 s
        const sw = page.locator(SWITCH);
        const sb = await sw.boundingBox();
        const bar = await page.locator('.pk-menubar').boundingBox();
        // one picture per theme and state: the card name, the switch and the quick buttons
        const clip = { x: Math.max(0, sb.x - 150), y: bar.y, width: Math.min(1440 - Math.max(0, sb.x - 150), bar.x + bar.width - Math.max(0, sb.x - 150)), height: bar.height };
        await page.screenshot({ path: join(SHOTS, `switch-${theme}-${want === 'all' ? 'on' : 'off'}.png`), clip });
        // the contrast of the label text against what is really painted behind it (letters made clear, then every pixel is read)
        const lab = await page.locator(`${SWITCH} .pk-switch-label`).evaluate((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height, color: getComputedStyle(e).color };
        });
        const ink = await page.evaluate(RGB_OF, lab.color);
        await page.addStyleTag({ content: '.pk-menubar .pk-switch-label{color:transparent !important}' }).then(async (h) => {
          await sleep(60);
          const png = await page.screenshot({ clip: { x: lab.x, y: lab.y, width: lab.width, height: lab.height } });
          await h.evaluate((el) => el.remove());
          const c = await page.evaluate(CONTRAST, { b64: png.toString('base64'), ink });
          rows.push({ theme, want, ...c, ink });
          if (c.p5 < 4.5) lowContrast.push(`${theme} ${want}: 5th percentile ${c.p5.toFixed(2)}:1, worst pixel ${c.min.toFixed(2)}:1, median ${c.median.toFixed(2)}:1 (ink rgb(${ink.join(',')}))`);
        });
        // the paper tab against the slot it sits in (not text: reported as a note, the kit switch look is shared)
        const parts = await page.evaluate(() => {
          const t = document.querySelector('.pk-menubar .pk-switch-thumb').getBoundingClientRect();
          const k = document.querySelector('.pk-menubar .pk-switch-track').getBoundingClientRect();
          return { thumb: { x: t.x, y: t.y, w: t.width, h: t.height }, track: { x: k.x, y: k.y, w: k.width, h: k.height } };
        });
        const trackRect = { x: parts.track.x, y: parts.track.y, width: parts.track.w, height: parts.track.h };
        const png2 = await page.screenshot({ clip: { x: trackRect.x - 4, y: trackRect.y - 4, width: trackRect.width + 8, height: trackRect.height + 8 } });
        const off = 4 * DPR;
        const thumbBox = { x: (parts.thumb.x - trackRect.x) * DPR + off + parts.thumb.w * DPR * 0.3, y: (parts.thumb.y - trackRect.y) * DPR + off + parts.thumb.h * DPR * 0.25, w: parts.thumb.w * DPR * 0.12, h: parts.thumb.h * DPR * 0.5 };
        // the free end of the slot: the right end when off, the left end when on
        const freeX = want === 'all' ? off + 3 * DPR : off + (parts.track.w - 8) * DPR;
        const slotBox = { x: freeX, y: off + (parts.track.h * DPR) * 0.3, w: 4 * DPR, h: parts.track.h * DPR * 0.4 };
        const pair = await page.evaluate(PIXEL_PAIR, { b64: png2.toString('base64'), a: thumbBox, b: slotBox });
        slotNotes.push({ theme, want, ratio: pair.ratio });
      }
    }
    const names = rows.map((r) => `${r.theme}/${r.want}`);
    check(G, `one screenshot per theme of the switch off and on (${rows.length} pictures) in ${SHOTS}`, rows.length === THEMES.length * 2, names.join(', '));
    const worst = rows.reduce((a, r) => (r.p5 < a.p5 ? r : a), rows[0]);
    const lowest = rows.reduce((a, r) => (r.min < a.min ? r : a), rows[0]);
    check(G, `the label text is at least 4.5:1 against the paper behind it in every theme, on and off (5th percentile of the pixels behind the letters: worst ${worst.p5.toFixed(1)}:1 in ${worst.theme} ${worst.want === 'all' ? 'on' : 'off'}; median ${Math.min(...rows.map((r) => r.median)).toFixed(1)}:1 or better)`, lowContrast.length === 0, lowContrast.join('\n'));
    info(G, `the single worst pixel behind the label (a dark fibre in the paper) is ${lowest.min.toFixed(2)}:1 in ${lowest.theme} ${lowest.want === 'all' ? 'on' : 'off'}`);
    // not text: the paper tab against the slot it slides in. Reported, never failed: the look is the shared kit switch (kit/switch.css)
    const offs = slotNotes.filter((n) => n.want === 'simple');
    const ons = slotNotes.filter((n) => n.want === 'all');
    const faint = offs.filter((n) => n.ratio < 3);
    if (faint.length) warn(G, `the paper tab is faint against its slot when the switch is OFF in ${faint.length} of ${offs.length} themes (${offs.map((n) => `${n.theme} ${n.ratio.toFixed(2)}`).join(', ')}:1; ON is ${Math.min(...ons.map((n) => n.ratio)).toFixed(1)} to ${Math.max(...ons.map((n) => n.ratio)).toFixed(1)}:1). The state is also clear from the tab's position; not text, so not a failure. The shared kit look (kit/switch.css) decides it`);
    check(G, 'no page errors on the way', page.__errors.length === 0, page.__errors.join('\n'));
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ gate G15
async function gateG15(browser) {
  const G = 'G15';
  // ?level=all and ?level=simple work and are session-only
  const ctx = await newContext(browser, { init: [spyStorage] });
  try {
    let page = await openApp(ctx, 'level=all');
    check(G, '?level=all opens All settings on a first run', (await levelOf(page)) === 'all');
    check(G, '?level=all writes nothing (the address is a session-only override)', levelWrites(await spyLog(page)).length === 0 && (await stored(page)) === null, JSON.stringify(levelWrites(await spyLog(page))));
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.waitForSelector(SWITCH);
    check(G, 'the same browser without the parameter is Simple again (nothing was kept)', (await levelOf(page)) === 'simple');
    await page.close();

    page = await openApp(ctx, '');
    await page.locator(SWITCH).click(); // the user's own choice: All settings, stored
    await waitLevel(page, 'all');
    check(G, 'a click stores All settings', (await stored(page)) === '{"v":1,"level":"all"}');
    await page.goto(`${BASE}/?level=simple`, { waitUntil: 'load' });
    await page.waitForSelector(SWITCH);
    check(G, '?level=simple shows Simple although All settings is stored', (await levelOf(page)) === 'simple');
    check(G, '?level=simple leaves the stored choice alone', (await stored(page)) === '{"v":1,"level":"all"}' && levelWrites(await spyLog(page)).length === 0, `${await stored(page)} ${JSON.stringify(levelWrites(await spyLog(page)))}`);
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.waitForSelector(SWITCH);
    check(G, 'the stored choice is back after the session override', (await levelOf(page)) === 'all');
    await page.goto(`${BASE}/?level=ALL%20`, { waitUntil: 'load' });
    await page.waitForSelector(SWITCH);
    check(G, 'a parameter is read without caring about case or spaces', (await levelOf(page)) === 'all');
    await page.goto(`${BASE}/?level=bogus`, { waitUntil: 'load' });
    await page.waitForSelector(SWITCH);
    check(G, 'an unknown ?level= value is ignored (the stored choice stands)', (await levelOf(page)) === 'all');
    // while the override is on, a click is still the user's choice and is stored
    await page.goto(`${BASE}/?level=simple`, { waitUntil: 'load' });
    await page.waitForSelector(SWITCH);
    await page.locator(SWITCH).click();
    await waitLevel(page, 'all');
    check(G, 'a click under an override is a real choice and is stored', (await stored(page)) === '{"v":1,"level":"all"}');
    await page.close();

    // the audit kit's seam: ids=fixed (the deterministic demo card) is not a level switch
    const fresh = await newContext(browser, { init: [spyStorage] });
    try {
      const p = await openApp(fresh, 'demo=1&ids=fixed', { demo: true });
      check(G, '?ids=fixed opens Simple on a first run and writes nothing (the audit kit passes ?level= or an init script itself)', (await levelOf(p)) === 'simple' && levelWrites(await spyLog(p)).length === 0);
      const p2 = await openApp(fresh, 'demo=1&ids=fixed&level=all', { demo: true });
      check(G, '?ids=fixed&level=all opens All settings, still writing nothing', (await levelOf(p2)) === 'all' && levelWrites(await spyLog(p2)).length === 0);
    } finally {
      await fresh.close();
    }
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ gate G20
/**
 * G20 (owner answer interface-height-simple): Simple shows the Height section of a piece on DEPTH styles (2.5D Paper Diorama)
 * and not on flat ones (Cut & Glue); All settings shows it on both. Real clicks on the Style tab and on a layer row; the style
 * decides, never the skill (the skill is changed to Daycare and to God-like and the answer stays).
 */
async function gateG20(browser) {
  const G = 'G20';
  const ctx = await newContext(browser, { width: 1440, height: 900 });
  try {
    const page = await openApp(ctx, 'demo=1&ids=fixed', { demo: true });
    check(G, 'the run starts in Simple', (await levelOf(page)) === 'simple');
    const heightRow = () => page.evaluate(() => ({ section: !!document.querySelector('.rp-body .pp-height'), slider: !!document.querySelector('.rp-body .pp-height input[type=range][aria-label="Raised above the card"]'), collapsed: !!document.querySelector('.rp-body .pp-height.is-collapsed') }));
    const pickPiece = async () => {
      await page.getByRole('tab', { name: /^Layers/ }).click();
      await frames(page, 3);
      const row = page.locator('.lp-row[data-node-id="l3"]').first();
      await row.click({ position: { x: 60, y: 10 } });
      await frames(page, 4);
    };
    const chooseStyle = async (id) => {
      await page.getByRole('tab', { name: /^Style/ }).click();
      await frames(page, 3);
      await page.locator(`.sp-card-${id}`).first().click();
      await frames(page, 6);
    };
    // --- the flat default style
    await chooseStyle('cutglue');
    await pickPiece();
    let h = await heightRow();
    check(G, 'Simple on Cut & Glue (flat): the Height section is not there', !h.section && !h.slider, JSON.stringify(h));
    // --- a depth style
    await chooseStyle('diorama');
    await pickPiece();
    h = await heightRow();
    check(G, 'Simple on the 2.5D Paper Diorama: the Height section and its slider are there, open', h.section && h.slider && !h.collapsed, JSON.stringify(h));
    const top = await page.evaluate(() => {
      const el = document.querySelector('.rp-body .pp-height');
      const r = el?.getBoundingClientRect();
      return r ? { h: r.height, w: r.width } : null;
    });
    check(G, 'the Height section has a real size on screen', !!top && top.h > 30 && top.w > 100, JSON.stringify(top));
    // order: Paper, Cut, Position, Glue, Height (the top-down order of the sections)
    const order = await page.evaluate(() => [...document.querySelectorAll('.rp-body .pp > section.pp-section')].map((s) => [...s.classList].find((c) => /^pp-(paper|cut|transform|glue|height)$/.test(c))).filter(Boolean));
    check(G, 'the sections keep their order with Height last', JSON.stringify(order) === JSON.stringify(['pp-paper', 'pp-cut', 'pp-transform', 'pp-glue', 'pp-height']), JSON.stringify(order));
    // the slider works with a real drag-free key press: one step up changes the height, one undo step
    const before = await page.evaluate(() => ({ e: window.__store.getState().project.layers.find((l) => l.id === 'l3').elevationMm, past: window.__store.getState().past.length }));
    const slider = page.locator('.rp-body .pp-height input[type=range][aria-label="Raised above the card"]').first();
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await frames(page, 3);
    const after = await page.evaluate(() => ({ e: window.__store.getState().project.layers.find((l) => l.id === 'l3').elevationMm, past: window.__store.getState().past.length, label: window.__store.getState().past.at(-1)?.label }));
    check(G, 'a key press on the Height slider raises the piece in one undo step labelled "Height"', after.e > before.e && after.past === before.past + 1 && after.label === 'Height', JSON.stringify({ before, after }));
    // --- the skill never decides
    for (const skill of [0.02, 0.98]) {
      await page.evaluate((s) => window.__store.getState().updateProject((d) => void d.layers.forEach((l) => (l.look = { ...l.look, cut: { ...(l.look?.cut ?? {}), skill: s } }))), skill);
      await frames(page, 3);
      h = await heightRow();
      check(G, `at skill ${skill} the Height section is still there on the depth style`, h.section && h.slider, JSON.stringify(h));
    }
    // --- All settings shows it on both
    await page.locator(SWITCH).click();
    check(G, 'the switch went to All settings', await waitLevel(page, 'all'));
    await frames(page, 4);
    h = await heightRow();
    check(G, 'All settings on the depth style: Height is there', h.section && h.slider, JSON.stringify(h));
    await chooseStyle('cutglue');
    await pickPiece();
    h = await heightRow();
    check(G, 'All settings on the flat style: Height is there, folded', h.section && h.collapsed, JSON.stringify(h));
    // --- back to Simple: gone again on the flat style (nothing was stored on the card)
    await page.locator(SWITCH).click();
    check(G, 'the switch went back to Simple', await waitLevel(page, 'simple'));
    await frames(page, 4);
    h = await heightRow();
    check(G, 'Simple on the flat style again: no Height section', !h.section, JSON.stringify(h));
    check(G, 'no page errors', (page.__errors ?? []).length === 0, JSON.stringify(page.__errors));
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ skipped gates
// Written down now, switched on by the lane that lands the surfaces (every panel, flyout and dialog declares its levels).
// Each prints one SKIP line with its reason and does nothing else.
const WAIT = 'needs the panels to declare levels (the surface lanes C to G of docs/SIMPLE_INTERFACE.md amendment A1)';

/** G2 ceilings: the budgets.ts targets per surface; at most 50 percent of All's count on every surface with 10 or more controls; at most one chip per scope; chip-only sections have no caret. */
function gateG2_ceilings() {
  skip('G2', 'ceilings per surface (the budgets list, at most 50 percent of All, one chip per scope, no caret on chip-only sections)', WAIT);
}
/** G3 first-card journey (design section 8, its own script tests/ui/firstcard.mjs): the whole list at 1440x900 and 1024x700 in Simple, and the run fails if it ever needs the switch. */
function gateG3_firstCardJourney() {
  skip('G3', 'the first-card journey completes in Simple without the switch (tests/ui/firstcard.mjs)', WAIT);
}
/** G4 All unchanged: with All on, the control inventory equals the baseline (651 controls matched on surface, label and control type) except the switch, the footnote and the chips; every control reports simple, more, all or chrome, never null. */
function gateG4_allUnchanged() {
  skip('G4', 'All settings shows exactly the audited inventory, every control with a level', WAIT);
}
/** G6 switching never changes the card: captureCard before and after a toggle is identical (diff 0.00), Render view on and off, with a hidden `more` setting (Wrinkles), a hidden `all` setting and a hidden `all` Section (Height) deliberately changed. (G7 already holds the plain toggle.) */
function gateG6_cardUnchangedWithHiddenValues() {
  skip('G6', 'a toggle never changes the card while hidden settings hold changed values', WAIT);
}
/** G8 order preserved at both levels: Properties (kind section, Paper, Cut, Position, Glue, Height) and Render (Presets, Mood, Camera, Lights, Paper, Room): Simple's order is All's order minus the hidden rows. */
function gateG8_orderPreserved() {
  skip('G8', 'the order of sections and settings is the same at both levels', WAIT);
}
/** G9 hidden but changed: the chip reads "N more settings, 1 changed" with a matching accessible name; a changed `all` setting shows in the peek; the Section reset hint names the hidden changed count; no toast or dialog; reset clears the count. (Amendment A2: only piece looks have per-field baselines.) */
function gateG9_hiddenButChanged() {
  skip('G9', 'a hidden changed setting is counted on its chip, shown in the peek and named by the reset hint', WAIT);
}
/** G13 independence: the Simple set is identical for the five skill names; style, theme, App look, Motion and Render view never change the level and the level never changes them. */
function gateG13_independence() {
  skip('G13', 'Simple is the same set for all five skill names; style, theme, Render view and motion are independent of the level', WAIT);
}
/** G14 menus complete: every menu bar command (56) and every context-menu row is present at both levels. */
function gateG14_menusComplete() {
  skip('G14', 'every menu command and context-menu row is present at both levels', WAIT);
}
/** G17 hidden values reach the result: values set in All still reach the Generate request, the export file and the cut after switching to Simple. */
function gateG17_hiddenValuesReachTheResult() {
  skip('G17', 'values set in All settings still reach the Generate request, the export and the cut after switching to Simple', WAIT);
}
/** G18 state escapes: a locked layer row shows its lock in Simple; an active hidden tool shows its button and options; the Warmth link opens the Mood peek. */
function gateG18_stateEscapes() {
  skip('G18', 'a locked row, an active hidden tool and the Warmth link keep hidden state visible', WAIT);
}
/** G19 footnote: strings exactly as in section 3 ("Not shown here: Glue and Height.", "A few more settings are only in All settings.", both, and the button "Show all settings"); absent when nothing is hidden. */
function gateG19_footnote() {
  skip('G19', 'the panel footnote says exactly what is hidden, and is absent when nothing is', WAIT);
}
/** G10 (panel part): the first control of the first Simple section is visible without scrolling in Properties for every kind and in Style and Render at 1024x700; the scroll offset is kept within 2 px; a toggle takes at most 100 ms to the next frame. */
function gateG10_panelStability() {
  skip('G10', 'panels keep their first control and scroll position across a toggle, in 100 ms', WAIT);
}
/** G11 (panel part, amendment A15): when the focused control disappears (switching to Simple) the focus moves to the section chip, the selected tab or the switch, never the page body; sizes of chips and the footnote button are at least 44 px; names contain the visible words. */
function gateG11_panelFocusRepair() {
  skip('G11', 'focus repair when the focused control disappears; chip and footnote button sizes and names', WAIT);
}
/** G12 (chip part): one screenshot per theme of a chip, its text at least 4.5:1. */
function gateG12_chipLooks() {
  skip('G12', 'one screenshot of the "more settings" chip per theme, text contrast at least 4.5:1', WAIT);
}

/** How many controls the live panels already mark with a level (to tell when the skipped gates are due). */
async function probeSurfaces(browser) {
  const ctx = await newContext(browser, { width: 1440, height: 900 });
  try {
    const page = await openApp(ctx, 'demo=1&ids=fixed&level=all', { demo: true });
    await page.evaluate(() => window.__store.getState().select(['l3']));
    const counts = {};
    for (const tab of ['layers', 'style', 'scene', 'assets', 'references']) {
      await page.evaluate((t) => window.__store.getState().setUi({ rightTab: t }), tab);
      await frames(page, 4);
      counts[tab] = await page.evaluate(() => ({ levels: document.querySelectorAll('.rp-body [data-level]').length, roots: document.querySelectorAll('.rp-body [data-level-root]').length }));
    }
    const total = Object.values(counts).reduce((a, c) => a + c.levels, 0);
    const roots = Object.values(counts).reduce((a, c) => a + c.roots, 0);
    info('surfaces', `${total} control(s) with a level and ${roots} panel root(s) in the live right panel at All settings (${Object.entries(counts).map(([k, c]) => `${k} ${c.levels}`).join(', ')})${total === 0 ? ': nothing declares levels yet, so the skipped gates stay skipped' : ': panels have started to declare levels, the skipped gates are coming due'}`);
  } catch (e) {
    info('surfaces', `could not probe: ${String(e.message).split('\n')[0]}`);
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ run
const GATES = [
  ['G1', gateG1],
  ['G7', gateG7],
  ['G10', gateG10],
  ['G11', gateG11],
  ['G12', gateG12],
  ['G15', gateG15],
  ['G20', gateG20],
];
const SKIPPED = [gateG2_ceilings, gateG3_firstCardJourney, gateG4_allUnchanged, gateG6_cardUnchangedWithHiddenValues, gateG8_orderPreserved, gateG9_hiddenButChanged, gateG10_panelStability, gateG11_panelFocusRepair, gateG12_chipLooks, gateG13_independence, gateG14_menusComplete, gateG17_hiddenValuesReachTheResult, gateG18_stateEscapes, gateG19_footnote];

const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
try {
  for (const [id, run] of GATES) {
    if (ONLY && !ONLY.includes(id)) continue;
    console.log(`${id}`);
    const t0 = Date.now();
    try {
      await run(browser);
    } catch (e) {
      fail(id, 'the gate crashed', e.stack || e);
    }
    console.log(`  (${id} took ${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  console.log('Gates that wait for the panels to declare levels');
  for (const f of SKIPPED) if (!ONLY || ONLY.includes(f.name.match(/^gate(G\d+)/)[1])) f();
  if (!ONLY) await probeSurfaces(browser);
} catch (e) {
  fail('run', 'the run crashed', e.stack || e);
} finally {
  await browser.close().catch(() => {});
}
console.log(`\n${failures ? `${failures} FAILURE(S)` : 'all level checks passed'}: ${passes} passed, ${failures} failed, ${skips} skipped. Screenshots: ${SHOTS}`);
process.exit(failures ? 1 : 0);
