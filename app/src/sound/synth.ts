/**
 * Every sound of the card, made from noise, filters, ringing modes and grains. No recordings.
 * Pure and deterministic: the same seed gives the same samples. Skill is the card's ladder (0 Daycare .. 1 God-like).
 */
import { add, buffer, burst, clamp, fade, filter, lerp, mode, noise, peakOf, rand, shape, SR, type Rand } from './dsp';
import { momentaryMax } from './loudness';

export type SoundKind = 'snip' | 'tear' | 'peel' | 'squeeze' | 'press' | 'glitter' | 'button' | 'tapePull' | 'tapeRip' | 'pencil' | 'crayon' | 'felt' | 'paper';

export interface SoundParams {
  seed: number;
  skill?: number;
  /** Seconds the action takes. */
  dur?: number;
  /** Length of the cut or tear, mm. */
  mm?: number;
  /** Paper thickness, mm (printer paper .1, card .3). */
  thick?: number;
  /** Snips: the blades close to the tip at the end (a clack). */
  close?: boolean;
  /** Press: there is glue under the piece. */
  wet?: boolean;
  /** Snips: which of the three scissors (SNIP_VOICES). */
  voice?: SnipVoice;
}

/** Loudest 400 ms of each sound on its own (LUFS), and the peak no sound goes over (about -2 dBFS). */
const LEVEL: Record<SoundKind, number> = {
  snip: -22, tear: -21, peel: -29, squeeze: -27, press: -24, glitter: -28, button: -22, tapePull: -23, tapeRip: -21,
  pencil: -28, crayon: -26, felt: -31, paper: -25,
};
export const PEAK = 0.8;

const thickness = (p: SoundParams): number => clamp(((p.thick ?? 0.1) - 0.08) / 0.3);

/** A slowly wandering gain, `hz` new values a second: nothing a hand does is even. */
function wander(r: Rand, seconds: number, hz: number, lo: number, hi: number): (t: number) => number {
  const v = Array.from({ length: Math.ceil(seconds * hz) + 2 }, () => lerp(lo, hi, r()));
  return (t) => {
    const x = Math.max(0, t * hz), i = Math.min(v.length - 2, Math.floor(x));
    return lerp(v[i], v[i + 1], x - i);
  };
}

/** Noise in grains of about a millisecond with very unequal strength: fibres give way one after another. */
function grains(seconds: number, r: Rand, meanMs: number, unequal: number): Float32Array {
  const out = buffer(seconds);
  let i = 0;
  while (i < out.length) {
    const len = Math.max(8, Math.round((meanMs / 1000) * SR * (0.4 + 1.2 * r())));
    const a = Math.pow(r(), unequal);
    for (let j = 0; j < len && i < out.length; j++, i++) out[i] = (r() * 2 - 1) * a * (1 - (0.6 * j) / len);
  }
  return out;
}

/** One blade closing on metal: inharmonic, over in a few milliseconds. */
function clack(out: Float32Array, at: number, amp: number, r: Rand): void {
  for (const [hz, d, a] of [[3150, 0.007, 1], [4870, 0.005, 0.7], [7230, 0.0035, 0.5], [2140, 0.004, 0.4]]) mode(out, at, hz * (0.97 + 0.06 * r()), d, amp * a);
  burst(out, at, 0.0012, amp * 1.2, r);
}

function crispSnip(p: SoundParams, r: Rand): Float32Array {
  const s = clamp(p.skill ?? 0.5), blunt = 1 - clamp(s / 0.75), th = thickness(p);
  const dur = clamp(p.dur ?? (p.mm ?? 12) / lerp(60, 140, s), 0.06, 0.9);
  const close = p.close ?? s < 0.7;
  const out = buffer(dur + 0.05);
  // a clumsy hand bites, stops, bites again
  const bites = blunt > 0.6 ? (r() < 0.5 ? 3 : 2) : blunt > 0.3 && r() < 0.35 ? 2 : 1;
  const gap = bites > 1 ? 0.028 + 0.03 * blunt : 0;
  const each = (dur - gap * (bites - 1)) / bites;
  const smooth = clamp((s - 0.5) / 0.25);
  const fc = 5400 - 2300 * th - 900 * blunt;
  for (let b = 0; b < bites; b++) {
    const g = grains(each, r, lerp(1.6, 0.5, smooth) + th, lerp(2.4, 1.5, smooth) + th);
    const bright = filter(filter(g, 'bp', fc, 0.8), 'hp', 1400 - 600 * th);
    const hiss = filter(filter(noise(each, r), 'hp', 3800), 'lp', 10500);
    const body = filter(g, 'bp', 1100 - 300 * th, 1.4);
    add(bright, hiss, 0, lerp(0.06, 0.22, smooth));
    add(bright, body, 0, 0.25 + 1.1 * th);
    const hand = wander(r, each, 30, 1 - 0.6 * blunt - 0.15, 1);
    // swells as the cut nears the pivot's end of the blade, then stops short
    shape(bright, (t) => Math.min(1, t / 0.012) * (0.55 + 0.45 * (t / each)) * clamp((each - t) / lerp(0.012, 0.05, smooth)) * hand(t));
    add(out, bright, b * (each + gap), 0.9 + 0.4 * th);
  }
  // blunt blades fold the paper before they cut it: a short dry squeak
  if (blunt > 0.5 && r() < 0.6) {
    const q = buffer(0.07);
    mode(q, 0, 1900 + 500 * r(), 0.03, 0.12, 0.25);
    add(out, q, each * 0.3 * r());
  }
  if (close) clack(out, dur, 0.24 - 0.1 * smooth, r);
  return out;
}

/**
 * Three scissors to choose from. A: a short dry crunch and a light click. B: two steel blades sliding past each other
 * (a rising metallic "shhk"), a firm double click where they meet. C: blunt children's scissors, mostly paper fibres.
 */
export type SnipVoice = 'A' | 'B' | 'C';
export const SNIP_VOICES: Record<SnipVoice, string> = { A: 'short crunch', B: 'steel blades sliding', C: 'soft, mostly paper' };
/** Used in the films until the owner has chosen another. */
export const SNIP_VOICE: SnipVoice = 'B';

function slidingSnip(p: SoundParams, r: Rand): Float32Array {
  const s = clamp(p.skill ?? 0.5), th = thickness(p), dur = clamp(p.dur ?? (p.mm ?? 12) / lerp(60, 140, s), 0.09, 0.9);
  const out = buffer(dur + 0.07);
  const g = grains(dur, r, 0.35 + th, 1.3);
  // where the blades cross moves out towards the tips: the sound climbs
  const rise = (t: number): number => 2600 + 3800 * (t / dur) - 700 * th;
  const slide = add(filter(g, 'bp', rise, 2.2), filter(g, 'hp', 4200), 0, 0.3);
  // the steel rings while it is rubbed
  for (const [hz, a] of [[3420, 0.9], [5230, 0.7], [7810, 0.4]]) add(slide, filter(g, 'bp', hz * (0.98 + 0.04 * r()), 28), 0, a);
  shape(slide, (t) => Math.min(1, t / 0.006) * (0.35 + 0.65 * (t / dur)) * clamp((dur - t) / 0.008));
  add(out, slide);
  add(out, shape(filter(filter(g, 'bp', 1100, 1.2), 'lp', 3000), (t) => clamp((dur - t) / 0.01)), 0, 0.3 + th);
  clack(out, dur, 0.42, r);
  clack(out, dur + 0.011, 0.2, r);
  return out;
}

function softSnip(p: SoundParams, r: Rand): Float32Array {
  const th = thickness(p), dur = clamp(p.dur ?? (p.mm ?? 12) / 80, 0.08, 0.9);
  const out = buffer(dur + 0.04);
  add(out, filter(cracks(dur, 1100, th + 0.2, r, 1), 'lp', 3600));
  // the plastic rivet and handles: a dull knock
  mode(out, dur, 620, 0.009, 0.25);
  add(out, shape(filter(noise(0.02, r), 'lp', 1500), (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.004)), dur, 0.5);
  return out;
}

function snip(p: SoundParams, r: Rand): Float32Array {
  const v = p.voice ?? SNIP_VOICE;
  return v === 'A' ? crispSnip(p, r) : v === 'B' ? slidingSnip(p, r) : softSnip(p, r);
}

/** Fibres breaking: many tiny cracks, faster when the tear is faster, in stick and slip. */
function cracks(dur: number, rate: number, th: number, r: Rand, soft: number, jerk = 1.25): Float32Array {
  const raw = buffer(dur + 0.03);
  const speed = wander(r, dur, 14, 1.5 - jerk, 0.25 + jerk);
  let t = 0;
  while (t < dur) {
    const v = speed(t);
    // (heavy tail: most fibres are small, a few snap loudly)
    const a = Math.min(4, Math.pow(1 - r(), -0.55)) * 0.22;
    burst(raw, t, (0.00012 + 0.0007 * r() * r()) * (1 + th), a * soft, r);
    t += -Math.log(1 - r()) / Math.max(60, rate * v);
  }
  const rustle = shape(filter(noise(dur, r), 'bp', 2600, 0.6), (u) => 0.12 * speed(u));
  add(raw, rustle);
  const out = filter(filter(raw, 'hp', 800 - 350 * th), 'lp', 10500 - 2500 * th);
  add(out, filter(raw, 'bp', 1300 - 400 * th, 2), 0, 0.5 + th);
  return shape(out, (u) => Math.min(1, u / 0.02) * clamp((dur + 0.02 - u) / 0.04));
}

function tear(p: SoundParams, r: Rand): Float32Array {
  const s = clamp(p.skill ?? 0.5), dur = clamp(p.dur ?? (p.mm ?? 40) / 60, 0.08, 2.5);
  const mmps = (p.mm ?? dur * 60) / dur;
  const out = cracks(dur, clamp(mmps * 28, 500, 3200), thickness(p), r, 1, lerp(1.35, 0.7, s));
  // a child yanks: louder jerks
  if (s < 0.25) for (let i = 0; i < 3; i++) add(out, cracks(0.03, 2500, thickness(p), r, 1.6), dur * r() * 0.8);
  return out;
}

/** Minnaert's bubble: a short sine whose pitch rises. */
const bubble = (out: Float32Array, at: number, amp: number, r: Rand): void => mode(out, at, 350 + 1100 * r() * r(), 0.004 + 0.008 * r(), amp, 0.5);

function squeeze(p: SoundParams, r: Rand): Float32Array {
  const dur = clamp(p.dur ?? 0.7, 0.15, 3), s = clamp(p.skill ?? 0.5);
  const out = buffer(dur + 0.08);
  const press = wander(r, dur, 7, 0.45, 1);
  const air = filter(noise(dur, r), 'bp', (t) => 420 + 500 * press(t), 2.2);
  add(air, filter(noise(dur, r), 'lp', 2200), 0, 0.12);
  // a child's squeeze splutters
  const splutter = 1 - clamp(s / 0.6);
  shape(air, (t) => press(t) * Math.sin(Math.PI * clamp(t / dur)) ** 0.5 * (1 - splutter * 0.8 * (Math.sin(2 * Math.PI * 27 * t + 3 * press(t)) > 0 ? 1 : 0)));
  add(out, air);
  for (let t = 0.04; t < dur; t += -Math.log(1 - r()) / (9 + 14 * splutter)) bubble(out, t, 0.1 + 0.35 * r() * r(), r);
  return filter(out, 'lp', 4200);
}

function press(p: SoundParams, r: Rand): Float32Array {
  const out = buffer(p.wet ? 0.32 : 0.14);
  add(out, shape(filter(noise(0.1, r), 'lp', 650), (t) => Math.min(1, t / 0.004) * Math.exp(-t / 0.022)), 0, 2.2);
  add(out, shape(filter(noise(0.1, r), 'bp', 2600, 0.8), (t) => Math.min(1, t / 0.006) * Math.exp(-t / 0.018)), 0, 0.5);
  mode(out, 0, 135 + 30 * r(), 0.022, 0.7);
  if (p.wet) {
    // the squelch: glue pushed out from under, then the tacky let-go as the finger lifts
    for (let i = 0; i < 18; i++) bubble(out, 0.008 + 0.1 * r() * r(), 0.12 + 0.25 * r(), r);
    add(out, shape(filter(noise(0.14, r), 'bp', (t) => 700 + 6000 * t, 1.5), (t) => Math.sin(Math.PI * clamp(t / 0.14)) * 0.5), 0.02);
    for (let i = 0; i < 6; i++) burst(out, 0.2 + 0.06 * r(), 0.0004 + 0.0004 * r(), 0.2 + 0.3 * r(), r);
  }
  return out;
}

function glitter(p: SoundParams, r: Rand): Float32Array {
  const dur = clamp(p.dur ?? 0.9, 0.1, 3);
  const out = buffer(dur + 0.25);
  const pour = wander(r, dur, 5, 0.35, 1);
  for (let t = 0; t < dur + 0.18; ) {
    const k = t < dur ? Math.sin(Math.PI * clamp((t + 0.04) / (dur + 0.08))) ** 0.5 : 0.25 * Math.exp(-(t - dur) / 0.06);
    const a = (0.08 + 0.5 * r() ** 3) * k;
    mode(out, t, 5200 + 6500 * r(), 0.0007 + 0.0012 * r(), a);
    if (r() < 0.18) burst(out, t, 0.0006, a, r);
    // (a flake now and then lands flat on the paper: a lower tick)
    if (r() < 0.06) mode(out, t, 2300 + 900 * r(), 0.0025, a * 0.7);
    t += -Math.log(1 - r()) / (380 * pour(t) + 30);
  }
  add(out, shape(filter(noise(dur, r), 'hp', 6500), (t) => 0.02 * pour(t) * Math.sin(Math.PI * clamp(t / dur))));
  return filter(out, 'hp', 1800);
}

function button(p: SoundParams, r: Rand): Float32Array {
  const s = clamp(p.skill ?? 0.5);
  const out = buffer(0.55);
  const tick = (at: number, amp: number): void => {
    for (const [hz, d, a] of [[1870, 0.013, 1], [3380, 0.008, 0.65], [5610, 0.004, 0.35]]) mode(out, at, hz * (0.985 + 0.03 * r()), d, amp * a);
    burst(out, at, 0.0006, amp * 0.9, r);
    mode(out, at, 190, 0.012, amp * 0.45);
  };
  tick(0, 1);
  // it rocks on its rim and settles, faster and fainter; put down carefully it hardly rocks
  let t = 0, gap = lerp(0.085, 0.05, s), a = lerp(0.6, 0.3, s);
  for (let i = 0; i < 12 && gap > 0.008; i++) {
    t += gap * (0.9 + 0.2 * r());
    tick(t, a);
    gap *= 0.8;
    a *= 0.76;
  }
  return out;
}

function tapePull(p: SoundParams, r: Rand): Float32Array {
  const dur = clamp(p.dur ?? 0.4, 0.08, 2), s = clamp(p.skill ?? 0.5);
  const out = buffer(dur + 0.02);
  const speed = wander(r, dur, lerp(16, 5, s), lerp(0.25, 0.75, s), 1.2);
  // stick and slip: the glue lets go hundreds of times a second, and that rate is the screech's pitch
  for (let t = 0; t < dur; ) {
    const v = speed(t) * Math.min(1, 0.4 + (t / dur) * 2);
    burst(out, t, 0.00025, 0.5 + 0.5 * r(), r);
    t += (1 / (180 + 620 * v)) * (0.85 + 0.3 * r());
  }
  const a = filter(out, 'bp', (t) => 1900 + 900 * speed(t), 5), b = filter(out, 'bp', (t) => 3600 + 1500 * speed(t), 4);
  const mix = add(add(filter(out, 'hp', 900), a, 0, 1.6), b, 0, 1.2);
  return shape(filter(mix, 'lp', 9500), (t) => Math.min(1, t / 0.03) * clamp((dur - t) / 0.02) * (0.4 + 0.6 * Math.min(1, speed(t))));
}

function tapeRip(p: SoundParams, r: Rand): Float32Array {
  const out = buffer(0.14);
  add(out, cracks(0.055, 2600, 0.4, r, 1.2));
  // the cutter's teeth
  for (let i = 0; i < 7; i++) mode(out, i * 0.005 + 0.001 * r(), 2900 + 2400 * r(), 0.0016, 0.35, 0);
  burst(out, 0.052, 0.002, 1.3, r);
  mode(out, 0.053, 420, 0.014, 0.4);
  return out;
}

/** Pencil, crayon, felt-tip: friction, as loud and as fine-grained as the point moves fast, stroke after stroke. */
function scratch(kind: 'pencil' | 'crayon' | 'felt', p: SoundParams, r: Rand): Float32Array {
  const dur = clamp(p.dur ?? 0.8, 0.1, 4), s = clamp(p.skill ?? 0.5);
  const out = buffer(dur);
  const strokeS = lerp(0.3, 0.17, s);
  const v = buffer(dur);
  for (let at = 0; at < dur - 0.04; ) {
    const len = Math.min(dur - at, strokeS * (0.6 + 0.9 * r())), top = 0.55 + 0.45 * r();
    const tremor = wander(r, len, 18, lerp(0.35, 0.95, s), 1);
    for (let i = 0; i < len * SR; i++) v[Math.round(at * SR) + i] = top * Math.sin(Math.PI * (i / (len * SR))) ** 0.7 * tremor(i / SR);
    // lifted, or turned round
    at += len + lerp(0.09, 0.02, s) * r();
  }
  // the point drops from tooth to tooth of the paper
  let tooth = 0, next = 0, amp = 0;
  for (let i = 0; i < out.length; i++) {
    tooth += (v[i] * (kind === 'crayon' ? 150 : 420)) / SR;
    if (tooth >= next) (next = tooth + 0.5 + r()), (amp = r() ** (kind === 'crayon' ? 2 : 1));
    out[i] = (r() * 2 - 1) * (0.35 + amp) * Math.pow(v[i], 1.3);
  }
  if (kind === 'pencil') return add(filter(filter(filter(out, 'bp', 3200, 0.9), 'hp', 1200), 'lp', 7500), filter(out, 'bp', 5200, 2), 0, 0.3);
  if (kind === 'crayon') return add(filter(filter(out, 'bp', 1350, 0.8), 'lp', 4500), filter(out, 'bp', 450, 1.2), 0, 0.9);
  return filter(filter(out, 'lp', 3200), 'hp', 700);
}

function paper(p: SoundParams, r: Rand): Float32Array {
  const slide = p.dur ?? 0.2, th = thickness(p);
  const out = buffer(0.07 + slide);
  add(out, shape(filter(noise(0.09, r), 'lp', 2600 - 1200 * th), (t) => Math.min(1, t / 0.003) * Math.exp(-t / (0.012 + 0.012 * th))), 0, 1.4);
  mode(out, 0, 110 + 40 * th, 0.02, 0.35 + 0.4 * th);
  const rub = wander(r, slide, 40, 0.4, 1);
  add(out, shape(filter(filter(noise(slide, r), 'bp', 3100 - 900 * th, 0.6), 'lp', 7500), (t) => Math.sin(Math.PI * clamp(t / slide)) ** 1.3 * rub(t)), 0.035, 0.32);
  return out;
}

const MAKE: Record<SoundKind, (p: SoundParams, r: Rand) => Float32Array> = {
  snip, tear, squeeze, press, glitter, button, tapePull, tapeRip, paper,
  peel: (p, r) => shape(cracks(clamp(p.dur ?? 0.35, 0.08, 2), 260, 0, r, 0.6), () => 1),
  pencil: (p, r) => scratch('pencil', p, r),
  crayon: (p, r) => scratch('crayon', p, r),
  felt: (p, r) => scratch('felt', p, r),
};

/** One sound, mono, levelled: its loudest moment at the kind's loudness, or lower where its peak would pass PEAK. */
export function synth(kind: SoundKind, p: SoundParams): Float32Array {
  const x = fade(filter(MAKE[kind](p, rand(p.seed * 2654435761 + 17)), 'hp', 70), 1.5, 12);
  const g = Math.min(10 ** ((LEVEL[kind] - momentaryMax(x)) / 20), PEAK / (peakOf(x) || 1));
  for (let i = 0; i < x.length; i++) x[i] *= g;
  return x;
}
