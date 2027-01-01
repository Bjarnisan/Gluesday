#!/usr/bin/env node
/**
 * Where burnt paper tape ends in the Standard view: strips of masking and washi tape over all four edges of a card, burned, on a table and without one,
 * drawn every way that goes through that view: on screen, saved, as the small picture of the history, and as the file for the printer at home. Beyond the line
 * where 3D paper ends a strip (build/tapeHoles.ts) the picture has to be that of the same card without the strips.
 *   node tests/burn/tapeEnds.mjs --base <url> [--chrome <path of a browser>] [--out <folder for the pictures>] [--only table,none] [--edge out,cut,-]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), chrome = flag('chrome', ''), out = flag('out', '');
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'], ...(chrome ? { executablePath: chrome } : { channel: 'msedge' }) });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 900 } })).newPage();
page.setDefaultTimeout(240000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
await page.waitForFunction(() => window.__store && window.__engine);
await page.waitForTimeout(3000);
await page.addStyleTag({ content: 'body.bare * { visibility: hidden !important; } body.bare canvas.vp-canvas { visibility: visible !important; }' });
await page.exposeFunction('shootPage', async (box) => (await page.screenshot({ clip: box })).toString('base64'));
await page.evaluate(() => { window.shoot = async () => { const c = window.__engine.canvasEl ?? document.querySelector('canvas'), b = c.getBoundingClientRect(); document.body.classList.add('bare'); c.style.setProperty('visibility', 'visible', 'important'); const t = await window.shootPage({ x: b.x, y: b.y, width: b.width, height: b.height }); document.body.classList.remove('bare'); return Uint8Array.from(atob(t), (q) => q.charCodeAt(0)); }; });
let bad = 0;
for (const around of flag('only', 'none,table').split(',')) for (const edge of flag('edge', 'out,cut,-').split(',')) {
  const all = await page.evaluate(async ({ around, edge }) => {
    const [{ createProject, createTapeLayer }, { burnTheEdges }, { tapeHoles }, { ownEdgeAt }, { layerMatrix }, { planExport, defaultOptions }, { shoot }] = await Promise.all([
      import('/src/model/factory.ts'), import('/src/burn/actions.ts'), import('/src/build/tapeHoles.ts'), import('/src/build/ownTear.ts'), import('/src/engine/Engine.ts'), import('/src/export/choices.ts'), import('/src/export/shot.ts')]);
    const engine = window.__engine, store = window.__store, p = { ...createProject({ dpi: 150, sizeMm: { w: 90, h: 90 } }), id: `ends ${around} ${edge}`, createdAt: 1e12 }, mm = 150 / 25.4;
    p.finish = { ...p.finish, showSurface: around === 'table' };
    const strip = (id, tape, x, y, turn, color) => ({ ...createTapeLayer(p, x * mm, y * mm, turn), id, seed: 21, tape, color, lengthMm: 30, widthMm: 13, pattern: 1, overEdge: edge === '-' ? undefined : edge });
    p.layers = [[30, 3, 1.5], [87, 30, 0.1], [60, 87, 1.65], [3, 60, -0.1]].flatMap(([x, y, turn], n) => ['masking', 'washi'].map((tape, k) => strip(`${tape} ${n}`, tape, n % 2 ? x : x + 26 * k - 8, n % 2 ? y + 26 * k - 8 : y, turn, k ? '#7fb7a8' : '#e3d3a4')));
    store.getState().setProject(p);
    if (engine.getRenderMode() !== 'standard') await engine.setRenderMode('standard');
    const still = async () => { for (let n = 0; n < 4; n = engine.awaits() ? 0 : n + 1) { await engine.whenIdle(); await new Promise((r) => setTimeout(r, 60)); } };
    await still();
    await burnTheEdges();
    await still();
    const q = store.getState().project, bare = { ...q, layers: q.layers.map((l) => ({ ...l, opacity: 0 })) }, lines = q.layers.map((l) => [l, tapeHoles(q, l, layerMatrix(l, null), null)]);
    const pixels = async (b) => { const i = await createImageBitmap(b), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const home = (r) => planExport(r, 'home', { ...defaultOptions('home', r), format: 'png' });
    const text = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(t); };
    const ways = {
      saved: (r) => engine.exportPng(1, 'final', r),
      history: (r) => engine.exportPng(0.4, 'preview', r),
      home: (r) => { const plan = home(r); return shoot(plan.project, 1, true); },
      screen: async (r) => { store.getState().updateProject((d) => { d.layers.forEach((l, i) => (l.opacity = r.layers[i].opacity)); }, { noHistory: true }); await still(); await new Promise((a) => requestAnimationFrame(() => requestAnimationFrame(a))); return new Blob([await window.shoot()]); },
    };
    const found = [];
    for (const [way, make] of Object.entries(ways)) {
      const a = await make(q);
      if (!a) continue;
      const b = await make(bare), A = await pixels(a), B = await pixels(b), W = p.canvas.widthPx;
      // (the picture's frame round the card: what is round the card is the same on all sides)
      const { layoutOf } = await import('/src/render/capture/caps.ts'), ui = store.getState().ui, dpr = devicePixelRatio, frame = layoutOf(way === 'home' ? home(q).project : q).frameRect, s = way === 'screen' ? ui.zoom * dpr : A.width / (frame[2] - frame[0]), [X0, Y0] = way === 'screen' ? [-ui.panX / ui.zoom, -ui.panY / ui.zoom] : frame;
      const left = {};
      for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) {
        const X = (x + 0.5) / s + X0, Y = (y + 0.5) / s + Y0, o = 4 * (y * A.width + x);
        const d = Math.max(...[0, 1, 2].map((c) => Math.abs(A.data[o + c] - B.data[o + c])));
        if (d < 24) continue;
        // (beyond every line it could belong to)
        let near = null, most = -Infinity;
        for (const [l, e] of lines) { if (!e || X < e.x0 || Y < e.y0 || X > e.x0 + e.w * e.cell || Y > e.y0 + e.h * e.cell) continue; const v = ownEdgeAt(e, X, Y); if (v > most) (most = v), (near = l.id); }
        if (near && most < -0.5) left[near] = (left[near] ?? 0) + 1 / (s * mm) ** 2;
      }
      found.push({ way, size: [A.width, A.height], left, png: await text(a) });
    }
    return found;
  }, { around, edge });
  for (const { way, size, left, png } of all) {
    // (mm2 of a strip beyond its line: a shadow's rim is less than half of one)
    const over = Object.entries(left).filter(([, v]) => v > 0.5);
    if (over.length) bad++;
    console.log(`${around.padEnd(6)}${edge.padEnd(4)} ${way.padEnd(8)} ${size.join('x').padEnd(10)} ${over.length ? `LEFT ${over.map(([k, v]) => `${k}: ${v.toFixed(1)} mm2`).join(', ')}` : 'every strip ends on its line'}`);
    if (out) writeFileSync(join(out, `${around}-${edge}-${way}.png`), Buffer.from(png, 'base64'));
  }
}
await browser.close();
process.exitCode = bad ? 1 : 0;
