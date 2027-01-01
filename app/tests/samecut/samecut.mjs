#!/usr/bin/env node
/**
 * Is a piece cut and painted as it was, to the last bit? For work on speed: saved cards are cut anew when they are opened.
 *
 *   node tests/samecut/samecut.mjs --against main [--only photos] [--workers 4]        in `app`; about 2 minutes for each side
 *
 * The code of now and the code of that commit make the same 3000 pieces (pieces.ts); every number, byte and text of each is compared by a
 * hash. Names the pieces that differ; ends with 1 if there are any. Nothing here is recorded, so the machine and its maths do not matter.
 */
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

if (isMainThread) {
  const { bundle, treeOf, APP } = await import('./trees.mjs');
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
  const N = Number(arg('workers', Math.max(1, Math.min(8, availableParallelism())))), only = arg('only'), old = treeOf(arg('against', 'main'));
  const sides = [await bundle(old.app, 'tests/samecut/pieces.ts', `pieces-${old.sha}.mjs`), await bundle(APP, 'tests/samecut/pieces.ts', 'pieces-now.mjs')], got = [];
  for (const file of sides) {
    const all = new Map();
    await Promise.all(Array.from({ length: N }, (_, i) => new Promise((ok, no) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { file, only, i, N } });
      w.on('message', (m) => { for (const [k, v] of m) all.set(k, v); });
      w.on('error', no);
      w.on('exit', ok);
    })));
    got.push(all);
  }
  const [was, is] = got, bad = [...was].filter(([k, v]) => v.hash !== is.get(k)?.hash).map(([k]) => k), broken = [...was].filter(([, v]) => v.hash.startsWith('error')).length, groups = new Map();
  for (const [k, v] of was) { const g = k.split(' ')[0], q = groups.get(g) ?? [0, 0, 0]; groups.set(g, [q[0] + 1, q[1] + v.ms / 1000, q[2] + (is.get(k)?.ms ?? 0) / 1000]); }
  for (const [g, [n, a, b]] of groups) console.log(`${g.padEnd(8)} ${String(n).padStart(5)} pieces, ${a.toFixed(1)} s of work at ${old.sha}, ${b.toFixed(1)} s now`);
  console.log(`${was.size} pieces compared: ${bad.length} differ${broken ? `, ${broken} could not be made` : ''}`);
  for (const k of bad.slice(0, 20)) console.log('  ' + k);
  process.exitCode = bad.length || broken || !was.size || is.size !== was.size ? 1 : 0;
} else {
  const { file, only, i, N } = workerData, { jobs } = await import(pathToFileURL(file).href), out = [];
  const f8 = new Float64Array(4096), bytes = new Uint8Array(f8.buffer);
  /** Every number as its 64 bits (0 is not -0), every array with its kind, every name. */
  const hashOf = (v) => {
    const h = createHash('sha1');
    let n = 0;
    const flush = () => { if (n) h.update(bytes.subarray(0, n * 8)), (n = 0); };
    const eat = (x) => {
      if (typeof x === 'number') { f8[n++] = x; if (n === f8.length) flush(); return; }
      flush();
      if (x === null || typeof x !== 'object') h.update(typeof x + String(x) + ';');
      else if (ArrayBuffer.isView(x)) h.update(x.constructor.name + x.length + ':'), h.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
      else if (x instanceof Map || x instanceof Set) eat([...x]);
      else if (Array.isArray(x)) { h.update('[' + x.length); for (const y of x) eat(y); }
      else { h.update('{'); for (const k of Object.keys(x)) flush(), h.update(k + ':'), eat(x[k]); flush(); h.update('}'); }
    };
    eat(v);
    flush();
    return h.digest('hex');
  };
  const all = await jobs(only);
  console.log = () => {};
  for (let k = i; k < all.length; k += N) {
    const t = performance.now();
    let r, error;
    try { r = await all[k].run(); } catch (e) { error = 'error ' + String(e?.message ?? e).slice(0, 120); }
    const ms = performance.now() - t;
    out.push([`${all[k].id} #${k}`, { hash: error ?? hashOf(r), ms }]);
  }
  parentPort.postMessage(out);
}
