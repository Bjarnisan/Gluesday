#!/usr/bin/env node
/**
 * How far the picture is behind the hand: from the last input a picture knows of until the graphics chip has finished that picture (the
 * browser shows it one or two screen frames later). Dragging a piece, panning and zooming by wheel. The gaps between screen frames do not
 * show this: a page can keep 60 frames a second while the chip works on a picture from half a second ago.
 *
 *   node tests/perf/behind.mjs --base http://127.0.0.1:8766 [--busy file.gluesday] [--size 1920x1130] [--dpr 1.5] [--zooms fit,1]
 *                              [--queued 1|2|99] [--slow 60] [--visible] [--json out.json]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`) or the dev server. --queued: so many pictures may be on their way
 * (Engine.debugFlags.mostQueued; 99 = as it was before; an older build has no such switch). --slow: that many ms of extra work for the
 * graphics chip with every picture, to see on a fast computer what a slow one does.
 *
 * Per action: behind (median, p95, worst; ms), pictures (how many were drawn), a second (how many of them came per second), most (how many
 * were on their way at the same time), last (ms from the last input until the last picture that belongs to it was finished). A drag also
 * says what it really moved (dragged: "the piece", or what lay over it) and whether a place was found where a click takes the piece
 * itself (pressedOnTop).
 */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), BUSY = opt('busy', ''), SLOW = +opt('slow', 0), QUEUED = opt('queued', '');
const [width, height] = opt('size', '1440x900').split('x').map(Number);

const INSTALL = async ({ slow, queued }) => {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl, B = (window.__B = { on: false, input: 0, pics: [], open: 0, most: 0, slowMs: 0 });
  if (queued && e.constructor.debugFlags && 'mostQueued' in e.constructor.debugFlags) e.constructor.debugFlags.mostQueued = +queued;
  B.queued = e.constructor.debugFlags?.mostQueued ?? 'no switch';
  for (const k of ['pointermove', 'wheel']) window.addEventListener(k, () => (B.input = performance.now()), { capture: true, passive: true });
  // extra work for the chip, in a canvas of its own: the graphics process does one thing after another
  let work = () => {};
  if (slow) {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const g = c.getContext('webgl2'), sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, p = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0.,1.);}'));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;out vec4 o;uniform int n;void main(){float a=gl_FragCoord.x;for(int i=0;i<n;i++)a=fract(sin(a*1.7+float(i))*43.7);o=vec4(a);}'));
    g.linkProgram(p); g.useProgram(p);
    const n = g.getUniformLocation(p, 'n'), px = new Uint8Array(4), draw = (k) => { g.uniform1i(n, k); g.drawArrays(g.TRIANGLES, 0, 3); }, read = () => g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    // (several in a row: a chip that has just woken up is slower)
    const time = (k) => { draw(k); read(); const t = performance.now(); for (let i = 0; i < 4; i++) draw(k); read(); return (performance.now() - t) / 4; };
    time(10);
    let k = 200;
    for (let i = 0; i < 12; i++) { const ms = time(k); if (Math.abs(ms - slow) < 0.08 * slow) break; k = Math.max(10, Math.min(200000, Math.round((k * slow) / Math.max(1, ms)))); }
    B.slowMs = Math.round(time(k));
    work = () => (draw(k), g.flush());
  }
  const waiting = [];
  const look = () => {
    while (waiting.length && gl.getSyncParameter(waiting[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) { const w = waiting.shift(); gl.deleteSync(w.sync); w.pic.done = performance.now(); B.open--; }
    setTimeout(look, waiting.length ? 1 : 8);
  };
  look();
  const f0 = e.frame;
  e.frame = function () {
    const pic = { input: B.input, from: performance.now() };
    work();
    const out = f0.apply(this, arguments);
    if (B.on) { B.pics.push(pic); waiting.push({ pic, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }); gl.flush(); B.most = Math.max(B.most, ++B.open); }
    return out;
  };
  B.start = () => Object.assign(B, { pics: [], most: B.open, on: true });
  B.stop = async () => {
    await new Promise((d) => setTimeout(d, 300));
    const last = B.input;
    const t0 = performance.now();
    while (B.open && performance.now() - t0 < 20000) await new Promise((d) => setTimeout(d, 5));
    B.on = false;
    // (one that shows an input again, sharper, is not late)
    const seen = new Set(), P = B.pics.filter((p) => p.input && !seen.has(p.input) && seen.add(p.input)), L = P.map((p) => p.done - p.input).sort((a, b) => a - b), at = (q) => (L.length ? Math.round(L[Math.min(L.length - 1, Math.floor(q * L.length))]) : null);
    const own = B.pics.filter((p) => p.input === last);
    return { behind: { median: at(0.5), p95: at(0.95), worst: at(1) }, pictures: P.length, aSecond: P.length > 1 ? +(((P.length - 1) * 1000) / (P[P.length - 1].done - P[0].done)).toFixed(1) : null, most: B.most, last: own.length ? Math.round(own[0].done - last) : null };
  };
};

const browser = await chromium.launch({ channel: 'msedge', headless: !process.argv.includes('--visible'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: +opt('dpr', 1) })).newPage();
page.setDefaultTimeout(600000);
page.on('pageerror', (err) => console.log(`page error: ${err.message.slice(0, 300)}`));
// nothing is written to the computer's own cards
await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store && window.__store.getState().project.layers.length >= 7);
const wait = (ms) => page.waitForTimeout(ms), rest = async (ms = 1200) => {
  await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing && window.__engine.canvas.width === Math.round(window.__engine.canvas.clientWidth * devicePixelRatio); }, null, { timeout: 180000 });
  await wait(ms);
};
await rest(2500);
if (BUSY) {
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
    window.__was = window.__store.getState().project.id;
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, readFileSync(BUSY).toString('base64'));
  await page.waitForFunction(() => window.__store.getState().project.id !== window.__was);
  await rest(4000);
}
await page.evaluate(INSTALL, { slow: SLOW, queued: QUEUED });
const out = { queued: await page.evaluate(() => window.__B.queued), slowMs: await page.evaluate(() => window.__B.slowMs), canvas: await page.evaluate(() => [window.__engine.canvas.width, window.__engine.canvas.height]) };
const fit = await page.evaluate(() => { const u = window.__store.getState().ui; return { zoom: u.zoom, panX: u.panX, panY: u.panY }; });
const act = async (name, fn) => { await rest(); await page.evaluate(() => window.__B.start()); await fn(); out[name] = await page.evaluate(() => window.__B.stop()); };
for (const zs of opt('zooms', 'fit').split(',')) {
  await page.evaluate((f) => window.__store.getState().setUi(f), fit);
  const at = () => page.evaluate(() => {
    const s = window.__store.getState(), u = s.ui, ls = s.project.layers, r = window.__engine.canvas.getBoundingClientRect(), l = ls.find((x) => x.name === 'Gold star') ?? [...ls].reverse().find((x) => x.kind === 'shape');
    s.setUi({ tool: 'select' }); s.select([l.id]);
    return { x: r.x + u.panX + l.transform.x * u.zoom, y: r.y + u.panY + l.transform.y * u.zoom, cx: l.transform.x, cy: l.transform.y, w: r.width, h: r.height, rx: r.x, ry: r.y };
  });
  if (zs !== 'fit') { const p = await at(); await page.evaluate(([z, p]) => window.__store.getState().setUi({ zoom: z, panX: p.w / 2 - p.cx * z, panY: p.h / 2 - p.cy * z }), [+zs, p]); }
  await rest();
  let p = await at();
  // where a click takes the piece itself: a smear of glue or another piece may lie over its middle, and a press there drags that one
  const id = await page.evaluate(() => window.__store.getState().selection[0]);
  let onTop = false;
  for (let ring = 0; ring <= 4 && !onTop; ring++)
    for (let i = 0; i < Math.max(1, 8 * ring) && !onTop; i++) {
      const a = (2 * Math.PI * i) / Math.max(1, 8 * ring), x = p.x + 6 * ring * Math.cos(a), y = p.y + 6 * ring * Math.sin(a);
      await page.evaluate(() => window.__store.getState().select([]));
      await page.mouse.click(x, y);
      if ((await page.evaluate(() => window.__store.getState().selection)).join() === id) Object.assign(p, { x, y }), (onTop = true);
    }
  await page.evaluate((id) => window.__store.getState().select([id]), id);
  const places = () => page.evaluate(() => Object.fromEntries(window.__store.getState().project.layers.map((l) => [l.id, `${l.transform.x},${l.transform.y}`])));
  const was = await places();
  await page.mouse.move(p.x, p.y);
  await act(`drag ${zs}`, async () => {
    await page.mouse.down(); await wait(100);
    for (let i = 1; i <= 60; i++) { await page.mouse.move(p.x + 2.5 * i, p.y + 1.4 * i); await wait(16); }
    await page.mouse.up();
  });
  const now = await places(), moved = Object.keys(now).filter((k) => now[k] !== was[k]);
  Object.assign(out[`drag ${zs}`], { dragged: moved.includes(id) ? `the piece${moved.length > 1 ? ` and ${moved.length - 1} more` : ''}` : moved.length ? `not the piece but ${moved.length} other` : 'nothing', pressedOnTop: onTop });
  await page.evaluate(() => window.__store.getState().undo());
  const mx = p.rx + p.w / 2, my = p.ry + p.h / 2;
  await page.mouse.move(mx, my);
  await act(`pan ${zs}`, async () => {
    await page.mouse.down({ button: 'middle' }); await wait(60);
    for (let i = 1; i <= 60; i++) { await page.mouse.move(mx + 2 * i, my + 1.2 * i); await wait(16); }
    await page.mouse.up({ button: 'middle' });
  });
  await act(`zoom ${zs}`, async () => { for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, i < 12 ? -100 : 100); await wait(50); } });
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (opt('json', '')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
