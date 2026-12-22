/**
 * The music box's sound: a steel tooth as a clamped-free beam (modal synthesis), the paper dragging through and the
 * crank's ratchet. No sound files. Pure.
 */
import { add, buffer, burst, fade, filter, rand, SR } from '../sound/dsp';
import { master, place, silence, type Stereo } from '../sound/mix';
import { ROW_HZ, rng, type Hole, type Material } from './tune';

/** Clamped-free Euler-Bernoulli beam: f_n / f_1. Tip weights of a real comb shift these a little. */
export const BEAM = [1, 6.267, 17.55];
const COLOUR: Record<Material, { p2: number; p3: number; tick: number; ring: number }> = {
  card: { p2: 0.2, p3: 0.06, tick: 0.1, ring: 1 },
  foil: { p2: 0.42, p3: 0.16, tick: 0.2, ring: 1.1 },
  tissue: { p2: 0.07, p3: 0.01, tick: 0.04, ring: 0.75 },
  kraft: { p2: 0.12, p3: 0.03, tick: 0.16, ring: 0.85 },
};
/** Seconds for the fundamental to fall 60 dB (an estimate: higher, shorter teeth die sooner). */
export const t60 = (hz: number): number => 2.8 * (523.25 / hz) ** 0.7;

export function toothSamples(row: number, material: Material, buzz: number, seed = 1): Float32Array {
  const f = ROW_HZ[row], c = COLOUR[material], T = t60(f) * c.ring * (1 - 0.45 * buzz), r = rng(seed * 977 + row + 1);
  const out = new Float32Array(Math.ceil(SR * Math.min(2.6, T)));
  // [frequency, amplitude, T60]; the fundamental as two planes of vibration a fraction of a hertz apart (slow shimmer)
  const modes = [
    [f, 0.75, T], [f + 0.7, 0.25, T * 0.8],
    [f * BEAM[1], c.p2, T * 0.14], [f * BEAM[2], c.p3, T * 0.045],
  ].filter((m) => m[0] < 18000);
  for (const [hz, amp, decay] of modes) {
    const w = (2 * Math.PI * hz) / SR, k = Math.exp(-6.91 / (decay * SR)), a = 2 * k * Math.cos(w), b = -k * k;
    let y2 = 0, y1 = amp * k * Math.sin(w);
    for (let i = 1; i < out.length; i++) {
      out[i] += y1;
      const y = a * y1 + b * y2;
      y2 = y1;
      y1 = y;
    }
  }
  // the pluck itself: a couple of milliseconds of bright noise as the paper lets go
  let prev = 0;
  for (let i = 0; i < 160; i++) {
    const n = r() * 2 - 1;
    out[i] += (n - prev) * c.tick * Math.exp(-i / 40) * Math.min(1, i / 8);
    prev = n;
  }
  // a torn hole lets the tooth rattle against fibres
  if (buzz > 0) {
    for (let i = 0; i < SR * 0.09 && i < out.length; i++) {
      const gate = Math.max(0, Math.sin((2 * Math.PI * f * i) / SR)) ** 6;
      out[i] += (r() * 2 - 1) * gate * buzz * 0.22 * (1 - i / (SR * 0.09));
    }
  }
  // a card is a poor sounding board: little below 300 Hz
  return fade(filter(out, 'hp', 280), 0.3, 30);
}

export interface Strike {
  /** Seconds. */
  at: number;
  hole: Hole;
}

/** The whole film's sound. `speed` is the strip's, 1 = normal cranking, every 10 ms. */
export function playBox(strikes: readonly Strike[], speed: readonly number[], seconds: number): Stereo {
  const track = silence(seconds);
  // one voice per tooth: the next pluck of a tooth stops its old ring
  const byRow = new Map<number, Strike[]>();
  for (const s of strikes) byRow.set(s.hole.row, [...(byRow.get(s.hole.row) ?? []), s]);
  for (const [row, list] of byRow) {
    list.sort((a, b) => a.at - b.at);
    list.forEach((s, i) => {
      const h = s.hole, buzz = Math.round(Math.max(0, h.ragged - 0.2) * 4) / 4;
      let x = toothSamples(row, h.material, buzz);
      const next = list[i + 1];
      if (next) x = fade(x.slice(0, Math.max(1, Math.round((next.at - s.at) * SR))), 0, 6);
      place(track, x, s.at, (row - 7) / 20, 0.26 * h.vel);
    });
  }
  // paper over the guide, and the ratchet on the crank
  const r = rand(31);
  const hiss = buffer(seconds);
  for (let i = 0; i < hiss.length; i++) hiss[i] = (r() * 2 - 1) * (speed[Math.floor(i / 480)] ?? 0);
  const paper = filter(filter(hiss, 'bp', 3600, 0.6), 'lp', 6500);
  const bed = buffer(seconds);
  add(bed, paper, 0, 0.006);
  let gone = 0;
  speed.forEach((v, i) => {
    gone += v * 0.01;
    // a tooth of the ratchet every 0.15 s of cranking
    if (gone >= 0.15) {
      gone -= 0.15;
      burst(bed, i * 0.01, 0.0012, 0.035, r);
    }
  });
  place(track, bed, 0, 0, 1);
  return master(track);
}
