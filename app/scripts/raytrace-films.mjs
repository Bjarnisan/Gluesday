#!/usr/bin/env node
/**
 * Checks the tracer's painted films (tape, glue, glitter) against sums done by hand, on a flat sheet under an even lamp and room:
 * paint + (1 - opacity) x what lies below, once more x (1 - opacity) when the film casts a shadow, and nothing where it is clear.
 *   node scripts/raytrace-films.mjs [--base http://localhost:5184]
 */
import { chromium } from 'playwright-core';

const i = process.argv.indexOf('--base');
const base = i > 0 ? process.argv[i + 1] : 'http://localhost:5184';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
let bad = 0;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${base}/raytracelab.html`);
  await page.waitForFunction(() => window.__rt, null, { timeout: 60000 });
  const rows = await page.evaluate(async () => {
    const { tracer: t, error } = window.__rt;
    if (error) throw new Error(error);
    const enc = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    const dec = (b) => (b / 255 <= 0.04045 ? b / 255 / 12.92 : ((b / 255 + 0.055) / 1.055) ** 2.4);
    const flat = (z, up, material) => ({ positions: new Float32Array([-900, -900, z, 900, -900, z, 900, 900, z, -900, 900, z]), normals: new Float32Array([0, 0, up, 0, 0, up, 0, 0, up, 0, 0, up]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), material });
    const PAPER = 0.5;
    /** Films from the lowest up: [colour x opacity, opacity, casts a shadow]. Returns [measured, expected]. */
    const run = async (films, lamp) => {
      const materials = [{ color: [PAPER, PAPER, PAPER], transmit: 0, thicknessMm: 0.2, roughness: 0.6, f0: 0, tooth: 0 }];
      const meshes = [flat(0, 1, 0)], textures = [];
      let want = PAPER;
      films.forEach(([rgb, a, shadow, solid], k) => {
        if (solid) {
          // a slab of see-through stuff: light passes it on the way down and on the way up
          const m = { color: [rgb, rgb, rgb], transmit: 0, thicknessMm: 0.3, roughness: 0.2, f0: 0, tooth: 0, opacity: a }, i = materials.push(m) - 1;
          meshes.push(flat(0.1 * (k + 1), 1, i), flat(0.1 * (k + 1) - 0.05, -1, i));
          want = rgb * a + want * (1 - a) ** 2;
          return;
        }
        const px = [enc(rgb), enc(rgb), enc(rgb), Math.round(a * 255)];
        const tex = textures.length;
        textures.push({ width: 8, height: 8, data: Uint8Array.from({ length: 256 }, (_, n) => px[n & 3]) });
        const film = { crop: [0, 0, 1, 1], shadow }, m = { color: [1, 1, 1], texture: tex, transmit: 0, thicknessMm: 0.1, roughness: 0.6, f0: 0, tooth: 0, film };
        meshes.push(flat(0.1 * (k + 1), 1, materials.push(m) - 1));
        if (shadow) meshes.push(flat(0.1 * (k + 1) - 0.05, -1, materials.push({ ...m, film: { ...film, under: true } }) - 1));
        const T = 1 - px[3] / 255;
        want = dec(px[0]) + want * T * (shadow ? T : 1);
      });
      const light = lamp ? { rigLights: [{ position: null, direction: [0.6, 0, 0.8], color: [1, 1, 1], radius: 0.05, falloff: null }], env: { zenith: [0, 0, 0], horizon: [0, 0, 0] } } : { env: { zenith: [1, 1, 1], horizon: [1, 1, 1] } };
      t.setScene({ meshes, materials, textures, lights: [], exposure: 1, view: { x: 0, y: 0, width: 20, height: 20 }, cameraHeightMm: 0, seed: 3, ...light }, 64, 64);
      while (t.samples < 256) await t.step(50, 256);
      const v = await t.readLinear(false);
      return [v.reduce((s, x) => s + x, 0) / v.length, want];
    };
    const out = [];
    for (const lamp of [true, false]) for (const [name, films] of Object.entries({
      'no film': [],
      'a clear film': [[0, 0, true]],
      'half glue': [[0.3, 0.5, false]],
      'half tape': [[0.3, 0.5, true]],
      'opaque tape': [[0.4, 1, true]],
      'gloss brighter than its opacity': [[0.35, 0.05, false]],
      'dark film': [[0.01, 0.7, true]],
      'clear solid glue': [[0.7, 0.1, false, true]],
      'cloudy solid glue': [[0.3, 0.6, false, true]],
      'solid glue on tape': [[0.3, 0.5, true], [0.7, 0.15, false, true]],
      'glue under tape under glitter': [[0.2, 0.3, false], [0.3, 0.5, true], [0.1, 0.2, false]],
    })) out.push([`${name}, ${lamp ? 'lamp' : 'room'}`, ...(await run(films, lamp))]);
    return out;
  });
  for (const [name, got, want] of rows) {
    const ok = Math.abs(got - want) < 0.004 + 0.01 * want;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} ${name}: ${got.toFixed(4)}, by hand ${want.toFixed(4)}`);
  }
} finally {
  await browser.close();
}
process.exitCode = bad ? 1 : 0;
