/**
 * Finds the single barks (or meows) in a recording: stretches that stand clearly out of the background. It knows nothing
 * about dogs: a door slam is found too, which is why the person listens and chooses. Pure.
 */
import { SR } from '../sound/dsp';
import { contour, medianPitch, softEnds } from './pitch';

export interface Bark {
  /** Samples into the recording. */
  from: number;
  to: number;
  peak: number;
  /** How far above the background, dB. */
  above: number;
  /** Hz, 0 where no clear note is in it (then it cannot be tuned). */
  hz: number;
  clear: number;
  /** The microphone was overloaded. */
  clipped: boolean;
}

const HOP = Math.round(SR * 0.01);
const MIN = 0.06, MAX = 1.6, GAP = 0.05;
export const MOST_BARKS = 12;

export function findBarks(x: Float32Array): Bark[] {
  const n = Math.floor(x.length / HOP);
  if (!n) return [];
  const db = Array.from({ length: n }, (_, i) => {
    let e = 0;
    for (let j = i * HOP; j < (i + 1) * HOP; j++) e += x[j] * x[j];
    return 10 * Math.log10(e / HOP + 1e-12);
  });
  const sorted = [...db].sort((a, b) => a - b);
  const floor = sorted[Math.floor(n * 0.15)], top = sorted[n - 1];
  if (top < -55) return []; // silence
  if (top - floor < 10) {
    // nothing stands out: an even noise, unless it is one short sound cut tight
    const one = x.length <= MAX * SR ? medianPitch(contour(x)) : null;
    if (!one || one.clear < 0.7) return [];
    return [{ from: 0, to: x.length, peak: x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), above: top - floor, hz: one.hz, clear: one.clear, clipped: false }];
  }
  // loud enough to be one, and how far down its tail is followed
  const on = Math.max(Math.min(floor + 15, top - 6), top - 24), off = Math.max(Math.min(floor + 7, on - 3), top - 34);
  const found: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (db[i] < on) continue;
    let a = i, b = i;
    while (a > 0 && db[a - 1] > off) a--;
    while (b < n - 1 && db[b + 1] > off) b++;
    const last = found[found.length - 1];
    if (last && a - last[1] <= GAP / 0.01) last[1] = Math.max(last[1], b);
    else found.push([a, b]);
    i = b;
  }
  // two barks that run together are parted at the quietest place between them
  const parted: [number, number][] = [];
  const part = (a: number, b: number): void => {
    let cut = -1, depth = 6;
    for (let i = a + 8; i <= b - 8; i++) {
      const d = Math.min(Math.max(...db.slice(a, i)), Math.max(...db.slice(i + 1, b + 1))) - db[i];
      if (d > depth) (depth = d), (cut = i);
    }
    if (cut > 0 && (b - a) * 0.01 > 0.45) (part(a, cut - 1), part(cut + 1, b));
    else parted.push([a, b]);
  };
  for (const [a, b] of found) part(a, b);

  const barks: Bark[] = [];
  for (const [a, b] of parted) {
    const long = (b - a + 1) * 0.01;
    if (long < MIN || long > MAX) continue;
    const from = Math.max(0, (a - 1) * HOP), to = Math.min(x.length, (b + 2) * HOP);
    const piece = x.subarray(from, to);
    let peak = 0, stuck = 0;
    for (const v of piece) {
      peak = Math.max(peak, Math.abs(v));
      if (Math.abs(v) > 0.985) stuck++;
    }
    const pitch = medianPitch(contour(piece));
    barks.push({ from, to, peak, above: Math.max(...db.slice(a, b + 1)) - floor, hz: pitch.clear >= 0.3 ? pitch.hz : 0, clear: pitch.clear, clipped: stuck > 8 });
  }
  // the best twelve, in the order they come
  return barks.sort((a, b) => quality(b) - quality(a)).slice(0, MOST_BARKS).sort((a, b) => a.from - b.from);
}

export const quality = (b: Bark): number => Math.min(40, b.above) + (b.hz ? 30 * b.clear : 0) - (b.clipped ? 25 : 0);

/** The ones ticked to begin with: the four best that have a note; with none, the four best. */
export function bestBarks(barks: readonly Bark[]): number[] {
  const order = barks.map((b, i) => i).sort((a, b) => quality(barks[b]) - quality(barks[a]));
  const tunable = order.filter((i) => barks[i].hz > 0 && !barks[i].clipped);
  return (tunable.length ? tunable : order).slice(0, 4).sort((a, b) => a - b);
}

/** A bark on its own: soft at both ends and at a common level. */
export function clip(x: Float32Array, b: { from: number; to: number }): Float32Array {
  const out = x.slice(b.from, b.to);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= 0.8 / peak;
  return softEnds(out, 4, 15);
}
