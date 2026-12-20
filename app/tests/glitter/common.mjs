// Shared setup for the glitter Node gates (lane G1): loads the pure simulation straight from app/src/glitter.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const SRC = pathToFileURL(path.resolve(import.meta.dirname, '../../src/glitter') + path.sep).href;
const imp = (p) => import(SRC + p);
export const { buildField } = await imp('sim/field.ts');
export const { pourNow, blowNow, runSliced, defaultScheduler } = await imp('sim/run.ts');
export const { BlowJob } = await imp('sim/blow.ts');
export const { PourJob } = await imp('sim/pour.ts');
export const { emptyDeposit, depositCounts, cloneDeposit, encodeDeposit } = await imp('deposit/format.ts');
export const { glitterSkillEffects } = await imp('skill.ts');
export const W = 105;
export const H = 148;

const arc = (cx, cy, r, n = 60) => {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n;
    p.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return p;
};
/** Six lettering-like strokes, 2.5 mm wide (about 1,300 mm2 of glue). */
export const lettering = () => [
  { pts: [15, 30, 15, 60, 15, 90], widthMm: 2.5 },
  { pts: arc(40, 45, 15), widthMm: 2.5 },
  { pts: [60, 30, 90, 30, 90, 60, 60, 60, 60, 90, 90, 90], widthMm: 2.5 },
  { pts: arc(30, 110, 18), widthMm: 2.5 },
  { pts: [60, 100, 90, 120, 60, 135], widthMm: 2.5 },
  { pts: [10, 135, 50, 138], widthMm: 2.5 },
];
export const glueField = (strokes = lettering(), grab = 0.95) => buildField({ wMm: W, hMm: H, layers: [{ kind: 'glue', grab, strokes }] });
export const coverPour = (field, seed, over = {}) =>
  pourNow(emptyDeposit(W, H), field, { seed, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: glitterSkillEffects(0.5), ...over });
export const blow = (d, field, seed, level, strength = 'normal', dirDeg = 0) => blowNow(d, field, { seed, strength, effects: glitterSkillEffects(level), dirDeg });
export const ms = (f) => {
  const t = performance.now();
  const r = f();
  return [performance.now() - t, r];
};
