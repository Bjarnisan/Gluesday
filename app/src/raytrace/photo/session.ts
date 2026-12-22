/**
 * A photo of a card, from anywhere in the program: it is taken by an engine of its own, off screen, of a copy of the card. So one can
 * go on working, in any render mode, and an edit made meanwhile is simply not in the photo.
 */
import { createOffscreenEngine } from '../../engine/offscreen';
import type { PixelImage } from '../../engine/renderModes';
import type { Project } from '../../model/types';
import type { WorkSurface } from '../../render/workSurface';
import type { RayRenderer } from '../RayRenderer';
import type { PhotoAngle } from './camera';
import { needsOfCard } from './needs';
import { tracerSoon } from './ready';
import type { PhotoHooks } from './take';

export interface PhotoStudio {
  take(angle: PhotoAngle, size: { width: number; height: number; samples: number; things?: boolean }, on?: PhotoHooks): Promise<PixelImage>;
  /** Gives the memory back. */
  close(): void;
}

/** Cuts and glues the copy once; any number of photos can then be taken of it, one after the other. `needs`: a guess at what the shader
 *  must know; a wrong one costs time, never a part of the picture. `desk`: the mat the card lies on in the straight-down view. */
export async function openStudio(project: Project, needs = needsOfCard(project), desk?: WorkSurface): Promise<PhotoStudio> {
  tracerSoon(needs); // (the driver builds the shader meanwhile)
  const off = createOffscreenEngine(true);
  try {
    off.engine.setProject(project);
    const { renderer, input } = await off.engine.readyToDraw(project, false);
    const { mode, error } = off.engine.getModeStatus();
    if (mode !== 'raytrace') throw new Error(error ?? 'Ray tracing could not start here.');
    const studio = renderer as RayRenderer;
    studio.photoSoon(project, off.engine.whenWarm(), needs, desk);
    return { take: (angle, size, on) => studio.photo(input, angle, size, on), close: () => off.dispose() };
  } catch (e) {
    off.dispose();
    throw e;
  }
}
