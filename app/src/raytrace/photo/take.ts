/**
 * Taking the photo: minutes of tracing in pieces of about a tenth of a second (pieces.ts), so that the screen and the program stay free,
 * with the picture handed over as it gets sharper. It can be stopped (the picture so far is kept) or given up. If the graphics card is
 * restarted in the middle (by this program or another one), the photo goes on from the last picture that was kept.
 */
import type { PixelImage } from '../../engine/renderModes';
import type { Kept, RayTracer } from '../tracer';
import { ALL_BLACK, allBlack, REFUSED } from '../fit';
import { blackOf } from './black';
import { givenUp } from './heavy';
import { AIM_MS } from './pieces';
import type { Masks } from './redraw/keepMask';

export interface PhotoProgress {
  /** Light samples per pixel so far, and when it is done. */
  samples: number;
  of: number;
  /** Time the rest will take, ms; null = not known yet. */
  leftMs: number | null;
  /** Pixels times samples per ms on this computer. */
  speed: number;
  /** Before the light: what is being got ready, in plain words ("Laying the glue, 12 of 30"). */
  doing?: string;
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

/** What the maker of a photo is told when the graphics card was restarted and it could not go on. */
export const RESTARTED = 'The graphics card was restarted while the photo was being taken.';
/** The picture is kept in memory for the first time after this, and then every so often, ms; and how often it may start again. */
const KEEP_FIRST_MS = 20_000, KEEP_MS = 60_000, AGAIN = 2;

/** `t`: a tracer of photo quality that holds the scene and the camera. `again`: another one like it, when this one was lost. `keeps`: what is there is kept
 *  now and then, to go on from. */
export async function develop(t: RayTracer, samples: number, on: PhotoHooks = {}, corner = 0.12, again?: (lost: RayTracer) => Promise<RayTracer>, keeps = true): Promise<PixelImage> {
  const { width, height } = t, kept: Kept = { samples: 0, parts: [] };
  let keepAt = performance.now() + KEEP_FIRST_MS, tries = 0;
  /** Does some work, and all of it again if the graphics card went away meanwhile. */
  const safely = async <T,>(work: () => Promise<T>): Promise<T | null> => {
    try {
      const r = await work();
      if (!t.lost) return r;
    } catch (e) {
      // (the work fails a moment before the card is known to be lost)
      for (let k = 0; !t.lost && k < 20 && !on.signal?.aborted; k++) await new Promise((r) => setTimeout(r, 25));
      if (!t.lost) throw e;
    }
    stopped();
    if (!again || tries++ >= AGAIN) throw new Error(RESTARTED);
    console.warn(`photo: the graphics card was restarted (${t.lost}); going on from ${kept.samples} samples`);
    try {
      t = await again(t);
      t.halt = () => !!on.signal?.aborted;
    } catch (e) {
      stopped();
      console.warn('photo:', e);
      throw new Error(RESTARTED);
    }
    if (kept.samples) t.takeUp(kept);
    return null;
  };
  const stopped = (): void => {
    if (on.signal?.aborted) throw givenUp();
  };
  stopped();
  t.corner = corner;
  t.halt = () => !!on.signal?.aborted;
  const picture = async (): Promise<PixelImage> => {
    // (a part of a picture has the black point of the whole one)
    if (t.whole) {
      const data = await t.readPixels(true);
      stopped();
      return { width, height, data };
    }
    t.black = 0;
    const data = await t.readPixels(true);
    stopped();
    if (t.deep) t.black = blackOf(data);
    return { width, height, data: t.black ? await t.readPixels(true) : data };
  };
  let next = 4, told = 0; // (the filter needs a few samples to tell noise from paper)
  const left = (): number => ((samples - t.samples) * width * height) / t.speed;
  const watch = async (): Promise<void> => {
    while (t.samples < samples) {
      if ((await safely(async () => (await t.step(AIM_MS, samples), true))) === null) continue;
      stopped();
      // (what the graphics card refused it did not draw: stopped, and nothing is kept)
      if (t.failed) throw new Error(REFUSED);
      if (again && keeps && t.betweenPasses && performance.now() > keepAt && t.samples < samples) {
        if ((await safely(async () => (await t.keep(kept), true))) === null) continue;
        keepAt = performance.now() + KEEP_MS;
      }
      if (performance.now() - told > 200) {
        told = performance.now();
        on.progress?.({ samples: t.samples, of: samples, leftMs: t.samples > 1 ? left() : null, speed: t.speed });
      }
      if (t.samples && on.enough?.()) break;
      if (on.look && t.samples >= next && t.samples < samples) {
        const px = await safely(picture);
        if (!px) continue;
        await on.look(px);
        next = Math.max(t.samples + 1, Math.min(t.samples * 2, t.samples + samples / 12));
      }
    }
  };
  // (more than once only if the card is lost at the very end: the passes that are missing are made again)
  for (;;) {
    await watch();
    on.progress?.({ samples: t.samples, of: samples, leftMs: 0, speed: t.speed });
    const px = await safely(picture);
    stopped();
    if (t.failed) throw new Error(REFUSED);
    // (the last net: black all over in a scene with light is something that went wrong unseen. Only of a whole picture: a part may be all shade)
    if (px && t.whole === null && t.lit && allBlack(px.data)) throw new Error(ALL_BLACK);
    if (px) return px;
  }
}
