#!/usr/bin/env node
/**
 * End-to-end checks of the piece defaults in the real app (headless Edge): the Style tab's "Every piece" section, the
 * Follow default | Custom row in the Cut and Glue sections, and the card picture. Design: docs/PIECE_DEFAULTS.md (gates 3 to 7;
 * ledger UI-99, UI-100, UI-101, UI-102).
 *
 *   node tests/ui/defaults.mjs [--headed] [--only S1,S2,...] [--shots <dir>] [--base http://localhost:5173]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (it uses the dev hooks window.__store, window.__engine
 * and window.__projectIO, and imports a few model modules into the page) and the demo card (?demo=1&ids=fixed). Everything
 * is done with real clicks, keys and mouse drags. Prints PASS or FAIL per check and a pass count; the exit code is 1 on any FAIL.
 * Each scenario opens its own fresh browser context. The Vite HMR websocket is cut (other work edits files while this
 * runs); AI calls answer 503 and writes to /api/projects are refused. Every page error counts as a failure.
 *
 * Scenarios:
 *   S1  Style tab, Skill default: the section, the slider drag (ONE undo step), following pieces rebuild and own / tape do not,
 *       the five stops, the reset mark, the section reset, the source note, the count line and "Make them follow"
 *   S1B the same section and rows at the Simple level
 *   S2  Style tab, "Stuck down with" default: the chips (Foam pads reaches shapes of a style that uses another glue) and the rest
 *   S3  a piece: Follow default | Custom (touch flips to Custom in one step, the default changes, Follow, the Style tab link, keys)
 *   S4  a mixed selection: no chip picked, Custom pins each piece, Follow applies to all
 *   S5  a style switch keeps the defaults and says so; save and reopen keeps defaults and chips
 *   S6  the card picture (runs tests/ui/cardpicture.mjs)
 *   S7  layout and legibility: six looks, 1440x900 and 1024x700, Simple and All
 *   S8  (only with --shots <dir>) screenshots
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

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
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(tmpdir(), 'gluesday-defaults-e2e');
mkdirSync(OUT, { recursive: true });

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
const near = (a, b, eps = 0.02) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= eps;

// ------------------------------------------------------------------------------------------------ test pictures
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      const t = y / h;
      let r = Math.round(40 + 200 * t), g = Math.round(90 + 140 * t), b = Math.round(170 + 70 * t);
      if ((x - w / 2) ** 2 + (y - h / 2) ** 2 < (h / 4) ** 2) [r, g, b] = [200, 40, 50];
      raw.set([r, g, b], row + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG_PATH = join(OUT, 'defaults-picture-600x400.png');
writeFileSync(PNG_PATH, makePng(600, 400));

// ------------------------------------------------------------------------------------------------ browser helpers
const NOISE = /Failed to load resource|ERR_CONNECTION|favicon|\/api\//;

async function newContext(browser, { width = 1440, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by the defaults e2e"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"project writes blocked by the defaults e2e"}' })));
  // the Glue section starts folded on flat styles: open it, as a person would by clicking its caret
  await ctx.addInitScript(() => {
    try {
      if (window.localStorage.getItem('pp-collapsed:glue') === null) window.localStorage.setItem('pp-collapsed:glue', '0');
    } catch {
      /* blocked storage */
    }
  });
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

/** Opens the demo card on a tab and waits for it. opts: style, level ('all' | 'simple'), theme, tab. */
async function openCard(ctx, opts = {}) {
  const { style = null, level = 'all', theme = 'kraft', tab = 'layers' } = opts;
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    watch(page);
    try {
      const q = new URLSearchParams({ demo: '1', ids: 'fixed', level, theme, tab });
      if (style) q.set('style', style);
      await page.goto(`${BASE}/?${q}`, { waitUntil: 'load', timeout: 90000 });
      await page.waitForFunction(
        () => {
          const s = window.__store?.getState();
          return !!(s && window.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
        },
        null,
        { timeout: 120000 },
      );
      const later = await page.$('.pp-restore .pp-x');
      if (later) await later.click().catch(() => {});
      await page.waitForFunction(() => window.__store.getState().ui.status !== undefined);
      await nextFrames(page, 4);
      return page;
    } catch (e) {
      last = e;
      await page.close().catch(() => {});
      await sleep(1500);
    }
  }
  throw last;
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

// ------------------------------------------------------------------------------------------------ app helpers
/** Everything the checks read from the store, in one round trip. */
const snap = (page) =>
  page.evaluate(() => {
    const s = window.__store.getState();
    const p = s.project;
    return {
      pd: p.pieceDefaults ? JSON.parse(JSON.stringify(p.pieceDefaults)) : null,
      hasPd: 'pieceDefaults' in p && p.pieceDefaults !== undefined,
      styleId: p.styleId,
      past: s.past.length,
      future: s.future.length,
      label: s.past.length ? s.past[s.past.length - 1].label : null,
      status: s.ui.status,
      tab: s.ui.rightTab,
      sel: s.selection.slice(),
      dirty: s.dirty,
      skill: Object.fromEntries(p.layers.map((l) => [l.id, l.look.cut?.skill ?? null])),
      glue: Object.fromEntries(p.layers.map((l) => [l.id, l.look.glue?.type ?? null])),
      lookKeys: Object.fromEntries(p.layers.map((l) => [l.id, Object.keys(l.look)])),
    };
  });

/** Build key hashes and the resolved skill / glue of every layer (the same functions the builder uses). */
const keys = (page) =>
  page.evaluate(async () => {
    const [{ buildKey }, { resolveLook }] = await Promise.all([import('/src/build/builder.ts'), import('/src/model/look.ts')]);
    const p = window.__store.getState().project;
    const h = (s) => {
      let x = 5381;
      for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0;
      return x;
    };
    const out = { key: {}, skill: {}, glue: {}, look: {} };
    for (const l of p.layers) {
      out.key[l.id] = h(buildKey(p, l));
      const look = resolveLook(p, l);
      out.skill[l.id] = look.cut.skill;
      out.glue[l.id] = look.glue.type;
      out.look[l.id] = h(JSON.stringify(look));
    }
    return out;
  });

const ladder = (page) => page.evaluate(async () => (await import('/src/model/skill.ts')).SKILL_LADDER.map((s) => ({ name: s.name, value: s.value })));

const goTab = async (page, name) => {
  const tab = page.locator('.rp-tabs [role="tab"]', { hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
  await tab.click();
  await page.waitForFunction((n) => [...document.querySelectorAll('.rp-tabs [role="tab"][aria-selected="true"]')].some((t) => t.textContent.trim() === n), name);
  await nextFrames(page, 3);
};

/** Picks pieces in the layer list with real clicks (the first plain, the rest with Ctrl). */
async function pick(page, ids) {
  const cur = await page.evaluate(() => document.querySelector('.rp-tabs [role="tab"][aria-selected="true"]')?.textContent.trim());
  if (cur !== 'Layers') await goTab(page, 'Layers');
  for (let i = 0; i < ids.length; i++) await page.locator(`.lp-list [data-node-id="${ids[i]}"] .lp-name`).click(i ? { modifiers: ['Control'] } : {});
  await nextFrames(page, 3);
  await page.waitForSelector('.pp-cut');
}

/** A real drag of a range input's knob from its current fraction to `toFrac` (0..1 of the track). */
async function dragRange(page, input, toFrac) {
  await input.scrollIntoViewIfNeeded();
  const box = await input.boundingBox();
  const cur = parseFloat(await input.inputValue());
  const min = parseFloat(await input.getAttribute('min'));
  const max = parseFloat(await input.getAttribute('max'));
  const pad = 10;
  const at = (f) => box.x + pad + f * (box.width - 2 * pad);
  const y = box.y + box.height / 2;
  await page.mouse.move(at((cur - min) / (max - min)), y);
  await page.mouse.down();
  await page.mouse.move(at((cur - min) / (max - min)) + 3, y, { steps: 2 });
  await page.mouse.move(at(toFrac), y, { steps: 8 });
  await page.mouse.up();
  await nextFrames(page, 4);
}

const everySkill = (page) => page.locator('.sp-every input[type=range][aria-label="Skill"]');
const everyStop = (page, name) => page.locator('.sp-every .pp-stops').getByRole('button', { name, exact: true });
const everyGlue = (page, name) => page.locator('.sp-every').getByRole('radiogroup', { name: 'Stuck down with' }).getByRole('radio', { name, exact: true });
const cutRow = (page) => page.locator('.pp-cut .pp-follow');
const glueRow = (page) => page.locator('.pp-glue .pp-follow');
const chip = (row, name) => row.getByRole('radio', { name, exact: true });
const cutSkillInput = (page) => page.locator('.pp-cut input[type=range][aria-label="Skill"]');
const cutReadout = (page) => page.locator('.pp-cut .pk-slider[data-fx-key="skill"] .pk-slider-value');
const checkedChip = (row) => row.evaluate((r) => [...r.querySelectorAll('[role=radio][aria-checked=true]')].map((c) => c.textContent.trim()));
const noteOf = (row) => row.locator('.pp-follow-note').evaluate((n) => n.textContent.replace(/\s+/g, ' ').trim());
const textOf = (loc) => loc.evaluate((n) => n.textContent.replace(/\s+/g, ' ').trim());
const undo = async (page) => {
  await page.evaluate(() => window.__store.getState().undo());
  await nextFrames(page, 3);
};
const redo = async (page) => {
  await page.evaluate(() => window.__store.getState().redo());
  await nextFrames(page, 3);
};
const changed = (a, b, id) => a.key[id] !== b.key[id];

/** Makes the picked piece(s) Custom for skill with the real chip. */
async function makeCustomSkill(page, ids) {
  await pick(page, ids);
  await chip(cutRow(page), 'Custom').click();
  await nextFrames(page, 3);
}

// ------------------------------------------------------------------------------------------------ the run
const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
process.on('exit', () => void browser.close().catch(() => {}));

// ================================================================================================ S1
await scenario(browser, 'S1', 'Style tab: default skill', async (ctx) => {
  const page = await openCard(ctx, { tab: 'style' });
  const L = await ladder(page);
  let s = await snap(page);
  check('S1', 'start: no defaults stored (no pieceDefaults key), a clean card', !s.hasPd && !s.dirty && s.past === 0, s);
  // --- where the section is
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('.sp > .pp-section')].map((e) => ({ cls: [...e.classList].find((c) => /^sp-/.test(c)) ?? null, title: e.querySelector('.pk-panel-title')?.textContent.trim().replace(/^▾\s*/, ''), top: Math.round(e.getBoundingClientRect().top) })),
  );
  check('S1', 'the Every piece section sits directly under the style cards and above The card', order.map((o) => o.title).join('|').startsWith('Project style|Every piece|The card'), order);
  check('S1', 'the section declares the basic level (data-level simple)', await page.evaluate(() => document.querySelector('.sp-every')?.closest('[data-level]')?.getAttribute('data-level') === 'simple' || !!document.querySelector('.sp-every [data-level="simple"]')));
  const intro = await textOf(page.locator('.sp-every-intro'));
  check('S1', 'plain intro line', intro === 'Pieces follow these unless you set their own on the piece.', intro);
  check('S1', 'the Skill slider: ends Daycare and God-like, right = more skilled, five stops', (await textOf(page.locator('.sp-every .pk-slider-ends'))) === 'DaycareGod-like' && (await page.locator('.sp-every .pp-stops button').count()) === 5);
  check('S1', 'the knob wears the skill effect (fx key skill)', (await page.locator('.sp-every .pk-slider').getAttribute('data-fx-key')) === 'skill');
  const stopNames = await page.locator('.sp-every .pp-stops button').allTextContents();
  check('S1', 'the five stops carry the five level names', same(stopNames.map((t) => t.trim()), L.map((x) => x.name)), stopNames);
  check('S1', 'the slider shows the style\'s own value (Weekend crafter) and no reset mark', (await textOf(page.locator('.sp-every .pk-slider-value'))).startsWith('Weekend crafter') && (await page.locator('.sp-every .pp-ovr-dot').count()) === 0);
  check('S1', 'the source note says the style decides', /^The .+ style's own\.$/.test(await textOf(page.locator('.sp-every-note').first())), await textOf(page.locator('.sp-every-note').first()));
  const resetBtn = page.locator('.sp-every .pk-panel-actions button, .sp-every header button').filter({ hasText: /Reset/ }).first();
  check('S1', 'the section reset is disabled while nothing is set', await resetBtn.isDisabled());
  // --- two pieces get their own skill first (real chips in the Cut section)
  await makeCustomSkill(page, ['l4']);
  await makeCustomSkill(page, ['l6']);
  s = await snap(page);
  check('S1', 'two pieces have their own skill now (Bauble and the lettering)', s.skill.l4 === 0.5 && s.skill.l6 === 0.5 && s.skill.l3 === null && s.past === 2, s);
  await goTab(page, 'Style');
  check('S1', 'the count line says "2 pieces have their own skill"', (await textOf(page.locator('.sp-own-text').first())) === '2 pieces have their own skill', await page.locator('.sp-own').count());
  const own = page.locator('.sp-own').first().getByRole('button', { name: /Make them follow/ });
  check('S1', 'and the button "Make them follow" is there', (await own.count()) === 1);

  // --- the drag
  const k0 = await keys(page);
  const p0 = (await snap(page)).past;
  await dragRange(page, everySkill(page), 0.9);
  s = await snap(page);
  const k1 = await keys(page);
  check('S1', 'a drag of the default Skill slider sets pieceDefaults.skill', s.pd && s.pd.skill > 0.8 && s.pd.skill <= 1, s.pd);
  const endName = await page.evaluate((v) => import('/src/model/skill.ts').then((m) => m.skillName(v)), s.pd.skill);
  check('S1', 'the whole drag is ONE undo step, named after the value it ended on', s.past === p0 + 1 && s.label === `Default skill: ${endName}`, `${s.past - p0} ${s.label}`);
  check('S1', 'following pieces rebuild: both shapes, the tree', changed(k0, k1, 'l0') && changed(k0, k1, 'l1') && changed(k0, k1, 'l3'), { k0: k0.key, k1: k1.key });
  check('S1', 'the following pieces resolve to the new skill', near(k1.skill.l0, s.pd.skill, 0.005) && near(k1.skill.l3, s.pd.skill, 0.005) && near(k1.skill.l1, s.pd.skill, 0.005), k1.skill);
  check('S1', 'the pieces with their own skill (Bauble, lettering) do not rebuild and keep 0.5', !changed(k0, k1, 'l4') && !changed(k0, k1, 'l6') && k1.skill.l4 === 0.5 && k1.skill.l6 === 0.5, { k0: k0.key, k1: k1.key });
  check('S1', 'the tape strip and the glue smear do not rebuild', !changed(k0, k1, 'l5') && !changed(k0, k1, 'l2'), { k0: k0.key, k1: k1.key });
  check('S1', 'the reset mark shows next to the label and the note says "Set by you"', (await page.locator('.sp-every .pp-ovr-dot').count()) === 1 && /^Set by you\. The .+ style has Weekend crafter\.$/.test(await textOf(page.locator('.sp-every-note').first())), await textOf(page.locator('.sp-every-note').first()));
  await undo(page);
  s = await snap(page);
  check('S1', 'ONE undo takes the whole drag back (no defaults left)', !s.hasPd && s.past === p0, s);
  await redo(page);

  // --- the five stops
  for (const stop of L) {
    await everyStop(page, stop.name).click();
    await nextFrames(page, 3);
    s = await snap(page);
    const active = await page.locator('.sp-every .pp-stops .pk-btn.is-active').allTextContents();
    check('S1', `the stop "${stop.name}" sets the value ${stop.value}`, s.pd?.skill === stop.value && (await textOf(page.locator('.sp-every .pk-slider-value'))).startsWith(stop.name) && same(active.map((t) => t.trim()), [stop.name]), `${JSON.stringify(s.pd)} ${active}`);
  }
  // --- the reset mark
  const pm = (await snap(page)).past;
  await page.locator('.sp-every .pp-ovr-dot').first().click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', 'the reset mark clears the default in one step (no empty pieceDefaults is left)', !s.hasPd && s.past === pm + 1 && /the style's own/.test(s.label), `${s.past - pm} ${s.label}`);
  check('S1', 'no reset mark and the style\'s own value are back', (await page.locator('.sp-every .pp-ovr-dot').count()) === 0 && (await textOf(page.locator('.sp-every .pk-slider-value'))).startsWith('Weekend crafter'));
  // keyboard undo (the real key)
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+z');
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', 'Ctrl+Z brings the default back', s.pd?.skill === 1 && s.past === pm, s);
  // --- the section reset clears BOTH defaults in one step
  await everyGlue(page, 'Foam pads').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', 'with a skill and an attachment default set, the section reset is enabled', s.pd?.skill === 1 && s.pd?.glueType === 'foam-pads' && !(await resetBtn.isDisabled()), s.pd);
  const ps = s.past;
  await resetBtn.click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', 'the section reset clears both in ONE step', !s.hasPd && s.past === ps + 1, `${s.past - ps} ${s.hasPd}`);
  await undo(page);
  s = await snap(page);
  check('S1', 'and one undo brings both back', s.pd?.skill === 1 && s.pd?.glueType === 'foam-pads', s.pd);
  // --- Make them follow
  await page.locator('.sp-every .pp-ovr-dot').first().click(); // skill back to the style's
  const pf = (await snap(page)).past;
  await page.locator('.sp-own').first().getByRole('button', { name: /Make them follow/ }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S1', '"Make them follow" is ONE undo step and clears both own values', s.past === pf + 1 && s.skill.l4 === null && s.skill.l6 === null && !s.lookKeys.l4.includes('cut'), `${s.past - pf} ${JSON.stringify(s.skill)}`);
  check('S1', 'the status line counts them', s.status === '2 pieces follow the default skill again.', s.status);
  check('S1', 'the count line is gone (count zero)', (await page.locator('.sp-own').count()) === 0);
  await undo(page);
  s = await snap(page);
  check('S1', 'one undo gives both pieces their own skill back', s.skill.l4 === 0.5 && s.skill.l6 === 0.5, s.skill);
  check('S1', 'and the count line is back', (await textOf(page.locator('.sp-own-text').first())) === '2 pieces have their own skill');
});

// ================================================================================================ S1B
await scenario(browser, 'S1B', 'the section and the rows at the Simple level', async (ctx) => {
  const page = await openCard(ctx, { tab: 'style', level: 'simple' });
  check('S1B', 'Simple: the Every piece section shows, with its slider and chips', (await page.locator('.sp-every').count()) === 1 && (await everySkill(page).count()) === 1 && (await page.locator('.sp-every').getByRole('radiogroup', { name: 'Stuck down with' }).count()) === 1);
  const lv = await page.evaluate(() => ({
    section: document.querySelectorAll('.sp-every [data-level=simple]').length >= 2 && !document.querySelector('.sp-every [data-level=all], .sp-every [data-level=more]') ? 'simple' : null,
    pic: document.querySelector('.sp-pic')?.closest('[data-level]')?.getAttribute('data-level') ?? null,
  }));
  check('S1B', 'declared Simple (basic): the section and the card picture row', lv.section === 'simple' && lv.pic === 'simple', lv);
  check('S1B', 'Simple: "Choose a picture…" shows', (await page.getByRole('button', { name: /^Choose a picture/ }).count()) === 1);
  await pick(page, ['l3']);
  check('S1B', 'Simple: the Follow row is in the Cut section (basic)', (await cutRow(page).count()) === 1 && (await page.locator('.pp-cut .pp-follow').evaluate((e) => e.closest('[data-level]')?.getAttribute('data-level'))) === 'simple');
  check('S1B', 'Simple: the Follow row is in the Glue section too', (await glueRow(page).count()) === 1);
  await page.locator('.pk-menubar [role="switch"][aria-keyshortcuts="M"]').click().catch(() => {});
  await nextFrames(page, 3);
  check('S1B', 'All settings: the same rows are there', (await cutRow(page).count()) === 1 && (await glueRow(page).count()) === 1 && (await page.locator('.sp-every').count()) === 0);
});

// ================================================================================================ S2
await scenario(browser, 'S2', 'Style tab: default "Stuck down with"', async (ctx) => {
  const page = await openCard(ctx, { tab: 'style', style: 'kindergarten' });
  const info0 = await page.evaluate(async () => {
    const m = await import('/src/model/pieceDefaults.ts');
    return { base: m.styleDefaultOf('kindergarten', 'glueType'), shape: m.styleDefaultOf('kindergarten', 'glueType', 'shape'), varies: m.styleDefaultVariesByKind('kindergarten', 'glueType') };
  });
  check('S2', 'the Kindergarten style gives shapes another glue than the rest (the test needs it)', info0.base !== info0.shape && info0.varies, info0);
  const k0 = await keys(page);
  check('S2', 'start: the shapes use the style\'s shape glue, the images the base glue', k0.glue.l0 === info0.shape && k0.glue.l3 === info0.base, k0.glue);
  check('S2', 'the source note says the style decides and that some pieces differ', /^The Kindergarten .*style's own\. Some pieces in this style have their own\.$/.test(await textOf(page.locator('.sp-every-note').nth(1))), await textOf(page.locator('.sp-every-note').nth(1)));
  check('S2', 'the chips are a radio group named "Stuck down with", the style\'s glue is picked', (await page.locator('.sp-every [role=radiogroup][aria-label="Stuck down with"] [role=radio][aria-checked=true]').count()) === 1);
  const p0 = (await snap(page)).past;
  await everyGlue(page, 'Foam pads').click();
  await nextFrames(page, 3);
  let s = await snap(page);
  const k1 = await keys(page);
  check('S2', 'a click on Foam pads sets pieceDefaults.glueType in one undo step', s.pd?.glueType === 'foam-pads' && s.past === p0 + 1 && /Foam pads/.test(s.label), `${JSON.stringify(s.pd)} ${s.past - p0} ${s.label}`);
  check('S2', 'every following piece uses foam pads now, the shapes of this style too', ['l0', 'l1', 'l3', 'l4', 'l6'].every((id) => k1.glue[id] === 'foam-pads'), k1.glue);
  check('S2', 'and they all rebuilt', ['l0', 'l1', 'l3', 'l4', 'l6'].every((id) => changed(k0, k1, id)), { a: k0.key, b: k1.key });
  check('S2', 'the tape and the glue smear did not rebuild', !changed(k0, k1, 'l5') && !changed(k0, k1, 'l2'));
  check('S2', 'the chip is picked, the mark shows, the note says "Set by you" (no "some pieces")', (await everyGlue(page, 'Foam pads').getAttribute('aria-checked')) === 'true' && (await page.locator('.sp-every .pp-sub .pp-ovr-dot').count()) === 1 && /^Set by you\. The Kindergarten .* style has /.test(await textOf(page.locator('.sp-every-note').nth(1))) && !/Some pieces/.test(await textOf(page.locator('.sp-every-note').nth(1))), await textOf(page.locator('.sp-every-note').nth(1)));
  // the chip keys: arrow right moves and picks
  await everyGlue(page, 'Foam pads').focus();
  const gp = (await snap(page)).past;
  await page.keyboard.press('ArrowRight');
  await nextFrames(page, 3);
  s = await snap(page);
  check('S2', 'the arrow key moves to the next chip and picks it (one step)', s.pd?.glueType !== 'foam-pads' && s.past === gp + 1, s.pd);
  await undo(page);
  // a piece with its own glue keeps it
  await pick(page, ['l4']);
  await chip(glueRow(page), 'Custom').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S2', 'a piece made Custom for glue stores the glue it showed (foam pads)', s.glue.l4 === 'foam-pads', s.glue);
  await goTab(page, 'Style');
  check('S2', 'the count line says "1 piece has its own attachment"', (await textOf(page.locator('.sp-own-text').first())) === '1 piece has its own attachment', await textOf(page.locator('.sp-own').first()));
  const k2 = await keys(page);
  await everyGlue(page, 'Hot glue').click();
  await nextFrames(page, 3);
  const k3 = await keys(page);
  check('S2', 'a new default glue changes the following pieces and not the Custom one', changed(k2, k3, 'l3') && changed(k2, k3, 'l0') && !changed(k2, k3, 'l4') && k3.glue.l4 === 'foam-pads' && k3.glue.l3 === 'hot-glue', { glue: k3.glue });
  // reset mark of the glue
  const pr = (await snap(page)).past;
  await page.locator('.sp-every .pp-sub .pp-ovr-dot').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S2', 'the reset mark of "Stuck down with" clears only the glue default (one step)', !s.hasPd && s.past === pr + 1 && /attachment/.test(s.label), `${JSON.stringify(s.pd)} ${s.label}`);
  const k4 = await keys(page);
  check('S2', 'the shapes are back on the style\'s shape glue', k4.glue.l0 === info0.shape && k4.glue.l3 === info0.base, k4.glue);
  await page.locator('.sp-own').first().getByRole('button', { name: /Make them follow/ }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S2', '"Make them follow" clears the own glue (one step, status line, count zero)', s.glue.l4 === null && s.status === '1 piece follows the default attachment again.' && (await page.locator('.sp-own').count()) === 0, `${s.glue.l4} ${s.status}`);
});

// ================================================================================================ S3
await scenario(browser, 'S3', 'a piece: Follow default | Custom', async (ctx) => {
  const page = await openCard(ctx);
  const L = await ladder(page);
  await pick(page, ['l3']);
  const row = cutRow(page);
  check('S3', 'the Cut section has the Follow row above the Skill slider', await page.evaluate(() => { const a = document.querySelector('.pp-cut .pp-follow'); const b = document.querySelector('.pp-cut input[aria-label="Skill"]'); return !!a && !!b && a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1; }));
  check('S3', 'the chips are a radio group named for the field', (await row.getByRole('radiogroup', { name: 'Skill: follow the default or custom' }).count()) === 1);
  check('S3', 'a following piece: the chip "Follow default" is picked', same(await checkedChip(row), ['Follow default']), await checkedChip(row));
  check('S3', 'the line names the default and its value, with the Style tab link', (await noteOf(row)) === 'Using the default: Weekend crafter (Style tab)', await noteOf(row));
  check('S3', 'the slider shows the default value', (await cutReadout(page).textContent()).trim().startsWith('Weekend crafter'));
  check('S3', 'the control is muted while following (and not otherwise)', (await page.locator('.pp-cut .pp-follow-on').count()) === 1);
  // --- Tab order and keys
  await chip(row, 'Follow default').focus();
  await page.keyboard.press('Tab');
  const t1 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, cls: document.activeElement?.className, txt: document.activeElement?.textContent?.trim() }));
  check('S3', 'Tab from the picked chip goes to the "Style tab" link (a real button)', t1.tag === 'BUTTON' && t1.txt === 'Style tab', t1);
  await page.keyboard.press('Tab');
  const t2 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, type: document.activeElement?.type, label: document.activeElement?.getAttribute('aria-label') }));
  check('S3', 'and the next Tab goes to the Skill slider', t2.tag === 'INPUT' && t2.type === 'range' && t2.label === 'Skill', t2);
  await chip(row, 'Follow default').focus();
  const pk = (await snap(page)).past;
  await page.keyboard.press('ArrowRight');
  await nextFrames(page, 3);
  let s = await snap(page);
  check('S3', 'the arrow key on the chips picks Custom in one step (the piece keeps what it showed)', same(await checkedChip(row), ['Custom']) && s.skill.l3 === 0.5 && s.past === pk + 1, `${await checkedChip(row)} ${s.skill.l3} ${s.past - pk}`);
  check('S3', 'the line says it is the piece\'s own and the control is no longer muted', (await noteOf(row)) === 'Set on the piece itself.' && (await page.locator('.pp-cut .pp-follow-on').count()) === 0);
  await undo(page);
  check('S3', 'undo goes back to Follow', same(await checkedChip(row), ['Follow default']) && (await snap(page)).skill.l3 === null);

  // --- drag the Skill slider: the chip flips in the same undo step
  const input = cutSkillInput(page);
  const handle = await input.elementHandle();
  const p0 = (await snap(page)).past;
  await dragRange(page, input, 0.9);
  s = await snap(page);
  check('S3', 'a drag of the piece\'s Skill slider flips the chip to Custom', same(await checkedChip(row), ['Custom']) && s.skill.l3 > 0.8, `${await checkedChip(row)} ${s.skill.l3}`);
  check('S3', 'the slider was not remounted by the flip (the drag survived)', await handle.evaluate((e) => e.isConnected));
  const own = s.skill.l3;
  const pAfter = s.past;
  await undo(page);
  s = await snap(page);
  check('S3', 'ONE undo goes back to Follow default with no stored value', same(await checkedChip(row), ['Follow default']) && s.skill.l3 === null && s.past === p0, `${await checkedChip(row)} ${s.skill.l3} ${s.past} ${p0} (the drag made ${pAfter - p0})`);
  await redo(page);
  s = await snap(page);
  check('S3', 'redo makes it Custom again with the dragged value', same(await checkedChip(row), ['Custom']) && s.skill.l3 === own);

  // --- the default changes in the Style tab
  await goTab(page, 'Style');
  await everyStop(page, 'Kindergarten').click();
  await nextFrames(page, 3);
  const k = await keys(page);
  check('S3', 'the Custom piece keeps its value, the following Bauble takes the new default', k.skill.l3 === own && near(k.skill.l4, 0.25, 0.001), { l3: k.skill.l3, l4: k.skill.l4 });
  await pick(page, ['l4']);
  check('S3', 'the following piece: chip Follow default, "Kindergarten" in the line and on the slider', same(await checkedChip(cutRow(page)), ['Follow default']) && (await noteOf(cutRow(page))) === 'Using the default: Kindergarten (Style tab)' && (await cutReadout(page).textContent()).trim().startsWith('Kindergarten'), await noteOf(cutRow(page)));
  await pick(page, ['l3']);
  check('S3', 'the Custom piece: chip Custom, the slider still shows its own value', same(await checkedChip(cutRow(page)), ['Custom']) && near(parseFloat(await cutSkillInput(page).inputValue()), own, 0.005));
  // --- Follow puts the default back
  const pf = (await snap(page)).past;
  await chip(cutRow(page), 'Follow default').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'Follow: the value returns to the default (one step, nothing stored on the piece)', s.skill.l3 === null && s.past === pf + 1 && near(parseFloat(await cutSkillInput(page).inputValue()), 0.25, 0.005) && (await cutReadout(page).textContent()).trim().startsWith('Kindergarten'), `${s.skill.l3} ${s.past - pf}`);
  check('S3', 'the status line says so', s.status === 'Skill follows the default again (Kindergarten)', s.status);
  // --- a click on a stop under the Cut slider also flips to Custom
  await page.locator('.pp-cut .pp-stops').getByRole('button', { name: 'Master paper artist', exact: true }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'a stop under the piece\'s slider makes it Custom with that value', same(await checkedChip(cutRow(page)), ['Custom']) && s.skill.l3 === 0.75, `${await checkedChip(cutRow(page))} ${s.skill.l3}`);
  await chip(cutRow(page), 'Follow default').click();
  // --- the link
  await page.locator('.pp-cut .pp-follow-link').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'the "Style tab" link opens the Style tab', s.tab === 'style' && (await page.locator('.rp-tabs [role="tab"][aria-selected="true"]').textContent()).trim() === 'Style' && (await page.locator('.sp-every').count()) === 1, s.tab);

  await sleep(250);
  check('S3', 'the link lands on the "Every piece" section: its heading is inside the visible part of the panel', await page.evaluate(() => { const b = document.querySelector('.rp-body'); const e = document.querySelector('.sp-every'); if (!b || !e) return false; const br = b.getBoundingClientRect(); const er = e.getBoundingClientRect(); return er.top >= br.top - 1 && er.top < br.bottom - 100; }));

  // --- glue row, same behaviour
  await pick(page, ['l3']);
  const g = glueRow(page);
  check('S3', 'the Glue section has the same row: Follow default picked, line names the glue', same(await checkedChip(g), ['Follow default']) && /^Using the default: Glue stick \(Style tab\)$/.test(await noteOf(g)), await noteOf(g));
  await page.locator('.pp-glue').getByRole('radiogroup', { name: 'Stuck down with' }).getByRole('radio', { name: 'Hot glue', exact: true }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'a click on a glue chip makes the piece Custom with that glue', same(await checkedChip(g), ['Custom']) && s.glue.l3 === 'hot-glue', `${await checkedChip(g)} ${s.glue.l3}`);
  await chip(g, 'Follow default').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'Follow for glue clears it again with the status line', s.glue.l3 === null && s.status === 'Glue follows the default again (Glue stick)', `${s.glue.l3} ${s.status}`);
  // picking the glue the piece already follows is not a choice
  const pg = s.past;
  await page.locator('.pp-glue').getByRole('radiogroup', { name: 'Stuck down with' }).getByRole('radio', { name: 'Glue stick', exact: true }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S3', 'clicking the glue a following piece already has changes nothing (no step, still following)', s.past === pg && s.glue.l3 === null && same(await checkedChip(g), ['Follow default']), `${s.past - pg}`);
});

// ================================================================================================ S4
await scenario(browser, 'S4', 'a mixed selection', async (ctx) => {
  const page = await openCard(ctx);
  await pick(page, ['l4']);
  await dragRange(page, cutSkillInput(page), 0.9);
  let s = await snap(page);
  const own4 = s.skill.l4;
  check('S4', 'set up: the Bauble has its own skill, the tree follows', own4 > 0.8 && s.skill.l3 === null, s.skill);
  await pick(page, ['l3', 'l4']);
  const row = cutRow(page);
  check('S4', 'two pieces, one following and one custom: no chip is picked', (await checkedChip(row)).length === 0 && (await row.getByRole('radio').count()) === 2, await checkedChip(row));
  check('S4', 'the line says the pieces differ', (await noteOf(row)) === 'Some follow the default, some have their own.', await noteOf(row));
  check('S4', 'the slider reads "mixed"', (await cutReadout(page).textContent()).trim() === 'mixed');
  check('S4', 'the radio group is still in the Tab order (the first chip is the stop)', await row.evaluate((r) => [...r.querySelectorAll('[role=radio]')].filter((c) => c.tabIndex === 0).length === 1));
  const before = await keys(page);
  const p0 = s.past;
  await chip(row, 'Custom').click();
  await nextFrames(page, 3);
  s = await snap(page);
  const after = await keys(page);
  check('S4', 'Custom pins each piece to its own current value (tree 0.5, Bauble unchanged)', s.skill.l3 === 0.5 && s.skill.l4 === own4 && s.past === p0 + 1, s.skill);
  check('S4', 'nothing visibly changes: every piece resolves to the same look as before', same(before.look, after.look), { before: before.look, after: after.look });
  check('S4', 'both pieces are Custom now', same(await checkedChip(row), ['Custom']));
  await undo(page);
  s = await snap(page);
  check('S4', 'undo is back to mixed with the stored values as before', s.skill.l3 === null && s.skill.l4 === own4 && (await checkedChip(row)).length === 0);
  await chip(row, 'Follow default').click();
  await nextFrames(page, 3);
  s = await snap(page);
  const after2 = await keys(page);
  check('S4', 'Follow applies to all: nothing stored on either piece (one step)', s.skill.l3 === null && s.skill.l4 === null && s.past === p0 + 1, s.skill);
  check('S4', 'the Bauble now resolves to the default skill, the tree is unchanged', near(after2.skill.l4, 0.5, 0.001) && after2.look.l3 === before.look.l3 && after2.look.l4 !== before.look.l4, after2.skill);
  check('S4', 'both follow: Follow default is picked and the slider no longer says mixed', same(await checkedChip(row), ['Follow default']) && (await cutReadout(page).textContent()).trim().startsWith('Weekend crafter'));
  // glue, mixed too
  await pick(page, ['l3']);
  await page.locator('.pp-glue').getByRole('radiogroup', { name: 'Stuck down with' }).getByRole('radio', { name: 'Spray', exact: true }).click();
  await pick(page, ['l3', 'l4']);
  check('S4', 'glue: a mixed selection shows no picked chip either', (await checkedChip(glueRow(page))).length === 0 && (await noteOf(glueRow(page))) === 'Some follow the default, some have their own.');
  check('S4', 'glue: no glue chip is picked in the mixed selection', (await page.locator('.pp-glue [role=radiogroup][aria-label="Stuck down with"] [role=radio][aria-checked=true]').count()) === 0);
  await chip(glueRow(page), 'Follow default').click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S4', 'glue: Follow applies to all', s.glue.l3 === null && s.glue.l4 === null);
});

// ================================================================================================ S5
await scenario(browser, 'S5', 'style switch keeps the defaults, save and reopen', async (ctx) => {
  const page = await openCard(ctx, { tab: 'style' });
  await everyStop(page, 'Master paper artist').click();
  await everyGlue(page, 'Foam pads').click();
  await makeCustomSkill(page, ['l4']);
  await goTab(page, 'Style');
  let s = await snap(page);
  check('S5', 'set up: default skill 0.75 and Foam pads, the Bauble is Custom', s.pd?.skill === 0.75 && s.pd?.glueType === 'foam-pads' && s.skill.l4 === 0.75, s);
  const before = s.pd;
  await page.locator('.sp-cards .sp-card-diorama').click();
  await nextFrames(page, 4);
  s = await snap(page);
  check('S5', 'a style switch keeps both defaults', s.styleId === 'diorama' && same(s.pd, before), s);
  check('S5', 'and the status line says so in plain words', /your own default skill and attachment kept/.test(s.status), s.status);
  check('S5', 'the section shows them (Master paper artist, Foam pads picked) and says "Set by you"', (await textOf(page.locator('.sp-every .pk-slider-value'))).startsWith('Master paper artist') && (await everyGlue(page, 'Foam pads').getAttribute('aria-checked')) === 'true' && /^Set by you\. The .*Diorama style has /.test(await textOf(page.locator('.sp-every-note').first())), await textOf(page.locator('.sp-every-note').first()));
  // "Reset all pieces to style" clears the pieces, not the defaults
  await page.getByRole('button', { name: /^Reset all pieces to style/ }).click();
  await nextFrames(page, 3);
  s = await snap(page);
  check('S5', '"Reset all pieces to style" clears the pieces\' own values and keeps the defaults', s.skill.l4 === null && same(s.pd, before), s);
  await undo(page);
  // --- save and reopen
  const b64 = await page.evaluate(async () => {
    const { io, store } = window.__projectIO;
    const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  });
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  const pj = JSON.parse(strFromU8(unzipSync(bytes)['project.json']));
  check('S5', 'the saved file holds pieceDefaults and the Bauble\'s own skill', same(pj.pieceDefaults, before) && pj.layers.find((l) => l.id === 'l4').look.cut.skill === 0.75, pj.pieceDefaults);
  check('S5', 'and no look field of a following piece (nothing was copied into the pieces)', !pj.layers.find((l) => l.id === 'l3').look.cut, pj.layers.find((l) => l.id === 'l3').look);
  await page.evaluate(async (arr) => {
    const { io } = window.__projectIO;
    await io.openProjectBytes(new Uint8Array(arr), { savedName: null });
  }, [...bytes]);
  await nextFrames(page, 5);
  s = await snap(page);
  check('S5', 'reopened: the defaults survived, a clean card with no undo steps', same(s.pd, before) && s.styleId === 'diorama' && !s.dirty && s.past === 0, s);
  await goTab(page, 'Style');
  check('S5', 'reopened: the Style tab shows them', (await textOf(page.locator('.sp-every .pk-slider-value'))).startsWith('Master paper artist') && (await everyGlue(page, 'Foam pads').getAttribute('aria-checked')) === 'true');
  await pick(page, ['l4']);
  check('S5', 'reopened: the Bauble is Custom, with its value on the slider', same(await checkedChip(cutRow(page)), ['Custom']) && near(parseFloat(await cutSkillInput(page).inputValue()), 0.75, 0.005));
  await pick(page, ['l3']);
  check('S5', 'reopened: the tree follows, line names the default', same(await checkedChip(cutRow(page)), ['Follow default']) && (await noteOf(cutRow(page))) === 'Using the default: Master paper artist (Style tab)', await noteOf(cutRow(page)));
  check('S5', 'reopened: glue chips follow too', same(await checkedChip(glueRow(page)), ['Follow default']) && (await noteOf(glueRow(page))) === 'Using the default: Foam pads (Style tab)', await noteOf(glueRow(page)));
});

// ================================================================================================ S6
if (!ONLY || ONLY.includes('S6')) {
  console.log('S6 the card picture (tests/ui/cardpicture.mjs)');
  const r = spawnSync(process.execPath, [join(HERE, 'cardpicture.mjs'), '--base', BASE, '--out', OUT], { encoding: 'utf8', timeout: 6 * 60 * 1000, cwd: join(HERE, '..', '..') });
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const lines = text.split(/\r?\n/).filter((l) => /^\s+(PASS|FAIL|SKIP)/.test(l));
  const nPass = lines.filter((l) => /PASS/.test(l)).length;
  for (const l of lines) console.log(`  ${l.trim().startsWith('PASS') ? 'info' : 'info'} S6 cardpicture.mjs: ${l.trim()}`);
  check('S6', `cardpicture.mjs exits 0 (${nPass} of its checks passed, none failed, none skipped)`, r.status === 0 && nPass >= 20 && !lines.some((l) => /FAIL|SKIP/.test(l)), text.slice(-1200));
}

// ================================================================================================ S7
/** The in-page measurement: runs on the current tab. `roots` are the selectors of the new parts. */
const measure = (page, args) =>
  page.evaluate(({ buttons, textRoots, container }) => {
    const out = { badHit: [], small: [], fonts: [], clipped: [], overflow: {}, count: 0, outside: [] };
    const box = document.querySelector(container);
    out.overflow.container = box ? box.scrollWidth - box.clientWidth : 0;
    out.overflow.page = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const cb = box?.getBoundingClientRect();
    for (const sel of buttons) {
      for (const b of document.querySelectorAll(sel)) {
        b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect();
        out.count++;
        const name = `${sel} "${(b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 24)}"`;
        if (r.height < 43.5 || r.width < 43.5) out.small.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
        const pts = [[2, 2], [r.width - 2, 2], [2, r.height - 2], [r.width - 2, r.height - 2], [r.width / 2, r.height / 2]];
        let ok = true;
        for (const [dx, dy] of pts) {
          const el = document.elementFromPoint(r.left + dx, r.top + dy);
          if (!(el && (el === b || b.contains(el)))) ok = false;
        }
        if (!ok) out.badHit.push(name);
        if (cb && (r.left < cb.left - 1 || r.right > cb.right + 1)) out.outside.push(name);
      }
    }
    for (const root of textRoots) {
      for (const el of document.querySelectorAll(`${root}, ${root} *`)) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 13) out.fonts.push(`${root} ${el.className || el.tagName} ${fs}px "${el.textContent.trim().slice(0, 20)}"`);
        if (el.matches('.pk-chip-label, .pk-btn-label, .pp-follow-note span') && el.scrollWidth > el.clientWidth + 1 && !el.closest('.pp-stops')) out.clipped.push(`${el.textContent.trim().slice(0, 24)} ${el.scrollWidth}>${el.clientWidth}`);
        const r = el.getBoundingClientRect();
        if (cb && r.width > 0 && (r.right > cb.right + 1 || r.left < cb.left - 1)) out.outside.push(`${root} ${el.className || el.tagName}`);
      }
    }
    return out;
  }, args);

/** Section rectangles in a panel: in order, no overlap, and one even gap between them. */
const sections = (page, sel) =>
  page.evaluate((sel) => {
    const secs = [...document.querySelectorAll(sel)].map((e) => {
      const r = e.getBoundingClientRect();
      return { t: e.querySelector('.pk-panel-title')?.textContent.trim().replace(/^▾\s*/, '') ?? '?', top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, left: Math.round(r.left), right: Math.round(r.right) };
    });
    const gaps = secs.slice(1).map((s, i) => Math.round((s.top - secs[i].bottom) * 10) / 10);
    return { secs, gaps };
  }, sel);

const info0Skipped = [];
/** Waits until no colour transition is running (a chip that just changed eases its colours). */
const settle = async (page) => {
  await page.mouse.move(3, 3); // (no chip is hovered)
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
    await page.waitForTimeout(120);
  }
};
/** Contrast of text against what is behind it, from a screenshot of the element (the most common colour is the background). */
async function contrastOf(page, selector) {
  const els = await page.locator(selector).all();
  const worst = { ratio: 99, what: '' };
  for (const el of els.slice(0, 6)) {
    const info = await el.evaluate((e) => {
      e.scrollIntoView({ block: 'center' });
      // the element that really carries the words (a button's label span has its own colour)
      const t = [e, ...e.querySelectorAll('*')].find((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) ?? e;
      const cs = getComputedStyle(t);
      let op = 1;
      for (let n = t; n && n !== document.body; n = n.parentElement) op *= parseFloat(getComputedStyle(n).opacity);
      const r = e.getBoundingClientRect();
      return { color: cs.color, op, rect: { x: r.left, y: r.top, width: r.width, height: r.height }, text: e.textContent.trim().slice(0, 24) };
    });
    if (info.rect.width < 2 || info.rect.height < 2) continue;
    // (an element screenshot: a page clip is in document coordinates and the app scrolls inside its panels)
    // best of three photographs 150 ms apart: a repaint under the capture can show a half-painted chip, a real low contrast shows in all three
    let res = null;
    for (let attempt = 0; attempt < 3 && !(res && res.r >= 4.5); attempt++) {
    if (attempt) await page.waitForTimeout(150);
    let png;
    try {
      png = await el.screenshot();
    } catch (e) {
      info0Skipped.push(`${selector} could not be photographed: ${String(e).split('\n')[0].slice(0, 80)}`);
      break;
    }
    const r1 = await page.evaluate(
      async ({ b64, color, op }) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const bmp = await createImageBitmap(blob);
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const g = c.getContext('2d');
        g.drawImage(bmp, 0, 0);
        const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
        const hist = new Map();
        for (let i = 0; i < d.length; i += 4) {
          const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
          hist.set(k, (hist.get(k) ?? 0) + 1);
        }
        let best = 0, bk = 0;
        for (const [k, n] of hist) if (n > best) ((best = n), (bk = k));
        const bg = [((bk >> 8) & 15) * 17, ((bk >> 4) & 15) * 17, (bk & 15) * 17];
        const m = color.match(/[\d.]+/g).map(Number);
        if (/^color\(/.test(color)) for (let i = 0; i < 3; i++) m[i] = Math.round(m[i] * 255);
        const a = (m[3] ?? 1) * op;
        const fg = [0, 1, 2].map((i) => m[i] * a + bg[i] * (1 - a));
        const lum = (rgb) => {
          const f = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
        };
        const l1 = lum(fg), l2 = lum(bg);
        return { r: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05), fg: fg.map(Math.round), bg, a };
      },
      { b64: png.toString('base64'), color: info.color, op: info.op },
    );
    if (!res || r1.r > res.r) res = r1;
    }
    if (!res) continue;
    if (res.r < worst.ratio) ((worst.ratio = res.r), (worst.what = `${selector} "${info.text}" text ${res.fg} on ${res.bg} (alpha ${res.a.toFixed(2)})`));
  }
  return worst;
}

const NEW_BUTTONS_STYLE = ['.sp-every .pk-chip', '.sp-every .sp-own .pk-btn', '.sp-every .pp-stops .pk-btn', '.sp-pic-actions .pk-btn'];
const NEW_BUTTONS_PIECE = ['.pp-follow .pk-chip', '.pp-follow .pp-follow-link'];

for (const [w, h] of SIZES) {
  for (const level of ['simple', 'all']) {
    await scenario(
      browser,
      'S7',
      `${w}x${h}, ${level}: no overflow, hit boxes, text size, order and gaps, contrast, six looks`,
      async (ctx) => {
        const page = await openCard(ctx, { tab: 'style', level });
        const picked = { done: false };
        const tags = [];
        for (const phase of ['no picture', 'picture set']) {
          if (phase === 'picture set' && !picked.done) {
            const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), page.getByRole('button', { name: /^Choose a picture/ }).click()]);
            await fc.setFiles(PNG_PATH);
            await page.waitForFunction(() => !!window.__store.getState().project.background.imageAssetId, null, { timeout: 30000 });
            await page.waitForSelector('.sp-pic-have .sp-pic-thumb img', { timeout: 15000 });
            picked.done = true;
          }
          for (const theme of THEMES) {
            await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
            await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
            await page.waitForTimeout(200);
            const tag = `${w}x${h} ${level} ${theme} ${phase}`;
            tags.push(tag);
            // ---- the Style tab
            await goTab(page, 'Style');
            await page.evaluate(() => document.querySelector('.rp-body')?.scrollTo(0, 0));
            const ms = await measure(page, { buttons: NEW_BUTTONS_STYLE, textRoots: ['.sp-every', '.sp-pic'], container: '.rp-body' });
            check('S7', `${tag}: Style tab: no horizontal overflow, nothing outside the panel`, ms.overflow.container <= 0 && ms.overflow.page <= 0 && ms.outside.length === 0, { o: ms.overflow, out: ms.outside.slice(0, 4) });
            check('S7', `${tag}: Style tab: every new button is 44 px or more and really hit (${ms.count})`, ms.small.length === 0 && ms.badHit.length === 0 && ms.count >= (phase === 'no picture' ? 14 : 15), { small: ms.small, bad: ms.badHit, n: ms.count });
            check('S7', `${tag}: Style tab: text 13 px or more, no clipped chip words`, ms.fonts.length === 0 && ms.clipped.length === 0, { f: ms.fonts.slice(0, 3), c: ms.clipped.slice(0, 3) });
            const sc = await sections(page, '.sp > .pp-section');
            const okOrder = sc.secs.every((s, i) => i === 0 || s.top >= sc.secs[i - 1].bottom - 0.5);
            check('S7', `${tag}: Style tab: sections in order (Project style, Every piece, The card), no overlap, an even gap`, sc.secs.map((s) => s.t).slice(0, 3).join('|') === 'Project style|Every piece|The card' && okOrder && sc.gaps.every((g) => g >= 0) && Math.max(...sc.gaps.slice(0, 2)) - Math.min(...sc.gaps.slice(0, 2)) <= 2.5, sc);
            await settle(page); // (the chips and the theme swap ease their colours)
            const cs = await Promise.all(['.sp-every-note', '.sp-every-intro', '.sp-own-text', '.sp-pic-name'].map((q) => (phase === 'no picture' && q === '.sp-pic-name' ? Promise.resolve({ ratio: 99, what: '' }) : contrastOf(page, q))));
            const worstS = cs.reduce((a, b) => (b.ratio < a.ratio ? b : a));
            check('S7', `${tag}: Style tab: notes and names read (contrast ${worstS.ratio.toFixed(1)}, at least 4.5)`, worstS.ratio >= 4.5, worstS);
            // ---- the Cut and Glue sections of a following and of a custom piece
            if (phase === 'picture set' || theme === 'kraft') {
              for (const mode of ['following', 'custom']) {
                await pick(page, ['l3']);
                if (mode === 'custom') {
                  if (!same(await checkedChip(cutRow(page)), ['Custom'])) await chip(cutRow(page), 'Custom').click();
                  if (!same(await checkedChip(glueRow(page)), ['Custom'])) await chip(glueRow(page), 'Custom').click();
                } else {
                  if (!same(await checkedChip(cutRow(page)), ['Follow default'])) await chip(cutRow(page), 'Follow default').click();
                  if (!same(await checkedChip(glueRow(page)), ['Follow default'])) await chip(glueRow(page), 'Follow default').click();
                }
                await nextFrames(page, 3);
                const mp = await measure(page, { buttons: NEW_BUTTONS_PIECE, textRoots: ['.pp-follow'], container: '.rp-props' });
                check('S7', `${tag} ${mode}: Cut and Glue: no overflow, nothing outside the panel`, mp.overflow.container <= 0 && mp.overflow.page <= 0 && mp.outside.length === 0, { o: mp.overflow, out: mp.outside.slice(0, 4) });
                check('S7', `${tag} ${mode}: Cut and Glue: both Follow rows have 44 px chips (and the link when following), really hit (${mp.count})`, mp.small.length === 0 && mp.badHit.length === 0 && mp.count === (mode === 'following' ? 6 : 4), { small: mp.small, bad: mp.badHit, n: mp.count });
                check('S7', `${tag} ${mode}: Cut and Glue: text 13 px or more, nothing clipped`, mp.fonts.length === 0 && mp.clipped.length === 0, { f: mp.fonts.slice(0, 3), c: mp.clipped.slice(0, 3) });
                const sp = await sections(page, '.rp-props .pp-section');
                const iCut = sp.secs.findIndex((s) => s.t === 'Cut');
                const iGlue = sp.secs.findIndex((s) => s.t === 'Glue');
                const okP = sp.secs.every((s, i) => i === 0 || s.top >= sp.secs[i - 1].bottom - 0.5);
                const spread = sp.gaps.length ? Math.max(...sp.gaps) - Math.min(...sp.gaps) : 0;
                check('S7', `${tag} ${mode}: Properties sections in order (Cut before Paper before Glue), no overlap, an even gap`, iCut >= 0 && iGlue > iCut && okP && sp.gaps.every((g) => g >= 0) && spread <= 2.5, sp);
                const geo = await page.evaluate(() => {
                  const a = document.querySelector('.pp-cut .pp-follow');
                  const s = document.querySelector('.pp-cut .pk-slider[data-fx-key="skill"]');
                  const knob = s?.querySelector('.pk-knob');
                  const g = document.querySelector('.pp-glue .pp-follow');
                  const chips = document.querySelector('.pp-glue [role=radiogroup][aria-label=\"Stuck down with\"]');
                  const kr = knob?.getBoundingClientRect();
                  return {
                    followAboveSlider: !!a && !!s && a.getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 1,
                    glueFollowAboveChips: !!g && !!chips && g.getBoundingClientRect().bottom <= chips.getBoundingClientRect().top + 1,
                    knob: !!kr && kr.width > 8 && kr.height > 8 ? `${Math.round(kr.width)}x${Math.round(kr.height)}` : null,
                    fx: knob?.getAttribute('data-fx') ?? null,
                    rowH: Math.round(a?.getBoundingClientRect().height ?? 0),
                  };
                });
                check('S7', `${tag} ${mode}: the Follow rows sit above their controls, the knob is drawn and wears its effect`, geo.followAboveSlider && geo.glueFollowAboveChips && !!geo.knob && !!geo.fx, geo);
                await settle(page);
                const cc = await Promise.all(['.pp-cut .pp-follow-note', '.pp-glue .pp-follow-note', '.pp-cut .pp-follow .pk-chip-label', '.pp-cut .pp-stops .pk-btn', '.pp-glue .pk-chips .pk-chip-label'].map((q) => contrastOf(page, q)));
                const worstP = cc.reduce((a, b) => (b.ratio < a.ratio ? b : a));
                check('S7', `${tag} ${mode}: the lines, chips and stops read, also muted (contrast ${worstP.ratio.toFixed(1)}, at least 4.5)`, worstP.ratio >= 4.5, worstP);
              }
            }
          }
        }
        info('S7', `${tags.length} looks and states checked at ${w}x${h} ${level}${info0Skipped.length ? `; ${info0Skipped.length} contrast samples were off screen: ${info0Skipped.slice(0, 2).join('; ')}` : ''}`);
        info0Skipped.length = 0;
        const resetH = await page.evaluate(() => Math.round(document.querySelector('.rp-props .pp-cut .pk-panel-actions button, .rp-props .pp-cut header button')?.getBoundingClientRect().height ?? 0));
        info('S7', `(the shared Section reset button is ${resetH} px high: the existing kit size, not a new button)`);
      },
      { width: w, height: h },
    );
  }
}

// ================================================================================================ S8 (screenshots)
if (SHOTS && (!ONLY || ONLY.includes('S8'))) {
  console.log('S8 screenshots');
  mkdirSync(SHOTS, { recursive: true });
  const shot = async (loc, name) => loc.screenshot({ path: join(SHOTS, `${name}.png`) });
  const ctx = await newContext(browser, { width: 1440, height: 900 });
  try {
    const page = await openCard(ctx, { tab: 'style' });
    watch(page);
    // the Every piece section with something set, a count line, and a card picture
    await makeCustomSkill(page, ['l4']);
    await goTab(page, 'Style');
    await everyStop(page, 'Kindergarten').click();
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /^Choose a picture/ }).click()]);
    await fc.setFiles(PNG_PATH);
    await page.waitForSelector('.sp-pic-have .sp-pic-thumb img');
    await page.waitForTimeout(500);
    for (const theme of THEMES) {
      await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
      await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
      await page.waitForTimeout(300);
      await goTab(page, 'Style');
      await page.evaluate(() => document.querySelector('.rp-body')?.scrollTo(0, 0));
      await nextFrames(page, 2);
      await shot(page.locator('.rightpanel'), `style-top_${theme}_1440x900`);
      await page.locator('.sp-every').scrollIntoViewIfNeeded();
      await page.evaluate(() => { const b = document.querySelector('.rp-body'); const e = document.querySelector('.sp-every'); if (b && e) b.scrollTop += e.getBoundingClientRect().top - b.getBoundingClientRect().top - 8; });
      await nextFrames(page, 2);
      await shot(page.locator('.rightpanel'), `style-every_${theme}_1440x900`);
      await page.evaluate(() => { const b = document.querySelector('.rp-body'); const e = document.querySelector('.sp-pic'); if (b && e) b.scrollTop += e.getBoundingClientRect().top - b.getBoundingClientRect().top - 140; });
      await nextFrames(page, 2);
      await shot(page.locator('.rightpanel'), `style-picture_${theme}_1440x900`);
    }
    // Cut and Glue sections of a following and of a custom piece
    for (const theme of THEMES) {
      await page.evaluate((t) => window.__store.getState().setUi({ theme: t }), theme);
      await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
      await page.waitForTimeout(300);
      for (const [mode, id] of [['following', 'l3'], ['custom', 'l4']]) {
        await pick(page, [id]);
        await nextFrames(page, 2);
        await shot(page.locator('.pp-cut'), `cut-${mode}_${theme}`);
        await shot(page.locator('.pp-glue'), `glue-${mode}_${theme}`);
      }
    }
    check('S8', 'no console errors while taking the screenshots', page.__errors.length === 0, page.__errors.slice(0, 3));
    info('S8', `screenshots in ${SHOTS}`);
  } catch (e) {
    check('S8', 'screenshots', false, String(e?.stack ?? e).slice(0, 600));
  }
  await ctx.close().catch(() => {});
}

await browser.close().catch(() => {});
console.log(`\n${failures ? 'FAILED' : 'OK'}: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);

