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
import type { EnvironmentId, FairyPalette, Finish, LightKind, SurfaceKind } from '../../../model/types';
import { useStore } from '../../../state/store';
import { projectScene, styleScene } from '../../../model/factory';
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

/** One scene edit (lighting + finish + table) through the store, with an undo label / coalesce key. */
export function editScene(recipe: (d: SceneState) => void, opts: { label: string; coalesce?: string; noHistory?: boolean }): void {
  st().updateProject((p) => {
    const d: SceneState = { lighting: p.lighting, finish: p.finish, surface: p.background.surface };
    recipe(d);
    p.lighting = d.lighting;
    p.finish = d.finish;
    p.background.surface = d.surface;
  }, opts);
}

/** The current scene of the open card. */
export const currentScene = (): SceneState => projectScene(st().project);

// ---- presets and resets

/**
 * Applies a scene preset: lights, room and mood (incl. the preset's photographer and fairy-light
 * colours). The camera (Photo / Scan / Digital, vignette, grain), the table and the paper look are
 * left alone (lead decision: presets never change the capture or the table). One undo step.
 */
export function applyScenePreset(id: string): void {
  const pre = getPreset(id);
  editScene(
    (d) => {
      d.lighting = structuredClone(pre.lighting);
    },
    { label: `Scene: ${pre.name}` },
  );
  const scanned = st().project.finish.mode === 'scan';
  st().setUi({
    status: scanned
      ? `Scene “${pre.name}” set — the Scan camera still lights the card with its own lamp; pick Photo or Digital to see it (Ctrl+Z to go back)`
      : `Scene “${pre.name}” (Ctrl+Z to go back)`,
  });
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
    { label: sec === 'all' ? 'Scene to style' : `${SECTION_NAME[sec]} to style` },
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

export type CameraPatch = Partial<Pick<Finish, 'mode' | 'vignette' | 'grain' | 'showSurface'>> & { surface?: SurfaceKind };

/** Camera section: finish mode / vignette / grain / show table, the table (background.surface). (The photographer is in the room: setRoom.) */
export function setCamera(patch: CameraPatch, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      const { surface, ...f } = patch;
      if (f.mode) d.finish.mode = f.mode;
      if (f.vignette != null) d.finish.vignette = clamp(f.vignette, 0, 1);
      if (f.grain != null) d.finish.grain = clamp(f.grain, 0, 1);
      if (f.showSurface != null) d.finish.showSurface = f.showSurface;
      if (surface) d.surface = surface;
    },
    { label, coalesce },
  );
}

/** Paper section: paper texture strength (0..2, 1 = calibrated) and handling marks (0..1). */
export function setPaperLook(patch: { paperTexture?: number; handling?: number }, label: string, coalesce?: string): void {
  editScene(
    (d) => {
      if (patch.paperTexture != null) d.finish.paperTexture = clamp(patch.paperTexture, 0, 2);
      if (patch.handling != null) d.finish.handling = clamp(patch.handling, 0, 1);
    },
    { label, coalesce },
  );
}
