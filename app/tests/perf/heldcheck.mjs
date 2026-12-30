#!/usr/bin/env node
/**
 * The held piece (render/heldAbove.ts), checked in the browser, each with the whole card in view and zoomed in:
 *   plain     a piece held by tape, the card in dry-fit (the drag writes anew what the tape holds, which draws nothing)
 *   vellum    a piece that lets light through itself: no pictures of its own, the scene drawn up to it, what lies above laid over
 *   no-float  a chip without float targets: the trial is off
 *   ordinary  the card in its own mode of moving, the piece lifted off its glue
 *   switched  the mode of moving changed right before the press (a field of the card that draws nothing)
 *   pending   a program still compiled at the press and for 5 pictures, nothing made before: what is left is made at a later move
 * No errors of the page; at least all pictures of the drag but the first two (and the pending ones) laid over; the last picture of the
 * drag the exact one but for a little (mean below 1 of 255). Without float targets none is laid over.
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
const CASES = { plain: [], vellum: ['--vellum'], 'no-float': ['--no-float'], ordinary: ['--edit-mode', 'keep'], switched: ['--switch-mode', 'stuck'], pending: ['--pending', '5'] };
let bad = 0;
for (const [kind, more] of Object.entries(CASES)) for (const zoom of ['fit', '1']) {
  const args = [script, '--base', BASE, '--card', CARD, '--out', join(OUT, `${kind}-${zoom}`), '--zoom', zoom, '--piece', '0', '--no-handles', ...more];
  const line = execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').find((l) => l.startsWith('check '));
  const c = line ? JSON.parse(line.slice(6)) : null, late = kind === 'pending' ? 5 : 0;
  const ok = !!c && !c.errors.length && c.pictures >= 20 && (kind === 'no-float' ? c.overlaid === 0 : c.overlaid >= c.pictures - 2 - late && !!c.last && c.last.mean < 1);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${kind} zoom ${zoom}: ${JSON.stringify(c)}`);
}
console.log(`pictures in ${OUT}`);
process.exit(bad ? 1 : 0);
