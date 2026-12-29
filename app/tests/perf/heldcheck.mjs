#!/usr/bin/env node
/**
 * The held piece (render/heldAbove.ts), checked in the browser: a plain piece, one that lets light through itself (vellum), and a chip
 * without float targets, each with the whole card in view and zoomed in. No errors of the page; a plain piece and a vellum one are laid over
 * (the vellum one has no pictures of its own: the scene is drawn up to it, what lies above laid over), and the last picture of the drag is
 * the exact one but for a little (mean below 1 of 255); without float targets the trial is off.
 *
 *   node tests/perf/heldcheck.mjs --base http://127.0.0.1:8768 [--card demo] [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = flag('base', 'http://127.0.0.1:8768'), CARD = flag('card', 'demo'), OUT = flag('out', mkdtempSync(join(tmpdir(), 'heldcheck-')));
const script = join(dirname(fileURLToPath(import.meta.url)), 'heldabove.mjs');
let bad = 0;
for (const kind of ['plain', 'vellum', 'no-float']) for (const zoom of ['fit', '1']) {
  const args = [script, '--base', BASE, '--card', CARD, '--out', join(OUT, `${kind}-${zoom}`), '--zoom', zoom, '--piece', '0', '--no-handles', ...(kind === 'plain' ? [] : [`--${kind}`])];
  const line = execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').find((l) => l.startsWith('check '));
  const c = line ? JSON.parse(line.slice(6)) : null;
  const ok = !!c && !c.errors.length && (kind === 'no-float' ? c.laid === 0 && c.why === 'off' : c.laid > 0 && !!c.last && c.last.mean < 1);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${kind} zoom ${zoom}: ${JSON.stringify(c)}`);
}
console.log(`pictures in ${OUT}`);
process.exit(bad ? 1 : 0);
