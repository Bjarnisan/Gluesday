/**
 * A short film of the candle burning behind the card: one round of the flame (LOOP_S), so it can play for ever. A card
 * with pin holes starts by day instead, so that the candle is lit before your eyes and the picture appears.
 */
import { redoIfLost } from '../gpu/loss';
import { isPins } from '../craftbox/pins';
import { onEngine } from '../export/engineFor';
import { videoSink, type Video } from '../film/sink';
import { candleOut } from '../model/candle';
import { asStraight } from '../model/cardShapes';
import { groupIndex } from '../model/groups';
import type { Project } from '../model/types';
import { exportSize, layoutOf } from '../render/capture/caps';
import { FLAME_FPS, LOOP_S, STEADY, flameAt, type Flame } from './flame';

/** Long side of the picture, px. */
const LONG = 1080;

/** The lighting of the candle, seconds: by day, then the flame comes up, then it burns. */
export const LIGHT_UP = { day: 1.2, rise: 2.2, burn: 6 };

/** Does this card have something that only the candle shows? */
export const lightsUp = (p: Project): boolean => {
  const gi = groupIndex(p);
  return p.layers.some((l) => isPins(l) && gi.visible(l));
};

/** At `t` seconds of a lighting film: how much of the day picture lies over the lit one (1 = all), and the flame. */
export function lightingAt(t: number): { day: number; flame: Flame } {
  const f = flameAt(t * 1.5);
  const u = Math.min(1, Math.max(0, (t - LIGHT_UP.day) / LIGHT_UP.rise));
  // a match catches: small and unsteady, then the flame stands
  const k = f.k * (0.08 + 0.92 * u * u * (3 - 2 * u)) * (u < 0.5 ? 1 + 0.2 * Math.sin(t * 37) : 1);
  return { day: Math.min(1, Math.max(0, 1 - (t - LIGHT_UP.day) / 0.5)), flame: { ...f, k } };
}

export function flameFilm(project: Project, o: { signal?: AbortSignal; onProgress?(p: number): void; want?: 'auto' | 'webm' } = {}): Promise<Video & { seconds: number }> {
  // (nothing but a torn or fancy edge and no table: the card stays its rectangle, not ragged against the dark)
  return redoIfLost('film', () => flameOnce(asStraight(project), o), { signal: o.signal });
}

function flameOnce(project: Project, o: { signal?: AbortSignal; onProgress?(p: number): void; want?: 'auto' | 'webm' }): Promise<Video & { seconds: number }> {
  // (a film has no see-through: a card with a shape and no table stands before a dark room)
  const open = layoutOf(project).surround === 'cut';
  return onEngine(project, async (engine) => {
    const one = exportSize(project, 1);
    const scale = Math.min(1, LONG / Math.max(one.w, one.h));
    const size = exportSize(project, scale);
    // (video wants even sides)
    const canvas = document.createElement('canvas');
    canvas.width = size.w & ~1;
    canvas.height = size.h & ~1;
    const ctx = canvas.getContext('2d')!;
    const lighting = lightsUp(project);
    const seconds = lighting ? LIGHT_UP.day + LIGHT_UP.rise + LIGHT_UP.burn : LOOP_S;
    const sink = await videoSink(canvas.width, canvas.height, FLAME_FPS, o.want ?? 'auto', seconds);
    const frames = Math.round(seconds * FLAME_FPS);
    let day: ImageBitmap | null = null;
    try {
      if (lighting) day = await createImageBitmap(await engine.exportPng(scale, 'final', candleOut(project)));
      for (let i = 0; i < frames; i++) {
        o.signal?.throwIfAborted();
        if (open) {
          ctx.fillStyle = '#17120e';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        const now = lighting ? lightingAt(i / FLAME_FPS) : { day: 0, flame: flameAt(i / FLAME_FPS) };
        if (now.day < 1) {
          engine.exportFlame = now.flame;
          const bmp = await createImageBitmap(await engine.exportPng(scale, 'final', project));
          ctx.drawImage(bmp, 0, 0);
          bmp.close();
        }
        if (day && now.day > 0) {
          ctx.globalAlpha = now.day;
          ctx.drawImage(day, 0, 0);
          ctx.globalAlpha = 1;
        }
        await sink.add(canvas);
        o.onProgress?.((i + 1) / frames);
      }
      return { ...(await sink.finish()), seconds };
    } finally {
      engine.exportFlame = STEADY;
      day?.close();
      sink.close();
    }
  });
}
