#!/usr/bin/env node
/**
 * How much light and dark the dent of a pen makes across its line (TXT-22), by numbers: straight lines of a ballpoint and a pencil on several papers, a lamp 22 degrees
 * high across them, drawn in the Standard view and in 3D paper with the dent and without. For a photo the dent is read back from the very film it is given and lit as plain
 * matt paper by the same lamp (no photo is taken, so a software drawing card will do).
 *   node tests/ink/penDent.mjs --base <dev server> [--chrome <path of a browser>] [--out <folder for the pictures>] [--views standard,three,photo] [--json <file>] [--than <json of another build>]
 *   --usual: the lamp of a new card in place of the low one (Standard and 3D paper).
 * Each number: the lightest beside the line less the darkest, in % of the bare paper, from the mean along the line (so the ink, which is the same on both sides of a line, falls out).
 * With --than the share of that build's is told, and the script ends with 1 where it is not 60 to 75 % (of what was more than 3 %: one step of a picture is about 0.9 % of light).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), chrome = flag('chrome', ''), out = flag('out', ''), than = flag('than', '') && JSON.parse(readFileSync(flag('than', ''), 'utf8'));
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--disable-gpu-watchdog', '--no-proxy-server'], ...(chrome ? { executablePath: chrome } : { channel: 'msedge' }) });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 900 } })).newPage();
page.setDefaultTimeout(900000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
await page.waitForFunction(() => window.__store && window.__engine);
await page.waitForTimeout(3000);
const all = {}, usual = process.argv.includes('--usual');
let bad = 0;
for (const view of flag('views', 'standard,three,photo').split(',')) for (const paper of ['cardstock', 'construction', 'printer']) {
  const r = await page.evaluate(async ({ view, paper, usual }) => {
    const [{ createProject, createTextLayer }, { packStroke }, { inkFilm }, { FLAT, PRESSED_MOST }, { srgbToLinear }, { writeJob }, { runInk }] = await Promise.all(['/src/model/factory.ts', '/src/build/drawing.ts', '/src/raytrace/films.ts', '/src/raytrace/skin.ts', '/src/three/scene3d/linear.ts', '/src/build/written.ts', '/src/build/inkRun.ts'].map((m) => import(/* @vite-ignore */ m)));
    const engine = window.__engine, store = window.__store, DPI = 300, mm = DPI / 25.4, LAMP = 22, pens = { ballpoint: 0.45, pencil: 0.9 };
    const card = (dent) => {
      const p = { ...createProject({ dpi: DPI, sizeMm: { w: 60, h: 40 } }), id: `dent ${paper}`, createdAt: 1e12 };
      p.background = { ...p.background, color: '#f4f2ec', paper: { ...p.background.paper, type: paper, tint: '#f4f2ec' } };
      p.lighting = { ...p.lighting, ...(usual ? {} : { azimuthDeg: 180, elevationDeg: LAMP }) };
      const cam = p.finish.capture; if (cam?.camera) p.finish = { ...p.finish, capture: { ...cam, camera: { ...cam.camera, glow: 0, noise: 0, vignette: 0 } } };
      p.layers = Object.entries(pens).map(([tool, wide], n) => {
        const l = createTextLayer(p, ''), s = packStroke(tool, '#26324f', wide, [[0, -12], [0, 0], [0, 12]].map(([x, y]) => [x, y]), 0.7, 1);
        if (!dent) delete s.dent;
        Object.assign(l, { id: `${tool}`, seed: 5 + n, name: tool, written: { v: 1, tool, e: 4, strokes: [s] } });
        l.transform = { ...l.transform, x: (20 + 20 * n) * mm, y: 20 * mm, rotation: 0, scale: 1 };
        return l;
      });
      return p;
    };
    const found = {};
    if (view === 'photo') {
      for (const [tool, wide] of Object.entries(pens)) {
        const k = 18, ink = runInk({ stroke: packStroke(tool, '#26324f', wide, [[0, -12], [0, 0], [0, 12]], 0.7, 1), pxPerMm: k, paper, seed: 1 }), { width: w, height: h } = ink;
        const film = inkFilm({ piece: { key: 'm', width: w, height: h, albedo: { width: w, height: h, data: ink.rgba }, ink }, opacity: 1, under: [0.8, 0.8, 0.8], toUv: [k / w, 0, 0, -k / h, 0, 1] }, true), s = film.skin, to = Math.tan(((90 - LAMP) * Math.PI) / 180), sum = new Float64Array(s.width);
        for (let y = Math.round(s.height * 0.3); y < s.height * 0.7; y++) for (let x = 0; x < s.width; x++) { const v = s.data[4 * (y * s.width + x) + 1], slope = film.tex.data.length && v ? ((srgbToLinear(v / 255) / FLAT - 1) / 0.98) * PRESSED_MOST : 0; sum[x] += Math.max(0, 1 - slope * to) / Math.round(s.height * 0.4); }
        found[tool] = 100 * (Math.max(...sum) - Math.min(...sum));
      }
      return { found };
    }
    const grey = {}, png = {};
    for (const dent of [true, false]) {
      const p = card(dent);
      store.getState().setProject(p);
      if (engine.getRenderMode() !== view) await engine.setRenderMode(view);
      for (let n = 0; n < 4; n = engine.awaits() ? 0 : n + 1) { await engine.whenIdle(); await new Promise((a) => setTimeout(a, 80)); }
      const b = await engine.exportPng(1, 'final', p), i = await createImageBitmap(b), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0);
      grey[dent] = { w: i.width, h: i.height, d: g.getImageData(0, 0, i.width, i.height).data };
      const u = new Uint8Array(await b.arrayBuffer()); let t = ''; for (let n = 0; n < u.length; n += 0x8000) t += String.fromCharCode(...u.subarray(n, n + 0x8000)); png[dent ? 'dent' : 'none'] = btoa(t);
    }
    const { w, h } = grey.true, x0 = (w - 60 * mm) / 2, y0 = (h - 40 * mm) / 2, lin = (v) => (v / 255) ** 2.2;
    Object.keys(pens).forEach((tool, n) => {
      const X = Math.round(x0 + (20 + 20 * n) * mm), R = Math.round(2.5 * mm), a = [], far = [];
      for (let x = -R; x <= R; x++) { let s = 0, q = 0, k = 0; for (let y = Math.round(y0 + 13 * mm); y < y0 + 27 * mm; y++) { const o = 4 * (y * w + X + x) + 1; (s += lin(grey.true.d[o])), (q += lin(grey.false.d[o])), k++; } a.push(s / q); if (Math.abs(x) > 2 * mm) far.push(s / q); }
      const rest = far.reduce((p, c) => p + c, 0) / far.length;
      found[tool] = 100 * (Math.max(...a) - Math.min(...a)) / rest;
      // (what the eye has: the paper beside the ink, out to 1.2 mm)
      const near = a.filter((_, i) => Math.abs(i - R) / mm > pens[tool] / 2 + 0.06 && Math.abs(i - R) / mm < 1.2);
      found[`${tool}, beside its ink`] = 100 * (Math.max(...near) - Math.min(...near)) / rest;
    });
    return { found, png };
  }, { view, paper, usual });
  for (const [tool, v] of Object.entries(r.found)) {
    const key = `${view} ${paper} ${tool}`, was = than && than[key], share = was ? (100 * v) / was : 0, wrong = was > 3 && (share < 60 || share > 75);
    all[key] = v;
    if (wrong) bad++;
    console.log(`${key.padEnd(50)} ${v.toFixed(1).padStart(5)} %${was ? `   was ${was.toFixed(1)}: ${share.toFixed(0)} % of it${wrong ? '  WRONG' : ''}` : ''}`);
  }
  if (out && r.png) for (const k of ['dent', 'none']) writeFileSync(join(out, `${view}-${paper}-${k}.png`), Buffer.from(r.png[k], 'base64'));
}
await browser.close();
if (flag('json', '')) writeFileSync(flag('json', ''), JSON.stringify(all, null, 1));
process.exit(bad ? 1 : 0);
