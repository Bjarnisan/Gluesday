#!/usr/bin/env node
/**
 * How long the page stands still while something burns: the edges of a whole card, the edges of a card with ten large pieces, a hole burnt with the
 * match through a piece and the card under it, and the edges of a heart with two pieces that lies on a table, at each skill level. From the click (or from letting go of the match) until the picture is whole.
 *   node tests/burn/stops.mjs --base <url> [--only card,ten,hole,heart,folded] [--skills 0,0.25,0.5,0.75,1] [--parts 12] [--chrome <path of a browser>] [--mode standard] [--draw no] [--size 1300x1000]
 * A stop is the time the page takes to answer what is as urgent as a press of the hand. --parts n: also the n functions that took longest in each stretch over 50 ms (the
 * profiler makes everything a little slower: read the stops without it). --draw no: nothing is drawn, for a computer without a graphics card, where the
 * drawing would hide everything else: then only the page's own work and what it hands to the graphics driver is counted. (There a small window too: every
 * picture of the fire is put on the screen by the processor.)
 */
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), only = flag('only', 'card,ten,hole').split(','), skills = flag('skills', '0,0.25,0.5,0.75,1').split(',').map(Number);
const [width, height] = flag('size', '1300x1000').split('x').map(Number), parts = Number(flag('parts', 0)), chrome = flag('chrome', ''), mode = flag('mode', 'standard');

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'], ...(chrome ? { executablePath: chrome } : { channel: 'msedge' }) });
const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
page.setDefaultTimeout(120000);
if (flag('draw', 'yes') === 'no')
  await page.addInitScript(() => { for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer', 'generateMipmap']) WebGL2RenderingContext.prototype[k] = () => {}; });
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
await page.waitForFunction(() => window.__store && window.__engine);
await page.waitForTimeout(3000);
const cdp = await page.context().newCDPSession(page);

/** A card of its own for every run: the same one each time. */
const lay = (kind, skill) => page.evaluate(async ({ kind, skill, mode }) => {
  const { createProject, createShapeLayer } = await import('/src/model/factory.ts');
  const p = { ...createProject({}), id: `burn ${kind} ${skill}` };
  p.pieceDefaults = { ...p.pieceDefaults, skill };
  const { widthPx: W, heightPx: H } = p.canvas;
  const put = (n, w, h, x, y) => { const l = createShapeLayer(p, 'rect', ['#b03a2e', '#2e6b3a', '#caa24a', '#345f9a'][n % 4]); return { ...l, id: `l${n}`, seed: 11 + n, width: Math.round(w * W), height: Math.round(h * H), transform: { ...l.transform, x: x * W, y: y * H } }; };
  // (ten: large ones that reach the card's edge all round, partly over one another)
  p.layers = kind === 'ten' ? Array.from({ length: 10 }, (_, n) => put(n, 0.46, 0.3, n % 2 ? 0.76 : 0.24, 0.13 + 0.185 * (n >> 1))) : kind === 'hole' ? [put(0, 0.7, 0.7, 0.5, 0.5)] : kind === 'heart' ? [put(0, 0.6, 0.4, 0.25, 0.25), put(1, 0.5, 0.4, 0.75, 0.6)] : [];
  if (kind === 'heart') (p.background.shape = { v: 1, kind: 'heart' }), (p.finish = { ...p.finish, showSurface: true });
  let card = p;
  // (folded: every page has two large pieces that reach its edge; one is on the front, all four burn)
  if (kind === 'folded') {
    const { foldCard, pageContent, PAGE_IDS } = await import('/src/model/pages.ts');
    p.layers = [put(0, 0.6, 0.5, 0.7, 0.25), put(1, 0.6, 0.5, 0.7, 0.75)];
    card = foldCard(p, 'side');
    PAGE_IDS.slice(1).forEach((page, k) => { card.opening.parked[page] = { ...pageContent(card, page), layers: [put(10 + 2 * k, 0.6, 0.5, 0.5, 0.25), put(11 + 2 * k, 0.6, 0.5, 0.5, 0.75)] }; });
  }
  window.__store.getState().setProject(card);
  if (window.__engine.getRenderMode() !== mode) await window.__engine.setRenderMode(mode);
  await window.__engine.whenIdle();
  return [W, H];
}, { kind, skill, mode });

// (asked as a press of the hand would be: it comes in between the slices of work that is done in steps)
const watch = () => page.evaluate(() => {
  (window.__long = []).seen = new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration)));
  window.__long.seen.observe({ type: 'longtask' });
  const s = (window.__stops = { on: true, all: [] });
  let last = performance.now();
  const ask = () => scheduler.postTask(() => {
    const t = performance.now();
    if (t - last > 8) s.all.push([Math.round(last), Math.round(t - last)]);
    last = t;
    if (s.on) ask();
  }, { priority: 'user-blocking', delay: 1 });
  ask();
});
const stops = () => page.evaluate(() => { window.__stops.on = false; return window.__stops.all.map((s) => s[1]).sort((a, b) => b - a); });

async function burnEdges(kind) {
  await page.evaluate(async () => { const { burnEdges } = await import('/src/burn/session.ts'); window.__go = burnEdges; });
  // (a folded card's small pictures of its pages come a while after it is laid: not the fire's)
  await page.waitForTimeout(kind === 'folded' ? 9000 : 500);
  await watch();
  await page.evaluate(async () => {
    await window.__go();
    await window.__engine.whenIdle();
    // (what the picture did without is in it: 3D paper shows the card from before while the burnt one is built)
    do await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    while (window.__engine.awaits?.());
  });
}
async function burnHole() {
  await page.evaluate(async () => { const { holdMatch } = await import('/src/burn/session.ts'); holdMatch(); });
  const state = () => page.evaluate(() => document.querySelector('.burn-layer')?.burnState());
  const until = async (ok) => { for (let i = 0; i < 1200 && !ok((await state()) ?? {}, i); i++) await page.waitForTimeout(25); };
  await until((s) => s.ready);
  const at = await page.evaluate(() => { const { project: p, ui } = window.__store.getState(), r = document.querySelector('.burn-layer').getBoundingClientRect(); return [r.left + ui.panX + 0.45 * p.canvas.widthPx * ui.zoom, r.top + ui.panY + 0.45 * p.canvas.heightPx * ui.zoom]; });
  await page.mouse.move(...at);
  await page.mouse.down();
  // (a God-like hand burns no more than a small one)
  await until((s, i) => s.gone > 0.0022 || (s.gone > 0 && i > 60));
  await watch();
  await page.mouse.up();
  await page.keyboard.press(' ');
  await until((s) => !s.fire); await until((s) => !s.showing);
}

await lay('ten', 0.5); // (warm: what is made once for the whole visit is not the fire's)
for (const kind of only)
  for (const skill of skills) {
    await lay(kind, skill);
    if (parts) (await cdp.send('Performance.enable'), await cdp.send('Profiler.enable'), await cdp.send('Profiler.setSamplingInterval', { interval: 250 }), await cdp.send('Profiler.start'));
    const t = Date.now();
    await (kind === 'hole' ? burnHole : burnEdges)(kind);
    const s = await stops(), n = await page.evaluate(() => { const p = window.__store.getState().project; return `${p.burn ? 'the card' : 'no card'} and ${p.layers.filter((l) => l.burn).length} pieces burnt`; });
    console.log(`${kind.padEnd(5)} skill ${skill}: longest ${s[0] ?? 0} ms, next ${s.slice(1, 5).join(', ')}, longest single task ${await page.evaluate(() => Math.max(0, ...window.__long)) || 'under 50'}; over 50 ms ${s.filter((v) => v > 50).length}, together ${s.filter((v) => v > 50).reduce((a, v) => a + v, 0)} ms; ${Date.now() - t} ms in all; ${n}`);
    if (parts) {
      const { profile } = await cdp.send('Profiler.stop'), by = new Map(profile.nodes.map((q) => [q.id, q])), up = new Map();
      for (const q of profile.nodes) for (const c of q.children ?? []) up.set(c, q.id);
      const chain = (id) => { const seen = new Set(); for (let q = id; q !== undefined; q = up.get(q)) { const f = by.get(q).callFrame, k = `${f.functionName || '(no name)'} ${f.url.replace(/^.*\/(src|deps|chunks)\//, '').replace(/\?.*/, '')}`; seen.add(k); } return seen; };
      const list = (sums) => [...sums].filter(([k]) => !/^\((root|program|garbage)/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, parts).forEach(([k, ms]) => console.log(`        ${ms.toFixed(0).padStart(6)} ms  ${k}`));
      // (what the page was at in its longest stops: idle or program and nothing else = it waited for a processor or for the graphics driver)
      const zero = profile.startTime / 1000, clock = await page.evaluate(() => performance.now()), here = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Timestamp').value * 1000;
      for (const [at, ms] of (await page.evaluate(() => window.__stops.all)).sort((x, y) => y[1] - x[1]).slice(0, 6)) {
        const by1 = new Map(); let t = zero - (here - clock);
        profile.samples.forEach((id, i) => { t += profile.timeDeltas[i] / 1000; if (t > at && t <= at + ms) { const n = by.get(id).callFrame.functionName || '(no name)'; by1.set(n, (by1.get(n) ?? 0) + profile.timeDeltas[i] / 1000); } });
        console.log(`      stop of ${ms} ms: ${[...by1].sort((x, y) => y[1] - x[1]).slice(0, 7).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`);
      }
      // (each stretch without a rest longer than 50 ms, by itself)
      let from = 0, busy = 0, sums = new Map();
      profile.samples.forEach((id, i) => {
        const ms = profile.timeDeltas[i] / 1000, idle = /^\((idle|program)\)$/.test(by.get(id).callFrame.functionName);
        if (idle) { if (busy > 50) console.log(`      ${busy.toFixed(0)} ms at ${from.toFixed(0)}:`), list(sums); busy = 0; sums = new Map(); return; }
        if (!busy) from = profile.timeDeltas.slice(0, i).reduce((x, y) => x + y, 0) / 1000;
        busy += ms;
        for (const k of chain(id)) sums.set(k, (sums.get(k) ?? 0) + ms);
      });
    }
    await page.evaluate(async () => { const { putAwayMatch } = await import('/src/burn/session.ts'); putAwayMatch(); });
  }
await browser.close();
