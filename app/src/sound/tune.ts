/**
 * EXPERIMENT (sound of paper): the card plays. Scissors are the hi-hat, the button the drum, tearing the snare, the pencil the
 * shaker, glue the bass, and a finger on the pieces the melody. 120 to the minute, so that at 12 pictures a second a beat is
 * six pictures and a swung eighth lands on a picture (4 + 2). Skill decides how well it keeps time. Pure.
 */
import { lerp, rand } from './dsp';
import type { SoundEvent } from './mix';
import type { SoundKind } from './synth';

export type Player = 'hat' | 'drum' | 'snare' | 'shaker' | 'tap' | 'bass' | 'laugh';
export interface Note {
  t: number;
  who: Player;
  /** Melody: which piece is tapped. */
  piece?: number;
}
export interface Tune {
  events: SoundEvent[];
  notes: Note[];
  seconds: number;
}

const BEAT = 0.5;
/** C major pentatonic from C5. */
const HZ = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
/** Our own little tune: [beat in the bar, note]. */
const BARS: [number, number][][] = [
  [[0, 0], [1, 2], [2, 3], [2.5, 4], [3, 3]],
  [[0, 2], [1, 0], [2, 1], [3, 3]],
  [[0, 0], [1, 2], [2, 3], [2.5, 4], [3, 5]],
  [[0, 6], [0.5, 5], [1, 4], [2, 3], [2.5, 2], [3, 1]],
];
const PAN: Record<Player, number> = { hat: -0.6, drum: -0.3, snare: 0.55, shaker: 0.65, tap: 0, bass: 0.2, laugh: 0 };

export function tune(skill: number, seed = 7): Tune {
  const r = rand(seed);
  const s = Math.max(0, Math.min(1, skill));
  const events: SoundEvent[] = [], notes: Note[] = [];
  const clumsy = s < 0.25;
  /** How far off the beat a hand lands, seconds. */
  const loose = s >= 0.75 ? 0.004 : lerp(0.085, 0.004, s / 0.75);
  const swing = s >= 0.6 ? 2 / 3 : 0.5;
  let n = 0;
  const at = (beat: number): number => {
    const whole = Math.floor(beat), frac = beat - whole;
    // (swung: the second eighth of a beat comes late)
    const f = frac < 0.5 ? (frac / 0.5) * swing : swing + ((frac - 0.5) / 0.5) * (1 - swing);
    return (whole + f) * BEAT;
  };
  const hit = (t: number, who: Player, kind: SoundKind, p: Partial<SoundEvent['p']> = {}, gain = 1, piece?: number): void => {
    const jitter = who === 'laugh' ? 0 : (r() - 0.5) * 2 * loose;
    const time = Math.max(0, t + jitter);
    events.push({ t: time, kind, pan: PAN[who] + (who === 'tap' ? ((piece ?? 0) - 3.5) / 9 : 0), gain, p: { seed: seed * 977 + n++, skill: s, ...p } });
    notes.push({ t: time, who, piece });
  };
  /** A child drops one now and then. */
  const misses = (): boolean => r() < (clumsy ? 0.13 : 0);

  let off = 0;
  for (let bar = 0; bar < 4; bar++) {
    const t0 = bar * 4 * BEAT + off;
    // everyone comes in one bar after another
    for (let e = 0; e < 8; e++) if (!misses()) hit(t0 + at(e / 2), 'hat', 'snip', { dur: 0.07, close: true, mm: 8, thick: 0.1 }, e % 2 ? 0.55 : 0.9);
    for (const b of bar % 2 ? [0, 2, 2.5] : [0, 2]) if (!misses()) hit(t0 + at(b), 'drum', 'button', {}, b === 2.5 ? 0.5 : 1);
    if (bar > 0) for (const b of [1, 3]) if (!misses()) hit(t0 + at(b), 'snare', 'tear', { dur: 0.1, mm: 9, thick: 0.2 }, 1);
    if (bar > 0) for (let e = 0; e < 8; e++) if (!misses()) hit(t0 + at(e / 2), 'shaker', 'pencil', { dur: 0.11 }, e % 2 ? 0.75 : 0.45);
    if (bar > 1) for (const b of [0, 2]) hit(t0 + at(b), 'bass', 'press', { wet: true }, 0.9);
    for (const [b, k] of BARS[bar]) {
      // wrong piece, now and then
      const note = clumsy && r() < 0.25 ? Math.floor(r() * HZ.length) : k;
      if (!misses()) hit(t0 + at(b), 'tap', 'tap', { hz: HZ[note] * (clumsy ? 1 + (r() - 0.5) * 0.04 : 1) }, 0.95, note);
    }
    // a master paper artist throws in a flourish
    if (s >= 0.7 && bar === 2) for (const [i, b] of [3.5, 3.667, 3.833].entries()) hit(t0 + b * BEAT, 'hat', 'snip', { dur: 0.045, close: true, mm: 4 }, 0.5 + i * 0.2);
    // the stumble: everything lands at once, silence, a giggle, and on they go
    if (clumsy && bar === 1) {
      const t = t0 + 4 * BEAT;
      for (const [d, who, kind] of [[0, 'hat', 'snip'], [0.04, 'drum', 'button'], [0.11, 'snare', 'tear'], [0.2, 'bass', 'press'], [0.27, 'drum', 'button']] as const)
        hit(t + d, who, kind, kind === 'tear' ? { dur: 0.45, mm: 30 } : kind === 'press' ? { wet: true } : {}, 1);
      hit(t + 0.85, 'laugh', 'giggle', {}, 1);
      off += 1.9;
    }
  }
  // the ending: all together, then the button settles
  const end = 16 * BEAT + off;
  hit(end, 'snare', 'tear', { dur: 0.35, mm: 30, thick: 0.2 });
  hit(end, 'tap', 'tap', { hz: HZ[0] }, 0.9, 0);
  hit(end, 'tap', 'tap', { hz: HZ[2] }, 0.6, 2);
  hit(end, 'tap', 'tap', { hz: HZ[5] }, 0.6, 5);
  hit(end + (clumsy ? 0.45 : 0), 'drum', 'button', {}, 1);
  hit(end + BEAT * (clumsy ? 2 : 1), 'hat', 'snip', { dur: 0.16, close: true, mm: 14 }, 0.9);
  if (clumsy) hit(end + BEAT * 2.5, 'laugh', 'giggle', {}, 0.8);
  return { events, notes, seconds: end + (clumsy ? 2.4 : 1.6) };
}
