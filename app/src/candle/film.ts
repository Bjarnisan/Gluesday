/** A short film of the candle burning behind the card: one round of the flame (LOOP_S), so it can play for ever. */
import { onEngine } from '../export/engineFor';
import { videoSink, type Video } from '../film/sink';
import type { Project } from '../model/types';
import { exportSize } from '../render/capture/caps';
import { FLAME_FPS, LOOP_S, STEADY, flameAt } from './flame';

/** Long side of the picture, px. */
const LONG = 1080;

export function flameFilm(project: Project, o: { signal?: AbortSignal; onProgress?(p: number): void; want?: 'auto' | 'webm' } = {}): Promise<Video & { seconds: number }> {
  return onEngine(project, async (engine) => {
    const one = exportSize(project, 1);
    const scale = Math.min(1, LONG / Math.max(one.w, one.h));
    const size = exportSize(project, scale);
    // (video wants even sides)
    const canvas = document.createElement('canvas');
    canvas.width = size.w & ~1;
    canvas.height = size.h & ~1;
    const ctx = canvas.getContext('2d')!;
    const sink = await videoSink(canvas.width, canvas.height, FLAME_FPS, o.want ?? 'auto', LOOP_S);
    const frames = LOOP_S * FLAME_FPS;
    try {
      for (let i = 0; i < frames; i++) {
        o.signal?.throwIfAborted();
        engine.exportFlame = flameAt(i / FLAME_FPS);
        const bmp = await createImageBitmap(await engine.exportPng(scale, 'final', project));
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        await sink.add(canvas);
        o.onProgress?.((i + 1) / frames);
      }
      return { ...(await sink.finish()), seconds: LOOP_S };
    } finally {
      engine.exportFlame = STEADY;
      sink.close();
    }
  });
}
