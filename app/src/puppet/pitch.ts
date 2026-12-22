/**
 * The pitch of a recorded bark or meow, and moving it to a note. Pure; 48 kHz unless told otherwise.
 *
 * Tuning is plain resampling (throat and mouth move together, as in a bigger or smaller animal), which stays natural only
 * for small moves. That is why the song is put in the key of the recordings (tuneBase): no note is then far from the pet's
 * own voice. Nothing is split into harmonics and rebuilt, so nothing can sound like a robot.
 */
import { SR } from '../sound/dsp';

export interface Contour {
  /** Seconds between entries. */
  hop: number;
  /** Hz; 0 where there is no clear pitch. */
  f0: number[];
  /** Loudness of the same stretch (root mean square). */
  rms: number[];
}

/** YIN (de Cheveigné and Kawahara 2002): the period at which the signal best repeats. */
export function contour(x: Float32Array, rate = SR, lo = 90, hi = 1600): Contour {
  // half the rate is plenty up to 1600 Hz and four times as fast
  const half = rate >= 32000;
  const y = half ? new Float32Array(x.length >> 1) : x;
  if (half) for (let i = 0; i < y.length; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2;
  const sr = half ? rate / 2 : rate;
  const maxLag = Math.ceil(sr / lo), minLag = Math.max(2, Math.floor(sr / hi));
  const win = Math.round(sr * 0.025), hop = Math.round(sr * 0.005);
  const f0: number[] = [], rms: number[] = [];
  const d = new Float32Array(maxLag + 1);
  for (let at = 0; at + win < y.length; at += hop) {
    let e = 0;
    for (let i = 0; i < win; i++) e += y[at + i] * y[at + i];
    rms.push(Math.sqrt(e / win));
    const top = Math.min(maxLag, y.length - at - win - 1);
    let sum = 0, best = 0;
    d[0] = 1;
    for (let lag = 1; lag <= top; lag++) {
      let s = 0;
      for (let i = 0; i < win; i++) {
        const v = y[at + i] - y[at + i + lag];
        s += v * v;
      }
      sum += s;
      d[lag] = sum > 0 ? (s * lag) / sum : 1;
    }
    for (let lag = minLag; lag < top; lag++) {
      if (d[lag] < 0.3) {
        while (lag + 1 < top && d[lag + 1] < d[lag]) lag++;
        best = lag;
        break;
      }
    }
    if (!best) {
      f0.push(0);
      continue;
    }
    const a = d[best - 1], b = d[best], c = d[best + 1];
    f0.push(sr / (best + (a - 2 * b + c ? (0.5 * (a - c)) / (a - 2 * b + c) : 0)));
  }
  return { hop: hop / sr, f0, rms };
}

/** The note a sound is on: the middle pitch of its clear stretches, the loud ones counting more. */
export function medianPitch(c: Contour): { hz: number; clear: number } {
  const loud = Math.max(0, ...c.rms) * 0.1;
  const all = c.f0.map((f, i) => ({ f, w: c.rms[i] })).filter((v) => v.w > loud);
  const voiced = all.filter((v) => v.f > 0).sort((a, b) => a.f - b.f);
  if (!voiced.length) return { hz: 0, clear: 0 };
  const total = voiced.reduce((n, v) => n + v.w, 0);
  let sum = 0;
  const hz = (voiced.find((v) => (sum += v.w) >= total / 2) ?? voiced[voiced.length - 1]).f;
  return { hz, clear: voiced.length / all.length };
}

export const cents = (f: number, ref: number): number => 1200 * Math.log2(f / ref);
export const noteHz = (base: number, semi: number): number => base * 2 ** (semi / 12);

/**
 * The pitch of the tune's C: chosen so that the middle of the tune lies on the middle of the recordings. With no clear
 * pitch at all, a dog-like C.
 */
export function tuneBase(semis: readonly number[], barkHz: readonly number[]): number {
  const hz = barkHz.filter((h) => h > 0).map((h) => Math.log2(h)).sort((a, b) => a - b);
  if (!hz.length) return 261.63;
  const mid = (Math.min(...semis) + Math.max(...semis)) / 2;
  return 2 ** (hz[hz.length >> 1] - mid / 12);
}

/** How far a recording of a real animal may be moved, in cents: further up it turns into a cartoon, further down is only a bigger animal. */
export const BEND_UP = 400, BEND_DOWN = 600;
/** How much of what is allowed it takes to bring `own` to `want`: over 1 is too much. */
export const bend = (own: number, want: number): number => {
  const c = cents(want, own);
  return c > 0 ? c / BEND_UP : -c / BEND_DOWN;
};

/**
 * The pitch of the tune's C for recorded voices: every note must be within reach of one of them; among the keys that do
 * that, the one whose middle is nearest `centre` (higher for a small pet).
 */
export function recordedBase(semis: readonly number[], own: readonly number[], centre: number): number {
  const mid = (Math.min(...semis) + Math.max(...semis)) / 2;
  let best = centre, score = Infinity;
  for (let c = -1800; c <= 1800; c += 20) {
    const base = centre * 2 ** (c / 1200 - mid / 12);
    let worst = 0, sum = 0;
    for (const semi of semis) {
      const need = Math.min(...own.map((h) => bend(h, noteHz(base, semi))));
      worst = Math.max(worst, need);
      sum += need;
    }
    const s = Math.max(0, worst - 1) * 100 + (0.2 * sum) / semis.length + Math.abs(c) / 1200;
    if (s < score) (score = s), (best = base);
  }
  return best;
}

/** Catmull-Rom: the value at a place between samples. */
function at(x: Float32Array, p: number): number {
  const i = Math.floor(p), t = p - i;
  const a = x[i - 1] ?? 0, b = x[i] ?? 0, c = x[i + 1] ?? 0, d = x[i + 2] ?? 0;
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** Makes a sound `factor` times as long at the same pitch: overlapping pieces, each placed where it fits the last best. */
export function stretch(x: Float32Array, factor: number): Float32Array {
  const size = Math.round(SR * 0.04), hop = size >> 1, seek = Math.round(SR * 0.008);
  if (factor <= 1.05 || x.length < size + seek * 2) return x;
  const out = new Float32Array(Math.round(x.length * factor)), weight = new Float32Array(out.length);
  let last = 0;
  for (let to = 0; to < out.length; to += hop) {
    const want = Math.min(x.length - size, Math.max(0, Math.round(to / factor)));
    let from = want;
    if (to) {
      // the piece that would follow on naturally is `last + hop`
      let top = -Infinity;
      for (let d = -seek; d <= seek; d += 2) {
        const s = want + d;
        if (s < 0 || s + size > x.length) continue;
        let xy = 0, yy = 1e-12;
        for (let i = 0; i < hop; i += 4) {
          const v = x[s + i];
          xy += v * (x[last + hop + i] ?? 0);
          yy += v * v;
        }
        const score = xy / Math.sqrt(yy);
        if (score > top) (top = score), (from = s);
      }
    }
    last = from;
    for (let i = 0; i < size && to + i < out.length; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size);
      out[to + i] += x[from + i] * w;
      weight[to + i] += w;
    }
  }
  for (let i = 0; i < out.length; i++) if (weight[i] > 1e-6) out[i] /= weight[i];
  return out;
}

/** A short rise and fall at both ends, so that nothing starts or stops with a step. */
export function softEnds(x: Float32Array, inMs = 3, outMs = 12): Float32Array {
  const a = Math.round((inMs / 1000) * SR), r = Math.round((outMs / 1000) * SR);
  for (let i = 0; i < a && i < x.length; i++) x[i] *= i / a;
  for (let i = 0; i < r && i < x.length; i++) x[x.length - 1 - i] *= i / r;
  return x;
}

/**
 * The bark moved to `hz` and fitted to a note of `dur` seconds. `flatten` (0..1) takes out that much of the rise and fall
 * inside the bark, so that the note can be heard; at 1 it would sound like an organ. A note longer than the bark draws it
 * out, at most twice as long (more sounds like a machine), and the rest is silent.
 */
export function retune(x: Float32Array, hz: number, dur: number, flatten = 0.6, known = 0): Float32Array {
  const c = contour(x);
  // a note that is already known (the recordings that come along) is trusted, and the move is then held within bounds
  const own = known || medianPitch(c).hz;
  const held = (rate: number): number => (known ? Math.min(2 ** (BEND_UP / 1200), Math.max(2 ** (-BEND_DOWN / 1200), rate)) : rate);
  if (!own) return softEnds(x.slice(0, Math.round(dur * SR)));
  // the pitch through time, gaps filled and jumps of an octave folded back
  let prev = own;
  const track = c.f0.map((f) => {
    if (f > 0) {
      while (f > own * 1.5) f /= 2;
      while (f < own / 1.5) f *= 2;
      prev = f;
    }
    return prev;
  });
  const smooth = track.map((_, i) => {
    const near = track.slice(Math.max(0, i - 3), i + 4);
    return near.reduce((a, b) => a + b, 0) / near.length;
  });
  const read = (flat: number): Float32Array => {
    const out: number[] = [];
    for (let p = 0; p < x.length - 1; ) {
      out.push(at(x, p));
      const i = Math.min(smooth.length - 1, Math.floor(p / SR / c.hop));
      p += held((hz / own) * (own / (smooth[i] ?? own)) ** flat);
    }
    return Float32Array.from(out);
  };
  let y = read(flatten);
  // measured again and put right: flattening moves the middle a little
  const got = medianPitch(contour(y)).hz;
  if (got && Math.abs(cents(got, hz)) < 300) {
    const k = hz / got;
    y = Float32Array.from({ length: Math.floor((y.length - 1) / k) }, (_, i) => at(y, i * k));
  }
  const want = Math.round(dur * SR);
  if (y.length < want * 0.8) y = stretch(y, Math.min(2, want / y.length));
  return softEnds(y.slice(0, want), 3, 25);
}
