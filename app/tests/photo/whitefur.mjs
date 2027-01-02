/**
 * How light the fur of a white pipe cleaner is in a photo, against the cream card beside it, and what makes the difference: one card, one thing changed at a time.
 * Written because the same pipe cleaner came out white (fur 0.73, card 0.67) in the cloud and grey (0.31) here. It was not the computer but the card: foil somewhere on it
 * dimmed all that has no coat (1 Jan 2027, `mirroredAs` 3 cures it; the last two cases). Two photos of it are not
 * possible there: the ones with the glue beside the stem ("as it is") need a shader that takes more than 14 GB to build in software.
 *
 *   node tests/photo/whitefur.mjs --base http://127.0.0.1:5173 [--samples 12] [--only name,name] [--chrome path] [--out folder]
 *
 * Fur: median of its luminance (linear, white 1). `here`: what the software one gave, 8 to 12 samples.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), n = Number(flag('samples', 12)), only = flag('only', '').split(',').filter(Boolean), chrome = flag('chrome', ''), folder = flag('out', '');
const GLUE = ['src/raytrace/fromScene3d.ts', 'squeezedGlue(lines,', '(() => [])(lines,'], bounces = (k) => ['src/raytrace/RayRenderer.ts', '{ bounces: 16 }', `{ bounces: ${k} }`];
const FOIL = "const s = F.createShapeLayer(p, 'rect', '#c0c4c8'); s.id = 'foil'; s.seed = 52; s.width = 24 * k; s.height = 30 * k; s.transform = { ...s.transform, x: 88 * k, y: 91 * k, rotation: 0 }; s.look = { ...s.look, paper: { type: 'foil', printMode: 'none', tint: null, wrinkle: 0.3, aging: 0 } }; p.layers.push(s);";
// name, what is changed in the program (file, text, other text), what is changed on the card, and the median here
const CASES = [
  ['as it is', [], '', 'not possible'],
  ['no glue beside it', [GLUE], '', 0.73],
  ['no glue: 2 bounces', [GLUE, bounces(2)], '', 0.36],
  ['no glue: 3 bounces', [GLUE, bounces(3)], '', 0.43],
  ['no glue: 6 bounces', [GLUE, bounces(6)], '', 0.56],
  ['no glue: 40 bounces', [GLUE, bounces(40)], '', '-'],
  ['as it is: 40 bounces', [bounces(40)], '', 'not possible'],
  ['no glue: triangles in halves', [GLUE, ['src/raytrace/RayRenderer.ts', 'fit === "split"', 'true']], '', 0.72],
  ['no glue: thin fur of before', [GLUE], 'delete l.furV', 0.74],
  ['foil on the card', [], FOIL, 'not tried'],
  ['foil, as on older cards', [], `${FOIL} p.mirroredAs = 2;`, 'not tried'],
  ['no glue: on white paper', [GLUE], "p.layers[0].fill = { ...p.layers[0].fill, color: '#ffffff' }", 0.67],
];
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(flag('software', '') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-gpu-watchdog'] : [])], ...(chrome ? { executablePath: chrome } : flag('software', '') ? {} : { channel: 'msedge' }) });
for (const [name, patches, change, here] of CASES) {
  if (only.length && !only.includes(name)) continue;
  const page = await (await browser.newContext({ viewport: { width: 900, height: 760 } })).newPage();
  page.setDefaultTimeout(1800000);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  if (flag('software', '')) await page.addInitScript(() => { if (window.GPUAdapterInfo) Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false }); });
  for (const file of new Set(patches.map((q) => q[0])))
    await page.route(`**/${file}*`, async (r) => { const a = await r.fetch(); let t = await a.text(); for (const [f, from, to] of patches) if (f === file) { if (!t.includes(from)) console.log(`not found in ${f}: ${from}`); t = t.split(from).join(to); } await r.fulfill({ response: a, body: t }); });
  await page.goto(`${BASE}/?view=full&level=all`);
  await page.waitForFunction(() => window.__engine && window.__store);
  await page.waitForTimeout(3000);
  try {
    const r = await page.evaluate(async ({ n, change }) => {
    const F = await import('/src/model/factory.ts'), M = await import('/src/craftbox/model.ts'), C = await import('/src/raytrace/photo/camera.ts'), { openStudio } = await import('/src/raytrace/photo/session.ts'), W = await import('/src/render/workSurface.ts');
    const p = structuredClone(F.createProject({ name: 'Try' })), k = p.canvas.dpi / 25.4; p.background.color = '#f1ece0'; p.id = 'p_all67'; p.createdAt = 1798000000000; p.background.surface = 'wood';
    const q = F.createShapeLayer(p, 'rect', '#1c1c1e'); q.id = 'sheet'; q.seed = 57; q.width = 74 * k; q.height = 34 * k; q.transform = { ...q.transform, x: 50 * k, y: 148 * k, rotation: 0.03 }; q.look = { ...q.look, paper: { ...q.look.paper, type: 'construction', printMode: 'none' }, glue: { ...q.look.glue, type: 'glue-stick' } };
    const pts = Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [20 + 60 * t, 148 + 5 * Math.sin(8 * t)]; }), A = { angle: 'table', long: 1400, take: { n: 0, words: [] }, at: [50, 148, 3.5], cream: [50, 120, 0.6] };
    const l = M.createCraftLayer('yarn', 50 * k, 148 * k, { yarn: 'pipe', color: '#f4f2ec', sizeMm: 6, seed: 66, path: pts.map(([x, y]) => [(x - 50) * k, (y - 148) * k]) }); l.id = 'pipe'; p.layers = [q, l]; if (change) Function('p', 'l', 'A', 'F', 'k', change)(p, l, A, F, k);
    const t0 = performance.now(), desk = W.workSurfaceForCanvas?.(p.canvas, 'right', undefined), s = await openStudio(p, undefined, desk, null), ang = C.anglesOf(null).find((a) => a.id === A.angle), w = Math.round(A.long * 0.75), size = { width: w, height: A.long, samples: n, ...(A.take ? { take: A.take } : {}) };
    await s.take(ang, { ...size, samples: 1, part: { x: 0, y: 0, width: 8, height: 8 } }); const c0 = s.aim(ang, size).camera, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], at = (X, Y, Z) => { const d = [X - c0.eye[0], Y - c0.eye[1], Z - c0.eye[2]], f = dot(d, c0.forward); return [(dot(d, c0.right) / dot(c0.right, c0.right) / f + 1) / 2 * w, (dot(d, c0.down) / dot(c0.down, c0.down) / f + 1) / 2 * A.long]; };
    const sc = at(A.at[0] + 1, A.at[1], A.at[2])[0] - at(...A.at)[0], m = at(...A.at), z = Math.round((A.wide ?? 12) * sc), zh = Math.round((A.high ?? A.wide ?? 12) * sc), img = await s.take(ang, { ...size, part: { x: Math.round(m[0] - z / 2), y: Math.round(m[1] - zh / 2), width: z, height: zh } }), e = at(...A.cream), img2 = await s.take(ang, { ...size, samples: 6, part: { x: Math.round(e[0]) - 9, y: Math.round(e[1]) - 9, width: 18, height: 18 } }); s.close();
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, Y = (d, i) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]), qs = (v) => [0.25, 0.5, 0.75].map((f) => v.sort((a, b) => a - b)[Math.floor(f * (v.length - 1))].toFixed(3)).join(' ');
    // the fur: within 2.2 mm of its line, by the points of the line as the camera sees them
    const line = pts.map(([x, y]) => at(x, y, 3.5)), fur = []; for (let i = 0; i < img.data.length; i += 4) { const X = (i / 4) % img.width + Math.round(m[0] - z / 2), Yy = Math.floor(i / 4 / img.width) + Math.round(m[1] - zh / 2); let d = 1e9; for (let j = 1; j < line.length; j++) { const [ax, ay] = line[j - 1], [bx, by] = line[j], u = Math.min(1, Math.max(0, ((X - ax) * (bx - ax) + (Yy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); d = Math.min(d, Math.hypot(X - ax - u * (bx - ax), Yy - ay - u * (by - ay))); } if (d < 2.2 * sc * 0.9) fur.push(Y(img.data, i)); }
    const cream = []; for (let i = 0; i < img2.data.length; i += 4) cream.push(Y(img2.data, i)); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer ?? img.data), img.width, img.height), 0, 0);
    return { png: c.toDataURL(), text: `ppm ${sc.toFixed(1)} fur ${qs(fur)} cream ${qs(cream)} s ${Math.round((performance.now() - t0) / 1000)}` };
    }, { n, change });
    console.log(`${name.padEnd(30)} ${r.text} | here ${here}`);
    if (folder) writeFileSync(`${folder}/whitefur-${name.replace(/\W+/g, '-')}.png`, Buffer.from(r.png.split(',')[1], 'base64'));
  } catch (e) { console.log(`${name.padEnd(30)} failed: ${String(e.message).split('\n')[0]}`); }
  await page.close();
}
await browser.close();
