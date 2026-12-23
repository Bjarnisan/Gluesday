// How much the QUICK hot-glue shape looks like the SLOW one (stroke.ts solveStrokeQuick against solveStrokeSlow), per skill
// level, on a few hundred strokes (strokes.mjs): the overlap of the glue (cells over 0.1 mm thick, as sim/joint/quick.ts
// compare counts them wet: intersection over union), how alike the heights are (sum of the lower over sum of the higher
// height, cell by cell), the threads (strands that are no tip: how many, how long), and the time of the quick shape.
//   node --import ./tests/glitter/register.mjs tests/hotglue/match.mjs --cache <folder for the slow shapes> [--workers 16] [--scale 1]
// The slow shapes take minutes and are kept in the folder (by job): a second run only makes the quick ones.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { jobKey, isTip, solveStrokeQuick, solveStrokeSlow } from '../../src/glue/hotSim/stroke.ts';
import { LEVELS, makeJobs } from './strokes.mjs';

const WET = 0.1;
const fileOf = (dir, job) => `${dir}/${jobKey(job, 'slow').replace(/[^\w.-]+/g, '_')}`;

function saveSlow(dir, job, s) {
  const stem = fileOf(dir, job);
  writeFileSync(`${stem}.f32`, new Uint8Array(s.height.buffer, s.height.byteOffset, s.height.byteLength));
  writeFileSync(`${stem}.json`, JSON.stringify({ w: s.w, h: s.h, cell: s.cell, x0: s.x0, y0: s.y0, strands: s.strands, bubbles: s.bubbles, ms: s.ms }));
}
export function loadSlow(dir, job) {
  const stem = fileOf(dir, job);
  if (!existsSync(`${stem}.json`)) return null;
  const m = JSON.parse(readFileSync(`${stem}.json`, 'utf8')), raw = readFileSync(`${stem}.f32`);
  return { ...m, height: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) };
}

/** Threads (strands that are no pulled tip): how many and their length on the sheet (mm); and how many pulled tips. */
export function threads(s) {
  let n = 0, len = 0, tips = 0;
  for (const st of s.strands) {
    if (isTip(st)) { tips++; continue; }
    n++;
    for (let k = 1; k < st.pts.length; k++) len += Math.hypot(st.pts[k][0] - st.pts[k - 1][0], st.pts[k][1] - st.pts[k - 1][1]);
  }
  return { n, len, tips };
}

/** Overlap of the glue (IoU of the wet cells) and of the heights (sum min / sum max). Both shapes lie on one grid. */
export function overlap(q, s) {
  if (q.w !== s.w || q.h !== s.h) throw new Error('not one grid');
  let and = 0, or = 0, lo = 0, hi = 0;
  for (let k = 0; k < s.height.length; k++) {
    const a = q.height[k], b = s.height[k], wa = a > WET, wb = b > WET;
    if (wa && wb) and++;
    if (wa || wb) or++;
    lo += Math.min(a, b); hi += Math.max(a, b);
  }
  return { iou: or ? and / or : 1, heights: hi ? lo / hi : 1 };
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
/** Mean of the worst tenth (at least one). */
const worst10 = (a) => { const s = [...a].sort((x, y) => x - y); return mean(s.slice(0, Math.max(1, Math.round(s.length / 10)))); };

if (!isMainThread && workerData?.slowFor) {
  const { slowFor: dir, jobs } = workerData;
  for (const job of jobs) {
    const t0 = performance.now(), s = solveStrokeSlow(job);
    saveSlow(dir, job, { ...s, ms: performance.now() - t0 });
    parentPort.postMessage(1);
  }
} else if (import.meta.main) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const dir = arg('cache'), nw = Number(arg('workers', Math.max(1, availableParallelism() - 2))), all = makeJobs(Number(arg('scale', 1)));
  if (!dir) throw new Error('--cache <folder> is needed');
  mkdirSync(dir, { recursive: true });
  const todo = all.filter((j) => !existsSync(`${fileOf(dir, j.job)}.json`)).map((j) => j.job);
  if (todo.length) {
    // (longest first, dealt round: the workers end at about the same time)
    todo.sort((a, b) => b.pts.length * b.widthMm - a.pts.length * a.widthMm);
    let done = 0;
    await Promise.all(Array.from({ length: Math.min(nw, todo.length) }, (_, w) => new Promise((ok, bad) => {
      const wk = new Worker(new URL(import.meta.url), { workerData: { slowFor: dir, jobs: todo.filter((_, i) => i % nw === w) }, execArgv: process.execArgv });
      wk.on('message', () => { if (++done % 20 === 0) process.stderr.write(`slow ${done}/${todo.length}\n`); });
      wk.on('error', bad); wk.on('exit', ok);
    })));
  }
  const rows = [];
  for (const j of all) {
    const s = loadSlow(dir, j.job);
    // (the best of three runs: one run alone is mostly the garbage collector)
    let q, ms = Infinity;
    for (let r = 0; r < 3; r++) { const t0 = performance.now(); q = solveStrokeQuick(j.job); ms = Math.min(ms, performance.now() - t0); }
    rows.push({ ...j, ...overlap(q, s), ms, slowMs: s.ms, tq: threads(q), ts: threads(s) });
  }
  const fmt = (v) => v.toFixed(3);
  console.log(`${all.length} strokes (${all.filter((r) => r.set === 'tune').length} tuning, ${all.filter((r) => r.set === 'check').length} held back)`);
  for (const set of ['tune', 'check']) {
    console.log(`\n${set === 'tune' ? 'TUNING' : 'HELD BACK'} set   glue IoU mean / worst 10 %   heights mean / worst 10 %   threads quick n, mm / slow n, mm   tips q / s   quick ms mean / max`);
    for (const lv of LEVELS) {
      const r = rows.filter((x) => x.set === set && x.level === lv.name);
      const tq = r.reduce((a, x) => [a[0] + x.tq.n, a[1] + x.tq.len], [0, 0]), ts = r.reduce((a, x) => [a[0] + x.ts.n, a[1] + x.ts.len], [0, 0]);
      console.log(`  ${lv.name.padEnd(20)} ${fmt(mean(r.map((x) => x.iou)))} / ${fmt(worst10(r.map((x) => x.iou)))}     ${fmt(mean(r.map((x) => x.heights)))} / ${fmt(worst10(r.map((x) => x.heights)))}     ${tq[0]}, ${tq[1].toFixed(0)} / ${ts[0]}, ${ts[1].toFixed(0)}     ${r.reduce((a, x) => a + x.tq.tips, 0)} / ${r.reduce((a, x) => a + x.ts.tips, 0)}     ${mean(r.map((x) => x.ms)).toFixed(1)} / ${Math.max(...r.map((x) => x.ms)).toFixed(1)}`);
    }
  }
  console.log('\nby kind (both sets), glue IoU mean / worst 10 %');
  for (const lv of LEVELS) console.log(`  ${lv.name.padEnd(20)} ` + [...new Set(rows.map((r) => r.kind))].map((k) => { const r = rows.filter((x) => x.kind === k && x.level === lv.name); return `${k} ${fmt(mean(r.map((x) => x.iou)))}/${fmt(worst10(r.map((x) => x.iou)))}`; }).join('  '));
  console.log(`\nquick total ${rows.reduce((a, r) => a + r.ms, 0).toFixed(0)} ms, slow total ${(rows.reduce((a, r) => a + r.slowMs, 0) / 1000).toFixed(0)} s`);
  if (arg('rows')) writeFileSync(arg('rows'), JSON.stringify(rows.map(({ job, ...r }) => r)));
}
