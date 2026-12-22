/** EXPERIMENT (sound of paper): sounds with a time and a place, mixed to stereo. Pure. */
import { clamp, SR } from './dsp';
import { synth, type SoundKind, type SoundParams } from './synth';

export interface SoundEvent {
  /** Seconds from the start. */
  t: number;
  kind: SoundKind;
  /** -1 left .. 1 right: where on the card it happens. */
  pan: number;
  gain?: number;
  p: SoundParams;
}

/** Equal power. */
export const panGains = (pan: number): [number, number] => {
  const a = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

/** The mix never passes this (about -2.5 dBFS: room for what a lossy codec adds). */
export const CEILING = 0.75;

export function mix(events: readonly SoundEvent[], seconds: number): [Float32Array, Float32Array] {
  const n = Math.ceil(seconds * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  for (const e of events) {
    const x = synth(e.kind, e.p), [l, r] = panGains(e.pan), g = e.gain ?? 1;
    const at = Math.max(0, Math.round(e.t * SR));
    for (let i = 0; i < x.length && at + i < n; i++) (L[at + i] += x[i] * l * g), (R[at + i] += x[i] * r * g);
  }
  limit(L, R);
  return [L, R];
}

/** A look-ahead limiter: the gain is already down when a loud moment arrives, and comes back over 80 ms. */
export function limit(L: Float32Array, R: Float32Array): void {
  const n = L.length, need = new Float32Array(n);
  for (let i = 0; i < n; i++) need[i] = Math.min(1, CEILING / (Math.max(Math.abs(L[i]), Math.abs(R[i])) || 1e-9));
  const ahead = Math.round(0.004 * SR), back = Math.exp(-1 / (0.08 * SR));
  // (going backwards, ramp down towards each loud moment; going forwards, let go slowly)
  for (let i = n - 2; i >= 0; i--) need[i] = Math.min(need[i], need[i + 1] + 1 / ahead);
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = Math.min(need[i], 1 - (1 - g) * back);
    L[i] *= g;
    R[i] *= g;
  }
}
