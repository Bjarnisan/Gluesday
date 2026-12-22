/**
 * The scissors: one real recording of the blades, cut into snips (app/public/sounds/scissors-*.wav, see SOURCES.md there).
 * The films lay the paper's own sound, made by the computer, on top (synth.ts). Short snips are for small cuts, the slow
 * closings for long ones, and the same snip is never heard twice in a row. Fetched only when a film with sound is made.
 */
import { wavSamples } from '../puppet/clips';
import { resample } from '../puppet/recordings';
import { rand, SR } from './dsp';

export const SCISSORS_CREDIT = {
  title: 'Scissors',
  author: 'Joseph SARDIN',
  source: 'BigSoundBank.com',
  licence: 'CC0 1.0',
  page: 'https://bigsoundbank.com/scissors-s0008.html',
} as const;

/** The stored pieces, and where in each the blades meet (seconds). */
export const SCISSOR_FILES: readonly { file: string; long: boolean; meet: number }[] = [
  ...[0.15, 0.15, 0.132, 0.157, 0.126, 0.194].map((meet, i) => ({ file: `scissors-short-${i + 1}.wav`, long: false, meet })),
  ...[1.027, 0.972, 1.027].map((meet, i) => ({ file: `scissors-long-${i + 1}.wav`, long: true, meet })),
];

export interface Blade {
  /** Samples at the films' rate. */
  x: Float32Array;
  /** The sample at which the blades meet. */
  click: number;
}
export interface Blades {
  short: Blade[];
  long: Blade[];
}

/** Nothing when a piece cannot be read: a film is never lost over it, the paper alone is heard then. */
export async function loadBlades(get: (url: string) => Promise<Response> = (u) => fetch(u)): Promise<Blades | undefined> {
  try {
    const all = await Promise.all(
      SCISSOR_FILES.map(async (f) => {
        const res = await get(`/sounds/${f.file}`);
        if (!res.ok) throw new Error(`${f.file}: ${res.status}`);
        const bytes = await res.arrayBuffer();
        const x = wavSamples(bytes);
        if (!x.length) throw new Error(`${f.file}: not a sound`);
        return { long: f.long, blade: { x: resample(x, new DataView(bytes).getUint32(24, true), SR), click: Math.round(f.meet * SR) } };
      }),
    );
    return { short: all.filter((a) => !a.long).map((a) => a.blade), long: all.filter((a) => a.long).map((a) => a.blade) };
  } catch {
    return undefined;
  }
}

/** Hands out the pieces of a pool one by one, at random but never the one handed out last. */
export function inTurn(seed: number): (pool: readonly Blade[]) => Blade {
  const r = rand(seed * 7919 + 1);
  let last: Blade | undefined;
  return (pool) => {
    const others = pool.filter((b) => b !== last);
    last = others[Math.floor(r() * others.length)] ?? pool[0];
    return last;
  };
}
