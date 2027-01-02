#!/usr/bin/env node
/**
 * Clear tape that reaches past the edge of the card (TAP-006), in numbers: how much one sees of it there, and that the part on the card is the very same with
 * and without. In the Standard view and 3D paper, on a wooden table and with the table off (there laid over the green of the cutting mat).
 *   node tests/tape/pastEdge.mjs --base <dev server> [--chrome <path of a browser>] [--out <folder for the pictures>] [--views standard,three] [--around wood,none]
 *   --fault: the strips without their mark (TapeLayer.edgeV), as if the cure were not there: must end with 1.
 * On the card the Standard view must be the same to the bit. 3D paper lays the strip on as one picture, a little evened out where it is made smaller: there a few dots
 * beside the edge may differ by one step of 255 (6 of half a million, 2 Jan).
 * Each card is drawn without its strips, with them as they were before, and with them. Ends with 1 if something is wrong.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), chrome = flag('chrome', ''), out = flag('out', ''), FAULT = process.argv.includes('--fault');
/** Of the part past the edge: the share that differs by 10 of 255 or more from what is behind it, and how strong the middle of its sides and its ends is there. */
const LEAST = { share: 40, line: 24 };
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--disable-gpu-watchdog', '--no-proxy-server'], ...(chrome ? { executablePath: chrome } : { channel: 'msedge' }) });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 900 } })).newPage();
page.setDefaultTimeout(900000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(BASE);
await page.waitForFunction(() => window.__store && window.__engine);
await page.waitForTimeout(3000);
let bad = 0;
for (const view of flag('views', 'standard,three').split(',')) for (const around of flag('around', 'wood,none').split(',')) {
  const r = await page.evaluate(async ({ view, around, FAULT }) => {
    const [{ createProject, createTapeLayer }, { tapeLaid }, { layoutOf }] = await Promise.all([import('/src/model/factory.ts'), import('/src/glue/tapeSkill.ts'), import('/src/render/capture/caps.ts')]);
    const engine = window.__engine, store = window.__store, DPI = 200, mm = DPI / 25.4, p = { ...createProject({ dpi: DPI, sizeMm: { w: 90, h: 90 } }), id: `past the edge ${around}`, createdAt: 1e12 };
    // (no glow of the camera: it spreads the light of the lines over the whole picture, by less than one step of 255 on the card, and would hide what this asks)
    p.finish = { ...p.finish, showSurface: around === 'wood', capture: { ...p.finish.capture, camera: { ...p.finish.capture.camera, glow: 0 } } };
    p.background = { ...p.background, color: '#b8352f', overEdge: 'out', surface: 'wood', paper: { ...p.background.paper, type: 'construction', tint: '#b8352f' } };
    const strips = [[88, 24, 0.06, 46, 21], [52, 86, 1.5, 42, 7], [84, 82, 0.8, 40, 33]].map(([x, y, turn, long, seed], n) => ({ ...createTapeLayer(p, x * mm, y * mm, turn), id: `strip ${n}`, seed, tape: 'clear', lengthMm: long, widthMm: 15, laid: tapeLaid(0.5) }));
    const withOut = strips.map(({ edgeV: _e, ...l }) => l), cards = { none: { ...p, layers: [] }, before: { ...p, layers: withOut }, now: { ...p, layers: FAULT ? withOut : strips } };
    store.getState().setProject(cards.now);
    if (engine.getRenderMode() !== view) await engine.setRenderMode(view);
    await engine.whenIdle();
    const pixels = async (b) => { const i = await createImageBitmap(b, { premultiplyAlpha: 'none' }), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const MAT = [38, 84, 66], got = {}, png = {};
    for (const [k, q] of Object.entries(cards)) {
      // (the same frame round all three: the strips say how far the picture reaches, so the one without them has them unseen)
      const b = await engine.exportPng(1, 'final', k === 'none' ? { ...cards.now, layers: cards.now.layers.map((l) => ({ ...l, opacity: 0 })) } : q);
      const i = await pixels(b), d = i.data;
      for (let o = 0; o < d.length; o += 4) { const a = d[o + 3] / 255; for (let c = 0; c < 3; c++) d[o + c] = d[o + c] * a + MAT[c] * (1 - a); d[o + 3] = 255; }
      got[k] = i;
      const c = new OffscreenCanvas(i.width, i.height); c.getContext('2d').putImageData(i, 0, 0);
      const u = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let t = ''; for (let n = 0; n < u.length; n += 0x8000) t += String.fromCharCode(...u.subarray(n, n + 0x8000)); png[k] = btoa(t);
    }
    const { width: w, height: h } = got.now, [X0, Y0, , ] = layoutOf(cards.now).frameRect, W = p.canvas.widthPx, H = p.canvas.heightPx, far = (a, b, o) => Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[o + c] - b.data[o + c])));
    const sum = { n: 0, hit: 0, was: 0, all: 0 }, side = [], onCard = { n: 0, differ: 0, most: 0 };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = x + 0.5 + X0, Y = y + 0.5 + Y0, o = 4 * (y * w + x);
      if (X > 1 && Y > 1 && X < W - 1 && Y < H - 1) { const d = far(got.now, got.before, o); onCard.n++; if (d) onCard.differ++, (onCard.most = Math.max(onCard.most, d)); continue; }
      if (X < W + 1 && Y < H + 1) continue;
      for (const s of strips) {
        const c = Math.cos(s.transform.rotation), n = Math.sin(s.transform.rotation), dx = X - s.transform.x, dy = Y - s.transform.y, u = Math.abs(dx * c + dy * n) / mm, v = Math.abs(-dx * n + dy * c) / mm;
        if (u > s.lengthMm / 2 || v > s.widthMm / 2) continue;
        const d = far(got.now, got.none, o);
        sum.n++; sum.all += d; if (d >= 10) sum.hit++; if (far(got.before, got.none, o) >= 10) sum.was++;
        if (v > s.widthMm / 2 - 0.45 || u > s.lengthMm / 2 - 1.2) side.push(d);
        break;
      }
    }
    side.sort((a, b) => b - a);
    return { size: [w, h], share: (100 * sum.hit) / sum.n, was: (100 * sum.was) / sum.n, mean: sum.all / sum.n, line: side.slice(0, side.length >> 2).reduce((a, b) => a + b, 0) / (side.length >> 2), onCard, png, frame: [X0, Y0] };
  }, { view, around, FAULT });
  const wrong = [...(r.share < LEAST.share ? ['hardly seen past the edge'] : []), ...(r.line < LEAST.line ? ['no line along its sides and ends'] : []), ...(r.onCard.most > (view === 'three' ? 1 : 0) || r.onCard.differ > (view === 'three' ? 20 : 0) ? [`changed on the card: ${r.onCard.differ} dots, by ${r.onCard.most} at most`] : [])];
  if (wrong.length) bad++;
  console.log(`${view.padEnd(9)}${around.padEnd(5)} past the edge ${r.share.toFixed(1)} % differ by 10 or more (before ${r.was.toFixed(1)}), ${r.mean.toFixed(1)} on average; the strongest quarter of its rim ${r.line.toFixed(1)}; on the card ${r.onCard.differ} of ${r.onCard.n} dots other than before${wrong.length ? `  WRONG: ${wrong.join('; ')}` : ''}`);
  if (out) for (const k of ['none', 'before', 'now']) writeFileSync(join(out, `${view}-${around}-${k}.png`), Buffer.from(r.png[k], 'base64'));
}
await browser.close();
process.exit(bad ? 1 : 0);
