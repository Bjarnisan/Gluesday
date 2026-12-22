/**
 * Render tab ("Render environment") edits. Every edit of the scene (lights, room, mood, camera,
 * paper look, table) goes through these helpers; state/store.ts is not edited.
 *
 * Undo granularity: presets, resets, add / remove / duplicate / make-main and toggles are one step
 * each; a LightPad drag is one step (lightGesture: the first change writes history, the rest of the
 * gesture uses noHistory); sliders coalesce per light and field (store window 1.2 s, keys
 * `scene:light:<id>:<field>`, `scene:room:<field>`...). The first edit of an old card (no rig)
 * creates its rig from the classic lamp inside that same step (model/scene rigOf).
 * Pure store logic (no DOM, no engine), unit-tested in ui/panels/__tests__/sceneOps.test.ts.
 */
import type { CaptureMode, CaptureSettings, EnvironmentId, FairyPalette, LightKind, SurfaceKind } from '../../../model/types';
import { useStore } from '../../../state/store';
import { projectScene, styleScene } from '../../../model/factory';
import {
  captureLighting,
  normalizeCapture,
  resolveCapture,
  whiteBalancePatch,
  withCapture,
  withWhiteBalance,
  type CaptureFeature,
  type DeepPartial,
  type WhiteBalanceChoice,
} from '../../../model/capture';
import { MODE_META, nextSeed, pickMode } from './captureUi';
import { MAX_FILLS, GRADE_MAX, GRADE_MIN, K_MAX, WB_K_MIN } from '../../../model/sceneData';
import {
  addFill,
  copySection,
  duplicateLight,
  getPreset,
  legacyWarmth,
  makeMain,
  patchLight,
  removeFill,
  rigOf,
  sceneLights,
  setLightKind,
  wrap360,
  type LightPatch,
  type SceneSection,
  type SceneState,
} from '../../../model/scene';

const st = () => useStore.getState();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const SECTION_NAME: Record<SceneSection, string> = { lights: 'Lights', room: 'Room', mood: 'Mood', camera: 'Camera', paper: 'Paper' };

export const RENDER_VIEW_AUTO_ON_STATUS = 'Render view turned on to show your change';
/** Appended to an op's own status when its edit turned the Render view back on (the op's status replaces the above). */
export const RENDER_VIEW_AUTO_ON_SUFFIX = ' — render view turned on to show it';

/**
 * One scene edit (lighting + finish + table) through the store, with an undo label / coalesce key.
 *
 * Render view: an edit that changes the card while the Render view is off (ui.renderOn false) turns it back on, so the
 * change shows (lights, room, mood, camera, table, presets, resets). Paper edits (`paper: true`: setPaperLook,
 * resetScene('paper')) already show in the plain work light and leave it off. The switch is session UI state: no undo
 * step of its own, so Ctrl+Z undoes the edit and the view stays on.
 *
 * Returns true when this edit turned the Render view on: an op that writes its own status afterwards appends
 * RENDER_VIEW_AUTO_ON_SUFFIX, so the user still sees why the switch flipped.
 */
export function editScene(recipe: (d: SceneState) => void, opts: { label: string; coalesce?: string; noHistory?: boolean; paper?: boolean }): boolean {
  const { paper, ...upd } = opts;
  const before = st().project;
  st().updateProject((p) => {
    const d: SceneState = { lighting: p.lighting, finish: p.finish, surface: p.background.surface };
    recipe(d);
    p.lighting = d.lighting;
    p.finish = d.finish;
    p.background.surface = d.surface;
  }, upd);
  // (immer keeps unchanged parts by identity; the project itself always changes: updatedAt)
  const after = st().project;
  const changed = after.lighting !== before.lighting || after.finish !== before.finish || after.background.surface !== before.background.surface;
  if (paper || !changed || st().ui.renderOn) return false;
  st().setUi({ renderOn: true, status: RENDER_VIEW_AUTO_ON_STATUS });
  return true;
}

/** The current scene of the open card. */
export const currentScene = (): SceneState => projectScene(st().project);

// ---- presets and resets

/**
 * Applies a scene preset: lights, room and mood (incl. the preset's photographer and fairy-light
 * colours). The capture (Camera section), the table and the paper look are left alone (lead decision:
 * presets never change the capture or the table), except the white-balance choice, which is the Mood's
 * [RV3]: a preset sets "Keep my mood". One undo step.
 */
export function applyScenePreset(id: string): void {
  const pre = getPreset(id);
  const autoOn = editScene(
    (d) => {
      d.lighting = structuredClone(pre.lighting);
      // [RV3] a preset sets the Mood, and the white-balance choice is the Mood's: back to "Keep my mood"
      d.finish = withWhiteBalance(d.finish, 'mood');
    },
    { label: `Scene: ${pre.name}` },
  );
  // the scan check reads the capture (resolveCapture), never the legacy finish.mode
  const own = captureLighting(resolveCapture(st().project.finish)).replaceWith;
  const status = own
    ? `Scene “${pre.name}” set — the ${resolveCapture(st().project.finish).mode === 'scanner' ? 'Scanner' : 'Camera'} still lights the card with its own lamp; pick a camera under Camera and table to see it (Ctrl+Z to go back)`
    : `Scene “${pre.name}” (Ctrl+Z to go back)`;
  st().setUi({ status: autoOn ? status + RENDER_VIEW_AUTO_ON_SUFFIX : status });
}

/** Back to the style's scene: one section, or everything ('all', which also restores the preset id). */
export function resetScene(sec: SceneSection | 'all'): void {
  const s = styleScene(st().project.styleId);
  const secs: SceneSection[] = sec === 'all' ? ['lights', 'room', 'mood', 'camera', 'paper'] : [sec];
  editScene(
    (d) => {
      for (const x of secs) copySection(d, s, x);
      if (sec === 'all' && d.lighting.rig) d.lighting.rig.presetId = s.lighting.rig?.presetId ?? null;
    },
    { label: sec === 'all' ? 'Scene to style' : `${SECTION_NAME[sec]} to style`, paper: sec === 'paper' },
  );
}

// ---- lights

/** A light edit (slider / number field). Pass a coalesce key so a slider drag is one undo step. */
export function setLight(id: string, patch: LightPatch, label: string, coalesce?: string): void {
  editScene((d) => patchLight(d.lighting, id, patch), { label, coalesce });
}

/** Coalesce key for one field of one light. */
export const lightKey = (id: string, field: string) => `scene:light:${id}:${field}`;

export function setKind(id: string, kind: LightKind): void {
  editScene((d) => setLightKind(d.lighting, id, kind), { label: 'Light kind' });
}

export function toggleLight(id: string): void {
  if (id === 'key') return;
  editScene(
    (d) => {
      const f = rigOf(d.lighting).fills.find((x) => x.id === id);
      if (f) f.on = !f.on;
      d.lighting.warmth = legacyWarmth(rigOf(d.lighting));
    },
    { label: 'Light on/off' },
  );
}

export function setShadowFill(id: string, on: boolean): void {
  editScene((d) => patchLight(d.lighting, id, { shadows: on }), { label: on ? 'Second shadow' : 'No second shadow' });
}

/**
 * A drag gesture on the LightPad: the first change is one undo step, the rest of the drag joins it
 * (exactly one Ctrl+Z per drag).
 */
export function lightGesture(id: string, label = 'Move light') {
  let started = false;
  return {
    move(patch: LightPatch) {
      editScene((d) => patchLight(d.lighting, id, patch), started ? { label, noHistory: true } : { label });
      started = true;
    },
    get started() {
      return started;
    },
  };
}

const full = () => sceneLights(st().project.lighting).length >= 1 + MAX_FILLS;
const FULL_MSG = `Up to ${1 + MAX_FILLS} lights (keeps rendering fast): remove one first`;

/** Adds a light of `kind`; null (and a status note, no undo step) when 4 lights exist. */
export function addLight(kind: LightKind = 'lamp'): string | null {
  if (full()) {
    st().setUi({ status: FULL_MSG });
    return null;
  }
  let id: string | null = null;
  editScene((d) => void (id = addFill(d.lighting, kind)), { label: 'Add light' });
  return id;
}

export function duplicate(id: string): string | null {
  if (full()) {
    st().setUi({ status: FULL_MSG });
    return null;
  }
  let n: string | null = null;
  editScene((d) => void (n = duplicateLight(d.lighting, id)), { label: 'Duplicate light' });
  return n;
}

export function remove(id: string): void {
  if (id === 'key' || !sceneLights(st().project.lighting).some((l) => l.id === id)) return;
  editScene((d) => removeFill(d.lighting, id), { label: 'Remove light' });
}

export function makeMainLight(id: string): void {
  if (id === 'key') return;
  editScene((d) => makeMain(d.lighting, id), { label: 'Main light' });
}

/** Lights section: how much the brightness may drift across the card (rig.unevenness 0..1). */
export function setEvenness(v: number): void {
  editScene((d) => void (rigOf(d.lighting).unevenness = clamp(v, 0, 1)), { label: 'Evenness', coalesce: 'scene:lights:uneven' });
}

// ---- room

export interface RoomPatch {
  environmentId?: EnvironmentId;
  reflection?: number;
  envRotationDeg?: number | null;
  ambient?: number;
  fairyLights?: number;
  fairyPalette?: FairyPalette;
  /** the person taking the photo (part of the room: presets set it, it never marks the camera changed) */
  photographer?: boolean;
}

export function setRoom(patch: RoomPatch, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      if (patch.ambient != null) d.lighting.ambient = clamp(patch.ambient, 0, 1);
      const r = rigOf(d.lighting);
      if (patch.environmentId) r.environmentId = patch.environmentId;
      if (patch.reflection != null) r.reflection = clamp(patch.reflection, 0, 1.5);
      if (patch.envRotationDeg !== undefined) r.envRotationDeg = patch.envRotationDeg === null ? null : wrap360(patch.envRotationDeg);
      if (patch.fairyLights != null) r.fairyLights = clamp(patch.fairyLights, 0, 1.5);
      if (patch.fairyPalette) r.fairyPalette = patch.fairyPalette;
      if (patch.photographer != null) r.photographer = patch.photographer;
      d.lighting.warmth = legacyWarmth(r);
    },
    { label, coalesce },
  );
}

// ---- mood

export interface MoodPatch {
  grade?: number;
  exposureEv?: number;
  autoWhiteBalance?: boolean;
  whiteBalanceK?: number;
}

export function setMood(patch: MoodPatch, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      const r = rigOf(d.lighting);
      if (patch.grade != null) r.grade = clamp(patch.grade, GRADE_MIN, GRADE_MAX);
      if (patch.exposureEv != null) r.exposureEv = clamp(patch.exposureEv, -1, 1);
      if (patch.autoWhiteBalance != null) r.autoWhiteBalance = patch.autoWhiteBalance;
      if (patch.whiteBalanceK != null) r.whiteBalanceK = clamp(patch.whiteBalanceK, WB_K_MIN, K_MAX);
      d.lighting.warmth = legacyWarmth(r);
    },
    { label, coalesce },
  );
}

// ---- camera and paper

/**
 * The Camera section's non-capture rows: the table (show table, background.surface) and the photographer.
 * The capture itself (mode, vignette, grain and every other capture field) is written ONLY by setCapture, through
 * withCapture, so the capture block and its legacy mirror never disagree.
 */
export interface CameraPatch {
  showSurface?: boolean;
  surface?: SurfaceKind;
  /** The person taking the photo (stored in the rig; presets set it too). Creates the rig on a classic card. */
  photographer?: boolean;
}

export function setCamera(patch: CameraPatch, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      if (patch.showSurface != null) d.finish = { ...d.finish, showSurface: patch.showSurface };
      if (patch.surface) d.surface = patch.surface;
      if (patch.photographer != null) {
        const r = rigOf(d.lighting);
        r.photographer = patch.photographer;
        d.lighting.warmth = legacyWarmth(r);
      }
    },
    { label, coalesce },
  );
}

/** Changes the capture: whole blocks or single fields (merged into the current, resolved capture; normalised). */
export type CapturePatch = DeepPartial<CaptureSettings>;

/**
 * Capture edit (the Camera section's gallery and controls): the patch is merged field by field into the current
 * capture (resolveCapture: old cards get their derived block; normalizeCapture with the current capture as the
 * fallback IS that merge, stamps included, and validates every value) and written through withCapture, so the
 * legacy mirror follows. Pass a coalesce key for slider drags.
 */
export function setCapture(patch: CapturePatch, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      d.finish = withCapture(d.finish, normalizeCapture(patch, resolveCapture(d.finish)));
    },
    { label, coalesce },
  );
}

/**
 * A gallery tile: switches the capture mode, keeping every block (one undo step, "Camera: Film"). When the mode's
 * stored type is not shipped, the first shipped type is written (captureUi pickMode). Picking the current mode does
 * nothing (no undo step).
 */
export function pickCaptureMode(mode: CaptureMode, shipped: ReadonlySet<CaptureFeature>): void {
  const cur = resolveCapture(st().project.finish);
  const next = pickMode(cur, mode, shipped);
  if (next === cur || (cur.mode === mode && JSON.stringify(next) === JSON.stringify(cur))) return;
  setCapture(next, `Camera: ${MODE_META[mode].name}`);
}

/** "New variation": a new seed for the capture's grain, noise, dust, marks and leaks (deterministic sequence). */
export function newCaptureVariation(): void {
  const cur = resolveCapture(st().project.finish);
  setCapture({ seed: nextSeed(cur.seed) }, 'Camera: New variation');
}

/**
 * The Mood section's ONE white-balance control [L3]: Keep my mood / Like the real device / Set by hand.
 * Writes both fields in one undo step (whiteBalancePatch). A card without a rig gets one only for 'manual'.
 */
export function setWhiteBalance(choice: WhiteBalanceChoice): void {
  const p = whiteBalancePatch(choice);
  editScene(
    (d) => {
      d.finish = withWhiteBalance(d.finish, p.captureWhiteBalance);
      if (d.lighting.rig || !p.autoWhiteBalance) {
        const r = rigOf(d.lighting);
        r.autoWhiteBalance = p.autoWhiteBalance;
        d.lighting.warmth = legacyWarmth(r);
      }
    },
    { label: choice === 'device' ? 'White balance: Like the real device' : choice === 'manual' ? 'White balance: Set by hand' : 'White balance: Keep my mood' },
  );
}

/**
 * Paper section: edge shadow (0..2, 1 = like real paper), edge fibres (0..2, 1 = like real paper), paper texture strength
 * (0..2, 1 = calibrated) and handling marks (0..1).
 */
export function setPaperLook(patch: { paperTexture?: number; handling?: number; edgeOcclusion?: number; edgeFibres?: number }, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      if (patch.paperTexture != null) d.finish.paperTexture = clamp(patch.paperTexture, 0, 2);
      if (patch.handling != null) d.finish.handling = clamp(patch.handling, 0, 1);
      if (patch.edgeOcclusion != null) d.finish.edgeOcclusion = clamp(patch.edgeOcclusion, 0, 2);
      if (patch.edgeFibres != null) d.finish.edgeFibres = clamp(patch.edgeFibres, 0, 2);
    },
    { label, coalesce, paper: true },
  );
}
