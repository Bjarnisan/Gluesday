/**
 * The styles' captures (CAPTURE CONTRACT PART 5): STYLE_CAPTURE (new cards), LEGACY_STYLE_FINISH (frozen copy of
 * the style finishes as they were before capture modes) and the camera-section compares against a style.
 * The contract puts PART 5 in model/styles.ts; it lives here because model/scene.ts needs isCameraFromStyle and
 * model/styles.ts imports model/scene.ts (an import cycle). model/styles.ts re-exports everything.
 * OWNER: project (style data), lead (compare logic).
 */
import type { CaptureMode, CaptureSettings, Finish, LegacyFinish } from './types';
import { type DeepPartial, cameraSectionKey, captureFromLegacy, near, normalizeCapture, resolveCapture } from './capture';
import { DEFAULT_STYLE_ID, STYLE_IDS, STYLE_SKILL, isStyleId, type StyleId } from './styleIds';
import { captureDefaults, defaultsSkill, isNudgeField, nudge, round3 } from './defaultsSkill';

export { DEFAULT_STYLE_ID, STYLE_SKILL, type StyleId } from './styleIds';

/** FROZEN copy of today's style finishes. Capture-less files compare against THIS (never against STYLE_CAPTURE). */
export const LEGACY_STYLE_FINISH: Record<StyleId, LegacyFinish> = {
  // new with the render defaults (no old file uses it): a legacy 'photo' finish close to its camera (vignette .12,
  // grain .08), there for the type and the capture-less compares. Not the exact legacy mirror of STYLE_CAPTURE.cutglue
  // (that would be grain .132 = noise .15 / 1.1328); it must equal styles.ts' finish (capture.test)
  cutglue: { mode: 'photo', vignette: 0.12, grain: 0.08, showSurface: false },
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
 * Each style's capture ANCHOR, made for the style's own skill (STYLE_SKILL). Blur policy (render defaults design
 * A): every camera has depthOfField 0 and focus on the card (depth reads from the foam-pad shadows, not from blur),
 * every scanner a depthBlur of at most 0.02. The fields of the active block that are in SKILL_NUDGES move a little
 * with skill (styleCaptureFor); the other anchors (dof, focus, depthBlur, halation, fade, format...) are fixed;
 * every field not listed comes from the generic blocks at that skill (captureDefaults).
 * Tables are unchanged from before ([R] kindergarten's table is a style decision, not capture).
 */
export const STYLE_CAPTURE_SPEC: Record<StyleId, { mode: CaptureMode; over: DeepPartial<CaptureSettings> }> = {
  // a sharp, clean modern camera with only very subtle effects
  cutglue: { mode: 'camera', over: { camera: { body: 'dslr', noise: 0.15, vignette: 0.12, depthOfField: 0, focus: 'card', glow: 0.12, lens: 0.08 } } },
  // was depthOfField 0.3 focused on the front piece (6.4x Clean's edge width): the depth now reads from the shadows
  diorama: { mode: 'camera', over: { camera: { noise: 0.2, vignette: 0.25, depthOfField: 0, focus: 'card', glow: 0.15, lens: 0.1 } } },
  cartoon: { mode: 'clean', over: { clean: { vignette: 0.03, grain: 0.03 } } },
  // light phone processing: its noise reduction erased the paper texture and lifted the shadows
  kindergarten: { mode: 'phone', over: { phone: { processing: 0.25, lowLight: 0.05, vignette: 0.1 } } },
  // a colour scan (the legacy zine was one); the photocopy look is one chip away
  zine: { mode: 'scanner', over: { scanner: { kind: 'colour', depthBlur: 0.02, noise: 0.2, dust: 0.15, sharpening: 0.2 } } },
  scrapbook: { mode: 'film', over: { film: { stock: 'colour', grain: 0.4, vignette: 0.3, halation: 0.15, fade: 0.15 } } },
  victorian: { mode: 'film', over: { film: { stock: 'colour', grain: 0.35, format: '120', vignette: 0.3, fade: 0.2 } } },
  // halation 0.15 from the generic film block (not the tungsten chip's halo)
  rustic: { mode: 'film', over: { film: { stock: 'tungsten', grain: 0.45, vignette: 0.35 } } },
  matisse: { mode: 'camera', over: { camera: { noise: 0.12, vignette: 0.1, depthOfField: 0, focus: 'card', glow: 0.12, lens: 0.08 } } },
  silhouette: { mode: 'scanner', over: { scanner: { kind: 'colour', noise: 0.05, depthBlur: 0.02, dust: 0.06 } } },
  tissue: { mode: 'scanner', over: { scanner: { kind: 'colour', noise: 0.1, depthBlur: 0.02, dust: 0.1 } } },
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
type Block = Record<string, unknown>;

const styleMemo = new Map<string, CaptureSettings>();
/**
 * The new-card capture of style `styleId` made for ladder skill `s`: the style's anchor with its nudged fields moved
 * from the style's own skill (STYLE_SKILL) to `s`, every other field from captureDefaults(s). Unknown ids use the
 * default style. Memoized per (style, rounded skill): a SHARED constant (callers that store it deep-copy it).
 */
export function styleCaptureFor(styleId: string, s: number): CaptureSettings {
  const id: StyleId = isStyleId(styleId) ? styleId : DEFAULT_STYLE_ID;
  const sk = round3(clamp01(Number.isFinite(s) ? s : STYLE_SKILL[id]));
  const key = `${id}|${sk}`;
  const hit = styleMemo.get(key);
  if (hit) return hit;
  const spec = STYLE_CAPTURE_SPEC[id];
  const over = structuredClone(spec.over) as Record<string, Block>;
  const active = over[spec.mode];
  if (active) {
    for (const k of Object.keys(active)) {
      const f = `${spec.mode}.${k}`;
      if (isNudgeField(f) && typeof active[k] === 'number') active[k] = nudge(f, active[k] as number, sk, STYLE_SKILL[id]);
    }
  }
  const c = normalizeCapture({ ...over, mode: spec.mode }, captureDefaults(sk));
  styleMemo.set(key, c);
  return c;
}

/**
 * NEW cards only (createProject, applyStyle with an untouched camera, "Camera to style"): each style's capture at
 * its own skill. Built at load from STYLE_CAPTURE_SPEC.
 */
export const STYLE_CAPTURE: Record<StyleId, CaptureSettings> = /* @__PURE__ */ (() => Object.fromEntries(
  STYLE_IDS.map((id) => [id, styleCaptureFor(id, STYLE_SKILL[id])]),
) as Record<StyleId, CaptureSettings>)(); // (pure: the program asks styleCaptureFor, and is built without this table)

/** [RV2] Style lookups by the project's string id; unknown ids fall back to the default style, as getStyle() does. */
export function legacyStyleFinish(styleId: string): LegacyFinish {
  return (LEGACY_STYLE_FINISH as Record<string, LegacyFinish | undefined>)[styleId] ?? LEGACY_STYLE_FINISH[DEFAULT_STYLE_ID];
}
/**
 * The style's new-card capture at the skill of the defaults seam (defaultsSkill): today the same object as
 * STYLE_CAPTURE[id]. A shared constant: callers that store it deep-copy it, see model/factory.ts.
 */
export function styleCapture(styleId: string): CaptureSettings {
  return styleCaptureFor(styleId, defaultsSkill({ styleId }));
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
 * Accepted as "the style's camera": the frozen legacy finish (capture-less files), the legacy finish's DERIVATION
 * (an old file that gained a capture block only because 'Like the real device' was picked in Mood), and ONLY the
 * style capture at `skill` (default: the defaults seam). No set of captures across skills: a single-field edit is
 * never mistaken for an untouched camera. The rest of the camera section (background.surface, rig.photographer) is
 * compared by the caller as today.
 */
export function isCameraFromStyle(f: Finish, styleId: string, skill: number = defaultsSkill({ styleId })): boolean {
  const L = legacyStyleFinish(styleId);
  if (f.showSurface !== L.showSurface) return false;
  if (!f.capture) return f.mode === L.mode && near(f.vignette, L.vignette) && near(f.grain, L.grain);
  const k = cameraSectionKey(resolveCapture(f));
  return k === cameraSectionKey(styleCaptureFor(styleId, skill)) || k === cameraSectionKey(captureFromLegacy(L));
}
