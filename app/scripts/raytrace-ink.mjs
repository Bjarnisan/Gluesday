#!/usr/bin/env node
/**
 * Checks how the tracer lets light through a printed sheet, against sums done by hand: an endless thin sheet close above endless
 * paper in an even room. What shows is R + T^2 q / (1 - R' q): R of the side seen, R' of the side below, q the paper under it, and
 * T = t sqrt(the darker of the two sides), the same whichever side the ink is on.
 *   node scripts/raytrace-ink.mjs [--base http://localhost:5184]
 */
import { chromium } from 'playwright-core';

const i = process.argv.indexOf('--base');
const base = i > 0 ? process.argv[i + 1] : 'http://localhost:5184';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
let bad = 0;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${base}/raytracelab.html`, { timeout: 120000 });
  await page.waitForFunction(() => window.__rt, null, { timeout: 60000 });
  const rows = await page.evaluate(async () => {
    const { tracer: t, error } = window.__rt;
    if (error) throw new Error(error);
    const enc = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    const dec = (b) => (b / 255 <= 0.04045 ? b / 255 / 12.92 : ((b / 255 + 0.055) / 1.055) ** 2.4);
    const flat = (z, up, material) => ({ positions: new Float32Array([-900, -900, z, 900, -900, z, 900, 900, z, -900, 900, z]), normals: new Float32Array([0, 0, up, 0, 0, up, 0, 0, up, 0, 0, up]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), material });
    const Q = 0.6, THROUGH = 0.45, WHITE = dec(enc(0.8)), INK = dec(enc(0.06));
    const reflect = (c) => { const own = THROUGH * THROUGH * c, k = 1 + 0.8 * c; return Math.max(0.02 * c, (k - Math.sqrt(Math.max(0, k * k - 3.2 * (c - 0.8 * own)))) / 1.6); };
    const byHand = (above, below) => { const T = THROUGH * Math.sqrt(Math.min(above, below)); return reflect(above) + (T * T * Q) / (1 - reflect(below) * Q); };
    // a print: the left half of the sheet inked, the right half bare
    const print = { width: 64, height: 8, data: Uint8Array.from({ length: 2048 }, (_, n) => (n % 4 === 3 ? 255 : enc(((n >> 2) % 64) < 32 ? INK : WHITE))) };
    const run = async (inkUp, x) => {
      const plain = { color: [WHITE, WHITE, WHITE], transmit: THROUGH, thicknessMm: 0.1, roughness: 0.6, f0: 0, tooth: 0 };
      const inked = { ...plain, color: [1, 1, 1], texture: 0 };
      const other = (m) => ({ color: m.color, texture: m.texture });
      const [top, under] = inkUp ? [inked, plain] : [plain, inked];
      const materials = [{ color: [Q, Q, Q], transmit: 0, thicknessMm: 0.2, roughness: 0.6, f0: 0, tooth: 0 }, { ...top, behind: other(under) }, { ...under, behind: other(top) }];
      t.setScene({ meshes: [flat(0, 1, 0), flat(0.4, 1, 1), flat(0.3, -1, 2)], materials, textures: [print], lights: [], exposure: 1, view: { x, y: 0, width: 20, height: 20 }, cameraHeightMm: 0, seed: 3, env: { zenith: [1, 1, 1], horizon: [1, 1, 1] } }, 64, 64);
      while (t.samples < 512) await t.step(50, 512);
      const v = await t.readLinear(false);
      return v.reduce((s, y) => s + y, 0) / v.length;
    };
    return [
      ['bare paper', await run(false, 300), byHand(WHITE, WHITE)],
      ['ink on top', await run(true, -300), byHand(INK, WHITE)],
      ['ink below, seen from the white side', await run(false, -300), byHand(WHITE, INK)],
      ['beside the ink, print on top', await run(true, 300), byHand(WHITE, WHITE)],
    ];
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
