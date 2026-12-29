/**
 * What this build renders (CAPTURE CONTRACT PART 7, CAPTURE_CAPS.shipped) and the capture / layout a project is
 * actually drawn with. Pure (no GL): the export dialog and the engine read it without loading the renderer.
 * CaptureStage.ts re-exports CAPTURE_CAPS (ui/panels/scene/captureCaps.ts looks for it there). OWNER: render agent.
 */
import type { CaptureFeature } from '../../model/capture';
import { renderableCapture, resolveCapture } from '../../model/capture';
import { captureLayout, outputSize, type CaptureLayout } from '../../model/captureLayout';
import { beyondCard, shownRect } from '../../model/cardShapes';
import type { CaptureProjectView, CaptureSettings, Project } from '../../model/types';

/**
 * Features rendered AND gated by this build (step A2: today's three looks on the new optical chain; A5 film, A6 phone,
 * A7 photocopy, A8 the 2000s digicam on the native raster) plus the composite looks (VHS, CRT, 90s computer art,
 * Studio render, old photo). Not shipped: toy camera, clay, early 3D, whole 4:3 frame, antique border.
 */
export const SHIPPED_FEATURES: ReadonlySet<CaptureFeature> = new Set<CaptureFeature>([
  'clean', 'camera', 'camera.dslr', 'camera.compact', 'scanner', 'scanner.colour', 'scanner.photocopy',
  'phone',
  'film', 'film.colour', 'film.tungsten', 'film.bw', 'film.highspeed', 'film.disposable', 'film.instant',
  // drawn by the card composite (shaders/screenLook.ts) over a clean optical scene
  'vhs', 'crt', 'retro', 'retro.colours256', 'retro.colours16', 'retro.paint', 'retro.onebit', 'retro.pixel',
  'render', 'render.studio', 'antique', 'antique.sepia', 'antique.cyanotype', 'antique.tintype',
]);

/** The capture this build draws for a project: a file asking for an unshipped feature gets the nearest shipped look. */
export function renderedCapture(project: Pick<CaptureProjectView, 'finish'>): CaptureSettings {
  return renderableCapture(resolveCapture(project.finish), SHIPPED_FEATURES);
}

/** [A3] The layout the renderer draws (scene rect, frame rect, presentAs). */
export function layoutOf(project: LaidOut): CaptureLayout {
  return captureLayout(project.canvas, project.finish, renderedCapture(project), beyondCard(project));
}
/**
 * The part of that frame a screen has to draw (canvas px). Smaller than the frame only where nothing is around the card: there what
 * sticks out to one side needs no room on the others. The camera's looks still go by the whole frame, so what is drawn is a crop of the
 * file. Not under a torn edge (its pieces tear past the card on their own lines) and not on a crumpled card.
 */
export function screenRect(project: Project): [number, number, number, number] {
  const lay = layoutOf(project), frame = [...lay.frameRect] as [number, number, number, number];
  const beyond = lay.surround === 'cut' && lay.framing === 'card' && !project.crease ? beyondCard(project) : undefined;
  return beyond && !beyond.edge ? shownRect(project, frame) : frame;
}
/** (with its background and layers, when it has them: a card with a shape, pieces that stick out) */
export type LaidOut = Pick<CaptureProjectView, 'canvas' | 'finish'> & Partial<Pick<Project, 'background' | 'layers'>>;

/** [A3] Export pixel size at scale k: outputSize of the drawn layout (the frame, table margin included). */
export function exportSize(project: LaidOut, k: number): { w: number; h: number } {
  return outputSize(layoutOf(project), k);
}
