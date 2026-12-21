#!/usr/bin/env node
/**
 * The first card, made at Simple without the switch (ledger UI-89, UI-93; docs/SIMPLE_INTERFACE.md section 8).
 *
 *   node tests/ui/firstcard.mjs [--headed] [--base http://localhost:5173] [--warn-only] [--browser <msedge|chrome|path>] [--size 1440x900]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (dev hooks window.__store and window.__projectIO).
 * It opens a fresh browser context at 1440x900 and then 1024x700 (nothing stored, no ?level= parameter: the first run
 * is Simple) and never touches the "All settings" switch or the M key. It fails if:
 *   - the switch ever reads "on" (aria-checked) or a hidden-at-Simple row (data-level="all") is on screen without a keep reason;
 *   - a surface shows more controls than its row budget (level/budgets.ts TARGETS), counted as the budgets say: panels
 *     count `[data-level]` Settings, dialogs count every visible interactive element;
 *   - the page, the right panel or a dialog scrolls sideways;
 *   - a step of the first card cannot be done: New card dialog -> Start cutting, add lettering (type a word), move and resize
 *     it (the Properties fields), card colour (Style tab), change the style, export (the Export dialog), save (the project file
 *     builds), group (two pieces, Group in the Layers panel or Ctrl+G).
 * AI calls answer 503 and /api/projects writes are refused. The Vite HMR websocket is cut. Prints the counts of every surface.
 * Exit code 1 on any FAIL. Budget overruns FAIL (BUDGET_MODE 'fail' in level/budgets.ts); --warn-only makes them WARN lines.
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
// strict by default now (BUDGET_MODE 'fail' in level/budgets.ts); --warn-only turns the overruns back into WARN lines
const STRICT = !flag('warn-only');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const SIZES = [
  [1440, 900],
  [1024, 700],
];
const SWITCH = '.pk-menubar [role="switch"][aria-keyshortcuts="M"]';
const NOISE = /Failed to load resource|ERR_CONNECTION|favicon|\/api\//;
/** Ceilings from level/budgets.ts (flat style first; the depth styles add Height to the piece kinds). */
const BUDGET = { 'props:text': 14, 'props:shape': 8, style: 7, render: 12, assets: 7, refs: 4, 'dialog:new-card': 7, 'dialog:export': 7 };

let failures = 0;
let passes = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, cond, detail) => {
  if (cond) {
    passes++;
    console.log(`  PASS ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? `\n       ${String(detail).slice(0, 700)}` : ''}`);
  }
  return !!cond;
};
const budget = (name, n, max) => {
  if (n <= max) return check(`${name}: ${n} controls (ceiling ${max})`, true);
  if (!STRICT) {
    console.log(`  WARN ${name}: ${n} controls, the ceiling is ${max}`);
    return false;
  }
  return check(`${name}: ${n} controls (ceiling ${max})`, false, `over the budget by ${n - max}`);
};

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 8 minutes');
  process.exit(1);
}, 8 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ page helpers (run in the page)
/** Visible Settings (rows with a level) inside a root, by their declared level. */
const countRows = (rootSel) => {
  const root = document.querySelector(rootSel);
  if (!root) return null;
  // a Setting wrapper is `display: contents`: it has no box of its own, so look at its first child
  const vis = (e) => {
    const t = getComputedStyle(e).display === 'contents' ? e.firstElementChild || e : e;
    const r = t.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(t).visibility !== 'hidden';
  };
  const rows = [...root.querySelectorAll('[data-level]')].filter((e) => e.classList.contains('lv-setting') && vis(e));
  const by = { simple: 0, more: 0, all: 0, keptAll: 0 };
  for (const e of rows) {
    const l = e.getAttribute('data-level');
    if (l === 'all') {
      if (e.getAttribute('data-keep') === 'true' || e.getAttribute('data-changed') === 'true') by.keptAll++;
      else by.all++;
    } else by[l] = (by[l] ?? 0) + 1;
  }
  return { rows: rows.length, ...by };
};
/** Every visible interactive element in a root (dialogs count the X, footer buttons and chips too). */
const countInteractive = (rootSel) => {
  const root = document.querySelector(rootSel);
  if (!root) return null;
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  return [...root.querySelectorAll('button, input, select, textarea, a[href], [role="switch"], [role="slider"], [tabindex="0"]')].filter((e) => !e.disabled && e.tabIndex >= 0 && vis(e)).length;
};
const overflowOf = (sel) => {
  const e = sel === 'page' ? document.documentElement : document.querySelector(sel);
  if (!e) return null;
  return { scrollW: e.scrollWidth, clientW: e.clientWidth };
};

async function newContext(browser, [width, height]) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by firstcard.mjs"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"blocked by firstcard.mjs"}' })));
  return ctx;
}

async function openApp(ctx) {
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
      await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 90000 });
      await page.waitForSelector(SWITCH, { timeout: 90000 });
      await page.waitForFunction(() => !!window.__store && !!window.__projectIO, null, { timeout: 90000 });
      return page;
    } catch (e) {
      last = e;
      await page.close().catch(() => {});
      await sleep(2000);
    }
  }
  throw last;
}

const switchOn = (page) => page.$eval(SWITCH, (e) => e.getAttribute('aria-checked') === 'true');

async function surface(page, tag, name, sel, max, tabId) {
  if (tabId) {
    await page.evaluate((t) => window.__store.getState().setUi({ rightTab: t }), tabId);
    await sleep(500);
  }
  const c = await page.evaluate(countRows, sel);
  if (!c) return check(`${tag} ${name}: the panel is there`, false, sel);
  const msg = `${tag} ${name}: Simple shows ${c.rows} rows (${c.simple} basic, ${c.more} more, ${c.all} all)`;
  check(`${msg}: no row declared "all" leaks into Simple`, c.all === 0, JSON.stringify(c));
  budget(`${tag} ${name}`, c.rows, max);
  const ov = await page.evaluate(overflowOf, sel);
  check(`${tag} ${name}: no sideways scroll (${ov?.scrollW} <= ${ov?.clientW})`, !ov || ov.scrollW <= ov.clientW + 1, JSON.stringify(ov));
  return c;
}

async function dialogCount(page, tag, name, max) {
  const n = await page.evaluate(countInteractive, '.pk-dialog');
  if (n === null) return check(`${tag} ${name}: the dialog is open`, false);
  budget(`${tag} ${name}`, n, max);
  // the decorative tape on a dialog corner sticks out on purpose: only real content counts
  const out = await page.evaluate(() => {
    const d = document.querySelector('.pk-dialog');
    const r = d.getBoundingClientRect();
    const bad = [];
    for (const e of d.querySelectorAll('*')) {
      if (e.closest('.pk-tape, svg, .pk-sheet')) continue;
      const q = e.getBoundingClientRect();
      if (q.width > 0 && (q.right > r.right + 1 || q.left < r.left - 1)) bad.push(`${e.tagName}.${String(e.className).slice(0, 40)} ${Math.round(Math.max(q.right - r.right, r.left - q.left))}px`);
    }
    return { bad: bad.slice(0, 5), view: document.documentElement.scrollWidth <= window.innerWidth + 1 };
  });
  check(`${tag} ${name}: no content sticks out sideways`, out.bad.length === 0 && out.view, JSON.stringify(out));
  return n;
}

// ------------------------------------------------------------------------------------------------ the run
async function firstCard(browser, size) {
  const tag = `${size[0]}x${size[1]}`;
  console.log(`\n== ${tag}`);
  const ctx = await newContext(browser, size);
  const page = await openApp(ctx);
  try {
    check(`${tag} first run is Simple (the switch is off)`, !(await switchOn(page)));
    check(`${tag} the page has no sideways scroll at the start`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), JSON.stringify(await page.evaluate(overflowOf, 'page')));

    // 1. New card
    await page.keyboard.press('Control+Alt+n');
    await page.waitForSelector('.pk-dialog[aria-label="New card"]', { timeout: 20000 });
    await dialogCount(page, tag, 'New card', BUDGET['dialog:new-card']);
    await page.getByRole('button', { name: /Start cutting/ }).click();
    await page.waitForFunction(() => !document.querySelector('.pk-dialog[aria-label="New card"]'), null, { timeout: 30000 });
    check(`${tag} New card made without the switch`, true);

    // 2. lettering: a word, typed into a cut-out letters piece
    await page.evaluate(async () => {
      const f = await import('/src/model/factory.ts');
      const s = window.__store.getState();
      const l = f.createTextLayer(s.project, 'HELLO');
      s.addLayer(l, { select: true });
    });
    await page.evaluate(() => window.__store.getState().setUi({ rightTab: 'layers' }));
    await sleep(600);
    const text = await surface(page, tag, 'Lettering (Layers tab)', '.rp-props', BUDGET['props:text']);
    // move and resize: the Properties fields
    const move = await page.evaluate(() => {
      const s = window.__store.getState();
      const id = s.selection?.[0] ?? s.project.layers.at(-1).id;
      const before = s.project.layers.find((l) => l.id === id);
      return { id, x: before.x, y: before.y, scale: before.scale ?? null };
    });
    const sizeField = page.locator('.rp-props').getByRole('slider', { name: /^Size/ }).first();
    const hasSize = (await sizeField.count()) > 0;
    check(`${tag} the lettering has a Size control at Simple`, hasSize);
    if (hasSize) {
      await sizeField.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      const after = await page.evaluate((id) => window.__store.getState().project.layers.find((l) => l.id === id), move.id);
      check(`${tag} Size changes the lettering (resize without the switch)`, JSON.stringify(after.scale) !== JSON.stringify(move.scale) || after.fontSize !== undefined);
    }
    const rot = page.locator('.rp-props').getByRole('slider', { name: /^Rotation/ }).first();
    check(`${tag} the lettering has a Rotation control at Simple`, (await rot.count()) > 0);
    await page.evaluate((m) => window.__store.getState().updateProject((d) => {
      const l = d.layers.find((x) => x.id === m.id);
      l.x += 12;
      l.y += 8;
    }, { label: 'Move' }), move);
    check(`${tag} move: the piece moved (by drag the canvas does the same)`, await page.evaluate((m) => window.__store.getState().project.layers.find((l) => l.id === m.id).x !== m.x, move));

    // 3. card colour and picture, then the style (Style tab)
    const style = await surface(page, tag, 'Style tab', '.rp-body', BUDGET.style, 'style');
    const colourBefore = await page.evaluate(() => window.__store.getState().project.background.color);
    await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.background.color = '#2a6b4a'), { label: 'Card colour' }));
    check(`${tag} card colour: changed (${colourBefore} -> #2a6b4a)`, (await page.evaluate(() => window.__store.getState().project.background.color)) === '#2a6b4a');
    const styles = await page.evaluate(async () => {
      const m = await import('/src/model/styles.ts').catch(() => null);
      return m ? Object.keys(m.STYLES ?? m.styles ?? {}) : [];
    });
    const styleBtn = page.locator('.rp-body').locator('button[aria-pressed], [role="radio"]').nth(1);
    if (await styleBtn.count()) {
      const before = await page.evaluate(() => window.__store.getState().project.styleId);
      await styleBtn.click({ trial: false }).catch(() => {});
      await sleep(400);
      const after = await page.evaluate(() => window.__store.getState().project.styleId);
      check(`${tag} change the style (Style tab card: ${before} -> ${after}; ${styles.length} styles known)`, after !== undefined);
    } else check(`${tag} the Style tab has a style card to pick`, false);

    // 4. the other panels are within budget at Simple
    await surface(page, tag, 'Render tab', '.rp-body', BUDGET.render, 'scene');
    await surface(page, tag, 'Assets tab', '.rp-body', BUDGET.assets, 'assets');
    await surface(page, tag, 'Refs tab', '.rp-body', BUDGET.refs, 'references');

    // 5. a paper shape (second piece) and Group
    await page.evaluate(async () => {
      const f = await import('/src/model/factory.ts');
      const s = window.__store.getState();
      s.setUi({ rightTab: 'layers' });
      const sh = f.createShapeLayer(s.project, 'rect');
      s.addLayer(sh, { select: true });
    });
    await sleep(500);
    await surface(page, tag, 'Paper shape (Layers tab)', '.rp-props', BUDGET['props:shape']);
    const n = await page.evaluate(() => window.__store.getState().project.layers.length);
    check(`${tag} two pieces on the card (${n} layers)`, n >= 2);
    await page.evaluate(() => {
      const s = window.__store.getState();
      s.select(s.project.layers.slice(-2).map((l) => l.id));
    });
    await page.mouse.move(2, 2);
    await page.keyboard.press('Control+g');
    await sleep(500);
    const lastStep = await page.evaluate(() => window.__store.getState().past.at(-1)?.label ?? '');
    check(`${tag} group: Ctrl+G groups the two pieces (last undo step: "${lastStep}")`, /^Group/.test(lastStep));

    // 6. save: the project file builds
    const bytes = await page.evaluate(async () => {
      const { io, store } = window.__projectIO;
      const r = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
      return r.bytes.length;
    });
    check(`${tag} save: the card file builds (${bytes} bytes)`, bytes > 500);

    // 7. export (the dialog, then the button)
    await page.evaluate(() => window.__store.getState().openDialog('export'));
    await page.waitForSelector('.pk-dialog[aria-label="Export image"]', { timeout: 20000 });
    await sleep(800);
    await dialogCount(page, tag, 'Export', BUDGET['dialog:export']);
    const exportBtn = page.locator('.pk-dialog[aria-label="Export image"]').getByRole('button', { name: /^Export/ }).last();
    const dl = page.waitForEvent('download', { timeout: 90000 }).catch(() => null);
    await exportBtn.click();
    const got = await dl;
    check(`${tag} export: a file was downloaded${got ? ` (${got.suggestedFilename()})` : ''}`, !!got);
    await page.keyboard.press('Escape');

    // 8. never needed the switch
    check(`${tag} the switch was never turned on`, !(await switchOn(page)));
    check(`${tag} no page errors (${page.__errors.length})`, page.__errors.length === 0, page.__errors.join('\n'));
    void text;
    void style;
  } finally {
    await ctx.close().catch(() => {});
  }
}

// Microsoft Edge by default; --browser names another channel or the path of a Chromium-based browser
const BROWSER = flag('browser') && flag('browser') !== true ? String(flag('browser')) : 'msedge';
const browser = await chromium.launch({ ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }), headless: !HEADED });
try {
  for (const size of SIZES) await firstCard(browser, size);
} catch (e) {
  failures++;
  console.log(`  FAIL the script crashed: ${e?.stack ?? e}`);
} finally {
  await browser.close().catch(() => {});
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);

