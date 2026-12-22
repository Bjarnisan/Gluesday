#!/usr/bin/env node
/**
 * End-to-end checks of the Simple / All settings option in the real app (headless Edge).
 * Design: docs/SIMPLE_INTERFACE.md (section 12 "Tests and gates", amendments A6, A7, A8, A15).
 *
 *   node tests/ui/level.mjs [--headed] [--only G1,G7,G9] [--shots <dir>] [--base http://localhost:5173] [--browser <msedge|chrome|path>]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (it uses the dev hooks window.__store,
 * window.__engine and window.__projectIO). Every check prints PASS or FAIL; the exit code is 1 on any FAIL.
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
 *   G2  the live panels keep their row budgets for every kind of piece, at most one chip per section, no caret on a section
 *       that holds nothing but its chip.
 *   G4  with All settings on there is no chip and no footnote, and every control of every panel belongs to a declared Setting,
 *       to a section header or to the list and tab chrome.
 *   G6  a toggle never changes the card while hidden settings (a `more` one, an `all` one, a whole hidden section) hold
 *       changed values, with Render view on and off.
 *   G8  the order at Simple is the order at All settings minus what is hidden.
 *   G9  hidden but changed: the chip counts it, a changed `all` setting joins it, the reset hint names it, a changed hidden
 *       section is marked in the footnote and its name opens it; nothing pops up; Reset clears the count.
 *   G10b, G11b, G12b  the panel parts of G10, G11 and G12: first control on screen and scroll kept, focus repair and sizes,
 *       the chip's look and contrast per theme.
 *   G13 the Simple set does not depend on the skill, and style, theme and Render view never change the level.
 *   G14 every menu command and every context-menu row is there at both levels.
 *   G17 values set at All settings reach the Generate request and the exported file after switching to Simple (the AI helper
 *       is played by this script: no GPU, nothing leaves the machine).
 *   G18 a locked row shows its lock, a hidden tool of the cutting mat in use shows its button, the Warmth note's link opens the chip.
 *   G19 the footnote's words, its links and its button.
 *   G20 Height at Simple follows the style, never the skill.
 *
 * Not here: G3 is tests/ui/firstcard.mjs, G5 is levelCoverage.test.tsx (with the ceilings of the dialogs), G16 is about briefs.
 * --browser runs another Chromium than Microsoft Edge (a path or a channel name), for machines without Edge.
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { mkdirSync, readFileSync } from 'node:fs';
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
  console.log('  FAIL watchdog: the run took longer than 40 minutes');
  process.exit(1);
}, 40 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ reporting
let failures = 0;
let passes = 0;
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
    const order = await page.evaluate(() => [...document.querySelectorAll('.rp-body section.pp-section')].map((s) => [...s.classList].find((c) => /^pp-(paper|cut|transform|glue|height)$/.test(c))).filter(Boolean));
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

// ------------------------------------------------------------------------------------------------ the panels
const TABS = { layers: 'Layers', style: 'Style', scene: 'Render', assets: 'Assets', references: 'Refs' };
/** Opens a tab of the right panel. */
async function openTab(page, tab) {
  await page.locator('.rp-tabs').getByRole('tab', { name: TABS[tab] }).click();
  await frames(page, 4);
}
/** The demo card in a fresh page, its pieces by kind (a photo, a lettering, ...). */
async function openDemo(browser, size = {}, query = 'demo=1&ids=fixed') {
  const ctx = await newContext(browser, size);
  const page = await openApp(ctx, query, { demo: true });
  const ids = await page.evaluate(() => Object.fromEntries([...window.__store.getState().project.layers].reverse().map((l) => [l.kind, l.id])));
  return { ctx, page, ids };
}
const pick = async (page, ...ids) => {
  await page.evaluate((ids) => {
    window.__store.getState().setUi({ rightTab: 'layers' });
    window.__store.getState().select(ids);
  }, ids);
  await frames(page, 4);
};
/** Turns All settings on or off with the switch. */
async function goTo(page, want) {
  if ((await levelOf(page)) !== want) await page.locator(SWITCH).click();
  const ok = await waitLevel(page, want);
  await frames(page, 4);
  return ok;
}
/**
 * What the right panel shows, top to bottom: every Setting (its section, its declared level, the words of its first label),
 * every chip and every section header.
 */
const PANEL = () => {
  const root = document.querySelector('.rp-body');
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const words = (e) => {
    const c = e.querySelector('.pk-field-label, .pp-sub, label, [aria-label], button, textarea, input');
    return ((c?.getAttribute('aria-label') || c?.textContent || e.textContent || '').replace(/\s+/g, ' ').trim() || c?.tagName || '').slice(0, 40);
  };
  const settings = [...root.querySelectorAll('.lv-setting')].filter((e) => !e.parentElement.closest('.lv-setting') && [...e.querySelectorAll('*')].some(vis));
  const stops = [...root.querySelectorAll('button, input, select, textarea, a[href], [role="switch"], [role="slider"], [tabindex="0"]')].filter((e) => vis(e) && e.tabIndex >= 0);
  return {
    settings: settings.map((e) => ({ level: e.getAttribute('data-level'), scope: e.getAttribute('data-level-scope'), changed: e.getAttribute('data-changed') === 'true', name: words(e) })),
    chips: [...root.querySelectorAll('[data-level-chip]')].filter(vis).map((e) => ({ scope: e.getAttribute('data-level-chip'), text: e.textContent.replace(/\s+/g, ' ').trim(), name: e.getAttribute('aria-label'), open: e.getAttribute('aria-expanded') === 'true', h: e.getBoundingClientRect().height })),
    sections: [...root.querySelectorAll('section.pp-section')].filter(vis).map((e) => ({ cls: [...e.classList].filter((c) => !/^(pp-section|pk-panel|is-|pk-)/.test(c)).join(' '), title: (e.querySelector('h1, h2, h3, .pk-panel-title')?.textContent ?? '').replace('▾', '').trim(), caret: !!e.querySelector('.pp-caret'), folded: e.classList.contains('is-collapsed'), settings: e.querySelectorAll('.lv-setting').length })),
    footnote: root.querySelector('.lv-footnote-text')?.textContent ?? null,
    // Tab stops that are in no Setting, no chip or footnote, no section header or its reset, no list row: they have no level
    loose: stops.filter((e) => !e.closest('.lv-setting, [data-level-chrome], .lp, .lp-tree, .lp-row, .pp-section-head, .pk-panel-head, .rp-split, .rp-layers')).map((e) => (e.getAttribute('aria-label') || e.textContent || e.className).trim().slice(0, 40)),
  };
};
const look = (page) => page.evaluate(PANEL);
/** Runs fn for every panel state a person meets: each kind of piece on the Layers tab, then the other tabs. */
const STATES = [
  ['props:image', 'Photo piece', (p, ids) => pick(p, ids.image)],
  ['props:text', 'Lettering', (p, ids) => pick(p, ids.text)],
  ['props:shape', 'Paper shape', (p, ids) => pick(p, ids.shape)],
  ['props:tape', 'Tape', (p, ids) => pick(p, ids.tape)],
  ['props:glue', 'Glue smear', (p, ids) => pick(p, ids.glue)],
  ['props:multi', 'Several pieces', (p, ids) => pick(p, ids.image, ids.text)],
  ['style', 'Style tab', (p) => openTab(p, 'style')],
  ['render', 'Render tab', (p) => openTab(p, 'scene')],
  ['assets', 'Assets tab', (p) => openTab(p, 'assets')],
  ['refs', 'Refs tab', (p) => openTab(p, 'references')],
];
/** The row ceilings of level/budgets.ts (levelCoverage.test.tsx is the gate on that list; this is the same number live). */
const CEILING = { 'props:image': 12, 'props:text': 14, 'props:shape': 8, 'props:tape': 6, 'props:glue': 4, 'props:multi': 10, style: 7, render: 12, assets: 7, refs: 4 };
/** Settings of the shown panel without the Layers list above it. */
const propsOnly = (p) => p.settings.filter((s) => s.scope !== 'layers:tree');

async function gateG2(browser) {
  const G = 'G2';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    for (const [id, name, go] of STATES) {
      await go(page, ids);
      const p = await look(page);
      const rows = propsOnly(p);
      check(G, `${name}: ${rows.length} settings at Simple (ceiling ${CEILING[id]})`, rows.length <= CEILING[id], rows.map((r) => r.name).join(' | '));
      const scopes = p.chips.map((c) => c.scope);
      check(G, `${name}: at most one chip per section (${scopes.join(', ') || 'none'})`, new Set(scopes).size === scopes.length, scopes.join(', '));
      const bare = p.sections.filter((s) => s.settings === 0 && s.caret && !s.folded);
      check(G, `${name}: no fold arrow on a section with only its chip`, bare.length === 0, JSON.stringify(bare));
    }
    check(G, 'no page errors', page.__errors.length === 0, page.__errors.join('\n'));
  } finally {
    await ctx.close();
  }
}

async function gateG4(browser) {
  const G = 'G4';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    check(G, 'the switch went to All settings', await goTo(page, 'all'));
    for (const [, name, go] of STATES) {
      await go(page, ids);
      const p = await look(page);
      check(G, `${name}: All settings has no chip and no footnote (${propsOnly(p).length} settings)`, p.chips.length === 0 && p.footnote === null, JSON.stringify({ chips: p.chips, footnote: p.footnote }));
      check(G, `${name}: every Setting says its level`, p.settings.every((s) => /^(simple|more|all)$/.test(s.level)), JSON.stringify(p.settings.filter((s) => !/^(simple|more|all)$/.test(s.level))));
      // (More… of the Camera section is the fold of the camera controls, which another part of the program owns)
      const loose = p.loose.filter((x) => !/^▾?\s*More…$/.test(x));
      check(G, `${name}: no control without a level`, loose.length === 0, loose.join(' | '));
    }
  } finally {
    await ctx.close();
  }
}

/** Changes that Simple hides on a photo piece: Wrinkles (`more`) and the Height section (`all` on a flat style). */
const HIDE_CHANGES = (id) =>
  window.__store.getState().updateProject((d) => {
    const l = d.layers.find((x) => x.id === id);
    l.look = { ...l.look, paper: { ...(l.look?.paper ?? {}), wrinkle: 0.9 } };
    l.elevationMm = 6;
  });
/** Edge shadow in Render, Paper: a setting of the All settings view only, moved with the keyboard. */
async function changeEdgeShadow(page) {
  const was = await levelOf(page);
  await goTo(page, 'all');
  await openTab(page, 'scene');
  await page.locator('.rp-body').getByRole('slider', { name: /^Edge shadow/ }).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await goTo(page, was);
}

async function gateG6(browser) {
  const G = 'G6';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    await pick(page, ids.image);
    await page.evaluate(HIDE_CHANGES, ids.image);
    await changeEdgeShadow(page);
    await pick(page, ids.image);
    for (const on of [true, false]) {
      await page.evaluate((v) => window.__store.getState().setUi({ renderPreview: v }), on);
      await page.evaluate(IDLE, { quietMs: 500, timeout: 120000 }).catch(() => false);
      const same = (await page.evaluate(() => window.__store.getState().ui.renderPreview)) === on;
      await page.evaluate(GRAB, 'n0');
      await sleep(300);
      await page.evaluate(GRAB, 'n1');
      const noise = await page.evaluate(PXDIFF, ['n0', 'n1']);
      for (const want of ['all', 'simple']) {
        await goTo(page, want);
        await page.evaluate(IDLE, { quietMs: 500, timeout: 120000 }).catch(() => false);
        await page.evaluate(GRAB, 'after');
        const d = await page.evaluate(PXDIFF, ['n1', 'after']);
        check(G, `Render view ${on ? 'on' : 'off'}, to ${want === 'all' ? 'All settings' : 'Simple'}: the card's pixels stay the same (mean difference ${d ? d.mean.toFixed(3) : '?'})`, same && !!d && d.mean <= (noise?.mean ?? 0) + 0.01 && d.changed < 0.001, JSON.stringify({ same, d, noise }));
      }
    }
  } finally {
    await ctx.close();
  }
}

async function gateG8(browser) {
  const G = 'G8';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    const seen = {};
    for (const want of ['simple', 'all']) {
      await goTo(page, want);
      for (const [id, , go] of STATES) {
        await go(page, ids);
        const p = await look(page);
        (seen[id] ??= {})[want] = { sections: p.sections.map((s) => s.title.replace(/\s*\(changed\)$/, '')), rows: propsOnly(p).map((r) => `${r.scope ?? ''}/${r.name}`) };
      }
    }
    // a row of Simple may come later in All, never earlier than the row before it
    const isSub = (small, big) => {
      let i = 0;
      for (const x of big) if (x === small[i]) i++;
      return i === small.length;
    };
    for (const [id, name] of STATES) {
      const { simple, all } = seen[id];
      check(G, `${name}: sections in the same order (${simple.sections.join(', ') || 'none'})`, isSub(simple.sections, all.sections), JSON.stringify({ simple: simple.sections, all: all.sections }));
      check(G, `${name}: settings in the same order (${simple.rows.length} of ${all.rows.length})`, isSub(simple.rows, all.rows), JSON.stringify({ simple: simple.rows, all: all.rows }));
    }
  } finally {
    await ctx.close();
  }
}

async function gateG9(browser) {
  const G = 'G9';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.styleId = 'cutglue')));
    await pick(page, ids.image);
    const chip = async (scope) => (await look(page)).chips.find((c) => c.scope === scope);
    const resetHint = () => page.evaluate(() => document.querySelector('.rp-body .pp-paper button[title*="style"]')?.title ?? '');
    const before = await chip('paper');
    check(G, `Paper's chip before a change: "${before?.text}"`, !!before && !/changed/.test(before.name), JSON.stringify(before));
    const popups = () => page.evaluate(() => document.querySelectorAll('.pk-dialog, .pk-toast').length);
    const quiet = await popups();
    await page.evaluate(HIDE_CHANGES, ids.image);
    await frames(page, 4);
    const after = await chip('paper');
    check(G, `one hidden change is counted: "${after?.text}"`, /^\d+ more settings, 1 changed/.test(after?.text ?? '') && /1 of them changed from the style/.test(after?.name ?? ''), JSON.stringify(after));
    const hint = await resetHint();
    check(G, 'the reset hint names what Simple hides', /This also resets 1 changed setting that Simple does not show\./.test(hint), hint);
    let p = await look(page);
    check(G, `the hidden, changed Height section is marked in the footnote ("${p.footnote}")`, /Height \(changed\)/.test(p.footnote ?? ''), p.footnote);
    check(G, 'nothing popped up about it', (await popups()) === quiet);
    // the chip opens the changed row in place
    await page.locator('[data-level-chip="paper"]').click();
    await frames(page, 4);
    p = await look(page);
    const row = p.settings.find((s) => /Wrinkles/.test(s.name));
    check(G, 'a click on the chip shows the changed setting', !!row && row.changed, JSON.stringify(p.settings.map((s) => s.name)));
    await page.locator('[data-level-chip="paper"]').click();
    // the footnote's link opens the hidden section in place, still at Simple
    await page.locator('.lv-footnote [data-level-open="height"]').click();
    await frames(page, 6);
    const opened = await page.evaluate(() => ({ slider: !!document.querySelector('.rp-body .pp-height input[type=range]'), focusIn: !!document.activeElement?.closest?.('.pp-height') }));
    check(G, 'a click on "Height" in the footnote opens the section there and moves the focus into it', opened.slider && opened.focusIn && (await levelOf(page)) === 'simple', JSON.stringify(opened));
    await page.locator('.rp-body .pp-height').getByRole('button', { name: 'Hide Height' }).click();
    await frames(page, 6);
    const hidden = await page.evaluate(() => ({ section: !!document.querySelector('.rp-body .pp-height'), back: document.activeElement?.getAttribute('data-level-open') }));
    check(G, '"Hide Height" puts it away and the focus goes back to its name', !hidden.section && hidden.back === 'height', JSON.stringify(hidden));
    // reset clears the count
    await page.locator('.rp-body .pp-paper').getByRole('button', { name: /Reset/ }).first().click();
    await frames(page, 4);
    const cleared = await chip('paper');
    check(G, `Reset clears the count: "${cleared?.text}"`, !!cleared && !/changed/.test(cleared.name), JSON.stringify(cleared));
    // an `all` setting that was changed is found from Simple too: Render, Paper, Edge shadow
    await changeEdgeShadow(page);
    p = await look(page);
    const via = p.chips.find((c) => c.scope === 'scene-paper');
    const inNote = /Paper \(changed\)/.test(p.footnote ?? '');
    const asRow = p.settings.some((s) => /Edge shadow/.test(s.name) && s.changed);
    check(G, `Render: the changed Edge shadow (an All setting) is noted at Simple (${asRow ? 'shown as a row' : via ? `chip "${via.text}"` : p.footnote})`, asRow || /changed|differs/.test(via?.name ?? '') || inNote, JSON.stringify({ chips: p.chips, footnote: p.footnote }));
  } finally {
    await ctx.close();
  }
}

async function gateG10b(browser) {
  const G = 'G10b';
  const { ctx, page, ids } = await openDemo(browser, { width: 1024, height: 700 });
  try {
    const firstSeen = () =>
      page.evaluate(() => {
        const root = document.querySelector('.rp-body');
        const pane = [document.querySelector('.rp-props')].find((e) => e?.getBoundingClientRect().height > 0) ?? root;
        const e = [...pane.querySelectorAll('.lv-setting :is(button, input, select, textarea)')].find((x) => x.getBoundingClientRect().height > 0);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        const box = pane.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), limit: Math.round(Math.min(box.bottom, window.innerHeight)) };
      });
    for (const [id, name, go] of STATES) {
      if (id === 'refs' || id === 'assets') continue;
      await go(page, ids);
      const f = await firstSeen();
      check(G, `${name} at 1024x700: the first control is on screen without scrolling`, !!f && f.top < f.limit - 20, JSON.stringify(f));
    }
    // the scroll position and the time of a toggle, in the longest panel
    await openTab(page, 'scene');
    const at = () =>
      page.evaluate(() => {
        const body = [...document.querySelectorAll('.rp-body, .rp-body *')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 40);
        const base = body.getBoundingClientRect().top;
        const s = [...body.querySelectorAll('section.pp-section')].find((e) => e.getBoundingClientRect().bottom > base + 1);
        return { title: s?.querySelector('h1, h2, h3, .pk-panel-title')?.textContent?.trim(), top: s ? s.getBoundingClientRect().top - base : null };
      });
    await page.evaluate(() => {
      const body = [...document.querySelectorAll('.rp-body, .rp-body *')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 40);
      body.scrollTop = 160;
    });
    await frames(page, 3);
    const a = await at();
    await page.keyboard.press('m');
    await waitLevel(page, 'all');
    await frames(page, 3);
    const b = await at();
    check(G, `to All settings: the section at the top stays where it was ("${a.title}", moved ${Math.abs(a.top - b.top).toFixed(1)} px)`, a.title === b.title && Math.abs(a.top - b.top) <= 2, JSON.stringify({ a, b }));
    const ms = await page.evaluate(
      (sel) =>
        new Promise((res) => {
          const t = performance.now();
          document.querySelector(sel).click();
          requestAnimationFrame(() => setTimeout(() => res(performance.now() - t), 0));
        }),
      SWITCH,
    );
    if (ms > 100) warn(G, `a toggle took ${Math.round(ms)} ms to the next frame (the aim is 100 ms on a real graphics card)`);
    else pass(G, `a toggle takes ${Math.round(ms)} ms to the next frame (aim 100 ms)`);
  } finally {
    await ctx.close();
  }
}

async function gateG11b(browser) {
  const G = 'G11b';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    await pick(page, ids.image);
    const p = await look(page);
    check(G, `every chip is at least 44 px high (${p.chips.map((c) => Math.round(c.h)).join(', ')})`, p.chips.length > 0 && p.chips.every((c) => c.h >= 43.5), JSON.stringify(p.chips));
    check(G, "a chip's spoken name holds its visible count", p.chips.every((c) => c.name.toLowerCase().includes(/^\d+ more \w+/.exec(c.text)?.[0] ?? '?')), JSON.stringify(p.chips.map((c) => [c.text, c.name])));
    const btn = await page.locator('.lv-footnote').getByRole('button', { name: 'Show all settings' }).boundingBox();
    check(G, `"Show all settings" is at least 44 px high (${btn ? Math.round(btn.height) : '?'})`, !!btn && btn.height >= 43.5);
    // the focused setting disappears: focus goes to its section's chip
    await goTo(page, 'all');
    await page.locator('.rp-body .pp-paper').getByRole('slider', { name: /^Wrinkles/ }).focus();
    await page.keyboard.press('m');
    await waitLevel(page, 'simple');
    await frames(page, 3);
    let where = await page.evaluate(() => document.activeElement?.getAttribute('data-level-chip') ?? document.activeElement?.className ?? null);
    check(G, `Wrinkles had the focus when it was hidden: the focus is on Paper's chip`, where === 'paper', String(where));
    // the chip opens with the keyboard and keeps the focus
    await page.keyboard.press('Enter');
    await frames(page, 3);
    const open = await page.evaluate(() => ({ chip: document.activeElement?.getAttribute('data-level-chip'), open: document.activeElement?.getAttribute('aria-expanded') }));
    check(G, 'Enter opens the chip and the focus stays on it', open.chip === 'paper' && open.open === 'true', JSON.stringify(open));
    // from the chip to All: the focus goes into what the chip was hiding
    await page.keyboard.press('Enter');
    await page.keyboard.press('m');
    await waitLevel(page, 'all');
    await frames(page, 3);
    where = await page.evaluate(() => !!document.activeElement?.closest('.pp-paper .lv-setting'));
    check(G, 'All settings while the chip had the focus: the focus is on a setting of Paper', where === true);
    // the footnote button disappears with its footnote
    await goTo(page, 'simple');
    await page.locator('.lv-footnote').getByRole('button', { name: 'Show all settings' }).click();
    await waitLevel(page, 'all');
    await frames(page, 3);
    check(G, '"Show all settings" shows them and never drops the focus on the page body', !(await activeInfo(page)).isBody && (await levelOf(page)) === 'all');
  } finally {
    await ctx.close();
  }
}

async function gateG12b(browser) {
  const G = 'G12b';
  mkdirSync(SHOTS, { recursive: true });
  const { ctx, page, ids } = await openDemo(browser, { dpr: 2 });
  try {
    await pick(page, ids.image);
    for (const theme of THEMES) {
      await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
      await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
      await page.waitForFunction(() => document.documentElement.dataset.textures === 'ready', null, { timeout: 20000 }).catch(() => {});
      await page.mouse.move(700, 450);
      const chip = page.locator('[data-level-chip="paper"]');
      await chip.scrollIntoViewIfNeeded();
      await sleep(400);
      await chip.screenshot({ path: join(SHOTS, `chip-${theme}.png`) });
      const low = [];
      const ratios = [];
      for (const sel of ['.lv-more-main', '.lv-more-sub']) {
        const el = chip.locator(sel);
        if (!(await el.count())) continue;
        const ink = await page.evaluate(RGB_OF, await el.evaluate((e) => getComputedStyle(e).color));
        const h = await page.addStyleTag({ content: `[data-level-chip] ${sel}{color:transparent !important}` });
        await sleep(60);
        const box = await el.boundingBox();
        const png = await page.screenshot({ clip: box });
        await h.evaluate((e) => e.remove());
        const c = await page.evaluate(CONTRAST, { b64: png.toString('base64'), ink });
        ratios.push(c.p5.toFixed(1));
        if (c.p5 < 4.5) low.push(`${sel} ${c.p5.toFixed(2)}:1`);
      }
      check(G, `${theme}: the chip's words are at least 4.5:1 (${ratios.join(', ')})`, ratios.length > 0 && low.length === 0, low.join(', '));
    }
  } finally {
    await ctx.close();
  }
}

async function gateG13(browser) {
  const G = 'G13';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    const sets = [];
    for (const skill of [0.05, 0.3, 0.5, 0.75, 0.97]) {
      await page.evaluate((s) => window.__store.getState().updateProject((d) => void d.layers.forEach((l) => (l.look = { ...l.look, cut: { ...(l.look?.cut ?? {}), skill: s } }))), skill);
      await pick(page, ids.image);
      sets.push(propsOnly(await look(page)).map((s) => `${s.scope}/${s.name}`).join('|'));
    }
    check(G, 'the settings of a photo piece at Simple are the same for five skills, from beginner to expert', new Set(sets).size === 1, [...new Set(sets)].join('\n'));
    for (const [what, fn] of [
      ['another style', () => window.__store.getState().updateProject((d) => void (d.styleId = 'diorama'))],
      ['another app look', () => window.__store.getState().setUi({ theme: 'midnight' })],
      ['Render view off', () => window.__store.getState().setUi({ renderPreview: false })],
    ]) {
      await page.evaluate(fn);
      await frames(page, 4);
      check(G, `${what}: still Simple`, (await levelOf(page)) === 'simple');
    }
    const ui = () => page.evaluate(() => JSON.stringify([window.__store.getState().ui.theme, window.__store.getState().ui.renderPreview, window.__store.getState().project.styleId]));
    const a = await ui();
    await goTo(page, 'all');
    check(G, 'All settings changes neither the app look, Render view nor the style', (await ui()) === a, `${a} -> ${await ui()}`);
  } finally {
    await ctx.close();
  }
}

async function gateG14(browser) {
  const G = 'G14';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    // (while the renderer warms up its note lies over the card and takes the right-click)
    await page.locator('.vp-warm').waitFor({ state: 'detached', timeout: 180000 });
    const rowsOf = () => page.evaluate(() => [...document.querySelectorAll('[role="menu"]:not([data-state="closing"]) :is([role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"])')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    const all = {};
    for (const want of ['simple', 'all']) {
      await goTo(page, want);
      const got = {};
      for (const m of ['File', 'Edit', 'Style', 'AI', 'View', 'Help']) {
        await page.locator('.pk-topmenu', { hasText: m }).first().click();
        await page.locator('[role="menu"]').first().waitFor();
        await sleep(250);
        got[m] = await rowsOf();
        await page.keyboard.press('Escape');
        await sleep(300);
      }
      await pick(page, ids.text);
      const at = await page.evaluate((id) => {
        const s = window.__store.getState();
        const r = document.querySelector('.viewport').getBoundingClientRect();
        const t = s.project.layers.find((l) => l.id === id).transform;
        return { x: r.left + s.ui.panX + t.x * s.ui.zoom, y: r.top + s.ui.panY + t.y * s.ui.zoom };
      }, ids.text);
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.locator('[role="menu"]').first().waitFor();
      await sleep(400);
      got['right-click'] = await rowsOf();
      await page.keyboard.press('Escape');
      await sleep(300);
      all[want] = got;
    }
    for (const m of Object.keys(all.simple)) check(G, `${m} menu: the same ${all.simple[m].length} rows at both levels`, all.simple[m].length > 0 && JSON.stringify(all.simple[m]) === JSON.stringify(all.all[m]), JSON.stringify({ simple: all.simple[m], all: all.all[m] }));
  } finally {
    await ctx.close();
  }
}

/** An AI helper made of answers: it says it is there and keeps what it is asked. */
async function playAiHelper(ctx, asked) {
  const model = (name) => ({ available: true, loaded: true, name });
  await ctx.route(/\/api\/health(\/|\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, device: 'test', gpu: null, warmup: { done: true }, models: { segment: { ...model('test'), text: true }, matting: model('test'), generate: model('test') } }) }));
  await ctx.route(/\/api\/generate(\/|\?|$)/, (r) => {
    asked.push(r.request().postDataJSON());
    return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'played by the level e2e' }) });
  });
}

async function gateG17(browser) {
  const G = 'G17';
  const ctx = await newContext(browser);
  const asked = [];
  await playAiHelper(ctx, asked);
  try {
    const page = await openApp(ctx, 'demo=1&ids=fixed', { demo: true });
    // --- Make a picture: values set at All settings, sent from Simple
    await goTo(page, 'all');
    const menu = async (m, item) => {
      await page.locator('.pk-topmenu', { hasText: m }).first().click();
      await page.getByRole('menuitem', { name: item }).first().click();
    };
    await menu('AI', /^Make a picture/);
    const gen = page.locator('.pk-dialog').last();
    await gen.getByRole('textbox').first().fill('a red ball');
    const make = gen.getByRole('button', { name: /^Make / });
    await page.waitForFunction(() => [...document.querySelectorAll('.pk-dialog button')].some((b) => /^Make /.test(b.textContent.trim()) && !b.disabled), null, { timeout: 30000 });
    await gen.getByText('Wide', { exact: true }).click();
    await gen.getByRole('textbox', { name: 'Things to avoid' }).fill('snow');
    const many = gen.getByRole('slider', { name: /How many/ });
    await many.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    // (the switch and the M key are out of reach under a dialog: close it, switch, open it again; the dialog keeps its values)
    await page.keyboard.press('Escape');
    await gen.waitFor({ state: 'detached' });
    await goTo(page, 'simple');
    await menu('AI', /^Make a picture/);
    await gen.getByRole('textbox').first().fill('a red ball');
    const n = await page.evaluate(() => {
      const root = document.querySelector('.pk-dialog');
      const vis = (e) => e.getBoundingClientRect().height > 0;
      return [...root.querySelectorAll('.lv-setting')].filter((e) => !e.parentElement.closest('.lv-setting') && [...e.querySelectorAll('*')].some(vis)).length + [...root.querySelectorAll('button, input, select, textarea')].filter((e) => !e.closest('.lv-setting') && e.tabIndex >= 0 && vis(e)).length;
    });
    check(G, `Make a picture with the AI helper there: ${n} controls at Simple (ceiling 9)`, n <= 9);
    const recap = (await gen.locator('.lv-recap').allTextContents()).join(' ');
    check(G, `the line under its chip tells the hidden values ("${recap}")`, /wide/i.test(recap) && /snow|avoid/i.test(recap), recap);
    await make.click();
    for (let i = 0; i < 40 && !asked.length; i++) await sleep(250);
    const q = asked[0] ?? {};
    check(G, `the request from Simple carries them (${q.width}x${q.height}, avoid "${q.negative ?? q.negative_prompt ?? ''}", count ${q.count ?? q.num_images ?? q.n})`, q.width > q.height && JSON.stringify(q).includes('snow') && JSON.stringify(q).includes('red ball') && (q.count ?? q.num_images ?? q.n) === 4, JSON.stringify(q).slice(0, 600));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await sleep(500);
    // --- Export at Simple: open the chip, choose the big picture, close the chip again: the choice still counts
    const exp = page.locator('.pk-dialog[aria-label="Save or send"]');
    await page.locator('.pk-quick').getByRole('button', { name: /^Save or send/ }).click();
    await exp.waitFor();
    await sleep(600);
    await exp.getByRole('button', { name: /^Just the picture/ }).click();
    await sleep(600);
    const chip = exp.locator('[data-level-chip]');
    await chip.click();
    await exp.locator('.pk-chip, [role="radio"]').filter({ hasText: 'Extra sharp' }).first().click();
    await chip.click();
    check(G, 'Export: the size is hidden again behind the chip', (await exp.locator('.pk-chip, [role="radio"]').filter({ hasText: 'Extra sharp' }).count()) === 0);
    const line = (await exp.locator('.lv-recap').textContent()) ?? '';
    const px = /(\d+) × (\d+) px/.exec(line)?.slice(1).map(Number) ?? null;
    check(G, `Export: the line under the chip tells the chosen size ("${line}")`, px?.[0] === 3000, line);
    const dl = page.waitForEvent('download', { timeout: 400000 });
    await exp.getByRole('button', { name: /^Export (PNG|JPEG)/ }).click();
    const file = readFileSync(await (await dl).path());
    const got = file[0] === 0x89 ? [file.readUInt32BE(16), file.readUInt32BE(20)] : null;
    check(G, `the exported file has the chosen size (${got?.join('x')})`, !!px && !!got && got[0] === px[0] && got[1] === px[1], JSON.stringify({ px, got }));
  } finally {
    await ctx.close();
  }
}

async function gateG18(browser) {
  const G = 'G18';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    await pick(page, ids.text);
    const lock = (id) => page.evaluate((id) => !!document.querySelector(`.lp-row[data-node-id="${id}"] button[aria-label*="ock" i]`), id);
    check(G, 'an unlocked row has no lock button at Simple', !(await lock(ids.text)));
    await page.evaluate((id) => window.__store.getState().updateProject((d) => void (d.layers.find((l) => l.id === id).locked = true)), ids.text);
    await frames(page, 4);
    check(G, 'a locked row shows its lock at Simple, so it can be opened', await lock(ids.text));
    // --- Render: Warmth is decided by the device: the note's link opens the hidden cause
    await openTab(page, 'scene');
    await goTo(page, 'all');
    const device = page.locator('#sc-wb').locator('.pk-chip, [role="radio"], button').filter({ hasText: 'Device' }).first();
    const canDevice = await device.isEnabled().catch(() => false);
    if (canDevice) await device.click();
    else info(G, 'White balance "Device" is not on offer with this look, so the Warmth note has nothing to say');
    await goTo(page, 'simple');
    const link = page.locator('[data-level-peek-link="scene-mood"]');
    if (await link.count()) {
      await link.first().click();
      await frames(page, 4);
      check(G, "the Warmth note's link opens White balance", await page.locator('#sc-wb').isVisible());
    } else {
      const shown = await page.locator('#sc-wb').isVisible().catch(() => false);
      check(G, 'White balance is on screen by itself (the only extra setting of Mood is shown as a row), so no link is needed', shown);
    }
    // --- the cutting mat: a hidden tool in use shows its button
    await page.evaluate(() => window.__store.getState().select([]));
    await page.locator('.pk-topmenu', { hasText: 'Edit' }).first().waitFor();
    await pick(page, ids.image);
    await page.locator('.rp-props').locator('button[title*="on the cutting mat"]').first().click();
    const mat = page.locator('.pk-dialog.cm-dialog');
    await mat.locator('.cm-tools').waitFor();
    await sleep(800);
    const wand = mat.locator('.cm-tools').getByRole('button', { name: /^Magic wand/ });
    check(G, 'the magic wand is not in the tool strip at Simple', (await wand.count()) === 0);
    await page.keyboard.press('w');
    await sleep(300);
    check(G, 'its key W picks it, and then its button is there', (await wand.count()) === 1);
  } finally {
    await ctx.close();
  }
}

async function gateG19(browser) {
  const G = 'G19';
  const { ctx, page, ids } = await openDemo(browser);
  try {
    await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.styleId = 'cutglue')));
    const FORM = /^(A few more settings are only in All settings\.|Not shown here: [^.]+?(, and a few more settings)?\.)$/;
    for (const [, name, go] of STATES) {
      await go(page, ids);
      const p = await look(page);
      if (p.footnote === null) {
        await goTo(page, 'all');
        const more = await look(page);
        await goTo(page, 'simple');
        const same = propsOnly(more).length === propsOnly(p).length + p.chips.length * 0;
        const byChip = p.chips.reduce((n, c) => n + Number(/^(\d+)/.exec(c.text)?.[1] ?? 0), 0);
        check(G, `${name}: no footnote, and every hidden setting is behind a chip (${propsOnly(p).length} + ${byChip} of ${propsOnly(more).length})`, same || propsOnly(p).length + byChip === propsOnly(more).length);
      } else check(G, `${name}: "${p.footnote}"`, FORM.test(p.footnote), p.footnote);
    }
    await pick(page, ids.image);
    const names = await page.locator('.lv-footnote [data-level-open]').allTextContents();
    check(G, `the names in the footnote are buttons (${names.join(', ')})`, names.length > 0);
    await page.locator('.lv-footnote').getByRole('button', { name: 'Show all settings' }).click();
    check(G, '"Show all settings" turns the switch on', await waitLevel(page, 'all'));
    await frames(page, 3);
    check(G, 'and the footnote is gone', (await page.locator('.rp-body .lv-footnote').count()) === 0);
  } finally {
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------ run
const GATES = [
  ['G1', gateG1],
  ['G2', gateG2],
  ['G4', gateG4],
  ['G6', gateG6],
  ['G7', gateG7],
  ['G8', gateG8],
  ['G9', gateG9],
  ['G10', gateG10],
  ['G10b', gateG10b],
  ['G11', gateG11],
  ['G11b', gateG11b],
  ['G12', gateG12],
  ['G12b', gateG12b],
  ['G13', gateG13],
  ['G14', gateG14],
  ['G15', gateG15],
  ['G17', gateG17],
  ['G18', gateG18],
  ['G19', gateG19],
  ['G20', gateG20],
];

// Microsoft Edge by default; --browser takes a channel name or the path of another Chromium
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const byPath = /[\\/]/.test(BROWSER);
const angle = process.platform === 'win32' ? 'd3d11' : 'swiftshader';
const browser = await chromium.launch({ ...(byPath ? { executablePath: BROWSER } : { channel: BROWSER }), headless: !HEADED, args: ['--ignore-gpu-blocklist', `--use-angle=${angle}`, '--enable-unsafe-swiftshader'] });
try {
  for (const [id, run] of GATES) {
    if (ONLY && !ONLY.includes(id.toUpperCase())) continue;
    console.log(`${id}`);
    const t0 = Date.now();
    try {
      await run(browser);
    } catch (e) {
      fail(id, 'the gate crashed', e.stack || e);
    }
    console.log(`  (${id} took ${Math.round((Date.now() - t0) / 1000)} s)`);
  }
} catch (e) {
  fail('run', 'the run crashed', e.stack || e);
} finally {
  await browser.close().catch(() => {});
}
console.log(`\n${failures ? `${failures} FAILURE(S)` : 'all level checks passed'}: ${passes} passed, ${failures} failed. Screenshots: ${SHOTS}`);
process.exit(failures ? 1 : 0);
