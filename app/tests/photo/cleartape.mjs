#!/usr/bin/env node
/**
 * Clear tape over a cord in a photo: how much of the light comes from what is under it (raytrace/matter/body.ts aloft). Two photos of the same wool on the same card, with a strip of
 * clear tape across it and without, and the same places compared: the card in the shade of the wool, the card on its lit side, the wool. 1 = as light as without the tape.
 *   node tests/photo/cleartape.mjs --base <dev server> [--software 1] [--chrome <path of a browser>] [--samples 16] [--out <folder for the pictures>]
 * (Dark wool is a little lighter under it: the film mirrors the room.) Lit as the tape leans, and not as it lies itself, the card was a white roof beside the wool: 1.18 on the lit side and 0.63 in the shade (now 0.85 and 0.98). Ends with 1 if it is so again.
 * `--software`: without a graphics card. What this card does not need is then left out of the program of a photo (how a print, its paper and its age are coloured): whole it takes more
 * memory to build than there is.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), software = !!flag('software', ''), chrome = flag('chrome', ''), out = flag('out', ''), samples = Number(flag('samples', 16));
/** Least and most that may come from there. */
const LIMITS = { lit: [0.75, 1.03], shade: [0.85, 1.2], wool: [0.95, 1.4] };
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--no-proxy-server', ...(software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-gpu-watchdog'] : [])], ...(chrome ? { executablePath: chrome } : software ? {} : { channel: 'msedge' }) });
const page = await (await browser.newContext({ viewport: { width: 900, height: 760 } })).newPage();
page.setDefaultTimeout(1800000);
page.on('pageerror', (e) => console.log('page error:', e.message));
if (software) await page.addInitScript(() => {
  if (window.GPUAdapterInfo) Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false });
  const plain = { dyeAt: 'var d: Dye; d.base = m.color; d.ink = vec3f(1.0); return d;', smoothedAt: 'return vec4f(0.0);', pebbleAt: 'return vec3f(0.0);' }, was = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (d) {
    let code = d.code;
    if (d.label === 'trace') for (const [f, body] of Object.entries(plain)) {
      const at = code.indexOf(`fn ${f}(`);
      if (at < 0) throw new Error(`no ${f} in the program any more`);
      const i = code.indexOf('{', at); let n = 0, j = i;
      for (;; j++) { if (code[j] === '{') n++; if (code[j] === '}' && !--n) break; }
      code = `${code.slice(0, i)}{ ${body} }${code.slice(j + 1)}`;
    }
    return was.call(this, { ...d, code });
  };
});
await page.goto(`${BASE}/?view=full&level=all`);
await page.waitForFunction(() => window.__engine && window.__store);
await page.waitForTimeout(8000);
const r = await page.evaluate(async (samples) => {
  const F = await import('/src/model/factory.ts'), M = await import('/src/craftbox/model.ts'), C = await import('/src/raytrace/photo/camera.ts'), { openStudio } = await import('/src/raytrace/photo/session.ts');
  const X = 60, Y = 90, long = 2000, wide = Math.round(long * 0.75), ang = C.anglesOf(null).find((a) => a.id === 'table'), pics = {}, seen = {};
  for (const name of ['bare', 'taped']) {
    const p = structuredClone(F.createProject({ name: 'Tape' })), k = p.canvas.dpi / 25.4; p.id = 'p_tape'; p.createdAt = 1798000000000; p.background.color = '#f1ece0';
    const cord = M.createCraftLayer('yarn', X * k, Y * k, { yarn: 'wool', color: '#b3262c', sizeMm: 3.2, seed: 66, path: Array.from({ length: 41 }, (_, i) => [(i - 20) * k, 3 * Math.sin(i / 7) * k]) }); cord.id = 'cord';
    const tape = F.createTapeLayer(p, X * k, Y * k, 1.5); Object.assign(tape, { id: 'tape', seed: 3, tape: 'clear', lengthMm: 34, widthMm: 14 });
    p.layers = name === 'bare' ? [cord] : [cord, tape];
    const s = await openStudio(p, undefined, undefined, null), size = { width: wide, height: long, samples, take: { n: 0, words: [] } };
    await s.take(ang, { ...size, samples: 1, part: { x: 0, y: 0, width: 8, height: 8 } });
    const c = s.aim(ang, size).camera, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], at = (x, y) => { const d = [x - c.eye[0], y - c.eye[1], 1 - c.eye[2]], f = dot(d, c.forward); return [((dot(d, c.right) / dot(c.right, c.right) / f + 1) / 2) * wide, ((dot(d, c.down) / dot(c.down, c.down) / f + 1) / 2) * long]; };
    const [mx, my] = at(X, Y), mm = at(X + 1, Y)[0] - mx, side = Math.round(20 * mm), img = await s.take(ang, { ...size, part: { x: Math.round(mx - side / 2), y: Math.round(my - side / 2), width: side, height: side } });
    s.close();
    const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), w = img.width, h = img.height, Yy = (x, y) => { const i = 4 * (y * w + x); return 0.2126 * lin(img.data[i]) + 0.7152 * lin(img.data[i + 1]) + 0.0722 * lin(img.data[i + 2]); }, mid = (v) => v.sort((a, b) => a - b)[v.length >> 1];
    const lit = [], shade = [], wool = [], free = [];
    for (let x = Math.round(0.25 * w); x < 0.68 * w; x++) {
      let a = -1, b = 0; for (let y = 0; y < h; y++) if (Yy(x, y) < 0.25) { if (a < 0) a = y; b = y; }
      if (a < 0) continue;
      for (let t = 0.4; t < 1.5; t += 0.2) lit.push(Yy(x, Math.max(0, Math.round(a - t * mm))));
      for (let t = 1; t < 2.4; t += 0.2) shade.push(Yy(x, Math.min(h - 1, Math.round(b + t * mm))));
      for (let f = 0.25; f < 0.8; f += 0.1) wool.push(Yy(x, Math.round(a + f * (b - a))));
    }
    for (let y = Math.round(0.25 * h); y < 0.45 * h; y++) for (let x = 0; x < 0.05 * w; x++) free.push(Yy(x, y));
    const one = mid(free); seen[name] = { lit: mid(lit) / one, shade: mid(shade) / one, wool: mid(wool) / one };
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), w, h), 0, 0); pics[name] = cv.toDataURL();
  }
  return { pics, seen };
}, samples);
await browser.close();
let bad = 0;
for (const [k, [least, most]] of Object.entries(LIMITS)) { const v = r.seen.taped[k] / r.seen.bare[k], ok = v >= least && v <= most; if (!ok) bad = 1; console.log(`${k.padEnd(6)} ${v.toFixed(2)} of what is there without the tape (${least} to ${most})${ok ? '' : '  <<'}`); }
if (out) for (const [k, u] of Object.entries(r.pics)) writeFileSync(join(out, `cleartape-${k}.png`), Buffer.from(u.split(',')[1], 'base64'));
process.exit(bad);
