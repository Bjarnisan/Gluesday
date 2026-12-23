#!/usr/bin/env node
/**
 * Films a glitter blow in the real app (GLU-157) with headless Edge, at the speed it plays, and measures it.
 *
 *   node tests/glitter/blow-film.mjs --out <dir> [--base http://localhost:5173] [--strength normal|hard|gentle]
 *        [--skill 0..1] [--dir 0] [--name blow] [--headed] [--reduced] [--stepped]
 *
 * --stepped: the film is made a picture at a time on the show's own clock (how it plays on a computer that keeps up);
 * without it the page is filmed as it really ran, and the times in the .json are real.
 *
 * Run it from app/ with the Vite dev server up (dev hooks window.__store, __engine, __toolPrefs). It opens the demo card
 * (letters, a foil star), lays a line of glue with the mouse, pours glitter over the card and along the glue, presses
 * Blow and records the page while the blow plays. Writes <name>-frames/ (30 pictures a second, as it played: make the film with src/glitter/sim2/__tests__/film.mjs), <name>-before.png, <name>-mid.png, <name>-after.png
 * and <name>.json: ms from the press to the first drawn frame with a moving flake, frames per second while it played,
 * the longest gap between two frames, what was left. Exit code 1 when the card after the show is not the stored result.
 */
import { chromium } from 'playwright-core';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const OUT = String(flag('out') || '.');
const NAME = String(flag('name') || 'blow');
const STRENGTH = String(flag('strength') || 'normal');
const SKILL = flag('skill') === null ? null : Number(flag('skill'));
const DIR = Number(flag('dir') || 0);
const REDUCED = !!flag('reduced');
const STEPPED = !!flag('stepped');
const COLD = !!flag('cold');
const TILT = !!flag('tilt');
const LAYERS = Number(flag('layers') || 1);
/** --bare: three letters are written in glue and left bare, the glitter is poured below them only, and the blow carries it across them. */
const BARE = !!flag('bare');
const W = 1500;
const H = 940;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'msedge', headless: !flag('headed'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
await ctx.routeWebSocket(/:\d+/, () => {});
await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{}' })));
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION|favicon|\/api\//.test(m.text())) errors.push(m.text().slice(0, 300));
});

const nextFrames = (n = 3) =>
  page.evaluate(
    (n) =>
      new Promise((r) => {
        let k = 0;
        const f = () => (++k >= n ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      }),
    n,
  );
const idle = async () => {
  await page.waitForFunction(
    async () => {
      const e = window.__engine;
      const s = window.__store.getState();
      if (!e || e.project !== s.project) return false;
      await e.whenWarm();
      await e.whenIdle();
      const st = e.getStatus();
      return !st.warming && st.building === 0 && !s.ui.busy;
    },
    null,
    { timeout: 120000, polling: 300 },
  );
  await nextFrames(2);
};
const mmToScreen = (mx, my) =>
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
async function dragMm(pts, steps = 4) {
  const sp = [];
  for (const [x, y] of pts) sp.push(await mmToScreen(x, y));
  await page.mouse.move(sp[0][0], sp[0][1]);
  await page.mouse.down();
  for (let i = 1; i < sp.length; i++) await page.mouse.move(sp[i][0], sp[i][1], { steps });
  await page.mouse.up();
}
const jobDone = async () => {
  await page.waitForFunction(() => window.__toolPrefs.getState().glitterBusy === null, null, { timeout: 120000, polling: 30 });
};
const counts = () =>
  page.evaluate(async () => {
    const p = window.__store.getState().project;
    const fmt = await import('/src/glitter/deposit/format.ts');
    const { assets } = window.__projectIO;
    let held = 0;
    let loose = 0;
    let caught = 0;
    for (const l of p.layers) {
      if (l.kind !== 'glitter' || !l.depositId) continue;
      const blob = assets.getAssetBlob(l.depositId);
      if (!blob) continue;
      const c = fmt.depositCounts(fmt.decodeDeposit(new Uint8Array(await blob.arrayBuffer())));
      held += c.held;
      loose += c.loose;
      caught += c.caught;
    }
    return { held, loose, caught };
  });

let failed = false;
try {
  const q = new URLSearchParams({ demo: '1', ids: 'fixed', level: 'all', theme: 'kraft', tab: 'layers' });
  await page.goto(`${BASE}/?${q}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => !!(window.__store && window.__engine && window.__toolPrefs && window.__store.getState().project.layers.length >= 7), null, { timeout: 180000 });
  const later = await page.$('.pp-restore .pp-x');
  if (later) await later.click().catch(() => {});
  await idle();
  // the star becomes foil; the card is put beside the tool's panel, as large as fits
  await page.evaluate(() => window.__store.getState().updateLayer('l1', (l) => void (l.look = { ...l.look, paper: { type: 'foil' } }), { label: 'Foil star' }));
  await page.keyboard.press('j');
  await nextFrames(6);
  await page.evaluate(() => {
    const s = window.__store.getState();
    const c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect();
    const fly = [...document.querySelectorAll('.tb-flyout, [class*=flyout]')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 100 && r.height > 200);
    const left = Math.max(c.left, ...fly.map((r) => r.right)) + 34;
    const right = c.right - 34;
    const top = c.top + 30;
    const bottom = c.bottom - 70;
    const { widthPx, heightPx } = s.project.canvas;
    const zoom = Math.min((right - left) / widthPx, (bottom - top) / heightPx);
    s.setUi({ zoom, panX: (left + right) / 2 - c.left - (widthPx * zoom) / 2, panY: (top + bottom) / 2 - c.top - (heightPx * zoom) / 2 });
  });
  await idle();
  if (SKILL !== null) {
    await page.evaluate((skill) => window.__store.getState().updateProject((d) => void (d.pieceDefaults = { ...(d.pieceDefaults ?? {}), skill }), { label: 'Skill' }), SKILL);
    await idle();
  }
  const card = await page.evaluate(() => {
    const c = window.__store.getState().project.canvas;
    return { w: (c.widthPx * 25.4) / c.dpi, h: (c.heightPx * 25.4) / c.dpi };
  });
  // a wavy line of glue low on the card
  const wave = Array.from({ length: 13 }, (_, i) => [card.w * (0.16 + (0.68 * i) / 12), card.h * 0.8 + Math.sin(i / 1.4) * 3]);
  if (BARE) {
    const y0 = card.h * 0.4;
    const y1 = card.h * 0.6;
    const r = card.h * 0.035;
    const u = card.w * 0.16;
    const at = (n) => card.w * (0.17 + 0.25 * n);
    const letters = [
      [[at(0) + u, y0], [at(0) + u, y1 - r], [at(0) + u / 2, y1], [at(0), y1 - r]],
      [[at(1), y0], [at(1), y1 - r], [at(1) + u / 2, y1], [at(1) + u, y1 - r], [at(1) + u, y0]],
      [[at(2), y0], [at(2), y1], [at(2) + u, y1]],
    ];
    for (const l of letters) {
      await dragMm(l, 8);
      await nextFrames(4);
    }
  } else {
    await dragMm(wave);
    await nextFrames(4);
  }
  // pour: plenty, back and forth over the whole card, then along the glue
  await page.getByRole('radio', { name: 'Pour', exact: true }).click();
  await page.evaluate(() => window.__toolPrefs.getState().set({ glitterStreamMm: 24 }));
  let k = 0;
  for (const fy of BARE ? [0.76, 0.86] : [0.16, 0.36, 0.56, 0.8]) {
    if (LAYERS > 1 && k++ === 2) {
      // a second glitter layer: the first is moved under the top piece, so the next pour (another colour) starts a new one
      await page.evaluate(() =>
        window.__store.getState().updateProject((d) => {
          const i = d.layers.findIndex((l) => l.kind === 'glitter');
          const [g] = d.layers.splice(i, 1);
          d.layers.splice(i - 1, 0, g);
        }, { label: 'Glitter under the top piece' }));
      await page.evaluate(() => window.__toolPrefs.getState().set({ glitterInk: 'red' }));
      await idle();
    }
    await dragMm(Array.from({ length: 9 }, (_, i) => [card.w * (0.08 + (0.84 * i) / 8), card.h * fy + Math.sin(i * 1.3) * 3]));
    await jobDone();
  }
  await idle();
  const glitterLayers = await page.evaluate(() => window.__store.getState().project.layers.filter((l) => l.kind === 'glitter' && l.depositId).length);
  if (TILT) {
    // the card seen at an angle (the 3D way of drawing): the blow must give the same result and not look broken
    await page.evaluate(async () => {
      const rm = (await import('/src/state/renderMode.ts')).useRenderMode;
      rm.getState().choose('three');
    });
    await page.waitForFunction(async () => (await import('/src/state/renderMode.ts')).useRenderMode.getState().status.canOrbit, null, { timeout: 120000, polling: 300 });
    await page.evaluate(async () => (await import('/src/state/renderMode.ts')).useRenderMode.getState().setOrbit({ yawDeg: 18, tiltDeg: 38, zoom: 1 }));
    await idle();
    await sleep(2500);
  }
  const before = await counts();
  await page.screenshot({ path: join(OUT, `${NAME}-before.png`) });
  // blow
  await page.getByRole('radio', { name: 'Blow', exact: true }).click();
  await page.evaluate(([strength, dir]) => window.__toolPrefs.getState().set({ glitterStrength: strength, glitterDir: dir }), [STRENGTH, DIR]);
  await nextFrames(3);
  // the blow is got ready ahead (ui/BlowFx.tsx); --cold presses before that is done, to see what happens then
  await page.waitForFunction(() => window.__gluesdayBlow && window.__gluesdayBlow.ready(), null, { timeout: 60000, polling: 50 }).catch(() => {});
  await sleep(300);
  let wasReady = await page.evaluate(() => !!(window.__gluesdayBlow && window.__gluesdayBlow.ready()));
  /** Presses Blow. With --cold the card is changed in the same instant, so nothing is ready when the press comes. */
  const pressBlow = async (button) => {
    if (!COLD) return button.click();
    wasReady = await page.evaluate(() => {
      window.__store.getState().updateProject((d) => void (d.name = (d.name || '') + ' '), { label: 'Touch' });
      const ready = window.__gluesdayBlow.ready();
      const all = document.querySelectorAll('.gl-action');
      const el = all[all.length - 1];
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      el.click();
      return ready;
    });
  };
  // frames of the page while it plays
  await page.evaluate(() => {
    const log = (window.__blowFilm = { press: 0, frames: [], busyEnd: 0, shown: 0, gone: 0 });
    const fx = document.querySelector('[data-testid=blow-fx]');
    const tick = (t) => {
      log.frames.push(t);
      if (log.press && !log.stir && window.__gluesdayBlow && window.__gluesdayBlow.stirring()) log.stir = t;
      if (log.press && !log.shown && fx && fx.style.display === 'block') log.shown = t;
      if (log.shown && !log.gone && fx && fx.style.display !== 'block') log.gone = t;
      if (log.press && !log.busyEnd && window.__toolPrefs.getState().glitterBusy === null && log.frames.length > 3) log.busyEnd = t;
      if (!log.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener('pointerdown', () => void (log.press = log.press || performance.now()), { capture: true });
  });
  const frames = join(OUT, NAME + '-frames');
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const button = page.locator('.gl-action').last();
  let film;
  let shots = [];
  if (STEPPED) {
    // A busy computer cannot work the blow out as fast as it plays, and the show then slows down with it. For a film of
    // how it plays on a free computer, the show's clock is stepped by hand: 1/30 s of the blow per picture, and a
    // picture is only taken when the run is far enough ahead.
    let n = 0;
    const shot = () => page.screenshot({ path: join(frames, String(n++).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 92 });
    await page.evaluate(() => window.__gluesdayBlow.filmClock(true));
    for (let i = 0; i < 10; i++) await shot();
    await pressBlow(button);
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('the film took longer than 15 minutes');
      const st = await page.evaluate(() => ({ playing: window.__gluesdayBlow.playing(), buf: window.__gluesdayBlow.buffer(), busy: window.__toolPrefs.getState().glitterBusy }));
      if (!st.playing && st.busy === null) break;
      if (!st.playing || (st.buf && st.buf.aheadMs < 40 && !st.buf.all)) {
        await sleep(40);
        continue;
      }
      const drew = await page.evaluate(() => {
        const a = window.__gluesdayBlow.step(1000 / 60);
        const b = window.__gluesdayBlow.step(1000 / 60);
        return a || b;
      });
      if (!drew) {
        await sleep(25);
        continue;
      }
      await nextFrames(2);
      await shot();
      if (n === (STRENGTH === 'hard' ? 50 : 40)) await page.screenshot({ path: join(OUT, `${NAME}-mid.png`) });
    }
    await page.evaluate(() => window.__gluesdayBlow.filmClock(false));
    await nextFrames(3);
    for (let i = 0; i < 24; i++) await shot();
    film = await page.evaluate(() => ({ ...window.__blowFilm, stop: (window.__blowFilm.stop = true), stats: window.__gluesdayBlow.stats() }));
    film.pictures = n;
    await page.screenshot({ path: join(OUT, `${NAME}-after.png`) });
  } else {
    // the page as it is painted, with the time of every picture (made into a film at that speed afterwards)
    const raw = join(OUT, NAME + '-raw');
    rmSync(raw, { recursive: true, force: true });
    mkdirSync(raw, { recursive: true });
    const cdp = await ctx.newCDPSession(page);
    cdp.on('Page.screencastFrame', (ev) => {
      const file = join(raw, String(shots.length).padStart(5, '0') + '.jpg');
      writeFileSync(file, Buffer.from(ev.data, 'base64'));
      shots.push({ file, t: ev.metadata.timestamp * 1000 });
      void cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
    await sleep(500);
    await pressBlow(button);
    await sleep(STRENGTH === 'hard' ? 1300 : 900);
    await page.screenshot({ path: join(OUT, `${NAME}-mid.png`) });
    await jobDone();
    await page.waitForFunction(() => document.querySelector('[data-testid=blow-fx]').style.display !== 'block', null, { timeout: 120000, polling: 50 });
    await sleep(700);
    film = await page.evaluate(() => ({ ...window.__blowFilm, stop: (window.__blowFilm.stop = true), stats: window.__gluesdayBlow ? window.__gluesdayBlow.stats() : null }));
    await cdp.send('Page.stopScreencast');
    await page.screenshot({ path: join(OUT, `${NAME}-after.png`) });
    // 30 pictures a second: at every tick the picture that was on screen then
    if (shots.length) {
      let k = 0;
      let n = 0;
      for (let t = shots[0].t; t <= shots.at(-1).t + 400; t += 1000 / 30) {
        while (k + 1 < shots.length && shots[k + 1].t <= t) k++;
        copyFileSync(shots[k].file, join(frames, String(n++).padStart(5, '0') + '.jpg'));
      }
    }
    rmSync(raw, { recursive: true, force: true });
  }
  const after = await counts();
  // one undo takes the whole blow back; a blow that is cut short by another change is over at once
  const same = (a, b) => a.loose === b.loose && a.caught === b.caught && a.held === b.held;
  const showing = () => page.evaluate(() => document.querySelector('[data-testid=blow-fx]').style.display === 'block');
  await page.keyboard.press('Control+z');
  await idle();
  const undone = await counts();
  await page.keyboard.press('Control+y');
  await idle();
  const redone = await counts();
  let cut = null;
  if (!REDUCED && !STEPPED) {
    await page.evaluate(([dir]) => window.__toolPrefs.getState().set({ glitterDir: dir }), [(DIR + 90) % 360]);
    await button.click();
    await page.waitForFunction(() => window.__toolPrefs.getState().glitterBusy === null, null, { timeout: 120000, polling: 20 });
    const wasShowing = await showing();
    const blownAgain = await counts();
    await page.keyboard.press('Control+z');
    await nextFrames(3);
    cut = { wasShowing, goneAfterUndo: !(await showing()), backToFirstBlow: same(await counts(), redone), clearedMore: blownAgain.loose + blownAgain.caught < redone.loose + redone.caught };
  }
  // the same card drawn afresh from what is stored must be the picture the show ended on
  const end = film.gone || film.busyEnd || film.frames.at(-1);
  const played = film.frames.filter((t) => t >= film.press && t <= end);
  const gaps = played.slice(1).map((t, i) => t - played[i]);
  const result = {
    strength: STRENGTH,
    stepped: STEPPED,
    skill: SKILL,
    reducedMotion: REDUCED,
    looseBefore: before.loose + before.caught,
    looseAfter: after.loose + after.caught,
    leftPercent: +(((after.loose + after.caught) / Math.max(1, before.loose + before.caught)) * 100).toFixed(1),
    heldBefore: before.held,
    heldAfter: after.held,
    glitterLayers,
    tilted: TILT,
    readyAtPress: wasReady,
    pressToStirMs: film.stir ? +(film.stir - film.press).toFixed(0) : null,
    oneUndoTakesItBack: same(undone, before),
    redoGivesItAgain: same(redone, after),
    cutShort: cut,
    pressToFirstMovingFlakeMs: film.stats && film.stats.firstMoveMs >= 0 ? Math.round(film.stats.pressToStartMs + film.stats.firstMoveMs) : null,
    pressToOverlayMs: film.shown ? +(film.shown - film.press).toFixed(0) : null,
    pressToResultOnCardMs: film.busyEnd ? +(film.busyEnd - film.press).toFixed(0) : null,
    showLengthMs: film.gone ? +(film.gone - film.press).toFixed(0) : null,
    framesPerSecond: played.length > 1 ? +(((played.length - 1) * 1000) / (played.at(-1) - played[0])).toFixed(1) : null,
    worstFrameGapMs: gaps.length ? +Math.max(...gaps).toFixed(0) : null,
    gapsOver50ms: gaps.filter((g) => g > 50).length,
    picturesFilmed: STEPPED ? film.pictures : shots.length,
    show: film.stats,
    peakFlakesDrawn: film.stats ? film.stats.peakFlakes : null,
    errors,
  };
  writeFileSync(join(OUT, `${NAME}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  if (errors.length) failed = true;
} catch (e) {
  console.log('FAILED', e?.stack ?? e);
  console.log(errors.join('\n'));
  failed = true;
} finally {
  await ctx.close();
  await browser.close();
}
process.exit(failed ? 1 : 0);
