/**
 * What the film of the show sounds like: the same paper and craft sounds the other films have, set to the play. Cardboard
 * footsteps, the curtain, things falling, threads snipping, confetti. Pure. The show itself is silent in the program.
 */
import type { SoundEvent } from '../sound/mix';
import type { SoundKind } from '../sound/synth';
import { poseAt, stepsOf, type Play } from './play';

export function soundEvents(play: Play, skill: number): SoundEvent[] {
  const out: SoundEvent[] = [];
  const add = (t: number, kind: SoundKind, x: number, gain = 1, p: Partial<SoundEvent['p']> = {}): void => {
    if (t < play.duration - 0.1) out.push({ t: Math.max(0, t), kind, pan: Math.max(-1, Math.min(1, x / 260)) * 0.75, gain, p: { seed: play.seed + out.length, skill, ...p } });
  };
  // the curtain: paper drawn along the yarn, as long as it moves
  for (let i = 1; i < play.curtain.length; i++) {
    const a = play.curtain[i - 1], b = play.curtain[i];
    if (Math.abs(b.v - a.v) > 0.02) add(a.t, 'paper', 0, 1.2, { dur: b.t - a.t, mm: 140 });
  }
  if (play.curtainDrops !== undefined) add(play.curtainDrops + 0.35, 'press', 90, 1, { mm: 90, thick: 0.4 });
  for (const tr of play.tracks) {
    const letter = tr.id.startsWith('letter') || tr.id.startsWith('end');
    for (let i = 1; i < tr.keys.length; i++) {
      const a = tr.keys[i - 1], b = tr.keys[i];
      const span = b.t - a.t;
      if (b.walk && Math.abs(b.x - a.x) > 4) {
        const n = stepsOf(Math.abs(b.x - a.x), play.clumsy);
        for (let s = 1; s <= n; s++) {
          const t = a.t + (span * s) / n;
          const x = poseAt(tr, t, play.clumsy).x;
          // (no steps heard from somebody still behind the wall)
          if (Math.abs(x) < 185) add(t - 0.04, 'press', x, 0.45, { mm: 14, thick: 1 });
        }
      } else if (b.snap) add(b.t - 0.02, 'press', b.x, 0.9, { mm: 60, thick: 0.8 });
      else if (!letter && Math.abs(b.pitch - a.pitch) > 0.4) add(a.t, 'paper', b.x, 0.5, { dur: span, mm: 70 });
      else if (!letter && b.y < 1 && a.y > 12) add(b.t - 0.02, 'press', b.x, 0.5, { mm: 30, thick: 0.6 });
    }
    if (tr.breaks !== undefined) add(tr.breaks, 'snip', tr.keys[0].x, 0.9, { mm: 10 });
    if (letter && tr.keys.length > 2) add(tr.keys[2].t, 'press', tr.keys[2].x, 0.25, { mm: 12, thick: 0.3 });
  }
  for (const e of play.effects) {
    if (e.kind === 'burst') (add(e.t, 'glitter', e.x, 1, { dur: 0.7 }), add(e.t, 'tear', e.x, 0.5, { dur: 0.25, mm: 30 }));
    else if (e.kind === 'snow') add(e.t, 'glitter', e.x, 0.35, { dur: 1.4 });
    else add(e.t, 'glitter', e.x, 0.5, { dur: e.dur });
  }
  // applause, made of what is on the table: confetti and hands of paper
  add(play.confettiAt, 'glitter', -150, 0.9, { dur: 1.6 });
  add(play.confettiAt + 0.15, 'glitter', 150, 0.9, { dur: 1.8 });
  return out.sort((a, b) => a.t - b.t);
}
