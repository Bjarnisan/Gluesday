/**
 * A photo of a card, from anywhere in the program: it is taken by an engine of its own, off screen, of a copy of the card. So one can
 * go on working, in any render mode, and an edit made meanwhile is simply not in the photo.
 */
import { createOffscreenEngine } from '../../engine/offscreen';
import type { PixelImage } from '../../engine/renderModes';
import type { Left } from '../../mech/left';
import { PAGE_IDS, pageProject, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import type { WorkSurface } from '../../render/workSurface';
import type { RayRenderer } from '../RayRenderer';
import type { CardShot } from '../shape/standing';
import type { PhotoAngle } from './camera';
import type { Framing, Ground } from './framing';
import type { PersonKind } from './person/pose';
import type { RtCamera } from '../scene';
import type { Take } from './casual';
import type { ShotLight } from './light';
import type { Measured } from './measured';
import { needsOfCard } from './needs';
import { tracerSoon } from './ready';
import { givenUp } from './heavy';
import { RESTARTED, type PhotoHooks } from './take';

export interface ShotSize {
  width: number;
  height: number;
  samples: number;
  /** Only this part of the picture, in its own dots, as it is in the whole one: for trying things without waiting for the rest. */
  part?: { x: number; y: number; width: number; height: number };
  /** The very best photo (fine.ts): taken part by part, so fine that single fibres show. */
  fine?: boolean;
  things?: boolean;
  wall?: boolean;
  take?: Take | null;
  light?: Partial<ShotLight>;
  /** Light and camera as measured round a real card (measured.ts): scripts and tests only. */
  measured?: Measured;
  /** The person's own framing (framing.ts). */
  framing?: Framing;
  /** Who takes it (person/), how much of their shadow lies on the card, and how soft it is, 0..1. */
  person?: PersonKind;
  shadow?: number;
  softness?: number;
  strength?: number;
  /** With the flash of the phone (flash.ts). Not said: as the camera look of the card has it. */
  flash?: boolean;
}

export interface PhotoStudio {
  /** `take`: the how-manyth way of holding the camera (casual.ts). Without it: the light of the first shot, the camera exactly where the angle says. null: no shot at all, the
   *  lamps just as the Light tab has them, with none of what makes a photo of it; nobody sees that light in the program, it is there to check that nothing else changed.
   *  `light`: this light, whatever the shot (light.ts). */
  take(angle: PhotoAngle, size: ShotSize, on?: PhotoHooks): Promise<PixelImage>;
  /** Where the camera of such a shot is, at once, and what it may see (framing.ts). null until a picture has been asked for. */
  aim(angle: PhotoAngle, size: Pick<ShotSize, 'width' | 'height' | 'take' | 'framing' | 'flash'>): { camera: RtCamera; ground: Ground } | null;
  /** The next photos are of the card standing or lying so (a card that folds only). */
  pose(shot: CardShot): void;
  /** The graphics card was restarted: no more photos from here, another studio has to be opened. */
  lost(): boolean;
  /** Gives the memory back. */
  close(): void;
}

/** Cuts and glues the copy once; any number of photos can then be taken of it, one after the other. `needs`: a guess at what the shader
 *  must know; a wrong one costs time, never a part of the picture. `desk`: the mat the card lies on in the straight-down view.
 *  `shot`: a folding card is photographed folded, so; without it the page that is open lies there as one sheet. `doors`: how far each door of
 *  the page that is open stands open (mech/left.ts asLeft). `calendar`: as an advent calendar, some of its doors open (advent/photo.ts). */
export async function openStudio(project: Project, needs?: ReturnType<typeof needsOfCard>, desk?: WorkSurface, shot?: CardShot | null, doors: Left = {}, calendar = false): Promise<PhotoStudio> {
  // (a pop-up card is a folded card with its wall and its floor inside, and the pieces that stand on it)
  const pop = shot?.popup ? await import('../../popup/photo').then((m) => m.popupCard(project)) : null, whole = pop?.card ?? project;
  const pages = shot && whole.opening ? [...PAGE_IDS.map((page) => pageProject(whole, page)), ...(pop?.projects ?? [])] : null;
  needs ??= pages ? new Set(pages.flatMap((p) => [...needsOfCard(p, true)])) : needsOfCard(project);
  tracerSoon(needs); // (the driver builds the shader meanwhile)
  const off = createOffscreenEngine(true);
  off.engine.shapes = true;
  try {
    off.engine.setProject(project);
    const { renderer, input } = await Promise.race([off.engine.readyToDraw(project, false), off.gone.then(() => Promise.reject(new Error(RESTARTED)))]);
    const { mode, error } = off.engine.getModeStatus();
    if (mode !== 'raytrace') throw new Error(error ?? 'Ray tracing could not start here.');
    const studio = renderer as RayRenderer;
    if (calendar) {
      const { card, back, leaves } = await (await import('../../advent/photo')).calendarOf(project, off.engine), [front, behind] = await off.engine.renderInputs([card, back]);
      studio.photoSoon(card, off.engine.whenWarm(), new Set([...needs, ...needsOfCard(card), ...needsOfCard(back)]), desk, undefined, [], { leaves, back: behind });
      return { take: (angle, size, on) => studio.photo(front, angle, size, on), aim: (angle, size) => studio.photoAim(angle, size), pose: () => undefined, lost: () => studio.photoLost, close: () => off.dispose() };
    }
    const inputs = pages && (await off.engine.renderInputs(pages));
    const folded = inputs && { project: whole, shot: shot!, ...(pop && { risers: { list: pop.risers, inputs: pop.of.map((i) => inputs[PAGE_IDS.length + i]) } }), pages: Object.fromEntries(PAGE_IDS.map((page, i) => [page, inputs[i]])) as Record<PageId, RenderInput> };
    const ajar = Object.keys(doors).length && !pop ? await Promise.all([import('../../mech/left'), import('../../mech/art')]).then(([l, a]) => l.openDoors(project, a.geoOf(off.engine, project), doors)) : [];
    studio.photoSoon(project, off.engine.whenWarm(), needs, desk, folded ?? undefined, ajar);
    return { take: (angle, size, on) => Promise.race([studio.photo(input, angle, size, on), off.gone.then(() => (studio.photoGoesOn ? new Promise<never>(() => undefined) : Promise.reject(on?.signal?.aborted ? givenUp() : new Error(RESTARTED))))]), aim: (angle, size) => studio.photoAim(angle, size), pose: (to) => studio.photoPose(to), lost: () => studio.photoLost, close: () => off.dispose() };
  } catch (e) {
    off.dispose();
    throw e;
  }
}
