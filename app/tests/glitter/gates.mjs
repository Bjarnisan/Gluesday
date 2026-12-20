// Speed and shape gates of the glitter simulation (lane G1, docs/GLITTER.md 1.11).
//   cd app; node --no-warnings --import ./tests/glitter/register.mjs tests/glitter/gates.mjs [runs]
// Runs the whole set `runs` times (default 3), every time; a gate must hold every time. Exit code 1 on any failure.
import { blowNow, W, H, glueField, coverPour, blow, ms, buildField, pourNow, emptyDeposit, depositCounts, cloneDeposit, encodeDeposit, glitterSkillEffects, PourJob, BlowJob, runSliced, defaultScheduler } from './common.mjs';

const runs = Number(process.argv[2] || 3);
import { readFileSync } from 'node:fs';
import path from 'node:path';

let failed = 0;
const rows = [];
const gate = (name, value, limit, unit, round) => {
  const ok = value <= limit;
  if (!ok) failed++;
  rows.push(`${ok ? 'PASS' : 'FAIL'}  run ${round}  ${name}: ${typeof value === 'number' ? value.toFixed(1) : value} ${unit} (limit ${limit})`);
};

// 50 x 50 mm of glue: 125,000 fine flakes at Amount 2
const block = (y0, y1, x0, x1, step) => {
  const s = [];
  for (let y = y0; y <= y1; y += step) s.push({ pts: [x0, y, x1, y], widthMm: step + 0.5 });
  return s;
};

for (let round = 1; round <= runs; round++) {
  // field build on a demo-like scene (glue + six pieces); the first call of a process is cold, so one warm-up
  const demo = () =>
    buildField({
      wMm: W,
      hMm: H,
      layers: [
        { kind: 'glue', grab: 0.95, strokes: block(20, 120, 10, 95, 8) },
        { kind: 'pieces', pieces: Array.from({ length: 6 }, (_, i) => ({ rings: [[[8 + i * 14, 20], [20 + i * 14, 20], [20 + i * 14, 120], [8 + i * 14, 120]]], stepMm: 0.2, cling: 0 })) },
      ],
    });
  if (round === 1) demo();
  const [tf] = ms(demo);
  gate('field build (glue + 6 pieces)', tf, 12, 'ms', round);
  const f50 = buildField({ wMm: W, hMm: H, layers: [{ kind: 'glue', grab: 0.95, strokes: block(30, 80, 25, 75, 6) }] });
  const [tp50, p50] = ms(() => coverPour(f50, 1, { amount: 2 }));
  gate(`pour 50 x 50 mm glue (${p50.stats.poured} flakes)`, tp50, 80, 'ms', round);
  const fa = glueField(block(10, 140, 0, 105, 12));
  const [tpa, pa] = ms(() => coverPour(fa, 2, { amount: 2 }));
  gate(`pour whole A6 Amount 2 (${pa.stats.poured} flakes)`, tpa, 300, 'ms', round);
  const fl = glueField();
  const pl = coverPour(fl, 3);
  const [tb, bl] = ms(() => blow(cloneDeposit(pl.deposit), fl, 4, 0.5));
  gate(`typical blow (${depositCounts(pl.deposit).loose} loose)`, tb, 1500, 'ms', round);
  // the eight blow directions (glitter-blow-direction): each as fast as the top blow, deterministic, flakes go the way the wind goes
  const WIND = { 0: [0, -1], 45: [Math.SQRT1_2, -Math.SQRT1_2], 90: [1, 0], 135: [Math.SQRT1_2, Math.SQRT1_2], 180: [0, 1], 225: [-Math.SQRT1_2, Math.SQRT1_2], 270: [-1, 0], 315: [-Math.SQRT1_2, -Math.SQRT1_2] };
  let slowest = 0;
  let wrong = 0;
  let unstable = 0;
  const hashOf = (d) => encodeDeposit(d).reduce((h, b) => Math.imul(h ^ b, 0x01000193) >>> 0, 0x811c9dc5);
  for (const dir of Object.keys(WIND).map(Number)) {
    const run = () => blowNow(cloneDeposit(pl.deposit), fl, { seed: 4, strength: 'normal', effects: glitterSkillEffects(1), dirDeg: dir });
    const [td, a] = ms(run);
    slowest = Math.max(slowest, td);
    const [wx, wy] = WIND[dir];
    if ((a.stats.sumDx * wx + a.stats.sumDy * wy) / Math.hypot(a.stats.sumDx, a.stats.sumDy) < 0.99) wrong++;
    if (hashOf(run().deposit) !== hashOf(a.deposit)) unstable++;
  }
  gate('slowest of the eight blow directions', slowest, 1500, 'ms', round);
  gate('directions where the mean flight is not along the wind (cos < 0.99)', wrong, 0, 'of 8', round);
  gate('directions whose second run gave other bytes', unstable, 0, 'of 8', round);
  const worstField = glueField(block(0, 148, 0, 105, 12));
  const worst = coverPour(worstField, 5, { amount: 6, effects: glitterSkillEffects(0) });
  const [tw, wb] = ms(() => blow(cloneDeposit(worst.deposit), worstField, 6, 0));
  // 4000 ms before the patchy glue (19 Dec): Daycare glue is patchy, so flakes that cross its bare patches do not stick and fly on
  gate(`worst blow: whole A6, Amount 6, Daycare (${depositCounts(worst.deposit).loose} loose)`, tw, 6500, 'ms', round);
  // the longest slice a sliced run takes (10 ms limit incl. the clock read; gate 12 ms)
  // a slice that a garbage collection or another process interrupts is noise, so a miss is measured again (3 tries)
  let longest = Infinity;
  for (let attempt = 0; attempt < 3 && longest > 12; attempt++) {
    let mx = 0;
    const job = new BlowJob(cloneDeposit(worst.deposit), worstField, { seed: 6, strength: 'normal', effects: glitterSkillEffects(0) });
    await runSliced(job, defaultScheduler(), { sliceMs: 8, onSlice: (len) => { mx = Math.max(mx, len); } });
    longest = Math.min(longest, mx);
  }
  gate('longest slice of the worst blow (compute only)', longest, 12, 'ms', round);
  // sizes
  gate('deposit size, lettering after pour + blow', encodeDeposit(bl.deposit).length / 1024, 150, 'KB', round);
  gate('deposit size, worst after blow', encodeDeposit(wb.deposit).length / 1024, 400, 'KB', round);
  void pourNow, emptyDeposit, PourJob;
}
// determinism across engines: no transcendental Math function may decide anything in the simulation
for (const f of ['sim/rng.ts', 'sim/pour.ts', 'sim/blow.ts', 'sim/seams.ts', 'sim/common.ts', 'sim/field.ts', 'sim/turbulence.ts', 'skill.ts']) {
  const text = readFileSync(path.resolve(import.meta.dirname, '../../src/glitter', f), 'utf8');
  const code = text.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
  const hit = code.match(/Math\.(exp|sin|cos|tan|pow|log|log2|log10|atan2|atan|asin|acos|sinh|cosh|tanh|hypot)\b/);
  rows.push(`${hit ? 'FAIL' : 'PASS'}  no transcendental Math in ${f}${hit ? ' (' + hit[0] + ')' : ''}`);
  if (hit) failed++;
}
console.log(rows.join('\n'));
console.log(failed ? `\n${failed} gate(s) FAILED` : `\nall gates held in ${runs} consecutive runs`);
process.exit(failed ? 1 : 0);
