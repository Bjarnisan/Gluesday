#!/usr/bin/env node
/**
 * The held-piece trial (render/heldAbove.ts): one drag with ?heldabove=1, and at three moments of it the picture as the trial draws it
 * beside the exact one of the very same moment (the trial switched off for one picture, drawn whole).
 *
 *   node tests/perf/heldabove.mjs --base http://127.0.0.1:8768 --card packed.gluesday --out <dir> [--zoom 1] [--piece low|middle|top]
 *
 * Needs a test build (window.__engine). Moments: the first picture laid over (the change-over), and after 40 and 60 moves. Writes
 * <dir>/m<k>-trial.png and m<k>-exact.png (the view), and moments.json: where the pointer was, the pictures laid and the strips made so far.
 * Only the demo or the packed card: no picture of a card of one's own leaves the computer.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const flag = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = flag('base', 'http://127.0.0.1:8768'), CARD = flag('card', 'packed.gluesday'), OUT = flag('out', 'heldabove-out');
const ZOOM = +flag('zoom', '1'), PIECE = flag('piece', 'low');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
const moments = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1130 }, deviceScaleFactor: 1.5 })).newPage();
  page.setDefaultTimeout(300000);
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all&heldabove=1`);
  await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
  const rest = async (ms) => {
    await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing && !window.__engine.renderer.kit.pendingCount; }, null, { polling: 100 });
    await sleep(ms);
  };
  await rest(1500);
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
    window.__was = window.__store.getState().project.id;
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, readFileSync(CARD).toString('base64'));
  await page.waitForFunction(() => window.__store.getState().project.id !== window.__was);
  await rest(6000);
  // a piece low in the stack, in the middle or on top, at a place where it is the top-most layer
  const pt = await page.evaluate(({ piece, zoom }) => {
    const st = window.__store.getState(), p = st.project, ls = p.layers, W = p.canvas.widthPx, H = p.canvas.heightPx, at = new Map();
    for (let y = 0.03; y < 1; y += 0.02) for (let x = 0.03; x < 1; x += 0.02) { const id = window.__engine.hitTest(x * W, y * H); if (id && !at.has(id)) at.set(id, [x * W, y * H]); }
    const ok = ls.map((l, i) => ({ id: l.id, i, kind: l.kind })).filter((l) => (l.kind === 'image' || l.kind === 'shape') && at.has(l.id));
    const m = ok[Math.round({ low: 0.1, middle: 0.5, top: 1 }[piece] * (ok.length - 1))], c = at.get(m.id), r = window.__engine.canvas.getBoundingClientRect();
    st.setUi({ zoom, panX: r.width / 2 - c[0] * zoom, panY: r.height / 2 - c[1] * zoom, tool: 'select' });
    const u = window.__store.getState().ui;
    return { i: m.i, kind: m.kind, x: r.x + u.panX + c[0] * u.zoom, y: r.y + u.panY + c[1] * u.zoom };
  }, { piece: PIECE, zoom: ZOOM });
  await page.mouse.move(pt.x + 200, pt.y + 40);
  await rest(1500);
  await page.mouse.move(pt.x, pt.y);
  await sleep(300);
  await page.mouse.down();
  const box = await page.locator('[data-testid=viewport]').boundingBox();
  const state = () => page.evaluate(() => { const h = window.__engine.renderer.heldAbove; if (!h) return null; const l = h.stopAt >= 0 ? window.__store.getState().project.layers[h.stopAt] : null; return { laid: h.laid, strips: h.strips, why: h.why, bytes: h.bytes(), stopAt: h.stopAt, stopKind: l?.kind, stopPaper: l?.paper?.id ?? l?.paperId ?? null }; });
  const both = async (k, s) => {
    await sleep(250);
    const was = await state();
    await page.screenshot({ path: join(OUT, `m${k}-trial.png`), clip: box });
    await page.evaluate(() => { window.__heldAboveOn = false; window.__engine.renderer.exactAgain(); window.__engine.requestRender(); });
    await sleep(600);
    await page.screenshot({ path: join(OUT, `m${k}-exact.png`), clip: box });
    await page.evaluate(() => { window.__heldAboveOn = true; });
    moments.push({ k, moves: s, pointer: { x: pt.x + 2 * s - box.x, y: pt.y + 1.2 * s - box.y }, ...was });
  };
  let first = false;
  for (let s = 1; s <= 60; s++) {
    await page.mouse.move(pt.x + 2 * s, pt.y + 1.2 * s);
    await sleep(16);
    if (!first && ((await state())?.laid ?? 0) > 0) (first = true), await both(1, s);
    if (s === 40) await both(2, s);
    if (s === 60) await both(3, s);
  }
  await page.mouse.up();
  writeFileSync(join(OUT, 'moments.json'), JSON.stringify({ card: CARD.split(/[\\/]/).pop(), zoom: ZOOM, piece: { ...pt, kind: pt.kind }, dpr: 1.5, moments }, null, 1));
  console.log(JSON.stringify(moments));
} finally {
  await browser.close();
}
