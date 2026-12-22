/**
 * EXPERIMENT (sound of paper): what the making-of film tells about itself while it is composed (film/film.ts, `sound`), and the
 * sound events made of that. A cue says what happens in the picture about to be written; cues of one thing on following
 * pictures are one sound that lasts as long as they do.
 */
import { FPS } from '../film/plan';
import type { PaperTypeId } from '../model/types';
import { cutData } from './cutData';
import { clamp } from './dsp';
import type { SoundEvent } from './mix';
import type { SoundKind } from './synth';

type Ring = readonly (readonly [number, number])[];

export interface Cue {
  kind: SoundKind;
  /** Film px. */
  x: number;
  /** Which thing it is: cues with the same kind and key on following pictures join. */
  key?: string;
  mm?: number;
  thick?: number;
  close?: boolean;
  wet?: boolean;
  /** Pictures a single sound (a snip) takes. */
  frames?: number;
  /** The piece's outline (for the tune: it is this piece that hops). */
  ring?: Ring;
}
export type TimedCue = Cue & { frame: number };

export interface CutStep {
  /** How far the outline is cut, 0..1. */
  t: number;
  /** Blade opening for this picture. */
  open: number;
  cue?: Cue;
}

export interface FilmSound {
  cue(c: TimedCue): void;
  /** The pictures of one piece being cut out: two per snip (open, closed), as many snips as the cut has. */
  cutSteps(rings: readonly Ring[], mmPerPx: number, o: { skill: number; paper?: PaperTypeId; seed: number; tool: string; x: number; key: string }): CutStep[];
}

export interface Recorder extends FilmSound {
  cues: TimedCue[];
  /** What the cut data said, per piece (for the report). */
  cuts: { key: string; snips: number; lengthMm: number; torn: boolean }[];
}

export function recorder(): Recorder {
  const cues: TimedCue[] = [];
  const cuts: Recorder['cuts'] = [];
  return {
    cues,
    cuts,
    cue: (c) => void cues.push(c),
    cutSteps(rings, mmPerPx, o) {
      const d = cutData(rings.map((r) => r.map(([x, y]) => [x * mmPerPx, y * mmPerPx] as const)), o);
      const torn = o.tool === 'torn';
      cuts.push({ key: o.key, snips: torn ? 0 : d.snips, lengthMm: Math.round(d.lengthMm), torn });
      if (torn) {
        const n = clamp(Math.round(d.lengthMm / 12), 6, 18);
        return Array.from({ length: n }, (_, i) => ({ t: (i + 1) / n, open: 0, cue: { kind: 'tear' as const, key: o.key, x: o.x, mm: d.lengthMm / n, thick: d.thickMm } }));
      }
      // a practised hand takes a snip every two pictures; a small child needs three
      const per = o.skill < 0.25 ? 3 : 2;
      const out: CutStep[] = [];
      for (let i = 0; i < d.snips; i++)
        for (let j = 0; j < per; j++)
          out.push({
            t: (i + (j + 1) / per) / d.snips,
            open: j === per - 1 ? 0.05 : 0.27 - 0.08 * j,
            cue: j ? undefined : { kind: 'snip', x: o.x, mm: d.lengthMm / d.snips, thick: d.thickMm, frames: per, close: o.skill < 0.7 || i === d.snips - 1 || i % 4 === 3 },
          });
      return out;
    },
  };
}

export const panOf = (x: number, width = 1280): number => clamp((x / width) * 2 - 1, -1, 1) * 0.75;

export function eventsFrom(cues: readonly TimedCue[], o: { skill: number; seed?: number }): SoundEvent[] {
  const out: (SoundEvent & { last: number; key: string; first: number })[] = [];
  let seed = o.seed ?? 1;
  for (const c of cues) {
    const single = c.kind === 'snip';
    const key = `${c.kind}:${c.key ?? ''}`;
    const open = !single && c.key !== undefined ? out.find((e) => e.key === key && c.frame - e.last <= 1) : undefined;
    if (open) {
      open.last = c.frame;
      open.p.dur = (open.last - open.first + 1) / FPS;
      if (c.mm) open.p.mm = (open.p.mm ?? 0) + c.mm;
      continue;
    }
    const dur = single ? ((c.frames ?? 2) - 0.5) / FPS : c.key !== undefined ? 1 / FPS : undefined;
    out.push({ t: c.frame / FPS, kind: c.kind, pan: panOf(c.x), first: c.frame, last: c.frame, key, p: { seed: seed++, skill: o.skill, dur, mm: c.mm, thick: c.thick, close: c.close, wet: c.wet } });
  }
  return out.map(({ t, kind, pan, p }) => ({ t, kind, pan, p }));
}
