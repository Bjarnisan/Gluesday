/** EXPERIMENT (puppet): the whole sound track, synthesised sample by sample (no samples, no downloads). Pure. */
import { FPS, NOTES, PITCH, T, type Animal } from './score';

export const RATE = 48000;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Piecewise linear over 0..1. */
const curve = (pts: readonly (readonly [number, number])[], u: number): number => {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (u <= pts[i][0]) return pts[i - 1][1] + ((u - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])) * (pts[i][1] - pts[i - 1][1]);
  }
  return pts[pts.length - 1][1];
};

/** A resonator (band pass, constant peak gain) whose centre may move every sample. */
function formant(): (x: number, fc: number, q: number) => number {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x, fc, q) => {
    const w = (2 * Math.PI * Math.min(fc, RATE * 0.45)) / RATE;
    const alpha = Math.sin(w) / (2 * q);
    const y = (alpha * x - alpha * x2 + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / (1 + alpha);
    (x2 = x1), (x1 = x), (y2 = y1), (y1 = y);
    return y;
  };
}

/** Fades the first 3 ms and the last 8 ms to zero, so that nothing starts or ends with a step. */
function deClick(s: Float32Array): Float32Array {
  const a = Math.round(0.003 * RATE), r = Math.round(0.008 * RATE);
  for (let i = 0; i < a && i < s.length; i++) s[i] *= i / a;
  for (let i = 0; i < r && i < s.length; i++) s[s.length - 1 - i] *= i / r;
  return s;
}
const normal = (s: Float32Array, peak: number): Float32Array => {
  let m = 0;
  for (const v of s) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < s.length; i++) s[i] *= peak / m;
  return s;
};

/**
 * One bark or meow tuned to `f0`: a buzzing throat (harmonics) through three moving mouth resonances. The pitch sits on the
 * note for the first two thirds and then falls, which is what makes it an animal and not an organ.
 */
export function voice(animal: Animal, f0: number, seconds: number, seed = 1, howl = false): Float32Array {
  const n = Math.round(seconds * RATE);
  const out = new Float32Array(n);
  const rnd = rng(seed);
  const dog = animal === 'dog';
  const [f1, f2, f3] = [formant(), formant(), formant()];
  const nf = formant();
  let phase = 0, low = 0;
  const vib = howl ? 0.006 : 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, u = i / n;
    const bend = howl
      ? curve([[0, 0.94], [0.06, 1], [0.82, 1], [1, 0.9]], u)
      : curve([[0, dog ? 1.09 : 0.92], [dog ? 0.09 : 0.1, 1], [0.66, 1], [1, dog ? 0.7 : 0.78]], u);
    const f = f0 * bend * (1 + (u > 0.35 ? vib * Math.sin(2 * Math.PI * 5.5 * t) : 0));
    phase += (2 * Math.PI * f) / RATE;
    let src = 0;
    const top = Math.min(24, Math.floor(6000 / f));
    for (let h = 1; h <= top; h++) src += Math.sin(phase * h) / Math.pow(h, dog ? 0.9 : 1.05);
    const breath = rnd() * 2 - 1;
    // dog: "w-oa-f"; cat: "m-i-a-ow"
    const F1 = dog ? curve([[0, 350], [0.18, 820], [0.6, 700], [1, 420]], u) : curve([[0, 320], [0.2, 520], [0.48, 1050], [0.75, 850], [1, 420]], u);
    const F2 = dog ? curve([[0, 750], [0.2, 1400], [0.65, 1200], [1, 850]], u) : curve([[0, 2300], [0.22, 2500], [0.5, 1650], [0.8, 1150], [1, 800]], u);
    const F3 = dog ? 2600 : 3400;
    const body = f1(src, F1, dog ? 4 : 5) * 1.0 + f2(src, F2, dog ? 6 : 8) * (dog ? 0.75 : 0.65) + f3(src, F3, 8) * (dog ? 0.22 : 0.3);
    low += (src - low) * 0.06;
    const rough = dog && !howl ? 1 - 0.35 * Math.max(0, 1 - u * 3) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 38 * t)) : 1;
    const burst = dog ? nf(breath, 1300, 1.2) * 1.6 * Math.exp(-t / 0.022) : 0;
    const amp = howl
      ? curve([[0, 0], [0.02, 0.85], [0.3, 1], [0.9, 0.8], [1, 0]], u)
      : dog
        ? curve([[0, 0], [0.035, 1], [0.3, 0.8], [0.66, 0.55], [1, 0]], u)
        : curve([[0, 0], [0.06, 0.3], [0.2, 0.8], [0.48, 1], [0.7, 0.7], [1, 0]], u);
    out[i] = (body * rough + low * 0.12 + burst) * amp;
  }
  return deClick(normal(out, 1));
}

/** Two blades passing: a dry crunch, then the ring of the steel. */
export function snip(seed = 3): Float32Array {
  const s = new Float32Array(Math.round(0.17 * RATE));
  const rnd = rng(seed), hi = formant();
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const crunch = hi(rnd() * 2 - 1, 3800, 0.9) * (Math.exp(-t / 0.018) * Math.min(1, t / 0.004) + (t > 0.07 ? 1.5 * Math.exp(-(t - 0.07) / 0.006) : 0));
    const ring = t > 0.07 ? (Math.sin(2 * Math.PI * 5230 * t) + 0.6 * Math.sin(2 * Math.PI * 7410 * t)) * 0.18 * Math.exp(-(t - 0.07) / 0.022) : 0;
    s[i] = crunch + ring;
  }
  return deClick(normal(s, 1));
}

/** Card against card. */
export function clack(seed = 5): Float32Array {
  const s = new Float32Array(Math.round(0.07 * RATE));
  const rnd = rng(seed), mid = formant();
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    s[i] = mid(rnd() * 2 - 1, 1700, 1.4) * Math.exp(-t / 0.007) * 2 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.014) * 0.6;
  }
  return deClick(normal(s, 1));
}

/** The jaw lands flat on wood: a soft slap with a little rustle. */
export function slap(seed = 8): Float32Array {
  const s = new Float32Array(Math.round(0.28 * RATE));
  const rnd = rng(seed), mid = formant();
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const noise = rnd() * 2 - 1;
    s[i] =
      Math.sin(2 * Math.PI * (110 - 60 * t) * t) * Math.exp(-t / 0.045) +
      mid(noise, 900, 0.8) * Math.exp(-t / 0.028) * 1.8 +
      (t > 0.09 ? mid(noise, 2600, 1) * Math.exp(-(t - 0.09) / 0.04) * 0.35 : 0);
  }
  return deClick(normal(s, 1));
}

/** A small brass thing dropping and bouncing on a table. */
export function pinDrop(): Float32Array {
  const s = new Float32Array(Math.round(0.6 * RATE));
  const hits: [number, number][] = [[0, 1], [0.13, 0.55], [0.21, 0.32], [0.262, 0.2], [0.296, 0.12]];
  for (const [at, a] of hits) {
    for (let i = 0, from = Math.round(at * RATE); from + i < s.length; i++) {
      const t = i / RATE;
      const ring = Math.sin(2 * Math.PI * 2910 * t) + 0.7 * Math.sin(2 * Math.PI * 4630 * t) + 0.45 * Math.sin(2 * Math.PI * 6870 * t);
      s[from + i] += ring * a * Math.exp(-t / 0.035) * Math.min(1, t / 0.0015);
    }
  }
  return deClick(normal(s, 1));
}

/** The pin lets go: a tight little pop. */
export function pop(): Float32Array {
  const s = new Float32Array(Math.round(0.09 * RATE));
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    s[i] = Math.sin(2 * Math.PI * (900 - 5000 * t) * t) * Math.exp(-t / 0.016);
  }
  return deClick(normal(s, 1));
}

export interface SoundEvent {
  what: string;
  atFrame: number;
  gain: number;
  samples: Float32Array;
}

export function events(animal: Animal): SoundEvent[] {
  const list: SoundEvent[] = [];
  const add = (what: string, atFrame: number, gain: number, samples: Float32Array): void => void list.push({ what, atFrame, gain, samples });
  T.snips.forEach((f, i) => add('snip', f, 0.42, snip(3 + i)));
  add('pin in', T.pinIn, 0.45, clack(41));
  NOTES.forEach((note, i) => {
    const long = note.frames >= 18;
    // quarters are one short bark, halves a drawn-out one, the last note a howl that stops when the pin goes
    const seconds = long ? (T.snap - note.start) / FPS : note.frames <= 3 ? 0.21 : note.frames <= 5 ? 0.33 : note.frames <= 7 ? 0.5 : 0.68;
    add('note', note.start, 0.72, voice(animal, PITCH[animal][note.name], seconds, 100 + i, long));
    if (!long) add('clack', note.start + note.frames - (note.frames <= 3 ? 1 : 2), 0.14, clack(20 + i));
  });
  add('pop', T.snap, 0.6, pop());
  add('jaw', T.jawLands, 0.85, slap());
  add('pin', T.pinLands, 0.4, pinDrop());
  return list;
}

export function soundtrack(animal: Animal, gainDb = -2.5): Float32Array {
  const out = new Float32Array(Math.round((T.end / FPS) * RATE));
  for (const e of events(animal)) {
    const from = Math.round((e.atFrame / FPS) * RATE);
    for (let i = 0; i < e.samples.length && from + i < out.length; i++) out[from + i] += e.samples[i] * e.gain;
  }
  return normal(out, Math.pow(10, gainDb / 20));
}

export function wav(samples: Float32Array): Uint8Array {
  const b = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string): void => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'), b.setUint32(4, 36 + samples.length * 2, true), text(8, 'WAVEfmt ');
  b.setUint32(16, 16, true), b.setUint16(20, 1, true), b.setUint16(22, 1, true);
  b.setUint32(24, RATE, true), b.setUint32(28, RATE * 2, true), b.setUint16(32, 2, true), b.setUint16(34, 16, true);
  text(36, 'data'), b.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true));
  return new Uint8Array(b.buffer);
}

/** Fundamental in Hz by normalised autocorrelation, searched within a fifth either side of `near`. */
export function pitchOf(s: Float32Array, rate: number, near: number): number {
  const lo = Math.floor(rate / (near * 1.5)), hi = Math.ceil(rate / (near / 1.5));
  const n = s.length - hi - 1;
  const score = (lag: number): number => {
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < n; i++) (xy += s[i] * s[i + lag]), (xx += s[i] * s[i]), (yy += s[i + lag] * s[i + lag]);
    return xy / Math.sqrt(xx * yy || 1);
  };
  let best = lo, top = -2;
  for (let lag = lo; lag <= hi; lag++) {
    const v = score(lag);
    if (v > top) (top = v), (best = lag);
  }
  const a = score(best - 1), c = score(best + 1);
  return rate / (best + (0.5 * (a - c)) / (a - 2 * top + c || 1));
}

export const cents = (f: number, ref: number): number => 1200 * Math.log2(f / ref);
