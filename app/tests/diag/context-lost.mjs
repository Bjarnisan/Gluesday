#!/usr/bin/env node
/**
 * The graphics card is restarted under the running app (headless Edge, WEBGL_lose_context; no real driver restart). NFR-100.
 *
 *   node tests/diag/context-lost.mjs [views] [refused] [photo] [others] [film] [twice] [making] [--shots <dir>]
 *
 * Requires the Vite dev server (BASE, default http://localhost:5173). No stage named: all of them. The film stages draw whole
 * films and take the longest. "Restart" = every WebGL context the page holds is lost at once and asked for again 0.8 s later,
 * which the browser grants only to those whose owner asked for it, as after a real restart.
 * Exit code 1 on any failure.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const SHOTS = shotsAt >= 0 ? args[shotsAt + 1] : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ALL = ['views', 'refused', 'photo', 'others', 'film', 'twice', 'making'];
const named = args.filter((a) => ALL.includes(a));
const STAGES = named.length ? named : ALL;
const BASE = process.env.BASE ?? 'http://localhost:5173';
const FILM_MESSAGE = 'The graphics card was restarted while the film was being made. Try again.';

let failures = 0;
const check = (cond, name, detail) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail === undefined ? '' : `  ${JSON.stringify(detail).slice(0, 300)}`}`);
  if (!cond) failures++;
  return cond;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
};

/** In the page before the app: every WebGL context is remembered, so that all of them can be lost at once. */
function remember() {
  window.__gls = [];
  for (const C of [HTMLCanvasElement, window.OffscreenCanvas]) {
    const real = C.prototype.getContext;
    C.prototype.getContext = function (type, ...rest) {
      const gl = real.call(this, type, ...rest);
      if (gl && type === 'webgl2' && !window.__gls.some((g) => g.gl === gl)) window.__gls.push({ gl, ext: gl.getExtension('WEBGL_lose_context'), canvas: this });
      return gl;
    };
  }
  /** `back`: ms until the contexts are asked for again; null = never (the browser refuses). */
  window.__restart = (back = 800) => {
    const live = window.__gls.filter((g) => g.ext && !g.gl.isContextLost());
    live.forEach((g) => g.ext.loseContext());
    if (back !== null) setTimeout(() => live.forEach((g) => g.ext.restoreContext()), back);
    return live.length;
  };
  /** A picture as numbers, and how far two of them are apart. */
  window.__pixels = async (src) => {
    const img = src instanceof Blob ? await createImageBitmap(src) : src;
    const w = img.videoWidth || img.width, h = img.videoHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, w, h);
  };
  window.__apart = (a, b) => {
    if (!a || !b || a.width !== b.width || a.height !== b.height) return { size: [a?.width, a?.height, b?.width, b?.height] };
    let sum = 0, off = 0, max = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
      sum += d;
      if (d > 8) off++;
      if (d > max) max = d;
    }
    const n = a.data.length / 4;
    return { mean: +(sum / n).toFixed(3), max, offPct: +((100 * off) / n).toFixed(3) };
  };
  /** How many different greys there are: an empty canvas has one. */
  window.__busy = (p) => {
    const seen = new Set();
    for (let i = 0; i < p.data.length; i += 404) seen.add((p.data[i] + p.data[i + 1] + p.data[i + 2]) >> 3);
    return seen.size;
  };
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
const errors = [];
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await ctx.routeWebSocket(new RegExp(`:${new URL(BASE).port}`), () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  await ctx.addInitScript(remember);
  const page = await ctx.newPage();
  page.setDefaultTimeout(150_000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`, { waitUntil: 'load', timeout: 180_000 });
  await page.waitForFunction(() => !!window.__engine && !!window.__store && window.__store.getState().project.layers.length > 0, null, { timeout: 180_000 });
  await page.evaluate(() => window.__engine.whenIdle());
  // two steps to undo, so that "the undo history is kept" means something
  await page.evaluate(() => {
    for (const d of [12, -12]) window.__store.getState().updateProject((p) => void (p.layers[0].transform.x += d), { label: 'Move' });
  });
  await settled(page);
  return page;
}

/** The card view's picture, once it has stopped changing. */
async function settled(page, mode) {
  await page.waitForFunction(
    (mode) => {
      const e = window.__engine, s = e.getModeStatus(), c = document.querySelector('canvas.viewport-canvas');
      return (!mode || s.mode === mode) && !s.pending && !e.getStatus().warming && !e.getStatus().building && (!s.progress || s.progress.value >= 1) && c?.getContext('webgl2')?.isContextLost() === false;
    },
    mode,
    { timeout: 120_000, polling: 250 },
  );
  await page.evaluate(() => window.__engine.whenIdle());
  let last = '';
  for (let i = 0; i < 40; i++) {
    await sleep(700);
    const now = await page.evaluate(() => document.querySelector('canvas.viewport-canvas').toDataURL());
    if (now === last) return;
    last = now;
  }
}
const grab = (page, key) => page.evaluate(async (key) => {
  const p = await window.__pixels(document.querySelector('canvas.viewport-canvas'));
  window[key] = p;
  return window.__busy(p);
}, key);
const card = (page) => page.evaluate(() => {
  const s = window.__store.getState();
  return JSON.stringify([s.project, s.past.length, s.future.length, s.selection]);
});
const drawnAgain = async (page, mode, name, offLimit) => {
  await settled(page, mode).catch(() => {});
  const busy = await grab(page, '__after');
  const apart = await page.evaluate(() => window.__apart(window.__before, window.__after));
  const state = await page.evaluate(() => {
    const c = document.querySelector('canvas.viewport-canvas');
    return { mode: window.__engine.getRenderMode(), lost: c.getContext('webgl2').isContextLost(), hidden: c.style.visibility === 'hidden' };
  });
  await shot(page, `${name}-after`);
  check(!state.lost && !state.hidden && busy > 3, `${name}: the canvas draws again`, { ...state, busy });
  check(state.mode === mode, `${name}: still in ${mode}`, state.mode);
  check(apart.offPct !== undefined && apart.offPct <= offLimit, `${name}: the same picture as before`, apart);
};

async function views() {
  const page = await open();
  for (const mode of ['standard', 'three', 'raytrace']) {
    const can = await page.evaluate((m) => window.__engine.setRenderMode(m), mode);
    if (!can.ok) {
      console.log(`  SKIP ${mode}: ${can.reason}`);
      continue;
    }
    await settled(page, mode);
    await grab(page, '__before');
    await shot(page, `${mode}-before`);
    const was = await card(page);
    check((await page.evaluate(() => window.__restart(800))) > 0, `${mode}: contexts lost`);
    await sleep(300);
    await shot(page, `${mode}-lost`);
    await sleep(1500);
    await drawnAgain(page, mode, mode, mode === 'raytrace' ? 2 : 0.5);
    check((await card(page)) === was, `${mode}: card, selection and undo unchanged`);
    // (the next mode's loss is a first one again)
    if (mode !== 'raytrace') await page.reload({ waitUntil: 'load' }).then(() => page.waitForFunction(() => !!window.__engine && window.__store.getState().project.layers.length > 0)).then(() => page.evaluate(() => window.__engine.whenIdle()));
  }
  await page.context().close();
}

async function refused() {
  const page = await open();
  await grab(page, '__before');
  await page.evaluate(() => {
    window.__old = document.querySelector('canvas.viewport-canvas');
    window.__restart(null);
  });
  await sleep(300);
  await shot(page, 'refused-lost');
  const fresh = await page.waitForFunction(() => document.querySelector('canvas.viewport-canvas') !== window.__old, null, { timeout: 15_000 }).then(() => true, () => false);
  check(fresh, 'refused: a new canvas takes the place of the dead one');
  await drawnAgain(page, 'standard', 'refused', 0.5);
  await page.context().close();
}

async function photo() {
  const page = await open();
  for (const mode of ['standard', 'three', 'raytrace']) {
    const can = await page.evaluate((m) => window.__engine.setRenderMode(m), mode);
    if (!can.ok) continue;
    await settled(page, mode);
    const got = await page.evaluate(async () => {
      const e = window.__engine;
      const clean = await window.__pixels(await e.exportPng(0.25));
      const taking = e.exportPng(0.25);
      const lost = window.__restart(800);
      try {
        return { lost, apart: window.__apart(clean, await window.__pixels(await taking)) };
      } catch (x) {
        return { lost, error: String(x.message ?? x) };
      }
    });
    check(!got.error && got.apart.offPct <= (mode === 'raytrace' ? 2 : 0.5), `photo ${mode}: taken again, the same`, got);
    await page.evaluate(() => window.__engine.setRenderMode('standard'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__engine && window.__store.getState().project.layers.length > 0);
    await page.evaluate(() => window.__engine.whenIdle());
    await settled(page);
  }
  await page.context().close();
}

async function others() {
  const page = await open();
  /** Every canvas of the page that is on screen and whose context is lost. */
  const dead = () => page.evaluate(() => window.__gls.filter((g) => g.canvas.isConnected && g.gl.isContextLost() && getComputedStyle(g.canvas).display !== 'none' && getComputedStyle(g.canvas).visibility !== 'hidden').map((g) => g.canvas.className || g.canvas.dataset.testid || 'canvas'));

  // the card in fifty years
  await page.evaluate(() => window.__store.getState().openDialog('years'));
  const years = () => page.waitForFunction(() => !!document.querySelector('[data-years-canvas]') && !document.querySelector('.years-wait'), null, { timeout: 120_000 }).then(() => true, () => false);
  if (check(await years(), 'fifty years: open')) {
    await sleep(800);
    await page.evaluate(async () => (window.__years = await window.__pixels(document.querySelector('[data-years-canvas]'))));
    await page.evaluate(() => window.__restart(800));
    await sleep(2500);
    await years();
    await sleep(800);
    const apart = await page.evaluate(async () => window.__apart(window.__years, await window.__pixels(document.querySelector('[data-years-canvas]'))));
    check(apart.offPct !== undefined && apart.offPct <= 0.5, 'fifty years: the same picture again', apart);
    await shot(page, 'others-years-after');
  }
  await page.evaluate(() => window.__store.getState().closeDialog());
  await sleep(1000);

  // the match and the cocoa: tools that lie over the card
  for (const [name, file, open_, sel, ready] of [
    ['match', '/src/burn/session.ts', 'holdMatch', '.burn-card', 'Press on the card'],
    ['cocoa', '/src/spill/session.ts', 'spillCocoa', '.spill-canvas', 'Knock it over, or'],
  ]) {
    await page.evaluate(async ([file, fn]) => (await import(file))[fn](), [file, open_]);
    const up = () => page.waitForFunction(([sel, ready]) => document.body.innerText.includes(ready) && document.querySelector(sel)?.getContext('webgl2')?.isContextLost() === false, [sel, ready], { timeout: 120_000 }).then(() => true, () => false);
    if (!check(await up(), `${name}: out`)) continue;
    await page.evaluate(() => window.__restart(800));
    await sleep(2500);
    check(await up(), `${name}: comes back after a restart`);
    const left = await dead();
    check(left.length === 0, `${name}: no dead canvas on screen`, left);
    await shot(page, `others-${name}-after`);
    await page.evaluate(async (file) => {
      const m = await import(file);
      (m.putAwayMatch ?? m.putAwayMug)();
    }, file);
    await sleep(1500);
  }

  // the toy theatre over the app
  await page.evaluate(async () => void (await import('/src/theatre/show.ts')).putOnShow(window.__store.getState().project));
  const playing = () => page.waitForFunction(() => document.querySelector('[data-testid=theatre]')?.innerText.includes('Move the mouse') && document.querySelector('[data-testid=theatre] canvas')?.getContext('webgl2')?.isContextLost() === false, null, { timeout: 120_000 }).then(() => true, () => false);
  if (check(await playing(), 'theatre: playing')) {
    await sleep(1000);
    await page.evaluate(() => window.__restart(800));
    await sleep(2500);
    check(await playing(), 'theatre: built again after a restart');
    await sleep(1500);
    const busy = await page.evaluate(async () => window.__busy(await window.__pixels(document.querySelector('[data-testid=theatre] canvas'))));
    check(busy > 3, 'theatre: draws', { busy });
    await shot(page, 'others-theatre-after');
  }
  await page.context().close();
}

const dialogOf = (page) => page.locator('.pk-dialog[aria-label="Save or send"]');
async function sendDialog(page, what) {
  await page.keyboard.press('Control+e');
  const d = dialogOf(page);
  await d.waitFor();
  await d.getByRole('button', { name: /^Send to someone/ }).first().click();
  await d.getByRole('radio', { name: what }).click();
  await d.locator('.film-send').waitFor();
  return d;
}
/**
 * Presses Make and restarts the graphics card `times` times while the film is drawn; what the dialog shows at the end.
 * The progress bar is watched in the page, so that no beginning again slips between two looks.
 */
async function make(page, d, times) {
  const t0 = Date.now();
  await page.evaluate((times) => {
    const seen = (window.__film = { lost: 0, begun: 0, high: 0, at: [] });
    clearInterval(window.__watch);
    window.__watch = setInterval(() => {
      const p = document.querySelector('.film-send progress')?.value;
      if (p === undefined) return;
      if (p < seen.high - 0.01) (seen.begun++, (seen.high = 0));
      seen.high = Math.max(seen.high, p);
      if (seen.lost < times && seen.lost === seen.begun && p > 0.06) {
        seen.lost++;
        seen.at.push(+p.toFixed(2));
        window.__restart(800);
      }
    }, 5);
  }, times);
  await d.getByRole('button', { name: /^Make (the film|it again)/ }).click();
  await d.locator('.film-send progress').waitFor({ timeout: 20_000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('.film-send progress') && !!document.querySelector('.film-result video, .pk-dlg-error'), null, { timeout: 160_000, polling: 250 }).catch(() => {});
  const { lost, begun, at } = await page.evaluate(() => (clearInterval(window.__watch), window.__film));
  const error = (await d.locator('.pk-dlg-error').count()) ? await d.locator('.pk-dlg-error').innerText() : null;
  return { lost, begun, at, error, video: await d.locator('.film-result video').count(), s: Math.round((Date.now() - t0) / 1000) };
}
/** One picture out of the film in the dialog. */
const filmFrame = (page, key, at) => page.evaluate(async ([key, at]) => {
  const v = document.querySelector('.film-result video');
  v.pause();
  if (v.readyState < 1) await new Promise((r) => (v.onloadedmetadata = r));
  await new Promise((r) => {
    v.onseeked = r;
    v.currentTime = at;
  });
  window[key] = await window.__pixels(v);
  return window.__busy(window[key]);
}, [key, at]);

async function film() {
  const page = await open();
  const d = await sendDialog(page, 'A show');
  const clean = await make(page, d, 0);
  check(clean.video === 1 && !clean.error, 'show: made with nothing in the way', clean);
  await filmFrame(page, '__clean', 6);
  const once = await make(page, d, 1);
  check(once.lost === 1 && once.video === 1 && !once.error && once.begun === 1, 'show: restarted once, begins again and is made', once);
  if (once.video) {
    await filmFrame(page, '__once', 6);
    const apart = await page.evaluate(() => window.__apart(window.__clean, window.__once));
    check(apart.offPct !== undefined && apart.offPct <= 3, 'show: the same film (one picture compared)', apart);
  }
  await shot(page, 'film-once');
  const canvas = await page.evaluate(() => document.querySelector('canvas.viewport-canvas').getContext('webgl2').isContextLost());
  check(!canvas, 'show: the card behind the dialog is there');
  await page.context().close();
}

async function twice() {
  const page = await open();
  const d = await sendDialog(page, 'A show');
  const got = await make(page, d, 2);
  check(got.lost === 2 && got.video === 0, 'show: restarted twice, stops', got);
  check(got.error === FILM_MESSAGE, 'show: says it in the program\'s own words', got.error);
  check(await d.getByRole('button', { name: 'Make the film' }).isEnabled(), 'show: the normal button is there');
  await shot(page, 'film-twice');
  await page.context().close();
}

async function making() {
  const page = await open();
  const d = await sendDialog(page, 'A film of making it');
  const once = await make(page, d, 1);
  check(once.lost === 1 && once.video === 1 && !once.error, 'film of making it: restarted once, is made', once);
  await shot(page, 'making-once');
  await page.context().close();
}

const RUN = { views, refused, photo, others, film, twice, making };
for (const name of STAGES) {
  console.log(`== ${name}`);
  try {
    await RUN[name]();
  } catch (e) {
    check(false, `${name}: ran to the end`, String(e.message).slice(0, 300));
  }
}
if (errors.length) console.log('page errors:', [...new Set(errors)].slice(0, 6));
console.log(failures ? `${failures} FAILED` : 'all passed');
await browser.close();
process.exit(failures ? 1 : 0);
