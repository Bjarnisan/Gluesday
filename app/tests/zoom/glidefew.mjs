#!/usr/bin/env node
/**
 * Fewer new pictures in a glide of the zoom (render/glideFew.ts, ?glidefew=1): 16 notches of the wheel in, then 16 out, today and with
 * the trial, twice each by turns. For each glide: new pictures and pictures a second, how far a picture shown was from the scale wanted
 * (S over the picture's: under 1 is sharper than needed), the longest time nothing new reached the screen (fences after every picture
 * shown) and from the last notch to the sharp picture through the chip. With --shots, screenshots at notches 5, 10 and 16 in, and the
 * sharp picture, both ways. `calls`: for each glide call, how long the last full picture had been with the chip and whether it was
 * through (it always was: the browser gives the page no frame before).
 *
 *   node tests/zoom/glidefew.mjs --base http://127.0.0.1:5173 [--card some.gluesday] [--out dir] [--shots]
 *
 * Needs a test build or the dev server (window.__engine). The demo card when no card is given.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const flag = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = flag('base', 'http://127.0.0.1:5173'), CARD = flag('card', ''), OUT = flag('out', ''), SHOTS = process.argv.includes('--shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1130 }, deviceScaleFactor: 1.5 })).newPage();
  page.setDefaultTimeout(600000);
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
  await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
  const still = () => page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing && !window.__engine.renderer.kit.pendingCount; }, null, { polling: 50 });
  await still();
  if (CARD) {
    await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
      window.__was = [window.__store.getState().project.id, window.__store.getState().project.layers.length];
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, readFileSync(CARD).toString('base64'));
    // (a card made from the demo with fixed ids keeps its id: its layers tell it came)
    await page.waitForFunction(() => { const p = window.__store.getState().project; return p.id !== window.__was[0] || p.layers.length !== window.__was[1]; });
  }
  await still();
  await sleep(8000);
  await still();
  // every picture the view shows: page ms and when the chip is through it (a fence, looked at every ms)
  await page.evaluate(() => {
    const r = window.__engine.renderer, gl = r.kit.gl, G = (window.__G = { pics: [], wheel: [] }), wait = [];
    addEventListener('wheel', () => G.wheel.push(performance.now()), { capture: true });
    const glide = r.renderGlide;
    G.calls = [];
    r.renderGlide = function (...a) {
      const c = this.chipBehind, t = performance.now(), f = c?.fence, pre = f ? [Math.round(t - f.at), gl.getSyncParameter(f.sync, gl.SYNC_STATUS) === gl.SIGNALED, c.slow] : null;
      const out = glide.apply(this, a);
      G.calls.push([Math.round(t), pre, out ? 1 : 0]);
      return out;
    };
    const was = r.drawView;
    r.drawView = function (input, view, want) {
      const t0 = performance.now(), out = was.call(this, input, view, want), t1 = performance.now();
      if (!out) return out;
      const have = this.viewRegion?.scale ?? 0, S = want.scale;
      const p = { t0, page: t1 - t0, S, have, kept: !!want.keptOnly, stretch: !!want.stretch, draft: !!want.draft, land: !!want.land, chip: null };
      G.pics.push(p);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      wait.push({ p, sync });
      return out;
    };
    setInterval(() => {
      for (let i = wait.length - 1; i >= 0; i--) {
        const w = wait[i];
        if (gl.getSyncParameter(w.sync, gl.SYNC_STATUS) !== gl.SIGNALED) continue;
        w.p.chip = performance.now();
        gl.deleteSync(w.sync);
        wait.splice(i, 1);
      }
    }, 1);
  });
  const box = await page.locator('[data-testid=viewport]').boundingBox();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 - 40);
  const glide = async (dir, shots) => {
    await page.evaluate(() => { window.__G.pics = []; window.__G.wheel = []; window.__engine.renderer.glideFewStats = { worst: 1, longestMs: 0, held: 0 }; });
    for (let i = 0; i < 16; i++) {
      await page.mouse.wheel(0, dir === 'out' ? 100 : -100);
      if (shots && [5, 10, 16].includes(i + 1)) await page.screenshot({ path: `${shots}-n${i + 1}.png` });
      else await sleep(60);
    }
    await still();
    await sleep(1500);
    if (shots) await page.screenshot({ path: `${shots}-sharp.png` });
    return page.evaluate(() => {
      const G = window.__G, last = G.wheel.at(-1), first = G.wheel[0], pics = G.pics.filter((p) => p.t0 >= first);
      const inGlide = pics.filter((p) => p.land || p.t0 <= last);
      const sharp = pics.filter((p) => !p.draft).at(-1);
      const done = inGlide.map((p) => p.chip).filter((c) => c != null).sort((a, b) => a - b);
      let gap = 0;
      for (let i = 1; i < done.length; i++) gap = Math.max(gap, done[i] - done[i - 1]);
      const span = (done.at(-1) ?? first) - first;
      const nu = inGlide.filter((p) => !p.kept);
      const r1 = (v) => Math.round(v * 10) / 10;
      return {
        notchesMs: r1(last - first),
        newPictures: nu.length,
        halfOf: nu.filter((p) => p.stretch && p.page > 1).length,
        shown: inGlide.length,
        perSecond: r1((inGlide.length * 1000) / Math.max(1, span)),
        newChipMs: nu.map((p) => r1((p.chip ?? NaN) - p.t0)),
        newPageMs: nu.map((p) => r1(p.page)),
        under: Math.round(Math.max(...inGlide.map((p) => p.S / p.have)) * 1000) / 1000,
        over: Math.round(Math.max(...inGlide.map((p) => p.have / p.S)) * 1000) / 1000,
        longestGapMs: r1(gap),
        sharpMs: sharp && sharp.chip != null ? r1(sharp.chip - last) : null,
        stats: window.__engine.renderer.glideFewStats,
        calls: G.calls?.splice(0),
      };
    });
  };
  const res = [];
  if (OUT) mkdirSync(OUT, { recursive: true });
  for (const round of [1, 2]) {
    for (const on of [false, true]) {
      await page.evaluate((v) => { window.__glideFewOn = v; }, on);
      for (const dir of ['in', 'out']) {
        const g = await glide(dir, SHOTS && OUT && round === 1 && dir === 'in' ? `${OUT}/${on ? 'trial' : 'today'}` : null);
        res.push({ round, trial: on, dir, ...g });
        console.log(JSON.stringify(res.at(-1)));
        await sleep(1000);
      }
    }
  }
  if (OUT) writeFileSync(`${OUT}/glidefew.json`, JSON.stringify(res, null, 1));
} finally {
  await browser.close();
}
