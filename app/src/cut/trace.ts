/**
 * The hand trace of a cut ring: what a real scissors photo shows and a clean offset of the outline does not.
 *  - A long cut is a run of STROKES (12-25 mm); each leaves the line at a slightly different angle, so a straight side
 *    is two or three straight pieces with a kink between, and the margin around a picture is wider here, narrower there.
 *  - A hand roughing out a curve runs each stroke flatter than the curve asks (a chord), so a big circle shows kinked,
 *    flattened runs instead of a compass arc.
 *  - Corners land a little in or out, so the arms of a hand-cut star are never the same length.
 * The result is an offset per plan vertex (mm, + toward the waste), piecewise linear between the stroke ends plus the
 * chord share. Randomness is keyed by the stroke's number counted from a LANDMARK of the outline (the point farthest
 * from its centre), so a piece turned on the mat is cut the same way.
 */
import { hash32, hashU01 } from './scale';

export interface TraceOpts {
  /** Plan vertices (mask px), outward normals (toward the waste) and arc positions (mm, U[n] = perimeter). */
  X: Float64Array;
  Y: Float64Array;
  NX: Float64Array;
  NY: Float64Array;
  U: Float64Array;
  /** 1 at vertices where the blade must stop anyway (corners, V bottoms, shoulders, chord ends). */
  corner: Uint8Array;
  pxPerMm: number;
  seed: number;
  /** Target stroke length (mm). */
  strokeMm: number;
  /** Sideways error of a stroke end (mm, one standard deviation). */
  sigmaMm: number;
  /** Share (0..1) of a curve's sagitta that a stroke cuts straight across. */
  flat: number;
  /** Fewest strokes on a loop without corners. */
  minStrokes: number;
}

const N_SEARCH = 1.5; // mm of smoothing for the landmark profile

/** Arc position (mm) of the vertex farthest from the ring's area centroid, smoothed over +-1.5 mm. */
export function landmarkArc(X: Float64Array, Y: Float64Array, U: Float64Array, pxPerMm: number): number {
  const n = X.length;
  const P = U[n];
  let a = 0, cx = 0, cy = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const cr = X[k] * Y[j] - X[j] * Y[k];
    a += cr;
    cx += (X[k] + X[j]) * cr;
    cy += (Y[k] + Y[j]) * cr;
  }
  if (Math.abs(a) > 1e-9) {
    cx /= 3 * a;
    cy /= 3 * a;
  } else {
    cx = X[0];
    cy = Y[0];
  }
  const half = Math.max(1, Math.round(N_SEARCH / Math.max(0.05, P / n)));
  let best = -1, at = 0;
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let j = -half; j <= half; j++) {
      const i = (((k + j) % n) + n) % n;
      s += Math.hypot(X[i] - cx, Y[i] - cy);
    }
    s /= (2 * half + 1) * pxPerMm;
    if (s > best + 1e-6) {
      best = s;
      at = k;
    }
  }
  return U[at];
}

/** Per-vertex trace offset (mm, + toward the waste). */
export function handTrace(o: TraceOpts): Float64Array {
  const { X, Y, NX, NY, U, corner, pxPerMm: mm } = o;
  const n = X.length;
  const out = new Float64Array(n);
  const P = U[n];
  if (n < 8 || !(P > 4) || !(o.sigmaMm > 0 || o.flat > 0)) return out;
  const mod = (v: number): number => ((v % P) + P) % P;
  const sT = hash32(o.seed, 0x7a11);

  // stroke ends (arc, mm): the forced stops, and every run between them shared out into strokes of about strokeMm
  const aLM = landmarkArc(X, Y, U, mm);
  const stops: number[] = [];
  for (let k = 0; k < n; k++) if (corner[k]) stops.push(mod(U[k] - aLM));
  stops.sort((a, b) => a - b);
  const forced = stops.length > 0;
  if (!forced) stops.push(0);
  const ends: number[] = [];
  let cell = 0;
  for (let i = 0; i < stops.length; i++) {
    const a = stops[i];
    const len = i + 1 < stops.length ? stops[i + 1] - a : stops[0] + P - a;
    ends.push(a);
    let m = Math.max(1, Math.round(len / o.strokeMm));
    if (!forced) m = Math.max(o.minStrokes, m);
    for (let j = 1; j < m; j++) ends.push(a + (len * (j + 0.5 * (hashU01(sT, 977 + cell++) - 0.5))) / m);
  }
  const m = ends.length;
  if (m < 2) return out;

  // a point of the plan line at a landmark-relative arc
  const at = (t: number): { x: number; y: number } => {
    const u = mod(t + aLM);
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (U[mid] <= u) lo = mid;
      else hi = mid - 1;
    }
    const j = (lo + 1) % n;
    const d = U[lo + 1] - U[lo];
    const f = d > 1e-12 ? Math.min(1, Math.max(0, (u - U[lo]) / d)) : 0;
    return { x: X[lo] + (X[j] - X[lo]) * f, y: Y[lo] + (Y[j] - Y[lo]) * f };
  };

  // end offsets: a normal draw, clamped to 2 sigma
  const D = ends.map((_, i) => {
    const u1 = Math.max(1e-9, hashU01(sT, 2 * i));
    const g = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * hashU01(sT, 2 * i + 1));
    return Math.max(-2, Math.min(2, g)) * o.sigmaMm;
  });

  // strokes: the vertices on each, their sagitta against the stroke's chord, and the joint lift that centres the chord
  const rel = new Float64Array(n);
  for (let k = 0; k < n; k++) rel[k] = mod(U[k] - aLM - ends[0]);
  const e0 = ends.map((e) => e - ends[0]);
  const stroke = new Int32Array(n), tt = new Float64Array(n), sag = new Float64Array(n);
  const deepest = new Float64Array(m);
  const chord = e0.map((e) => at(e + ends[0]));
  for (let k = 0; k < n; k++) {
    let lo = 0, hi = m - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (e0[mid] <= rel[k]) lo = mid;
      else hi = mid - 1;
    }
    const a = e0[lo], b = lo + 1 < m ? e0[lo + 1] : P;
    const t = b > a ? Math.min(1, Math.max(0, (rel[k] - a) / (b - a))) : 0;
    const A = chord[lo], B = chord[(lo + 1) % m];
    stroke[k] = lo;
    tt[k] = t;
    sag[k] = ((A.x + (B.x - A.x) * t - X[k]) * NX[k] + (A.y + (B.y - A.y) * t - Y[k]) * NY[k]) / mm;
    if (Math.abs(sag[k]) > Math.abs(deepest[lo])) deepest[lo] = sag[k];
  }
  // (a convex stroke's chord runs inside the curve: its ends go out by half the sagitta, so it straddles the line)
  // (a tight curve has a deep sagitta: the hand steers there, so the chord share is bounded in mm)
  const cap = 1.6 * o.sigmaMm;
  const share = (s: number): number => Math.max(-cap, Math.min(cap, o.flat * s));
  const lift = ends.map((_, i) => -0.25 * (share(deepest[i]) + share(deepest[(i + m - 1) % m])));
  for (let k = 0; k < n; k++) {
    const i = stroke[k], j = (i + 1) % m, t = tt[k];
    out[k] = D[i] + lift[i] + (D[j] + lift[j] - D[i] - lift[i]) * t + share(sag[k]);
  }
  return out;
}
