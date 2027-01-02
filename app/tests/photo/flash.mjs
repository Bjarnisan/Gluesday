/**
 * A photo with the flash beside the same one without (RND-278), in numbers: a white card with a raised white square, a strip of clear tape and a corner that stands up.
 * Written to lay beside photos by a real phone (src/raytrace/photo/flash.ts FLASH says what was measured there).
 *
 *   node tests/photo/flash.mjs --base http://127.0.0.1:5173 [--angle above,table] [--long 1600] [--samples 64] [--out folder] [--only pad|tape|corner] [--software yes] [--chrome path]
 *
 * For each angle: how light the card is at nine places (0 to 255, the middle one of the three colours), how dark the paper is just beside the square on its left and on its right side and how
 * wide that is (mm), how many dots in a thousand are burnt out, and the time. In software keep to --only and small pictures: the shader of everything at once takes more than 14 GB to build there.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), angles = flag('angle', 'above,table').split(','), long = Number(flag('long', 1600)), samples = Number(flag('samples', 64)), out = flag('out', ''), only = flag('only', ''), software = !!flag('software', ''), chrome = flag('chrome', '');
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-gpu-watchdog'] : ['--use-angle=d3d11'])], ...(chrome ? { executablePath: chrome } : {}) });
const page = await (await browser.newContext({ viewport: { width: 900, height: 760 } })).newPage();
page.setDefaultTimeout(1800000);
page.on('pageerror', (e) => console.log('page error:', e.message));
if (software) await page.addInitScript(() => { if (window.GPUAdapterInfo) Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false }); });
await page.goto(`${BASE}/?view=full&level=all`);
await page.waitForFunction(() => window.__engine && window.__store);
await page.waitForTimeout(3000);
await page.evaluate(async (only) => {
  const F = await import('/src/model/factory.ts'), S = await import('/src/raytrace/photo/session.ts'), p = structuredClone(F.createProject({ name: 'Flash', dpi: 150 })), k = p.canvas.dpi / 25.4;
  p.id = 'p_flash'; p.createdAt = 1798000000000; p.background.color = '#ffffff'; p.background.surface = 'wood'; p.layers = [];
  delete p.markedAs; // (no traces of hands: they need more of the shader)
  const W = p.canvas.widthPx / k, H = p.canvas.heightPx / k, square = (id, x, y, glue) => { const q = F.createShapeLayer(p, 'rect', '#ffffff'); Object.assign(q, { id, seed: 5, width: 30 * k, height: 24 * k, transform: { ...q.transform, x: x * k, y: y * k, rotation: 0 }, look: { ...q.look, glue: { ...q.look?.glue, type: glue } } }); p.layers.push(q); return q; };
  if (!only || only === 'pad') square('pad', W / 2, H * 0.3, 'foam-pads');
  if (!only || only === 'corner') { const q = square('corner', W / 2, H * 0.78, 'none'); q.look.glue.lift = 0.9; }
  if (!only || only === 'tape') { const t = F.createTapeLayer(p, (W / 2) * k, (H / 2) * k); Object.assign(t, { id: 'tape', tape: 'clear', widthMm: 19, lengthMm: 80 }); p.layers.push(t); }
  window.__flash = { p, W, H, studio: await S.openStudio(p, undefined, undefined, null) };
}, only);
for (const id of angles) for (const flash of [false, true]) {
  const r = await page.evaluate(async ({ id, flash, long, samples }) => {
    const { p, W, H, studio } = window.__flash, C = await import('/src/raytrace/photo/camera.ts'), J = await import('/src/raytrace/photo/job.ts'), angle = C.anglesOf(null).find((a) => a.id === id), size = { ...J.pictureSize(angle, W, H, long), take: { n: 0, words: [] } }, t = performance.now();
    const img = await studio.take(angle, { ...size, samples, flash }), ms = performance.now() - t, cam = studio.aim(angle, size).camera, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const at = (x, y, z = 0.3) => { const d = [x - cam.eye[0], y - cam.eye[1], z - cam.eye[2]], f = dot(d, cam.forward); return [((dot(d, cam.right) / f / dot(cam.right, cam.right) + 1) / 2) * img.width, ((dot(d, cam.down) / f / dot(cam.down, cam.down) + 1) / 2) * img.height]; };
    const light = (x, y) => { const [a, b] = at(x, y).map(Math.round), v = []; if (a < 1 || b < 1 || a >= img.width - 1 || b >= img.height - 1) return NaN; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v.push(img.data[((b + j) * img.width + a + i) * 4 + 1]); return v.sort((q, w) => q - w)[4]; };
    const nine = [0.07, 0.5, 0.93].map((v) => [0.07, 0.42, 0.93].map((u) => light(W * u, H * v)));
    // beside the square, from its edge outwards: how dark at most, and how wide it is below nine tenths of the paper further on
    const beside = (way) => { const y = H * 0.3, e = W / 2 + way * 15, far = light(e + way * 6, y), v = Array.from({ length: 50 }, (_, i) => light(e + way * (i - 10) * 0.08, y)); return [Math.min(...v), (v.filter((q) => q < 0.9 * far).length * 0.08).toFixed(2), far]; };
    let burnt = 0; for (let i = 0; i < img.data.length; i += 4) if (Math.min(img.data[i], img.data[i + 1], img.data[i + 2]) >= 253) burnt++;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    return { nine, left: beside(-1), right: beside(1), burnt: (1000 * burnt) / (img.width * img.height), ms, png: c.toDataURL() };
  }, { id, flash, long, samples });
  console.log(`${id}, flash ${flash ? 'on' : 'off'}: card ${r.nine.map((a) => a.join(' ')).join(' / ')}; beside the square (darkest, mm, paper) left ${r.left.join(' ')}, right ${r.right.join(' ')}; burnt out ${r.burnt.toFixed(2)} in a thousand; ${(r.ms / 1000).toFixed(1)} s`);
  if (out) writeFileSync(`${out}/flash-${id}-${flash ? 'on' : 'off'}.png`, Buffer.from(r.png.split(',')[1], 'base64'));
}
await browser.close();
