#!/usr/bin/env node
/**
 * Runs the zoom gate scripts one after the other (docs/ZOOM_TEXTURES.md, the gates G1 .. G22) and prints one table.
 *
 *   node tests/zoom/all.mjs [--only identity,equiv] [--skip perf] [--quick] [--before] [--strict] [--out <dir>] [--base <url>]
 *
 *   --quick    passes --quick to every script that understands it (fewer zooms and dprs; a smoke run of a few minutes)
 *   --before   passes --before: every script merges its numbers into golden/before-numbers.json (only on the untouched tree!)
 *   --strict   exit 1 on any FAIL row; without it only a failed identity gate (G1) or a crashed script exits non-zero,
 *              because most rows are red ON PURPOSE until the lanes of docs/ZOOM_TEXTURES.md land
 *   --out      folder for the crops and the per-script JSON (default: <tmp>/gluesday-zoom)
 * Needs the Vite dev server on http://localhost:5173 (--base to change) and headless Edge (playwright-core).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { HERE, APP_DIR, flag, has } from './lib.mjs';

const SCRIPTS = [
  ['identity', ['--check'], 'G1 byte identity against golden/identity-baseline.json'],
  ['equiv', [], 'G2 view == export (the view region of lane W2 against the export crop)'],
  ['energy', [], 'G3 texture energy per CSS px across zoom'],
  ['edges', [], 'G4 edge widths'],
  ['seams', [], 'G5 seams and pops'],
  ['shimmer', [], 'G6 zoom-out calm, G13 pan stability'],
  ['perf', [], 'G9 / G22 frame times'],
  ['memory', [], 'G10 GPU memory (dpr 1)'],
  ['memory', ['--dpr', '2'], 'G10 GPU memory (dpr 2: the rapid-toggling peak, W2c)', 'dpr2'],
  ['glide', [], 'G14 zoom glide and settle (lane W2: the view frame)'],
  ['determinism', [], 'G12 determinism'],
  ['fractional', [], 'Z11 fractional dpr, G13 at dpr 1.25 / 1.5'],
  ['desk-live', [], 'G7 the desk in the live app (lane W1): mat and bare-table states, whole mat at 0.15, pan limit'],
];
const NOT_MEASURABLE = {
  G7: 'desk geometry of the shader in a private context (desk-harness.mjs of lane N3, run by hand; the live-app half is desk-live above)', G8: 'side bars (needs lane W5)', G11: 'compile times (compilebench.mjs of lane N1, run by hand: it is not part of this runner)',
  G15: 'frozen lattices (needs lanes N1 / N2 / W3)', G16: 'capture parity (needs lane W6)',
  G17: 'float precision at zoom 32 (needs lane N1)', G18: 'look on REAL references (a human judgement on contact sheets)', G19: 'default view costs nothing (needs render-detail)',
  G20: 'piece detail tiles (needs lane W4)', G21: 'Z2 gate (needs its lane)',
};

const only = String(flag('only', '')).split(',').filter(Boolean);
const skip = String(flag('skip', '')).split(',').filter(Boolean);
const out = resolve(String(flag('out', join(tmpdir(), 'gluesday-zoom'))));
const rows = [];
let crashed = 0;
for (const [name, extra, what, sub] of SCRIPTS) {
  if ((only.length && !only.includes(name)) || skip.includes(name)) continue;
  // a script run twice (memory at dpr 1 and 2) writes its results into its own out folder: <out>/<sub>/<name>/<name>.json
  const outHere = sub ? join(out, sub) : out;
  const json = join(outHere, name, `${name}.json`);
  if (existsSync(json)) rmSync(json);
  const args = [join(HERE, `${name}.mjs`), '--out', outHere, ...extra];
  if (has('quick') && name !== 'identity') args.push('--quick');
  if (has('before') && name !== 'identity') args.push('--before');
  const base = flag('base', null);
  if (base && base !== true) args.push('--base', String(base));
  const t0 = Date.now();
  console.log(`\n===== ${name}: ${what} =====`);
  const r = spawnSync(process.execPath, args, { cwd: APP_DIR, stdio: 'inherit' });
  const secs = Math.round((Date.now() - t0) / 1000);
  if (!existsSync(json)) { crashed++; rows.push({ name: sub ? `${name}-${sub}` : name, what, status: `CRASHED (exit ${r.status})`, pass: '-', fail: '-', skip: '-', secs }); continue; }
  const j = JSON.parse(readFileSync(json, 'utf8'));
  rows.push({ name: sub ? `${name}-${sub}` : name, what, status: j.fails ? 'RED' : 'GREEN', pass: j.passes, fail: j.fails, skip: j.skips, secs });
}
console.log('\n=============================== zoom gates ===============================');
for (const r of rows) console.log(`${r.status.padEnd(18)} ${r.name.padEnd(13)} PASS ${String(r.pass).padStart(3)}  FAIL ${String(r.fail).padStart(3)}  SKIP ${String(r.skip).padStart(3)}  ${String(r.secs).padStart(4)} s  ${r.what}`);
console.log('\nnot measurable yet (listed, not silently dropped):');
for (const [g, why] of Object.entries(NOT_MEASURABLE)) console.log(`  ${g}: ${why}`);
const identity = rows.find((r) => r.name === 'identity');
const bad = crashed > 0 || (identity && identity.fail > 0) || (has('strict') && rows.some((r) => r.fail > 0));
console.log(bad ? '\nRESULT: FAIL' : '\nRESULT: ok (red rows are expected until the lanes land; use --strict to fail on them)');
process.exitCode = bad ? 1 : 0;
