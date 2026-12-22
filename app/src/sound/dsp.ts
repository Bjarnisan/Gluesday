/** EXPERIMENT (sound of paper): the few signal tools everything here is built from. Pure, deterministic. */
export const SR = 48000;

export type Rand = () => number;
export function rand(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const buffer = (seconds: number): Float32Array => new Float32Array(Math.max(1, Math.ceil(seconds * SR)));

export function noise(seconds: number, r: Rand): Float32Array {
  const out = buffer(seconds);
  for (let i = 0; i < out.length; i++) out[i] = r() * 2 - 1;
  return out;
}

type FilterKind = 'lp' | 'hp' | 'bp';
/** RBJ biquad, one pass over a copy. `f` may move with time (recomputed every 64 samples). */
export function filter(x: Float32Array, kind: FilterKind, f: number | ((t: number) => number), q = 0.707): Float32Array {
  const out = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (typeof f === 'function' && i % 64 === 0)) {
      const hz = clamp(typeof f === 'function' ? f(i / SR) : f, 20, SR * 0.45);
      const w = (2 * Math.PI * hz) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
      if (kind === 'lp') (b0 = (1 - c) / 2), (b1 = 1 - c), (b2 = (1 - c) / 2);
      else if (kind === 'hp') (b0 = (1 + c) / 2), (b1 = -(1 + c)), (b2 = (1 + c) / 2);
      else (b0 = al), (b1 = 0), (b2 = -al);
      (b0 /= a0), (b1 /= a0), (b2 /= a0), (a1 = (-2 * c) / a0), (a2 = (1 - al) / a0);
    }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = y);
    out[i] = y;
  }
  return out;
}

/** Adds `src` into `dst` from `at` seconds, times `gain`. */
export function add(dst: Float32Array, src: Float32Array, at = 0, gain = 1): Float32Array {
  const o = Math.round(at * SR);
  for (let i = 0; i < src.length && i + o < dst.length; i++) if (i + o >= 0) dst[i + o] += src[i] * gain;
  return dst;
}

/** A decaying sine (a struck mode): `decay` = time constant, seconds. */
export function mode(dst: Float32Array, at: number, hz: number, decay: number, amp: number, glide = 0): void {
  const o = Math.round(at * SR), n = Math.min(dst.length - o, Math.ceil(decay * 7 * SR));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * hz * (1 + glide * (t / (decay * 7)))) / SR;
    // (half a millisecond of attack: no step in the signal)
    dst[o + i] += Math.sin(ph) * amp * Math.exp(-t / decay) * Math.min(1, t / 0.0005);
  }
}

/** A tiny burst of noise: a fibre breaking, a tick. */
export function burst(dst: Float32Array, at: number, decay: number, amp: number, r: Rand): void {
  const o = Math.round(at * SR), n = Math.min(dst.length - o, Math.ceil(decay * 6 * SR));
  for (let i = 0; i < n; i++) dst[o + i] += (r() * 2 - 1) * amp * Math.exp(-i / (decay * SR)) * Math.min(1, i / 8);
}

export function shape(x: Float32Array, env: (t: number) => number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] *= env(i / SR);
  return x;
}

/** Ramps at both ends, so no sound starts or stops with a click. */
export function fade(x: Float32Array, inMs = 2, outMs = 8): Float32Array {
  const a = Math.min(x.length, Math.round((inMs / 1000) * SR)), b = Math.min(x.length, Math.round((outMs / 1000) * SR));
  for (let i = 0; i < a; i++) x[i] *= i / a;
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= i / b;
  return x;
}

export const peakOf = (x: Float32Array): number => {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  return p;
};
