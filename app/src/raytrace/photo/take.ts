/**
 * Taking the photo: minutes of tracing in slices of a few hundredths of a second, so that the screen and the program stay free, with
 * the picture handed over as it gets sharper. It can be stopped (the picture so far is kept) or given up.
 */
import type { PixelImage } from '../../engine/renderModes';
import type { RayTracer } from '../tracer';
import { blackOf } from './black';
import { givenUp } from './heavy';
import type { Masks } from './redraw/keepMask';

export interface PhotoProgress {
  /** Light samples per pixel so far, and when it is done. */
  samples: number;
  of: number;
  /** Time the rest will take, ms; null = not known yet. */
  leftMs: number | null;
  /** Pixels times samples per ms on this computer. */
  speed: number;
}

export interface PhotoHooks {
  /** Give up: rejects with an AbortError. */
  signal?: AbortSignal;
  /** True = enough, keep what there is. */
  enough?: () => boolean;
  progress?: (p: PhotoProgress) => void;
  /** The picture so far, more often at first. */
  look?: (px: PixelImage) => void | Promise<void>;
  /** What "Make it more real" keeps of the finished picture (redraw/keepMask.ts). */
  mask?: (masks: Masks) => void;
}

/** The graphics card gets this long at a stretch, ms. */
const SLICE_MS = 30;

/** `t`: a tracer of photo quality that holds the scene and the camera. */
export async function develop(t: RayTracer, samples: number, on: PhotoHooks = {}, corner = 0.12): Promise<PixelImage> {
  const { width, height } = t;
  const stopped = (): void => {
    if (on.signal?.aborted) throw givenUp();
  };
  stopped();
  t.corner = corner;
  const picture = async (): Promise<PixelImage> => {
    t.black = 0;
    const data = await t.readPixels(true);
    if (t.deep) t.black = blackOf(data);
    return { width, height, data: t.black ? await t.readPixels(true) : data };
  };
  let next = 4, told = 0; // (the filter needs a few samples to tell noise from paper)
  const left = (): number => ((samples - t.samples) * width * height) / t.speed;
  while (t.samples < samples) {
    await t.step(SLICE_MS, samples);
    if (t.lost) throw new Error('The graphics card stopped working on the photo.');
    stopped();
    if (performance.now() - told > 200) {
      told = performance.now();
      on.progress?.({ samples: t.samples, of: samples, leftMs: t.samples > 1 ? left() : null, speed: t.speed });
    }
    if (t.samples && on.enough?.()) break;
    if (on.look && t.samples >= next && t.samples < samples) {
      await on.look(await picture());
      next = Math.max(t.samples + 1, Math.min(t.samples * 2, t.samples + samples / 12));
    }
  }
  on.progress?.({ samples: t.samples, of: samples, leftMs: 0, speed: t.speed });
  return await picture();
}
