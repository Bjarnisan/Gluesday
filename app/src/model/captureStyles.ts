/**
 * The styles' captures (CAPTURE CONTRACT PART 5): STYLE_CAPTURE (new cards), LEGACY_STYLE_FINISH (frozen copy of
 * the style finishes as they were before capture modes) and the camera-section compares against a style.
 * The contract puts PART 5 in model/styles.ts; it lives here because model/scene.ts needs isCameraFromStyle and
 * model/styles.ts imports model/scene.ts (an import cycle). model/styles.ts re-exports everything.
 * OWNER: project (style data), lead (compare logic).
 */
import type { CaptureSettings, Finish, LegacyFinish } from './types';
import { LEGACY_SCAN_DEPTH_BLUR, cameraSectionKey, captureFor, captureFromLegacy, near, resolveCapture } from './capture';

export type StyleId = 'diorama' | 'cartoon' | 'kindergarten' | 'zine' | 'scrapbook' | 'victorian' | 'rustic' | 'matisse' | 'silhouette' | 'tissue';

/** FROZEN copy of today's style finishes. Capture-less files compare against THIS (never against STYLE_CAPTURE). */
export const LEGACY_STYLE_FINISH: Record<StyleId, LegacyFinish> = {
  diorama: { mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false },
  cartoon: { mode: 'clean', vignette: 0.03, grain: 0.03, showSurface: false },
  kindergarten: { mode: 'photo', vignette: 0.2, grain: 0.12, showSurface: false },
  zine: { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: false },
  scrapbook: { mode: 'photo', vignette: 0.35, grain: 0.2, showSurface: true },
  victorian: { mode: 'photo', vignette: 0.3, grain: 0.1, showSurface: false },
  rustic: { mode: 'photo', vignette: 0.45, grain: 0.2, showSurface: true },
  matisse: { mode: 'photo', vignette: 0.1, grain: 0.06, showSurface: false },
  silhouette: { mode: 'scan', vignette: 0.05, grain: 0.05, showSurface: false },
  tissue: { mode: 'scan', vignette: 0.04, grain: 0.1, showSurface: false },
};

/**
 * NEW cards only (createProject, applyStyle with an untouched camera, "Camera to style").
 * Tables are unchanged from today ([R] kindergarten's table is a style decision, not capture).
 */
export const STYLE_CAPTURE: Record<StyleId, CaptureSettings> = {
  diorama: captureFor('camera', { camera: { vignette: 0.3, noise: 0.24, depthOfField: 0.3, focus: 'front' } }),
  cartoon: captureFor('clean', { clean: { vignette: 0.03, grain: 0.03 } }),
  kindergarten: captureFor('phone', { phone: { processing: 0.6, lowLight: 0.15, vignette: 0.1 } }),
  zine: captureFor('scanner', { scanner: { kind: 'photocopy', copier: 'colour', toner: 0.5, grit: 0.4, generations: 1 } }),
  scrapbook: captureFor('film', { film: { stock: 'colour', grain: 0.55, vignette: 0.35, halation: 0.15, fade: 0.15 } }),
  victorian: captureFor('film', { film: { stock: 'colour', grain: 0.45, format: '120', vignette: 0.3, fade: 0.2 } }),
  rustic: captureFor('film', { film: { stock: 'tungsten', grain: 0.6, vignette: 0.45 } }),
  matisse: captureFor('camera', { camera: { vignette: 0.1, noise: 0.12, depthOfField: 0, glow: 0.2 } }),
  silhouette: captureFor('scanner', { scanner: { kind: 'colour', noise: 0.05, depthBlur: LEGACY_SCAN_DEPTH_BLUR, dust: 0.1 } }),
  tissue: captureFor('scanner', { scanner: { kind: 'colour', noise: 0.1, depthBlur: LEGACY_SCAN_DEPTH_BLUR, dust: 0.1 } }),
};

/** [RV2] Style lookups by the project's string id; unknown ids fall back to diorama, as getStyle() does. */
export function legacyStyleFinish(styleId: string): LegacyFinish {
  return (LEGACY_STYLE_FINISH as Record<string, LegacyFinish | undefined>)[styleId] ?? LEGACY_STYLE_FINISH.diorama;
}
/** The style's new-card capture (a shared constant: callers that store it deep-copy it, see model/factory.ts). */
export function styleCapture(styleId: string): CaptureSettings {
  return (STYLE_CAPTURE as Record<string, CaptureSettings | undefined>)[styleId] ?? STYLE_CAPTURE.diorama;
}

/**
 * Camera-section value for comparing two arbitrary scenes (scene.ts sectionValue('camera'), finish part).
 * [RV3] Both sides are RESOLVED, so a capture-less file and a file whose block equals its derivation compare
 * equal; whiteBalance is left out (it is the Mood section's). Comparisons against a STYLE use isCameraFromStyle.
 */
export function cameraSectionValue(f: Finish): string {
  return `${cameraSectionKey(resolveCapture(f))}|${f.showSurface}`;
}

/**
 * True when the camera is the style's (so a style switch may replace it, and no "changed" mark shows).
 * [RV3] EVERY place that compares the camera with a style default must call this instead of the generic
 * sectionEquals(cur, styleScene(id), 'camera'): ScenePanel's `changed` map, restyleScene (it gets the old style's
 * id), changedSections, presetStatus, and the "Style's scene" reset tooltip. styleScene() carries STYLE_CAPTURE, so
 * the generic compare marks every untouched old file "changed".
 * Accepted as "the style's camera": the frozen legacy finish (capture-less files), the new STYLE_CAPTURE, and the
 * legacy finish's DERIVATION (an old file that gained a capture block only because 'Like the real device' was
 * picked in Mood). The rest of the camera section (background.surface, rig.photographer) is compared by the
 * caller as today.
 */
export function isCameraFromStyle(f: Finish, styleId: string): boolean {
  const L = legacyStyleFinish(styleId);
  if (f.showSurface !== L.showSurface) return false;
  if (!f.capture) return f.mode === L.mode && near(f.vignette, L.vignette) && near(f.grain, L.grain);
  const k = cameraSectionKey(resolveCapture(f));
  return k === cameraSectionKey(styleCapture(styleId)) || k === cameraSectionKey(captureFromLegacy(L));
}
