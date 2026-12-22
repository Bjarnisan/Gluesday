/** Sounds with a time and a place, mixed to stereo and brought to one loudness. Pure. */
import { clamp, fade, SR } from './dsp';
import { integrated } from './loudness';
import { inTurn, type Blades } from './scissors';
import { snipLead, synth, type SoundKind, type SoundParams } from './synth';

export interface SoundEvent {
  /** Seconds from the start: where it begins; a snip, where the blades meet. */
  t: number;
  kind: SoundKind;
  /** -1 left .. 1 right: where on the card it happens. */
  pan: number;
  gain?: number;
  p: SoundParams;
}

export type Stereo = [Float32Array, Float32Array];

/** Equal power. */
export const panGains = (pan: number): [number, number] => {
  const a = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

/** The mix never passes this (about -3.7 dBFS: AAC puts up to 2 dB back on a sharp click). */
export const CEILING = 0.65;
/** Gated integrated loudness of every film: a film of making and a music box sound equally loud. */
export const FILM_LUFS = -20;

export function silence(seconds: number): Stereo {
  const n = Math.ceil(seconds * SR);
  return [new Float32Array(n), new Float32Array(n)];
}

/** Adds a mono sound at `t` seconds. */
export function place([L, R]: Stereo, x: Float32Array, t: number, pan = 0, gain = 1): void {
  const [l, r] = panGains(pan), at = Math.max(0, Math.round(t * SR));
  for (let i = 0; i < x.length && at + i < L.length; i++) (L[at + i] += x[i] * l * gain), (R[at + i] += x[i] * r * gain);
}

/** The finished track: at the films' loudness, under the ceiling, faded out where the film ends. */
export function master(track: Stereo): Stereo {
  const [L, R] = track;
  // (twice: what the limiter takes off the loud moments is put back on the whole)
  for (let pass = 0; pass < 3; pass++) {
    const now = integrated(L, R);
    if (!Number.isFinite(now)) break;
    const g = 10 ** (clamp(FILM_LUFS - now, -24, 18) / 20);
    for (let i = 0; i < L.length; i++) (L[i] *= g), (R[i] *= g);
    limit(L, R);
  }
  fade(L, 2, 20);
  fade(R, 2, 20);
  return track;
}

export function mix(events: readonly SoundEvent[], seconds: number, blades?: Blades): Stereo {
  const track = silence(seconds);
  const next = inTurn(events[0]?.p.seed ?? 0);
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const snip = e.kind === 'snip';
    const p = snip && blades ? { ...e.p, blade: next(snipLead(e.p) >= 0.2 ? blades.long : blades.short) } : e.p;
    place(track, synth(e.kind, p), snip ? e.t - snipLead(p) : e.t, e.pan, e.gain ?? 1);
  }
  return master(track);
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
