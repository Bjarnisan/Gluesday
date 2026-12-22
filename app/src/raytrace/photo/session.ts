/**
 * A photo of a card, from anywhere in the program: it is taken by an engine of its own, off screen, of a copy of the card. So one can
 * go on working, in any render mode, and an edit made meanwhile is simply not in the photo.
 */
import { createOffscreenEngine } from '../../engine/offscreen';
import type { PixelImage } from '../../engine/renderModes';
import type { Project } from '../../model/types';
import type { RayRenderer } from '../RayRenderer';
import type { PhotoAngle } from './camera';
import type { PhotoHooks } from './take';

export interface PhotoStudio {
  take(angle: PhotoAngle, size: { width: number; height: number; samples: number }, on?: PhotoHooks): Promise<PixelImage>;
  /** Gives the memory back. */
  close(): void;
}

/** Cuts and glues the copy once; any number of photos can then be taken of it, one after the other. */
export async function openStudio(project: Project): Promise<PhotoStudio> {
  const off = createOffscreenEngine();
  try {
    const can = await off.engine.setRenderMode('raytrace');
    if (!can.ok) throw new Error(can.reason);
    off.engine.setProject(project);
    const { renderer, input } = await off.engine.readyToDraw(project);
    return { take: (angle, size, on) => (renderer as RayRenderer).photo(input, angle, size, on), close: () => off.dispose() };
  } catch (e) {
    off.dispose();
    throw e;
  }
}
