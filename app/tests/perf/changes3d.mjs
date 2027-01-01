#!/usr/bin/env node
/**
 * How long 3D paper holds the page when a lot of the card changes at once: crumpled, smoothed, another edge, skill or style, undo, redo, paste, a page
 * turned, a card opened, burnt. On a card with ten large pieces, a crumpled one and the packed one (tests/zoom/cards.mjs).
 * --when yes: who was at work from when to when until the change is seen, on the page and in the workers (whenBook.mjs).
 * --heap <names of changes, or all>: after those, who holds the arrays of the page (tests/budget/heapBook.mjs).
 * --memory yes: after each change, when what nobody needs is gone: the page's own memory, the shapes and pictures three.js and the films have on the
 * graphics card, and the whole browser (Linux). Over a long series none of them should grow.
 * --what piece: one piece instead, moved, turned, in another colour, cut by another hand, and each taken back; "its own": when that piece was in the picture
 * as it now is (moved by hand it is there all the time). --layer: which one (packed: k10 is a large photo low down, q45 a small shape half way up).
 *   node tests/perf/changes3d.mjs --base <url> [--what card|piece] [--layer id] [--cards ten,creased,packed] [--only skill,undo,...] [--draw yes] [--parts 6] [--chrome <path of a browser>]
 * A stop is the time the page takes to answer what is as urgent as a press of the hand. Nothing is drawn unless asked: then only the page's own work is
 * counted, which a computer without a graphics card can do too. "until": when all of the new card was in the picture. --parts n: what the longest stops did.
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { snapshot } from '../budget/heapBook.mjs';
import { hook, told, watch } from './whenBook.mjs';
import { dress } from '../zoom/cards.mjs';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), chrome = flag('chrome', ''), parts = Number(flag('parts', 0)), only = flag('only', '').split(',').filter(Boolean);

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'], ...(chrome ? { executablePath: chrome } : { channel: 'msedge' }) });

/** What the processes of this browser hold together (PSS, MB), where the system says so. */
function browserMb() {
  try {
    const of = (pid) => readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(' ').filter(Boolean).flatMap((c) => [c, ...of(c)]);
    const by = of(process.pid).map((p) => { try { return [(/type=([\w-]+)/.exec(readFileSync(`/proc/${p}/cmdline`, 'utf8')) ?? [0, 'browser'])[1], Number(/Pss:\s+(\d+)/.exec(readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1]) / 1024]; } catch { return ['', 0]; } });
    const sum = (k) => Math.round(by.filter(([t]) => k.includes(t)).reduce((n, [, v]) => n + v, 0));
    return `; browser: page ${sum(['renderer'])}, graphics ${sum(['gpu-process'])}, rest ${sum(['browser', 'utility', 'zygote'])} MB`;
  } catch { return ''; }
}

/** What is done, in the page. Each begins from the card as the one before left it. */
const CHANGES = {
  skill: async () => { const { setPieceDefault } = await import('/src/state/pieceDefaults.ts'); setPieceDefault('skill', 0.2); },
  'undo skill': async () => window.__store.getState().undo(),
  'redo skill': async () => window.__store.getState().redo(),
  style: async () => { const { applyProjectStyle } = await import('/src/project/styleSwitch.ts'), now = window.__store.getState().project.styleId; applyProjectStyle(now === 'diorama' ? 'cutglue' : 'diorama'); },
  'undo style': async () => window.__store.getState().undo(),
  'edge torn': async () => window.__store.getState().updateProject((d) => void ((d.background.edge = 'torn'), (d.edgeSeen = 1)), { label: 'Card edge' }),
  'edge scissors': async () => window.__store.getState().updateProject((d) => void (d.background.edge = 'scissors'), { label: 'Card edge' }),
  'undo edge': async () => window.__store.getState().undo(),
  paste: async () => { const s = window.__store.getState(), { copySelection, pastePieces } = await import('/src/ui/viewport/shortcuts.ts'); s.select(s.project.layers.filter((l) => l.kind === 'shape' || l.kind === 'image').slice(0, 5).map((l) => l.id)); copySelection(); pastePieces(); },
  'undo paste': async () => window.__store.getState().undo(),
  crumple: async () => { const { crumpleShow } = await import('/src/crumple/show/run.ts'); await crumpleShow(5); },
  smooth: async () => { const { smoothMore } = await import('/src/crumple/actions.ts'); smoothMore(); },
  'undo smooth': async () => window.__store.getState().undo(),
  'undo crumple': async () => window.__store.getState().undo(),
  'burn edges': async () => { const { burnEdges } = await import('/src/burn/session.ts'); await burnEdges(); },
  'undo burn': async () => window.__store.getState().undo(),
  fold: async () => { const { fold } = await import('/src/ui/pages/pageOps.ts'); fold('side'); },
  'turn page': async () => { const { showPage } = await import('/src/ui/pages/pageOps.ts'); showPage('inside-right'); },
  'turn back': async () => { const { showPage } = await import('/src/ui/pages/pageOps.ts'); showPage('front'); },
  open: async () => { const { showCard } = await import('/src/ui/pages/card3d/cardView.ts'); await showCard('open'); },
  'open: skill': async () => { const { setPieceDefault } = await import('/src/state/pieceDefaults.ts'); setPieceDefault('skill', 0.3); },
  'open: burn': async () => { const { burnEdges } = await import('/src/burn/session.ts'); await burnEdges(); },
};

/** The same for one piece (window.__one). */
const undo = async () => window.__store.getState().undo();
const PIECE = {
  drag: async () => window.__byHand((t, k) => { t.x += 0.12 * k * window.__store.getState().project.canvas.widthPx; t.y -= 0.05 * k * window.__store.getState().project.canvas.heightPx; }), 'undo drag': undo,
  turn: async () => window.__byHand((t, k) => { t.rotation += 0.5 * k; }), 'undo turn': undo,
  'moved by key': async () => window.__store.getState().updateLayer(window.__one, (l) => { l.transform.x += 12; }, { label: 'Move' }),
  colour: async () => window.__store.getState().updateLayer(window.__one, (l) => { if (l.fill?.color) l.fill.color = '#1d7a86'; else l.look = { ...l.look, paper: { ...l.look.paper, type: 'kraft' } }; }, { label: 'Colour' }), 'undo colour': undo,
  'its skill': async () => { const { setLook } = await import('/src/ui/panels/layerOps.ts'); setLook([window.__one], 'cut', { skill: 0.15 }); }, 'undo its skill': undo,
  higher: async () => window.__store.getState().updateLayer(window.__one, (l) => { l.elevationMm = 3; }, { label: 'Depth' }), 'undo higher': undo,
};
const what = flag('what', 'card') === 'piece' ? PIECE : CHANGES;

for (const card of flag('cards', 'ten,creased,packed').split(',')) {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 600 }, reducedMotion: 'reduce' })).newPage();
  page.setDefaultTimeout(900000);
  const when = flag('when', 'no') !== 'no';
  if (when) await page.addInitScript(watch);
  if (flag('draw', 'no') === 'no')
    await page.addInitScript(() => { for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer', 'generateMipmap']) WebGL2RenderingContext.prototype[k] = () => {}; });
  page.on('pageerror', (e) => console.log('page error:', e.message.slice(0, 200)));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto(`${BASE}/?demo=1&ids=fixed`);
  await page.waitForFunction(() => window.__engine && window.__projectIO?.io && window.__store?.getState().project.layers.length >= 7);
  if (card === 'ten')
    await page.evaluate(async () => {
      const { createProject, createShapeLayer } = await import('/src/model/factory.ts'), p = { ...createProject({}), id: 'changes ten' }, { widthPx: W, heightPx: H } = p.canvas;
      p.pieceDefaults = { ...p.pieceDefaults, skill: 0.5 };
      p.layers = Array.from({ length: 10 }, (_, n) => { const l = createShapeLayer(p, 'rect', ['#b03a2e', '#2e6b3a', '#caa24a', '#345f9a'][n % 4]); return { ...l, id: `l${n}`, seed: 11 + n, width: Math.round(0.46 * W), height: Math.round(0.3 * H), transform: { ...l.transform, x: (n % 2 ? 0.76 : 0.24) * W, y: (0.13 + 0.185 * (n >> 1)) * H } }; });
      window.__store.getState().setProject(p);
    });
  else await page.evaluate(dress, card);
  await page.evaluate(async () => {
    /** All of the card as it is now is in the picture. */
    window.__there = async () => { for (let n = 0; n < 3; ) { await window.__engine.whenIdle(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); n = window.__engine.awaits() || window.__engine.builder.isBusy() || window.__engine.renderer.held || window.__engine.renderer.again ? 0 : n + 1; } };
    await window.__engine.setRenderMode('three');
    await window.__there();
  });
  const one = await page.evaluate((id) => {
    const all = window.__store.getState().project.layers;
    window.__one = (all.find((l) => l.id === id) ?? all.find((l) => l.id === 'q45') ?? all.find((l) => l.id === 'l4') ?? all.find((l) => l.kind === 'shape')).id;
    window.__byHand = async (to) => {
      const e = window.__engine, s = window.__store.getState(), t0 = { ...s.project.layers.find((l) => l.id === window.__one).transform };
      // (the hand presses on it, and moves a moment later: Viewport.tsx foresee)
      const { foreseeMarks } = await import('/src/render/peelBake.ts'), { moveCost } = await import('/src/state/moveCost.ts'), p = s.project, mm = 25.4 / p.canvas.dpi, marks = [];
      moveCost(p, [window.__one], Date.now(), marks);
      foreseeMarks(marks, p.peels, p.canvas.widthPx * mm, p.canvas.heightPx * mm);
      await new Promise((r) => setTimeout(r, 150));
      e.setInteracting(true, [window.__one]);
      for (let k = 1; k <= 15; k++) { await new Promise((r) => setTimeout(r, 16)); s.updateLayer(window.__one, (l) => { Object.assign(l.transform, t0); to(l.transform, k / 15); }, { label: 'Move', coalesce: `xf:${to}` }); }
      e.setInteracting(false);
      window.__stops.let = performance.now();
    };
    /** When the piece in the 3D picture is the one the card has now, where it is now. */
    window.__own = async () => {
      const e = window.__engine, was = e.renderer.scene?.scene, key = (q) => q?.sheets.filter((s) => s.layerId === window.__one && !s.material.decal).map((s) => s.meshVersion + s.materialVersion).join();
      const before = key(was);
      for (;;) { await new Promise((r) => requestAnimationFrame(r)); const now = e.renderer.scene?.scene; if (now !== was && key(now) !== before) return performance.now(); if (!window.__stops.on) return NaN; }
    };
    return window.__one;
  }, flag('layer', ''));
  if (what === PIECE) console.log(`${card}: the piece ${one}`);
  const cdp = await page.context().newCDPSession(page);
  if (when) await page.evaluate(hook);
  for (const [name, change] of Object.entries(what)) {
    if (only.length && !only.includes(name)) continue;
    if (card === 'creased' && ['crumple', 'undo crumple'].includes(name)) continue;
    await page.waitForTimeout(400);
    if (parts) (await cdp.send('Profiler.enable'), await cdp.send('Profiler.setSamplingInterval', { interval: 250 }), await cdp.send('Profiler.start'));
    await page.evaluate(() => {
      const s = (window.__stops = { on: true, all: [] });
      let last = performance.now();
      s.t0 = last;
      const ask = () => scheduler.postTask(() => { const t = performance.now(); if (t - last > 8) s.all.push([last, t - last]); last = t; if (s.on) ask(); }, { priority: 'user-blocking', delay: 1 });
      ask();
    });
    const until = await page.evaluate(`window.__itself = window.__own(), (${change.toString()})().then(() => window.__there()).then(() => { window.__stops.on = false; return performance.now() - (window.__stops.let ?? window.__stops.t0); }).catch((e) => { window.__stops.on = false; return 'failed: ' + e.message; })`);
    const own = what === PIECE ? await page.evaluate(() => window.__itself.then((t) => Math.round(t - (window.__stops.let ?? window.__stops.t0)))) : null;
    const all = (await page.evaluate(() => window.__stops.all)).sort((a, b) => b[1] - a[1]), ms = all.map((q) => Math.round(q[1]));
    console.log(`${card.padEnd(8)} ${name.padEnd(14)} longest ${String(ms[0] ?? 0).padStart(5)} ms, next ${ms.slice(1, 4).join(', ').padEnd(16)} over 50: ${ms.filter((v) => v > 50).length}, together ${ms.filter((v) => v > 50).reduce((a, v) => a + v, 0)} ms; until ${typeof until === 'number' ? `${Math.round(until)} ms` : until}${own === null ? '' : `; its own ${own} ms`}`);
    if (when) console.log(await page.evaluate(told));
    if (flag('memory', 'no') !== 'no') {
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize, backingStorageSize = 0 } = await cdp.send('Runtime.getHeapUsage'), gpu = await page.evaluate(() => { const r = window.__engine.renderer, { geometries, textures } = r.three?.info.memory ?? {}; return { geometries, textures, films: Math.round(((r.decals?.bytes ?? 0) + (r.flats?.bytes ?? 0)) / 1048576) }; });
      console.log(`      page ${Math.round(usedSize / 1048576)} + ${Math.round(backingStorageSize / 1048576)} MB, ${gpu.geometries} shapes, ${gpu.textures} pictures, films ${gpu.films} MB${browserMb()}`);
    }
    if (flag('heap', '').split(',').includes(name) || flag('heap', '') === 'all') {
      const { table, all: bytes, ways } = await snapshot(cdp, 30), mb = (v) => (v / 1e6).toFixed(0).padStart(6);
      console.log(`      arrays ${mb(bytes)} MB: ${table.filter(([, v]) => v > 5e6).sort((a, b) => b[1] - a[1]).map(([w, v]) => `${w} ${(v / 1e6).toFixed(0)}`).join('; ')}`);
      for (const [w, [v, n]] of ways) console.log(`      ${mb(v)} MB ${String(n).padStart(5)}  ${w.slice(-230)}`);
    }
    if (parts) {
      const { profile } = await cdp.send('Profiler.stop'), by = new Map(profile.nodes.map((q) => [q.id, q])), up = new Map(), clock = await page.evaluate(() => performance.timeOrigin), zero = profile.startTime / 1000;
      for (const q of profile.nodes) for (const c of q.children ?? []) up.set(c, q.id);
      const now = await page.evaluate(() => performance.now()), here = (await cdp.send('Performance.enable'), await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Timestamp').value * 1000;
      for (const [at, len] of [...all.slice(0, 3).filter((q) => q[1] > 50), [await page.evaluate(() => window.__stops.let ?? window.__stops.t0), 1e5]]) {
        const sum = new Map(); let t = zero - (here - now);
        profile.samples.forEach((id, i) => { t += profile.timeDeltas[i] / 1000; if (t <= at || t > at + len) return; const seen = new Set(); for (let q = id; q !== undefined; q = up.get(q)) { const f = by.get(q).callFrame, k = `${f.functionName || '(no name)'}:${f.lineNumber + 1}`; if (!seen.has(k)) seen.add(k), sum.set(k, (sum.get(k) ?? 0) + profile.timeDeltas[i] / 1000); } });
        console.log(`      ${len > 9e4 ? 'in all' : `stop of ${Math.round(len)} ms`}: ${[...sum].filter(([k]) => !/^\(root|^\(no name/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, parts).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`);
      }
      void clock;
    }
  }
  await page.close();
}
await browser.close();
