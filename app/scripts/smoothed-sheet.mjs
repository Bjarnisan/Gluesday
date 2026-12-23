/**
 * Makes src/raytrace/smoothed.png: one large sheet that was crumpled and smoothed out again (src/crumple, the same calculation as for a card), as the
 * ray tracer reads it for paper.wrinkle. Red and green: slope along x and y (y down), 128 = flat, in units of its own mean (SMOOTHED_SLOPE in
 * src/raytrace/smoothed.ts) as three/material/noise.ts packRelief. Blue: how much the print is cracked or the dye loosened, 0..255.
 * Run it again when the crumpling changes: node scripts/smoothed-sheet.mjs [out.png]
 */
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = process.argv[2] ?? join(APP, 'src/raytrace/smoothed.png');
const MM = 300, PX = 1024, FINE = 2, SEED = +(process.env.SEED ?? 8), STEP_MM = 2.8, THICK_MM = 0.12;
const require = createRequire(join(APP, 'package.json'));
const { build } = await import(pathToFileURL(createRequire(require.resolve('vite/package.json')).resolve('rolldown')).href);
const tmp = join(APP, `.smoothed-${process.pid}`), src = join(APP, 'src').replaceAll('\\', '/');
mkdirSync(tmp);
let sheet;
try {
  writeFileSync(join(tmp, 'in.ts'), `export { runStory } from '${src}/crumple/story'; export { bakeSheet } from '${src}/crumple/bake'; export { sharpen } from '${src}/raytrace/shape/creases'; export { fineOf } from '${src}/raytrace/shape/facets'; export { SLOPE_RANGE } from '${src}/three/material/noise';`);
  await build({ input: join(tmp, 'in.ts'), output: { file: join(tmp, 'out.mjs'), format: 'esm', codeSplitting: false }, transform: { define: { 'import.meta.env': '{}' } }, logLevel: 'silent', platform: 'node', plugins: [{ name: 'no-files', resolveId: (id) => (/\?|\.(css|webp|png|woff2?)$/.test(id) ? { id: 'none', external: false } : null), load: (id) => (id === 'none' ? 'export default null;' : null) }] });
  const { runStory, bakeSheet, sharpen, fineOf, SLOPE_RANGE } = await import(pathToFileURL(join(tmp, 'out.mjs')).href);
  let ball = false;
  const { sheet: s, ...end } = runStory({ w: MM, h: MM, seed: SEED, solid: () => 0, thicknessMm: THICK_MM, step: STEP_MM }, () => {}, { pressed: (a, b, last) => void (ball = last) }, () => ball);
  console.log(`${s.mat.length / 2} points, a triangle's side ${s.step.toFixed(2)} mm`);
  const n = PX * FINE, map = bakeSheet({ w: MM, h: MM, mat: s.mat, tris: s.tris, bend: s.bend, ...end, core: { w: 1, h: 1, data: Uint8Array.of(1) } }, n / MM);
  const it = sharpen(map, MM / n, fineOf(THICK_MM));
  let r = it.next(); while (!r.done) r = it.next();
  const d = r.value.map.data, sx = new Float32Array(PX * PX), sy = new Float32Array(PX * PX), torn = new Float32Array(PX * PX);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = 4 * (y * n + x), k = Math.floor(y / FINE) * PX + Math.floor(x / FINE), t = Math.min(1, Math.max(0, (0.07 - d[o + 3]) / 0.14));
    sx[k] += d[o] / FINE ** 2; sy[k] += d[o + 1] / FINE ** 2; torn[k] += (t * t * (3 - 2 * t)) / FINE ** 2;
  }
  let sum = 0;
  for (let k = 0; k < sx.length; k++) sum += sx[k] ** 2 + sy[k] ** 2;
  const rms = Math.sqrt(sum / sx.length);
  console.log(`SMOOTHED_SLOPE = ${rms.toFixed(4)}; torn on average ${(torn.reduce((a, b) => a + b) / torn.length).toFixed(4)}`);
  // PNG, 8 bit RGB; every row as what it differs from the one above
  const raw = Buffer.alloc(PX * (3 * PX + 1)), row = (y) => { const b = Buffer.alloc(3 * PX); if (y >= 0) for (let x = 0; x < PX; x++) { const k = y * PX + x; for (const [c, v] of [128 + (sx[k] / rms) * (127 / SLOPE_RANGE), 128 + (sy[k] / rms) * (127 / SLOPE_RANGE), 255 * torn[k]].entries()) b[3 * x + c] = Math.min(255, Math.max(c < 2 ? 1 : 0, Math.round(v))); } return b; };
  let above = row(-1);
  for (let y = 0; y < PX; y++) { const b = row(y), o = y * (3 * PX + 1); raw[o] = 2; for (let i = 0; i < b.length; i++) raw[o + 1 + i] = (b[i] - above[i]) & 255; above = b; }
  const part = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(PX); head.writeUInt32BE(PX, 4); head[8] = 8; head[9] = 2;
  sheet = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw, { level: 9 })), part('IEND', Buffer.alloc(0))]);
} finally { rmSync(tmp, { recursive: true, force: true }); }
writeFileSync(OUT, sheet);
console.log(OUT, `${(sheet.length / 1024).toFixed(0)} KB`);