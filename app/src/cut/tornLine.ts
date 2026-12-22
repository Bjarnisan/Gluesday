/**
 * The second line of a tear (references/research/EDGE_SIMULATION.md). A sheet of paper does not part along one line: the
 * front skin and the back skin tear along two lines and the sheet splits into layers between them. The kept piece shows its
 * pale core in the gap. torn.ts makes the outline (the outermost skin); this file makes how far BEHIND it the printed skin ends.
 *
 * Measured on two real photos (EDGE_SIMULATION.md A2): the lines share their large shape (r .90-.99) and hardly their fine
 * detail (r -.04-.25); the gap varies with SD / mean .46-.59 and swells and pinches over 1 to 3 band widths.
 *
 * Everything here is periodic in arc length (the ring closes without a seam) and deterministic for a seed.
 */
import { LoopFbm } from '../geometry/noise';
import { mulberry32 } from '../util/random';

/**
 * May a tear LEAVE the drawn line to run with the fibres (steps towards the grain)? Built, but off until the owner answers
 * (EDGE_SIMULATION.md, question 2). The fine raggedness by grain direction does not depend on it.
 */
export const TEAR_LEAVES_LINE = false;

/** Mean spacing (mm) and relaxation length (mm) of the sideways skips of a tear: a clump of fibres comes out at once. */
const SKIP_EVERY_MM = 0.25;
const SKIP_RELAX_MM = 1.1;

/**
 * Fine fibre skips along a ring of n samples `ds` apart (mm): Laplace-distributed jumps (fat tails) that relax back. SD about
 * 2.1 x `meanMm`. The recursion is run up over the end of the ring first, so it closes.
 */
export function fibreSkips(seed: number, n: number, ds: number, meanMm: number): Float64Array {
  const out = new Float64Array(n);
  if (!(meanMm > 0) || n < 2) return out;
  const r = mulberry32(seed);
  const p = Math.min(1, ds / SKIP_EVERY_MM);
  const kick = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (r() < p) {
      const u = r();
      kick[i] = (r() < 0.5 ? 1 : -1) * Math.min(4, -Math.log(1 - u * 0.999)) * meanMm;
    }
  }
  const k = Math.exp(-ds / SKIP_RELAX_MM);
  let y = 0;
  for (let i = Math.max(0, n - Math.ceil((6 * SKIP_RELAX_MM) / ds)); i < n; i++) y = y * k + kick[i];
  for (let i = 0; i < n; i++) out[i] = y = y * k + kick[i];
  return out;
}

/** Two passes (forward, backward) of a periodic exponential filter of length `ell` samples. */
function relaxLoop(v: Float64Array, ell: number): void {
  const n = v.length;
  const a = 1 - Math.exp(-1 / Math.max(1e-6, ell));
  const lap = Math.min(n, Math.ceil(5 * ell));
  let y = v[(n - lap) % n];
  for (let i = n - lap; i < n; i++) y += (v[i] - y) * a;
  for (let i = 0; i < n; i++) v[i] = y += (v[i] - y) * a;
  y = v[(lap - 1) % n];
  for (let i = lap - 1; i >= 0; i--) y += (v[i] - y) * a;
  for (let i = n - 1; i >= 0; i--) v[i] = y += (v[i] - y) * a;
}

export interface CoreGapInput {
  seed: number;
  /** Ring samples and their spacing (mm). */
  n: number;
  ds: number;
  /** Mean width of a fully open band (mm). */
  coreMm: number;
  /** Size of the fine fibre skips (mm, mean). */
  skipMm: number;
  /** Pull boundaries: sample index where each pull starts, ascending (at least one). */
  pulls: readonly number[];
  /** Outward normal at a sample. */
  normal: (i: number) => readonly [number, number];
  /** The side (radians) the hand pulls the front skin back on: one per piece. */
  side: number;
  /** Local width of the paper (mm) at a sample: the band takes at most BAND_WIDTH_SHARE of it. */
  widthMm: (i: number) => number;
  /** Raggedness of the fine detail at a sample (raggedness() by grain direction); absent = 1. */
  ragged?: (i: number) => number;
}

/** Largest share of the local paper width the pale band may take on one side (letters stay readable). */
export const BAND_WIDTH_SHARE = 0.13;
/** Share of `coreMm` a pull keeps when the front skin was NOT pulled back: a thin, broken, hairy line, never nothing. */
export const CLOSED_PULL = 0.25;

export interface CoreGap {
  /** Distance (mm) from the outline inwards to the end of the printed skin, per sample (>= 0). */
  gap: Float64Array;
  /** Core tongues that stick OUT of the outline (mm, per sample, >= 0): add to the outline and to the gap. */
  tongue: Float64Array;
}

/** The gap between the two skins along a ring. */
export function coreGap(o: CoreGapInput): CoreGap {
  const { n, ds, coreMm: c } = o;
  const gap = new Float64Array(n), tongue = new Float64Array(n);
  if (!(c > 0) || n < 8) return { gap, tongue };
  const L = n * ds;
  const r = mulberry32((o.seed ^ 0x5f356495) >>> 0);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r());
  // 1. each pull is tilted towards or away from the viewer: open (wide band) or closed (a thin line)
  const sx = Math.cos(o.side), sy = Math.sin(o.side);
  const m = Math.max(1, o.pulls.length);
  for (let j = 0; j < m; j++) {
    const a = o.pulls[j] ?? 0, b = j + 1 < m ? o.pulls[j + 1] : (o.pulls[0] ?? 0) + n;
    const mid = o.normal(Math.floor((a + b) / 2) % n);
    const lean = mid[0] * sx + mid[1] * sy + 0.22 + 0.45 * gauss();
    const t = Math.min(1, Math.max(0, (lean + 0.45) / 0.9));
    const w = CLOSED_PULL + (0.78 - CLOSED_PULL) * t * t * (3 - 2 * t);
    for (let i = a; i < b; i++) gap[i % n] = w * c;
  }
  relaxLoop(gap, (0.9 * c) / ds);
  // 2. the ply bond varies: the split zone swells and pinches over 1 to 3 band widths. 3. the front skin has its own fibres
  const bond = new LoopFbm((o.seed ^ 0x1f83d9ab) >>> 0, L, { wavelength: Math.max(1.2, 3.4 * c), minWavelength: Math.max(0.25, 0.4 * c), hurst: 0.45 });
  const own = fibreSkips((o.seed ^ 0x2b3e6c1f) >>> 0, n, ds, o.skipMm);
  const floor = Math.min(0.07, 0.06 * c + 0.01);
  for (let i = 0; i < n; i++) {
    // (a closed pull varies less in mm but more in proportion: it breaks up, it does not swell)
    let v = gap[i] * Math.exp(0.6 * bond.at(i * ds) - 0.08) + own[i] * (o.ragged ? o.ragged(i) : 1) * Math.min(1, 0.45 + gap[i] / c);
    // soft floor: thin and broken, hardly ever gone
    v = v > floor ? v : floor * Math.max(0, 1 + 0.35 * (v / floor - 1));
    gap[i] = v;
  }
  // 4. tongues and spikes: a strip of the front skin that came away with the other half (core runs into the print), and
  //    a tongue of core that stayed on this piece (sticks out)
  const add = (to: Float64Array, per: number, hw: [number, number], len: [number, number], pow: number) => {
    const count = Math.floor(L / per + r());
    for (let q = 0; q < count; q++) {
      const at = Math.floor(r() * n), h = hw[0] + r() * (hw[1] - hw[0]), u = r();
      const d = Math.min(len[0] + u * u * (len[1] - len[0]), 0.3 * o.widthMm(at));
      const skew = 0.6 + 0.8 * r();
      const k = Math.ceil((h * 1.5) / ds);
      for (let i = -k; i <= k; i++) {
        const x = Math.abs(i * ds) / (h * (i < 0 ? skew : 2 - skew));
        if (x < 1) {
          const z = (((at + i) % n) + n) % n;
          to[z] = Math.max(to[z], d * Math.pow(1 - x, pow));
        }
      }
    }
  };
  const spike = new Float64Array(n);
  add(spike, 70, [0.14, 0.42], [0.5 * c, 1.8 * c], 1.35);
  add(tongue, 55, [0.2, 0.6], [0.25 * c, 0.9 * c], 1.15);
  for (let i = 0; i < n; i++) {
    const cap = BAND_WIDTH_SHARE * o.widthMm(i);
    tongue[i] = Math.min(tongue[i], 0.5 * cap);
    // (soft cap: a band pressed against its limit keeps its shape instead of going flat)
    // (and a bulge stops near 1.7 x the core width: the sheet does not peel for millimetres)
    const v = 1.7 * c * Math.tanh(gap[i] / (1.7 * c)) + spike[i];
    gap[i] = v < 0.6 * cap ? v : cap * (1 - 0.4 * Math.exp(-(v / Math.max(1e-6, cap) - 0.6) / 0.4));
    gap[i] += tongue[i];
  }
  return { gap, tongue };
}

/**
 * How ragged the fine edge is by direction (mean about 1): `across` = |sin| of the angle between the edge and the grain, `ratio` =
 * PaperGrain.tearRatio. Fibres that lie across the tear are pulled out whole, fibres along it part cleanly; across : along =
 * sqrt(ratio), 1.6 : 1 on newspaper and 1.1 : 1 on office paper.
 */
export function raggedness(across: number, ratio: number): number {
  const R = Math.sqrt(Math.max(1, ratio));
  return (2 * (1 + (R - 1) * across)) / (1 + R);
}

/**
 * How far (radians, >= 0) a crack turns from its pull towards the grain. `alpha` = angle between the pull and the grain
 * (0..pi/2), `ratio` = tear resistance across / along the grain (PaperGrain.tearRatio). The crack takes the direction with the
 * most progress along the pull for the energy it costs, cos(turn) / (cos^2 + ratio sin^2); it starts at the pull and moves to the
 * NEAREST best direction (a local choice: Takei and co-authors 2013), not to the best one anywhere.
 */
export function grainTurn(alpha: number, ratio: number): number {
  if (!(ratio > 1) || !(alpha > 0)) return 0;
  const score = (t: number) => {
    const s = Math.sin(alpha - t) ** 2;
    return Math.cos(t) / (1 + (ratio - 1) * s);
  };
  let t = 0;
  let best = score(0);
  const h = 0.02;
  while (t + h <= alpha) {
    const v = score(t + h);
    if (v <= best) break;
    best = v;
    t += h;
  }
  return t;
}
