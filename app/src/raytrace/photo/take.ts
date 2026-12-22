/**
 * Taking the photo: minutes of tracing in slices of a few hundredths of a second, so that the screen and the program stay free, with
 * the picture handed over as it gets sharper. It can be stopped (the picture so far is kept) or given up.
 */
import type { PixelImage } from '../../engine/renderModes';
import type { RtScene } from '../scene';
import { RayTracer } from '../tracer';

export interface PhotoProgress {
  /** Light samples per pixel so far, and when it is done. */
  samples: number;
  of: number;
  /** Time the rest will take, ms; null = not known yet. */
  leftMs: number | null;
}

export interface PhotoHooks {
  /** Give up: rejects with an AbortError. */
  signal?: AbortSignal;
  /** True = enough, keep what there is. */
  enough?: () => boolean;
  progress?: (p: PhotoProgress) => void;
  /** The picture so far, more often at first. */
  look?: (px: PixelImage) => void | Promise<void>;
}

/** The graphics card gets this long at a stretch, ms. */
const SLICE_MS = 30;

export async function develop(scene: RtScene, width: number, height: number, samples: number, on: PhotoHooks = {}, corner = 0.12): Promise<PixelImage> {
  const t = await RayTracer.create('photo');
  try {
    t.corner = corner;
    t.setScene(scene, width, height, { bounces: 16 });
    const picture = async (): Promise<PixelImage> => ({ width, height, data: await t.readPixels(true) });
    let next = 1, busy = 0, told = 0;
    while (t.samples < samples) {
      const t0 = performance.now();
      await t.step(SLICE_MS, samples);
      busy += performance.now() - t0;
      if (t.lost) throw new Error('The graphics card stopped working on the photo.');
      if (on.signal?.aborted) throw new DOMException('Given up', 'AbortError');
      if (performance.now() - told > 200) {
        told = performance.now();
        on.progress?.({ samples: t.samples, of: samples, leftMs: t.samples ? (busy / t.samples) * (samples - t.samples) : null });
      }
      if (t.samples && on.enough?.()) break;
      if (on.look && t.samples >= next && t.samples < samples) {
        await on.look(await picture());
        next = Math.max(t.samples + 1, Math.min(t.samples * 2, t.samples + samples / 12));
      }
    }
    on.progress?.({ samples: t.samples, of: samples, leftMs: 0 });
    return await picture();
  } finally {
    t.dispose();
  }
}
