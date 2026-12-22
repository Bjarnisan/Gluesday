/**
 * EXPERIMENT (sound of paper): each sound drawn (waveform and spectrogram) and measured, for those who cannot listen. Rendered
 * through an OfflineAudioContext, the same way the page plays it.
 */
import { SR } from './dsp';
import { integrated, momentaryMax } from './loudness';
import { panGains, type SoundEvent } from './mix';
import { LEVELS, SOUNDS } from './catalogue';
import { synth } from './synth';
import { tune } from './tune';

async function offline(e: Omit<SoundEvent, 't'>): Promise<Float32Array> {
  const x = synth(e.kind, e.p);
  const ctx = new OfflineAudioContext(2, x.length, SR);
  const buf = ctx.createBuffer(2, x.length, SR);
  panGains(e.pan).forEach((g, ch) => buf.copyToChannel(x.map((v) => v * g) as Float32Array<ArrayBuffer>, ch));
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  const l = out.getChannelData(0), r = out.getChannelData(1);
  return l.map((v, i) => (v + r[i]) * Math.SQRT1_2);
}

const N = 1024;
function power(x: Float32Array, at: number): Float64Array {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[at + i - N / 2] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2;
        const tr = re[q] * c - im[q] * s, ti = re[q] * s + im[q] * c;
        (re[q] = re[p] - tr), (im[q] = im[p] - ti), (re[p] += tr), (im[p] += ti);
      }
  }
  return Float64Array.from({ length: N / 2 }, (_, i) => re[i] * re[i] + im[i] * im[i]);
}

export interface Measure {
  sound: string;
  level: string;
  ms: number;
  peakDb: number;
  lufs: number;
  centroidHz: number;
  onsetsPerS: number;
  decayMs: number;
  /** First and last sample: 0 = no click. */
  ends: number;
}

function measure(x: Float32Array): Omit<Measure, 'sound' | 'level'> {
  let peak = 0, top = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > peak) (peak = Math.abs(x[i])), (top = i);
  let num = 0, den = 0;
  for (let at = 0; at < x.length; at += N / 2)
    power(x, at).forEach((p, i) => ((num += p * ((i * SR) / N)), (den += p)));
  // envelope in steps of 2 ms: an onset is a step well over the ones before it
  const step = Math.round(SR * 0.002);
  const env: number[] = [];
  for (let at = 0; at < x.length; at += step) env.push(Math.sqrt(x.subarray(at, at + step).reduce((n, v) => n + v * v, 0) / step));
  const floor = Math.max(...env) * 0.06;
  let onsets = 0;
  for (let i = 0; i < env.length; i++) {
    const before = ((env[i - 1] ?? 0) + (env[i - 2] ?? 0) + (env[i - 3] ?? 0)) / 3;
    if (env[i] > floor && env[i] > 1.6 * before) (onsets++, (i += 1));
  }
  // from the loudest sample until 2 ms steps stay 20 dB under the loudest step
  const max = Math.max(...env);
  let last = Math.floor(top / step);
  for (let i = last; i < env.length; i++) if (env[i] > max / 10) last = i;
  return {
    ms: Math.round((x.length / SR) * 1000),
    peakDb: +(20 * Math.log10(peak)).toFixed(1),
    lufs: +momentaryMax(x).toFixed(1),
    centroidHz: Math.round(num / den),
    onsetsPerS: Math.round(onsets / (x.length / SR)),
    decayMs: Math.max(0, Math.round((last * step - top) / (SR / 1000))),
    ends: +Math.max(Math.abs(x[0]), Math.abs(x[x.length - 1])).toFixed(4),
  };
}

const CW = 440, CH = 150, LEFT = 170, TOP = 40;
function cell(g: CanvasRenderingContext2D, x: Float32Array, m: Omit<Measure, 'sound' | 'level'>, cx: number, cy: number): void {
  const w = CW - 10;
  g.fillStyle = '#2a2420';
  g.fillRect(cx, cy, w, 34);
  g.fillStyle = '#f0c27a';
  const peak = 0.8;
  for (let i = 0; i < w; i++) {
    let lo = 0, hi = 0;
    for (let j = Math.floor((i / w) * x.length); j < ((i + 1) / w) * x.length; j++) (lo = Math.min(lo, x[j])), (hi = Math.max(hi, x[j]));
    g.fillRect(cx + i, cy + 17 - (hi / peak) * 17, 1, Math.max(1, ((hi - lo) / peak) * 17));
  }
  const h = 90, img = g.createImageData(w, h);
  for (let i = 0; i < w; i++) {
    const p = power(x, Math.round((i / w) * x.length));
    for (let j = 0; j < h; j++) {
      // 0..16 kHz, low at the bottom
      const bin = Math.round((((h - 1 - j) / h) * 16000 * N) / SR);
      const db = 10 * Math.log10(p[bin] + 1e-9);
      const v = Math.max(0, Math.min(1, (db + 30) / 60));
      const o = (j * w + i) * 4;
      img.data[o] = 255 * Math.min(1, v * 1.8);
      img.data[o + 1] = 255 * Math.max(0, v * 1.6 - 0.55);
      img.data[o + 2] = 255 * (v < 0.4 ? v * 1.1 : Math.max(0.1, 0.9 - v));
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, cx, cy + 36);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  for (const k of [4, 8, 12]) g.fillRect(cx, cy + 36 + h - (k / 16) * h, 6, 1);
  g.fillStyle = '#2a2420';
  g.font = '11px Consolas, monospace';
  g.fillText(`${m.ms} ms  peak ${m.peakDb} dB  ${m.lufs} LUFS  centre ${(m.centroidHz / 1000).toFixed(1)} kHz  ${m.onsetsPerS}/s  -20 dB ${m.decayMs} ms`, cx, cy + CH - 8);
}

/** One sheet with every sound at three skills, its numbers, and the tune as each of the three plays it. */
export async function sheet(): Promise<{ png: string; rows: Measure[]; tunes: { level: string; seconds: number; lufs: number; png?: string }[] }> {
  const c = document.createElement('canvas');
  c.width = LEFT + 3 * CW;
  c.height = TOP + SOUNDS.length * CH + 3 * 120 + 40;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4eee0';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#2a2420';
  g.font = 'bold 15px Segoe UI';
  g.fillText('The sound of paper: waveform (to -2 dBFS) and spectrogram (0-16 kHz, ticks every 4 kHz) of each synthesised sound. Nobody has listened yet.', 12, 18);
  LEVELS.forEach((l, i) => g.fillText(l.name, LEFT + i * CW, TOP - 6));
  const rows: Measure[] = [];
  for (const [r, s] of SOUNDS.entries()) {
    g.fillStyle = '#2a2420';
    g.font = 'bold 14px Segoe UI';
    g.fillText(s.name, 10, TOP + r * CH + 60);
    for (const [i, l] of LEVELS.entries()) {
      const x = await offline({ kind: s.kind, pan: 0, p: s.params(l.skill) });
      const m = measure(x);
      rows.push({ sound: s.name, level: l.name, ...m });
      cell(g, x, m, LEFT + i * CW, TOP + r * CH);
    }
  }
  // the tunes, loudness over time, with the beats of a steady player as lines
  const tunes: { level: string; seconds: number; lufs: number }[] = [];
  const y0 = TOP + SOUNDS.length * CH + 20;
  for (const [i, l] of LEVELS.entries()) {
    const t = tune(l.skill);
    const y = y0 + i * 120, w = 3 * CW - 10, px = w / 13;
    g.fillStyle = '#2a2420';
    g.font = 'bold 14px Segoe UI';
    g.fillText(`tune, ${l.name}`, 10, y + 50);
    g.fillRect(LEFT, y, w, 108);
    const lanes = ['hat', 'drum', 'snare', 'shaker', 'tap', 'bass', 'laugh'] as const;
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let b = 0; b * 0.5 < 13; b++) g.fillRect(LEFT + b * 0.5 * px, y, b % 4 ? 1 : 2, 108);
    g.font = '10px Consolas';
    lanes.forEach((lane, k) => {
      g.fillStyle = '#c9bfae';
      g.fillText(lane, LEFT + w - 40, y + 12 + k * 15);
      g.fillStyle = `hsl(${k * 47},70%,62%)`;
      for (const n of t.notes) if (n.who === lane) g.fillRect(LEFT + n.t * px, y + 4 + k * 15, 4, 11);
    });
    let lufs = 0;
    const ch = [new Float32Array(Math.ceil(t.seconds * SR)), new Float32Array(Math.ceil(t.seconds * SR))] as const;
    for (const e of t.events) {
      const x = synth(e.kind, e.p), at = Math.round(e.t * SR);
      panGains(e.pan).forEach((gain, k) => x.forEach((v, j) => at + j < ch[k].length && (ch[k][at + j] += v * gain * (e.gain ?? 1))));
    }
    lufs = +integrated(...ch).toFixed(1);
    tunes.push({ level: l.name, seconds: +t.seconds.toFixed(1), lufs });
  }
  return { png: c.toDataURL('image/png'), rows, tunes };
}
