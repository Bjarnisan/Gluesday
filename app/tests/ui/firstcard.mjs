#!/usr/bin/env node
/**
 * The first card, made at Simple without the switch (ledger UI-89, UI-93; docs/SIMPLE_INTERFACE.md section 8).
 *
 *   node tests/ui/firstcard.mjs [--headed] [--base http://localhost:5173] [--warn-only] [--browser <msedge|chrome|path>] [--size 1440x900] [--shots <dir>]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173. It opens a fresh browser context at 1440x900 and then at
 * 1024x700 (--size runs one of your own; nothing stored, no ?level= parameter: the first run is Simple) and makes a whole card
 * with the mouse and the keyboard, the way a person does. window.__store is only READ, to find a piece on the card and to see
 * that a step worked. The steps: New card (name, size, style) -> cut a photo out on the mat without the AI -> add lettering and
 * type a word -> drag it, resize it -> card colour -> another project style -> a paper shape -> Group (and Ctrl+G) -> save ->
 * export. It fails if:
 *   - a step cannot be done, or the "All settings" switch ever reads "on" (it is never touched, nor is the M key);
 *   - a row declared `all` is on screen at Simple without a reason to be (kept or changed);
 *   - a surface shows more controls than its row budget (level/budgets.ts), counted the same way as levelCoverage.test.tsx:
 *     panels count Settings, dialogs count Settings plus every other Tab stop;
 *   - the page, the right panel or a dialog scrolls sideways.
 * AI calls answer 503 and the card library is out of reach (so Save hands the card over as a file). The Vite HMR websocket is cut.
 * --shots <dir> keeps a picture of every step. Exit code 1 on any FAIL; --warn-only makes budget overruns WARN lines.
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
// strict by default; --warn-only turns the overruns back into WARN lines
const STRICT = !flag('warn-only');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const ONE_SIZE = /^(\d+)x(\d+)$/.exec(String(flag('size') ?? ''));
if (flag('size') && !ONE_SIZE) {
  console.log('--size wants WIDTHxHEIGHT, for example --size 1280x800');
  process.exit(2);
}
const SIZES = ONE_SIZE
  ? [[Number(ONE_SIZE[1]), Number(ONE_SIZE[2])]]
  : [
      [1440, 900],
      [1024, 700],
    ];
const SHOTS = flag('shots') && flag('shots') !== true ? String(flag('shots')) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const SWITCH = '.pk-menubar [role="switch"][aria-keyshortcuts="M"]';
const NOISE = /Failed to load resource|ERR_CONNECTION|favicon|\/api\//;
/** Ceilings from level/budgets.ts (flat style first; the depth styles add Height to the piece kinds). */
const BUDGET = { 'props:image': 12, 'props:text': 14, 'props:shape': 8, style: 7, render: 12, assets: 7, refs: 4, 'dialog:new-card': 8, 'dialog:mat': 18, 'dialog:export': 7 };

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
/** Controls in a root, one unit everywhere (coverageKit.ts countControls): a Setting is one, and so is every Tab stop outside one. */
const countControls = (rootSel) => {
  const root = document.querySelector(rootSel);
  if (!root) return null;
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const settings = [...root.querySelectorAll('.lv-setting')].filter((e) => !e.parentElement.closest('.lv-setting') && [...e.querySelectorAll('*')].some(vis));
  const stops = [...root.querySelectorAll('button, input, select, textarea, a[href], summary, [role="switch"], [role="slider"], [tabindex="0"]')].filter((e) => !e.closest('.lv-setting') && e.tabIndex >= 0 && vis(e));
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.title || e.tagName).trim().slice(0, 28);
  return { n: settings.length + stops.length, names: [...settings, ...stops].map(name) };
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
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  return ctx;
}

async function openApp(ctx) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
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

async function surface(page, tag, name, sel, max, tab) {
  if (tab) await tabTo(page, tab);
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
  const c = await page.evaluate(countControls, '.pk-dialog');
  if (c === null) return check(`${tag} ${name}: the dialog is open`, false);
  const n = c.n;
  if (!budget(`${tag} ${name}`, n, max)) console.log(`       ${c.names.join(' | ')}`);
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

// ------------------------------------------------------------------------------------------------ a photo and the card on screen
/** A photo without a camera: a red ball on a plain light wall (PNG bytes). The mat can cut it out without the AI. */
function ballPhoto(W = 480, H = 360) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0, i = 0; y < H; y++) {
    raw[i++] = 0;
    for (let x = 0; x < W; x++) {
      const inside = ((x - W / 2) / 110) ** 2 + ((y - H / 2) / 120) ** 2 < 1;
      raw[i++] = inside ? 200 : 245;
      raw[i++] = inside ? 40 + Math.round((60 * y) / H) : 245;
      raw[i++] = inside ? 40 : 240;
    }
  }
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(td.length + 8);
    out.writeUInt32BE(data.length, 0);
    td.copy(out, 4);
    out.writeUInt32BE(crc32(td), td.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const read = (page, fn, arg) => page.evaluate(fn, arg);
const layersOf = (page) => read(page, () => window.__store.getState().project.layers.map((l) => ({ id: l.id, kind: l.kind, text: l.text ?? null, shape: l.shape ?? null, x: l.transform?.x ?? null, y: l.transform?.y ?? null, scale: l.transform?.scale ?? null, mask: l.maskAssetId ?? null, groupId: window.__store.getState().project.groups?.parent?.[l.id] ?? null })));
/** A place on the card (0..1 across and down) in screen pixels. */
const onCard = (page, u, v) =>
  read(
    page,
    ([u, v]) => {
      const s = window.__store.getState();
      const r = document.querySelector('.viewport').getBoundingClientRect();
      const { widthPx, heightPx } = s.project.canvas;
      return { x: r.left + s.ui.panX + u * widthPx * s.ui.zoom, y: r.top + s.ui.panY + v * heightPx * s.ui.zoom };
    },
    [u, v],
  );
/** Where a piece's middle is on screen. */
const onPiece = (page, id) =>
  read(
    page,
    (id) => {
      const s = window.__store.getState();
      const r = document.querySelector('.viewport').getBoundingClientRect();
      const t = s.project.layers.find((l) => l.id === id).transform;
      return { x: r.left + s.ui.panX + t.x * s.ui.zoom, y: r.top + s.ui.panY + t.y * s.ui.zoom };
    },
    id,
  );
const tabTo = async (page, name) => {
  await page.locator('.rp-tabs').getByRole('tab', { name }).click();
  await sleep(500);
};

// ------------------------------------------------------------------------------------------------ the run
async function firstCard(browser, size) {
  const tag = `${size[0]}x${size[1]}`;
  console.log(`\n== ${tag}`);
  const ctx = await newContext(browser, size);
  const page = await openApp(ctx);
  let shot = 0;
  const picture = async (name) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${tag}-${String(++shot).padStart(2, '0')}-${name}.png`) });
  };
  try {
    check(`${tag} first run is Simple (the switch is off)`, !(await switchOn(page)));
    check(`${tag} the page has no sideways scroll at the start`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), JSON.stringify(await page.evaluate(overflowOf, 'page')));

    // 1. New card: File menu, a name, a size, a style
    await page.locator('.pk-menubar').getByRole('menuitem', { name: 'File' }).or(page.locator('.pk-menubar').getByRole('button', { name: 'File' })).first().click();
    await page.getByRole('menuitem', { name: /^New card…/ }).click();
    const newCard = page.locator('.pk-dialog[aria-label="New card"]');
    await newCard.waitFor({ timeout: 20000 });
    await sleep(500);
    await dialogCount(page, tag, 'New card', BUDGET['dialog:new-card']);
    await newCard.getByRole('textbox').first().fill('First card');
    await newCard.getByRole('radio', { name: /^A6 postcard/ }).first().click();
    await newCard.getByRole('radio', { name: /Cut & Glue/ }).click();
    await picture('new-card');
    await newCard.getByRole('button', { name: /Start cutting/ }).click();
    await newCard.waitFor({ state: 'detached', timeout: 30000 });
    const made = await read(page, () => ({ name: window.__store.getState().project.name, w: (window.__store.getState().project.canvas.widthPx / window.__store.getState().project.canvas.dpi) * 25.4, style: window.__store.getState().project.styleId }));
    check(`${tag} New card: "${made.name}", ${Math.round(made.w)} mm wide, ${made.style}`, made.name === 'First card' && Math.round(made.w) === 105, JSON.stringify(made));

    // 2. a photo, cut out on the mat (the AI helper is off: Find the subject works on a plain background)
    await page.locator('.vp-empty').getByRole('button', { name: /Cut out a photo/ }).click();
    const mat = page.locator('.pk-dialog.cm-dialog');
    await mat.waitFor();
    const chooser = page.waitForEvent('filechooser');
    await mat.getByRole('button', { name: /Import photos/ }).click();
    await (await chooser).setFiles({ name: 'ball.png', mimeType: 'image/png', buffer: ballPhoto() });
    await mat.locator('.cm-cutbar').waitFor();
    await sleep(1200);
    await dialogCount(page, tag, 'Cutting mat', BUDGET['dialog:mat']);
    await mat.getByRole('button', { name: /Find the subject/ }).click();
    const cut = mat.getByRole('button', { name: /Cut it out & place on card/ });
    check(`${tag} photo: Find the subject finds the ball without the AI`, await cut.waitFor({ timeout: 15000 }).then(() => true, () => false));
    await mat.locator('.cm-cutbar').locator('.pk-chip', { hasText: 'Torn' }).click();
    await sleep(600);
    await picture('mat');
    await mat.getByRole('button', { name: /^Cut / }).click();
    await mat.waitFor({ state: 'detached', timeout: 60000 });
    let layers = await layersOf(page);
    check(`${tag} photo: the cut-out is on the card (${layers.map((l) => l.kind).join(', ')})`, layers.length === 1 && layers[0].kind === 'image' && !!layers[0].mask, JSON.stringify(layers));
    await surface(page, tag, 'Photo piece (Layers tab)', '.rp-props', BUDGET['props:image'], 'Layers');
    await picture('photo-piece');

    // 3. lettering: the letters tool, a click on the card, a word typed in the panel
    await page.getByRole('button', { name: /^Cut-out letters/ }).click();
    const at = await onCard(page, 0.5, 0.2);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => window.__store.getState().project.layers.some((l) => l.kind === 'text'), null, { timeout: 15000 }).catch(() => {});
    const box = page.locator('.rp-props .pp-textbox textarea');
    check(`${tag} lettering: the text box is there after one click on the card`, await box.waitFor({ timeout: 10000 }).then(() => true, () => false));
    await box.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('HELLO');
    await sleep(500);
    let text = (await layersOf(page)).find((l) => l.kind === 'text');
    check(`${tag} lettering: typed "HELLO" (the card says "${text?.text}")`, text?.text === 'HELLO');
    await surface(page, tag, 'Lettering (Layers tab)', '.rp-props', BUDGET['props:text'], 'Layers');
    await picture('lettering');

    // move it: a drag on the card
    await page.getByRole('button', { name: /^Select & move/ }).first().click();
    const from = await onPiece(page, text.id);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + i * 3, from.y + i * 6);
    await page.mouse.up();
    await sleep(400);
    let after = (await layersOf(page)).find((l) => l.id === text.id);
    check(`${tag} move: the drag moved the lettering (${Math.round(after.x - text.x)}, ${Math.round(after.y - text.y)} px on the card)`, Math.abs(after.x - text.x) + Math.abs(after.y - text.y) > 10);
    // resize and turn it: the Size and Rotation sliders
    text = after;
    const sizeField = page.locator('.rp-props').getByRole('slider', { name: /^Size/ }).first();
    await sizeField.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    after = (await layersOf(page)).find((l) => l.id === text.id);
    check(`${tag} resize: the Size slider (${text.scale} -> ${after.scale})`, after.scale > text.scale);
    check(`${tag} the lettering has a Rotation control at Simple`, (await page.locator('.rp-props').getByRole('slider', { name: /^Rotation/ }).count()) > 0);

    // 4. the card's colour, then another style (Style tab)
    await surface(page, tag, 'Style tab', '.rp-body', BUDGET.style, 'Style');
    const colour = () => read(page, () => window.__store.getState().project.background.color);
    const before = await colour();
    await page.locator('.rp-body').getByRole('button', { name: 'Card colour' }).click();
    await page.locator('.pk-color-pop .pk-color-cell:not(.is-active)').nth(2).click();
    await sleep(400);
    check(`${tag} card colour: picked from the swatches (${before} -> ${await colour()})`, (await colour()) !== before);
    await page.keyboard.press('Escape');
    const styleOf = () => read(page, () => window.__store.getState().project.styleId);
    const was = await styleOf();
    await page.locator('.rp-body .sp-card').filter({ hasText: 'Kindergarten' }).click();
    await sleep(800);
    check(`${tag} another style: ${was} -> ${await styleOf()}`, (await styleOf()) !== was);
    await picture('style');

    // 5. the other panels are within budget at Simple
    await surface(page, tag, 'Render tab', '.rp-body', BUDGET.render, 'Render');
    await surface(page, tag, 'Assets tab', '.rp-body', BUDGET.assets, 'Assets');
    await surface(page, tag, 'Refs tab', '.rp-body', BUDGET.refs, 'Refs');

    // 6. a paper shape, then Group: the button, undo, and Ctrl+G
    await tabTo(page, 'Layers');
    await page.getByRole('button', { name: /^Cut a paper shape/ }).first().click();
    // (the right half: on a small screen the tool's options lie over the left edge of the card)
    const c0 = await onCard(page, 0.65, 0.72);
    const c1 = await onCard(page, 0.95, 0.88);
    await page.mouse.move(c0.x, c0.y);
    await page.mouse.down();
    await page.mouse.move((c0.x + c1.x) / 2, (c0.y + c1.y) / 2);
    await page.mouse.move(c1.x, c1.y);
    await page.mouse.up();
    await sleep(700);
    layers = await layersOf(page);
    check(`${tag} a paper shape: drawn on the card (${layers.map((l) => l.kind).join(', ')})`, layers.some((l) => l.kind === 'shape'));
    await surface(page, tag, 'Paper shape (Layers tab)', '.rp-props', BUDGET['props:shape'], 'Layers');
    await page.getByRole('button', { name: /^Select & move/ }).first().click();
    const rows = page.locator('.lp-row:not(.lp-group)');
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ['Shift'] });
    await sleep(400);
    const grouped = async () => (await layersOf(page)).filter((l) => l.groupId).length;
    await page.locator('.rp-body').getByRole('button', { name: /^Group\b/ }).first().click();
    await sleep(500);
    check(`${tag} group: the Group button puts the two picked pieces together (${await grouped()} in a group)`, (await grouped()) === 2);
    await page.keyboard.press('Control+z');
    await sleep(300);
    check(`${tag} group: undo takes them apart again (${await grouped()} in a group)`, (await grouped()) === 0);
    await page.mouse.move(2, 2);
    await page.keyboard.press('Control+g');
    await sleep(500);
    check(`${tag} group: so does Ctrl+G (${await grouped()} in a group)`, (await grouped()) === 2);
    await picture('group');

    // 7. save: the button, a name, and the file (the card library is not running here, so the card is handed over as a file)
    const saved = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    await page.locator('.pk-menubar').getByRole('button', { name: /^Save/ }).first().click();
    const ask = page.locator('.pk-dialog').last();
    await ask.getByRole('textbox').first().fill('First card');
    await ask.getByRole('button', { name: 'Save', exact: true }).click();
    const card = await saved;
    let inside = '';
    if (card) {
      const files = unzipSync(new Uint8Array(readFileSync(await card.path())));
      const json = Object.keys(files).find((f) => /\.json$/.test(f));
      inside = json ? strFromU8(files[json]) : '';
    }
    check(`${tag} save: ${card ? card.suggestedFilename() : 'no file'} holds the lettering`, inside.includes('HELLO'));

    // 8. export: the button in the bar, the dialog, the picture
    await page.locator('.pk-menubar').getByRole('button', { name: /^Save or send/ }).first().click();
    const exp = page.locator('.pk-dialog[aria-label="Save or send"]');
    await exp.waitFor({ timeout: 20000 });
    await sleep(800);
    await dialogCount(page, tag, 'Export', BUDGET['dialog:export']);
    // the first page asks what it is for; "Send to someone" gives a JPEG with good settings
    await exp.getByRole('button', { name: /^Send to someone/ }).click();
    await sleep(800);
    await dialogCount(page, tag, 'Export, after the choice', BUDGET['dialog:export']);
    const recap = await exp.locator('.lv-recap').textContent().catch(() => '');
    check(`${tag} export: the line under the chip says what is hidden ("${recap}")`, /^JPEG, \d+ × \d+ px, \d+ dpi, JPEG quality 90%/.test(recap ?? ''));
    await picture('export');
    const dl = page.waitForEvent('download', { timeout: 90000 }).catch(() => null);
    await exp.getByRole('button', { name: /^Export JPEG/ }).click();
    const got = await dl;
    const jpg = got ? readFileSync(await got.path()) : Buffer.alloc(0);
    check(`${tag} export: ${got ? got.suggestedFilename() : 'no file'}, ${jpg.length} bytes of JPEG`, jpg.length > 5000 && jpg[0] === 0xff && jpg[1] === 0xd8);
    await page.keyboard.press('Escape');

    // 9. never needed the switch
    check(`${tag} the switch was never turned on`, !(await switchOn(page)));
    // the row that fades out of the Layers list (LayersPanel.tsx, lp-ghost) passes inert="" to React 19, which ignores it and says so
    const known = page.__errors.filter((e) => /empty string for a boolean attribute.*inert/s.test(e));
    if (known.length) console.log(`  WARN ${tag} known, not about Simple: React ignores inert="" on the fading row of the Layers list`);
    const errors = page.__errors.filter((e) => !known.includes(e));
    check(`${tag} no page errors (${errors.length})`, errors.length === 0, errors.join('\n'));
  } catch (e) {
    await picture('failed');
    throw e;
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

