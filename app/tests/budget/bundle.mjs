#!/usr/bin/env node
/**
 * Bundle size report and gate (docs/REQUIREMENTS.md, NFR bundle rows).
 *
 *   node tests/budget/bundle.mjs            table of app/dist (raw + gzip per file), compare with golden/bundle.json
 *   node tests/budget/bundle.mjs --record   write golden/bundle.json (--force to overwrite)
 *
 * Gate: the golden x 1.10 for the JS total, the main chunk and the whole dist (gzip), and the absolute ceiling of the main
 * chunk, 350 KB gzip (set 23 Dec from the backlog; the same ceiling as tests/budget/bundleSize.test.ts, which vitest runs). Source maps (.map) are listed but
 * left out of the totals: they are not downloaded by the app.
 * Run `npm run build` first.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const argOf = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const DIST = argOf('dist') ? resolve(argOf('dist')) : resolve(HERE, '..', '..', 'dist'); // --dist <dir>: measure a scratch build (never touches app/dist)
const GOLDEN = join(HERE, 'golden', 'bundle.json');
const MARGIN = 1.1;
const MAIN_GZIP_LIMIT_BYTES = 350 * 1024; // absolute ceiling of the main chunk, golden or not
const has = (k) => argv.includes(`--${k}`);

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
if (!existsSync(DIST)) {
  console.error(`no ${DIST}; run npm run build`);
  process.exit(2);
}
const files = walk(DIST).map((p) => {
  const buf = readFileSync(p);
  const ext = extname(p);
  const compressible = ['.js', '.css', '.html', '.json', '.svg', '.map', '.txt', '.wasm'].includes(ext);
  return { file: relative(DIST, p).replace(/\\/g, '/'), ext, raw: buf.length, gzip: compressible ? gzipSync(buf, { level: 9 }).length : buf.length };
});
const sum = (a, k) => a.reduce((s, f) => s + f[k], 0);
const noMap = files.filter((f) => f.ext !== '.map');
const js = files.filter((f) => f.ext === '.js');
const css = files.filter((f) => f.ext === '.css');
const main = js.filter((f) => /(^|\/)main-/.test(f.file));
const kb = (b) => (b / 1024).toFixed(1).padStart(9);
console.log('file'.padEnd(52) + 'raw KB'.padStart(10) + 'gzip KB'.padStart(10));
for (const f of [...noMap].sort((a, b) => b.raw - a.raw).slice(0, 30)) console.log(f.file.padEnd(52) + kb(f.raw) + ' ' + kb(f.gzip));
if (noMap.length > 30) console.log(`... ${noMap.length - 30} more files`);
const m = {
  fileCount: noMap.length,
  totalRawBytes: sum(noMap, 'raw'),
  totalGzipBytes: sum(noMap, 'gzip'),
  jsRawBytes: sum(js, 'raw'),
  jsGzipBytes: sum(js, 'gzip'),
  cssRawBytes: sum(css, 'raw'),
  cssGzipBytes: sum(css, 'gzip'),
  mainChunkRawBytes: sum(main, 'raw'),
  mainChunkGzipBytes: sum(main, 'gzip'),
  sourceMapBytes: sum(files.filter((f) => f.ext === '.map'), 'raw'),
  largestJs: js.sort((a, b) => b.raw - a.raw).slice(0, 5).map((f) => ({ file: f.file, raw: f.raw, gzip: f.gzip })),
};
console.log(`\ntotal (no maps) ${(m.totalRawBytes / 1048576).toFixed(2)} MB raw, ${(m.totalGzipBytes / 1048576).toFixed(2)} MB gzip, ${m.fileCount} files`);
console.log(`js ${(m.jsRawBytes / 1048576).toFixed(2)} MB raw / ${(m.jsGzipBytes / 1048576).toFixed(2)} MB gzip; css ${kb(m.cssRawBytes).trim()} KB / ${kb(m.cssGzipBytes).trim()} KB; main chunk ${kb(m.mainChunkRawBytes).trim()} KB / ${kb(m.mainChunkGzipBytes).trim()} KB; source maps ${(m.sourceMapBytes / 1048576).toFixed(2)} MB (not shipped to users)`);

let code = 0;
const mainOk = m.mainChunkGzipBytes <= MAIN_GZIP_LIMIT_BYTES;
console.log(`main chunk ceiling ${MAIN_GZIP_LIMIT_BYTES / 1024} KB gzip: ${mainOk ? 'ok' : `OVER by ${kb(m.mainChunkGzipBytes - MAIN_GZIP_LIMIT_BYTES).trim()} KB`}`);
if (!mainOk && !has('record')) code = 1;
if (has('record')) {
  if (existsSync(GOLDEN) && !has('force')) {
    console.error(`${GOLDEN} exists: pass --force`);
    process.exit(2);
  }
  mkdirSync(dirname(GOLDEN), { recursive: true });
  writeFileSync(GOLDEN, JSON.stringify({ schema: 1, recorded: new Date().toISOString(), note: argOf('note') ?? undefined, margin: MARGIN, measured: m }, null, 2) + '\n');
  console.log(`recorded -> ${GOLDEN}`);
} else if (existsSync(GOLDEN)) {
  const g = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  const bad = [];
  for (const k of ['totalRawBytes', 'totalGzipBytes', 'jsGzipBytes', 'mainChunkGzipBytes']) if (m[k] > g.measured[k] * g.margin) bad.push(`${k} ${m[k]} over ${Math.round(g.measured[k] * g.margin)} (golden ${g.measured[k]} x ${g.margin})`);
  if (bad.length) {
    console.log('OVER BUDGET:\n  ' + bad.join('\n  '));
    code = 1;
  } else console.log('bundle gate: ok (golden x 1.10)');
} else console.log('no golden; run with --record');
process.exit(code);

