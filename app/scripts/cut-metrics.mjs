#!/usr/bin/env node
/**
 * Runs the cut gates (src/cut/__tests__/gates.test.ts, design section 10) and prints the results per gate, or compares
 * two saved runs.
 *
 *   node scripts/cut-metrics.mjs [--only G10,G11] [--seeds 6] [--out gates.json] [--all]
 *   node scripts/cut-metrics.mjs --compare old.json new.json [--only G10]
 *
 * --all also prints the passing checks (default: failures, then a per-gate summary). Exit code 1 if a gate failed.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const has = (name) => args.includes(`--${name}`);
const only = opt('only', null);
const names = { 0: 'Daycare', 0.125: '.125', 0.25: 'Kindergarten', 0.375: '.375', 0.5: 'Weekend', 0.625: '.625', 0.75: 'Master', 0.875: '.875', 1: 'God-like' };
const lv = (l) => (l === undefined || l === null ? '' : names[l] ?? String(l));
const keyOf = (c) => `${c.gate}|${c.what}|${c.level ?? ''}`;
const filt = (cs) => (only ? cs.filter((c) => only.split(',').includes(c.gate)) : cs);

if (has('compare')) {
  const i = args.indexOf('--compare');
  const [a, b] = [args[i + 1], args[i + 2]].map((p) => JSON.parse(fs.readFileSync(p, 'utf8')));
  const mb = new Map(filt(b.checks).map((c) => [keyOf(c), c]));
  console.log(`${'gate'.padEnd(5)} ${'check'.padEnd(58)} ${'level'.padEnd(13)} ${'old'.padStart(10)} ${'new'.padStart(10)}  band`);
  for (const c of filt(a.checks)) {
    const d = mb.get(keyOf(c));
    const flag = d ? (d.pass && !c.pass ? ' fixed' : !d.pass && c.pass ? ' REGRESSED' : !d.pass ? ' still failing' : '') : ' (gone)';
    console.log(`${c.gate.padEnd(5)} ${c.what.slice(0, 58).padEnd(58)} ${lv(c.level).padEnd(13)} ${String(c.value).slice(0, 10).padStart(10)} ${String(d?.value ?? '-').slice(0, 10).padStart(10)}  ${c.band}${flag}`);
  }
  process.exit(0);
}

const outFile = path.resolve(opt('out', path.join(os.tmpdir(), `cut-gates-${Date.now()}.json`)));
const env = { ...process.env, CUT_GATES: '1', CUT_GATES_OUT: outFile, CUT_GATES_SEEDS: opt('seeds', '6') };
if (only) env.CUT_GATES_ONLY = only;
const r = spawnSync('npx', ['vitest', 'run', 'src/cut/__tests__/gates.test.ts'], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', encoding: 'utf8', maxBuffer: 1 << 28 });
if (!fs.existsSync(outFile)) {
  console.log(r.stdout?.slice(-4000) ?? '', r.stderr?.slice(-4000) ?? '');
  console.log('no gate report written');
  process.exit(2);
}
const rep = JSON.parse(fs.readFileSync(outFile, 'utf8'));
const checks = filt(rep.checks);
for (const c of checks) if (has('all') || !c.pass) console.log(`${c.pass ? (c.info ? 'info' : 'ok  ') : 'FAIL'} ${c.gate.padEnd(4)} ${c.what} ${lv(c.level)}: ${c.value} (want ${c.band})${c.note ? ' ' + c.note : ''}`);
console.log('');
for (const [g, s] of Object.entries(rep.summary)) if (!only || only.split(',').includes(g)) console.log(`${g.padEnd(4)} ${String(s.checks - s.info - s.failed).padStart(4)} / ${String(s.checks - s.info).padEnd(4)} pass   ${s.info} info`);
console.log(`report: ${outFile}${rep.hasCutDebug ? '' : '  (no cut debug hook: plan-based checks are info only)'}`);
process.exit(Object.values(rep.summary).some((s) => s.failed > 0) ? 1 : 0);
