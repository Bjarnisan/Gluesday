/**
 * The computer-made voices and the small noises of the film, sample by sample, and the sound track put together from them
 * or from the person's own barks. Pure.
 */
import { SR } from '../sound/dsp';
import { master, place, silence, type Stereo } from '../sound/mix';
import { bend, cents, contour, medianPitch, noteHz, recordedBase, retune, softEnds, tuneBase } from './pitch';
import { seconds, type Timing } from './score';

export type ComputerAnimal = 'dog' | 'cat';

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
    const w = (2 * Math.PI * Math.min(fc, SR * 0.45)) / SR;
    const alpha = Math.sin(w) / (2 * q);
    const y = (alpha * x - alpha * x2 + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / (1 + alpha);
    (x2 = x1), (x1 = x), (y2 = y1), (y1 = y);
    return y;
  };
}

/** Fades the first 3 ms and the last 8 ms to zero, so that nothing starts or ends with a step. */
function deClick(s: Float32Array): Float32Array {
  const a = Math.round(0.003 * SR), r = Math.round(0.008 * SR);
  for (let i = 0; i < a && i < s.length; i++) s[i] *= i / a;
  for (let i = 0; i < r && i < s.length; i++) s[s.length - 1 - i] *= i / r;
  return s;
}
const normal = (s: Float32Array, peak = 1): Float32Array => {
  let m = 0;
  for (const v of s) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < s.length; i++) s[i] *= peak / m;
  return s;
};

/**
 * One made-up bark or meow on `f0`: a buzzing throat (harmonics) through three moving mouth resonances. The pitch sits on
 * the note for the first two thirds and then falls.
 */
export function voice(animal: ComputerAnimal, f0: number, dur: number, seed = 1, howl = false): Float32Array {
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  const rnd = rng(seed);
  const dog = animal === 'dog';
  const [f1, f2, f3] = [formant(), formant(), formant()];
  const nf = formant();
  let phase = 0, low = 0;
  const vib = howl ? 0.006 : 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, u = i / n;
    const bend = howl
      ? curve([[0, 0.94], [0.06, 1], [0.82, 1], [1, 0.9]], u)
      : curve([[0, dog ? (dur < 0.34 ? 1.02 : 1.09) : 0.92], [dog ? 0.09 : 0.1, 1], [0.66, 1], [1, dog ? (dur < 0.34 ? 0.9 : 0.7) : 0.78]], u);
    const f = f0 * bend * (1 + (u > 0.35 ? vib * Math.sin(2 * Math.PI * 5.5 * t) : 0));
    phase += (2 * Math.PI * f) / SR;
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
  return deClick(normal(out));
}

/** Two blades passing: a dry crunch, then the ring of the steel. */
export function snip(seed = 3): Float32Array {
  const s = new Float32Array(Math.round(0.17 * SR));
  const rnd = rng(seed), hi = formant();
  for (let i = 0; i < s.length; i++) {
    const t = i / SR;
    const crunch = hi(rnd() * 2 - 1, 3800, 0.9) * (Math.exp(-t / 0.018) * Math.min(1, t / 0.004) + (t > 0.07 ? 1.5 * Math.exp(-(t - 0.07) / 0.006) : 0));
    const ring = t > 0.07 ? (Math.sin(2 * Math.PI * 5230 * t) + 0.6 * Math.sin(2 * Math.PI * 7410 * t)) * 0.18 * Math.exp(-(t - 0.07) / 0.022) : 0;
    s[i] = crunch + ring;
  }
  return deClick(normal(s));
}

/** Card against card. */
export function clack(seed = 5): Float32Array {
  const s = new Float32Array(Math.round(0.07 * SR));
  const rnd = rng(seed), mid = formant();
  for (let i = 0; i < s.length; i++) {
    const t = i / SR;
    s[i] = mid(rnd() * 2 - 1, 1700, 1.4) * Math.exp(-t / 0.007) * 2 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.014) * 0.6;
  }
  return deClick(normal(s));
}

/** The jaw lands flat on wood: a soft slap with a little rustle. */
export function slap(seed = 8): Float32Array {
  const s = new Float32Array(Math.round(0.28 * SR));
  const rnd = rng(seed), mid = formant();
  for (let i = 0; i < s.length; i++) {
    const t = i / SR;
    const noise = rnd() * 2 - 1;
    s[i] = Math.sin(2 * Math.PI * (110 - 60 * t) * t) * Math.exp(-t / 0.045) + mid(noise, 900, 0.8) * Math.exp(-t / 0.028) * 1.8 + (t > 0.09 ? mid(noise, 2600, 1) * Math.exp(-(t - 0.09) / 0.04) * 0.35 : 0);
  }
  return deClick(normal(s));
}

/** A small brass thing dropping and bouncing on a table. */
export function pinDrop(): Float32Array {
  const s = new Float32Array(Math.round(0.6 * SR));
  const hits: [number, number][] = [[0, 1], [0.13, 0.55], [0.21, 0.32], [0.262, 0.2], [0.296, 0.12]];
  for (const [at, a] of hits) {
    for (let i = 0, from = Math.round(at * SR); from + i < s.length; i++) {
      const t = i / SR;
      const ring = Math.sin(2 * Math.PI * 2910 * t) + 0.7 * Math.sin(2 * Math.PI * 4630 * t) + 0.45 * Math.sin(2 * Math.PI * 6870 * t);
      s[from + i] += ring * a * Math.exp(-t / 0.035) * Math.min(1, t / 0.0015);
    }
  }
  return deClick(normal(s));
}

/** The pin lets go: a tight little pop. */
export function pop(): Float32Array {
  const s = new Float32Array(Math.round(0.09 * SR));
  for (let i = 0; i < s.length; i++) {
    const t = i / SR;
    s[i] = Math.sin(2 * Math.PI * (900 - 5000 * t) * t) * Math.exp(-t / 0.016);
  }
  return deClick(normal(s));
}

/** Who sings: a made-up animal, or barks cut from a recording (48 kHz, each on its own, with its note or 0). */
export type Singer =
  /** `scale`: higher for a small pet. `standIn`: recordings were meant to sing and could not be read. */
  | { kind: 'computer'; animal: ComputerAnimal; scale?: number; standIn?: boolean }
  /** `centre` (Hz) is set for the recordings that come with the program; the person's own barks have none. */
  | { kind: 'barks'; barks: { x: Float32Array; hz: number }[]; centre?: number };

export interface SungNote {
  /** The note asked for, Hz. */
  hz: number;
  /** Seconds into the film. */
  at: number;
  x: Float32Array;
  /** Which bark it is made of (own recordings). */
  bark: number;
}

/** Every note of the song, ready to be placed. */
export function sing(t: Timing, who: Singer): SungNote[] {
  const semis = t.notes.map((n) => n.semi);
  const centre = who.kind === 'barks' ? who.centre : undefined;
  const base =
    who.kind === 'computer'
      ? (who.animal === 'cat' ? 523.25 : 261.63) * (who.scale ?? 1)
      : centre
        ? recordedBase(semis, who.barks.map((b) => b.hz), centre)
        : tuneBase(semis, who.barks.map((b) => b.hz));
  let last = -1;
  return t.notes.map((n, i) => {
    const hz = noteHz(base, n.semi);
    const dur = seconds(n.frames) * (n.frames <= 4 ? 0.95 : 0.9);
    const at = seconds(n.start);
    if (who.kind === 'computer') return { hz, at, bark: 0, x: voice(who.animal, hz, dur, 100 + i, n.frames >= 13) };
    // the bark that has to move the least, but not the same one twice running when another is nearly as good
    const far = (b: number): number => {
      const own = who.barks[b].hz;
      // (out of reach counts far more than saying the same one twice)
      if (centre) return bend(own, hz) + (bend(own, hz) > 1 ? 10 : 0) + (b === last ? 0.25 : 0);
      return (own ? Math.abs(cents(own, hz)) : 2000) + (b === last ? 150 : 0);
    };
    const bark = who.barks.map((_, b) => b).sort((a, b) => far(a) - far(b))[0];
    last = bark;
    if (!centre) return { hz, at, bark, x: retune(who.barks[bark].x, hz, dur) };
    const one = retune(who.barks[bark].x, hz, dur, 0.85, who.barks[bark].hz);
    // a bark is short: on a long note the animal gives it twice
    const want = Math.round(dur * SR), again = Math.max(Math.round(want * 0.5), one.length + Math.round(0.06 * SR));
    if (one.length >= want * 0.55 || again + one.length * 0.6 > want) return { hz, at, bark, x: one };
    const x = new Float32Array(Math.min(want, again + one.length));
    x.set(one);
    x.set(one.subarray(0, x.length - again), again);
    return { hz, at, bark, x: softEnds(x, 0, 12) };
  });
}

/** Whether the voice is to be heard during picture f (of a 12 a second film). */
export function sounding(notes: readonly SungNote[], f: number): boolean {
  return notes.some((n) => {
    const from = Math.max(0, Math.round((seconds(f) - n.at) * SR)), to = Math.min(n.x.length, Math.round((seconds(f + 1) - n.at) * SR));
    for (let i = from; i < to; i++) if (Math.abs(n.x[i]) > 0.04) return true;
    return false;
  });
}

export interface Noise {
  at: number;
  gain: number;
  x: Float32Array;
}

/** The noises of the hands and the paper, at their pictures. */
export function noises(t: Timing): Noise[] {
  const list: Noise[] = [];
  const add = (frame: number, gain: number, x: Float32Array): void => void list.push({ at: seconds(frame), gain, x });
  t.snips.forEach((f, i) => add(f, 0.4, snip(3 + i)));
  add(t.pinIn, 0.45, clack(41));
  t.notes.forEach((n, i) => {
    if (n.start + n.frames < t.snap && n.frames < 13) add(n.start + n.frames - (n.frames <= 4 ? 1 : 2), 0.12, clack(20 + i));
  });
  if (Number.isFinite(t.snap)) {
    add(t.snap, 0.55, pop());
    add(t.jawLands, 0.8, slap());
    add(t.pinLands, 0.35, pinDrop());
  }
  return list;
}

/** The finished track of the film, and what was measured on it. */
export function soundTrack(t: Timing, who: Singer): { track: Stereo; voice: Float32Array; notes: SungNote[] } {
  const notes = sing(t, who);
  const track = silence(seconds(t.end));
  for (const n of notes) {
    // the song stops when the pin gives
    const stop = Math.max(0, Math.round((seconds(Math.min(t.snap, t.end)) - n.at) * SR));
    let x = n.x;
    if (stop < x.length) {
      x = x.slice(0, stop);
      for (let i = 0; i < 480 && i < x.length; i++) x[x.length - 1 - i] *= i / 480;
    }
    place(track, x, n.at, 0, 0.7);
  }
  const voiceStem = track[0].slice();
  for (const e of noises(t)) place(track, e.x, e.at, 0, e.gain * 0.7);
  return { track: master(track), voice: voiceStem, notes };
}

export interface SoundReport {
  notes: { want: number; got: number; cents: number; clear: number }[];
  /** Highest sample of the finished track, dB below full scale. */
  peakDb: number;
  /** Samples at full scale. */
  clipped: number;
  /** Largest jump between two neighbouring samples where a note starts or ends (a click would be near the peak). */
  edgeStep: number;
}

/** Pitch of every note as it sits in the voice track, and loudness, clipping and clicks. */
export function measure(t: Timing, made: { track: Stereo; voice: Float32Array; notes: SungNote[] }): SoundReport {
  const notes = made.notes.map((n, i) => {
    const long = Math.min(n.x.length, Math.round(seconds(Math.min(t.notes[i].frames, t.snap - t.notes[i].start)) * SR));
    const from = Math.round(n.at * SR), to = Math.min(made.voice.length, from + long);
    const p = medianPitch(contour(made.voice.subarray(from, Math.max(from, to))));
    return { want: n.hz, got: p.hz, cents: p.hz ? cents(p.hz, n.hz) : NaN, clear: p.clear };
  });
  let peak = 0, clipped = 0, edgeStep = 0;
  const [L, R] = made.track;
  for (let i = 0; i < L.length; i++) {
    const v = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    peak = Math.max(peak, v);
    if (v >= 0.999) clipped++;
  }
  for (const n of made.notes) {
    for (const edge of [Math.round(n.at * SR), Math.round(n.at * SR) + n.x.length]) {
      for (let i = Math.max(1, edge - 4); i < Math.min(made.voice.length, edge + 4); i++) edgeStep = Math.max(edgeStep, Math.abs(made.voice[i] - made.voice[i - 1]));
    }
  }
  return { notes, peakDb: 20 * Math.log10(peak || 1e-9), clipped, edgeStep };
}
