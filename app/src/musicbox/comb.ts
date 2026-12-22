/**
 * EXPERIMENT (music box card). The sound: a steel tooth as a clamped-free beam (modal synthesis), paper noise and
 * ratchet clicks, mixed with Web Audio. No sound files.
 */
import { ROW_HZ, rng, type Material, type Pluck } from './tune';

export const SR = 48000;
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
  const f = ROW_HZ[row], c = COLOUR[material], T = t60(f) * c.ring * (1 - 0.45 * buzz), r = rng(seed * 977 + row);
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
    out[i] += (n - prev) * c.tick * Math.exp(-i / 40);
    prev = n;
  }
  // a torn hole lets the tooth rattle against fibres
  if (buzz > 0) {
    for (let i = 0; i < SR * 0.09 && i < out.length; i++) {
      const gate = Math.max(0, Math.sin((2 * Math.PI * f * i) / SR)) ** 6;
      out[i] += (r() * 2 - 1) * gate * buzz * 0.22 * (1 - i / (SR * 0.09));
    }
  }
  return out;
}

export interface Comb {
  pluck(p: Pick<Pluck, 'row' | 'vel' | 'material' | 'buzz'>, when: number): void;
  click(when: number, gain: number): void;
  /** Paper dragging over the guide, 0 = still, 1 = normal cranking. */
  rustle: GainNode;
}

/** The instrument on any audio context (live or offline). */
export function comb(ctx: BaseAudioContext): Comb {
  const master = ctx.createGain();
  master.gain.value = 0.26;
  master.connect(ctx.destination);
  // a card is a poor sounding board: little below 300 Hz, a couple of broad bumps
  const filter = (type: BiquadFilterType, hz: number, q: number, db = 0): BiquadFilterNode => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = hz;
    n.Q.value = q;
    n.gain.value = db;
    return n;
  };
  const body = filter('highpass', 280, 0.7), b1 = filter('peaking', 950, 1.8, 4), b2 = filter('peaking', 2500, 2.5, 3);
  body.connect(b1).connect(b2).connect(master);

  const buffer = (data: Float32Array): AudioBuffer => {
    const b = ctx.createBuffer(1, data.length, SR);
    b.getChannelData(0).set(data);
    return b;
  };
  const cache = new Map<string, AudioBuffer>();
  const ringing: (GainNode | undefined)[] = [];

  const noise = rng(31);
  const hiss = new Float32Array(SR * 2);
  let low = 0;
  for (let i = 0; i < hiss.length; i++) {
    low += 0.45 * (noise() * 2 - 1 - low);
    // grain of the paper: slow random swelling
    hiss[i] = low * (0.7 + 0.3 * Math.sin(i / 310) * Math.sin(i / 97));
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer(hiss);
  src.loop = true;
  const rustle = ctx.createGain();
  rustle.gain.value = 0;
  const bp = filter('bandpass', 3600, 0.6), level = ctx.createGain();
  level.gain.value = 0.05;
  src.connect(bp).connect(rustle).connect(level).connect(master);
  src.start();

  const tick = new Float32Array(600);
  for (let i = 0; i < tick.length; i++) tick[i] = ((noise() * 2 - 1) * 0.6 + Math.sin((2 * Math.PI * 1800 * i) / SR)) * Math.exp(-i / 70);
  const tickBuffer = buffer(tick);

  return {
    rustle,
    pluck(p, when) {
      const buzz = Math.round(p.buzz * 4) / 4;
      const key = `${p.row}:${p.material}:${buzz}`;
      let b = cache.get(key);
      if (!b) cache.set(key, (b = buffer(toothSamples(p.row, p.material, buzz))));
      // the same tooth again: the lifter touches it first and stops the old ring
      const old = ringing[p.row];
      old?.gain.setTargetAtTime(0, Math.max(0, when - 0.006), 0.004);
      const s = ctx.createBufferSource();
      s.buffer = b;
      const g = ctx.createGain();
      g.gain.value = p.vel;
      s.connect(g).connect(body);
      s.start(when);
      ringing[p.row] = g;
    },
    click(when, gain) {
      const s = ctx.createBufferSource();
      s.buffer = tickBuffer;
      const g = ctx.createGain();
      g.gain.value = gain;
      s.connect(g).connect(master);
      s.start(when);
    },
  };
}

/** 16 bit mono WAV. */
export function wav(data: Float32Array, rate = SR): Uint8Array {
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at: number, s: string): void => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  out.setUint32(4, 36 + data.length * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, data.length * 2, true);
  data.forEach((v, i) => out.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true));
  return new Uint8Array(out.buffer);
}
