/**
 * The photo colour code as it was before the speed-up (main a61c8f92, color/adjust.ts): the whole 25-step cube computed for every
 * setting, then the plain per-byte loop. Kept only so the tests (adjustSpeed.test.ts) and tests/budget/photoColour.mjs can prove
 * the fast path gives the same bytes. It uses oklab.ts, media.ts and the curves of adjust.ts as they are, but has its own copy of
 * the cube and of one colour's maths (editColour): a deliberate change to those in adjust.ts has to be made here too.
 * Do not use it outside tests.
 */
import type { PhotoAdjust } from '../../model/types';
import { linearToOklab, oklabToLinear, type Lab } from '../oklab';
import { CONDITIONS, printedChange, type ConditionId } from '../media';
import { linearToSrgb, srgbToLinear } from '../srgb';
import { brightnessCurve, filterMultipliers, normalizeAdjust, shapeCurve } from '../adjust';

// ---- one colour ----------------------------------------------------------------------------------------------------------

// The grey-value curves tabulated on Oklab lightness (for a grey this is exactly the curve), so each cube step only looks them up.
const CURVE_N = 1024;
function curveTable(f: (p: number) => number): Float64Array {
  const t = new Float64Array(CURVE_N + 1);
  for (let i = 0; i <= CURVE_N; i++) {
    const L = i / CURVE_N;
    t[i] = Math.cbrt(srgbToLinear(f(linearToSrgb(L * L * L))));
  }
  return t;
}
function sample(t: Float64Array, L: number): number {
  const x = Math.max(0, Math.min(1, L)) * CURVE_N;
  const i = Math.min(CURVE_N - 1, x | 0);
  return t[i] + (t[i + 1] - t[i]) * (x - i);
}
interface Curves {
  bright: Float64Array | null;
  shape: Float64Array | null;
}

const fits = (lab: Lab) => {
  const c = oklabToLinear(lab[0], lab[1], lab[2]);
  return c[0] >= -1e-4 && c[0] <= 1.0001 && c[1] >= -1e-4 && c[1] <= 1.0001 && c[2] >= -1e-4 && c[2] <= 1.0001;
};

/** One colour (encoded 0..1 in, 0..255 written to out). `a` must be normalised. */
function editColour(a: PhotoAdjust, mul: [number, number, number], cond: ConditionId | null, curves: Curves, from: Lab, out: Float32Array, o: number): void {
  let [L, A, B] = from;
  if (curves.bright && L > 0) {
    const L1 = sample(curves.bright, L);
    A *= L1 / L; // like changing the exposure: colourfulness follows lightness
    B *= L1 / L;
    L = L1;
  }
  if (curves.shape) L = sample(curves.shape, L);
  const sat = (a.colour ?? 0) / 100;
  if (sat !== 0) {
    const m = sat < 0 ? 1 + sat : 1 + sat * 1.2 * (1 - Math.min(1, Math.hypot(A, B) / 0.25));
    A *= m;
    B *= m;
  }
  if (a.warmth || a.cast) {
    const lin = oklabToLinear(L, A, B);
    [L, A, B] = linearToOklab(lin[0] * mul[0], lin[1] * mul[1], lin[2] * mul[2]);
  }
  let to: Lab = [L, A, B];
  if (cond) to = printedChange(CONDITIONS[cond], from, to);
  if (!fits(to)) {
    const at = (t: number): Lab => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (fits(at(mid))) lo = mid;
      else hi = mid;
    }
    to = at(lo);
  }
  const lin = oklabToLinear(to[0], to[1], to[2]);
  out[o] = linearToSrgb(lin[0]) * 255;
  out[o + 1] = linearToSrgb(lin[1]) * 255;
  out[o + 2] = linearToSrgb(lin[2]) * 255;
}

// ---- the colour cube -----------------------------------------------------------------------------------------------------

const N = 25;
// The cube's steps are packed towards black and white (cosine spacing): the curves are steepest there.
const NODE = Array.from({ length: N }, (_, i) => (1 - Math.cos((Math.PI * i) / (N - 1))) / 2);
// per input byte: the step below it and how far along that step it is
const STEP = new Int32Array(256);
const FRAC = new Float32Array(256);
for (let v = 0, i = 0; v < 256; v++) {
  while (i < N - 2 && v / 255 >= NODE[i + 1]) i++;
  STEP[v] = i;
  FRAC[v] = (v / 255 - NODE[i]) / (NODE[i + 1] - NODE[i]);
}

/** The Oklab value of every cube step: the same for all settings, made once. */
let nodeLab: Lab[] | null = null;

function colourCube(a: PhotoAdjust, cond: ConditionId | null): Float32Array {
  if (!nodeLab) {
    const lin = NODE.map(srgbToLinear);
    nodeLab = [];
    for (const r of lin) for (const g of lin) for (const b of lin) nodeLab.push(linearToOklab(r, g, b));
  }
  const bright = (a.brightness ?? 0) / 100;
  const c = (a.contrast ?? 0) / 100;
  const s = (a.shadows ?? 0) / 100;
  const h = (a.highlights ?? 0) / 100;
  const curves: Curves = {
    bright: bright !== 0 ? curveTable((p) => brightnessCurve(p, bright)) : null,
    shape: c !== 0 || s !== 0 || h !== 0 ? curveTable((p) => shapeCurve(p, c, s, h)) : null,
  };
  const data = new Float32Array(N * N * N * 3);
  const mul = filterMultipliers(a);
  for (let i = 0; i < nodeLab.length; i++) editColour(a, mul, cond, curves, nodeLab[i], data, i * 3);
  return data;
}

/**
 * Apply the adjustments to RGBA bytes IN PLACE (alpha untouched) and return the same array.
 * Neutral values do nothing at all. `condition` is the print the change has to survive on (null = no paper limit).
 */
export function applyAdjustReference(data: Uint8ClampedArray | Uint8Array, adjust: PhotoAdjust | null | undefined, condition: ConditionId | null = null): typeof data {
  const a = normalizeAdjust(adjust);
  if (!a) return data;
  const cube = colourCube(a, condition);
  const SR = N * N * 3, SG = N * 3, SB = 3;
  const n = data.length;
  for (let i = 0; i + 3 < n; i += 4) {
    const xi = STEP[data[i]], yi = STEP[data[i + 1]], zi = STEP[data[i + 2]];
    const fx = FRAC[data[i]], fy = FRAC[data[i + 1]], fz = FRAC[data[i + 2]];
    // tetrahedral interpolation: walk from the low corner along the axes, largest fraction first (greys stay grey)
    let s1: number, s2: number, f1: number, f2: number, f3: number;
    if (fx >= fy) {
      if (fy >= fz) { s1 = SR; s2 = SG; f1 = fx; f2 = fy; f3 = fz; }
      else if (fx >= fz) { s1 = SR; s2 = SB; f1 = fx; f2 = fz; f3 = fy; }
      else { s1 = SB; s2 = SR; f1 = fz; f2 = fx; f3 = fy; }
    } else if (fx >= fz) { s1 = SG; s2 = SR; f1 = fy; f2 = fx; f3 = fz; }
    else if (fy >= fz) { s1 = SG; s2 = SB; f1 = fy; f2 = fz; f3 = fx; }
    else { s1 = SB; s2 = SG; f1 = fz; f2 = fy; f3 = fx; }
    const p0 = xi * SR + yi * SG + zi * SB, p1 = p0 + s1, p2 = p1 + s2, p3 = p0 + SR + SG + SB;
    // the four weights are positive and sum to 1, so the result stays in 0..255
    const w0 = 1 - f1, w1 = f1 - f2, w2 = f2 - f3;
    data[i] = (w0 * cube[p0] + w1 * cube[p1] + w2 * cube[p2] + f3 * cube[p3] + 0.5) | 0;
    data[i + 1] = (w0 * cube[p0 + 1] + w1 * cube[p1 + 1] + w2 * cube[p2 + 1] + f3 * cube[p3 + 1] + 0.5) | 0;
    data[i + 2] = (w0 * cube[p0 + 2] + w1 * cube[p1 + 2] + w2 * cube[p2 + 2] + f3 * cube[p3 + 2] + 0.5) | 0;
  }
  return data;
}
