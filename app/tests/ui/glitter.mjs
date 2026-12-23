#!/usr/bin/env node
/**
 * End-to-end checks of the glitter tool in the real app (headless Edge). Design: docs/GLITTER.md (section 1, "The first
 * slice"; lane G4 of its build order). Requirements: GLU-076 to GLU-081 and U031 / U068 of docs/REQUIREMENTS.md.
 *
 *   node tests/ui/glitter.mjs [--headed] [--only G1,G2,...] [--shots <dir>] [--base http://localhost:5173]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (dev hooks window.__store, window.__engine,
 * window.__toolPrefs, window.__projectIO) and the demo card (?demo=1&ids=fixed). Prints PASS, FAIL or SKIP per check and a
 * count; exit code 1 on any FAIL (a SKIP is never a failure). Each scenario opens its own fresh browser context; the Vite
 * HMR websocket is cut (other work edits files while this runs); AI calls answer 503; project writes are refused; every
 * page error and console error is a failure. Everything is driven with the real mouse and keyboard.
 *
 * The owner's sentence (U031): "Place glue first, then pour glitter, and blow it off towards the top of the screen.
 * Mostly the part with glue will be the only part with glitter, but some glitter remains other places and glitter also
 * gets caught on seams between layers."
 *
 *   G1  the tool: J and the toolbar button, three steps in order, hints, no glitter yet
 *   G2  the sentence: glue, pour, blow (button and B), asserted on the stored deposit (share on glue, drift to the top,
 *       strays, seams), one undo step per pour and per blow with plain labels, undo and redo exact, save and reopen
 *   G3  the Layers list: the glitter row, its row actions, restack, Properties, Remove glitter
 *   G4  Simple and All: what each level shows, every control declares its level
 *   G5  the five skill levels: the stored skill, strays fall with skill
 *   G6  the choices: colour, flake size, strength, Cover all glue, hold still, no glue, nothing to blow
 *   G7  drawing (SKIPPED until the Renderer hunk of docs/GLITTER.md 1.10 is in the repo)
 *   G8  six looks x 1440x900 and 1024x700 x Simple and All: no overflow, text 13 px, buttons 44 px, no console errors
 *   G9  a card without glitter is unchanged (the byte identity gate itself is `npm run zoom:identity`)
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { settleGpu } from '../zoom/lib.mjs';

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
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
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
let skips = 0;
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
const skip = (g, name, why) => {
  skips++;
  console.log(`  SKIP ${g} ${name} (${why})`);
};
const info = (g, text) => console.log(`  info ${g} ${text}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fix = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : String(v));

// ------------------------------------------------------------------------------------------------ browser helpers
const NOISE = /Failed to load resource|ERR_CONNECTION|favicon|\/api\//;

async function newContext(browser, { width = 1440, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by the glitter e2e"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"project writes blocked by the glitter e2e"}' })));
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

/** Opens the demo card (level 'all' | 'simple', a look) and waits until it is drawn. */
async function openCard(ctx, opts = {}) {
  const { level = 'all', theme = 'kraft', tab = 'layers', idle = true } = opts;
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    watch(page);
    try {
      const q = new URLSearchParams({ demo: '1', ids: 'fixed', level, theme, tab });
      await page.goto(`${BASE}/?${q}`, { waitUntil: 'load', timeout: 90000 });
      await page.waitForFunction(
        () => {
          const s = window.__store?.getState();
          return !!(s && window.__engine && window.__toolPrefs && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
        },
        null,
        { timeout: 120000 },
      );
      await page.waitForSelector('.lp-list [role=treeitem]');
      const later = await page.$('.pp-restore .pp-x');
      if (later) await later.click().catch(() => {});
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

// ------------------------------------------------------------------------------------------------ glitter helpers
/** Everything the checks read from the app, in one round trip. */
const snap = (page) =>
  page.evaluate(() => {
    const s = window.__store.getState();
    const p = s.project;
    const tp = window.__toolPrefs.getState();
    return {
      tool: s.ui.tool,
      status: s.ui.status,
      past: s.past.map((e) => e.label),
      future: s.future.length,
      sel: s.selection.slice(),
      order: p.layers.map((l) => `${l.kind}${l.kind === 'glue' ? ':' + l.glue : ''}`),
      ids: p.layers.map((l) => l.id),
      glitter: p.layers.filter((l) => l.kind === 'glitter').map((l) => JSON.parse(JSON.stringify(l))),
      glueCount: p.layers.filter((l) => l.kind === 'glue').length,
      glitterAssets: Object.keys(p.assets).filter((k) => p.assets[k].kind === 'glitter'),
      busy: tp.glitterBusy,
      step: tp.glitterStep,
      dirty: s.dirty,
      id: p.id,
    };
  });
/** The whole card as one string: layers and assets (no timestamps), to compare two states exactly. */
const proj = (page) => page.evaluate(() => { const p = window.__store.getState().project; return JSON.stringify({ layers: p.layers, assets: p.assets, groups: p.groups ?? null }); });

/** Card millimetres to a screen point. */
const mmToScreen = (page, mx, my) =>
  page.evaluate(
    ([mx, my]) => {
      const s = window.__store.getState();
      const { dpi } = s.project.canvas;
      const c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect();
      const { zoom, panX, panY } = s.ui;
      return [c.left + panX + ((mx * dpi) / 25.4) * zoom, c.top + panY + ((my * dpi) / 25.4) * zoom];
    },
    [mx, my],
  );
const cardMm = (page) => page.evaluate(() => { const c = window.__store.getState().project.canvas; return { w: (c.widthPx * 25.4) / c.dpi, h: (c.heightPx * 25.4) / c.dpi }; });

/** A real mouse drag along card-mm points; hold: ms to rest at the end before the button goes up. */
async function dragMm(page, pts, { hold = 0, steps = 3 } = {}) {
  const sp = [];
  for (const [x, y] of pts) sp.push(await mmToScreen(page, x, y));
  await page.mouse.move(sp[0][0], sp[0][1]);
  await page.mouse.down();
  for (let i = 1; i < sp.length; i++) await page.mouse.move(sp[i][0], sp[i][1], { steps });
  if (hold) await sleep(hold);
  await page.mouse.up();
}
/** A wavy horizontal line across the card at `fy` (share of the card height) from fx0 to fx1. */
const lineAt = (card, fy, fx0 = 0.2, fx1 = 0.8, n = 8) => Array.from({ length: n + 1 }, (_, i) => [card.w * (fx0 + ((fx1 - fx0) * i) / n), card.h * fy + Math.sin(i / 1.5) * 1.5]);

async function jobDone(page, timeout = 60000) {
  await page.waitForFunction(() => window.__toolPrefs.getState().glitterBusy === null, null, { timeout, polling: 50 });
  await nextFrames(page, 2);
}
const step = (page, name) => page.getByRole('radio', { name, exact: true }).click();
const press = async (page, k, n = 3) => {
  await page.keyboard.press(k);
  await nextFrames(page, n);
};

/**
 * Reads a deposit from the app and measures it (in the page, with the app's own decoder): held, loose, caught, the loose
 * flakes by 10 mm band from the top, and the share of the held flakes that lie on the glue of the card.
 */
const analyse = (page, layerIndex = 0) =>
  page.evaluate(
    async ([layerIndex]) => {
      const { assets, store } = window.__projectIO;
      const p = store.useStore.getState().project;
      const l = p.layers.filter((x) => x.kind === 'glitter')[layerIndex];
      if (!l || !l.depositId) return null;
      const blob = assets.getAssetBlob(l.depositId);
      if (!blob) return { missing: true };
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const fmt = await import('/src/glitter/deposit/format.ts');
      const d = fmt.decodeDeposit(bytes);
      const c = fmt.depositCounts(d);
      // glue strokes in card mm
      const mm = (v) => (v * 25.4) / p.canvas.dpi;
      const segs = [];
      for (const g of p.layers) {
        if (g.kind !== 'glue' || !g.visible) continue;
        for (const s of g.strokes) {
          const pts = s.points.map(([x, y]) => [mm(x * g.transform.scale + g.transform.x), mm(y * g.transform.scale + g.transform.y)]);
          const r = (s.widthMm * g.transform.scale) / 2;
          if (pts.length === 1) segs.push([pts[0][0], pts[0][1], pts[0][0], pts[0][1], r]);
          for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], r]);
        }
      }
      const near = (x, y, slack) => {
        for (const [ax, ay, bx, by, r] of segs) {
          const dx = bx - ax;
          const dy = by - ay;
          const l2 = dx * dx + dy * dy;
          const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
          if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= r + slack) return true;
        }
        return false;
      };
      const band = new Array(Math.ceil(d.hMm / 10)).fill(0);
      let heldN = 0;
      let heldOn = 0;
      let looseN = 0;
      let sumY = 0;
      let maxY = 0;
      let minY = 1e9;
      for (const lat of d.lattices) {
        for (let j = 0; j < lat.h; j++) {
          for (let i = 0; i < lat.w; i++) {
            const b = lat.data[j * lat.w + i];
            if (!b) continue;
            const y = (j + 0.5) * lat.pitchMm;
            const x = (i + 0.5) * lat.pitchMm;
            if (b & 1) {
              heldN++;
              if (heldN % 7 === 0 && near(x, y, lat.pitchMm * 1.5)) heldOn++;
            }
            const loose = (b >> 2) & 7;
            if (loose) {
              band[Math.min(band.length - 1, Math.floor(y / 10))] += loose;
              looseN += loose;
              sumY += loose * y;
              maxY = Math.max(maxY, y);
              minY = Math.min(minY, y);
            }
          }
        }
      }
      return {
        id: l.depositId,
        size: bytes.length,
        held: c.held,
        loose: c.loose,
        caught: c.caught,
        offCard: d.offCard,
        heldOnGlueShare: heldN ? heldOn / Math.ceil(heldN / 7) : 1,
        band,
        looseN,
        meanY: looseN ? sumY / looseN : 0,
        maxY,
        minY: looseN ? minY : 0,
        cardH: d.hMm,
        stats: l.stats,
        lattices: d.lattices.length,
      };
    },
    [layerIndex],
  );

const bytesOfDeposit = (page, id) =>
  page.evaluate(async (id) => {
    const b = window.__projectIO.assets.getAssetBlob(id);
    if (!b) return null;
    const a = new Uint8Array(await b.arrayBuffer());
    let bin = '';
    for (let i = 0; i < a.length; i += 0x8000) bin += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(bin);
  }, id);

/** Saves the card as a project file (bytes in Node). */
async function saveBytes(page) {
  const b64 = await page.evaluate(async () => {
    const { io, store } = window.__projectIO;
    const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  });
  return new Uint8Array(Buffer.from(b64, 'base64'));
}
const reopen = (page, bytes) =>
  page.evaluate(async (arr) => {
    const { io, store } = window.__projectIO;
    await io.openProjectBytes(new Uint8Array(arr), { savedName: null });
    const s = store.useStore.getState();
    return { status: s.ui.status, past: s.past.length, dirty: s.dirty };
  }, [...bytes]);

/** Does the repository draw glitter yet? (the Renderer hunk of docs/GLITTER.md 1.10) */
const drawsGlitter = (page) => page.evaluate(async () => (await (await fetch('/src/render/Renderer.ts')).text()).includes('drawGlitterLayer'));

// ------------------------------------------------------------------------------------------------ the run
const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
process.on('exit', () => void browser.close().catch(() => {}));

// ================================================================================================ G1
await scenario(browser, 'G1', 'the tool: J and the toolbar button, the three steps, the hints', async (ctx) => {
  const page = await openCard(ctx);
  let s = await snap(page);
  check('G1', 'the demo card starts with no glitter layer, no deposit asset, a clean undo stack', s.glitter.length === 0 && s.glitterAssets.length === 0 && s.past.length === 0 && !s.dirty, s);
  await page.keyboard.press('j');
  await nextFrames(page, 3);
  s = await snap(page);
  check('G1', 'J picks the glitter tool', s.tool === 'glitter', s.tool);
  check('G1', 'the status line says what to do, in plain words, naming the B key', /glue/i.test(s.status) && /blow/i.test(s.status) && /\(press B\)/.test(s.status), s.status);
  // the flyout: three steps, in order, as a checklist; nothing is ticked yet except none
  const radios = await page.locator('.tb-flyout [role=radiogroup][aria-label=Steps] [role=radio]').allInnerTexts();
  check('G1', 'the flyout has the three steps in order: Glue, Pour, Blow', same(radios.map((t) => t.trim()), ['Glue', 'Pour', 'Blow']), radios);
  check('G1', 'the first step is the open one', (await page.locator('.tb-flyout [role=radiogroup][aria-label=Steps] [role=radio][aria-checked=true]').innerText()).trim() === 'Glue');
  const hint = await page.locator('.tb-flyout .tb-hint').innerText();
  check('G1', 'the Glue step says what to do in one plain sentence', /Paint glue/.test(hint) && /\.$/.test(hint.trim()), hint);
  await step(page, 'Pour');
  check('G1', 'the Pour step hint says to drag along the glue and hold still for more', /Drag along the glue/.test(await page.locator('.tb-flyout .tb-hint').innerText()));
  await step(page, 'Blow');
  check('G1', 'the Blow step hint says towards the top', /towards the top/.test(await page.locator('.tb-flyout .tb-hint').innerText()));
  s = await snap(page);
  check('G1', 'moving between steps never changed the card (no undo step, not dirty)', s.past.length === 0 && !s.dirty && s.glitter.length === 0, s.past);
  check('G1', 'no step moved by itself: the picked step is the last one clicked', s.step === 'blow', s.step);
  // the toolbar button: pick another tool, then click the glitter button
  await page.keyboard.press('v');
  await nextFrames(page, 2);
  check('G1', 'V goes back to Select (the flyout closes)', (await snap(page)).tool === 'select' && (await page.locator('.tb-flyout').count()) === 0);
  const btn = page.getByRole('button', { name: /^Glitter: glue, pour, blow \(J\)/ });
  check('G1', 'the glitter button is in the tool strip, 44 px or more', (await btn.count()) === 1 && (await btn.boundingBox()).height >= 44 && (await btn.boundingBox()).width >= 44, await btn.count());
  await btn.click();
  await nextFrames(page, 2);
  check('G1', 'clicking the button picks the tool and opens its flyout', (await snap(page)).tool === 'glitter' && (await page.locator('.tb-flyout').count()) === 1);
  // B with nothing on the card
  await page.keyboard.press('b');
  await nextFrames(page, 3);
  s = await snap(page);
  check('G1', 'B with no glitter on the card says so and leaves no undo step', /no glitter on the card yet/i.test(s.status) && s.past.length === 0, `${s.status} ${s.past}`);
  check('G1', 'B moved the checklist to the Blow step (the person asked for it)', s.step === 'blow', s.step);
});

// The exported PNG is pixel-steady (the working view in the browser is not), so the drawing is compared through exports.
// ONE export taken right after a step (Undo, Redo, reopening) is already final: Engine.whenIdle starts the decode of any
// visible deposit that is not in memory and waits for it, and the draw uploads the texture in the same frame.
// With `tag` the decoded pixels are kept in the page too (window.__px[tag]) for pixelDiff.
const pixelDiff = (page, a, b) => page.evaluate(([a, b]) => {
  const A = window.__px[a], B = window.__px[b];
  let n = 0, big = 0, max = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    let m = 0;
    for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(A.data[i + c] - B.data[i + c]));
    if (m) { n++; max = Math.max(max, m); if (m > 2) big++; }
  }
  return { px: n, big, max, total: A.width * A.height };
}, [a, b]);
// Two exports of ONE state: equal up to the GPU driver's noise (2 LSB at most, in under 0.2 % of the pixels).
// The driver's float noise: under 0.2 % of the pixels move at all, and the few on the glitter edge catches / edge shadow (steep
// functions) may move by 3 to 4 LSB (measured: two exports of ONE unchanged state differ by exactly as much as the compared pair
// does), so up to 0.01 % of the pixels (about 20 of 200000) may differ by more than 2 LSB, none by more than 8. A stale frame
// moves thousands of pixels by far more.
const noise = (d) => d.big <= d.total * 0.0001 && d.max <= 8 && d.px <= d.total * 0.002;
const expHash = (page, tag) => page.evaluate(async (tag) => {
  const b = await window.__engine.exportPng(0.25);
  if (tag) { const bm = await createImageBitmap(b); const c = new OffscreenCanvas(bm.width, bm.height); const x = c.getContext('2d'); x.drawImage(bm, 0, 0); (window.__px ??= {})[tag] = x.getImageData(0, 0, bm.width, bm.height); }
  const d = new Uint8Array(await b.arrayBuffer());
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', d));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
}, tag);
// ================================================================================================ G2
await scenario(browser, 'G2', 'the sentence: glue, pour, blow towards the top; undo, redo, save, reopen', async (ctx) => {
  const page = await openCard(ctx);
  const card = await cardMm(page);
  const base = await snap(page);
  const drew = await drawsGlitter(page);
  const shot = async (name) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `g2-${name}.png`) });
  };

  // --- 1. glue first
  await page.keyboard.press('j');
  await nextFrames(page, 2);
  const glue = lineAt(card, 0.265);
  await dragMm(page, glue, { steps: 4 });
  await nextFrames(page, 4);
  let s = await snap(page);
  check('G2', 'glue first: one smear is one new glue layer of white glue and one undo step', s.glueCount === base.glueCount + 1 && s.order.at(-1) === 'glue:pva' && s.past.length === 1, `${s.order} ${s.past}`);
  info('G2', `undo label of the glue step: "${s.past.at(-1)}"`);
  check('G2', 'the glue is not glitter: no glitter layer yet', s.glitter.length === 0);
  const glueState = await proj(page);
  await shot('1-glue');

  // --- 2. pour along the glue
  await step(page, 'Pour');
  await dragMm(page, glue, { steps: 4 });
  await jobDone(page);
  s = await snap(page);
  check('G2', 'one pour is exactly one new undo step, labelled "Pour glitter"', s.past.length === 2 && s.past.at(-1) === 'Pour glitter', s.past);
  check('G2', 'a glitter layer was added on top of the stack and is picked', s.glitter.length === 1 && s.order.at(-1) === 'glitter' && same(s.sel, [s.glitter[0].id]), `${s.order.at(-1)} ${s.sel}`);
  const g1 = s.glitter[0];
  // Amount is the slider's 2 plus a little for every moment the pointer rests (the held-still bonus of G6), so a slow machine
  // (measured 2.06 under load) stores a hair more than 2.
  check('G2', 'its recipe holds the pour:gold, Fine, Amount 2, Stream 10, a path of at most 128 points, the card skill', g1.actions.length === 1 && g1.actions[0].k === 'pour' && g1.actions[0].ink === 'gold' && g1.actions[0].size === 'fine' && g1.actions[0].amount >= 2 && g1.actions[0].amount <= 2.5 &&g1.actions[0].streamMm === 10 && g1.actions[0].path.length >= 2 && g1.actions[0].path.length <= 128 && g1.actions[0].skill >= 0 && g1.actions[0].skill <= 1, g1.actions);
  check('G2', 'the status line says the pour is done and points at Blow', /Glitter poured/.test(s.status) && /Blow \(B\)/.test(s.status), s.status);
  check('G2', 'the deposit is one glitter asset with the content-hash id', s.glitterAssets.length === 1 && s.glitterAssets[0] === g1.depositId && /^gd[0-9a-f]{16}$/.test(g1.depositId), `${s.glitterAssets} ${g1.depositId}`);
  const a1 = await analyse(page);
  info('G2', `after the pour: held ${a1.held}, loose ${a1.loose}, caught ${a1.caught}; held on the glue ${fix(a1.heldOnGlueShare * 100, 1)} %; deposit ${a1.size} bytes; action skill ${g1.actions[0].skill}`);
  check('G2', 'mostly on the glue: at least 98 % of the held flakes lie on the glue', a1.heldOnGlueShare >= 0.98, a1.heldOnGlueShare);
  check('G2', 'the glue holds glitter, and a good deal more lies loose on the card (the excess a blow removes)', a1.held > 2000 && a1.loose > 1000, `${a1.held} ${a1.loose}`);
  const pourState = await proj(page);
  await shot('2-poured');

  // --- 3. blow, with the button, towards the top
  await step(page, 'Blow');
  // the "Blowing..." line within 100 ms of the press: watch the store, then press the real button
  await page.evaluate(() => {
    window.__blowLog = [];
    window.__blowUnsub = window.__store.subscribe((st, prev) => {
      if (st.ui.status !== prev.ui.status) window.__blowLog.push([performance.now(), st.ui.status]);
    });
    document.addEventListener('pointerdown', () => void (window.__pressAt = performance.now()), { capture: true, once: true });
  });
  await page.getByRole('button', { name: 'Blow', exact: true }).click();
  await jobDone(page);
  const log = await page.evaluate(() => {
    window.__blowUnsub();
    return { press: window.__pressAt, log: window.__blowLog };
  });
  const blowing = log.log.find(([, t]) => t === 'Blowing...');
  check('G2', 'the "Blowing..." line shows within 100 ms of the press', !!blowing && blowing[0] - log.press <= 100, `${blowing ? fix(blowing[0] - log.press, 1) : 'never'} ms ${JSON.stringify(log.log.map((l) => l[1]))}`);
  s = await snap(page);
  check('G2', 'one blow is exactly one new undo step, labelled "Blow"', s.past.length === 3 && s.past.at(-1) === 'Blow', s.past);
  check('G2', 'the blow went into the same layer (recipe: pour, blow)', s.glitter.length === 1 && same(s.glitter[0].actions.map((a) => a.k), ['pour', 'blow']) && s.glitter[0].actions[1].strength === 'normal' && s.glitter[0].actions[1].dirDeg === 0, s.glitter[0].actions);
  check('G2', 'the old deposit record was replaced, not kept (one deposit asset)', s.glitterAssets.length === 1 && s.glitterAssets[0] === s.glitter[0].depositId && s.glitterAssets[0] !== g1.depositId);
  const a2 = await analyse(page);
  const retention = a2.loose / a1.loose;
  info('G2', `after the blow: held ${a2.held}, loose ${a2.loose} (${fix(retention * 100, 1)} % of the ${a1.loose} loose before), caught at seams ${a2.caught}, off the card ${a2.offCard}`);
  check('G2', 'mostly the part with glue: the glue keeps its glitter (held does not fall) and the share of glitter that is stuck is at least 60 %', a2.held >= a1.held && a2.held / (a2.held + a2.loose) >= 0.6, `${a1.held} -> ${a2.held}; share ${fix(a2.held / (a2.held + a2.loose))}`);
  check('G2', 'the blow took most of the loose glitter off (at most a fifth of it stays)', retention <= 0.2, retention);
  check('G2', 'some glitter remains in other places: strays are still on the card', a2.loose > 0 && a2.looseN > 0, a2.loose);
  check('G2', 'the blown glitter left through the top edge of the card (counted as off the card)', a2.offCard > 0 && s.glitter[0].stats.offCard === a2.offCard, `${a2.offCard} ${JSON.stringify(s.glitter[0].stats)}`);
  // towards the top: no loose glitter lies lower than where the pour left it, and the glitter that moved is above the glue
  info('G2', `loose flakes by 10 mm band from the top: before ${JSON.stringify(a1.band)} after ${JSON.stringify(a2.band)}`);
  check('G2', 'towards the top: the lowest loose flake after the blow is not lower than before (nothing was blown down the card)', a2.maxY <= a1.maxY + 0.6, `${fix(a1.maxY)} -> ${fix(a2.maxY)}`);
  const below = (a, from) => a.band.slice(Math.ceil(from / 10)).reduce((x, y) => x + y, 0);
  check('G2', 'towards the top: nothing loose lies in the lower part of the card that was clear before, and the loose flakes that remain sit higher on average', below(a2, a1.maxY + 1) === 0 && a2.meanY < a1.meanY, `${fix(a1.meanY)} -> ${fix(a2.meanY)}`);
  info('G2', `mean y of the loose flakes: ${fix(a1.meanY)} mm before, ${fix(a2.meanY)} mm after (the card is ${fix(a1.cardH)} mm high; the top is y = 0)`);
  const blowState = await proj(page);
  await shot('3-blown');

  // --- 4. seams: pour under the lettering, wide, then blow: flakes pile against the edge of the pieces above
  await step(page, 'Pour');
  const lower = lineAt(card, 0.935, 0.12, 0.88);
  await dragMm(page, lower, { steps: 4 });
  await jobDone(page);
  s = await snap(page);
  check('G2', 'a second pour goes into the same glitter layer (the topmost layer is glitter): still one glitter layer, 4 steps', s.glitter.length === 1 && s.past.length === 4 && s.past.at(-1) === 'Pour glitter', `${s.glitter.length} ${s.past}`);
  check('G2', 'the recipe now holds pour, blow, pour', same(s.glitter[0].actions.map((a) => a.k), ['pour', 'blow', 'pour']), s.glitter[0].actions.map((a) => a.k));
  const caughtBefore = (await analyse(page)).caught;
  await page.keyboard.press('b');
  await jobDone(page);
  s = await snap(page);
  check('G2', 'B blows (and opens the Blow step): one more step labelled "Blow"', s.past.length === 5 && s.past.at(-1) === 'Blow' && s.step === 'blow', `${s.past} ${s.step}`);
  const a3 = await analyse(page);
  info('G2', `seams: caught at seams ${caughtBefore} before, ${a3.caught} after; loose ${a3.loose}; off the card ${a3.offCard}`);
  check('G2', 'glitter gets caught on the seams between layers: flakes stay at the edge of the pieces it was blown against', a3.caught > 0 && s.glitter[0].stats.seam === a3.caught, `${a3.caught} ${JSON.stringify(s.glitter[0].stats)}`);
  const finalState = await proj(page);
  await shot('4-seams');

  // --- 5. undo and redo are exact, one step at a time, with the real keys
  // The exports below are compared byte for byte at 0.25: bring the GPU driver to its steady code variant first (its
  // transient variants differ in 1 LSB of ~60 pixels, tests/diag/render-state.mjs), at the scale and with the cards glitter.
  if (drew) await settleGpu(page, { scale: 0.25, renders: 30, pauseMs: 1500 });
  const pngFinal = drew ? await expHash(page, 'final') : null;
  await press(page, 'Control+z', 4);
  s = await snap(page);
  check('G2', 'Ctrl+Z undoes the second blow exactly (the second pour is back, the deposit asset is back)', (await proj(page)) !== finalState && s.past.length === 4 && /^Undid: Blow$/.test(s.status), `${s.past.length} ${s.status}`);
  await press(page, 'Control+z', 4);
  check('G2', 'Ctrl+Z again: back to the first blow exactly', (await proj(page)) === blowState && /^Undid: Pour glitter$/.test((await snap(page)).status), (await snap(page)).status);
  await press(page, 'Control+z', 4);
  check('G2', 'Ctrl+Z again: back to the first pour exactly', (await proj(page)) === pourState && /^Undid: Blow$/.test((await snap(page)).status));
  await press(page, 'Control+z', 4);
  s = await snap(page);
  check('G2', 'Ctrl+Z again: back to the glue exactly, no glitter layer and no deposit asset', (await proj(page)) === glueState && s.glitter.length === 0 && s.glitterAssets.length === 0 && /^Undid: Pour glitter$/.test(s.status), `${s.glitter.length} ${s.glitterAssets.length} ${s.status}`);
  for (const [i, want] of [pourState, blowState].entries()) {
    await press(page, 'Control+Shift+z', 4);
    check('G2', `Ctrl+Shift+Z redoes ${i === 0 ? 'the pour' : 'the blow'} exactly`, (await proj(page)) === want);
  }
  await press(page, 'Control+Shift+z', 4);
  await press(page, 'Control+Shift+z', 4);
  s = await snap(page);
  check('G2', 'redone all the way: the card is exactly as it was and the redo list is empty', (await proj(page)) === finalState && s.future === 0 && s.past.length === 5, `${s.future} ${s.past.length}`);
  const depAfterRedo = (await analyse(page)).id;
  if (drew) {
    const pngRedone = await expHash(page, 'redone');
    // The one export is final when it equals the picture from before the Undos. The GPU driver's own float variants move
    // ~60 of 200000 pixels by 1 (rarely 2) LSB between exports of the SAME state (tests/diag/render-state.mjs), so this bound is 2 LSB
    // in under 0.2 % of the pixels; a stale frame (glitter missing or the old deposit) moves thousands of pixels by far more.
    const d = await pixelDiff(page, 'final', 'redone');
    info('G2', `one export after the last Redo vs before the Undos: ${d.px} px differ (${d.big} by more than 2 LSB), max ${d.max}, of ${d.total}`);
    check('G2', 'ONE export taken right after the last Redo is the picture from before the Undos (no earlier frame, no second export needed)', noise(d), JSON.stringify(d));
    // diagnostic: a second export of the SAME state shows the driver's own noise floor (the edge catches of the glitter and the edge
    // shadow are steep functions of the pixel, so a few pixels move by 3 to 4 LSB between two exports of one state)
    await expHash(page, 'redone2');
    const dn = await pixelDiff(page, 'redone', 'redone2');
    info('G2', `a second export of the same state vs the first: ${dn.px} px differ (${dn.big} by more than 2 LSB), max ${dn.max}`);
  }

  // the picture before saving (drawn glitter only)
  await page.keyboard.press('v');
  await renderIdle(page);
  const pngBefore = drew ? await expHash(page, 'before') : null;
  // --- 6. save, reopen: identical
  const bytes = await saveBytes(page);
  const files = unzipSync(bytes);
  const pj = JSON.parse(strFromU8(files['project.json']));
  const gl = pj.layers.find((l) => l.kind === 'glitter');
  const key = Object.keys(files).find((k) => /^assets\/gd[0-9a-f]{16}\.glitter$/.test(k));
  check('G2', 'the saved file has the glitter layer and one deposit file named by its id', !!gl && !!key && key === `assets/${gl.depositId}.glitter` && gl.depositId === depAfterRedo, `${key} ${gl?.depositId}`);
  check('G2', 'the saved file keeps the whole recipe (pour, blow, pour, blow) and the counts', gl && same(gl.actions.map((a) => a.k), ['pour', 'blow', 'pour', 'blow']) && gl.stats.held > 0, gl?.actions?.map((a) => a.k));
  info('G2', `saved: deposit file ${files[key]?.length} bytes (deflated), project.json ${files['project.json'].length} bytes`);
  const before = { glitter: (await snap(page)).glitter, dep: await bytesOfDeposit(page, depAfterRedo) };
  const r = await reopen(page, bytes);
  await nextFrames(page, 4);
  const after = { glitter: (await snap(page)).glitter, dep: await bytesOfDeposit(page, depAfterRedo) };
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
  after.glitter = canon(after.glitter);
  before.glitter = canon(before.glitter);
  const ja = JSON.stringify(after.glitter[0]);
  const jb = JSON.stringify(before.glitter[0]);
  let di = 0;
  while (di < ja.length && ja[di] === jb[di]) di++;
  check('G2', 'reopening gives the same glitter layer (recipe, counts, deposit id) and the same deposit bytes', same(after.glitter, before.glitter) && after.dep === before.dep && after.dep !== null, `${after.glitter.length} ${after.dep === before.dep} after ...${ja.slice(Math.max(0, di - 40), di + 80)} before ...${jb.slice(Math.max(0, di - 40), di + 80)}`);
  check('G2', 'the reopened card is clean: no problems reported, no undo steps', !/problem/i.test(r.status) && r.past === 0 && !r.dirty, `${r.status} ${r.past}`);
  const again = await saveBytes(page);
  const files2 = unzipSync(again);
  check('G2', 'saving again writes the same deposit bytes (a second round trip changes nothing)', files2[key] && files[key] && Buffer.compare(Buffer.from(files2[key]), Buffer.from(files[key])) === 0);

  // --- 7. drawing
  if (!drew) {
    skip('G2', 'the glitter shows on the card after the pour, and the picture is the same after undo, redo and reopen', 'the Renderer.ts hunk (docs/GLITTER.md 1.10) is not in the repository yet: glitter is stored, listed and undoable but not drawn');
    skip('G2', 'the exported PNG at 300 dpi is byte-identical after pour, blow, undo, redo and after save and reopen', 'not drawn yet, same reason');
  } else {
    await page.keyboard.press('v');
    await renderIdle(page);
    const pngReopened = await expHash(page, 'reopened');
    info('G2', `exports (one each, taken right after the step): before saving ${pngBefore.slice(0, 8)}, after reopening ${pngReopened.slice(0, 8)}`);
    const dr = await pixelDiff(page, 'before', 'reopened');
    check('G2', 'the exported picture of the card is the same after save and reopen (one export each, within the driver noise bound)', noise(dr), JSON.stringify(dr));
    await page.evaluate(() => { const s = window.__store.getState(); const l = s.project.layers.find((x) => x.kind === 'glitter'); s.updateLayer(l.id, (d) => { d.visible = false; }); });
    await renderIdle(page);
    await expHash(page, 'hidden');
    const dh = await pixelDiff(page, 'reopened', 'hidden');
    check('G2', 'the glitter is in the picture: hiding the layer changes the exported picture', !noise(dh), JSON.stringify(dh));
  }
});

// ================================================================================================ G3
await scenario(browser, 'G3', 'the Layers list: the glitter row, its actions, restack, Properties, Remove', async (ctx) => {
  const page = await openCard(ctx);
  const card = await cardMm(page);
  await page.keyboard.press('j');
  const glue = lineAt(card, 0.265);
  await dragMm(page, glue, { steps: 4 });
  await step(page, 'Pour');
  await dragMm(page, glue, { steps: 4 });
  await jobDone(page);
  let s = await snap(page);
  const id = s.glitter[0].id;
  const row = page.locator(`.lp-list [data-layer-id="${id}"]`);
  check('G3', 'the glitter layer is in the Layers list as "Glitter", on top', (await row.count()) === 1 && (await row.locator('.lp-name').innerText()).trim() === 'Glitter' && (await page.locator('.lp-list [role=treeitem]').first().getAttribute('data-layer-id')) === id);
  check('G3', 'its row has an icon of its own, a thumbnail, no height cell', (await row.locator('.lp-kind svg').count()) === 1 && (await row.locator('.lp-thumb, canvas, svg, img').count()) >= 2 && (await row.locator('.lp-h-btn').count()) === 0);
  check('G3', 'the row says it is glitter to a screen reader', /glitter/i.test((await row.getAttribute('aria-label')) ?? ''), await row.getAttribute('aria-label'));
  // eye and lock
  const nPast = s.past.length;
  const eye = row.locator('.lp-btns button').nth(0);
  const lock = row.locator('.lp-btns button').nth(1);
  const hits = await row.evaluate((r) => {
    const out = [];
    for (const b of r.querySelectorAll('.lp-cell button')) {
      const bb = b.getBoundingClientRect();
      const a = getComputedStyle(b, '::after');
      const x0 = bb.left + parseFloat(a.left);
      const y0 = bb.top + parseFloat(a.top);
      const ww = parseFloat(a.width);
      const hh = parseFloat(a.height);
      let ok = ww >= 44 && hh >= 44;
      for (const [dx, dy] of [[1, 1], [ww - 1, 1], [1, hh - 1], [ww - 1, hh - 1], [ww / 2, hh / 2]]) {
        const el = document.elementFromPoint(x0 + dx, y0 + dy);
        if (!(el && (el === b || b.contains(el)))) ok = false;
      }
      out.push({ label: b.getAttribute('aria-label'), ok, area: `${ww}x${hh}` });
    }
    return out;
  });
  check('G3', 'the eye and lock hit boxes of the glitter row are 44 px or more and really hit', hits.length === 2 && hits.every((h) => h.ok), hits);
  await eye.click();
  await nextFrames(page, 3);
  let g = (await snap(page));
  check('G3', 'the eye hides the glitter layer as one undo step', g.glitter[0].visible === false && g.past.length === nPast + 1, g.past);
  await eye.click();
  await nextFrames(page, 3);
  g = await snap(page);
  check('G3', 'and shows it again', g.glitter[0].visible === true && g.past.length === nPast + 2);
  await lock.click();
  await nextFrames(page, 3);
  g = await snap(page);
  check('G3', 'the lock locks it as one undo step', g.glitter[0].locked === true && g.past.length === nPast + 3);
  // a locked glitter layer is not blown (a blow works on layers that can change), and says so
  await page.keyboard.press('b');
  await jobDone(page);
  g = await snap(page);
  check('G3', 'a locked glitter layer is not blown: the status says to show or unlock it, and no step is made', /hidden or locked/i.test(g.status) && g.past.length === nPast + 3, `${g.status} ${g.past.length}`);
  await lock.click();
  await nextFrames(page, 3);
  // restack: Send backward moves it below the glue; the deposit does not change
  const dep0 = (await snap(page)).glitter[0].depositId;
  await row.click();
  await page.getByRole('button', { name: /^Send backward/ }).click();
  await nextFrames(page, 4);
  g = await snap(page);
  check('G3', 'Send backward moves the glitter one place down, and the deposit is not re-made', g.order.at(-2) === 'glitter' && g.glitter[0].depositId === dep0 && g.past.at(-1) === 'Send backward', `${g.order.slice(-3)} ${g.past.at(-1)}`);
  await page.getByRole('button', { name: /^Bring forward/ }).click();
  await nextFrames(page, 3);
  // Properties
  const props = page.locator('.pp-glitter');
  check('G3', 'picking the layer shows its Properties: counts in plain words, no Position section', (await props.count()) === 1 && /stuck on glue/.test(await props.innerText()) && !/Position/.test(await page.locator('.pp').innerText().catch(() => '')), (await props.innerText().catch(() => '')).slice(0, 200));
  const t = await props.innerText();
  check('G3', 'the counts say "about", never an exact number of grains', /about [\d,]+ grains/.test(t) || /a few/.test(t), t.slice(0, 160));
  const btns = await props.locator('button').evaluateAll((els) => els.map((e) => ({ t: e.innerText.trim() || e.getAttribute('aria-label'), h: e.getBoundingClientRect().height })));
  check('G3', 'every Properties button is 44 px or more', btns.every((b) => b.h >= 44), btns);
  // Blow again from Properties
  const n2 = (await snap(page)).past.length;
  await props.getByRole('button', { name: 'Blow again' }).click();
  await jobDone(page);
  g = await snap(page);
  check('G3', 'Blow again in Properties is one step labelled "Blow"', g.past.length === n2 + 1 && g.past.at(-1) === 'Blow', g.past.slice(-2));
  const pt = await props.innerText();
  check('G3', 'Properties says how much is stuck, loose and blown off, and (when some was caught) how much is caught at the edges of pieces', /stuck on glue/.test(pt) && /loose on the card|a few loose/.test(pt) && (g.glitter[0].stats.seam > 0 ? /caught at the edges of pieces/.test(pt) : true), `${g.glitter[0].stats.seam} ${pt.replace(/\s+/g, ' ').slice(0, 200)}`);
  // Remove glitter
  await props.getByRole('button', { name: 'Remove glitter' }).click();
  await nextFrames(page, 4);
  g = await snap(page);
  check('G3', 'Remove glitter takes the layer and its deposit away as one step labelled "Remove glitter"', g.glitter.length === 0 && g.glitterAssets.length === 0 && g.past.at(-1) === 'Remove glitter', `${g.glitter.length} ${g.glitterAssets.length} ${g.past.at(-1)}`);
  await press(page, 'Control+z', 4);
  g = await snap(page);
  check('G3', 'Undo brings the layer and its deposit back', g.glitter.length === 1 && g.glitterAssets.length === 1 && g.glitter[0].depositId === g.glitterAssets[0]);
  // the right-click menu of the glitter row: the card's piece menu through the shared builder, with Rename on top
  await page.keyboard.press('v');
  await row.click({ button: 'right' });
  await nextFrames(page, 3);
  const menu = page.locator('[role=menu]');
  check('G3', 'right-clicking the glitter row opens a menu, placed on the screen, named "Piece menu"', (await menu.count()) === 1 && (await menu.first().getAttribute('aria-label')) === 'Piece menu', await menu.count());
  const items = (await menu.first().locator('[role=menuitem], [role=menuitemcheckbox]').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
  const has = (re) => items.some((x) => re.test(x));
  check('G3', 'the menu has Rename, Pour more, Blow, Remove glitter, Duplicate, Group, Lock, Hide and Delete', has(/^Rename/) && has(/Pour more/) && has(/^Blow/) && has(/Remove glitter/) && has(/^Duplicate/) && has(/^Group/) && has(/Lock/) && has(/^Hide/) && has(/^Delete/), items);
  check('G3', 'Rename is first (after the heading) and the right-click picked the row', /^Rename/.test(items[0] ?? '') && (await snap(page)).sel.length === 1, items.slice(0, 3));
  const box = await menu.first().boundingBox();
  check('G3', 'the menu is inside the window', !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1440 && box.y + box.height <= 900, box);
  const nBefore = (await snap(page)).past.length;
  await menu.first().getByText('Hide', { exact: true }).click();
  await nextFrames(page, 3);
  g = await snap(page);
  check('G3', 'Hide in that menu hides the glitter layer as one undo step and closes the menu', g.glitter[0].visible === false && g.past.length === nBefore + 1 && (await page.locator('[role=menu]:not([inert])').count()) === 0, g.past.slice(-2)); // (a closing menu fades out, inert)
  await press(page, 'Control+z', 3);
  await row.click({ button: 'right' });
  await nextFrames(page, 3);
  await page.locator('[role=menu]').first().getByText('Remove glitter', { exact: true }).click();
  await nextFrames(page, 4);
  g = await snap(page);
  check('G3', 'Remove glitter in that menu takes the layer and its deposit away as one step', g.glitter.length === 0 && g.glitterAssets.length === 0 && g.past.at(-1) === 'Remove glitter', `${g.glitter.length} ${g.glitterAssets.length} ${g.past.at(-1)}`);
  await press(page, 'Control+z', 4);});

// ================================================================================================ G4
await scenario(browser, 'G4', 'Simple and All: what each level shows; every control declares its level', async (ctx) => {
  for (const level of ['simple', 'all']) {
    const page = await openCard(ctx, { level });
    await page.keyboard.press('j');
    await nextFrames(page, 2);
    const count = async () => page.locator('.tb-flyout .lv-setting').count();
    const levels = async () => page.locator('.tb-flyout .lv-setting').evaluateAll((els) => els.map((e) => e.dataset.level));
    // All level: the Pour step gained Mix share / Ultrafine / holographic ink and the Blow step the free blow angle (20 Dec, f52fee4 e059a glitter controls)
    const want = { simple: { Glue: 2, Pour: 4, Blow: 3 }, all: { Glue: 2, Pour: 7, Blow: 5 } }[level];
    for (const st of ['Glue', 'Pour', 'Blow']) {
      await step(page, st);
      await nextFrames(page, 2);
      const n = await count();
      const lv = await levels();
      check('G4', `${level}: the ${st} step shows ${want[st]} settings`, n === want[st], `${n} ${lv}`);
      check('G4', `${level}: every control in the ${st} step declares Simple or All`, lv.every((x) => x === 'simple' || x === 'all' || x === 'more'), lv);
    }
    await step(page, 'Pour');
    const txt = await page.locator('.tb-flyout').innerText();
    if (level === 'simple') {
      check('G4', 'simple: Colour, Amount and Cover all glue are there; Flake size and Stream width are not', /Colour/.test(txt) && /Amount/.test(txt) && /Cover all glue/.test(txt) && !/Flake size/.test(txt) && !/Stream width/.test(txt), txt.replace(/\s+/g, ' '));
    } else {
      check('G4', 'all: Flake size and Stream width are there too', /Flake size/.test(txt) && /Stream width/.test(txt) && /Cover all glue/.test(txt), txt.replace(/\s+/g, ' '));
    }
    // the Simple flyout never has more than the budget of four settings on the Pour step; Properties of a glitter layer: 3 or 5
    const card = await cardMm(page);
    await step(page, 'Glue');
    await dragMm(page, lineAt(card, 0.265), { steps: 4 });
    await step(page, 'Pour');
    await dragMm(page, lineAt(card, 0.265), { steps: 4 });
    await jobDone(page);
    const pc = await page.locator('.pp-glitter .lv-setting').count();
    check('G4', `${level}: Properties of the glitter layer show ${level === 'simple' ? 3 : 5} settings`, pc === (level === 'simple' ? 3 : 5), pc);
    await page.keyboard.press('m');
    await nextFrames(page, 3);
    const after = await page.locator('.pp-glitter .lv-setting').count();
    check('G4', `the M key switches the level and Properties follow (${level} -> ${level === 'simple' ? 'all' : 'simple'})`, after === (level === 'simple' ? 5 : 3), after);
    await page.close();
  }
});

// ================================================================================================ G5
await scenario(browser, 'G5', 'the five skill levels: the stored skill, strays fall with skill', async (ctx) => {
  const page = await openCard(ctx);
  const card = await cardMm(page);
  await page.keyboard.press('j');
  // the glue goes down once; every level pours the same stripe and blows once, then everything is undone back to the glue
  await dragMm(page, lineAt(card, 0.265), { steps: 4 });
  const baseSteps = (await snap(page)).past.length;
  const levels = [
    ['Daycare', 0],
    ['Kindergarten', 0.25],
    ['Weekend crafter', 0.5],
    ['Master paper artist', 0.75],
    ['God-like', 1],
  ];
  const out = [];
  for (const [name, v] of levels) {
    let loose = 0;
    let before = 0;
    const N = 3;
    for (let k = 0; k < N; k++) {
      await page.evaluate((v) => window.__store.getState().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = v), { label: 'Default skill' }), v);
      const base = (await snap(page)).past.length;
      await step(page, 'Pour');
      // a different stripe each time: the layer's seed is its own, the stripe and the stream make the pour different
      await dragMm(page, lineAt(card, 0.265 + 0.004 * k, 0.2 + 0.01 * k, 0.8), { steps: 4 });
      await jobDone(page);
      const a = await analyse(page);
      before += a.loose;
      await page.keyboard.press('b');
      await jobDone(page);
      const s = await snap(page);
      const b = await analyse(page);
      loose += b.loose;
      if (k === 0) {
        check('G5', `${name}: the stored skill of the pour and of the blow is ${v}`, s.glitter[0].actions.every((x) => x.skill === v), s.glitter[0].actions.map((x) => x.skill));
        check('G5', `${name}: one pour and one blow are two steps`, s.past.length === base + 2 && s.past.at(-1) === 'Blow', s.past.slice(-3));
      }
      // undo back to the card before this round (the skill default stays)
      for (let i = 0; i < 2; i++) await press(page, 'Control+z', 3);
    }
    out.push([name, loose / before]);
    info('G5', `${name}: ${fix((loose / before) * 100, 2)} % of the loose glitter stays after one Normal blow (3 pours, card with pieces)`);
  }
  const rets = out.map((o) => o[1]);
  check('G5', 'the strays that stay fall level by level (Daycare most, God-like least, within noise)', rets[0] > rets[2] && rets[1] > rets[3] && rets[2] > rets[4] && rets[0] + rets[1] > 2 * rets[2], rets);
  // (Daycare and Kindergarten sit 4-8 % apart at three pours and a different seed every run, so their own order is noise
  // and is not asserted; the calibrated bands of the 8-seed means are held by tests/glitter/calibrate.mjs)
  check('G5', 'Daycare leaves at least three times the strays of God-like', rets[0] >= 3 * rets[4], rets);
  void baseSteps;
});

// ================================================================================================ G6
await scenario(browser, 'G6', 'the choices: colour, flake size, strength, Cover all glue, hold still, no glue, nothing to blow', async (ctx) => {
  const page = await openCard(ctx);
  const card = await cardMm(page);
  await page.keyboard.press('j');
  await step(page, 'Pour');
  // the demo card has one glue smear: take it off (setup), so there is no glue; Cover all glue says so and makes no step
  await page.evaluate(() => { const s = window.__store.getState(); s.removeLayers(s.project.layers.filter((l) => l.kind === 'glue').map((l) => l.id)); });
  await renderIdle(page);
  const n0 = (await snap(page)).past.length;
  await page.getByRole('button', { name: 'Cover all glue' }).click();
  await nextFrames(page, 3);
  let s = await snap(page);
  check('G6', 'Cover all glue with no glue on the card says so and makes no step', /no glue to cover/i.test(s.status) && s.past.length === n0 && s.glitter.length === 0, `${s.status} ${s.past}`);
  // glue, then choose red, Chunky, and pour a spot while holding still
  await step(page, 'Glue');
  const glue = lineAt(card, 0.265);
  await dragMm(page, glue, { steps: 4 });
  await step(page, 'Pour');
  const fly = page.locator('.tb-flyout');
  await fly.getByRole('radio', { name: 'Red', exact: true }).click();
  await fly.getByRole('radio', { name: 'Chunky', exact: true }).click();
  const [sx, sy] = await mmToScreen(page, card.w * 0.5, card.h * 0.265);
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await sleep(1700);
  const live = await page.locator('.viewport .vp-hud, .vp-pour-hud, [data-pour-hud]').count();
  await page.mouse.up();
  await jobDone(page);
  s = await snap(page);
  const a0 = s.glitter[0]?.actions[0];
  check('G6', 'a click that holds still pours a spot, with more glitter the longer it is held (Amount above the slider\'s 2)', a0 && a0.ink === 'red' && a0.size === 'chunky' && a0.path.length === 1 && a0.amount > 2 && a0.amount <= 6, a0);
  info('G6', `held still 1.7 s: Amount ${a0?.amount} (slider 2); a live note beside the pointer: ${live ? 'in the page' : 'not found by selector'}`);
  check('G6', 'the colour chip chose red and the Chunky chip chose chunky flakes: the layer lists red chunky', same(s.glitter[0].inks, ['red:chunky']), s.glitter[0].inks);
  // Cover all glue with gold, Fine
  await fly.getByRole('radio', { name: 'Gold', exact: true }).click();
  await fly.getByRole('radio', { name: 'Fine', exact: true }).click();
  const n = (await snap(page)).past.length;
  await page.getByRole('button', { name: 'Cover all glue' }).click();
  await jobDone(page);
  s = await snap(page);
  const last = s.glitter[0].actions.at(-1);
  check('G6', 'Cover all glue is one pour with no path: one step "Pour glitter", still one glitter layer, now red and gold', s.past.length === n + 1 && s.past.at(-1) === 'Pour glitter' && last.path === null && same(s.glitter[0].inks, ['red:chunky', 'gold']) && s.glitter.length === 1, `${s.past.at(-1)} ${JSON.stringify(last)} ${s.glitter[0].inks}`);
  // Hard blow
  await step(page, 'Blow');
  await fly.getByRole('radio', { name: 'Hard', exact: true }).click();
  await fly.getByRole('button', { name: 'Blow', exact: true }).click();
  await jobDone(page);
  s = await snap(page);
  check('G6', 'the Hard chip is stored in the blow', s.glitter[0].actions.at(-1).k === 'blow' && s.glitter[0].actions.at(-1).strength === 'hard', s.glitter[0].actions.at(-1));
  // blow again and again: the loose glitter goes. (The computed blow, GLU-157, never takes the last flakes that cling to
  // tape and foil or lie in the still air at an edge, so "Nothing loose to blow." may never come: then next to nothing is left.)
  const looseAtFirst = s.glitter[0].stats.stray + s.glitter[0].stats.seam;
  let said = false;
  for (let i = 0; i < 8 && !said; i++) {
    const before = (await snap(page)).past.length;
    await page.keyboard.press('b');
    await jobDone(page);
    const t = await snap(page);
    if (/Nothing loose to blow/.test(t.status)) {
      said = true;
      check('G6', 'when nothing is loose, Blow says "Nothing loose to blow." and leaves no undo step', t.past.length === before, `${t.past.length} ${before}`);
    }
  }
  const looseAtLast = (await snap(page)).glitter[0].stats;
  check('G6', 'blowing again and again ends with "Nothing loose to blow." or leaves less than half of what one hard blow left', said || looseAtLast.stray + looseAtLast.seam < 0.5 * looseAtFirst, `${looseAtFirst} -> ${looseAtLast.stray + looseAtLast.seam}`);
  // the button after the first blow reads "Blow again"
  check('G6', 'after a blow the button reads "Blow again"', (await fly.getByRole('button', { name: 'Blow again' }).count()) === 1);
  // Escape while pouring cancels it (no step, no glitter added)
  await step(page, 'Pour');
  const n3 = (await snap(page)).past.length;
  const [px, py] = await mmToScreen(page, card.w * 0.3, card.h * 0.6);
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move(px + 60, py + 10, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await jobDone(page);
  s = await snap(page);
  info('G6', `Escape during a pour: ${s.past.length === n3 ? 'no step was made' : 'a step was made (' + s.past.at(-1) + ')'}`);
});

// ================================================================================================ G7
await scenario(browser, 'G7', 'drawing: the glitter is seen on the card', async (ctx) => {
  const page = await openCard(ctx);
  if (!(await drawsGlitter(page))) {
    skip('G7', 'poured glitter changes the pixels of the glued area on the card', 'the Renderer.ts hunk (docs/GLITTER.md 1.10) is not in the repository yet');
    skip('G7', 'blown glitter leaves the strays and the seams visible, and the glue shows glitter colour', 'same reason');
    skip('G7', 'a hidden glitter layer is not drawn, a shown one is', 'same reason');
    return;
  }
  const card = await cardMm(page);
  await page.keyboard.press('j');
  const glue = lineAt(card, 0.265);
  await dragMm(page, glue, { steps: 4 });
  await renderIdle(page);
  const [x0, y0] = await mmToScreen(page, card.w * 0.2, card.h * 0.23);
  const [x1, y1] = await mmToScreen(page, card.w * 0.8, card.h * 0.3);
  const clip = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  const lum = async () => {
    const png = await page.screenshot({ clip });
    return png;
  };
  const a = await lum();
  await step(page, 'Pour');
  await dragMm(page, glue, { steps: 4 });
  await jobDone(page);
  await renderIdle(page);
  const b = await lum();
  check('G7', 'poured glitter changes the pixels of the glued area on the card', Buffer.compare(a, b) !== 0);
});

// ================================================================================================ G8
for (const [w, h] of SIZES) {
  await scenario(
    browser,
    'G8',
    `${w}x${h}: six looks, Simple and All, the three steps: no overflow, text 13 px, buttons 44 px`,
    async (ctx) => {
      for (const level of ['simple', 'all']) {
        for (const theme of THEMES) {
          const page = await openCard(ctx, { level, theme, idle: false });
          await page.keyboard.press('j');
          await nextFrames(page, 3);
          const tag = `${w}x${h} ${level} ${theme}`;
          const rows = [];
          for (const st of ['Glue', 'Pour', 'Blow']) {
            await step(page, st);
            await nextFrames(page, 3);
            const m = await page.evaluate(() => {
              const f = document.querySelector('.tb-flyout');
              const r = f.getBoundingClientRect();
              const vw = window.innerWidth;
              const vh = window.innerHeight;
              const bar = document.querySelector('.statusbar, .status-bar, footer')?.getBoundingClientRect();
              const btns = [...f.querySelectorAll('button, [role=radio]')].filter((b) => !b.closest('.pk-panel-actions, .pk-panel-head, .pk-actions'));
              const bad = btns.filter((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && (q.height < 43.5 || q.width < 43.5); }).map((b) => ({ t: (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 20), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) }));
              let minFont = 99;
              const walker = document.createTreeWalker(f, NodeFilter.SHOW_TEXT);
              for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                if (!n.textContent.trim()) continue;
                const el = n.parentElement;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                minFont = Math.min(minFont, parseFloat(cs.fontSize));
              }
              const sl = [...f.querySelectorAll('input[type=range], [role=slider]')].map((s) => Math.round(s.getBoundingClientRect().height));
              return {
                top: Math.round(r.top),
                bottom: Math.round(r.bottom),
                left: Math.round(r.left),
                right: Math.round(r.right),
                vw,
                vh,
                scrollY: f.scrollHeight > f.clientHeight + 1,
                overflowX: f.scrollWidth - f.clientWidth,
                pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                pageOverflowY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
                statusTop: bar ? Math.round(bar.top) : null,
                nButtons: btns.length,
                bad,
                minFont,
                sliders: sl,
              };
            });
            rows.push([st, m]);
            if (SHOTS && st === 'Pour') await page.screenshot({ path: join(SHOTS, `flyout-${w}-${level}-${theme}-pour.png`) });
            if (SHOTS && st === 'Blow' && (theme === 'midnight' || theme === 'newsprint' || theme === 'kraft')) await page.screenshot({ path: join(SHOTS, `flyout-${w}-${level}-${theme}-blow.png`) });
          }
          for (const [st, m] of rows) {
            check('G8', `${tag} ${st}: the flyout is inside the window (top ${m.top}, bottom ${m.bottom} of ${m.vh}) and clear of the status bar`, m.top >= 0 && m.bottom <= m.vh && m.right <= m.vw && m.left >= 0 && (m.statusTop === null || m.bottom <= m.statusTop + 1), m);
            // (up to 2 px of the flyout's inner width is the chip grid's own rounding; the Glue, Tape and Letters flyouts show 1 px)
            check('G8', `${tag} ${st}: no sideways overflow in the flyout (2 px of chip rounding allowed) or the page`, m.overflowX <= 2 && m.pageOverflowX <= 0 && m.pageOverflowY <= 0, m);
            check('G8', `${tag} ${st}: every button and chip (${m.nButtons}) is 44 px or more`, m.nButtons > 0 && m.bad.length === 0, m.bad);
            check('G8', `${tag} ${st}: the smallest text is 13 px or more`, m.minFont >= 13, m.minFont);
          }
          info('G8', `${tag}: flyout scrolls on: ${rows.filter(([, m]) => m.scrollY).map(([s]) => s).join(', ') || 'none'}; slider heights ${JSON.stringify(rows[1][1].sliders)}`);
          await page.close();
        }
      }
    },
    { width: w, height: h },
  );
}

// ================================================================================================ G9
await scenario(browser, 'G9', 'a card without glitter is unchanged', async (ctx) => {
  const page = await openCard(ctx);
  const s = await snap(page);
  check('G9', 'the demo card has no glitter layer and no deposit asset', s.glitter.length === 0 && s.glitterAssets.length === 0);
  const drawn = await page.evaluate(() => window.__engine.renderInput(window.__store.getState().project).layers.map((l) => l.layer.kind));
  check('G9', 'the engine draws no glitter layer for it', !drawn.includes('glitter'), drawn);
  const shotOf = () => page.locator('canvas.viewport-canvas').screenshot();
  const ref = await shotOf();
  const steady = Buffer.compare(ref, await shotOf()) === 0;
  await page.keyboard.press('j');
  await step(page, 'Pour');
  await step(page, 'Glue');
  await page.keyboard.press('v');
  await renderIdle(page);
  const ref2 = await shotOf();
  if (steady) check('G9', 'picking and leaving the glitter tool changes no pixel of the card', Buffer.compare(ref, ref2) === 0);
  else skip('G9', 'picking and leaving the glitter tool changes no pixel of the card', 'two screenshots of the idle card already differ (the working view is not pixel-steady in this browser); zoom:identity gates this');
  info('G9', 'the byte identity of the whole render is gated by `npm run zoom:identity` (140 views, 0 LSB): run it separately');
});

// ================================================================================================ G10
for (const [w, h] of SIZES) {
  await scenario(
    browser,
    'G10',
    `${w}x${h}: the Properties of a glitter layer, six looks, Simple and All: its buttons are in view without scrolling, 44 px, text 13 px`,
    async (ctx) => {
      for (const level of ['simple', 'all']) {
        for (const theme of THEMES) {
          const page = await openCard(ctx, { level, theme });
          const card = await cardMm(page);
          // (on the right of the card: at 1024 px the Pour flyout covers its left half)
          await page.keyboard.press('j');
          await dragMm(page, lineAt(card, 0.265, 0.6, 0.92), { steps: 4 });
          await step(page, 'Pour');
          await dragMm(page, lineAt(card, 0.265, 0.6, 0.92), { steps: 4 });
          await jobDone(page);
          await nextFrames(page, 3);
          const tag = `${w}x${h} ${level} ${theme}`;
          const m = await page.evaluate(() => {
            const sec = document.querySelector('.pp-glitter');
            if (!sec) return null;
            let sc = sec.parentElement;
            while (sc && !(['auto', 'scroll'].includes(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
            const view = (sc ?? document.documentElement).getBoundingClientRect();
            const vTop = sc ? view.top : 0;
            const vBottom = sc ? view.bottom : window.innerHeight;
            const btns = [...sec.querySelectorAll('button, [role=radio]')].filter((b) => !b.closest('.pk-panel-actions, .pk-panel-head, .pk-actions'));
            const rows = btns.map((b) => { const q = b.getBoundingClientRect(); return { t: (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 24), top: Math.round(q.top), bottom: Math.round(q.bottom), h: Math.round(q.height), w: Math.round(q.width) }; });
            let minFont = 99;
            const walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              if (!n.textContent.trim()) continue;
              const cs = getComputedStyle(n.parentElement);
              if (cs.display === 'none' || cs.visibility === 'hidden') continue;
              minFont = Math.min(minFont, parseFloat(cs.fontSize));
            }
            return { vTop: Math.round(vTop), vBottom: Math.round(vBottom), scrolls: !!sc, secH: Math.round(sec.getBoundingClientRect().height), rows, minFont };
          });
          if (!m) {
            const s = await snap(page);
            check('G10', `${tag}: the glitter Properties are shown`, false, { sel: s.sel, glitter: s.glitter.length, glue: s.glueCount, status: s.status, tool: s.tool });
            if (SHOTS) await page.screenshot({ path: join(SHOTS, `props-missing-${w}-${level}-${theme}.png`) });
            await page.close();
            continue;
          }
          const act = m.rows.filter((r) => /Blow again|Pour more|Remove glitter/.test(r.t));
          const need = level === 'all' ? 3 : 2;
          check('G10', `${tag}: the action buttons are all in view (${act.length} of ${need}) without scrolling the panel (view ${m.vTop}..${m.vBottom})`, act.length === need && act.every((r) => r.top >= m.vTop - 1 && r.bottom <= m.vBottom + 1), m.rows);
          check('G10', `${tag}: every Properties button is 44 px or more and the smallest text 13 px or more`, m.rows.every((r) => r.h >= 43.5 && r.w >= 43.5) && m.minFont >= 13, { minFont: m.minFont, rows: m.rows.filter((r) => r.h < 43.5 || r.w < 43.5) });
          if (SHOTS && theme === 'kraft') await page.screenshot({ path: join(SHOTS, `props-${w}-${level}.png`) });
          await page.close();
        }
      }
    },
    { width: w, height: h },
  );
}

// ================================================================================================ G11
/** The loose flakes of the first glitter layer: their count and mean position (card mm), read with the app's own decoder. */
const looseCentroid = (page) =>
  page.evaluate(async () => {
    const { assets, store } = window.__projectIO;
    const l = store.useStore.getState().project.layers.find((x) => x.kind === 'glitter');
    if (!l || !l.depositId) return null;
    const fmt = await import('/src/glitter/deposit/format.ts');
    const d = fmt.decodeDeposit(new Uint8Array(await assets.getAssetBlob(l.depositId).arrayBuffer()));
    let n = 0;
    let sx = 0;
    let sy = 0;
    for (const lat of d.lattices) {
      for (let j = 0; j < lat.h; j++) {
        for (let i = 0; i < lat.w; i++) {
          const c = (lat.data[j * lat.w + i] >> 2) & 7;
          if (!c) continue;
          n += c;
          sx += c * (i + 0.5) * lat.pitchMm;
          sy += c * (j + 0.5) * lat.pitchMm;
        }
      }
    }
    return { n, x: n ? sx / n : 0, y: n ? sy / n : 0, cardW: d.wMm, cardH: d.hMm };
  });
const dirRadios = (page) => page.locator('.tb-flyout [role=radiogroup][aria-label="Blow direction"] [role=radio]');

await scenario(browser, 'G11', 'the blow direction pad: eight directions, real mouse and keys, Daycare, undo', async (ctx) => {
  const page = await openCard(ctx);
  const card = await cardMm(page);
  await page.keyboard.press('j');
  await nextFrames(page, 2);
  const glue = lineAt(card, 0.55, 0.3, 0.7);
  await dragMm(page, glue, { steps: 4 });
  await step(page, 'Pour');
  await dragMm(page, glue, { steps: 4 });
  await jobDone(page);
  await step(page, 'Blow');
  // the pad: eight radios named in words, in ring order, Up picked, every one 44 px or more, the first control of the step
  const names = await dirRadios(page).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  check('G11', 'the Blow step has a pad of eight buttons named in plain words, in ring order', same(names, ['Up', 'Up right', 'Right', 'Down right', 'Down', 'Down left', 'Left', 'Up left']), names);
  const sizes = await dirRadios(page).evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }));
  check('G11', 'every pad button is 44 px or more', sizes.every(([w, h]) => w >= 44 && h >= 44), sizes);
  const order = await page.locator('.tb-flyout .lv-setting').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 24)));
  check('G11', 'the pad comes before the Blow button (the biggest choice first)', order.findIndex((t) => /Blow direction/.test(t)) >= 0 && order.findIndex((t) => /Blow direction/.test(t)) < order.findIndex((t) => /^Blow( again)?$/.test(t)), order);
  check('G11', 'Up is picked to begin with, and the hint says towards the top', (await page.locator('.tb-flyout [role=radio][aria-label=Up]').getAttribute('aria-checked')) === 'true' && /towards the top of the card/.test(await page.locator('.tb-flyout .tb-hint').last().innerText()));
  const c0 = await looseCentroid(page);
  const n0 = (await snap(page)).past.length;

  // --- 1. mouse: click Right, then the Blow button
  await page.locator('.tb-flyout [role=radio][aria-label=Right]').click();
  await nextFrames(page, 2);
  let s = await snap(page);
  check('G11', 'clicking a direction only picks it: no undo step, no change to the card', s.past.length === n0 && (await page.locator('.tb-flyout [role=radio][aria-label=Right]').getAttribute('aria-checked')) === 'true', s.past.length);
  check('G11', 'the hint now says towards the right of the card', /towards the right of the card/.test(await page.locator('.tb-flyout .tb-hint').last().innerText()));
  await page.getByRole('button', { name: 'Blow', exact: true }).click();
  await jobDone(page);
  s = await snap(page);
  const blow1 = s.glitter[0].actions.at(-1);
  check('G11', 'one blow is one step "Blow"; its recipe stores Right (90) and the status says where the glitter went', s.past.length === n0 + 1 && s.past.at(-1) === 'Blow' && blow1.k === 'blow' && blow1.dirDeg === 90 && /right of the card/.test(s.status), `${s.past.at(-1)} ${JSON.stringify(blow1)} ${s.status}`);
  const c1 = await looseCentroid(page);
  info('G11', `loose flakes: ${c0.n} at (${fix(c0.x)}, ${fix(c0.y)}) mm before, ${c1.n} at (${fix(c1.x)}, ${fix(c1.y)}) mm after a blow to the right`);
  // The breath is turbulent (glitter/sim2, on purpose: "glitter gets everywhere"), and only a few per cent of the
  // loose flakes stay (about 90 to 260, in swirls), so their centroid wanders by up to about 20 mm sideways (measured over 6 runs: -14 to +20 mm). 30 mm still
  // means "about as high" on a 178 mm card; the direction itself is asserted by x and by the stored dirDeg.
  check('G11', 'blown to the right: what stays loose lies further right than before, and about as high', c1.n < c0.n && c1.x > c0.x + 2 && Math.abs(c1.y - c0.y) < 30,`${JSON.stringify(c0)} ${JSON.stringify(c1)}`);
  check('G11', 'some glitter went off the right edge, none off the top or the left', s.glitter[0].stats.offCard > 0, s.glitter[0].stats);
  // undo is exact, the pad keeps its pick
  const afterBlow = await proj(page);
  await press(page, 'Control+z', 4);
  s = await snap(page);
  check('G11', 'Ctrl+Z undoes it and the pad still says Right', s.past.length === n0 && (await page.locator('.tb-flyout [role=radio][aria-label=Right]').getAttribute('aria-checked')) === 'true');
  await press(page, 'Control+Shift+z', 4);
  check('G11', 'Ctrl+Shift+Z redoes exactly the same blow', (await proj(page)) === afterBlow);
  await press(page, 'Control+z', 4);

  // --- 2. keys: Tab reaches the picked button, the arrow keys go round the ring, B blows
  const projKeys = await proj(page);
  const selKeys = (await snap(page)).sel.slice();
  await page.locator('.tb-flyout [role=radio][aria-label=Right]').focus();
  await page.keyboard.press('ArrowRight');
  await nextFrames(page, 2);
  const picked = async () => page.locator('.tb-flyout [role=radiogroup][aria-label="Blow direction"] [role=radio][aria-checked=true]').getAttribute('aria-label');
  check('G11', 'ArrowRight goes one step round the ring (Right to Down right) and moves the focus with it', (await picked()) === 'Down right' && (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Down right', await picked());
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  check('G11', 'ArrowLeft twice goes back past Right to Up right', (await picked()) === 'Up right', await picked());
  await page.keyboard.press('Home');
  check('G11', 'Home picks Up', (await picked()) === 'Up');
  check('G11', 'the pad has one Tab stop (only the picked button)', (await dirRadios(page).evaluateAll((els) => els.filter((e) => e.tabIndex === 0).length)) === 1);
  check('G11', 'the arrow keys on the pad moved nothing else: the same card and the same picked layer', (await proj(page)) === projKeys && same((await snap(page)).sel, selKeys));
  await page.locator('.tb-flyout [role=radio][aria-label="Up left"]').click();
  await press(page, 'b', 4);
  await jobDone(page);
  s = await snap(page);
  check('G11', 'B blows in the picked direction (Up left, 315)', s.glitter[0].actions.at(-1).dirDeg === 315 && s.past.at(-1) === 'Blow', JSON.stringify(s.glitter[0].actions.at(-1)));
  await press(page, 'Control+z', 4);

  // --- 3. Daycare never blows towards you
  await page.evaluate(() => window.__store.getState().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = 0), { label: 'Default skill' }));
  await nextFrames(page, 2);
  await page.locator('.tb-flyout [role=radio][aria-label=Down]').click();
  await nextFrames(page, 2);
  const flyTxt = await page.locator('.tb-flyout').innerText();
  check('G11', 'at Daycare, picking Down says that a Daycare blow goes sideways', /never goes down the card/.test(flyTxt), flyTxt.replace(/\s+/g, ' ').slice(-200));
  const nD = (await snap(page)).past.length;
  await page.getByRole('button', { name: 'Blow', exact: true }).click();
  await jobDone(page);
  s = await snap(page);
  const bd = s.glitter[0].actions.at(-1);
  check('G11', 'at Daycare a Down pick is stored and blown as Right (90), and the status says so', bd.dirDeg === 90 && bd.skill === 0 && /cannot go down the card/.test(s.status) && s.past.length === nD + 1, `${JSON.stringify(bd)} ${s.status}`);
  await press(page, 'Control+z', 4);
  // at God-like the same pick is blown down the card
  await page.evaluate(() => window.__store.getState().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = 1), { label: 'Default skill' }));
  await nextFrames(page, 2);
  check('G11', 'at God-like the Daycare line is gone', !/never goes down the card/.test(await page.locator('.tb-flyout').innerText()));
  await page.getByRole('button', { name: 'Blow', exact: true }).click();
  await jobDone(page);
  s = await snap(page);
  const bg = s.glitter[0].actions.at(-1);
  check('G11', 'at God-like Down is blown down (180), and nothing is lost off the top', bg.dirDeg === 180 && bg.skill === 1 && /bottom of the card/.test(s.status), `${JSON.stringify(bg)} ${s.status}`);
  const c2 = await looseCentroid(page);
  info('G11', `after a God-like blow down: ${c2.n} loose at y ${fix(c2.y)} mm (the pour was at y about ${fix(c0.y)})`);
  // (the computed blow, GLU-157: on its way down the glitter crosses the letters, and some stays in the still air at their edges)
  check('G11', 'blown down: most of the loose glitter left the card (God-like clings least) and the count off the card went up', c2.n < c0.n * 0.2 && s.glitter[0].stats.offCard > 0, `${c0.n} -> ${c2.n} ${JSON.stringify(s.glitter[0].stats)}`);
  // save and reopen: the direction is part of the recipe
  const bytes = await saveBytes(page);
  const gl = JSON.parse(strFromU8(unzipSync(bytes)['project.json'])).layers.find((l) => l.kind === 'glitter');
  check('G11', 'the saved card keeps the direction of every blow in the recipe', gl.actions.filter((a) => a.k === 'blow').every((a) => typeof a.dirDeg === 'number') && gl.actions.at(-1).dirDeg === 180, gl.actions.map((a) => a.dirDeg));
  await reopen(page, bytes);
  await nextFrames(page, 3);
  check('G11', 'reopened, the recipe still says 180', (await snap(page)).glitter[0].actions.at(-1).dirDeg === 180);
});

// ================================================================================================ G12
await scenario(browser, 'G12', 'start-up cost: the glitter program is compiled when the glitter tool is first chosen, not with every card', async (ctx) => {
  const page = await openCard(ctx);
  const probe = () =>
    page.evaluate(async () => {
      const sh = await import('/src/glitter/render/shaders.ts');
      const gp = await import('/src/glue/gluePass.ts');
      const e = window.__engine;
      return {
        ready: e.kit.isReady('glitter-slots', sh.GLITTER_SLOTS_VS, sh.GLITTER_SLOTS_FS),
        inWarmList: gp.glueProgramList().some((p) => p[0] === 'glitter-slots'),
        gluesReady: gp.glueProgramList().every(([n, vs, fs]) => e.kit.isReady(n, vs, fs)),
        timings: Object.fromEntries(Object.entries(gp.glueTimings).filter(([k]) => /glitter/.test(k)).map(([k, v]) => [k, Math.round(v)])),
      };
    });
  let p = await probe();
  info('G12', `glue programs all ready on a fresh card: ${p.gluesReady}`);
  check('G12', 'a fresh card with no glitter: the glitter program is not in the card warm-up list and is not compiled', !p.ready && !p.inWarmList, p);
  await page.keyboard.press('j');
  const t0 = Date.now();
  while (Date.now() - t0 < 20000 && !(p = await probe()).ready) await sleep(50);
  info('G12', `J pressed: the glitter program was compiled after ${Date.now() - t0} ms`);
  check('G12', 'choosing the glitter tool (J) compiles it, before any pour', p.ready, p);
  // a long task watcher over the first pour: nothing in it may take long (no shader compile at the first draw)
  const card = await cardMm(page);
  await dragMm(page, lineAt(card, 0.3), { steps: 4 });
  await step(page, 'Pour');
  await page.evaluate(() => {
    window.__long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((x) => window.__long.push(Math.round(x.duration)))).observe({ entryTypes: ['longtask'] });
  });
  await dragMm(page, lineAt(card, 0.3), { steps: 4 });
  await jobDone(page);
  await renderIdle(page);
  p = await probe();
  const long = await page.evaluate(() => window.__long);
  info('G12', `long tasks during the first pour and its first draw (ms): ${JSON.stringify(long)}`);
  check('G12', 'the first pour was drawn with the program that was already compiled', p.ready, p);
  check('G12', 'no task of the first pour and its draw held the page for 250 ms or more', long.every((d) => d < 250), long);
  // a card that already has glitter prepares the program as soon as it is shown
  const bytes = await saveBytes(page);
  const page2 = await ctx.newPage();
  page2.setDefaultTimeout(30000);
  watch(page2);
  await page2.goto(`${BASE}/?demo=1&ids=fixed&theme=kraft`, { waitUntil: 'load', timeout: 90000 });
  await page2.waitForFunction(() => window.__store?.getState().project.name === 'Demo card' && window.__engine && window.__projectIO, null, { timeout: 120000 });
  await renderIdle(page2);
  const before = await page2.evaluate(async () => {
    const sh = await import('/src/glitter/render/shaders.ts');
    return window.__engine.kit.isReady('glitter-slots', sh.GLITTER_SLOTS_VS, sh.GLITTER_SLOTS_FS);
  });
  await reopen(page2, bytes);
  const tR = Date.now();
  const ready2 = () => page2.evaluate(async () => {
    const sh = await import('/src/glitter/render/shaders.ts');
    return window.__engine.kit.isReady('glitter-slots', sh.GLITTER_SLOTS_VS, sh.GLITTER_SLOTS_FS);
  });
  while (Date.now() - tR < 20000 && !(await ready2())) await sleep(50);
  check('G12', 'a second page: the demo card alone does not compile it; opening a saved card with glitter does, before it is drawn', before === false && (await ready2()));
});

console.log(`\n${passes} passed, ${failures} failed, ${skips} skipped`);
process.exit(failures ? 1 : 0);

