/**
 * Render view OFF (the viewport's "working view", final design D.1-D.4): the card as made, under plain neutral work
 * light, with nothing of the Render tab's photograph of it.
 *
 *   kept    pieces, cuts, margins, paper types and print, glue, tape, lifted edges, elevation and contact shadows,
 *           the card's paper texture and handling marks (finish.paperTexture / finish.handling)
 *   dropped the capture (camera / phone / film / scanner effects, DOF, glow, grain, noise, vignette, lens, scanner
 *           lamp, flash, native raster), the lighting rig (lights, fills, tree lights, photographer), the room and its
 *           reflections (environment 'plain': no env bake), the Mood grade and white balance, the table
 *
 * Pure and memoised: the same project object gives the same working view object, and the derived finish is memoised
 * per source finish, so it keeps its identity while only layers change. Every other project field (layers,
 * background, canvas, id, styleId, ...) is the source's by identity, so the Renderer's scene key (identity compares)
 * changes only when the project does. Only the Engine's viewport frame reads it; exports always use the full project.
 * OWNER: workview (render switch).
 */
import type { Finish, Lighting, Project, SceneRig } from '../model/types';
import { captureFor, withCapture } from '../model/capture';
import { legacyWarmth, presetLighting } from '../model/scene';

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

/** Colour temperature (K) of the work light's single lamp: neutral daylight. */
export const WORK_LIGHT_KELVIN = 5500;

function buildWorkLighting(): Lighting & { rig: SceneRig } {
  const l = presetLighting('studio', { azimuthDeg: 120, elevationDeg: 55, intensity: 1, softness: 0.75, ambient: 0.5, grade: 0, unevenness: 0 });
  const r = l.rig;
  r.presetId = null;
  r.fills = [];
  r.environmentId = 'plain';
  r.envRotationDeg = null;
  r.photographer = false;
  r.key = { ...r.key, kelvin: WORK_LIGHT_KELVIN };
  r.autoWhiteBalance = true;
  r.exposureEv = 0;
  l.warmth = legacyWarmth(r);
  return l;
}

/**
 * The working view's light: one soft lamp from the upper left (the studio preset's main light at azimuth 120,
 * elevation 55), no fills, no tree lights, no photographer, 'plain' room (no reflections of a room, no env bake),
 * perfectly even (unevenness 0), auto white balance, grade 0. Deep-frozen and built once: its identity never changes,
 * so the Renderer's scene key and the light memo stay stable across toggles and edits.
 */
export const WORK_LIGHTING: Readonly<Lighting & { rig: SceneRig }> = deepFreeze(buildWorkLighting());

/** The working view's capture: Clean, no vignette, no grain, the Mood white balance (Clean has no device). */
export const WORK_CAPTURE = deepFreeze(captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' }));

const finishMemo = new WeakMap<Finish, Finish>();
const viewMemo = new WeakMap<Project, Project>();
const viewMade = new WeakSet<Project>();

/**
 * True for a project object made by workingView() (Render view off). The viewport's desk reads it: the working view keeps
 * the plain desk, with none of the capture finishing the Render view gives the desk (docs/ZOOM_TEXTURES.md Z13 Q8).
 */
export function isWorkingView(p: Project): boolean {
  return viewMade.has(p);
}

/** The working view's finish: Clean, no table; paperTexture and handling (the Paper section) are the source's. */
function workingFinish(f: Finish): Finish {
  let out = finishMemo.get(f);
  if (!out) {
    out = withCapture({ ...f, showSurface: false }, WORK_CAPTURE);
    finishMemo.set(f, out);
  }
  return out;
}

/** The project as the viewport draws it with the Render view off. Never mutates `p`. */
export function workingView(p: Project): Project {
  let out = viewMemo.get(p);
  if (!out) {
    out = { ...p, finish: workingFinish(p.finish), lighting: WORK_LIGHTING as Lighting };
    viewMemo.set(p, out);
    viewMade.add(out);
  }
  return out;
}
