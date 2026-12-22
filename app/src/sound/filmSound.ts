/**
 * What the making-of film tells about itself while it is composed (film/film.ts), and the sound events made of that. A cue
 * says what happens in the picture about to be written; cues of one thing on following pictures are one sound that lasts as
 * long as they do. Pure.
 */
import { FPS } from '../film/plan';
import { resolveLook } from '../model/look';
import { allLayers } from '../model/pages';
import type { Project } from '../model/types';
import { clamp } from './dsp';
import type { SoundEvent } from './mix';
import type { SoundKind } from './synth';

export interface Cue {
  kind: SoundKind;
  /** Film px. */
  x: number;
  /** Which thing it is: cues with the same kind and key on following pictures join. */
  key?: string;
  mm?: number;
  thick?: number;
  wet?: boolean;
  /** Snips: pictures from this one to the one with the blades shut, counting both. 4 or more is a slow closing. */
  frames?: number;
}
export type TimedCue = Cue & { frame: number };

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
    // a snip is timed by where the blades meet: the picture that shows them shut
    const shut = (c.frames ?? 2) - 1;
    const dur = single ? (shut >= 3 ? shut / FPS : 0.1) : c.key !== undefined ? 1 / FPS : undefined;
    out.push({ t: (c.frame + (single ? shut : 0)) / FPS, kind: c.kind, pan: panOf(c.x), first: c.frame, last: c.frame, key, p: { seed: seed++, skill: o.skill, dur, mm: c.mm, thick: c.thick, wet: c.wet } });
  }
  return out.map(({ t, kind, pan, p }) => ({ t, kind, pan, p }));
}

/** The hand that made the card: the middle skill of its pieces; with none, that of a piece made now. */
export function cardSkill(p: Project): number {
  const layers = allLayers(p);
  const pieces = layers.length ? layers : [{ kind: 'shape' as const, look: {}, seed: 1 }];
  const skills = pieces.map((l) => resolveLook(p, l).cut.skill).sort((a, b) => a - b);
  return skills[Math.floor(skills.length / 2)];
}
